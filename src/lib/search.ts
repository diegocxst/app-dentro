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
