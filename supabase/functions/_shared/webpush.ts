// Notificaciones web cifradas (RFC 8291 y RFC 8188) con identificación VAPID (RFC 8292).
// Solo usa WebCrypto: funciona igual en Deno y en las pruebas.

type Bytes = Uint8Array<ArrayBuffer>

const utf8 = (text: string): Bytes => new Uint8Array(new TextEncoder().encode(text))

export function fromBase64Url(text: string): Bytes {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** Llave P-256 a partir de la pública sin comprimir (65 bytes) y la privada (32 bytes). */
function jwk(publicKey: Uint8Array, privateKey: string): JsonWebKey {
  return { kty: 'EC', crv: 'P-256', x: toBase64Url(publicKey.slice(1, 33)), y: toBase64Url(publicKey.slice(33, 65)), d: privateKey, ext: true }
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** Lo que cambia en cada envío; las pruebas lo fijan con el ejemplo del RFC 8291. */
export type Ephemeral = { salt: Bytes; keys: CryptoKeyPair }
export async function newEphemeral(): Promise<Ephemeral> {
  return { salt: crypto.getRandomValues(new Uint8Array(16)), keys: (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair }
}

/** Cifra el texto para un dispositivo: solo ese navegador lo puede leer. */
export async function encrypt(text: string, p256dh: string, auth: string, e: Ephemeral): Promise<Bytes> {
  const device = fromBase64Url(p256dh)
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', e.keys.publicKey))
  const deviceKey = await crypto.subtle.importKey('raw', device, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, e.keys.privateKey, 256))
  const ikm = await hkdf(fromBase64Url(auth), shared, concat(utf8('WebPush: info\0'), device, mine), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(e.salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const nonce = await hkdf(e.salt, ikm, utf8('Content-Encoding: nonce\0'), 12)
  // 0x02 cierra el último (y único) bloque.
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(utf8(text), new Uint8Array([2]))))
  return concat(e.salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body)
}

export type Vapid = { publicKey: string; privateKey: string; subject: string }

/** Encabezado que identifica a dentro ante el servicio de notificaciones (vale 12 horas). */
export async function vapidHeader(endpoint: string, v: Vapid, nowMs: number): Promise<string> {
  const part = (o: object) => toBase64Url(utf8(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: v.subject })}`
  const key = await crypto.subtle.importKey('jwk', jwk(fromBase64Url(v.publicKey), v.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned)))
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${v.publicKey}`
}

/** Importa un par fijo (solo para las pruebas). */
export async function importPair(publicKey: string, privateKey: string): Promise<CryptoKeyPair> {
  const raw = fromBase64Url(publicKey)
  const alg = { name: 'ECDH', namedCurve: 'P-256' }
  return {
    publicKey: await crypto.subtle.importKey('raw', raw, alg, true, []),
    privateKey: await crypto.subtle.importKey('jwk', jwk(raw, privateKey), alg, false, ['deriveBits']),
  }
}
