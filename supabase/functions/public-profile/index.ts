// Edge Function `public-profile` (Deno). Solo conecta handler.ts con Supabase.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handlePublicProfile } from './handler.ts'

const base = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = createClient(base, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve((req) =>
  handlePublicProfile(req, {
    url: `${base}/functions/v1/public-profile`,
    salt: serviceKey,
    read: async (slug) => {
      const { data, error } = await admin.rpc('public_profile_read', { p_slug: slug })
      return { data, error }
    },
    submit: async (args) => {
      const { error } = await admin.rpc('public_profile_submit', args)
      return { error }
    },
    track: async (args) => await admin.rpc('public_profile_track', args),
    logo: async (path) => (await admin.storage.from('tenant-branding').download(path)).data,
  }),
)
