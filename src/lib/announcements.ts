import { rpcErrorMessage } from '@/lib/errors'

/** Reglas puras de «Anuncios» (M15-B3). La base aplica las mismas (0054). */

export type AnnouncementAudience = 'team' | 'management'
export type AnnouncementScope = 'active' | 'unread' | 'past'

export type Announcement = {
  id: string
  title: string
  body: string
  link_url: string | null
  ends_on: string | null
  from_platform: boolean
  audience: AnnouncementAudience
  created_at: string
  updated_at: string
  archived_at: string | null
  author_name: string | null
  read: boolean
  mine: boolean
  can_edit: boolean
  can_archive: boolean
  /** Cuántas personas lo leyeron (solo la gerencia, en los de su clínica). */
  reads: number | null
}
export type AnnouncementPage = { total: number; unread: number; items: Announcement[] }

/** Anuncio de la plataforma visto desde dentro - Admin. */
export type PlatformAnnouncement = {
  id: string
  title: string
  body: string
  link_url: string | null
  ends_on: string | null
  audience: AnnouncementAudience
  tenant_id: string | null
  tenant_name: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
  reads: number
}
export type PlatformAnnouncementPage = { total: number; items: PlatformAnnouncement[] }

export const ANNOUNCEMENTS_PATH = '/anuncios'
export const PLATFORM_ANNOUNCEMENTS_PATH = '/plataforma/anuncios'
export const announcementHref = (id: string) => `${ANNOUNCEMENTS_PATH}/${id}`
export const ANNOUNCEMENTS_PER_PAGE = 20
/** Tarjeta de Inicio: hasta 3 no leídos. */
export const HOME_ANNOUNCEMENTS = 3
export const TITLE_MAX = 120
export const BODY_MAX = 2000
export const LINK_MAX = 500

export const AUDIENCE_LABEL: Record<AnnouncementAudience, string> = { team: 'Todo el equipo', management: 'Solo la gerencia' }

/** Quién publica en la clínica: la dueña o el dueño y la administración. */
export const canPublish = (role: string | undefined) => role === 'owner' || role === 'admin'

/** Enlace válido: https://… (o http://) o una ruta de la app «/…». */
export function linkProblem(link: string): string | null {
  const v = link.trim()
  if (!v) return null
  if (v.length > LINK_MAX || !/^(https?:\/\/\S+|\/\S*)$/.test(v)) return 'El enlace debe empezar con https://'
  return null
}

/** Ruta dentro de la app (se abre sin salir) o enlace externo. */
export const isInternalLink = (link: string) => link.startsWith('/') && !link.startsWith('//')

export type AnnouncementDraft = { title: string; body: string; link: string; endsOn: string }
export const emptyDraft: AnnouncementDraft = { title: '', body: '', link: '', endsOn: '' }

/** Errores del formulario (mismos límites que la base). `today` en YYYY-MM-DD. */
export function draftProblems(d: AnnouncementDraft, today: string): Partial<Record<'title' | 'body' | 'link' | 'endsOn', string>> {
  const out: Partial<Record<'title' | 'body' | 'link' | 'endsOn', string>> = {}
  const title = d.title.trim()
  if (title.length < 3 || title.length > TITLE_MAX) out.title = 'Escribe el título (de 3 a 120 letras).'
  const body = d.body.trim()
  if (!body || body.length > BODY_MAX) out.body = 'Escribe el texto (hasta 2000 letras).'
  const link = linkProblem(d.link)
  if (link) out.link = `${link}.`
  if (d.endsOn && d.endsOn < today) out.endsOn = 'La fecha de fin no puede ser anterior a hoy.'
  return out
}

const LONG_DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/** «Hasta el 24 de diciembre» (la fecha de fin es un día, sin hora). */
export const endsLabel = (endsOn: string) => `Hasta el ${LONG_DAY.format(new Date(`${endsOn}T12:00:00Z`))}`
export const publishedLabel = (iso: string) => SHORT.format(new Date(iso))

/** «De dentro» o el nombre de quien lo publicó. */
export const sourceLabel = (a: Pick<Announcement, 'from_platform' | 'author_name'>) => (a.from_platform ? 'De dentro' : (a.author_name ?? 'Tu clínica'))

export const readsLabel = (n: number) => (n === 1 ? '1 persona lo leyó' : `${n} personas lo leyeron`)

/** Mensaje de un error de las RPC de anuncios: la base ya trae el texto para la persona. */
export function announcementErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  if ((error?.code === '22023' || error?.code === '42501' || error?.code === 'P0002') && error.message) {
    return error.message.endsWith('.') ? error.message : `${error.message}.`
  }
  return rpcErrorMessage(error)
}
