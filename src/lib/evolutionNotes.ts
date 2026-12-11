/**
 * Notas de evolución (M7-B · HC-D1, §3.17). Reglas puras: las mismas que valida la base (0034)
 * para avisar antes de guardar o firmar, y cuál cita se sugiere.
 */
import { examProblem, VITALS, type VitalKey } from './clinicalExam'
import { CONDITIONS, isValidTooth, SURFACE_NAMES, type Condition, type Surface } from './odontogram'

/** Quién escribe notas (y siempre las ve). */
export const NOTE_VIEW_ROLES: readonly string[] = ['owner', 'doctor', 'doctor_collab', 'doctor_intern']

/** Permisos de lectura que la dueña o el dueño activa (0035); apagados al inicio. */
export type NotesAccess = { notes_read_admin?: boolean | null; notes_read_reception?: boolean | null }

/** ¿Ve las notas? Igual que `private.can_see_notes`: administración y recepción solo con el permiso encendido. */
export function canSeeNotes(role: string | null | undefined, tenant: NotesAccess | null | undefined): boolean {
  if (NOTE_VIEW_ROLES.includes(role ?? '')) return true
  if (role === 'admin') return tenant?.notes_read_admin === true
  if (role === 'reception') return tenant?.notes_read_reception === true
  return false
}

export type Medication = { nombre: string; dosis?: string | null; via?: string | null; periodicidad?: string | null; duracion?: string | null }
export type NoteContent = {
  procedimiento?: string | null
  piezas?: number[] | null
  evolucion?: string | null
  vitales?: Partial<Record<VitalKey, number | null>> | null
  diagnostico?: string | null
  pronostico?: string | null
  indicaciones?: string | null
  medicamentos?: Medication[] | null
  /** HC-D2a: ids de las marcas del plan del odontograma que esta nota realiza (al firmar). */
  plan?: string[] | null
}

export const NOTE_LIMITS = { procedure: 300, evolution: 4000, diagnosis: 1000, prognosis: 500, instructions: 2000, teeth: 32, meds: 20, medName: 120, medField: 60, addendum: 2000, plan: 64 } as const

export const MED_FIELDS: readonly { key: Exclude<keyof Medication, 'nombre'>; label: string; placeholder: string }[] = [
  { key: 'dosis', label: 'Dosis', placeholder: '400 mg' },
  { key: 'via', label: 'Vía', placeholder: 'Oral' },
  { key: 'periodicidad', label: 'Cada cuándo', placeholder: 'Cada 8 horas' },
  { key: 'duracion', label: 'Por cuánto tiempo', placeholder: '3 días' },
]

export const DISCARD_REASONS = ['Duplicada', 'Paciente equivocado', 'Error de captura'] as const

const blank = (s: string | null | undefined) => !s || !s.trim()
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/**
 * Lee las piezas escritas («46, 47 11»). Devuelve la lista en orden, sin repetir, o un error
 * si alguna no es una pieza FDI válida.
 */
export function parseTeeth(text: string): { teeth: number[]; error: string | null } {
  const parts = text.split(/[\s,;]+/).filter(Boolean)
  const teeth: number[] = []
  for (const p of parts) {
    const n = /^\d{2}$/.test(p) ? Number(p) : NaN
    if (!isValidTooth(n)) return { teeth: [], error: `«${p}» no es una pieza válida (FDI, por ejemplo 46).` }
    if (!teeth.includes(n)) teeth.push(n)
  }
  if (teeth.length > NOTE_LIMITS.teeth) return { teeth: [], error: `Hasta ${NOTE_LIMITS.teeth} piezas por nota.` }
  return { teeth, error: null }
}

/** Lo que se guarda: sin textos vacíos, sin medicamentos vacíos y solo signos con número. */
export function cleanNote(c: NoteContent): NoteContent {
  const out: NoteContent = {}
  const text = (k: 'procedimiento' | 'evolucion' | 'diagnostico' | 'pronostico' | 'indicaciones') => {
    const v = c[k]
    if (!blank(v)) out[k] = String(v).trim()
  }
  text('procedimiento')
  if (c.piezas?.length) out.piezas = [...c.piezas]
  text('evolucion')
  const vit: Partial<Record<VitalKey, number>> = {}
  for (const v of VITALS) {
    const x = c.vitales?.[v.key]
    if (isNum(x)) vit[v.key] = x
  }
  if (Object.keys(vit).length) out.vitales = vit
  text('diagnostico')
  text('pronostico')
  text('indicaciones')
  const meds = (c.medicamentos ?? [])
    .map((m) => {
      const r: Medication = { nombre: (m.nombre ?? '').trim() }
      for (const f of MED_FIELDS) if (!blank(m[f.key])) r[f.key] = String(m[f.key]).trim()
      return r
    })
    .filter((m) => m.nombre || MED_FIELDS.some((f) => m[f.key]))
  if (meds.length) out.medicamentos = meds
  if (c.plan?.length) out.plan = [...new Set(c.plan)]
  return out
}

/** Lo mismo que rechaza la base al guardar (sobre el contenido ya limpio). */
export function noteProblem(c: NoteContent): string | null {
  const vit = examProblem({ vitales: c.vitales ?? null })
  if (vit) return vit
  const teeth = c.piezas ?? []
  if (teeth.length > NOTE_LIMITS.teeth) return `Hasta ${NOTE_LIMITS.teeth} piezas por nota.`
  if (teeth.some((t) => !isValidTooth(t)) || new Set(teeth).size !== teeth.length) return 'Revisa las piezas (FDI, sin repetir).'
  if ((c.procedimiento ?? '').length > NOTE_LIMITS.procedure) return `El procedimiento es de hasta ${NOTE_LIMITS.procedure} caracteres.`
  if ((c.evolucion ?? '').length > NOTE_LIMITS.evolution) return `La evolución es de hasta ${NOTE_LIMITS.evolution} caracteres.`
  if ((c.diagnostico ?? '').length > NOTE_LIMITS.diagnosis) return `El diagnóstico es de hasta ${NOTE_LIMITS.diagnosis} caracteres.`
  if ((c.pronostico ?? '').length > NOTE_LIMITS.prognosis) return `El pronóstico es de hasta ${NOTE_LIMITS.prognosis} caracteres.`
  if ((c.indicaciones ?? '').length > NOTE_LIMITS.instructions) return `Las indicaciones son de hasta ${NOTE_LIMITS.instructions} caracteres.`
  const meds = c.medicamentos ?? []
  if (meds.length > NOTE_LIMITS.meds) return `Hasta ${NOTE_LIMITS.meds} medicamentos.`
  if (meds.some((m) => blank(m.nombre))) return 'Escribe el nombre de cada medicamento.'
  if (meds.some((m) => m.nombre.length > NOTE_LIMITS.medName)) return `El nombre del medicamento es de hasta ${NOTE_LIMITS.medName} caracteres.`
  if (meds.some((m) => MED_FIELDS.some((f) => (m[f.key] ?? '').length > NOTE_LIMITS.medField))) return `Dosis, vía, periodicidad y duración son de hasta ${NOTE_LIMITS.medField} caracteres.`
  const plan = c.plan ?? []
  if (plan.length > NOTE_LIMITS.plan || new Set(plan).size !== plan.length) return `Hasta ${NOTE_LIMITS.plan} tratamientos del plan, sin repetir.`
  return null
}

/** Lo que falta para firmar (además de que la nota sea válida). */
export function signProblem(c: NoteContent, treatmentId: string | null): string | null {
  if (!treatmentId && blank(c.procedimiento)) return 'Para firmar, escribe el procedimiento o elige un tratamiento.'
  if (blank(c.evolucion)) return 'Para firmar, escribe la evolución clínica.'
  return null
}

type ApptLike = { id: string; starts_at: string; status: string }
/** Cita sugerida: la de hoy del paciente (no cancelada), la más cercana a esta hora. */
export function suggestedAppointment<T extends ApptLike>(items: readonly T[], now: Date, dayOf: (a: T) => string, today: string): T | null {
  const todays = items.filter((a) => a.status !== 'cancelada' && dayOf(a) === today)
  if (!todays.length) return null
  return [...todays].sort((a, b) => Math.abs(Date.parse(a.starts_at) - now.getTime()) - Math.abs(Date.parse(b.starts_at) - now.getTime()))[0] ?? null
}

/** Resumen de un medicamento en una línea. */
export const medLine = (m: Medication) => [m.nombre, m.dosis, m.via, m.periodicidad, m.duracion].filter((x) => !blank(x)).join(' · ')

/** «Resina · 46 oclusal» (con el tratamiento del catálogo si lo tiene: «Resina (Resina compuesta) · 46 oclusal»). */
export function planItemLabel(i: { tooth: number; surface: Surface | null; condition: Condition; treatment_name?: string | null }): string {
  const what = CONDITIONS[i.condition].label + (i.treatment_name && i.treatment_name !== CONDITIONS[i.condition].label ? ` (${i.treatment_name})` : '')
  return `${what} · ${i.tooth}${i.surface ? ` ${SURFACE_NAMES[i.surface].toLowerCase()}` : ''}`
}

/** Al abrir un borrador: lo elegido que sigue pendiente, y cuántos ya no lo están (otra nota los realizó o se quitaron). */
export function keepPending(chosen: readonly string[] | null | undefined, pendingIds: readonly string[]): { plan: string[]; dropped: number } {
  const list = chosen ?? []
  const plan = list.filter((id) => pendingIds.includes(id))
  return { plan, dropped: list.length - plan.length }
}

/** Lo que una nota firmada marcó como realizado (y si se reabrió). */
export type PlanDoneLike = {
  tooth: number
  surface: Surface | null
  condition: Condition
  treatment_name?: string | null
  status: 'done' | 'reopened'
  reopened_at?: string | null
  reopened_by?: string | null
  reopen_reason?: string | null
}

/** Una línea de lo realizado, con la reapertura si la hubo. */
export function planDoneLine(p: PlanDoneLike, date: (iso: string) => string): string {
  if (p.status !== 'reopened') return planItemLabel(p)
  return `${planItemLabel(p)} · Reabierto${p.reopened_by ? ` por ${p.reopened_by}` : ''}${p.reopened_at ? ` el ${date(p.reopened_at)}` : ''}${p.reopen_reason ? `: ${p.reopen_reason}` : ''}`
}

/** Resumen por sección de una nota (PDF de la historia, HC-D2b). Sin secciones vacías. */
export function summarizeNote(
  c: NoteContent,
  treatmentName: string | null | undefined,
  planDone: readonly PlanDoneLike[],
  date: (iso: string) => string,
): { title: string; lines: string[] }[] {
  const out: { title: string; lines: string[] }[] = []
  const proc = [treatmentName, c.procedimiento].filter((x) => !blank(x)).join(' · ')
  out.push({ title: 'Procedimiento', lines: [proc || 'Sin procedimiento'] })
  if (c.piezas?.length) out.push({ title: 'Piezas', lines: [c.piezas.join(', ')] })
  if (!blank(c.evolucion)) out.push({ title: 'Evolución clínica', lines: [c.evolucion as string] })
  const vit = VITALS.filter((v) => c.vitales?.[v.key] != null).map((v) => `${v.label}: ${c.vitales?.[v.key]} ${v.unit}`)
  if (vit.length) out.push({ title: 'Signos vitales', lines: vit })
  if (planDone.length) out.push({ title: 'Plan realizado', lines: planDone.map((p) => planDoneLine(p, date)) })
  if (!blank(c.diagnostico)) out.push({ title: 'Diagnóstico', lines: [c.diagnostico as string] })
  if (!blank(c.pronostico)) out.push({ title: 'Pronóstico', lines: [c.pronostico as string] })
  if (!blank(c.indicaciones)) out.push({ title: 'Indicaciones', lines: [c.indicaciones as string] })
  if (c.medicamentos?.length) out.push({ title: 'Medicamentos', lines: c.medicamentos.map(medLine) })
  return out
}
