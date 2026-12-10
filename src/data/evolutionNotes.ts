import type { Json } from '@/lib/db'
import type { NoteContent } from '@/lib/evolutionNotes'
import type { Condition, Surface } from '@/lib/odontogram'
import { supabase } from '@/lib/supabase'

/** HC-D2a: tratamiento del plan del odontograma (pendiente, o el que realizó una nota). */
export type NotePlanItem = { id: string; tooth: number; surface: Surface | null; condition: Condition; treatment_name: string | null }
export type NotePlanDone = NotePlanItem & { status: 'done' | 'reopened'; reopened_at: string | null; reopened_by: string | null; reopen_reason: string | null }
export type NoteAddendum = { id: string; body: string; author: string | null; created_at: string }
export type EvolutionNote = {
  id: string
  seq: number
  status: 'draft' | 'signed'
  content: NoteContent
  appointment_id: string | null
  appointment_starts_at: string | null
  treatment_id: string | null
  treatment_name: string | null
  author_member: string
  author: string | null
  attended_at: string
  updated_at: string
  signed_at: string | null
  signer_name: string | null
  signer_license: string | null
  content_sha256: string | null
  addenda: NoteAddendum[]
  plan_done: NotePlanDone[]
}
export type NotesPage = { can_write: boolean; me: string | null; next_before: number | null; notes: EvolutionNote[]; plan_pending: NotePlanItem[] }

/** Notas del paciente, de la más reciente a la más vieja, paginadas en el servidor (queda en la bitácora). */
export async function fetchEvolutionNotes(patientId: string, before?: number | null, limit = 20): Promise<NotesPage> {
  const { data, error } = await supabase.rpc('evolution_notes', { p_patient: patientId, p_limit: limit, ...(before ? { p_before: before } : {}) })
  if (error) throw error
  const r = data as unknown as NotesPage
  return { ...r, plan_pending: r.plan_pending ?? [], notes: (r.notes ?? []).map((n) => ({ ...n, content: n.content ?? {}, addenda: n.addenda ?? [], plan_done: n.plan_done ?? [] })) }
}

/** Guarda el borrador: sin id lo crea. Cita y tratamiento son opcionales. */
export async function saveEvolutionNote(
  patientId: string,
  content: NoteContent,
  opts: { noteId?: string | null; appointmentId?: string | null; treatmentId?: string | null } = {},
): Promise<string> {
  const { data, error } = await supabase.rpc('save_evolution_note', {
    p_patient: patientId,
    p_content: content as unknown as Json,
    ...(opts.noteId ? { p_note: opts.noteId } : {}),
    ...(opts.appointmentId ? { p_appointment: opts.appointmentId } : {}),
    ...(opts.treatmentId ? { p_treatment: opts.treatmentId } : {}),
  })
  if (error) throw error
  return String((data as { id: string }).id)
}

/** Firma la nota (solo su autor). Desde ese momento no se modifica. */
export async function signEvolutionNote(noteId: string): Promise<void> {
  const { error } = await supabase.rpc('sign_evolution_note', { p_note: noteId })
  if (error) throw error
}

/** Descarta un borrador con motivo (solo su autor). */
export async function discardEvolutionNote(noteId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('discard_evolution_note', { p_note: noteId, p_reason: reason })
  if (error) throw error
}

/** Adenda sobre una nota firmada. */
export async function addEvolutionAddendum(noteId: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('add_evolution_addendum', { p_note: noteId, p_body: body })
  if (error) throw error
}

/** Permisos de lectura de notas para administración y recepción (0035). Solo la dueña o el dueño. */
export async function setNotesAccess(tenantId: string, admin: boolean, reception: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_notes_access', { p_tenant: tenantId, p_admin: admin, p_reception: reception })
  if (error) throw error
}
