import { describe, expect, it, vi } from 'vitest'
import { MESSAGE_LENGTH, NAME_LENGTH } from '@/lib/visitorChat'
import { handleVisitorChat, MESSAGE_MAX, NAME_MAX, sha256, type Deps, type RpcResult } from './handler'

const SITE = 'https://dentro.mx'
const TOKEN = 'ab'.repeat(32)
const CHAT = { name: 'Ana', status: 'nuevo', messages: [{ id: 'm1', body: 'Hola', from_platform: false, created_at: '2026-12-17T10:00:00Z' }] }
const START = { action: 'start', name: ' Ana ', phone: '+525500000001', message: ' Hola ', privacy: 'v1' }

const rpcOf = (result: RpcResult = { data: CHAT, error: null }) => vi.fn<Deps['rpc']>(async () => result)
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://fn.test/visitor-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: SITE, 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
const call = (req: Request, rpc = rpcOf()) => handleVisitorChat(req, { rpc, salt: 'sal' })

describe('Edge Function visitor-chat', () => {
  it('empieza: entrega un token al navegador y a la base solo su huella', async () => {
    const rpc = rpcOf()
    const res = await call(post(START), rpc)
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const out = (await res.json()) as { token: string; chat: unknown }
    expect(out.token).toMatch(/^[0-9a-f]{64}$/)
    expect(out.chat).toEqual(CHAT)
    expect(rpc).toHaveBeenCalledWith('visitor_chat_start', {
      p_token_hash: await sha256(out.token), p_name: 'Ana', p_phone: '+525500000001', p_email: null, p_body: 'Hola', p_privacy_version: 'v1', p_ip_hash: await sha256('sal|203.0.113.7'),
    })
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('203.0.113.7')
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(out.token)
  })

  it.each([
    ['sin nombre', { name: ' ' }],
    ['sin contacto', { phone: '' }],
    ['con dos contactos', { email: 'ana@example.test' }],
    ['WhatsApp sin lada', { phone: '5500000001' }],
    ['correo mal escrito', { phone: '', email: 'ana' }],
    ['sin mensaje', { message: '  ' }],
    ['mensaje largo', { message: 'x'.repeat(MESSAGE_MAX + 1) }],
    ['sin versión del aviso', { privacy: '' }],
    ['tipos raros', { name: { a: 1 } }],
  ])('rechaza %s sin llamar a la base', async (_, over) => {
    const rpc = rpcOf()
    expect((await call(post({ ...START, ...over }), rpc)).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('escribir y leer exigen el token', async () => {
    const rpc = rpcOf()
    for (const body of [{ action: 'read' }, { action: 'read', token: 'corto' }, { action: 'send', message: 'Hola' }, { action: 'borrar', token: TOKEN }, 'no es json', 'null'])
      expect((await call(post(body), rpc)).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()

    const p_token_hash = await sha256(TOKEN)
    const res = await call(post({ action: 'send', token: TOKEN, message: 'Otra duda' }), rpc)
    expect(await res.json()).toEqual({ status: 'ok', chat: CHAT })
    expect(rpc).toHaveBeenLastCalledWith('visitor_chat_send', { p_token_hash, p_body: 'Otra duda' })
    await call(post({ action: 'read', token: TOKEN }), rpc)
    expect(rpc).toHaveBeenLastCalledWith('visitor_chat_read', { p_token_hash })
  })

  it('solo responde a dentro.mx y a la copia local', async () => {
    const rpc = rpcOf()
    const res = await call(post(START, { Origin: 'https://otro.example' }), rpc)
    expect(res.status).toBe(403)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
    expect(rpc).not.toHaveBeenCalled()
    expect((await call(post(START, { Origin: 'http://localhost:5174' }))).status).toBe(200)
    expect((await call(new Request('https://fn.test/visitor-chat', { headers: { Origin: SITE } }))).status).toBe(405)
    const pre = await call(new Request('https://fn.test/visitor-chat', { method: 'OPTIONS', headers: { Origin: SITE } }))
    expect(pre.status).toBe(204)
    expect(pre.headers.get('Access-Control-Allow-Headers')).toBe('content-type')
  })

  it.each([['P0002', 404], ['DC001', 429], ['22023', 400], ['XX000', 500]])('traduce el error %s de la base', async (code, status) => {
    const res = await call(post({ action: 'read', token: TOKEN }), rpcOf({ data: null, error: { code } }))
    expect(res.status).toBe(status)
    expect(JSON.stringify(await res.json())).not.toContain(code)
  })

  it('los límites son los mismos que en la página', () => {
    expect([NAME_MAX, MESSAGE_MAX]).toEqual([NAME_LENGTH, MESSAGE_LENGTH])
  })
})
