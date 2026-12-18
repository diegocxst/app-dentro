import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { planFromParam } from '@/lib/plans'
import { LandingPage } from './LandingPage'
import { renderLanding } from './render'

const APP = 'https://app.dentro.mx'
const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

describe('página de inicio de dentro.mx (M14-B1)', () => {
  it.each([
    ['Consultorio', 'independent', ['$249', '$2,988', '$3,990', '$399 al mes']],
    ['Clínica', 'clinic', ['$399', '$4,788', '$6,990', '$699 al mes']],
  ] as const)('%s: precios aprobados y registro con ese plan', (name, kind, prices) => {
    render(<LandingPage appUrl={APP} />)
    const card = screen.getByRole('article', { name })
    for (const p of prices) expect(card).toHaveTextContent(p)
    expect(card).toHaveTextContent(`Después se renueva a ${prices[2]} al año`)
    const url = new URL(within(card).getByRole('link', { name: `Probar ${name} gratis` }).getAttribute('href')!)
    expect(url.origin + url.pathname).toBe(`${APP}/registro`)
    expect(planFromParam(url.searchParams.get('plan'))).toBe(kind)
  })

  it('los precios coinciden con docs/planes.md', () => {
    const doc = read('docs/planes.md')
    expect(doc).toContain('| Anual normal (2 meses gratis) | $3,990 (≈ $333/mes) | $6,990 (≈ $583/mes) |')
    expect(doc).toContain('| **Anual de lanzamiento** | **$2,988 ($249/mes)** | **$4,788 ($399/mes)** |')
  })

  it('cada enlace interno lleva a una sección que existe', () => {
    const { container } = render(<LandingPage appUrl={APP} />)
    const anchors = [...container.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')!.slice(1))
    expect(anchors.length).toBeGreaterThan(4)
    for (const id of anchors) expect(container.querySelector(`[id="${id}"]`), id).not.toBeNull()
  })

  it('es HTML estático (el chat va oculto hasta que carga su código) y sigue fuera de Google hasta el lanzamiento', () => {
    expect(renderLanding(APP)).not.toContain('<script')
    expect(renderLanding(APP)).toContain('<div data-chat="true" hidden="">')
    expect(read('site/index.html')).toContain('<meta name="robots" content="noindex" />')
    expect(read('site/public/.htaccess')).toContain('X-Robots-Tag "noindex"')
  })
})
