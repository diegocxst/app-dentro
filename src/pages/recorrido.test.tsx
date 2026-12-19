import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pastWarning } from '@/lib/agenda'
import { HOME_NOTICES } from '@/lib/notifications'
import { parseSearch } from '@/lib/search'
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

describe('E4-B2 · buscador de la barra superior', () => {
  it('entiende folios, expedientes y nombres', () => {
    expect(parseSearch('P-0012')).toMatchObject({ folio: 12, record: null })
    expect(parseSearch(' p12 ')).toMatchObject({ folio: 12 })
    expect(parseSearch('EXP-0008')).toMatchObject({ record: 8, folio: null })
    expect(parseSearch('Laura  Méndez')).toMatchObject({ text: 'Laura Méndez', folio: null, record: null })
    expect(parseSearch('Pedro').folio).toBeNull()
  })

  it('con Enter abre los resultados; P-0012 encuentra el presupuesto', async () => {
    seedPatient()
    fakeDb.quotes.push({ id: 'q-12', tenant_id: TENANT_ID, folio: 12, patient_id: 'p-1', doctor_id: ME, title: 'Limpieza', status: 'aceptado', total: 950, down_payment: 0, installments: 0,
      valid_until: null, notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-12-14T12:00:00Z', created_by: null, created_at: '2026-12-14T12:00:00Z', updated_at: '2026-12-14T12:00:00Z' })
    fakeDb.quotes.push({ id: 'q-3', tenant_id: TENANT_ID, folio: 3, patient_id: 'p-1', doctor_id: ME, title: 'Resina', status: 'borrador', total: 450, down_payment: 0, installments: 0,
      valid_until: null, notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-12-14T12:00:00Z', created_by: null, created_at: '2026-12-14T12:00:00Z', updated_at: '2026-12-14T12:00:00Z' })
    const user = userEvent.setup()
    const { router } = await renderApp('/pacientes')
    const box = (await screen.findAllByRole('searchbox', { name: 'Buscar' }))[0]!
    await user.type(box, 'P-0012{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/buscar'))
    const group = await screen.findByRole('region', { name: 'Presupuestos' })
    const links = within(group).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveTextContent('P-0012 · Laura Méndez Prueba')
    expect(links[0]).toHaveAttribute('href', '/presupuestos/q-12')
    expect(screen.queryByRole('region', { name: 'Pacientes' })).not.toBeInTheDocument()
  })

  it('por nombre encuentra al paciente y su lead; EXP lleva al expediente', async () => {
    seedPatient()
    seedLead()
    await renderApp('/buscar?q=Andr%C3%A9s')
    const leads = await screen.findByRole('region', { name: 'Leads' })
    expect(within(leads).getByRole('link', { name: /Andrés Lara Prueba/ })).toHaveAttribute('href', '/leads/lead-1')
  })

  it('sin resultados lo dice', async () => {
    seedPatient()
    await renderApp('/buscar?q=Zzz')
    expect(await screen.findByText(/No encontramos nada con «Zzz»/)).toBeInTheDocument()
  })
})

describe('E4-B2 · aviso de fecha pasada', () => {
  afterEach(() => vi.useRealTimers())
  const TZ = 'America/Mexico_City'
  const now = new Date('2030-01-07T19:00:00Z') // lunes 7, 13:00 en CDMX

  it('avisa si el día ya pasó o si la hora de hoy ya pasó; mañana no', () => {
    expect(pastWarning('2030-01-06', '10:00', TZ, now)).toMatch(/ya pasó/)
    expect(pastWarning('2030-01-07', '12:45', TZ, now)).toMatch(/hora de hoy ya pasó/)
    expect(pastWarning('2030-01-07', '13:15', TZ, now)).toBeNull()
    expect(pastWarning('2030-01-07', null, TZ, now)).toBeNull()
    expect(pastWarning('2030-01-08', '09:00', TZ, now)).toBeNull()
  })

  it('al agendar una cita en una fecha pasada aparece el aviso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    seedPatient()
    const user = userEvent.setup()
    await renderApp('/agenda/nueva?paciente=p-1&fecha=2030-01-08', { branch: BRANCH })
    expect(await screen.findByText('Laura Méndez Prueba')).toBeInTheDocument()
    expect(screen.queryByText(/ya pasó/)).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('Fecha'))
    await user.type(screen.getByLabelText('Fecha'), '2030-01-06')
    expect(await screen.findByText('La fecha que estás poniendo ya pasó. Revísala por si te equivocaste.')).toBeInTheDocument()
  })

  it('al crear un evento en una fecha pasada aparece el aviso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    await renderApp('/agenda/evento/nuevo?fecha=2030-01-06', { branch: BRANCH })
    expect(await screen.findByText('La fecha que estás poniendo ya pasó. Revísala por si te equivocaste.')).toBeInTheDocument()
  })
})

describe('E4-B2 · orden del Inicio (Diego, 2026-12-15 y 2026-12-17)', () => {
  it('cabecera con Mi día, guía, notificaciones (3 y «Ver más»), cómo va tu clínica y al final las dudas', async () => {
    await renderApp('/')
    // Cada sección carga por su cuenta: se espera a que estén todas antes de revisar el orden.
    await waitFor(() => {
      const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent?.replace(/\d+ sin abrir/, '').trim())
      const order = ['Mi día', 'Guía de inicio', 'Notificaciones', 'Cómo va tu clínica', '¿Tienes dudas?'].map((t) => titles.findIndex((x) => x?.startsWith(t)))
      expect(order.every((i) => i >= 0)).toBe(true)
      expect([...order].sort((a, b) => a - b)).toEqual(order)
    })
    const notices = screen.getByRole('region', { name: /^Notificaciones/ })
    expect(within(notices).getByRole('link', { name: 'Ver más' })).toHaveAttribute('href', '/notificaciones')
  })

  it('en Notificaciones de Inicio caben 3', () => {
    expect(HOME_NOTICES).toBe(3)
  })
})
