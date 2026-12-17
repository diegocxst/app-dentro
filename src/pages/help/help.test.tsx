import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SECTIONS } from '@/app/navigation'
import { canSeeSection } from '@/lib/access'
import { articleForPath, articlesFor, HELP_ARTICLES, searchArticles } from '@/lib/help'
import { renderApp } from '@/test/renderApp'

const ids = (list: { id: string }[]) => list.map((a) => a.id)

describe('M15-B2-B · reglas de la guía', () => {
  it('artículos completos: id único, de 3 a 6 pasos y relacionados que existen', () => {
    expect(new Set(ids([...HELP_ARTICLES])).size).toBe(HELP_ARTICLES.length)
    for (const a of HELP_ARTICLES) {
      expect(a.steps.length, a.id).toBeGreaterThanOrEqual(3)
      expect(a.steps.length, a.id).toBeLessThanOrEqual(6)
      for (const r of a.related ?? []) expect(HELP_ARTICLES.some((x) => x.id === r), `${a.id} → ${r}`).toBe(true)
    }
  })

  it('cada sección del menú tiene su artículo para quien la ve', () => {
    for (const role of ['owner', 'reception', 'doctor', 'doctor_intern'] as const) {
      for (const s of SECTIONS.filter((x) => canSeeSection(role, x.id) && x.id !== 'crece')) {
        expect(articleForPath(s.path, role), `${role} ${s.path}`).not.toBeNull()
      }
    }
  })

  it('el «?» elige el artículo de la pantalla', () => {
    expect(articleForPath('/pacientes', 'owner')?.id).toBe('pacientes')
    expect(articleForPath('/pacientes/nuevo', 'owner')?.id).toBe('pacientes')
    expect(articleForPath('/pacientes/abc-123', 'owner')?.id).toBe('ficha')
    expect(articleForPath('/pacientes/abc-123/editar', 'owner')?.id).toBe('ficha')
    expect(articleForPath('/doctores/comisiones', 'owner')?.id).toBe('comisiones')
    expect(articleForPath('/doctores/abc', 'owner')?.id).toBe('equipo')
    expect(articleForPath('/agenda/evento/nuevo', 'owner')?.id).toBe('agenda')
    expect(articleForPath('/ayuda/nuevo', 'owner')?.id).toBe('soporte')
    // Sin acceso a la sección, sin artículo.
    expect(articleForPath('/leads', 'doctor')).toBeNull()
    expect(articleForPath('/cobros', 'doctor_intern')).toBeNull()
  })

  it('cada rol ve solo los de sus secciones', () => {
    expect(ids(articlesFor('owner'))).toEqual(ids([...HELP_ARTICLES]))
    expect(ids(articlesFor('doctor'))).not.toContain('leads')
    expect(ids(articlesFor('doctor_intern'))).not.toEqual(expect.arrayContaining(['presupuestos']))
    expect(ids(articlesFor('doctor_intern'))).not.toContain('cobros')
    expect(ids(articlesFor('reception'))).not.toContain('comisiones')
    expect(articlesFor(undefined)).toEqual([])
  })

  it('buscador: sin acentos ni mayúsculas, todas las palabras, primero por título', () => {
    expect(ids(searchArticles('AGÉNDA', 'owner'))[0]).toBe('agenda')
    expect(ids(searchArticles('comprobante', 'owner'))).toEqual(['cobros'])
    expect(ids(searchArticles('firma nota', 'owner'))).toContain('historia-clinica')
    expect(searchArticles('zzz sin resultado', 'owner')).toEqual([])
    expect(ids(searchArticles('comprobante', 'doctor_intern'))).toEqual([])
    expect(searchArticles('  ', 'owner')).toHaveLength(HELP_ARTICLES.length)
  })
})

describe('M15-B2-B · la guía en la app', () => {
  it('el «?» abre el artículo de la pantalla en un panel y se cierra con Esc', async () => {
    const user = userEvent.setup()
    await renderApp('/agenda')
    await user.click(screen.getAllByRole('button', { name: 'Ayuda de esta pantalla' })[0]!)
    const panel = await screen.findByRole('dialog', { name: 'Agenda' })
    expect(within(panel).getByText(/Elige la vista: Día/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Escríbenos' })).toHaveAttribute('href', expect.stringContaining('asunto=Duda+sobre+Agenda'))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Agenda' })).not.toBeInTheDocument())

    // «Ver toda la guía» lleva a Ayuda y soporte y cierra el panel.
    await user.click(screen.getAllByRole('button', { name: 'Ayuda de esta pantalla' })[0]!)
    await user.click(within(await screen.findByRole('dialog', { name: 'Agenda' })).getByRole('link', { name: 'Ver toda la guía' }))
    expect(await screen.findByRole('heading', { name: 'Ayuda y soporte' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('buscar en la guía, abrir un artículo y escribirnos sobre él', async () => {
    const user = userEvent.setup()
    await renderApp('/ayuda')
    const list = await screen.findByRole('list', { name: 'Artículos de la guía' })
    expect(within(list).getByRole('link', { name: /Cobros/ })).toBeInTheDocument()
    const search = screen.getByRole('searchbox', { name: 'Buscar en la guía' })
    await user.type(search, 'comprobante')
    expect(within(screen.getByRole('list', { name: 'Artículos de la guía' })).getAllByRole('link')).toHaveLength(1)

    await user.clear(search)
    await user.type(search, 'zzz algo raro')
    expect(screen.getByText('No encontramos un artículo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Escríbenos' })).toHaveAttribute('href', expect.stringContaining('asunto=zzz+algo+raro'))

    await user.clear(search)
    await user.type(search, 'comprobante')
    await user.click(within(screen.getByRole('list', { name: 'Artículos de la guía' })).getByRole('link', { name: /Cobros/ }))
    expect(await screen.findByRole('heading', { name: 'Cobros' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Escríbenos' })).toHaveAttribute('href', expect.stringContaining('asunto=Duda+sobre+Cobros'))
    await user.click(within(screen.getByRole('navigation', { name: 'Artículos relacionados' })).getByRole('link', { name: 'Presupuestos' }))
    expect(await screen.findByRole('heading', { name: 'Presupuestos' })).toBeInTheDocument()
  })

  it('el pasante no ve el artículo de cobros', async () => {
    await renderApp('/ayuda/guia/cobros', { role: 'doctor_intern' })
    expect(await screen.findByText('No encontramos este artículo')).toBeInTheDocument()
  })

  it('Inicio lleva a la guía desde «¿Tienes dudas?»', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    await user.click(await screen.findByRole('link', { name: 'Ver la guía' }))
    expect(await screen.findByRole('list', { name: 'Artículos de la guía' })).toBeInTheDocument()
  })
})
