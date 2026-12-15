import { addDays, type AppointmentStatus } from './agenda'
import type { Enums } from './database.types'
import { folioLabel, money, planText } from './quotes'

/** Reglas puras de las tareas y seguimientos (M8-A). */

export type TaskStatus = Enums<'task_status'>
export type TaskScope = 'mine' | 'all'

/** Días para «Recordarme si no responde» (P20). */
export const FOLLOW_UP_DAYS = 3
export const TASKS_PER_PAGE = 25
export const TITLE_MAX = 160
export const NOTE_MAX = 1000

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  pendiente: 'Pendientes',
  hecha: 'Hechas',
  anulada: 'Anuladas',
}

/** Una tarea en la lista (lo que devuelve `list_tasks`). */
export type TaskItem = {
  id: string
  title: string
  note: string | null
  due_date: string
  due_time: string | null
  assigned_to: string
  status: TaskStatus
  status_note: string | null
  origin: 'manual' | 'auto'
  done_at: string | null
  created_at: string
  mine: boolean
  is_new: boolean
  created_by_me: boolean
  patient_id: string | null
  patient_name: string | null
  lead_id: string | null
  lead_name: string | null
  quote_id: string | null
  quote_folio: number | null
  /** «Confirmar cita» (0045): la cita, si quien lista la puede ver. Fecha y hora locales de la sucursal. */
  appointment_id?: string | null
  appointment_date?: string | null
  appointment_time?: string | null
  appointment_status?: AppointmentStatus | null
  appointment_doctor?: string | null
}

/** Una tarea con hora en la agenda (lo que devuelve `list_agenda_tasks`): solo las de quien la tiene. */
export type AgendaTask = {
  id: string
  title: string
  due_date: string
  due_time: string
  status: Extract<TaskStatus, 'pendiente' | 'hecha'>
  patient_id: string | null
  patient_name: string | null
  lead_id: string | null
  lead_name: string | null
}

/** Color de una tarea en la agenda (distinto de citas y eventos). */
export const TASK_BLOCK = 'border-violet bg-lavender text-ink'

/** Rango máximo de `list_agenda_tasks` (días). El mes se ve en 6 semanas. */
export const AGENDA_TASK_DAYS = 62

/** Fecha de «Recordarme si no responde»: hoy + 3 días (fecha de la clínica). */
export const followUpDate = (today: string) => addDays(today, FOLLOW_UP_DAYS)

/**
 * ¿Vencida? Una pendiente de un día anterior, o de hoy con una hora que ya pasó
 * (`now` = «HH:MM» de la clínica). El aviso «Tarea vencida» llega 1 hora después (0043).
 */
export const isOverdue = (t: Pick<TaskItem, 'status' | 'due_date' | 'due_time'>, today: string, now?: string) =>
  t.status === 'pendiente' && (t.due_date < today || (t.due_date === today && Boolean(t.due_time && now && t.due_time.slice(0, 5) < now)))

/** Problema al reagendar una vencida, o null: la fecha y hora nuevas no pueden haber pasado. */
export function rescheduleProblem(date: string, time: string, today: string, now: string): string | null {
  if (!date) return 'Elige la nueva fecha.'
  if (date < today) return 'Elige hoy o una fecha posterior.'
  if (date === today && time && time <= now) return 'Elige una hora que no haya pasado.'
  return null
}

const SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** «Hoy», «Mañana», «Ayer» o «12 dic»; con la hora si la tiene. */
export function dueLabel(date: string, time: string | null, today: string): string {
  const day =
    date === today ? 'Hoy' : date === addDays(today, 1) ? 'Mañana' : date === addDays(today, -1) ? 'Ayer' : SHORT.format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '')
  return time ? `${day} · ${time}` : day
}

/** A qué va ligada, para mostrarlo bajo el título. */
export function linkLabel(t: Pick<TaskItem, 'patient_name' | 'lead_name' | 'quote_folio'>): string | null {
  if (t.quote_folio !== null && t.quote_folio !== undefined) {
    return `${t.patient_name ?? 'Paciente'} · Presupuesto ${folioLabel(t.quote_folio)}`
  }
  if (t.patient_name) return t.patient_name
  if (t.lead_name) return `Lead · ${t.lead_name}`
  return null
}

/** La cita de «Confirmar cita»: «Cita: Mañana · 10:30 con Dra. Ruiz». */
export function appointmentLabel(t: Pick<TaskItem, 'appointment_date' | 'appointment_time' | 'appointment_doctor'>, today: string): string | null {
  if (!t.appointment_date || !t.appointment_time) return null
  const doctor = t.appointment_doctor?.trim()
  return `Cita: ${dueLabel(t.appointment_date, t.appointment_time, today)}${doctor ? ` con ${doctor}` : ''}`
}

/** Abre la cita en la agenda, en su día. */
export function appointmentPath(t: Pick<TaskItem, 'appointment_id' | 'appointment_date'>): string | null {
  if (!t.appointment_id || !t.appointment_date) return null
  return `/agenda?${new URLSearchParams({ fecha: t.appointment_date, cita: t.appointment_id }).toString()}`
}

/** A dónde lleva tocar lo ligado. */
export function linkPath(t: Pick<TaskItem, 'patient_id' | 'lead_id' | 'quote_id'>): string | null {
  if (t.quote_id) return `/presupuestos/${t.quote_id}`
  if (t.patient_id) return `/pacientes/${t.patient_id}`
  if (t.lead_id) return `/leads/${t.lead_id}`
  return null
}

export type TaskDraft = { title: string; dueDate: string; dueTime: string; note: string; assignedTo: string; /** Minutos antes ('' = sin recordatorio). */ remind?: string }

/** Recordatorio previo (0041): solo para tareas con hora. */
export const REMINDER_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Sin recordatorio' },
  { value: '0', label: 'A la hora de la tarea' },
  { value: '10', label: '10 minutos antes' },
  { value: '30', label: '30 minutos antes' },
  { value: '60', label: '1 hora antes' },
  { value: '120', label: '2 horas antes' },
  { value: '1440', label: '1 día antes' },
]

/** Errores del formulario (mismos límites que la base). */
export function validateTask(d: TaskDraft): Partial<Record<keyof TaskDraft, string>> {
  const errors: Partial<Record<keyof TaskDraft, string>> = {}
  const title = d.title.trim()
  if (!title) errors.title = 'Escribe la tarea.'
  else if (title.length > TITLE_MAX) errors.title = `Hasta ${TITLE_MAX} caracteres.`
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dueDate)) errors.dueDate = 'Elige la fecha.'
  if (d.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.dueTime)) errors.dueTime = 'La hora no es válida.'
  if (d.note.length > NOTE_MAX) errors.note = `Hasta ${NOTE_MAX} caracteres.`
  return errors
}

/** ¿Ve las tareas de toda la clínica? Dueña, administración y recepción. */
export const seesAllTasks = (role: string | undefined) => role === 'owner' || role === 'admin' || role === 'reception'

/** Mensaje de un error de las RPC de tareas: los 22023 traen el texto para la persona. */
export function taskErrorMessage(error: unknown): string {
  const e = error as { code?: string; message?: string } | null
  if (e?.code === '22023' && e.message) return `${e.message}.`
  if (e?.code === 'P0002') return 'No encontramos esa tarea o ya no tienes acceso.'
  if (e?.code === '42501') return 'No tienes permiso para hacer este cambio.'
  return 'No pudimos guardar. Revisa tu conexión e inténtalo de nuevo.'
}

/** Para una frase: «hoy», «mañana», «ayer» o «el 14 dic». */
export function onDayPhrase(date: string, today: string): string {
  const d = dueLabel(date, null, today)
  return ['Hoy', 'Mañana', 'Ayer'].includes(d) ? d.toLowerCase() : `el ${d}`
}

/** Tarea sugerida al crearla desde un presupuesto: folio, a 3 días y su resumen en la nota. */
export function quoteTaskDraft(
  folio: number,
  q: { title: string; total: number; down_payment: number; installments: number },
  today: string,
): { title: string; dueDate: string; note: string } {
  return {
    title: `Dar seguimiento al presupuesto ${folioLabel(folio)}`,
    dueDate: followUpDate(today),
    // De contado, planText ya dice el total; con mensualidades se agrega el total antes del plan.
    note: [q.title, q.installments > 0 ? `Total ${money(q.total)}` : null, planText(q.total, q.down_payment, q.installments)].filter(Boolean).join(' · '),
  }
}

/**
 * Etiqueta de seguimiento en el Kanban de presupuestos (E4-B1): «Tarea vencida» (roja) si
 * alguna de sus tareas pendientes ya venció; si no, «Tarea hoy» (ámbar) si alguna es de hoy.
 * Nada si son para después. `now` = «HH:MM» de la clínica.
 */
export function quoteTaskTag(
  tasks: Pick<TaskItem, 'status' | 'due_date' | 'due_time'>[],
  today: string,
  now: string,
): { text: string; tone: 'warning' | 'error' } | null {
  const open = tasks.filter((t) => t.status === 'pendiente')
  if (open.some((t) => isOverdue(t, today, now))) return { text: 'Tarea vencida', tone: 'error' }
  if (open.some((t) => t.due_date === today)) return { text: 'Tarea hoy', tone: 'warning' }
  return null
}
