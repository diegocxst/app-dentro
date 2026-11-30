import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { summarizeHistory } from '@/lib/clinicalHistory'
import { BRANCH_ID, fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const DAY = '2030-01-07'
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']] } }
const ALLERGY = { motivo: { texto: 'Dolor' }, farmacos: { anticoagulantes: false, anestesia: { si: false }, alergias: [{ a_que: 'Penicilina' }] } }

function patient(id: string, name: string) {
  fakeDb.patients.push({ id, tenant_id: TENANT_ID, record_number: 1, full_name: name, birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
}
function version(patientId: string, n: number, content: Record<string, unknown>, validated = false) {
  fakeDb.clinical_history_versions.push({ id: `v-${patientId}-${n}`, tenant_id: TENANT_ID, patient_id: patientId, version: n, content, captured_member: ME,
    validated_member: validated ? ME : null, created_at: `2026-11-2${n}T12:00:00Z`, validated_at: validated ? `2026-11-2${n}T12:00:00Z` : null })
}

describe('HC-A2 · resumen legible', () => {
  it('solo lo que tiene respuesta, por sección', () => {
    expect(summarizeHistory({
      motivo: { texto: 'Dolor en muela', dolor: true },
      farmacos: { anticoagulantes: false, alergias: [{ a_que: 'Penicilina', reaccion: 'ronchas' }] },
      aparatos: { cardiovascular: { estado: 'con', nota: 'soplo' }, piel: { estado: 'sin' } },
    })).toEqual([
      { title: 'Motivo de consulta', lines: ['Dolor en muela', 'Dolor: Sí'] },
      { title: 'Farmacológicos y alergias', lines: ['Anticoagulantes o bifosfonatos: No', 'Alergia: Penicilina · ronchas'] },
      { title: 'Aparatos y sistemas', lines: ['Cardiovascular: con alteración (soplo)', 'Piel: sin alteraciones'] },
    ])
    expect(summarizeHistory({})).toEqual([])
  })
})

describe('HC-A2 · versiones anteriores', () => {
  it('lista las versiones y abre una anterior en solo lectura', async () => {
    patient('p-1', 'Laura Méndez Prueba')
    version('p-1', 1, { motivo: { texto: 'Primera visita' } })
    version('p-1', 2, ALLERGY, true)
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1', { role: 'reception' })
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    const list = await screen.findByRole('list', { name: 'Versiones de la historia' })
    expect(within(list).getByText('Versión 2 · vigente')).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: 'Ver la versión 2' })).not.toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: 'Ver la versión 1' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('clinical_history_version', { p_patient: 'p-1', p_version: 1 })
    const v1 = await screen.findByRole('region', { name: 'Versión 1' })
    expect(within(v1).getByText('Primera visita')).toBeInTheDocument()
    await user.click(within(v1).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('region', { name: 'Versión 1' })).not.toBeInTheDocument()
  })

  it('con una sola versión no hay lista', async () => {
    patient('p-1', 'Laura Méndez Prueba')
    version('p-1', 1, ALLERGY)
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1')
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    await screen.findByRole('region', { name: 'Estado de la historia' })
    expect(screen.queryByRole('list', { name: 'Versiones de la historia' })).not.toBeInTheDocument()
  })
})

describe('HC-A2 · alertas en la agenda', () => {
  it('la tarjeta avisa y la cita muestra el detalle (queda en la bitácora)', async () => {
    fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true, created_at: '2026-11-15T00:00:00Z' })
    patient('p-1', 'Laura Méndez Prueba')
    patient('p-2', 'Omar Sin Alertas Prueba')
    version('p-1', 1, ALLERGY)
    fakeDb.appointments.push(
      { id: 'cita-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: 'ch-1', doctor_id: ME, patient_id: 'p-1', treatment_id: null,
        kind: 'valoracion', status: 'programada', starts_at: '2030-01-07T16:00:00Z', ends_at: '2030-01-07T17:00:00Z', notes: null, cancel_reason: null },
      { id: 'cita-2', tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: 'ch-1', doctor_id: ME, patient_id: 'p-2', treatment_id: null,
        kind: 'valoracion', status: 'programada', starts_at: '2030-01-07T18:00:00Z', ends_at: '2030-01-07T19:00:00Z', notes: null, cancel_reason: null },
    )
    const user = userEvent.setup()
    await renderApp(`/agenda?fecha=${DAY}`, { branch: BRANCH, role: 'reception' })
    const block = await screen.findByRole('button', { name: '10:00 Laura Méndez Prueba · Sin confirmar · Alertas médicas' })
    expect(await screen.findByRole('button', { name: '12:00 Omar Sin Alertas Prueba · Sin confirmar' })).toBeInTheDocument()
    expect(fakeDb.patient_access_log.filter((l) => l.action === 'alerts_view')).toHaveLength(0)

    await user.click(block)
    const panel = screen.getByRole('complementary', { name: 'Cita seleccionada' })
    const bar = await within(panel).findByRole('region', { name: 'Alertas médicas' })
    expect(within(bar).getByText('Alergia: Penicilina')).toBeInTheDocument()
    expect(within(bar).getByText(/Sin validar/)).toBeInTheDocument()
    expect(fakeDb.patient_access_log.filter((l) => l.action === 'alerts_view')).toEqual([{ patient_id: 'p-1', action: 'alerts_view' }])
  })
})
