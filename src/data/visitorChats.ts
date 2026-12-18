import { supabase } from '@/lib/supabase'
import { VISITORS_PER_PAGE, type VisitorChatDetail, type VisitorChatPage, type VisitorStatus } from '@/lib/visitorChat'

/** Mensajes de visitantes de dentro.mx (dentro - Admin, M14-B2). Solo el superadmin. */
export async function listVisitorChats(opts: { status?: VisitorStatus | null; search?: string; page?: number }): Promise<VisitorChatPage> {
  const { data, error } = await supabase.rpc('platform_visitor_chats', {
    ...(opts.status ? { p_status: opts.status } : {}),
    ...(opts.search ? { p_search: opts.search } : {}),
    p_limit: VISITORS_PER_PAGE,
    p_offset: (opts.page ?? 0) * VISITORS_PER_PAGE,
  })
  if (error) throw error
  return data as unknown as VisitorChatPage
}

export async function getVisitorChat(id: string): Promise<VisitorChatDetail> {
  const { data, error } = await supabase.rpc('platform_visitor_chat', { p_chat: id })
  if (error) throw error
  return data as unknown as VisitorChatDetail
}

export async function replyVisitor(id: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('platform_reply_visitor', { p_chat: id, p_body: body })
  if (error) throw error
}

export async function setVisitorStatus(id: string, status: VisitorStatus): Promise<void> {
  const { error } = await supabase.rpc('platform_set_visitor_status', { p_chat: id, p_status: status })
  if (error) throw error
}
