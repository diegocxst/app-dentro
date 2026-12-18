import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv, runnerImport, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Página de inicio de dentro.mx (M14-B1): HTML estático; el único JavaScript es el chat (M14-B2).
// `npm run dev:site` la muestra en localhost:5174 y `npm run build:site` la deja en dist-site/.

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const alias = { '@': path('./src') }

/** Escribe la página (React) como HTML al servir y al compilar. */
function staticPage(appUrl: string): Plugin {
  return {
    name: 'dentro-static-page',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const { module } = await runnerImport<{ renderLanding: (appUrl: string) => string }>(path('./site/render.tsx'), {
          configFile: false,
          resolve: { alias },
        })
        return html.replace('<!--pagina-->', () => module.renderLanding(appUrl))
      },
    },
    handleHotUpdate({ file, server }) {
      if (/\/(site|src\/(lib|brand))\/.*\.tsx?$/.test(file)) server.ws.send({ type: 'full-reload' })
    },
  }
}

/** Dirección pública de la Edge Function del chat, con la misma variable que usa la app. */
function chatUrl(mode: string): string {
  const base = loadEnv(mode, path('.'), 'VITE_SUPABASE_URL')['VITE_SUPABASE_URL']?.replace(/\/+$/, '')
  if (!base) throw new Error('Falta VITE_SUPABASE_URL: sin ella la página se publicaría sin chat.')
  return `${base}/functions/v1/visitor-chat`
}

export default defineConfig(({ command, mode }) => ({
  root: path('./site'),
  // Lo único que sale del entorno es la dirección del chat.
  envDir: false,
  define: { __CHAT_URL__: JSON.stringify(chatUrl(mode)) },
  plugins: [staticPage(command === 'serve' ? 'http://localhost:5173' : 'https://app.dentro.mx'), tailwindcss()],
  resolve: { alias },
  build: { outDir: path('./dist-site'), emptyOutDir: true },
}))
