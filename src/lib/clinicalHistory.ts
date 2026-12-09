import { ageFrom } from '@/lib/patients'

/**
 * Historia clínica (M7-B · HC-A1): antecedentes §3.2–3.9 de docs/historia-clinica.md.
 * El contenido viaja como JSON (schema_version 1). Las preguntas Sí/No empiezan SIN
 * respuesta (undefined), nunca en «No».
 */

export type Tri = boolean | undefined
export type Section = 'motivo' | 'heredofamiliares' | 'patologicos' | 'no_patologicos' | 'farmacos' | 'aparatos' | 'gineco' | 'odontologicos'
export type HistoryContent = Partial<Record<Section, Record<string, unknown>>>

export type PatientSex = 'femenino' | 'masculino' | 'intersexual'
export const SEX_OPTIONS: readonly { value: PatientSex; label: string }[] = [
  { value: 'femenino', label: 'Femenino' },
  { value: 'masculino', label: 'Masculino' },
  { value: 'intersexual', label: 'Intersexual' },
]
export const MARITAL_OPTIONS = [
  { value: 'soltero', label: 'Soltera o soltero' },
  { value: 'casado', label: 'Casada o casado' },
  { value: 'union_libre', label: 'Unión libre' },
  { value: 'divorciado', label: 'Divorciada o divorciado' },
  { value: 'viudo', label: 'Viuda o viudo' },
  { value: 'otro', label: 'Otro' },
] as const

export const recordLabel = (n: number | null | undefined) => (n ? `EXP-${String(n).padStart(4, '0')}` : '')

/** Igual que la base: CURP de 18 caracteres (sexo H, M o X). */
export const CURP_RE = /^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z0-9]\d$/

export const isMinor = (birthDate: string | null, today = new Date()) => {
  const age = ageFrom(birthDate, today)
  return age !== null && age < 18
}

/** Gineco-obstétricos: sexo femenino o intersexual y 10 años o más. */
export function showsGineco(sex: PatientSex | null | undefined, birthDate: string | null, today = new Date()) {
  const age = ageFrom(birthDate, today)
  return (sex === 'femenino' || sex === 'intersexual') && (age === null || age >= 10)
}

// ── Preguntas por sección ──────────────────────────────────────────────────────
export const HEREDO: readonly [string, string][] = [
  ['diabetes', 'Diabetes'],
  ['hipertension', 'Hipertensión'],
  ['cardiopatias', 'Cardiopatías'],
  ['cancer', 'Cáncer'],
  ['hemorragicas', 'Enfermedades hemorrágicas'],
  ['renales', 'Enfermedades renales'],
]
export const PATOLOGICOS: readonly [string, string][] = [
  ['diabetes', 'Diabetes'],
  ['hipertension', 'Hipertensión'],
  ['cardiopatia', 'Cardiopatía'],
  ['hepatica', 'Enfermedad hepática'],
  ['renal', 'Enfermedad renal'],
  ['gastrointestinal', 'Gastrointestinal'],
  ['asma', 'Asma'],
  ['epilepsia', 'Epilepsia'],
  ['tiroides', 'Tiroides'],
  ['coagulacion', 'Trastorno de la coagulación'],
  ['vih', 'VIH'],
  ['hepatitis', 'Hepatitis'],
  ['cancer', 'Cáncer'],
  ['osteoporosis', 'Osteoporosis'],
  ['autoinmunes', 'Autoinmunes'],
  ['transfusiones', 'Transfusiones'],
]
export const HABITOS: readonly [string, string][] = [
  ['actividad', 'Actividad física'],
  ['hilo', 'Usa hilo dental'],
  ['enjuague', 'Usa enjuague'],
  ['bruxismo', 'Bruxismo'],
  ['onicofagia', 'Se muerde las uñas'],
  ['respiracion_bucal', 'Respiración bucal'],
]
export const APARATOS: readonly [string, string][] = [
  ['cardiovascular', 'Cardiovascular'],
  ['respiratorio', 'Respiratorio'],
  ['digestivo', 'Digestivo'],
  ['nervioso', 'Nervioso'],
  ['endocrino', 'Endocrino'],
  ['genitourinario', 'Genitourinario'],
  ['musculoesqueletico', 'Musculoesquelético'],
  ['piel', 'Piel'],
  ['hematologico', 'Hematológico'],
]
export const ODONTO: readonly [string, string][] = [
  ['sensibilidad', 'Sensibilidad dental'],
  ['sangrado', 'Sangrado de encías'],
  ['atm', 'Dolor de ATM'],
]
export const ALLERGY_TYPES = [
  { value: 'medicamento', label: 'Medicamento' },
  { value: 'alimento', label: 'Alimento' },
  { value: 'material', label: 'Material (látex, metales)' },
  { value: 'otro', label: 'Otro' },
] as const

// ── Lectura y escritura por ruta ───────────────────────────────────────────────
export function getIn(obj: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)
}

/** Copia con el valor puesto en la ruta. `undefined` borra la llave (queda «sin respuesta»). */
export function setIn<T extends object>(obj: T, path: readonly string[], value: unknown): T {
  const [head, ...rest] = path
  if (!head) return obj
  const src = obj as Record<string, unknown>
  const next: Record<string, unknown> = { ...src }
  if (rest.length === 0) {
    if (value === undefined) delete next[head]
    else next[head] = value
  } else {
    const child = src[head] && typeof src[head] === 'object' && !Array.isArray(src[head]) ? (src[head] as object) : {}
    next[head] = setIn(child, rest, value)
  }
  return next as T
}

export const tri = (v: unknown): Tri => (v === true ? true : v === false ? false : undefined)

/** Todos los aparatos y sistemas «sin alteraciones», conservando las notas. */
export function allSystemsClear(content: HistoryContent): HistoryContent {
  return APARATOS.reduce((c, [k]) => setIn(c, ['aparatos', k, 'estado'], 'sin'), content)
}

// ── Validación (igual que private.require_history_complete) ───────────────────
export type IdentityForCheck = { birth_date: string | null; sex: PatientSex | null; phone_e164: string | null; guardian_name: string | null; guardian_relationship: string | null; guardian_phone: string | null }

/** Campo que falta para validar: se marca en la pantalla. */
export type MissingKey = 'motivo' | 'anticoagulantes' | 'anestesia' | 'nacimiento' | 'sexo' | 'telefono' | 'tutor'

/** Lo que falta para validar, con el campo de cada cosa (vacío = se puede validar). */
export function missingFields(content: HistoryContent, p: IdentityForCheck, today = new Date()): { key: MissingKey; label: string }[] {
  const missing: { key: MissingKey; label: string }[] = []
  if (!String(getIn(content, ['motivo', 'texto']) ?? '').trim()) missing.push({ key: 'motivo', label: 'Motivo de consulta' })
  if (tri(getIn(content, ['farmacos', 'anticoagulantes'])) === undefined) missing.push({ key: 'anticoagulantes', label: '¿Toma anticoagulantes o bifosfonatos?' })
  if (tri(getIn(content, ['farmacos', 'anestesia', 'si'])) === undefined) missing.push({ key: 'anestesia', label: '¿Reacciones a anestésicos locales?' })
  if (!p.birth_date) missing.push({ key: 'nacimiento', label: 'Fecha de nacimiento' })
  if (!p.sex) missing.push({ key: 'sexo', label: 'Sexo' })
  if (!p.phone_e164) missing.push({ key: 'telefono', label: 'Teléfono' })
  if (isMinor(p.birth_date, today) && (!p.guardian_name || !p.guardian_relationship || !p.guardian_phone)) missing.push({ key: 'tutor', label: 'Datos del tutor' })
  return missing
}

/** Lo que falta para validar (vacío = se puede validar). */
export function missingForValidation(content: HistoryContent, p: IdentityForCheck, today = new Date()): string[] {
  return missingFields(content, p, today).map((m) => m.label)
}

/** «Para validar falta: Motivo de consulta, Sexo.» */
/** Si falta el sexo se dice además cómo resolverlo: se elige en Identificación y se guarda ahí. */
export const SEX_HINT = 'Elige el sexo en Identificación y pulsa «Guardar identificación».'
export const missingMessage = (labels: readonly string[]) => `Para validar falta: ${labels.join(', ')}.${labels.includes('Sexo') ? ` ${SEX_HINT}` : ''}`

// ── Alertas (igual que private.history_alerts) ─────────────────────────────────
export type MedicalAlert = { kind: string; label: string }

export function alertsFrom(content: HistoryContent): MedicalAlert[] {
  const out: MedicalAlert[] = []
  const allergies = getIn(content, ['farmacos', 'alergias'])
  if (Array.isArray(allergies)) {
    for (const a of allergies as Record<string, unknown>[]) {
      const what = String(a.a_que ?? '').trim() || 'sin especificar'
      const reaction = String(a.reaccion ?? '').trim()
      out.push({ kind: 'alergia', label: `Alergia: ${what.slice(0, 80)}${reaction ? ` (${reaction})` : ''}` })
    }
  }
  if (getIn(content, ['farmacos', 'anticoagulantes']) === true) out.push({ kind: 'anticoagulante', label: 'Toma anticoagulantes o bifosfonatos' })
  if (getIn(content, ['farmacos', 'anestesia', 'si']) === true) {
    const which = String(getIn(content, ['farmacos', 'anestesia', 'cual']) ?? '').trim()
    out.push({ kind: 'anestesia', label: `Reacción a anestésicos${which ? `: ${which.slice(0, 80)}` : ''}` })
  }
  if (getIn(content, ['gineco', 'embarazo']) === true) {
    const weeks = getIn(content, ['gineco', 'semanas'])
    out.push({ kind: 'embarazo', label: `Embarazo${weeks !== undefined && weeks !== '' ? ` (${String(weeks)} semanas)` : ''}` })
  }
  if (getIn(content, ['gineco', 'lactancia']) === true) out.push({ kind: 'lactancia', label: 'Lactancia' })
  for (const [k, l] of [['diabetes', 'Diabetes'], ['hipertension', 'Hipertensión'], ['cardiopatia', 'Cardiopatía'], ['coagulacion', 'Trastorno de la coagulación']] as const) {
    if (getIn(content, ['patologicos', k]) === true) out.push({ kind: k, label: l })
  }
  return out
}

// ── Resumen legible (versiones anteriores y exportación ARCO) ──────────────────
const yn = (v: unknown) => (v === true ? 'Sí' : v === false ? 'No' : null)
const str = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim())

export type HistorySummary = { title: string; lines: string[] }[]

/** Solo lo que tiene respuesta, por sección, en el orden de la historia. */
export function summarizeHistory(c: HistoryContent): HistorySummary {
  const out: HistorySummary = []
  const add = (title: string, lines: (string | null)[]) => {
    const ok = lines.filter((l): l is string => Boolean(l))
    if (ok.length) out.push({ title, lines: ok })
  }
  const pair = (label: string, v: unknown) => (v === undefined || v === null || v === '' ? null : `${label}: ${typeof v === 'boolean' ? yn(v) : String(v)}`)
  const m = (c.motivo ?? {}) as Record<string, unknown>
  add('Motivo de consulta', [str(m.texto), pair('Dolor', m.dolor), pair('Piezas', m.piezas), pair('Intensidad', m.intensidad), pair('Desde', m.inicio), pair('Tipo', m.tipo), pair('Lo desencadena', m.desencadena), pair('Lo alivia', m.alivia)])
  const h = (c.heredofamiliares ?? {}) as Record<string, Record<string, unknown> | boolean>
  add('Heredofamiliares', h.ninguno === true ? ['Ninguno conocido'] : HEREDO.map(([k, l]) => {
    const x = h[k] as Record<string, unknown> | undefined
    return x && x.si !== undefined ? `${l}: ${yn(x.si)}${str(x.parentesco) ? ` (${String(x.parentesco)})` : ''}` : null
  }))
  const p = (c.patologicos ?? {}) as Record<string, unknown>
  add('Personales patológicos', [...PATOLOGICOS.map(([k, l]) => pair(l, p[k])), pair('Otras', p.otras), pair('Hospitalizaciones', p.hospitalizaciones), pair('Cirugías', p.cirugias)])
  const n = (c.no_patologicos ?? {}) as Record<string, unknown>
  add('No patológicos y hábitos', [pair('Tabaquismo', n.tabaco), pair('Cigarros al día', n.cigarros), pair('Alcohol', n.alcohol), pair('Frecuencia', n.alcohol_frecuencia),
    pair('Otras sustancias', n.sustancias), pair('Cuál', n.sustancias_cual), pair('Cepillado al día', n.cepillado), ...HABITOS.map(([k, l]) => pair(l, n[k]))])
  const f = (c.farmacos ?? {}) as Record<string, unknown>
  const an = (f.anestesia ?? {}) as Record<string, unknown>
  add('Farmacológicos y alergias', [
    pair('Anticoagulantes o bifosfonatos', f.anticoagulantes),
    pair('Reacción a anestésicos', an.si), pair('Cuál', an.cual),
    ...((Array.isArray(f.medicamentos) ? f.medicamentos : []) as Record<string, unknown>[]).map((x) => `Medicamento: ${[x.nombre, x.dosis, x.frecuencia].filter((y) => str(y)).join(' · ')}`),
    ...((Array.isArray(f.alergias) ? f.alergias : []) as Record<string, unknown>[]).map((x) => `Alergia: ${[x.a_que, x.reaccion].filter((y) => str(y)).join(' · ') || 'sin especificar'}`),
  ])
  const a = (c.aparatos ?? {}) as Record<string, Record<string, unknown>>
  add('Aparatos y sistemas', APARATOS.map(([k, l]) => {
    const x = a[k]
    if (!x?.estado) return null
    return `${l}: ${x.estado === 'sin' ? 'sin alteraciones' : 'con alteración'}${str(x.nota) ? ` (${String(x.nota)})` : ''}`
  }))
  const g = (c.gineco ?? {}) as Record<string, unknown>
  add('Gineco-obstétricos', [pair('Embarazo', g.embarazo), pair('Semanas', g.semanas), pair('Lactancia', g.lactancia), pair('Última menstruación', g.fum)])
  const o = (c.odontologicos ?? {}) as Record<string, unknown>
  add('Odontológicos', [pair('Última visita', o.ultima_visita), pair('Tratamientos previos', o.tratamientos), pair('Experiencias negativas', o.experiencias), ...ODONTO.map(([k, l]) => pair(l, o[k]))])
  return out
}

/** Quita lo que no cuenta como respuesta: undefined, textos vacíos y grupos vacíos. */
function compact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(compact)
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(v).sort()) {
      const x = compact((v as Record<string, unknown>)[k])
      if (x !== undefined) out[k] = x
    }
    return Object.keys(out).length ? out : undefined
  }
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return undefined
  return v
}

/** ¿Dice lo mismo que lo guardado? Sin cambios no se crea otra versión. */
export function sameContent(a: HistoryContent | null | undefined, b: HistoryContent | null | undefined): boolean {
  return JSON.stringify(compact(a ?? {}) ?? {}) === JSON.stringify(compact(b ?? {}) ?? {})
}
