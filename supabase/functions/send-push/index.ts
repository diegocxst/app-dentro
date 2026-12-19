// Edge Function `send-push` (Deno). Solo conecta handler.ts con Supabase.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase. Secretos propios:
// VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY (ver docs/despliegue.md).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleSendPush, type PushBatch } from './handler.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve((req) =>
  handleSendPush(req, {
    claim: async (secret) => {
      const { data, error } = await admin.rpc('claim_push', { p_secret: secret })
      return { data: data as PushBatch[] | null, error }
    },
    drop: async (ids) => {
      await admin.rpc('drop_push_subscriptions', { p_ids: ids })
    },
    vapid: { publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '', privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '', subject: 'https://app.dentro.mx' },
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
  }),
)
