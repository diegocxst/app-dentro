import { useState } from 'react'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { REMINDER_UNITS, reminderMinutes, reminderOptions, type ReminderForm, type ReminderUnit } from '@/lib/reminders'

type Props = {
  value: ReminderForm
  onChange: (v: ReminderForm) => void
  /** «de la cita» o «del evento». */
  at: string
  /** A quién le llega. */
  hint: string
  /** Inicio elegido (ISO), para avisar si ese momento ya pasó. */
  startsAt: string | null
  disabled?: boolean
}

/** Campo «Recordatorio» de citas y eventos (M8-C), con «Personalizado». Va dentro de una cuadrícula de 2 columnas. */
export function ReminderField({ value, onChange, at, hint, startsAt, disabled = false }: Props) {
  const [now] = useState(() => Date.now())
  const out = disabled ? null : reminderMinutes(value)
  // Si lo que ya pasó es la cita o el evento, el formulario lo dice aparte.
  const late = out && 'minutes' in out && out.minutes !== null && startsAt !== null && new Date(startsAt).getTime() > now && new Date(startsAt).getTime() - out.minutes * 60_000 <= now
  return (
    <>
      <Select
        label="Recordatorio"
        hint={hint}
        options={reminderOptions(at)}
        value={disabled ? '' : value.choice}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, choice: e.target.value, amount: e.target.value === 'custom' ? value.amount || '15' : value.amount })}
      />
      {!disabled && value.choice === 'custom' && (
        <div className="grid grid-cols-[1fr_1.5fr] gap-4">
          <Input label="Cuánto antes" type="number" inputMode="numeric" min={1} step={1} value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} />
          <Select label="Unidad de tiempo" options={REMINDER_UNITS} value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value as ReminderUnit })} />
        </div>
      )}
      {late && (
        <p role="status" className="m-0 text-caption font-semibold text-warning sm:col-span-2">
          Ese momento ya pasó: el recordatorio no va a llegar. Elige uno más cercano.
        </p>
      )}
    </>
  )
}
