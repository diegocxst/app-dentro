import { noticesChanged } from '@/lib/noticesBus'
import { supabase } from '@/lib/supabase'
import { NOTIFICATIONS_PER_PAGE, type NotificationPage, type NotificationScope } from '@/lib/notifications'

/** Mis notificaciones (`list_notifications`): 'recent' para la campana e Inicio, 'all' para la página. */
export async function listNotifications(opts: { tenantId: string; scope?: NotificationScope; page?: number; perPage?: number }): Promise<NotificationPage> {
  const perPage = opts.perPage ?? NOTIFICATIONS_PER_PAGE
  const { data, error } = await supabase.rpc('list_notifications', {
    p_tenant: opts.tenantId,
    p_scope: opts.scope ?? 'recent',
    p_limit: perPage,
    p_offset: (opts.page ?? 0) * perPage,
  })
  if (error) throw error
  const out = (data ?? {}) as unknown as Partial<NotificationPage>
  return { total: out.total ?? 0, unread: out.unread ?? 0, items: out.items ?? [] }
}

/** Abre una notificación (`id`), las de una tarea (`task`) o todas (sin ninguno). */
export async function openNotifications(tenantId: string, which: { id?: string; task?: string } = {}): Promise<void> {
  const { error } = await supabase.rpc('open_notifications', { p_tenant: tenantId, ...(which.id ? { p_id: which.id } : {}), ...(which.task ? { p_task: which.task } : {}) })
  if (error) throw error
  noticesChanged()
}
