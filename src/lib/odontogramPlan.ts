/**
 * Plan del odontograma → presupuesto (M7-B · HC-C2a, decisiones del 2026-12-07): reglas puras.
 * Las marcas del plan que aún no están en un presupuesto vigente se agrupan por pieza y
 * condición (una partida por grupo: «Resina · 16 OM»); el tratamiento del catálogo se sugiere
 * por la condición y se puede cambiar en el presupuesto.
 */
import { CONDITIONS, isDone, type Condition, type OdontogramMark, type Surface } from '@/lib/odontogram'
import { EDITABLE, type ItemDraft, type QuoteStatus } from '@/lib/quotes'

/** Un grupo del plan: lo que se vuelve una partida del presupuesto. */
export type PlanGroup = { tooth: number; condition: Condition; surfaces: Surface[]; entryIds: string[] }

/** Orden de las superficies en el texto («OM», no «MO»). */
const SURFACE_ORDER: Surface[] = ['O', 'I', 'M', 'D', 'V', 'L', 'P']

/** Grupos del plan que todavía no están en un presupuesto vigente, por pieza. */
export function planGroups(current: readonly OdontogramMark[]): PlanGroup[] {
  const byKey = new Map<string, PlanGroup>()
  for (const m of current) {
    if (m.layer !== 'plan' || isDone(m) || m.quote) continue
    const k = `${m.tooth}|${m.condition}`
    const g = byKey.get(k) ?? { tooth: m.tooth, condition: m.condition, surfaces: [], entryIds: [] }
    if (m.surface) g.surfaces.push(m.surface)
    g.entryIds.push(m.id)
    byKey.set(k, g)
  }
  return [...byKey.values()]
    .map((g) => ({ ...g, surfaces: [...g.surfaces].sort((a, b) => SURFACE_ORDER.indexOf(a) - SURFACE_ORDER.indexOf(b)) }))
    .sort((a, b) => a.tooth - b.tooth || a.condition.localeCompare(b.condition))
}

/** «16 OM» o «46». */
export const planPlace = (g: Pick<PlanGroup, 'tooth' | 'surfaces'>) => `${g.tooth}${g.surfaces.length ? ` ${g.surfaces.join('')}` : ''}`

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** Palabras que buscan el tratamiento en el catálogo de la clínica, por condición. */
const KEYWORDS: Record<Condition, string[]> = {
  caries: ['resina', 'obtura'],
  fractura: ['resina', 'reconstru'],
  resina: ['resina'],
  amalgama: ['amalgama'],
  sellador: ['sellador', 'sellante'],
  extraccion: ['extraccion', 'exodoncia'],
  endodoncia: ['endodoncia'],
  corona: ['corona'],
  implante: ['implante'],
  protesis: ['protesis'],
  ausente: [],
  sano: [],
}

/** Tratamiento sugerido del catálogo para una condición (el primero que coincide), o null. */
export function suggestTreatment<T extends { id: string; name: string }>(condition: Condition, treatments: readonly T[]): T | null {
  for (const word of KEYWORDS[condition]) {
    const t = treatments.find((x) => normalize(x.name).includes(word))
    if (t) return t
  }
  return null
}

/** Partidas del presupuesto desde el plan: tratamiento sugerido y su precio, o la condición en $0 para elegirlo. */
export function planItems(groups: readonly PlanGroup[], treatments: readonly { id: string; name: string; price_mxn: number | string }[]): ItemDraft[] {
  return groups.map((g) => {
    const t = suggestTreatment(g.condition, treatments)
    return {
      treatmentId: t?.id ?? null,
      concept: `${t?.name ?? CONDITIONS[g.condition].label} · ${planPlace(g)}`,
      note: '',
      quantity: 1,
      unitPrice: t ? Number(t.price_mxn) : 0,
      planEntries: g.entryIds,
    }
  })
}

/** Cambia el tratamiento de una partida del plan: conserva la pieza («· 16 OM») y toma el precio del catálogo. */
export function withTreatment(item: ItemDraft, t: { id: string; name: string; price_mxn: number | string }): ItemDraft {
  const at = item.concept.indexOf(' · ')
  const place = at >= 0 ? item.concept.slice(at) : ''
  return { ...item, treatmentId: t.id, concept: `${t.name}${place}`.slice(0, 160), unitPrice: Number(t.price_mxn), custom: false }
}

/**
 * Tratamiento que no está en el catálogo: la partida queda sin tratamiento, con «Tratamiento · 16 OM»
 * para que escriban el nombre y el precio en $0. Se guarda igual (concepto libre ligado al plan).
 */
export function asCustom(item: ItemDraft): ItemDraft {
  const at = item.concept.indexOf(' · ')
  const place = at >= 0 ? item.concept.slice(at) : ''
  return { ...item, treatmentId: null, concept: `Tratamiento${place}`.slice(0, 160), unitPrice: 0, custom: true }
}

/** Fecha local de hoy, «2026-12-08». */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/**
 * Presupuesto al que se puede agregar lo pendiente del plan (decisión 2026-12-08): no aceptado
 * (borrador, presentado o en duda) y vigente hoy. Si caducó, solo se ofrece uno nuevo.
 */
export function canAddPlan(q: { status: QuoteStatus; valid_until: string | null }, today: string): boolean {
  return EDITABLE.includes(q.status) && (!q.valid_until || q.valid_until.slice(0, 10) >= today)
}
