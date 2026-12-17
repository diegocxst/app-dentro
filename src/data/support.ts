import { ATTACHMENT_URL_SECONDS, attachmentPath, fileExt, SUPPORT_BUCKET, TICKETS_PER_PAGE, type TicketDetail, type TicketKind, type TicketPage, type TicketStatus } from '@/lib/support'
import { supabase } from '@/lib/supabase'

const page = (data: unknown): TicketPage => {
  const out = (data ?? {}) as Partial<TicketPage>
  return { total: out.total ?? 0, items: out.items ?? [], ...(out.open !== undefined ? { open: out.open } : {}) }
}

/** Mis tickets en la clínica (la gerencia ve todos). */
export async function listTickets(opts: { tenantId: string; status?: TicketStatus | null; page?: number }): Promise<TicketPage> {
  const { data, error } = await supabase.rpc('list_support_tickets', {
    p_tenant: opts.tenantId,
    ...(opts.status ? { p_status: opts.status } : {}),
    p_limit: TICKETS_PER_PAGE,
    p_offset: (opts.page ?? 0) * TICKETS_PER_PAGE,
  })
  if (error) throw error
  return page(data)
}

export async function getTicket(id: string): Promise<TicketDetail> {
  const { data, error } = await supabase.rpc('get_support_ticket', { p_ticket: id })
  if (error) throw error
  return data as unknown as TicketDetail
}

/** Sube las capturas al bucket privado y las liga al mensaje. */
async function attach(tenantId: string, ticketId: string, messageId: string, files: File[]) {
  if (files.length === 0) return
  const paths: string[] = []
  for (const f of files) {
    const ext = fileExt(f)
    if (!ext) continue
    const path = attachmentPath(tenantId, ticketId, ext)
    const { error } = await supabase.storage.from(SUPPORT_BUCKET).upload(path, f, { contentType: f.type, upsert: false })
    if (error) throw Object.assign(error, { code: 'upload' })
    paths.push(path)
  }
  const { error } = await supabase.rpc('attach_support_files', { p_message: messageId, p_paths: paths })
  if (error) throw error
}

export async function createTicket(input: { tenantId: string; kind: TicketKind; subject: string; body: string; files?: File[] }): Promise<{ id: string; number: number; filesFailed: boolean }> {
  const { data, error } = await supabase.rpc('create_support_ticket', { p_tenant: input.tenantId, p_kind: input.kind, p_subject: input.subject, p_body: input.body })
  if (error) throw error
  const out = data as unknown as { id: string; number: number; message_id: string }
  let filesFailed = false
  try {
    await attach(input.tenantId, out.id, out.message_id, input.files ?? [])
  } catch {
    filesFailed = true
  }
  return { id: out.id, number: out.number, filesFailed }
}

/** Contestar: la clínica o, con `asPlatform`, la plataforma (con estatus opcional). */
export async function replyTicket(input: { ticket: TicketDetail; body: string; files?: File[]; asPlatform?: boolean; status?: TicketStatus | null }): Promise<{ filesFailed: boolean }> {
  const { data, error } = input.asPlatform
    ? await supabase.rpc('platform_reply_ticket', { p_ticket: input.ticket.id, p_body: input.body, ...(input.status ? { p_status: input.status } : {}) })
    : await supabase.rpc('reply_support_ticket', { p_ticket: input.ticket.id, p_body: input.body })
  if (error) throw error
  const out = data as unknown as { message_id: string }
  try {
    await attach(input.ticket.tenant_id, input.ticket.id, out.message_id, input.files ?? [])
    return { filesFailed: false }
  } catch {
    return { filesFailed: true }
  }
}

export async function setTicketStatus(ticketId: string, status: TicketStatus): Promise<void> {
  const { error } = await supabase.rpc('platform_set_ticket_status', { p_ticket: ticketId, p_status: status })
  if (error) throw error
}

/** Enlace firmado y temporal a una captura (solo quien ve el ticket). */
export async function attachmentUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(SUPPORT_BUCKET).createSignedUrl(path, ATTACHMENT_URL_SECONDS)
  if (error || !data?.signedUrl) throw error ?? new Error('Sin enlace')
  return data.signedUrl
}

/** Todos los tickets (dentro - Admin). */
export async function platformTickets(opts: { status?: TicketStatus | null; search?: string; page?: number }): Promise<TicketPage> {
  const { data, error } = await supabase.rpc('platform_tickets', {
    ...(opts.status ? { p_status: opts.status } : {}),
    ...(opts.search ? { p_search: opts.search } : {}),
    p_limit: TICKETS_PER_PAGE,
    p_offset: (opts.page ?? 0) * TICKETS_PER_PAGE,
  })
  if (error) throw error
  return page(data)
}
