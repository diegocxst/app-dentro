import { money } from '@/lib/quotes'

/** Tablero del dueño (E5 · M9). Reglas puras sobre la respuesta de `owner_dashboard` (0048). */
export type DashboardPeriod = 'week' | 'month' | 'year'

export const PERIODS: readonly { value: DashboardPeriod; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'year', label: 'Año' },
]

export type FollowupItem = {
  quote_id: string
  folio: number
  title: string
  patient_id: string
  patient: string
  doctor: string | null
  days: number
  /** null para recepción (no ve montos). */
  total: number | null
}

export type StageKey = 'presented' | 'in_doubt' | 'accepted'
export type StageCardItem = { quote_id: string; folio: number; title: string; patient: string; status: string; total: number; days: number }

/** Filas de «Presupuestos» en el tablero (Diego, 2026-12-15). */
export const STAGE_ROWS: readonly { key: StageKey; label: string }[] = [
  { key: 'presented', label: 'Presentados' },
  { key: 'in_doubt', label: 'En duda' },
  { key: 'accepted', label: 'Aceptados' },
]

/** Cuándo se presentó: «Hoy», «Hace 1 día», «Hace 9 días». */
export const sinceLabel = (days: number) => (days <= 0 ? 'Hoy' : days === 1 ? 'Hace 1 día' : `Hace ${days} días`)

export type OwnerDashboard = {
  period: DashboardPeriod
  from: string
  to: string
  prev_from: string
  prev_to: string
  sees_money: boolean
  collected: { amount: number; prev_amount: number } | null
  open: { count: number; amount: number } | null
  no_shows: { count: number; of: number }
  receivable: { amount: number; patients: number } | null
  funnel: {
    presented: number
    presented_amount: number
    in_doubt: number
    in_doubt_amount: number
    accepted: number
    accepted_amount: number
    in_treatment: number
    in_treatment_amount: number
  } | null
  /** E5-B (0049): filas de tarjetas del periodo; null para recepción. */
  stages: Record<StageKey, { count: number; items: StageCardItem[] }> | null
  followup: { count: number; amount: number | null; items: FollowupItem[] }
  doctors: { doctor_id: string | null; name: string | null; amount: number }[] | null
}

const monthFmt = new Intl.DateTimeFormat('es-MX', { month: 'long', timeZone: 'UTC' })
const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`)

/** «esta semana», «este mes», «este año». */
export const periodPhrase = (p: DashboardPeriod) => (p === 'week' ? 'esta semana' : p === 'month' ? 'este mes' : 'este año')

/** Con qué se compara: «la semana pasada», «noviembre», «2025». */
export function previousLabel(d: Pick<OwnerDashboard, 'period' | 'prev_from'>): string {
  if (d.period === 'week') return 'la semana pasada'
  if (d.period === 'month') return monthFmt.format(at(d.prev_from))
  return d.prev_from.slice(0, 4)
}

/** Nota del cobrado: «+12% vs. noviembre», «Igual que noviembre», «Sin cobros en noviembre». */
export function changeNote(d: Pick<OwnerDashboard, 'period' | 'prev_from'>, amount: number, prev: number): { text: string; tone: 'success' | 'error' | 'neutral' } {
  const label = previousLabel(d)
  if (prev <= 0) return { text: amount > 0 ? `Sin cobros en ${label} a esta fecha` : `Sin cobros todavía`, tone: 'neutral' }
  const pct = Math.round(((amount - prev) / prev) * 100)
  if (pct === 0) return { text: `Igual que ${label}`, tone: 'neutral' }
  return { text: `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs. ${label}`, tone: pct > 0 ? 'success' : 'error' }
}

/** Porcentaje entero (0 si no hay base). */
export const percent = (part: number, of: number) => (of > 0 ? Math.round((part / of) * 100) : 0)

/** Monto corto para el embudo: «$950», «$312 k», «$1.02 M». */
export function moneyShort(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')} M`
  if (Math.abs(n) >= 10_000) return `$${Math.round(n / 1000)} k`
  return money(Math.round(n))
}

/** «LM» de «Laura Méndez». */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase()
}

export const daysLabel = (n: number) => (n === 1 ? '1 día' : `${n} días`)

/** Frase de acción de arriba (maqueta Main): con o sin montos. */
export function actionPhrase(f: OwnerDashboard['followup']): string {
  if (f.count === 0) return 'Todo al día: no tienes presupuestos sin seguimiento.'
  const n = f.count === 1 ? '1 presupuesto sin seguimiento' : `${f.count} presupuestos sin seguimiento`
  return `Tienes ${n}${f.amount !== null ? `, por ${money(f.amount)}` : ''}. ¿Les escribimos hoy?`
}
