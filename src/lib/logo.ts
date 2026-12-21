// Reglas del logo de la clínica. Deben coincidir con el bucket `tenant-branding`
// y con private.is_tenant_logo_path() (migración 20261115000400).

export const LOGO_BUCKET = 'tenant-branding'
/** Lo que acepta el bucket. Los archivos más pesados se reducen en el navegador antes de subir. */
export const LOGO_MAX_BYTES = 1024 * 1024
/** Lo más pesado que se puede elegir (se recorta a LOGO_SIZE px). */
export const LOGO_INPUT_MAX_BYTES = 20 * 1024 * 1024
/** Lado del logo ya recortado (cuadrado), en px. */
export const LOGO_SIZE = 512

export const LOGO_TYPES: Record<string, 'png' | 'jpg' | 'webp'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

/** Mensaje si el archivo no sirve como logo; `null` si está bien. */
export function logoProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!LOGO_TYPES[file.type]) return 'Usa una imagen PNG, JPG o WebP.'
  if (file.size > LOGO_INPUT_MAX_BYTES) return 'El logo pesa más de 20 MB. Usa una versión más ligera.'
  if (file.size === 0) return 'El archivo está vacío.'
  return null
}

export type ImageSize = { width: number; height: number }
/**
 * Encuadre del logo dentro de un recuadro cuadrado. `zoom` 1 = la imagen llena justo el recuadro;
 * `x`/`y` = cuánto se movió su centro, en fracciones del lado del recuadro.
 */
export type LogoCrop = { zoom: number; x: number; y: number }
export type LogoBackground = 'white' | 'brand'

/** El logo aparece llenando el recuadro y centrado (Diego, 2026-12-21). */
export const LOGO_CROP_START: LogoCrop = { zoom: 1, x: 0, y: 0 }
export const LOGO_ZOOM_MAX = 4

/** Lo más lejos que se puede alejar: el logo completo con un margen de 10 % por lado. */
export function minLogoZoom({ width, height }: ImageSize): number {
  return (Math.min(width, height) / Math.max(width, height)) * 0.8
}

/** Tamaño y posición de la imagen en un recuadro de lado `side`. */
export function logoRect(size: ImageSize, crop: LogoCrop, side: number): { left: number; top: number; width: number; height: number } {
  const scale = (side * crop.zoom) / Math.min(size.width, size.height)
  const width = size.width * scale
  const height = size.height * scale
  return { left: (side - width) / 2 + crop.x * side, top: (side - height) / 2 + crop.y * side, width, height }
}

/** Limita el encuadre: si la imagen es más grande que el recuadro lo sigue cubriendo; si es más chica, no se sale. */
export function clampLogoCrop(size: ImageSize, crop: LogoCrop): LogoCrop {
  const zoom = Math.min(LOGO_ZOOM_MAX, Math.max(minLogoZoom(size), crop.zoom))
  const { width, height } = logoRect(size, { zoom, x: 0, y: 0 }, 1)
  const limit = (value: number, drawn: number) => {
    const max = Math.abs(drawn - 1) / 2
    return Math.min(max, Math.max(-max, value))
  }
  return { zoom, x: limit(crop.x, width), y: limit(crop.y, height) }
}

/** Cambia el acercamiento conservando lo que está al centro; al dejar de llenar el recuadro, el logo se centra. */
export function zoomLogoCrop(size: ImageSize, crop: LogoCrop, zoom: number): LogoCrop {
  const next = Math.min(LOGO_ZOOM_MAX, Math.max(minLogoZoom(size), zoom))
  const ratio = next / crop.zoom
  const before = logoRect(size, crop, 1)
  const after = logoRect(size, { zoom: next, x: 0, y: 0 }, 1)
  const place = (value: number, was: number, is: number) => (was >= 1 && is < 1 ? 0 : value * ratio)
  return clampLogoCrop(size, { zoom: next, x: place(crop.x, before.width, after.width), y: place(crop.y, before.height, after.height) })
}

/** Ruta del logo dentro del bucket: <clínica>/logo-<id>.<ext>. */
export function logoPath(tenantId: string, file: Pick<File, 'type'>, id: string = crypto.randomUUID()): string {
  const ext = LOGO_TYPES[file.type]
  if (!ext) throw new Error('Tipo de logo no permitido')
  return `${tenantId}/logo-${id.toLowerCase()}.${ext}`
}
