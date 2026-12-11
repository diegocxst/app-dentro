import type { PrintNote } from '@/data/historyPrint'
import type { Enums } from '@/lib/database.types'

export type ArcoRight = Enums<'arco_right'>
export type ArcoStatus = Enums<'arco_status'>

export const ARCO_RIGHTS: readonly { value: ArcoRight; label: string; hint: string }[] = [
  { value: 'acceso', label: 'Acceso', hint: 'Quiere saber qué datos tienes y recibir una copia.' },
  { value: 'rectificacion', label: 'Rectificación', hint: 'Quiere corregir un dato.' },
  { value: 'cancelacion', label: 'Cancelación', hint: 'Quiere que borres sus datos. El expediente se conserva 5 años (NOM-004).' },
  { value: 'oposicion', label: 'Oposición', hint: 'No quiere que uses sus datos para algo, por ejemplo promociones.' },
]

export const ARCO_CHANNELS = [
  { value: 'presencial', label: 'En la clínica' },
  { value: 'correo', label: 'Correo' },
  { value: 'telefono', label: 'Teléfono' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'otro', label: 'Otro' },
] as const

export const ARCO_STATUS: Record<ArcoStatus, string> = {
  recibida: 'Recibida',
  en_proceso: 'En proceso',
  atendida: 'Atendida',
  improcedente: 'Improcedente',
}

export const rightLabel = (r: ArcoRight) => ARCO_RIGHTS.find((x) => x.value === r)?.label ?? r
export const channelLabel = (c: string) => ARCO_CHANNELS.find((x) => x.value === c)?.label ?? c
export const isResolved = (s: ArcoStatus) => s === 'atendida' || s === 'improcedente'

/** Días naturales que faltan para el vencimiento (negativo = vencida). `today` en AAAA-MM-DD local. */
export function daysLeft(dueOn: string, today: string = localToday()): number {
  const [a, b] = [Date.parse(`${dueOn}T00:00:00Z`), Date.parse(`${today}T00:00:00Z`)]
  return Math.round((a - b) / 86_400_000)
}

export function localToday(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Nombre de archivo seguro: «datos-ana-lopez-2026-11-16.pdf» (o «historia-clinica-…» con otro prefijo). */
export function exportFileName(fullName: string, ext: 'pdf' | 'json', today: string = localToday(), prefix = 'datos'): string {
  const slug = fullName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
  return `${prefix}-${slug || 'paciente'}-${today}.${ext}`
}

export type PatientExport = {
  format: 'dentro.patient-export.v1'
  generated_at: string
  clinic: { name: string; city: string; notice_version: string }
  patient: {
    id: string
    full_name: string
    birth_date: string | null
    phone_e164: string | null
    email: string | null
    source: string
    tags: string[]
    primary_doctor: string | null
    archived_at: string | null
    created_at: string
    updated_at: string
    /** HC-A1/A2: identificación y expediente. */
    record_number?: number
    sex?: string | null
    curp?: string | null
    address?: string | null
    occupation?: string | null
    marital_status?: string | null
    emergency_name?: string | null
    emergency_phone?: string | null
    guardian_name?: string | null
    guardian_relationship?: string | null
    guardian_phone?: string | null
  }
  /** HC-A2: todas las versiones de los antecedentes. */
  clinical_history?: { version: number; created_at: string; captured_by: string | null; validated_by: string | null; validated_at: string | null; content: Record<string, unknown>; alerts: string[] }[]
  /** HC-B1: todas las versiones de la exploración. */
  clinical_exam?: { version: number; created_at: string; captured_by: string | null; content: Record<string, unknown> }[]
  /** HC-B2b: el odontograma completo (con lo anulado y su motivo). */
  odontogram?: {
    tooth: number
    surface: string | null
    condition: string
    layer: string
    status: string
    recorded_at: string
    recorded_by: string | null
    voided_at: string | null
    voided_by: string | null
    void_reason: string | null
    /** HC-D2b: realizado desde una nota y, si se reabrió, quién, cuándo y por qué. */
    done_at?: string | null
    done_by?: string | null
    evolution_note_id?: string | null
    reopened_at?: string | null
    reopened_by?: string | null
    reopen_reason?: string | null
  }[]
  /** HC-D2b: las notas de evolución firmadas con sus adendas (siempre; borradores no). */
  evolution_notes?: PrintNote[]
  /** HC-B2b: todas las capturas del periodonto. */
  perio?: { tooth: number; probing_max_mm: number; bleeding: boolean; mobility: number; recorded_at: string; recorded_by: string | null }[]
  /** HC-B2b: firmas en pantalla con su imagen (PNG en base64). */
  signatures?: {
    id: string
    purpose: 'consent' | 'history'
    signer_kind: string
    signer_name: string
    signer_license: string | null
    signed_at: string
    device: string | null
    ip: string | null
    sha256: string
    png: string
  }[]
  /** HC-B2b: qué selló cada firma de la historia. */
  history_signatures?: {
    signed_at: string
    statement_version: string
    statement: string
    history_version: number
    exam_version: number | null
    patient_signature_id: string
    doctor_signature_id: string
  }[]
  consents: { method: string; notice_version: string; recorded_at: string; signature_id?: string | null }[]
  notes: { body: string; created_at: string; author: string }[]
  documents: { name: string; kind: string; mime: string; size_bytes: number; created_at: string; archived_at: string | null }[]
  access_log: { at: string; action: string; target: string; by: string }[]
  arco_requests: { right: ArcoRight; channel: string; received_on: string; due_on: string; status: ArcoStatus; response: string | null; resolved_at: string | null }[]
}
