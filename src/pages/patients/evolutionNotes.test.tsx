import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { canSeeNotes, cleanNote, noteProblem, parseTeeth, signProblem, suggestedAppointment } from '@/lib/evolutionNotes'
import { fakeDb, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
}
const seedNote = (n: number, extra: Record<string, unknown> = {}) =>
  fakeDb.evolution_notes.push({ id: `ev-${n}`, seq: n, tenant_id: TENANT_ID, patient_id: 'p-1', status: 'draft', content: { procedimiento: `Procedimiento ${n}` },
    appointment_id: null, treatment_id: null, author_member: ME, attended_at: `2026-12-0${(n % 9) + 1}T15:00:00Z`, updated_at: '2026-12-01T15:00:00Z',
    signed_at: null, signer_name: null, signer_license: null, content_sha256: null, ...extra })

async function openNotes(role = 'doctor', tenant?: Parameters<typeof fakeTenant>[0]) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', tenant ? { role, tenant: fakeTenant(tenant) } : { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Notas de evolución' }))
  await screen.findByRole('heading', { name: 'Notas de evolución' })
  return user
}
const calls = (fn: string) => fakeSupabase.rpc.mock.calls.filter(([f]) => f === fn)

describe('HC-D1 · reglas de las notas', () => {
  it('lee las piezas FDI sin repetir y avisa las inválidas', () => {
    expect(parseTeeth('46, 47 46;11')).toEqual({ teeth: [46, 47, 11], error: null })
    expect(parseTeeth('')).toEqual({ teeth: [], error: null })
    expect(parseTeeth('46, 19').error).toMatch(/«19» no es una pieza válida/)
    expect(parseTeeth('4a').error).toMatch(/no es una pieza válida/)
  })

  it('lo que se guarda no lleva textos ni medicamentos vacíos', () => {
    expect(cleanNote({ procedimiento: ' Resina ', evolucion: '  ', vitales: { fc: null, temp: 36.5 }, medicamentos: [{ nombre: '' }, { nombre: ' Ibuprofeno ', dosis: ' 400 mg ', via: '' }] }))
      .toEqual({ procedimiento: 'Resina', vitales: { temp: 36.5 }, medicamentos: [{ nombre: 'Ibuprofeno', dosis: '400 mg' }] })
  })

  it('avisa lo mismo que rechaza la base', () => {
    expect(noteProblem({})).toBeNull()
    expect(noteProblem({ piezas: [46, 46] })).toMatch(/piezas/)
    expect(noteProblem({ vitales: { pa_sis: 80, pa_dia: 90 } })).toMatch(/sistólica/)
    expect(noteProblem({ medicamentos: [{ nombre: '', dosis: '1' }] })).toMatch(/nombre de cada medicamento/)
    expect(noteProblem({ evolucion: 'x'.repeat(4001) })).toMatch(/4000/)
  })

  it('para firmar hace falta procedimiento (o tratamiento) y evolución', () => {
    expect(signProblem({ evolucion: 'Bien' }, null)).toMatch(/procedimiento/)
    expect(signProblem({ evolucion: 'Bien' }, 't-1')).toBeNull()
    expect(signProblem({ procedimiento: 'Resina' }, null)).toMatch(/evolución/)
  })

  it('sugiere la cita de hoy más cercana, nunca una cancelada', () => {
    const now = new Date('2026-12-09T17:00:00Z')
    const items = [
      { id: 'a', starts_at: '2026-12-09T15:00:00Z', status: 'llego' },
      { id: 'b', starts_at: '2026-12-09T17:30:00Z', status: 'cancelada' },
      { id: 'c', starts_at: '2026-12-09T18:00:00Z', status: 'confirmada' },
      { id: 'd', starts_at: '2026-12-10T17:00:00Z', status: 'confirmada' },
    ]
    const day = (a: { starts_at: string }) => a.starts_at.slice(0, 10)
    expect(suggestedAppointment(items, now, day, '2026-12-09')?.id).toBe('c')
    expect(suggestedAppointment(items, now, day, '2026-12-11')).toBeNull()
  })
})

describe('HC-D1 · notas de evolución', () => {
  it('el doctor escribe la nota con la cita de hoy sugerida y la firma', async () => {
    seed()
    const starts = new Date()
    starts.setSeconds(0, 0)
    fakeDb.appointments.push({ id: 'cita-1', tenant_id: TENANT_ID, patient_id: 'p-1', lead_id: null, status: 'llego', kind: 'tratamiento', doctor_id: ME,
      branch_id: fakeDb.branches[0]?.id, chair_id: 'ch-1', starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 3_600_000).toISOString() })
    const user = await openNotes()
    fakeDb.profiles.forEach((p) => (p.professional_license = '1234567'))
    expect(screen.getByText('Aún no hay notas de evolución')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nueva nota' }))
    const form = screen.getByRole('region', { name: 'Nueva nota' })
    expect(await within(form).findByText('Sugerimos la cita de hoy.')).toBeInTheDocument()

    // Sin evolución no firma.
    await user.type(within(form).getByLabelText('Procedimiento realizado'), 'Resina oclusal')
    await user.click(within(form).getByRole('button', { name: 'Guardar y firmar' }))
    expect(within(form).getByText(/escribe la evolución clínica/)).toBeInTheDocument()
    expect(calls('save_evolution_note')).toHaveLength(0)

    await user.type(within(form).getByLabelText('Piezas'), '46, 47')
    await user.type(within(form).getByLabelText('Evolución clínica'), 'Sin dolor, buena adaptación')
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }))
    await user.type(within(form).getByLabelText('Medicamento 1'), 'Ibuprofeno')
    await user.type(within(form).getByLabelText('Dosis'), '400 mg')
    await user.click(within(form).getByRole('button', { name: 'Guardar y firmar' }))

    expect(await screen.findByText(/Firmamos la nota; ya no se puede modificar/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Agendar la próxima cita' })).toHaveAttribute('href', '/agenda/nueva?paciente=p-1')
    expect(calls('save_evolution_note')[0]?.[1]).toMatchObject({
      p_patient: 'p-1', p_appointment: 'cita-1',
      p_content: { procedimiento: 'Resina oclusal', piezas: [46, 47], evolucion: 'Sin dolor, buena adaptación', medicamentos: [{ nombre: 'Ibuprofeno', dosis: '400 mg' }] },
    })
    const card = screen.getByRole('article')
    expect(within(card).getByText('Firmada')).toBeInTheDocument()
    expect(within(card).getByText(/Cédula profesional 1234567/)).toBeInTheDocument()
    expect(within(card).getByText('Ibuprofeno · 400 mg')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
  })

  it('el borrador se edita, se firma y luego solo admite adendas', async () => {
    seed()
    seedNote(1)
    const user = await openNotes()
    const card = await screen.findByRole('article')
    expect(within(card).getByText('Borrador')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Firmar nota' }))
    expect(within(card).getByText(/escribe la evolución clínica/)).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Editar' }))
    const form = screen.getByRole('region', { name: 'Editar nota' })
    expect(within(form).getByLabelText('Procedimiento realizado')).toHaveValue('Procedimiento 1')
    await user.type(within(form).getByLabelText('Evolución clínica'), 'Evoluciona bien')
    await user.click(within(form).getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByText('Guardamos el borrador de la nota.')).toBeInTheDocument()
    expect(calls('save_evolution_note')[0]?.[1]).toMatchObject({ p_note: 'ev-1' })

    await user.click(await screen.findByRole('button', { name: 'Firmar nota' }))
    expect(await screen.findByText('Firmada')).toBeInTheDocument()
    expect(screen.getByText(/Escríbelo en una adenda: queda debajo de la nota/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Agregar adenda' }))
    await user.type(screen.getByLabelText('Adenda'), 'Corrección: la pieza es la 47')
    await user.click(screen.getByRole('button', { name: 'Guardar adenda' }))
    expect(await screen.findByText(/Guardamos la adenda/)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Nueva adenda' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar adenda' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar adenda' })).toBeInTheDocument()
    const adendas = screen.getByRole('region', { name: 'Adendas' })
    expect(within(adendas).getByText('Corrección: la pieza es la 47')).toBeInTheDocument()
  })

  it('el autor descarta su borrador con motivo y deja de listarse', async () => {
    seed()
    seedNote(1)
    const user = await openNotes()
    await user.click(await screen.findByRole('button', { name: 'Descartar' }))
    await user.click(screen.getByRole('button', { name: 'Descartar borrador' }))
    expect(await screen.findByText(/Descartamos el borrador/)).toBeInTheDocument()
    expect(fakeDb.evolution_notes[0]).toMatchObject({ status: 'voided', void_reason: 'Duplicada' })
    expect(screen.getByText('Aún no hay notas de evolución')).toBeInTheDocument()
  })

  it('el borrador de otra persona se ve, pero no se edita ni se firma', async () => {
    seed()
    fakeDb.memberships.push({ id: 'm-otro', tenant_id: TENANT_ID, user_id: 'u-otro', role: 'doctor', status: 'active', display_name: 'Dr. Otro Prueba' })
    seedNote(1, { author_member: 'm-otro' })
    await openNotes('owner')
    const card = await screen.findByRole('article')
    expect(within(card).getByText(/Borrador de Dr. Otro Prueba: solo su autor/)).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Firmar nota' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
  })

  it('se paginan en el servidor: 20 y luego las anteriores', async () => {
    seed()
    for (let i = 1; i <= 25; i++) seedNote(i)
    const user = await openNotes()
    expect(await screen.findAllByRole('article')).toHaveLength(20)
    await user.click(screen.getByRole('button', { name: 'Ver notas anteriores' }))
    expect(await screen.findByText('Procedimiento 1')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(25)
    expect(screen.queryByRole('button', { name: 'Ver notas anteriores' })).not.toBeInTheDocument()
    expect(calls('evolution_notes')[1]?.[1]).toMatchObject({ p_before: 6 })
  })

  it.each(['reception', 'admin'])('%s no ve la pestaña si el permiso está apagado', async (role) => {
    seed()
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1', { role })
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    await screen.findByRole('tab', { name: 'Odontograma' })
    expect(screen.queryByRole('tab', { name: 'Notas de evolución' })).not.toBeInTheDocument()
  })

  it.each([
    ['admin', 'notes_read_admin'],
    ['reception', 'notes_read_reception'],
  ])('con el permiso, %s lee las notas sin poder escribir', async (role, flag) => {
    seed()
    seedNote(1, { status: 'signed', signed_at: '2026-12-02T15:00:00Z', signer_name: 'Dra. Prueba' })
    await openNotes(role, { [flag]: true })
    expect(await screen.findByText('Procedimiento 1')).toBeInTheDocument()
    expect(screen.getByText(/Solo lectura: escriben los doctores/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nueva nota' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar adenda' })).not.toBeInTheDocument()
  })

  it('la regla de quién ve las notas es la misma que la de la base', () => {
    expect(canSeeNotes('doctor_intern', null)).toBe(true)
    expect(canSeeNotes('admin', { notes_read_admin: false, notes_read_reception: true })).toBe(false)
    expect(canSeeNotes('admin', { notes_read_admin: true })).toBe(true)
    expect(canSeeNotes('reception', { notes_read_admin: true, notes_read_reception: false })).toBe(false)
    expect(canSeeNotes('reception', { notes_read_reception: true })).toBe(true)
  })
})

describe('HC-D1 · permiso de lectura en «Tu equipo»', () => {
  it('la dueña o el dueño activa y apaga la lectura por rol', async () => {
    const user = userEvent.setup()
    await renderApp('/equipo')
    const card = await screen.findByRole('region', { name: 'Permisos' })
    const admin = within(card).getByRole('checkbox', { name: 'Administración puede ver las notas de evolución' })
    const reception = within(card).getByRole('checkbox', { name: 'Recepción puede ver las notas de evolución' })
    expect(admin).not.toBeChecked()
    expect(reception).not.toBeChecked()
    await user.click(admin)
    expect(await screen.findByText('Guardamos quién puede ver las notas de evolución.')).toBeInTheDocument()
    expect(calls('set_notes_access').at(-1)?.[1]).toEqual({ p_tenant: TENANT_ID, p_admin: true, p_reception: false })
    await waitFor(() => expect(admin).toBeChecked())
    expect(reception).not.toBeChecked()
    expect(fakeDb.tenants[0]).toMatchObject({ notes_read_admin: true, notes_read_reception: false })
    await user.click(admin)
    await waitFor(() => expect(admin).not.toBeChecked())
    expect(fakeDb.tenants[0]).toMatchObject({ notes_read_admin: false })
  })

  it.each(['admin', 'reception', 'doctor'])('%s no ve los permisos', async (role) => {
    await renderApp('/equipo', { role })
    await screen.findByRole('region', { name: 'Equipo' })
    expect(screen.queryByRole('region', { name: 'Permisos' })).not.toBeInTheDocument()
  })
})
