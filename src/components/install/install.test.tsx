import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deviceOf, INSTALLED_KEY, isInAppBrowser, lockAppZoom, watchInstall } from '@/lib/install'
import { fakeSupabase } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15'

const setDevice = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
/** Lo que manda Chrome cuando la app se puede instalar. */
function offerInstall(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const prompt = vi.fn(async () => undefined)
  act(() => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome }) })))
  return prompt
}
const banner = () => screen.queryByRole('region', { name: 'Descarga dentro como app' })

let stop = () => {}
beforeEach(() => {
  stop = watchInstall()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'standalone')
})

describe('M16-A · reglas', () => {
  it('reconoce el dispositivo y los navegadores dentro de otras apps', () => {
    expect([deviceOf(IPHONE), deviceOf(ANDROID), deviceOf(MAC), deviceOf(MAC, 5)]).toEqual(['ios', 'android', 'desktop', 'ios'])
    expect(isInAppBrowser(`${IPHONE} Instagram 300.0`)).toBe(true)
    expect(isInAppBrowser(IPHONE)).toBe(false)
  })

  it('la ficha de la app apunta a iconos que existen, con su medida', () => {
    const root = resolve(process.cwd(), 'public')
    const manifest = JSON.parse(readFileSync(`${root}/manifest.webmanifest`, 'utf8')) as { display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] }
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/' })
    expect(manifest.icons.map((i) => i.purpose)).toContain('maskable')
    const size = (file: string) => {
      const png = readFileSync(root + file)
      return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
    }
    for (const i of manifest.icons) expect(size(i.src)).toBe(i.sizes)
    expect(size('/brand/apple-touch-icon.png')).toBe('180x180')
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain('<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />')
  })
})

describe('M16-A · sin zoom accidental', () => {
  const pinch = () => {
    const e = new Event('gesturestart', { cancelable: true })
    document.dispatchEvent(e)
    return e.defaultPrevented
  }

  it('como app en el celular no se acerca; en el navegador sí se puede', () => {
    setDevice(IPHONE)
    lockAppZoom()
    expect(pinch()).toBe(false)
    expect(document.documentElement.style.touchAction).toBe('')

    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    const meta = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'viewport' }))
    const unlock = lockAppZoom()
    expect(pinch()).toBe(true)
    expect(document.documentElement.style.touchAction).toBe('pan-x pan-y')
    expect(meta.content).toContain('maximum-scale=1')
    unlock()
    meta.remove()
    expect(pinch()).toBe(false)
  })

  it('en pantallas táctiles los campos van a 16 px (con menos, el iPhone acerca la página)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    const rule = /@media \(pointer: coarse\) \{[^@]*?\n\}/.exec(css)?.[0] ?? ''
    for (const part of ['input:not(', 'select', 'textarea', 'font-size: 16px']) expect(rule).toContain(part)
  })
})

describe('M16-A · instalar en el celular', () => {
  it('Android: el botón abre la confirmación del navegador y el aviso se va al instalar', async () => {
    const user = userEvent.setup()
    setDevice(ANDROID)
    await renderApp('/', { role: 'doctor' })
    const prompt = offerInstall()
    // El evento puede llegar antes de que el aviso se suscriba; React lo corrige enseguida.
    await user.click(await within(banner()!).findByRole('button', { name: 'Instalar' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog', { name: 'Descarga dentro como app' })).not.toBeInTheDocument()
    act(() => void window.dispatchEvent(new Event('appinstalled')))
    expect(banner()).toBeNull()
    expect(localStorage.getItem(INSTALLED_KEY)).toBe('browser')
    // Si la quitó, el navegador la vuelve a ofrecer y el aviso regresa.
    offerInstall()
    expect(banner()).not.toBeNull()
  })

  it('iPhone: muestra los pasos y «Ya la instalé» quita el aviso', async () => {
    const user = userEvent.setup()
    setDevice(IPHONE)
    await renderApp('/', { role: 'reception' })
    const button = within(banner()!).getByRole('button', { name: 'Ver cómo' })
    // Arriba de la cabecera de Inicio.
    expect(banner()!.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Descarga dentro como app' })
    expect(within(dialog).getByText('Toca «Compartir».')).toBeInTheDocument()
    expect(within(dialog).getByText(/«Agregar a inicio»/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(dialog).not.toBeInTheDocument()
    expect(button).toHaveFocus()
    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Ya la instalé' }))
    expect(banner()).toBeNull()
  })

  it('si ya la abrió como app alguna vez, Safari no la ofrece en Inicio; sigue en Configuración', async () => {
    setDevice(IPHONE)
    const { router } = await renderApp('/', { role: 'doctor', userMeta: { app_installed_at: '2026-12-18T00:00:00Z' } })
    await screen.findByRole('heading', { level: 1 })
    expect(banner()).toBeNull()
    await act(() => router.navigate('/configuracion'))
    const setting = await screen.findByRole('region', { name: 'App en tu celular' })
    expect(within(setting).getByRole('button', { name: 'Ver cómo' })).toBeInTheDocument()
  })

  it('en la computadora no hay aviso, pero la guía trae el paso sin mover el avance', async () => {
    const user = userEvent.setup()
    setDevice(MAC)
    await renderApp('/guia')
    const guide = await screen.findByRole('region', { name: 'Guía de inicio' })
    const progress = within(guide).getByRole('progressbar').getAttribute('aria-valuenow')
    await user.click(within(guide).getByRole('button', { name: 'Ver cómo' }))
    expect(screen.getByText(/En tu celular, abre app\.dentro\.mx/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(within(guide).getByRole('button', { name: 'Marcar como listo: Descarga dentro como app' }))
    expect(within(guide).getByRole('button', { name: 'Marcar como pendiente: Descarga dentro como app' })).toBeInTheDocument()
    expect(within(guide).getByRole('progressbar')).toHaveAttribute('aria-valuenow', progress)
  })

  it('abierta como app ya no la ofrece y lo anota en la cuenta', async () => {
    setDevice(IPHONE)
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    const { router } = await renderApp('/')
    await waitFor(() => expect(screen.getByRole('region', { name: 'Guía de inicio' })).toBeInTheDocument())
    expect(banner()).toBeNull()
    expect(fakeSupabase.auth.updateUser).toHaveBeenCalledWith({ data: { app_installed_at: expect.any(String) } })
    await act(() => router.navigate('/configuracion'))
    const setting = await screen.findByRole('region', { name: 'App en tu celular' })
    expect(setting).toHaveTextContent('Ya la estás usando como app.')
    expect(within(setting).queryByRole('button')).not.toBeInTheDocument()
  })
})
