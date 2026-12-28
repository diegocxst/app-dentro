import { readFileSync } from 'node:fs'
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

/** Perfiles de clínica (E6-A): `perfil.php` en el build y, al desarrollar, lo mismo que hace él. */
function clinicProfiles(profileUrl: string): Plugin {
  return {
    name: 'dentro-clinic-profiles',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const slug = /^\/([a-z0-9][a-z0-9-]{1,46}[a-z0-9])\/?(\?.*)?$/.exec(req.url ?? '')?.[1]
        if (!slug || req.method !== 'GET') return next()
        fetch(`${profileUrl}?slug=${slug}`)
          .then(async (r) => {
            res.statusCode = r.status
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.end(await r.text())
          })
          .catch(next)
      })
    },
    generateBundle() {
      const source = readFileSync(path('./site/perfil.php'), 'utf8').replace('__PROFILE_URL__', () => profileUrl)
      this.emitFile({ type: 'asset', fileName: 'perfil.php', source })
    },
  }
}

/** Dirección pública de una Edge Function, con la misma variable que usa la app. */
function functionUrl(mode: string, name: string): string {
  const base = loadEnv(mode, path('.'), 'VITE_SUPABASE_URL')['VITE_SUPABASE_URL']?.replace(/\/+$/, '')
  if (!base) throw new Error('Falta VITE_SUPABASE_URL: sin ella la página se publicaría sin chat ni perfiles.')
  return `${base}/functions/v1/${name}`
}

export default defineConfig(({ command, mode }) => ({
  root: path('./site'),
  // Lo único que sale del entorno son las direcciones de las Edge Functions.
  envDir: false,
  define: { __CHAT_URL__: JSON.stringify(functionUrl(mode, 'visitor-chat')) },
  plugins: [staticPage(command === 'serve' ? 'http://localhost:5173' : 'https://app.dentro.mx'), clinicProfiles(functionUrl(mode, 'public-profile')), tailwindcss()],
  resolve: { alias },
  build: { outDir: path('./dist-site'), emptyOutDir: true },
}))
