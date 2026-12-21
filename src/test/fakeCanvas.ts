import { vi } from 'vitest'

/** jsdom no abre imágenes ni pinta: simula una imagen de `width` × `height` y guarda lo que se dibuja. */
export function fakeCanvas(width: number, height: number) {
  const drawn: Array<{ background: string; rect: number[] }> = []
  let background = ''
  const ctx = {
    set fillStyle(value: string) {
      background = value
    },
    fillRect: () => undefined,
    drawImage: (_image: unknown, ...rect: number[]) => drawn.push({ background, rect }),
  }
  vi.stubGlobal('createImageBitmap', async () => ({ width, height, close: () => undefined }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['logo'], { type: type ?? 'image/png' })))
  return drawn
}
