import type { HistoryContent } from '@/lib/clinicalHistory'
import type { ExamContent } from '@/lib/clinicalExam'
import type { NoteContent, PlanDoneLike } from '@/lib/evolutionNotes'
import type { Condition, Layer, PerioEntry, Surface } from '@/lib/odontogram'
import type { SignerKind } from '@/lib/signatures'
import { supabase } from '@/lib/supabase'

/** Una firma tal como va en el PDF (PNG en base64, sin la IP). */
export type PrintSignature = {
  signer_kind: SignerKind | 'odontologo'
  signer_name: string
  signer_license: string | null
  signed_at: string
  sha256: string
  png: string
}

/** Una nota firmada con sus adendas, tal como va en el PDF y en ARCO (0037). */
export type PrintNote = {
  id: string
  attended_at: string
  content: NoteContent
  treatment_name: string | null
  appointment_starts_at: string | null
  author: string | null
  signed_at: string
  signer_name: string
  /** 0038: el nombre sellado con el título del perfil al frente (solo para mostrar). */
  signer_display?: string | null
  signer_license: string | null
  content_sha256: string
  plan_done: PlanDoneLike[]
  addenda: { body: string; author: string | null; created_at: string }[]
}

/** Todo lo que lleva el PDF de la historia clínica (lo vigente). Sacarlo queda en la bitácora. */
export type HistoryPrint = {
  generated_at: string
  patient: {
    full_name: string
    record_number: number | null
    birth_date: string | null
    sex: string | null
    curp: string | null
    phone_e164: string | null
    email: string | null
    address: string | null
    occupation: string | null
    marital_status: string | null
    emergency_name: string | null
    emergency_phone: string | null
    guardian_name: string | null
    guardian_relationship: string | null
    guardian_phone: string | null
    primary_doctor: string | null
  }
  is_minor: boolean
  history: {
    version: number
    created_at: string
    captured_by: string | null
    validated_by: string | null
    validated_at: string | null
    content: HistoryContent
    alerts: string[]
  } | null
  exam: { version: number; created_at: string; captured_by: string | null; content: ExamContent; documents: { id: string; name: string }[] } | null
  /** Lo vigente; lo realizado (0037) trae su fecha y el doctor de la nota. */
  chart: {
    tooth: number
    surface: Surface | null
    condition: Condition
    layer: Layer
    treatment: string | null
    recorded_at: string
    status?: 'active' | 'done'
    done_at?: string | null
    done_by?: string | null
  }[]
  perio: Omit<PerioEntry, 'recorded_by'>[]
  /** 0037: false si quien saca el PDF no puede ver las notas (no van; la app lo avisa al descargar). */
  notes_included?: boolean
  /** Notas firmadas con sus adendas, de la más antigua a la más reciente. */
  notes?: PrintNote[] | null
  statement: { version: string; text: string }
  /** Última firma. Sin cambios desde entonces trae las dos firmas; con cambios, solo la fecha. */
  signature: {
    signed_at: string
    has_changes: boolean
    history_version: number
    exam_version: number | null
    patient: PrintSignature | null
    doctor: PrintSignature | null
  } | null
}

export async function fetchHistoryPrint(patientId: string): Promise<HistoryPrint> {
  const { data, error } = await supabase.rpc('clinical_history_print', { p_patient: patientId })
  if (error) throw error
  return data as unknown as HistoryPrint
}
