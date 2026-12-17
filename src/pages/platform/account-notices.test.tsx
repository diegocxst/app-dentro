import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { markFreshLogin } from '@/auth/platformLanding'
import { emitAuth, fakeDb, fakePlatform, fakeSession, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const DAY = 86_400_000
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString()

function seedOtherClinic(trialDays: number) {
  fakeDb.tenants.push(fakeTenant({ id: 'tenant-otro', display_name: 'Consultorio Ficticio Norte', slug: 'consultorio-norte', kind: 'independent', trial_ends_at: inDays(trialDays) }))
  fakeDb.memberships.push({ id: 'm-otro', tenant_id: 'tenant-otro', user_id: 'u-otro', role: 'owner', status: 'active', attends: true, display_name: '' })
}

beforeEach(() => sessionStorage.clear())

describe('M15-B1 · entrar a dentro - Admin', () => {
  it('al iniciar sesión, el superadmin entra a dentro - Admin', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    fakeSupabase.auth.signInWithPassword.mockImplementation(async () => {
      emitAuth('SIGNED_IN', fakeSession())
      return { data: {}, error: null }
    })
    const { router } = await renderApp('/ingresar', { signedIn: false })
    await user.type(await screen.findByLabelText('Correo electrónico'), 'super@example.test')
    await user.type(screen.getByLabelText('Contraseña'), 'secreta123')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Clínicas de dentro' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/plataforma')
    // Solo al entrar: después, Inicio es el de su clínica.
    await router.navigate('/')
    expect(await screen.findByRole('heading', { level: 1, name: /Hola|Inicio|Buen|Tu negocio/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
  })

  it('una cuenta de clínica entra a Inicio como siempre', async () => {
    markFreshLogin()
    const { router } = await renderApp('/')
    await screen.findByRole('main')
    expect(router.state.location.pathname).toBe('/')
    expect(sessionStorage.length).toBe(0)
  })

  it('el superadmin sin clínica propia va a dentro - Admin en lugar del alta', async () => {
    fakePlatform.admin = true
    const { router } = await renderApp('/', { tenant: null })
    expect(await screen.findByRole('heading', { name: 'Clínicas de dentro' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/plataforma')
  })
})

describe('M15-B1 · dos campanas sin mezclar', () => {
  it('en dentro - Admin cambian los colores y la campana es la de la plataforma', async () => {
    fakePlatform.admin = true
    seedOtherClinic(2)
    const { router } = await renderApp('/plataforma')
    await screen.findByRole('heading', { name: 'Clínicas de dentro' })
    expect(document.querySelector('[data-zone="admin"]')).toHaveClass('zone-admin')
    expect(screen.queryAllByRole('button', { name: /^Notificaciones/ })).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Nuevo/ })).not.toBeInTheDocument()
    const [bell] = await screen.findAllByRole('button', { name: /Avisos de dentro - Admin: \d sin abrir/ })
    await userEvent.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Avisos de dentro - Admin' })
    expect(within(panel).getByText('Prueba por vencer')).toBeInTheDocument()
    expect(within(panel).getByText('Los documentos pasaron del 80 %')).toBeInTheDocument()

    // De vuelta en la clínica: colores y campana de siempre, sin avisos de la plataforma.
    await router.navigate('/agenda')
    await screen.findByRole('heading', { name: 'Agenda' })
    expect(document.querySelector('[data-zone="admin"]')).toBeNull()
    expect(screen.queryAllByRole('button', { name: /Avisos de dentro - Admin/ })).toHaveLength(0)
    const [clinicBell] = await screen.findAllByRole('button', { name: /^Notificaciones/ })
    await userEvent.click(clinicBell!)
    const clinicPanel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    expect(within(clinicPanel).queryByText('Prueba por vencer')).not.toBeInTheDocument()
  })

  it('el aviso de una clínica abre su ficha en el panel', async () => {
    fakePlatform.admin = true
    seedOtherClinic(-1)
    const { router } = await renderApp('/plataforma')
    const [bell] = await screen.findAllByRole('button', { name: /Avisos de dentro - Admin/ })
    await userEvent.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Avisos de dentro - Admin' })
    await userEvent.click(within(panel).getByRole('link', { name: /Prueba vencida/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?buscar=Consultorio+Ficticio+Norte'))
    expect(await screen.findByLabelText('Buscar clínica')).toHaveValue('Consultorio Ficticio Norte')
    expect(fakeDb.platform_notifications.find((n) => n.kind === 'tenant_trial_expired')?.opened_at).toBeTruthy()
  })

  it('la página de avisos marca todos como leídos', async () => {
    fakePlatform.admin = true
    seedOtherClinic(2)
    await renderApp('/plataforma/avisos')
    expect(await screen.findByRole('heading', { name: 'Avisos de la plataforma' })).toBeInTheDocument()
    expect(await screen.findByText(/2 avisos · 2 sin abrir/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Marcar todos como leídos' }))
    expect(await screen.findByText('2 avisos')).toBeInTheDocument()
    expect(fakeDb.platform_notifications.every((n) => n.opened_at)).toBe(true)
  })

  it('una cuenta de clínica no entra a los avisos de la plataforma', async () => {
    const { router } = await renderApp('/plataforma/avisos')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(fakeSupabase.rpc.mock.calls.some(([f]) => f === 'list_platform_notifications')).toBe(false)
  })
})

describe('M15-B1 · avisos de cuenta en la campana de la clínica', () => {
  const openBell = async () => {
    const [bell] = await screen.findAllByRole('button', { name: /^Notificaciones/ })
    await userEvent.click(bell!)
    return screen.findByRole('dialog', { name: 'Notificaciones' })
  }

  it('a la gerencia le avisa los días de prueba (el umbral más cercano)', async () => {
    await renderApp('/agenda', { tenant: fakeTenant({ trial_ends_at: inDays(2.5) }) })
    const panel = await openBell()
    expect(await within(panel).findByText('Te quedan 3 días de prueba')).toBeInTheDocument()
    expect(within(panel).getByText(/^Termina el .+\. Escríbenos para elegir tu plan\.$/)).toBeInTheDocument()
    expect(fakeDb.notifications.filter((n) => n.kind === 'trial_ending')).toHaveLength(1)
  })

  it('recepción no recibe avisos de cuenta', async () => {
    await renderApp('/agenda', { tenant: fakeTenant({ trial_ends_at: inDays(0.5) }), role: 'reception' })
    const panel = await openBell()
    await within(panel).findByText(/No tienes avisos/)
    expect(fakeDb.notifications.some((n) => String(n.kind).startsWith('trial'))).toBe(false)
  })

  it('al vencer avisa que la clínica quedó en solo lectura', async () => {
    await renderApp('/agenda', { tenant: fakeTenant({ trial_ends_at: inDays(-0.5) }) })
    const panel = await openBell()
    expect(await within(panel).findByText('Tu clínica está en solo lectura')).toBeInTheDocument()
  })

  it('cuando la plataforma activa la cuenta o cambia el plan, la gerencia lo ve y el aviso de prueba se va', async () => {
    const { router } = await renderApp('/agenda', { tenant: fakeTenant({ trial_ends_at: inDays(2.5) }) })
    expect(await within(await openBell()).findByText('Te quedan 3 días de prueba')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notificaciones' })).not.toBeInTheDocument())
    // La plataforma (otra cuenta) activa la clínica y le suma un doctor.
    fakePlatform.admin = true
    await fakeSupabase.rpc('platform_set_trial', { p_tenant: TENANT_ID, p_ends_at: null, p_reason: 'Pagó el plan' })
    await fakeSupabase.rpc('platform_update_plan', { p_tenant: TENANT_ID, p_kind: 'clinic', p_extra_doctors: 1, p_extra_branches: 0, p_reason: 'Un doctor extra' })
    fakePlatform.admin = false
    await router.navigate('/seguimientos')
    await screen.findByRole('heading', { level: 1, name: 'Seguimientos' })
    const panel = await openBell()
    expect(await within(panel).findByText('Ya puedes usar dentro sin límite de tiempo')).toBeInTheDocument()
    expect(within(panel).getByText('Ahora tienes el plan Clínica')).toBeInTheDocument()
    expect(within(panel).queryByText(/días de prueba/)).not.toBeInTheDocument()
  })
})
