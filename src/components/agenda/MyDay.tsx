import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BrandWord } from '@/brand/BrandWord'
import { LoadError } from '@/components/feedback/LoadError'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { TodayTasks } from '@/components/tasks/TodayTasks'
import { listAppointments, type AgendaItem } from '@/data/agenda'
import { commissionSummary } from '@/data/commissions'
import { countNewLeads } from '@/data/leads'
import { paymentStats } from '@/data/payments'
import { canSeeCommissions, canSeeSection, isTreating } from '@/lib/access'
import { money } from '@/lib/quotes'
import { addDays, DEFAULT_TZ, dayLabel, kindLabel, STATUS, todayIn, zonedParts, zonedToUtc } from '@/lib/agenda'
import { useWorkspace } from '@/workspace/workspace-context'

/** Citas que se ven en Inicio: las más cercanas; el resto, en la agenda (E4-B2). */
export const NEXT_SHOWN = 4
const GRID = 'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 p-0'

/**
 * Inicio (Diego, 2026-12-17): cabecera en morado «Tu negocio, por dentro» con la fecha y
 * «Mi día»: citas de hoy (y las que faltan por confirmar), leads nuevos, tareas de hoy y
 * cobrado hoy (gerencia y recepción) o comisiones de hoy (doctores). Después `between`
 * (anuncios y, en el primer uso, la guía) y en columnas: citas sin marcar llegada, las
 * siguientes y «Tareas de hoy» (maqueta Movil-MiDia, E4-B2, M8-A). `greeting` va bajo la fecha.
 */
export function MyDay({ greeting, between }: { greeting?: ReactNode; between?: ReactNode }) {
  const { branches, activeBranchId, active } = useWorkspace()
  const tenantId = active?.tenant_id
  const role = active?.role
  const seesLeads = canSeeSection(role, 'leads')
  // «Cobrado hoy»: quien ve los totales de Cobros (payment_stats). Doctores: sus comisiones.
  const seesCollected = role === 'owner' || role === 'admin' || role === 'reception'
  const seesCommissions = isTreating(role) && canSeeCommissions(role)
  const branch = branches.find((b) => b.id === activeBranchId) ?? null
  const tz = branch?.timezone ?? DEFAULT_TZ
  const today = todayIn(tz)
  const [items, setItems] = useState<AgendaItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [now] = useState(() => Date.now())
  const [tasks, setTasks] = useState<number | null>(null)
  const [leads, setLeads] = useState<number | null>(null)
  const [cash, setCash] = useState<{ key: string; amount: number } | null>(null)
  const onTasks = useCallback((n: number) => setTasks(n), [])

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

  useEffect(() => {
    if (!tenantId || !seesLeads) return
    let current = true
    countNewLeads(tenantId).then(
      (n) => current && setLeads(n),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId, seesLeads])

  const cashKey = `${tenantId}|${today}|${tz}|${seesCollected ? 'c' : seesCommissions ? 'm' : ''}`
  useEffect(() => {
    if (!tenantId || !(seesCollected || seesCommissions)) return
    let current = true
    const load = seesCollected
      ? paymentStats(tenantId, zonedToUtc(today, '00:00', tz), zonedToUtc(`${today.slice(0, 8)}01`, '00:00', tz)).then((s) => s.today)
      : commissionSummary(tenantId, today, today).then((rows) => rows.find((r) => r.doctor_id === active?.id)?.commission ?? 0)
    load.then(
      (amount) => current && setCash({ key: cashKey, amount }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId, today, tz, seesCollected, seesCommissions, active?.id, cashKey])
  const cashValue = cash && cash.key === cashKey ? money(cash.amount) : '–'
  const tiles = 2 + (seesLeads ? 1 : 0) + (seesCollected || seesCommissions ? 1 : 0)

  const active_ = (items ?? []).filter((a) => a.status !== 'cancelada')
  const pending = active_.filter((a) => a.status === 'programada' && new Date(a.ends_at).getTime() >= now)
  const next = active_.filter((a) => new Date(a.ends_at).getTime() >= now && a.status !== 'no_asistio')
  // Ya terminaron y nadie marcó «Llegó» ni «No asistió» (E4-B2): que no se pierdan de vista.
  const unmarked = active_.filter((a) => new Date(a.ends_at).getTime() < now && (a.status === 'programada' || a.status === 'confirmada'))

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

  const tile = 'relative flex min-w-0 flex-col gap-0.5 rounded-lg bg-white/12 p-3 transition-colors hover:bg-white/20 sm:p-4'
  const label = 'text-caption font-medium text-on-violet/85 no-underline after:absolute after:inset-0'
  const value = (n: number | null) => (n === null ? '–' : n)

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 rounded-lg bg-violet p-5 text-on-violet shadow-fab sm:p-6">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[22px] leading-7 font-bold md:text-title">
            Tu negocio, por <BrandWord onBrand />
          </h1>
          <p className="m-0 text-ui text-on-violet/85">{[dayLabel(today), branch?.name].filter(Boolean).join(' · ')}</p>
          {greeting && <p className="m-0 text-ui font-semibold">{greeting}</p>}
        </div>
        {branch && (
          <section aria-labelledby="mi-dia" className="flex flex-col gap-2">
            <h2 id="mi-dia" className="m-0 text-label tracking-[0.06em] text-on-violet/85 uppercase">
              Mi día
            </h2>
            <dl className={`m-0 grid grid-cols-2 gap-2 sm:gap-3 ${tiles === 4 ? 'lg:grid-cols-4' : tiles === 3 ? 'sm:grid-cols-3' : ''}`}>
              <div className={tile}>
                <dt>
                  <Link to={agendaToday} className={label}>
                    Citas de hoy
                  </Link>
                </dt>
                <dd className="m-0 font-display text-title">{items === null ? '–' : active_.length}</dd>
                {pending.length > 0 && (
                  <dd className="relative z-10 m-0 text-caption">
                    <Link to={agendaToday} className="font-semibold text-on-violet underline-offset-2 hover:underline">
                      {pending.length === 1 ? '1 sin confirmar' : `${pending.length} sin confirmar`}
                    </Link>
                  </dd>
                )}
              </div>
              {seesLeads && (
                <div className={tile}>
                  <dt>
                    <Link to="/leads" className={label}>
                      Leads nuevos
                    </Link>
                  </dt>
                  <dd className="m-0 font-display text-title">{value(leads)}</dd>
                </div>
              )}
              <div className={tile}>
                <dt>
                  <Link to="/seguimientos" className={label}>
                    Tareas de hoy
                  </Link>
                </dt>
                <dd className="m-0 font-display text-title">{value(tasks)}</dd>
              </div>
              {(seesCollected || seesCommissions) && (
                <div className={tile}>
                  <dt>
                    <Link to={seesCollected ? '/cobros' : '/doctores/comisiones'} className={label}>
                      {seesCollected ? 'Cobrado hoy' : 'Comisiones hoy'}
                    </Link>
                  </dt>
                  <dd className="m-0 truncate font-display text-title tabular">{cashValue}</dd>
                </div>
              )}
            </dl>
          </section>
        )}
      </header>

      {between}

      {branch && (
        <section
          aria-label="Citas y tareas de hoy"
          className={`grid items-start gap-6 md:grid-cols-2 ${items !== null && !failed && unmarked.length > 0 ? 'lg:grid-cols-3' : ''}`}
        >
          {failed ? (
            <LoadError title="No pudimos cargar tus citas de hoy" onRetry={() => setAttempt((n) => n + 1)} />
          ) : items === null ? (
            <Skeleton className="h-32 w-full" label="Cargando tus citas de hoy" />
          ) : (
            <>
              {unmarked.length > 0 && (
                <div className="flex min-w-0 flex-col gap-2">
                  <h3 className="m-0 text-ui font-semibold">Falta marcar si llegó</h3>
                  <ul aria-label="Falta marcar si llegó" className={GRID}>
                    {unmarked.map((a) => card(a, { tone: 'warning', label: '¿Llegó?' }))}
                  </ul>
                </div>
              )}

              <div className="flex min-w-0 flex-col gap-2">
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

          <TodayTasks today={today} onTotal={onTasks} />
        </section>
      )}
    </div>
  )
}
