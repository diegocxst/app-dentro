import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { addDays, DEFAULT_TZ, todayIn } from '@/lib/agenda'
import { dueLabel, followUpDate, isOverdue, linkLabel, onDayPhrase, rescheduleProblem, validateTask } from '@/lib/tasks'
import { fakeDb, fakeSupabase, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const today = todayIn(DEFAULT_TZ)

function seedTeam() {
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
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, full_name: 'Laura Méndez Prueba', phone_e164: null, email: null, archived_at: null, tags: [], source: 'manual', primary_doctor_id: 'm-d1', record_number: 1, created_at: '2026-11-01T00:00:00Z' })
}

function task(over: Record<string, unknown>) {
  const row = {
    id: `t-${fakeDb.tasks.length + 1}`, tenant_id: TENANT_ID, title: 'Tarea', note: null, due_date: today, due_time: null, assigned_to: ME, patient_id: null, lead_id: null,
    quote_id: null, status: 'pendiente', status_note: null, origin: 'manual', seen_at: '2026-11-18T12:00:00Z', done_at: null, done_by: null, created_by: fakeUser().id,
    created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z', ...over,
  }
  fakeDb.tasks.push(row)
  return row
}

describe('reglas de las tareas', () => {
  it('fechas, ligas y validación', () => {
    expect(dueLabel('2026-12-11', null, '2026-12-11')).toBe('Hoy')
    expect(dueLabel('2026-12-12', '10:30', '2026-12-11')).toBe('Mañana · 10:30')
    expect(dueLabel('2026-12-10', null, '2026-12-11')).toBe('Ayer')
    expect(dueLabel('2026-12-24', null, '2026-12-11')).toBe('24 dic')
    expect(followUpDate('2026-12-30')).toBe('2027-01-02')
    expect(onDayPhrase('2026-12-14', '2026-12-11')).toBe('el 14 dic')
    expect(onDayPhrase('2026-12-12', '2026-12-11')).toBe('mañana')
    expect(linkLabel({ patient_name: 'Laura', lead_name: null, quote_folio: 7 })).toBe('Laura · Presupuesto P-0007')
    expect(linkLabel({ patient_name: null, lead_name: 'Juan', quote_folio: null })).toBe('Lead · Juan')
    expect(validateTask({ title: ' ', dueDate: '', dueTime: '25:00', note: 'x'.repeat(1001), assignedTo: '' })).toEqual({
      title: 'Escribe la tarea.',
      dueDate: 'Elige la fecha.',
      dueTime: 'La hora no es válida.',
      note: 'Hasta 1000 caracteres.',
    })
    expect(validateTask({ title: 'Llamar', dueDate: '2026-12-11', dueTime: '', note: '', assignedTo: ME })).toEqual({})
  })
})

describe('M8-A · Seguimientos', () => {
  it('crea una tarea para otra persona con su nota y la ve en «De toda la clínica»', async () => {
    seedTeam()
    const user = userEvent.setup()
    const { router } = await renderApp('/seguimientos/nueva')
    await screen.findByRole('option', { name: /Rosa Recepción Prueba/ })
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(screen.getByText('Escribe la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks).toHaveLength(0)

    await user.type(screen.getByLabelText('Tarea'), 'Pedir coronas al laboratorio')
    await user.type(screen.getByLabelText('Hora (opcional)'), '10:30')
    await user.selectOptions(screen.getByLabelText('Responsable'), 'm-rec')
    await user.type(screen.getByLabelText('Nota (opcional)'), 'Son dos, color A2')
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }))

    expect(await screen.findByText('Creamos la tarea y le avisamos a Rosa Recepción Prueba.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/seguimientos')
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('create_task', {
      p_tenant: TENANT_ID, p_title: 'Pedir coronas al laboratorio', p_due_date: today, p_due_time: '10:30', p_assigned_to: 'm-rec', p_note: 'Son dos, color A2',
    })
    expect(fakeDb.tasks[0]).toMatchObject({ assigned_to: 'm-rec', seen_at: null })

    // «Mías» no la trae; «De toda la clínica» sí, con su responsable.
    expect(await screen.findByText('No tienes seguimientos pendientes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'De toda la clínica' }))
    const list = await screen.findByRole('list', { name: 'Tareas' })
    expect(within(list).getByText('Pedir coronas al laboratorio')).toBeInTheDocument()
    expect(within(list).getByText('Para Rosa Recepción Prueba')).toBeInTheDocument()
    expect(within(list).getByText('Son dos, color A2')).toBeInTheDocument()
    expect(within(list).getByText(/Hoy · 10:30$/)).toBeInTheDocument()
  })

  it('marca hecha, se ve en «Hechas» y se reabre; anular pide motivo', async () => {
    task({ title: 'Llamar a la paciente' })
    task({ title: 'Revisar inventario', due_date: addDays(today, -2) })
    const user = userEvent.setup()
    await renderApp('/seguimientos')
    const list = await screen.findByRole('list', { name: 'Tareas' })
    expect(screen.getByText('2 tareas')).toBeInTheDocument()
    // La vencida va primero y en rojo.
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Revisar inventario')
    expect(within(list).getByText(/Vencida ·/)).toBeInTheDocument()

    await user.click(within(list).getByRole('checkbox', { name: 'Marcar como hecha: Llamar a la paciente' }))
    expect(await screen.findByText('Listo. Marcamos la tarea como hecha.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_task_status', { p_task: 't-1', p_status: 'hecha' })
    await waitFor(() => expect(screen.getByText('1 tarea')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Hechas' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Reabrir: Llamar a la paciente' }))
    expect(await screen.findByText('Reabrimos la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks[0]).toMatchObject({ status: 'pendiente', done_at: null })

    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await user.click(await screen.findByRole('link', { name: 'Revisar inventario' }))
    await user.click(await screen.findByRole('button', { name: 'Anular tarea' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))
    expect(screen.getByText('Escribe por qué la anulas.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('¿Por qué la anulas?'), 'Ya se hizo el lunes')
    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))
    expect(await screen.findByText('Anulamos la tarea.')).toBeInTheDocument()
    expect(fakeDb.tasks[1]).toMatchObject({ status: 'anulada', status_note: 'Ya se hizo el lunes' })
  })

  it('edita: quitar la hora y reasignar le avisa a quien la recibe', async () => {
    seedTeam()
    task({ title: 'Confirmar material', due_time: '09:00' })
    const user = userEvent.setup()
    await renderApp('/seguimientos/t-1')
    const time = await screen.findByLabelText('Hora (opcional)')
    expect(time).toHaveValue('09:00')
    await screen.findByRole('option', { name: /Rosa Recepción Prueba/ })
    await user.clear(time)
    await user.selectOptions(screen.getByLabelText('Responsable'), 'm-rec')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardamos la tarea y le avisamos a Rosa Recepción Prueba.')).toBeInTheDocument()
    expect(fakeDb.tasks[0]).toMatchObject({ due_time: null, assigned_to: 'm-rec', seen_at: null })
  })

  it('desde la ficha: la tarea va ligada al paciente y solo se ofrece a quien lo puede ver', async () => {
    seedTeam()
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1')
    await user.click(await screen.findByRole('link', { name: 'Crear tarea de seguimiento' }))
    expect(await screen.findByRole('link', { name: 'Laura Méndez Prueba' })).toHaveAttribute('href', '/pacientes/p-1')
    await screen.findByRole('option', { name: /Dra\. Karla Vega Prueba/ })
    // El colaborador no es su tratante: no aparece.
    expect(screen.queryByRole('option', { name: /Omar Ortodoncia/ })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Tarea'), 'Llamar para ver cómo sigue')
    await user.selectOptions(screen.getByLabelText('Responsable'), 'm-d1')
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(await screen.findByText('Creamos la tarea y le avisamos a Dra. Karla Vega Prueba.')).toBeInTheDocument()
    expect(fakeDb.tasks[0]).toMatchObject({ patient_id: 'p-1', assigned_to: 'm-d1' })
  })

  it('un doctor no ve «De toda la clínica» ni las tareas de otros', async () => {
    seedTeam()
    task({ title: 'La mía' })
    task({ title: 'De recepción', assigned_to: 'm-rec', created_by: 'u-rec' })
    await renderApp('/seguimientos', { role: 'doctor' })
    const list = await screen.findByRole('list', { name: 'Tareas' })
    expect(within(list).getByText('La mía')).toBeInTheDocument()
    expect(screen.queryByText('De recepción')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'De toda la clínica' })).not.toBeInTheDocument()
  })
})

describe('M8-A · tareas vencidas', () => {
  const yesterday = addDays(today, -1)
  const tomorrow = addDays(today, 1)

  it('vencida: día anterior, o de hoy con la hora ya pasada', () => {
    const t = { status: 'pendiente' as const, due_date: '2026-12-11', due_time: '10:00' }
    expect(isOverdue(t, '2026-12-11', '09:59')).toBe(false)
    expect(isOverdue(t, '2026-12-11', '10:01')).toBe(true)
    expect(isOverdue({ ...t, due_time: null }, '2026-12-11', '23:00')).toBe(false)
    expect(isOverdue({ ...t, due_time: null }, '2026-12-12', '00:01')).toBe(true)
    expect(isOverdue({ ...t, status: 'hecha' as const }, '2026-12-12', '08:00')).toBe(false)
    expect(rescheduleProblem('2026-12-10', '', '2026-12-11', '09:00')).toMatch(/hoy o una fecha posterior/)
    expect(rescheduleProblem('2026-12-11', '08:00', '2026-12-11', '09:00')).toMatch(/no haya pasado/)
    expect(rescheduleProblem('2026-12-11', '', '2026-12-11', '09:00')).toBeNull()
  })

  it('se marca con color y pregunta qué pasó; «Sí, la hice» la cierra', async () => {
    const user = userEvent.setup()
    task({ title: 'Llamar a Laura', due_date: yesterday })
    task({ title: 'Mañana sin prisa', due_date: tomorrow })
    await renderApp('/seguimientos')
    const ask = await screen.findByRole('group', { name: '¿Qué pasó con «Llamar a Laura»?' })
    expect(ask.closest('li')).toHaveAttribute('data-overdue', 'true')
    expect(screen.queryByRole('group', { name: '¿Qué pasó con «Mañana sin prisa»?' })).not.toBeInTheDocument()
    await user.click(within(ask).getByRole('button', { name: 'Sí, la hice' }))
    expect(await screen.findByText('Listo. Marcamos la tarea como hecha.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_task_status', { p_task: 't-1', p_status: 'hecha' })
    await waitFor(() => expect(screen.queryByText('Llamar a Laura')).not.toBeInTheDocument())
  })

  it('«Cambiar fecha» no acepta una fecha pasada y reagenda', async () => {
    const user = userEvent.setup()
    task({ title: 'Mandar radiografía', due_date: yesterday, due_time: '10:00' })
    await renderApp('/seguimientos')
    const ask = await screen.findByRole('group', { name: '¿Qué pasó con «Mandar radiografía»?' })
    await user.click(within(ask).getByRole('button', { name: 'Cambiar fecha' }))
    const date = within(ask).getByLabelText('Nueva fecha')
    await user.clear(date)
    await user.type(date, yesterday)
    await user.click(within(ask).getByRole('button', { name: 'Guardar fecha' }))
    expect(await within(ask).findByText('Elige hoy o una fecha posterior.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('update_task', expect.anything())
    await user.clear(date)
    await user.type(date, tomorrow)
    await user.type(within(ask).getByLabelText('Hora (opcional)'), '11:30')
    await user.click(within(ask).getByRole('button', { name: 'Guardar fecha' }))
    expect(await screen.findByText('Listo. Cambiamos la fecha de la tarea.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('update_task', { p_task: 't-1', p_due_date: tomorrow, p_due_time: '11:30' })
    await waitFor(() => expect(screen.queryByRole('group', { name: '¿Qué pasó con «Mandar radiografía»?' })).not.toBeInTheDocument())
    expect(screen.getByText('Mandar radiografía').closest('li')).not.toHaveAttribute('data-overdue')
  })

  it('«No se hará» pide el motivo y la anula', async () => {
    const user = userEvent.setup()
    task({ title: 'Confirmar pago', due_date: yesterday })
    await renderApp('/seguimientos')
    const ask = await screen.findByRole('group', { name: '¿Qué pasó con «Confirmar pago»?' })
    await user.click(within(ask).getByRole('button', { name: 'No se hará' }))
    await user.click(within(ask).getByRole('button', { name: 'Anular tarea' }))
    expect(await within(ask).findByText('Escribe por qué no se hará.')).toBeInTheDocument()
    await user.type(within(ask).getByLabelText('¿Por qué no se hará?'), 'El paciente ya pagó en recepción')
    await user.click(within(ask).getByRole('button', { name: 'Anular tarea' }))
    expect(await screen.findByText('Listo. Anulamos la tarea.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_task_status', { p_task: 't-1', p_status: 'anulada', p_reason: 'El paciente ya pagó en recepción' })
  })

  it('en Inicio también pregunta qué pasó', async () => {
    const user = userEvent.setup()
    task({ title: 'Revisar presupuesto', due_date: yesterday })
    await renderApp('/')
    const ask = await screen.findByRole('group', { name: '¿Qué pasó con «Revisar presupuesto»?' })
    await user.click(within(ask).getByRole('button', { name: 'Sí, la hice' }))
    expect(await screen.findByText('Listo. Marcamos la tarea como hecha.')).toBeInTheDocument()
  })
})

describe('M8-A · Mi día y campana', () => {
  it('«Tareas de hoy» trae las de hoy y las vencidas, no las futuras; se marcan desde ahí', async () => {
    task({ title: 'Llamar a Laura' })
    task({ title: 'Pendiente de ayer', due_date: addDays(today, -1) })
    task({ title: 'La de la otra semana', due_date: addDays(today, 7) })
    const user = userEvent.setup()
    await renderApp('/')
    const list = await screen.findByRole('list', { name: 'Tareas de hoy' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByText('La de la otra semana')).not.toBeInTheDocument()
    await user.click(within(list).getByRole('checkbox', { name: 'Marcar como hecha: Llamar a Laura' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Tareas de hoy' })).getAllByRole('listitem')).toHaveLength(1))
  })

  it('al aceptar el presupuesto, su recordatorio se cierra solo', async () => {
    seedTeam()
    fakeDb.quotes.push({
      id: 'q-1', tenant_id: TENANT_ID, folio: 3, patient_id: 'p-1', doctor_id: 'm-d1', title: 'Limpieza', status: 'presentado', total: 800, down_payment: 0, installments: 0,
      valid_until: '2026-12-18', notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-11-18T12:00:00Z', created_by: null,
      created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z',
    })
    task({ title: 'Dar seguimiento al presupuesto P-0003', quote_id: 'q-1', patient_id: 'p-1' })
    await renderApp('/seguimientos')
    expect(await screen.findByRole('link', { name: 'Laura Méndez Prueba · Presupuesto P-0003' })).toHaveAttribute('href', '/presupuestos/q-1')
    await fakeSupabase.rpc('set_quote_status', { p_quote: 'q-1', p_status: 'aceptado' })
    expect(fakeDb.tasks[0]).toMatchObject({ status: 'hecha', status_note: 'Presupuesto aceptado' })
  })
})
