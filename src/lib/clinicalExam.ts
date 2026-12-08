/**
 * Exploración y diagnóstico de la historia clínica (M7-B · HC-B1, §3.10–3.15). Reglas puras:
 * las mismas que valida la base (0031) para avisar antes de guardar, el IMC y los rangos de
 * referencia fijos (decisión del 2026-12-08: en ámbar y sin indicaciones clínicas).
 */

/** Quién ve la sub-pestaña (la base responde 42501 a recepción). */
export const EXAM_VIEW_ROLES: readonly string[] = ['owner', 'admin', 'doctor', 'doctor_collab', 'doctor_intern']

export type FindingState = 'normal' | 'alterado'
export type Finding = { estado?: FindingState | null; nota?: string | null }
export type StudyType = 'periapical' | 'interproximal' | 'panoramica' | 'tomografia' | 'fotografias' | 'modelos' | 'otro'
export type Study = { tipo: StudyType; document_id?: string | null; interpretacion?: string | null }
export type Diagnosis = { code?: string | null; label: string; principal: boolean }
export type Prognosis = 'favorable' | 'reservado' | 'desfavorable'

export type VitalKey = 'pa_sis' | 'pa_dia' | 'fc' | 'fr' | 'temp' | 'spo2' | 'glucosa' | 'peso' | 'talla'
export type ExtraKey = 'simetria' | 'ganglios' | 'atm' | 'labios' | 'otros'
export type IntraKey = 'mucosa' | 'lengua' | 'piso' | 'paladar' | 'orofaringe' | 'encia' | 'periodonto' | 'saliva' | 'hallazgos'

export type ExamContent = {
  vitales?: Partial<Record<VitalKey, number | null>> | null
  extraoral?: (Partial<Record<ExtraKey, Finding | null>> & { perfil?: 'recto' | 'concavo' | 'convexo' | null; apertura_mm?: number | null }) | null
  intraoral?: (Partial<Record<IntraKey, Finding | null>> & { oclusion?: { angle?: 'I' | 'II' | 'III' | null; nota?: string | null } | null; placa_pct?: number | null }) | null
  estudios?: Study[] | null
  diagnosticos?: Diagnosis[] | null
  pronostico?: { valor?: Prognosis | null; nota?: string | null } | null
}

/** Signos vitales: unidad, valores posibles (la base rechaza lo de fuera) y rango de referencia de adulto. */
export const VITALS: readonly { key: VitalKey; label: string; unit: string; min: number; max: number; step: number; ref?: [number, number] }[] = [
  { key: 'pa_sis', label: 'PA sistólica', unit: 'mmHg', min: 50, max: 300, step: 1, ref: [90, 139] },
  { key: 'pa_dia', label: 'PA diastólica', unit: 'mmHg', min: 20, max: 200, step: 1, ref: [60, 89] },
  { key: 'fc', label: 'Frecuencia cardiaca', unit: 'lpm', min: 20, max: 250, step: 1, ref: [60, 100] },
  { key: 'fr', label: 'Frecuencia respiratoria', unit: 'rpm', min: 4, max: 80, step: 1, ref: [12, 20] },
  { key: 'temp', label: 'Temperatura', unit: '°C', min: 30, max: 45, step: 0.1, ref: [36, 37.5] },
  { key: 'spo2', label: 'SpO₂', unit: '%', min: 50, max: 100, step: 1, ref: [95, 100] },
  { key: 'glucosa', label: 'Glucosa capilar (si se indica)', unit: 'mg/dL', min: 10, max: 1000, step: 1, ref: [70, 180] },
  { key: 'peso', label: 'Peso', unit: 'kg', min: 0.5, max: 400, step: 0.1 },
  { key: 'talla', label: 'Talla', unit: 'cm', min: 30, max: 250, step: 1 },
]

export const BMI_REF: [number, number] = [18.5, 24.9]

export const EXTRA_ITEMS: readonly [ExtraKey, string][] = [
  ['simetria', 'Simetría facial'],
  ['ganglios', 'Ganglios'],
  ['atm', 'ATM (ruidos, desviación, dolor)'],
  ['labios', 'Labios'],
  ['otros', 'Otros hallazgos extraorales'],
]
export const INTRA_ITEMS: readonly [IntraKey, string][] = [
  ['mucosa', 'Mucosa yugal'],
  ['lengua', 'Lengua'],
  ['piso', 'Piso de boca'],
  ['paladar', 'Paladar duro y blando'],
  ['orofaringe', 'Orofaringe'],
  ['encia', 'Encía'],
  ['periodonto', 'Periodonto'],
  ['saliva', 'Saliva'],
  ['hallazgos', 'Hallazgos dentales'],
]
export const PROFILE_OPTIONS = [
  { value: 'recto', label: 'Recto' },
  { value: 'concavo', label: 'Cóncavo' },
  { value: 'convexo', label: 'Convexo' },
] as const
export const ANGLE_OPTIONS = [
  { value: 'I', label: 'Clase I' },
  { value: 'II', label: 'Clase II' },
  { value: 'III', label: 'Clase III' },
] as const
export const STUDY_TYPES: readonly { value: StudyType; label: string }[] = [
  { value: 'periapical', label: 'Periapical' },
  { value: 'interproximal', label: 'Interproximal' },
  { value: 'panoramica', label: 'Panorámica' },
  { value: 'tomografia', label: 'Tomografía' },
  { value: 'fotografias', label: 'Fotografías' },
  { value: 'modelos', label: 'Modelos' },
  { value: 'otro', label: 'Otro' },
]
export const PROGNOSIS_OPTIONS: readonly { value: Prognosis; label: string }[] = [
  { value: 'favorable', label: 'Favorable' },
  { value: 'reservado', label: 'Reservado' },
  { value: 'desfavorable', label: 'Desfavorable' },
]

export const LIMITS = { note: 300, interpretation: 2000, prognosisNote: 500, diagnosisLabel: 200, studies: 30, diagnoses: 20, openingMax: 90 } as const
export const CIE10_RE = /^[A-Z][0-9]{2}(\.[0-9A-Z]{1,2})?$/

/** IMC con un decimal, o null si falta peso o talla. */
export function bmi(peso: number | null | undefined, talla: number | null | undefined): number | null {
  if (!peso || !talla) return null
  return Math.round((peso / (talla / 100) ** 2) * 10) / 10
}

/** Fuera del rango de referencia (se marca en ámbar). Sin rango o sin valor: false. */
export function outOfRange(value: number | null | undefined, ref?: [number, number]): boolean {
  if (value == null || !ref) return false
  return value < ref[0] || value > ref[1]
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const emptyText = (v: unknown) => v == null || String(v).trim() === ''

/**
 * Lo que se manda a la base: quita textos vacíos, puntos sin respuesta y secciones vacías.
 * Así una sección sin capturar no ocupa espacio ni crea ruido entre versiones.
 */
export function cleanExam(c: ExamContent): ExamContent {
  const out: ExamContent = {}
  const finding = (f: Finding | null | undefined): Finding | undefined => {
    if (!f) return undefined
    const r: Finding = {}
    if (f.estado) r.estado = f.estado
    if (!emptyText(f.nota)) r.nota = String(f.nota).trim()
    return Object.keys(r).length ? r : undefined
  }
  const vit: Partial<Record<VitalKey, number>> = {}
  for (const v of VITALS) {
    const x = c.vitales?.[v.key]
    if (isNum(x)) vit[v.key] = x
  }
  if (Object.keys(vit).length) out.vitales = vit

  const ext: NonNullable<ExamContent['extraoral']> = {}
  for (const [k] of EXTRA_ITEMS) {
    const f = finding(c.extraoral?.[k])
    if (f) ext[k] = f
  }
  if (c.extraoral?.perfil) ext.perfil = c.extraoral.perfil
  if (isNum(c.extraoral?.apertura_mm)) ext.apertura_mm = c.extraoral.apertura_mm
  if (Object.keys(ext).length) out.extraoral = ext

  const int: NonNullable<ExamContent['intraoral']> = {}
  for (const [k] of INTRA_ITEMS) {
    const f = finding(c.intraoral?.[k])
    if (f) int[k] = f
  }
  const occ = c.intraoral?.oclusion
  if (occ && (occ.angle || !emptyText(occ.nota))) {
    int.oclusion = {}
    if (occ.angle) int.oclusion.angle = occ.angle
    if (!emptyText(occ.nota)) int.oclusion.nota = String(occ.nota).trim()
  }
  if (isNum(c.intraoral?.placa_pct)) int.placa_pct = c.intraoral.placa_pct
  if (Object.keys(int).length) out.intraoral = int

  const studies = (c.estudios ?? []).map((s) => {
    const r: Study = { tipo: s.tipo }
    if (s.document_id) r.document_id = s.document_id
    if (!emptyText(s.interpretacion)) r.interpretacion = String(s.interpretacion).trim()
    return r
  })
  if (studies.length) out.estudios = studies

  const dx = (c.diagnosticos ?? []).map((d) => ({ ...(d.code ? { code: d.code } : {}), label: d.label.trim(), principal: d.principal }))
  if (dx.length) out.diagnosticos = dx

  const pr = c.pronostico
  if (pr && (pr.valor || !emptyText(pr.nota))) {
    out.pronostico = {}
    if (pr.valor) out.pronostico.valor = pr.valor
    if (!emptyText(pr.nota)) out.pronostico.nota = String(pr.nota).trim()
  }
  return out
}

/** Lo que la base rechazaría (mismo orden de reglas que 0031). null si está bien. */
export function examProblem(c: ExamContent): string | null {
  const v = c.vitales ?? {}
  for (const d of VITALS) {
    const x = v[d.key]
    if (x != null && (!isNum(x) || x < d.min || x > d.max)) return `Revisa ${d.label.toLowerCase()}: entre ${d.min} y ${d.max} ${d.unit}.`
  }
  if (isNum(v.pa_sis) !== isNum(v.pa_dia)) return 'Escribe la presión completa: sistólica y diastólica.'
  if (isNum(v.pa_sis) && isNum(v.pa_dia) && v.pa_sis <= v.pa_dia) return 'La presión sistólica debe ser mayor que la diastólica.'
  const ap = c.extraoral?.apertura_mm
  if (ap != null && (!isNum(ap) || ap < 0 || ap > LIMITS.openingMax)) return `Revisa la apertura bucal: entre 0 y ${LIMITS.openingMax} mm.`
  const pl = c.intraoral?.placa_pct
  if (pl != null && (!isNum(pl) || pl < 0 || pl > 100)) return 'Revisa el índice de placa: entre 0 y 100 %.'
  const notes = [...EXTRA_ITEMS.map(([k]) => c.extraoral?.[k]?.nota), ...INTRA_ITEMS.map(([k]) => c.intraoral?.[k]?.nota), c.intraoral?.oclusion?.nota]
  if (notes.some((n) => (n ?? '').length > LIMITS.note)) return `Las notas de la exploración son de hasta ${LIMITS.note} caracteres.`
  const studies = c.estudios ?? []
  if (studies.length > LIMITS.studies) return `Hasta ${LIMITS.studies} estudios.`
  if (studies.some((s) => !s.tipo)) return 'Elige el tipo de cada estudio.'
  if (studies.some((s) => (s.interpretacion ?? '').length > LIMITS.interpretation)) return `La interpretación es de hasta ${LIMITS.interpretation} caracteres.`
  const dx = c.diagnosticos ?? []
  if (dx.length > LIMITS.diagnoses) return `Hasta ${LIMITS.diagnoses} diagnósticos.`
  if (dx.some((d) => !d.label.trim() || d.label.length > LIMITS.diagnosisLabel)) return 'Escribe cada diagnóstico (hasta 200 caracteres).'
  if (dx.some((d) => d.code && !CIE10_RE.test(d.code))) return 'Revisa el código CIE-10 (por ejemplo K02.1).'
  if (dx.length > 0 && dx.filter((d) => d.principal).length !== 1) return 'Marca un diagnóstico como principal.'
  if ((c.pronostico?.nota ?? '').length > LIMITS.prognosisNote) return `La nota del pronóstico es de hasta ${LIMITS.prognosisNote} caracteres.`
  return null
}

const findingLines = (items: readonly [string, string][], sec: Record<string, unknown> | null | undefined) =>
  items.flatMap(([k, label]) => {
    const f = sec?.[k] as Finding | undefined
    if (!f?.estado && !f?.nota) return []
    return [`${label}: ${f.estado === 'alterado' ? 'alterado' : f.estado === 'normal' ? 'normal' : 'sin revisar'}${f.nota ? ` (${f.nota})` : ''}`]
  })

/** Resumen por sección para ver una versión en solo lectura. */
export function summarizeExam(c: ExamContent, docName: (id: string) => string | undefined = () => undefined): { title: string; lines: string[] }[] {
  const out: { title: string; lines: string[] }[] = []
  const v = c.vitales ?? {}
  const vit = VITALS.filter((d) => isNum(v[d.key]) && d.key !== 'pa_sis' && d.key !== 'pa_dia').map((d) => `${d.label}: ${v[d.key]} ${d.unit}`)
  if (isNum(v.pa_sis) && isNum(v.pa_dia)) vit.unshift(`PA: ${v.pa_sis}/${v.pa_dia} mmHg`)
  const imc = bmi(v.peso, v.talla)
  if (imc) vit.push(`IMC: ${imc}`)
  if (vit.length) out.push({ title: 'Signos vitales', lines: vit })
  const ext = findingLines(EXTRA_ITEMS, c.extraoral)
  if (c.extraoral?.perfil) ext.push(`Perfil: ${PROFILE_OPTIONS.find((o) => o.value === c.extraoral?.perfil)?.label}`)
  if (isNum(c.extraoral?.apertura_mm)) ext.push(`Apertura bucal: ${c.extraoral.apertura_mm} mm`)
  if (ext.length) out.push({ title: 'Exploración extraoral', lines: ext })
  const int = findingLines(INTRA_ITEMS, c.intraoral)
  const occ = c.intraoral?.oclusion
  if (occ?.angle || occ?.nota) int.push(`Oclusión: ${occ.angle ? `clase ${occ.angle}` : ''}${occ.nota ? ` (${occ.nota})` : ''}`.trim())
  if (isNum(c.intraoral?.placa_pct)) int.push(`Índice de placa: ${c.intraoral.placa_pct} %`)
  if (int.length) out.push({ title: 'Exploración intraoral', lines: int })
  const st = (c.estudios ?? []).map((s) => {
    const name = s.document_id ? docName(s.document_id) : undefined
    return `${STUDY_TYPES.find((t) => t.value === s.tipo)?.label ?? s.tipo}${name ? ` · ${name}` : ''}${s.interpretacion ? `: ${s.interpretacion}` : ''}`
  })
  if (st.length) out.push({ title: 'Estudios complementarios', lines: st })
  const dx = (c.diagnosticos ?? []).map((d) => `${d.principal ? 'Principal: ' : ''}${d.code ? `${d.code} ` : ''}${d.label}`)
  if (dx.length) out.push({ title: 'Diagnóstico', lines: dx })
  if (c.pronostico?.valor || c.pronostico?.nota) {
    const label = PROGNOSIS_OPTIONS.find((o) => o.value === c.pronostico?.valor)?.label
    out.push({ title: 'Pronóstico', lines: [`${label ?? 'Sin elegir'}${c.pronostico?.nota ? ` (${c.pronostico.nota})` : ''}`] })
  }
  return out
}
