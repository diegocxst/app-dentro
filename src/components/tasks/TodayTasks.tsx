import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { TaskRow } from '@/components/tasks/TaskRow'
import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { listTasks, setTaskStatus } from '@/data/tasks'
import { useClinicNow } from '@/hooks/useClinicNow'
import { taskErrorMessage, type TaskItem } from '@/lib/tasks'
import { useWorkspace } from '@/workspace/workspace-context'

const LIMIT = 8

/** «Tareas de hoy» en Mi día: las tuyas pendientes de hoy y las vencidas. */
export function TodayTasks({ today, onTotal }: { today: string; onTotal?: (total: number) => void }) {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const canWrite = active?.tenant.status === 'active'
  const [data, setData] = useState<{ total: number; items: TaskItem[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { now } = useClinicNow()

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listTasks({ tenantId, scope: 'mine', status: 'pendiente', until: today, perPage: LIMIT }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setData(r)
        onTotal?.(r.total)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, today, attempt, onTotal])

  const done = async (t: TaskItem) => {
    setBusyId(t.id)
    setError(null)
    setNotice(null)
    try {
      await setTaskStatus(t.id, 'hecha')
      setAttempt((n) => n + 1)
    } catch (e) {
      setError(taskErrorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="m-0 text-ui font-semibold">Tareas de hoy</h3>
        <Link to="/seguimientos" className="text-caption font-semibold text-violet">
          Ver todas
        </Link>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {failed ? (
        <LoadError title="No pudimos cargar tus tareas" onRetry={() => setAttempt((n) => n + 1)} />
      ) : data === null ? (
        <Skeleton className="h-16 w-full" label="Cargando tus tareas" />
      ) : data.items.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">No tienes tareas para hoy.</p>
      ) : (
        <>
          <ul aria-label="Tareas de hoy" className="m-0 flex list-none flex-col gap-2 p-0">
            {data.items.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                today={today}
                now={now}
                onToggle={(x) => void done(x)}
                onResolved={(text) => {
                  setNotice(text)
                  setAttempt((n) => n + 1)
                }}
                busy={busyId === t.id}
                canWrite={canWrite}
              />
            ))}
          </ul>
          {data.total > data.items.length && (
            <Link to="/seguimientos" className="text-caption font-semibold text-violet">
              {`Ver ${data.total - data.items.length} más`}
            </Link>
          )}
        </>
      )}
    </div>
  )
}
