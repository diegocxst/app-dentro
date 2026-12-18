import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contactHref, parseContact, type VisitorChatView } from '@/lib/visitorChat'
import { CHAT_KEY, initChat } from './chat'
import { LandingPage } from './LandingPage'

const URL_CHAT = 'https://fn.test/visitor-chat'
const TOKEN = 'ab'.repeat(32)
const mine = { id: 'm1', body: '¿Tienen plan para dos sucursales?', from_platform: false, created_at: '2026-12-17T16:00:00Z' }
const answer = { id: 'm2', body: '<b>Sí</b>, con el plan Clínica.', from_platform: true, created_at: '2026-12-17T17:00:00Z' }
const chat = (over: Partial<VisitorChatView> = {}): VisitorChatView => ({ name: 'Ana', status: 'nuevo', messages: [mine], ...over })

const server = vi.fn<(body: Record<string, string>) => unknown>()
const sent = () => server.mock.calls.map(([b]) => b)
let stop = () => {}

function start() {
  const { container } = render(<LandingPage appUrl="https://app.dentro.mx" />)
  stop = initChat(URL_CHAT, container)
  return { user: userEvent.setup(), container }
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
    const out = server(JSON.parse(String(init.body)) as Record<string, string>)
    if (out instanceof Error) throw out
    return new Response(JSON.stringify(out))
  }))
})
afterEach(() => {
  stop()
  server.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('chat para visitantes (M14-B2)', () => {
  it('un solo campo reconoce WhatsApp o correo', () => {
    expect(parseContact(' 55 0000 0001 ')).toEqual({ phone: '+525500000001' })
    expect(parseContact('Ana@Example.test')).toEqual({ email: 'ana@example.test' })
    for (const bad of ['', '12345', 'ana@', 'ana']) expect(parseContact(bad)).toBeNull()
    expect(contactHref({ name: 'Ana', phone: '+525500000001', email: null })?.href).toContain('https://wa.me/525500000001?text=Hola%2C%20Ana')
    expect(contactHref({ name: 'Ana', phone: null, email: 'ana&cc=x@example.test' })?.href).toContain('mailto:ana%26cc%3Dx@example.test?subject=')
  })

  it('pide los datos, envía y guarda la conversación en el navegador', async () => {
    server.mockReturnValue({ status: 'ok', chat: chat(), token: TOKEN })
    const { user } = start()
    await user.click(screen.getAllByRole('button', { name: 'Escríbenos' })[0]!)
    const form = screen.getByRole('form', { name: 'Empezar conversación' })
    expect(within(form).getByLabelText('Tu nombre')).toHaveFocus()
    expect(within(form).getByRole('link', { name: 'Aviso de privacidad' })).toHaveAttribute('href', 'https://app.dentro.mx/aviso-de-privacidad')

    const send = within(form).getByRole('button', { name: 'Enviar mensaje' })
    await user.click(send)
    expect(within(form).getByRole('alert')).toHaveTextContent('Escribe tu nombre.')
    await user.type(within(form).getByLabelText('Tu nombre'), 'Ana')
    await user.type(within(form).getByLabelText('Tu WhatsApp o correo'), '123')
    await user.click(send)
    expect(within(form).getByRole('alert')).toHaveTextContent('Escribe tu WhatsApp a 10 dígitos o tu correo.')
    await user.clear(within(form).getByLabelText('Tu WhatsApp o correo'))
    await user.type(within(form).getByLabelText('Tu WhatsApp o correo'), '5500000001')
    await user.type(within(form).getByLabelText('¿En qué te ayudamos?'), mine.body)
    expect(server).not.toHaveBeenCalled()
    await user.click(send)

    expect(await screen.findByText(mine.body)).toBeInTheDocument()
    expect(sent()).toEqual([{ action: 'start', name: 'Ana', phone: '+525500000001', message: mine.body, privacy: expect.any(String) }])
    expect(JSON.parse(localStorage.getItem(CHAT_KEY)!)).toEqual({ token: TOKEN, seen: 0 })
    expect(screen.getByText(/Recibimos tu mensaje/)).toBeInTheDocument()
    expect(form).not.toBeVisible()
  })

  it('al volver avisa de la respuesta, la muestra como texto y deja escribir otra vez', async () => {
    localStorage.setItem(CHAT_KEY, JSON.stringify({ token: TOKEN, seen: 0 }))
    server.mockReturnValue({ status: 'ok', chat: chat({ status: 'contestado', messages: [mine, answer] }) })
    const { user } = start()
    await user.click(await screen.findByRole('button', { name: 'Escríbenos 1 respuesta' }))
    const list = screen.getByRole('list', { name: 'Conversación' })
    expect(within(list).getByText(answer.body)).toBeInTheDocument()
    expect(list.querySelector('b')).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAT_KEY)!)).toEqual({ token: TOKEN, seen: 1 })

    server.mockReturnValue({ status: 'ok', chat: chat({ messages: [mine, answer, { ...mine, id: 'm3', body: 'Gracias' }] }) })
    await user.type(screen.getByLabelText('Tu mensaje'), 'Gracias')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await within(list).findByText('Gracias')).toBeInTheDocument()
    expect(sent()).toContainEqual({ action: 'send', token: TOKEN, message: 'Gracias' })

    await user.keyboard('{Escape}')
    // El foco regresa al botón flotante (el primero es el del pie).
    expect(screen.getAllByRole('button', { name: 'Escríbenos' })[1]).toHaveFocus()
  })

  it('si falla el envío conserva lo escrito; si la conversación ya no existe, empieza otra', async () => {
    localStorage.setItem(CHAT_KEY, JSON.stringify({ token: TOKEN, seen: 0 }))
    server.mockReturnValue({ status: 'ok', chat: chat() })
    const { user } = start()
    await waitFor(() => expect(server).toHaveBeenCalled())
    await user.click(screen.getAllByRole('button', { name: /^Escríbenos/ })[0]!)
    const box = await screen.findByLabelText('Tu mensaje')
    await user.type(box, 'Otra duda')
    server.mockReturnValue(new TypeError('Failed to fetch'))
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/No pudimos conectar/)).toBeInTheDocument()
    expect(box).toHaveValue('Otra duda')

    server.mockReturnValue({ status: 'error', code: 'not_found', message: 'x' })
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/Esa conversación ya no existe/)).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Empezar conversación' })).toBeVisible()
    expect(localStorage.getItem(CHAT_KEY)).toBeNull()
  })

  it('busca respuestas sola mientras está abierto', async () => {
    vi.useFakeTimers()
    localStorage.setItem(CHAT_KEY, JSON.stringify({ token: TOKEN, seen: 0 }))
    server.mockReturnValue({ status: 'ok', chat: chat() })
    start()
    await act(() => vi.advanceTimersByTimeAsync(0))
    screen.getAllByRole('button', { name: /^Escríbenos/ })[0]!.click()
    await act(() => vi.advanceTimersByTimeAsync(0))
    server.mockReturnValue({ status: 'ok', chat: chat({ messages: [mine, answer] }) })
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(screen.getByText(answer.body)).toBeInTheDocument()
  })
})
