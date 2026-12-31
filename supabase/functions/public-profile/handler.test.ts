import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePhone } from '../../../src/lib/phone.ts'
import { summarizeHours } from '../../../src/lib/hours.ts'
import { hoursLines, PROFILE_NOTICE_VERSION, renderProfile, type ProfileView } from '../_shared/profilePage.ts'
import { handlePublicProfile, normalizeMxPhone, type Deps } from './handler.ts'

const URL_FN = 'https://base.test/functions/v1/public-profile'
const T1 = '10000000-0000-4000-8000-0000000000a1'
const profile: ProfileView = {
  slug: 'clinica-ficticia', name: 'Clínica Ficticia', kind: 'clinic', city: 'Puebla', brand_color: '#0E5E8A', has_logo: true,
  about: 'Cuidamos tu sonrisa.', whatsapp: '+525500000001',
  doctors: [{ name: 'Dra. Ana Ficticia', specialty: 'Ortodoncia', license: '1234567' }],
  treatments: [{ id: T1, name: 'Limpieza dental', category: 'preventiva', price: null }],
  branches: [{ name: 'Centro', address: 'Calle 1 #2', hours: { mon: [['09:00', '18:00']], tue: [['09:00', '18:00']], sat: [['09:00', '13:00']] } }],
}
function deps(over: Partial<Deps> = {}) {
  const base = {
    url: URL_FN, salt: 'sal',
    read: vi.fn<Deps['read']>(async () => ({ data: { profile, logo_path: 'interno/logo-1.png' }, error: null })),
    submit: vi.fn<Deps['submit']>(async () => ({ error: null })),
    track: vi.fn<Deps['track']>(async () => null),
    logo: vi.fn<Deps['logo']>(async () => new Blob(['x'], { type: 'image/png' })),
  }
  return Object.assign(base, over) as typeof base
}
const get = (q: string) => new Request(`${URL_FN}?${q}`)
const valid = { slug: 'clinica-ficticia', name: ' Luis Ficticio ', contact: '55 0000 0002', treatment: T1, when: 'tarde', accepted: true, website: '', notice: PROFILE_NOTICE_VERSION }
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_FN, { method: 'POST', headers: { Origin: 'https://dentro.mx', 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers }, body: JSON.stringify(body) })

describe('la página', () => {
  it('trae los datos de la clínica, sus etiquetas para compartir y el formulario', async () => {
    const r = await handlePublicProfile(get('slug=clinica-ficticia'), deps())
    expect(r.status).toBe(200)
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html')
    expect(doc.title).toBe('Clínica Ficticia · Puebla')
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(`${URL_FN}?slug=clinica-ficticia&logo=1`)
    expect(doc.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe('Cuidamos tu sonrisa.')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(doc.querySelector('h1')?.textContent).toBe('Clínica Ficticia')
    expect(doc.body.textContent).toContain('Cédula 1234567')
    expect(doc.body.textContent).toContain('Lun a Mar 09:00–18:00')
    expect(doc.body.textContent).not.toContain('desde')
    expect(doc.documentElement.outerHTML).not.toContain('interno/logo')
    expect(doc.querySelector<HTMLElement>('[data-api]')?.dataset.api).toBe(URL_FN)
    expect(doc.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/525500000001"]')).not.toBeNull()
  })

  it('la dirección va debajo del nombre, con las redes y el botón de compartir', () => {
    const two = [...profile.branches, { name: 'Norte', address: 'Calle 2', hours: {} }]
    const page = (over: Partial<ProfileView>) => new DOMParser().parseFromString(renderProfile({ ...profile, ...over }, { logoUrl: null, submitUrl: null }), 'text/html')
    const doc = page({ header_branch: { name: 'Norte', address: 'Calle 2' }, branches: two, social: { instagram: 'https://www.instagram.com/ficticia', sitio: 'https://ficticia.test' } })
    const next = doc.querySelector('h1')!.nextElementSibling!
    expect(next.textContent).toBe('Calle 2 · Puebla')
    expect(next.querySelector('a')!.getAttribute('href')).toContain('google.com/maps')
    expect(doc.querySelector('a[href="#ubicacion"]')?.textContent).toBe('Ver las 2 sucursales')
    expect([...doc.querySelectorAll('.social a')].map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([['Instagram', 'https://www.instagram.com/ficticia'], ['Sitio web', 'https://ficticia.test']])
    expect(doc.querySelector('[data-share]')?.textContent).toBe('Compartir')
    expect(page({ header_branch: { name: 'Centro', address: 'Calle 1, Puebla' } }).querySelector('h1')!.nextElementSibling!.textContent).toBe('Calle 1, Puebla')
    expect(page({}).querySelector('h1')!.nextElementSibling!.textContent).toBe('Puebla')
    expect(page({ social: { sitio: 'javascript:alert(1)', x: 'https://x.com/"onclick="a' } }).querySelector('.social')).toBeNull()
  })

  it('el aviso dice quién responde, dónde, qué es sensible y dónde está el completo', () => {
    const page = (over: Partial<ProfileView>) => new DOMParser().parseFromString(renderProfile({ ...profile, ...over }, { logoUrl: null, submitUrl: null }), 'text/html')
    const doc = page({})
    const short = doc.querySelector('details')!.textContent!
    expect(short).toContain('Clínica Ficticia, con domicilio en Calle 1 #2, es responsable')
    expect(short).toMatch(/dato sensible/)
    expect(short).toMatch(/retirar tu consentimiento, pídelo en Calle 1 #2/)
    const full = doc.querySelector(doc.querySelector('details a')!.getAttribute('href')!)!
    for (const text of ['con domicilio en Calle 1 #2', 'dato sensible', 'eliminarlos', '20 días', 'huella de tu conexión', 'Google', 'Cambios a este aviso', PROFILE_NOTICE_VERSION]) expect(full.textContent).toContain(text)
    expect(doc.querySelector<HTMLElement>('form')!.dataset.notice).toBe(PROFILE_NOTICE_VERSION)
    // Con otra sucursal bajo el nombre, el domicilio es ese.
    expect(page({ header_branch: { name: 'Norte', address: 'Calle 2' } }).querySelector('details')!.textContent).toContain('con domicilio en Calle 2,')
    // Sin tratamientos no se pide nada sensible; sin dirección no queda una frase a medias.
    const bare = page({ treatments: [], branches: [] })
    expect(bare.body.textContent).not.toMatch(/dato sensible|domicilio/)
    expect(bare.querySelector('details')!.textContent).toContain('pídelo directamente en la clínica')
  })

  it('apagado, inexistente o mal escrito: la misma página de «no disponible»', async () => {
    const off = deps({ read: async () => ({ data: null, error: { code: 'P0002' } }) })
    const a = await handlePublicProfile(get('slug=clinica-ficticia'), off)
    const b = await handlePublicProfile(get('slug=..%2Fapp'), deps())
    expect([a.status, b.status]).toEqual([404, 404])
    expect(await a.text()).toBe(await b.text())
    expect((await handlePublicProfile(get('slug=clinica-ficticia&logo=1'), off)).status).toBe(404)
    expect((await handlePublicProfile(get('slug=clinica-ficticia'), deps({ read: async () => ({ data: null, error: { code: '57014' } }) }))).status).toBe(502)
  })

  it('entrega el logo del perfil', async () => {
    const d = deps()
    const r = await handlePublicProfile(get('slug=clinica-ficticia&logo=1'), d)
    expect(r.headers.get('Content-Type')).toBe('image/png')
    expect(d.logo).toHaveBeenCalledWith('interno/logo-1.png')
  })

  it('nada de lo que escribe la clínica se vuelve código', () => {
    const x = `"><img src=x onerror=alert(1)></title><script>alert(2)</script>'`
    const html = renderProfile({ ...profile, name: x, city: x, about: x, brand_color: 'red;}</style>', doctors: [{ name: x, specialty: x, license: x }], treatments: [{ id: x, name: x, category: x, price: 5 }], header_branch: { name: x, address: x }, social: { sitio: x }, branches: [{ name: x, address: x, hours: { mon: [[x, x]] } }] }, { logoUrl: x, submitUrl: null })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelectorAll('script')).toHaveLength(0)
    expect(doc.querySelectorAll('[onerror]')).toHaveLength(0)
    expect(html).not.toContain('red;}')
  })

  it('los horarios se resumen igual que en la app', () => {
    for (const h of [profile.branches[0]!.hours, {}, { mon: [['09:00', '14:00'], ['16:00', '20:00']], sun: [['10:00', '12:00']] }]) {
      expect(hoursLines(h).join(' · ') || 'Sin horario').toBe(summarizeHours(h as Parameters<typeof summarizeHours>[0]))
    }
  })
})

describe('los datos del visitante', () => {
  it('llegan limpios a la base, con la conexión como huella', async () => {
    const d = deps()
    const r = await handlePublicProfile(post(valid), d)
    expect(await r.json()).toEqual({ status: 'ok' })
    const args = d.submit.mock.calls[0]![0]
    expect(args).toMatchObject({ p_slug: 'clinica-ficticia', p_name: 'Luis Ficticio', p_phone: '+525500000002', p_email: null, p_treatment: T1, p_when: 'tarde', p_notice_version: PROFILE_NOTICE_VERSION })
    expect(args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/)
    await handlePublicProfile(post({ ...valid, contact: 'Luis@Example.test', treatment: '' }), d)
    expect(d.submit.mock.calls[1]![0]).toMatchObject({ p_phone: null, p_email: 'luis@example.test', p_treatment: null })
  })

  it.each([
    ['sin aceptar el aviso', { accepted: false }], ['sin nombre', { name: ' ' }], ['contacto incompleto', { contact: '55 0000' }], ['correo mal escrito', { contact: 'a@b' }],
    ['horario inventado', { when: 'nunca' }], ['tratamiento inventado', { treatment: 'x' }], ['dirección inválida', { slug: '../app' }],
  ])('no pasa %s', async (_, over) => {
    const d = deps()
    expect((await handlePublicProfile(post({ ...valid, ...over }), d)).status).toBe(400)
    expect(d.submit).not.toHaveBeenCalled()
  })

  it('con un aviso que ya cambió pide recargar y no guarda nada', async () => {
    const d = deps()
    const r = await handlePublicProfile(post({ ...valid, notice: 'perfil-borrador-2026-12-29' }), d)
    expect(r.status).toBe(409)
    expect(((await r.json()) as { message: string }).message).toMatch(/Recarga la página/)
    expect(d.submit).not.toHaveBeenCalled()
  })

  it('un robot que llena el campo trampa no crea nada', async () => {
    const d = deps()
    expect((await handlePublicProfile(post({ ...valid, website: 'spam' }), d)).status).toBe(200)
    expect(d.submit).not.toHaveBeenCalled()
  })

  it('rechaza otros sitios y traduce los errores de la base', async () => {
    expect((await handlePublicProfile(post(valid, { Origin: 'https://otro.test' }), deps())).status).toBe(403)
    const status = async (code: string) => (await handlePublicProfile(post(valid), deps({ submit: async () => ({ error: { code } }) }))).status
    expect([await status('DP001'), await status('P0002'), await status('22023'), await status('XX000')]).toEqual([429, 404, 400, 500])
  })

  it('lee los teléfonos igual que la app', () => {
    for (const p of ['5512345678', '55 1234 5678', '525512345678', '+52 1 55 1234 5678', '5215512345678', '+1 415 555 0100', '0034 600 000 000', '123', '', '99999999999']) expect(normalizeMxPhone(p)).toBe(normalizePhone(p))
  })
})

describe('la medición', () => {
  const V = '20000000-0000-4000-8000-0000000000b2'
  const hit = { event: 'visit', slug: 'clinica-ficticia', source: 'instagram', network: '', visitor: V }
  it('llega a la base sin nada de la conexión y no crea leads', async () => {
    const d = deps()
    expect((await handlePublicProfile(post(hit), d)).status).toBe(200)
    expect(d.track).toHaveBeenCalledWith({ p_slug: 'clinica-ficticia', p_kind: 'visit', p_source: 'instagram', p_network: null, p_visitor: V })
    expect(d.submit).not.toHaveBeenCalled()
  })
  it.each([['tipo inventado', { event: 'borrar' }], ['visitante inventado', { visitor: 'yo' }], ['dirección inválida', { slug: '../app' }], ['tipo que no es texto', { event: 5 }]])('no pasa %s', async (_, over) => {
    const d = deps()
    expect((await handlePublicProfile(post({ ...hit, ...over }), d)).status).toBe(400)
    expect(d.track).not.toHaveBeenCalled()
    expect(d.submit).not.toHaveBeenCalled()
  })
})

describe('el formulario en el navegador', () => {
  // Cada página montada escucha los clics del documento: se quitan entre pruebas.
  const added: [string, EventListenerOrEventListenerObject][] = []
  beforeEach(() => {
    localStorage.clear()
    const add = document.addEventListener.bind(document)
    vi.spyOn(document, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject) => {
      added.push([type, fn])
      add(type, fn)
    })
  })
  afterEach(() => {
    for (const [type, fn] of added.splice(0)) document.removeEventListener(type, fn)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })
  const mount = () => {
    const doc = new DOMParser().parseFromString(renderProfile({ ...profile, social: { instagram: 'https://www.instagram.com/ficticia' } }, { logoUrl: null, submitUrl: URL_FN }), 'text/html')
    document.body.innerHTML = doc.body.innerHTML
    new Function(doc.querySelector('script')!.textContent!)()
    const form = document.querySelector('form')!
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement
    field('name').value = 'Luis Ficticio'
    field('contact').value = '5500000002'
    field('accepted').checked = true
    return form
  }
  it('manda lo que el servidor espera y confirma', async () => {
    const d = deps()
    const fetchMock = vi.fn((_url: string, init: RequestInit) => handlePublicProfile(post(JSON.parse(String(init.body))), d))
    vi.stubGlobal('fetch', fetchMock)
    const form = mount()
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector<HTMLElement>('[data-done]')!.hidden).toBe(false))
    expect(form.hidden).toBe(true)
    expect(d.submit.mock.calls[0]![0]).toMatchObject({ p_name: 'Luis Ficticio', p_when: 'cualquiera' })
    vi.unstubAllGlobals()
  })
  it('si falla, dice por qué y deja intentar otra vez', async () => {
    vi.stubGlobal('fetch', vi.fn(() => handlePublicProfile(post(valid), deps({ submit: async () => ({ error: { code: 'DP001' } }) }))))
    const form = mount()
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(form.querySelector('[data-error]')!.textContent).toMatch(/muchos envíos/))
    expect(form.querySelector('button')!.disabled).toBe(false)
    vi.unstubAllGlobals()
  })
  const events = (d: ReturnType<typeof deps>) => d.track.mock.calls.map(([a]) => [a.p_kind, a.p_network, a.p_source])
  const server = (d: ReturnType<typeof deps>) => vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => handlePublicProfile(post(JSON.parse(String(init.body))), d)))

  it('mide la visita, los toques y lo compartido con el mismo número al azar', async () => {
    const d = deps()
    server(d)
    window.history.replaceState(null, '', '/clinica-ficticia?de=whatsapp')
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { userAgent: 'prueba', clipboard: { writeText } })
    mount()
    for (const q of ['[data-ev=whatsapp]', '[data-ev=social] path', '[data-share]']) document.querySelector(q)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(events(d)).toEqual([['visit', null, 'whatsapp'], ['whatsapp', null, 'whatsapp'], ['social', 'instagram', 'whatsapp'], ['share', null, 'whatsapp']]))
    expect(new Set(d.track.mock.calls.map(([a]) => a.p_visitor)).size).toBe(1)
    expect(writeText).toHaveBeenCalledWith('https://dentro.mx/clinica-ficticia')
    await vi.waitFor(() => expect(document.querySelector('[data-share]')!.textContent).toBe('Enlace copiado'))
  })
  it('la clínica que abre su perfil desde dentro no cuenta, ni al volver', async () => {
    const d = deps()
    server(d)
    window.history.replaceState(null, '', '/clinica-ficticia#equipo')
    mount()
    expect(window.location.hash).toBe('')
    mount()
    document.querySelector('[data-ev=whatsapp]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(d.track).not.toHaveBeenCalled()
  })
})
