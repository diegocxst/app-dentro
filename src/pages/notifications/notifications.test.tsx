import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { addDays, DEFAULT_TZ, todayIn, zonedParts } from '@/lib/agenda'
import { ago, describe as describeNotice, type NotificationItem } from '@/lib/notifications'
import { quoteTaskDraft } from '@/lib/tasks'
import { fakeDb, fakeSupabase, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const today = todayIn(DEFAULT_TZ)
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString()

function seed() {
  fakeDb.memberships.push({ id: 'm-rec', tenant_id: TENANT_ID, user_id: 'u-rec', role: 'reception', status: 'active', display_name: '', created_at: '2026-11-15T00:00:00Z' })
  fakeDb.profiles.push({ id: 'u-rec', full_name: 'Rosa Recepción Prueba', phone_e164: null, avatar_path: null, title: '' })
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: null, email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
}
function task(over: Record<string, unknown>) {
  const row = {
    id: `t-${fakeDb.tasks.length + 1}`, tenant_id: TENANT_ID, title: 'Tarea', note: null, due_date: addDays(today, 5), due_time: null, assigned_to: ME, patient_id: null, lead_id: null,
    quote_id: null, status: 'pendiente', status_note: null, origin: 'manual', seen_at: '2026-11-18T12:00:00Z', done_at: null, done_by: null, created_by: fakeUser().id,
    created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z', ...over,
  }
  fakeDb.tasks.push(row)
  return row
}
function notice(over: Record<string, unknown>) {
  const row = { id: `n-${fakeDb.notifications.length + 1}`, tenant_id: TENANT_ID, recipient: ME, kind: 'task_assigned', task_id: null, quote_id: null, actor: 'm-rec', ref_date: null,
    opened_at: null, created_at: hoursAgo(1), ...over }
  fakeDb.notifications.push(row)
  return row
}
function quote(over: Record<string, unknown> = {}) {
  fakeDb.quotes.push({
    id: 'q-1', tenant_id: TENANT_ID, folio: 3, patient_id: 'p-1', doctor_id: ME, title: 'Ortodoncia', status: 'presentado', total: 24000, down_payment: 4000, installments: 10,
    valid_until: '2026-12-31', notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: hoursAgo(1), created_by: fakeUser().id,
    created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z', ...over,
  })
}

describe('reglas de las notificaciones', () => {
  it('texto, enlace y tiempo', () => {
    const base: NotificationItem = { id: 'n', kind: 'task_assigned', created_at: '', opened_at: null, actor: 'm', actor_name: 'Rosa', task_id: 't', task_title: 'Llamar', task_status: 'pendiente',
      due_date: '2026-12-12', due_time: '10:00', quote_id: null, quote_folio: null, patient_id: 'p', patient_name: 'Laura', lead_id: null, lead_name: null }
    expect(describeNotice(base, '2026-12-11')).toEqual({ label: 'Rosa te asignó una tarea', title: 'Llamar', detail: 'Mañana · 10:00 · Laura', href: '/seguimientos/t' })
    expect(describeNotice({ ...base, kind: 'task_closed', task_status: 'anulada' }, '2026-12-11').label).toBe('Rosa anuló tu encargo')
    expect(describeNotice({ ...base, kind: 'quote_no_reply', task_id: null, quote_id: 'q', quote_folio: 3 }, '2026-12-11')).toMatchObject({
      title: 'Presupuesto P-0003 lleva 3 días sin respuesta', href: '/presupuestos/q',
    })
    const now = Date.parse('2026-12-11T18:00:00Z')
    expect(ago('2026-12-11T17:59:40Z', now)).toBe('Hace un momento')
    expect(ago('2026-12-11T15:00:00Z', now)).toBe('Hace 3 h')
    expect(quoteTaskDraft(3, { title: 'Ortodoncia', total: 24000, down_payment: 4000, installments: 10 }, '2026-12-30')).toEqual({
      title: 'Dar seguimiento al presupuesto P-0003',
      dueDate: '2027-01-02',
      note: 'Ortodoncia · Total $24,000 · $4,000 de anticipo y 10 mensualidades de $2,000',
    })
    expect(quoteTaskDraft(1, { title: 'Limpieza', total: 800, down_payment: 0, installments: 0 }, '2026-12-11').note).toBe('Limpieza · De contado: $800')
  })
})

describe('M8-A · Notificaciones', () => {
  it('la campana se mueve con avisos sin abrir; abrir el panel no los marca, tocar uno sí', async () => {
    seed()
    const t = task({ title: 'Revisar radiografía', patient_id: 'p-1', seen_at: null, created_by: 'u-rec' })
    notice({ task_id: t.id })
    const past = zonedParts(new Date(Date.now() - 60000), DEFAULT_TZ)
    task({ title: 'Llamar hoy', due_date: past.date, due_time: `${past.time}:00` })
    const user = userEvent.setup()
    await renderApp('/seguimientos')
    const [bell] = await screen.findAllByRole('button', { name: 'Notificaciones: 2 sin abrir' })
    expect(within(bell!).getByTestId('bell-icon')).toHaveClass('bell-ringing')
    await user.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    const links = within(panel).getAllByRole('link')
    expect(links[0]).toHaveTextContent('Es la hora de tu tarea')
    expect(links[1]).toHaveTextContent('Rosa Recepción Prueba te asignó una tarea')
    expect(links[1]).toHaveTextContent('Laura Méndez Prueba')
    expect(fakeDb.notifications.every((n) => n.opened_at === null)).toBe(true)
    await user.click(links[1]!)
    await screen.findByRole('heading', { name: 'Tarea' })
    expect(fakeDb.notifications.find((n) => n.task_id === t.id)!.opened_at).not.toBeNull()
    expect(fakeDb.tasks[0]!.seen_at).not.toBeNull()
    expect(await screen.findAllByRole('button', { name: 'Notificaciones: 1 sin abrir' })).not.toHaveLength(0)
  })

  it('las abiertas se quedan 48 h en la campana; la página guarda 15 días y las no abiertas siempre', async () => {
    seed()
    const a = task({ title: 'Abierta hace poco' })
    const b = task({ title: 'Abierta hace 3 días' })
    const c = task({ title: 'Sin abrir de hace 20 días' })
    notice({ task_id: a.id, opened_at: hoursAgo(2) })
    notice({ task_id: b.id, opened_at: hoursAgo(72), created_at: hoursAgo(80) })
    notice({ task_id: c.id, created_at: hoursAgo(24 * 20) })
    const user = userEvent.setup()
    await renderApp('/notificaciones')
    expect(await screen.findByText('3 notificaciones · 1 sin abrir')).toBeInTheDocument()
    const [bell] = await screen.findAllByRole('button', { name: 'Notificaciones: 1 sin abrir' })
    await user.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    expect(within(panel).getByText('Abierta hace poco')).toBeInTheDocument()
    expect(within(panel).getByText('Sin abrir de hace 20 días')).toBeInTheDocument()
    expect(within(panel).queryByText('Abierta hace 3 días')).not.toBeInTheDocument()
    expect(within(panel).getAllByText('Sin abrir')).toHaveLength(1)
    await user.click(bell!)
    await user.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }))
    await waitFor(() => expect(fakeDb.notifications.every((n) => n.opened_at)).toBe(true))
  })

  it('Inicio muestra la tarjeta «Notificaciones»; quien te dio la tarea recibe «terminó tu encargo»', async () => {
    seed()
    const t = task({ title: 'Encargo de Rosa', created_by: 'u-rec' })
    notice({ task_id: t.id })
    await renderApp('/')
    const card = await screen.findByRole('region', { name: /^Notificaciones/ })
    expect(await within(card).findByText('Encargo de Rosa')).toBeInTheDocument()
    expect(within(card).getByText('1 sin abrir')).toBeInTheDocument()
    await fakeSupabase.rpc('set_task_status', { p_task: t.id, p_status: 'hecha' })
    expect(fakeDb.notifications.at(-1)).toMatchObject({ recipient: 'm-rec', kind: 'task_closed', task_id: t.id, actor: ME })
  })

  it('un presupuesto presentado hace 3 días avisa a quien lo capturó', async () => {
    seed()
    quote({ sent_at: hoursAgo(80), status_changed_at: hoursAgo(80) })
    const user = userEvent.setup()
    await renderApp('/notificaciones')
    const link = await screen.findByRole('link', { name: /Presupuesto P-0003 lleva 3 días sin respuesta/ })
    expect(link).toHaveAttribute('href', '/presupuestos/q-1')
    await user.click(screen.getAllByRole('button', { name: 'Notificaciones: 1 sin abrir' })[0]!)
    expect(fakeDb.notifications.filter((n) => n.kind === 'quote_no_reply')).toHaveLength(1)
  })
})

describe('M8-A · ajustes de tareas', () => {
  it('una tarea anulada se elimina para siempre (pide confirmar)', async () => {
    seed()
    const t = task({ title: 'Ya no aplica', status: 'anulada', status_note: 'Error', patient_id: 'p-1' })
    notice({ task_id: t.id })
    const user = userEvent.setup()
    await renderApp('/seguimientos')
    await user.click(await screen.findByRole('button', { name: 'Anuladas' }))
    await user.click(await screen.findByRole('link', { name: 'Ya no aplica' }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar tarea' }))
    expect(screen.getByText(/se eliminan para siempre/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sí, eliminarla' }))
    expect(await screen.findByText('Eliminamos la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks).toHaveLength(0)
    expect(fakeDb.notifications).toHaveLength(0)
  })

  it('una pendiente no muestra «Eliminar tarea»', async () => {
    seed()
    task({ title: 'Pendiente' })
    await renderApp('/seguimientos/t-1')
    expect(await screen.findByRole('button', { name: 'Anular tarea' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar tarea' })).not.toBeInTheDocument()
  })

  it('desde un presupuesto, la tarea llega llena con sus datos', async () => {
    seed()
    quote()
    await renderApp('/seguimientos/nueva?presupuesto=q-1')
    expect(await screen.findByLabelText('Tarea')).toHaveValue('Dar seguimiento al presupuesto P-0003')
    expect(screen.getByLabelText('Fecha')).toHaveValue(addDays(today, 3))
    expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Ortodoncia · Total $24,000 · $4,000 de anticipo y 10 mensualidades de $2,000')
    expect(screen.getByRole('link', { name: 'Laura Méndez Prueba · Presupuesto P-0003' })).toBeInTheDocument()
  })

  it('el resumen del paciente muestra sus tareas pendientes y sus presupuestos', async () => {
    seed()
    quote()
    task({ title: 'Llamar a Laura', patient_id: 'p-1' })
    task({ title: 'De otro paciente' })
    await renderApp('/pacientes/p-1')
    const tasks = await screen.findByRole('list', { name: 'Tareas pendientes del paciente' })
    expect(within(tasks).getAllByRole('listitem')).toHaveLength(1)
    expect(within(tasks).getByText('Llamar a Laura')).toBeInTheDocument()
    const quotes = await screen.findByRole('list', { name: 'Presupuestos recientes' })
    expect(within(quotes).getByText('Ortodoncia · $24,000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear tarea' })).toHaveAttribute('href', '/seguimientos/nueva?paciente=p-1')
  })
})

describe('M8-A · recordatorio previo y menú', () => {
  it('el recordatorio pide hora; al crear la tarea se guarda', async () => {
    seed()
    const user = userEvent.setup()
    await renderApp('/seguimientos/nueva')
    const remind = await screen.findByLabelText('Recordatorio')
    expect(remind).toBeDisabled()
    expect(screen.getByText('Ponle hora a la tarea para recordarte antes.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Tarea'), 'Llamar a Laura')
    await user.type(screen.getByLabelText('Hora (opcional)'), '17:30')
    expect(remind).toBeEnabled()
    await user.selectOptions(remind, '30 minutos antes')
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(await screen.findByText('Creamos la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks[0]).toMatchObject({ title: 'Llamar a Laura', remind_minutes: 30 })
  })

  it('al quitar la hora se quita el recordatorio', async () => {
    seed()
    task({ title: 'Con recordatorio', due_time: '17:30:00', remind_minutes: 60 })
    const user = userEvent.setup()
    await renderApp('/seguimientos/t-1')
    const remind = await screen.findByLabelText('Recordatorio')
    expect(remind).toHaveValue('60')
    await user.clear(screen.getByLabelText('Hora (opcional)'))
    expect(remind).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardamos la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks[0]).toMatchObject({ due_time: null, remind_minutes: null })
  })

  it('llega a la campana cuando falta el tiempo elegido', async () => {
    seed()
    const soon = zonedParts(new Date(Date.now() + 20 * 60000), DEFAULT_TZ)
    task({ title: 'Llamada en 20 minutos', due_date: soon.date, due_time: `${soon.time}:00`, remind_minutes: 30 })
    task({ title: 'Recordar 10 antes', due_date: soon.date, due_time: `${soon.time}:00`, remind_minutes: 10 })
    const user = userEvent.setup()
    await renderApp('/seguimientos')
    const [bell] = await screen.findAllByRole('button', { name: /Notificaciones: \d+ sin abrir/ })
    await user.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    const reminder = within(panel).getAllByRole('link').filter((l) => l.textContent?.startsWith('Recordatorio'))
    expect(reminder).toHaveLength(1)
    expect(reminder[0]).toHaveTextContent('Llamada en 20 minutos')
  })

  it('Notificaciones está en el menú', async () => {
    await renderApp('/')
    const links = await screen.findAllByRole('link', { name: 'Notificaciones' })
    expect(links[0]).toHaveAttribute('href', '/notificaciones')
  })

  it('crear una tarea no avisa, aunque su hora ya haya pasado', async () => {
    seed()
    const past = zonedParts(new Date(Date.now() - 5 * 60000), DEFAULT_TZ)
    const user = userEvent.setup()
    await renderApp(`/seguimientos/nueva`)
    await user.type(await screen.findByLabelText('Tarea'), 'Llamar a Laura')
    await user.clear(screen.getByLabelText('Fecha'))
    await user.type(screen.getByLabelText('Fecha'), past.date)
    await user.type(screen.getByLabelText('Hora (opcional)'), past.time)
    await user.selectOptions(screen.getByLabelText('Recordatorio'), 'A la hora de la tarea')
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(await screen.findByText('Creamos la tarea.')).toBeInTheDocument()
    expect(await screen.findAllByRole('button', { name: 'Notificaciones' })).not.toHaveLength(0)
    expect(fakeDb.notifications).toHaveLength(0)
  })
})
