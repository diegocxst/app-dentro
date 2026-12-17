import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addMonths, assignLanes, monthGrid, monthLabel, weekStart } from '@/lib/agenda'
import { GUIDE_TASKS } from '@/lib/onboarding'
import { BRANCH_ID, fakeDb, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const DOCTOR = `m-${TENANT_ID}`
const BRANCH = { opening_hours: { mon: [['09:00', '14:00']], tue: [['09:00', '14:00']], wed: [['09:00', '14:00']] } }

function seed() {
  fakeDb.chairs.push(
    { id: 'ch-1', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 1', is_active: true },
    { id: 'ch-2', tenant_id: TENANT_ID, branch_id: BRANCH_ID, name: 'Sillón 2', is_active: true },
  )
  fakeDb.patients.push(
    { id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', phone_e164: null, archived_at: null, tags: [], source: 'manual', created_at: '2026-11-16T10:00:00Z' },
    { id: 'p-2', tenant_id: TENANT_ID, full_name: 'Jorge Ramírez Prueba', phone_e164: null, archived_at: null, tags: [], source: 'manual', created_at: '2026-11-16T10:00:00Z' },
  )
}
function cita(id: string, patient: string, chair: string, start: string, end: string, status = 'programada') {
  fakeDb.appointments.push({
    id, tenant_id: TENANT_ID, branch_id: BRANCH_ID, chair_id: chair, doctor_id: DOCTOR, patient_id: patient, treatment_id: null,
    kind: 'tratamiento', status, starts_at: start, ends_at: end, notes: null, cancel_reason: null,
  })
}

describe('reglas de las vistas', () => {
  it('la semana empieza en lunes', () => {
    expect(weekStart('2030-01-09')).toBe('2030-01-07')
    expect(weekStart('2030-01-13')).toBe('2030-01-07')
    expect(weekStart('2030-01-07')).toBe('2030-01-07')
  })

  it('el mes cubre semanas completas de lunes a domingo', () => {
    const g = monthGrid('2030-01-09')
    expect(g[0]).toBe('2029-12-31')
    expect(g.at(-1)).toBe('2030-02-03')
    expect(g).toHaveLength(35)
    expect(monthGrid('2027-02-15')).toHaveLength(28)
    expect(monthLabel('2030-01-09')).toBe('Enero de 2030')
    expect(addMonths('2030-01-31', 1)).toBe('2030-02-28')
    expect(addMonths('2030-01-15', -1)).toBe('2029-12-15')
  })

  it('reparte en carriles las citas que se enciman', () => {
    const m = assignLanes([
      { id: 'a', from: 600, to: 660 },
      { id: 'b', from: 630, to: 690 },
      { id: 'c', from: 700, to: 730 },
    ])
    expect(m.get('a')).toEqual({ lane: 0, lanes: 2 })
    expect(m.get('b')).toEqual({ lane: 1, lanes: 2 })
    expect(m.get('c')).toEqual({ lane: 0, lanes: 1 })
  })
})

describe('M3-B · vistas de la agenda', () => {
  it('Semana: pide los 7 días y pinta cada cita en su día', async () => {
    seed()
    cita('c1', 'p-1', 'ch-1', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z')
    cita('c2', 'p-2', 'ch-2', '2030-01-09T17:00:00Z', '2030-01-09T18:00:00Z', 'confirmada')
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda?fecha=2030-01-09&vista=semana', { branch: BRANCH })
    expect(await screen.findByRole('heading', { name: 'Semana del lun 7 de ene al dom 13 de ene' })).toBeInTheDocument()
    // La consulta sale cuando carga la sucursal (el encabezado aparece antes).
    await waitFor(() =>
      expect(fakeSupabase.rpc).toHaveBeenCalledWith('list_appointments', { p_from: '2030-01-07T06:00:00.000Z', p_to: '2030-01-14T06:00:00.000Z', p_branch: BRANCH_ID }),
    )
    expect(await screen.findByRole('button', { name: '10:00 Laura Méndez Prueba · Sin confirmar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '11:00 Jorge Ramírez Prueba · Confirmada' })).toBeInTheDocument()
    // Clic en el encabezado de un día → vista Día de esa fecha.
    await user.click(screen.getByRole('button', { name: /Ver el día mié/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?fecha=2030-01-09'))
  })

  it('al pasar de Semana a Día no se cuelan citas de otros días mientras carga', async () => {
    seed()
    cita('c1', 'p-1', 'ch-1', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z')
    cita('c2', 'p-2', 'ch-2', '2030-01-09T17:00:00Z', '2030-01-09T18:00:00Z', 'confirmada')
    const user = userEvent.setup()
    await renderApp('/agenda?fecha=2030-01-09&vista=semana', { branch: BRANCH })
    expect(await screen.findByRole('button', { name: '10:00 Laura Méndez Prueba · Sin confirmar' })).toBeInTheDocument()
    // La consulta del día se queda pendiente: la vista aún tiene las citas de la semana.
    fakeSupabase.rpc.mockImplementationOnce(() => new Promise(() => undefined) as never)
    await user.click(screen.getByRole('button', { name: 'Día' }))
    expect(await screen.findByRole('heading', { name: /mié 9 de ene/i })).toBeInTheDocument()
    expect(screen.queryByText(/Laura Méndez Prueba/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Jorge Ramírez Prueba/).length).toBeGreaterThan(0)
  })

  it('Semana: avanzar mueve 7 días y un hueco agenda ese día', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda?fecha=2030-01-07&vista=semana', { branch: BRANCH })
    await user.click(await screen.findByRole('button', { name: 'Semana siguiente' }))
    await waitFor(() => expect(router.state.location.search).toContain('fecha=2030-01-14'))
    await user.click(await screen.findByRole('button', { name: /^Agendar el mar 15 a las 10:00$/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?fecha=2030-01-15&hora=10%3A00'))
  })

  it('Por unidad: una columna por unidad dental y el hueco pasa la unidad al formulario', async () => {
    seed()
    cita('c1', 'p-1', 'ch-2', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z')
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda?fecha=2030-01-07&vista=sillon', { branch: BRANCH })
    expect(await screen.findByRole('button', { name: '10:00 Laura Méndez Prueba · Sin confirmar' })).toBeInTheDocument()
    expect(screen.getByText('Sillón 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Agendar a las 11:00 en Sillón 1' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/agenda/nueva'))
    await screen.findByRole('option', { name: 'Sillón 1' })
    expect(screen.getByLabelText('Unidad dental')).toHaveValue('ch-1')
    expect(screen.getByLabelText('Hora')).toHaveValue('11:00')
  })

  it('Mes: pide el mes completo, cuenta las citas por día y al tocar un día abre la vista Día', async () => {
    seed()
    cita('c1', 'p-1', 'ch-1', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z')
    cita('c2', 'p-2', 'ch-2', '2030-01-07T18:00:00Z', '2030-01-07T18:30:00Z', 'confirmada')
    cita('c3', 'p-2', 'ch-1', '2030-01-09T17:00:00Z', '2030-01-09T17:30:00Z')
    cita('c4', 'p-1', 'ch-1', '2030-01-09T19:00:00Z', '2030-01-09T19:30:00Z', 'cancelada')
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda?fecha=2030-01-20&vista=mes', { branch: BRANCH })
    expect(await screen.findByRole('heading', { name: 'Enero de 2030' })).toBeInTheDocument()
    await waitFor(() =>
      expect(fakeSupabase.rpc).toHaveBeenCalledWith('list_appointments', { p_from: '2029-12-31T06:00:00.000Z', p_to: '2030-02-04T06:00:00.000Z', p_branch: BRANCH_ID }),
    )
    expect(await screen.findByRole('button', { name: 'lunes, 7 de enero: 2 citas' })).toBeInTheDocument()
    // Las canceladas no cuentan.
    expect(screen.getByRole('button', { name: 'miércoles, 9 de enero: 1 cita' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'jueves, 10 de enero: sin citas · la sucursal no abre' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    await waitFor(() => expect(router.state.location.search).toContain('fecha=2030-02-20'))
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }))
    await user.click(await screen.findByRole('button', { name: 'lunes, 7 de enero: 2 citas' }))
    await waitFor(() => expect(router.state.location.search).toBe('?fecha=2030-01-07'))
  })

  it('el selector cambia de vista y conserva la fecha', async () => {
    seed()
    const user = userEvent.setup()
    const { router } = await renderApp('/agenda?fecha=2030-01-07', { branch: BRANCH })
    await user.click(await screen.findByRole('button', { name: 'Por unidad' }))
    await waitFor(() => expect(router.state.location.search).toBe('?fecha=2030-01-07&vista=sillon'))
    expect(screen.getByRole('button', { name: 'Por unidad' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('M3-B · Mi día', () => {
  afterEach(() => vi.useRealTimers())

  it('muestra las citas de hoy, las que faltan por confirmar y las siguientes', async () => {
    // Lunes 7 ene 2030, 9:00 en CDMX (solo se finge la fecha, no los temporizadores).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T15:00:00Z'))
    seed()
    cita('c1', 'p-1', 'ch-1', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z')
    cita('c2', 'p-2', 'ch-2', '2030-01-07T18:00:00Z', '2030-01-07T18:30:00Z', 'confirmada')
    cita('c3', 'p-2', 'ch-1', '2030-01-07T19:00:00Z', '2030-01-07T19:30:00Z', 'cancelada')
    const done = Object.fromEntries(GUIDE_TASKS.map((t) => [t.id, true]))
    await renderApp('/', { branch: BRANCH, tenant: fakeTenant({ onboarding_state: { tasks: done } }) })
    // Cabecera de Inicio (Diego, 2026-12-17): citas de hoy con las que faltan por confirmar.
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu negocio, por dentro' })).toBeInTheDocument()
    const head = await screen.findByRole('region', { name: 'Mi día' })
    await waitFor(() => expect(within(head).getByRole('link', { name: 'Citas de hoy' }).closest('dt')!.nextElementSibling).toHaveTextContent('2'))
    expect(within(head).getByRole('link', { name: '1 sin confirmar' })).toHaveAttribute('href', '/agenda?fecha=2030-01-07')
    const day = screen.getByRole('region', { name: 'Citas y tareas de hoy' })
    const list = within(day).getByRole('list', { name: 'Siguientes citas' })
    expect(within(list).getAllByRole('link').map((l) => l.textContent)).toEqual([
      expect.stringContaining('10:00'),
      expect.stringContaining('12:00'),
    ])
    expect(within(list).getAllByRole('link')[0]).toHaveAttribute('href', '/agenda?fecha=2030-01-07&cita=c1')
  })

  it('E4-B2: las citas que ya pasaron sin marcar llegada siguen a la vista', async () => {
    // Lunes 7 ene 2030, 13:00 en CDMX.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T19:00:00Z'))
    seed()
    cita('c1', 'p-1', 'ch-1', '2030-01-07T16:00:00Z', '2030-01-07T17:00:00Z') // 10:00, sin marcar
    cita('c2', 'p-2', 'ch-2', '2030-01-07T17:00:00Z', '2030-01-07T17:30:00Z', 'llego') // 11:00, ya marcada
    cita('c3', 'p-2', 'ch-1', '2030-01-07T17:30:00Z', '2030-01-07T18:00:00Z', 'confirmada') // 11:30, sin marcar
    const done = Object.fromEntries(GUIDE_TASKS.map((t) => [t.id, true]))
    await renderApp('/', { branch: BRANCH, tenant: fakeTenant({ onboarding_state: { tasks: done } }) })
    const day = await screen.findByRole('region', { name: 'Citas y tareas de hoy' })
    const list = await within(day).findByRole('list', { name: 'Falta marcar si llegó' })
    const links = within(list).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([expect.stringContaining('10:00'), expect.stringContaining('11:30')])
    expect(links[0]).toHaveTextContent('¿Llegó?')
    expect(links[0]).toHaveAttribute('href', '/agenda?fecha=2030-01-07&cita=c1')
  })

  it('E4-B2: tarjetas con las 4 citas más cercanas y contadores con vínculo a la agenda de hoy', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T15:00:00Z')) // 9:00 en CDMX
    seed()
    ;['16', '17', '18', '19', '20', '21'].forEach((h, i) => cita(`c${i}`, 'p-1', 'ch-1', `2030-01-07T${h}:00:00Z`, `2030-01-07T${h}:30:00Z`))
    const done = Object.fromEntries(GUIDE_TASKS.map((t) => [t.id, true]))
    await renderApp('/', { branch: BRANCH, tenant: fakeTenant({ onboarding_state: { tasks: done } }) })
    const day = await screen.findByRole('region', { name: 'Citas y tareas de hoy' })
    const list = await within(day).findByRole('list', { name: 'Siguientes citas' })
    const cards = within(list).getAllByRole('link')
    expect(cards).toHaveLength(4)
    expect(cards[0]).toHaveTextContent('10:00–10:30')
    expect(cards[0]).toHaveTextContent('Laura Méndez Prueba')
    expect(within(day).getByRole('link', { name: 'Ver las 6 en la agenda' })).toHaveAttribute('href', '/agenda?fecha=2030-01-07')
    const head = screen.getByRole('region', { name: 'Mi día' })
    expect(within(head).getByRole('link', { name: 'Citas de hoy' })).toHaveAttribute('href', '/agenda?fecha=2030-01-07')
    expect(within(head).getByRole('link', { name: '6 sin confirmar' })).toHaveAttribute('href', '/agenda?fecha=2030-01-07')
  })

  it('cabecera: la gerencia ve «Cobrado hoy» y «Leads nuevos» (Diego, 2026-12-17)', async () => {
    seed()
    await renderApp('/', { branch: BRANCH })
    const head = await screen.findByRole('region', { name: 'Mi día' })
    expect(within(head).getByRole('link', { name: 'Cobrado hoy' })).toHaveAttribute('href', '/cobros')
    expect(within(head).getByRole('link', { name: 'Leads nuevos' })).toHaveAttribute('href', '/leads')
    await waitFor(() => expect(within(head).getByRole('link', { name: 'Cobrado hoy' }).closest('div')).toHaveTextContent(/\$0/))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('payment_stats', expect.objectContaining({ p_tenant: TENANT_ID }))
  })

  it('cabecera: el doctor ve «Comisiones hoy» en lugar de «Cobrado hoy» y no ve leads', async () => {
    seed()
    await renderApp('/', { branch: BRANCH, role: 'doctor' })
    const docHead = await screen.findByRole('region', { name: 'Mi día' })
    expect(within(docHead).getByRole('link', { name: 'Comisiones hoy' })).toHaveAttribute('href', '/doctores/comisiones')
    expect(within(docHead).queryByRole('link', { name: 'Cobrado hoy' })).not.toBeInTheDocument()
    expect(within(docHead).queryByRole('link', { name: 'Leads nuevos' })).not.toBeInTheDocument()
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('commission_summary', expect.objectContaining({ p_tenant: TENANT_ID })))
  })

  it('cabecera: el pasante no ve montos', async () => {
    seed()
    await renderApp('/', { branch: BRANCH, role: 'doctor_intern' })
    const internHead = await screen.findByRole('region', { name: 'Mi día' })
    expect(within(internHead).queryByRole('link', { name: /Cobrado hoy|Comisiones hoy/ })).not.toBeInTheDocument()
    expect(within(internHead).getByRole('link', { name: 'Tareas de hoy' })).toBeInTheDocument()
  })

  it('sin citas lo dice y lleva a la agenda', async () => {
    seed()
    await renderApp('/', { branch: BRANCH })
    const day = await screen.findByRole('region', { name: 'Citas y tareas de hoy' })
    expect(await within(day).findByText(/No tienes más citas hoy/)).toBeInTheDocument()
  })
})
