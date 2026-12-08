/**
 * Lista dental de la CIE-10 (decisión del 2026-12-08): capítulo K00–K14 y los códigos que más
 * se usan en la consulta dental. No es la CIE-10 completa; si un diagnóstico no está, se
 * escribe como texto libre. Textos abreviados en español de México; revisarlos con un
 * odontólogo antes de C1.
 */
export type Cie10 = { code: string; label: string }

export const CIE10_DENTAL: readonly Cie10[] = [
  // K00 · Desarrollo y erupción
  { code: 'K00.0', label: 'Anodoncia' },
  { code: 'K00.1', label: 'Dientes supernumerarios' },
  { code: 'K00.2', label: 'Anomalías del tamaño y de la forma del diente' },
  { code: 'K00.3', label: 'Dientes moteados (fluorosis)' },
  { code: 'K00.4', label: 'Alteraciones en la formación dentaria' },
  { code: 'K00.5', label: 'Alteraciones hereditarias de la estructura dentaria' },
  { code: 'K00.6', label: 'Alteraciones en la erupción dentaria' },
  { code: 'K00.7', label: 'Síndrome de la erupción dentaria' },
  { code: 'K00.8', label: 'Otros trastornos del desarrollo de los dientes' },
  { code: 'K00.9', label: 'Trastorno del desarrollo de los dientes, no especificado' },
  // K01 · Incluidos e impactados
  { code: 'K01.0', label: 'Dientes incluidos' },
  { code: 'K01.1', label: 'Dientes impactados' },
  // K02 · Caries
  { code: 'K02.0', label: 'Caries limitada al esmalte' },
  { code: 'K02.1', label: 'Caries de la dentina' },
  { code: 'K02.2', label: 'Caries del cemento' },
  { code: 'K02.3', label: 'Caries dentaria detenida' },
  { code: 'K02.4', label: 'Odontoclasia' },
  { code: 'K02.8', label: 'Otras caries dentales' },
  { code: 'K02.9', label: 'Caries dental, no especificada' },
  // K03 · Tejidos duros
  { code: 'K03.0', label: 'Atrición excesiva de los dientes' },
  { code: 'K03.1', label: 'Abrasión de los dientes' },
  { code: 'K03.2', label: 'Erosión de los dientes' },
  { code: 'K03.3', label: 'Reabsorción patológica de los dientes' },
  { code: 'K03.4', label: 'Hipercementosis' },
  { code: 'K03.5', label: 'Anquilosis dental' },
  { code: 'K03.6', label: 'Depósitos en los dientes (cálculo, pigmentación)' },
  { code: 'K03.7', label: 'Cambios posteruptivos del color de los tejidos duros' },
  { code: 'K03.8', label: 'Otras enfermedades especificadas de los tejidos duros' },
  { code: 'K03.9', label: 'Enfermedad de los tejidos duros, no especificada' },
  // K04 · Pulpa y periápice
  { code: 'K04.0', label: 'Pulpitis' },
  { code: 'K04.1', label: 'Necrosis de la pulpa' },
  { code: 'K04.2', label: 'Degeneración de la pulpa' },
  { code: 'K04.3', label: 'Formación anormal de tejido duro en la pulpa' },
  { code: 'K04.4', label: 'Periodontitis apical aguda originada en la pulpa' },
  { code: 'K04.5', label: 'Periodontitis apical crónica' },
  { code: 'K04.6', label: 'Absceso periapical con fístula' },
  { code: 'K04.7', label: 'Absceso periapical sin fístula' },
  { code: 'K04.8', label: 'Quiste radicular' },
  { code: 'K04.9', label: 'Otras enfermedades de la pulpa y del periápice' },
  // K05 · Gingivitis y periodontales
  { code: 'K05.0', label: 'Gingivitis aguda' },
  { code: 'K05.1', label: 'Gingivitis crónica' },
  { code: 'K05.2', label: 'Periodontitis aguda' },
  { code: 'K05.3', label: 'Periodontitis crónica' },
  { code: 'K05.4', label: 'Periodontosis' },
  { code: 'K05.5', label: 'Otras enfermedades periodontales' },
  { code: 'K05.6', label: 'Enfermedad periodontal, no especificada' },
  // K06 · Encía y zona edéntula
  { code: 'K06.0', label: 'Retracción gingival' },
  { code: 'K06.1', label: 'Hiperplasia gingival' },
  { code: 'K06.2', label: 'Lesiones de la encía asociadas con traumatismo' },
  { code: 'K06.8', label: 'Otros trastornos de la encía y de la zona edéntula' },
  { code: 'K06.9', label: 'Trastorno de la encía y de la zona edéntula, no especificado' },
  // K07 · Anomalías dentofaciales
  { code: 'K07.0', label: 'Anomalías evidentes del tamaño de los maxilares' },
  { code: 'K07.1', label: 'Anomalías de la relación maxilobasilar' },
  { code: 'K07.2', label: 'Anomalías de la relación entre los arcos dentarios' },
  { code: 'K07.3', label: 'Anomalías de la posición del diente' },
  { code: 'K07.4', label: 'Maloclusión, no especificada' },
  { code: 'K07.5', label: 'Anomalías dentofaciales funcionales' },
  { code: 'K07.6', label: 'Trastornos de la articulación temporomandibular' },
  { code: 'K07.8', label: 'Otras anomalías dentofaciales' },
  { code: 'K07.9', label: 'Anomalía dentofacial, no especificada' },
  // K08 · Dientes y estructuras de sostén
  { code: 'K08.0', label: 'Exfoliación de los dientes por causas sistémicas' },
  { code: 'K08.1', label: 'Pérdida de dientes por accidente, extracción o enfermedad periodontal' },
  { code: 'K08.2', label: 'Atrofia del reborde alveolar desdentado' },
  { code: 'K08.3', label: 'Raíz dental retenida' },
  { code: 'K08.8', label: 'Otras afecciones de los dientes y de su estructura de sostén' },
  { code: 'K08.9', label: 'Trastorno de los dientes y de su estructura de sostén, no especificado' },
  // K09 · Quistes
  { code: 'K09.0', label: 'Quistes originados por el desarrollo de los dientes' },
  { code: 'K09.1', label: 'Quistes de las fisuras (no odontogénicos)' },
  { code: 'K09.2', label: 'Otros quistes de los maxilares' },
  { code: 'K09.8', label: 'Otros quistes de la región bucal' },
  { code: 'K09.9', label: 'Quiste de la región bucal, no especificado' },
  // K10 · Maxilares
  { code: 'K10.0', label: 'Trastornos del desarrollo de los maxilares' },
  { code: 'K10.1', label: 'Granuloma central de células gigantes' },
  { code: 'K10.2', label: 'Afecciones inflamatorias de los maxilares' },
  { code: 'K10.3', label: 'Alveolitis del maxilar' },
  { code: 'K10.8', label: 'Otras enfermedades especificadas de los maxilares' },
  { code: 'K10.9', label: 'Enfermedad de los maxilares, no especificada' },
  // K11 · Glándulas salivales
  { code: 'K11.0', label: 'Atrofia de glándula salival' },
  { code: 'K11.1', label: 'Hipertrofia de glándula salival' },
  { code: 'K11.2', label: 'Sialoadenitis' },
  { code: 'K11.3', label: 'Absceso de glándula salival' },
  { code: 'K11.4', label: 'Fístula de glándula salival' },
  { code: 'K11.5', label: 'Sialolitiasis' },
  { code: 'K11.6', label: 'Mucocele de glándula salival' },
  { code: 'K11.7', label: 'Alteraciones de la secreción salival' },
  { code: 'K11.8', label: 'Otras enfermedades de las glándulas salivales' },
  { code: 'K11.9', label: 'Enfermedad de glándula salival, no especificada' },
  // K12 · Estomatitis
  { code: 'K12.0', label: 'Estomatitis aftosa recurrente' },
  { code: 'K12.1', label: 'Otras formas de estomatitis' },
  { code: 'K12.2', label: 'Celulitis y absceso de boca' },
  // K13 · Labios y mucosa bucal
  { code: 'K13.0', label: 'Enfermedades de los labios' },
  { code: 'K13.1', label: 'Mordedura del labio y de la mejilla' },
  { code: 'K13.2', label: 'Leucoplasia y otras alteraciones del epitelio bucal' },
  { code: 'K13.3', label: 'Leucoplasia pilosa' },
  { code: 'K13.4', label: 'Granuloma y lesiones semejantes de la mucosa bucal' },
  { code: 'K13.5', label: 'Fibrosis de la submucosa bucal' },
  { code: 'K13.6', label: 'Hiperplasia irritativa de la mucosa bucal' },
  { code: 'K13.7', label: 'Otras lesiones de la mucosa bucal' },
  // K14 · Lengua
  { code: 'K14.0', label: 'Glositis' },
  { code: 'K14.1', label: 'Lengua geográfica' },
  { code: 'K14.2', label: 'Glositis romboidea mediana' },
  { code: 'K14.3', label: 'Hipertrofia de las papilas linguales' },
  { code: 'K14.4', label: 'Atrofia de las papilas linguales' },
  { code: 'K14.5', label: 'Lengua plegada' },
  { code: 'K14.6', label: 'Glosodinia' },
  { code: 'K14.8', label: 'Otras enfermedades de la lengua' },
  { code: 'K14.9', label: 'Enfermedad de la lengua, no especificada' },
  // Otros frecuentes en la consulta dental
  { code: 'S02.5', label: 'Fractura de los dientes' },
  { code: 'S03.2', label: 'Luxación de diente' },
  { code: 'B37.0', label: 'Estomatitis candidiásica' },
  { code: 'B00.2', label: 'Gingivoestomatitis herpética' },
  { code: 'F45.8', label: 'Bruxismo (otros trastornos somatomorfos)' },
  { code: 'Z01.2', label: 'Examen odontológico' },
  { code: 'Z46.3', label: 'Prueba y ajuste de prótesis dental' },
  { code: 'Z97.2', label: 'Portador de prótesis dental' },
]

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Busca por código o texto (sin acentos). Hasta `limit` resultados; vacío si la búsqueda es corta. */
export function searchCie10(query: string, limit = 8): Cie10[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  const words = q.split(/\s+/)
  return CIE10_DENTAL.filter((c) => {
    const hay = fold(`${c.code} ${c.label}`)
    return words.every((w) => hay.includes(w))
  }).slice(0, limit)
}
