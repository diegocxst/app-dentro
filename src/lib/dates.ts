/**
 * Día de calendario para mostrar una fecha sin hora (E4-B2).
 * - «AAAA-MM-DD» (una columna `date`): ese mismo día, a mediodía local.
 * - Un instante ISO (`timestamptz`, p. ej. `created_at`): el día en la hora local.
 *   Cortarlo a sus 10 primeros caracteres da el día en UTC: en México, después de las
 *   18:00 saldría el día siguiente.
 */
export function calendarDate(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
}
