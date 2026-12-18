import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeDb, fakePlatform, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const DAY = 86_400_000
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString()
const rpcCalls = (fn: string) => fakeSupabase.rpc.mock.calls.filter(([f]) => f === fn)

function seedOtherClinic() {
  fakeDb.tenants.push(fakeTenant({ id: 'tenant-otro', display_name: 'Consultorio Ficticio Norte', slug: 'consultorio-norte', kind: 'independent', trial_ends_at: inDays(-2) }))
  fakeDb.memberships.push({ id: 'm-otro', tenant_id: 'tenant-otro', user_id: 'u-otro', role: 'owner', status: 'active', attends: true, display_name: '' })
}

describe('M15-A · panel de la plataforma', () => {
  it('solo el superadmin entra; los demás regresan a su clínica', async () => {
    const { router } = await renderApp('/plataforma')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.queryByRole('link', { name: 'dentro - Admin' })).not.toBeInTheDocument()
    expect(rpcCalls('platform_overview')).toHaveLength(0)
  })

  it('muestra el uso de Supabase con aviso al 80 %, las clínicas y su plan', async () => {
    fakePlatform.admin = true
    seedOtherClinic()
    await renderApp('/plataforma')
    expect(await screen.findByRole('heading', { name: 'Clínicas de dentro' })).toBeInTheDocument()
    const docs = await screen.findByRole('region', { name: 'Documentos' })
    expect(within(docs).getByText(/850 MB/)).toBeInTheDocument()
    expect(within(docs).getByText(/Pasó del 80 %/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Base de datos' })).queryByText(/Pasó del 80 %/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'hPanel de Hostinger' })).toHaveAttribute('href', 'https://hpanel.hostinger.com/')

    const norte = await screen.findByRole('article', { name: 'Consultorio Ficticio Norte' })
    expect(within(norte).getByText('Consultorio')).toBeInTheDocument()
    expect(within(norte).getByText('Prueba vencida')).toBeInTheDocument()
    expect(within(norte).getByText('1 de 2')).toBeInTheDocument() // doctores
    const mine = screen.getByRole('article', { name: 'Clínica Prueba' })
    expect(within(mine).getByText('Activa')).toBeInTheDocument()
    expect(within(mine).getByText('1 de 5')).toBeInTheDocument()
  })

  it('muestra quién recomendó a la clínica, solo si lo escribió', async () => {
    fakePlatform.admin = true
    seedOtherClinic()
    fakePlatform.referrals['tenant-otro'] = 'Dra. Ficticia'
    await renderApp('/plataforma')
    expect(within(await screen.findByRole('article', { name: 'Consultorio Ficticio Norte' })).getByText(/Recomendó: Dra\. Ficticia/)).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Clínica Prueba' })).queryByText(/Recomendó/)).not.toBeInTheDocument()
  })

  it('busca y filtra en el servidor', async () => {
    fakePlatform.admin = true
    seedOtherClinic()
    await renderApp('/plataforma')
    await screen.findByRole('article', { name: 'Consultorio Ficticio Norte' })
    await userEvent.selectOptions(screen.getByLabelText('Mostrar'), 'expired')
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Clínica Prueba' })).not.toBeInTheDocument())
    expect(rpcCalls('platform_tenants').at(-1)?.[1]).toMatchObject({ p_filter: 'expired', p_offset: 0 })
    await userEvent.selectOptions(screen.getByLabelText('Mostrar'), 'all')
    await userEvent.type(screen.getByLabelText('Buscar clínica'), 'norte')
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() => expect(rpcCalls('platform_tenants').at(-1)?.[1]).toMatchObject({ p_search: 'norte' }))
    expect(await screen.findByText('1 clínica')).toBeInTheDocument()
  })

  it('activa una prueba vencida con motivo y no deja bajar de plan si se pasa', async () => {
    fakePlatform.admin = true
    seedOtherClinic()
    fakeDb.memberships.push({ id: 'm-otro-doc', tenant_id: 'tenant-otro', user_id: null, role: 'doctor', status: 'active', attends: false, display_name: 'Dr. Ficticio' })
    await renderApp('/plataforma')
    const norte = await screen.findByRole('article', { name: 'Consultorio Ficticio Norte' })
    await userEvent.click(within(norte).getByRole('button', { name: 'Administrar' }))

    expect(within(norte).getByText('La clínica ve el aviso desde 7 días antes.')).toBeInTheDocument()
    await userEvent.click(within(norte).getByRole('button', { name: 'Activar (pagó)' }))
    expect(within(norte).getByText('Escribe el motivo (al menos 5 letras).')).toBeInTheDocument()
    expect(rpcCalls('platform_set_trial')).toHaveLength(0)

    await userEvent.type(within(norte).getByLabelText('Motivo'), 'Pagó el plan anual')
    await userEvent.click(within(norte).getByRole('button', { name: 'Activar (pagó)' }))
    expect(await within(norte).findByText('Listo: la clínica quedó activa.')).toBeInTheDocument()
    expect(rpcCalls('platform_set_trial')[0]?.[1]).toEqual({ p_tenant: 'tenant-otro', p_ends_at: null, p_reason: 'Pagó el plan anual' })
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Consultorio Ficticio Norte' })).getByText('Activa')).toBeInTheDocument())

    // Consultorio con 3 doctores extra: el precio de referencia es $696.
    const card = screen.getByRole('article', { name: 'Consultorio Ficticio Norte' })
    if (!within(card).queryByLabelText('Motivo')) await userEvent.click(within(card).getByRole('button', { name: 'Administrar' }))
    const extra = within(card).getByLabelText('Doctores extra')
    await userEvent.clear(extra)
    await userEvent.type(extra, '4')
    expect(within(card).getByText('El plan Consultorio admite hasta 3 doctores extra.')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Guardar plan' })).toBeDisabled()
    await userEvent.clear(extra)
    await userEvent.type(extra, '3')
    expect(within(card).getByText(/\$696/)).toBeInTheDocument()
  })

  it('el superadmin ve «dentro - Admin» en el menú y el panel conserva el menú', async () => {
    fakePlatform.admin = true
    const { router } = await renderApp('/', { tenant: fakeTenant() })
    const group = (await screen.findAllByRole('group', { name: 'Administración de dentro' }))[0]!
    // M15-B1: dentro - Admin va hasta arriba, luego el separador y el menú de la clínica.
    expect(group).toHaveClass('border-b')
    const inicio = within(screen.getByRole('navigation', { name: 'Menú principal' })).getByRole('link', { name: 'Inicio' })
    expect(group.compareDocumentPosition(inicio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const link = within(group).getByRole('link', { name: /^dentro - Admin/ })
    expect(link).toHaveAttribute('href', '/plataforma')
    await router.navigate('/plataforma')
    expect(await screen.findByRole('heading', { name: 'Clínicas de dentro' })).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    expect(within(menu).getByRole('link', { name: 'Agenda' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: /^dentro - Admin/ })).toHaveClass('bg-night-active')
  })

  it('sin clínica propia, el panel se abre en su pantalla', async () => {
    fakePlatform.admin = true
    seedOtherClinic()
    await renderApp('/plataforma', { tenant: null })
    expect(await screen.findByRole('heading', { name: 'Clínicas de dentro' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Menú principal' })).not.toBeInTheDocument()
  })
})

describe('M15-A · prueba de 30 días en la clínica', () => {
  it('la dueña ve los días que le quedan desde 7 días antes', async () => {
    await renderApp('/', { tenant: fakeTenant({ trial_ends_at: inDays(4.5) }) })
    expect(await screen.findByText('Te quedan 5 días de prueba.')).toBeInTheDocument()
  })

  it('con 20 días por delante, Inicio dice cuántos quedan (sin aviso en las demás pantallas)', async () => {
    const { router } = await renderApp('/', { tenant: fakeTenant({ trial_ends_at: inDays(19.5) }) })
    expect(await screen.findByText(/Te quedan 20 días de prueba\. Termina el/)).toBeInTheDocument()
    expect(screen.getByText('Prueba gratis')).toBeInTheDocument()
    await router.navigate('/agenda')
    await screen.findByRole('heading', { name: 'Agenda' })
    expect(screen.queryByText(/días de prueba/)).not.toBeInTheDocument()
  })

  it('recepción no ve los días de prueba', async () => {
    await renderApp('/', { tenant: fakeTenant({ trial_ends_at: inDays(4.5) }), role: 'reception' })
    await screen.findByRole('main')
    expect(screen.queryByText(/días de prueba/)).not.toBeInTheDocument()
  })

  it('al vencer avisa que la clínica está en solo lectura', async () => {
    await renderApp('/', { tenant: fakeTenant({ trial_ends_at: inDays(-1) }), role: 'reception' })
    expect(await screen.findByText('Tu prueba de 30 días terminó')).toBeInTheDocument()
    expect(screen.queryByText(/Te quedan/)).not.toBeInTheDocument()
  })
})

describe('M15-A · límites del plan', () => {
  it('el sexto doctor muestra el texto de la base y cómo pedir más', async () => {
    for (let i = 0; i < 4; i++) {
      fakeDb.memberships.push({ id: `m-d${i}`, tenant_id: TENANT_ID, user_id: null, role: 'doctor', status: 'active', attends: false, display_name: `Doctor ${i}` })
    }
    await renderApp('/doctores/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Dra. Ficticia Seis')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar doctor' }))
    expect(await screen.findByText('Ya tienes tus 5 doctores. Agrega otro por $99 al mes. Escríbenos y lo activamos.')).toBeInTheDocument()
    expect(fakeDb.memberships.filter((m) => m.tenant_id === TENANT_ID)).toHaveLength(5)
  })

  it('la Clínica incluye 1 sucursal', async () => {
    await renderApp('/configuracion/sucursales')
    await userEvent.click(await screen.findByRole('button', { name: '+ Agregar otra sucursal' }))
    await userEvent.type(screen.getByLabelText('Nombre de la nueva sucursal'), 'Sucursal Norte')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar sucursal' }))
    expect(await screen.findByText('Tu plan incluye 1 sucursal. Agrega otra por $199 al mes. Escríbenos y lo activamos.')).toBeInTheDocument()
  })

  it('la dueña elige si atiende pacientes y ve cuántos doctores usa', async () => {
    await renderApp('/configuracion/perfil')
    const card = await screen.findByRole('region', { name: 'Atiendo pacientes' })
    expect(await within(card).findByText(/Tu plan usa 1 de 5 doctores/)).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'No atiendo pacientes' }))
    expect(await within(card).findByText('Listo. Ya no cuentas como doctor de tu plan.')).toBeInTheDocument()
    expect(rpcCalls('set_member_attends')[0]?.[1]).toEqual({ p_membership: `m-${TENANT_ID}`, p_attends: false })
    expect(await within(card).findByRole('button', { name: 'Sí atiendo pacientes' })).toBeInTheDocument()
  })

  it('un doctor no ve «Atiendo pacientes»', async () => {
    await renderApp('/configuracion/perfil', { role: 'doctor' })
    await screen.findByRole('heading', { name: 'Mi perfil' })
    expect(screen.queryByRole('region', { name: 'Atiendo pacientes' })).not.toBeInTheDocument()
  })
})
