// Edge Function `visitor-chat` (Deno). Solo conecta handler.ts con Supabase.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleVisitorChat, type RpcResult } from './handler.ts'

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve((req) =>
  handleVisitorChat(req, {
    salt: serviceKey,
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args)
      return { data, error } as RpcResult
    },
  }),
)
