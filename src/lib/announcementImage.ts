// Reduce la portada de un anuncio en el navegador (canvas) antes de subirla (M15-B3, 0055).
import { fitWithin, IMAGE_MAX_BYTES } from './announcements'

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
}

/**
 * Devuelve la imagen en WebP, de hasta 1600 px y 1 MB (unos 150–300 KB con fotos normales).
 * Lanza un error si el navegador no la pudo convertir o si aún pesa más de 1 MB.
 */
export async function prepareAnnouncementImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  for (const quality of [0.8, 0.65, 0.5]) {
    const blob = await toBlob(canvas, quality)
    if (blob && blob.type === 'image/webp' && blob.size > 0 && blob.size <= IMAGE_MAX_BYTES) {
      return new File([blob], 'portada.webp', { type: 'image/webp' })
    }
  }
  throw new Error('too-big')
}
