import { prepareAnnouncementImage } from '@/lib/announcementImage'
import { ANNOUNCEMENTS_PER_PAGE, IMAGE_BUCKET, IMAGE_URL_SECONDS, imagePath, type Announcement, type AnnouncementAudience, type AnnouncementDraft, type AnnouncementPage, type AnnouncementScope, type PlatformAnnouncementPage } from '@/lib/announcements'
import { noticesChanged } from '@/lib/noticesBus'
import { supabase } from '@/lib/supabase'

/** Anuncios (M15-B3): todo por RPC (0054). */

type Content = { title: string; body: string; link?: string; endsOn?: string }

// El generador marca los argumentos con default como opcionales; aceptan NULL (se omiten si van vacíos).
const content = (c: Content) => ({
  p_title: c.title.trim(),
  p_body: c.body.trim(),
  ...(c.link?.trim() ? { p_link: c.link.trim() } : {}),
  ...(c.endsOn ? { p_ends_on: c.endsOn } : {}),
})

export async function listAnnouncements(opts: { tenantId: string; scope?: AnnouncementScope; page?: number; limit?: number }): Promise<AnnouncementPage> {
  const limit = opts.limit ?? ANNOUNCEMENTS_PER_PAGE
  const { data, error } = await supabase.rpc('list_announcements', {
    p_tenant: opts.tenantId,
    p_scope: opts.scope ?? 'active',
    p_limit: limit,
    p_offset: (opts.page ?? 0) * limit,
  })
  if (error) throw error
  const out = (data ?? {}) as Partial<AnnouncementPage>
  return { total: out.total ?? 0, unread: out.unread ?? 0, items: out.items ?? [] }
}

export async function getAnnouncement(tenantId: string, id: string): Promise<Announcement> {
  const { data, error } = await supabase.rpc('get_announcement', { p_tenant: tenantId, p_id: id })
  if (error) throw error
  return data as unknown as Announcement
}

/** Marca leído (y abre su aviso en la campana). */
export async function readAnnouncement(tenantId: string, id: string): Promise<void> {
  const { error } = await supabase.rpc('read_announcement', { p_tenant: tenantId, p_id: id })
  if (error) throw error
  noticesChanged()
}

export async function createAnnouncement(tenantId: string, c: Content): Promise<string> {
  const { data, error } = await supabase.rpc('create_announcement', { p_tenant: tenantId, ...content(c) })
  if (error) throw error
  return (data as unknown as { id: string }).id
}

export async function updateAnnouncement(id: string, c: Content): Promise<void> {
  const { error } = await supabase.rpc('update_announcement', { p_id: id, ...content(c) })
  if (error) throw error
}

export async function archiveAnnouncement(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_announcement', { p_id: id })
  if (error) throw error
}

// ------------------------------------------------------------- plataforma ----
export async function platformAnnouncements(opts: { scope: 'active' | 'past'; page?: number; perPage?: number }): Promise<PlatformAnnouncementPage> {
  const perPage = opts.perPage ?? ANNOUNCEMENTS_PER_PAGE
  const { data, error } = await supabase.rpc('platform_announcements', {
    p_scope: opts.scope,
    p_limit: perPage,
    p_offset: (opts.page ?? 0) * perPage,
  })
  if (error) throw error
  const out = (data ?? {}) as Partial<PlatformAnnouncementPage>
  return { total: out.total ?? 0, items: out.items ?? [] }
}

/** `tenantId` null = a todas las clínicas. */
export async function platformCreateAnnouncement(input: Content & { tenantId: string | null; audience: AnnouncementAudience }): Promise<string> {
  const { data, error } = await supabase.rpc('platform_create_announcement', {
    // NULL = todas las clínicas: el generador lo marca como string.
    p_tenant: input.tenantId as string,
    p_audience: input.audience,
    ...content(input),
  })
  if (error) throw error
  return (data as unknown as { id: string }).id
}

export async function platformUpdateAnnouncement(id: string, c: Content): Promise<void> {
  const { error } = await supabase.rpc('platform_update_announcement', { p_id: id, ...content(c) })
  if (error) throw error
}

export async function platformArchiveAnnouncement(id: string): Promise<void> {
  const { error } = await supabase.rpc('platform_archive_announcement', { p_id: id })
  if (error) throw error
}

// ---------------------------------------------------------- imagen (0055) ----
type ImageOwner = { id: string; from_platform: boolean; tenant_id: string | null }

/**
 * Pone, cambia o quita la portada según el formulario. La imagen nueva se reduce a WebP,
 * se sube y se liga; la anterior se borra del bucket. Devuelve `false` si algo falló
 * (el anuncio ya quedó guardado: se puede volver a intentar desde «Editar»).
 */
export async function saveAnnouncementImage(a: ImageOwner, d: AnnouncementDraft): Promise<boolean> {
  const alt = d.imageAlt?.trim() ?? ''
  const current = d.currentImage ?? null
  let path: string | null
  try {
    if (d.image) {
      const file = await prepareAnnouncementImage(d.image)
      path = imagePath(a)
      const up = await supabase.storage.from(IMAGE_BUCKET).upload(path, file, { contentType: 'image/webp', upsert: false })
      if (up.error) return false
    } else if (current && d.removeImage) {
      path = null
    } else if (current) {
      path = current
    } else {
      return true
    }
    const { data, error } = await supabase.rpc('set_announcement_image', {
      p_id: a.id,
      // NULL quita la imagen: el generador marca el argumento como string.
      p_path: path as string,
      ...(path && alt ? { p_alt: alt } : {}),
    })
    if (error) return false
    const old = (data as unknown as { old_path: string | null } | null)?.old_path
    if (old) await supabase.storage.from(IMAGE_BUCKET).remove([old]).catch(() => undefined)
    return true
  } catch {
    return false
  }
}

const urlCache = new Map<string, { url: string; until: number }>()

/** Enlaces firmados y temporales de las portadas (se reusan mientras sigan vigentes). */
export async function announcementImageUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now()
  const out: Record<string, string> = {}
  const missing = [...new Set(paths)].filter((p) => {
    const hit = urlCache.get(p)
    if (hit && hit.until > now) out[p] = hit.url
    return !out[p]
  })
  if (missing.length > 0) {
    const { data, error } = await supabase.storage.from(IMAGE_BUCKET).createSignedUrls(missing, IMAGE_URL_SECONDS)
    if (error) throw error
    for (const r of data ?? []) {
      if (!r.path || !r.signedUrl) continue
      out[r.path] = r.signedUrl
      urlCache.set(r.path, { url: r.signedUrl, until: now + (IMAGE_URL_SECONDS - 60) * 1000 })
    }
  }
  return out
}
