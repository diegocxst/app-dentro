import { useCallback, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { OfflineBanner } from '@/components/feedback/OfflineBanner'
import { SectionErrorBoundary } from '@/components/feedback/SectionErrorBoundary'
import { MobileMenu } from '@/components/layout/MobileMenu'
import { MobileTabBar } from '@/components/layout/MobileTabBar'
import { NewMenu } from '@/components/layout/NewMenu'
import { Sidebar } from '@/components/layout/Sidebar'
import { Topbar } from '@/components/layout/Topbar'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { useRevalidateOnNavigate } from '@/hooks/useRevalidateOnNavigate'
import { cn } from '@/lib/cn'
import { isAdminPath } from '@/lib/platformNotices'
import { readOnlyReason, showTrialWarning, trialState, trialWarningText } from '@/lib/plans'
import { newTicketHref, PREFILL } from '@/lib/support'
import { NoticesProvider } from '@/notices/NoticesProvider'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * Layout principal.
 * - Escritorio (≥1024 px): menú lateral `night` + barra superior.
 * - Móvil y tablet: barra superior compacta con ☰ (menú completo) + barra inferior + botón flotante "+ Nuevo".
 */
export function AppLayout({ children }: { children?: ReactNode }) {
  const { active, revalidate } = useWorkspace()
  const { pathname } = useLocation()
  // Si alguien guardó un cambio (horario, sucursales, datos de la clínica), al entrar a otra
  // sección se ve sin refrescar el navegador.
  useRevalidateOnNavigate(pathname, revalidate)
  // Hora de entrada (pureza de render); al navegar se revalida la clínica.
  const [now] = useState(() => new Date())
  const readOnly = active ? readOnlyReason(active.tenant, now) : null
  const trial = active ? trialState(active.tenant.trial_ends_at, now) : null
  // Días de prueba: la gerencia los ve siempre en Inicio; desde 7 días antes, como aviso en todo el panel.
  const manager = active?.role === 'owner' || active?.role === 'admin'
  const inTrial = manager && readOnly === null && trial !== null && trial.kind === 'trial' ? trial : null
  const trialWarning = inTrial && showTrialWarning(inTrial) ? inTrial.daysLeft : null
  const trialNote = inTrial && trialWarning === null && pathname === '/' ? inTrial : null
  // El menú móvil queda abierto solo en la ruta donde se abrió: al navegar se cierra solo.
  const [menuAt, setMenuAt] = useState<string | null>(null)
  const menuOpen = menuAt === pathname
  const closeMenu = useCallback(() => setMenuAt(null), [])
  // M15-B1: en dentro - Admin cambian los colores, la campana y el banner (sin avisos de la clínica).
  const admin = isAdminPath(pathname)
  return (
    <NoticesProvider>
      <div className={cn('flex min-h-dvh bg-surface text-ink', admin && 'zone-admin')} data-zone={admin ? 'admin' : undefined}>
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-violet focus:px-4 focus:py-2 focus:text-on-violet"
        >
          Saltar al contenido
        </a>
        <div className="hidden lg:block">
          <Sidebar />
        </div>
        <div className="flex min-w-0 grow flex-col">
          <Topbar onOpenMenu={() => setMenuAt(pathname)} menuOpen={menuOpen} admin={admin} />
          <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-480 grow px-4 pt-6 pb-44 outline-none md:px-6 lg:px-8 lg:pt-8 lg:pb-12">
            <div className="mb-6 empty:hidden">
              <OfflineBanner />
            </div>
            {!admin && readOnly === 'suspended' && (
              <Alert tone="warning" title="Tu clínica está en solo lectura" className="mb-6">
                Puedes consultar tu información, pero no hacer cambios. <Link to={newTicketHref(PREFILL.reactivate)} className="font-semibold text-violet">Escríbenos a soporte</Link> para reactivarla.
              </Alert>
            )}
            {!admin && readOnly === 'trial_expired' && (
              <Alert tone="warning" title="Tu prueba de 30 días terminó" className="mb-6">
                Tu clínica está en solo lectura: puedes consultar tu información, pero no hacer cambios. <Link to={newTicketHref(PREFILL.activatePlan)} className="font-semibold text-violet">Escríbenos</Link> para activar tu plan.
              </Alert>
            )}
            {trialNote && (
              <p className="mb-6 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
                <Badge tone="info">Prueba gratis</Badge>
                {trialWarningText(trialNote.daysLeft)} Termina el {trialNote.endsAt.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.
              </p>
            )}
            {!admin && trialWarning !== null && (
              <Alert tone="info" title={trialWarningText(trialWarning)} className="mb-6">
                Al terminar, tu clínica queda en solo lectura. <Link to={newTicketHref(PREFILL.choosePlan)} className="font-semibold text-violet">Escríbenos</Link> para elegir tu plan y seguir sin pausas.
              </Alert>
            )}
            <SectionErrorBoundary resetKey={pathname}>
              {children ?? <Outlet />}
            </SectionErrorBoundary>
          </main>
        </div>
        <MobileTabBar />
        {menuOpen && <MobileMenu onClose={closeMenu} />}
        <div data-tour="nuevo" hidden={admin} className="fixed right-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 lg:hidden">
          <NewMenu variant="fab" />
        </div>
      </div>
    </NoticesProvider>
  )
}
