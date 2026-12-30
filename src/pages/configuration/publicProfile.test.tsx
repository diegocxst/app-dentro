import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSocial, socialUrl, type SocialNetwork } from '@/lib/publicProfile'
import { fakeDb, fakeSupabase, fakeTenant, rpcOverrides, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const PATH = '/mi-perfil'
const profile = (over = {}) => ({ tenant_id: TENANT_ID, is_published: false, about: 'Hola', show_prices: true, show_whatsapp: true, doctors: [], treatments: ['t-1'], social: {}, header_branch_id: null, ...over })
const preview = async () => {
  const frame = await screen.findByTitle<HTMLIFrameElement>('Vista previa de tu perfil')
  return new DOMParser().parseFromString(frame.srcdoc, 'text/html').body.textContent ?? ''
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share')
  delete rpcOverrides.public_profile_stats
})

beforeEach(() => {
  fakeDb.treatments.push(
    { id: 't-1', tenant_id: TENANT_ID, category: 'preventiva', name: 'Limpieza dental', price_mxn: 800, duration_minutes: 45, is_active: true },
    { id: 't-2', tenant_id: TENANT_ID, category: 'estetica', name: 'Carillas', price_mxn: 5000, duration_minutes: null, is_active: true },
  )
})

describe('E6-A · Perfil público', () => {
  it('se elige qué mostrar, se ve antes de guardar y los precios se pueden ocultar', async () => {
    const user = userEvent.setup()
    await renderApp(PATH)
    expect(await screen.findByText('Apagado')).toBeInTheDocument()
    expect(await preview()).not.toContain('Limpieza dental')
    await user.type(screen.getByLabelText('Presentación'), 'Cuidamos tu sonrisa')
    await user.click(screen.getByRole('checkbox', { name: 'Dueña Prueba' }))
    await user.click(screen.getByRole('checkbox', { name: 'Limpieza dental · desde $800' }))
    await waitFor(async () => expect(await preview()).toContain('Limpieza dental'))
    expect(await preview()).toContain('Dueña Prueba')
    expect(await preview()).not.toContain('Carillas')
    expect(await preview()).toContain('desde $800')
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar precios como «desde $…»' }))
    await waitFor(async () => expect(await preview()).not.toContain('desde'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Listo. Guardamos tu perfil.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_public_profile', { p_tenant: TENANT_ID, p_about: 'Cuidamos tu sonrisa', p_show_prices: false, p_show_whatsapp: true, p_doctors: [`m-${TENANT_ID}`], p_treatments: ['t-1'], p_social: {}, p_header_branch: null })
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('la vista previa monta un marco nuevo en cada cambio: si se reutiliza, el navegador lo deja en blanco', async () => {
    const user = userEvent.setup()
    await renderApp(PATH)
    const before = await screen.findByTitle('Vista previa de tu perfil')
    await user.click(screen.getByRole('checkbox', { name: 'Limpieza dental · desde $800' }))
    await waitFor(async () => expect(await preview()).toContain('Limpieza dental'))
    expect(screen.getByTitle('Vista previa de tu perfil')).not.toBe(before)
  })

  it('dice qué le falta para salir completo y deja de decirlo al completarlo', async () => {
    const user = userEvent.setup()
    await renderApp(PATH)
    expect(await screen.findByText('A tu perfil le falta')).toBeInTheDocument()
    for (const text of [/^Tu logo/, /^La presentación/, /^Los tratamientos/, /^La dirección/, /^El WhatsApp/]) expect(screen.getByText(text, { selector: 'li' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Elegir todos' }))
    await user.type(screen.getByLabelText('Presentación'), 'Hola')
    expect(screen.queryByText(/^Los tratamientos/, { selector: 'li' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^La presentación/, { selector: 'li' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Subirlo' })).toHaveAttribute('href', '/configuracion/identidad')
  })

  it('completo, no pide nada', async () => {
    Object.assign(fakeDb, { public_profiles: [profile({ social: { instagram: 'https://www.instagram.com/ficticia' } })] })
    await renderApp(PATH, { tenant: fakeTenant({ logo_path: `${TENANT_ID}/logo-0123456789ab.png`, whatsapp_e164: '+525500000001' }), branch: { address: 'Calle Ficticia 1' } })
    expect(await screen.findByLabelText('Presentación')).toHaveValue('Hola')
    expect(screen.queryByText('A tu perfil le falta')).not.toBeInTheDocument()
  })

  it('ya publicado, la gerencia lo sigue editando y tiene a la mano los datos de su clínica', async () => {
    Object.assign(fakeDb, { public_profiles: [profile({ is_published: true })] })
    const user = userEvent.setup()
    await renderApp(PATH)
    const about = await screen.findByLabelText('Presentación')
    expect(screen.getByRole('link', { name: 'Editar identidad' })).toHaveAttribute('href', '/configuracion/identidad')
    expect(screen.getByRole('link', { name: 'Editar sucursales' })).toHaveAttribute('href', '/configuracion/sucursales')
    expect(screen.getByRole('link', { name: 'Editar tratamientos' })).toHaveAttribute('href', '/configuracion/tratamientos')
    await user.clear(about)
    await user.type(about, 'Texto nuevo')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Listo. Guardamos tu perfil.')).toBeInTheDocument()
    expect(screen.getByText('Publicado')).toBeInTheDocument()
    expect(screen.getByLabelText('Presentación')).toHaveValue('Texto nuevo')
  })

  it('publicar guarda antes lo pendiente; publicado muestra el enlace y ya no deja cambiar la dirección', async () => {
    const user = userEvent.setup()
    await renderApp(PATH)
    await user.click(await screen.findByRole('button', { name: 'Elegir todos' }))
    await user.click(screen.getByRole('switch', { name: 'Mostrar mi perfil' }))
    expect(await screen.findByText('Publicado')).toBeInTheDocument()
    expect(fakeDb.public_profiles[0]).toMatchObject({ is_published: true, treatments: ['t-1', 't-2'] })
    expect(screen.getByRole('link', { name: 'Ver como cliente' })).toHaveAttribute('href', 'https://dentro.mx/clinica-prueba#equipo')
    expect(screen.queryByRole('button', { name: 'Cambiar dirección' })).not.toBeInTheDocument()
  })

  it('cambia la dirección con el perfil apagado y avisa si está ocupada o reservada', async () => {
    fakeDb.tenants.push(fakeTenant({ id: 'otra', slug: 'ocupada' }))
    const user = userEvent.setup()
    await renderApp(PATH)
    await user.click(await screen.findByRole('button', { name: 'Cambiar dirección' }))
    const input = screen.getByLabelText('Dirección de tu perfil')
    const save = async (slug: string) => {
      await user.clear(input)
      await user.type(input, slug)
      await user.click(screen.getByRole('button', { name: 'Guardar dirección' }))
    }
    await save('brand')
    expect(await screen.findByText(/está reservada/)).toBeInTheDocument()
    await save('ocupada')
    expect(await screen.findByText(/ya la usa otra clínica/)).toBeInTheDocument()
    await save('sonrisas-puebla')
    expect(await screen.findByText('dentro.mx/sonrisas-puebla')).toBeInTheDocument()
  })

  it('en solo lectura se ve, pero no se cambia', async () => {
    await renderApp(PATH, { tenant: fakeTenant({ trial_ends_at: '2020-01-01T00:00:00Z' }) })
    expect(await screen.findByRole('switch', { name: 'Mostrar mi perfil' })).toBeDisabled()
    expect(screen.getByLabelText('Presentación')).toBeDisabled()
  })

  it.each(['reception', 'doctor'])('no es para %s', async (role) => {
    const { router } = await renderApp(PATH, { role })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.queryByRole('link', { name: 'Perfil público' })).not.toBeInTheDocument()
    await router.navigate('/mi-perfil/estadisticas')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('el enlace anterior lleva a la pantalla nueva y Configuración ya no lo repite', async () => {
    const { router } = await renderApp('/configuracion/perfil-publico')
    await waitFor(() => expect(router.state.location.pathname).toBe('/mi-perfil'))
    await router.navigate('/configuracion')
    await screen.findByRole('heading', { level: 1, name: 'Configuración' })
    const main = screen.getByRole('main')
    expect((await within(main).findAllByRole('link'))[0]).toHaveTextContent('Mis datos')
    expect(within(main).queryByRole('link', { name: /Perfil público/ })).not.toBeInTheDocument()
  })

  it('las redes aceptan el usuario, se ven en la vista previa y no se guardan mal escritas', async () => {
    const user = userEvent.setup()
    await renderApp(PATH)
    await user.type(await screen.findByLabelText('Instagram'), '@ficticia')
    await user.type(screen.getByLabelText('Facebook'), 'https://otro.test/ficticia')
    expect(screen.getByText('Escribe un enlace de Facebook o tu usuario.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Revisa el enlace de Facebook.')).toBeInTheDocument()
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('save_public_profile', expect.anything())
    await user.clear(screen.getByLabelText('Facebook'))
    await waitFor(() => expect(screen.getByTitle<HTMLIFrameElement>('Vista previa de tu perfil').srcdoc).toContain('https://www.instagram.com/ficticia'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Listo. Guardamos tu perfil.')).toBeInTheDocument()
    expect(fakeDb.public_profiles[0]).toMatchObject({ social: { instagram: 'https://www.instagram.com/ficticia' } })
    expect(screen.getByLabelText('Instagram')).toHaveValue('https://www.instagram.com/ficticia')
  })

  it('con varias sucursales, la gerencia elige qué dirección va debajo del nombre', async () => {
    const user = userEvent.setup()
    const rows = fakeDb.branches
    await renderApp(PATH, { branch: { address: 'Calle Ficticia 1' } })
    await screen.findByLabelText('Presentación')
    expect(screen.queryByLabelText('Dirección debajo del nombre')).not.toBeInTheDocument()
    rows.push({ ...rows[0]!, id: 'b-norte', name: 'Zona Norte', address: 'Calle Ficticia 2' })
    await user.click(screen.getByRole('link', { name: 'Estadísticas' }))
    await user.click(await screen.findByRole('link', { name: 'Perfil público' }))
    await user.selectOptions(await screen.findByLabelText('Dirección debajo del nombre'), 'b-norte')
    await waitFor(() => {
      const doc = new DOMParser().parseFromString(screen.getByTitle<HTMLIFrameElement>('Vista previa de tu perfil').srcdoc, 'text/html')
      expect(doc.querySelector('h1')!.nextElementSibling!.textContent).toContain('Calle Ficticia 2')
    })
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Listo. Guardamos tu perfil.')).toBeInTheDocument()
    expect(fakeDb.public_profiles[0]).toMatchObject({ header_branch_id: 'b-norte' })
  })

  it('apagarlo no borra ni guarda lo que está a medias', async () => {
    Object.assign(fakeDb, { public_profiles: [profile({ is_published: true })] })
    const user = userEvent.setup()
    await renderApp(PATH)
    await user.type(await screen.findByLabelText('Presentación'), ' a todos')
    await user.click(screen.getByRole('switch', { name: 'Mostrar mi perfil' }))
    expect(await screen.findByText('Apagado')).toBeInTheDocument()
    expect(screen.getByLabelText('Presentación')).toHaveValue('Hola a todos')
    expect(fakeDb.public_profiles[0]).toMatchObject({ about: 'Hola', is_published: false })
  })

  it('desde el perfil se entra a las estadísticas, también con el perfil apagado', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp(PATH)
    expect(await screen.findByText('Apagado')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Ver estadísticas' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/mi-perfil/estadisticas'))
    await user.click(await screen.findByRole('link', { name: 'Regresar al perfil público' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/mi-perfil'))
    // Desde el menú no aparece.
    await user.click(screen.getByRole('link', { name: 'Estadísticas' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Estadísticas' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Regresar al perfil público' })).not.toBeInTheDocument()
  })

  it('compartir: copia el enlace, o abre el menú del celular', async () => {
    Object.assign(fakeDb, { public_profiles: [profile({ is_published: true })] })
    const user = userEvent.setup()
    await renderApp(PATH)
    await user.click(await screen.findByRole('button', { name: 'Compartir' }))
    expect(await screen.findByText('Enlace copiado.')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe('https://dentro.mx/clinica-prueba')
    expect(decodeURIComponent(screen.getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href')!)).toContain('https://dentro.mx/clinica-prueba?de=whatsapp')
    const share = vi.fn(async () => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    await user.click(screen.getByRole('button', { name: 'Compartir' }))
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://dentro.mx/clinica-prueba' }))
  })

  it('el aviso de un lead del perfil abre su ficha, que dice de dónde llegó', async () => {
    const at = new Date().toISOString()
    fakeDb.leads.push({ id: 'lead-1', tenant_id: TENANT_ID, full_name: 'Luis Ficticio', phone_e164: '+525500000002', email: null, interest: 'Limpieza dental · Le acomoda por la tarde', source: 'perfil', status: 'nuevo', lost_reason: null, assigned_to: null, notice_version: 'perfil', converted_patient_id: null, first_response_at: null, status_changed_at: at, created_by: null, created_at: at, updated_at: at })
    fakeDb.lead_activity.push({ id: 1, tenant_id: TENANT_ID, lead_id: 'lead-1', actor_id: null, kind: 'created', from_status: null, to_status: 'nuevo', body: null, created_at: at }, { id: 2, tenant_id: TENANT_ID, lead_id: 'lead-1', actor_id: null, kind: 'note', from_status: null, to_status: null, body: 'Volvió a dejar sus datos en tu perfil público. Le acomoda por la mañana', created_at: at })
    fakeDb.notifications.push({ id: 'n-1', tenant_id: TENANT_ID, recipient: `m-${TENANT_ID}`, kind: 'lead_new', lead_id: 'lead-1', actor: null, task_id: null, quote_id: null, opened_at: null, created_at: at })
    const { router } = await renderApp('/notificaciones')
    const main = await screen.findByRole('main')
    await userEvent.click(await within(main).findByText('Luis Ficticio'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/leads/lead-1'))
    expect(await screen.findAllByText(/^Perfil público · /)).toHaveLength(2)
    expect(screen.getByText(/^Volvió a dejar sus datos/)).toBeInTheDocument()
  })
})

describe('E6-A2 · enlaces de redes', () => {
  it.each<[SocialNetwork, string, string | null]>([
    ['instagram', '@ficticia', 'https://www.instagram.com/ficticia'],
    ['instagram', ' instagram.com/ficticia?igsh=abc ', 'https://instagram.com/ficticia'],
    ['instagram', 'http://www.instagram.com/ficticia', 'https://www.instagram.com/ficticia'],
    ['instagram', 'https://facebook.com/ficticia', null],
    ['instagram', 'https://instagram.com.otro.test/a', null],
    ['instagram', 'instagram.com', null],
    ['facebook', 'https://www.facebook.com/profile.php?id=123', 'https://www.facebook.com/profile.php?id=123'],
    ['tiktok', '@fic.ticia', 'https://www.tiktok.com/@fic.ticia'],
    ['youtube', 'https://youtu.be/abc', 'https://youtu.be/abc'],
    ['x', 'https://twitter.com/ficticia', 'https://twitter.com/ficticia'],
    ['sitio', 'ficticia.test', 'https://ficticia.test/'],
    ['sitio', 'ficticia', null],
    ['sitio', 'javascript:alert(1)', null],
    ['sitio', 'https://a@ficticia.test', null],
  ])('%s: «%s»', (network, text, url) => expect(socialUrl(network, text)).toBe(url))
  it('separa lo que se guarda de lo que hay que corregir', () => {
    expect(readSocial({ instagram: '@a', facebook: ' ', sitio: 'mal' })).toEqual({ links: { instagram: 'https://www.instagram.com/a' }, wrong: ['sitio'] })
  })
})

describe('E6-A2 · Estadísticas', () => {
  const totals = { visits: 12, visitors: 9, whatsapp: 4, map: 1, social: 3, share: 2, leads: 2 }
  const days = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-${23 + i}`, visits: i, contact: i === 6 ? 1 : 0 }))
  const stats = (over = {}) => ({ from: '2026-12-23', to: '2026-12-29', since: '2026-12-01', current: totals, previous: { ...totals, visits: 10, leads: 2, whatsapp: 5 }, days, sources: { whatsapp: 8, directo: 4 }, networks: { instagram: 2, tiktok: 1 }, ...over })
  const answer = (data: unknown) => {
    rpcOverrides.public_profile_stats = () => Promise.resolve({ data, error: null })
  }

  it('sin visitas explica qué hacer', async () => {
    await renderApp('/mi-perfil/estadisticas')
    expect(await screen.findByText(/Aún no hay visitas/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Publica y comparte tu perfil' })).toHaveAttribute('href', '/mi-perfil')
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('public_profile_stats', { p_tenant: TENANT_ID, p_days: 30 })
  })

  it('totales, comparación, gráfica con lectura por día, tabla y origen', async () => {
    answer(stats())
    const user = userEvent.setup()
    await renderApp('/mi-perfil/estadisticas')
    await user.click(await screen.findByRole('button', { name: '7 días' }))
    const main = screen.getByRole('main')
    const tile = async (label: string) => (await within(main).findByText(label)).closest('li')!
    expect(await tile('Visitantes distintos')).toHaveTextContent('9')
    expect(within(main).getByText('2 más que en los 7 días anteriores')).toBeInTheDocument()
    expect(await tile('Clics a WhatsApp')).toHaveTextContent('1 menos que en los 7 días anteriores')
    expect(await tile('Solicitudes')).toHaveTextContent('Igual que en los 7 días anteriores')
    expect(await tile('Clics en redes')).toHaveTextContent('Instagram 2 · TikTok 1')
    expect(within(main).getByText('21 visitas en el periodo')).toBeInTheDocument()
    within(main).getByRole('group', { name: /Gráfica por día/ }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(within(main).getByText(/29 de diciembre: 6 visitas/)).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(within(main).getByText(/28 de diciembre: 5 visitas/)).toBeInTheDocument()
    await user.click(within(main).getByRole('button', { name: 'Contacto' }))
    await user.click(within(main).getByRole('button', { name: 'Ver como tabla' }))
    expect(within(main).getAllByRole('row')).toHaveLength(8)
    const origin = within(main).getByRole('region', { name: 'De dónde llegan' })
    expect(within(origin).getByText('WhatsApp').closest('li')).toHaveTextContent('WhatsApp8')
    expect(within(origin).getByText('Google').closest('li')).toHaveTextContent('Google0')
  })

  it('no compara con un periodo que no se medía y avisa si algo falla', async () => {
    answer(stats({ previous: null }))
    const user = userEvent.setup()
    await renderApp('/mi-perfil/estadisticas')
    expect(await screen.findByText(/^Medimos desde el/)).toBeInTheDocument()
    expect(screen.queryByText(/anteriores$/)).not.toBeInTheDocument()
    rpcOverrides.public_profile_stats = () => Promise.resolve({ data: null, error: { code: 'XX000', message: 'x' } })
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText(/No pudimos cargar tus estadísticas/)).toBeInTheDocument()
  })
})
