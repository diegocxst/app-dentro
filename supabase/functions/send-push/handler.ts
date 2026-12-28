// Lógica de la Edge Function `send-push` (sin dependencias de Deno: se prueba con Vitest).
//
// Manda al celular los avisos de las dos campanas (M16-B). La llama la base cada minuto, solo
// si hay algo por enviar, con una clave que la propia base comprueba en `claim_push`.
// El texto viaja cifrado para cada dispositivo: Apple y Google no lo pueden leer.
// Nunca registra títulos, nombres de pacientes, direcciones de dispositivos ni claves.

import { encrypt, newEphemeral, vapidHeader, type Vapid } from '../_shared/webpush.ts'

export type PushItem = {
  source: 'clinic' | 'platform'
  id: string
  kind: string
  created_at: string
  tenant_id?: string | null
  actor_name?: string | null
  task_id?: string | null
  task_title?: string | null
  task_status?: string | null
  due_time?: string | null
  quote_id?: string | null
  quote_folio?: number | null
  patient_name?: string | null
  lead_id?: string | null
  lead_name?: string | null
  event_id?: string | null
  event_title?: string | null
  event_starts_at?: string | null
  event_all_day?: boolean | null
  event_for_team?: boolean | null
  appointment_id?: string | null
  appointment_starts_at?: string | null
  appointment_doctor?: string | null
  branch_tz?: string | null
  notice_days?: number | null
  plan_kind?: string | null
  ticket_id?: string | null
  ticket_subject?: string | null
  ticket_kind?: string | null
  announcement_id?: string | null
  announcement_title?: string | null
  announcement_from_platform?: boolean | null
  tenant_name?: string | null
  visitor_chat_id?: string | null
  visitor_name?: string | null
}
export type PushTarget = { id: string; endpoint: string; p256dh: string; auth: string }
export type PushBatch = { targets: PushTarget[]; items: PushItem[] }
/** Lo que recibe `public/sw.js`. */
export type PushMessage = { title: string; body: string; url: string; tag: string }

export type Deps = {
  claim: (secret: string) => Promise<{ data: PushBatch[] | null; error: { code?: string | undefined } | null }>
  drop: (ids: string[]) => Promise<void>
  vapid: Vapid
  fetch: (url: string, init: RequestInit) => Promise<Response>
  now: () => number
}

/** Con más avisos juntos llega uno solo. */
export const GROUP_AFTER = 3
const BODY_MAX = 180
const TZ = 'America/Mexico_City'
const PLAN: Record<string, string> = { clinic: 'Clínica', independent: 'Consultorio' }
const TICKET_KIND: Record<string, string> = { duda: 'Duda', falla: 'Falla', plan: 'Cambio de plan' }

const folio = (n: number) => `P-${String(n).padStart(4, '0')}`
const dayOf = (iso: string, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
const zoneOf = (n: PushItem) => n.branch_tz ?? TZ
function whenOf(n: PushItem): string | null {
  const iso = n.appointment_starts_at ?? n.event_starts_at
  if (!iso) return null
  const at = new Date(iso)
  const day = new Intl.DateTimeFormat('es-MX', { timeZone: zoneOf(n), day: 'numeric', month: 'short' }).format(at).replace(/\./g, '')
  return n.event_all_day ? `${day}, todo el día` : `${day}, ${new Intl.DateTimeFormat('es-MX', { timeZone: zoneOf(n), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)}`
}

/** Mismos textos que la campana (`describe` y `describePlatformNotice`); una prueba los compara. */
export function textOf(n: PushItem): { label: string; title: string; detail: string | null; path: string } {
  const about = n.patient_name ?? (n.lead_name ? `Lead · ${n.lead_name}` : null)
  const task = { title: n.task_title ?? 'Tarea', detail: about, path: n.task_id ? `/seguimientos/${n.task_id}` : '/seguimientos' }
  const tenant = { title: n.tenant_name ?? 'Una clínica', detail: null, path: n.tenant_name ? `/plataforma?${new URLSearchParams({ buscar: n.tenant_name }).toString()}` : '/plataforma' }
  switch (n.kind) {
    case 'task_assigned':
      return { label: n.actor_name ? `${n.actor_name} te asignó una tarea` : 'Te asignaron una tarea', ...task }
    case 'task_due':
      return { label: n.due_time ? 'Es la hora de tu tarea' : 'Tarea para hoy', ...task }
    case 'task_overdue':
      return { label: 'Tarea vencida', ...task }
    case 'task_reminder':
      return { label: 'Recordatorio', ...task }
    case 'task_closed':
      return { label: `${n.actor_name ?? 'Alguien'} ${n.task_status === 'anulada' ? 'anuló' : 'terminó'} tu encargo`, ...task }
    case 'quote_no_reply':
      return {
        label: 'Presupuesto sin respuesta',
        title: `Presupuesto ${n.quote_folio != null ? `${folio(n.quote_folio)} ` : ''}lleva 3 días sin respuesta`,
        detail: about,
        path: n.quote_id ? `/presupuestos/${n.quote_id}` : '/presupuestos',
      }
    case 'appointment_reminder':
    case 'appointment_new':
      return {
        label: n.kind === 'appointment_reminder' ? 'Recordatorio de cita' : n.actor_name ? `${n.actor_name} te agendó una cita` : 'Te agendaron una cita',
        title: about ?? 'Cita',
        detail: [whenOf(n), n.appointment_doctor].filter(Boolean).join(' · ') || null,
        path: n.appointment_id && n.appointment_starts_at ? `/agenda?${new URLSearchParams({ fecha: dayOf(n.appointment_starts_at, zoneOf(n)), cita: n.appointment_id }).toString()}` : '/agenda',
      }
    case 'event':
    case 'event_reminder':
      return {
        label: n.kind === 'event_reminder' ? 'Recordatorio de evento' : n.event_for_team ? 'Evento para todo el equipo' : n.actor_name ? `${n.actor_name} te apartó un horario` : 'Evento en el calendario',
        title: n.event_title ?? 'Evento',
        detail: whenOf(n),
        path: n.event_id && n.event_starts_at ? `/agenda?${new URLSearchParams({ fecha: dayOf(n.event_starts_at, zoneOf(n)), evento: n.event_id }).toString()}` : '/agenda',
      }
    case 'trial_ending':
      return { label: 'Prueba gratis', title: n.notice_days === 1 ? 'Tu prueba termina mañana' : `Te quedan ${n.notice_days ?? 0} días de prueba`, detail: null, path: '/' }
    case 'trial_expired':
      return { label: 'Tu prueba terminó', title: 'Tu clínica está en solo lectura', detail: null, path: '/' }
    case 'plan_changed':
      return { label: 'Tu plan cambió', title: n.plan_kind && PLAN[n.plan_kind] ? `Ahora tienes el plan ${PLAN[n.plan_kind]}` : 'Revisa los límites de tu plan', detail: null, path: '/' }
    case 'account_active':
      return { label: 'Tu cuenta está activa', title: 'Ya puedes usar dentro sin límite de tiempo', detail: null, path: '/' }
    case 'ticket_reply':
    case 'ticket_status':
      return {
        label: n.kind === 'ticket_reply' ? 'Soporte te contestó' : 'Tu ticket cambió',
        title: n.ticket_subject ?? 'Tu ticket de soporte',
        detail: null,
        path: n.ticket_id ? `/ayuda/${n.ticket_id}` : '/ayuda?vista=tickets',
      }
    case 'announcement':
      return {
        label: n.announcement_from_platform ? 'Anuncio de dentro' : 'Nuevo anuncio',
        title: n.announcement_title ?? 'Anuncio',
        detail: null,
        path: n.announcement_id ? `/anuncios/${n.announcement_id}` : '/anuncios',
      }
    case 'lead_new':
      return { label: 'Lead de tu perfil público', title: n.lead_name ?? 'Lead nuevo', detail: null, path: n.lead_id ? `/leads/${n.lead_id}` : '/leads' }
    case 'tenant_new':
      return { label: 'Registro nuevo', ...tenant }
    case 'tenant_trial_ending':
      return { label: 'Prueba por vencer', ...tenant }
    case 'tenant_trial_expired':
      return { label: 'Prueba vencida', ...tenant }
    case 'space_db':
      return { label: 'Espacio', title: 'La base de datos pasó del 80 %', detail: null, path: '/plataforma' }
    case 'space_storage':
      return { label: 'Espacio', title: 'Los documentos pasaron del 80 %', detail: null, path: '/plataforma' }
    case 'ticket_new':
    case 'ticket_message': {
      const kind = n.ticket_kind ? TICKET_KIND[n.ticket_kind] : undefined
      return {
        label: n.kind === 'ticket_new' ? `Ticket nuevo${kind ? ` · ${kind}` : ''}` : 'Respuesta en un ticket',
        title: n.ticket_subject ?? 'Ticket de soporte',
        detail: n.tenant_name ?? null,
        path: n.ticket_id ? `/plataforma/tickets/${n.ticket_id}` : '/plataforma/tickets',
      }
    }
    case 'visitor_new':
    case 'visitor_message':
      return {
        label: n.kind === 'visitor_new' ? 'Mensaje de un visitante' : 'Un visitante respondió',
        title: n.visitor_name ?? 'Visitante de dentro.mx',
        detail: null,
        path: n.visitor_chat_id ? `/plataforma/mensajes/${n.visitor_chat_id}` : '/plataforma/mensajes',
      }
    default:
      // Un tipo nuevo que esta versión no conoce: se avisa sin detalle.
      return { label: 'dentro', title: 'Tienes un aviso nuevo', detail: null, path: n.source === 'platform' ? '/plataforma/avisos' : '/notificaciones' }
  }
}

/** Pasa por `/abrir`, que elige la clínica del aviso y lo marca abierto. */
function openUrl(path: string, item: PushItem, only: boolean): string {
  const q = new URLSearchParams({ ir: path })
  if (only) q.set('aviso', item.id)
  if (item.source === 'clinic' && item.tenant_id) q.set('clinica', item.tenant_id)
  return `/abrir?${q.toString()}`
}

/** Las notificaciones de una persona: una por aviso, o una sola por campana si son muchas. */
export function messagesFor(items: readonly PushItem[]): PushMessage[] {
  const groups = new Map<string, PushItem[]>()
  for (const n of items) {
    const key = n.source === 'platform' ? 'plataforma' : (n.tenant_id ?? '')
    groups.set(key, [...(groups.get(key) ?? []), n])
  }
  return [...groups].flatMap(([key, list]): PushMessage[] => {
    const first = list[0]
    if (!first) return []
    if (list.length > GROUP_AFTER) {
      const platform = first.source === 'platform'
      return [{ title: platform ? 'dentro - Admin' : 'dentro', body: `Tienes ${list.length} avisos nuevos`, url: openUrl(platform ? '/plataforma/avisos' : '/notificaciones', first, false), tag: `grupo-${key}` }]
    }
    return list.map((n) => {
      const t = textOf(n)
      const body = t.detail ? `${t.title} · ${t.detail}` : t.title
      return { title: t.label, body: body.length > BODY_MAX ? `${body.slice(0, BODY_MAX - 1)}…` : body, url: openUrl(t.path, n, true), tag: n.id }
    })
  })
}

/** `gone`: ese dispositivo ya no existe. */
async function sendOne(target: PushTarget, message: PushMessage, deps: Deps): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const body = await encrypt(JSON.stringify(message), target.p256dh, target.auth, await newEphemeral())
    const init = {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(target.endpoint, deps.vapid, deps.now()),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(12 * 3600),
        Urgency: 'high',
      },
      body,
      redirect: 'manual' as const,
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await deps.fetch(target.endpoint, { ...init, signal: AbortSignal.timeout(10_000) })
      if (res.ok) return 'sent'
      if (res.status === 404 || res.status === 410) return 'gone'
      if (res.status < 500) return 'failed'
    }
  } catch {
    // Sin conexión con el servicio o llave dañada: los demás dispositivos siguen.
  }
  return 'failed'
}

const BATCH = 20
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export async function handleSendPush(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'method' })
  const secret = req.headers.get('x-push-secret')
  if (!secret) return reply(401, { error: 'secret' })
  // Sin llaves no se toma nada de la fila: los avisos esperan.
  if (!deps.vapid.publicKey || !deps.vapid.privateKey) return reply(500, { error: 'vapid' })
  const { data, error } = await deps.claim(secret)
  if (error) return reply(error.code === '42501' ? 401 : 500, { error: 'claim' })

  const jobs = (data ?? []).flatMap((b) => messagesFor(b.items).flatMap((message) => b.targets.map((target) => ({ target, message }))))
  const gone = new Set<string>()
  const count = { sent: 0, gone: 0, failed: 0 }
  for (let i = 0; i < jobs.length; i += BATCH) {
    const part = jobs.slice(i, i + BATCH)
    const results = await Promise.all(part.map((j) => sendOne(j.target, j.message, deps)))
    results.forEach((r, k) => {
      count[r]++
      const id = part[k]?.target.id
      if (r === 'gone' && id) gone.add(id)
    })
  }
  if (gone.size > 0) await deps.drop([...gone])
  return reply(200, count)
}
