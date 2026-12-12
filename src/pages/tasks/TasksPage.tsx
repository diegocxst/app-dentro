import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { TaskRow } from '@/components/tasks/TaskRow'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { sectionById } from '@/app/navigation'
import { listTasks, setTaskStatus } from '@/data/tasks'
import { useClinicNow } from '@/hooks/useClinicNow'
import { useFlashNotice } from '@/hooks/useFlashNotice'
import { useTeamMembers } from '@/hooks/useTeamMembers'
import { cn } from '@/lib/cn'
import { seesAllTasks, TASK_STATUS_LABEL, taskErrorMessage, type TaskItem, type TaskScope, type TaskStatus } from '@/lib/tasks'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

const STATUSES: TaskStatus[] = ['pendiente', 'hecha', 'anulada']

/** P24 · Seguimientos: tus tareas (o las de la clínica), paginadas en el servidor. */
export function TasksPage() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant.id
  const role = active?.role
  const canWrite = active?.tenant.status === 'active'
  const { today, now } = useClinicNow()
  const members = useTeamMembers(tenantId)
  const [scope, setScope] = useState<TaskScope>('mine')
  const [status, setStatus] = useState<TaskStatus>('pendiente')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ total: number; items: TaskItem[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const flash = useFlashNotice()
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(() => (flash ? { tone: 'success', text: flash } : null))

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listTasks({ tenantId, scope, status, page }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        // «Ver más» agrega la página siguiente; cualquier otro cambio empieza de nuevo.
        setData((prev) => (page > 0 && prev ? { total: r.total, items: [...prev.items, ...r.items] } : r))
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, scope, status, page, attempt])

  const reload = useCallback(() => {
    setData(null)
    setPage(0)
    setAttempt((n) => n + 1)
  }, [])

  const choose = (next: { scope?: TaskScope; status?: TaskStatus }) => {
    setNotice(null)
    if (next.scope) setScope(next.scope)
    if (next.status) setStatus(next.status)
    setData(null)
    setPage(0)
  }

  const toggle = async (t: TaskItem) => {
    setBusyId(t.id)
    setNotice(null)
    try {
      await setTaskStatus(t.id, t.status === 'hecha' ? 'pendiente' : 'hecha')
      setNotice({ tone: 'success', text: t.status === 'hecha' ? 'Reabrimos la tarea.' : 'Listo. Marcamos la tarea como hecha.' })
      reload()
    } catch (e) {
      setNotice({ tone: 'error', text: taskErrorMessage(e) })
    } finally {
      setBusyId(null)
    }
  }

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? ''
  const empty = sectionById('seguimientos').empty

  return (
    <>
      <PageHeader
        title="Seguimientos"
        description="Tareas y recordatorios para que ningún presupuesto se pierda y ningún paciente se olvide."
        actions={
          canWrite && (
            <Link to="/seguimientos/nueva" className={buttonClasses('primary')}>
              Nueva tarea
            </Link>
          )
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {seesAllTasks(role) && (
            <div role="group" aria-label="De quién" className="flex rounded-md border border-border bg-surface-raised p-1">
              {(['mine', 'all'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scope === s}
                  onClick={() => choose({ scope: s })}
                  className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold', scope === s ? 'bg-lavender text-violet' : 'text-ink-muted')}
                >
                  {s === 'mine' ? 'Mías' : 'De toda la clínica'}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label="Estado" className="flex rounded-md border border-border bg-surface-raised p-1">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => choose({ status: s })}
                className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold', status === s ? 'bg-lavender text-violet' : 'text-ink-muted')}
              >
                {TASK_STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

        {failed ? (
          <LoadError title="No pudimos cargar las tareas" onRetry={reload} />
        ) : data === null ? (
          <Skeleton className="h-48 w-full" label="Cargando tareas" />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon="seguimientos"
            title={status === 'pendiente' ? empty.title : status === 'hecha' ? 'Aún no hay tareas hechas' : 'No hay tareas anuladas'}
            description={status === 'pendiente' ? empty.description : 'Aquí las verás cuando las haya.'}
          />
        ) : (
          <>
            <p className="m-0 text-caption text-ink-muted">
              {data.total === 1 ? '1 tarea' : `${data.total} tareas`}
            </p>
            <ul aria-label="Tareas" className="m-0 flex list-none flex-col gap-2 p-0">
              {data.items.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  today={today}
                  now={now}
                  onResolved={(text) => {
                    setNotice({ tone: 'success', text })
                    reload()
                  }}
                  assigneeName={t.mine ? '' : nameOf(t.assigned_to)}
                  onToggle={(x) => void toggle(x)}
                  busy={busyId === t.id}
                  canWrite={canWrite}
                />
              ))}
            </ul>
            {data.items.length < data.total && (
              <Button variant="secondary" className="self-start" onClick={() => setPage((p) => p + 1)}>
                Ver más
              </Button>
            )}
          </>
        )}
      </div>
    </>
  )
}

