import { useEffect, useState } from 'react'
import { getAppointment } from '@/data/agenda'
import { getEvent } from '@/data/events'
import { reminderLabel } from '@/lib/reminders'

/** Renglón «Recordatorio» del detalle de una cita o un evento. Sin recordatorio no se muestra. */
export function ReminderRow({ kind, id }: { kind: 'cita' | 'evento'; id: string }) {
  const [minutes, setMinutes] = useState<number | null>(null)
  useEffect(() => {
    let current = true
    const load: Promise<{ remind_minutes: number | null } | null> = kind === 'cita' ? getAppointment(id) : getEvent(id)
    load.then(
      (r) => current && setMinutes(r?.remind_minutes ?? null),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [kind, id])
  if (minutes === null) return null
  return (
    <>
      <dt className="text-ink-muted">Recordatorio</dt>
      <dd className="m-0">{reminderLabel(minutes)}</dd>
    </>
  )
}
