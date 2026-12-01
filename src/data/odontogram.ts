import type { Json } from '@/lib/db'
import type { Condition, Layer, OdontogramEvent, OdontogramMark, Surface } from '@/lib/odontogram'
import { supabase } from '@/lib/supabase'

/** Odontograma vigente e historial (HC-C1). Abrirlo queda en la bitácora del paciente. */
export type Odontogram = { can_mark: boolean; current: OdontogramMark[]; log: OdontogramEvent[] }

export async function fetchOdontogram(patientId: string): Promise<Odontogram> {
  const { data, error } = await supabase.rpc('odontogram', { p_patient: patientId })
  if (error) throw error
  return data as unknown as Odontogram
}

export type NewMark = { tooth: number; surface: Surface | null; condition: Condition; layer: Layer }

export async function recordMarks(patientId: string, marks: NewMark[]): Promise<void> {
  const { error } = await supabase.rpc('record_odontogram_entries', {
    p_patient: patientId,
    p_entries: marks.map((m) => ({ tooth: m.tooth, condition: m.condition, layer: m.layer, ...(m.surface ? { surface: m.surface } : {}) })) as unknown as Json,
  })
  if (error) throw error
}

/** Quitar una marca = anularla con motivo (queda en el historial). */
export async function voidMark(entryId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('void_odontogram_entry', { p_entry: entryId, p_reason: reason.trim() })
  if (error) throw error
}
