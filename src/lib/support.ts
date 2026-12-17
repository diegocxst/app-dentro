import type { BadgeTone } from '@/components/ui/Badge'

/** Reglas puras de «Ayuda y soporte» (M15-B2-A). */

export type TicketKind = 'duda' | 'falla' | 'plan'
export type TicketStatus = 'abierto' | 'en_proceso' | 'resuelto'

export type TicketSummary = {
  id: string
  number: number
  kind: TicketKind
  subject: string
  status: TicketStatus
  last_from: 'clinic' | 'platform'
  created_at: string
  last_message_at: string
  mine?: boolean
  author_name?: string | null
  tenant_id?: string
  tenant_name?: string
}

export type TicketAttachment = { id: string; path: string; mime: string; size: number }
export type TicketMessage = {
  id: string
  body: string
  from_platform: boolean
  created_at: string
  mine: boolean
  author_name: string | null
  attachments: TicketAttachment[]
}
export type TicketDetail = TicketSummary & { tenant_id: string; tenant_name: string; messages: TicketMessage[] }
export type TicketPage = { total: number; items: TicketSummary[]; open?: number }

export const SUPPORT_PATH = '/ayuda'
/** La pestaña «Tickets» de Ayuda y soporte. */
export const SUPPORT_TICKETS_PATH = '/ayuda?vista=tickets'
export const PLATFORM_TICKETS_PATH = '/plataforma/tickets'
export const SUPPORT_BUCKET = 'support-attachments'
export const TICKETS_PER_PAGE = 25
export const SUBJECT_MAX = 120
export const BODY_MAX = 4000
export const MAX_FILES = 3
export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const ATTACHMENT_URL_SECONDS = 300

export const KIND_LABEL: Record<TicketKind, string> = { duda: 'Duda', falla: 'Falla', plan: 'Cambio de plan' }
export const STATUS_LABEL: Record<TicketStatus, string> = { abierto: 'Abierto', en_proceso: 'En proceso', resuelto: 'Resuelto' }
export const STATUS_TONE: Record<TicketStatus, BadgeTone> = { abierto: 'info', en_proceso: 'warning', resuelto: 'success' }

/** Tipos que puede abrir cada rol: el cambio de plan, solo la gerencia. */
export function kindsFor(role: string | undefined): TicketKind[] {
  return role === 'owner' || role === 'admin' ? ['duda', 'falla', 'plan'] : ['duda', 'falla']
}

export const ticketLabel = (n: number) => `#${n}`

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

/** Revisa las capturas antes de subir: PNG, JPG o WebP, hasta 5 MB, hasta 3. */
export function checkFiles(files: File[]): string | null {
  if (files.length > MAX_FILES) return `Puedes adjuntar hasta ${MAX_FILES} capturas por mensaje.`
  for (const f of files) {
    if (!EXT[f.type]) return `«${f.name}» no es una imagen PNG, JPG o WebP.`
    if (f.size > MAX_FILE_BYTES) return `«${f.name}» pesa más de 5 MB.`
  }
  return null
}

export const fileExt = (f: File) => EXT[f.type] ?? null

/** Ruta en el bucket: <tenant>/<ticket>/<uuid>.<ext> (igual que la base). */
export function attachmentPath(tenantId: string, ticketId: string, ext: string, id: string = crypto.randomUUID()): string {
  return `${tenantId}/${ticketId}/${id.toLowerCase()}.${ext}`
}

/** «Escríbenos»: abre un ticket nuevo ya escrito. */
export function newTicketHref(prefill: { kind?: TicketKind; subject?: string; body?: string } = {}): string {
  const q = new URLSearchParams()
  if (prefill.kind) q.set('tipo', prefill.kind)
  if (prefill.subject) q.set('asunto', prefill.subject)
  if (prefill.body) q.set('mensaje', prefill.body)
  const s = q.toString()
  return `${SUPPORT_PATH}/nuevo${s ? `?${s}` : ''}`
}

/** Pedidos ya escritos para los «Escríbenos». */
export const PREFILL = {
  activatePlan: { kind: 'plan', subject: 'Quiero activar mi plan', body: 'Hola. Mi prueba terminó y quiero activar mi plan para seguir usando dentro.' },
  choosePlan: { kind: 'plan', subject: 'Quiero elegir mi plan', body: 'Hola. Quiero elegir mi plan antes de que termine la prueba.' },
  reactivate: { kind: 'plan', subject: 'Quiero reactivar mi clínica', body: 'Hola. Mi clínica está en solo lectura y quiero reactivarla.' },
  moreRoom: { kind: 'plan', subject: 'Quiero ampliar mi plan', body: 'Hola. Llegué al límite de mi plan y necesito más lugares.' },
} as const satisfies Record<string, { kind: TicketKind; subject: string; body: string }>

const WHEN = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
export const whenLabel = (iso: string) => WHEN.format(new Date(iso)).replace(/\./g, '')
