import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { appointmentLabel, appointmentPath } from '@/lib/tasks'
import { BRANCH_ID, fakeDb, fakeSupabase, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// Lunes lejano (siempre en el futuro). CDMX = UTC-6 todo el año.
const DAY = '2030-01-07'
const ME = `m-${TENANT_ID}`
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']], tue: [['09:00', '14:00']] } }

function seedPeople() {
  fakeDb.memberships.push({ id: 'm-doc', tenant_id: TENANT_ID, user_id: 'u-doc', role: 'doctor', status: 'active', display_name: 'Dra. Ruiz', created_at: '2026-11-15T00:00:00Z' })
  fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true, created_at: '2026-11-15T00:00:00Z' })
  fakeDb.patients.push({
    id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', birth_date: null, phone_e164: '+525512345678', email: null,
    source: 'manual', primary_doctor_id: 'm-doc', tags: [], archived_at: null, created_at: '2026-11-16T10:00:00Z',
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-16T10:00:00Z' },
  })
}

function task(over: Record<string, unknown>) {
  const row = {
    id: `t-${fakeDb.tasks.length + 1}`, tenant_id: TENANT_ID, title: 'Tarea', note: null, due_date: DAY, due_time: null, assigned_to: ME, patient_id: null, lead_id: null,
    quote_id: null, status: 'pendiente', status_note: null, origin: 'manual', seen_at: '2026-11-18T12:00:00Z', done_at: null, done_by: null, created_by: fakeUser().id,
    appointment_id: null, appointment_day: null, created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z', ...over,
  }
  fakeDb.tasks.push(row)
  return row
}

function appointment(over: Record<string, unknown> = {}) {
  const row = {
    id: 'cita-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: 'ch-1', doctor_id: 'm-doc', patient_id: 'p-1', lead_id: null, treatment_id: null,
    kind: 'tratamiento', status: 'programada', starts_at: '2030-01-07T16:30:00Z', ends_at: '2030-01-07T17:00:00Z', notes: null, cancel_reason: null,
    created_by: 'u-1', created_at: '2026-11-16T12:00:00Z', updated_at: '2026-11-16T12:00:00Z', ...over,
  }
  fakeDb.appointments.push(row)
  return row
}

describe('reglas de «Confirmar cita»', () => {
  it('describe la cita y lleva a la agenda en su día', () => {
    const t = { appointment_id: 'cita-1', appointment_date: '2030-01-08', appointment_time: '10:30', appointment_doctor: 'Dra. Ruiz' }
    expect(appointmentLabel(t, '2030-01-07')).toBe('Cita: Mañana · 10:30 con Dra. Ruiz')
    expect(appointmentLabel({ ...t, appointment_doctor: ' ' }, '2030-01-01')).toBe('Cita: 8 ene · 10:30')
    expect(appointmentLabel({ ...t, appointment_date: null }, '2030-01-07')).toBeNull()
    expect(appointmentPath(t)).toBe('/agenda?fecha=2030-01-08&cita=cita-1')
    expect(appointmentPath({ appointment_id: null, appointment_date: null })).toBeNull()
  })
})

describe('M8-B2 · tareas con hora en la agenda', () => {
  it('recepción ve sus tareas en «Mis tareas» y las marca hechas; nunca las ajenas', async () => {
    seedPeople()
    task({ id: 't-mia', title: 'Pedir insumos', due_time: '10:00:00' })
    task({ id: 't-sin-hora', title: 'Sin hora', due_time: null })
    task({ id: 't-ajena', title: 'Tarea ajena', due_time: '11:00:00', assigned_to: 'm-doc' })
    task({ id: 't-otro-dia', title: 'Otro día', due_time: '10:00:00', due_date: '2030-01-08' })
    const user = userEvent.setup()
    await renderApp(`/agenda?fecha=${DAY}`, { role: 'reception', branch: BRANCH })
    const strip = await screen.findByRole('region', { name: 'Mis tareas' })
    expect(within(strip).getByRole('link', { name: 'Pedir insumos' })).toHaveAttribute('href', '/seguimientos/t-mia')
    expect(within(strip).getByText('10:00')).toBeInTheDocument()
    expect(screen.queryByText('Tarea ajena')).not.toBeInTheDocument()
    expect(screen.queryByText('Sin hora')).not.toBeInTheDocument()
    expect(screen.queryByText('Otro día')).not.toBeInTheDocument()
    // Sin columna propia: no va en la cuadrícula.
    expect(screen.queryByRole('group', { name: /Pedir insumos · Tarea/ })).not.toBeInTheDocument()

    await user.click(within(strip).getByRole('checkbox', { name: 'Marcar como hecha: Pedir insumos' }))
    expect(await within(strip).findByRole('checkbox', { name: 'Reabrir: Pedir insumos' })).toBeChecked()
    expect(fakeDb.tasks.find((t) => t.id === 't-mia')?.status).toBe('hecha')
  })

  it('el doctor ve su tarea en su columna, a su hora', async () => {
    seedPeople()
    task({ id: 't-doc', title: 'Llamar al laboratorio', due_time: '12:30:00' })
    await renderApp(`/agenda?fecha=${DAY}`, { role: 'doctor', branch: BRANCH })
    const block = await screen.findByRole('group', { name: '12:30 Llamar al laboratorio · Tarea' })
    expect(within(block).getByRole('checkbox', { name: 'Marcar como hecha: Llamar al laboratorio' })).not.toBeChecked()
    expect(within(block).getByRole('link', { name: 'Llamar al laboratorio' })).toHaveAttribute('href', '/seguimientos/t-doc')
  })

  it('en la semana, la tarea va en la columna de su día', async () => {
    seedPeople()
    task({ id: 't-mar', title: 'Revisar pedido', due_time: '09:30:00', due_date: '2030-01-08' })
    await renderApp(`/agenda?fecha=${DAY}&vista=semana`, { role: 'reception', branch: BRANCH })
    expect(await screen.findByRole('group', { name: '09:30 Revisar pedido · Tarea' })).toBeInTheDocument()
  })

  it('el rango que pide la agenda respeta el límite del servidor', async () => {
    seedPeople()
    await renderApp(`/agenda?fecha=${DAY}`, { role: 'reception', branch: BRANCH })
    await screen.findByRole('heading', { name: /Lun/ })
    const r = await fakeSupabase.rpc('list_agenda_tasks', { p_tenant: TENANT_ID, p_from: '2030-01-01', p_to: '2030-03-15' })
    expect(r.error?.code).toBe('22023')
  })
})

describe('M8-B2 · «Confirmar cita»', () => {
  it('en Seguimientos muestra la cita y al confirmarla la tarea queda hecha', async () => {
    seedPeople()
    appointment()
    task({ id: 't-conf', title: 'Confirmar cita', origin: 'auto', created_by: null, patient_id: 'p-1', due_date: '2030-01-06', appointment_id: 'cita-1', appointment_day: DAY })
    const user = userEvent.setup()
    const { router } = await renderApp('/seguimientos', { role: 'reception', branch: BRANCH })
    const link = await screen.findByRole('link', { name: 'Cita: 7 ene · 10:30 con Dra. Ruiz' })
    expect(link).toHaveAttribute('href', `/agenda?fecha=${DAY}&cita=cita-1`)

    await router.navigate(`/agenda?fecha=${DAY}&cita=cita-1`)
    const panel = await screen.findByRole('complementary', { name: 'Cita seleccionada' })
    await user.click(await within(panel).findByRole('button', { name: 'Marcar confirmada' }))
    await waitFor(() => expect(fakeDb.tasks.find((t) => t.id === 't-conf')?.status).toBe('hecha'))
  })

  it('cancelar la cita anula la tarea con motivo', async () => {
    seedPeople()
    appointment()
    task({ id: 't-conf', title: 'Confirmar cita', origin: 'auto', created_by: null, patient_id: 'p-1', appointment_id: 'cita-1', appointment_day: DAY })
    await fakeSupabase.rpc('set_appointment_status', { p_appointment: 'cita-1', p_status: 'cancelada', p_reason: 'Avisó' })
    expect(fakeDb.tasks.find((t) => t.id === 't-conf')).toMatchObject({ status: 'anulada', status_note: 'La cita se canceló' })
  })
})
