import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeCanvas } from '@/test/fakeCanvas'
import { fakeStorage, fakeSupabase, fakeTenant, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'logo-sonrie.png', { type: 'image/png' })

let drawn: ReturnType<typeof fakeCanvas>
beforeEach(() => {
  drawn = fakeCanvas(1000, 500)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('logo en el alta de la clínica', () => {
  it('rechaza un SVG sin previsualizarlo', async () => {
    const user = userEvent.setup({ applyAccept: false })
    await renderApp('/bienvenida', { tenant: null })
    await user.upload(await screen.findByLabelText('Subir logo'), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Usa una imagen PNG, JPG o WebP.')
    expect(screen.queryByRole('img', { name: 'Logo elegido' })).not.toBeInTheDocument()
  })

  it('rechaza un logo de más de 20 MB', async () => {
    const user = userEvent.setup()
    await renderApp('/bienvenida', { tenant: null })
    const big = new File([new Uint8Array(8)], 'enorme.png', { type: 'image/png' })
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 })
    await user.upload(await screen.findByLabelText('Subir logo'), big)
    expect(screen.getByRole('alert')).toHaveTextContent('El logo pesa más de 20 MB.')
  })

  it('si la imagen está dañada, avisa y no abre el ajuste', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('dañada')))
    const user = userEvent.setup()
    await renderApp('/bienvenida', { tenant: null })
    await user.upload(await screen.findByLabelText('Subir logo'), png())
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir esta imagen.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sube el logo al crear la clínica y lo muestra en el menú con URL firmada', async () => {
    const user = userEvent.setup()
    const { router } = await renderApp('/bienvenida', { tenant: null })
    await user.upload(await screen.findByLabelText('Subir logo'), png())
    await user.click(await screen.findByRole('button', { name: 'Usar este logo' }))
    expect(await screen.findByRole('img', { name: 'Logo elegido' })).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(screen.getByText('logo-sonrie.png')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nombre de la clínica o consultorio'), 'Clínica Dental Sonríe')
    await user.type(screen.getByLabelText('Doctora o doctor responsable'), 'Dra. Ana Ruiz')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { level: 2, name: '¿Dónde atiendes?' })
    await router.navigate('/')

    const nav = await screen.findByRole('navigation', { name: 'Menú principal' })
    const newTenant = '10000000-0000-4000-8000-0000000000ff'
    expect(fakeStorage).toHaveLength(1)
    expect(fakeStorage[0]).toMatchObject({ bucket: 'tenant-branding', type: 'image/png' })
    expect(fakeStorage[0]!.path).toMatch(new RegExp(`^${newTenant}/logo-[a-z0-9-]+\\.png$`))
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('update_tenant_identity', { p_tenant: newTenant, p_logo_path: fakeStorage[0]!.path })
    const logo = await within(nav).findByRole('img', { name: 'Logo de Clínica Dental Sonríe' })
    expect(logo).toHaveAttribute('src', expect.stringContaining(`https://storage.test/tenant-branding/${fakeStorage[0]!.path}`))
  })

  it('sin logo, crea la clínica sin tocar Storage', async () => {
    const user = userEvent.setup()
    await renderApp('/bienvenida', { tenant: null })
    await user.type(await screen.findByLabelText('Nombre de la clínica o consultorio'), 'Consultorio Norte')
    await user.type(screen.getByLabelText('Doctora o doctor responsable'), 'Dr. Luis Prueba')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { level: 2, name: '¿Dónde atiendes?' })
    expect(fakeSupabase.storage.from).not.toHaveBeenCalled()
  })

  it('una clínica con logo lo muestra en el menú', async () => {
    await renderApp('/', { tenant: fakeTenant({ logo_path: `${TENANT_ID}/logo-0123456789ab.png` }) })
    const nav = await screen.findByRole('navigation', { name: 'Menú principal' })
    // Mientras llega la URL firmada se ven las iniciales (mismo nombre accesible): esperar la imagen.
    await waitFor(() =>
      expect(within(nav).getByRole('img', { name: 'Logo de Clínica Prueba' })).toHaveAttribute(
        'src',
        `https://storage.test/tenant-branding/${TENANT_ID}/logo-0123456789ab.png?token=firmado`,
      ),
    )
  })
})

describe('ajustar el logo al subirlo', () => {
  const openDialog = async () => {
    const user = userEvent.setup()
    await renderApp('/bienvenida', { tenant: null })
    await user.upload(await screen.findByLabelText('Subir logo'), png())
    return { user, dialog: await screen.findByRole('dialog', { name: 'Ajusta tu logo' }) }
  }

  it('aparece llenando el recuadro y así se guarda, sobre blanco', async () => {
    const { user, dialog } = await openDialog()
    expect(within(dialog).getByRole('img')).toHaveStyle({ width: '200%', height: '100%', left: '-50%', top: '0%' })
    await user.click(within(dialog).getByRole('button', { name: 'Usar este logo' }))
    await screen.findByRole('img', { name: 'Logo elegido' })
    expect(drawn).toEqual([{ background: '#FFFFFF', rect: [-256, 0, 1024, 512] }])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('se aleja hasta verlo completo, se mueve y «Llenar y centrar» lo regresa', async () => {
    const { user, dialog } = await openDialog()
    const image = within(dialog).getByRole('img')
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Acercar' }), { target: { value: '0' } })
    expect(parseFloat(image.style.width)).toBeCloseTo(80)
    expect(parseFloat(image.style.left)).toBeCloseTo(10)
    within(dialog).getByRole('group', { name: 'Encuadre del logo' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(parseFloat(image.style.left)).toBeCloseTo(12)
    await user.click(within(dialog).getByRole('button', { name: 'Llenar y centrar' }))
    expect(image).toHaveStyle({ width: '200%', left: '-50%' })
  })

  it('se arrastra con un dedo y se acerca con dos', async () => {
    const { dialog } = await openDialog()
    const image = within(dialog).getByRole('img')
    const frame = within(dialog).getByRole('group', { name: 'Encuadre del logo' })
    vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({ width: 200 } as DOMRect)
    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(frame, { pointerId: 1, clientX: 140, clientY: 100 })
    expect(parseFloat(image.style.left)).toBeCloseTo(-30)
    fireEvent.pointerDown(frame, { pointerId: 2, clientX: 40, clientY: 100 })
    fireEvent.pointerMove(frame, { pointerId: 2, clientX: -60, clientY: 100 })
    expect(parseFloat(image.style.width)).toBeCloseTo(400)
  })

  it('cancelar no elige el logo', async () => {
    const { user, dialog } = await openDialog()
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Logo elegido' })).not.toBeInTheDocument()
  })

  it('si no se puede generar, avisa y deja el recuadro abierto', async () => {
    const { user, dialog } = await openDialog()
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null))
    await user.click(within(dialog).getByRole('button', { name: 'Usar este logo' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No pudimos preparar esta imagen.')
    expect(within(dialog).getByRole('button', { name: 'Usar este logo' })).toBeEnabled()
  })

  it('con el fondo de la marca, se vuelve a pintar si cambia el color, y «Ajustar» recuerda el encuadre', async () => {
    const { user, dialog } = await openDialog()
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Acercar' }), { target: { value: '0' } })
    await user.click(within(dialog).getByRole('radio', { name: 'Color de tu marca' }))
    await user.click(within(dialog).getByRole('button', { name: 'Usar este logo' }))
    await screen.findByRole('img', { name: 'Logo elegido' })
    await user.click(screen.getByRole('button', { name: 'Frambuesa' }))
    await waitFor(() => expect(drawn.at(-1)!.background).toBe('#B42A5B'))
    expect(drawn.at(-1)!.rect).toEqual(drawn[0]!.rect)
    await user.click(screen.getByRole('button', { name: 'Ajustar' }))
    const again = await screen.findByRole('dialog', { name: 'Ajusta tu logo' })
    expect(parseFloat(within(again).getByRole('img').style.width)).toBeCloseTo(80)
    expect(within(again).getByRole('radio', { name: 'Color de tu marca' })).toBeChecked()
  })
})
