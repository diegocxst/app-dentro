import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { consentSignatureProblem, dataUrlBytes, effectiveConsent, emptyConsentSignature, shortHash } from '@/lib/signatures'
import { fakeDb, fakeSupabase, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'
import { signOn, TEST_PNG } from '@/test/signing'

const ME = `m-${TENANT_ID}`
const B64 = TEST_PNG.replace('data:image/png;base64,', '')
const nineYearsAgo = () => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 9)
  return d.toISOString().slice(0, 10)
}

function seed({ birth = '1990-05-01', validated = true, guardian = null as string | null } = {}) {
  fakeDb.patients.push({ id: 'p-1', tenant_id: TENANT_ID, record_number: 1, full_name: 'Laura Méndez Prueba', birth_date: birth, phone_e164: '+525512345678', email: null,
    archived_at: null, tags: [], source: 'manual', primary_doctor_id: ME, created_at: '2026-11-01T00:00:00Z', sex: 'femenino', guardian_name: guardian,
    consent: { method: 'papel', notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-01T00:00:00Z' } })
  fakeDb.clinical_history_versions.push({ id: 'chv-1', tenant_id: TENANT_ID, patient_id: 'p-1', version: 1, content: { motivo: { texto: 'Dolor' } },
    captured_member: ME, created_at: '2026-12-01T10:00:00Z', validated_member: validated ? ME : null, validated_at: validated ? '2026-12-01T10:00:00Z' : null })
}

/** Una firma ya guardada que selló un odontograma distinto al de hoy. */
function seedOldSignature() {
  fakeDb.signatures.push(
    { id: 'sig-a', tenant_id: TENANT_ID, patient_id: 'p-1', purpose: 'history', signer_kind: 'paciente', signer_name: 'Laura Méndez Prueba', png: B64, sha256: 'a1'.repeat(32), device: 'Tablet' },
    { id: 'sig-b', tenant_id: TENANT_ID, patient_id: 'p-1', purpose: 'history', signer_kind: 'odontologo', signer_name: 'Dra. Ana Prueba', signer_license: '7654321', png: B64, sha256: 'b2'.repeat(32) },
  )
  fakeDb.clinical_history_signatures.push({ id: 'chs-1', tenant_id: TENANT_ID, patient_id: 'p-1', statement_version: 'declaracion-2026-12', history_version: 1, exam_version: null,
    chart_mark: 'odontograma-anterior', patient_signature_id: 'sig-a', doctor_signature_id: 'sig-b', signed_at: '2026-12-02T12:00:00Z' })
}

async function openSignatures(role: string) {
  const user = userEvent.setup()
  await renderApp('/pacientes/p-1', { role })
  await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
  await user.click(await screen.findByRole('tab', { name: 'Declaración y firmas' }))
  await screen.findByRole('region', { name: 'Estado de la firma' })
  return user
}
const signCalls = () => fakeSupabase.rpc.mock.calls.filter(([fn]) => fn === 'sign_clinical_history')

describe('HC-B2a · reglas de las firmas', () => {
  it('avisa lo mismo que rechaza la base', () => {
    const sig = emptyConsentSignature()
    expect(consentSignatureProblem(sig, false)).toBe('Falta la firma en el recuadro.')
    expect(consentSignatureProblem({ ...sig, png: TEST_PNG }, false)).toBeNull()
    expect(consentSignatureProblem({ ...sig, png: TEST_PNG }, true)).toMatch(/menor de edad/)
    expect(consentSignatureProblem(effectiveConsent({ ...sig, png: TEST_PNG }, true), true)).toBe('Escribe el nombre de quien firma.')
    expect(consentSignatureProblem({ signer: 'tutor', signerName: 'Madre', png: TEST_PNG }, true)).toBeNull()
    expect(consentSignatureProblem({ ...sig, png: `data:image/png;base64,${'A'.repeat(300_000)}` }, false)).toMatch(/muy grande/)
    expect(dataUrlBytes('data:image/png;base64,AAAA')).toBe(3)
    expect(shortHash('0123456789abcdef')).toBe('01234567…cdef')
  })
})

describe('HC-B2a · declaración y firmas de la historia', () => {
  it('el doctor firma con el paciente; sin las dos firmas no se guarda', async () => {
    seed()
    const user = await openSignatures('doctor')
    expect(screen.getByText('Sin firmar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Firmar la historia' }))
    const form = screen.getByRole('region', { name: 'Firmar la historia clínica' })
    expect(within(form).getByText(/Declaro que la información/)).toBeInTheDocument()
    expect(within(form).getByText(/Sin cédula profesional/)).toBeInTheDocument()
    expect(within(form).getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/configuracion/perfil')

    await user.click(within(form).getByRole('button', { name: 'Guardar firmas' }))
    expect(within(form).getByText(/Faltan firmas/)).toBeInTheDocument()
    expect(signCalls()).toHaveLength(0)

    signOn(within(form).getByRole('img', { name: 'Firma del paciente' }))
    signOn(within(form).getByRole('img', { name: 'Firma del odontólogo' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar firmas' }))
    expect(signCalls()[0]?.[1]).toEqual({
      p_patient: 'p-1',
      p_signer: 'paciente',
      p_patient_signature: TEST_PNG,
      p_doctor_signature: TEST_PNG,
      p_history_version: 1,
      p_chart_mark: '|0',
    })
    expect(await screen.findByText('Listo. Guardamos las firmas de la historia clínica.')).toBeInTheDocument()
    expect(await screen.findByText('Firmada')).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Firmas de la historia' })
    expect(within(list).getByText(/Sin cédula/)).toBeInTheDocument()
    expect(within(list).getByText(/sin exploración/)).toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: 'Ver firma del paciente' }))
    expect(await within(list).findByRole('img', { name: 'Firma del paciente de Laura Méndez Prueba' })).toHaveAttribute('src', TEST_PNG)
    expect(fakeDb.patient_access_log.filter((l) => l.action === 'history_update')).toHaveLength(1)
  })

  it('si la historia cambió mientras firmaban, avisa y deja volver a firmar con lo vigente', async () => {
    seed()
    const user = await openSignatures('doctor')
    await user.click(screen.getByRole('button', { name: 'Firmar la historia' }))
    const form = screen.getByRole('region', { name: 'Firmar la historia clínica' })
    signOn(within(form).getByRole('img', { name: 'Firma del paciente' }))
    signOn(within(form).getByRole('img', { name: 'Firma del odontólogo' }))
    // Otra persona marca el odontograma mientras firman.
    fakeDb.odontogram_entries.push({ id: 'od-9', seq: 9, tenant_id: TENANT_ID, patient_id: 'p-1', tooth: 16, surface: 'O', condition: 'caries', layer: 'finding', status: 'active' })
    await user.click(within(form).getByRole('button', { name: 'Guardar firmas' }))
    expect(await within(form).findByText(/La historia cambió mientras firmaban/)).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Guardar firmas' }))
    expect(await screen.findByText('Listo. Guardamos las firmas de la historia clínica.')).toBeInTheDocument()
    expect(signCalls()[1]?.[1]).toMatchObject({ p_chart_mark: 'od-9:active|0' })
  })

  it('con cambios después de la firma lo avisa y se vuelve a firmar; la anterior se conserva', async () => {
    seed()
    seedOldSignature()
    await openSignatures('doctor')
    expect(screen.getByText('Cambios desde la firma')).toBeInTheDocument()
    expect(screen.getByText(/Hay cambios desde la firma/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver a firmar' })).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Firmas de la historia' })
    expect(within(list).getByText(/Cédula 7654321/)).toBeInTheDocument()
    expect(within(list).getByText(/a1a1a1a1…a1a1/)).toBeInTheDocument()
  })

  it('en un menor firma su madre, padre o tutor (con el nombre de la ficha)', async () => {
    seed({ birth: nineYearsAgo(), guardian: 'Madre Prueba' })
    const user = await openSignatures('doctor')
    await user.click(screen.getByRole('button', { name: 'Firmar la historia' }))
    const form = screen.getByRole('region', { name: 'Firmar la historia clínica' })
    expect(within(form).getByText(/es menor de edad: firma su madre, padre o tutor/)).toBeInTheDocument()
    expect(within(form).getByLabelText('Nombre de quien firma')).toHaveValue('Madre Prueba')
    signOn(within(form).getByRole('img', { name: 'Firma de la madre, padre o tutor' }))
    signOn(within(form).getByRole('img', { name: 'Firma del odontólogo' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar firmas' }))
    expect(signCalls()[0]?.[1]).toMatchObject({ p_signer: 'tutor', p_signer_name: 'Madre Prueba' })
    expect(await screen.findByText('Firmada')).toBeInTheDocument()
  })

  it('sin antecedentes validados no deja firmar', async () => {
    seed({ validated: false })
    await openSignatures('doctor')
    expect(screen.getByText(/primero valida los antecedentes/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Firmar la historia' })).not.toBeInTheDocument()
  })

  it('la administración ve las firmas en solo lectura y recepción no ve la pestaña', async () => {
    seed()
    seedOldSignature()
    await openSignatures('admin')
    expect(screen.getByText(/Solo lectura: firman los doctores/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Volver a firmar' })).not.toBeInTheDocument()
  })

  it('recepción no ve la pestaña de firmas', async () => {
    seed()
    const user = userEvent.setup()
    await renderApp('/pacientes/p-1', { role: 'reception' })
    await user.click(await screen.findByRole('tab', { name: 'Historia clínica' }))
    expect(await screen.findByRole('tab', { name: 'Antecedentes' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Declaración y firmas' })).not.toBeInTheDocument()
  })
})

describe('HC-B2a · firma del consentimiento al dar de alta', () => {
  it('si es menor firma su tutor con su nombre, y la ficha muestra la firma', async () => {
    const user = userEvent.setup()
    await renderApp('/pacientes/nuevo')
    await user.type(await screen.findByLabelText('Nombre completo'), 'Mateo Prueba')
    await user.type(screen.getByLabelText('Fecha de nacimiento'), nineYearsAgo())
    await user.click(screen.getByRole('radio', { name: 'Firma en pantalla' }))
    expect(screen.getByText('Es menor de edad: firma su madre, padre o tutor.')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Confirmo que el paciente dio su consentimiento/ }))
    signOn(screen.getByRole('img', { name: 'Firma de la madre, padre o tutor' }))
    await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
    expect(await screen.findByText('Escribe el nombre de quien firma.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre de quien firma'), 'Rosa Prueba')
    await user.click(screen.getByRole('button', { name: 'Guardar paciente' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith(
      'create_patient',
      expect.objectContaining({ p_consent_method: 'digital', p_consent_signature: TEST_PNG, p_consent_signer: 'tutor', p_consent_signer_name: 'Rosa Prueba' }),
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Mateo Prueba' })).toBeInTheDocument()
    expect(await screen.findByText(/Firmado en pantalla/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver firma' }))
    expect(await screen.findByRole('img', { name: 'Firma de Rosa Prueba' })).toBeInTheDocument()
  })
})
