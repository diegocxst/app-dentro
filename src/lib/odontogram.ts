/**
 * Odontograma (M7-B · HC-C1): reglas puras. Nomenclatura FDI, superficies por pieza,
 * silueta de cada pieza y catálogo fijo de condiciones (O1). Igual que la migración 0028.
 */

export type Surface = 'O' | 'I' | 'M' | 'D' | 'V' | 'L' | 'P'
export type Layer = 'finding' | 'plan'
export type Dentition = 'permanente' | 'temporal' | 'mixta'
export type ConditionKind = 'surface' | 'tooth'
/** finding = patología a tratar (rojo), work = trabajo existente (azul), neutral = ausente / sano. */
export type ConditionTone = 'finding' | 'work' | 'neutral'

export type Condition =
  | 'caries' | 'fractura' | 'resina' | 'amalgama' | 'sellador'
  | 'ausente' | 'extraccion' | 'endodoncia' | 'corona' | 'implante' | 'protesis' | 'sano'

export const CONDITIONS: Record<Condition, { label: string; code: string; kind: ConditionKind; tone: ConditionTone }> = {
  caries: { label: 'Caries', code: 'C', kind: 'surface', tone: 'finding' },
  fractura: { label: 'Fractura', code: 'F', kind: 'surface', tone: 'finding' },
  resina: { label: 'Resina', code: 'R', kind: 'surface', tone: 'work' },
  amalgama: { label: 'Amalgama', code: 'A', kind: 'surface', tone: 'work' },
  sellador: { label: 'Sellador', code: 'S', kind: 'surface', tone: 'work' },
  ausente: { label: 'Ausente', code: 'X', kind: 'tooth', tone: 'neutral' },
  extraccion: { label: 'Extracción', code: 'Ext', kind: 'tooth', tone: 'finding' },
  endodoncia: { label: 'Endodoncia', code: 'Endo', kind: 'tooth', tone: 'work' },
  corona: { label: 'Corona', code: 'Co', kind: 'tooth', tone: 'work' },
  implante: { label: 'Implante', code: 'Imp', kind: 'tooth', tone: 'work' },
  protesis: { label: 'Prótesis', code: 'PR', kind: 'tooth', tone: 'work' },
  sano: { label: 'Sano', code: 'Sano', kind: 'tooth', tone: 'neutral' },
}
/** Herramientas de la paleta, en orden (la de «Sano» va aparte: «Marcar pieza como sana»). */
export const TOOLS: Condition[] = ['caries', 'fractura', 'resina', 'amalgama', 'sellador', 'ausente', 'extraccion', 'endodoncia', 'corona', 'implante', 'protesis']

export const SURFACE_NAMES: Record<Surface, string> = { O: 'Oclusal', I: 'Incisal', M: 'Mesial', D: 'Distal', V: 'Vestibular', L: 'Lingual', P: 'Palatina' }
export const LAYER_LABEL: Record<Layer, string> = { finding: 'Hallazgo', plan: 'Plan' }

export const VOID_REASONS = ['Error de captura', 'Se volvió a revisar'] as const
/** HC-D2a: motivos para regresar a pendiente lo realizado (además de «Otro»). */
export const REOPEN_REASONS = ['Se marcó por error', 'Falta terminar el tratamiento'] as const

// ── Piezas ─────────────────────────────────────────────────────────────────────
const range = (q: number, from: number, to: number) => {
  const out: number[] = []
  const step = from <= to ? 1 : -1
  for (let p = from; p !== to + step; p += step) out.push(q * 10 + p)
  return out
}
export const PERMANENT_UPPER = [...range(1, 8, 1), ...range(2, 1, 8)]
export const PERMANENT_LOWER = [...range(4, 8, 1), ...range(3, 1, 8)]
export const TEMPORARY_UPPER = [...range(5, 5, 1), ...range(6, 1, 5)]
export const TEMPORARY_LOWER = [...range(8, 5, 1), ...range(7, 1, 5)]

export type Arch = { label: string; teeth: number[]; upper: boolean }
export function archesFor(d: Dentition): Arch[] {
  if (d === 'temporal') return [{ label: 'Arcada superior temporal', teeth: TEMPORARY_UPPER, upper: true }, { label: 'Arcada inferior temporal', teeth: TEMPORARY_LOWER, upper: false }]
  if (d === 'mixta') {
    return [
      { label: 'Arcada superior', teeth: PERMANENT_UPPER, upper: true },
      { label: 'Superior temporal', teeth: TEMPORARY_UPPER, upper: true },
      { label: 'Inferior temporal', teeth: TEMPORARY_LOWER, upper: false },
      { label: 'Arcada inferior', teeth: PERMANENT_LOWER, upper: false },
    ]
  }
  return [{ label: 'Arcada superior', teeth: PERMANENT_UPPER, upper: true }, { label: 'Arcada inferior', teeth: PERMANENT_LOWER, upper: false }]
}

/** Igual que private.valid_fdi. */
export function isValidTooth(t: number): boolean {
  const q = Math.floor(t / 10)
  const p = t % 10
  return Number.isInteger(t) && ((q >= 1 && q <= 4 && p >= 1 && p <= 8) || (q >= 5 && q <= 8 && p >= 1 && p <= 5))
}
export const isTemporary = (t: number) => Math.floor(t / 10) >= 5
export const isUpper = (t: number) => [1, 2, 5, 6].includes(Math.floor(t / 10))
const isAnterior = (t: number) => t % 10 <= 3

/** Igual que private.valid_surface. */
export function isValidSurface(t: number, s: Surface | null): boolean {
  if (s === null) return true
  if (s === 'M' || s === 'D' || s === 'V') return true
  if (s === 'I') return isAnterior(t)
  if (s === 'O') return !isAnterior(t)
  if (s === 'P') return isUpper(t)
  return !isUpper(t) // L
}

/** Posición de cada superficie en el círculo (vista oclusal, como se dibuja en la ficha). */
export type SurfaceLayout = { top: Surface; bottom: Surface; left: Surface; right: Surface; center: Surface }
export function surfaceLayout(t: number): SurfaceLayout {
  const q = Math.floor(t / 10) % 4 || 4
  const upper = q === 1 || q === 2
  // En el lado izquierdo de la ficha (cuadrantes 2 y 3) la mesial queda a la izquierda.
  const leftIsMesial = q === 2 || q === 3
  return { top: upper ? 'V' : 'L', bottom: upper ? 'P' : 'V', left: leftIsMesial ? 'M' : 'D', right: leftIsMesial ? 'D' : 'M', center: isAnterior(t) ? 'I' : 'O' }
}

export type ToothShape = { crown: 'inc' | 'can' | 'pre' | 'mol'; roots: 1 | 2 | 3; upper: boolean; temporary: boolean }
export function toothShape(t: number): ToothShape {
  const p = t % 10
  const temporary = isTemporary(t)
  const upper = isUpper(t)
  const crown: ToothShape['crown'] = temporary ? (p <= 2 ? 'inc' : p === 3 ? 'can' : 'mol') : p <= 2 ? 'inc' : p === 3 ? 'can' : p <= 5 ? 'pre' : 'mol'
  const roots: ToothShape['roots'] = crown === 'mol' ? (upper ? 3 : 2) : crown === 'pre' && upper && p === 4 ? 2 : 1
  return { crown, roots, upper, temporary }
}

const POSITION: Record<number, string> = { 1: 'incisivo central', 2: 'incisivo lateral', 3: 'canino', 4: 'primer premolar', 5: 'segundo premolar', 6: 'primer molar', 7: 'segundo molar', 8: 'tercer molar' }
const POSITION_T: Record<number, string> = { 1: 'incisivo central', 2: 'incisivo lateral', 3: 'canino', 4: 'primer molar', 5: 'segundo molar' }
const SIDE: Record<number, string> = { 1: 'superior derecho', 2: 'superior izquierdo', 3: 'inferior izquierdo', 4: 'inferior derecho' }
export function toothName(t: number): string {
  const q = Math.floor(t / 10)
  const p = t % 10
  const temporary = q >= 5
  const base = `${(temporary ? POSITION_T : POSITION)[p] ?? ''} ${SIDE[((q - 1) % 4) + 1] ?? ''}${temporary ? ' (temporal)' : ''}`
  return base.charAt(0).toUpperCase() + base.slice(1)
}

// ── Estado ─────────────────────────────────────────────────────────────────────
/**
 * quote (HC-C2a): en qué presupuesto vigente está una marca del plan (solo id y folio).
 * status (HC-D2a, 0036): «done» = plan realizado al firmar una nota (con su fecha, quién y la nota);
 * se ve como trabajo existente.
 */
export type OdontogramMark = {
  id: string
  tooth: number
  surface: Surface | null
  condition: Condition
  layer: Layer
  treatment_id: string | null
  recorded_at: string
  recorded_by: string | null
  quote?: { id: string; folio: number } | null
  status?: 'active' | 'done'
  done_at?: string | null
  done_by?: string | null
  note_id?: string | null
}
export type OdontogramEvent = Omit<OdontogramMark, 'status'> & {
  status: 'active' | 'done' | 'voided' | 'reopened'
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
  reopened_at?: string | null
  reopened_by?: string | null
  reopen_reason?: string | null
}

/** ¿Plan ya realizado (por una nota firmada)? */
export const isDone = (m: { status?: string | null }) => m.status === 'done'
/** Dónde se dibuja: lo realizado ocupa el lugar de los hallazgos (trabajo existente). */
export const slotOf = (m: { status?: string | null; layer: Layer }): Layer => (isDone(m) ? 'finding' : m.layer)

export type ToothState = {
  surfaces: Partial<Record<Surface, { finding?: OdontogramMark; plan?: OdontogramMark }>>
  whole: { finding?: OdontogramMark; plan?: OdontogramMark }
}
/** Lo vigente de una pieza (el servidor ya manda lo vigente; aquí solo se acomoda). */
export function toothState(current: readonly OdontogramMark[], t: number): ToothState {
  const st: ToothState = { surfaces: {}, whole: {} }
  for (const m of current) {
    if (m.tooth !== t) continue
    const slot = slotOf(m)
    if (m.surface) st.surfaces[m.surface] = { ...st.surfaces[m.surface], [slot]: m }
    else st.whole[slot] = m
  }
  return st
}

type CurrentEvent = { seq: number; status: string; tooth: number; surface: Surface | null; layer: Layer; condition: Condition; recorded_at?: unknown; done_at?: unknown }
/**
 * Igual que la RPC odontogram (0036): por pieza, lugar y superficie, la última marca vigente
 * (pendiente o realizada); lo realizado cuenta como trabajo existente desde su fecha y «sano»
 * deja atrás los hallazgos anteriores.
 */
export function currentFrom<T extends CurrentEvent>(events: readonly T[]): T[] {
  const live0 = events.filter((e) => e.status === 'active' || e.status === 'done')
  const eff = (e: T) => Date.parse(String(e.status === 'done' ? e.done_at : e.recorded_at)) || 0
  const later = (a: T, b: T) => eff(a) > eff(b) || (eff(a) === eff(b) && a.seq > b.seq)
  const healthy = new Map<number, T>()
  for (const e of live0) if (e.condition === 'sano' && (!healthy.has(e.tooth) || later(e, healthy.get(e.tooth)!))) healthy.set(e.tooth, e)
  const live = live0.filter((e) => slotOf(e) === 'plan' || !healthy.has(e.tooth) || e === healthy.get(e.tooth) || later(e, healthy.get(e.tooth)!))
  const best = new Map<string, T>()
  for (const e of live) {
    const k = `${e.tooth}|${slotOf(e)}|${e.surface ?? '-'}`
    const cur = best.get(k)
    if (!cur || later(e, cur)) best.set(k, e)
  }
  return [...best.values()].filter((e) => e.condition !== 'sano')
}

/** Texto accesible de una superficie: «46 Distal, caries, planeado resina». */
export function surfaceLabel(t: number, s: Surface, st: ToothState): string {
  const x = st.surfaces[s]
  return [`${t} ${SURFACE_NAMES[s]}`, x?.finding ? `${isDone(x.finding) ? 'realizado ' : ''}${CONDITIONS[x.finding.condition].label.toLowerCase()}` : null, x?.plan ? `planeado ${CONDITIONS[x.plan.condition].label.toLowerCase()}` : null]
    .filter(Boolean)
    .join(', ')
}

// ── Periodonto simplificado e historial por fecha (HC-C2b, migración 0030) ─────
/** Última captura del periodonto de una pieza. Movilidad 0–3 (se muestra 0, I, II, III). */
export type PerioEntry = { tooth: number; probing_max_mm: number; bleeding: boolean; mobility: number; recorded_at: string; recorded_by: string | null }
export type PerioEvent = PerioEntry & { id: string }
export type PerioInput = Pick<PerioEntry, 'tooth' | 'probing_max_mm' | 'bleeding' | 'mobility'>

export const MOBILITY_LABELS = ['0', 'I', 'II', 'III'] as const
export const PROBING_MAX_MM = 15
/** Sondaje a partir del cual se señala la pieza (bolsa periodontal). */
export const PROBING_ALERT_MM = 4

/** ¿Se señala la pieza? Sondaje ≥ 4 mm, sangrado o movilidad. */
export const perioFlag = (e: Pick<PerioEntry, 'probing_max_mm' | 'bleeding' | 'mobility'>) => e.probing_max_mm >= PROBING_ALERT_MM || e.bleeding || e.mobility > 0

/** «5 mm · sangrado · movilidad II» */
export function perioText(e: Pick<PerioEntry, 'probing_max_mm' | 'bleeding' | 'mobility'>): string {
  return [`${e.probing_max_mm} mm`, e.bleeding ? 'sangrado' : null, e.mobility > 0 ? `movilidad ${MOBILITY_LABELS[e.mobility]}` : null].filter(Boolean).join(' · ')
}

/** Resumen: «2 piezas con sondaje ≥ 4 mm · 1 con sangrado · 1 con movilidad», o null si no hay nada que señalar. */
export function perioSummary(perio: readonly PerioEntry[]): string | null {
  const deep = perio.filter((e) => e.probing_max_mm >= PROBING_ALERT_MM).length
  const bleeding = perio.filter((e) => e.bleeding).length
  const mobile = perio.filter((e) => e.mobility > 0).length
  const parts = [
    deep ? `${deep} ${deep === 1 ? 'pieza' : 'piezas'} con sondaje ≥ ${PROBING_ALERT_MM} mm` : null,
    bleeding ? `${bleeding} con sangrado` : null,
    mobile ? `${mobile} con movilidad` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** ¿Es una captura válida? Igual que la base (0–15 mm, movilidad 0–3, pieza FDI). */
export function validPerio(e: PerioInput): boolean {
  return isValidTooth(e.tooth) && Number.isInteger(e.probing_max_mm) && e.probing_max_mm >= 0 && e.probing_max_mm <= PROBING_MAX_MM
    && Number.isInteger(e.mobility) && e.mobility >= 0 && e.mobility <= 3 && typeof e.bleeding === 'boolean'
}

/** Fin del día local («2026-01-10» → el instante del 11 de enero a las 00:00 locales), para «Ver al». */
export function endOfLocalDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d + 1).toISOString()
}
