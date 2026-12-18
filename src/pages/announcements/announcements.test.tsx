import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { coverCrop, draftProblems, imagePath, imageProblem, isInternalLink, linkProblem } from '@/lib/announcements'
import { describe as describeNotice, type NotificationItem } from '@/lib/notifications'
import { fakeDb, fakePlatform, fakeStorage, fakeSupabase, fakeTenant, fakeUser, TENANT_ID } from '@/test/fakeSupabase'
import { renderApp } from '@/test/renderApp'

// jsdom no tiene canvas: la reducción a WebP se prueba en el navegador; aquí devuelve un WebP.
vi.mock('@/lib/announcementImage', () => ({
  prepareAnnouncementImage: vi.fn(() => Promise.resolve(new File([new Uint8Array(1000)], 'portada.webp', { type: 'image/webp' }))),
}))

const ME = fakeUser().id
const jpg = (name = 'cartel.jpg', size = 2048, type = 'image/jpeg') => new File([new Uint8Array(size)], name, { type })
const IMG = (owner: string, id: string) => new RegExp(`^${owner}/${id}/[0-9a-f-]{36}\\.webp$`)
const OWNER_M = `m-${TENANT_ID}`
const rpcCalls = (fn: string) => fakeSupabase.rpc.mock.calls.filter(([f]) => f === fn)

function seedAnn(over: Record<string, unknown> = {}) {
  const now = new Date().toISOString()
  const a = { id: 'an-1', tenant_id: TENANT_ID, from_platform: false, audience: 'team', title: 'Junta del lunes', body: 'Nos vemos a las 9:00 en la sala.', link_url: null, ends_on: null, created_by: 'u-admin', created_at: now, updated_at: now, archived_at: null, ...over }
  fakeDb.announcements.push(a)
  return a
}
const admin = () => fakeDb.memberships.push({ id: 'm-admin', tenant_id: TENANT_ID, user_id: 'u-admin', role: 'admin', status: 'active', display_name: 'Lucía Admin', created_at: '2026-11-15T00:00:00Z' })

describe('M15-B3 · reglas', () => {
  it('título, texto, enlace y fecha de fin con los límites de la base', () => {
    const ok = { title: 'Junta', body: 'A las 9:00.', link: '', endsOn: '' }
    expect(draftProblems(ok, '2026-12-17')).toEqual({})
    expect(draftProblems({ ...ok, title: 'Ok' }, '2026-12-17').title).toMatch(/de 3 a 120/)
    expect(draftProblems({ ...ok, body: '  ' }, '2026-12-17').body).toMatch(/Escribe el texto/)
    expect(draftProblems({ ...ok, endsOn: '2026-12-16' }, '2026-12-17').endsOn).toMatch(/anterior a hoy/)
    expect(draftProblems({ ...ok, endsOn: '2026-12-17' }, '2026-12-17')).toEqual({})
    expect(linkProblem('https://dentro.mx/precios')).toBeNull()
    expect(linkProblem('/agenda')).toBeNull()
    expect(linkProblem('javascript:alert(1)')).toMatch(/https:\/\//)
    expect(linkProblem('dentro.mx')).toMatch(/https:\/\//)
    expect(isInternalLink('/agenda')).toBe(true)
    expect(isInternalLink('//otro.com')).toBe(false)
    expect(isInternalLink('https://dentro.mx')).toBe(false)
  })

  it('imagen: PNG, JPG o WebP de hasta 5 MB; se recorta a 16:9, se reduce a 1600 × 900 y va en su ruta', () => {
    expect(imageProblem(jpg())).toBeNull()
    expect(imageProblem(jpg('a.gif', 10, 'image/gif'))).toMatch(/no es una imagen/)
    expect(imageProblem(jpg('grande.jpg', 5 * 1024 * 1024 + 1))).toMatch(/más de 5 MB/)
    // Ya en la medida estándar: sin recorte.
    expect(coverCrop(1600, 900)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 900, width: 1600, height: 900 })
    // Cuadrada y vertical: se recorta arriba y abajo; panorámica: a los lados. Siempre centrado.
    expect(coverCrop(3200, 3200)).toEqual({ sx: 0, sy: 700, sw: 3200, sh: 1800, width: 1600, height: 900 })
    expect(coverCrop(1600, 3000)).toEqual({ sx: 0, sy: 1050, sw: 1600, sh: 900, width: 1600, height: 900 })
    expect(coverCrop(4000, 900)).toEqual({ sx: 1200, sy: 0, sw: 1600, sh: 900, width: 1600, height: 900 })
    // Chica: mismo formato, sin agrandarla.
    expect(coverCrop(800, 600)).toEqual({ sx: 0, sy: 75, sw: 800, sh: 450, width: 800, height: 450 })
    expect(imagePath({ id: 'an', from_platform: false, tenant_id: 't1' }, 'ABC')).toBe('t1/an/abc.webp')
    expect(imagePath({ id: 'an', from_platform: true, tenant_id: null }, 'abc')).toBe('plataforma/an/abc.webp')
  })

  it('el aviso de la campana lleva al anuncio', () => {
    const n = { id: 'n', kind: 'announcement', announcement_id: 'an-9', announcement_title: 'Mantenimiento', announcement_from_platform: true } as NotificationItem
    expect(describeNotice(n, '2026-12-17')).toMatchObject({ label: 'Anuncio de dentro', title: 'Mantenimiento', href: '/anuncios/an-9' })
    expect(describeNotice({ ...n, announcement_from_platform: false }, '2026-12-17').label).toBe('Nuevo anuncio')
  })
})

describe('M15-B3 · Anuncios en la clínica', () => {
  it('la dueña publica desde el menú y el anuncio queda en la lista', async () => {
    const user = userEvent.setup()
    await renderApp('/')
    const [menu] = screen.getAllByRole('navigation', { name: 'Menú principal' })
    await user.click(within(menu!).getByRole('link', { name: 'Anuncios' }))
    expect(await screen.findByText('No hay anuncios')).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: 'Nuevo anuncio' })[0]!)

    const form = await screen.findByRole('form', { name: 'Anuncio' })
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))
    expect(within(form).getByText(/Escribe el título/)).toBeInTheDocument()
    await user.type(within(form).getByLabelText('Título'), 'Cerramos el 25')
    await user.type(within(form).getByLabelText('Texto'), 'El 25 de diciembre no abrimos.')
    await user.type(within(form).getByLabelText('Enlace (opcional)'), 'dentro.mx')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))
    expect(within(form).getByText(/El enlace debe empezar con https:\/\//)).toBeInTheDocument()
    await user.clear(within(form).getByLabelText('Enlace (opcional)'))
    await user.type(within(form).getByLabelText('Enlace (opcional)'), '/agenda')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText(/Publicaste el anuncio/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Cerramos el 25' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir en dentro' })).toHaveAttribute('href', '/agenda')
    expect(screen.getByText('0 personas lo leyeron')).toBeInTheDocument()
    expect(fakeDb.announcements).toEqual([expect.objectContaining({ tenant_id: TENANT_ID, created_by: ME, from_platform: false, link_url: '/agenda' })])
    // Quien publica no recibe su propio aviso.
    await user.click(screen.getByRole('link', { name: '← Anuncios' }))
    expect(await screen.findByRole('link', { name: /Cerramos el 25/ })).toBeInTheDocument()
    expect(fakeDb.notifications.filter((n) => n.kind === 'announcement' && n.recipient === OWNER_M)).toHaveLength(0)
  })

  it('recepción lee: ve los de su clínica y de dentro, sin «Nuevo anuncio»; abrirlo lo marca leído', async () => {
    const user = userEvent.setup()
    admin()
    seedAnn()
    seedAnn({ id: 'an-2', tenant_id: null, from_platform: true, audience: 'team', title: 'Nueva función: anuncios', created_by: 'u-super' })
    seedAnn({ id: 'an-3', tenant_id: null, from_platform: true, audience: 'management', title: 'Solo para la gerencia', created_by: 'u-super' })
    seedAnn({ id: 'an-4', title: 'Ya archivado', archived_at: new Date().toISOString() })
    const { router } = await renderApp('/anuncios', { role: 'reception' })
    const list = (await screen.findByRole('link', { name: /Junta del lunes/ })).closest('ul')!
    expect(screen.getByText('2 anuncios · 2 sin leer')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: /Junta del lunes/ })).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: /Nueva función: anuncios/ })).toHaveTextContent('De dentro')
    expect(within(list).queryByText('Solo para la gerencia')).not.toBeInTheDocument()
    expect(within(list).queryByText('Ya archivado')).not.toBeInTheDocument()
    expect(within(list).getAllByText('Nuevo')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Nuevo anuncio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pasados' })).not.toBeInTheDocument()

    await user.click(within(list).getByRole('link', { name: /Junta del lunes/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Junta del lunes' })).toBeInTheDocument()
    expect(screen.getByText('Lucía Admin')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archivar anuncio' })).not.toBeInTheDocument()
    await waitFor(() => expect(fakeDb.announcement_reads).toEqual([expect.objectContaining({ announcement_id: 'an-1', member_id: OWNER_M })]))

    // Recepción no publica.
    await router.navigate('/anuncios/nuevo')
    await waitFor(() => expect(router.state.location.pathname).toBe('/anuncios'))
  })

  it('Inicio muestra el anuncio en el carrusel y la campana avisa; al leerlo deja de estar «sin leer»', async () => {
    const user = userEvent.setup()
    admin()
    seedAnn()
    await renderApp('/', { role: 'reception' })
    const card = await screen.findByRole('region', { name: /Anuncios/ })
    expect(within(card).getByText('1 sin leer')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Junta del lunes/ })).toHaveTextContent('Nuevo')

    const [bell] = await screen.findAllByRole('button', { name: /^Notificaciones/ })
    await user.click(bell!)
    const panel = await screen.findByRole('dialog', { name: 'Notificaciones' })
    expect(within(panel).getByText('Nuevo anuncio')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /Junta del lunes/ })).toHaveAttribute('href', '/anuncios/an-1')
    expect(fakeDb.notifications.filter((n) => n.kind === 'announcement')).toHaveLength(1)

    await user.click(within(card).getByRole('link', { name: /Junta del lunes/ }))
    await screen.findByRole('heading', { level: 1, name: 'Junta del lunes' })
    await waitFor(() => expect(fakeDb.notifications.find((n) => n.kind === 'announcement')?.opened_at).not.toBeNull())
    await user.click(screen.getAllByRole('link', { name: 'Inicio' })[0]!)
    await screen.findByRole('heading', { level: 1, name: 'Tu negocio, por dentro' })
    const again = await screen.findByRole('region', { name: /Anuncios/ })
    await waitFor(() => expect(within(again).queryByText('1 sin leer')).not.toBeInTheDocument())
    expect(within(again).getByRole('link', { name: /Junta del lunes/ })).not.toHaveTextContent('Nuevo')
  })

  it('sin anuncios, Inicio no muestra la tarjeta', async () => {
    await renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(screen.queryByRole('region', { name: /Anuncios/ })).not.toBeInTheDocument())
    await waitFor(() => expect(rpcCalls('list_announcements').length).toBeGreaterThan(0))
  })

  it('la dueña archiva el anuncio de la administración y queda en «Pasados»', async () => {
    const user = userEvent.setup()
    admin()
    seedAnn()
    await renderApp('/anuncios/an-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Junta del lunes' })).toBeInTheDocument()
    // No es suyo: no lo edita, pero sí lo archiva.
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Archivar anuncio' }))
    await user.click(within(screen.getByRole('group', { name: 'Archivar anuncio' })).getByRole('button', { name: 'Archivar' }))
    expect(await screen.findByText(/Archivaste el anuncio/)).toBeInTheDocument()
    expect(fakeDb.announcements[0]!.archived_at).not.toBeNull()
    expect(await screen.findByText('No hay anuncios')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pasados' }))
    const past = await screen.findByRole('link', { name: /Junta del lunes/ })
    expect(within(past).getByText('Archivado')).toBeInTheDocument()
  })

  it('quien lo publicó lo edita', async () => {
    const user = userEvent.setup()
    seedAnn({ created_by: ME })
    await renderApp('/anuncios/an-1')
    await user.click(await screen.findByRole('link', { name: 'Editar' }))
    const form = await screen.findByRole('form', { name: 'Anuncio' })
    expect(within(form).getByLabelText('Título')).toHaveValue('Junta del lunes')
    await user.clear(within(form).getByLabelText('Título'))
    await user.type(within(form).getByLabelText('Título'), 'Junta del martes')
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardaste los cambios.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Junta del martes' })).toBeInTheDocument()
    expect(fakeDb.announcements[0]!.title).toBe('Junta del martes')
  })

  it('en solo lectura no se publica', async () => {
    const user = userEvent.setup()
    await renderApp('/anuncios/nuevo', { tenant: fakeTenant({ trial_ends_at: new Date(Date.now() - 3_600_000).toISOString() }) })
    const form = await screen.findByRole('form', { name: 'Anuncio' })
    await user.type(within(form).getByLabelText('Título'), 'Aviso')
    await user.type(within(form).getByLabelText('Texto'), 'Hola equipo.')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Tu clínica está en solo lectura.')
    expect(fakeDb.announcements).toHaveLength(0)
  })
})

describe('M15-B3 · Imagen de portada', () => {
  it('la dueña publica con imagen: banner en el detalle y miniatura en la lista', async () => {
    // Sin el filtro de `accept`, para que el GIF llegue a la revisión de la app.
    const user = userEvent.setup({ applyAccept: false })
    await renderApp('/anuncios/nuevo')
    const form = await screen.findByRole('form', { name: 'Anuncio' })
    expect(within(form).getByText('Medida recomendada: 1600 × 900 px')).toBeInTheDocument()
    await user.upload(within(form).getByLabelText('Elegir imagen de portada'), jpg('a.gif', 10, 'image/gif'))
    expect(within(form).getByRole('alert')).toHaveTextContent(/no es una imagen/)
    await user.upload(within(form).getByLabelText('Elegir imagen de portada'), jpg())
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(form).getByRole('img', { name: 'Vista previa de la portada' })).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    await user.type(within(form).getByLabelText('Describe la imagen (opcional)'), 'Cartel de vacaciones')
    await user.type(within(form).getByLabelText('Título'), 'Vacaciones de diciembre')
    await user.type(within(form).getByLabelText('Texto'), 'Cerramos del 24 al 26.')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText(/Publicaste el anuncio/)).toBeInTheDocument()
    const a = fakeDb.announcements[0]!
    expect(String(a.image_path)).toMatch(IMG(TENANT_ID, String(a.id)))
    expect(a.image_alt).toBe('Cartel de vacaciones')
    expect(fakeStorage).toEqual([expect.objectContaining({ bucket: 'announcement-images', path: a.image_path, type: 'image/webp' })])
    expect(await screen.findByRole('img', { name: 'Cartel de vacaciones' })).toHaveAttribute('src', expect.stringContaining('token=firmado'))

    await user.click(screen.getByRole('link', { name: '← Anuncios' }))
    const item = await screen.findByRole('link', { name: /Vacaciones de diciembre/ })
    await waitFor(() => expect(item.querySelector('img')).toHaveAttribute('src', expect.stringContaining(String(a.image_path))))
  })

  it('al cambiar la imagen se borra la anterior; también se puede quitar', async () => {
    const user = userEvent.setup()
    const old = `${TENANT_ID}/an-1/11111111-1111-4111-8111-111111111111.webp`
    fakeStorage.push({ bucket: 'announcement-images', path: old, type: 'image/webp' })
    seedAnn({ created_by: ME, image_path: old, image_alt: 'Viejo' })
    const { router } = await renderApp('/anuncios/an-1/editar')
    const form = await screen.findByRole('form', { name: 'Anuncio' })
    expect(within(form).getByLabelText('Describe la imagen (opcional)')).toHaveValue('Viejo')
    await user.upload(within(form).getByLabelText('Elegir imagen de portada'), jpg('nuevo.png', 4096, 'image/png'))
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardaste los cambios.')).toBeInTheDocument()
    const a = fakeDb.announcements[0]!
    expect(a.image_path).not.toBe(old)
    expect(String(a.image_path)).toMatch(IMG(TENANT_ID, 'an-1'))
    await waitFor(() => expect(fakeStorage.map((o) => o.path)).toEqual([a.image_path]))

    await router.navigate('/anuncios/an-1/editar')
    const again = await screen.findByRole('form', { name: 'Anuncio' })
    await user.click(within(again).getByRole('button', { name: 'Quitar imagen' }))
    expect(within(again).queryByLabelText('Describe la imagen (opcional)')).not.toBeInTheDocument()
    await user.click(within(again).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardaste los cambios.')).toBeInTheDocument()
    expect(fakeDb.announcements[0]!.image_path).toBeNull()
    await waitFor(() => expect(fakeStorage).toHaveLength(0))
    expect(document.querySelector('img[src*="announcement-images"]')).toBeNull()
  })

  it('la plataforma publica con imagen en su carpeta', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    await renderApp('/plataforma/anuncios')
    await user.click(await screen.findByRole('button', { name: 'Nuevo anuncio' }))
    const form = await screen.findByRole('form', { name: 'Nuevo anuncio de dentro' })
    await user.upload(within(form).getByLabelText('Elegir imagen de portada'), jpg())
    await user.type(within(form).getByLabelText('Título'), 'Mantenimiento')
    await user.type(within(form).getByLabelText('Texto'), 'El domingo a las 23:00.')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))
    expect(await screen.findByText('Publicaste el anuncio.')).toBeInTheDocument()
    const a = fakeDb.announcements[0]!
    expect(String(a.image_path)).toMatch(IMG('plataforma', String(a.id)))
    expect(await screen.findByRole('img', { name: 'Mantenimiento' })).toHaveAttribute('src', expect.stringContaining('token=firmado'))
  })
})

describe('M15-B3 · Anuncios de dentro - Admin', () => {
  it('la plataforma publica a todas las clínicas solo para la gerencia, lo edita y lo archiva', async () => {
    const user = userEvent.setup()
    fakePlatform.admin = true
    await renderApp('/plataforma/anuncios')
    expect(await screen.findByRole('heading', { name: 'Anuncios de dentro' })).toBeInTheDocument()
    expect(await screen.findByText('Sin anuncios vigentes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nuevo anuncio' }))
    const form = await screen.findByRole('form', { name: 'Nuevo anuncio de dentro' })
    await user.selectOptions(within(form).getByLabelText('A quién'), 'management')
    await user.type(within(form).getByLabelText('Título'), 'Nuevos precios en enero')
    await user.type(within(form).getByLabelText('Texto'), 'Revisa tu plan.')
    await user.type(within(form).getByLabelText('Enlace (opcional)'), 'https://dentro.mx/precios')
    await user.click(within(form).getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText('Publicaste el anuncio.')).toBeInTheDocument()
    expect(fakeDb.announcements).toEqual([expect.objectContaining({ tenant_id: null, from_platform: true, audience: 'management', link_url: 'https://dentro.mx/precios' })])
    const list = await screen.findByRole('list', { name: 'Anuncios' })
    expect(within(list).getByText('Todas las clínicas')).toBeInTheDocument()
    expect(within(list).getByText('Solo la gerencia')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'dentro.mx/precios' })).toHaveAttribute('target', '_blank')

    await user.click(within(list).getByRole('button', { name: 'Editar' }))
    const edit = await screen.findByRole('form', { name: 'Editar Nuevos precios en enero' })
    await user.clear(within(edit).getByLabelText('Texto'))
    await user.type(within(edit).getByLabelText('Texto'), 'Revisa tu plan antes del 31.')
    await user.click(within(edit).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Revisa tu plan antes del 31.')).toBeInTheDocument()

    await user.click(within(screen.getByRole('list', { name: 'Anuncios' })).getByRole('button', { name: 'Archivar' }))
    await user.click(within(screen.getByRole('group', { name: 'Archivar anuncio' })).getByRole('button', { name: 'Archivar' }))
    expect(await screen.findByText('Sin anuncios vigentes')).toBeInTheDocument()
    expect(fakeDb.announcements[0]!.archived_at).not.toBeNull()
  })

  it('una cuenta de clínica no entra a los anuncios de la plataforma', async () => {
    const { router } = await renderApp('/plataforma/anuncios')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})
