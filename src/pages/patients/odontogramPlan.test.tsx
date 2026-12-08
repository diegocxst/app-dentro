import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { OdontogramMark } from '@/lib/odontogram'
import { asCustom, canAddPlan, planGroups, planItems, suggestTreatment, withTreatment } from '@/lib/odontogramPlan'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
  fakeDb.treatments.push(
    { id: 't-res', tenant_id: TENANT_ID, category: 'restauracion', name: 'Resina compuesta', price_mxn: 1200, duration_minutes: 45, is_active: true },
    { id: 't-endo', tenant_id: TENANT_ID, category: 'endodoncia', name: 'Endodoncia molar', price_mxn: 4500, duration_minutes: 90, is_active: true },
    { id: 't-cor', tenant_id: TENANT_ID, category: 'protesis', name: 'Corona de zirconia', price_mxn: 6000, duration_minutes: 60, is_active: true },
  )
  const mark = (id: string, tooth: number, surface: string | null, condition: string, layer = 'plan') =>
    fakeDb.odontogram_entries.push({ id, seq: fakeDb.odontogram_entries.length + 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth, surface, condition, layer, status: 'active',
      treatment_id: null, recorded_member: ME, recorded_at: '2026-12-07T12:00:00Z', void_reason: null, voided_member: null, voided_at: null })
  mark('od-1', 16, 'O', 'resina')
  mark('od-2', 16, 'M', 'resina')
  mark('od-3', 46, null, 'endodoncia')
  mark('od-4', 36, 'O', 'caries', 'finding')
  mark('od-5', 21, null, 'ausente')
}

async function openOdontogram(role: string) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Odontograma' }))
  await screen.findByRole('region', { name: 'Odontograma' })
  return user
}

const m = (id: string, tooth: number, surface: OdontogramMark['surface'], condition: OdontogramMark['condition'], layer: OdontogramMark['layer'] = 'plan', quote: OdontogramMark['quote'] = null): OdontogramMark =>
  ({ id, tooth, surface, condition, layer, treatment_id: null, recorded_at: '', recorded_by: null, quote })

describe('HC-C2a · reglas del plan', () => {
  it('agrupa por pieza y condición, ordena superficies y deja fuera hallazgos y lo ya presupuestado', () => {
    const groups = planGroups([m('a', 16, 'M', 'resina'), m('b', 16, 'O', 'resina'), m('c', 46, null, 'endodoncia'), m('d', 36, 'O', 'caries', 'finding'), m('e', 11, null, 'corona', 'plan', { id: 'q', folio: 3 })])
    expect(groups).toEqual([
      { tooth: 16, condition: 'resina', surfaces: ['O', 'M'], entryIds: ['a', 'b'] },
      { tooth: 46, condition: 'endodoncia', surfaces: [], entryIds: ['c'] },
    ])
  })

  it('sugiere el tratamiento por condición, sin acentos ni mayúsculas', () => {
    const cat = [{ id: '1', name: 'Extracción simple' }, { id: '2', name: 'ENDODONCIA molar' }, { id: '3', name: 'Prótesis removible' }]
    expect(suggestTreatment('extraccion', cat)?.id).toBe('1')
    expect(suggestTreatment('endodoncia', cat)?.id).toBe('2')
    expect(suggestTreatment('protesis', cat)?.id).toBe('3')
    expect(suggestTreatment('corona', cat)).toBeNull()
    expect(suggestTreatment('ausente', cat)).toBeNull()
  })

  it('partidas: con sugerencia toma nombre y precio; sin ella, la condición en $0; cambiar conserva la pieza', () => {
    const cat = [{ id: 't', name: 'Resina compuesta', price_mxn: '1200' }]
    const [a, b] = planItems([{ tooth: 16, condition: 'resina', surfaces: ['O', 'M'], entryIds: ['x', 'y'] }, { tooth: 46, condition: 'corona', surfaces: [], entryIds: ['z'] }], cat)
    expect(a).toEqual({ treatmentId: 't', concept: 'Resina compuesta · 16 OM', note: '', quantity: 1, unitPrice: 1200, planEntries: ['x', 'y'] })
    expect(b).toMatchObject({ treatmentId: null, concept: 'Corona · 46', unitPrice: 0, planEntries: ['z'] })
    expect(withTreatment(b!, { id: 'c', name: 'Corona de zirconia', price_mxn: 6000 })).toMatchObject({ treatmentId: 'c', concept: 'Corona de zirconia · 46', unitPrice: 6000, planEntries: ['z'] })
  })

  it('se agrega a un presupuesto sin aceptar y vigente; caducado o aceptado, no', () => {
    expect(canAddPlan({ status: 'presentado', valid_until: '2026-12-08' }, '2026-12-08')).toBe(true)
    expect(canAddPlan({ status: 'en_duda', valid_until: null }, '2026-12-08')).toBe(true)
    expect(canAddPlan({ status: 'borrador', valid_until: '2026-12-07' }, '2026-12-08')).toBe(false)
    expect(canAddPlan({ status: 'aceptado', valid_until: '2099-12-31' }, '2026-12-08')).toBe(false)
    expect(canAddPlan({ status: 'perdido', valid_until: '2099-12-31' }, '2026-12-08')).toBe(false)
  })

  it('fuera del catálogo: sin tratamiento, «Tratamiento · pieza» en $0 y conserva las marcas', () => {
    expect(asCustom({ treatmentId: 't', concept: 'Resina compuesta · 16 OM', note: '', quantity: 1, unitPrice: 1200, planEntries: ['x'] })).toEqual({
      treatmentId: null, concept: 'Tratamiento · 16 OM', note: '', quantity: 1, unitPrice: 0, planEntries: ['x'], custom: true,
    })
  })
})

describe('HC-C2a · plan → presupuesto', () => {
  it('el doctor crea el presupuesto desde el plan: ya lleno, sin guardar hasta que lo revisa', async () => {
    seed()
    const user = await openOdontogram('doctor')
    const plan = screen.getByRole('region', { name: 'Plan' })
    const list = within(plan).getByRole('list', { name: 'Plan sin presupuesto' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Resina· Primer molar superior derecho (16 OM)',
      'Ausente· Incisivo central superior izquierdo (21)',
      'Endodoncia· Primer molar inferior derecho (46)',
    ])
    await user.click(within(plan).getByRole('button', { name: 'Crear presupuesto con este plan' }))

    expect(await screen.findByText(/Armamos el presupuesto con el plan del odontograma/)).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Resina compuesta · 16 OM')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Endodoncia molar · 46')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ausente · 21')).toBeInTheDocument()
    expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(false)
    // El paciente no se cambia: las marcas son suyas.
    expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument()

    // Sin tratamiento elegido no se guarda.
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))
    expect(await screen.findByText('Elige el tratamiento de cada pieza del odontograma.')).toBeInTheDocument()
    // La ausente se vuelve corona; el precio sale del catálogo.
    await user.selectOptions(screen.getByLabelText('Tratamiento 2 · del odontograma'), 't-cor')
    expect(screen.getByDisplayValue('Corona de zirconia · 21')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))

    await waitFor(() => expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(true))
    const args = fakeSupabase.rpc.mock.calls.find(([fn]) => fn === 'save_quote')![1] as { p_patient: string; p_items: unknown[] }
    expect(args.p_patient).toBe('p-1')
    expect(args.p_items).toEqual([
      { treatment_id: 't-res', concept: 'Resina compuesta · 16 OM', note: '', quantity: 1, unit_price: 1200, plan_entries: ['od-1', 'od-2'] },
      { treatment_id: 't-cor', concept: 'Corona de zirconia · 21', note: '', quantity: 1, unit_price: 6000, plan_entries: ['od-5'] },
      { treatment_id: 't-endo', concept: 'Endodoncia molar · 46', note: '', quantity: 1, unit_price: 4500, plan_entries: ['od-3'] },
    ])
    expect(fakeDb.quote_plan_entries).toHaveLength(4)
  })

  it('lo que ya está en un presupuesto lo dice y no se vuelve a proponer; editar el presupuesto conserva las ligas', async () => {
    seed()
    fakeDb.quotes.push({ id: 'q-1', tenant_id: TENANT_ID, folio: 12, patient_id: 'p-1', doctor_id: ME, attended_by: ME, status: 'borrador', title: 'Plan', total: 2400, down_payment: 0, installments: 0,
      valid_until: '2026-12-31', notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-12-07T12:00:00Z', created_by: 'u-1', created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z' })
    fakeDb.quote_items.push({ id: 'q-1-0', tenant_id: TENANT_ID, quote_id: 'q-1', position: 0, treatment_id: 't-res', concept: 'Resina compuesta · 16 OM', note: '', quantity: 1, unit_price: 2400 })
    fakeDb.quote_plan_entries.push({ tenant_id: TENANT_ID, quote_id: 'q-1', quote_item_id: 'q-1-0', entry_id: 'od-1' }, { tenant_id: TENANT_ID, quote_id: 'q-1', quote_item_id: 'q-1-0', entry_id: 'od-2' })
    const user = await openOdontogram('doctor')
    const plan = screen.getByRole('region', { name: 'Plan' })
    expect(within(plan).queryByText('Resina', { selector: 'span' })).not.toBeInTheDocument()
    expect(within(plan).getByRole('link', { name: 'P-0012' })).toHaveAttribute('href', '/presupuestos/q-1')
    expect(within(plan).getByText(/Resina 16O, Resina 16M/)).toBeInTheDocument()
    // En el panel de la pieza también.
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    expect(within(screen.getByRole('region', { name: 'Pieza seleccionada' })).getAllByText(/En presupuesto P-0012/)).toHaveLength(2)

    // Editar el presupuesto: las marcas siguen ligadas.
    await user.click(within(plan).getByRole('link', { name: 'P-0012' }))
    await user.click(await screen.findByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(true))
    const args = fakeSupabase.rpc.mock.calls.find(([fn]) => fn === 'save_quote')![1] as { p_items: { plan_entries?: string[] }[] }
    expect(args.p_items[0]!.plan_entries).toEqual(['od-1', 'od-2'])
  })

  it('un tratamiento que no está en el catálogo se escribe a mano y se guarda ligado al plan', async () => {
    seed()
    const user = await openOdontogram('doctor')
    await user.click(within(screen.getByRole('region', { name: 'Plan' })).getByRole('button', { name: 'Crear presupuesto con este plan' }))
    await screen.findByDisplayValue('Ausente · 21')
    await user.selectOptions(screen.getByLabelText('Tratamiento 2 · del odontograma'), 'otro')
    expect(screen.getByText(/Escribe el nombre del tratamiento y su precio/)).toBeInTheDocument()
    const concept = screen.getByDisplayValue('Tratamiento · 21')
    await user.clear(concept)
    await user.type(concept, 'Puente Maryland · 21')
    const price = screen.getAllByLabelText('Precio')[1]!
    await user.clear(price)
    await user.type(price, '3500')
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }))
    await waitFor(() => expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(true))
    const args = fakeSupabase.rpc.mock.calls.find(([fn]) => fn === 'save_quote')![1] as { p_items: unknown[] }
    expect(args.p_items[1]).toEqual({ concept: 'Puente Maryland · 21', note: '', quantity: 1, unit_price: 3500, plan_entries: ['od-5'] })
  })

  it('al editar, la partida fuera del catálogo sigue como «Otro» y se puede guardar', async () => {
    seed()
    fakeDb.quotes.push({ id: 'q-2', tenant_id: TENANT_ID, folio: 13, patient_id: 'p-1', doctor_id: ME, attended_by: ME, status: 'borrador', title: 'Plan', total: 3500, down_payment: 0, installments: 0,
      valid_until: '2026-12-31', notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-12-07T12:00:00Z', created_by: 'u-1', created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z' })
    fakeDb.quote_items.push({ id: 'q-2-0', tenant_id: TENANT_ID, quote_id: 'q-2', position: 0, treatment_id: null, concept: 'Puente Maryland · 21', note: '', quantity: 1, unit_price: 3500 })
    fakeDb.quote_plan_entries.push({ tenant_id: TENANT_ID, quote_id: 'q-2', quote_item_id: 'q-2-0', entry_id: 'od-5' })
    const user = userEvent.setup()
    await renderApp('/presupuestos/q-2', { role: 'doctor' })
    expect(await screen.findByLabelText('Tratamiento 1 · del odontograma')).toHaveValue('otro')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(true))
  })

  it('en el panel, el plan sin presupuesto se distingue del que ya está en uno', async () => {
    seed()
    const user = await openOdontogram('doctor')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    const pending = within(panel).getAllByText(/Plan · Sin presupuesto/)
    expect(pending).toHaveLength(2)
    expect(pending[0]).toHaveClass('text-orange-text')
  })

  const quote = (id: string, folio: number, status: string, validUntil: string) =>
    fakeDb.quotes.push({ id, tenant_id: TENANT_ID, folio, patient_id: 'p-1', doctor_id: ME, attended_by: ME, status, title: 'Plan', total: 2400, down_payment: 0, installments: 0,
      valid_until: validUntil, notes: null, lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-12-07T12:00:00Z', created_by: 'u-1', created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z' })

  it('con un presupuesto abierto pregunta dónde va lo pendiente y lo agrega al final del que ya existe', async () => {
    seed()
    quote('q-1', 12, 'presentado', '2099-12-31')
    fakeDb.quote_items.push({ id: 'q-1-0', tenant_id: TENANT_ID, quote_id: 'q-1', position: 0, treatment_id: 't-res', concept: 'Resina compuesta · 16 OM', note: '', quantity: 1, unit_price: 2400 })
    fakeDb.quote_plan_entries.push({ tenant_id: TENANT_ID, quote_id: 'q-1', quote_item_id: 'q-1-0', entry_id: 'od-1' }, { tenant_id: TENANT_ID, quote_id: 'q-1', quote_item_id: 'q-1-0', entry_id: 'od-2' })
    const user = await openOdontogram('doctor')
    const plan = screen.getByRole('region', { name: 'Plan' })
    await user.click(await within(plan).findByRole('button', { name: 'Pasar a presupuesto' }))
    const choice = within(plan).getByRole('group', { name: '¿Dónde agregas lo pendiente del plan?' })
    expect(within(choice).getByRole('button', { name: 'Presupuesto nuevo' })).toBeInTheDocument()
    await user.click(within(choice).getByRole('button', { name: 'Agregar a P-0012' }))

    expect(await screen.findByText(/Agregamos al final lo pendiente del plan/)).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Ausente · 21')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Resina compuesta · 16 OM')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Endodoncia molar · 46')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Tratamiento 2 · del odontograma'), 't-cor')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'save_quote')).toBe(true))
    const args = fakeSupabase.rpc.mock.calls.find(([fn]) => fn === 'save_quote')![1] as { p_quote: string; p_items: { concept: string; plan_entries?: string[] }[] }
    expect(args.p_quote).toBe('q-1')
    expect(args.p_items.map((i) => [i.concept, i.plan_entries])).toEqual([
      ['Resina compuesta · 16 OM', ['od-1', 'od-2']],
      ['Corona de zirconia · 21', ['od-5']],
      ['Endodoncia molar · 46', ['od-3']],
    ])
    expect(fakeDb.quote_plan_entries).toHaveLength(4)
  })

  it('aceptado o caducado no se ofrece: solo presupuesto nuevo', async () => {
    seed()
    quote('q-1', 12, 'aceptado', '2099-12-31')
    quote('q-2', 13, 'presentado', '2026-01-01')
    await openOdontogram('doctor')
    const plan = screen.getByRole('region', { name: 'Plan' })
    expect(await within(plan).findByRole('button', { name: 'Crear presupuesto con este plan' })).toBeInTheDocument()
    expect(within(plan).queryByRole('button', { name: 'Pasar a presupuesto' })).not.toBeInTheDocument()
  })

  it('un presupuesto perdido libera sus marcas', async () => {
    seed()
    fakeDb.quotes.push({ id: 'q-1', tenant_id: TENANT_ID, folio: 12, patient_id: 'p-1', doctor_id: ME, attended_by: ME, status: 'perdido', title: 'Plan', total: 4500, down_payment: 0, installments: 0,
      valid_until: '2026-12-31', notes: null, lost_reason: 'Caro', sent_at: null, last_followup_at: null, status_changed_at: '2026-12-07T12:00:00Z', created_by: 'u-1', created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z' })
    fakeDb.quote_plan_entries.push({ tenant_id: TENANT_ID, quote_id: 'q-1', quote_item_id: 'q-1-0', entry_id: 'od-3' })
    await openOdontogram('doctor')
    const plan = screen.getByRole('region', { name: 'Plan' })
    expect(within(plan).getByText('Endodoncia')).toBeInTheDocument()
    expect(within(plan).queryByText(/En presupuesto/)).not.toBeInTheDocument()
  })

  it('recepción también lo crea; el pasante ve el plan pero no el botón', async () => {
    seed()
    await openOdontogram('reception')
    expect(within(screen.getByRole('region', { name: 'Plan' })).getByRole('button', { name: 'Crear presupuesto con este plan' })).toBeInTheDocument()
  })

  it('el pasante no crea presupuestos desde el plan', async () => {
    seed()
    fakeDb.patients[0]!.primary_doctor_id = ME
    await openOdontogram('doctor_intern')
    const plan = screen.getByRole('region', { name: 'Plan' })
    expect(within(plan).getByText('Endodoncia')).toBeInTheDocument()
    expect(within(plan).queryByRole('button', { name: 'Crear presupuesto con este plan' })).not.toBeInTheDocument()
  })
})
