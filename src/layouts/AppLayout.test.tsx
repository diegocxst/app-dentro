import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SECTIONS } from '@/app/navigation'
import { fakeTenant } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

describe('AppLayout', () => {
  it('muestra el menú lateral con la identidad de la clínica, las secciones con el submenú CRM, la guía y "Hecho con dentro"', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    expect(await within(menu).findByRole('img', { name: 'Logo de Clínica Prueba' })).toBeInTheDocument()
    expect(within(menu).getByText('Clínica Prueba')).toBeInTheDocument()
    // Debajo del logo: quién entra (nombre · rol de la clínica) y su correo.
    expect(within(menu).getByText('Dueña Prueba · Propietaria')).toBeInTheDocument()
    expect(within(menu).getByText('duena@example.test')).toBeInTheDocument()

    const links = within(within(menu).getAllByRole('list')[0]!).getAllByRole('link')
    // Diego, 2026-12-17: «CRM» agrupa Leads, Pacientes, Seguimientos y Cobros; Presupuestos queda aparte.
    expect(links.map((l) => l.textContent)).toEqual([
      'Inicio', 'Agenda', 'Leads', 'Pacientes', 'Seguimientos', 'Cobros', 'Presupuestos', 'Notificaciones', 'Anuncios', 'Tu equipo', 'Perfil público', 'Estadísticas', 'Crece tu clínica', 'Configuración',
    ])
    expect(links[0]).toHaveAttribute('aria-current', 'page')
    const crm = within(menu).getByRole('button', { name: 'CRM' })
    expect(crm).toHaveAttribute('aria-expanded', 'true')
    expect(within(within(menu).getByRole('list', { name: 'CRM' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Leads', 'Pacientes', 'Seguimientos', 'Cobros'])
    // Diego, 2026-12-29: «Mi perfil» agrupa el perfil público y sus estadísticas. Cada submenú se pliega aparte.
    expect(within(within(menu).getByRole('list', { name: 'Mi perfil' })).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([['Perfil público', '/mi-perfil'], ['Estadísticas', '/mi-perfil/estadisticas']])
    await user.click(crm)
    expect(within(menu).getByRole('button', { name: 'Mi perfil' })).toHaveAttribute('aria-expanded', 'true')
    expect(crm).toHaveAttribute('aria-expanded', 'false')
    expect(within(menu).queryByRole('link', { name: 'Pacientes' })).not.toBeInTheDocument()
    expect(localStorage.getItem('dentro.menu.crm')).toBe('closed')
    await user.click(crm)
    expect(within(menu).getByRole('link', { name: 'Pacientes' })).toBeInTheDocument()

    expect(within(menu).getByRole('link', { name: /Guía de inicio/ })).toHaveAttribute('href', '/guia')
    expect(within(menu).getByText('Hecho con')).toBeInTheDocument()
    expect(within(menu).getByRole('img', { name: 'dentro' })).toHaveAttribute('src', '/brand/dentro-horizontal-negativo.svg')
  })

  it('usa el brand_color validado para las iniciales', async () => {
    await renderApp('/', { tenant: fakeTenant({ display_name: 'Clínica Dental Sonríe', brand_color: '#FFEEDF' }) })
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    const logo = within(menu).getByRole('img', { name: 'Logo de Clínica Dental Sonríe' })
    expect(logo).toHaveTextContent('CS')
    expect(logo.style.backgroundColor).not.toBe('rgb(255, 238, 223)')
  })

  it('muestra la barra superior: búsqueda, sucursal, notificaciones y "+ Nuevo"', async () => {
    await renderApp('/')
    expect(screen.getAllByRole('searchbox', { name: 'Buscar' }).length).toBeGreaterThan(0)
    // Sucursales en escritorio y, en celular, junto a la campana.
    const pickers = await screen.findAllByRole('combobox', { name: 'Sucursal' })
    expect(pickers).toHaveLength(2)
    for (const p of pickers) expect(p).toHaveDisplayValue('Sucursal principal')
    // El del celular recorta su lista invisible: en Safari, un nombre largo movía la página a los lados (Diego, 2026-12-18).
    expect(pickers[1]!.parentElement).toHaveClass('w-14', 'overflow-hidden')
    expect(screen.getAllByRole('button', { name: 'Notificaciones' }).length).toBeGreaterThan(0)

    // Uno en la barra superior (escritorio) y el botón flotante (móvil); el CSS muestra solo uno.
    const nuevos = screen.getAllByRole('button', { name: 'Nuevo', expanded: false })
    expect(nuevos).toHaveLength(2)
    for (const b of nuevos) expect(b).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('la barra superior lleva el logotipo de dentro a Inicio y ya no el de la clínica; el buscador va antes de las sucursales', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp('/pacientes')
    const [desktopPicker] = await screen.findAllByRole('combobox', { name: 'Sucursal' })
    const bar = screen.getByRole('banner')
    expect(within(bar).queryByRole('img', { name: 'Logo de Clínica Prueba' })).not.toBeInTheDocument()
    expect(within(bar).queryByText('Clínica Prueba')).not.toBeInTheDocument()
    const logos = within(bar).getAllByRole('link', { name: 'dentro, ir a Inicio' })
    expect(logos).toHaveLength(2)
    const [search] = within(bar).getAllByRole('searchbox', { name: 'Buscar' })
    expect(logos[0]!.compareDocumentPosition(search!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(search!.compareDocumentPosition(desktopPicker!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(logos[0]!)
    expect(router.state.location.pathname).toBe('/')
  })

  it('en el menú solo se desliza la lista: la clínica y la ayuda quedan fijas', async () => {
    await renderApp('/')
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    const list = within(menu).getByTestId('menu-scroll')
    expect(within(list).getByRole('link', { name: 'Configuración' })).toBeInTheDocument()
    expect(within(list).queryByText('Clínica Prueba')).not.toBeInTheDocument()
    for (const name of [/Guía de inicio/, 'Ayuda y soporte']) {
      expect(within(menu).getByRole('link', { name })).toBeInTheDocument()
      expect(within(list).queryByRole('link', { name })).not.toBeInTheDocument()
    }
    expect(within(list).queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })

  it('abre y cierra el menú de "+ Nuevo"', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const [topbarNuevo] = screen.getAllByRole('button', { name: 'Nuevo' })
    await user.click(topbarNuevo!)
    const menu = screen.getByRole('menu', { name: 'Crear nuevo' })
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Cita', 'Paciente', 'Lead', 'Presupuesto', 'Doctor'])
    expect(within(menu).getByRole('menuitem', { name: 'Doctor' })).toHaveAttribute('href', '/doctores/nuevo')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('«Doctor» en «+ Nuevo» solo aparece para la gerencia', async () => {
    const user = userEvent.setup()
    await renderApp('/', { role: 'reception' })
    const [topbarNuevo] = screen.getAllByRole('button', { name: 'Nuevo' })
    await user.click(topbarNuevo!)
    expect(within(screen.getByRole('menu', { name: 'Crear nuevo' })).queryByRole('menuitem', { name: 'Doctor' })).not.toBeInTheDocument()
  })

  it('muestra la barra inferior móvil Inicio · Agenda · Pacientes · Leads', async () => {
    await renderApp('/')
    const tabs = screen.getByRole('navigation', { name: 'Navegación' })
    expect(within(tabs).getAllByRole('link').map((l) => l.textContent)).toEqual(['Inicio', 'Agenda', 'Pacientes', 'Leads'])
  })

  it('el botón ☰ abre el menú completo y se cierra al elegir, con Esc o con Cerrar', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp('/')
    const [openBtn] = screen.getAllByRole('button', { name: 'Abrir menú' })
    await user.click(openBtn!)
    const dialog = screen.getByRole('dialog', { name: 'Menú' })
    expect(openBtn).toHaveAttribute('aria-expanded', 'true')
    expect(within(dialog).getAllByRole('link').map((l) => l.textContent)).toContain('Cobros')
    expect(within(dialog).getByRole('button', { name: 'Cerrar menú' })).toHaveFocus()

    await user.click(within(dialog).getByRole('link', { name: 'Cobros' }))
    expect(router.state.location.pathname).toBe('/cobros')
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Abrir menú' })[0]!)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Abrir menú' })[0]!)
    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }))
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/cobros')
  })
})

describe('navegación', () => {
  it('cada sección tiene su página vacía con estado explicativo', async () => {
    // Inicio muestra la guía de primer uso (ver pages/home.test.tsx).
    // Las demás secciones (Configuración, Pacientes, Agenda, Leads, Presupuestos, Cobros, Doctores, Seguimientos) ya tienen contenido propio.
    for (const s of SECTIONS.filter((x) => !['inicio', 'configuracion', 'pacientes', 'agenda', 'leads', 'presupuestos', 'cobros', 'doctores', 'seguimientos', 'notificaciones', 'anuncios', 'perfil-publico', 'estadisticas'].includes(x.id))) {
      const { unmount } = await renderApp(s.path)
      expect(screen.getByRole('heading', { level: 1, name: s.label })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: s.empty.title })).toBeInTheDocument()
      unmount()
    }
  })

  it('navega entre rutas desde el menú lateral y la barra inferior', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp('/')
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })

    await user.click(within(menu).getByRole('link', { name: 'Presupuestos' }))
    expect(router.state.location.pathname).toBe('/presupuestos')
    expect(screen.getByRole('heading', { level: 1, name: 'Presupuestos' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Presupuestos' })).toHaveAttribute('aria-current', 'page')

    await user.click(within(menu).getByRole('link', { name: /Guía de inicio/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'Guía de inicio' })).toBeInTheDocument()

    const tabs = screen.getByRole('navigation', { name: 'Navegación' })
    await user.click(within(tabs).getByRole('link', { name: 'Pacientes' }))
    expect(router.state.location.pathname).toBe('/pacientes')

    await user.click(within(tabs).getByRole('link', { name: 'Inicio' }))
    expect(router.state.location.pathname).toBe('/')
  })

  it('muestra una página 404 dentro del layout', async () => {
    await renderApp('/no-existe')
    expect(screen.getByRole('heading', { level: 1, name: 'No encontramos esta página' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Menú principal' })).toBeInTheDocument()
  })
})
