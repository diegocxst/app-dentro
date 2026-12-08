import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { fetchClinicalExam, fetchExamVersion, saveClinicalExam, type ClinicalExam, type ExamDocument, type ExamVersion } from '@/data/clinicalExam'
import { listDocuments } from '@/data/documents'
import { searchCie10 } from '@/lib/cie10'
import {
  ANGLE_OPTIONS,
  bmi,
  BMI_REF,
  cleanExam,
  EXTRA_ITEMS,
  examProblem,
  INTRA_ITEMS,
  LIMITS,
  outOfRange,
  PROFILE_OPTIONS,
  PROGNOSIS_OPTIONS,
  STUDY_TYPES,
  summarizeExam,
  VITALS,
  type Diagnosis,
  type ExamContent,
  type ExtraKey,
  type Finding,
  type FindingState,
  type IntraKey,
  type Prognosis,
  type Study,
  type StudyType,
  type VitalKey,
} from '@/lib/clinicalExam'
import { rpcErrorMessage } from '@/lib/errors'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'
const FINDING_OPTIONS = [
  { value: 'normal', label: 'Normal' },
  { value: 'alterado', label: 'Alterado' },
]

/** Números que se capturan como texto (para no perder «36.» mientras se escribe). */
type NumKey = `v.${VitalKey}` | 'apertura' | 'placa'
const numFrom = (c: ExamContent): Record<NumKey, string> => {
  const r = {} as Record<NumKey, string>
  for (const v of VITALS) r[`v.${v.key}`] = c.vitales?.[v.key] != null ? String(c.vitales[v.key]) : ''
  r.apertura = c.extraoral?.apertura_mm != null ? String(c.extraoral.apertura_mm) : ''
  r.placa = c.intraoral?.placa_pct != null ? String(c.intraoral.placa_pct) : ''
  return r
}
const parseNum = (s: string): number | null | 'bad' => {
  const t = s.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : 'bad'
}

/**
 * Sub-pestaña «Exploración y diagnóstico» de la historia clínica (M7-B · HC-B1): signos
 * vitales con IMC, exploración extra e intraoral, estudios ligados a Documentos,
 * diagnóstico CIE-10 y pronóstico. Cada guardado es una versión; nada se borra.
 */
export function ExamTab({ patientId, canWrite, onGoToOdontogram }: { patientId: string; canWrite: boolean; onGoToOdontogram?: () => void }) {
  const [exam, setExam] = useState<ClinicalExam | null>(null)
  const [docs, setDocs] = useState<ExamDocument[]>([])
  const [failed, setFailed] = useState<'denied' | 'error' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    fetchClinicalExam(patientId).then(
      (e) => {
        if (!current) return
        setFailed(null)
        setExam(e)
      },
      (e: { code?: string }) => current && setFailed(e?.code === '42501' ? 'denied' : 'error'),
    )
    listDocuments(patientId).then(
      (ds) => current && setDocs(ds.map((d) => ({ id: d.id, name: d.name, kind: d.kind, archived_at: d.archived_at }))),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [patientId, attempt])

  if (failed === 'denied') return <Alert tone="info">La exploración y el diagnóstico los ven los doctores, la dueña o el dueño y la administración.</Alert>
  if (failed) return <LoadError title="No pudimos abrir la exploración" onRetry={reload} />
  if (!exam) return <Skeleton className="h-64 w-full" label="Abriendo la exploración" />
  const editable = canWrite && exam.can_edit
  return (
    <div className="flex flex-col gap-4">
      <Card as="section" aria-label="Estado de la exploración" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-subtitle">Exploración y diagnóstico</h2>
          {exam.version === null ? <Badge tone="neutral">Sin capturar</Badge> : <Badge tone="success">Versión {exam.version}</Badge>}
        </div>
        <p className="m-0 text-ui text-ink-muted">
          {exam.version === null
            ? editable
              ? 'Aún no hay exploración. Captúrala abajo; cada guardado crea una versión.'
              : 'Aún no hay exploración.'
            : `Capturó ${exam.captured_by ?? 'alguien del equipo'} el ${dateTimeFmt.format(new Date(exam.captured_at ?? ''))}.`}
        </p>
        {!exam.can_edit && <p className="m-0 text-caption text-ink-muted">Solo lectura: la capturan los doctores, la dueña o el dueño y el pasante.</p>}
      </Card>
      <ExamForm key={`f-${exam.version ?? 0}`} patientId={patientId} exam={exam} docs={docs} editable={editable} onSaved={reload} />
      <Card as="section" aria-labelledby="ex-plan" className="flex flex-col gap-2">
        <h2 id="ex-plan" className="m-0 text-subtitle">
          Plan de tratamiento
        </h2>
        <p className="m-0 text-ui text-ink-muted">El plan es el del odontograma: ahí marcas lo planeado por pieza y lo pasas a presupuesto.</p>
        {onGoToOdontogram && (
          <Button size="sm" variant="secondary" className="self-start" onClick={onGoToOdontogram}>
            Ir al odontograma
          </Button>
        )}
      </Card>
      {exam.history.length > 1 && <VersionsCard key={`v-${exam.version ?? 0}`} patientId={patientId} exam={exam} />}
    </div>
  )
}

function ExamForm({ patientId, exam, docs, editable, onSaved }: { patientId: string; exam: ClinicalExam; docs: ExamDocument[]; editable: boolean; onSaved: () => void }) {
  const [c, setC] = useState<ExamContent>(exam.content ?? {})
  const [nums, setNums] = useState(() => numFrom(exam.content ?? {}))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const touch = () => {
    setDirty(true)
    setError(null)
  }
  const setNum = (k: NumKey) => (e: { target: { value: string } }) => {
    touch()
    setNums((x) => ({ ...x, [k]: e.target.value }))
  }
  const num = (k: NumKey) => {
    const n = parseNum(nums[k])
    return n === 'bad' ? null : n
  }
  const setFinding = (sec: 'extraoral' | 'intraoral', k: ExtraKey | IntraKey, f: Finding) => {
    touch()
    setC((x) => ({ ...x, [sec]: { ...(x[sec] ?? {}), [k]: f } }))
  }
  const allNormal = (sec: 'extraoral' | 'intraoral') => {
    touch()
    const items = sec === 'extraoral' ? EXTRA_ITEMS : INTRA_ITEMS
    setC((x) => {
      const cur = { ...(x[sec] ?? {}) } as Record<string, Finding | undefined>
      for (const [k] of items) if (!cur[k]?.estado) cur[k] = { ...(cur[k] ?? {}), estado: 'normal' }
      return { ...x, [sec]: cur }
    })
  }
  const studies = c.estudios ?? []
  const setStudies = (list: Study[]) => {
    touch()
    setC((x) => ({ ...x, estudios: list }))
  }
  const diagnoses = c.diagnosticos ?? []
  const setDiagnoses = (list: Diagnosis[]) => {
    touch()
    setC((x) => ({ ...x, diagnosticos: list }))
  }
  const imc = bmi(num('v.peso'), num('v.talla'))

  const save = async () => {
    setError(null)
    const vit: Partial<Record<VitalKey, number | null>> = {}
    for (const v of VITALS) {
      const n = parseNum(nums[`v.${v.key}`])
      if (n === 'bad') return setError(`Revisa ${v.label.toLowerCase()}: escribe solo números.`)
      vit[v.key] = n
    }
    const apertura = parseNum(nums.apertura)
    const placa = parseNum(nums.placa)
    if (apertura === 'bad') return setError('Revisa la apertura bucal: escribe solo números.')
    if (placa === 'bad') return setError('Revisa el índice de placa: escribe solo números.')
    const content = cleanExam({
      ...c,
      vitales: vit,
      extraoral: { ...(c.extraoral ?? {}), apertura_mm: apertura },
      intraoral: { ...(c.intraoral ?? {}), placa_pct: placa },
    })
    const problem = examProblem(content)
    if (problem) return setError(problem)
    setBusy(true)
    try {
      await saveClinicalExam(patientId, content)
      onSaved()
    } catch (e) {
      const code = (e as { code?: string }).code
      setError(code === 'P0002' ? 'Uno de los archivos ya no está en los documentos del paciente. Elige otro.' : rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa la exploración.' }))
      setBusy(false)
    }
  }

  // Archivos que se pueden ligar: los activos y los que ya estaban ligados.
  const linked = new Set(studies.map((s) => s.document_id).filter(Boolean))
  const docOptions = [...docs.filter((d) => !d.archived_at || linked.has(d.id)), ...exam.documents.filter((d) => !docs.some((x) => x.id === d.id))].map((d) => ({
    value: d.id,
    label: d.archived_at ? `${d.name} (archivado)` : d.name,
  }))

  return (
    <form
      aria-label="Exploración"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      className="flex flex-col gap-4"
    >
      <fieldset disabled={!editable} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <Section title="Signos vitales y somatometría">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {VITALS.map((v) => {
              const n = num(`v.${v.key}`)
              return (
                <div key={v.key} className="flex flex-col gap-1">
                  <Input label={`${v.label} (${v.unit})`} inputMode="decimal" value={nums[`v.${v.key}`]} onChange={setNum(`v.${v.key}`)} />
                  {outOfRange(n, v.ref) && <RangeFlag text={`Fuera del rango de referencia (${v.ref![0]}–${v.ref![1]})`} />}
                </div>
              )
            })}
            <div className="flex flex-col justify-end gap-1" aria-live="polite">
              <span className="text-ui font-medium">IMC</span>
              <span className="min-h-11 content-center text-ui">{imc ?? 'Escribe peso y talla'}</span>
              {outOfRange(imc, BMI_REF) && <RangeFlag text={`Fuera del rango de referencia (${BMI_REF[0]}–${BMI_REF[1]})`} />}
            </div>
          </div>
          <p className="m-0 text-caption text-ink-muted">Los rangos son de referencia para adulto; dentro no da indicaciones clínicas.</p>
        </Section>

        <Section title="Exploración extraoral" action={editable ? <Button size="sm" variant="secondary" onClick={() => allNormal('extraoral')}>Todo normal</Button> : null}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {EXTRA_ITEMS.map(([k, label]) => (
              <FindingField key={k} label={label} value={c.extraoral?.[k] ?? {}} onChange={(f) => setFinding('extraoral', k, f)} />
            ))}
            <Select
              label="Perfil"
              placeholder="Sin revisar"
              options={PROFILE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={c.extraoral?.perfil ?? ''}
              onChange={(e) => {
                touch()
                setC((x) => ({ ...x, extraoral: { ...(x.extraoral ?? {}), perfil: (e.target.value || null) as 'recto' | 'concavo' | 'convexo' | null } }))
              }}
            />
            <Input label="Apertura bucal (mm)" inputMode="decimal" value={nums.apertura} onChange={setNum('apertura')} />
          </div>
        </Section>

        <Section title="Exploración intraoral" action={editable ? <Button size="sm" variant="secondary" onClick={() => allNormal('intraoral')}>Todo normal</Button> : null}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {INTRA_ITEMS.map(([k, label]) => (
              <FindingField key={k} label={label} value={c.intraoral?.[k] ?? {}} onChange={(f) => setFinding('intraoral', k, f)} />
            ))}
            <Select
              label="Oclusión (clase de Angle)"
              placeholder="Sin revisar"
              options={ANGLE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={c.intraoral?.oclusion?.angle ?? ''}
              onChange={(e) => {
                touch()
                setC((x) => ({ ...x, intraoral: { ...(x.intraoral ?? {}), oclusion: { ...(x.intraoral?.oclusion ?? {}), angle: (e.target.value || null) as 'I' | 'II' | 'III' | null } } }))
              }}
            />
            <Input
              label="Mordidas y notas de la oclusión"
              placeholder="Abierta, cruzada, profunda…"
              maxLength={LIMITS.note}
              value={c.intraoral?.oclusion?.nota ?? ''}
              onChange={(e) => {
                touch()
                setC((x) => ({ ...x, intraoral: { ...(x.intraoral ?? {}), oclusion: { ...(x.intraoral?.oclusion ?? {}), nota: e.target.value } } }))
              }}
            />
            <Input label="Índice de placa (%)" inputMode="decimal" value={nums.placa} onChange={setNum('placa')} />
          </div>
        </Section>

        <Section title="Estudios complementarios">
          {studies.length === 0 && <p className="m-0 text-caption text-ink-muted">Ningún estudio registrado.</p>}
          {studies.map((s, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Select
                  label={`Tipo del estudio ${i + 1}`}
                  options={STUDY_TYPES.map((t) => ({ value: t.value, label: t.label }))}
                  value={s.tipo}
                  onChange={(e) => setStudies(studies.map((x, j) => (j === i ? { ...x, tipo: e.target.value as StudyType } : x)))}
                />
                <Select
                  label={`Archivo del estudio ${i + 1}`}
                  placeholder="Sin archivo"
                  options={docOptions}
                  value={s.document_id ?? ''}
                  onChange={(e) => setStudies(studies.map((x, j) => (j === i ? { ...x, document_id: e.target.value || null } : x)))}
                />
              </div>
              <label className="flex flex-col gap-1.5 text-ui font-medium">
                {`Interpretación del estudio ${i + 1}`}
                <textarea className={textareaClasses} rows={2} maxLength={LIMITS.interpretation} value={s.interpretacion ?? ''} onChange={(e) => setStudies(studies.map((x, j) => (j === i ? { ...x, interpretacion: e.target.value } : x)))} />
              </label>
              {editable && (
                <Button size="sm" variant="ghost" className="self-start" aria-label={`Quitar el estudio ${i + 1}`} onClick={() => setStudies(studies.filter((_, j) => j !== i))}>
                  Quitar
                </Button>
              )}
            </div>
          ))}
          {docs.length === 0 && editable && <p className="m-0 text-caption text-ink-muted">Para ligar un archivo, súbelo primero en la pestaña Documentos.</p>}
          {editable && studies.length < LIMITS.studies && (
            <Button size="sm" variant="secondary" className="self-start" onClick={() => setStudies([...studies, { tipo: 'periapical' }])}>
              Agregar estudio
            </Button>
          )}
        </Section>

        <Section title="Diagnóstico">
          {diagnoses.length === 0 && <p className="m-0 text-caption text-ink-muted">Sin diagnósticos. El primero que agregues queda como principal.</p>}
          {diagnoses.length > 0 && (
            <ul aria-label="Diagnósticos" className="m-0 flex list-none flex-col gap-2 p-0">
              {diagnoses.map((d, i) => (
                <DiagnosisRow
                  key={`${d.code ?? 'libre'}-${i}`}
                  index={i}
                  d={d}
                  editable={editable}
                  onPrincipal={() => setDiagnoses(diagnoses.map((x, j) => ({ ...x, principal: j === i })))}
                  onLabel={(label) => setDiagnoses(diagnoses.map((x, j) => (j === i ? { ...x, label } : x)))}
                  onRemove={() => {
                    const rest = diagnoses.filter((_, j) => j !== i)
                    if (d.principal && rest.length) rest[0] = { ...rest[0]!, principal: true }
                    setDiagnoses(rest)
                  }}
                />
              ))}
            </ul>
          )}
          {editable && diagnoses.length < LIMITS.diagnoses && (
            <DiagnosisPicker
              taken={new Set(diagnoses.map((d) => d.code).filter((x): x is string => Boolean(x)))}
              onAdd={(code, label) => setDiagnoses([...diagnoses, { code, label, principal: diagnoses.length === 0 }])}
            />
          )}
        </Section>

        <Section title="Pronóstico">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Elige el pronóstico"
              placeholder="Sin elegir"
              options={PROGNOSIS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={c.pronostico?.valor ?? ''}
              onChange={(e) => {
                touch()
                setC((x) => ({ ...x, pronostico: { ...(x.pronostico ?? {}), valor: (e.target.value || null) as Prognosis | null } }))
              }}
            />
            <Input
              label="Nota del pronóstico"
              maxLength={LIMITS.prognosisNote}
              value={c.pronostico?.nota ?? ''}
              onChange={(e) => {
                touch()
                setC((x) => ({ ...x, pronostico: { ...(x.pronostico ?? {}), nota: e.target.value } }))
              }}
            />
          </div>
        </Section>
      </fieldset>

      {error && <Alert tone="error">{error}</Alert>}
      {editable && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 flex flex-wrap gap-2 rounded-lg border border-border bg-surface-raised p-3 shadow-sm lg:bottom-4">
          <Button type="submit" loading={busy} disabled={!dirty}>
            Guardar exploración
          </Button>
          <span className="self-center text-caption text-ink-muted">Cada guardado crea una versión; nada se borra.</span>
        </div>
      )}
    </form>
  )
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <Card as="section" aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="m-0 text-ui font-semibold">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </Card>
  )
}

function RangeFlag({ text }: { text: string }) {
  return <span className="text-caption font-semibold text-orange-text">{text}</span>
}

/** Un punto de la exploración: «Normal» / «Alterado» (o sin revisar) + nota. */
function FindingField({ label, value, onChange }: { label: string; value: Finding; onChange: (f: Finding) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Select label={label} placeholder="Sin revisar" options={FINDING_OPTIONS} value={value.estado ?? ''} onChange={(e) => onChange({ ...value, estado: (e.target.value || null) as FindingState | null })} />
      {(value.estado === 'alterado' || value.nota) && (
        <Input label={`Nota (${label.toLowerCase()})`} maxLength={LIMITS.note} value={value.nota ?? ''} onChange={(e) => onChange({ ...value, nota: e.target.value })} />
      )}
    </div>
  )
}

function DiagnosisRow({ index, d, editable, onPrincipal, onLabel, onRemove }: { index: number; d: Diagnosis; editable: boolean; onPrincipal: () => void; onLabel: (label: string) => void; onRemove: () => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {d.code ? (
          <span className="text-ui">
            <span className="font-semibold">{d.code}</span> {d.label}
          </span>
        ) : (
          <Input label={`Diagnóstico ${index + 1} (sin código)`} maxLength={LIMITS.diagnosisLabel} value={d.label} onChange={(e) => onLabel(e.target.value)} />
        )}
        {d.principal && (
          <Badge tone="violet" className="self-start">
            Principal
          </Badge>
        )}
      </span>
      {editable && (
        <span className="flex flex-wrap gap-2">
          {!d.principal && (
            <Button size="sm" variant="secondary" aria-label={`Hacer principal ${d.code ?? d.label}`} onClick={onPrincipal}>
              Hacer principal
            </Button>
          )}
          <Button size="sm" variant="ghost" aria-label={`Quitar ${d.code ?? d.label}`} onClick={onRemove}>
            Quitar
          </Button>
        </span>
      )}
    </li>
  )
}

/** Buscador de la lista dental CIE-10 + diagnóstico sin código. */
function DiagnosisPicker({ taken, onAdd }: { taken: Set<string>; onAdd: (code: string | null, label: string) => void }) {
  const [q, setQ] = useState('')
  const results = searchCie10(q).filter((r) => !taken.has(r.code))
  const listId = useId()
  const add = (code: string | null, label: string) => {
    onAdd(code, label)
    setQ('')
  }
  return (
    <div className="flex flex-col gap-2">
      <Input label="Buscar diagnóstico (CIE-10)" placeholder="Código o nombre, ej. K02 o caries" value={q} aria-controls={listId} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length >= 2 && (
        <ul id={listId} aria-label="Resultados CIE-10" className="m-0 flex list-none flex-col gap-1 p-0">
          {results.map((r) => (
            <li key={r.code}>
              <button type="button" className="min-h-11 w-full rounded-md px-3 text-left text-ui hover:bg-lavender" onClick={() => add(r.code, r.label)}>
                <span className="font-semibold">{r.code}</span> {r.label}
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="text-caption text-ink-muted">No está en la lista dental.</li>}
          <li>
            <button type="button" className="min-h-11 w-full rounded-md px-3 text-left text-ui font-semibold text-violet hover:bg-lavender" onClick={() => add(null, q.trim().slice(0, LIMITS.diagnosisLabel))}>
              Agregar «{q.trim()}» sin código
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}

function VersionsCard({ patientId, exam }: { patientId: string; exam: ClinicalExam }) {
  const [open, setOpen] = useState<ExamVersion | null>(null)
  const [loading, setLoading] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const show = async (version: number) => {
    setLoading(version)
    setError(null)
    try {
      setOpen(await fetchExamVersion(patientId, version))
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }))
    } finally {
      setLoading(null)
    }
  }
  const summary = open ? summarizeExam(open.content, (id) => open.documents.find((d) => d.id === id)?.name) : []
  return (
    <Card as="section" aria-labelledby="ex-versiones" className="flex flex-col gap-3">
      <h2 id="ex-versiones" className="m-0 text-subtitle">
        Versiones de la exploración
      </h2>
      <p className="m-0 text-caption text-ink-muted">Cada guardado es una versión. Abrir una queda en la bitácora del paciente.</p>
      <ul aria-label="Versiones de la exploración" className="m-0 flex list-none flex-col p-0">
        {exam.history.map((v) => (
          <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 first:border-t-0">
            <span className="flex min-w-0 flex-col text-ui">
              <span className="font-semibold">
                Versión {v.version}
                {v.version === exam.version ? ' · vigente' : ''}
              </span>
              <span className="text-caption text-ink-muted">
                {dateTimeFmt.format(new Date(v.created_at))} · capturó {v.captured_by ?? 'el equipo'}
              </span>
            </span>
            {v.version !== exam.version && (
              <Button size="sm" variant="secondary" loading={loading === v.version} aria-label={`Ver la versión ${v.version} de la exploración`} onClick={() => void show(v.version)}>
                Ver
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && <Alert tone="error">{error}</Alert>}
      {open && (
        <section aria-label={`Exploración, versión ${open.version}`} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="m-0 text-ui font-semibold">Versión {open.version} (solo lectura)</h3>
            <button type="button" onClick={() => setOpen(null)} className="min-h-11 text-ui font-semibold text-violet">
              Cerrar
            </button>
          </div>
          {summary.map((sec) => (
            <div key={sec.title} className="flex flex-col">
              <span className="text-caption font-semibold text-ink-muted">{sec.title}</span>
              <span className="text-ui">{sec.lines.join(' · ')}</span>
            </div>
          ))}
          {summary.length === 0 && <p className="m-0 text-ui text-ink-muted">Esta versión no tiene respuestas.</p>}
        </section>
      )}
    </Card>
  )
}
