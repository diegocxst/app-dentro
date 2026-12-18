import type { TenantKind } from '@/lib/db'
import type { PlatformFilter, Usage } from '@/lib/plans'
import { supabase } from '@/lib/supabase'

// Plan de la clínica y panel de la plataforma (0051). Solo lectura por RPC; los cambios
// de la plataforma piden motivo y quedan en la auditoría.

export type PlanUsage = {
  kind: TenantKind
  trial_ends_at: string | null
  extra_doctors: number
  extra_branches: number
  doctors: Usage
  staff: Usage
  interns: Usage
  branches: Usage
}

export async function fetchPlanUsage(tenantId: string): Promise<PlanUsage> {
  const { data, error } = await supabase.rpc('plan_usage', { p_tenant: tenantId })
  if (error) throw error
  return data as unknown as PlanUsage
}

/** «Atiendo pacientes» de la dueña, el dueño o la administración (cuenta como doctor del plan). */
export async function setMemberAttends(membershipId: string, attends: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_member_attends', { p_membership: membershipId, p_attends: attends })
  if (error) throw error
}

export type PlatformOverview = {
  db_bytes: number
  storage_bytes: number
  users: number
  tenants: number
  in_trial: number
  trial_expired: number
  active: number
  suspended: number
  cancelled: number
  weeks: { week: string; tenants: number }[]
}

export async function fetchPlatformOverview(): Promise<PlatformOverview> {
  const { data, error } = await supabase.rpc('platform_overview')
  if (error) throw error
  return data as unknown as PlatformOverview
}

export type PlatformTenant = {
  id: string
  display_name: string
  slug: string
  kind: TenantKind
  status: 'active' | 'suspended' | 'cancelled'
  trial_ends_at: string | null
  created_at: string
  extra_doctors: number
  extra_branches: number
  owner_name: string
  owner_email: string | null
  /** «¿Quién te recomendó?» al registrarse (M14-A). */
  referred_by: string | null
  doctors: Usage
  staff: Usage
  interns: Usage
  branches: Usage
  users: number
  patients: number
  appointments_30d: number
  storage_bytes: number
  last_activity: string | null
}

export const PLATFORM_PAGE = 25

export async function fetchPlatformTenants(input: { search: string; filter: PlatformFilter; page: number }): Promise<{ total: number; rows: PlatformTenant[] }> {
  const { data, error } = await supabase.rpc('platform_tenants', {
    p_search: input.search,
    p_filter: input.filter,
    p_limit: PLATFORM_PAGE,
    p_offset: input.page * PLATFORM_PAGE,
  })
  if (error) throw error
  return data as unknown as { total: number; rows: PlatformTenant[] }
}

export async function updateTenantPlan(input: { tenantId: string; kind: TenantKind; extraDoctors: number; extraBranches: number; reason: string }): Promise<void> {
  const { error } = await supabase.rpc('platform_update_plan', {
    p_tenant: input.tenantId,
    p_kind: input.kind,
    p_extra_doctors: input.extraDoctors,
    p_extra_branches: input.extraBranches,
    p_reason: input.reason,
  })
  if (error) throw error
}

/** Extiende la prueba hasta `endsAt` o, con `null`, activa la clínica sin prueba. */
export async function setTenantTrial(input: { tenantId: string; endsAt: string | null; reason: string }): Promise<void> {
  const { error } = await supabase.rpc('platform_set_trial', {
    p_tenant: input.tenantId,
    // La base acepta NULL (activar); el generador lo marca como string.
    p_ends_at: input.endsAt as string,
    p_reason: input.reason,
  })
  if (error) throw error
}

export async function setTenantStatus(input: { tenantId: string; status: 'active' | 'suspended' | 'cancelled'; reason: string }): Promise<void> {
  const { error } = await supabase.rpc('admin_set_tenant_status', { p_tenant: input.tenantId, p_status: input.status, p_reason: input.reason })
  if (error) throw error
}
