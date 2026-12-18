import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { quoteTaskTag } from '@/lib/tasks'
import { BRANCH_ID, fakeDb, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// Lunes lejano (siempre en el futuro). CDMX = UTC-6 todo el año.
const DAY = '2030-01-07'
const ME = `m-${TENANT_ID}`
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']], tue: [['09:00', '14:00']] } }

function seedPeople() {
  fakeDb.memberships.push({ id: 'm-doc', tenant_id: TENANT_ID, user_id: 'u-doc', role: 'doctor', status: 'active', display_name: 'Dra. Ruiz', created_at: '2026-11-15T00:00:00Z' })
  fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true, created_at: '2026-11-15T00:00:00Z' })
}
function seedEvent(over: Record<string, unknown> = {}) {
  fakeDb.calendar_events.push({
    id: 'ev-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, member_id: 'm-doc', for_team: false, kind: 'junta', title: 'Junta con proveedor', notes: null,
    all_day: false, starts_at: '2030-01-07T18:00:00Z', ends_at: '2030-01-07T19:00:00Z', series_id: null, repeat: 'none', repeat_until: null,
    created_by: fakeUser().id, created_at: '2026-12-14T00:00:00Z', updated_at: '2026-12-14T00:00:00Z', ...over,
  })
}
function task(over: Record<string, unknown>) {
  fakeDb.tasks.push({
    id: `t-${fakeDb.tasks.length + 1}`, tenant_id: TENANT_ID, title: 'Tarea', note: null, due_date: DAY, due_time: '10:00:00', assigned_to: ME, patient_id: null, lead_id: null,
    quote_id: null, status: 'pendiente', status_note: null, origin: 'manual', seen_at: '2026-11-18T12:00:00Z', done_at: null, done_by: null, created_by: fakeUser().id,
    appointment_id: null, appointment_day: null, created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z', ...over,
  })
}

describe('E4-B1 · etiqueta de tarea en el Kanban', () => {
  const t = (due_date: string, due_time: string | null = null, status: 'pendiente' | 'hecha' | 'anulada' = 'pendiente') => ({ status, due_date, due_time })
  it('vencida gana a hoy; para después o cerradas no llevan etiqueta', () => {
    expect(quoteTaskTag([t('2030-01-07')], '2030-01-07', '10:00')).toEqual({ text: 'Tarea hoy', tone: 'warning' })
    expect(quoteTaskTag([t('2030-01-07'), t('2030-01-06')], '2030-01-07', '10:00')).toEqual({ text: 'Tarea vencida', tone: 'error' })
    // De hoy con una hora que ya pasó: vencida.
    expect(quoteTaskTag([t('2030-01-07', '09:30')], '2030-01-07', '10:00')).toEqual({ text: 'Tarea vencida', tone: 'error' })
    expect(quoteTaskTag([t('2030-01-07', '11:00')], '2030-01-07', '10:00')).toEqual({ text: 'Tarea hoy', tone: 'warning' })
    expect(quoteTaskTag([t('2030-01-08')], '2030-01-07', '10:00')).toBeNull()
    expect(quoteTaskTag([t('2030-01-06', null, 'hecha'), t('2030-01-07', null, 'anulada')], '2030-01-07', '10:00')).toBeNull()
    expect(quoteTaskTag([], '2030-01-07', '10:00')).toBeNull()
  })
})

describe('E4-B1 · pendientes de M8 en la agenda', () => {
  it('«Por unidad»: los eventos con hora van en la franja «Eventos» y se abren', async () => {
    seedPeople()
    seedEvent()
    const user = userEvent.setup()
    await renderApp(`/agenda?fecha=${DAY}&vista=sillon`, { branch: BRANCH })
    const strip = await screen.findByRole('region', { name: 'Eventos' })
    const btn = within(strip).getByRole('button', { name: /Junta con proveedor/ })
    expect(btn).toHaveTextContent('12:00–13:00')
    expect(btn).toHaveTextContent('Dra. Ruiz')
    await user.click(btn)
    const panel = screen.getByRole('complementary', { name: 'Evento seleccionado' })
    expect(within(panel).getByRole('heading', { name: 'Junta con proveedor' })).toBeInTheDocument()
  })

  it('«Por unidad» sin eventos con hora: sin franja', async () => {
    seedPeople()
    await renderApp(`/agenda?fecha=${DAY}&vista=sillon`, { branch: BRANCH })
    expect(await screen.findByRole('button', { name: 'Agendar a las 09:00 en Sillón 1' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Eventos' })).not.toBeInTheDocument()
  })

  it('Mes: cuenta mis tareas con hora de cada día', async () => {
    seedPeople()
    task({ title: 'Pedir insumos' })
    task({ title: 'Llamar al laboratorio', due_time: '12:00:00' })
    task({ title: 'Ajena', assigned_to: 'm-doc', due_date: '2030-01-08' })
    task({ title: 'Martes', due_date: '2030-01-08', status: 'hecha' })
    await renderApp(`/agenda?fecha=${DAY}&vista=mes`, { branch: BRANCH })
    const lunes = await screen.findByRole('button', { name: / 7 de enero:.*2 tareas/ })
    expect(lunes).toHaveTextContent('2 tareas')
    expect(screen.getByRole('button', { name: / 8 de enero:.*1 tarea/ })).toHaveTextContent('1 tarea')
    expect(screen.getByRole('button', { name: / 9 de enero:/ }).getAttribute('aria-label')).not.toContain('tarea')
  })

  it('un evento de otra sucursal (desde la notificación) cambia a su sucursal y lo abre', async () => {
    seedPeople()
    fakeDb.branches.push({ id: 'b-norte', tenant_id: TENANT_ID, name: 'Sucursal Norte', address: '', is_active: true, timezone: 'America/Mexico_City', opening_hours: BRANCH.opening_hours })
    seedEvent({ id: 'ev-norte', branch_id: 'b-norte', title: 'Curso en Norte' })
    // Empieza en la sucursal principal (la que estaba elegida en este equipo).
    window.localStorage.setItem(`dentro.activeBranchId.${TENANT_ID}`, BRANCH_ID)
    await renderApp(`/agenda?fecha=${DAY}&evento=ev-norte`, { branch: BRANCH })
    const panel = await screen.findByRole('complementary', { name: 'Evento seleccionado' })
    expect(within(panel).getByRole('heading', { name: 'Curso en Norte' })).toBeInTheDocument()
    for (const picker of screen.getAllByRole('combobox', { name: 'Sucursal' })) expect(picker).toHaveDisplayValue('Sucursal Norte')
    expect(window.localStorage.getItem(`dentro.activeBranchId.${TENANT_ID}`)).toBe('b-norte')
  })
})
