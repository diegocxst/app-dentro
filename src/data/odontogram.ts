import type { Json } from '@/lib/db'
import type { Condition, Layer, OdontogramEvent, OdontogramMark, PerioEntry, PerioEvent, PerioInput, Surface } from '@/lib/odontogram'
import { supabase } from '@/lib/supabase'

/**
 * Odontograma vigente (o como estaba en un día pasado), periodonto e historial (HC-C1 y
 * HC-C2b). `days`: días con cambios en la zona horaria del navegador, del más reciente al más
 * antiguo; `first_day` es el del odontograma inicial. Abrirlo queda en la bitácora del paciente.
 */
export type Odontogram = {
  can_mark: boolean
  as_of: string | null
  current: OdontogramMark[]
  log: OdontogramEvent[]
  perio: PerioEntry[]
  perio_log: PerioEvent[]
  days: string[]
  first_day: string | null
}

/** Zona horaria del navegador (los días con cambios se cuentan en ella). */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City'

/** `at`: instante en que se corta («Ver al»); sin él, lo de hoy. */
export async function fetchOdontogram(patientId: string, at?: string | null): Promise<Odontogram> {
  const { data, error } = await supabase.rpc('odontogram', { p_patient: patientId, p_tz: browserZone(), ...(at ? { p_at: at } : {}) })
  if (error) throw error
  const d = data as unknown as Partial<Odontogram>
  return { can_mark: false, as_of: null, current: [], log: [], perio: [], perio_log: [], days: [], first_day: null, ...d } as Odontogram
}

/** Capturar el periodonto (1 a 52 piezas). Cada captura es una versión nueva. */
export async function recordPerio(patientId: string, entries: PerioInput[]): Promise<void> {
  const { error } = await supabase.rpc('record_perio_entries', {
    p_patient: patientId,
    p_entries: entries.map((e) => ({ tooth: e.tooth, probing_max_mm: e.probing_max_mm, bleeding: e.bleeding, mobility: e.mobility })) as unknown as Json,
  })
  if (error) throw error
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

/** HC-D2a: regresar a pendiente lo realizado (con motivo). Lo realizado queda en el historial. */
export async function reopenMark(entryId: string, reason: string): Promise<string> {
  const { data, error } = await supabase.rpc('reopen_odontogram_entry', { p_entry: entryId, p_reason: reason.trim() })
  if (error) throw error
  return String(data)
}
