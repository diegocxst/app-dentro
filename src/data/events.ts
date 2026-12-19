import type { Database, Tables } from '@/lib/db'
import type { EventKind, EventRepeat, EventScope } from '@/lib/events'
import { supabase } from '@/lib/supabase'

/** Eventos del calendario (M8-B1). Escrituras solo por RPC; la tabla solo deja leer el detalle visible. */

export type CalendarEvent = Tables<'calendar_events'>
export type AgendaEvent = Database['public']['Functions']['list_events']['Returns'][number]
export type EventConflict = Database['public']['Functions']['event_appointment_conflicts']['Returns'][number]

export type EventInput = {
  branchId: string
  title: string
  startsAt: string
  endsAt: string
  allDay: boolean
  kind: EventKind
  /** null = para mí (o para todo el equipo si forTeam). */
  memberId: string | null
  forTeam: boolean
  notes: string
  repeat: EventRepeat
  /** Fecha final de la repetición (AAAA-MM-DD). */
  until: string | null
}

/** Eventos de la sucursal en [from, to). `memberId`: solo los que apartan a esa persona (y los de todo el equipo). */
export async function listEvents(opts: { branchId: string; from: string; to: string; memberId?: string }): Promise<AgendaEvent[]> {
  const { data, error } = await supabase.rpc('list_events', {
    p_branch: opts.branchId,
    p_from: opts.from,
    p_to: opts.to,
    ...(opts.memberId ? { p_member: opts.memberId } : {}),
  })
  if (error) throw error
  return (data ?? []) as AgendaEvent[]
}

/** Un evento con su detalle (RLS: solo quien lo puede ver). */
export async function getEvent(id: string): Promise<CalendarEvent | null> {
  const { data, error } = await supabase.from('calendar_events').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as CalendarEvent | null) ?? null
}

const who = (i: EventInput) => (i.forTeam ? { p_for_team: true } : i.memberId ? { p_member: i.memberId } : {})

export async function createEvent(i: EventInput): Promise<{ id: string; series_id: string | null; count: number }> {
  const { data, error } = await supabase.rpc('create_event', {
    p_branch: i.branchId,
    p_title: i.title.trim(),
    p_starts_at: i.startsAt,
    p_ends_at: i.endsAt,
    p_all_day: i.allDay,
    p_kind: i.kind,
    ...who(i),
    ...(i.notes.trim() ? { p_notes: i.notes.trim() } : {}),
    ...(i.repeat !== 'none' && i.until ? { p_repeat: i.repeat, p_repeat_until: i.until } : {}),
  })
  if (error) throw error
  return data as { id: string; series_id: string | null; count: number }
}

export async function updateEvent(id: string, i: EventInput, scope: EventScope): Promise<number> {
  const { data, error } = await supabase.rpc('update_event', {
    p_event: id,
    p_title: i.title.trim(),
    p_starts_at: i.startsAt,
    p_ends_at: i.endsAt,
    p_all_day: i.allDay,
    p_kind: i.kind,
    ...who(i),
    ...(i.notes.trim() ? { p_notes: i.notes.trim() } : {}),
    p_scope: scope,
  })
  if (error) throw error
  return data as number
}

/** Recordatorio del evento (0059) o de toda su serie: minutos antes; null lo quita. */
export async function setEventReminder(id: string, minutes: number | null, scope: EventScope): Promise<void> {
  const { error } = await supabase.rpc('set_event_reminder', { p_event: id, p_scope: scope, ...(minutes === null ? {} : { p_minutes: minutes }) })
  if (error) throw error
}

export async function deleteEvent(id: string, scope: EventScope): Promise<number> {
  const { data, error } = await supabase.rpc('delete_event', { p_event: id, p_scope: scope })
  if (error) throw error
  return data as number
}

/** Citas que se enciman con el evento (y sus repeticiones), para avisar antes de guardarlo. */
export async function eventConflicts(i: EventInput): Promise<EventConflict[]> {
  const { data, error } = await supabase.rpc('event_appointment_conflicts', {
    p_branch: i.branchId,
    p_starts_at: i.startsAt,
    p_ends_at: i.endsAt,
    p_all_day: i.allDay,
    ...who(i),
    ...(i.repeat !== 'none' && i.until ? { p_repeat: i.repeat, p_repeat_until: i.until } : {}),
  })
  if (error) throw error
  return (data ?? []) as EventConflict[]
}
