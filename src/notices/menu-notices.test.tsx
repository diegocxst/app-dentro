import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { adminMenuCounts, clinicMenuCounts, isOnScreen } from '@/lib/menuNotices'
import type { NotificationItem } from '@/lib/notifications'
import type { PlatformNotice } from '@/lib/platformNotices'
import { fakeDb, fakePlatform, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = fakeUser().id
const now = () => new Date().toISOString()

const accountNotice = (id: string, opened: string | null = null) =>
  fakeDb.notifications.push({ id, tenant_id: TENANT_ID, recipient: `m-${TENANT_ID}`, kind: 'account_active', task_id: null, quote_id: null, actor: null, ref_date: null, opened_at: opened, created_at: now() })

function taskNotice(id: string) {
  fakeDb.tasks.push({ id: `t-${id}`, tenant_id: TENANT_ID, title: `Tarea ficticia ${id}`, note: null, due_date: '2099-01-10', due_time: null, assigned_to: `m-${TENANT_ID}`, created_by: 'u-otra', status: 'pendiente', origin: 'manual', created_at: now(), schedule_set_at: now() })
  fakeDb.notifications.push({ id, tenant_id: TENANT_ID, recipient: `m-${TENANT_ID}`, kind: 'task_assigned', task_id: `t-${id}`, quote_id: null, actor: null, ref_date: null, opened_at: null, created_at: now() })
}

const platformNotice = (id: string, kind: string, extra = {}) =>
  fakeDb.platform_notifications.push({ id, recipient: ME, kind, tenant_id: null, ref_date: null, opened_at: null, created_at: now(), ...extra })

const menu = async () => (await screen.findAllByRole('navigation', { name: 'Menú principal' }))[0]!

describe('Avisos por página del menú', () => {
  it('cuenta solo los que siguen sin abrir, cada uno en su página', () => {
    const n = (kind: string, opened_at: string | null = null) => ({ kind, opened_at }) as unknown as NotificationItem
    expect(clinicMenuCounts([n('task_assigned'), n('task_overdue'), n('task_due', now()), n('quote_no_reply'), n('event'), n('announcement'), n('ticket_reply'), n('trial_ending')])).toEqual({
      seguimientos: 2, presupuestos: 1, agenda: 1, anuncios: 1, soporte: 1, inicio: 1,
    })
    const p = (kind: string) => ({ kind, opened_at: null }) as unknown as PlatformNotice
    expect(adminMenuCounts([p('tenant_new'), p('space_db'), p('ticket_message'), p('visitor_new')])).toEqual({ panel: 2, tickets: 1, visitantes: 1 })
  })

  it('reconoce el presupuesto o evento que ya está en pantalla', () => {
    const q = { kind: 'quote_no_reply', quote_id: 'q-1' } as unknown as NotificationItem
    const e = { kind: 'event', event_id: 'e-1' } as unknown as NotificationItem
    expect(isOnScreen(q, '/presupuestos/q-1', '')).toBe(true)
    expect(isOnScreen(q, '/presupuestos', '')).toBe(false)
    expect(isOnScreen(e, '/agenda', '?evento=e-1')).toBe(true)
    expect(isOnScreen(e, '/agenda', '')).toBe(false)
  })
})

describe('Menú con avisos', () => {
  beforeEach(() => localStorage.clear())

  it('marca la página con su número y baja al abrir cada aviso, junto con la campana', async () => {
    const user = userEvent.setup()
    taskNotice('a')
    taskNotice('b')
    await renderApp('/pacientes')
    const nav = await menu()
    expect(await within(nav).findByRole('link', { name: /Seguimientos\s*: 2 sin abrir/ })).toBeInTheDocument()
    expect(within(nav).getByText('Seguimientos')).toHaveClass('font-bold')
    expect(within(nav).getByRole('link', { name: 'Agenda' })).toBeInTheDocument()

    await user.click((await screen.findAllByRole('button', { name: 'Notificaciones: 2 sin abrir' }))[0]!)
    await user.click(within(screen.getByRole('dialog', { name: 'Notificaciones' })).getByRole('link', { name: /Tarea ficticia a/ }))
    expect(await within(await menu()).findByRole('link', { name: /Seguimientos\s*: 1 sin abrir/ })).toBeInTheDocument()
    expect((await screen.findAllByRole('button', { name: 'Notificaciones: 1 sin abrir' })).length).toBeGreaterThan(0)
  })

  it('con el CRM plegado, el grupo lleva la suma de sus páginas', async () => {
    const user = userEvent.setup()
    taskNotice('a')
    await renderApp('/pacientes')
    const nav = await menu()
    await within(nav).findByRole('link', { name: /Seguimientos\s*: 1 sin abrir/ })
    const group = within(nav).getByRole('button', { name: 'CRM' })
    await user.click(group)
    expect(group).toHaveAccessibleName(/CRM\s*: 1 sin abrir/)
  })

  it('marcar todas como leídas limpia el menú', async () => {
    const user = userEvent.setup()
    accountNotice('n-x')
    await renderApp('/notificaciones')
    const nav = await menu()
    expect(await within(nav).findByRole('link', { name: /Inicio\s*: 1 sin abrir/ })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Marcar todas/ }))
    expect(await within(nav).findByRole('link', { name: 'Inicio' })).toBeInTheDocument()
  })

  it('quien no es superadmin no tiene icono de mensajes', async () => {
    await renderApp('/')
    await screen.findAllByRole('button', { name: /^Notificaciones/ })
    expect(screen.queryAllByRole('button', { name: /^Mensajes/ })).toHaveLength(0)
  })
})

describe('Mensajes en dentro - Admin', () => {
  it('los visitantes van en Mensajes; los tickets y lo demás, en la campana', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    fakeDb.visitor_chats.push({ id: 'vc-1', number: 7, name: 'Visitante Ficticio', phone_e164: '+525500000001', email: null, status: 'nuevo', last_from: 'visitor', created_at: now(), last_message_at: now() })
    platformNotice('pn-v', 'visitor_new', { visitor_chat_id: 'vc-1' })
    platformNotice('pn-t', 'ticket_new', { tenant_id: TENANT_ID, ticket_id: 'st-1' })
    await renderApp('/plataforma')
    const nav = await menu()
    expect(await within(nav).findByRole('link', { name: /Mensajes de visitantes\s*: 1 sin abrir/ })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: /Tickets de soporte\s*: 1 sin abrir/ })).toBeInTheDocument()

    await user.click((await screen.findAllByRole('button', { name: 'Mensajes: 1 sin abrir' }))[0]!)
    const panel = screen.getByRole('dialog', { name: 'Mensajes' })
    expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
    expect(within(panel).getByText(/Mensaje de un visitante/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getAllByRole('button', { name: /^Avisos de dentro - Admin/ })[0]!)
    expect(within(screen.getByRole('dialog', { name: 'Avisos de dentro - Admin' })).queryByText(/Mensaje de un visitante/)).not.toBeInTheDocument()
  })

  it('el superadmin ve los avisos de Admin en el menú también desde su clínica', async () => {
    fakePlatform.admin = true
    platformNotice('pn-t', 'ticket_new', { tenant_id: TENANT_ID, ticket_id: 'st-1' })
    await renderApp('/pacientes')
    expect(await within(await menu()).findByRole('link', { name: /Tickets de soporte\s*: 1 sin abrir/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Mensajes/ })).toHaveLength(0))
  })
})
