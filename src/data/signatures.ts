import type { SignerKind } from '@/lib/signatures'
import { supabase } from '@/lib/supabase'

/** Una firma de la historia (sin imágenes). */
export type HistorySignature = {
  id: string
  signed_at: string
  statement_version: string
  history_version: number
  exam_version: number | null
  patient_signature_id: string
  doctor_signature_id: string
  signer_kind: SignerKind
  signer_name: string
  patient_sha256: string
  doctor_name: string
  doctor_license: string | null
  doctor_sha256: string
  device: string | null
}

/** Qué se firmaría hoy, la declaración y las firmas. Leerlo queda en la bitácora. */
export type SignatureState = {
  statement: { version: string; text: string }
  current: { history_version: number | null; history_validated: boolean; exam_version: number | null; chart_mark: string }
  can_sign: boolean
  is_minor: boolean
  patient_name: string
  guardian_name: string | null
  my_label: string | null
  my_license: string | null
  has_changes: boolean
  signatures: HistorySignature[]
}

export type SignatureImage = {
  id: string
  /** PNG en base64 (sin el prefijo data:). */
  png: string
  sha256: string
  signer_kind: string
  signer_name: string
  signer_license: string | null
  signed_at: string
}

export async function fetchSignatureState(patientId: string): Promise<SignatureState> {
  const { data, error } = await supabase.rpc('clinical_history_signatures', { p_patient: patientId })
  if (error) throw error
  return data as unknown as SignatureState
}

export async function signClinicalHistory(a: {
  patientId: string
  signer: SignerKind
  signerName: string
  patientPng: string
  doctorPng: string
  current: SignatureState['current']
}): Promise<{ id: string; signed_at: string }> {
  const { data, error } = await supabase.rpc('sign_clinical_history', {
    p_patient: a.patientId,
    p_signer: a.signer,
    p_patient_signature: a.patientPng,
    p_doctor_signature: a.doctorPng,
    // La base ya validó que haya antecedentes; si no hay versión, la firma se rechaza.
    p_history_version: a.current.history_version ?? 0,
    p_chart_mark: a.current.chart_mark,
    ...(a.current.exam_version !== null ? { p_exam_version: a.current.exam_version } : {}),
    ...(a.signer === 'tutor' && a.signerName.trim() ? { p_signer_name: a.signerName.trim() } : {}),
  })
  if (error) throw error
  return data as unknown as { id: string; signed_at: string }
}

/** Imagen de una firma. Verla queda en la bitácora del paciente. */
export async function fetchSignatureImage(signatureId: string): Promise<SignatureImage> {
  const { data, error } = await supabase.rpc('signature_image', { p_signature: signatureId })
  if (error) throw error
  return data as unknown as SignatureImage
}
