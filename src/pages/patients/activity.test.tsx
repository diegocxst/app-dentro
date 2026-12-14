import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { activityText, activityTone, activityWhen, nextActivityLimit, type ActivityItem } from '@/lib/activity'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const calls = (fn: string) => fakeSupabase.rpc.mock.calls.filter(([f]) => f === fn)

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'referido', primary_doctor_id: ME, created_at: '2026-11-01T16:00:00Z', sex: 'femenino' })
  fakeDb.quotes.push({ id: 'q-1', tenant_id: TENANT_ID, folio: 7, patient_id: 'p-1', doctor_id: ME, title: 'Resina', status: 'aceptado', total: 1200, down_payment: 0, installments: 0,
    sent_at: '2026-11-03T16:00:00Z', status_changed_at: '2026-11-05T16:00:00Z', created_at: '2026-11-02T16:00:00Z' })
  fakeDb.payments.push({ id: 'pay-1', tenant_id: TENANT_ID, folio: 3, patient_id: 'p-1', quote_id: 'q-1', amount: 500, method: 'efectivo', paid_at: '2026-11-06T16:00:00Z',
    registered_by: null, voided_at: null, created_at: '2026-11-06T16:00:00Z' })
  fakeDb.appointments.push({ id: 'ap-1', tenant_id: TENANT_ID, patient_id: 'p-1', doctor_id: ME, kind: 'valoracion', status: 'llego', starts_at: '2026-11-04T16:00:00Z',
    ends_at: '2026-11-04T17:00:00Z', created_at: '2026-11-01T17:00:00Z', branch_id: 'b-1', chair_id: null })
}

const item = (kind: ActivityItem['kind'], extra: Partial<ActivityItem> = {}): ActivityItem => ({ kind, at: '2026-12-14T18:12:00Z', ref: 'x', ...extra })

describe('E4-A · reglas de la Actividad', () => {
  it('frases cortas para cada movimiento, sin datos clínicos', () => {
    expect(activityText(item('lead_created', { source: 'perfil' }))).toBe('Llegó como lead desde Perfil público')
    expect(activityText(item('lead_created', { source: 'manual' }))).toBe('Llegó como lead')
    expect(activityText(item('patient_created', { source: 'referido' }))).toBe('Se registró como paciente · Recomendación')
    expect(activityText(item('appointment_llego', { appointment_kind: 'tratamiento', treatment: 'Resina' }))).toBe('Llegó a su tratamiento · Resina')
    expect(activityText(item('appointment_no_asistio', { appointment_kind: 'valoracion' }))).toBe('No asistió a su valoración')
    expect(activityText(item('appointment_created', { appointment_kind: 'revision', starts_at: '2026-12-20T16:00:00Z' }))).toMatch(/^Se agendó su revisión del 20 dic/)
    expect(activityText(item('quote_sent', { folio: 7, total: 38000 }))).toBe('Se le envió el presupuesto P-0007 de $38,000')
    expect(activityText(item('quote_aceptado', { folio: 7, total: 1200 }))).toBe('Aceptó el presupuesto P-0007 de $1,200')
    expect(activityText(item('quote_en_tratamiento', { folio: 7 }))).toBe('Empezó el tratamiento del presupuesto P-0007')
    expect(activityText(item('payment', { amount: 400, method: 'efectivo', folio: 1 }))).toBe('Pagó $400 en efectivo · R-0001')
    expect(activityText(item('payment_voided', { amount: '200', folio: 2 }))).toBe('Se anuló el pago R-0002 de $200')
    expect(activityText(item('document', { document_kind: 'radiografia', name: 'Panorámica' }))).toBe('Se subió radiografía: Panorámica')
    expect(activityText(item('task_done', { title: 'Llamar para agendar' }))).toBe('Tarea hecha: Llamar para agendar')
    expect(activityText(item('evolution_signed'))).toBe('Se firmó una nota de evolución')
  })

  it('colores como la maqueta y lo que no salió bien en rojo', () => {
    expect(activityTone('lead_created')).toBe('turquoise')
    expect(activityTone('appointment_llego')).toBe('info')
    expect(activityTone('appointment_no_asistio')).toBe('error')
    expect(activityTone('quote_sent')).toBe('violet')
    expect(activityTone('quote_perdido')).toBe('error')
    expect(activityTone('payment')).toBe('success')
    expect(activityTone('note')).toBe('neutral')
  })

  it('cuándo y quién: hoy, ayer o la fecha; en citas, el doctor', () => {
    const now = new Date('2026-12-14T20:00:00')
    expect(activityWhen(item('payment', { at: new Date('2026-12-14T19:12:00').toISOString(), by: 'Rita' }), now)).toMatch(/^Hoy, 7:12 p\.\s?m\. · Rita$/)
    expect(activityWhen(item('note', { at: new Date('2026-12-13T10:00:00').toISOString(), by: null }), now)).toMatch(/^Ayer, 10:00 a\.\s?m\.$/)
    expect(activityWhen(item('appointment_llego', { at: new Date('2026-11-01T10:00:00').toISOString(), by: 'Rita', doctor: 'Dra. Ana Soto' }), now)).toMatch(/^1 nov, 10:00 a\.\s?m\. · Dra\. Ana Soto$/)
  })

  it('«Ver más» pide 15 más sin pasar el límite del servidor', () => {
    expect(nextActivityLimit(15)).toBe(30)
    expect(nextActivityLimit(195)).toBe(200)
    expect(nextActivityLimit(200)).toBe(200)
  })
})

describe('E4-A · Actividad en la ficha', () => {
  it('la dueña ve la actividad, lo más reciente primero y con montos', async () => {
    seed()
    await renderApp('/pacientes/p-1')
    const list = await screen.findByRole('list', { name: 'Actividad del paciente' })
    const lines = within(list).getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(lines[0]).toMatch(/^Pagó \$500 en efectivo · R-0003/)
    expect(lines[1]).toMatch(/^Aceptó el presupuesto P-0007 de \$1,200/)
    expect(lines.some((l) => l.startsWith('Llegó a su valoración'))).toBe(true)
    expect(lines.at(-1)).toMatch(/^Se registró como paciente · Recomendación/)
    expect(calls('patient_activity')[0]?.[1]).toEqual({ p_patient: 'p-1', p_limit: 15 })
  })

  it('el pasante no ve presupuestos ni pagos en la actividad', async () => {
    seed()
    await renderApp('/pacientes/p-1', { role: 'doctor_intern' })
    const list = await screen.findByRole('list', { name: 'Actividad del paciente' })
    expect(within(list).getByText(/^Llegó a su valoración/)).toBeInTheDocument()
    expect(within(list).queryByText(/presupuesto|Pagó/)).not.toBeInTheDocument()
  })

  it('«Ver más» trae los siguientes en el servidor y se va al terminar', async () => {
    seed()
    for (let n = 1; n <= 20; n++) {
      fakeDb.patient_notes.push({ id: `n-${n}`, patient_id: 'p-1', body: 'Nota ficticia', author_id: null, author_name: 'Rita', created_at: `2026-12-${String(n).padStart(2, '0')}T16:00:00Z` })
    }
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1')
    const list = await screen.findByRole('list', { name: 'Actividad del paciente' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(15)
    await user.click(screen.getByRole('button', { name: 'Ver más' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Actividad del paciente' })).getAllByRole('listitem')).toHaveLength(27))
    expect(calls('patient_activity').at(-1)?.[1]).toEqual({ p_patient: 'p-1', p_limit: 30 })
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument()
    // La actividad dice que hubo una nota, nunca su texto.
    expect(within(screen.getByRole('list', { name: 'Actividad del paciente' })).queryByText(/Nota ficticia/)).not.toBeInTheDocument()
  })

  it('si falla, se puede reintentar', async () => {
    seed()
    const original = fakeSupabase.rpc.getMockImplementation()
    let fail = true
    fakeSupabase.rpc.mockImplementation(((fn: string, args: Record<string, unknown>) =>
      fn === 'patient_activity' && fail ? Promise.resolve({ data: null, error: { code: 'XX000', message: 'x' } }) : original?.(fn, args)) as never)
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1')
    expect(await screen.findByText(/No pudimos cargar su actividad/)).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('list', { name: 'Actividad del paciente' })).toBeInTheDocument()
    fakeSupabase.rpc.mockImplementation(original as never)
  })

  it('una paciente sin movimientos visibles muestra el estado vacío', async () => {
    fakeDb.patients.push({ id: 'p-2', tenant_id: TENANT_ID, record_number: 2, full_name: 'Sin Fecha Prueba', birth_date: null, phone_e164: null, email: null,
      archived_at: null, tags: [], source: 'manual', primary_doctor_id: null, created_at: null })
    await renderApp('/pacientes/p-2')
    expect(await screen.findByText('Aún no hay actividad.')).toBeInTheDocument()
  })
})
