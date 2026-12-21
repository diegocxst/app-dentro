// Recorta el logo en el navegador (canvas) para que llene su recuadro y pese poco en el bucket, el menú y los PDF.
import { LOGO_MAX_BYTES, LOGO_SIZE, logoRect, type ImageSize, type LogoCrop } from './logo'

const NAMES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' }

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Medidas de la imagen, ya girada según la cámara. Lanza un error si está dañada. */
export async function readImageSize(file: File): Promise<ImageSize> {
  const bitmap = await createImageBitmap(file)
  const size = { width: bitmap.width, height: bitmap.height }
  bitmap.close()
  return size
}

/**
 * Devuelve el logo cuadrado de LOGO_SIZE px, con el encuadre elegido sobre `background` (hex).
 * Sale en PNG y, si pesara más de 1 MB, en JPG. Lanza un error si no se pudo.
 */
export async function renderLogo(file: File, crop: LogoCrop, background: string): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = LOGO_SIZE
  canvas.height = LOGO_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, LOGO_SIZE, LOGO_SIZE)
  ctx.imageSmoothingQuality = 'high'
  const { left, top, width, height } = logoRect(bitmap, crop, LOGO_SIZE)
  ctx.drawImage(bitmap, left, top, width, height)
  bitmap.close()
  const tries: Array<[string, number | undefined]> = [['image/png', undefined], ['image/jpeg', 0.9], ['image/jpeg', 0.75]]
  for (const [type, quality] of tries) {
    const blob = await toBlob(canvas, type, quality)
    if (blob && blob.type === type && blob.size > 0 && blob.size <= LOGO_MAX_BYTES) {
      const base = file.name.replace(/\.[^.]+$/, '') || 'logo'
      return new File([blob], `${base}.${NAMES[type]}`, { type })
    }
  }
  throw new Error('too-big')
}
