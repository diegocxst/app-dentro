import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryPdfData } from './historyPdf'
import { exportPatientData } from '@/data/arco'
import { NOTES_NOT_INCLUDED } from '@/hooks/useHistoryPdf'
import { planDoneLine, summarizeNote } from '@/lib/evolutionNotes'
import { fakeDb, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const render = vi.hoisted(() => vi.fn<(d: unknown) => Promise<Blob>>(() => Promise.resolve(new Blob(['%PDF'], { type: 'application/pdf' }))))
vi.mock('./historyPdf', async (orig) => ({ ...(await orig<typeof import('./historyPdf')>()), renderHistoryPdf: render }))

const ME = `m-${TENANT_ID}`
const fmt = (iso: string) => iso.slice(0, 10)

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 7, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: null, email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', guardian_name: null,
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-01T00:00:00Z' } })
  fakeDb.treatments.push({ id: 't-1', tenant_id: TENANT_ID, category: 'restauracion', name: 'Resina compuesta', price_mxn: 1200, is_active: true })
  const note = (id: string, seq: number, at: string, status: string, evolucion: string) => ({
    id, seq, tenant_id: TENANT_ID, patient_id: 'p-1', status, content: { procedimiento: 'Resina', evolucion }, author_member: ME, treatment_id: null, appointment_id: null,
    attended_at: at, updated_at: at, signed_at: status === 'signed' ? at : null, signer_name: status === 'signed' ? 'Ana Prueba' : null,
    signer_license: status === 'signed' ? '1234567' : null, content_sha256: status === 'signed' ? 'c3'.repeat(32) : null,
  })
  // La más reciente primero en la tabla: el PDF las ordena de la más antigua a la más reciente.
  fakeDb.evolution_notes.push(
    note('n-2', 2, '2026-12-05T10:00:00Z', 'signed', 'SEGUNDA'),
    note('n-1', 1, '2026-12-03T10:00:00Z', 'signed', 'PRIMERA'),
    note('n-3', 3, '2026-12-06T10:00:00Z', 'draft', 'BORRADOR'),
  )
  fakeDb.evolution_note_addenda.push({ id: 'a-1', tenant_id: TENANT_ID, note_id: 'n-1', body: 'Se agregó control', author_member: ME, created_at: '2026-12-04T10:00:00Z' })
  fakeDb.odontogram_entries.push(
    { id: 'od-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 46, surface: 'O', condition: 'caries', layer: 'finding', status: 'active', recorded_at: '2026-12-01T10:00:00Z' },
    { id: 'od-2', seq: 2, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 46, surface: 'O', condition: 'resina', layer: 'plan', status: 'done', treatment_id: 't-1',
      recorded_at: '2026-12-01T10:05:00Z', done_at: '2026-12-03T10:00:00Z', done_member: ME, evolution_note_id: 'n-1' },
    { id: 'od-3', seq: 3, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 16, surface: null, condition: 'endodoncia', layer: 'plan', status: 'reopened',
      recorded_at: '2026-12-01T10:05:00Z', done_at: '2026-12-05T10:00:00Z', done_member: ME, evolution_note_id: 'n-2',
      reopened_at: '2026-12-06T09:00:00Z', reopened_member: ME, reopen_reason: 'Falta terminar el tratamiento' },
    { id: 'od-4', seq: 4, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 16, surface: null, condition: 'endodoncia', layer: 'plan', status: 'active', recorded_at: '2026-12-06T09:00:00Z' },
  )
}

async function download(role: string, tenant?: Parameters<typeof fakeTenant>[0], before?: () => void) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', tenant ? { role, tenant: fakeTenant(tenant) } : { role })
  before?.()
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Declaración y firmas' }))
  await screen.findByRole('region', { name: 'Estado de la firma' })
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }))
  await vi.waitFor(() => expect(render).toHaveBeenCalled())
  return (render.mock.calls.at(-1)![0] as HistoryPdfData).data
}

describe('HC-D2b · notas en el PDF de la historia y en ARCO', () => {
  beforeEach(() => {
    render.mockClear()
    URL.createObjectURL = vi.fn(() => 'blob:pdf') as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('resume una nota por secciones, sin secciones vacías, con lo realizado y lo reabierto', () => {
    const done = { tooth: 46, surface: 'O' as const, condition: 'resina' as const, treatment_name: 'Resina compuesta', status: 'done' as const }
    const reopened = { tooth: 16, surface: null, condition: 'endodoncia' as const, status: 'reopened' as const, reopened_at: '2026-12-06T09:00:00Z', reopened_by: 'Dra. Ana', reopen_reason: 'Falta terminar' }
    expect(planDoneLine(done, fmt)).toBe('Resina (Resina compuesta) · 46 oclusal')
    expect(planDoneLine(reopened, fmt)).toBe('Endodoncia · 16 · Reabierto por Dra. Ana el 2026-12-06: Falta terminar')
    const secs = summarizeNote({ procedimiento: 'Obturación', evolucion: 'Sin dolor', vitales: { fc: 72 }, medicamentos: [{ nombre: 'Ibuprofeno', dosis: '400 mg' }] }, 'Resina compuesta', [done], fmt)
    expect(secs.map((x) => x.title)).toEqual(['Procedimiento', 'Evolución clínica', 'Signos vitales', 'Plan realizado', 'Medicamentos'])
    expect(secs[0]!.lines).toEqual(['Resina compuesta · Obturación'])
    expect(secs[4]!.lines).toEqual(['Ibuprofeno · 400 mg'])
    expect(summarizeNote({}, null, [], fmt)).toEqual([{ title: 'Procedimiento', lines: ['Sin procedimiento'] }])
  })

  it('el doctor lo saca con las notas firmadas (la más antigua primero), sus adendas y lo realizado; sin borradores', async () => {
    seed()
    const d = await download('doctor')
    expect(d.notes_included).toBe(true)
    expect(d.notes?.map((n) => n.id)).toEqual(['n-1', 'n-2'])
    expect(d.notes?.[0]).toMatchObject({ signer_license: '1234567', addenda: [expect.objectContaining({ body: 'Se agregó control' })],
      plan_done: [expect.objectContaining({ tooth: 46, status: 'done', treatment_name: 'Resina compuesta' })] })
    expect(d.notes?.[1]?.plan_done).toEqual([expect.objectContaining({ status: 'reopened', reopen_reason: 'Falta terminar el tratamiento' })])
    expect(JSON.stringify(d)).not.toContain('BORRADOR')
    // Odontograma: la resina realizada en lugar de la caries; la endodoncia reabierta sigue en el plan.
    expect(d.chart.filter((c) => c.tooth === 46)).toEqual([expect.objectContaining({ condition: 'resina', status: 'done', done_at: '2026-12-03T10:00:00Z', done_by: expect.any(String) })])
    expect(d.chart.filter((c) => c.tooth === 16)).toEqual([expect.objectContaining({ condition: 'endodoncia', status: 'active', layer: 'plan' })])
  })

  it('la administración sin el permiso lo saca sin notas', async () => {
    seed()
    const d = await download('admin')
    expect(d.notes_included).toBe(false)
    expect(d.notes).toBeNull()
    expect(d.chart.length).toBeGreaterThan(0)
    // El aviso va en la pantalla, no en el PDF.
    expect(await screen.findByText(NOTES_NOT_INCLUDED)).toBeInTheDocument()
  })

  it('los nombres de los doctores llevan su título (Dr./Dra.); el nombre sellado no cambia', async () => {
    seed()
    const d = await download('doctor', undefined, () => {
      const m = fakeDb.memberships.find((x) => x.id === ME)
      const pr = fakeDb.profiles.find((x) => x.id === m?.user_id)
      if (pr) pr.title = 'Dra.'
    })
    const n = d.notes![0]!
    expect(n.signer_name).toBe('Ana Prueba')
    expect(n.signer_display).toBe('Dra. Ana Prueba')
    expect(n.author).toMatch(/^Dra\. /)
    expect(n.addenda[0]?.author).toMatch(/^Dra\. /)
    expect(d.notes![1]!.plan_done[0]?.reopened_by).toMatch(/^Dra\. /)
    expect(d.chart.find((c) => c.status === 'done')?.done_by).toMatch(/^Dra\. /)
    expect(screen.queryByText(NOTES_NOT_INCLUDED)).not.toBeInTheDocument()
  })

  it('con «Administración puede ver las notas», el PDF las lleva', async () => {
    seed()
    const d = await download('admin', { notes_read_admin: true })
    expect(d.notes_included).toBe(true)
    expect(d.notes).toHaveLength(2)
  })

  it('ARCO siempre lleva las notas firmadas y lo realizado o reabierto de cada marca', async () => {
    seed()
    await renderApp('/pacientes/p-1', { role: 'admin' })
    const e = await exportPatientData('p-1')
    expect(e.evolution_notes?.map((n) => n.id)).toEqual(['n-1', 'n-2'])
    expect(JSON.stringify(e)).not.toContain('BORRADOR')
    expect(e.odontogram?.find((o) => o.condition === 'resina')).toMatchObject({ done_at: '2026-12-03T10:00:00Z', evolution_note_id: 'n-1' })
    expect(e.odontogram?.find((o) => o.status === 'reopened')).toMatchObject({ reopen_reason: 'Falta terminar el tratamiento', reopened_at: '2026-12-06T09:00:00Z' })
  })
})
