import type { HistoryContent, MedicalAlert, PatientSex } from '@/lib/clinicalHistory'
import type { Json } from '@/lib/db'
import { supabase } from '@/lib/supabase'

/** Historia vigente (HC-A1). Leerla queda en la bitácora del paciente. */
export type ClinicalHistory = {
  version: number | null
  versions: number
  content: HistoryContent
  captured_at: string | null
  captured_by: string | null
  validated_at: string | null
  validated_by: string | null
  can_validate: boolean
  alerts: MedicalAlert[]
}
export type PatientAlerts = { recorded_at: string | null; validated: boolean; alerts: MedicalAlert[] }

export async function fetchClinicalHistory(patientId: string): Promise<ClinicalHistory> {
  const { data, error } = await supabase.rpc('clinical_history', { p_patient: patientId })
  if (error) throw error
  return data as unknown as ClinicalHistory
}

export async function saveClinicalHistory(patientId: string, content: HistoryContent, validate: boolean): Promise<void> {
  const { error } = await supabase.rpc('save_clinical_history', { p_patient: patientId, p_content: content as unknown as Json, p_validate: validate })
  if (error) throw error
}

export async function validateClinicalHistory(patientId: string): Promise<void> {
  const { error } = await supabase.rpc('validate_clinical_history', { p_patient: patientId })
  if (error) throw error
}

export async function fetchPatientAlerts(patientId: string): Promise<PatientAlerts> {
  const { data, error } = await supabase.rpc('patient_alerts', { p_patient: patientId })
  if (error) throw error
  return data as unknown as PatientAlerts
}

export type Identity = {
  sex: PatientSex | ''
  curp: string
  address: string
  occupation: string
  maritalStatus: string
  emergencyName: string
  emergencyPhone: string | null
  guardianName: string
  guardianRelationship: string
  guardianPhone: string | null
}

/** Identificación (§3.1). Un texto vacío borra el dato; el sexo no se borra. */
export async function setPatientIdentity(patientId: string, i: Identity): Promise<void> {
  const { error } = await supabase.rpc('set_patient_identity', {
    p_patient: patientId,
    ...(i.sex ? { p_sex: i.sex } : {}),
    p_curp: i.curp.trim().toUpperCase(),
    p_address: i.address.trim(),
    p_occupation: i.occupation.trim(),
    p_marital_status: i.maritalStatus,
    p_emergency_name: i.emergencyName.trim(),
    p_emergency_phone: i.emergencyPhone ?? '',
    p_guardian_name: i.guardianName.trim(),
    p_guardian_relationship: i.guardianRelationship.trim(),
    p_guardian_phone: i.guardianPhone ?? '',
  })
  if (error) throw error
}
