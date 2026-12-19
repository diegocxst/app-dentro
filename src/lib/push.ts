// Notificaciones en el celular (M16-B). Van por dispositivo: cada persona las activa en el suyo.

import { currentDevice, installState } from './install'

/**
 * `unsupported`: computadora o navegador sin notificaciones · `needs-app`: en iPhone primero hay
 * que abrir dentro como app · `blocked`: la persona las bloqueó en su celular ·
 * `off` / `on`: se pueden activar o ya están activas.
 */
export type PushState = 'unsupported' | 'needs-app' | 'blocked' | 'off' | 'on'

/** Lo que eligió cada persona en este dispositivo. Sigue aquí al cerrar sesión: así se reactivan solas al volver. */
export type PushChoice = 'on' | 'off'
const choiceKey = (userId: string) => `dentro.notificaciones.${userId}`
/** «Ahora no» de la primera versión, que valía para todo el dispositivo. */
const OLD_LATER_KEY = 'dentro.notificaciones.despues'

export function readPushChoice(userId: string): PushChoice | null {
  try {
    const saved = window.localStorage.getItem(choiceKey(userId))
    if (saved === 'on' || saved === 'off') return saved
    return window.localStorage.getItem(OLD_LATER_KEY) !== null ? 'off' : null
  } catch {
    return null
  }
}

export function savePushChoice(userId: string, choice: PushChoice): void {
  try {
    window.localStorage.setItem(choiceKey(userId), choice)
  } catch {
    // Sin almacenamiento: se vuelve a preguntar la próxima vez.
  }
}

export const SW_PATH = '/sw.js'
/** Mensaje de `public/sw.js` al tocar una notificación con la app abierta. */
export const OPEN_MESSAGE = 'dentro:abrir'

const hasPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Lo que permite este dispositivo, sin saber todavía si están activas. */
export function pushSupport(): Exclude<PushState, 'on'> {
  const device = currentDevice()
  if (device === 'desktop') return 'unsupported'
  if (device === 'ios' && installState() !== 'running') return 'needs-app'
  if (!hasPush()) return 'unsupported'
  return Notification.permission === 'denied' ? 'blocked' : 'off'
}

/** La suscripción de este navegador, si existe. No registra nada. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!hasPush()) return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** Ruta interna segura para abrir desde una notificación. */
export function safePath(path: string | null): string {
  if (!path || !path.startsWith('/')) return '/'
  const url = new URL(path, window.location.origin)
  return url.origin === window.location.origin && url.pathname !== '/abrir' ? url.pathname + url.search : '/'
}
