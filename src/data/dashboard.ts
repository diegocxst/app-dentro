import type { DashboardPeriod, OwnerDashboard } from '@/lib/dashboard'
import { supabase } from '@/lib/supabase'

/** Tablero del dueño (0048): todo se calcula en el servidor con los permisos del rol. */
export async function ownerDashboard(tenantId: string, period: DashboardPeriod): Promise<OwnerDashboard> {
  const { data, error } = await supabase.rpc('owner_dashboard', { p_tenant: tenantId, p_period: period })
  if (error) throw error
  return data as unknown as OwnerDashboard
}
