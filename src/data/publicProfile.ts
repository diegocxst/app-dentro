import type { ProfileSettings } from '@/lib/publicProfile'
import { supabase } from '@/lib/supabase'

/** Perfil público (E6-A). Las tres devuelven los ajustes como quedaron. */
export async function fetchPublicProfile(tenantId: string): Promise<ProfileSettings> {
  const { data, error } = await supabase.rpc('get_public_profile', { p_tenant: tenantId })
  if (error) throw error
  return data as unknown as ProfileSettings
}

export type ProfileInput = { about: string; showPrices: boolean; showWhatsapp: boolean; doctors: string[]; treatments: string[] }

export async function savePublicProfile(tenantId: string, v: ProfileInput): Promise<ProfileSettings> {
  const { data, error } = await supabase.rpc('save_public_profile', {
    p_tenant: tenantId,
    p_about: v.about,
    p_show_prices: v.showPrices,
    p_show_whatsapp: v.showWhatsapp,
    p_doctors: v.doctors,
    p_treatments: v.treatments,
  })
  if (error) throw error
  return data as unknown as ProfileSettings
}

export async function setProfilePublished(tenantId: string, published: boolean): Promise<ProfileSettings> {
  const { data, error } = await supabase.rpc('set_public_profile_published', { p_tenant: tenantId, p_published: published })
  if (error) throw error
  return data as unknown as ProfileSettings
}

export async function setClinicSlug(tenantId: string, slug: string): Promise<void> {
  const { error } = await supabase.rpc('set_tenant_slug', { p_tenant: tenantId, p_slug: slug })
  if (error) throw error
}
