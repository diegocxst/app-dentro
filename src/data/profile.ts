import type { ProfileTitle } from '@/lib/identity'
import { supabase } from '@/lib/supabase'

/** Perfil propio. La cédula es opcional: '' la quita. */
export async function updateMyProfile(fullName: string, phoneE164: string | null, title: ProfileTitle, license: string): Promise<void> {
  const { error } = await supabase.rpc('update_my_profile', {
    p_full_name: fullName,
    p_phone_e164: phoneE164 ?? '',
    p_title: title,
    p_license: license.trim(),
  })
  if (error) throw error
}
