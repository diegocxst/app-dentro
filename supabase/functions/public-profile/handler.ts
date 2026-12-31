// Lógica de la Edge Function `public-profile` (sin dependencias de Deno: se prueba con Vitest).
//
// Perfil público de una clínica (E6-A · M13). Es pública: el visitante no tiene cuenta.
//   GET  ?slug=…         → la página en HTML (la entrega perfil.php desde dentro.mx)
//   GET  ?slug=…&logo=1  → el logo, solo de perfiles a la vista (el bucket es privado)
//   POST { event, … }    → una visita o un toque, sin datos de la persona ni de su conexión
//   POST { slug, … }     → los datos del visitante, que entran como lead
// La base decide qué se ve y aplica los límites. De la conexión solo se manda una huella con
// clave, nunca la IP. Nunca registra nombres ni contactos.

import { pickOrigin } from '../_shared/origins.ts'
import { PROFILE_NOTICE_VERSION, renderMissingProfile, renderProfile, WHEN_OPTIONS, type ProfileView } from '../_shared/profilePage.ts'

/** Sitios que pueden mandar el formulario (el primero es el público). */
export const PROFILE_SITES = ['https://dentro.mx', 'https://www.dentro.mx', 'http://localhost:5174']
const REQUEST_MAX = 4_000
const SLUG = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const EVENTS = new Set(['visit', 'whatsapp', 'map', 'social', 'share'])
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type DbError = { code?: string | undefined } | null
export type Deps = {
  read: (slug: string) => Promise<{ data: { profile: ProfileView; logo_path: string | null } | null; error: DbError }>
  submit: (args: Record<string, string | null>) => Promise<{ error: DbError }>
  track: (args: { p_slug: string; p_kind: string; p_source: string; p_network: string | null; p_visitor: string }) => Promise<unknown>
  logo: (path: string) => Promise<Blob | null>
  /** Dirección pública de esta función. */
  url: string
  /** Clave para la huella de la conexión. */
  salt: string
}

/** Mismas reglas que `normalizePhone` de la app (una prueba las compara). */
export function normalizeMxPhone(input: string): string | null {
  const text = input.trim()
  const international = text.startsWith('+') || text.startsWith('00')
  let digits = text.replace(/\D/g, '')
  if (text.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 13 && digits.startsWith('521')) digits = `52${digits.slice(3)}`
  else if (!international && digits.length === 10) digits = `52${digits}`
  else if (!international && !(digits.length === 12 && digits.startsWith('52'))) return null
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null
}

async function sha256(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const html = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

async function handleGet(req: Request, deps: Deps): Promise<Response> {
  const query = new URL(req.url).searchParams
  const slug = (query.get('slug') ?? '').toLowerCase()
  if (!SLUG.test(slug)) return html(renderMissingProfile(), 404)
  const { data, error } = await deps.read(slug)
  if (error && error.code !== 'P0002') return new Response('Error', { status: 502, headers: { 'Cache-Control': 'no-store' } })
  if (!data) return html(renderMissingProfile(), 404)

  if (query.get('logo') === '1') {
    const file = data.logo_path ? await deps.logo(data.logo_path) : null
    if (!file) return new Response(null, { status: 404 })
    return new Response(file, { headers: { 'Content-Type': file.type || 'image/png', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } })
  }
  const logoUrl = data.logo_path ? `${deps.url}?slug=${slug}&logo=1` : null
  return html(renderProfile(data.profile, { logoUrl, submitUrl: deps.url }), 200)
}

export async function handlePublicProfile(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'GET' || req.method === 'HEAD') return handleGet(req, deps)

  const origin = pickOrigin(req, PROFILE_SITES)
  const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400' } })
  }
  const json = (status: number, body: { status: 'ok' } | { status: 'error'; message: string }) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } })
  const fail = (status: number, message: string) => json(status, { status: 'error', message })

  if (req.method !== 'POST') return fail(405, 'Método no permitido.')
  if (req.headers.get('Origin') !== origin) return fail(403, 'Sitio no permitido.')
  let body: Record<string, unknown>
  try {
    const raw = await req.text()
    const parsed: unknown = raw.length <= REQUEST_MAX ? JSON.parse(raw) : null
    if (typeof parsed !== 'object' || parsed === null) return fail(400, 'Solicitud inválida.')
    body = parsed as Record<string, unknown>
  } catch {
    return fail(400, 'Solicitud inválida.')
  }
  const text = (key: string) => (typeof body[key] === 'string' ? body[key].trim() : '')

  // Medición: contesta igual aunque la base la ignore.
  if (body.event !== undefined) {
    if (!EVENTS.has(text('event')) || !SLUG.test(text('slug')) || !UUID.test(text('visitor'))) return fail(400, 'Solicitud inválida.')
    await deps.track({ p_slug: text('slug'), p_kind: text('event'), p_source: text('source'), p_network: text('network') || null, p_visitor: text('visitor') })
    return json(200, { status: 'ok' })
  }

  // Campo trampa: una persona no lo ve. Al robot se le contesta que todo salió bien.
  if (text('website')) return json(200, { status: 'ok' })
  const slug = text('slug')
  const name = text('name')
  const contact = text('contact')
  const treatment = text('treatment')
  const when = text('when')
  const notice = text('notice')
  if (!SLUG.test(slug) || !notice || (treatment && !UUID.test(treatment))) return fail(400, 'Solicitud inválida.')
  if (name.length < 2 || name.length > 120) return fail(400, 'Escribe tu nombre.')
  const email = contact.includes('@') ? contact.toLowerCase() : null
  const phone = email ? null : normalizeMxPhone(contact)
  if (email ? email.length > 254 || !EMAIL.test(email) : !phone) return fail(400, 'Revisa tu WhatsApp (10 dígitos) o tu correo.')
  if (!WHEN_OPTIONS.some((w) => w.value === when)) return fail(400, 'Elige cuándo te acomoda.')
  if (body.accepted !== true) return fail(400, 'Acepta el aviso de privacidad para enviarnos tus datos.')

  // Lo que se guarda es lo que la persona leyó: una página abierta desde antes trae otro aviso.
  if (notice !== PROFILE_NOTICE_VERSION) return fail(409, 'Actualizamos el aviso de privacidad. Recarga la página para leerlo y vuelve a enviar tus datos.')

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim()
  const { error } = await deps.submit({
    p_slug: slug, p_name: name, p_phone: phone, p_email: email, p_treatment: treatment || null, p_when: when,
    p_notice_version: notice, p_ip_hash: ip ? await sha256(`${deps.salt}|${ip}`) : null,
  })
  if (!error) return json(200, { status: 'ok' })
  if (error.code === 'P0002') return fail(404, 'Esta página ya no está disponible.')
  if (error.code === '22023') return fail(400, 'Revisa tus datos.')
  if (error.code === 'DP001') return fail(429, 'Recibimos muchos envíos. Inténtalo más tarde.')
  return fail(500, 'No pudimos enviar tus datos. Inténtalo de nuevo.')
}
