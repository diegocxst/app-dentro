import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { describe as describeNotice } from '@/lib/notifications'
import { coversDay, eventDays, eventTimes, eventTitle, eventWhen, type EventForm } from '@/lib/events'
import { BRANCH_ID, fakeDb, fakeSupabase, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// Lunes lejano (siempre en el futuro). CDMX = UTC-6 todo el año.
const DAY = '2030-01-07'
const ME = `m-${TENANT_ID}`
const TZ = 'America/Mexico_City'
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']], tue: [['09:00', '14:00']] } }

const FORM: EventForm = { title: 'Junta', kind: 'junta', allDay: false, date: DAY, endDate: DAY, from: '13:00', to: '14:00', repeat: 'none', until: '', notes: '' }

function seedPeople() {
  fakeDb.memberships.push({ id: 'm-doc', tenant_id: TENANT_ID, user_id: 'u-doc', role: 'doctor', status: 'active', display_name: 'Dra. Ruiz', created_at: '2026-11-15T00:00:00Z' })
  fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true, created_at: '2026-11-15T00:00:00Z' })
  fakeDb.patients.push({
    id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', birth_date: null, phone_e164: '+525512345678', email: null,
    source: 'manual', primary_doctor_id: null, tags: [], archived_at: null, created_at: '2026-11-16T10:00:00Z',
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-16T10:00:00Z' },
  })
}
function seedEvent(over: Record<string, unknown> = {}) {
  fakeDb.calendar_events.push({
    id: 'ev-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, member_id: 'm-doc', for_team: false, kind: 'personal', title: 'Dentista de mi hijo', notes: 'Nota privada',
    all_day: false, starts_at: '2030-01-07T18:00:00Z', ends_at: '2030-01-07T19:00:00Z', series_id: null, repeat: 'none', repeat_until: null,
    created_by: 'u-doc', created_at: '2026-12-14T00:00:00Z', updated_at: '2026-12-14T00:00:00Z', ...over,
  })
}

describe('reglas de los eventos', () => {
  it('calcula los instantes en la zona de la sucursal y valida', () => {
    expect(eventTimes(FORM, TZ)).toEqual({ startsAt: '2030-01-07T19:00:00.000Z', endsAt: '2030-01-07T20:00:00.000Z' })
    expect(eventTimes({ ...FORM, allDay: true, endDate: '2030-01-09' }, TZ)).toEqual({ startsAt: '2030-01-07T06:00:00.000Z', endsAt: '2030-01-10T06:00:00.000Z' })
    expect(eventTimes({ ...FORM, title: '  ' }, TZ)).toEqual({ error: 'Escribe el título del evento.' })
    expect(eventTimes({ ...FORM, to: '12:00' }, TZ)).toEqual({ error: 'La hora de fin debe ser después de la de inicio.' })
    expect(eventTimes({ ...FORM, repeat: 'weekly' }, TZ)).toEqual({ error: 'Elige hasta cuándo se repite.' })
    expect(eventTimes({ ...FORM, repeat: 'weekly', until: '2031-01-08' }, TZ)).toEqual({ error: 'La repetición termina como máximo en un año.' })
    expect(eventTimes({ ...FORM, allDay: true, endDate: '2030-02-07' }, TZ)).toEqual({ error: 'Un evento de todo el día dura máximo 31 días.' })
    expect(eventTimes({ ...FORM, allDay: true, endDate: '2030-01-08', repeat: 'weekly', until: '2030-02-01' }, TZ)).toEqual({ error: 'Un evento de varios días no se repite.' })
  })

  it('días que cubre, cuándo y «Ocupado» sin detalle', () => {
    const allDay = { all_day: true, starts_at: '2030-01-07T06:00:00Z', ends_at: '2030-01-10T06:00:00Z' }
    expect(eventDays(allDay, TZ)).toEqual({ first: '2030-01-07', last: '2030-01-09' })
    expect(coversDay(allDay, '2030-01-09', TZ)).toBe(true)
    expect(coversDay(allDay, '2030-01-10', TZ)).toBe(false)
    expect(eventWhen(allDay, TZ)).toBe('Todo el día · 7 ene – 9 ene')
    expect(eventWhen({ all_day: false, starts_at: '2030-01-07T18:00:00Z', ends_at: '2030-01-07T19:00:00Z' }, TZ)).toBe('12:00–13:00')
    expect(eventTitle({ can_see: false, title: null })).toBe('Ocupado')
    expect(eventTitle({ can_see: true, title: 'Curso' })).toBe('Curso')
  })

  it('la notificación de evento lleva a la agenda en su día', () => {
    const n = {
      id: 'n', kind: 'event' as const, created_at: '2030-01-01T10:00:00Z', opened_at: null, actor: 'm-r', actor_name: 'Rosa', task_id: null, task_title: null, task_status: null,
      due_date: null, due_time: null, quote_id: null, quote_folio: null, patient_id: null, patient_name: null, lead_id: null, lead_name: null,
      event_id: 'ev-9', event_title: 'Curso de endodoncia', event_starts_at: '2030-01-07T16:00:00Z', event_all_day: false, event_for_team: false, event_repeat: 'none',
    }
    expect(describeNotice(n, '2030-01-01')).toEqual({ label: 'Rosa te apartó un horario', title: 'Curso de endodoncia', detail: 'Lun 7 de ene · 10:00', href: '/agenda?fecha=2030-01-07&evento=ev-9' })
    expect(describeNotice({ ...n, event_for_team: true, event_all_day: true }, '2030-01-01').label).toBe('Evento para todo el equipo')
  })
})

describe('M8-B1 · eventos en la agenda', () => {
  it('quien no ve el detalle ve el bloque como «Ocupado»', async () => {
    seedPeople()
    seedEvent({ created_by: 'u-otra', member_id: 'm-doc' })
    const user = userEvent.setup()
    // Recepción: ve el bloque en la columna del doctor, sin título ni nota.
    await renderApp(`/agenda?fecha=${DAY}`, { role: 'reception', branch: BRANCH })
    const block = await screen.findByRole('button', { name: '12:00 Ocupado · Evento' })
    expect(screen.queryByText('Dentista de mi hijo')).not.toBeInTheDocument()
    await user.click(block)
    const panel = screen.getByRole('complementary', { name: 'Evento seleccionado' })
    expect(within(panel).getByRole('heading', { name: 'Ocupado' })).toBeInTheDocument()
    expect(within(panel).queryByText('Nota privada')).not.toBeInTheDocument()
    expect(within(panel).queryByRole('link', { name: 'Editar evento' })).not.toBeInTheDocument()
  })

  it('la dueña ve el detalle, lo edita y lo quita', async () => {
    seedPeople()
    seedEvent()
    const user = userEvent.setup()
    await renderApp(`/agenda?fecha=${DAY}&evento=ev-1`, { branch: BRANCH })
    const panel = await screen.findByRole('complementary', { name: 'Evento seleccionado' })
    expect(within(panel).getByRole('heading', { name: 'Dentista de mi hijo' })).toBeInTheDocument()
    expect(within(panel).getByText('Nota privada')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Editar evento' })).toHaveAttribute('href', '/agenda/evento/ev-1/editar')
    await user.click(within(panel).getByRole('button', { name: 'Quitar evento' }))
    await user.click(within(panel).getByRole('button', { name: 'Sí, quitar' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('delete_event', { p_event: 'ev-1', p_scope: 'one' })
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Evento seleccionado' })).not.toBeInTheDocument())
    expect(fakeDb.calendar_events).toHaveLength(0)
  })

  it('recepción aparta a un doctor y le llega el aviso', async () => {
    seedPeople()
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { role: 'reception', branch: BRANCH })
    await user.type(await screen.findByLabelText('Título'), 'Curso de endodoncia')
    await user.selectOptions(screen.getByLabelText('Tipo'), 'curso')
    await screen.findByRole('option', { name: 'Dra. Ruiz' })
    await user.selectOptions(screen.getByLabelText('Para quién'), 'm-doc')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda'))
    expect(fakeDb.calendar_events).toHaveLength(1)
    expect(fakeDb.calendar_events[0]).toMatchObject({ member_id: 'm-doc', kind: 'curso', title: 'Curso de endodoncia', starts_at: '2030-01-07T19:00:00.000Z', created_by: fakeUser().id })
    expect(fakeDb.notifications).toEqual([expect.objectContaining({ recipient: 'm-doc', kind: 'event', event_id: fakeDb.calendar_events[0]!.id })])
    expect(router.state.location.search).toContain('evento=')
    expect(await screen.findByRole('complementary', { name: 'Evento seleccionado' })).toBeInTheDocument()
  })

  it('evento encima de citas: avisa con la lista y deja guardarlo', async () => {
    seedPeople()
    fakeDb.appointments.push({
      id: 'cita-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: 'ch-1', doctor_id: ME, patient_id: 'p-1', treatment_id: null,
      kind: 'tratamiento', status: 'programada', starts_at: '2030-01-07T19:00:00Z', ends_at: '2030-01-07T20:00:00Z', notes: null, cancel_reason: null,
    })
    const user = userEvent.setup()
    await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { branch: BRANCH })
    await user.type(await screen.findByLabelText('Título'), 'Comida')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    expect(await screen.findByText('Tienes 1 cita a esa hora')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /13:00 · Laura Méndez Prueba/ })).toHaveAttribute('href', '/agenda?fecha=2030-01-07&cita=cita-1')
    expect(fakeDb.calendar_events).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Guardar de todos modos' }))
    await waitFor(() => expect(fakeDb.calendar_events).toHaveLength(1))
    expect(fakeDb.appointments[0]).toMatchObject({ starts_at: '2030-01-07T19:00:00Z', status: 'programada' })
  })

  it('repetir cada semana crea eventos sueltos de una serie', async () => {
    seedPeople()
    const user = userEvent.setup()
    await renderApp(`/agenda/evento/nuevo?fecha=${DAY}&hora=09:00`, { branch: BRANCH })
    await user.type(await screen.findByLabelText('Título'), 'Gimnasio')
    await user.selectOptions(screen.getByLabelText('Repetir'), 'weekly')
    const until = screen.getByLabelText('Hasta', { selector: 'input[type="date"]' })
    await user.type(until, '2030-01-28')
    await user.click(screen.getByRole('button', { name: 'Guardar evento' }))
    await waitFor(() => expect(fakeDb.calendar_events).toHaveLength(4))
    expect(new Set(fakeDb.calendar_events.map((e) => e.series_id)).size).toBe(1)
    expect(fakeDb.calendar_events.map((e) => e.starts_at)).toEqual(['2030-01-07T15:00:00.000Z', '2030-01-14T15:00:00.000Z', '2030-01-21T15:00:00.000Z', '2030-01-28T15:00:00.000Z'])
  })

  it('un doctor no elige para quién: aparta su horario', async () => {
    seedPeople()
    await renderApp(`/agenda/evento/nuevo?fecha=${DAY}`, { role: 'doctor', branch: BRANCH })
    expect(await screen.findByText('Aparta tu horario.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Para quién')).not.toBeInTheDocument()
  })

  it('cita encima de un evento: avisa, ofrece editarlo y deja agendar', async () => {
    seedPeople()
    seedEvent({ member_id: ME, created_by: fakeUser().id, starts_at: '2030-01-07T16:00:00Z', ends_at: '2030-01-07T17:00:00Z', title: 'Junta con el laboratorio' })
    const user = userEvent.setup()
    await renderApp(`/agenda/nueva?fecha=${DAY}&hora=10:00&paciente=p-1&doctor=${ME}`, { branch: BRANCH })
    await screen.findByText('Laura Méndez Prueba')
    await screen.findByRole('option', { name: 'Sillón 1' })
    await user.selectOptions(screen.getByLabelText('Unidad dental'), 'ch-1')
    await user.click(screen.getByRole('button', { name: 'Agendar cita' }))
    expect(await screen.findByText('Tiene un evento a esa hora')).toBeInTheDocument()
    expect(screen.getByText('Junta con el laboratorio')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar ese evento' })).toHaveAttribute('href', '/agenda/evento/ev-1/editar')
    expect(fakeDb.appointments).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Agendar de todos modos' }))
    await waitFor(() => expect(fakeDb.appointments).toHaveLength(1))
  })

  it('todo el día: franja bajo el nombre (Día), bajo la fecha (Semana) y en el Mes', async () => {
    seedPeople()
    // Dra. Ruiz, del lunes 7 al martes 8, creado por la dueña (ve el detalle).
    seedEvent({ all_day: true, starts_at: '2030-01-07T06:00:00Z', ends_at: '2030-01-09T06:00:00Z', title: 'Congreso', created_by: fakeUser().id })
    const user = userEvent.setup()
    const { router } = await renderApp(`/agenda?fecha=${DAY}`, { branch: BRANCH })
    // Día: franja en la columna de la doctora, con el título.
    const strip = await screen.findByRole('button', { name: 'Todo el día: Congreso · Dra. Ruiz' })
    expect(strip).toHaveTextContent('Todo el día · Congreso')
    expect(strip.className).toContain('bg-turquoise-soft')
    // Semana: franja bajo cada fecha con «Evento» y la persona.
    await router.navigate(`/agenda?fecha=${DAY}&vista=semana`)
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Todo el día: Congreso · Dra. Ruiz' }).filter((b) => b.textContent === 'Evento · Dra. Ruiz')).toHaveLength(2))
    // Mes: la franja va debajo de la fecha y se anuncia en el día.
    await router.navigate(`/agenda?fecha=${DAY}&vista=mes`)
    expect(await screen.findByRole('button', { name: / 7 de enero.*Evento de todo el día · Dra\. Ruiz/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: / 9 de enero:/ }).textContent).not.toContain('Evento')
    await user.click(screen.getByRole('button', { name: / 8 de enero:/ }))
    expect(router.state.location.search).toContain('fecha=2030-01-08')
  })

  it('editar una serie: elige solo este o toda la serie', async () => {
    seedPeople()
    const base = { member_id: ME, created_by: fakeUser().id, kind: 'comida', title: 'Comida', series_id: 's-1', repeat: 'weekly', repeat_until: '2030-01-14' }
    seedEvent({ ...base, id: 'ev-1', starts_at: '2030-01-07T20:00:00Z', ends_at: '2030-01-07T21:00:00Z' })
    seedEvent({ ...base, id: 'ev-2', starts_at: '2030-01-14T20:00:00Z', ends_at: '2030-01-14T21:00:00Z' })
    const user = userEvent.setup()
    await renderApp('/agenda/evento/ev-1/editar', { branch: BRANCH })
    const from = await screen.findByLabelText('Desde')
    expect(from).toHaveValue('14:00')
    await user.click(screen.getByRole('radio', { name: 'Toda la serie (los que no han pasado)' }))
    await user.clear(from)
    await user.type(from, '15:00')
    const to = screen.getByLabelText('Hasta')
    await user.clear(to)
    await user.type(to, '16:00')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('update_event', expect.objectContaining({ p_event: 'ev-1', p_scope: 'series' })))
    await waitFor(() => expect(fakeDb.calendar_events.map((e) => e.starts_at)).toEqual(['2030-01-07T21:00:00.000Z', '2030-01-14T21:00:00.000Z']))
  })
})
