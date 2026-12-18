import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeDb, fakePlatform, fakeUser } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = fakeUser().id

function seed(over: Record<string, unknown> = {}) {
  const now = new Date().toISOString()
  const c = { id: 'vc-1', number: 7, name: 'Visitante Ficticio', phone_e164: '+525500000001', email: null, status: 'nuevo', last_from: 'visitor', created_at: now, last_message_at: now, ...over }
  fakeDb.visitor_chats.push(c)
  fakeDb.visitor_messages.push({ id: `vm-${String(c.id)}`, chat_id: c.id, from_platform: false, body: '¿Tienen plan para dos sucursales?', created_at: now })
  return c
}

describe('M14-B2 · Mensajes de visitantes en dentro - Admin', () => {
  it('el aviso de la campana abre la conversación; contestar la deja contestada', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    seed()
    fakeDb.platform_notifications.push({ id: 'pn-v', recipient: ME, kind: 'visitor_new', tenant_id: null, visitor_chat_id: 'vc-1', ref_date: null, opened_at: null, created_at: new Date().toISOString() })
    await renderApp('/plataforma')
    await user.click((await screen.findAllByRole('button', { name: /Avisos de dentro - Admin: \d+ sin abrir/ }))[0]!)
    const bell = screen.getByRole('dialog', { name: 'Avisos de dentro - Admin' })
    await user.click(await within(bell).findByRole('link', { name: /Mensaje de un visitante.*Visitante Ficticio/ }))

    expect(await screen.findByRole('heading', { name: 'Visitante Ficticio' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Escribir por WhatsApp' })).toHaveAttribute('href', expect.stringContaining('https://wa.me/525500000001?text='))
    await waitFor(() => expect(fakeDb.platform_notifications.find((n) => n.id === 'pn-v')!.opened_at).not.toBeNull())

    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe tu respuesta.')
    await user.type(screen.getByLabelText('Tu respuesta'), 'Sí, con el plan Clínica.')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await within(screen.getByRole('list', { name: 'Conversación' })).findByText('Sí, con el plan Clínica.')).toBeInTheDocument()
    expect(await screen.findByText('Contestado')).toBeInTheDocument()
    expect(screen.getByLabelText('Tu respuesta')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Cerrar conversación' }))
    expect(await screen.findByRole('button', { name: 'Volver a abrir' })).toBeInTheDocument()
    expect(fakeDb.visitor_chats[0]!.status).toBe('cerrado')
  })

  it('la bandeja pone primero los nuevos, filtra y busca por WhatsApp', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    seed({ id: 'vc-2', number: 8, name: 'Beto Cerrado', phone_e164: null, email: 'beto@example.test', status: 'cerrado' })
    seed()
    await renderApp('/plataforma/mensajes')
    const links = await screen.findAllByRole('link', { name: /¿Tienen plan para dos sucursales\?/ })
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/plataforma/mensajes/vc-1', '/plataforma/mensajes/vc-2'])
    expect(screen.getByText(/1 mensaje por contestar/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cerrados' }))
    await waitFor(() => expect(screen.queryByText('Visitante Ficticio')).not.toBeInTheDocument())
    expect(screen.getByText('Beto Cerrado')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Todos' }))
    await user.type(screen.getByLabelText('Buscar mensaje'), '55 0000 0001')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(await screen.findByText('Visitante Ficticio')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Beto Cerrado')).not.toBeInTheDocument())
  })

  it('quien no es superadmin no entra ni lo ve en el menú', async () => {
    seed()
    const { router } = await renderApp('/plataforma/mensajes')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.queryByRole('link', { name: 'Mensajes de visitantes' })).not.toBeInTheDocument()
  })
})
