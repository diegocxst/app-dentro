// Orígenes permitidos de las Edge Functions (CORS).
//
// El secreto SITE_URL puede traer una lista separada por comas, p. ej.
// «https://app.dentro.mx,http://localhost:5173». La primera es la dirección pública.
// Se responde con el origen de la llamada solo si está en la lista; si no (o si la
// llamada no trae Origin), con la primera, y el navegador bloquea a cualquier otro sitio.

/** Lista de direcciones de SITE_URL, sin espacios ni «/» final. */
export function parseSiteUrls(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s.length > 0)
}

/** Origen con el que se responde a esta llamada. */
export function pickOrigin(req: Request, sites: string[]): string {
  const origin = req.headers.get('Origin')
  if (origin && sites.includes(origin)) return origin
  return sites[0] ?? ''
}
