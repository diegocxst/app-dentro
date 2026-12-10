import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { fetchClinicalHistory, fetchHistoryVersion, saveClinicalHistory, setPatientIdentity, validateClinicalHistory, type ClinicalHistory, type HistoryVersion } from '@/data/clinicalHistory'
import type { Patient } from '@/data/patients'
import {
  ALLERGY_TYPES,
  allSystemsClear,
  APARATOS,
  getIn,
  HABITOS,
  HEREDO,
  isMinor,
  MARITAL_OPTIONS,
  missingFields,
  missingForValidation,
  missingMessage,
  SEX_HINT,
  type MissingKey,
  ODONTO,
  PATOLOGICOS,
  sameContent,
  setIn,
  SEX_OPTIONS,
  showsGineco,
  summarizeHistory,
  tri,
  CURP_RE,
  type HistoryContent,
  type PatientSex,
} from '@/lib/clinicalHistory'
import { cn } from '@/lib/cn'
import { rpcErrorMessage } from '@/lib/errors'
import { OdontogramTab } from './OdontogramTab'
import { ExamTab } from './ExamTab'
import { SignaturesTab } from './SignaturesTab'
import { EvolutionNotesTab } from './EvolutionNotesTab'
import { canSeeNotes, type NotesAccess } from '@/lib/evolutionNotes'
import { EXAM_VIEW_ROLES } from '@/lib/clinicalExam'
import { formatPhone, normalizePhone } from '@/lib/phone'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'

/**
 * Pestaña «Historia clínica» (M7-B · HC-A1): identificación (§3.1) y antecedentes
 * (§3.2–3.9). Cada guardado es una versión; lo de recepción, administración o un pasante
 * queda sin validar hasta que lo valide un doctor o la dueña.
 */
export function ClinicalHistoryTab(props: { patient: Patient; canWrite: boolean; onPatientChanged: () => void; role?: string | undefined; notesAccess?: NotesAccess | undefined }) {
  type View = 'antecedentes' | 'odontograma' | 'exploracion' | 'notas' | 'firmas'
  const [view, setView] = useState<View>('antecedentes')
  const views: [View, string][] = [
    ['antecedentes', 'Antecedentes'],
    ['odontograma', 'Odontograma'],
    ...(EXAM_VIEW_ROLES.includes(props.role ?? '')
      ? ([
          ['exploracion', 'Exploración y diagnóstico'],
        ] as [View, string][])
      : []),
    ...(canSeeNotes(props.role, props.notesAccess) ? ([['notas', 'Notas de evolución']] as [View, string][]) : []),
    ...(EXAM_VIEW_ROLES.includes(props.role ?? '') ? ([['firmas', 'Declaración y firmas']] as [View, string][]) : []),
  ]
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Historia clínica" className="flex gap-1 overflow-x-auto border-b border-border">
        {views.map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={view === v ? 'min-h-11 shrink-0 px-3 text-ui font-semibold text-ink shadow-[inset_0_-2px_0_var(--violet)]' : 'min-h-11 shrink-0 px-3 text-ui font-medium text-ink-muted hover:text-ink'}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'antecedentes' && <HistoryPanel {...props} />}
      {view === 'odontograma' && <OdontogramTab patientId={props.patient.id} canWrite={props.canWrite} />}
      {view === 'exploracion' && <ExamTab patientId={props.patient.id} canWrite={props.canWrite} onGoToOdontogram={() => setView('odontograma')} />}
      {view === 'notas' && <EvolutionNotesTab patientId={props.patient.id} canWrite={props.canWrite} />}
      {view === 'firmas' && <SignaturesTab patientId={props.patient.id} canWrite={props.canWrite} onGoToHistory={() => setView('antecedentes')} />}
    </div>
  )
}

function HistoryPanel({ patient, canWrite, onPatientChanged }: { patient: Patient; canWrite: boolean; onPatientChanged: () => void }) {
  const [history, setHistory] = useState<ClinicalHistory | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  // Al intentar validar con datos faltantes se marcan los campos y se lleva la vista al primero.
  const [showMissing, setShowMissing] = useState(false)
  const [jump, setJump] = useState(0)
  const flagMissing = useCallback(() => {
    setShowMissing(true)
    setJump((n) => n + 1)
  }, [])
  useEffect(() => {
    if (jump === 0) return
    requestAnimationFrame(() => document.querySelector('[data-missing="true"]')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }))
  }, [jump])
  // Lo que aún no se guarda de la identificación (sexo, tutor): «Guardar y validar» lo guarda primero.
  const identityApi = useRef<IdentityApi | null>(null)
  const registerIdentity = useCallback((api: IdentityApi | null) => {
    identityApi.current = api
  }, [])
  const getIdentity = useCallback(() => identityApi.current, [])
  // Al guardar o validar cambian también las alertas de la ficha.
  const changed = useCallback(() => {
    reload()
    onPatientChanged()
  }, [reload, onPatientChanged])
  // Aviso de «Guardamos…» o «Sin cambios»: vive aquí para seguir visible tras recargar la historia.
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    let current = true
    fetchClinicalHistory(patient.id).then(
      (h) => {
        if (!current) return
        setFailed(false)
        setHistory(h)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [patient.id, attempt])

  if (failed) return <LoadError title="No pudimos abrir la historia clínica" onRetry={reload} />
  if (!history) return <Skeleton className="h-64 w-full" label="Abriendo la historia clínica" />
  return (
    <div className="flex flex-col gap-4">
      <StatusCard key={`s-${history.version ?? 0}`} patient={patient} history={history} canWrite={canWrite} onChanged={changed} onShowMissing={flagMissing} />
      <IdentityCard key={`i-${patient.id}-${String(patient.sex)}-${String(patient.guardian_name)}`} patient={patient} canWrite={canWrite} showMissing={showMissing} onSaved={onPatientChanged} onRegister={registerIdentity} />
      <HistoryForm key={`f-${history.version ?? 0}`} patient={patient} history={history} canWrite={canWrite} showMissing={showMissing} onMissing={flagMissing} onSaved={changed} getIdentity={getIdentity} notice={notice} onNotice={setNotice} />
      {(history.history?.length ?? 0) > 1 && <VersionsCard key={`v-${history.version ?? 0}`} patientId={patient.id} history={history} />}
    </div>
  )
}

function StatusCard({ patient, history, canWrite, onChanged, onShowMissing }: { patient: Patient; history: ClinicalHistory; canWrite: boolean; onChanged: () => void; onShowMissing: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = history.version !== null && !history.validated_at
  const missing = missingForValidation(history.content, patient)
  const validate = async () => {
    setBusy(true)
    setError(null)
    try {
      await validateClinicalHistory(patient.id)
      onChanged()
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: 'Falta información para validar.' }))
      if ((e as { code?: string }).code === '22023') onShowMissing()
      setBusy(false)
    }
  }
  return (
    <Card as="section" aria-label="Estado de la historia" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-subtitle">Historia clínica</h2>
        {history.version === null ? (
          <Badge tone="neutral">Sin capturar</Badge>
        ) : pending ? (
          <Badge tone="warning">Sin validar</Badge>
        ) : (
          <Badge tone="success">Validada</Badge>
        )}
      </div>
      {history.version === null ? (
        <p className="m-0 text-ui text-ink-muted">Aún no hay antecedentes. Captúralos abajo; recepción puede adelantarlos y un doctor los valida.</p>
      ) : (
        <p className="m-0 text-ui text-ink-muted">
          Versión {history.version} · capturó {history.captured_by ?? 'alguien del equipo'} el {dateTimeFmt.format(new Date(history.captured_at ?? ''))}
          {history.validated_at && ` · validó ${history.validated_by ?? 'un doctor'} el ${dateTimeFmt.format(new Date(history.validated_at))}`}
        </p>
      )}
      {pending && history.can_validate && canWrite && (
        <div className="flex flex-col gap-2">
          {missing.length > 0 ? (
            <>
              <Alert tone="warning">{missingMessage(missing)}</Alert>
              <Button variant="secondary" size="sm" className="self-start" onClick={onShowMissing}>
                Ver lo que falta
              </Button>
            </>
          ) : (
            <Button className="self-start" loading={busy} onClick={() => void validate()}>
              Validar
            </Button>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      )}
      {pending && !history.can_validate && <p className="m-0 text-caption text-ink-muted">Un doctor o la dueña la validan antes de usarla en el sillón.</p>}
    </Card>
  )
}

// ── Identificación (§3.1) ──────────────────────────────────────────────────────
/** Cambios de la identificación sin guardar, para guardarlos junto con los antecedentes. */
type IdentityApi = { dirty: boolean; draft: Partial<Patient>; save: () => Promise<boolean> }

function IdentityCard({
  patient,
  canWrite,
  showMissing,
  onSaved,
  onRegister,
}: {
  patient: Patient
  canWrite: boolean
  showMissing: boolean
  onSaved: () => void
  onRegister?: (api: IdentityApi | null) => void
}) {
  const [f, setF] = useState({
    sex: (patient.sex ?? '') as PatientSex | '',
    curp: patient.curp ?? '',
    address: patient.address ?? '',
    occupation: patient.occupation ?? '',
    maritalStatus: patient.marital_status ?? '',
    emergencyName: patient.emergency_name ?? '',
    emergencyPhone: patient.emergency_phone ? formatPhone(patient.emergency_phone) : '',
    guardianName: patient.guardian_name ?? '',
    guardianRelationship: patient.guardian_relationship ?? '',
    guardianPhone: patient.guardian_phone ? formatPhone(patient.guardian_phone) : '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [dirty, setDirty] = useState(false)
  const minor = isMinor(patient.birth_date)
  const need = (missing: boolean) => (showMissing && missing ? 'Falta para validar.' : undefined)
  const fromRecord = showMissing ? [!patient.birth_date && 'fecha de nacimiento', !patient.phone_e164 && 'teléfono'].filter(Boolean) : []
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setSaved(false)
    setDirty(true)
    setF((x) => ({ ...x, [k]: e.target.value }))
  }

  const fail = (msg: string) => {
    setError(msg)
    return false
  }
  const save = async (): Promise<boolean> => {
    setError(null)
    const curp = f.curp.trim().toUpperCase()
    if (curp && !CURP_RE.test(curp)) return fail('Revisa la CURP: son 18 caracteres.')
    const emergencyPhone = f.emergencyPhone.trim() ? normalizePhone(f.emergencyPhone) : null
    const guardianPhone = f.guardianPhone.trim() ? normalizePhone(f.guardianPhone) : null
    if ((f.emergencyPhone.trim() && !emergencyPhone) || (f.guardianPhone.trim() && !guardianPhone)) return fail('Revisa los teléfonos.')
    if (minor && (!f.guardianName.trim() || !f.guardianRelationship.trim() || !guardianPhone)) return fail('Es menor de edad: escribe nombre, parentesco y teléfono del tutor.')
    setBusy(true)
    try {
      await setPatientIdentity(patient.id, { ...f, curp, emergencyPhone, guardianPhone })
      setSaved(true)
      setDirty(false)
      onSaved()
      return true
    } catch (e) {
      return fail(rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa los datos de identificación.' }))
    } finally {
      setBusy(false)
    }
  }
  // Lo que cuenta para validar, aunque aún no se guarde.
  const draft: Partial<Patient> = {
    sex: f.sex || null,
    guardian_name: f.guardianName.trim() || null,
    guardian_relationship: f.guardianRelationship.trim() || null,
    guardian_phone: f.guardianPhone.trim() ? normalizePhone(f.guardianPhone) : null,
  }
  useEffect(() => {
    onRegister?.({ dirty, draft, save })
  })
  useEffect(() => () => onRegister?.(null), [onRegister])

  return (
    <Card as="section" aria-labelledby="hc-identidad" className="flex flex-col gap-3">
      <h2 id="hc-identidad" className="m-0 text-subtitle">
        Identificación
      </h2>
      <p className="m-0 text-caption text-ink-muted">Nombre, fecha de nacimiento, teléfono y correo se editan con «Editar» en la ficha.</p>
      {fromRecord.length > 0 && (
        <div data-missing="true">
          <Alert tone="warning">Para validar falta en la ficha: {fromRecord.join(' y ')}. Agrégalo con «Editar», arriba.</Alert>
        </div>
      )}
      <fieldset disabled={!canWrite} className="m-0 grid grid-cols-1 gap-3 border-0 p-0 sm:grid-cols-2">
        <Select label="Sexo (obligatorio)" placeholder="Elige" options={SEX_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={f.sex} error={showMissing && !f.sex ? SEX_HINT : undefined} data-missing={need(!f.sex) ? 'true' : undefined} onChange={set('sex')} />
        <Input label="CURP (opcional)" value={f.curp} maxLength={18} autoCapitalize="characters" onChange={set('curp')} />
        <Select label="Estado civil (opcional)" placeholder="Elige" options={MARITAL_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={f.maritalStatus} onChange={set('maritalStatus')} />
        <Input label="Ocupación (opcional)" value={f.occupation} maxLength={80} onChange={set('occupation')} />
        <Input label="Domicilio (opcional)" value={f.address} maxLength={300} className="sm:col-span-2" onChange={set('address')} />
        <Input label="Contacto de emergencia (opcional)" value={f.emergencyName} maxLength={120} onChange={set('emergencyName')} />
        <Input label="Teléfono de emergencia (opcional)" type="tel" inputMode="tel" value={f.emergencyPhone} onChange={set('emergencyPhone')} />
        {(minor || f.guardianName) && (
          <>
            <Input label={minor ? 'Tutor (obligatorio: es menor de edad)' : 'Tutor'} value={f.guardianName} maxLength={120} error={need(minor && !f.guardianName.trim())} data-missing={need(minor && !f.guardianName.trim()) ? 'true' : undefined} onChange={set('guardianName')} />
            <Input label={minor ? 'Parentesco del tutor (obligatorio)' : 'Parentesco del tutor'} value={f.guardianRelationship} maxLength={40} placeholder="Ej. Madre" error={need(minor && !f.guardianRelationship.trim())} onChange={set('guardianRelationship')} />
            <Input label={minor ? 'Teléfono del tutor (obligatorio)' : 'Teléfono del tutor'} type="tel" inputMode="tel" value={f.guardianPhone} error={need(minor && !f.guardianPhone.trim())} onChange={set('guardianPhone')} />
          </>
        )}
      </fieldset>
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">Guardamos la identificación.</Alert>}
      {canWrite && (
        <Button variant="soft" className="self-start" loading={busy} onClick={() => void save()}>
          Guardar identificación
        </Button>
      )}
    </Card>
  )
}

// ── Antecedentes (§3.2–3.9) ────────────────────────────────────────────────────
/** Aviso tras pulsar guardar: verde si se guardó, informativo si no había cambios. */
type Notice = { tone: 'success' | 'info'; text: string }

function HistoryForm({
  patient,
  history,
  canWrite,
  showMissing,
  onMissing,
  onSaved,
  getIdentity,
  notice = null,
  onNotice,
}: {
  patient: Patient
  history: ClinicalHistory
  canWrite: boolean
  showMissing: boolean
  onMissing: () => void
  onSaved: () => void
  getIdentity?: () => IdentityApi | null
  notice?: Notice | null
  onNotice?: (n: Notice | null) => void
}) {
  const [c, setC] = useState<HistoryContent>(history.content ?? {})
  const [busy, setBusy] = useState<'save' | 'validate' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const v = (path: string[]) => getIn(c, path)
  const put = (path: string[], value: unknown) => {
    setDirty(true)
    onNotice?.(null)
    setC((x) => setIn(x, path, value))
  }
  const text = (path: string[]) => String(v(path) ?? '')
  const gineco = showsGineco(patient.sex, patient.birth_date)
  // Campos marcados: se recalculan al capturar, así la marca se quita en cuanto se llena.
  const motivoError = useId()
  const miss = new Set<MissingKey>(showMissing ? missingFields(c, patient).map((m) => m.key) : [])
  const meds = (v(['farmacos', 'medicamentos']) as Record<string, string>[] | undefined) ?? []
  const allergies = (v(['farmacos', 'alergias']) as Record<string, string>[] | undefined) ?? []

  const save = async (validate: boolean) => {
    setError(null)
    onNotice?.(null)
    // Si la identificación (sexo, tutor…) tiene cambios sin guardar, se guardan primero.
    let pt = patient
    const identity = getIdentity?.()
    const identityChanged = Boolean(identity?.dirty)
    if (identity?.dirty) {
      setBusy(validate ? 'validate' : 'save')
      const ok = await identity.save()
      setBusy(null)
      if (!ok) {
        setError('Revisa la identificación, arriba.')
        return
      }
      pt = { ...patient, ...identity.draft }
    }
    if (validate) {
      const missing = missingForValidation(c, pt)
      if (missing.length) {
        setError(missingMessage(missing))
        onMissing()
        return
      }
    }
    // Sin cambios en los antecedentes no se crea otra versión.
    const unchanged = history.version !== null && sameContent(c, history.content)
    if (unchanged && (!validate || history.validated_at)) {
      setDirty(false)
      onNotice?.(
        identityChanged
          ? { tone: 'success', text: 'Guardamos la identificación. Los antecedentes no tenían cambios.' }
          : { tone: 'info', text: validate ? 'La historia ya estaba guardada y validada. No hay cambios nuevos.' : 'La historia ya estaba guardada. No hay cambios nuevos.' },
      )
      return
    }
    setBusy(validate ? 'validate' : 'save')
    try {
      // Sin cambios pero sin validar: solo se valida lo que ya estaba.
      if (unchanged) await validateClinicalHistory(patient.id)
      else await saveClinicalHistory(patient.id, c, validate)
      onNotice?.({ tone: 'success', text: validate ? 'Guardamos y validamos la historia clínica.' : 'Guardamos la historia clínica.' })
      onSaved()
    } catch (e) {
      const missing = validate ? missingForValidation(c, pt) : []
      if (missing.length) {
        setError(missingMessage(missing))
        onMissing()
      } else {
        setError(rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa los antecedentes.' }))
      }
      setBusy(null)
    }
  }

  return (
    <form
      aria-label="Antecedentes"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void save(false)
      }}
      className="flex flex-col gap-4"
    >
      {canWrite && <p className="m-0 text-caption text-ink-muted">Lo marcado como «obligatorio» se necesita para validar la historia.</p>}
      <fieldset disabled={!canWrite} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <SectionCard title="Motivo de consulta">
          <div className="flex flex-col gap-1.5" data-missing={miss.has('motivo') ? 'true' : undefined}>
            <label className="flex flex-col gap-1.5 text-ui font-medium">
              <span>
                Qué le pasa al paciente <Required />
              </span>
              <textarea
                className={cn(textareaClasses, miss.has('motivo') && 'border-error')}
                aria-invalid={miss.has('motivo') || undefined}
                aria-describedby={miss.has('motivo') ? motivoError : undefined}
                rows={2}
                maxLength={1000}
                value={text(['motivo', 'texto'])}
                onChange={(e) => put(['motivo', 'texto'], e.target.value)}
              />
            </label>
            {miss.has('motivo') && (
              <span id={motivoError} className="text-caption text-error">
                Falta para validar.
              </span>
            )}
          </div>
          <TriField label="¿Presenta dolor?" value={tri(v(['motivo', 'dolor']))} onChange={(x) => put(['motivo', 'dolor'], x)} />
          {v(['motivo', 'dolor']) === true && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Piezas (FDI)" placeholder="Ej. 36, 37" value={text(['motivo', 'piezas'])} onChange={(e) => put(['motivo', 'piezas'], e.target.value)} />
              <Input label="Intensidad (0 a 10)" type="number" min={0} max={10} value={text(['motivo', 'intensidad'])} onChange={(e) => put(['motivo', 'intensidad'], e.target.value === '' ? undefined : Number(e.target.value))} />
              <Input label="Desde cuándo" value={text(['motivo', 'inicio'])} onChange={(e) => put(['motivo', 'inicio'], e.target.value)} />
              <Input label="Tipo de dolor" placeholder="Punzante, pulsátil, sordo…" value={text(['motivo', 'tipo'])} onChange={(e) => put(['motivo', 'tipo'], e.target.value)} />
              <Input label="Qué lo desencadena" placeholder="Frío, calor, masticar…" value={text(['motivo', 'desencadena'])} onChange={(e) => put(['motivo', 'desencadena'], e.target.value)} />
              <Input label="Qué lo alivia" value={text(['motivo', 'alivia'])} onChange={(e) => put(['motivo', 'alivia'], e.target.value)} />
            </div>
          )}
        </SectionCard>

        <SectionCard title="Antecedentes heredofamiliares">
          <Checkbox label="Ninguno conocido" checked={v(['heredofamiliares', 'ninguno']) === true} onChange={(e) => put(['heredofamiliares', 'ninguno'], e.target.checked || undefined)} />
          {v(['heredofamiliares', 'ninguno']) !== true &&
            HEREDO.map(([k, label]) => (
              <div key={k} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr] sm:items-end">
                <TriField label={label} value={tri(v(['heredofamiliares', k, 'si']))} onChange={(x) => put(['heredofamiliares', k, 'si'], x)} />
                {v(['heredofamiliares', k, 'si']) === true && <Input label={`Parentesco (${label.toLowerCase()})`} value={text(['heredofamiliares', k, 'parentesco'])} onChange={(e) => put(['heredofamiliares', k, 'parentesco'], e.target.value)} />}
              </div>
            ))}
        </SectionCard>

        <SectionCard title="Antecedentes personales patológicos">
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {PATOLOGICOS.map(([k, label]) => (
              <TriField key={k} label={label} value={tri(v(['patologicos', k]))} onChange={(x) => put(['patologicos', k], x)} />
            ))}
          </div>
          <Input label="Otras enfermedades" value={text(['patologicos', 'otras'])} maxLength={300} onChange={(e) => put(['patologicos', 'otras'], e.target.value)} />
          <Input label="Hospitalizaciones (motivo y fecha)" value={text(['patologicos', 'hospitalizaciones'])} maxLength={300} onChange={(e) => put(['patologicos', 'hospitalizaciones'], e.target.value)} />
          <Input label="Cirugías (cuál y fecha)" value={text(['patologicos', 'cirugias'])} maxLength={300} onChange={(e) => put(['patologicos', 'cirugias'], e.target.value)} />
        </SectionCard>

        <SectionCard title="No patológicos y hábitos">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TriField label="Tabaquismo" value={tri(v(['no_patologicos', 'tabaco']))} onChange={(x) => put(['no_patologicos', 'tabaco'], x)} />
            {v(['no_patologicos', 'tabaco']) === true ? <Input label="Cigarros al día" type="number" min={0} value={text(['no_patologicos', 'cigarros'])} onChange={(e) => put(['no_patologicos', 'cigarros'], e.target.value)} /> : <span />}
            <TriField label="Alcohol" value={tri(v(['no_patologicos', 'alcohol']))} onChange={(x) => put(['no_patologicos', 'alcohol'], x)} />
            {v(['no_patologicos', 'alcohol']) === true ? <Input label="Frecuencia" value={text(['no_patologicos', 'alcohol_frecuencia'])} onChange={(e) => put(['no_patologicos', 'alcohol_frecuencia'], e.target.value)} /> : <span />}
            <TriField label="Otras sustancias" value={tri(v(['no_patologicos', 'sustancias']))} onChange={(x) => put(['no_patologicos', 'sustancias'], x)} />
            {v(['no_patologicos', 'sustancias']) === true ? <Input label="Cuál" value={text(['no_patologicos', 'sustancias_cual'])} onChange={(e) => put(['no_patologicos', 'sustancias_cual'], e.target.value)} /> : <span />}
            <Input label="Cepillado (veces al día)" type="number" min={0} max={10} value={text(['no_patologicos', 'cepillado'])} onChange={(e) => put(['no_patologicos', 'cepillado'], e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {HABITOS.map(([k, label]) => (
              <TriField key={k} label={label} value={tri(v(['no_patologicos', k]))} onChange={(x) => put(['no_patologicos', k], x)} />
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Farmacológicos y alergias">
          <TriField label="¿Toma anticoagulantes o bifosfonatos?" required missing={miss.has('anticoagulantes')} value={tri(v(['farmacos', 'anticoagulantes']))} onChange={(x) => put(['farmacos', 'anticoagulantes'], x)} />
          <TriField label="¿Ha tenido reacciones a anestésicos locales?" required missing={miss.has('anestesia')} value={tri(v(['farmacos', 'anestesia', 'si']))} onChange={(x) => put(['farmacos', 'anestesia', 'si'], x)} />
          {v(['farmacos', 'anestesia', 'si']) === true && <Input label="¿Cuál reacción?" value={text(['farmacos', 'anestesia', 'cual'])} onChange={(e) => put(['farmacos', 'anestesia', 'cual'], e.target.value)} />}
          <ListEditor
            title="Medicamentos actuales"
            addLabel="Agregar medicamento"
            rows={meds}
            fields={[['nombre', 'Medicamento'], ['dosis', 'Dosis'], ['frecuencia', 'Frecuencia']]}
            onChange={(rows) => put(['farmacos', 'medicamentos'], rows.length ? rows : undefined)}
          />
          <ListEditor
            title="Alergias"
            addLabel="Agregar alergia"
            rows={allergies}
            fields={[['a_que', 'A qué'], ['reaccion', 'Reacción']]}
            select={{ key: 'tipo', label: 'Tipo', options: ALLERGY_TYPES.map((o) => ({ value: o.value, label: o.label })) }}
            onChange={(rows) => put(['farmacos', 'alergias'], rows.length ? rows : undefined)}
          />
        </SectionCard>

        <SectionCard title="Interrogatorio por aparatos y sistemas">
          {canWrite && (
            <Button size="sm" variant="secondary" className="self-start" onClick={() => {
              setDirty(true)
              setC((x) => allSystemsClear(x))
            }}>
              Todo sin alteraciones
            </Button>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {APARATOS.map(([k, label]) => (
              <div key={k} className="flex flex-col gap-2">
                <Select
                  label={label}
                  placeholder="Sin respuesta"
                  options={[
                    { value: 'sin', label: 'Sin alteraciones' },
                    { value: 'con', label: 'Con alteración' },
                  ]}
                  value={text(['aparatos', k, 'estado'])}
                  onChange={(e) => put(['aparatos', k, 'estado'], e.target.value || undefined)}
                />
                {v(['aparatos', k, 'estado']) === 'con' && <Input label={`Nota (${label.toLowerCase()})`} value={text(['aparatos', k, 'nota'])} onChange={(e) => put(['aparatos', k, 'nota'], e.target.value)} />}
              </div>
            ))}
          </div>
        </SectionCard>

        {gineco && (
          <SectionCard title="Gineco-obstétricos">
            <TriField label="Embarazo" value={tri(v(['gineco', 'embarazo']))} onChange={(x) => put(['gineco', 'embarazo'], x)} />
            {v(['gineco', 'embarazo']) === true && <Input label="Semanas de gestación" type="number" min={1} max={45} value={text(['gineco', 'semanas'])} onChange={(e) => put(['gineco', 'semanas'], e.target.value === '' ? undefined : Number(e.target.value))} />}
            <TriField label="Lactancia" value={tri(v(['gineco', 'lactancia']))} onChange={(x) => put(['gineco', 'lactancia'], x)} />
            <Input label="Fecha de última menstruación" type="date" value={text(['gineco', 'fum'])} onChange={(e) => put(['gineco', 'fum'], e.target.value || undefined)} />
          </SectionCard>
        )}

        <SectionCard title="Antecedentes odontológicos">
          <Input label="Última visita al dentista" value={text(['odontologicos', 'ultima_visita'])} onChange={(e) => put(['odontologicos', 'ultima_visita'], e.target.value)} />
          <Input label="Tratamientos previos" placeholder="Extracciones, endodoncias, ortodoncia…" value={text(['odontologicos', 'tratamientos'])} maxLength={300} onChange={(e) => put(['odontologicos', 'tratamientos'], e.target.value)} />
          <Input label="Experiencias negativas" value={text(['odontologicos', 'experiencias'])} maxLength={300} onChange={(e) => put(['odontologicos', 'experiencias'], e.target.value)} />
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {ODONTO.map(([k, label]) => (
              <TriField key={k} label={label} value={tri(v(['odontologicos', k]))} onChange={(x) => put(['odontologicos', k], x)} />
            ))}
          </div>
        </SectionCard>
      </fieldset>

      {error && !canWrite && <Alert tone="error">{error}</Alert>}
      {canWrite && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 flex flex-col gap-2 lg:bottom-4">
          {/* El aviso (p. ej. «Para validar falta: …») flota siempre justo encima de los botones. */}
          {error && (
            <div data-testid="history-floating-error" className="rounded-lg shadow-md">
              <Alert tone="error">{error}</Alert>
            </div>
          )}
          {notice && !error && (
            <div data-testid="history-floating-notice" className="rounded-lg shadow-md">
              <Alert tone={notice.tone}>{notice.text}</Alert>
            </div>
          )}
          <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-surface-raised p-3 shadow-sm">
            <Button type="submit" variant={history.can_validate ? 'secondary' : 'primary'} loading={busy === 'save'} disabled={!dirty && history.version !== null}>
              {history.can_validate ? 'Guardar sin validar' : 'Guardar precaptura'}
            </Button>
            {history.can_validate && (
              <Button type="button" loading={busy === 'validate'} onClick={() => void save(true)}>
                Guardar y validar
              </Button>
            )}
            <span className="self-center text-caption text-ink-muted">Cada guardado crea una versión; nada se borra.</span>
          </div>
        </div>
      )}
    </form>
  )
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <Card as="section" aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="m-0 text-ui font-semibold">
        {title}
      </h3>
      {children}
    </Card>
  )
}

/** Sí / No que empieza sin respuesta. */
/** «(obligatorio)»: lo que se necesita para validar la historia. */
function Required() {
  return <span className="font-semibold text-orange-text">(obligatorio)</span>
}

function TriField({ label, value, onChange, required, missing }: { label: string; value: boolean | undefined; onChange: (v: boolean | undefined) => void; required?: boolean; missing?: boolean }) {
  const name = useId()
  return (
    <fieldset
      aria-invalid={missing || undefined}
      data-missing={missing ? 'true' : undefined}
      className={cn('m-0 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-0 p-0', missing && 'rounded-md bg-error-soft px-2 ring-1 ring-error')}
    >
      <legend className={cn('float-left p-0 text-ui', missing && 'font-semibold text-error')}>
        {label}
        {required && (
          <>
            {' '}
            <Required />
          </>
        )}
        {missing && <span className="font-normal"> · Falta para validar</span>}
      </legend>
      <span className="flex items-center gap-4">
        <label className="flex min-h-11 items-center gap-2 text-ui">
          <input type="radio" name={name} className="size-5 accent-violet" checked={value === true} onChange={() => onChange(true)} />
          Sí
        </label>
        <label className="flex min-h-11 items-center gap-2 text-ui">
          <input type="radio" name={name} className="size-5 accent-violet" checked={value === false} onChange={() => onChange(false)} />
          No
        </label>
      </span>
    </fieldset>
  )
}

function ListEditor({
  title,
  addLabel,
  rows,
  fields,
  select,
  onChange,
}: {
  title: string
  addLabel: string
  rows: Record<string, string>[]
  fields: [string, string][]
  select?: { key: string; label: string; options: { value: string; label: string }[] }
  onChange: (rows: Record<string, string>[]) => void
}) {
  const update = (i: number, k: string, value: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: value } : r)))
  return (
    <div className="flex flex-col gap-2">
      <span className="text-ui font-medium">{title}</span>
      {rows.length === 0 && <p className="m-0 text-caption text-ink-muted">Ninguno registrado.</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-1 items-end gap-2 rounded-md border border-border p-3 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))_auto]">
          {select && <Select label={select.label} placeholder="Elige" options={select.options} value={r[select.key] ?? ''} onChange={(e) => update(i, select.key, e.target.value)} />}
          {fields.map(([k, label]) => (
            <Input key={k} label={label} value={r[k] ?? ''} maxLength={120} onChange={(e) => update(i, k, e.target.value)} />
          ))}
          <Button size="sm" variant="ghost" aria-label={`Quitar ${title.toLowerCase()} ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            Quitar
          </Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" className="self-start" onClick={() => onChange([...rows, {}])}>
        {addLabel}
      </Button>
    </div>
  )
}

// ── Versiones anteriores (HC-A2) ───────────────────────────────────────────────
function VersionsCard({ patientId, history }: { patientId: string; history: ClinicalHistory }) {
  const [open, setOpen] = useState<HistoryVersion | null>(null)
  const [loading, setLoading] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const show = async (version: number) => {
    setLoading(version)
    setError(null)
    try {
      setOpen(await fetchHistoryVersion(patientId, version))
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }))
    } finally {
      setLoading(null)
    }
  }
  return (
    <Card as="section" aria-labelledby="hc-versiones" className="flex flex-col gap-3">
      <h2 id="hc-versiones" className="m-0 text-subtitle">
        Versiones
      </h2>
      <p className="m-0 text-caption text-ink-muted">Cada guardado es una versión. Abrir una queda en la bitácora del paciente.</p>
      <ul aria-label="Versiones de la historia" className="m-0 flex list-none flex-col p-0">
        {(history.history ?? []).map((v) => (
          <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 first:border-t-0">
            <span className="flex min-w-0 flex-col text-ui">
              <span className="font-semibold">
                Versión {v.version}
                {v.version === history.version ? ' · vigente' : ''}
              </span>
              <span className="text-caption text-ink-muted">
                {dateTimeFmt.format(new Date(v.created_at))} · capturó {v.captured_by ?? 'el equipo'}
                {v.validated_at ? ` · validó ${v.validated_by ?? 'un doctor'}` : ' · sin validar'}
              </span>
            </span>
            {v.version !== history.version && (
              <Button size="sm" variant="secondary" loading={loading === v.version} aria-label={`Ver la versión ${v.version}`} onClick={() => void show(v.version)}>
                Ver
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && <Alert tone="error">{error}</Alert>}
      {open && (
        <section aria-label={`Versión ${open.version}`} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="m-0 text-ui font-semibold">Versión {open.version} (solo lectura)</h3>
            <button type="button" onClick={() => setOpen(null)} className="min-h-11 text-ui font-semibold text-violet">
              Cerrar
            </button>
          </div>
          {open.alerts.length > 0 && <p className="m-0 text-ui text-error">Alertas: {open.alerts.map((a) => a.label).join(' · ')}</p>}
          {summarizeHistory(open.content).map((sec) => (
            <div key={sec.title} className="flex flex-col">
              <span className="text-caption font-semibold text-ink-muted">{sec.title}</span>
              <span className="text-ui">{sec.lines.join(' · ')}</span>
            </div>
          ))}
          {summarizeHistory(open.content).length === 0 && <p className="m-0 text-ui text-ink-muted">Esta versión no tiene respuestas.</p>}
        </section>
      )}
    </Card>
  )
}
