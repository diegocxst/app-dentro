import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { safePath } from '@/lib/push'
import { fakeDb, fakePlatform, fakePush, fakeSupabase, fakeUser, resetFakeSupabase } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15'
const ENDPOINT = 'https://web.push.apple.com/prueba'

type Permission = 'default' | 'granted' | 'denied'
/** Un celular que sí permite notificaciones. */
function phone({ ua = IPHONE, app = true, permission = 'default' as Permission, answer = 'granted' as Permission, subscribed = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  if (app) Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
  let sub: object | null = null
  const unsubscribe = vi.fn(async () => {
    sub = null
    return true
  })
  const subscription = { endpoint: ENDPOINT, toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe }
  if (subscribed) sub = subscription
  const subscribe = vi.fn(async () => (sub = subscription))
  const registration = { pushManager: { getSubscription: async () => sub, subscribe } }
  const worker = Object.assign(new EventTarget(), { register: vi.fn(async () => registration), ready: Promise.resolve(registration), getRegistration: async () => registration })
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true })
  vi.stubGlobal('PushManager', class {})
  const notification = { permission, requestPermission: vi.fn(async () => (notification.permission = answer)) }
  vi.stubGlobal('Notification', notification)
  return { worker, subscribe, unsubscribe, notification }
}
const prompt = () => screen.queryByRole('dialog', { name: 'Activa tus notificaciones' })
const findPrompt = () => screen.findByRole('dialog', { name: 'Activa tus notificaciones' })
/** Entra de nuevo en el mismo celular: conserva lo guardado en él y los dispositivos del servidor. */
async function again(path: string, device: Parameters<typeof phone>[0]) {
  const devices = fakePush.devices
  cleanup()
  resetFakeSupabase()
  fakePush.key = 'BAAA'
  fakePush.devices = devices
  const it = phone(device)
  return { ...it, ...(await renderApp(path)) }
}
const setting = () => screen.queryByRole('region', { name: 'Notificaciones en este celular' })

beforeEach(() => {
  fakePush.key = 'BAAA'
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'standalone')
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('M16-B · activar', () => {
  it('al entrar como app se piden con una ventana, que las activa y desaparece', async () => {
    const user = userEvent.setup()
    const { subscribe, worker } = phone()
    await renderApp('/', { role: 'doctor' })
    const dialog = await findPrompt()
    expect(dialog).toHaveTextContent('tus tareas, eventos y anuncios')
    expect(dialog).toHaveTextContent('con el nombre del paciente')
    await user.click(within(dialog).getByRole('button', { name: 'Activar notificaciones' }))
    await waitFor(() => expect(prompt()).toBeNull())
    expect(worker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
    expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    expect(fakePush.devices).toHaveLength(1)
  })

  it('«Ahora no» la quita en ese celular y el interruptor sigue en Configuración', async () => {
    const user = userEvent.setup()
    phone()
    const { router } = await renderApp('/', { role: 'reception' })
    await user.click(within(await findPrompt()).getByRole('button', { name: 'Ahora no' }))
    expect(prompt()).toBeNull()
    await act(() => router.navigate('/configuracion'))
    const toggle = await screen.findByRole('switch', { name: 'Notificaciones en este celular' })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    await user.click(toggle)
    await waitFor(() => expect(toggle).not.toBeChecked())
    expect(fakePush.devices).toEqual([])
    await act(() => router.navigate('/'))
    await screen.findByRole('heading', { level: 1 })
    expect(prompt()).toBeNull()
  })

  it('si la persona no da permiso, explica cómo permitirlas', async () => {
    const user = userEvent.setup()
    const { subscribe } = phone({ answer: 'denied' })
    await renderApp('/configuracion')
    await user.click(await screen.findByRole('switch', { name: 'Notificaciones en este celular' }))
    await waitFor(() => expect(setting()).toHaveTextContent('Están bloqueadas'))
    expect(screen.queryByRole('switch', { name: 'Notificaciones en este celular' })).toBeNull()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('si no se puede guardar, avisa y no las deja a medias', async () => {
    const user = userEvent.setup()
    const { unsubscribe } = phone()
    await renderApp('/configuracion')
    const toggle = await screen.findByRole('switch', { name: 'Notificaciones en este celular' })
    fakeSupabase.rpc.mockImplementationOnce(() => Promise.resolve({ data: null, error: { code: '500', message: 'x' } }) as never)
    await user.click(toggle)
    expect(await within(setting()!).findByRole('alert')).toHaveTextContent('No pudimos activarlas')
    expect(toggle).not.toBeChecked()
    expect(unsubscribe).toHaveBeenCalled()
  })

  it('en Safari pide abrirla como app; en Android del navegador sí se activan desde Configuración', async () => {
    phone({ app: false })
    const first = await renderApp('/configuracion')
    await waitFor(() => expect(setting()).toHaveTextContent('Primero descarga dentro como app'))
    first.unmount()
    resetFakeSupabase()
    fakePush.key = 'BAAA'
    Reflect.deleteProperty(navigator, 'standalone')
    phone({ app: false, ua: ANDROID })
    const { router } = await renderApp('/configuracion')
    expect(await screen.findByRole('switch', { name: 'Notificaciones en este celular' })).toBeInTheDocument()
    await act(() => router.navigate('/'))
    await screen.findByRole('heading', { level: 1 })
    expect(prompt()).toBeNull()
  })

  it('no se ofrecen en la computadora ni si el servidor aún no puede enviar', async () => {
    phone({ ua: MAC, app: false })
    const first = await renderApp('/configuracion')
    await screen.findByRole('region', { name: 'App en tu celular' })
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('push_public_key')
    expect(setting()).toBeNull()
    first.unmount()
    resetFakeSupabase()
    phone()
    await renderApp('/configuracion')
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('push_public_key'))
    await act(async () => undefined)
    expect(setting()).toBeNull()
  })
})

describe('M16-B · al volver a entrar', () => {
  const toggle = () => screen.findByRole('switch', { name: 'Notificaciones en este celular' })

  it('quien las tenía las recupera sola, sin volver a pedir permiso', async () => {
    const user = userEvent.setup()
    phone({ permission: 'granted', subscribed: true })
    fakePush.devices = [{ endpoint: ENDPOINT, user: fakeUser().id }]
    await renderApp('/configuracion')
    expect(await toggle()).toBeChecked()
    await user.click((await screen.findAllByRole('button', { name: 'Cerrar sesión' }))[0]!)
    await waitFor(() => expect(fakeSupabase.auth.signOut).toHaveBeenCalled())
    expect(fakePush.devices).toEqual([])

    const back = await again('/configuracion', { permission: 'granted' })
    expect(await toggle()).toBeChecked()
    expect(back.notification.requestPermission).not.toHaveBeenCalled()
    expect(fakePush.devices).toEqual([{ endpoint: ENDPOINT, user: fakeUser().id }])
  })

  it('quien las apagó no las recupera ni se le vuelve a preguntar', async () => {
    const user = userEvent.setup()
    phone()
    await renderApp('/configuracion')
    await user.click(await toggle())
    await waitFor(async () => expect(await toggle()).toBeChecked())
    await user.click(await toggle())
    await waitFor(async () => expect(await toggle()).not.toBeChecked())

    const back = await again('/configuracion', { permission: 'granted' })
    expect(await toggle()).not.toBeChecked()
    expect(back.subscribe).not.toHaveBeenCalled()
    await act(() => back.router.navigate('/'))
    await screen.findByRole('heading', { level: 1 })
    expect(prompt()).toBeNull()
  })

  it('en una tableta compartida no se encienden para quien nunca las aceptó: se le pregunta', async () => {
    window.localStorage.setItem('dentro.notificaciones.otra', 'on')
    const { subscribe } = phone({ permission: 'granted' })
    await renderApp('/', { role: 'reception' })
    expect(await findPrompt()).toBeInTheDocument()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('respeta el «Ahora no» de la primera versión', async () => {
    window.localStorage.setItem('dentro.notificaciones.despues', '1')
    phone()
    const { router } = await renderApp('/configuracion')
    expect(await toggle()).not.toBeChecked()
    await act(() => router.navigate('/'))
    await screen.findByRole('heading', { level: 1 })
    expect(prompt()).toBeNull()
  })

  it('el superadmin, que entra a dentro - Admin, la ve ahí', async () => {
    fakePlatform.admin = true
    phone()
    await renderApp('/plataforma')
    expect(await findPrompt()).toBeInTheDocument()
  })

  it('espera a que se cierre el recorrido de bienvenida', async () => {
    const user = userEvent.setup()
    phone()
    await renderApp('/')
    const tour = await screen.findByRole('dialog')
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('push_public_key'))
    await act(async () => undefined)
    expect(prompt()).toBeNull()
    await user.click(within(tour).getByRole('button', { name: /Cerrar|Saltar|Omitir/ }))
    expect(await findPrompt()).toBeInTheDocument()
  })
})

describe('M16-B · de quién es el celular', () => {
  it('al cerrar sesión deja de recibir', async () => {
    const user = userEvent.setup()
    const { unsubscribe } = phone({ permission: 'granted', subscribed: true })
    fakePush.devices = [{ endpoint: ENDPOINT, user: fakeUser().id }, { endpoint: 'https://web.push.apple.com/otro', user: 'otra' }]
    await renderApp('/configuracion')
    expect(await screen.findByRole('switch', { name: 'Notificaciones en este celular' })).toBeChecked()
    await user.click((await screen.findAllByRole('button', { name: 'Cerrar sesión' }))[0]!)
    await waitFor(() => expect(fakeSupabase.auth.signOut).toHaveBeenCalled())
    expect(unsubscribe).toHaveBeenCalled()
    expect(fakePush.devices.map((d) => d.user)).toEqual(['otra'])
  })

  it('si las activó otra cuenta, se apagan y se ofrecen a quien entró', async () => {
    const { unsubscribe } = phone({ permission: 'granted', subscribed: true })
    fakePush.devices = [{ endpoint: ENDPOINT, user: 'otra' }]
    await renderApp('/configuracion')
    expect(await screen.findByRole('switch', { name: 'Notificaciones en este celular' })).not.toBeChecked()
    expect(unsubscribe).toHaveBeenCalled()
  })
})

describe('M16-B · abrir la notificación', () => {
  const notice = { id: 'n-1', tenant_id: 't', recipient: 'm', kind: 'account_active', opened_at: null, created_at: new Date().toISOString() }
  const seed = () => {
    const m = fakeDb.memberships[0]!
    fakeDb.notifications.push({ ...notice, tenant_id: m.tenant_id, recipient: m.id })
    return String(m.tenant_id)
  }

  it('con la app abierta va a lo que avisa y la marca abierta', async () => {
    const { worker } = phone()
    const { router } = await renderApp('/')
    const tenant = seed()
    act(() => void worker.dispatchEvent(new MessageEvent('message', { data: { type: 'dentro:abrir', path: `/abrir?ir=%2Fconfiguracion&aviso=n-1&clinica=${tenant}` } })))
    await waitFor(() => expect(router.state.location.pathname).toBe('/configuracion'))
    await waitFor(() => expect(fakeDb.notifications[0]!.opened_at).not.toBeNull())
  })

  it('de una clínica a la que ya no pertenece solo abre Inicio', async () => {
    const { router } = await renderApp('/abrir?ir=%2Fconfiguracion&aviso=n-1&clinica=ajena')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('nunca sale de la app', () => {
    expect(['https://malo.test', '//malo.test', '/\\malo.test', null, '/abrir?ir=/x', '/agenda?fecha=2026-12-18'].map(safePath)).toEqual(['/', '/', '/', '/', '/', '/agenda?fecha=2026-12-18'])
  })

  it('el service worker muestra siempre algo y solo abre la propia app', async () => {
    const on: Record<string, (e: unknown) => void> = {}
    const show = vi.fn(async () => undefined)
    const openWindow = vi.fn(async () => null)
    const self = { addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f), skipWaiting: vi.fn(), location: { origin: 'https://app.dentro.mx' }, registration: { showNotification: show }, clients: { claim: vi.fn(), matchAll: async () => [], openWindow } }
    new Function('self', readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'))(self)
    const fire = async (kind: string, e: object) => {
      let work: Promise<unknown> = Promise.resolve()
      on[kind]!({ ...e, waitUntil: (p: Promise<unknown>) => (work = p) })
      await work
    }
    await fire('push', { data: { json: () => ({ title: 'Recordatorio', body: 'Llamar · Ana Ficticia', url: '/abrir?ir=%2F', tag: 'n1' }) } })
    expect(show).toHaveBeenLastCalledWith('Recordatorio', expect.objectContaining({ body: 'Llamar · Ana Ficticia', tag: 'n1' }))
    await fire('push', { data: null })
    expect(show).toHaveBeenLastCalledWith('dentro', expect.objectContaining({ body: 'Tienes un aviso nuevo' }))
    const tap = (url: string) => fire('notificationclick', { notification: { close: vi.fn(), data: { url } } })
    await tap('/abrir?ir=%2Fagenda')
    expect(openWindow).toHaveBeenLastCalledWith('/abrir?ir=%2Fagenda')
    await tap('https://malo.test/x')
    expect(openWindow).toHaveBeenLastCalledWith('/')
  })
})
