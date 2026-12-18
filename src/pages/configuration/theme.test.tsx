import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { THEME_KEY } from '@/lib/theme'
import { renderApp } from '@/test/renderApp'

const root = document.documentElement

/** Ejecuta el script de `index.html` que aplica el tema antes de pintar. */
function runBootScript() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
  const code = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
  if (!code) throw new Error('index.html no trae el script del tema')
  new Function(code)()
}

afterEach(() => {
  delete root.dataset.theme
})

describe('Modo nocturno', () => {
  it('se activa y se desactiva desde Configuración y se guarda en el dispositivo', async () => {
    const user = userEvent.setup()
    await renderApp('/configuracion')
    const toggle = await screen.findByRole('switch', { name: 'Modo nocturno' })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    expect(toggle).toBeChecked()
    expect(root.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem(THEME_KEY)).toBe('dark')
    await user.click(toggle)
    expect(toggle).not.toBeChecked()
    expect(root.dataset.theme).toBe('light')
    expect(window.localStorage.getItem(THEME_KEY)).toBe('light')
  })

  it('lo ve también un doctor', async () => {
    await renderApp('/configuracion', { role: 'doctor' })
    expect(await screen.findByRole('switch', { name: 'Modo nocturno' })).toBeInTheDocument()
  })

  it('al cargar aplica lo guardado e ignora valores desconocidos', async () => {
    window.localStorage.setItem(THEME_KEY, 'azul')
    runBootScript()
    expect(root.dataset.theme).toBeUndefined()
    window.localStorage.setItem(THEME_KEY, 'dark')
    runBootScript()
    expect(root.dataset.theme).toBe('dark')
    await renderApp('/configuracion')
    expect(await screen.findByRole('switch', { name: 'Modo nocturno' })).toBeChecked()
  })

  it('el registro va siempre en modo día y al salir vuelve el tema elegido', async () => {
    window.localStorage.setItem(THEME_KEY, 'dark')
    window.history.pushState({}, '', '/registro?plan=clinica')
    runBootScript()
    window.history.pushState({}, '', '/')
    expect(root.dataset.theme).toBe('light')

    root.dataset.theme = 'dark'
    const { router } = await renderApp('/registro?plan=clinica', { signedIn: false })
    expect(await screen.findByRole('heading', { name: 'Registra tu clínica' })).toBeInTheDocument()
    expect(root.dataset.theme).toBe('light')
    expect(window.localStorage.getItem(THEME_KEY)).toBe('dark')

    await act(() => router.navigate('/ingresar'))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(root.dataset.theme).toBe('dark')
  })

  it('con sesión, /registro manda a Inicio con el tema elegido', async () => {
    window.localStorage.setItem(THEME_KEY, 'dark')
    root.dataset.theme = 'light' // lo que deja el script de index.html en /registro
    const { router } = await renderApp('/registro')
    expect(await screen.findByRole('heading', { level: 1, name: /Tu negocio, por/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(root.dataset.theme).toBe('dark')
  })

  it('en la cabecera de Inicio «den» va en blanco y «tro» con su color de cada tema', async () => {
    await renderApp('/')
    const title = await screen.findByRole('heading', { level: 1, name: /Tu negocio, por/ })
    const [den, tro] = within(title).getByRole('img', { name: 'dentro' }).querySelectorAll('path')
    expect(den).toHaveClass('fill-white')
    expect(tro!.getAttribute('style')).toContain('var(--on-violet-accent)')
  })
})
