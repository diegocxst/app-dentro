import { addDays, toMinutes, zonedParts, zonedToUtc } from '@/lib/agenda'
import type { Enums } from '@/lib/database.types'

/** Reglas puras de los eventos del calendario (M8-B1, migración 0044). */

export type EventKind = Enums<'event_kind'>
export type EventRepeat = 'none' | 'weekdays' | 'weekly'
export type EventScope = 'one' | 'series'

export const EVENT_KINDS: readonly { value: EventKind; label: string }[] = [
  { value: 'compromiso', label: 'Compromiso' },
  { value: 'junta', label: 'Junta' },
  { value: 'curso', label: 'Curso' },
  { value: 'comida', label: 'Comida' },
  { value: 'personal', label: 'Personal' },
]
export const eventKindLabel = (k: EventKind | null) => EVENT_KINDS.find((x) => x.value === k)?.label ?? 'Evento'

export const REPEATS: readonly { value: EventRepeat; label: string }[] = [
  { value: 'none', label: 'No se repite' },
  { value: 'weekdays', label: 'Cada día hábil (lunes a viernes)' },
  { value: 'weekly', label: 'Cada semana' },
]
export const repeatLabel = (r: string) => REPEATS.find((x) => x.value === r)?.label ?? 'No se repite'

/** Bloque de color de los eventos en la agenda (distinto de los estados de cita). */
export const EVENT_BLOCK = 'border-ink-muted bg-surface text-ink'
/** Eventos de todo el día: turquesa suave, distinto del fondo y de las citas. */
export const ALL_DAY_BLOCK = 'border-turquoise bg-turquoise-soft text-ink'
/** Lo que ve el equipo cuando no puede ver el detalle. */
export const BUSY = 'Ocupado'

/** Un evento tal como lo devuelve `list_events` (con el detalle oculto si no se puede ver). */
export type EventLike = {
  id: string
  all_day: boolean
  starts_at: string
  ends_at: string
  for_team: boolean
  member_id: string | null
  member_name: string | null
  can_see: boolean
  title: string | null
}

export const eventTitle = (e: Pick<EventLike, 'can_see' | 'title'>) => (e.can_see && e.title ? e.title : BUSY)
/** «Todo el equipo» o el nombre de la persona apartada. */
export const eventWho = (e: Pick<EventLike, 'for_team' | 'member_name'>) => (e.for_team ? 'Todo el equipo' : (e.member_name ?? '').trim() || 'Sin nombre')

/** Días locales (de la sucursal) que cubre un evento: primero y último (incluido). */
export function eventDays(e: Pick<EventLike, 'starts_at' | 'ends_at' | 'all_day'>, tz: string): { first: string; last: string } {
  const s = zonedParts(new Date(e.starts_at), tz)
  const end = zonedParts(new Date(e.ends_at), tz)
  // Termina a las 00:00: el último día es el anterior.
  const last = end.time === '00:00' ? addDays(end.date, -1) : end.date
  return { first: s.date, last: last < s.date ? s.date : last }
}

export const coversDay = (e: Pick<EventLike, 'starts_at' | 'ends_at' | 'all_day'>, day: string, tz: string) => {
  const { first, last } = eventDays(e, tz)
  return day >= first && day <= last
}

/** Minutos locales [desde, hasta) de un evento con hora en su día. */
export function eventMinutes(e: Pick<EventLike, 'starts_at' | 'ends_at'>, tz: string): { date: string; from: number; to: number } {
  const s = zonedParts(new Date(e.starts_at), tz)
  const end = zonedParts(new Date(e.ends_at), tz)
  return { date: s.date, from: toMinutes(s.time), to: end.date !== s.date ? 24 * 60 : toMinutes(end.time) }
}

const shortDate = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dateLabel = (d: string) => shortDate.format(new Date(`${d}T12:00:00Z`)).replace(/\./g, '')

/** «10:00–11:00», «Todo el día» o «Todo el día · 7 ene – 9 ene». */
export function eventWhen(e: Pick<EventLike, 'starts_at' | 'ends_at' | 'all_day'>, tz: string): string {
  if (e.all_day) {
    const { first, last } = eventDays(e, tz)
    return first === last ? 'Todo el día' : `Todo el día · ${dateLabel(first)} – ${dateLabel(last)}`
  }
  const s = zonedParts(new Date(e.starts_at), tz)
  const end = zonedParts(new Date(e.ends_at), tz)
  return `${s.time}–${end.date !== s.date ? '24:00' : end.time}`
}

/** Datos del formulario de evento. */
export type EventForm = {
  title: string
  kind: EventKind
  allDay: boolean
  date: string
  endDate: string
  from: string
  to: string
  repeat: EventRepeat
  until: string
  notes: string
}

/** Fecha final más lejana para repetir: un año. */
export const maxRepeatUntil = (date: string) => addDays(date, 365)

/** Valida el formulario y calcula los instantes (UTC) en la zona de la sucursal. */
export function eventTimes(f: EventForm, tz: string): { error: string } | { startsAt: string; endsAt: string } {
  if (!f.title.trim()) return { error: 'Escribe el título del evento.' }
  if (f.title.trim().length > 120) return { error: 'El título es muy largo (hasta 120 letras).' }
  if (!f.date) return { error: 'Elige la fecha.' }
  if (f.allDay) {
    const end = f.endDate || f.date
    if (end < f.date) return { error: 'El último día no puede ser antes del primero.' }
    if (end > addDays(f.date, 30)) return { error: 'Un evento de todo el día dura máximo 31 días.' }
    if (f.repeat !== 'none' && end !== f.date) return { error: 'Un evento de varios días no se repite.' }
    const repeatError = checkRepeat(f)
    if (repeatError) return { error: repeatError }
    return { startsAt: zonedToUtc(f.date, '00:00', tz), endsAt: zonedToUtc(addDays(end, 1), '00:00', tz) }
  }
  if (!f.from || !f.to) return { error: 'Elige la hora de inicio y de fin.' }
  if (f.to <= f.from) return { error: 'La hora de fin debe ser después de la de inicio.' }
  const repeatError = checkRepeat(f)
  if (repeatError) return { error: repeatError }
  return { startsAt: zonedToUtc(f.date, f.from, tz), endsAt: zonedToUtc(f.date, f.to, tz) }
}

function checkRepeat(f: EventForm): string | null {
  if (f.repeat === 'none') return null
  if (!f.until) return 'Elige hasta cuándo se repite.'
  if (f.until < f.date) return 'La repetición no puede terminar antes del primer día.'
  if (f.until > maxRepeatUntil(f.date)) return 'La repetición termina como máximo en un año.'
  return null
}

/** Errores del servidor en español. */
export function eventErrorMessage(e: { code?: string; message?: string } | null | undefined): string {
  switch (e?.code) {
    case '23P01':
      return 'Ya tienes otro evento a esa hora. Muévelo o elige otra hora.'
    case '42501':
      return e.message?.includes('propio horario')
        ? 'Solo puedes apartar tu propio horario.'
        : e.message?.includes('todo el equipo')
          ? 'Solo gerencia y recepción crean eventos para todo el equipo.'
          : 'No tienes permiso para hacer este cambio.'
    case 'P0002':
      return 'No encontramos el evento o no tienes acceso.'
    case '22023':
      return e.message === 'No se agendan eventos en el pasado'
        ? 'No se agendan eventos en el pasado.'
        : e.message === 'La repetición no tiene días'
          ? 'Con esas fechas la repetición no tiene ningún día.'
          : 'Revisa los datos del evento.'
    default:
      return 'No pudimos guardar el evento. Intenta de nuevo.'
  }
}
