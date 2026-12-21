import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { clampLogoCrop, LOGO_BUCKET, LOGO_CROP_START, LOGO_INPUT_MAX_BYTES, LOGO_ZOOM_MAX, logoPath, logoProblem, logoRect, minLogoZoom, zoomLogoCrop } from './logo'

const TENANT = '10000000-0000-4000-8000-000000000001'

describe('logo de la clínica', () => {
  it('acepta PNG, JPG y WebP de hasta 20 MB', () => {
    expect(logoProblem({ type: 'image/png', size: 2000 })).toBeNull()
    expect(logoProblem({ type: 'image/jpeg', size: LOGO_INPUT_MAX_BYTES })).toBeNull()
    expect(logoProblem({ type: 'image/webp', size: 10 })).toBeNull()
    expect(logoProblem({ type: 'image/svg+xml', size: 10 })).toBe('Usa una imagen PNG, JPG o WebP.')
    expect(logoProblem({ type: 'image/png', size: LOGO_INPUT_MAX_BYTES + 1 })).toMatch(/más de 20 MB/)
  })

  it('al inicio llena el recuadro, centrado, sin deformar', () => {
    expect(logoRect({ width: 1000, height: 500 }, LOGO_CROP_START, 512)).toEqual({ left: -256, top: 0, width: 1024, height: 512 })
    expect(logoRect({ width: 300, height: 600 }, LOGO_CROP_START, 100)).toEqual({ left: 0, top: -50, width: 100, height: 200 })
  })

  it('se puede alejar hasta verlo completo con margen, y acercar hasta el máximo', () => {
    const wide = { width: 1000, height: 500 }
    expect(minLogoZoom(wide)).toBeCloseTo(0.4)
    const far = clampLogoCrop(wide, { zoom: 0.01, x: 0, y: 0 })
    const r = logoRect(wide, far, 100)
    expect(r.width).toBeCloseTo(80)
    expect(r.left).toBeCloseTo(10)
    expect(clampLogoCrop(wide, { zoom: 99, x: 0, y: 0 }).zoom).toBe(LOGO_ZOOM_MAX)
  })

  it('al mover no descubre el recuadro ni saca un logo más chico', () => {
    const wide = { width: 1000, height: 500 }
    expect(clampLogoCrop(wide, { zoom: 1, x: 5, y: 5 })).toEqual({ zoom: 1, x: 0.5, y: 0 })
    const small = logoRect(wide, clampLogoCrop(wide, { zoom: 0.4, x: -5, y: 5 }), 100)
    expect(small.left).toBeCloseTo(0)
    expect(small.top + small.height).toBeCloseTo(100)
  })

  it('al acercar conserva lo que está al centro', () => {
    expect(zoomLogoCrop({ width: 1000, height: 500 }, { zoom: 1, x: 0.25, y: 0 }, 2)).toEqual({ zoom: 2, x: 0.5, y: 0 })
  })

  it('al alejar un logo movido, se centra cuando deja de llenar el recuadro', () => {
    const wide = { width: 1000, height: 500 }
    expect(zoomLogoCrop(wide, { zoom: 1, x: 0.5, y: 0 }, 0.4)).toEqual({ zoom: 0.4, x: 0, y: 0 })
    // Ya más chico, conserva el lugar que le dio la persona.
    expect(zoomLogoCrop(wide, { zoom: 0.44, x: 0.05, y: 0 }, 0.42).x).toBeGreaterThan(0)
  })

  it('la ruta cumple la regla de la migración', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261115000400_tenant_logo.sql'), 'utf8')
    const tail = /'\/logo-([^']+)\$'/.exec(sql)?.[1]
    expect(tail).toBeDefined()
    const rule = new RegExp(`^${TENANT}/logo-${tail!.replaceAll('\\\\', '\\')}$`)
    expect(logoPath(TENANT, { type: 'image/png' })).toMatch(rule)
    expect(logoPath(TENANT, { type: 'image/jpeg' }, 'ABCDEF12-3456-4789-8abc-def012345678')).toBe(`${TENANT}/logo-abcdef12-3456-4789-8abc-def012345678.jpg`)
    expect(sql).toContain(`values ('${LOGO_BUCKET}'`)
  })
})
