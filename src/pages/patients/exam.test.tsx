import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { searchCie10 } from '@/lib/cie10'
import { bmi, cleanExam, examProblem, outOfRange } from '@/lib/clinicalExam'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const ME = `m-${TENANT_ID}`

function seed() {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: '1990-05-01', phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino' })
  fakeDb.patient_documents.push({ id: 'doc-1', tenant_id: TENANT_ID, patient_id: 'p-1', kind: 'radiografia', name: 'Panorámica inicial', storage_path: 'x/doc-1.jpg', mime: 'image/jpeg',
    size_bytes: 1000, created_at: '2026-11-02T00:00:00Z', archived_at: null })
}
const version = (v: number, content: Record<string, unknown>) =>
  fakeDb.clinical_exam_versions.push({ id: `cev-${v}`, tenant_id: TENANT_ID, patient_id: 'p-1', version: v, content, captured_member: ME, created_at: `2026-12-0${v}T15:00:00Z` })

async function openExam(role: string) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Exploración y diagnóstico' }))
  await screen.findByRole('region', { name: 'Estado de la exploración' })
  return user
}
const saveCalls = () => fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'save_clinical_exam')

describe('HC-B1 · reglas de la exploración', () => {
  it('IMC y rangos de referencia', () => {
    expect(bmi(70, 170)).toBe(24.2)
    expect(bmi(null, 170)).toBeNull()
    expect(outOfRange(150, [90, 139])).toBe(true)
    expect(outOfRange(120, [90, 139])).toBe(false)
    expect(outOfRange(null, [90, 139])).toBe(false)
    expect(outOfRange(80, undefined)).toBe(false)
  })

  it('avisa lo mismo que rechaza la base', () => {
    expect(examProblem({})).toBeNull()
    expect(examProblem({ vitales: { pa_sis: 120 } })).toMatch(/presión completa/)
    expect(examProblem({ vitales: { pa_sis: 80, pa_dia: 80 } })).toMatch(/sistólica debe ser mayor/)
    expect(examProblem({ vitales: { spo2: 120 } })).toMatch(/spo₂/i)
    expect(examProblem({ intraoral: { placa_pct: 101 } })).toMatch(/índice de placa/)
    expect(examProblem({ diagnosticos: [{ label: 'A', principal: false }] })).toMatch(/principal/)
    expect(examProblem({ diagnosticos: [{ label: 'A', principal: true }, { label: 'B', principal: true }] })).toMatch(/principal/)
    expect(examProblem({ diagnosticos: [{ code: 'k02', label: 'A', principal: true }] })).toMatch(/CIE-10/)
    expect(examProblem({ diagnosticos: [{ code: 'K02.1', label: 'Caries de la dentina', principal: true }] })).toBeNull()
  })

  it('lo que se guarda no lleva textos vacíos ni puntos sin revisar', () => {
    expect(cleanExam({ vitales: { fc: null, temp: 36.5 }, extraoral: { simetria: { estado: null, nota: '  ' }, labios: { estado: 'normal', nota: '' } }, estudios: [], pronostico: { valor: null, nota: '' } }))
      .toEqual({ vitales: { temp: 36.5 }, extraoral: { labios: { estado: 'normal' } } })
  })

  it('la lista CIE-10 se busca por código o texto, sin acentos', () => {
    expect(searchCie10('caries dentina').map((c) => c.code)).toEqual(['K02.1'])
    expect(searchCie10('k05.3')[0]?.code).toBe('K05.3')
    expect(searchCie10('periodontitis cronica').map((c) => c.code)).toContain('K05.3')
    expect(searchCie10('k')).toEqual([])
  })
})

describe('HC-B1 · exploración y diagnóstico', () => {
  it('el doctor la captura completa; marca en ámbar lo fuera de rango y calcula el IMC', async () => {
    seed()
    const user = await openExam('doctor')
    expect(screen.getByText('Sin capturar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar exploración' })).toBeDisabled()

    await user.type(screen.getByLabelText('PA sistólica (mmHg)'), '150')
    await user.type(screen.getByLabelText('PA diastólica (mmHg)'), '95')
    expect(screen.getAllByText(/Fuera del rango de referencia/)).toHaveLength(2)
    await user.type(screen.getByLabelText('Peso (kg)'), '70')
    await user.type(screen.getByLabelText('Talla (cm)'), '170')
    expect(screen.getByText('24.2')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Encía'), 'alterado')
    await user.type(screen.getByLabelText('Nota (encía)'), 'Inflamación generalizada')
    await user.click(screen.getAllByRole('button', { name: 'Todo normal' })[0]!)
    expect(screen.getByLabelText('Simetría facial')).toHaveValue('normal')

    await user.click(screen.getByRole('button', { name: 'Agregar estudio' }))
    await user.selectOptions(screen.getByLabelText('Tipo del estudio 1'), 'panoramica')
    await user.selectOptions(screen.getByLabelText('Archivo del estudio 1'), 'doc-1')
    await user.type(screen.getByLabelText('Interpretación del estudio 1'), 'Sin lesiones apicales')

    await user.type(screen.getByLabelText('Buscar diagnóstico (CIE-10)'), 'caries dentina')
    await user.click(within(screen.getByRole('list', { name: 'Resultados CIE-10' })).getByRole('button', { name: /^K02\.1/ }))
    await user.type(screen.getByLabelText('Buscar diagnóstico (CIE-10)'), 'Sensibilidad por cepillado')
    await user.click(screen.getByRole('button', { name: 'Agregar «Sensibilidad por cepillado» sin código' }))
    await user.selectOptions(screen.getByLabelText('Elige el pronóstico'), 'favorable')

    await user.click(screen.getByRole('button', { name: 'Guardar exploración' }))
    expect(saveCalls()).toHaveLength(1)
    expect(saveCalls()[0]![1]).toEqual({
      p_patient: 'p-1',
      p_content: {
        vitales: { pa_sis: 150, pa_dia: 95, peso: 70, talla: 170 },
        extraoral: { simetria: { estado: 'normal' }, ganglios: { estado: 'normal' }, atm: { estado: 'normal' }, labios: { estado: 'normal' }, otros: { estado: 'normal' } },
        intraoral: { encia: { estado: 'alterado', nota: 'Inflamación generalizada' } },
        estudios: [{ tipo: 'panoramica', document_id: 'doc-1', interpretacion: 'Sin lesiones apicales' }],
        diagnosticos: [
          { code: 'K02.1', label: 'Caries de la dentina', principal: true },
          { label: 'Sensibilidad por cepillado', principal: false },
        ],
        pronostico: { valor: 'favorable' },
      },
    })
    expect(await screen.findByText('Versión 1')).toBeInTheDocument()
    expect(screen.getByLabelText('PA sistólica (mmHg)')).toHaveValue('150')
  })

  it('no guarda una presión incompleta ni sin diagnóstico principal', async () => {
    seed()
    const user = await openExam('doctor')
    await user.type(screen.getByLabelText('PA sistólica (mmHg)'), '120')
    await user.click(screen.getByRole('button', { name: 'Guardar exploración' }))
    expect(screen.getByText('Escribe la presión completa: sistólica y diastólica.')).toBeInTheDocument()
    expect(saveCalls()).toHaveLength(0)
  })

  it('al quitar el diagnóstico principal, el siguiente queda como principal', async () => {
    seed()
    const user = await openExam('doctor')
    for (const q of ['K02.1', 'K05.1']) {
      await user.type(screen.getByLabelText('Buscar diagnóstico (CIE-10)'), q)
      await user.click(within(screen.getByRole('list', { name: 'Resultados CIE-10' })).getByRole('button', { name: new RegExp(`^${q.replace('.', '\\.')}`) }))
    }
    const list = screen.getByRole('list', { name: 'Diagnósticos' })
    expect(within(list).getAllByText('Principal')).toHaveLength(1)
    await user.click(within(list).getByRole('button', { name: 'Quitar K02.1' }))
    expect(within(list).getByText('Principal')).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: 'Hacer principal K05.1' })).not.toBeInTheDocument()
  })

  it('recepción no ve la sub-pestaña', async () => {
    seed()
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1', { role: 'reception' })
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    await screen.findByRole('tab', { name: 'Odontograma' })
    expect(screen.queryByRole('tab', { name: 'Exploración y diagnóstico' })).not.toBeInTheDocument()
  })

  it('la administración la ve en solo lectura', async () => {
    seed()
    version(1, { vitales: { temp: 36.6 }, diagnosticos: [{ code: 'K02.1', label: 'Caries de la dentina', principal: true }] })
    await openExam('admin')
    expect(screen.getByText(/Solo lectura: la capturan/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar exploración' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Buscar diagnóstico (CIE-10)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Temperatura (°C)')).toBeDisabled()
  })

  it('las versiones anteriores se abren en solo lectura, con su archivo', async () => {
    seed()
    version(1, { vitales: { pa_sis: 130, pa_dia: 85 }, estudios: [{ tipo: 'panoramica', document_id: 'doc-1' }], pronostico: { valor: 'reservado' } })
    version(2, { pronostico: { valor: 'favorable' } })
    const user = await openExam('doctor')
    expect(screen.getByText('Versión 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver la versión 1 de la exploración' }))
    const v1 = await screen.findByRole('region', { name: 'Exploración, versión 1' })
    expect(within(v1).getByText('PA: 130/85 mmHg')).toBeInTheDocument()
    expect(within(v1).getByText('Panorámica · Panorámica inicial')).toBeInTheDocument()
    expect(within(v1).getByText('Reservado')).toBeInTheDocument()
  })
})
