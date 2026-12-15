import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { TaskRow } from '@/components/tasks/TaskRow'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { listPatientQuotes, type Quote } from '@/data/quotes'
import { listTasks, setTaskStatus } from '@/data/tasks'
import { useClinicToday } from '@/hooks/useClinicToday'
import { folioLabel, money, quoteColumn } from '@/lib/quotes'
import type { TaskItem } from '@/lib/tasks'
import { useWorkspace } from '@/workspace/workspace-context'

const LIMIT = 5
const dateFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/** Resumen del paciente: sus tareas pendientes (las que puedes ver) (M8-A). */
export function PatientTasksCard({ patientId, canCreate }: { patientId: string; canCreate: boolean }) {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const today = useClinicToday()
  const [data, setData] = useState<{ total: number; items: TaskItem[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listTasks({ tenantId, scope: 'all', status: 'pendiente', patientId, perPage: LIMIT }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setData(r)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, patientId, attempt])

  const done = async (t: TaskItem) => {
    setBusyId(t.id)
    try {
      await setTaskStatus(t.id, 'hecha')
    } catch {
      // Se recarga igual: si falló, la tarea sigue en la lista.
    } finally {
      setBusyId(null)
      setAttempt((n) => n + 1)
    }
  }

  return (
    <Card className="flex flex-col gap-2 lg:col-span-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-subtitle">
          Tareas pendientes
          {data && data.total > 0 && <span className="ml-2 text-label text-ink-muted"><span className="sr-only">: </span>{data.total}</span>}
        </h2>
        {canCreate && (
          <Link to={`/seguimientos/nueva?paciente=${patientId}`} className="flex min-h-11 items-center text-ui font-semibold text-violet">
            Crear tarea
          </Link>
        )}
      </div>
      {failed ? (
        <p className="m-0 text-ui text-ink-muted">
          No pudimos cargar sus tareas.{' '}
          <button type="button" className="font-semibold text-violet" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p className="m-0 text-ui text-ink-muted">Cargando tareas…</p>
      ) : data.items.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">No tiene tareas pendientes.</p>
      ) : (
        <ul aria-label="Tareas pendientes del paciente" className="m-0 flex list-none flex-col gap-1 p-0">
          {data.items.map((t) => (
            <TaskRow key={t.id} task={t} today={today} busy={busyId === t.id} canWrite={active?.tenant.status === 'active'} onToggle={() => void done(t)} hideLink />
          ))}
        </ul>
      )}
      {data && data.total > data.items.length && (
        <Link to="/seguimientos" className="text-caption font-semibold text-violet">
          Ver las {data.total} en Seguimientos
        </Link>
      )}
    </Card>
  )
}

/** Resumen del paciente: sus presupuestos más recientes (M8-A). */
export function PatientQuotesCard({ patientId, onAll, canCreate }: { patientId: string; onAll: () => void; canCreate: boolean }) {
  const [rows, setRows] = useState<Quote[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    listPatientQuotes(patientId).then(
      (r) => current && setRows(r),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [patientId])

  return (
    <Card className="flex flex-col gap-2 lg:col-span-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-subtitle">
          Presupuestos
          {rows && rows.length > 0 && <span className="ml-2 text-label text-ink-muted"><span className="sr-only">: </span>{rows.length}</span>}
        </h2>
        {rows && rows.length > 0 ? (
          <button type="button" onClick={onAll} className="min-h-11 text-ui font-semibold text-violet">
            Ver todos
          </button>
        ) : (
          rows &&
          canCreate && (
            <Link to={`/presupuestos/nuevo?paciente=${patientId}`} className="flex min-h-11 items-center text-ui font-semibold text-violet">
              Nuevo presupuesto
            </Link>
          )
        )}
      </div>
      {failed ? (
        <p className="m-0 text-ui text-ink-muted">No pudimos cargar sus presupuestos.</p>
      ) : !rows ? (
        <p className="m-0 text-ui text-ink-muted">Cargando presupuestos…</p>
      ) : rows.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">Aún no tiene presupuestos.</p>
      ) : (
        <ul aria-label="Presupuestos recientes" className="m-0 flex list-none flex-col gap-2 p-0">
          {rows.slice(0, LIMIT).map((q) => {
            const col = quoteColumn(q.status)
            return (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0">
                <Link to={`/presupuestos/${q.id}`} className="flex min-w-0 flex-col">
                  <span className="text-ui font-semibold text-ink hover:text-violet">
                    {q.title || 'Presupuesto'} · {money(Number(q.total))}
                  </span>
                  <span className="text-caption text-ink-muted">
                    {folioLabel(q.folio)} · {dateFmt.format(new Date(q.created_at))}
                  </span>
                </Link>
                <Badge tone={col.tone}>{col.label}</Badge>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
