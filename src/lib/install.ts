// Instalar dentro en la pantalla de inicio (M16-A). Va por dispositivo, no por clínica.
//
// - Android y computadora (Chrome, Edge): el navegador avisa con `beforeinstallprompt` y el
//   botón abre su confirmación. Hay que escucharlo desde que carga la página (main.tsx).
// - iPhone y iPad: Apple no deja que una página se instale sola; se muestran los pasos.

export type Device = 'ios' | 'android' | 'desktop'
/** `running`: ya se abrió como app · `installed`: instalada en este dispositivo · `ready`: el botón la instala · `steps`: se explican los pasos. */
export type InstallState = 'running' | 'installed' | 'ready' | 'steps'

type InstallPrompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** `browser`: lo avisó el navegador · `person`: lo marcó la persona. */
export const INSTALLED_KEY = 'dentro.instalada'
export const BANNER_KEY = 'dentro.instalar-luego'

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
let pending: InstallPrompt | null = null

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // Sin almacenamiento: no se recuerda.
  }
}

export function deviceOf(userAgent: string, touchPoints = 0): Device {
  // El iPad se presenta como Mac, pero con pantalla táctil.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'ios'
  return /Android/.test(userAgent) ? 'android' : 'desktop'
}
export const currentDevice = () => deviceOf(navigator.userAgent, navigator.maxTouchPoints)

/** Navegador dentro de otra app (Instagram, Facebook, WhatsApp): ahí no se puede instalar. */
export const isInAppBrowser = (userAgent: string) => /FBAN|FBAV|Instagram|WhatsApp|; wv\)/.test(userAgent)

function isRunningAsApp(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as { standalone?: boolean }).standalone === true
}

/**
 * Abierta como app en el celular no se acerca con los dedos ni con doble toque, como las demás
 * apps. En el navegador el zoom se conserva, porque hay quien lo necesita para leer.
 */
export function lockAppZoom(): () => void {
  if (!isRunningAsApp() || currentDevice() === 'desktop') return () => {}
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
  document.documentElement.style.touchAction = 'pan-x pan-y'
  // Safari avisa del gesto de dos dedos con su propio evento.
  const stop = (e: Event) => e.preventDefault()
  document.addEventListener('gesturestart', stop)
  return () => {
    document.removeEventListener('gesturestart', stop)
    document.documentElement.style.touchAction = ''
  }
}

export function installState(): InstallState {
  if (isRunningAsApp()) return 'running'
  if (read(INSTALLED_KEY)) return 'installed'
  return pending ? 'ready' : 'steps'
}

export const bannerHidden = () => read(BANNER_KEY) === '1'

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Se llama una vez al arrancar. Devuelve cómo apagarlo (lo usan las pruebas). */
export function watchInstall(): () => void {
  const onPrompt = (e: Event) => {
    e.preventDefault() // sin el aviso del navegador: la invitación es nuestro botón
    pending = e as InstallPrompt
    // El navegador solo lo ofrece si no está instalada: si la quitaron, se vuelve a ofrecer.
    if (read(INSTALLED_KEY) === 'browser') write(INSTALLED_KEY, null)
    notify()
  }
  const onInstalled = () => {
    pending = null
    write(INSTALLED_KEY, 'browser')
    notify()
  }
  window.addEventListener('beforeinstallprompt', onPrompt)
  window.addEventListener('appinstalled', onInstalled)
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt)
    window.removeEventListener('appinstalled', onInstalled)
    pending = null
  }
}

/** Abre la confirmación del navegador. `false` si no se pudo: se muestran los pasos. */
export async function promptInstall(): Promise<boolean> {
  const event = pending
  if (!event) return false
  pending = null // cada aviso del navegador sirve una sola vez
  try {
    await event.prompt()
    await event.userChoice
    return true
  } catch {
    return false
  } finally {
    notify()
  }
}

/** La persona marca que ya la tiene (en iPhone el navegador no avisa). */
export function markInstalled(on: boolean) {
  write(INSTALLED_KEY, on ? 'person' : null)
  notify()
}

export function hideBanner() {
  write(BANNER_KEY, '1')
  notify()
}

export type InstallStep = { text: string; icon?: 'compartir' | 'agregar' | 'menuVertical' }

/** Pasos para instalar a mano. */
export function installSteps(device: Device, inApp = false): InstallStep[] {
  if (device === 'desktop') {
    return [
      { text: 'En tu celular, abre app.dentro.mx y entra con tu cuenta.' },
      { text: 'En Inicio, toca «Instalar».' },
      { text: 'Sigue los pasos que te muestra.' },
    ]
  }
  const first: InstallStep[] = inApp ? [{ text: `Abre app.dentro.mx en ${device === 'ios' ? 'Safari' : 'Chrome'}. Desde aquí no se puede instalar.` }] : []
  if (device === 'ios') {
    return [
      ...first,
      { text: 'Toca Compartir. Si no lo ves, toca primero el botón de los tres puntos.', icon: 'compartir' },
      { text: 'Baja y toca «Agregar a inicio».', icon: 'agregar' },
      { text: 'Si aparece «Abrir como app web», déjalo activado. Toca «Agregar».' },
      { text: 'Abre dentro desde su icono y entra con tu cuenta.' },
    ]
  }
  return [
    ...first,
    { text: 'Abre el menú del navegador.', icon: 'menuVertical' },
    { text: 'Toca «Instalar app» o «Agregar a la pantalla principal».', icon: 'agregar' },
    { text: 'Confirma y abre dentro desde su icono.' },
  ]
}
