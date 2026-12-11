// @vitest-environment node
// Genera los PDF de verdad (sin simular el motor) para comprobar que salen sin errores.
import { describe, expect, it } from 'vitest'
import type { HistoryPrint } from '@/data/historyPrint'
import type { PatientExport } from '@/lib/arco'
import { renderExportPdf } from './exportPdf'
import { pdfText, renderHistoryPdf } from './historyPdf'

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const clinic = { name: 'Clínica Prueba', address: 'Av. Siempre Viva 1', phone: 'WhatsApp 55 1234 5678', brandColor: '#6A35F0', logoPng: null }
const sig = (kind: 'paciente' | 'odontologo', name: string) => ({ signer_kind: kind, signer_name: name, signer_license: kind === 'odontologo' ? '7654321' : null, signed_at: '2026-12-02T12:00:00Z', sha256: 'a1'.repeat(32), png: PNG })

const data: HistoryPrint = {
  generated_at: '2026-12-08T19:00:00Z',
  patient: { full_name: 'Laura Méndez Prueba', record_number: 7, birth_date: '1990-05-01', sex: 'femenino', curp: null, phone_e164: '+525512345678', email: null, address: null,
    occupation: null, marital_status: null, emergency_name: null, emergency_phone: null, guardian_name: null, guardian_relationship: null, guardian_phone: null, primary_doctor: 'Dra. Ana Prueba' },
  is_minor: false,
  history: { version: 2, created_at: '2026-12-01T10:00:00Z', captured_by: 'Ana', validated_by: 'Ana', validated_at: '2026-12-01T10:00:00Z',
    content: { motivo: { texto: 'Dolor en muela' }, farmacos: { anticoagulantes: true, anestesia: { si: false } } }, alerts: ['Anticoagulantes'] },
  exam: { version: 1, created_at: '2026-12-02T10:00:00Z', captured_by: 'Ana', documents: [],
    content: { vitales: { pa_sis: 120, pa_dia: 80, spo2: 98 }, diagnosticos: [{ code: 'K02.1', label: 'Caries de la dentina', principal: true }], pronostico: { valor: 'favorable' } } },
  chart: [
    { tooth: 16, surface: 'O', condition: 'caries', layer: 'finding', treatment: null, recorded_at: '2026-12-01T10:00:00Z' },
    { tooth: 26, surface: null, condition: 'corona', layer: 'plan', treatment: 'Corona de zirconia', recorded_at: '2026-12-01T10:00:00Z' },
  ],
  perio: [{ tooth: 16, probing_max_mm: 5, bleeding: true, mobility: 1, recorded_at: '2026-12-01T10:00:00Z' }],
  statement: { version: 'declaracion-2026-12', text: 'Declaro que la información que proporcioné es verdadera.' },
  signature: { signed_at: '2026-12-02T12:00:00Z', has_changes: false, history_version: 2, exam_version: 1, patient: sig('paciente', 'Laura Méndez Prueba'), doctor: sig('odontologo', 'Dra. Ana Prueba') },
}

// HC-D2b: una nota firmada con adenda y lo realizado (y reabierto).
const note = {
  id: 'n-1', attended_at: '2026-12-03T10:00:00Z', treatment_name: 'Resina compuesta', appointment_starts_at: '2026-12-03T09:30:00Z', author: 'Dra. Ana Prueba',
  content: { procedimiento: 'Obturación', piezas: [46], evolucion: 'Sin dolor — SpO₂ ≥ 95', vitales: { fc: 72 }, indicaciones: 'No comer en 2 h', medicamentos: [{ nombre: 'Ibuprofeno', dosis: '400 mg' }] },
  signed_at: '2026-12-03T10:20:00Z', signer_name: 'Ana Prueba', signer_display: 'Dra. Ana Prueba', signer_license: '1234567', content_sha256: 'c3'.repeat(32),
  plan_done: [
    { tooth: 46, surface: 'O' as const, condition: 'resina' as const, treatment_name: 'Resina compuesta', status: 'done' as const },
    { tooth: 16, surface: null, condition: 'endodoncia' as const, treatment_name: null, status: 'reopened' as const, reopened_at: '2026-12-06T09:00:00Z', reopened_by: 'Dra. Ana', reopen_reason: 'Falta terminar el tratamiento' },
  ],
  addenda: [{ body: 'Control en una semana', author: 'Dra. Ana Prueba', created_at: '2026-12-04T10:00:00Z' }],
}
const withNotes: HistoryPrint = {
  ...data,
  chart: [...data.chart, { tooth: 46, surface: 'O', condition: 'resina', layer: 'plan', treatment: 'Resina compuesta', recorded_at: '2026-12-01T10:00:00Z', status: 'done', done_at: '2026-12-03T10:20:00Z', done_by: 'Dra. Ana Prueba' }],
  notes_included: true,
  notes: [note],
}

const head = async (b: Blob) => new TextDecoder().decode((await b.arrayBuffer()).slice(0, 5))

describe('HC-B2b · los PDF se generan', () => {
  it('Helvetica: cambia los signos que no trae', () => {
    expect(pdfText('SpO₂ ≥ 4 mm −1')).toBe('SpO2 >= 4 mm -1')
    expect(pdfText('Méndez «hola» — ñ')).toBe('Méndez «hola» — ñ')
  })

  it('la historia con firmas, con cambios y sin nada', async () => {
    for (const d of [data, { ...data, signature: { ...data.signature!, has_changes: true, patient: null, doctor: null } }, { ...data, history: null, exam: null, chart: [], perio: [], signature: null, is_minor: true }]) {
      const blob = await renderHistoryPdf({ clinic, data: d })
      expect(await head(blob)).toBe('%PDF-')
      expect(blob.size).toBeGreaterThan(1000)
    }
  }, 30_000)

  it('la historia con notas firmadas y lo realizado, y sin permiso para ver las notas', async () => {
    for (const d of [withNotes, { ...withNotes, notes_included: false, notes: null }, { ...withNotes, notes: [] }]) {
      const blob = await renderHistoryPdf({ clinic, data: d })
      expect(await head(blob)).toBe('%PDF-')
    }
  }, 30_000)

  it('la exportación ARCO con odontograma, periodonto y firmas', async () => {
    const exp: PatientExport = {
      format: 'dentro.patient-export.v1', generated_at: '2026-12-08T19:00:00Z', clinic: { name: 'Clínica Prueba', city: 'CDMX', notice_version: 'v1' },
      patient: { id: 'p-1', full_name: 'Laura Méndez Prueba', birth_date: null, phone_e164: null, email: null, source: 'manual', tags: [], primary_doctor: null, archived_at: null,
        created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' },
      clinical_exam: [{ version: 1, created_at: '2026-12-02T10:00:00Z', captured_by: 'Ana', content: { pronostico: { valor: 'favorable' } } }],
      odontogram: [{ tooth: 36, surface: null, condition: 'ausente', layer: 'finding', status: 'voided', recorded_at: '2026-12-01T10:00:00Z', recorded_by: 'Ana',
        voided_at: '2026-12-01T11:00:00Z', voided_by: 'Ana', void_reason: 'Error de captura' },
        { tooth: 16, surface: null, condition: 'endodoncia', layer: 'plan', status: 'reopened', recorded_at: '2026-12-01T10:00:00Z', recorded_by: 'Ana', voided_at: null, voided_by: null,
          void_reason: null, done_at: '2026-12-05T10:00:00Z', done_by: 'Ana', evolution_note_id: 'n-1', reopened_at: '2026-12-06T09:00:00Z', reopened_by: 'Ana', reopen_reason: 'Falta terminar' }],
      evolution_notes: [note],
      perio: [{ tooth: 16, probing_max_mm: 5, bleeding: true, mobility: 1, recorded_at: '2026-12-01T10:00:00Z', recorded_by: 'Ana' }],
      signatures: [{ id: 's1', purpose: 'consent', signer_kind: 'paciente', signer_name: 'Laura', signer_license: null, signed_at: '2026-11-01T00:00:00Z', device: 'Tablet', ip: '203.0.113.7', sha256: 'a1'.repeat(32), png: PNG }],
      history_signatures: [],
      consents: [{ method: 'digital', notice_version: 'v1', recorded_at: '2026-11-01T00:00:00Z', signature_id: 's1' }],
      notes: [], documents: [], access_log: [{ at: '2026-12-08T19:00:00Z', action: 'history_print', target: 'ficha', by: 'Ana' }], arco_requests: [],
    }
    const blob = await renderExportPdf(exp)
    expect(await head(blob)).toBe('%PDF-')
  }, 30_000)
})
