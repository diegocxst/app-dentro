import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { GUIDE_TASKS } from '@/lib/onboarding'
import { fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const allDone = { tasks: Object.fromEntries(GUIDE_TASKS.map((t) => [t.id, true])) }

describe('Inicio de primer uso (E2-A)', () => {
  it('las tareas de la guía son las mismas que acepta la base', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261116000100_onboarding_tasks.sql'), 'utf8')
    const ids = [...(/p_task in \(([^)]*)\)/.exec(sql)?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
    expect(ids).toEqual(GUIDE_TASKS.map((t) => t.id))
  })

  it('muestra la guía con la identidad ya hecha y el tablero en cero', async () => {
    await renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu negocio, por dentro' })).toBeInTheDocument()
    expect(screen.getByText(/Terminemos de armar tu clínica/)).toBeInTheDocument()
    const guide = screen.getByRole('region', { name: 'Guía de inicio' })
    expect(within(guide).getByText(/1 de 7 listos/)).toBeInTheDocument()
    expect(within(guide).getByRole('progressbar', { name: 'Avance de la guía' })).toHaveAttribute('aria-valuenow', '14')
    expect(within(guide).getByRole('button', { name: 'Marcar como pendiente: Identidad de tu clínica' })).toHaveAttribute('aria-pressed', 'true')
    // La primera tarea pendiente lleva el botón principal.
    expect(within(guide).getByRole('link', { name: 'Agregar unidades dentales' })).toHaveAttribute('href', '/bienvenida/sucursales?guia=1')
    expect(within(guide).getByRole('link', { name: 'Invitar' })).toHaveAttribute('href', '/bienvenida/equipo?guia=1')
    // E5: el tablero con datos reales (sin datos todavía, en cero).
    const board = screen.getByRole('region', { name: 'Cómo va tu clínica' })
    expect(await within(board).findByText('Todo al día: no tienes presupuestos sin seguimiento.')).toBeInTheDocument()
  })

  it('«Terminemos de armar tu clínica» lleva al siguiente paso pendiente y avanza con la guía', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp('/', { tenant: fakeTenant({ onboarding_state: { tasks: { identity: true, branches: true } } }), userMeta: { tour_seen_at: '2026-12-01T00:00:00Z' } })
    expect(await screen.findByRole('link', { name: 'Terminemos de armar tu clínica. Sigue: Invita a tu equipo' })).toHaveAttribute('href', '/bienvenida/equipo?guia=1')
    await user.click(screen.getByRole('button', { name: 'Marcar como listo: Invita a tu equipo' }))
    const link = await screen.findByRole('link', { name: 'Terminemos de armar tu clínica. Sigue: Tratamientos y precios' })
    await user.click(link)
    expect(router.state.location.pathname + router.state.location.search).toBe('/bienvenida/tratamientos?guia=1')
  })

  it('marca una tarea, guarda por RPC y actualiza el contador del menú', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const guide = await screen.findByRole('region', { name: 'Guía de inicio' })
    await user.click(within(guide).getByRole('button', { name: 'Marcar como listo: Invita a tu equipo' }))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_onboarding_task', { p_tenant: TENANT_ID, p_task: 'team', p_done: true })
    expect(await within(guide).findByText(/2 de 7 listos/)).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    expect(await within(menu).findByLabelText('2 de 7 listos')).toHaveTextContent('2/7')
  })

  it('un doctor no ve la guía: ve su día y su resumen', async () => {
    await renderApp('/', { role: 'doctor' })
    expect(await screen.findByRole('region', { name: 'Mi resumen' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Guía de inicio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Recorrido de bienvenida' })).not.toBeInTheDocument()
  })

  it('recepción no ve la guía aunque no esté completa', async () => {
    await renderApp('/', { role: 'reception' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu negocio, por dentro' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Guía de inicio' })).not.toBeInTheDocument()
  })

  it('con la guía completa, Inicio vuelve al tablero', async () => {
    await renderApp('/', { tenant: fakeTenant({ onboarding_state: allDone }) })
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu negocio, por dentro' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Guía de inicio' })).not.toBeInTheDocument()
  })

  it('/guia muestra la misma guía', async () => {
    await renderApp('/guia')
    expect(await screen.findByRole('region', { name: 'Guía de inicio' })).toBeInTheDocument()
  })
})

describe('recorrido de bienvenida', () => {
  it('aparece la primera vez, avanza 4 pasos y se recuerda', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const tour = await screen.findByRole('dialog', { name: 'Recorrido de bienvenida' })
    expect(within(tour).getByText('1 de 4')).toBeInTheDocument()
    expect(within(tour).getByText('Aquí creas todo')).toBeInTheDocument()
    for (let i = 0; i < 3; i++) await user.click(within(tour).getByRole('button', { name: 'Siguiente' }))
    expect(within(tour).getByText('Tu guía te acompaña')).toBeInTheDocument()
    await user.click(within(tour).getByRole('button', { name: 'Empezar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fakeSupabase.auth.updateUser).toHaveBeenCalledWith({ data: { tour_seen_at: expect.any(String) } })
  })

  it('cada paso apunta a una parte real de la app y se puede regresar', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const tour = await screen.findByRole('dialog', { name: 'Recorrido de bienvenida' })
    // Cada paso tiene a qué señalar en la pantalla.
    for (const token of ['nuevo', 'menu', 'buscar', 'guia']) expect(document.querySelectorAll(`[data-tour~="${token}"]`).length).toBeGreaterThan(0)
    expect(within(tour).queryByRole('button', { name: 'Atrás' })).not.toBeInTheDocument()
    await user.click(within(tour).getByRole('button', { name: 'Siguiente' }))
    expect(within(tour).getByText('Tu menú')).toBeInTheDocument()
    await user.click(within(tour).getByRole('button', { name: 'Atrás' }))
    expect(within(tour).getByText('Aquí creas todo')).toBeInTheDocument()
  })

  it('se puede saltar con el botón o con Escape, y repetir', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Saltar recorrido' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Repetir el recorrido' }))
    expect(screen.getByRole('dialog', { name: 'Recorrido de bienvenida' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('si ya lo vio, no vuelve a aparecer solo', async () => {
    await renderApp('/', { userMeta: { tour_seen_at: '2026-11-16T00:00:00Z' } })
    await screen.findByRole('region', { name: 'Guía de inicio' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
