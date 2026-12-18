import type { TenantKind } from './db'

// Planes y prueba (M15-A, `docs/planes.md`). Reglas puras: la base aplica los límites
// (0051) y aquí solo se calcula lo que se muestra.

export const PLAN_LABEL: Record<TenantKind, string> = { independent: 'Consultorio', clinic: 'Clínica' }

/** Nombre del plan en los enlaces de la página de inicio: `/registro?plan=clinica`. */
const PLAN_PARAM: Record<string, TenantKind> = { consultorio: 'independent', clinica: 'clinic' }

/** Plan elegido en `dentro.mx`; null si el enlace no trae uno válido. */
export function planFromParam(value: string | null): TenantKind | null {
  return value !== null && Object.hasOwn(PLAN_PARAM, value) ? PLAN_PARAM[value]! : null
}

/** Plan guardado en los metadatos de Auth al registrarse (los puede editar la persona). */
export function planFromMeta(value: unknown): TenantKind | null {
  return value === 'independent' || value === 'clinic' ? value : null
}

export const TRIAL_DAYS = 30

/** Precio mensual con IVA (docs/planes.md §1-2). */
export const PLAN_PRICE: Record<TenantKind, number> = { independent: 399, clinic: 699 }
/** Pago anual normal: 12 meses por el precio de 10 (docs/planes.md §3). */
export const ANNUAL_PRICE: Record<TenantKind, number> = { independent: 3990, clinic: 6990 }
/** Anual de lanzamiento; al cumplir el año renueva al anual normal. */
export const LAUNCH_ANNUAL_PRICE: Record<TenantKind, number> = { independent: 2988, clinic: 4788 }
export const EXTRA_DOCTOR_PRICE = 99
export const EXTRA_BRANCH_PRICE = 199
export const TRIAL_WARNING_DAYS = 7

/** Límite del plan Gratis de Supabase (para el monitoreo). */
export const FREE_DB_BYTES = 500 * 1024 * 1024
export const FREE_STORAGE_BYTES = 1024 * 1024 * 1024
export const USAGE_WARNING = 0.8

const DAY = 24 * 60 * 60 * 1000

export type TrialState =
  | { kind: 'none' } // activada por la plataforma (sin prueba)
  | { kind: 'trial'; daysLeft: number; endsAt: Date }
  | { kind: 'expired'; endsAt: Date }

/** Días que quedan de prueba (redondeado hacia arriba: «te queda 1 día» hasta el último minuto). */
export function trialState(trialEndsAt: string | null | undefined, now: Date): TrialState {
  if (!trialEndsAt) return { kind: 'none' }
  const endsAt = new Date(trialEndsAt)
  const ms = endsAt.getTime() - now.getTime()
  if (ms <= 0) return { kind: 'expired', endsAt }
  return { kind: 'trial', daysLeft: Math.ceil(ms / DAY), endsAt }
}

/** ¿Se avisa a la dueña o al dueño? Desde 7 días antes. */
export const showTrialWarning = (s: TrialState) => s.kind === 'trial' && s.daysLeft <= TRIAL_WARNING_DAYS

export function trialWarningText(daysLeft: number): string {
  return daysLeft === 1 ? 'Te queda 1 día de prueba.' : `Te quedan ${daysLeft} días de prueba.`
}

/** Solo lectura: suspendida por la plataforma o con la prueba vencida (igual que `can_write`). */
export function readOnlyReason(tenant: { status: string; trial_ends_at: string | null }, now: Date): 'suspended' | 'trial_expired' | null {
  if (tenant.status === 'suspended') return 'suspended'
  if (tenant.status === 'active' && trialState(tenant.trial_ends_at, now).kind === 'expired') return 'trial_expired'
  return null
}

export type Usage = { used: number; limit: number | null }

/** «3 de 5» o «3» cuando no hay tope. */
export function usageText(u: Usage): string {
  return u.limit === null ? String(u.used) : `${u.used} de ${u.limit}`
}

export const isFull = (u: Usage) => u.limit !== null && u.used >= u.limit

/** Tamaño legible: 1.2 GB, 340 MB, 12 KB. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

/** Porcentaje usado (0–100, entero) y si ya pasó el aviso del 80 %. */
export function usageShare(used: number, limit: number): { percent: number; warn: boolean } {
  const ratio = limit > 0 ? used / limit : 0
  return { percent: Math.min(100, Math.round(ratio * 100)), warn: ratio >= USAGE_WARNING }
}

/** Precio mensual con los extras (sin promociones). */
export function monthlyPrice(kind: TenantKind, extraDoctors: number, extraBranches: number): number {
  return PLAN_PRICE[kind] + extraDoctors * EXTRA_DOCTOR_PRICE + (kind === 'clinic' ? extraBranches * EXTRA_BRANCH_PRICE : 0)
}

/** Reglas de la plataforma al cambiar el plan (la base las vuelve a revisar). */
export function planChangeError(kind: TenantKind, extraDoctors: number, extraBranches: number): string | null {
  if (!Number.isInteger(extraDoctors) || !Number.isInteger(extraBranches) || extraDoctors < 0 || extraBranches < 0) {
    return 'Los extras son números enteros desde 0.'
  }
  if (kind === 'independent' && extraDoctors > 3) return 'El plan Consultorio admite hasta 3 doctores extra.'
  if (kind === 'independent' && extraBranches > 0) return 'El plan Consultorio no admite sucursales extra.'
  return null
}

export type PlatformFilter = 'all' | 'trial' | 'expired' | 'active' | 'suspended' | 'cancelled'

export const FILTER_LABEL: Record<PlatformFilter, string> = {
  all: 'Todas',
  trial: 'En prueba',
  expired: 'Prueba vencida',
  active: 'Activas',
  suspended: 'Suspendidas',
  cancelled: 'Canceladas',
}

/** Estatus que se muestra en el panel. */
export function platformStatus(t: { status: string; trial_ends_at: string | null }, now: Date): { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' } {
  if (t.status === 'suspended') return { label: 'Suspendida', tone: 'warning' }
  if (t.status === 'cancelled') return { label: 'Cancelada', tone: 'neutral' }
  const s = trialState(t.trial_ends_at, now)
  if (s.kind === 'expired') return { label: 'Prueba vencida', tone: 'danger' }
  if (s.kind === 'trial') return { label: s.daysLeft === 1 ? 'Prueba · 1 día' : `Prueba · ${s.daysLeft} días`, tone: 'info' }
  return { label: 'Activa', tone: 'success' }
}

export const MIN_REASON = 5
