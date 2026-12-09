import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryPdfData } from './historyPdf'
import { exportFileName } from '@/lib/arco'
import { licenseLine } from '@/lib/signatures'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'
import { TEST_PNG } from '@/test/signing'

const render = vi.hoisted(() => vi.fn<(d: unknown) => Promise<Blob>>(() => Promise.resolve(new Blob(['%PDF'], { type: 'application/pdf' }))))
vi.mock('./historyPdf', async (orig) => ({ ...(await orig<typeof import('./historyPdf')>()), renderHistoryPdf: render }))

const ME = `m-${TENANT_ID}`
const B64 = TEST_PNG.replace('data:image/png;base64,', '')

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 7, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino', guardian_name: null,
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-01T00:00:00Z' } })
  fakeDb.clinical_history_versions.push({ id: 'chv-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, content: { motivo: { texto: 'Dolor' } },
    captured_member: ME, created_at: '2026-12-01T10:00:00Z', validated_member: ME, validated_at: '2026-12-01T10:00:00Z' })
  fakeDb.odontogram_entries.push(
    { id: 'od-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 16, surface: 'O', condition: 'caries', layer: 'finding', status: 'active', recorded_at: '2026-12-01T10:00:00Z' },
    { id: 'od-2', seq: 2, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 11, surface: null, condition: 'sano', layer: 'finding', status: 'active', recorded_at: '2026-12-01T10:00:00Z' },
  )
  fakeDb.perio_entries.push({ id: 'pe-1', seq: 1, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 16, probing_max_mm: 5, bleeding: true, mobility: 1, recorded_at: '2026-12-01T10:00:00Z' })
}
function seedSignature(chartMark: string) {
  fakeDb.signatures.push(
    { id: 'sig-a', tenant_id: TENANT_ID, patient_id: 'p-1', purpose: 'history', signer_kind: 'paciente', signer_name: 'Laura Méndez Prueba', png: B64, sha256: 'a1'.repeat(32), signed_at: '2026-12-02T12:00:00Z' },
    { id: 'sig-b', tenant_id: TENANT_ID, patient_id: 'p-1', purpose: 'history', signer_kind: 'odontologo', signer_name: 'Dra. Ana Prueba', signer_license: '7654321', png: B64, sha256: 'b2'.repeat(32), signed_at: '2026-12-02T12:00:00Z' },
  )
  fakeDb.clinical_history_signatures.push({ id: 'chs-1', tenant_id: TENANT_ID, patient_id: 'p-1', statement_version: 'declaracion-2026-12', history_version: 1, exam_version: null,
    chart_mark: chartMark, patient_signature_id: 'sig-a', doctor_signature_id: 'sig-b', signed_at: '2026-12-02T12:00:00Z' })
}
const CURRENT_MARK = 'od-1:active,od-2:active|1'

async function download(role: string) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Declaración y firmas' }))
  await screen.findByRole('region', { name: 'Estado de la firma' })
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }))
  await vi.waitFor(() => expect(render).toHaveBeenCalled())
  return render.mock.calls.at(-1)![0] as HistoryPdfData
}

describe('HC-B2b · PDF de la historia', () => {
  const names: string[] = []
  beforeEach(() => {
    render.mockClear()
    names.length = 0
    URL.createObjectURL = vi.fn(() => 'blob:pdf') as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('la cédula solo aparece si el odontólogo la tiene', () => {
    expect(licenseLine('odontologo', '7654321')).toBe('Cédula profesional: 7654321')
    expect(licenseLine('odontologo', null)).toBeNull()
    expect(licenseLine('odontologo', '  ')).toBeNull()
    expect(licenseLine('paciente', '7654321')).toBeNull()
  })

  it('el nombre del archivo es seguro', () => {
    expect(exportFileName('Laura Méndez / Prueba', 'pdf', '2026-12-08', 'historia-clinica')).toBe('historia-clinica-laura-mendez-prueba-2026-12-08.pdf')
  })

  it('el doctor lo descarga con la identidad de la clínica y lo vigente; sin firma deja espacios', async () => {
    seed()
    const d = await download('doctor')
    expect(d.clinic).toMatchObject({ name: expect.any(String), brandColor: expect.any(String) })
    expect(d.data.patient.full_name).toBe('Laura Méndez Prueba')
    expect(d.data.history?.version).toBe(1)
    expect(d.data.chart).toEqual([expect.objectContaining({ tooth: 16, condition: 'caries', surface: 'O' })])
    expect(d.data.perio).toEqual([expect.objectContaining({ tooth: 16, probing_max_mm: 5, bleeding: true })])
    expect(d.data.signature).toBeNull()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('clinical_history_print', { p_patient: 'p-1' })
    expect(fakeDb.patient_access_log.filter((l) => l.action === 'history_print')).toHaveLength(1)
    expect(names.at(-1)).toMatch(/^historia-clinica-laura-mendez-prueba-\d{4}-\d{2}-\d{2}\.pdf$/)
    expect(screen.getByText(/Deja los espacios para firmar a mano/)).toBeInTheDocument()
  })

  it('sin cambios desde la firma lleva las dos firmas', async () => {
    seed()
    seedSignature(CURRENT_MARK)
    const d = await download('doctor')
    expect(d.data.signature).toMatchObject({ has_changes: false, patient: { png: B64, signer_name: 'Laura Méndez Prueba' }, doctor: { signer_license: '7654321' } })
    expect(screen.getByText(/Incluye las firmas/)).toBeInTheDocument()
  })

  it('con cambios desde la firma no lleva las imágenes', async () => {
    seed()
    seedSignature('odontograma-anterior')
    const d = await download('admin')
    expect(d.data.signature).toMatchObject({ has_changes: true, patient: null, doctor: null, signed_at: '2026-12-02T12:00:00Z' })
  })

  it('si falla, lo dice sin descargar', async () => {
    seed()
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1', { role: 'doctor' })
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    await user.click(await screen.findByRole('tab', { name: 'Declaración y firmas' }))
    await screen.findByRole('region', { name: 'Estado de la firma' })
    fakeSupabase.rpc.mockImplementationOnce(() => Promise.resolve({ data: null, error: { code: 'XX000', message: 'x' } }) as never)
    await user.click(screen.getByRole('button', { name: 'Descargar PDF' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(render).not.toHaveBeenCalled()
  })
})
