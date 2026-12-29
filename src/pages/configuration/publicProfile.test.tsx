import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakeDb, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const PATH = '/configuracion/perfil-publico'
const preview = async () => {
  const frame = await screen.findByTitle<HTMLIFrameElement>('Vista previa de tu perfil')
  return new DOMParser().parseFromString(frame.srcdoc, 'text/html').body.textContent ?? ''
}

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
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_public_profile', { p_tenant: TENANT_ID, p_about: 'Cuidamos tu sonrisa', p_show_prices: false, p_show_whatsapp: true, p_doctors: [`m-${TENANT_ID}`], p_treatments: ['t-1'] })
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
    Object.assign(fakeDb, { public_profiles: [{ tenant_id: TENANT_ID, is_published: false, about: 'Hola', show_prices: true, show_whatsapp: true, doctors: [], treatments: ['t-1'] }] })
    await renderApp(PATH, { tenant: fakeTenant({ logo_path: `${TENANT_ID}/logo-0123456789ab.png`, whatsapp_e164: '+525500000001' }), branch: { address: 'Calle Ficticia 1' } })
    expect(await screen.findByLabelText('Presentación')).toHaveValue('Hola')
    expect(screen.queryByText('A tu perfil le falta')).not.toBeInTheDocument()
  })

  it('ya publicado, la gerencia lo sigue editando y tiene a la mano los datos de su clínica', async () => {
    Object.assign(fakeDb, { public_profiles: [{ tenant_id: TENANT_ID, is_published: true, about: 'Hola', show_prices: true, show_whatsapp: true, doctors: [], treatments: ['t-1'] }] })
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
    expect(screen.getByRole('link', { name: 'Abrir mi perfil' })).toHaveAttribute('href', 'https://dentro.mx/clinica-prueba')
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
    await waitFor(() => expect(router.state.location.pathname).toBe('/configuracion'))
    expect(await screen.findByRole('link', { name: /Mi perfil/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Perfil público/ })).not.toBeInTheDocument()
  })

  it('el aviso de un lead del perfil abre su ficha, que dice de dónde llegó', async () => {
    const at = new Date().toISOString()
    fakeDb.leads.push({ id: 'lead-1', tenant_id: TENANT_ID, full_name: 'Luis Ficticio', phone_e164: '+525500000002', email: null, interest: 'Limpieza dental · Le acomoda por la tarde', source: 'perfil', status: 'nuevo', lost_reason: null, assigned_to: null, notice_version: 'perfil', converted_patient_id: null, first_response_at: null, status_changed_at: at, created_by: null, created_at: at, updated_at: at })
    fakeDb.lead_activity.push({ id: 1, tenant_id: TENANT_ID, lead_id: 'lead-1', actor_id: null, kind: 'created', from_status: null, to_status: 'nuevo', body: null, created_at: at })
    fakeDb.notifications.push({ id: 'n-1', tenant_id: TENANT_ID, recipient: `m-${TENANT_ID}`, kind: 'lead_new', lead_id: 'lead-1', actor: null, task_id: null, quote_id: null, opened_at: null, created_at: at })
    const { router } = await renderApp('/notificaciones')
    const main = await screen.findByRole('main')
    await userEvent.click(await within(main).findByText('Luis Ficticio'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/leads/lead-1'))
    expect(await screen.findByText(/^Perfil público · /)).toBeInTheDocument()
  })
})
