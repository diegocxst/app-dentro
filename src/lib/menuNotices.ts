import type { SectionId } from '@/app/navigation'
import type { NotificationItem, NotificationKind } from './notifications'
import type { PlatformNotice, PlatformNoticeKind } from './platformNotices'

/**
 * A qué página del menú pertenece cada aviso (Diego, 2026-12-18): su nombre se remarca con
 * cuántos hay sin abrir. El número baja al abrir cada aviso, igual que en la campana.
 */
export type ClinicMenuKey = SectionId | 'soporte'
export type AdminMenuKey = 'panel' | 'tickets' | 'visitantes'

const CLINIC_PAGE: Record<NotificationKind, ClinicMenuKey> = {
  task_assigned: 'seguimientos',
  task_due: 'seguimientos',
  task_overdue: 'seguimientos',
  task_closed: 'seguimientos',
  task_reminder: 'seguimientos',
  quote_no_reply: 'presupuestos',
  event: 'agenda',
  appointment_reminder: 'agenda',
  event_reminder: 'agenda',
  appointment_new: 'agenda',
  // Los avisos de cuenta abren Inicio, donde está la tarjeta de la prueba.
  trial_ending: 'inicio',
  trial_expired: 'inicio',
  plan_changed: 'inicio',
  account_active: 'inicio',
  ticket_reply: 'soporte',
  ticket_status: 'soporte',
  announcement: 'anuncios',
  lead_new: 'leads',
}

const ADMIN_PAGE: Record<PlatformNoticeKind, AdminMenuKey> = {
  tenant_new: 'panel',
  tenant_trial_ending: 'panel',
  tenant_trial_expired: 'panel',
  space_db: 'panel',
  space_storage: 'panel',
  ticket_new: 'tickets',
  ticket_message: 'tickets',
  visitor_new: 'visitantes',
  visitor_message: 'visitantes',
}

export type MenuCounts<K extends string> = Partial<Record<K, number>>

function countBy<N extends { opened_at: string | null }, K extends string>(items: readonly N[], page: (n: N) => K): MenuCounts<K> {
  const out: MenuCounts<K> = {}
  for (const n of items) {
    if (n.opened_at) continue
    const key = page(n)
    out[key] = (out[key] ?? 0) + 1
  }
  return out
}

export const clinicMenuCounts = (items: readonly NotificationItem[]) => countBy(items, (n) => CLINIC_PAGE[n.kind])
export const adminMenuCounts = (items: readonly PlatformNotice[]) => countBy(items, (n) => ADMIN_PAGE[n.kind])

/** Lo que escriben los visitantes de dentro.mx: va en el icono de mensajes, no en la campana. */
export const isPlatformMessage = (n: PlatformNotice) => ADMIN_PAGE[n.kind] === 'visitantes'

/** El aviso de algo que ya tienes abierto en pantalla (un presupuesto, o una cita o un evento de la agenda). */
export function isOnScreen(n: NotificationItem, pathname: string, search: string): boolean {
  if (n.kind === 'lead_new') return Boolean(n.lead_id) && pathname === `/leads/${n.lead_id}`
  if (n.kind === 'quote_no_reply') return Boolean(n.quote_id) && pathname === `/presupuestos/${n.quote_id}`
  if (n.kind === 'appointment_reminder' || n.kind === 'appointment_new') return Boolean(n.appointment_id) && pathname === '/agenda' && new URLSearchParams(search).get('cita') === n.appointment_id
  if (n.kind === 'event' || n.kind === 'event_reminder') return Boolean(n.event_id) && pathname === '/agenda' && new URLSearchParams(search).get('evento') === n.event_id
  return false
}
