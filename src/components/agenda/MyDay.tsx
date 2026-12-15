import { useEffect, useState, type ComponentProps } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { TodayTasks } from '@/components/tasks/TodayTasks'
import { listAppointments, type AgendaItem } from '@/data/agenda'
import { addDays, DEFAULT_TZ, dayLabel, kindLabel, STATUS, todayIn, zonedParts, zonedToUtc } from '@/lib/agenda'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * «Mi día» (maqueta Movil-MiDia): citas de hoy de la sucursal activa (un doctor ve solo
 * las suyas), cuántas faltan por confirmar, las que ya pasaron sin marcar llegada (E4-B2),
 * las siguientes y tus «Tareas de hoy» (M8-A).
 */
/** Citas que se ven en Inicio: las más cercanas; el resto, en la agenda (E4-B2). */
export const NEXT_SHOWN = 4
const GRID = 'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 p-0'

export function MyDay() {
  const { branches, activeBranchId } = useWorkspace()
  const branch = branches.find((b) => b.id === activeBranchId) ?? null
  const tz = branch?.timezone ?? DEFAULT_TZ
  const today = todayIn(tz)
  const [items, setItems] = useState<AgendaItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [now] = useState(() => Date.now())

  useEffect(() => {
    if (!branch) return
    let current = true
    listAppointments({ branchId: branch.id, from: zonedToUtc(today, '00:00', tz), to: zonedToUtc(addDays(today, 1), '00:00', tz) }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setItems(r)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [branch, today, tz, attempt])

  if (!branch) return null
  const active = (items ?? []).filter((a) => a.status !== 'cancelada')
  const pending = active.filter((a) => a.status === 'programada' && new Date(a.ends_at).getTime() >= now)
  const next = active.filter((a) => new Date(a.ends_at).getTime() >= now && a.status !== 'no_asistio')
  // Ya terminaron y nadie marcó «Llegó» ni «No asistió» (E4-B2): que no se pierdan de vista.
  const unmarked = active.filter((a) => new Date(a.ends_at).getTime() < now && (a.status === 'programada' || a.status === 'confirmada'))

  const agendaToday = `/agenda?${new URLSearchParams({ fecha: today }).toString()}`
  const shown = next.slice(0, NEXT_SHOWN)

  // Tarjeta miniatura de una cita (E4-B2): hora, estado, paciente, motivo, doctor y unidad.
  const card = (a: AgendaItem, badge: { tone: NonNullable<ComponentProps<typeof Badge>['tone']>; label: string }) => {
    const from = zonedParts(new Date(a.starts_at), tz).time
    const to = zonedParts(new Date(a.ends_at), tz).time
    return (
      <li key={a.id} className="min-w-0">
        <Link
          to={`/agenda?${new URLSearchParams({ fecha: today, cita: a.id }).toString()}`}
          className="flex h-full flex-col gap-1 rounded-lg border border-border bg-surface-raised p-3 hover:border-violet"
        >
          <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="text-ui font-semibold whitespace-nowrap text-ink">
              {from}–{to}
            </span>
            <Badge tone={badge.tone} className="whitespace-nowrap">
              {badge.label}
            </Badge>
          </span>
          <span className="truncate text-ui font-semibold text-ink">{a.patient_name}</span>
          <span className="truncate text-caption text-ink-muted">{a.treatment_name ?? kindLabel(a.kind)}</span>
          <span className="truncate text-caption text-ink-muted">
            {a.doctor_name} · {a.chair_name}
          </span>
        </Link>
      </li>
    )
  }

  return (
    <section aria-labelledby="mi-dia" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mi-dia" className="m-0 text-subtitle">
          Mi día
        </h2>
        <span className="text-caption text-ink-muted">
          {branch.name} · {dayLabel(today).toLowerCase()}
        </span>
      </div>

      {failed ? (
        <LoadError title="No pudimos cargar tus citas de hoy" onRetry={() => setAttempt((n) => n + 1)} />
      ) : items === null ? (
        <Skeleton className="h-32 w-full" label="Cargando tus citas de hoy" />
      ) : (
        <>
          <dl className="m-0 grid grid-cols-2 gap-3">
            <div className="relative flex flex-col gap-1 rounded-lg border border-border bg-surface-raised p-4 hover:border-violet">
              <dt className="text-caption text-ink-muted">
                <Link to={agendaToday} className="text-ink-muted no-underline after:absolute after:inset-0">
                  Citas hoy
                </Link>
              </dt>
              <dd className="m-0 font-display text-title">{active.length}</dd>
            </div>
            <div className="relative flex flex-col gap-1 rounded-lg border border-border bg-surface-raised p-4 hover:border-violet">
              <dt className="text-caption text-ink-muted">
                <Link to={agendaToday} className="text-ink-muted no-underline after:absolute after:inset-0">
                  Sin confirmar
                </Link>
              </dt>
              <dd className={`m-0 font-display text-title ${pending.length ? 'text-warning' : ''}`}>{pending.length}</dd>
            </div>
          </dl>

          {unmarked.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-ui font-semibold">Falta marcar si llegó</h3>
              <ul aria-label="Falta marcar si llegó" className={GRID}>
                {unmarked.map((a) => card(a, { tone: 'warning', label: '¿Llegó?' }))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="m-0 text-ui font-semibold">Siguientes citas</h3>
              {next.length > 0 && (
                <Link to={agendaToday} className="text-caption font-semibold text-violet">
                  {next.length > NEXT_SHOWN ? `Ver las ${next.length} en la agenda` : 'Ver la agenda'}
                </Link>
              )}
            </div>
            {next.length === 0 ? (
              <p className="m-0 text-ui text-ink-muted">
                No tienes más citas hoy.{' '}
                <Link to="/agenda" className="font-semibold text-violet">
                  Ver la agenda
                </Link>
              </p>
            ) : (
              <ul aria-label="Siguientes citas" className={GRID}>
                {shown.map((a) =>
                  card(
                    a,
                    a.kind === 'valoracion' && a.status === 'programada'
                      ? { tone: 'violet', label: 'Valoración' }
                      : { tone: STATUS[a.status].badge, label: STATUS[a.status].label },
                  ),
                )}
              </ul>
            )}
          </div>
        </>
      )}

      <TodayTasks today={today} />
    </section>
  )
}
