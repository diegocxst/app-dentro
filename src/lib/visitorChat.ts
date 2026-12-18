import type { BadgeTone } from '@/components/ui/Badge'
import { normalizePhone } from './phone'

/** Reglas puras del chat para visitantes (M14-B2): página de inicio y dentro - Admin. */

export type VisitorStatus = 'nuevo' | 'contestado' | 'cerrado'
export type VisitorMessage = { id: string; body: string; from_platform: boolean; created_at: string }
/** Lo que ve el visitante. */
export type VisitorChatView = { name: string; status: VisitorStatus; messages: VisitorMessage[] }

/** Una conversación en la bandeja de dentro - Admin. */
export type VisitorChatSummary = {
  id: string
  number: number
  name: string
  phone: string | null
  email: string | null
  status: VisitorStatus
  last_from: 'visitor' | 'platform'
  created_at: string
  last_message_at: string
  preview?: string | null
}
export type VisitorChatDetail = VisitorChatSummary & { messages: VisitorMessage[] }
export type VisitorChatPage = { total: number; waiting: number; items: VisitorChatSummary[] }

export const PLATFORM_VISITORS_PATH = '/plataforma/mensajes'
export const VISITORS_PER_PAGE = 25
/** Mismos límites que la base (0057) y la Edge Function `visitor-chat`. */
export const NAME_LENGTH = 80
export const MESSAGE_LENGTH = 2000

export const VISITOR_STATUS_LABEL: Record<VisitorStatus, string> = { nuevo: 'Nuevo', contestado: 'Contestado', cerrado: 'Cerrado' }
export const VISITOR_STATUS_TONE: Record<VisitorStatus, BadgeTone> = { nuevo: 'violet', contestado: 'success', cerrado: 'neutral' }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** El visitante escribe su WhatsApp o su correo en un solo campo. */
export function parseContact(input: string): { phone: string } | { email: string } | null {
  const value = input.trim()
  if (value.includes('@')) return value.length <= 254 && EMAIL.test(value) ? { email: value.toLowerCase() } : null
  const phone = normalizePhone(value)
  return phone ? { phone } : null
}

/** Enlace para seguir fuera del chat, por si el visitante ya se fue. */
export function contactHref(c: Pick<VisitorChatSummary, 'name' | 'phone' | 'email'>): { label: string; href: string } | null {
  const text = `Hola, ${c.name}. Te escribo de dentro por el mensaje que nos dejaste en dentro.mx.`
  if (c.phone) return { label: 'Escribir por WhatsApp', href: `https://wa.me/${c.phone.replace('+', '')}?text=${encodeURIComponent(text)}` }
  if (c.email) return { label: 'Escribir por correo', href: `mailto:${encodeURIComponent(c.email).replace('%40', '@')}?subject=${encodeURIComponent('Tu mensaje en dentro.mx')}&body=${encodeURIComponent(text)}` }
  return null
}
