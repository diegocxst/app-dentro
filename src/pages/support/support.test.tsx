import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { checkFiles, newTicketHref, PREFILL } from '@/lib/support'
import { fakeDb, fakePlatform, fakeStorage, fakeTenant, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = fakeUser().id
const SUPER = 'u-super'
const png = (name = 'captura.png', size = 2048) => new File([new Uint8Array(size)], name, { type: 'image/png' })

function seedTicket(over: Record<string, unknown> = {}) {
  const now = new Date().toISOString()
  const t = { id: 'st-1', number: 12, tenant_id: TENANT_ID, created_by: ME, kind: 'falla', subject: 'No carga la agenda', status: 'abierto', last_from: 'clinic', created_at: now, last_message_at: now, ...over }
  fakeDb.support_tickets.push(t)
  fakeDb.support_messages.push({ id: 'sm-1', tenant_id: TENANT_ID, ticket_id: t.id, author: t.created_by, from_platform: false, body: 'Sale en blanco al abrirla.', created_at: now })
  return t
}

describe('M15-B2-A · reglas', () => {
  it('capturas: PNG, JPG o WebP, hasta 5 MB y hasta 3', () => {
    expect(checkFiles([png()])).toBeNull()
    expect(checkFiles([png(), png(), png(), png()])).toMatch(/hasta 3/)
    expect(checkFiles([new File(['x'], 'a.gif', { type: 'image/gif' })])).toMatch(/no es una imagen/)
    expect(checkFiles([png('grande.png', 5 * 1024 * 1024 + 1)])).toMatch(/más de 5 MB/)
  })
})

describe('M15-B2-A · Ayuda y soporte en la clínica', () => {
  it('el menú lleva a Ayuda y soporte y se abre un ticket con captura', async () => {
    const user = userEvent.setup()
    fakePlatform.adminIds = [SUPER]
    await renderApp('/')
    const [menu] = screen.getAllByRole('navigation', { name: 'Menú principal' })
    await user.click(within(menu!).getByRole('link', { name: 'Ayuda y soporte' }))
    expect(await screen.findByRole('heading', { name: 'Ayuda y soporte' })).toBeInTheDocument()
    // M15-B2-B: abre en «Guía»; los tickets van en su pestaña.
    expect(screen.getByRole('tab', { name: 'Guía' })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('tab', { name: 'Tickets' }))
    expect(await screen.findByText('Aún no tienes tickets')).toBeInTheDocument()

    await user.click(screen.getAllByRole('link', { name: 'Enviar mensaje' })[0]!)
    const form = await screen.findByRole('form', { name: 'Nuevo ticket' })
    expect(within(form).getByText(/No escribas ni muestres datos de pacientes/)).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Enviar ticket' }))
    expect(within(form).getByText('Elige el tipo.')).toBeInTheDocument()

    await user.selectOptions(within(form).getByLabelText('Tipo'), 'falla')
    await user.type(within(form).getByLabelText('Asunto'), 'No carga la agenda')
    await user.type(within(form).getByLabelText('Mensaje'), 'Sale en blanco.')
    await user.upload(within(form).getByLabelText('Adjuntar capturas'), png())
    expect(within(form).getByText('captura.png')).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Enviar ticket' }))

    expect(await screen.findByText(/Recibimos tu ticket/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No carga la agenda' })).toBeInTheDocument()
    const t = fakeDb.support_tickets[0]!
    expect(fakeStorage).toEqual([expect.objectContaining({ bucket: 'support-attachments', path: expect.stringMatching(new RegExp(`^${TENANT_ID}/${String(t.id)}/[0-9a-f-]{36}\\.png$`)) })])
    expect(fakeDb.support_attachments).toHaveLength(1)
    expect(await screen.findByRole('img', { name: 'Captura 1' })).toHaveAttribute('src', expect.stringContaining('token=firmado'))
    // La plataforma recibe el aviso del ticket nuevo.
    expect(fakeDb.platform_notifications).toEqual([expect.objectContaining({ recipient: SUPER, kind: 'ticket_new', ticket_id: t.id })])
  })

  it('recepción no pide cambios de plan: el «Escríbenos» de plan se vuelve duda', async () => {
    await renderApp(newTicketHref(PREFILL.activatePlan), { role: 'reception' })
    const form = await screen.findByRole('form', { name: 'Nuevo ticket' })
    expect(within(form).queryByRole('option', { name: 'Cambio de plan' })).not.toBeInTheDocument()
    expect(screen.getByText(/Los cambios de plan los pide la dueña/)).toBeInTheDocument()
    expect(within(form).getByLabelText('Asunto')).toHaveValue('Quiero activar mi plan')
  })

  it('con la prueba vencida, «Escríbenos» abre el ticket ya escrito', async () => {
    const user = userEvent.setup()
    await renderApp('/agenda', { tenant: fakeTenant({ trial_ends_at: new Date(Date.now() - 3_600_000).toISOString() }) })
    const alert = await screen.findByText(/Tu clínica está en solo lectura/)
    await user.click(within(alert).getByRole('link', { name: 'Escríbenos' }))
    const form = await screen.findByRole('form', { name: 'Nuevo ticket' })
    expect(within(form).getByLabelText('Tipo')).toHaveValue('plan')
    expect(within(form).getByLabelText('Asunto')).toHaveValue('Quiero activar mi plan')
    expect(within(form).getByLabelText('Mensaje')).toHaveValue(PREFILL.activatePlan.body)
    // En solo lectura sí se puede abrir.
    await user.click(within(form).getByRole('button', { name: 'Enviar ticket' }))
    expect(await screen.findByText(/Recibimos tu ticket/)).toBeInTheDocument()
  })

  it('Inicio: «¿Tienes dudas?» suma «Escríbenos»', async () => {
    await renderApp('/')
    const box = (await screen.findByRole('heading', { name: '¿Tienes dudas?' })).closest('section')!
    expect(within(box).getByRole('link', { name: 'Escríbenos' })).toHaveAttribute('href', '/ayuda/nuevo')
  })

  it('recepción ve solo los suyos; la dueña, todos', async () => {
    seedTicket({ id: 'st-otro', number: 13, created_by: 'u-otra', subject: 'Ticket de otra persona' })
    fakeDb.memberships.push({ id: 'm-otra', tenant_id: TENANT_ID, user_id: 'u-otra', role: 'reception', status: 'active', display_name: 'Lucía' })
    await renderApp('/ayuda?vista=tickets', { role: 'reception' })
    expect(await screen.findByText('Aún no tienes tickets')).toBeInTheDocument()
    expect(screen.queryByText('Ticket de otra persona')).not.toBeInTheDocument()
  })

  it('la dueña ve la respuesta de soporte, contesta y se vuelve a abrir', async () => {
    const user = userEvent.setup()
    seedTicket({ status: 'resuelto', last_from: 'platform' })
    fakeDb.support_messages.push({ id: 'sm-2', tenant_id: TENANT_ID, ticket_id: 'st-1', author: SUPER, from_platform: true, body: 'Ya quedó. Recarga la página.', created_at: new Date().toISOString() })
    await renderApp('/ayuda?vista=tickets')
    const link = await screen.findByRole('link', { name: /No carga la agenda/ })
    expect(within(link).getByText('Resuelto')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: /No carga la agenda/ }))
    const convo = await screen.findByRole('list', { name: 'Conversación' })
    expect(within(convo).getByText('Soporte de dentro')).toBeInTheDocument()
    expect(screen.getByText(/Si escribes, se vuelve a abrir/)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Responder' }), 'Sigue igual.')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await within(convo).findByText('Sigue igual.')).toBeInTheDocument()
    await waitFor(() => expect(fakeDb.support_tickets[0]!.status).toBe('abierto'))
    expect(await screen.findByText('Abierto', { selector: 'span' })).toBeInTheDocument()
  })
})

describe('M15-B2-A · Tickets de soporte en dentro - Admin', () => {
  it('la plataforma contesta, cambia el estatus y avisa a quien abrió y a la dueña', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    fakePlatform.adminIds = [ME]
    seedTicket({ created_by: 'u-recep' })
    fakeDb.memberships.push({ id: 'm-recep', tenant_id: TENANT_ID, user_id: 'u-recep', role: 'reception', status: 'active', display_name: 'Rosa' })
    fakeDb.memberships.push({ id: 'm-doc', tenant_id: TENANT_ID, user_id: 'u-doc', role: 'doctor', status: 'active', display_name: 'Dr. Prueba' })
    fakeDb.platform_notifications.push({ id: 'pn-t', recipient: ME, kind: 'ticket_new', tenant_id: TENANT_ID, ticket_id: 'st-1', ref_date: null, opened_at: null, created_at: new Date().toISOString() })
    const { router } = await renderApp('/plataforma/tickets')
    expect(await screen.findByRole('heading', { name: 'Tickets de soporte' })).toBeInTheDocument()
    expect(document.querySelector('[data-zone="admin"]')).toHaveClass('zone-admin')
    expect(await screen.findByText('Por contestar')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: /No carga la agenda/ }))
    await screen.findByRole('list', { name: 'Conversación' })
    expect(screen.getByText(/por Rosa/)).toBeInTheDocument()
    // Abrir el ticket marca su aviso como leído.
    await waitFor(() => expect(fakeDb.platform_notifications[0]!.opened_at).not.toBeNull())

    expect(screen.queryByText(/No escribas ni muestres datos/)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Tu respuesta'), 'Ya lo revisamos.')
    await user.selectOptions(screen.getByLabelText('Estatus al enviar'), 'en_proceso')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText('Ya lo revisamos.')).toBeInTheDocument()
    await waitFor(() => expect(fakeDb.support_tickets[0]!.status).toBe('en_proceso'))
    const notified = () => fakeDb.notifications.filter((n) => n.kind === 'ticket_reply').map((n) => n.recipient).sort()
    expect(notified()).toEqual([`m-${TENANT_ID}`, 'm-recep'])
    expect(notified()).not.toContain('m-doc')

    await user.click(screen.getByRole('button', { name: 'Marcar resuelto' }))
    await waitFor(() => expect(fakeDb.support_tickets[0]!.status).toBe('resuelto'))
    expect(await screen.findByRole('button', { name: 'Marcar en proceso' })).toBeInTheDocument()
    expect(fakeDb.notifications.filter((n) => n.kind === 'ticket_status')).toHaveLength(2)
    expect(router.state.location.pathname).toBe('/plataforma/tickets/st-1')
  })

  it('una cuenta de clínica no entra a los tickets de la plataforma', async () => {
    seedTicket()
    const { router } = await renderApp('/plataforma/tickets')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.queryByText('No carga la agenda')).not.toBeInTheDocument()
  })

  it('el aviso de un ticket en la campana de la clínica abre el ticket', async () => {
    seedTicket()
    fakeDb.notifications.push({ id: 'n-t', tenant_id: TENANT_ID, recipient: `m-${TENANT_ID}`, kind: 'ticket_reply', ticket_id: 'st-1', task_id: null, quote_id: null, actor: null, ref_date: null, opened_at: null, created_at: new Date().toISOString() })
    await renderApp('/agenda')
    const [bell] = await screen.findAllByRole('button', { name: /^Notificaciones/ })
    await userEvent.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    expect(within(panel).getByText('Soporte te contestó')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /No carga la agenda/ })).toHaveAttribute('href', '/ayuda/st-1')
  })
})
