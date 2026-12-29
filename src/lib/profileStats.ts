/** Estadísticas del perfil público (E6-A2). Los conteos los hace la base (`public_profile_stats`). */

export const STATS_PERIODS = [7, 30, 90] as const
export type StatsPeriod = (typeof STATS_PERIODS)[number]

export type ProfileTotals = { visits: number; visitors: number; whatsapp: number; map: number; social: number; share: number; leads: number }
export type StatsDay = { day: string; visits: number; contact: number }
export type VisitSource = 'whatsapp' | 'facebook' | 'instagram' | 'google' | 'directo' | 'otro'

export type ProfileStats = {
  from: string
  to: string
  /** Primer día con registros; `null` si aún no hay. */
  since: string | null
  current: ProfileTotals
  /** `null` si el periodo anterior todavía no se medía completo. */
  previous: ProfileTotals | null
  days: StatsDay[]
  sources: Partial<Record<VisitSource, number>>
  networks: Record<string, number>
}

export const SOURCES: { id: VisitSource; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'google', label: 'Google' },
  { id: 'directo', label: 'Directo' },
  { id: 'otro', label: 'Otro sitio' },
]

const at = (day: string) => new Date(`${day}T12:00:00Z`)
const SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const LONG = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
export const shortDay = (day: string) => SHORT.format(at(day))
export const longDay = (day: string) => LONG.format(at(day))

/** «+3 que en los 7 días anteriores», «Igual que…». */
export function changeText(now: number, before: number, days: number): string {
  const diff = now - before
  const period = `los ${days} días anteriores`
  return diff === 0 ? `Igual que en ${period}` : `${Math.abs(diff)} ${diff > 0 ? 'más' : 'menos'} que en ${period}`
}
