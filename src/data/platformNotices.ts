import { noticesChanged } from '@/lib/noticesBus'
import { supabase } from '@/lib/supabase'
import type { PlatformNoticePage } from '@/lib/platformNotices'

export const PLATFORM_NOTICES_PER_PAGE = 25

/** Mis avisos de dentro - Admin (`list_platform_notifications`). */
export async function listPlatformNotices(opts: { scope?: 'recent' | 'all'; page?: number; perPage?: number } = {}): Promise<PlatformNoticePage> {
  const perPage = opts.perPage ?? PLATFORM_NOTICES_PER_PAGE
  const { data, error } = await supabase.rpc('list_platform_notifications', {
    p_scope: opts.scope ?? 'recent',
    p_limit: perPage,
    p_offset: (opts.page ?? 0) * perPage,
    p_visitors: true,
  })
  if (error) throw error
  const out = (data ?? {}) as unknown as Partial<PlatformNoticePage>
  return { total: out.total ?? 0, unread: out.unread ?? 0, items: out.items ?? [] }
}

/** Abre un aviso (`id`) o todos los míos. */
export async function openPlatformNotices(id?: string): Promise<void> {
  const { error } = await supabase.rpc('open_platform_notifications', id ? { p_id: id } : {})
  if (error) throw error
  noticesChanged()
}
