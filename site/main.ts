import { initChat } from './chat'

// La pone vite.site.config.ts con la dirección pública del proyecto de Supabase.
declare const __CHAT_URL__: string

if (__CHAT_URL__) initChat(__CHAT_URL__)
