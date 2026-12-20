import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { describe as describeNotice, type NotificationItem } from '@/lib/notifications'
import { reminderForm, reminderLabel, reminderMinutes } from '@/lib/reminders'
import { BRANCH_ID, fakeDb, fakeSupabase, fakeUser, rpcOverrides, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// Lunes lejano (siempre en el futuro). CDMX = UTC-6 todo el año.
const DAY = '2030-01-07'
const ME = `m-${TENANT_ID}`
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']] } }

function seed() {
  fakeDb.memberships.push({ id: 'm-doc', tenant_id: TENANT_ID, user_id: 'u-doc', role: 'doctor', status: 'active', display_name: 'Dra. Ruiz', created_at: '2026-11-15T00:00:00Z' })
  fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true, created_at: '2026-11-15T00:00:00Z' })
  fakeDb.patients.push({
    id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', birth_date: null, phone_e164: '+525512345678', email: null,
    source: 'manual', primary_doctor_id: null, tags: [], archived_at: null, created_at: '2026-11-16T10:00:00Z',
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-16T10:00:00Z' },
  })
}
function appointment(over: Record<string, unknown> = {}) {
  fakeDb.appointments.push({
    id: 'cita-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: 'ch-1', doctor_id: 'm-doc', patient_id: 'p-1', treatment_id: null, created_by: fakeUser().id,
    kind: 'tratamiento', status: 'programada', starts_at: '2030-01-07T16:00:00Z', ends_at: '2030-01-07T17:00:00Z', notes: null, cancel_reason: null,
    remind_minutes: null, remind_set_at: '2026-12-01T00:00:00Z', ...over,
  })
}
function event(over: Record<string, unknown> = {}) {
  fakeDb.calendar_events.push({
    id: 'ev-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, member_id: ME, for_team: false, kind: 'junta', title: 'Junta de prueba', notes: null,
    all_day: false, starts_at: '2030-01-07T18:00:00Z', ends_at: '2030-01-07T19:00:00Z', series_id: null, repeat: 'none', repeat_until: null,
    created_by: fakeUser().id, created_at: '2026-12-14T00:00:00Z', updated_at: '2026-12-14T00:00:00Z', remind_minutes: null, remind_set_at: '2026-12-01T00:00:00Z', ...over,
  })
}
const inMinutes = (n: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + n * 60_000).toISOString()
async function openBell(user: ReturnType<typeof userEvent.setup>) {
  const [bell] = await screen.findAllByRole('button', { name: /^Notificaciones/ })
  await user.click(bell!)
  return screen.findByRole('dialog', { name: 'Notificaciones' })
}

describe('reglas del recordatorio', () => {
  it('lista, personalizado y límites', () => {
    expect(reminderMinutes(reminderForm(null))).toEqual({ minutes: null })
    for (const m of [0, 10, 30, 60, 120, 1440, 45, 180, 4320]) expect(reminderMinutes(reminderForm(m))).toEqual({ minutes: m })
    expect(reminderForm(180)).toEqual({ choice: 'custom', amount: '3', unit: 'h' })
    expect(reminderMinutes({ choice: 'custom', amount: '30', unit: 'd' })).toEqual({ minutes: 43_200 })
    expect(reminderMinutes({ choice: 'custom', amount: '31', unit: 'd' })).toEqual({ error: 'El recordatorio es de máximo 30 días antes.' })
    for (const amount of ['', '0', '1.5', '-5']) expect(reminderMinutes({ choice: 'custom', amount, unit: 'min' })).toEqual({ error: 'Escribe cuánto antes te recordamos.' })
    expect([0, 10, 1, 45, 180, 4320].map(reminderLabel)).toEqual(['A la hora', '10 minutos antes', '1 minuto antes', '45 minutos antes', '3 horas antes', '3 días antes'])
  })

  it('el aviso usa la hora de la sucursal y abre la cita', () => {
    const n = { id: 'n', kind: 'appointment_reminder', patient_name: 'Laura Méndez Prueba', appointment_id: 'c-9', appointment_starts_at: '2030-01-07T07:30:00Z', appointment_doctor: 'Dra. Ruiz', branch_tz: 'America/Tijuana' } as NotificationItem
    expect(describeNotice(n, '2030-01-01')).toEqual({ label: 'Recordatorio de cita', title: 'Laura Méndez Prueba', detail: 'Dom 6 de ene · 23:30 · Dra. Ruiz', href: '/agenda?fecha=2030-01-06&cita=c-9' })
  })
})

describe('M8-C · recordatorio en citas', () => {
  it('por omisión avisa a la hora; con «Personalizado» se guarda al agendar', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/nueva?fecha=${DAY}&hora=11:00&doctor=m-doc&sillon=ch-1&paciente=p-1`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    const remind = screen.getByLabelText('Recordatorio')
    expect(remind).toHaveValue('0')
    expect(screen.queryByLabelText('Cuánto antes')).not.toBeInTheDocument()
    await user.selectOptions(remind, 'Personalizado')
    await user.clear(screen.getByLabelText('Cuánto antes'))
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    expect(await screen.findByText('Escribe cuánto antes te recordamos.')).toBeInTheDocument()
    expect(fakeDb.appointments).toHaveLength(0)
    await user.type(screen.getByLabelText('Cuánto antes'), '3')
    await user.selectOptions(screen.getByLabelText('Unidad de tiempo'), 'Horas antes')
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.appointments[0]).toMatchObject({ remind_minutes: 180 })
    // Y se ve en el detalle de la cita.
    expect(await screen.findByText('3 horas antes')).toBeInTheDocument()
  })

  it.each([['a la hora si no se toca', null, 0], ['sin recordatorio si se quita', 'Sin recordatorio', null]])('una cita nueva queda %s', async (_, choice, minutes) => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/nueva?fecha=${DAY}&hora=11:00&doctor=m-doc&sillon=ch-1&paciente=p-1`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    if (choice) await user.selectOptions(screen.getByLabelText('Recordatorio'), choice)
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.appointments[0]!.remind_minutes ?? null).toBe(minutes)
  })

  it('sin recordatorio no llama a nada más', async () => {
    seed()
    appointment()
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/cita-1/editar', { branch: BRANCH })
    await screen.findByRole('option', { name: 'Sillón 1' })
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('set_appointment_reminder', expect.anything())
  })

  it('al editar trae el que tenía y se puede quitar', async () => {
    seed()
    appointment({ remind_minutes: 45 })
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/cita-1/editar', { branch: BRANCH })
    await screen.findByRole('option', { name: 'Sillón 1' })
    expect(screen.getByLabelText('Recordatorio')).toHaveValue('custom')
    expect(screen.getByLabelText('Cuánto antes')).toHaveValue(45)
    await user.selectOptions(screen.getByLabelText('Recordatorio'), 'Sin recordatorio')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.appointments[0]).toMatchObject({ remind_minutes: null })
  })

  it('si falla solo el recordatorio, reintentar no agenda la cita dos veces', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/nueva?fecha=${DAY}&hora=11:00&doctor=m-doc&sillon=ch-1&paciente=p-1`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    await user.selectOptions(screen.getByLabelText('Recordatorio'), '30 minutos antes')
    rpcOverrides.set_appointment_reminder = () => Promise.resolve({ data: null, error: { code: '', message: 'sin conexión' } })
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    expect(await screen.findByText('La cita ya quedó guardada, pero no el recordatorio. Inténtalo otra vez.')).toBeInTheDocument()
    delete rpcOverrides.set_appointment_reminder
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.appointments).toHaveLength(1)
    expect(fakeDb.appointments[0]).toMatchObject({ remind_minutes: 30 })
  })

  it('de editar una cita a «Nueva cita» empieza de cero, no sigue en la anterior', async () => {
    seed()
    appointment({ notes: 'De la otra cita' })
    const { router } = await renderApp('/agenda/cita-1/editar', { branch: BRANCH })
    expect(await screen.findByLabelText('Notas (opcional)')).toHaveValue('De la otra cita')
    await router.navigate('/agenda/nueva')
    expect(await screen.findByRole('heading', { level: 1, name: 'Nueva cita' })).toBeInTheDocument()
    expect(screen.getByLabelText('Notas (opcional)')).toHaveValue('')
  })

  it('avisa si el momento elegido ya pasó', async () => {
    seed()
    appointment({ starts_at: inMinutes(20), ends_at: inMinutes(50) })
    const user = userEvent.setup()
    await renderApp('/agenda/cita-1/editar', { branch: BRANCH })
    await user.selectOptions(await screen.findByLabelText('Recordatorio'), '30 minutos antes')
    expect(screen.getByText(/Ese momento ya pasó/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Recordatorio'), '10 minutos antes')
    expect(screen.queryByText(/Ese momento ya pasó/)).not.toBeInTheDocument()
  })

  it('llega a la campana de quien la agendó, y no la de otra persona ni la cancelada', async () => {
    seed()
    appointment({ starts_at: inMinutes(20), ends_at: inMinutes(50), remind_minutes: 30 })
    appointment({ id: 'cita-2', created_by: 'u-doc', starts_at: inMinutes(20), ends_at: inMinutes(50), remind_minutes: 30 })
    appointment({ id: 'cita-3', status: 'cancelada', starts_at: inMinutes(20), ends_at: inMinutes(50), remind_minutes: 30 })
    const user = userEvent.setup()
    await renderApp('/', { branch: BRANCH })
    const panel = await openBell(user)
    const links = (await within(panel).findAllByRole('link')).filter((l) => l.textContent?.includes('Recordatorio de cita'))
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveTextContent('Laura Méndez Prueba')
    expect(links[0]).toHaveTextContent('Dra. Ruiz')
    expect(links[0]!.getAttribute('href')).toContain('cita=cita-1')
  })

  it('desde el aviso, una cita de otra sucursal cambia a su sucursal y se abre', async () => {
    seed()
    fakeDb.branches.push({ id: 'b-norte', tenant_id: TENANT_ID, name: 'Sucursal Norte', address: '', is_active: true, timezone: 'America/Mexico_City', opening_hours: BRANCH.opening_hours })
    appointment({ branch_id: 'b-norte' })
    await renderApp(`/agenda?fecha=${DAY}&cita=cita-1`, { branch: BRANCH })
    expect(await screen.findByRole('heading', { name: 'Laura Méndez Prueba' })).toBeInTheDocument()
  })
})

describe('M8-C · recordatorio en eventos', () => {
  it('se guarda en toda la serie al crearla', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { branch: BRANCH })
    await user.type(await screen.findByLabelText('Título'), 'Junta semanal')
    await user.selectOptions(screen.getByLabelText('Repetir'), 'Cada semana')
    const until = screen.getAllByLabelText('Hasta').find((x) => x.getAttribute('type') === 'date')!
    await user.type(until, '2030-01-21')
    await user.selectOptions(screen.getByLabelText('Recordatorio'), '1 día antes')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events.map((e) => e.remind_minutes)).toEqual([1440, 1440, 1440])
  })

  it('al editar, cambia solo este o toda la serie', async () => {
    seed()
    const series = { series_id: 's-1', repeat: 'weekly', repeat_until: '2030-01-14', remind_minutes: 10 }
    event(series)
    event({ ...series, id: 'ev-2', starts_at: '2030-01-14T18:00:00Z', ends_at: '2030-01-14T19:00:00Z' })
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/evento/ev-1/editar', { branch: BRANCH })
    await user.selectOptions(await screen.findByLabelText('Recordatorio'), 'A la hora del evento')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events.map((e) => e.remind_minutes)).toEqual([0, 10])
    // La agenda terminó de cargar (con el evento abierto) antes de volver a navegar.
    expect(await screen.findByRole('link', { name: 'Editar evento' })).toBeInTheDocument()
    expect(await screen.findByText('A la hora')).toBeInTheDocument()
    await router.navigate('/agenda/evento/ev-1/editar')
    await user.click(await screen.findByLabelText('Toda la serie (los que no han pasado)'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events.map((e) => e.remind_minutes)).toEqual([0, 0])
  })

  it('el evento acepta cualquier minuto', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { branch: BRANCH })
    await user.type(await screen.findByLabelText('Título'), 'Llamada')
    // Sin intervalos: el selector del navegador ofrece todos los minutos.
    expect(screen.getByLabelText('Desde')).not.toHaveAttribute('step')
    // Por omisión avisa a la hora del evento.
    expect(screen.getByLabelText('Recordatorio')).toHaveValue('0')
    await user.clear(screen.getByLabelText('Desde'))
    await user.type(screen.getByLabelText('Desde'), '12:07')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events[0]).toMatchObject({ starts_at: '2030-01-07T18:07:00.000Z', remind_minutes: 0 })
  })

  it('se puede crear sin recordatorio, y editar uno que no tenía no se lo pone', async () => {
    seed()
    event()
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/evento/ev-1/editar', { branch: BRANCH })
    expect(await screen.findByLabelText('Recordatorio')).toHaveValue('')
    await router.navigate(`/agenda/evento/nuevo?fecha=${DAY}&hora=09:00`)
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo evento' })).toBeInTheDocument()
    await user.type(await screen.findByLabelText('Título'), 'Sin aviso')
    await user.selectOptions(screen.getByLabelText('Recordatorio'), 'Sin recordatorio')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events.map((e) => e.remind_minutes ?? null)).toEqual([null, null])
  })

  it('«Todo el día» solo se marca en el recuadro', async () => {
    seed()
    const user = userEvent.setup()
    await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { branch: BRANCH })
    const box = await screen.findByRole('checkbox', { name: 'Todo el día' })
    await user.click(screen.getByText('Todo el día'))
    await user.click(box.parentElement!)
    expect(box).not.toBeChecked()
    await user.click(box)
    expect(box).toBeChecked()
  })

  it('«Todo el día» no lleva y quita el que tenía', async () => {
    seed()
    event({ remind_minutes: 30 })
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/evento/ev-1/editar', { branch: BRANCH })
    await user.click(await screen.findByLabelText('Todo el día'))
    expect(screen.getByLabelText('Recordatorio')).toBeDisabled()
    expect(screen.getByText('Un evento de todo el día no lleva recordatorio.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events[0]).toMatchObject({ all_day: true, remind_minutes: null })
  })

  it('llega a quien se le aparta; mover el evento lo quita', async () => {
    seed()
    event({ starts_at: inMinutes(5), ends_at: inMinutes(35), remind_minutes: 10 })
    event({ id: 'ev-2', title: 'De la doctora', member_id: 'm-doc', starts_at: inMinutes(5), ends_at: inMinutes(35), remind_minutes: 10 })
    const user = userEvent.setup()
    await renderApp('/', { branch: BRANCH })
    const panel = await openBell(user)
    const links = (await within(panel).findAllByRole('link')).filter((l) => l.textContent?.includes('Recordatorio de evento'))
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveTextContent('Junta de prueba')
    await fakeSupabase.rpc('update_event', { p_event: 'ev-1', p_title: 'Junta de prueba', p_starts_at: '2030-01-07T18:00:00Z', p_ends_at: '2030-01-07T19:00:00Z', p_member: ME })
    expect(fakeDb.notifications.filter((n) => n.kind === 'event_reminder')).toHaveLength(0)
  })
})

describe('M8-D · aviso al doctor de una cita nueva', () => {
  const notice = () => fakeDb.notifications.filter((n) => n.kind === 'appointment_new')

  it('le avisa al doctor cuando otra persona le agenda, no a quien agendó', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/nueva?fecha=${DAY}&hora=11:00&doctor=m-doc&sillon=ch-1&paciente=p-1`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(notice()).toEqual([expect.objectContaining({ recipient: 'm-doc', actor: ME, appointment_id: 'cita-1' })])
  })

  it('lo que el doctor se agenda a sí mismo no le avisa', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/nueva?fecha=${DAY}&hora=11:00&doctor=${ME}&sillon=ch-1&paciente=p-1`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.appointments).toHaveLength(1)
    expect(notice()).toEqual([])
  })

  it('en la campana dice quién la agendó y abre la cita', async () => {
    seed()
    appointment({ doctor_id: ME, created_by: 'u-doc' })
    fakeDb.notifications.push({ id: 'n-1', tenant_id: TENANT_ID, recipient: ME, kind: 'appointment_new', appointment_id: 'cita-1', actor: 'm-doc', task_id: null, quote_id: null, ref_date: null, opened_at: null, created_at: new Date().toISOString() })
    const user = userEvent.setup()
    const { router } = await renderApp('/', { branch: BRANCH })
    const bell = await openBell(user)
    await user.click(await within(bell).findByText('Dra. Ruiz te agendó una cita'))
    await waitFor(() => expect(router.state.location.search).toBe(`?fecha=${DAY}&cita=cita-1`))
    await waitFor(() => expect(fakeDb.notifications[0]!.opened_at).not.toBeNull())
  })
})
