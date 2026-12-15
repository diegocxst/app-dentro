import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Badge } from '@/components/ui/Badge'
import { buttonClasses } from '@/components/ui/button-styles'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { listQuoteColumn, quoteStats, type QuoteCard } from '@/data/quotes'
import { quotesOpenTasks } from '@/data/tasks'
import { useDoctors } from '@/hooks/useDoctors'
import { useTeamMembers } from '@/hooks/useTeamMembers'
import { DEFAULT_TZ, todayIn, zonedParts, zonedToUtc } from '@/lib/agenda'
import { isTreating } from '@/lib/access'
import { cn } from '@/lib/cn'
import { followupTag, folioLabel, money, QUOTE_COLUMNS, type QuoteStats, type QuoteStatus } from '@/lib/quotes'
import { quoteTaskTag } from '@/lib/tasks'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'
import { QuotesList } from './QuotesList'

type Column = { rows: QuoteCard[]; total: number }
type OpenTask = Awaited<ReturnType<typeof quotesOpenTasks>>[number]
const VIEWS = [
  { id: 'kanban', label: 'Kanban' },
  { id: 'lista', label: 'Lista' },
] as const

/** P18 · Presupuestos con indicadores del mes, en Kanban o en lista (`?vista=lista`). */
export function QuotesPage() {
  const { active, branches, activeBranchId } = useWorkspace()
  const tz = branches.find((b) => b.id === activeBranchId)?.timezone ?? DEFAULT_TZ
  const doctors = useDoctors(active?.tenant_id)
  const team = useTeamMembers(active?.tenant_id)
  const isDoctor = isTreating(active?.role)
  const [doctorId, setDoctorId] = useState('')
  const [params, setParams] = useSearchParams()
  const view = params.get('vista') === 'lista' ? 'lista' : 'kanban'
  const [columns, setColumns] = useState<Record<QuoteStatus, Column> | null>(null)
  const [stats, setStats] = useState<QuoteStats | null>(null)
  // E4-B1: tareas pendientes de hoy o vencidas de cada tarjeta (si fallan, sin etiqueta).
  const [openTasks, setOpenTasks] = useState<OpenTask[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [now] = useState(() => Date.now())
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const tenantId = active?.tenant_id

  useEffect(() => {
    if (!tenantId) return
    let current = true
    const monthStart = zonedToUtc(`${todayIn(tz).slice(0, 8)}01`, '00:00', tz)
    const filter = doctorId ? { doctorId } : {}
    Promise.all([Promise.all(QUOTE_COLUMNS.map((c) => listQuoteColumn({ tenantId, status: c.value, ...filter }))), quoteStats(tenantId, monthStart, doctorId || undefined)]).then(
      ([cols, s]) => {
        if (!current) return
        setFailed(false)
        setColumns(Object.fromEntries(QUOTE_COLUMNS.map((c, i) => [c.value, cols[i]!])) as Record<QuoteStatus, Column>)
        setStats(s)
        const today = todayIn(tz)
        Promise.all(cols.map((col) => quotesOpenTasks(tenantId, col.rows.map((q) => q.id), today))).then(
          (r) => current && setOpenTasks(r.flat()),
          () => current && setOpenTasks([]),
        )
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, doctorId, tz, attempt])

  if (!active) return null
  const today = todayIn(tz)
  const nowTime = zonedParts(new Date(now), tz).time
  const taskTag = (id: string) => quoteTaskTag(openTasks.filter((t) => t.quote_id === id), today, nowTime)
  const doctorName = (id: string | null) => doctors.find((d) => d.id === id)?.name ?? ''
  const memberName = (id: string | null) => team.find((m) => m.id === id)?.name ?? ''
  const rate = stats && stats.decided > 0 ? `${Math.round((stats.won / stats.decided) * 100)}%` : '—'
  const kpis = [
    { label: 'Tasa de aceptación', value: rate, hint: 'Del mes, entre los ya decididos' },
    { label: 'En duda, por recuperar', value: stats ? money(stats.in_doubt_total) : '—', alert: Boolean(stats?.in_doubt_total) },
    { label: 'Ticket promedio', value: stats && stats.avg_ticket > 0 ? money(stats.avg_ticket) : '—', hint: 'Aceptados del mes' },
    { label: 'Cobrado en presupuestos', value: stats ? money(Number(stats.collected ?? 0)) : '—', hint: 'Anticipos y abonos del mes' },
  ]

  return (
    <>
      <PageHeader
        title="Presupuestos"
        description="Que ningún presupuesto se pierda. Muévelo de etapa desde su detalle."
        actions={
          active.tenant.status === 'active' && (
            <Link to="/presupuestos/nuevo" className={buttonClasses('primary')}>
              Nuevo presupuesto
            </Link>
          )
        }
      />

      {failed ? (
        <LoadError title="No pudimos cargar los presupuestos" onRetry={reload} />
      ) : !columns ? (
        <Skeleton className="h-96 w-full" label="Cargando presupuestos" />
      ) : (
        <div className="flex flex-col gap-6">
          <dl className="m-0 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {kpis.map((k) => (
              <div key={k.label} className="flex flex-col gap-1 rounded-lg border border-border bg-surface-raised p-4">
                <dt className="text-caption text-ink-muted">{k.label}</dt>
                <dd className={cn('m-0 font-display text-title', k.alert && 'text-warning')}>{k.value}</dd>
                {k.hint && <span className="text-caption text-ink-muted">{k.hint}</span>}
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-end justify-between gap-3">
            {!isDoctor ? (
              <div className="w-full sm:w-64">
                <Select
                  label="Doctor"
                  options={[{ value: '', label: 'Todos' }, ...doctors.map((d) => ({ value: d.id, label: d.name }))]}
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                />
              </div>
            ) : (
              <span />
            )}
            <div role="group" aria-label="Vista de presupuestos" className="inline-flex rounded-md border border-border bg-surface-raised p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => setParams(v.id === 'lista' ? { vista: 'lista' } : {}, { replace: true })}
                  className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold', view === v.id ? 'bg-violet text-on-violet' : 'text-ink-muted hover:text-ink')}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {view === 'lista' ? (
            <QuotesList key={doctorId} tenantId={active.tenant_id} doctorId={doctorId} doctorName={doctorName} memberName={memberName} />
          ) : (
          <div className="-mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
            <div className="grid snap-x snap-mandatory auto-cols-[minmax(260px,1fr)] grid-flow-col gap-3">
              {QUOTE_COLUMNS.map((c) => {
                const col = columns[c.value]
                const sum = col.rows.reduce((t, q) => t + Number(q.total), 0)
                return (
                  <section key={c.value} aria-label={c.label} className="flex snap-start flex-col gap-2 rounded-lg bg-surface p-2">
                    <header className="flex items-center gap-2 px-1 py-1">
                      <span aria-hidden="true" className={cn('size-2.5 rounded-pill', c.bar)} />
                      <h2 className="m-0 grow text-ui font-semibold">{c.label}</h2>
                      <span className="text-caption text-ink-muted">
                        {col.total}
                        {sum > 0 ? ` · ${money(sum)}` : ''}
                      </span>
                    </header>
                    {col.rows.length === 0 && <p className="m-0 px-1 py-3 text-caption text-ink-muted">Sin presupuestos.</p>}
                    <ul className="m-0 flex list-none flex-col gap-2 p-0">
                      {col.rows.map((q) => {
                        const tag = followupTag(q, now)
                        const tTag = taskTag(q.id)
                        return (
                          <li key={q.id}>
                            <Link to={`/presupuestos/${q.id}`} className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-raised p-3 hover:border-violet">
                              <span className="flex items-start justify-between gap-2">
                                <span className="text-ui font-semibold text-ink">{q.patientName}</span>
                                <span className="shrink-0 text-ui font-semibold text-ink">{Number(q.total) > 0 ? money(Number(q.total)) : '—'}</span>
                              </span>
                              <span className="text-caption text-ink-muted">
                                {[q.title || folioLabel(q.folio), doctorName(q.doctor_id)].filter(Boolean).join(' · ')}
                              </span>
                              {c.value === 'perdido' && q.lost_reason && <span className="line-clamp-2 text-caption text-ink-muted">{q.lost_reason}</span>}
                              {(tag || tTag) && (
                                <span className="flex flex-wrap gap-1.5">
                                  {tag && <Badge tone={tag.tone}>{tag.text}</Badge>}
                                  {tTag && <Badge tone={tTag.tone}>{tTag.text}</Badge>}
                                </span>
                              )}
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                    {col.total > col.rows.length && <p className="m-0 px-1 text-caption text-ink-muted">y {col.total - col.rows.length} más</p>}
                  </section>
                )
              })}
            </div>
          </div>
          )}
        </div>
      )}
    </>
  )
}
