import { fileURLToPath, URL } from 'node:url'
import { defineConfig, runnerImport, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Página de inicio de dentro.mx (M14-B1): HTML estático, sin JavaScript en el navegador.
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

export default defineConfig(({ command }) => ({
  root: path('./site'),
  // La página no usa variables de entorno.
  envDir: false,
  plugins: [staticPage(command === 'serve' ? 'http://localhost:5173' : 'https://app.dentro.mx'), tailwindcss()],
  resolve: { alias },
  build: { outDir: path('./dist-site'), emptyOutDir: true },
}))
