/**
 * M15-B1: al iniciar sesión, el superadmin entra a dentro - Admin. La pantalla de acceso deja
 * una marca de una sola vez; el panel de la clínica la lee al cargar y la borra.
 */
const KEY = 'dentro.freshLogin'

export function markFreshLogin() {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    // Sin sessionStorage (modo privado estricto): entra a Inicio como siempre.
  }
}

export function peekFreshLogin(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function clearFreshLogin() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // nada
  }
}
