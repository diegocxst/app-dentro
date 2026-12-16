import { useCallback, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { OfflineBanner } from '@/components/feedback/OfflineBanner'
import { SectionErrorBoundary } from '@/components/feedback/SectionErrorBoundary'
import { MobileMenu } from '@/components/layout/MobileMenu'
import { MobileTabBar } from '@/components/layout/MobileTabBar'
import { NewMenu } from '@/components/layout/NewMenu'
import { Sidebar } from '@/components/layout/Sidebar'
import { Topbar } from '@/components/layout/Topbar'
import { Alert } from '@/components/ui/Alert'
import { useRevalidateOnNavigate } from '@/hooks/useRevalidateOnNavigate'
import { readOnlyReason, showTrialWarning, trialState, trialWarningText } from '@/lib/plans'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * Layout principal.
 * - Escritorio (≥1024 px): menú lateral `night` + barra superior.
 * - Móvil y tablet: barra superior compacta con ☰ (menú completo) + barra inferior + botón flotante "+ Nuevo".
 */
export function AppLayout() {
  const { active, revalidate } = useWorkspace()
  const { pathname } = useLocation()
  // Si alguien guardó un cambio (horario, sucursales, datos de la clínica), al entrar a otra
  // sección se ve sin refrescar el navegador.
  useRevalidateOnNavigate(pathname, revalidate)
  // Hora de entrada (pureza de render); al navegar se revalida la clínica.
  const [now] = useState(() => new Date())
  const readOnly = active ? readOnlyReason(active.tenant, now) : null
  const trial = active ? trialState(active.tenant.trial_ends_at, now) : null
  const trialWarning = active?.role === 'owner' && readOnly === null && trial !== null && trial.kind === 'trial' && showTrialWarning(trial) ? trial.daysLeft : null
  // El menú móvil queda abierto solo en la ruta donde se abrió: al navegar se cierra solo.
  const [menuAt, setMenuAt] = useState<string | null>(null)
  const menuOpen = menuAt === pathname
  const closeMenu = useCallback(() => setMenuAt(null), [])
  return (
    <div className="flex min-h-dvh bg-surface text-ink">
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
        <Topbar onOpenMenu={() => setMenuAt(pathname)} menuOpen={menuOpen} />
        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-480 grow px-4 pt-6 pb-44 outline-none md:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          <div className="mb-6 empty:hidden">
            <OfflineBanner />
          </div>
          {readOnly === 'suspended' && (
            <Alert tone="warning" title="Tu clínica está en solo lectura" className="mb-6">
              Puedes consultar tu información, pero no hacer cambios. Escríbenos a soporte para reactivarla.
            </Alert>
          )}
          {readOnly === 'trial_expired' && (
            <Alert tone="warning" title="Tu prueba de 30 días terminó" className="mb-6">
              Tu clínica está en solo lectura: puedes consultar tu información, pero no hacer cambios. Escríbenos para activar tu plan.
            </Alert>
          )}
          {trialWarning !== null && (
            <Alert tone="info" title={trialWarningText(trialWarning)} className="mb-6">
              Al terminar, tu clínica queda en solo lectura. Escríbenos para elegir tu plan y seguir sin pausas.
            </Alert>
          )}
          <SectionErrorBoundary resetKey={pathname}>
            <Outlet />
          </SectionErrorBoundary>
        </main>
      </div>
      <MobileTabBar />
      {menuOpen && <MobileMenu onClose={closeMenu} />}
      <div data-tour="nuevo" className="fixed right-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 lg:hidden">
        <NewMenu variant="fab" />
      </div>
    </div>
  )
}
