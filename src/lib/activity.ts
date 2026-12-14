import { kindLabel as appointmentKindLabel, type AppointmentKind } from '@/lib/agenda'
import type { DocumentKind, PatientSource } from '@/lib/db'
import { kindLabel as documentKindLabel } from '@/lib/documents'
import { methodLabel, receiptFolio, type PaymentMethod } from '@/lib/payments'
import { sourceLabel } from '@/lib/patients'
import { folioLabel, money } from '@/lib/quotes'

/** Reglas puras de la Actividad del paciente (E4-A). Los datos vienen de patient_activity (0046). */

export const ACTIVITY_PAGE = 15
export const ACTIVITY_MAX = 200

export type ActivityKind =
  | 'patient_created'
  | 'lead_created'
  | 'appointment_created'
  | 'appointment_llego'
  | 'appointment_no_asistio'
  | 'appointment_cancelada'
  | 'quote_created'
  | 'quote_sent'
  | 'quote_aceptado'
  | 'quote_en_tratamiento'
  | 'quote_terminado'
  | 'quote_perdido'
  | 'payment'
  | 'payment_voided'
  | 'document'
  | 'note'
  | 'evolution_signed'
  | 'task_done'

export type ActivityItem = {
  kind: ActivityKind
  at: string
  ref: string
  by?: string | null
  source?: PatientSource
  appointment_kind?: AppointmentKind
  starts_at?: string
  treatment?: string | null
  doctor?: string | null
  folio?: number
  title?: string
  total?: number | string
  amount?: number | string
  method?: PaymentMethod
  document_kind?: DocumentKind
  name?: string
}

export type ActivityPage = { items: ActivityItem[]; has_more: boolean }

/** Color del punto (como la maqueta): pacientes y leads turquesa, citas azul, presupuestos violeta, pagos verde. */
export type ActivityTone = 'turquoise' | 'info' | 'violet' | 'success' | 'error' | 'neutral'

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const dayFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' })

const apptName = (i: ActivityItem) => (i.appointment_kind ? lower(appointmentKindLabel(i.appointment_kind)) : 'cita')
const apptWhen = (i: ActivityItem) => {
  if (!i.starts_at) return ''
  const d = new Date(i.starts_at)
  return ` del ${dayFmt.format(d)}, ${timeFmt.format(d)}`
}
const quoteName = (i: ActivityItem) => `el presupuesto ${i.folio ? folioLabel(i.folio) : ''}`.trimEnd()
const withTotal = (i: ActivityItem) => (i.total != null ? ` de ${money(Number(i.total))}` : '')

/** Texto del movimiento: frases cortas, de tú con la clínica y sin datos clínicos. */
export function activityText(i: ActivityItem): string {
  switch (i.kind) {
    case 'patient_created':
      return i.source && i.source !== 'otro' ? `Se registró como paciente · ${sourceLabel(i.source)}` : 'Se registró como paciente'
    case 'lead_created':
      return i.source && !['manual', 'otro'].includes(i.source) ? `Llegó como lead desde ${sourceLabel(i.source)}` : 'Llegó como lead'
    case 'appointment_created':
      return `Se agendó su ${apptName(i)}${apptWhen(i)}`
    case 'appointment_llego':
      return `Llegó a su ${apptName(i)}${i.treatment ? ` · ${i.treatment}` : ''}`
    case 'appointment_no_asistio':
      return `No asistió a su ${apptName(i)}`
    case 'appointment_cancelada':
      return `Se canceló su ${apptName(i)}${apptWhen(i)}`
    case 'quote_created':
      return `Se creó ${quoteName(i)}${i.title ? ` · ${i.title}` : ''}`
    case 'quote_sent':
      return `Se le envió ${quoteName(i)}${withTotal(i)}`
    case 'quote_aceptado':
      return `Aceptó ${quoteName(i)}${withTotal(i)}`
    case 'quote_en_tratamiento':
      return `Empezó el tratamiento del ${quoteName(i).slice(3)}`
    case 'quote_terminado':
      return `Terminó el tratamiento del ${quoteName(i).slice(3)}`
    case 'quote_perdido':
      return `Se perdió ${quoteName(i)}`
    case 'payment':
      return `Pagó ${money(Number(i.amount ?? 0))}${i.method ? ` en ${lower(methodLabel(i.method))}` : ''}${i.folio ? ` · ${receiptFolio(i.folio)}` : ''}`
    case 'payment_voided':
      return `Se anuló el pago${i.folio ? ` ${receiptFolio(i.folio)}` : ''} de ${money(Number(i.amount ?? 0))}`
    case 'document':
      return `Se subió ${i.document_kind ? lower(documentKindLabel(i.document_kind)) : 'un documento'}${i.name ? `: ${i.name}` : ''}`
    case 'note':
      return 'Se agregó una nota'
    case 'evolution_signed':
      return 'Se firmó una nota de evolución'
    case 'task_done':
      return `Tarea hecha: ${i.title ?? ''}`.trimEnd()
  }
}

export function activityTone(kind: ActivityKind): ActivityTone {
  if (kind === 'patient_created' || kind === 'lead_created') return 'turquoise'
  if (kind === 'appointment_no_asistio' || kind === 'appointment_cancelada' || kind === 'quote_perdido' || kind === 'payment_voided') return 'error'
  if (kind.startsWith('appointment_')) return 'info'
  if (kind.startsWith('quote_')) return 'violet'
  if (kind === 'payment') return 'success'
  return 'neutral'
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** «Hoy, 7:12 p.m.», «Ayer, 10:00 a.m.» o «1 nov, 10:00 a.m.», y quién: «1 nov · Dra. Ana Soto». */
export function activityWhen(i: ActivityItem, now: Date): string {
  const d = new Date(i.at)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const day = sameDay(d, now) ? 'Hoy' : sameDay(d, yesterday) ? 'Ayer' : dayFmt.format(d)
  const who = i.kind.startsWith('appointment_') && i.kind !== 'appointment_created' ? i.doctor : i.by
  return `${day}, ${timeFmt.format(d)}${who ? ` · ${who}` : ''}`
}

/** «Ver más» pide 15 más, hasta el límite del servidor. */
export const nextActivityLimit = (limit: number) => Math.min(limit + ACTIVITY_PAGE, ACTIVITY_MAX)
