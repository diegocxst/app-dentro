// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { describe as describeNotice, type NotificationItem } from '@/lib/notifications'
import { describePlatformNotice, type PlatformNotice } from '@/lib/platformNotices'
import { encrypt, fromBase64Url, importPair, toBase64Url, vapidHeader } from '../_shared/webpush.ts'
import { handleSendPush, messagesFor, textOf, type Deps, type PushItem } from './handler.ts'

// Ejemplo público del RFC 8291, apéndice A.
const RFC = {
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  text: 'When I grow up, I want to be a watermelon',
  result: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}
const vapid = { publicKey: RFC.asPublic, privateKey: RFC.asPrivate, subject: 'https://app.dentro.mx' }
const item = (over: Partial<PushItem>): PushItem => ({ source: 'clinic', id: 'n1', kind: 'task_due', created_at: '2026-12-18T18:00:00Z', tenant_id: 't1', ...over })
const target = { id: 's1', endpoint: 'https://web.push.apple.com/abc', p256dh: RFC.uaPublic, auth: RFC.auth }
const post = (secret: string | null = 'clave') => new Request('https://x.test', { method: 'POST', headers: secret ? { 'x-push-secret': secret } : {} })
function setup<T extends Partial<Deps>>(over: T = {} as T) {
  const deps = {
    claim: vi.fn<Deps['claim']>(async () => ({ data: [{ targets: [target], items: [item({ task_id: 'k1', task_title: 'Llamar', patient_name: 'Ana Ficticia' })] }], error: null })),
    drop: vi.fn<Deps['drop']>(async () => undefined),
    fetch: vi.fn<Deps['fetch']>(async () => new Response(null, { status: 201 })),
    vapid,
    now: () => Date.parse('2026-12-18T18:00:00Z'),
    ...over,
  }
  return deps
}

describe('cifrado', () => {
  it('da el mismo resultado que el ejemplo del RFC 8291', async () => {
    const out = await encrypt(RFC.text, RFC.uaPublic, RFC.auth, { salt: fromBase64Url(RFC.salt), keys: await importPair(RFC.asPublic, RFC.asPrivate) })
    expect(toBase64Url(out)).toBe(RFC.result)
  })

  it('la identificación va firmada para el servicio de ese dispositivo', async () => {
    const header = await vapidHeader(target.endpoint, vapid, Date.parse('2026-12-18T18:00:00Z'))
    const [, jwt = '', key] = /^vapid t=([^,]+), k=(.+)$/.exec(header) ?? []
    expect(key).toBe(RFC.asPublic)
    const [head = '', claims = '', signature = ''] = jwt.split('.')
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))).toEqual({ aud: 'https://web.push.apple.com', exp: Date.parse('2026-12-19T06:00:00Z') / 1000, sub: 'https://app.dentro.mx' })
    const pub = await crypto.subtle.importKey('raw', fromBase64Url(RFC.asPublic), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true)
  })
})

describe('textos', () => {
  const clinic: Partial<PushItem>[] = [
    { kind: 'task_assigned', actor_name: 'Rosa', task_id: 'k1', task_title: 'Llamar', patient_name: 'Ana Ficticia' },
    { kind: 'task_assigned', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'task_due', due_time: '10:00', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'task_due', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'task_overdue', task_id: 'k1', task_title: 'Llamar', lead_name: 'Luis Ficticio' },
    { kind: 'task_reminder', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'task_closed', actor_name: 'Rosa', task_status: 'anulada', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'task_closed', task_status: 'hecha', task_id: 'k1', task_title: 'Llamar' },
    { kind: 'quote_no_reply', quote_id: 'q1', quote_folio: 12, patient_name: 'Ana Ficticia' },
    { kind: 'event', event_id: 'e1', event_title: 'Junta', event_starts_at: '2026-12-19T03:30:00Z', event_for_team: true },
    { kind: 'event', event_id: 'e1', event_title: 'Comida', event_starts_at: '2026-12-19T20:00:00Z', actor_name: 'Rosa' },
    { kind: 'appointment_reminder', appointment_id: 'c1', appointment_starts_at: '2026-12-19T06:30:00Z', patient_name: 'Ana Ficticia', appointment_doctor: 'Dra. Ruiz', branch_tz: 'America/Tijuana' },
    { kind: 'appointment_reminder', appointment_id: 'c1', appointment_starts_at: '2026-12-19T16:30:00Z', lead_name: 'Luis Ficticio' },
    { kind: 'appointment_new', appointment_id: 'c1', appointment_starts_at: '2026-12-19T16:30:00Z', patient_name: 'Ana Ficticia', actor_name: 'Rosa' },
    { kind: 'appointment_new', appointment_id: 'c1', appointment_starts_at: '2026-12-19T16:30:00Z', lead_name: 'Luis Ficticio' },
    { kind: 'event_reminder', event_id: 'e1', event_title: 'Junta', event_starts_at: '2026-12-19T06:30:00Z', event_for_team: true, branch_tz: 'America/Tijuana' },
    { kind: 'lead_new', lead_id: 'l1', lead_name: 'Luis Ficticio' },
    { kind: 'trial_ending', notice_days: 1 },
    { kind: 'trial_ending', notice_days: 7 },
    { kind: 'trial_expired' },
    { kind: 'plan_changed', plan_kind: 'clinic' },
    { kind: 'account_active', plan_kind: 'clinic' },
    { kind: 'ticket_reply', ticket_id: 'x1', ticket_subject: 'No abre' },
    { kind: 'ticket_status', ticket_id: 'x1', ticket_subject: 'No abre' },
    { kind: 'announcement', announcement_id: 'a1', announcement_title: 'Cerramos el 24' },
    { kind: 'announcement', announcement_id: 'a1', announcement_title: 'Novedades', announcement_from_platform: true },
  ]
  it.each(clinic)('igual que la campana de la clínica: $kind', (over) => {
    const n = item(over)
    const bell = describeNotice({ quote_folio: null, due_date: null, ...n } as unknown as NotificationItem, '2026-12-18')
    expect(textOf(n)).toMatchObject({ label: bell.label, title: bell.title, path: bell.href })
  })

  const platform: Partial<PushItem>[] = [
    { kind: 'tenant_new', tenant_name: 'Clínica Ficticia' },
    { kind: 'tenant_trial_ending', tenant_name: 'Clínica Ficticia' },
    { kind: 'tenant_trial_expired', tenant_name: 'Clínica Ficticia' },
    { kind: 'space_db' },
    { kind: 'space_storage' },
    { kind: 'ticket_new', ticket_id: 'x1', ticket_subject: 'No abre', ticket_kind: 'falla' },
    { kind: 'ticket_message', ticket_id: 'x1', ticket_subject: 'No abre', ticket_kind: 'falla' },
    { kind: 'visitor_new', visitor_chat_id: 'v1', visitor_name: 'Visitante' },
    { kind: 'visitor_message', visitor_chat_id: 'v1', visitor_name: 'Visitante' },
  ]
  it.each(platform)('igual que la campana de dentro - Admin: $kind', (over) => {
    const n = item({ source: 'platform', tenant_id: null, ...over })
    const bell = describePlatformNotice({ tenant_name: null, trial_ends_at: null, ...n } as unknown as PlatformNotice)
    expect(textOf(n)).toMatchObject({ label: bell.label, title: bell.title, path: bell.href })
  })

  it('lleva el título y el nombre del paciente, y abre el aviso en su clínica', () => {
    expect(messagesFor([item({ kind: 'task_reminder', task_id: 'k1', task_title: 'Llamar', patient_name: 'Ana Ficticia' })])).toEqual([
      { title: 'Recordatorio', body: 'Llamar · Ana Ficticia', url: '/abrir?ir=%2Fseguimientos%2Fk1&aviso=n1&clinica=t1', tag: 'n1' },
    ])
  })

  it('el recordatorio de una cita lleva paciente, hora de su sucursal y doctor', () => {
    expect(messagesFor([item({ kind: 'appointment_reminder', appointment_id: 'c1', appointment_starts_at: '2026-12-19T06:30:00Z', patient_name: 'Ana Ficticia', appointment_doctor: 'Dra. Ruiz', branch_tz: 'America/Tijuana' })])).toEqual([
      { title: 'Recordatorio de cita', body: 'Ana Ficticia · 18 dic, 22:30 · Dra. Ruiz', url: '/abrir?ir=%2Fagenda%3Ffecha%3D2026-12-18%26cita%3Dc1&aviso=n1&clinica=t1', tag: 'n1' },
    ])
  })

  it('más de tres avisos juntos llegan como uno, sin mezclar clínica y Admin', () => {
    const many = Array.from({ length: 4 }, (_, i) => item({ id: `n${i}`, task_title: 'Llamar' }))
    const out = messagesFor([...many, item({ id: 'p1', source: 'platform', tenant_id: null, kind: 'space_db' })])
    expect(out.map((m) => m.body)).toEqual(['Tienes 4 avisos nuevos', 'La base de datos pasó del 80 %'])
    expect(messagesFor(many.slice(0, 3))).toHaveLength(3)
  })

  it('un título muy largo se corta y un tipo desconocido no falla', () => {
    expect(messagesFor([item({ task_title: 'x'.repeat(500) })])[0]?.body).toHaveLength(180)
    expect(messagesFor([item({ kind: 'nuevo' })])[0]?.body).toBe('Tienes un aviso nuevo')
  })
})

describe('envío', () => {
  it('exige la clave y no toma avisos sin llaves', async () => {
    const deps = setup()
    expect((await handleSendPush(post(null), deps)).status).toBe(401)
    expect((await handleSendPush(new Request('https://x.test'), deps)).status).toBe(405)
    expect((await handleSendPush(post(), { ...deps, vapid: { ...vapid, privateKey: '' } })).status).toBe(500)
    expect(deps.claim).not.toHaveBeenCalled()
    expect((await handleSendPush(post('otra'), setup({ claim: async () => ({ data: null, error: { code: '42501' } }) }))).status).toBe(401)
  })

  it('manda el aviso cifrado: ni el título ni el paciente viajan a la vista', async () => {
    const deps = setup()
    const res = await handleSendPush(post(), deps)
    expect(await res.json()).toEqual({ sent: 1, gone: 0, failed: 0 })
    const [url, init] = deps.fetch.mock.calls[0]!
    expect(url).toBe(target.endpoint)
    expect(new Headers(init.headers).get('Content-Encoding')).toBe('aes128gcm')
    expect(new TextDecoder().decode(init.body as Uint8Array<ArrayBuffer>)).not.toMatch(/Ana|Llamar/)
  })

  it('quita el dispositivo que ya no existe y sigue con los demás', async () => {
    const other = { ...target, id: 's2', endpoint: 'https://fcm.googleapis.com/fcm/send/b' }
    const broken = { ...target, id: 's3', p256dh: 'mal' }
    const deps = setup({
      claim: async () => ({ data: [{ targets: [target, broken, other], items: [item({})] }], error: null }),
      fetch: vi.fn<Deps['fetch']>(async (url) => new Response(null, { status: url === target.endpoint ? 410 : 201 })),
    })
    expect(await (await handleSendPush(post(), deps)).json()).toEqual({ sent: 1, gone: 1, failed: 1 })
    expect(deps.drop).toHaveBeenCalledWith(['s1'])
  })

  it('si el servicio falla, reintenta una vez y conserva el dispositivo', async () => {
    const fetch = vi.fn<Deps['fetch']>(async () => new Response(null, { status: 503 }))
    const deps = setup({ fetch })
    expect(await (await handleSendPush(post(), deps)).json()).toEqual({ sent: 0, gone: 0, failed: 1 })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(deps.drop).not.toHaveBeenCalled()
  })
})
