import { describe, expect, it } from 'vitest'
import { parseSiteUrls, pickOrigin } from './origins'

const SITES = 'https://app.dentro.mx, http://localhost:5173/'
const req = (origin?: string) => new Request('https://fn.test/x', { method: 'POST', headers: origin ? { Origin: origin } : {} })

describe('orígenes de las Edge Functions', () => {
  it('lee una lista separada por comas, sin espacios ni «/» final', () => {
    expect(parseSiteUrls(SITES)).toEqual(['https://app.dentro.mx', 'http://localhost:5173'])
    expect(parseSiteUrls('http://localhost:5173')).toEqual(['http://localhost:5173'])
    expect(parseSiteUrls('')).toEqual([])
  })

  it('responde con el origen de la llamada si está en la lista', () => {
    const sites = parseSiteUrls(SITES)
    expect(pickOrigin(req('http://localhost:5173'), sites)).toBe('http://localhost:5173')
    expect(pickOrigin(req('https://app.dentro.mx'), sites)).toBe('https://app.dentro.mx')
  })

  it('a cualquier otro sitio (o sin Origin) le responde con la dirección pública', () => {
    const sites = parseSiteUrls(SITES)
    expect(pickOrigin(req('https://otro.example'), sites)).toBe('https://app.dentro.mx')
    expect(pickOrigin(req(), sites)).toBe('https://app.dentro.mx')
    expect(pickOrigin(req('https://otro.example'), [])).toBe('')
  })
})
