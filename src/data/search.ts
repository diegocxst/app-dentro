import type { LeadStatus } from '@/lib/leads'
import { likePattern } from '@/lib/patients'
import type { QuoteStatus } from '@/lib/quotes'
import { SEARCH_LIMIT, type SearchQuery } from '@/lib/search'
import { supabase } from '@/lib/supabase'

export type PatientHit = { id: string; full_name: string; phone_e164: string | null; record_number: number | null }
export type LeadHit = { id: string; full_name: string; phone_e164: string | null; status: LeadStatus; converted_patient_id: string | null }
export type QuoteHit = { id: string; folio: number; title: string | null; total: number; status: QuoteStatus; patientName: string }
export type SearchResults = { patients: PatientHit[]; leads: LeadHit[]; quotes: QuoteHit[] }

const nameOrPhone = (q: SearchQuery) =>
  q.digits.length >= 4 ? `full_name.ilike.${likePattern(q.text)},phone_e164.ilike.%${q.digits}%` : `full_name.ilike.${likePattern(q.text)}`

async function patients(tenantId: string, q: SearchQuery, limit: number): Promise<PatientHit[]> {
  let b = supabase.from('patients').select('id, full_name, phone_e164, record_number').eq('tenant_id', tenantId).is('archived_at', null)
  b = q.record !== null ? b.eq('record_number', q.record) : b.or(nameOrPhone(q))
  const { data, error } = await b.order('full_name', { ascending: true }).range(0, limit - 1)
  if (error) throw error
  return (data ?? []) as PatientHit[]
}

async function leads(tenantId: string, q: SearchQuery): Promise<LeadHit[]> {
  const { data, error } = await supabase
    .from('leads')
    .select('id, full_name, phone_e164, status, converted_patient_id')
    .eq('tenant_id', tenantId)
    .or(nameOrPhone(q))
    .order('created_at', { ascending: false })
    .range(0, SEARCH_LIMIT - 1)
  if (error) throw error
  return (data ?? []) as LeadHit[]
}

async function quotes(tenantId: string, q: SearchQuery): Promise<QuoteHit[]> {
  let b = supabase.from('quotes').select('id, folio, title, total, status, patient_id').eq('tenant_id', tenantId)
  if (q.folio !== null) b = b.eq('folio', q.folio)
  else {
    // Por nombre del paciente: sus presupuestos más recientes.
    const ids = (await patients(tenantId, q, 20)).map((p) => p.id)
    if (ids.length === 0) return []
    b = b.in('patient_id', ids)
  }
  const { data, error } = await b.order('created_at', { ascending: false }).range(0, SEARCH_LIMIT - 1)
  if (error) throw error
  const rows = (data ?? []) as { id: string; folio: number; title: string | null; total: number; status: QuoteStatus; patient_id: string }[]
  if (rows.length === 0) return []
  const { data: names, error: e2 } = await supabase.from('patients').select('id, full_name').in('id', [...new Set(rows.map((r) => r.patient_id))])
  if (e2) throw e2
  const byId = new Map(((names ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]))
  return rows.map(({ patient_id, ...r }) => ({ ...r, total: Number(r.total), patientName: byId.get(patient_id) ?? 'Paciente' }))
}

/** Pacientes, leads y presupuestos (RLS: cada quien ve solo lo que puede). Máximo 5 de cada uno. */
export async function searchAll(opts: { tenantId: string; query: SearchQuery; withLeads: boolean; withQuotes: boolean }): Promise<SearchResults> {
  const { tenantId, query: q } = opts
  const onlyFolio = q.folio !== null
  const [p, l, qs] = await Promise.all([
    onlyFolio ? Promise.resolve([]) : patients(tenantId, q, SEARCH_LIMIT),
    opts.withLeads && !onlyFolio && q.record === null ? leads(tenantId, q) : Promise.resolve([]),
    opts.withQuotes && q.record === null ? quotes(tenantId, q) : Promise.resolve([]),
  ])
  return { patients: p, leads: l, quotes: qs }
}
