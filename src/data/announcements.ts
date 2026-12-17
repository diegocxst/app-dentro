import { ANNOUNCEMENTS_PER_PAGE, type Announcement, type AnnouncementAudience, type AnnouncementPage, type AnnouncementScope, type PlatformAnnouncementPage } from '@/lib/announcements'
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
export async function platformAnnouncements(opts: { scope: 'active' | 'past'; page?: number }): Promise<PlatformAnnouncementPage> {
  const { data, error } = await supabase.rpc('platform_announcements', {
    p_scope: opts.scope,
    p_limit: ANNOUNCEMENTS_PER_PAGE,
    p_offset: (opts.page ?? 0) * ANNOUNCEMENTS_PER_PAGE,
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
