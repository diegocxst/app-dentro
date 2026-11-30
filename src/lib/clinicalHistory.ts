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

/** Lo que falta para validar (vacío = se puede validar). */
export function missingForValidation(content: HistoryContent, p: IdentityForCheck, today = new Date()): string[] {
  const missing: string[] = []
  if (!String(getIn(content, ['motivo', 'texto']) ?? '').trim()) missing.push('Motivo de consulta')
  if (tri(getIn(content, ['farmacos', 'anticoagulantes'])) === undefined) missing.push('¿Toma anticoagulantes o bifosfonatos?')
  if (tri(getIn(content, ['farmacos', 'anestesia', 'si'])) === undefined) missing.push('¿Reacciones a anestésicos locales?')
  if (!p.birth_date) missing.push('Fecha de nacimiento')
  if (!p.sex) missing.push('Sexo')
  if (!p.phone_e164) missing.push('Teléfono')
  if (isMinor(p.birth_date, today) && (!p.guardian_name || !p.guardian_relationship || !p.guardian_phone)) missing.push('Datos del tutor')
  return missing
}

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
