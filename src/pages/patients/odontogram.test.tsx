import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentFrom, isValidSurface, isValidTooth, surfaceLayout, toothName, toothShape } from '@/lib/odontogram'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
}
async function openOdontogram(role?: 'reception' | 'doctor') {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', role ? { role } : {})
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Odontograma' }))
  await screen.findByRole('region', { name: 'Odontograma' })
  return user
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('HC-C1 · reglas FDI', () => {
  it('superficies por cuadrante y pieza', () => {
    expect(surfaceLayout(16)).toEqual({ top: 'V', bottom: 'P', left: 'D', right: 'M', center: 'O' })
    expect(surfaceLayout(26)).toMatchObject({ left: 'M', right: 'D' })
    expect(surfaceLayout(46)).toEqual({ top: 'L', bottom: 'V', left: 'D', right: 'M', center: 'O' })
    expect(surfaceLayout(31)).toMatchObject({ left: 'M', center: 'I' })
    expect(surfaceLayout(53)).toMatchObject({ bottom: 'P', center: 'I' })
  })

  it('raíces, piezas válidas, superficies válidas y nombres', () => {
    expect(toothShape(16)).toMatchObject({ crown: 'mol', roots: 3, upper: true })
    expect(toothShape(46)).toMatchObject({ crown: 'mol', roots: 2, upper: false })
    expect(toothShape(14).roots).toBe(2)
    expect(toothShape(24).roots).toBe(2)
    expect(toothShape(34).roots).toBe(1)
    expect(toothShape(55)).toMatchObject({ crown: 'mol', temporary: true })
    expect([11, 48, 51, 85].every(isValidTooth)).toBe(true)
    expect([19, 10, 56, 90, 9].some(isValidTooth)).toBe(false)
    expect(isValidSurface(11, 'O')).toBe(false)
    expect(isValidSurface(46, 'I')).toBe(false)
    expect(isValidSurface(36, 'P')).toBe(false)
    expect(isValidSurface(16, 'P')).toBe(true)
    expect(toothName(46)).toBe('Primer molar inferior derecho')
    expect(toothName(51)).toBe('Incisivo central superior derecho (temporal)')
  })

  it('lo vigente: la última marca por superficie y «sano» limpia los hallazgos (no el plan)', () => {
    const e = (seq: number, surface: 'O' | 'D' | null, condition: string, layer = 'finding', status = 'active') =>
      ({ seq, tooth: 46, surface, condition, layer, status }) as Parameters<typeof currentFrom>[0][number]
    const cur = currentFrom([e(1, 'O', 'caries'), e(2, 'O', 'resina'), e(3, 'D', 'caries', 'finding', 'voided'), e(4, null, 'endodoncia', 'plan')])
    expect(cur.map((x) => `${x.layer}:${x.surface ?? '-'}:${x.condition}`).sort()).toEqual(['finding:O:resina', 'plan:-:endodoncia'])
    expect(currentFrom([e(1, 'O', 'caries'), e(2, null, 'endodoncia', 'plan'), e(3, null, 'sano'), e(4, 'D', 'fractura')]).map((x) => x.condition).sort()).toEqual(['endodoncia', 'fractura'])
  })
})

describe('HC-C1 · marcar', () => {
  it('el doctor marca un hallazgo por superficie y un plan de pieza completa', async () => {
    seed()
    const user = await openOdontogram('doctor')
    // Caries es la herramienta inicial; capa Hallazgos.
    await user.click(screen.getAllByRole('button', { name: '46 Distal' })[0]!)
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_odontogram_entries', { p_patient: 'p-1', p_entries: [{ tooth: 46, condition: 'caries', layer: 'finding', surface: 'D' }] })
    expect((await screen.findAllByRole('button', { name: '46 Distal, caries' })).length).toBeGreaterThan(0)

    await user.click(within(screen.getByRole('group', { name: 'Registrar en' })).getByRole('button', { name: 'Plan' }))
    await user.click(within(screen.getByRole('group', { name: 'Condición a marcar' })).getByRole('button', { name: /Endodoncia/ }))
    await user.click(screen.getAllByRole('button', { name: '46 Oclusal' })[0]!)
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_odontogram_entries', { p_patient: 'p-1', p_entries: [{ tooth: 46, condition: 'endodoncia', layer: 'plan' }] })
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    expect(await within(panel).findByText('Endodoncia · pieza completa')).toBeInTheDocument()
    expect(within(panel).getByText('Primer molar inferior derecho', { exact: false })).toBeInTheDocument()
  })

  it('quitar una marca pide motivo y queda en el historial', async () => {
    seed()
    fakeDb.odontogram_entries.push({ id: 'od-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 46, surface: 'D', condition: 'caries', layer: 'finding', status: 'active',
      treatment_id: null, recorded_member: ME, recorded_at: '2026-11-29T12:00:00Z', void_reason: null, voided_member: null, voided_at: null })
    const user = await openOdontogram('doctor')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 46' }))
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    await user.click(within(panel).getByRole('button', { name: 'Quitar caries de la pieza 46' }))
    const dialog = screen.getByRole('region', { name: 'Quitar marca' })
    await user.click(within(dialog).getByRole('radio', { name: 'Otro' }))
    await user.click(within(dialog).getByRole('button', { name: 'Quitar marca' }))
    expect(within(dialog).getByText('Escribe por qué se quita.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Se volvió a revisar' }))
    await user.click(within(dialog).getByRole('button', { name: 'Quitar marca' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('void_odontogram_entry', { p_entry: 'od-1', p_reason: 'Se volvió a revisar' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Quitar marca' })).not.toBeInTheDocument())
    expect(await screen.findByText(/quitada: Se volvió a revisar/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Pieza seleccionada' })).getByText(/Sin marcas vigentes/)).toBeInTheDocument()
  })

  it('tocar otra vez la misma marca la quita (con motivo) y no la repite', async () => {
    seed()
    const user = await openOdontogram('doctor')
    await user.click(screen.getAllByRole('button', { name: '46 Distal' })[0]!)
    const marked = await screen.findAllByRole('button', { name: '46 Distal, caries' })
    await user.click(marked[0]!)
    expect(fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'record_odontogram_entries')).toHaveLength(1)
    const dialog = await screen.findByRole('region', { name: 'Quitar marca' })
    expect(within(dialog).getByRole('heading', { name: 'Quitar caries de la pieza 46 (distal)' })).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: 'Error de captura' })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Quitar marca' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('void_odontogram_entry', { p_entry: 'od-1', p_reason: 'Error de captura' })
    await waitFor(() => expect(screen.queryAllByRole('button', { name: '46 Distal, caries' })).toHaveLength(0))
  })

  it('«Marcar pieza como sana»', async () => {
    seed()
    const user = await openOdontogram('doctor')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 21' }))
    await user.click(screen.getByRole('button', { name: 'Marcar pieza como sana' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_odontogram_entries', { p_patient: 'p-1', p_entries: [{ tooth: 21, condition: 'sano', layer: 'finding' }] })
  })
})

describe('HC-C1 · solo consulta', () => {
  it('recepción lo ve sin herramientas', async () => {
    seed()
    fakeDb.odontogram_entries.push({ id: 'od-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 36, surface: null, condition: 'corona', layer: 'finding', status: 'active',
      treatment_id: null, recorded_member: ME, recorded_at: '2026-11-29T12:00:00Z', void_reason: null, voided_member: null, voided_at: null })
    await openOdontogram('reception')
    expect(screen.getByText(/Tú puedes consultarlo/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Condición a marcar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '46 Distal' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: '46 Distal' }).length).toBeGreaterThan(0)
  })

  it('en el celular se marca en el panel: tocar la pieza la elige y no marca', async () => {
    seed()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !q.includes('min-width: 768px'), media: q, addEventListener: () => {}, removeEventListener: () => {} }))
    const user = await openOdontogram('doctor')
    expect(screen.getByText(/toca la pieza y marca en el círculo grande/)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Condición a marcar' })).toBeInTheDocument()
    // En las arcadas las superficies no son botones: desplazarlas no marca nada.
    expect(screen.queryByRole('button', { name: '46 Distal' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 46' }))
    const panel = screen.getByRole('region', { name: 'Pieza seleccionada' })
    expect(within(panel).getByText('Herramienta: Caries · Hallazgos')).toBeInTheDocument()
    expect(fakeSupabase.rpc.mock.calls.some(([fn]) => fn === 'record_odontogram_entries')).toBe(false)
    await user.click(within(panel).getByRole('button', { name: '46 Distal' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_odontogram_entries', { p_patient: 'p-1', p_entries: [{ tooth: 46, condition: 'caries', layer: 'finding', surface: 'D' }] })
  })

  it('recepción en el celular solo consulta', async () => {
    seed()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !q.includes('min-width: 768px'), media: q, addEventListener: () => {}, removeEventListener: () => {} }))
    await openOdontogram('reception')
    expect(screen.queryByText(/toca la pieza y marca/)).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Condición a marcar' })).not.toBeInTheDocument()
  })
})
