// Lo que comparten el servidor de autorización y el MCP: respuestas con cabeceras de seguridad, lectura del cuerpo con
// tope y el tipo de contenido. Sin dependencias.

export const CABECERAS_SEGURAS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
}

export function json(status, body, cabeceras = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }),
      ...CABECERAS_SEGURAS,
      ...cabeceras,
    },
  })
}

/** El tipo de contenido sin parámetros, en minúsculas; cadena vacía si no viene. */
export const tipoDe = (request) => (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()

/**
 * Lee el cuerpo entero sin pasar de `max` bytes. `{ ok: true, texto }` o `{ ok: false }` si pasa del tope. Mira antes
 * `Content-Length` para no leer de más.
 */
export async function leerCuerpo(request, max) {
  const declarado = Number(request.headers.get('content-length'))
  if (Number.isFinite(declarado) && declarado > max) return { ok: false }
  if (!request.body) return { ok: true, texto: '' }
  const trozos = []
  let total = 0
  for await (const trozo of request.body) {
    total += trozo.byteLength
    if (total > max) return { ok: false }
    trozos.push(trozo)
  }
  return { ok: true, texto: Buffer.concat(trozos).toString('utf8') }
}

/** Un origen https (o http en la propia máquina), sin camino, consulta ni credenciales. Devuelve `URL.origin`. */
export function origenSeguro(valor, nombre) {
  let u
  try {
    u = new URL(valor)
  } catch {
    throw new Error(`${nombre} no es una URL.`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local))) throw new Error(`${nombre} tiene que ser https.`)
  if (u.pathname !== '/' || u.search || u.hash || u.username || u.password) {
    throw new Error(`${nombre} es solo el origen (esquema, dominio y puerto), sin camino.`)
  }
  return u.origin
}
