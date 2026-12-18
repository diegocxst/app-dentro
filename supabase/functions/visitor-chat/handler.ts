// Lógica de la Edge Function `visitor-chat` (sin dependencias de Deno: se prueba con Vitest).
//
// Chat de la página de inicio (M14-B2). Quien escribe no tiene cuenta, así que la función es
// pública: solo acepta las acciones `start`, `send` y `read`, y la base aplica los límites.
// 1. `start` crea un token al azar para ese navegador; a la base solo llega su SHA-256.
// 2. `send` y `read` exigen ese token: sin él no hay conversación que ver.
// 3. De la conexión solo se manda una huella con clave, nunca la IP.
// Nunca registra nombres, contactos, mensajes ni tokens.

import { pickOrigin } from '../_shared/origins.ts'

/** Sitios que pueden usar el chat (el primero es el público). */
export const CHAT_SITES = ['https://dentro.mx', 'https://www.dentro.mx', 'http://localhost:5174']
export const NAME_MAX = 80
export const MESSAGE_MAX = 2000
const REQUEST_MAX = 12_000

export type ChatView = { name: string; status: string; messages: { id: string; body: string; from_platform: boolean; created_at: string }[] }
export type RpcResult = { data: ChatView | null; error: { code?: string | undefined } | null }

export type Deps = {
  rpc: (fn: 'visitor_chat_start' | 'visitor_chat_send' | 'visitor_chat_read', args: Record<string, string | null>) => Promise<RpcResult>
  /** Clave para la huella de la conexión. */
  salt: string
}

const TOKEN = /^[0-9a-f]{64}$/
const PHONE = /^\+[1-9]\d{7,14}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
export async function sha256(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
}

type Body = ({ status: 'ok'; chat: ChatView; token?: string }) | { status: 'error'; code: string; message: string }

const cors = (origin: string) => ({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin' })

function json(body: Body, status: number, origin: string): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) } })
}
const fail = (status: number, code: string, message: string, origin: string) => json({ status: 'error', code, message }, status, origin)

export async function handleVisitorChat(req: Request, deps: Deps): Promise<Response> {
  const origin = pickOrigin(req, CHAT_SITES)
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors(origin), 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400' } })
  }
  if (req.method !== 'POST') return fail(405, 'method', 'Método no permitido.', origin)
  if (req.headers.get('Origin') !== origin) return fail(403, 'origin', 'Sitio no permitido.', origin)

  const invalid = (message = 'Solicitud inválida.') => fail(400, 'invalid', message, origin)
  if (Number(req.headers.get('Content-Length') ?? 0) > REQUEST_MAX) return invalid()
  let body: Record<string, unknown>
  try {
    const raw = await req.text()
    if (raw.length > REQUEST_MAX) return invalid()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return invalid()
    body = parsed as Record<string, unknown>
  } catch {
    return invalid()
  }
  const text = (key: string) => (typeof body[key] === 'string' ? body[key].trim() : '')

  const message = text('message')
  const action = body.action
  if (action === 'start' || action === 'send') {
    if (!message || message.length > MESSAGE_MAX) return invalid(`Escribe tu mensaje (hasta ${MESSAGE_MAX} letras).`)
  }

  let result: RpcResult
  let token: string | undefined
  if (action === 'start') {
    const name = text('name')
    const phone = text('phone')
    const email = text('email')
    const privacy = text('privacy')
    if (name.length < 2 || name.length > NAME_MAX) return invalid('Escribe tu nombre.')
    if (!!phone === !!email) return invalid('Deja tu WhatsApp o tu correo.')
    if (phone && !PHONE.test(phone)) return invalid('Revisa tu WhatsApp.')
    if (email && (email.length > 254 || !EMAIL.test(email))) return invalid('Revisa tu correo.')
    if (!privacy || privacy.length > 60) return invalid()
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim()
    token = hex(crypto.getRandomValues(new Uint8Array(32)))
    result = await deps.rpc('visitor_chat_start', {
      p_token_hash: await sha256(token),
      p_name: name,
      p_phone: phone || null,
      p_email: email || null,
      p_body: message,
      p_privacy_version: privacy,
      p_ip_hash: ip ? await sha256(`${deps.salt}|${ip}`) : null,
    })
  } else if (action === 'send' || action === 'read') {
    const given = text('token')
    if (!TOKEN.test(given)) return invalid()
    const p_token_hash = await sha256(given)
    result = action === 'send' ? await deps.rpc('visitor_chat_send', { p_token_hash, p_body: message }) : await deps.rpc('visitor_chat_read', { p_token_hash })
  } else {
    return invalid()
  }

  const { data, error } = result
  if (error || !data) {
    if (error?.code === 'P0002') return fail(404, 'not_found', 'No encontramos esta conversación.', origin)
    if (error?.code === '22023') return invalid('Revisa tus datos.')
    if (error?.code === 'DC001') return fail(429, 'limit', 'Recibimos muchos mensajes. Inténtalo más tarde.', origin)
    return fail(500, 'server', 'No pudimos enviar tu mensaje. Inténtalo de nuevo.', origin)
  }
  return json({ status: 'ok', chat: data, ...(token ? { token } : {}) }, 200, origin)
}
