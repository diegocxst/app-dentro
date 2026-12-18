import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { announcementMatches, visitorMatches } from '@/lib/search'
import { fakeDb, fakePlatform, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const now = () => new Date().toISOString()

function seed() {
  fakePlatform.admin = true
  fakeDb.support_tickets.push({ id: 'st-1', number: 207, tenant_id: TENANT_ID, created_by: fakeUser().id, kind: 'falla', subject: 'Norte: no carga la agenda', status: 'abierto', last_from: 'clinic', created_at: now(), updated_at: now(), last_message_at: now() })
  fakeDb.visitor_chats.push({ id: 'vc-1', number: 9, name: 'Visitante Norte', phone_e164: '+525500002075', email: null, status: 'nuevo', last_from: 'visitor', created_at: now(), last_message_at: now() })
  fakeDb.announcements.push({ id: 'an-1', tenant_id: null, from_platform: true, audience: 'team', title: 'Novedades del nórte', body: 'Texto ficticio', created_at: now(), updated_at: now(), archived_at: null })
}

describe('Buscador de dentro - Admin', () => {
  it('encuentra tickets, mensajes y anuncios, y abre el resultado', async () => {
    const user = userEvent.setup()
    seed()
    const { router } = await renderApp('/plataforma')
    const [field] = await screen.findAllByRole('searchbox', { name: 'Buscar en dentro - Admin' })
    await user.type(field!, 'norte{Enter}')
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/plataforma/buscar?q=norte'))
    expect(await screen.findByRole('region', { name: 'Tickets de soporte' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Anuncios de dentro' })).getByText('Novedades del nórte')).toBeInTheDocument()
    await user.click(within(screen.getByRole('region', { name: 'Mensajes de visitantes' })).getByRole('link', { name: /Visitante Norte/ }))
    expect(router.state.location.pathname).toBe('/plataforma/mensajes/vc-1')
  })

  it('por número abre ese ticket, sin traer teléfonos que solo contienen esas cifras', async () => {
    seed()
    await renderApp('/plataforma/buscar?q=%23207')
    const tickets = await screen.findByRole('region', { name: 'Tickets de soporte' })
    expect(within(tickets).getByRole('link', { name: /no carga la agenda/ })).toHaveAttribute('href', '/plataforma/tickets/st-1')
    expect(screen.queryByRole('region', { name: 'Mensajes de visitantes' })).not.toBeInTheDocument()
  })

  it('encuentra la clínica por su nombre y la abre en el panel', async () => {
    seed()
    const t = fakeDb.tenants
    await renderApp('/plataforma/buscar?q=zzz')
    expect(await screen.findByText(/No encontramos nada con «zzz»/)).toBeInTheDocument()
    const name = String(t[0]!.display_name)
    const user = userEvent.setup()
    const field = screen.getAllByRole('searchbox', { name: 'Buscar en dentro - Admin' })[0]!
    await user.clear(field)
    await user.type(field, `${name}{Enter}`)
    const group = await screen.findByRole('region', { name: 'Clínicas' })
    expect(within(group).getAllByRole('link')[0]).toHaveAttribute('href', `/plataforma?buscar=${String(t[0]!.slug)}`)
  })

  it('quien no es superadmin no llega a los resultados', async () => {
    const { router } = await renderApp('/plataforma/buscar?q=norte')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('reglas: teléfono desde 4 cifras y anuncios sin acentos', () => {
    const v = { number: 9, name: 'Ana', email: null, phone: '+525500002075' }
    expect(visitorMatches(v, '2075')).toBe(true)
    expect(visitorMatches(v, '207')).toBe(false)
    expect(visitorMatches(v, '#9')).toBe(true)
    expect(announcementMatches({ title: 'Página nueva', body: '', tenant_name: null }, 'pagina')).toBe(true)
  })
})
