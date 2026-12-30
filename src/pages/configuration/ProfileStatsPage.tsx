import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { PUBLIC_PROFILE_PATH } from '@/app/navigation'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { Spinner } from '@/components/ui/Spinner'
import { fetchProfileStats } from '@/data/publicProfile'
import { cn } from '@/lib/cn'
import { changeText, longDay, shortDay, SOURCES, STATS_PERIODS, type ProfileStats, type ProfileTotals, type StatsDay, type StatsPeriod } from '@/lib/profileStats'
import { SOCIAL_NETWORKS, type SocialNetwork } from '@/lib/publicProfile'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

type Loaded = { key: string; stats: ProfileStats | null }

const TILES: { id: keyof ProfileTotals; label: string; hint: string }[] = [
  { id: 'visits', label: 'Visitas', hint: 'Veces que abrieron tu perfil.' },
  { id: 'visitors', label: 'Visitantes distintos', hint: 'Navegadores diferentes.' },
  { id: 'whatsapp', label: 'Clics a WhatsApp', hint: 'Toques en el botón de WhatsApp.' },
  { id: 'leads', label: 'Solicitudes', hint: 'Personas que dejaron sus datos.' },
  { id: 'map', label: 'Clics en la dirección', hint: 'Abrieron el mapa.' },
  { id: 'social', label: 'Clics en redes', hint: 'Fueron a tus redes o a tu sitio.' },
  { id: 'share', label: 'Veces compartido', hint: 'Toques en «Compartir».' },
]

/** E6-A2: qué tanto se ve el perfil público y a cuántos mueve a contactar. Solo gerencia. */
export function ProfileStatsPage() {
  const tenantId = useWorkspace().active?.tenant_id
  // Solo al llegar con «Ver estadísticas» del perfil; desde el menú no hace falta.
  const fromProfile = (useLocation().state as { fromProfile?: boolean } | null)?.fromProfile === true
  const [days, setDays] = useState<StatsPeriod>(30)
  const [round, setRound] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${tenantId ?? ''}:${days}:${round}`

  useEffect(() => {
    if (!tenantId) return
    let alive = true
    fetchProfileStats(tenantId, days)
      .then((stats) => alive && setLoaded({ key, stats }))
      .catch(() => alive && setLoaded({ key, stats: null }))
    return () => {
      alive = false
    }
  }, [tenantId, days, key])

  const ready = loaded?.key === key
  return (
    <>
      <PageHeader eyebrow="Mi perfil" title="Estadísticas" description="Cuántas personas ven tu perfil público y cuántas te contactan." actions={fromProfile && <Link to={PUBLIC_PROFILE_PATH} className={buttonClasses('secondary')}>Regresar al perfil público</Link>} />
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices label="Periodo" value={days} options={STATS_PERIODS.map((d) => ({ value: d, label: `${d} días` }))} onChange={setDays} />
          <Button type="button" variant="ghost" loading={!ready} onClick={() => setRound((n) => n + 1)}>Actualizar</Button>
        </div>
        {!ready ? <Spinner /> : loaded.stats ? <Stats stats={loaded.stats} days={days} /> : <Alert tone="error">No pudimos cargar tus estadísticas. Toca «Actualizar».</Alert>}
      </div>
    </>
  )
}

function Stats({ stats, days }: { stats: ProfileStats; days: number }) {
  const { current, previous } = stats
  const networks = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((n) => stats.networks[n]).map((n) => `${SOCIAL_NETWORKS[n].label} ${stats.networks[n]}`)
  return (
    <>
      {!stats.since && (
        <Alert tone="info">
          Aún no hay visitas. <Link to={PUBLIC_PROFILE_PATH} className="font-semibold text-violet">Publica y comparte tu perfil</Link> para empezar a verlas aquí.
        </Alert>
      )}
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
        {TILES.map((t) => (
          <li key={t.id} className="min-w-0">
            <Card padding="sm" className="flex h-full flex-col gap-1">
              <span className="text-caption font-semibold text-ink-muted">{t.label}</span>
              <span className="font-display text-title font-bold">{current[t.id]}</span>
              <span className="text-caption text-ink-muted">{t.id === 'social' && networks.length > 0 ? networks.join(' · ') : t.hint}</span>
              {previous && <span className="text-caption font-medium text-ink">{changeText(current[t.id], previous[t.id], days)}</span>}
            </Card>
          </li>
        ))}
      </ul>
      {stats.since && !previous && <p className="m-0 text-caption text-ink-muted">Medimos desde el {longDay(stats.since)}. Compararemos con el periodo anterior cuando también esté completo.</p>}
      <Evolution days={stats.days} />
      <Sources stats={stats} />
      <details className="rounded-lg border border-border bg-surface-raised p-4 text-ui">
        <summary className="cursor-pointer font-semibold">Cómo se mide</summary>
        <ul className="mt-3 mb-0 flex list-disc flex-col gap-2 pl-5 text-ink-muted">
          <li>Si la misma persona vuelve en menos de 30 minutos, cuenta como una visita.</li>
          <li>No guardamos quién visita: ni nombre, ni conexión. Solo un número al azar de su navegador.</li>
          <li>Tus visitas no cuentan en el navegador donde abriste tu perfil con «Ver como cliente».</li>
          <li>Muchas visitas que llegan por WhatsApp aparecen como «Directo». Para reconocerlas, comparte con el botón «WhatsApp» de tu perfil.</li>
        </ul>
      </details>
    </>
  )
}

type Metric = 'visits' | 'contact'
const UNIT: Record<Metric, [string, string]> = { visits: ['visita', 'visitas'], contact: ['contacto', 'contactos'] }
const amount = (n: number, metric: Metric) => `${n} ${UNIT[metric][n === 1 ? 0 : 1]}`

/** Una columna por día. El dato del día se lee arriba al pasar, tocar o con las flechas; también hay tabla. */
function Evolution({ days }: { days: StatsDay[] }) {
  const [metric, setMetric] = useState<Metric>('visits')
  const [table, setTable] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const max = Math.max(1, ...days.map((d) => d[metric]))
  const total = days.reduce((sum, d) => sum + d[metric], 0)
  const day = picked === null ? null : days[picked]
  const reading = day ? `${longDay(day.day)}: ${amount(day[metric], metric)}` : `${amount(total, metric)} en el periodo`
  const move = (step: number) => setPicked((p) => Math.min(days.length - 1, Math.max(0, (p ?? days.length - (step < 0 ? 0 : 1)) + step)))

  return (
    <Section id="evolucion" title="Evolución por día" action={<Choices label="Qué ver" value={metric} options={[{ value: 'visits', label: 'Visitas' }, { value: 'contact', label: 'Contacto' }]} onChange={setMetric} />}>
      {metric === 'contact' && <p className="m-0 text-caption text-ink-muted">Clics a WhatsApp más solicitudes.</p>}
      {table ? (
        <div className="max-h-80 overflow-y-auto" tabIndex={0} role="region" aria-label="Tabla por día">
          <table className="w-full border-collapse text-ui">
            <thead><tr className="text-left text-caption text-ink-muted"><th className="py-2 font-medium">Día</th><th className="py-2 text-right font-medium">Visitas</th><th className="py-2 text-right font-medium">Contacto</th></tr></thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day} className="border-t border-border"><td className="py-2">{shortDay(d.day)}</td><td className="py-2 text-right tabular">{d.visits}</td><td className="py-2 text-right tabular">{d.contact}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-ui font-semibold" aria-live="polite">{reading}</p>
          <div className="flex gap-2">
            <div aria-hidden="true" className="flex h-44 flex-col justify-between text-right text-caption leading-none text-ink-muted tabular"><span>{max}</span><span>0</span></div>
            <div
              role="group"
              aria-label="Gráfica por día. Usa las flechas para leer cada día."
              tabIndex={0}
              onPointerLeave={() => setPicked(null)}
              onBlur={() => setPicked(null)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                move(e.key === 'ArrowLeft' ? -1 : 1)
              }}
              className="flex h-44 min-w-0 grow border-t border-b border-t-border border-b-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
            >
              {days.map((d, i) => (
                <div key={d.day} data-day={d.day} onPointerEnter={() => setPicked(i)} onPointerDown={() => setPicked(i)} className={cn('flex h-full min-w-0 flex-1 items-end justify-center px-px', picked === i && 'bg-lavender')}>
                  {d[metric] > 0 && <div className="w-full max-w-6 rounded-t-[4px] bg-violet" style={{ height: `${Math.max(2, (d[metric] / max) * 100)}%` }} />}
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="flex justify-between pl-6 text-caption text-ink-muted">
            <span>{shortDay(days[0]!.day)}</span>
            <span>{shortDay(days[days.length - 1]!.day)}</span>
          </div>
        </div>
      )}
      <button type="button" onClick={() => setTable((t) => !t)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-ui font-semibold text-violet">{table ? 'Ver como gráfica' : 'Ver como tabla'}</button>
    </Section>
  )
}

function Sources({ stats }: { stats: ProfileStats }) {
  const rows = SOURCES.map((s) => ({ ...s, total: stats.sources[s.id] ?? 0 }))
  const max = Math.max(1, ...rows.map((r) => r.total))
  return (
    <Section id="origen" title="De dónde llegan">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-ui">
            <span className="w-24 shrink-0">{r.label}</span>
            <span aria-hidden="true" className="h-3 min-w-0 grow">{r.total > 0 && <span className="block h-full rounded-r-[4px] bg-violet" style={{ width: `${(r.total / max) * 100}%` }} />}</span>
            <span className="w-10 shrink-0 text-right font-semibold tabular">{r.total}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card as="section" aria-labelledby={id} padding="sm" className="flex flex-col gap-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="m-0 text-subtitle">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  )
}

function Choices<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-md border border-border bg-surface-raised p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn('min-h-11 cursor-pointer rounded-sm border-0 px-3 text-ui font-semibold', o.value === value ? 'bg-lavender text-violet' : 'bg-transparent text-ink-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
