// Errores de Supabase traducidos a español, sin revelar si una cuenta existe
// (anti-enumeración) ni detalles técnicos. Origen: core-base (Realt-In).

type ErrorLike = { message?: string | undefined; code?: string | undefined; status?: number | undefined; name?: string | undefined } | null | undefined

const GENERIC = 'Ocurrió un problema. Inténtalo de nuevo en unos minutos.'

export function authErrorMessage(error: ErrorLike): string {
  if (!error) return GENERIC
  const code = error.code ?? ''
  const msg = (error.message ?? '').toLowerCase()

  if (error.status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || msg.includes('rate limit')) {
    return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.'
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.'
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada y la carpeta de spam.'
  }
  if (code === 'weak_password' || msg.includes('password should')) {
    return 'La contraseña no es lo bastante segura. Usa una más larga o variada.'
  }
  if (code === 'same_password') {
    return 'La nueva contraseña debe ser distinta de la actual.'
  }
  if (code === 'email_address_invalid' || msg.includes('invalid format') || (msg.includes('email address') && msg.includes('invalid'))) {
    return 'Revisa que el correo esté bien escrito.'
  }
  if (code === 'email_address_not_authorized' || msg.includes('not authorized')) {
    return 'Por ahora no podemos enviar correos a esa dirección. Escríbenos a soporte.'
  }
  if (code === 'signup_disabled') {
    return 'El registro de cuentas está cerrado por ahora.'
  }
  if (code === 'session_expired' || code === 'refresh_token_not_found' || msg.includes('jwt expired')) {
    return 'Tu sesión expiró. Vuelve a iniciar sesión.'
  }
  if (error.name === 'AuthRetryableFetchError' || msg.includes('failed to fetch') || msg.includes('network')) {
    return 'No pudimos conectar con el servidor. Revisa tu conexión a internet.'
  }
  return GENERIC
}

/** Errores de las RPC del núcleo (SQLSTATE definidos en la migración 20261115000100). */
export function clinicErrorMessage(error: ErrorLike): string {
  switch (error?.code) {
    case 'DL001':
      // Límite del plan (0051): la base trae el texto para la clínica.
      return planLimitMessage(error)
    case '23505':
      return 'Esa dirección ya la usa otra clínica. Prueba con otra.'
    case '23514':
      return 'Revisa los datos: el nombre debe tener entre 2 y 120 caracteres y la dirección no puede estar reservada.'
    case 'P0001':
      return 'Ya tienes una clínica registrada.'
    case '28000':
      return 'Tu sesión expiró. Vuelve a entrar.'
    case '42501':
      return 'No tienes permiso para hacer este cambio.'
    default:
      return authErrorMessage(error)
  }
}

/** Mensaje para errores de RPC con textos propios por caso. */
export function rpcErrorMessage(error: ErrorLike, messages: { duplicate?: string; invalid?: string } = {}): string {
  switch (error?.code) {
    case '23505':
      return messages.duplicate ?? 'Ese nombre ya existe.'
    case '23514':
    case '22023':
      return messages.invalid ?? 'Revisa los datos.'
    default:
      return clinicErrorMessage(error)
  }
}

/** Límite del plan (DL001): el texto viene de la base; se suma cómo pedir más. */
export function planLimitMessage(error: ErrorLike): string {
  const base = (error?.message ?? '').trim() || 'Llegaste al límite de tu plan.'
  return `${base} Escríbenos y lo activamos.`
}
