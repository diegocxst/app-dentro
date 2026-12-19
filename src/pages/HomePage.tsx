import { useState } from 'react'
import { Link } from 'react-router'
import { newTicketHref } from '@/lib/support'
import { Icon } from '@/components/ui/Icon'
import { HELP_PATH } from '@/lib/help'
import { useAuth } from '@/auth/auth-context'
import { InstallBanner } from '@/components/install/InstallBanner'
import { PushPrompt } from '@/push/PushPrompt'
import { GuideCard } from '@/components/onboarding/GuideCard'
import { TourDialog } from '@/components/onboarding/TourDialog'
import { markTourSeen } from '@/data/onboarding'
import { guideDone, guidedPath, GUIDE_TASKS, GUIDE_TOTAL } from '@/lib/onboarding'
import { useWorkspace } from '@/workspace/workspace-context'
import { MyDay } from '@/components/agenda/MyDay'
import { HomeNotices } from '@/components/notifications/HomeNotices'
import { HomeAnnouncements } from '@/components/announcements/HomeAnnouncements'
import { OwnerDashboard } from '@/components/home/OwnerDashboard'
import { DoctorSummary } from '@/components/home/DoctorSummary'
import { canSeeGuide, isTreating } from '@/lib/access'

/**
 * Inicio (P06). Mientras la guía no esté completa: primer uso (mockup Main-Bienvenida)
 * con la guía y el recorrido. Gerencia y recepción ven «Tu negocio, por dentro» (E5 · M9).
 */
export function HomePage() {
  const { user } = useAuth()
  const { state, active } = useWorkspace()
  const tourSeen = Boolean((user?.user_metadata as Record<string, unknown> | undefined)?.tour_seen_at)
  const [tourOpen, setTourOpen] = useState(!tourSeen)

  const done = active ? guideDone(active.tenant.onboarding_state).size : GUIDE_TOTAL
  // Los doctores no arman la clínica: ven su día y su resumen (Ajustes-D).
  if (isTreating(active?.role)) {
    return (
      <>
        <div className="flex flex-col gap-8">
          <InstallBanner />
          <PushPrompt />
          <MyDay between={<HomeAnnouncements />} />
          <HomeNotices />
          <DoctorSummary />
        </div>
      </>
    )
  }
  // Recepción tampoco ve la guía.
  if (done >= GUIDE_TOTAL || !canSeeGuide(active?.role)) {
    return (
      <>
        <div className="flex flex-col gap-8">
          <InstallBanner />
          <PushPrompt />
          <MyDay between={<HomeAnnouncements />} />
          <HomeNotices />
          <OwnerDashboard />
        </div>
      </>
    )
  }

  const fullName = state.status === 'ready' ? (state.profile?.full_name ?? '') : ''
  const firstName = fullName.trim().split(/\s+/)[0] ?? ''

  // El saludo lleva directo a lo que sigue en la guía (Diego, 2026-12-18); es la misma tarea del botón principal.
  const doneTasks = guideDone(active?.tenant.onboarding_state)
  const next = GUIDE_TASKS.find((t) => !doneTasks.has(t.id))

  const closeTour = () => {
    setTourOpen(false)
    if (!tourSeen) void markTourSeen().catch(() => undefined)
  }

  return (
    <>
      {tourOpen && <TourDialog onClose={closeTour} />}
      <PushPrompt hold={tourOpen} />
      {/* Orden de Inicio (Diego, 2026-12-15 y 2026-12-17): aviso de descarga, cabecera con Mi día, anuncios, guía,
          citas y tareas, notificaciones, cómo va tu clínica y dudas. */}
      <div className="flex flex-col gap-8">
        <InstallBanner />
        <MyDay
          greeting={
            <>
              {firstName && `Hola, ${firstName}. `}
              {next && (
                <Link
                  to={guidedPath(next.path)}
                  aria-label={`Terminemos de armar tu clínica. Sigue: ${next.title}`}
                  className="-my-2 inline-block rounded-sm py-2 text-on-violet underline decoration-on-violet/60 underline-offset-4 hover:decoration-on-violet"
                >
                  Terminemos de armar tu clínica.
                </Link>
              )}
            </>
          }
          between={
            <>
              <HomeAnnouncements />
              <GuideCard />
            </>
          }
        />
        <HomeNotices />

        <OwnerDashboard />

        <section className="flex flex-col gap-1 rounded-lg border border-border bg-surface-raised p-5">
          <h2 className="m-0 mb-1.5 font-sans text-[15px] font-semibold">¿Tienes dudas?</h2>
          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="flex min-h-11 items-center gap-2.5 self-start text-left text-ui text-ink hover:text-violet"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="text-violet">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4l3 2" />
            </svg>
            Repetir el recorrido
          </button>
          <Link to={HELP_PATH} className="flex min-h-11 items-center gap-2.5 self-start text-ui text-ink no-underline hover:text-violet">
            <Icon name="ayuda" size={18} className="text-violet" />
            Ver la guía
          </Link>
          <Link to={newTicketHref()} className="flex min-h-11 items-center gap-2.5 self-start text-ui text-ink no-underline hover:text-violet">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-violet">
              <path d="M4 5h16v11H8l-4 4z" />
            </svg>
            Escríbenos
          </Link>
        </section>
      </div>
    </>
  )
}
