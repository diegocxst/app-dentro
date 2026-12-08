import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { endOfLocalDay, perioFlag, perioSummary, perioText, validPerio, type PerioEntry } from '@/lib/odontogram'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
}
const mark = (id: string, tooth: number, surface: string | null, condition: string, recordedAt: string, voidedAt: string | null = null) =>
  fakeDb.odontogram_entries.push({ id, seq: fakeDb.odontogram_entries.length + 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth, surface, condition, layer: 'finding',
    status: voidedAt ? 'voided' : 'active', treatment_id: null, recorded_member: ME, recorded_at: recordedAt, void_reason: voidedAt ? 'Error de captura' : null, voided_member: voidedAt ? ME : null, voided_at: voidedAt })
const perio = (tooth: number, probing: number, bleeding: boolean, mobility: number, recordedAt: string) =>
  fakeDb.perio_entries.push({ id: `pe-${fakeDb.perio_entries.length + 1}`, seq: fakeDb.perio_entries.length + 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth,
    probing_max_mm: probing, bleeding, mobility, recorded_member: ME, recorded_at: recordedAt })

async function openOdontogram(role: string) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Odontograma' }))
  await screen.findByRole('region', { name: 'Odontograma' })
  return user
}
const perioCalls = () => fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'record_perio_entries')

describe('HC-C2b · reglas del periodonto', () => {
  const e = (probing_max_mm: number, bleeding = false, mobility = 0) => ({ probing_max_mm, bleeding, mobility })
  it('se señala con sondaje ≥ 4 mm, sangrado o movilidad', () => {
    expect(perioFlag(e(3))).toBe(false)
    expect(perioFlag(e(4))).toBe(true)
    expect(perioFlag(e(2, true))).toBe(true)
    expect(perioFlag(e(2, false, 1))).toBe(true)
    expect(perioText(e(5, true, 2))).toBe('5 mm · sangrado · movilidad II')
    expect(perioText(e(2))).toBe('2 mm')
  })

  it('resumen y validación como la base', () => {
    const list = [e(5, true), e(6), e(2, false, 3), e(3)].map((x, i) => ({ ...x, tooth: 11 + i, recorded_at: '', recorded_by: null })) as PerioEntry[]
    expect(perioSummary(list)).toBe('2 piezas con sondaje ≥ 4 mm · 1 con sangrado · 1 con movilidad')
    expect(perioSummary([list[3]!])).toBeNull()
    expect(validPerio({ tooth: 16, probing_max_mm: 15, bleeding: false, mobility: 3 })).toBe(true)
    expect(validPerio({ tooth: 16, probing_max_mm: 16, bleeding: false, mobility: 0 })).toBe(false)
    expect(validPerio({ tooth: 19, probing_max_mm: 2, bleeding: false, mobility: 0 })).toBe(false)
    expect(validPerio({ tooth: 16, probing_max_mm: 2, bleeding: false, mobility: 4 })).toBe(false)
  })

  it('«Ver al» corta al final del día local', () => {
    expect(new Date(endOfLocalDay('2026-01-10')).getTime()).toBe(new Date(2026, 0, 11).getTime())
    expect(new Date(endOfLocalDay('2026-12-31')).getTime()).toBe(new Date(2027, 0, 1).getTime())
  })
})

describe('HC-C2b · periodonto', () => {
  it('el doctor lo captura en el panel; la pieza se señala y aparece el resumen', async () => {
    seed()
    const user = await openOdontogram('doctor')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    const section = screen.getByRole('region', { name: 'Periodonto de la pieza 16' })
    expect(within(section).getByText('Sin capturar.')).toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: 'Guardar periodonto' }))
    expect(within(section).getByText('Elige el sondaje máximo.')).toBeInTheDocument()
    await user.selectOptions(within(section).getByLabelText('Sondaje máx.'), '5')
    await user.click(within(section).getByLabelText('Sangrado al sondaje'))
    await user.click(within(section).getByRole('button', { name: 'Guardar periodonto' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_perio_entries', { p_patient: 'p-1', p_entries: [{ tooth: 16, probing_max_mm: 5, bleeding: true, mobility: 0 }] })
    expect(await screen.findByText('Pieza 16, periodonto: 5 mm · sangrado')).toBeInTheDocument()
    expect(screen.getByText(/Periodonto: 1 pieza con sondaje ≥ 4 mm · 1 con sangrado/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Periodonto de la pieza 16' })).getByText(/^5 mm · sangrado/)).toBeInTheDocument()
  })

  it('capturar otra vez es una versión: lo vigente cambia y el historial conserva lo anterior', async () => {
    seed()
    perio(16, 3, false, 0, '2026-11-10T12:00:00Z')
    const user = await openOdontogram('doctor')
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    const section = screen.getByRole('region', { name: 'Periodonto de la pieza 16' })
    expect(within(section).getByLabelText('Sondaje máx.')).toHaveValue('3')
    await user.selectOptions(within(section).getByLabelText('Movilidad'), '2')
    await user.click(within(section).getByRole('button', { name: 'Guardar periodonto' }))
    await waitFor(() => expect(fakeDb.perio_entries).toHaveLength(2))
    const list = await screen.findByRole('list', { name: 'Capturas del periodonto de la pieza 16' })
    const items = within(list).getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(items).toHaveLength(2)
    expect(items[0]).toMatch(/^3 mm · movilidad II · /)
    expect(items[1]).toMatch(/^3 mm · 10 nov 2026/)
  })

  it('tabla rápida: solo manda las piezas que cambiaron, en una captura', async () => {
    seed()
    perio(11, 2, false, 0, '2026-11-10T12:00:00Z')
    const user = await openOdontogram('doctor')
    const table = screen.getByRole('region', { name: 'Periodonto' })
    await user.click(within(table).getByRole('button', { name: 'Capturar boca completa' }))
    expect(within(table).getByLabelText('Sondaje de la pieza 11')).toHaveValue('2')
    await user.selectOptions(within(table).getByLabelText('Sondaje de la pieza 16'), '3')
    await user.selectOptions(within(table).getByLabelText('Sondaje de la pieza 46'), '6')
    await user.selectOptions(within(table).getByLabelText('Movilidad de la pieza 46'), '2')
    await user.click(within(table).getByLabelText('Sangrado de la pieza 36'))
    await user.click(within(table).getByRole('button', { name: 'Guardar periodonto (2 piezas)' }))
    expect(within(table).getByText('Elige el sondaje máximo de cada pieza que capturaste.')).toBeInTheDocument()
    await user.selectOptions(within(table).getByLabelText('Sondaje de la pieza 36'), '4')
    await user.click(within(table).getByRole('button', { name: 'Guardar periodonto (3 piezas)' }))
    expect(perioCalls()).toHaveLength(1)
    expect(perioCalls()[0]![1]).toEqual({ p_patient: 'p-1', p_entries: [
      { tooth: 16, probing_max_mm: 3, bleeding: false, mobility: 0 },
      { tooth: 46, probing_max_mm: 6, bleeding: false, mobility: 2 },
      { tooth: 36, probing_max_mm: 4, bleeding: true, mobility: 0 },
    ] })
    expect(await screen.findByText(/Periodonto: 2 piezas con sondaje ≥ 4 mm · 1 con sangrado · 1 con movilidad/)).toBeInTheDocument()
  })

  it('recepción lo ve pero no lo captura', async () => {
    seed()
    perio(16, 5, true, 0, '2026-11-10T12:00:00Z')
    const user = await openOdontogram('reception')
    expect(screen.queryByRole('region', { name: 'Periodonto' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    const section = screen.getByRole('region', { name: 'Periodonto de la pieza 16' })
    expect(within(section).getByText(/^5 mm · sangrado/)).toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'Guardar periodonto' })).not.toBeInTheDocument()
  })
})

describe('HC-C2b · historial por fecha', () => {
  function timeline() {
    seed()
    mark('od-1', 16, 'O', 'caries', '2026-01-10T12:00:00Z', '2026-02-05T12:00:00Z')
    mark('od-2', 46, null, 'corona', '2026-01-10T12:01:00Z')
    mark('od-3', 16, 'O', 'resina', '2026-02-05T12:01:00Z')
    perio(16, 3, false, 0, '2026-01-10T12:02:00Z')
    perio(16, 6, true, 1, '2026-03-01T12:00:00Z')
  }

  it('«Ver al» lista los días con cambios y el primero es el inicial', async () => {
    timeline()
    await openOdontogram('doctor')
    const select = screen.getByLabelText('Ver al')
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Hoy', '1 mar 2026', '5 feb 2026', '10 ene 2026 · inicial'])
  })

  it('un día pasado se ve como estaba y en solo lectura; «Volver a hoy» regresa', async () => {
    timeline()
    const user = await openOdontogram('doctor')
    expect(screen.getAllByRole('button', { name: '16 Oclusal, resina' }).length).toBeGreaterThan(0)
    await user.selectOptions(screen.getByLabelText('Ver al'), '2026-01-10')
    expect(await screen.findByText(/Así estaba el 10 ene 2026 \(odontograma inicial\)/)).toBeInTheDocument()
    // La caries que se quitó después sí aparece; sin herramientas ni tabla ni plan.
    expect(screen.getAllByRole('img', { name: '16 Oclusal, caries' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('group', { name: 'Condición a marcar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Periodonto' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Periodonto: /)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver la pieza 16' }))
    const section = screen.getByRole('region', { name: 'Periodonto de la pieza 16' })
    expect(within(section).getByText(/^3 mm/)).toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'Guardar periodonto' })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Ver al'), '2026-02-05')
    expect(await screen.findByText(/Así estaba el 5 feb 2026 \(seguimiento\)/)).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: '16 Oclusal, resina' }).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Volver a hoy' }))
    expect(await screen.findByRole('group', { name: 'Condición a marcar' })).toBeInTheDocument()
    expect(screen.getByText(/Periodonto: 1 pieza con sondaje ≥ 4 mm · 1 con sangrado · 1 con movilidad/)).toBeInTheDocument()
    const lastCall = fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'odontogram').at(-1)![1] as { p_at?: string }
    expect(lastCall.p_at).toBeUndefined()
  })

  it('sin cambios no aparece «Ver al»', async () => {
    seed()
    await openOdontogram('doctor')
    expect(screen.queryByLabelText('Ver al')).not.toBeInTheDocument()
  })
})
