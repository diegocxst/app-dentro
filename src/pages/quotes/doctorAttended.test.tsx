import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const OWNER = `m-${TENANT_ID}`

function seed(primary: string | null) {
  fakeDb.memberships.push(
    { id: 'm-d1', tenant_id: TENANT_ID, user_id: 'u-d1', role: 'doctor', status: 'active', display_name: '', created_at: '2026-11-15T00:00:00Z' },
    { id: 'm-d2', tenant_id: TENANT_ID, user_id: 'u-d2', role: 'doctor_collab', status: 'active', display_name: '', created_at: '2026-11-15T00:00:00Z' },
    { id: 'm-rec', tenant_id: TENANT_ID, user_id: 'u-rec', role: 'reception', status: 'active', display_name: '', created_at: '2026-11-15T00:00:00Z' },
  )
  fakeDb.profiles.push(
    { id: 'u-d1', full_name: 'Dra. Karla Vega Prueba', phone_e164: null, avatar_path: null, title: '' },
    { id: 'u-d2', full_name: 'Dr. Omar Ortodoncia Prueba', phone_e164: null, avatar_path: null, title: '' },
    { id: 'u-rec', full_name: 'Rosa Recepción Prueba', phone_e164: null, avatar_path: null, title: '' },
  )
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', phone_e164: null, email: null, archived_at: null, tags: [], source: 'manual', primary_doctor_id: primary, created_at: '2026-11-01T00:00:00Z' })
  fakeDb.treatments.push({ id: 't-1', tenant_id: TENANT_ID, category: 'preventiva', name: 'Limpieza dental', price_mxn: 850, duration_minutes: 45, is_active: true })
}

async function addTreatment(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: /Limpieza dental/ })
  await user.selectOptions(screen.getByLabelText('Agregar del catálogo'), 't-1')
}

describe('M4-D · doctor del presupuesto', () => {
  it('recepción: sale a nombre del doctor tratante y no lo puede cambiar; elige quién atendió', async () => {
    seed('m-d1')
    const user = userEvent.setup()
    await renderApp('/presupuestos/nuevo?paciente=p-1', { role: 'reception' })
    const doctor = await screen.findByLabelText('Doctor')
    await waitFor(() => expect(doctor).toHaveValue('m-d1'))
    expect(doctor).toBeDisabled()
    expect(screen.getByText('Es el doctor tratante del paciente. Solo la gerencia lo puede cambiar.')).toBeInTheDocument()
    const attended = screen.getByLabelText('Atendió')
    await waitFor(() => expect(attended).toHaveValue(`m-${TENANT_ID}`))
    await user.selectOptions(attended, 'm-d2')
    await addTreatment(user)
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_quote', expect.objectContaining({ p_doctor: 'm-d1', p_attended_by: 'm-d2' }))
    expect(fakeDb.quotes[0]).toMatchObject({ doctor_id: 'm-d1', attended_by: 'm-d2' })
  })

  it('la gerencia puede poner a otro doctor (un especialista) y se le avisa', async () => {
    seed('m-d1')
    const user = userEvent.setup()
    await renderApp('/presupuestos/nuevo?paciente=p-1')
    const doctor = await screen.findByLabelText('Doctor')
    await waitFor(() => expect(doctor).toHaveValue('m-d1'))
    expect(doctor).toBeEnabled()
    await user.selectOptions(doctor, 'm-d2')
    expect(screen.getByText('El doctor tratante es Dra. Karla Vega Prueba. El cambio queda registrado.')).toBeInTheDocument()
    await addTreatment(user)
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_quote', expect.objectContaining({ p_doctor: 'm-d2', p_attended_by: OWNER }))
    expect(fakeDb.patients[0]!.primary_doctor_id).toBe('m-d1')
  })

  it('paciente sin tratante: el doctor elegido queda como su tratante', async () => {
    seed(null)
    const user = userEvent.setup()
    await renderApp('/presupuestos/nuevo?paciente=p-1', { role: 'reception' })
    const doctor = await screen.findByLabelText('Doctor')
    expect(await screen.findByText('El paciente aún no tiene doctor tratante: el que elijas quedará como su tratante.')).toBeInTheDocument()
    await user.selectOptions(doctor, 'm-d2')
    await addTreatment(user)
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))
    await waitFor(() => expect(fakeDb.patients[0]!.primary_doctor_id).toBe('m-d2'))
  })

  it('la lista dice quién atendió si no es el doctor', async () => {
    seed('m-d1')
    fakeDb.quotes.push({
      id: 'q-1', tenant_id: TENANT_ID, folio: 3, patient_id: 'p-1', doctor_id: 'm-d1', attended_by: 'm-rec', title: 'Limpieza', status: 'presentado', total: 850,
      down_payment: 0, installments: 0, valid_until: '2026-12-18', notes: null, lost_reason: null, sent_at: null, last_followup_at: null,
      status_changed_at: '2026-11-18T12:00:00Z', created_by: null, created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z',
    })
    const user = userEvent.setup()
    await renderApp('/presupuestos')
    await user.click(await screen.findByRole('button', { name: 'Lista' }))
    expect((await screen.findAllByText(/Atendió Rosa Recepción Prueba/)).length).toBeGreaterThan(0)
  })
})
