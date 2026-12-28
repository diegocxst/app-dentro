import { DEFAULT_TZ, dayLabel, zonedParts } from './agenda'
import { folioLabel } from './quotes'
import { dueLabel } from './tasks'

/** Reglas puras de las notificaciones (M8-A). */

export type NotificationKind =
  | 'task_assigned' | 'task_due' | 'task_overdue' | 'task_closed' | 'task_reminder' | 'quote_no_reply' | 'event'
  // M8-C: recordatorio elegido en una cita o un evento.
  | 'appointment_reminder' | 'event_reminder'
  // M8-D: otra persona le agendó una cita al doctor.
  | 'appointment_new'
  // M15-B1: avisos de cuenta (solo gerencia).
  | 'trial_ending' | 'trial_expired' | 'plan_changed' | 'account_active'
  // M15-B2-A: tickets de soporte (quien lo abrió y la dueña o el dueño).
  | 'ticket_reply' | 'ticket_status'
  // M15-B3: anuncio de la clínica o de la plataforma.
  | 'announcement'
  // E6-A: alguien dejó sus datos en el perfil público (gerencia y recepción).
  | 'lead_new'
export type NotificationScope = 'recent' | 'all'

/** Una notificación (lo que devuelve `list_notifications`). */
export type NotificationItem = {
  id: string
  kind: NotificationKind
  created_at: string
  opened_at: string | null
  actor: string | null
  actor_name: string | null
  task_id: string | null
  task_title: string | null
  task_status: 'pendiente' | 'hecha' | 'anulada' | null
  due_date: string | null
  due_time: string | null
  quote_id: string | null
  quote_folio: number | null
  patient_id: string | null
  patient_name: string | null
  lead_id: string | null
  lead_name: string | null
  /** M8-B1: evento en el calendario (kind 'event'). */
  event_id?: string | null
  event_title?: string | null
  event_starts_at?: string | null
  event_all_day?: boolean | null
  event_for_team?: boolean | null
  event_repeat?: string | null
  /** M8-C: recordatorio de una cita; `branch_tz` es la zona de la sucursal de la cita o del evento. */
  appointment_id?: string | null
  appointment_starts_at?: string | null
  /** Con quién es (no viene si es de quien recibe el aviso). */
  appointment_doctor?: string | null
  branch_tz?: string | null
  /** M15-B1: avisos de cuenta. */
  notice_days?: number | null
  ref_date?: string | null
  plan_kind?: 'clinic' | 'independent' | null
  trial_ends_at?: string | null
  /** M15-B2-A: ticket de soporte. */
  ticket_id?: string | null
  ticket_number?: number | null
  ticket_subject?: string | null
  ticket_status?: 'abierto' | 'en_proceso' | 'resuelto' | null
  /** M15-B3: anuncio. */
  announcement_id?: string | null
  announcement_title?: string | null
  announcement_from_platform?: boolean | null
}

export type NotificationPage = { total: number; unread: number; items: NotificationItem[] }

export const NOTIFICATIONS_PER_PAGE = 25
/** En Inicio se muestran hasta 3; el resto, con «Ver más» (E4-B2). */
export const HOME_NOTICES = 3

export const KIND_LABEL: Record<NotificationKind, string> = {
  task_assigned: 'Te asignaron una tarea',
  task_due: 'Tarea para hoy',
  task_overdue: 'Tarea vencida',
  task_closed: 'Tarea terminada',
  task_reminder: 'Recordatorio',
  quote_no_reply: 'Presupuesto sin respuesta',
  event: 'Evento en el calendario',
  appointment_reminder: 'Recordatorio de cita',
  event_reminder: 'Recordatorio de evento',
  appointment_new: 'Te agendaron una cita',
  trial_ending: 'Prueba gratis',
  trial_expired: 'Tu prueba terminó',
  plan_changed: 'Tu plan cambió',
  account_active: 'Tu cuenta está activa',
  ticket_reply: 'Soporte te contestó',
  ticket_status: 'Tu ticket cambió',
  announcement: 'Nuevo anuncio',
  lead_new: 'Lead de tu perfil público',
}

const TICKET_STATUS = { abierto: 'Abierto', en_proceso: 'En proceso', resuelto: 'Resuelto' } as const

const ACCOUNT_KINDS: readonly NotificationKind[] = ['trial_ending', 'trial_expired', 'plan_changed', 'account_active']
const PLAN_NAME = { clinic: 'Clínica', independent: 'Consultorio' } as const
const LONG_DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: DEFAULT_TZ })

/** Avisos de cuenta (M15-B1): llevan a Inicio, donde está la tarjeta «Prueba gratis». */
function describeAccount(n: NotificationItem) {
  const ends = n.trial_ends_at ? LONG_DAY.format(new Date(n.trial_ends_at)) : null
  const plan = n.plan_kind ? PLAN_NAME[n.plan_kind] : null
  if (n.kind === 'trial_ending') {
    const days = n.notice_days ?? 0
    return {
      label: KIND_LABEL.trial_ending,
      title: days === 1 ? 'Tu prueba termina mañana' : `Te quedan ${days} días de prueba`,
      detail: ends ? `Termina el ${ends}. Escríbenos para elegir tu plan.` : 'Escríbenos para elegir tu plan.',
      href: '/',
    }
  }
  if (n.kind === 'trial_expired') {
    return {
      label: KIND_LABEL.trial_expired,
      title: 'Tu clínica está en solo lectura',
      detail: 'Escríbenos para activar tu plan.',
      href: '/',
    }
  }
  return {
    label: KIND_LABEL[n.kind],
    title: n.kind === 'account_active' ? 'Ya puedes usar dentro sin límite de tiempo' : plan ? `Ahora tienes el plan ${plan}` : 'Revisa los límites de tu plan',
    detail: plan ? `Plan ${plan}` : '',
    href: '/',
  }
}

/** Texto y enlace de una notificación. */
export function describe(n: NotificationItem, today: string) {
  if (ACCOUNT_KINDS.includes(n.kind)) return describeAccount(n)
  if (n.kind === 'ticket_reply' || n.kind === 'ticket_status') {
    return {
      label: KIND_LABEL[n.kind],
      title: n.ticket_subject ?? 'Tu ticket de soporte',
      detail: [n.ticket_number != null ? `#${n.ticket_number}` : null, n.ticket_status ? TICKET_STATUS[n.ticket_status] : null].filter(Boolean).join(' · '),
      href: n.ticket_id ? `/ayuda/${n.ticket_id}` : '/ayuda?vista=tickets',
    }
  }
  if (n.kind === 'announcement') {
    return {
      label: n.announcement_from_platform ? 'Anuncio de dentro' : KIND_LABEL.announcement,
      title: n.announcement_title ?? 'Anuncio',
      detail: '',
      href: n.announcement_id ? `/anuncios/${n.announcement_id}` : '/anuncios',
    }
  }
  if (n.kind === 'lead_new') {
    return { label: KIND_LABEL.lead_new, title: n.lead_name ?? 'Lead nuevo', detail: '', href: n.lead_id ? `/leads/${n.lead_id}` : '/leads' }
  }
  const who = n.actor_name ?? undefined
  const about = n.patient_name ?? (n.lead_name ? `Lead · ${n.lead_name}` : null)
  if (n.kind === 'quote_no_reply') {
    return {
      label: KIND_LABEL[n.kind],
      title: `Presupuesto ${n.quote_folio !== null ? folioLabel(n.quote_folio) : ''} lleva 3 días sin respuesta`.replace('  ', ' '),
      detail: about ?? '',
      href: n.quote_id ? `/presupuestos/${n.quote_id}` : '/presupuestos',
    }
  }
  const tz = n.branch_tz ?? DEFAULT_TZ
  if (n.kind === 'appointment_reminder' || n.kind === 'appointment_new') {
    const at = n.appointment_starts_at ? zonedParts(new Date(n.appointment_starts_at), tz) : null
    return {
      label: n.kind === 'appointment_new' && who ? `${who} te agendó una cita` : KIND_LABEL[n.kind],
      title: about ?? 'Cita',
      detail: [at ? `${dayLabel(at.date)} · ${at.time}` : null, n.appointment_doctor].filter(Boolean).join(' · '),
      href: n.appointment_id && at ? `/agenda?${new URLSearchParams({ fecha: at.date, cita: n.appointment_id }).toString()}` : '/agenda',
    }
  }
  if (n.kind === 'event' || n.kind === 'event_reminder') {
    const at = n.event_starts_at ? zonedParts(new Date(n.event_starts_at), tz) : null
    return {
      label: n.kind === 'event_reminder' ? KIND_LABEL[n.kind] : n.event_for_team ? 'Evento para todo el equipo' : who ? `${who} te apartó un horario` : KIND_LABEL.event,
      title: n.event_title ?? 'Evento',
      detail: at ? `${dayLabel(at.date)}${n.event_all_day ? ' · Todo el día' : ` · ${at.time}`}${n.event_repeat && n.event_repeat !== 'none' ? ' · Se repite' : ''}` : '',
      href: n.event_id && at ? `/agenda?${new URLSearchParams({ fecha: at.date, evento: n.event_id }).toString()}` : '/agenda',
    }
  }
  const title = n.task_title ?? 'Tarea'
  const when = n.due_date ? dueLabel(n.due_date, n.due_time, today) : null
  let label = KIND_LABEL[n.kind]
  if (n.kind === 'task_assigned' && who) label = `${who} te asignó una tarea`
  if (n.kind === 'task_due' && n.due_time) label = 'Es la hora de tu tarea'
  if (n.kind === 'task_closed') label = `${who ?? 'Alguien'} ${n.task_status === 'anulada' ? 'anuló' : 'terminó'} tu encargo`
  return {
    label,
    title,
    detail: [n.kind === 'task_closed' ? null : when, about].filter(Boolean).join(' · '),
    href: n.task_id ? `/seguimientos/${n.task_id}` : '/seguimientos',
  }
}

const TIME = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })
const DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })

/** «Hace un momento», «Hace 3 h», «Ayer · 10:30» o «4 dic». */
export function ago(iso: string, now: number): string {
  const d = new Date(iso)
  const min = Math.floor((now - d.getTime()) / 60000)
  if (min < 1) return 'Hace un momento'
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Hace ${h} h`
  if (h < 48) return `Ayer · ${TIME.format(d)}`
  return DAY.format(d).replace(/\./g, '')
}
