import { consentSignatureArgs } from '@/data/patients'
import type { ConsentSignature } from '@/lib/signatures'
import type { LeadStats, LeadStatus } from '@/lib/leads'
import type { ConsentMethod, PatientSource, Tables } from '@/lib/db'
import { supabase } from '@/lib/supabase'

export type Lead = Tables<'leads'>
export type LeadActivity = Tables<'lead_activity'> & { actorName: string }
export const LEADS_PER_COLUMN = 50

/** Una columna del Kanban: los más recientes primero, con el total (paginado en el servidor). */
export async function listLeadColumn(opts: { tenantId: string; status: LeadStatus; source?: PatientSource | '' }): Promise<{ rows: Lead[]; total: number }> {
  let q = supabase.from('leads').select('*', { count: 'exact' }).eq('tenant_id', opts.tenantId).eq('status', opts.status)
  if (opts.source) q = q.eq('source', opts.source)
  const { data, error, count } = await q.order('status_changed_at', { ascending: false }).range(0, LEADS_PER_COLUMN - 1)
  if (error) throw error
  return { rows: (data ?? []) as Lead[], total: count ?? 0 }
}

export async function getLead(id: string): Promise<Lead | null> {
  const { data, error } = await supabase.from('leads').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as Lead | null) ?? null
}

export async function listLeadActivity(leadId: string): Promise<LeadActivity[]> {
  const { data, error } = await supabase.from('lead_activity').select('*').eq('lead_id', leadId).order('created_at', { ascending: false }).range(0, 99)
  if (error) throw error
  const rows = (data ?? []) as Tables<'lead_activity'>[]
  const ids = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => Boolean(x)))]
  let names = new Map<string, string>()
  if (ids.length) {
    const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', ids)
    names = new Map(((profiles ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]))
  }
  return rows.map((r) => ({ ...r, actorName: (r.actor_id && names.get(r.actor_id)) || 'Equipo' }))
}

export type NewLead = { tenantId: string; fullName: string; phoneE164: string | null; email: string; interest: string; source: PatientSource; assignedTo: string | null; noticeShared: boolean }

export async function createLead(l: NewLead): Promise<Lead> {
  const { data, error } = await supabase.rpc('create_lead', {
    p_tenant: l.tenantId,
    p_full_name: l.fullName,
    p_notice_shared: l.noticeShared,
    ...(l.phoneE164 ? { p_phone_e164: l.phoneE164 } : {}),
    ...(l.email.trim() ? { p_email: l.email.trim() } : {}),
    p_interest: l.interest.trim(),
    p_source: l.source,
    ...(l.assignedTo ? { p_assigned_to: l.assignedTo } : {}),
  })
  if (error) throw error
  return data as Lead
}

/** Solo los campos que cambian ('' borra teléfono, correo o responsable). */
export async function updateLead(id: string, c: { fullName?: string; phoneE164?: string; email?: string; interest?: string; source?: PatientSource; assignedTo?: string }): Promise<void> {
  const { error } = await supabase.rpc('update_lead', {
    p_lead: id,
    ...(c.fullName !== undefined ? { p_full_name: c.fullName } : {}),
    ...(c.phoneE164 !== undefined ? { p_phone_e164: c.phoneE164 } : {}),
    ...(c.email !== undefined ? { p_email: c.email } : {}),
    ...(c.interest !== undefined ? { p_interest: c.interest } : {}),
    ...(c.source !== undefined ? { p_source: c.source } : {}),
    ...(c.assignedTo !== undefined ? { p_assigned_to: c.assignedTo } : {}),
  })
  if (error) throw error
}

export async function setLeadStatus(id: string, status: LeadStatus, reason?: string): Promise<void> {
  const { error } = await supabase.rpc('set_lead_status', { p_lead: id, p_status: status, ...(reason?.trim() ? { p_reason: reason.trim() } : {}) })
  if (error) throw error
}

export async function addLeadNote(id: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('add_lead_note', { p_lead: id, p_body: body.trim() })
  if (error) throw error
}

/** Los motivos que admite `delete_lead`: de una lista, para no dejar datos de la persona en la auditoría. */
export const DELETE_REASONS = [
  { value: 'solicitud', label: 'La persona lo pidió' },
  { value: 'duplicado', label: 'Está duplicado' },
  { value: 'prueba', label: 'Era una prueba' },
  { value: 'otro', label: 'Otro motivo' },
] as const

/** Borra el lead al momento, sin vuelta atrás. Solo gerencia. */
export async function deleteLead(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('delete_lead', { p_lead: id, p_reason: reason })
  if (error) throw error
}

export async function leadStats(tenantId: string, since: string): Promise<LeadStats> {
  const { data, error } = await supabase.rpc('lead_stats', { p_tenant: tenantId, p_since: since })
  if (error) throw error
  return data as unknown as LeadStats
}

export type PatientMatch = { id: string; full_name: string; phone_e164: string | null; email: string | null }

/** Pacientes con el mismo teléfono o correo que el lead (para no duplicar). */
export async function leadPatientMatches(leadId: string): Promise<PatientMatch[]> {
  const { data, error } = await supabase.rpc('lead_patient_matches', { p_lead: leadId })
  if (error) throw error
  return (data ?? []) as PatientMatch[]
}

/**
 * Convierte el lead en paciente. Con `existingPatientId` lo vincula con un paciente que ya
 * existe; si no, lo crea con su consentimiento. Sus citas pasan a la ficha.
 */
export async function convertLead(
  leadId: string,
  opts: { consentMethod: ConsentMethod; birthDate: string; primaryDoctorId: string; consentSignature?: ConsentSignature | null } | { existingPatientId: string },
): Promise<{ id: string }> {
  const args =
    'existingPatientId' in opts
      ? { p_lead: leadId, p_patient: opts.existingPatientId }
      : {
          p_lead: leadId,
          p_consent_method: opts.consentMethod,
          ...(opts.birthDate ? { p_birth_date: opts.birthDate } : {}),
          ...(opts.primaryDoctorId ? { p_primary_doctor: opts.primaryDoctorId } : {}),
          ...(opts.consentMethod === 'digital' ? consentSignatureArgs(opts.consentSignature) : {}),
        }
  const { data, error } = await supabase.rpc('convert_lead', args)
  if (error) throw error
  return data as { id: string }
}

/** Cuántos leads siguen en «Nuevo» (cabecera de Inicio). Solo cuenta, no trae filas. */
export async function countNewLeads(tenantId: string): Promise<number> {
  const { count, error } = await supabase.from('leads').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'nuevo')
  if (error) throw error
  return count ?? 0
}
