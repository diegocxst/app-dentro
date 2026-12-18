import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Skeleton } from '@/components/ui/Skeleton'
import { listAppointments } from '@/data/agenda'
import { commissionSummary } from '@/data/commissions'
import { listPatients } from '@/data/patients'
import { quoteStats } from '@/data/quotes'
import { addDays, addMonths, DEFAULT_TZ, kindLabel, todayIn, weekStart, zonedParts, zonedToUtc } from '@/lib/agenda'
import { canSeeCommissions, seesMoney } from '@/lib/access'
import { periodFor } from '@/lib/commissions'
import { money as formatMoney, type QuoteStats } from '@/lib/quotes'
import { useWorkspace } from '@/workspace/workspace-context'

type Summary = {
  week: number
  patients: number
  /** null para el pasante: no ve montos ni presupuestos. */
  stats: QuoteStats | null
  /** Su comisión del mes; null para quien no tiene comisiones (pasante). */
  commission: number | null
  treatments: { name: string; count: number }[]
}

/** Lo que cuenta como atendido o por atender (sin canceladas ni faltas). */
const COUNTS = (status: string) => status !== 'cancelada' && status !== 'no_asistio'

/**
 * Resumen del doctor en Inicio (Ajustes-D): sus citas de la semana en todas las sucursales, sus pacientes,
 * sus presupuestos y comisiones del mes (no el pasante) y los tratamientos que más agenda. El servidor ya filtra
 * todo a lo suyo (RLS y `list_appointments`).
 */
export function DoctorSummary() {
  const { active, branches, activeBranchId } = useWorkspace()
  const tz = branches.find((b) => b.id === activeBranchId)?.timezone ?? DEFAULT_TZ
  const tenantId = active?.tenant_id
  const doctorId = active?.id
  const money = seesMoney(active?.role)
  const commissions = canSeeCommissions(active?.role)
  const today = todayIn(tz)
  const [data, setData] = useState<Summary | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // Sin sucursales todavía: se espera a que carguen (`list_appointments` las exige).
    if (!tenantId || !doctorId || branches.length === 0) return
    let current = true
    const week = weekStart(today)
    const weekEnd = addDays(week, 7)
    const month = `${today.slice(0, 8)}01`
    const monthEnd = addMonths(month, 1)
    const from = week < month ? week : month
    const to = weekEnd > monthEnd ? weekEnd : monthEnd
    const period = periodFor(today, 'mensual')
    Promise.all([
      Promise.all(branches.map((b) => listAppointments({ branchId: b.id, from: zonedToUtc(from, '00:00', tz), to: zonedToUtc(to, '00:00', tz) }))).then((r) => r.flat()),
      listPatients({ tenantId, page: 0 }),
      money ? quoteStats(tenantId, zonedToUtc(month, '00:00', tz), doctorId) : Promise.resolve(null),
      commissions ? commissionSummary(tenantId, period.from, period.to).then((rows) => rows.find((r) => r.doctor_id === doctorId)?.commission ?? 0) : Promise.resolve(null),
    ]).then(
      ([appts, patients, stats, commission]) => {
        if (!current) return
        const mine = appts.filter((a) => a.doctor_id === doctorId && COUNTS(a.status))
        const dateOf = (iso: string) => zonedParts(new Date(iso), tz).date
        const byTreatment = new Map<string, number>()
        for (const a of mine) {
          const d = dateOf(a.starts_at)
          if (d < month || d >= monthEnd) continue
          const name = a.treatment_name ?? kindLabel(a.kind)
          byTreatment.set(name, (byTreatment.get(name) ?? 0) + 1)
        }
        setFailed(false)
        setData({
          week: mine.filter((a) => {
            const d = dateOf(a.starts_at)
            return d >= week && d < weekEnd
          }).length,
          patients: patients.total,
          stats,
          commission,
          treatments: [...byTreatment].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5),
        })
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, doctorId, branches, money, commissions, today, tz, attempt])

  if (failed) return <LoadError title="No pudimos cargar tu resumen" onRetry={() => setAttempt((n) => n + 1)} />
  if (!data) return <Skeleton className="h-40 w-full" label="Cargando tu resumen" />

  const kpis = [
    { label: 'Citas esta semana', value: String(data.week), to: `/agenda?vista=semana` },
    { label: 'Mis pacientes', value: String(data.patients), to: '/pacientes' },
    ...(data.stats
      ? [
          { label: 'Presupuestos aceptados este mes', value: String(data.stats.won), to: '/presupuestos' },
          { label: 'En duda, por recuperar', value: formatMoney(data.stats.in_doubt_total), to: '/presupuestos' },
        ]
      : []),
    ...(data.commission === null ? [] : [{ label: 'Comisiones este mes', value: formatMoney(data.commission), to: '/doctores/comisiones' }]),
  ]

  return (
    <section aria-labelledby="mi-resumen" className="flex flex-col gap-4">
      <h2 id="mi-resumen" className="m-0 text-subtitle">
        Mi resumen
      </h2>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="relative flex flex-col gap-1 rounded-lg border border-border bg-surface-raised p-4 hover:border-violet">
            <dt className="text-caption text-ink-muted">
              <Link to={k.to} className="text-ink-muted no-underline after:absolute after:inset-0">
                {k.label}
              </Link>
            </dt>
            <dd className="m-0 font-display text-title tabular">{k.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-ui font-semibold">Tratamientos del mes</h3>
        {data.treatments.length === 0 ? (
          <p className="m-0 text-ui text-ink-muted">Aún no tienes citas este mes.</p>
        ) : (
          <ul aria-label="Tratamientos del mes" className="m-0 flex list-none flex-col p-0">
            {data.treatments.map((t) => (
              <li key={t.name} className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0">
                <span className="truncate text-ui">{t.name}</span>
                <span className="shrink-0 text-ui font-semibold tabular">{t.count === 1 ? '1 cita' : `${t.count} citas`}</span>
              </li>
            ))}
          </ul>
        )}
        {canSeeCommissions(active?.role) && (
          <Link to="/doctores/comisiones" className="text-ui font-semibold text-violet">
            Ver mis comisiones
          </Link>
        )}
      </div>
    </section>
  )
}
