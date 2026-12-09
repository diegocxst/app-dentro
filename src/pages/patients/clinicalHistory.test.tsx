import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { alertsFrom, getIn, isMinor, missingFields, missingForValidation, recordLabel, sameContent, setIn, showsGineco } from '@/lib/clinicalHistory'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`
const TODAY = new Date('2026-11-30T12:00:00')

function seed(over: Record<string, unknown> = {}) {
  fakeDb.patients.push({
    id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino', curp: null, address: null,
    occupation: null, marital_status: null, emergency_name: null, emergency_phone: null, guardian_name: null, guardian_relationship: null, guardian_phone: null, ...over,
  })
}
async function openHistory(role?: 'reception' | 'doctor' | 'owner') {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', role ? { role } : {})
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await screen.findByRole('region', { name: 'Estado de la historia' })
  return user
}

describe('HC-A1 · reglas', () => {
  it('lee y escribe por ruta sin tocar el original; undefined deja «sin respuesta»', () => {
    const a = { farmacos: { anticoagulantes: true } }
    const b = setIn(a, ['farmacos', 'anestesia', 'si'], false)
    expect(getIn(b, ['farmacos', 'anestesia', 'si'])).toBe(false)
    expect(a).toEqual({ farmacos: { anticoagulantes: true } })
    expect(setIn(b, ['farmacos', 'anticoagulantes'], undefined)).toEqual({ farmacos: { anestesia: { si: false } } })
  })

  it('expediente, menores, gineco y lo que falta para validar', () => {
    expect(recordLabel(7)).toBe('EXP-0007')
    expect(isMinor('2015-01-01', TODAY)).toBe(true)
    expect(showsGineco('intersexual', '2010-01-01', TODAY)).toBe(true)
    expect(showsGineco('femenino', '2020-01-01', TODAY)).toBe(false)
    expect(showsGineco('masculino', '1990-01-01', TODAY)).toBe(false)
    const minor = { birth_date: '2015-01-01', sex: 'masculino' as const, phone_e164: '+525511112222', guardian_name: null, guardian_relationship: null, guardian_phone: null }
    expect(missingForValidation({ motivo: { texto: 'Dolor' }, farmacos: { anticoagulantes: false, anestesia: { si: false } } }, minor, TODAY)).toEqual(['Datos del tutor'])
    expect(missingForValidation({}, { ...minor, birth_date: '1990-01-01', sex: null }, TODAY)).toEqual([
      'Motivo de consulta', '¿Toma anticoagulantes o bifosfonatos?', '¿Reacciones a anestésicos locales?', 'Sexo',
    ])
  })

  it('sin cambios: ignora el orden, los textos vacíos y los grupos vacíos', () => {
    const saved = { motivo: { texto: 'Dolor' }, farmacos: { anticoagulantes: false } }
    expect(sameContent(saved, { farmacos: { anticoagulantes: false }, motivo: { texto: 'Dolor', inicio: '' }, gineco: {} })).toBe(true)
    expect(sameContent(saved, { ...saved, motivo: { texto: 'Dolor fuerte' } })).toBe(false)
    expect(sameContent(saved, { ...saved, farmacos: { anticoagulantes: true } })).toBe(false)
  })

  it('alertas como la base', () => {
    expect(alertsFrom({
      farmacos: { alergias: [{ a_que: 'Penicilina', reaccion: 'ronchas' }], anticoagulantes: true, anestesia: { si: true, cual: 'taquicardia' } },
      gineco: { embarazo: true, semanas: 12, lactancia: false },
      patologicos: { diabetes: true, hipertension: false },
    }).map((a) => a.label)).toEqual([
      'Alergia: Penicilina (ronchas)', 'Toma anticoagulantes o bifosfonatos', 'Reacción a anestésicos: taquicardia', 'Embarazo (12 semanas)', 'Diabetes',
    ])
  })
})

describe('HC-A1 · precaptura y validación', () => {
  it('recepción precaptura: queda sin validar y la ficha muestra las alertas', async () => {
    seed()
    const user = await openHistory('reception')
    expect(screen.getByText('Sin capturar')).toBeInTheDocument()
    expect(screen.getByText('EXP-0001')).toBeInTheDocument()
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.type(within(form).getByLabelText('Qué le pasa al paciente (obligatorio)'), 'Dolor en muela')
    const anticoag = within(form).getByRole('group', { name: /¿Toma anticoagulantes o bifosfonatos\?/ })
    await user.click(within(anticoag).getByRole('radio', { name: 'Sí' }))
    await user.click(within(form).getByRole('button', { name: 'Agregar alergia' }))
    await user.type(within(form).getByLabelText('A qué'), 'Penicilina')
    expect(within(form).queryByRole('button', { name: 'Guardar y validar' })).not.toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Guardar precaptura' }))

    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_clinical_history', expect.objectContaining({
      p_patient: 'p-1', p_validate: false,
      p_content: { motivo: { texto: 'Dolor en muela' }, farmacos: { anticoagulantes: true, alergias: [{ a_que: 'Penicilina' }] } },
    }))
    expect(await screen.findByText('Sin validar', { selector: 'span' })).toBeInTheDocument()
    const bar = await screen.findByRole('region', { name: 'Alertas médicas' })
    expect(within(bar).getByText('Alergia: Penicilina')).toBeInTheDocument()
    expect(within(bar).getByText('Toma anticoagulantes o bifosfonatos')).toBeInTheDocument()
    expect(screen.getByText('Un doctor o la dueña la validan antes de usarla en el sillón.')).toBeInTheDocument()
  })

  it('el doctor valida la precaptura; sin un dato obligatorio dice qué falta', async () => {
    seed({ sex: null })
    fakeDb.clinical_history_versions.push({ id: 'v-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, captured_member: null, validated_member: null,
      created_at: '2026-11-29T12:00:00Z', validated_at: null, content: { motivo: { texto: 'Revisión' }, farmacos: { anticoagulantes: false, anestesia: { si: false } } } })
    await openHistory('doctor')
    expect(screen.getByText('Para validar falta: Sexo. Elige el sexo en Identificación y pulsa «Guardar identificación».')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Validar' })).not.toBeInTheDocument()
  })

  it('con todo completo, «Validar» crea una versión validada', async () => {
    seed()
    fakeDb.clinical_history_versions.push({ id: 'v-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, captured_member: null, validated_member: null,
      created_at: '2026-11-29T12:00:00Z', validated_at: null, content: { motivo: { texto: 'Revisión' }, farmacos: { anticoagulantes: false, anestesia: { si: false } } } })
    const user = await openHistory('doctor')
    await user.click(screen.getByRole('button', { name: 'Validar' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('validate_clinical_history', { p_patient: 'p-1' })
    expect(await screen.findByText('Validada')).toBeInTheDocument()
    expect(fakeDb.clinical_history_versions).toHaveLength(2)
  })

  it('el doctor guarda y valida en un paso; gineco solo con sexo femenino o intersexual', async () => {
    seed()
    const user = await openHistory('doctor')
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    expect(within(form).getByRole('heading', { name: 'Gineco-obstétricos' })).toBeInTheDocument()
    await user.type(within(form).getByLabelText('Qué le pasa al paciente (obligatorio)'), 'Limpieza')
    await user.click(within(within(form).getByRole('group', { name: /anticoagulantes/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(screen.getByText('Para validar falta: ¿Reacciones a anestésicos locales?.')).toBeInTheDocument()
    await user.click(within(within(form).getByRole('group', { name: /anestésicos/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_clinical_history', expect.objectContaining({ p_validate: true }))
    expect(await screen.findByText('Validada')).toBeInTheDocument()
  })

  it('guardar y validar avisa en verde; sin cambios no crea otra versión y lo dice', async () => {
    seed()
    const user = await openHistory('doctor')
    let form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.type(within(form).getByLabelText('Qué le pasa al paciente (obligatorio)'), 'Limpieza')
    await user.click(within(within(form).getByRole('group', { name: /anticoagulantes/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(within(form).getByRole('group', { name: /anestésicos/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(await screen.findByText('Validada')).toBeInTheDocument()
    const ok = await screen.findByText('Guardamos y validamos la historia clínica.')
    expect(ok.closest('[role="status"]')).toHaveClass('bg-success-soft')
    expect(fakeDb.clinical_history_versions).toHaveLength(1)
    // Otra vez sin cambios: no se guarda y avisa.
    form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(await screen.findByText('La historia ya estaba guardada y validada. No hay cambios nuevos.')).toBeInTheDocument()
    expect(fakeDb.clinical_history_versions).toHaveLength(1)
    expect(fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'save_clinical_history')).toHaveLength(1)
    // Escribir y borrar lo mismo tampoco cuenta como cambio.
    const motivo = within(form).getByLabelText('Qué le pasa al paciente (obligatorio)')
    await user.type(motivo, 'x')
    expect(screen.queryByText(/No hay cambios nuevos/)).not.toBeInTheDocument()
    await user.type(motivo, '{Backspace}')
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(await screen.findByText('La historia ya estaba guardada y validada. No hay cambios nuevos.')).toBeInTheDocument()
    expect(fakeDb.clinical_history_versions).toHaveLength(1)
  })

  it('sin cambios pero sin validar: «Guardar y validar» solo valida', async () => {
    seed()
    fakeDb.clinical_history_versions.push({ id: 'v-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, captured_member: null, validated_member: null,
      created_at: '2026-11-29T12:00:00Z', validated_at: null, content: { motivo: { texto: 'Revisión' }, farmacos: { anticoagulantes: false, anestesia: { si: false } } } })
    const user = await openHistory('doctor')
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(await screen.findByText('Validada')).toBeInTheDocument()
    expect(await screen.findByText('Guardamos y validamos la historia clínica.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('validate_clinical_history', { p_patient: 'p-1' })
    expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_clinical_history')).toBe(false)
  })

  it('el sexo elegido sin «Guardar identificación» cuenta al validar: se guarda primero', async () => {
    seed({ sex: null })
    const user = await openHistory('doctor')
    const identity = screen.getByRole('region', { name: 'Identificación' })
    await user.selectOptions(within(identity).getByLabelText('Sexo (obligatorio)'), 'femenino')
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.type(within(form).getByLabelText('Qué le pasa al paciente (obligatorio)'), 'Limpieza')
    await user.click(within(within(form).getByRole('group', { name: /anticoagulantes/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(within(form).getByRole('group', { name: /anestésicos/ })).getByRole('radio', { name: 'No' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(await screen.findByText('Validada')).toBeInTheDocument()
    const calls = fakeSupabase.rpc.mock.calls.map(([fn]) => fn)
    expect(calls.indexOf('set_patient_identity')).toBeGreaterThan(-1)
    expect(calls.indexOf('set_patient_identity')).toBeLessThan(calls.indexOf('save_clinical_history'))
    expect(fakeDb.patients[0]).toMatchObject({ sex: 'femenino' })
    expect(screen.queryByText(/Para validar falta/)).not.toBeInTheDocument()
  })

  it('«Para validar falta» flota junto a los botones de guardar', async () => {
    seed()
    const user = await openHistory('doctor')
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    const floating = within(form).getByTestId('history-floating-error')
    expect(floating).toHaveTextContent(/^Para validar falta: Motivo de consulta/)
    // Va dentro de la barra fija, justo antes de los botones.
    expect(floating.parentElement).toHaveClass('sticky')
    expect(floating.nextElementSibling).toContainElement(within(form).getByRole('button', { name: 'Guardar y validar' }))
  })

  it('lo que falta trae el campo que se marca', () => {
    expect(missingFields({}, { birth_date: null, sex: null, phone_e164: null, guardian_name: null, guardian_relationship: null, guardian_phone: null }, TODAY).map((m) => m.key)).toEqual([
      'motivo', 'anticoagulantes', 'anestesia', 'nacimiento', 'sexo', 'telefono',
    ])
  })

  it('al intentar validar con faltantes: «Para validar falta» y los campos quedan marcados hasta llenarlos', async () => {
    seed({ sex: null, phone_e164: null })
    const user = await openHistory('doctor')
    const form = screen.getByRole('form', { name: 'Antecedentes' })
    const motivo = within(form).getByLabelText('Qué le pasa al paciente (obligatorio)')
    expect(motivo).not.toHaveAttribute('aria-invalid')
    await user.click(within(form).getByRole('button', { name: 'Guardar y validar' }))
    expect(within(form).getByText(
      'Para validar falta: Motivo de consulta, ¿Toma anticoagulantes o bifosfonatos?, ¿Reacciones a anestésicos locales?, Sexo, Teléfono. Elige el sexo en Identificación y pulsa «Guardar identificación».',
    )).toBeInTheDocument()
    expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_clinical_history')).toBe(false)
    // Marcados: el motivo, los dos Sí/No obligatorios, el sexo y el aviso de la ficha (teléfono).
    expect(motivo).toHaveAttribute('aria-invalid', 'true')
    expect(within(form).getByRole('group', { name: /anticoagulantes.*Falta para validar/ })).toHaveAttribute('aria-invalid', 'true')
    expect(within(form).getByRole('group', { name: /anestésicos.*Falta para validar/ })).toBeInTheDocument()
    const identity = screen.getByRole('region', { name: 'Identificación' })
    expect(within(identity).getByLabelText('Sexo (obligatorio)')).toHaveAttribute('aria-invalid', 'true')
    expect(within(identity).getByText('Elige el sexo en Identificación y pulsa «Guardar identificación».')).toBeInTheDocument()
    expect(within(identity).getByRole('button', { name: 'Guardar identificación' })).toHaveClass('bg-lavender')
    expect(within(identity).getByText(/Para validar falta en la ficha: teléfono/)).toBeInTheDocument()
    // Al llenarlo se quita la marca.
    await user.type(motivo, 'Dolor')
    expect(motivo).not.toHaveAttribute('aria-invalid')
    await user.click(within(within(form).getByRole('group', { name: /anticoagulantes/ })).getByRole('radio', { name: 'No' }))
    expect(within(form).getByRole('group', { name: /anticoagulantes/ })).not.toHaveAttribute('aria-invalid')
  })

  it('el estado avisa lo que falta y «Ver lo que falta» marca los campos', async () => {
    seed({ sex: null })
    fakeDb.clinical_history_versions.push({ id: 'v-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, captured_member: null, validated_member: null,
      created_at: '2026-11-29T12:00:00Z', validated_at: null, content: { motivo: { texto: 'Revisión' }, farmacos: { anticoagulantes: false, anestesia: { si: false } } } })
    const user = await openHistory('doctor')
    const identity = screen.getByRole('region', { name: 'Identificación' })
    expect(within(identity).getByLabelText('Sexo (obligatorio)')).not.toHaveAttribute('aria-invalid')
    await user.click(screen.getByRole('button', { name: 'Ver lo que falta' }))
    expect(within(identity).getByLabelText('Sexo (obligatorio)')).toHaveAttribute('aria-invalid', 'true')
  })

  it('sin sexo femenino no aparecen los gineco-obstétricos', async () => {
    seed({ sex: 'masculino' })
    await openHistory('doctor')
    expect(screen.queryByRole('heading', { name: 'Gineco-obstétricos' })).not.toBeInTheDocument()
  })
})

describe('HC-A1 · identificación', () => {
  it('menor de edad: el tutor es obligatorio', async () => {
    seed({ birth_date: '2016-03-01', sex: null })
    const user = await openHistory('reception')
    const card = screen.getByRole('region', { name: 'Identificación' })
    await user.selectOptions(within(card).getByLabelText('Sexo (obligatorio)'), 'masculino')
    await user.click(within(card).getByRole('button', { name: 'Guardar identificación' }))
    expect(within(card).getByText('Es menor de edad: escribe nombre, parentesco y teléfono del tutor.')).toBeInTheDocument()
    await user.type(within(card).getByLabelText('Tutor (obligatorio: es menor de edad)'), 'Madre Prueba')
    await user.type(within(card).getByLabelText('Parentesco del tutor (obligatorio)'), 'Madre')
    await user.type(within(card).getByLabelText('Teléfono del tutor (obligatorio)'), '55 1111 2222')
    await user.click(within(card).getByRole('button', { name: 'Guardar identificación' }))
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_patient_identity', expect.objectContaining({
      p_patient: 'p-1', p_sex: 'masculino', p_guardian_name: 'Madre Prueba', p_guardian_relationship: 'Madre', p_guardian_phone: '+525511112222',
    })))
    expect(fakeDb.patients[0]).toMatchObject({ sex: 'masculino', guardian_name: 'Madre Prueba' })
  })

  it('una CURP mal escrita no se manda', async () => {
    seed()
    const user = await openHistory('reception')
    const card = screen.getByRole('region', { name: 'Identificación' })
    await user.type(within(card).getByLabelText('CURP (opcional)'), 'ABC123')
    await user.click(within(card).getByRole('button', { name: 'Guardar identificación' }))
    expect(within(card).getByText('Revisa la CURP: son 18 caracteres.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('set_patient_identity', expect.anything())
  })
})
