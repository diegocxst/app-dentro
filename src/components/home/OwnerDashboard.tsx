import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { buttonClasses } from '@/components/ui/button-styles'
import { ownerDashboard } from '@/data/dashboard'
import { canSeeCommissions } from '@/lib/access'
import { cn } from '@/lib/cn'
import {
  actionPhrase,
  changeNote,
  daysLabel,
  initials,
  percent,
  periodPhrase,
  PERIODS,
  sinceLabel,
  STAGE_ROWS,
  type DashboardPeriod,
  type OwnerDashboard as Dashboard,
} from '@/lib/dashboard'
import { folioLabel, money } from '@/lib/quotes'
import { useWorkspace } from '@/workspace/workspace-context'

type Kpi = { label: string; value: string; note: string; tone: BadgeTone; to: string }

/**
 * «Cómo va tu clínica» (E5 · M9, maqueta Main.dc.html; antes «Tu negocio, por dentro», que
 * ahora titula la cabecera de Inicio, Diego 2026-12-17): frase de acción, 4 números,
 * embudo de presupuestos, presupuestos sin seguimiento y cobrado por doctor. Todo viene
 * calculado del servidor (`owner_dashboard`); recepción lo recibe sin montos.
 */
export function OwnerDashboard() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [period, setPeriod] = useState<DashboardPeriod>('month')
  const [data, setData] = useState<Dashboard | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    ownerDashboard(tenantId, period).then(
      (d) => {
        if (!current) return
        setFailed(false)
        setData(d)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, period, attempt])

  const shown = data && data.period === period ? data : null

  return (
    <section aria-labelledby="tu-negocio" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="tu-negocio" className="m-0 text-subtitle">
          Cómo va tu clínica
        </h2>
        <div role="group" aria-label="Periodo" className="inline-flex rounded-md border border-border bg-surface-raised p-1">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={period === p.value}
              onClick={() => setPeriod(p.value)}
              className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold', period === p.value ? 'bg-violet text-on-violet' : 'text-ink-muted hover:text-ink')}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {failed ? (
        <LoadError title="No pudimos cargar tu negocio" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !shown ? (
        <Skeleton className="h-64 w-full" label="Cargando tu negocio" />
      ) : (
        <Body d={shown} commissions={canSeeCommissions(active?.role)} />
      )}
    </section>
  )
}

function Body({ d, commissions }: { d: Dashboard; commissions: boolean }) {
  const when = periodPhrase(d.period)
  const noShowPct = percent(d.no_shows.count, d.no_shows.of)
  const kpis: Kpi[] = []
  if (d.collected) {
    const note = changeNote(d, d.collected.amount, d.collected.prev_amount)
    kpis.push({ label: `Cobrado ${when}`, value: money(d.collected.amount), note: note.text, tone: note.tone, to: '/cobros' })
  }
  if (d.open) {
    kpis.push({ label: 'Presupuestos por cerrar', value: money(d.open.amount), note: d.open.count === 1 ? '1 abierto' : `${d.open.count} abiertos`, tone: 'violet', to: '/presupuestos' })
  }
  kpis.push({
    label: `Inasistencias ${when}`,
    value: String(d.no_shows.count),
    note: d.no_shows.of === 0 ? 'Sin citas pasadas' : `${noShowPct}% de las citas`,
    tone: d.no_shows.count > 0 ? 'error' : 'neutral',
    to: '/agenda',
  })
  if (d.receivable) {
    kpis.push({ label: 'Saldos por cobrar', value: money(d.receivable.amount), note: d.receivable.patients === 1 ? '1 paciente' : `${d.receivable.patients} pacientes`, tone: 'warning', to: '/cobros?vista=saldos' })
  }

  return (
    <div className="flex flex-col gap-4">
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="relative flex flex-col gap-2 rounded-lg border border-border bg-surface-raised p-5 hover:border-violet">
            <dt className="text-ui text-ink-muted">
              <Link to={k.to} className="text-ink-muted no-underline after:absolute after:inset-0">
                {k.label}
              </Link>
            </dt>
            <dd className="m-0 flex flex-col items-start gap-2">
              <span className="font-display text-title tabular">{k.value}</span>
              <Badge tone={k.tone}>{k.note}</Badge>
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_480px] flex-col gap-4">
          {d.funnel && d.stages && <Stages f={d.funnel} stages={d.stages} when={when} />}
          <Followup d={d} />
        </div>
        {d.doctors && (
          <section aria-labelledby="cobrado-doctor" className="flex min-w-0 flex-[1_1_280px] flex-col gap-3 rounded-lg border border-border bg-surface-raised p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="cobrado-doctor" className="m-0 text-ui font-semibold">
                Cobrado por doctor
              </h3>
              {commissions && (
                <Link to="/doctores/comisiones" className="text-ui font-semibold text-violet">
                  Comisiones
                </Link>
              )}
            </div>
            {d.doctors.length === 0 ? (
              <p className="m-0 text-ui text-ink-muted">Sin cobros aplicados a presupuestos {when}.</p>
            ) : (
              <ul aria-label="Cobrado por doctor" className="m-0 flex list-none flex-col gap-3 p-0">
                {d.doctors.map((doc) => (
                  <li key={doc.doctor_id ?? 'sin-doctor'} className="flex flex-col gap-1.5">
                    <div className="flex justify-between gap-2 text-ui">
                      <span className="truncate">{doc.name ?? 'Sin doctor'}</span>
                      <strong className="tabular">{money(doc.amount)}</strong>
                    </div>
                    <div aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-lavender">
                      <div className="h-2 rounded-pill bg-violet" style={{ width: `${percent(doc.amount, d.doctors![0]!.amount)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function Stages({ f, stages, when }: { f: NonNullable<Dashboard['funnel']>; stages: NonNullable<Dashboard['stages']>; when: string }) {
  return (
    <section aria-labelledby="embudo" className="flex flex-col gap-4 rounded-lg border border-border bg-surface-raised p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="embudo" className="m-0 text-ui font-semibold">
          Presupuestos {when}
        </h3>
        <span className="text-caption text-ink-muted">
          {f.presented} {f.presented === 1 ? 'presentado' : 'presentados'} · {percent(f.accepted, f.presented)}% aceptados
        </span>
      </div>
      {STAGE_ROWS.map((row) => {
        const st = stages[row.key]
        return (
          <section key={row.key} aria-label={`${row.label} (${st.count})`} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <h4 className="m-0 text-ui font-semibold">
                {row.label} <span className="text-ink-muted">({st.count})</span>
              </h4>
              {st.count > st.items.length && (
                <Link to="/presupuestos" className="text-caption font-semibold text-violet">
                  Ver más
                </Link>
              )}
            </div>
            {st.items.length === 0 ? (
              <p className="m-0 text-caption text-ink-muted">Ninguno {when}.</p>
            ) : (
              <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2 p-0">
                {st.items.map((q) => (
                  <li key={q.quote_id}>
                    <Link
                      to={`/presupuestos/${q.quote_id}`}
                      aria-label={`${folioLabel(q.folio)} · ${q.patient} · ${money(q.total)}`}
                      className="flex h-full flex-col gap-0.5 rounded-md border border-border bg-surface p-3 text-ink no-underline hover:border-violet"
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-caption text-ink-muted">{folioLabel(q.folio)}</span>
                        <span className="text-ui font-semibold tabular">{money(q.total)}</span>
                      </span>
                      <span className="truncate text-ui font-semibold">{q.patient}</span>
                      <span className="truncate text-caption text-ink-muted">
                        {[q.title, q.status === 'en_tratamiento' ? 'En tratamiento' : q.status === 'terminado' ? 'Terminado' : null, sinceLabel(q.days)].filter(Boolean).join(' · ')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </section>
  )
}

function Followup({ d }: { d: Dashboard }) {
  const { items, count } = d.followup
  return (
    <section aria-labelledby="sin-seguimiento" className="flex flex-col gap-2 rounded-lg border border-border bg-surface-raised p-5">
      <h3 id="sin-seguimiento" className="m-0 text-ui font-semibold">
        Presupuestos sin seguimiento
      </h3>
      {/* E5-B: la frase de acción y la lista van juntas (Diego, 2026-12-15). */}
      <div className="flex flex-wrap items-center gap-3 rounded-md bg-lavender px-4 py-3">
        <p className="m-0 min-w-0 flex-[1_1_240px] text-ui">{actionPhrase(d.followup)}</p>
        <Link to="/presupuestos" className={buttonClasses('primary', 'sm')}>
          Ver presupuestos
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="m-0 text-caption text-ink-muted">Aparece aquí un presupuesto presentado o en duda con 3 días sin seguimiento y sin tarea agendada.</p>
      ) : (
        <ul aria-label="Presupuestos sin seguimiento" className="m-0 flex list-none flex-col p-0">
          {items.map((q) => (
            <li key={q.quote_id} className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-lavender text-caption font-bold text-violet">
                {initials(q.patient)}
              </span>
              <div className="flex min-w-0 flex-[1_1_180px] flex-col">
                <span className="truncate text-ui font-semibold">{q.patient}</span>
                <span className="truncate text-caption text-ink-muted">
                  {[q.title || folioLabel(q.folio), q.doctor].filter(Boolean).join(' · ')}
                </span>
              </div>
              {q.total !== null && <span className="text-ui font-semibold tabular">{money(q.total)}</span>}
              <Badge tone={q.days >= 7 ? 'error' : 'warning'}>{daysLabel(q.days)}</Badge>
              <Link to={`/presupuestos/${q.quote_id}`} className={buttonClasses('secondary', 'sm')} aria-label={`Dar seguimiento a ${folioLabel(q.folio)} de ${q.patient}`}>
                Dar seguimiento
              </Link>
            </li>
          ))}
        </ul>
      )}
      {count > items.length && (
        <p className="m-0 text-caption text-ink-muted">
          Y {count - items.length} más en Presupuestos.
        </p>
      )}
    </section>
  )
}
