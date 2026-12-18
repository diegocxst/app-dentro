/**
 * Búsqueda global de la barra superior (E4-B2): qué pidió la persona.
 * «P-0012», «p12» o «P 12» → folio de presupuesto; «EXP-0008» → expediente;
 * lo demás → nombre (y teléfono si trae 4 dígitos o más).
 */
export type SearchQuery = { text: string; digits: string; folio: number | null; record: number | null }

export const SEARCH_LIMIT = 5

export function parseSearch(raw: string): SearchQuery {
  const text = raw.trim().replace(/\s+/g, ' ')
  const folio = /^p[\s-]*0*(\d{1,7})$/i.exec(text)
  const record = /^exp[\s-]*0*(\d{1,7})$/i.exec(text)
  return {
    text,
    digits: text.replace(/\D/g, ''),
    folio: folio ? Number(folio[1]) : null,
    record: record ? Number(record[1]) : null,
  }
}

// ------------------------------------------------------------ dentro - Admin --
export const PLATFORM_SEARCH_PATH = '/plataforma/buscar'
/** Lo más largo que aceptan las búsquedas de la plataforma en la base. */
export const SEARCH_MAX = 120

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Anuncio por título, texto o clínica, sin importar acentos. */
export const announcementMatches = (a: { title: string; body: string; tenant_name: string | null }, text: string) =>
  [a.title, a.body, a.tenant_name ?? ''].some((s) => plain(s).includes(plain(text)))

/**
 * La base compara las cifras de la búsqueda con cualquier parte del teléfono: «#12» traería a todos
 * los que tengan un 12 en su número. El teléfono solo cuenta con 4 cifras o más.
 */
export function visitorMatches(v: { number: number; name: string; email: string | null; phone: string | null }, text: string): boolean {
  const q = text.toLowerCase()
  const digits = text.replace(/\D/g, '')
  return (
    v.name.toLowerCase().includes(q) ||
    (v.email ?? '').toLowerCase().includes(q) ||
    String(v.number) === text.replace(/^#/, '') ||
    (digits.length >= 4 && (v.phone ?? '').includes(digits))
  )
}
