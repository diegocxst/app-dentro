import { DEFAULT_TZ } from './agenda'

/** Reglas puras de los avisos de dentro - Admin (M15-B1). Van aparte de los de la clínica. */

export type PlatformNoticeKind = 'tenant_new' | 'tenant_trial_ending' | 'tenant_trial_expired' | 'space_db' | 'space_storage'

/** Un aviso de la plataforma (lo que devuelve `list_platform_notifications`). */
export type PlatformNotice = {
  id: string
  kind: PlatformNoticeKind
  created_at: string
  opened_at: string | null
  tenant_id: string | null
  tenant_name: string | null
  tenant_kind: 'clinic' | 'independent' | null
  trial_ends_at: string | null
  ref_date: string | null
}

export type PlatformNoticePage = { total: number; unread: number; items: PlatformNotice[] }

export const PLATFORM_NOTICES_PATH = '/plataforma/avisos'

const LONG_DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: DEFAULT_TZ })
const PLAN = { clinic: 'Clínica', independent: 'Consultorio' } as const

/** Enlace a la clínica dentro del panel (la lista la busca por nombre). */
export const tenantHref = (name: string | null) => (name ? `/plataforma?${new URLSearchParams({ buscar: name }).toString()}` : '/plataforma')

/** Texto y enlace de un aviso de la plataforma. */
export function describePlatformNotice(n: PlatformNotice) {
  const name = n.tenant_name ?? 'Una clínica'
  const ends = n.trial_ends_at ? LONG_DAY.format(new Date(n.trial_ends_at)) : null
  switch (n.kind) {
    case 'tenant_new':
      return { label: 'Registro nuevo', title: name, detail: n.tenant_kind ? `Plan ${PLAN[n.tenant_kind]} · 30 días de prueba` : '', href: tenantHref(n.tenant_name) }
    case 'tenant_trial_ending':
      return { label: 'Prueba por vencer', title: name, detail: ends ? `Termina el ${ends}` : '', href: tenantHref(n.tenant_name) }
    case 'tenant_trial_expired':
      return { label: 'Prueba vencida', title: name, detail: 'Quedó en solo lectura', href: tenantHref(n.tenant_name) }
    case 'space_db':
      return { label: 'Espacio', title: 'La base de datos pasó del 80 %', detail: 'Es momento de revisar el plan de pago de Supabase.', href: '/plataforma' }
    case 'space_storage':
      return { label: 'Espacio', title: 'Los documentos pasaron del 80 %', detail: 'Es momento de revisar el plan de pago de Supabase.', href: '/plataforma' }
  }
}

/** ¿La pantalla es de dentro - Admin? (cambia colores, campana y menú). */
export const isAdminPath = (pathname: string) => pathname === '/plataforma' || pathname.startsWith('/plataforma/')
