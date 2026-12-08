import type { ExamContent } from '@/lib/clinicalExam'
import type { Json } from '@/lib/db'
import { supabase } from '@/lib/supabase'

export type ExamDocument = { id: string; name: string; kind: string; archived_at: string | null }
export type ExamVersionMeta = { version: number; created_at: string; captured_by: string | null }

/** Exploración vigente (HC-B1). Leerla queda en la bitácora del paciente. */
export type ClinicalExam = {
  version: number | null
  content: ExamContent
  captured_at: string | null
  captured_by: string | null
  can_edit: boolean
  /** Archivos de Documentos ligados en los estudios de esta versión. */
  documents: ExamDocument[]
  /** Versiones (sin contenido), de la más nueva a la más vieja. */
  history: ExamVersionMeta[]
}
export type ExamVersion = { version: number; content: ExamContent; captured_at: string; captured_by: string | null; documents: ExamDocument[] }

export async function fetchClinicalExam(patientId: string): Promise<ClinicalExam> {
  const { data, error } = await supabase.rpc('clinical_exam', { p_patient: patientId })
  if (error) throw error
  const r = data as unknown as ClinicalExam
  return { ...r, content: r.content ?? {}, documents: r.documents ?? [], history: r.history ?? [] }
}

/** Guarda la exploración: crea la versión siguiente. */
export async function saveClinicalExam(patientId: string, content: ExamContent): Promise<number> {
  const { data, error } = await supabase.rpc('save_clinical_exam', { p_patient: patientId, p_content: content as unknown as Json })
  if (error) throw error
  return Number((data as { version: number }).version)
}

/** Una versión anterior, en solo lectura (queda en la bitácora). */
export async function fetchExamVersion(patientId: string, version: number): Promise<ExamVersion> {
  const { data, error } = await supabase.rpc('clinical_exam_version', { p_patient: patientId, p_version: version })
  if (error) throw error
  const r = data as unknown as ExamVersion
  return { ...r, documents: r.documents ?? [] }
}
