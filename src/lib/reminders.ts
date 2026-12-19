/** Recordatorio de citas y eventos (M8-C, migración 0059): minutos antes; null = sin recordatorio. */

export type ReminderUnit = 'min' | 'h' | 'd'
export type ReminderForm = { /** '' = sin recordatorio, minutos de la lista o 'custom'. */ choice: string; amount: string; unit: ReminderUnit }

/** Lo más lejano que acepta la base: 30 días. */
export const REMINDER_MAX = 43_200
const PRESETS: readonly { value: number; label: string }[] = [
  { value: 10, label: '10 minutos antes' },
  { value: 30, label: '30 minutos antes' },
  { value: 60, label: '1 hora antes' },
  { value: 120, label: '2 horas antes' },
  { value: 1440, label: '1 día antes' },
]
export const REMINDER_UNITS: readonly { value: ReminderUnit; label: string }[] = [
  { value: 'min', label: 'Minutos antes' },
  { value: 'h', label: 'Horas antes' },
  { value: 'd', label: 'Días antes' },
]
const MINUTES: Record<ReminderUnit, number> = { min: 1, h: 60, d: 1440 }

/** `at`: «de la cita» o «del evento». */
export const reminderOptions = (at: string) => [
  { value: '', label: 'Sin recordatorio' },
  { value: '0', label: `A la hora ${at}` },
  ...PRESETS.map((p) => ({ value: String(p.value), label: p.label })),
  { value: 'custom', label: 'Personalizado' },
]

export function reminderForm(minutes: number | null | undefined): ReminderForm {
  const base: ReminderForm = { choice: '', amount: '', unit: 'min' }
  if (minutes == null) return base
  if (minutes === 0 || PRESETS.some((p) => p.value === minutes)) return { ...base, choice: String(minutes) }
  const unit: ReminderUnit = minutes % 1440 === 0 ? 'd' : minutes % 60 === 0 ? 'h' : 'min'
  return { choice: 'custom', amount: String(minutes / MINUTES[unit]), unit }
}

/** Minutos elegidos, o por qué no se puede. */
export function reminderMinutes(f: ReminderForm): { minutes: number | null } | { error: string } {
  if (f.choice === '') return { minutes: null }
  if (f.choice !== 'custom') return { minutes: Number(f.choice) }
  const n = Number(f.amount)
  if (!/^\d+$/.test(f.amount.trim()) || n < 1) return { error: 'Escribe cuánto antes te recordamos.' }
  const minutes = n * MINUTES[f.unit]
  return minutes > REMINDER_MAX ? { error: 'El recordatorio es de máximo 30 días antes.' } : { minutes }
}

/** «30 minutos antes», «3 horas antes» o «A la hora». */
export function reminderLabel(minutes: number): string {
  if (minutes === 0) return 'A la hora'
  const { choice, amount, unit } = reminderForm(minutes)
  if (choice !== 'custom') return PRESETS.find((p) => p.value === minutes)?.label ?? ''
  const one = amount === '1'
  return `${amount} ${unit === 'd' ? (one ? 'día' : 'días') : unit === 'h' ? (one ? 'hora' : 'horas') : one ? 'minuto' : 'minutos'} antes`
}
