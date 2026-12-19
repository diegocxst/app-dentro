import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { BrandLogo } from '@/brand/BrandLogo'
import { LoadError } from '@/components/feedback/LoadError'
import { SearchField } from '@/components/layout/SearchField'
import { SignOutButton } from '@/components/layout/SignOutButton'
import { PlatformBell, PlatformMessages } from '@/components/platform/PlatformBell'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { Skeleton } from '@/components/ui/Skeleton'
import { fetchPlatformOverview, fetchPlatformTenants, PLATFORM_PAGE, type PlatformOverview, type PlatformTenant } from '@/data/platform'
import { cn } from '@/lib/cn'
import {
  FILTER_LABEL,
  formatBytes,
  FREE_DB_BYTES,
  FREE_STORAGE_BYTES,
  PLAN_LABEL,
  platformStatus,
  usageShare,
  usageText,
  type PlatformFilter,
} from '@/lib/plans'
import { AppLayout } from '@/layouts/AppLayout'
import { NoticesProvider } from '@/notices/NoticesProvider'
import { PushPrompt } from '@/push/PushPrompt'
import { RequireClinic } from '@/workspace/RequireClinic'
import { useWorkspace } from '@/workspace/workspace-context'
import { PageHeader } from '../PageHeader'
import { PlatformAnnouncementsContent } from './PlatformAnnouncementsContent'
import { PlatformNoticesContent } from './PlatformNoticesContent'
import { PlatformSearchContent } from './PlatformSearchContent'
import { PlatformTicketContent, PlatformTicketsContent } from './PlatformTicketsContent'
import { PlatformVisitorContent, PlatformVisitorsContent } from './PlatformVisitorsContent'
import { TenantAdmin } from './TenantAdmin'

const LINKS = [
  { label: 'Panel de Supabase', href: 'https://supabase.com/dashboard/projects' },
  { label: 'hPanel de Hostinger', href: 'https://hpanel.hostinger.com/' },
] as const

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * «dentro - Admin» (M15-A): solo para el superadmin (Diego y Lalo). Con clínica propia se ve con el
 * menú (en otros colores, M15-B1); sin clínica, en una pantalla aparte. Solo conteos: nunca datos clínicos.
 * `view`: el resumen con las clínicas o los avisos de la plataforma (M15-B1).
 */
export function PlatformPage({ view = 'clinics' }: { view?: 'clinics' | 'notices' | 'tickets' | 'ticket' | 'announcements' | 'visitors' | 'visitor' | 'search' }) {
  const { state, active } = useWorkspace()
  if (state.status === 'loading') return <FullPageSpinner />
  if (state.status !== 'ready' || !state.isPlatformAdmin) return <Navigate to="/" replace />
  const content =
    view === 'notices' ? <PlatformNoticesContent /> : view === 'tickets' ? <PlatformTicketsContent /> : view === 'ticket' ? <PlatformTicketContent /> : view === 'announcements' ? <PlatformAnnouncementsContent /> : view === 'visitors' ? <PlatformVisitorsContent /> : view === 'visitor' ? <PlatformVisitorContent /> : view === 'search' ? <PlatformSearchContent /> : <AdminContent />
  // Con clínica propia: dentro del panel, con el menú. Sin clínica (p. ej. Lalo): pantalla aparte.
  if (active) {
    return (
      <RequireClinic>
        <AppLayout>{content}</AppLayout>
        {/* El superadmin entra primero aquí, no a Inicio (M15-B1). */}
        <PushPrompt />
      </RequireClinic>
    )
  }
  return (
    <NoticesProvider>
      <PushPrompt />
      <div className="zone-admin min-h-dvh bg-surface text-ink">
        <header className="relative flex flex-wrap items-center gap-4 bg-night px-4 py-3 text-on-night md:px-6 lg:px-8">
          <Link to="/plataforma" aria-label="dentro - Admin, inicio" className="flex items-center gap-3 text-on-night no-underline">
            <BrandLogo width={96} variant="negative" />
            <span className="text-ui font-semibold">Admin</span>
          </Link>
          <nav aria-label="dentro - Admin" className="flex flex-wrap items-center gap-1">
            <Link to="/plataforma" className="rounded-nav px-3 py-2 text-ui text-on-night no-underline hover:bg-night-raised">
              Clínicas
            </Link>
            <Link to="/plataforma/tickets" className="rounded-nav px-3 py-2 text-ui text-on-night no-underline hover:bg-night-raised">
              Tickets de soporte
            </Link>
            <Link to="/plataforma/mensajes" className="rounded-nav px-3 py-2 text-ui text-on-night no-underline hover:bg-night-raised">
              Mensajes de visitantes
            </Link>
            <Link to="/plataforma/anuncios" className="rounded-nav px-3 py-2 text-ui text-on-night no-underline hover:bg-night-raised">
              Anuncios
            </Link>
          </nav>
          <SearchField admin className="min-w-60 grow basis-60" />
          <PlatformMessages />
          <PlatformBell />
          <SignOutButton tone="night" />
        </header>
        <main id="contenido" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 md:px-6 lg:px-8">
          {content}
        </main>
      </div>
    </NoticesProvider>
  )
}

function AdminContent() {
  const [params] = useSearchParams()
  const search = params.get('buscar') ?? ''
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="dentro - Admin"
        title="Clínicas de dentro"
        description="Plan, prueba y uso de cada clínica. Solo conteos: aquí no se ven datos de pacientes."
      />
      <Overview />
      {/* Un aviso abre la clínica: la lista empieza buscándola por nombre. */}
      <TenantList key={search} initialSearch={search} />
    </div>
  )
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const { percent, warn } = usageShare(used, limit)
  return (
    <Card as="section" aria-label={label} className="flex flex-col gap-2">
      <span className="text-caption text-ink-muted">{label}</span>
      <span className="text-subtitle tabular">
        {formatBytes(used)} <span className="text-ui font-normal text-ink-muted">de {formatBytes(limit)}</span>
      </span>
      <div
        role="meter"
        aria-label={`${label}: ${percent} %`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-pill bg-border"
      >
        <div className={cn('h-full rounded-pill', warn ? 'bg-warning' : 'bg-violet')} style={{ width: `${percent}%` }} />
      </div>
      {warn && <span className="text-caption font-semibold text-warning">Pasó del 80 %: es momento de revisar el plan de pago.</span>}
    </Card>
  )
}

function Overview() {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ data: PlatformOverview | null; failed: boolean }>({ data: null, failed: false })

  useEffect(() => {
    let current = true
    fetchPlatformOverview().then(
      (data) => current && setState({ data, failed: false }),
      () => current && setState({ data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [attempt])

  if (state.failed) return <LoadError title="No pudimos cargar el resumen" onRetry={() => setAttempt((n) => n + 1)} />
  const d = state.data
  if (!d) return <Skeleton className="h-40 w-full" label="Cargando el resumen" />
  const maxWeek = Math.max(1, ...d.weeks.map((w) => w.tenants))
  return (
    <section aria-label="Resumen" className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Meter label="Base de datos" used={d.db_bytes} limit={FREE_DB_BYTES} />
        <Meter label="Documentos" used={d.storage_bytes} limit={FREE_STORAGE_BYTES} />
        <Card as="section" aria-label="Usuarios" className="flex flex-col gap-1">
          <span className="text-caption text-ink-muted">Usuarios</span>
          <span className="text-title tabular">{d.users}</span>
          <span className="text-caption text-ink-muted">{d.tenants === 1 ? '1 clínica' : `${d.tenants} clínicas`}</span>
        </Card>
        <Card as="section" aria-label="Clínicas por estatus" className="flex flex-col gap-1 text-ui">
          <span className="text-caption text-ink-muted">Clínicas por estatus</span>
          <span>
            En prueba <strong className="tabular">{d.in_trial}</strong> · Vencidas <strong className="tabular">{d.trial_expired}</strong>
          </span>
          <span>
            Activas <strong className="tabular">{d.active}</strong> · Suspendidas <strong className="tabular">{d.suspended}</strong>
          </span>
          <span>
            Canceladas <strong className="tabular">{d.cancelled}</strong>
          </span>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card as="section" aria-label="Clínicas nuevas por semana" className="flex flex-col gap-3">
          <span className="text-caption text-ink-muted">Clínicas nuevas por semana</span>
          <ol className="m-0 flex h-24 list-none items-end gap-2 p-0">
            {d.weeks.map((w) => (
              <li key={w.week} className="flex grow flex-col items-center gap-1" aria-label={`Semana del ${shortDate(w.week)}: ${w.tenants}`}>
                <span className="text-label tabular text-ink-muted">{w.tenants}</span>
                <span className="w-full rounded-t-sm bg-violet" style={{ height: `${Math.max(2, (w.tenants / maxWeek) * 56)}px` }} />
              </li>
            ))}
          </ol>
          <span className="text-label text-ink-muted">Últimas 8 semanas, de lunes a domingo.</span>
        </Card>
        <Card as="section" aria-label="Monitoreo" className="flex flex-col gap-2">
          <span className="text-caption text-ink-muted">Monitoreo</span>
          <p className="m-0 text-caption text-ink-muted">Hostinger no deja leer su uso desde la app: revísalo en su panel.</p>
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="text-ui font-medium text-violet">
              {l.label}
            </a>
          ))}
        </Card>
      </div>
    </section>
  )
}

function TenantList({ initialSearch = '' }: { initialSearch?: string }) {
  const [search, setSearch] = useState(initialSearch)
  const [query, setQuery] = useState(initialSearch)
  const [filter, setFilter] = useState<PlatformFilter>('all')
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const key = `${query}|${filter}|${page}|${attempt}`
  const [state, setState] = useState<{ key: string; total: number; rows: PlatformTenant[]; failed: boolean }>({ key: '', total: 0, rows: [], failed: false })
  const [now] = useState(() => new Date())

  useEffect(() => {
    let current = true
    fetchPlatformTenants({ search: query, filter, page }).then(
      (r) => current && setState({ key, total: r.total, rows: r.rows, failed: false }),
      () => current && setState({ key, total: 0, rows: [], failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, query, filter, page])

  const ready = state.key === key
  const pages = Math.max(1, Math.ceil(state.total / PLATFORM_PAGE))

  return (
    <section aria-label="Clínicas" className="flex flex-col gap-4">
      <form
        role="search"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(0)
          setQuery(search.trim())
        }}
      >
        <div className="min-w-60 grow">
          <Input label="Buscar clínica" placeholder="Nombre, dirección o correo" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120} />
        </div>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
        <div className="w-48">
          <Select
            label="Mostrar"
            value={filter}
            options={(Object.keys(FILTER_LABEL) as PlatformFilter[]).map((f) => ({ value: f, label: FILTER_LABEL[f] }))}
            onChange={(e) => {
              setPage(0)
              setFilter(e.target.value as PlatformFilter)
            }}
          />
        </div>
      </form>

      {ready && state.failed ? (
        <LoadError title="No pudimos cargar las clínicas" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !ready && state.rows.length === 0 ? (
        // Al recargar después de un cambio se deja la lista (y el aviso «Listo») a la vista.
        <Skeleton className="h-40 w-full" label="Cargando clínicas" />
      ) : state.rows.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">No hay clínicas con esos datos.</p>
      ) : (
        <>
          <p className="m-0 text-caption text-ink-muted">{state.total === 1 ? '1 clínica' : `${state.total} clínicas`}</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {state.rows.map((t) => (
              <li key={t.id}>
                <TenantCard
                  tenant={t}
                  now={now}
                  open={open === t.id}
                  onToggle={() => setOpen(open === t.id ? null : t.id)}
                  onChanged={() => setAttempt((n) => n + 1)}
                />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Páginas" className="flex items-center gap-3">
              <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span className="text-caption text-ink-muted">
                Página {page + 1} de {pages}
              </span>
              <Button variant="secondary" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd className="m-0 text-ui tabular">{value}</dd>
    </div>
  )
}

function TenantCard({ tenant: t, now, open, onToggle, onChanged }: { tenant: PlatformTenant; now: Date; open: boolean; onToggle: () => void; onChanged: () => void }) {
  const status = platformStatus(t, now)
  return (
    <Card as="article" aria-label={t.display_name} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 grow flex-col gap-0.5">
          <h2 className="m-0 text-subtitle break-words">{t.display_name}</h2>
          <span className="text-caption text-ink-muted break-all">
            {t.owner_name || 'Sin nombre'}
            {t.owner_email ? ` · ${t.owner_email}` : ''} · dentro.mx/{t.slug}
          </span>
        </div>
        <Badge tone="violet">{PLAN_LABEL[t.kind]}</Badge>
        <Badge tone={status.tone === 'danger' ? 'error' : status.tone}>{status.label}</Badge>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Doctores" value={usageText(t.doctors)} />
        <Stat label="Equipo" value={usageText(t.staff)} />
        <Stat label="Pasantes" value={usageText(t.interns)} />
        <Stat label="Sucursales" value={usageText(t.branches)} />
        <Stat label="Usuarios" value={String(t.users)} />
        <Stat label="Pacientes" value={String(t.patients)} />
        <Stat label="Citas (30 días)" value={String(t.appointments_30d)} />
        <Stat label="Documentos" value={formatBytes(t.storage_bytes)} />
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 grow basis-60 text-caption break-words text-ink-muted">
          Alta {shortDate(t.created_at)}
          {t.referred_by ? ` · Recomendó: ${t.referred_by}` : ''}
          {t.last_activity ? ` · Último movimiento ${shortDate(t.last_activity)}` : ''}
        </span>
        <Button variant="secondary" size="sm" aria-expanded={open} onClick={onToggle}>
          {open ? 'Cerrar' : 'Administrar'}
        </Button>
      </div>
      {open && <TenantAdmin tenant={t} now={now} onChanged={onChanged} />}
    </Card>
  )
}
