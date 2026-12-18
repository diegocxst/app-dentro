import { DEFAULT_TZ } from './agenda'
import { PLATFORM_VISITORS_PATH } from './visitorChat'

/** Reglas puras de los avisos de dentro - Admin (M15-B1). Van aparte de los de la clínica. */

export type PlatformNoticeKind = 'tenant_new' | 'tenant_trial_ending' | 'tenant_trial_expired' | 'space_db' | 'space_storage' | 'ticket_new' | 'ticket_message' | 'visitor_new' | 'visitor_message'

/** Un aviso de la plataforma (lo que devuelve `list_platform_notifications`). */
export type PlatformNotice = {
  id: string
  kind: PlatformNoticeKind
  created_at: string
  opened_at: string | null
  tenant_id: string | null
  tenant_name: string | null
  tenant_kind: 'clinic' | 'independent' | null
  trial_ends_at: string | null
  ref_date: string | null
  /** M15-B2-A: ticket de soporte. */
  ticket_id?: string | null
  ticket_number?: number | null
  ticket_subject?: string | null
  ticket_kind?: 'duda' | 'falla' | 'plan' | null
  /** M14-B2: conversación de un visitante de dentro.mx. */
  visitor_chat_id?: string | null
  visitor_number?: number | null
  visitor_name?: string | null
}

export type PlatformNoticePage = { total: number; unread: number; items: PlatformNotice[] }

export const PLATFORM_NOTICES_PATH = '/plataforma/avisos'

const LONG_DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: DEFAULT_TZ })
const PLAN = { clinic: 'Clínica', independent: 'Consultorio' } as const
const TICKET_KIND = { duda: 'Duda', falla: 'Falla', plan: 'Cambio de plan' } as const

/** Enlace a la clínica dentro del panel (la lista la busca por nombre). */
export const tenantHref = (name: string | null) => (name ? `/plataforma?${new URLSearchParams({ buscar: name }).toString()}` : '/plataforma')

/** Texto y enlace de un aviso de la plataforma. */
export function describePlatformNotice(n: PlatformNotice) {
  const name = n.tenant_name ?? 'Una clínica'
  const ends = n.trial_ends_at ? LONG_DAY.format(new Date(n.trial_ends_at)) : null
  switch (n.kind) {
    case 'tenant_new':
      return { label: 'Registro nuevo', title: name, detail: n.tenant_kind ? `Plan ${PLAN[n.tenant_kind]} · 30 días de prueba` : '', href: tenantHref(n.tenant_name) }
    case 'tenant_trial_ending':
      return { label: 'Prueba por vencer', title: name, detail: ends ? `Termina el ${ends}` : '', href: tenantHref(n.tenant_name) }
    case 'tenant_trial_expired':
      return { label: 'Prueba vencida', title: name, detail: 'Quedó en solo lectura', href: tenantHref(n.tenant_name) }
    case 'space_db':
      return { label: 'Espacio', title: 'La base de datos pasó del 80 %', detail: 'Es momento de revisar el plan de pago de Supabase.', href: '/plataforma' }
    case 'ticket_new':
    case 'ticket_message':
      return {
        label: n.kind === 'ticket_new' ? `Ticket nuevo${n.ticket_kind ? ` · ${TICKET_KIND[n.ticket_kind]}` : ''}` : 'Respuesta en un ticket',
        title: n.ticket_subject ?? 'Ticket de soporte',
        detail: [n.ticket_number != null ? `#${n.ticket_number}` : null, n.tenant_name].filter(Boolean).join(' · '),
        href: n.ticket_id ? `/plataforma/tickets/${n.ticket_id}` : '/plataforma/tickets',
      }
    case 'visitor_new':
    case 'visitor_message':
      return {
        label: n.kind === 'visitor_new' ? 'Mensaje de un visitante' : 'Un visitante respondió',
        title: n.visitor_name ?? 'Visitante de dentro.mx',
        detail: n.visitor_number != null ? `Conversación #${n.visitor_number}` : '',
        href: n.visitor_chat_id ? `${PLATFORM_VISITORS_PATH}/${n.visitor_chat_id}` : PLATFORM_VISITORS_PATH,
      }
    case 'space_storage':
      return { label: 'Espacio', title: 'Los documentos pasaron del 80 %', detail: 'Es momento de revisar el plan de pago de Supabase.', href: '/plataforma' }
  }
}

/** ¿La pantalla es de dentro - Admin? (cambia colores, campana y menú). */
export const isAdminPath = (pathname: string) => pathname === '/plataforma' || pathname.startsWith('/plataforma/')
