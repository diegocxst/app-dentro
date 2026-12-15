import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { BRANCH_ID, fakeDb, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// E4-B2 · lo que se corrigió en el recorrido F1–F4.
const ME = `m-${TENANT_ID}`
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']] } }

function seedPatient() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'referido', primary_doctor_id: ME, created_at: '2026-11-01T16:00:00Z', sex: 'femenino' })
}
function seedLead() {
  fakeDb.chairs.push({ id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true })
  fakeDb.leads.push({
    id: 'lead-1', tenant_id: TENANT_ID, full_name: 'Andrés Lara Prueba', phone_e164: '+525512345678', email: null, interest: 'Valoración de implante',
    source: 'meta', status: 'contactado', lost_reason: null, assigned_to: null, notice_version: 'clinica-borrador-2026-11', converted_patient_id: null,
    first_response_at: '2026-11-15T11:00:00Z', status_changed_at: '2026-11-15T11:00:00Z', created_by: null, created_at: '2026-11-15T10:00:00Z', updated_at: '2026-11-15T10:00:00Z',
  })
}

describe('E4-B2 · «Volver» regresa a donde venías', () => {
  it('agendar la valoración de un lead: «Volver» y «Cancelar» llevan a su ficha', async () => {
    seedLead()
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda/nueva?lead=lead-1', { branch: BRANCH })
    expect(await screen.findByText('Andrés Lara Prueba')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/leads/lead-1')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/leads/lead-1'))
  })

  it('nueva cita desde la ficha del paciente: «Volver» lleva a la ficha', async () => {
    seedPatient()
    await renderApp('/agenda/nueva?paciente=p-1', { branch: BRANCH })
    expect(await screen.findByText('Laura Méndez Prueba')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/pacientes/p-1')
  })

  it('nueva cita desde la agenda: «Volver» sigue llevando a la agenda', async () => {
    await renderApp('/agenda/nueva', { branch: BRANCH })
    expect(await screen.findByRole('heading', { level: 1, name: 'Nueva cita' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/agenda')
  })

  it('registrar pago desde la ficha: «Volver» y «Cancelar» regresan ahí', async () => {
    seedPatient()
    await renderApp('/cobros/nuevo?paciente=p-1&volver=/pacientes/p-1')
    expect(await screen.findByText('Laura Méndez Prueba')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/pacientes/p-1')
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/pacientes/p-1')
  })

  it('un «volver» que no es de la app se ignora', async () => {
    seedPatient()
    await renderApp('/cobros/nuevo?paciente=p-1&volver=//otro.sitio')
    expect(await screen.findByText('Laura Méndez Prueba')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/cobros')
  })
})

describe('E4-B2 · ficha del paciente', () => {
  it('sin presupuestos, el resumen ofrece «Nuevo presupuesto»', async () => {
    seedPatient()
    await renderApp('/pacientes/p-1')
    const card = (await screen.findByRole('heading', { name: 'Presupuestos' })).closest('div')!.parentElement!
    const link = await within(card).findByRole('link', { name: 'Nuevo presupuesto' })
    expect(link).toHaveAttribute('href', '/presupuestos/nuevo?paciente=p-1')
  })
})
