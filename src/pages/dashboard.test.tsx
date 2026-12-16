import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { actionPhrase, changeNote, initials, moneyShort, percent, PERIODS, previousLabel } from '@/lib/dashboard'
import { GUIDE_TASKS } from '@/lib/onboarding'
import { fakeDb, fakeSupabase, fakeTenant, rpcOverrides, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const allDone = { tasks: Object.fromEntries(GUIDE_TASKS.map((t) => [t.id, true])) }
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const DAY = 86_400_000
const calls = () => fakeSupabase.rpc.mock.calls.filter(([f]) => f === 'owner_dashboard')

function seed() {
  const patient = (id: string, full_name: string) =>
    fakeDb.patients.push({ id, tenant_id: TENANT_ID, record_number: 1, full_name, birth_date: null, phone_e164: null, email: null, archived_at: null, tags: [],
      source: 'referido', primary_doctor_id: ME, created_at: ago(30 * DAY) })
  patient('p-1', 'Laura Méndez')
  patient('p-2', 'Jorge Ramírez')
  const quote = (id: string, folio: number, patient_id: string, title: string, status: string, total: number, sent: number) =>
    fakeDb.quotes.push({ id, tenant_id: TENANT_ID, folio, patient_id, doctor_id: ME, title, status, total, down_payment: 0, installments: 0,
      sent_at: ago(sent), last_followup_at: null, status_changed_at: ago(sent), created_at: ago(sent) })
  quote('q-a', 1, 'p-1', 'Ortodoncia', 'presentado', 1000, 5 * DAY + 3_600_000)
  quote('q-f', 2, 'p-2', 'Implante', 'en_duda', 700, 10 * DAY)
  quote('q-c', 3, 'p-1', 'Resina', 'presentado', 500, 3_600_000)
  quote('q-d', 4, 'p-2', 'Carillas', 'aceptado', 2000, 60_000)
  fakeDb.payments.push({ id: 'pay-1', tenant_id: TENANT_ID, folio: 1, patient_id: 'p-2', quote_id: 'q-d', doctor_id: ME, amount: 800, method: 'efectivo',
    paid_at: ago(60_000), registered_by: null, voided_at: null, created_at: ago(60_000) })
  fakeDb.appointments.push({ id: 'ap-1', tenant_id: TENANT_ID, patient_id: 'p-1', doctor_id: ME, kind: 'valoracion', status: 'no_asistio',
    starts_at: ago(60_000), ends_at: new Date(Date.now() + 3_540_000).toISOString(), created_at: ago(DAY), branch_id: 'b-1', chair_id: null })
}

describe('E5 · reglas del tablero', () => {
  it('los periodos son los mismos que acepta la base', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261215000100_owner_dashboard.sql'), 'utf8')
    const ids = [...(/p_period not in \(([^)]*)\)/.exec(sql)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1])
    expect(ids).toEqual(PERIODS.map((p) => p.value))
  })

  it('compara el cobrado con el periodo anterior', () => {
    const month = { period: 'month' as const, prev_from: '2026-11-01' }
    expect(previousLabel(month)).toBe('noviembre')
    expect(previousLabel({ period: 'week', prev_from: '2026-12-07' })).toBe('la semana pasada')
    expect(previousLabel({ period: 'year', prev_from: '2025-01-01' })).toBe('2025')
    expect(changeNote(month, 1120, 1000)).toEqual({ text: '+12% vs. noviembre', tone: 'success' })
    expect(changeNote(month, 900, 1000)).toEqual({ text: '−10% vs. noviembre', tone: 'error' })
    expect(changeNote(month, 1000, 1000)).toEqual({ text: 'Igual que noviembre', tone: 'neutral' })
    expect(changeNote(month, 500, 0).text).toBe('Sin cobros en noviembre a esta fecha')
    expect(changeNote(month, 0, 0).text).toBe('Sin cobros todavía')
  })

  it('montos cortos, iniciales, porcentajes y la frase de acción', () => {
    expect(moneyShort(950)).toBe('$950')
    expect(moneyShort(312_500)).toBe('$313 k')
    expect(moneyShort(1_020_000)).toBe('$1.02 M')
    expect(moneyShort(2_000_000)).toBe('$2 M')
    expect(initials('Laura Méndez Soto')).toBe('LS')
    expect(initials('Ana')).toBe('A')
    expect(percent(1, 8)).toBe(13)
    expect(percent(3, 0)).toBe(0)
    expect(actionPhrase({ count: 4, amount: 86300, items: [] })).toBe('Tienes 4 presupuestos sin seguimiento, por $86,300. ¿Les escribimos hoy?')
    expect(actionPhrase({ count: 1, amount: null, items: [] })).toBe('Tienes 1 presupuesto sin seguimiento. ¿Les escribimos hoy?')
    expect(actionPhrase({ count: 0, amount: 0, items: [] })).toBe('Todo al día: no tienes presupuestos sin seguimiento.')
  })
})

describe('E5 · «Tu negocio, por dentro» en Inicio', () => {
  it('la dueña ve la frase de acción, los 4 números, el embudo, la lista y lo cobrado por doctor', async () => {
    seed()
    await renderApp('/', { tenant: fakeTenant({ onboarding_state: allDone }) })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    expect(await within(board).findByText('Tienes 2 presupuestos sin seguimiento, por $1,700. ¿Les escribimos hoy?')).toBeInTheDocument()
    expect(calls()).toEqual([['owner_dashboard', { p_tenant: TENANT_ID, p_period: 'month' }]])

    const kpi = (label: string) => within(board).getByRole('link', { name: label }).closest('div')!
    expect(kpi('Cobrado este mes')).toHaveTextContent('$800')
    expect(kpi('Cobrado este mes')).toHaveTextContent(/Sin cobros en .+ a esta fecha/)
    expect(kpi('Presupuestos por cerrar')).toHaveTextContent('$2,200')
    expect(kpi('Presupuestos por cerrar')).toHaveTextContent('3 abiertos')
    expect(kpi('Inasistencias este mes')).toHaveTextContent('1')
    expect(kpi('Inasistencias este mes')).toHaveTextContent('100% de las citas')
    expect(kpi('Saldos por cobrar')).toHaveTextContent('$1,200')
    expect(kpi('Saldos por cobrar')).toHaveTextContent('1 paciente')
    expect(within(board).getByRole('link', { name: 'Saldos por cobrar' })).toHaveAttribute('href', '/cobros?vista=saldos')

    // E5-B: filas de tarjetas compactas que abren el presupuesto.
    const accepted = within(board).getByRole('region', { name: 'Aceptados (1)' })
    expect(within(accepted).getByRole('link', { name: 'P-0004 · Jorge Ramírez · $2,000' })).toHaveAttribute('href', '/presupuestos/q-d')
    const doubt = within(board).getByRole('region', { name: /^En duda \(\d\)$/ })
    expect(within(board).getByRole('region', { name: /^Presentados \(\d\)$/ })).toBeInTheDocument()
    expect(within(doubt).queryByRole('link', { name: 'Ver más' })).not.toBeInTheDocument()
    // La frase de acción va dentro de «Presupuestos sin seguimiento», debajo de las filas.
    const followup = within(board).getByRole('region', { name: 'Presupuestos sin seguimiento' })
    expect(within(followup).getByText(/Tienes 2 presupuestos sin seguimiento/)).toBeInTheDocument()
    expect(accepted.compareDocumentPosition(followup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const pending = within(board).getByRole('list', { name: 'Presupuestos sin seguimiento' })
    const rows = within(pending).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Laura Méndez')
    expect(rows[0]).toHaveTextContent('$1,000')
    expect(rows[0]).toHaveTextContent('5 días')
    expect(rows[1]).toHaveTextContent('Jorge Ramírez')
    expect(rows[1]).toHaveTextContent('10 días')
    expect(within(rows[0]!).getByRole('link', { name: 'Dar seguimiento a P-0001 de Laura Méndez' })).toHaveAttribute('href', '/presupuestos/q-a')

    const doctors = within(board).getByRole('list', { name: 'Cobrado por doctor' })
    expect(doctors).toHaveTextContent('$800')
    expect(within(board).getByRole('link', { name: 'Comisiones' })).toHaveAttribute('href', '/doctores/comisiones')
  })

  it('E5-B: más de 4 en una fila muestra 4 tarjetas y «Ver más»', async () => {
    seed()
    for (let i = 0; i < 5; i++)
      fakeDb.quotes.push({ id: `q-x${i}`, tenant_id: TENANT_ID, folio: 10 + i, patient_id: 'p-1', doctor_id: ME, title: `Extra ${i}`, status: 'presentado', total: 100, down_payment: 0, installments: 0,
        sent_at: ago(60_000), last_followup_at: null, status_changed_at: ago(60_000), created_at: ago(60_000) })
    await renderApp('/', { tenant: fakeTenant({ onboarding_state: allDone }) })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    const row = await within(board).findByRole('region', { name: /^Presentados \(\d+\)$/ })
    expect(within(row).getAllByRole('link', { name: /^P-\d{4} · / })).toHaveLength(4)
    expect(within(row).getByRole('link', { name: 'Ver más' })).toHaveAttribute('href', '/presupuestos')
  })

  it('cambia de periodo y pide al servidor la semana o el año', async () => {
    const user = userEvent.setup()
    seed()
    await renderApp('/', { tenant: fakeTenant({ onboarding_state: allDone }) })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    await within(board).findByText(/presupuestos sin seguimiento/)
    expect(within(board).getByRole('button', { name: 'Mes' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(board).getByRole('button', { name: 'Semana' }))
    expect(await within(board).findByRole('link', { name: 'Cobrado esta semana' })).toBeInTheDocument()
    expect(within(board).getByRole('button', { name: 'Semana' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(board).getByRole('button', { name: 'Año' }))
    expect(await within(board).findByRole('link', { name: 'Inasistencias este año' })).toBeInTheDocument()
    expect(calls().map(([, a]) => (a as { p_period: string }).p_period)).toEqual(['month', 'week', 'year'])
  })

  it('con la guía pendiente, el tablero va entre los avisos y «¿Tienes dudas?»', async () => {
    await renderApp('/', { userMeta: { tour_seen_at: '2026-11-16T00:00:00Z' } })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    expect(await within(board).findByText('Todo al día: no tienes presupuestos sin seguimiento.')).toBeInTheDocument()
    expect(within(board).getByRole('link', { name: 'Cobrado este mes' }).closest('div')).toHaveTextContent('Sin cobros todavía')
    expect(within(board).getByText(/3 días sin seguimiento/)).toBeInTheDocument()
  })

  it('recepción ve inasistencias y la lista sin seguimiento, sin ningún monto', async () => {
    seed()
    await renderApp('/', { role: 'reception' })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    expect(await within(board).findByText('Tienes 2 presupuestos sin seguimiento. ¿Les escribimos hoy?')).toBeInTheDocument()
    expect(within(board).getByRole('link', { name: 'Inasistencias este mes' })).toBeInTheDocument()
    expect(within(board).queryByRole('link', { name: 'Cobrado este mes' })).not.toBeInTheDocument()
    expect(within(board).queryByRole('link', { name: 'Saldos por cobrar' })).not.toBeInTheDocument()
    expect(within(board).queryByRole('region', { name: /^Aceptados/ })).not.toBeInTheDocument()
    expect(within(board).queryByRole('list', { name: 'Cobrado por doctor' })).not.toBeInTheDocument()
    const pending = within(board).getByRole('list', { name: 'Presupuestos sin seguimiento' })
    expect(pending).toHaveTextContent('Laura Méndez')
    expect(board.textContent).not.toMatch(/\$/)
  })

  it('los doctores siguen con su resumen y no piden el tablero', async () => {
    await renderApp('/', { role: 'doctor' })
    expect(await screen.findByRole('region', { name: 'Mi resumen' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Tu negocio, por dentro' })).not.toBeInTheDocument()
    expect(calls()).toHaveLength(0)
  })

  it('si falla, avisa y deja reintentar', async () => {
    const user = userEvent.setup()
    rpcOverrides.owner_dashboard = () => Promise.resolve({ data: null, error: { code: '500', message: 'caída' } })
    await renderApp('/', { tenant: fakeTenant({ onboarding_state: allDone }) })
    const board = await screen.findByRole('region', { name: 'Tu negocio, por dentro' })
    expect(await within(board).findByText('No pudimos cargar tu negocio')).toBeInTheDocument()
    delete rpcOverrides.owner_dashboard
    await user.click(within(board).getByRole('button', { name: 'Volver a intentar' }))
    await waitFor(() => expect(within(board).getByText(/Todo al día/)).toBeInTheDocument())
  })

  it('«Saldos por cobrar» abre Cobros en la pestaña Saldos', async () => {
    seed()
    await renderApp('/cobros?vista=saldos', { tenant: fakeTenant({ onboarding_state: allDone }) })
    expect(within(await screen.findByRole('list', { name: 'Pacientes con saldo' })).getByText('$1,200')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Saldos/ })).toHaveAttribute('aria-selected', 'true')
  })
})
