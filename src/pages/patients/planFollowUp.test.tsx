import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { cleanNote, keepPending, noteProblem, planItemLabel } from '@/lib/evolutionNotes'
import { currentFrom, toothState } from '@/lib/odontogram'
import { planGroups } from '@/lib/odontogramPlan'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
  fakeDb.treatments.push({ id: 't-res', tenant_id: TENANT_ID, category: 'restauracion', name: 'Resina compuesta', price_mxn: 1200, duration_minutes: 45, is_active: true })
}
const mark = (id: string, seq: number, extra: Record<string, unknown>) =>
  fakeDb.odontogram_entries.push({ id, seq, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 46, surface: 'O', condition: 'resina', layer: 'plan', status: 'active',
    treatment_id: null, recorded_member: ME, recorded_at: `2026-12-0${seq}T12:00:00Z`, void_reason: null, voided_member: null, voided_at: null, ...extra })
const calls = (fn: string) => fakeSupabase.rpc.mock.calls.filter(([f]) => f === fn)

async function openTab(tab: 'Notas de evolución' | 'Odontograma', role = 'doctor') {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: tab }))
  if (tab === 'Odontograma') await screen.findByRole('region', { name: 'Odontograma' })
  else await screen.findByRole('heading', { name: 'Notas de evolución' })
  return user
}

describe('HC-D2a · reglas', () => {
  it('lo realizado ocupa el lugar del hallazgo y sale del plan', () => {
    type E = Parameters<typeof currentFrom>[0][number]
    const e = (seq: number, condition: string, layer: string, status: string, at: string, done_at?: string) =>
      ({ seq, tooth: 46, surface: 'O', condition, layer, status, recorded_at: at, done_at }) as E
    const cur = currentFrom([e(1, 'caries', 'finding', 'active', '2026-12-01'), e(2, 'resina', 'plan', 'done', '2026-12-02', '2026-12-05')])
    expect(cur.map((x) => `${x.condition}:${x.status}`)).toEqual(['resina:done'])
    // Una caries nueva después de lo realizado vuelve a ser lo vigente.
    expect(currentFrom([e(2, 'resina', 'plan', 'done', '2026-12-02', '2026-12-05'), e(3, 'caries', 'finding', 'active', '2026-12-08')]).map((x) => x.condition)).toEqual(['caries'])
    // Lo reabierto no cuenta.
    expect(currentFrom([e(2, 'resina', 'plan', 'reopened', '2026-12-02', '2026-12-05')])).toEqual([])

    const done = { id: 'a', tooth: 46, surface: 'O' as const, condition: 'resina' as const, layer: 'plan' as const, treatment_id: null, recorded_at: '', recorded_by: null, status: 'done' as const }
    expect(toothState([done], 46).surfaces.O?.finding?.id).toBe('a')
    expect(toothState([done], 46).surfaces.O?.plan).toBeUndefined()
    expect(planGroups([done])).toEqual([])
  })

  it('la nota guarda el plan sin repetir y avisa lo que ya no está pendiente', () => {
    expect(cleanNote({ plan: ['a', 'b', 'a'] }).plan).toEqual(['a', 'b'])
    expect(cleanNote({ plan: [] }).plan).toBeUndefined()
    expect(noteProblem({ plan: ['a', 'a'] })).toMatch(/sin repetir/)
    expect(keepPending(['a', 'x'], ['a', 'b'])).toEqual({ plan: ['a'], dropped: 1 })
    expect(keepPending(null, ['a'])).toEqual({ plan: [], dropped: 0 })
    expect(planItemLabel({ tooth: 46, surface: 'O', condition: 'resina', treatment_name: 'Resina compuesta' })).toBe('Resina (Resina compuesta) · 46 oclusal')
    expect(planItemLabel({ tooth: 16, surface: null, condition: 'endodoncia', treatment_name: null })).toBe('Endodoncia · 16')
  })
})

describe('HC-D2a · realizado desde la nota', () => {
  it('el doctor elige el plan en la nota y al firmar queda realizado', async () => {
    seed()
    mark('od-1', 1, { treatment_id: 't-res' })
    mark('od-2', 2, { tooth: 16, surface: null, condition: 'endodoncia' })
    const user = await openTab('Notas de evolución')
    await user.click(screen.getByRole('button', { name: 'Nueva nota' }))
    const form = screen.getByRole('region', { name: 'Nueva nota' })
    expect(within(form).getByText('Plan del odontograma que hiciste en esta atención')).toBeInTheDocument()
    await user.click(within(form).getByRole('checkbox', { name: 'Resina (Resina compuesta) · 46 oclusal' }))
    await user.type(within(form).getByLabelText('Procedimiento realizado'), 'Resina oclusal')
    await user.type(within(form).getByLabelText('Evolución clínica'), 'Sin dolor')
    await user.click(within(form).getByRole('button', { name: 'Guardar y firmar' }))

    expect(await screen.findByText(/Firmamos la nota/)).toBeInTheDocument()
    expect(calls('save_evolution_note')[0]?.[1]).toMatchObject({ p_content: { plan: ['od-1'] } })
    expect(fakeDb.odontogram_entries.find((e) => e.id === 'od-1')).toMatchObject({ status: 'done', evolution_note_id: 'ev-1', done_member: ME })
    expect(fakeDb.odontogram_entries.find((e) => e.id === 'od-2')?.status).toBe('active')
    const card = screen.getByRole('article')
    expect(within(card).getByText('Plan realizado')).toBeInTheDocument()
    expect(within(card).getByText('Resina (Resina compuesta) · 46 oclusal')).toBeInTheDocument()
  })

  it('en borrador el odontograma no cambia y la nota dice qué se marcará', async () => {
    seed()
    mark('od-1', 1, {})
    const user = await openTab('Notas de evolución')
    await user.click(screen.getByRole('button', { name: 'Nueva nota' }))
    const form = screen.getByRole('region', { name: 'Nueva nota' })
    await user.click(within(form).getByRole('checkbox', { name: 'Resina · 46 oclusal' }))
    await user.type(within(form).getByLabelText('Procedimiento realizado'), 'Resina')
    await user.click(within(form).getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByText('Guardamos el borrador de la nota.')).toBeInTheDocument()
    expect(fakeDb.odontogram_entries[0]?.status).toBe('active')
    expect(within(screen.getByRole('article')).getByText('Plan que se marca como realizado al firmar')).toBeInTheDocument()
  })

  it('si lo elegido ya no está pendiente, lo avisa y lo quita al editar', async () => {
    seed()
    mark('od-1', 1, { status: 'voided', void_reason: 'Error de captura', voided_member: ME, voided_at: '2026-12-02T00:00:00Z' })
    fakeDb.evolution_notes.push({ id: 'ev-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', status: 'draft', content: { procedimiento: 'Resina', plan: ['od-1'] },
      appointment_id: null, treatment_id: null, author_member: ME, attended_at: '2026-12-03T15:00:00Z', updated_at: '2026-12-03T15:00:00Z',
      signed_at: null, signer_name: null, signer_license: null, content_sha256: null })
    const user = await openTab('Notas de evolución')
    const card = screen.getByRole('article')
    expect(within(card).getByText(/ya no está pendiente \(edita la nota\)/)).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Editar' }))
    const form = screen.getByRole('region', { name: 'Editar nota' })
    expect(within(form).getByText(/Un tratamiento que habías elegido ya no está pendiente/)).toBeInTheDocument()
    await user.type(within(form).getByLabelText('Evolución clínica'), 'Bien')
    await user.click(within(form).getByRole('button', { name: 'Guardar y firmar' }))
    expect(await screen.findByText(/Firmamos la nota/)).toBeInTheDocument()
    expect((calls('save_evolution_note')[0]?.[1] as { p_content: { plan?: string[] } }).p_content.plan).toBeUndefined()
  })
})

describe('HC-D2a · odontograma', () => {
  const seedDone = () => {
    seed()
    mark('od-1', 1, { layer: 'finding', condition: 'caries' })
    mark('od-2', 2, { status: 'done', evolution_note_id: 'ev-1', done_member: ME, done_at: '2026-12-05T12:00:00Z' })
  }

  it('lo realizado se ve como trabajo hecho y se reabre con motivo', async () => {
    seedDone()
    const user = await openTab('Odontograma')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 46' }))
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    expect(within(panel).getByText(/Realizado · .* · desde una nota de evolución/)).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Quitar caries de la pieza 46' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Plan' })).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Reabrir resina de la pieza 46' }))
    const dialog = screen.getByRole('region', { name: 'Reabrir lo realizado' })
    await user.click(within(dialog).getByRole('radio', { name: 'Otro' }))
    await user.click(within(dialog).getByRole('button', { name: 'Reabrir' }))
    expect(within(dialog).getByText('Escribe por qué se reabre.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Se marcó por error' }))
    await user.click(within(dialog).getByRole('button', { name: 'Reabrir' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('reopen_odontogram_entry', { p_entry: 'od-2', p_reason: 'Se marcó por error' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Reabrir lo realizado' })).not.toBeInTheDocument())
    expect(await screen.findByText(/reabierto .*: Se marcó por error/)).toBeInTheDocument()
    expect(fakeDb.odontogram_entries.find((e) => e.id === 'od-2')?.status).toBe('reopened')
    // Vuelve la caries y la resina queda pendiente en el plan.
    const after = screen.getByRole('region', { name: 'Pieza seleccionada' })
    expect(within(after).getByRole('button', { name: 'Quitar caries de la pieza 46' })).toBeInTheDocument()
    expect(within(after).getByText(/Plan · Sin presupuesto/)).toBeInTheDocument()
  })

  it('recepción ve lo realizado pero no lo reabre', async () => {
    seedDone()
    const user = await openTab('Odontograma', 'reception')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 46' }))
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    expect(within(panel).getByText(/Realizado/)).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: /Reabrir/ })).not.toBeInTheDocument()
  })
})
