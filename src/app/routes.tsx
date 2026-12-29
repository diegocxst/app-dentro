import type { ReactNode } from 'react'
import { Navigate, Outlet, type RouteObject } from 'react-router'
import { ConsentGate } from '@/auth/ConsentGate'
import { GuestOnly, RequireAuth } from '@/auth/guards'
import { RouteErrorElement } from '@/components/feedback/RouteErrorElement'
import { SearchPage } from '@/pages/search/SearchPage'
import { AppLayout } from '@/layouts/AppLayout'
import { AcceptInvitePage } from '@/pages/auth/AcceptInvitePage'
import { AuthCallbackPage } from '@/pages/auth/AuthCallbackPage'
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { RegisterPage } from '@/pages/auth/RegisterPage'
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage'
import { GuidePage } from '@/pages/GuidePage'
import { HomePage } from '@/pages/HomePage'
import { PrivacyPage } from '@/pages/legal/PrivacyPage'
import { ConfigurationPage } from '@/pages/configuration/ConfigurationPage'
import { TeamPage } from '@/pages/configuration/TeamPage'
import { BranchesConfigPage } from '@/pages/configuration/BranchesConfigPage'
import { TreatmentsConfigPage } from '@/pages/configuration/TreatmentsConfigPage'
import { IdentityPage } from '@/pages/configuration/IdentityPage'
import { ProfilePage } from '@/pages/configuration/ProfilePage'
import { EditPatientPage } from '@/pages/patients/EditPatientPage'
import { NewPatientPage } from '@/pages/patients/NewPatientPage'
import { PatientPage } from '@/pages/patients/PatientPage'
import { PatientsPage } from '@/pages/patients/PatientsPage'
import { CreateClinicPage } from '@/pages/onboarding/CreateClinicPage'
import { StepBranchesPage } from '@/pages/onboarding/StepBranchesPage'
import { StepTeamPage } from '@/pages/onboarding/StepTeamPage'
import { StepTreatmentsPage } from '@/pages/onboarding/StepTreatmentsPage'
import { StepWhatsappPage } from '@/pages/onboarding/StepWhatsappPage'
import { RequireClinic } from '@/workspace/RequireClinic'
import { Allow } from '@/workspace/Allow'
import { canSeeCommissions, canSeeReports, canSeeConfig, canSeeGuide, canSeeSection, isTreating } from '@/lib/access'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { SectionPage } from '@/pages/SectionPage'
import { TaskFormPage } from '@/pages/tasks/TaskFormPage'
import { TasksPage } from '@/pages/tasks/TasksPage'
import { NotificationsPage } from '@/pages/notifications/NotificationsPage'
import { AgendaPage } from '@/pages/agenda/AgendaPage'
import { CobrosPage } from '@/pages/payments/CobrosPage'
import { CommissionsPage } from '@/pages/doctors/CommissionsPage'
import { ReportsPage } from '@/pages/doctors/ReportsPage'
import { DoctorPage } from '@/pages/doctors/DoctorPage'
import { DoctorsPage } from '@/pages/doctors/DoctorsPage'
import { NewDoctorPage } from '@/pages/doctors/NewDoctorPage'
import { RegisterPaymentPage } from '@/pages/payments/RegisterPaymentPage'
import { QuotePage } from '@/pages/quotes/QuotePage'
import { QuotesPage } from '@/pages/quotes/QuotesPage'
import { SendReceiptPage } from '@/pages/payments/SendReceiptPage'
import { SendQuotePage } from '@/pages/quotes/SendQuotePage'
import { ConvertLeadPage } from '@/pages/leads/ConvertLeadPage'
import { LeadPage } from '@/pages/leads/LeadPage'
import { LeadsPage } from '@/pages/leads/LeadsPage'
import { NewLeadPage } from '@/pages/leads/NewLeadPage'
import { AppointmentFormPage } from '@/pages/agenda/AppointmentFormPage'
import { EventFormPage } from '@/pages/agenda/EventFormPage'
import { PublicProfilePage } from '@/pages/configuration/PublicProfilePage'
import { ProfileStatsPage } from '@/pages/configuration/ProfileStatsPage'
import { PRIVACY_PATH } from '@/lib/privacy'
import { LightTheme } from '@/components/LightTheme'
import { PlatformPage } from '@/pages/platform/PlatformPage'
import { HelpArticlePage } from '@/pages/help/HelpArticlePage'
import { NewTicketPage } from '@/pages/support/NewTicketPage'
import { SupportPage } from '@/pages/support/SupportPage'
import { TicketPage } from '@/pages/support/TicketPage'
import { AnnouncementFormPage } from '@/pages/announcements/AnnouncementFormPage'
import { AnnouncementPage } from '@/pages/announcements/AnnouncementPage'
import { AnnouncementsPage } from '@/pages/announcements/AnnouncementsPage'
import { canPublish } from '@/lib/announcements'
import { OpenNoticePage } from '@/push/OpenNoticePage'
import { PushProvider } from '@/push/PushProvider'
import { GUIDE_PATH, PROFILE_STATS_PATH, PUBLIC_PROFILE_PATH, SECTIONS } from './navigation'

const guest = (page: ReactNode) => <GuestOnly>{page}</GuestOnly>

export const routes: RouteObject[] = [
  {
    // Si algo falla al mostrar cualquier pantalla: pantalla amable en lugar de la técnica.
    errorElement: <RouteErrorElement />,
    children: [
  // Acceso (públicas)
  { path: '/ingresar', element: guest(<LoginPage />) },
  // Siempre en modo día, como la página de inicio de la que se llega (Diego, 2026-12-17).
  { path: '/registro', element: <LightTheme>{guest(<RegisterPage />)}</LightTheme> },
  { path: '/recuperar', element: guest(<ForgotPasswordPage />) },
  { path: '/restablecer', element: <ResetPasswordPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: '/auth/invitacion', element: <AcceptInvitePage /> },
  { path: PRIVACY_PATH, element: <PrivacyPage /> },

  // Área privada: sesión + aviso de privacidad aceptado + membresías.
  {
    element: (
      <RequireAuth>
        <ConsentGate>
          <WorkspaceProvider>
            <PushProvider>
              <Outlet />
            </PushProvider>
          </WorkspaceProvider>
        </ConsentGate>
      </RequireAuth>
    ),
    children: [
      // P04 paso 1: alta de la clínica (solo si aún no tiene una).
      { path: '/bienvenida', element: <CreateClinicPage /> },
      // P04 pasos 2 a 5 (con la clínica ya creada, sin el menú del panel).
      { path: '/bienvenida/sucursales', element: <RequireClinic><StepBranchesPage /></RequireClinic> },
      { path: '/bienvenida/equipo', element: <RequireClinic><StepTeamPage /></RequireClinic> },
      { path: '/bienvenida/tratamientos', element: <RequireClinic><StepTreatmentsPage /></RequireClinic> },
      { path: '/bienvenida/whatsapp', element: <RequireClinic><StepWhatsappPage /></RequireClinic> },
      // M16-B: a donde llega una notificación del celular (también sin clínica propia).
      { path: '/abrir', element: <OpenNoticePage /> },
      // Panel de la plataforma (M15-A): solo superadmin; no exige clínica propia.
      { path: '/plataforma', element: <PlatformPage /> },
      // M15-B1: avisos de la plataforma (campana propia, sin mezclar con los de la clínica).
      { path: '/plataforma/avisos', element: <PlatformPage view="notices" /> },
      // M15-B2-A: tickets de soporte de todas las clínicas.
      { path: '/plataforma/tickets', element: <PlatformPage view="tickets" /> },
      { path: '/plataforma/tickets/:id', element: <PlatformPage view="ticket" /> },
      // M14-B2: mensajes de visitantes de dentro.mx.
      { path: '/plataforma/mensajes', element: <PlatformPage view="visitors" /> },
      { path: '/plataforma/mensajes/:id', element: <PlatformPage view="visitor" /> },
      { path: '/plataforma/buscar', element: <PlatformPage view="search" /> },
      // M15-B3: anuncios de la plataforma.
      { path: '/plataforma/anuncios', element: <PlatformPage view="announcements" /> },
      // Panel de la clínica activa.
      {
        path: '/',
        element: (
          <RequireClinic platformLanding>
            <AppLayout />
          </RequireClinic>
        ),
        children: [
          ...SECTIONS.filter((s) => s.id !== 'configuracion' && s.id !== 'pacientes' && s.id !== 'agenda' && s.id !== 'leads' && s.id !== 'presupuestos' && s.id !== 'cobros' && s.id !== 'doctores' && s.id !== 'seguimientos' && s.id !== 'notificaciones' && s.id !== 'anuncios' && s.id !== 'perfil-publico' && s.id !== 'estadisticas').map((s): RouteObject =>
            s.path === '/'
              ? { index: true, element: <HomePage /> }
              : { path: s.path.slice(1), element: <Allow when={(r) => canSeeSection(r, s.id)}><SectionPage id={s.id} /></Allow> },
          ),
          { path: 'agenda', element: <AgendaPage /> },
          // `key`: «nuevo» y «editar» comparten pantalla; sin ella, pasar de editar a nuevo seguía editando lo anterior.
          { path: 'agenda/nueva', element: <AppointmentFormPage key="nuevo" /> },
          { path: 'agenda/:id/editar', element: <AppointmentFormPage /> },
          { path: 'agenda/evento/nuevo', element: <EventFormPage key="nuevo" /> },
          { path: 'agenda/evento/:id/editar', element: <EventFormPage /> },
          { path: 'leads', element: <Allow when={(r) => canSeeSection(r, 'leads')}><LeadsPage /></Allow> },
          { path: 'leads/nuevo', element: <Allow when={(r) => canSeeSection(r, 'leads')}><NewLeadPage /></Allow> },
          { path: 'leads/:id', element: <Allow when={(r) => canSeeSection(r, 'leads')}><LeadPage /></Allow> },
          { path: 'leads/:id/convertir', element: <Allow when={(r) => canSeeSection(r, 'leads')}><ConvertLeadPage /></Allow> },
          { path: 'presupuestos', element: <Allow when={(r) => canSeeSection(r, 'presupuestos')}><QuotesPage /></Allow> },
          { path: 'presupuestos/nuevo', element: <Allow when={(r) => canSeeSection(r, 'presupuestos')}><QuotePage /></Allow> },
          { path: 'presupuestos/:id', element: <Allow when={(r) => canSeeSection(r, 'presupuestos')}><QuotePage /></Allow> },
          { path: 'presupuestos/:id/enviar', element: <Allow when={(r) => canSeeSection(r, 'presupuestos')}><SendQuotePage /></Allow> },
          { path: 'seguimientos', element: <TasksPage /> },
          { path: 'notificaciones', element: <NotificationsPage /> },
          // M15-B3: Anuncios (todos los roles leen; la gerencia publica).
          { path: 'anuncios', element: <AnnouncementsPage /> },
          { path: 'anuncios/nuevo', element: <Allow key="nuevo" when={canPublish} to="/anuncios"><AnnouncementFormPage /></Allow> },
          { path: 'anuncios/:id', element: <AnnouncementPage /> },
          { path: 'anuncios/:id/editar', element: <Allow when={canPublish} to="/anuncios"><AnnouncementFormPage /></Allow> },
          { path: 'seguimientos/nueva', element: <TaskFormPage key="nuevo" /> },
          { path: 'seguimientos/:id', element: <TaskFormPage /> },
          { path: 'cobros', element: <Allow when={(r) => canSeeSection(r, 'cobros')}><CobrosPage /></Allow> },
          { path: 'equipo', element: <TeamPage /> },
          { path: 'doctores', element: <Allow when={(r) => !isTreating(r)} to="/equipo"><DoctorsPage /></Allow> },
          { path: 'doctores/nuevo', element: <NewDoctorPage /> },
          { path: 'doctores/comisiones', element: <Allow when={canSeeCommissions} to="/equipo"><CommissionsPage /></Allow> },
          { path: 'doctores/reportes', element: <Allow when={canSeeReports} to="/equipo"><ReportsPage /></Allow> },
          { path: 'doctores/:id', element: <DoctorPage /> },
          { path: 'cobros/nuevo', element: <Allow when={(r) => canSeeSection(r, 'cobros')}><RegisterPaymentPage /></Allow> },
          { path: 'cobros/:id/comprobante', element: <Allow when={(r) => canSeeSection(r, 'cobros')}><SendReceiptPage /></Allow> },
          { path: 'buscar', element: <SearchPage /> },
          // M15-B2-A: Ayuda y soporte (todos los roles).
          { path: 'ayuda', element: <SupportPage /> },
          { path: 'ayuda/nuevo', element: <NewTicketPage /> },
          // M15-B2-B: un artículo de la guía.
          { path: 'ayuda/guia/:id', element: <HelpArticlePage /> },
          { path: 'ayuda/:id', element: <TicketPage /> },
          { path: 'pacientes', element: <PatientsPage /> },
          { path: 'pacientes/nuevo', element: <NewPatientPage /> },
          { path: 'pacientes/:id', element: <PatientPage /> },
          { path: 'pacientes/:id/editar', element: <EditPatientPage /> },
          { path: 'configuracion', element: <ConfigurationPage /> },
          { path: 'configuracion/equipo', element: <Navigate to="/equipo" replace /> },
          { path: 'configuracion/sucursales', element: <Allow when={(r) => canSeeConfig(r, 'sucursales')} to="/configuracion"><BranchesConfigPage /></Allow> },
          { path: 'configuracion/tratamientos', element: <TreatmentsConfigPage /> },
          { path: 'configuracion/identidad', element: <Allow when={(r) => canSeeConfig(r, 'identidad')} to="/configuracion"><IdentityPage /></Allow> },
          { path: 'configuracion/perfil-publico', element: <Navigate to={PUBLIC_PROFILE_PATH} replace /> },
          { path: PUBLIC_PROFILE_PATH.slice(1), element: <Allow when={(r) => canSeeSection(r, 'perfil-publico')}><PublicProfilePage /></Allow> },
          { path: PROFILE_STATS_PATH.slice(1), element: <Allow when={(r) => canSeeSection(r, 'estadisticas')}><ProfileStatsPage /></Allow> },
          { path: 'configuracion/perfil', element: <ProfilePage /> },
          { path: GUIDE_PATH.slice(1), element: <Allow when={canSeeGuide}><GuidePage /></Allow> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
    ],
  },
]
