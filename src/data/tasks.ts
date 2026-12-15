import type { Tables } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { TASKS_PER_PAGE, type AgendaTask, type TaskItem, type TaskScope, type TaskStatus } from '@/lib/tasks'

export type Task = Tables<'tasks'>

/** Lista paginada en el servidor (`list_tasks`). */
export async function listTasks(opts: {
  tenantId: string
  scope?: TaskScope
  status?: TaskStatus
  until?: string
  patientId?: string
  quoteId?: string
  page?: number
  perPage?: number
}): Promise<{ total: number; items: TaskItem[] }> {
  const perPage = opts.perPage ?? TASKS_PER_PAGE
  const { data, error } = await supabase.rpc('list_tasks', {
    p_tenant: opts.tenantId,
    p_scope: opts.scope ?? 'mine',
    p_status: opts.status ?? 'pendiente',
    ...(opts.until ? { p_until: opts.until } : {}),
    ...(opts.patientId ? { p_patient: opts.patientId } : {}),
    ...(opts.quoteId ? { p_quote: opts.quoteId } : {}),
    p_limit: perPage,
    p_offset: (opts.page ?? 0) * perPage,
  })
  if (error) throw error
  const out = (data ?? { total: 0, items: [] }) as unknown as { total: number; items: TaskItem[] }
  return { total: out.total ?? 0, items: out.items ?? [] }
}

/** Mis tareas con hora entre dos fechas (incluidas) para la agenda (`list_agenda_tasks`, máx. 62 días). */
export async function listAgendaTasks(opts: { tenantId: string; from: string; to: string }): Promise<AgendaTask[]> {
  const { data, error } = await supabase.rpc('list_agenda_tasks', { p_tenant: opts.tenantId, p_from: opts.from, p_to: opts.to })
  if (error) throw error
  return (data ?? []) as unknown as AgendaTask[]
}

export type NewTask = {
  tenantId: string
  title: string
  dueDate: string
  dueTime?: string
  assignedTo?: string
  note?: string
  patientId?: string
  leadId?: string
  quoteId?: string
}

export async function createTask(t: NewTask): Promise<Task> {
  const { data, error } = await supabase.rpc('create_task', {
    p_tenant: t.tenantId,
    p_title: t.title.trim(),
    p_due_date: t.dueDate,
    ...(t.dueTime ? { p_due_time: t.dueTime } : {}),
    ...(t.assignedTo ? { p_assigned_to: t.assignedTo } : {}),
    ...(t.note?.trim() ? { p_note: t.note.trim() } : {}),
    ...(t.patientId ? { p_patient: t.patientId } : {}),
    ...(t.leadId ? { p_lead: t.leadId } : {}),
    ...(t.quoteId ? { p_quote: t.quoteId } : {}),
  })
  if (error) throw error
  return data as Task
}

/** Solo lo que cambia (dueTime '' quita la hora; note '' la borra). */
export async function updateTask(id: string, c: { title?: string; dueDate?: string; dueTime?: string; assignedTo?: string; note?: string }): Promise<void> {
  const { error } = await supabase.rpc('update_task', {
    p_task: id,
    ...(c.title !== undefined ? { p_title: c.title.trim() } : {}),
    ...(c.dueDate !== undefined ? { p_due_date: c.dueDate } : {}),
    ...(c.dueTime !== undefined ? { p_due_time: c.dueTime } : {}),
    ...(c.assignedTo !== undefined ? { p_assigned_to: c.assignedTo } : {}),
    ...(c.note !== undefined ? { p_note: c.note.trim() } : {}),
  })
  if (error) throw error
}

export async function setTaskStatus(id: string, status: TaskStatus, reason?: string): Promise<void> {
  const { error } = await supabase.rpc('set_task_status', { p_task: id, p_status: status, ...(reason?.trim() ? { p_reason: reason.trim() } : {}) })
  if (error) throw error
}

/** Recordatorio previo en minutos (null lo quita). Requiere que la tarea tenga hora. */
export async function setTaskReminder(id: string, minutes: number | null): Promise<void> {
  // El generador de tipos marca p_minutes como number aunque acepta NULL.
  const { error } = await supabase.rpc('set_task_reminder', { p_task: id, p_minutes: minutes as number })
  if (error) throw error
}

/** Elimina para siempre una tarea anulada (con sus avisos). */
export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_task', { p_task: id })
  if (error) throw error
}

export async function getTask(id: string): Promise<Task | null> {
  const { data, error } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as Task | null) ?? null
}

export type QuoteBrief = { title: string; total: number; down_payment: number; installments: number }

/** Nombre de lo ligado (paciente, lead o presupuesto) para mostrarlo en el formulario. */
export async function taskLinkInfo(link: { patientId?: string | null; leadId?: string | null; quoteId?: string | null }): Promise<{
  patient_id: string | null
  patient_name: string | null
  lead_id: string | null
  lead_name: string | null
  quote_id: string | null
  quote_folio: number | null
  /** Doctor tratante del paciente (para ofrecer solo a quien puede verlo). */
  patient_doctor_id: string | null
  /** Datos del presupuesto para llenar la tarea (M8-A). */
  quote: QuoteBrief | null
}> {
  let patientId = link.patientId ?? null
  let quoteFolio: number | null = null
  let quote: QuoteBrief | null = null
  if (link.quoteId) {
    const { data } = await supabase.from('quotes').select('folio, patient_id, title, total, down_payment, installments').eq('id', link.quoteId).maybeSingle()
    const q = data as (QuoteBrief & { folio: number; patient_id: string }) | null
    quoteFolio = q?.folio ?? null
    patientId = q?.patient_id ?? patientId
    quote = q ? { title: q.title, total: Number(q.total), down_payment: Number(q.down_payment), installments: q.installments } : null
  }
  let patientName: string | null = null
  let doctorId: string | null = null
  if (patientId) {
    const { data } = await supabase.from('patients').select('full_name, primary_doctor_id').eq('id', patientId).maybeSingle()
    const p = data as { full_name: string; primary_doctor_id: string | null } | null
    patientName = p?.full_name ?? null
    doctorId = p?.primary_doctor_id ?? null
  }
  let leadName: string | null = null
  if (link.leadId) {
    const { data } = await supabase.from('leads').select('full_name').eq('id', link.leadId).maybeSingle()
    leadName = (data as { full_name: string } | null)?.full_name ?? null
  }
  return { patient_id: patientId, patient_name: patientName, lead_id: link.leadId ?? null, lead_name: leadName, quote_id: link.quoteId ?? null, quote_folio: quoteFolio, patient_doctor_id: doctorId, quote }
}

/**
 * Tareas pendientes de hoy o antes ligadas a esos presupuestos (para la etiqueta del Kanban).
 * Lectura con RLS: cada quien ve lo que su rol permite. Hasta 50 presupuestos por llamada.
 */
export async function quotesOpenTasks(
  tenantId: string,
  quoteIds: string[],
  today: string,
): Promise<Pick<Task, 'quote_id' | 'status' | 'due_date' | 'due_time'>[]> {
  if (quoteIds.length === 0) return []
  const { data, error } = await supabase
    .from('tasks')
    .select('quote_id, status, due_date, due_time')
    .eq('tenant_id', tenantId)
    .eq('status', 'pendiente')
    .in('quote_id', quoteIds)
    .lte('due_date', today)
    .range(0, 999)
  if (error) throw error
  return data ?? []
}
