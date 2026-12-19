// La API pública, sin nada que decidir: traduce HTTP a una llamada a `api.call` (0113) y devuelve lo que
// conteste la base. Quién es, qué puede, cuánto y si la petición ya se atendió se resuelve allí, en una
// sola transacción. Aquí solo se comprueba la forma de la petición.

const MAX_BYTES = 4 * 1024 * 1024
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'

const texto = (v) => v
const entero = (v) => (/^\d{1,9}$/.test(v) ? Number(v) : v)

/** Cada ruta: método, camino, operación de `api.call` y de dónde salen sus argumentos. */
export const RUTAS = [
  { metodo: 'GET', camino: '/v1/me', op: 'me' },
  { metodo: 'GET', camino: '/v1/search', op: 'search', query: { ref: texto, brand: texto, min_quantity: entero, limit: entero } },
  { metodo: 'GET', camino: '/v1/orders', op: 'orders.list', query: { changed_since: texto, limit: entero } },
  { metodo: 'GET', camino: '/v1/orders/{id}', op: 'orders.get' },
  {
    metodo: 'PUT', camino: '/v1/orders/{id}/customer-order-number', op: 'orders.number',
    cuerpo: ['value'], fijos: { field: 'customer_order_number' },
  },
  {
    metodo: 'PUT', camino: '/v1/orders/{id}/shipment-number', op: 'orders.number',
    cuerpo: ['value'], fijos: { field: 'shipment_number' },
  },
  { metodo: 'POST', camino: '/v1/orders/{id}/deliver', op: 'orders.deliver', cuerpo: [] },
  { metodo: 'GET', camino: '/v1/inquiries', op: 'inquiries.list', query: { changed_since: texto, limit: entero } },
  { metodo: 'POST', camino: '/v1/inquiries', op: 'inquiries.create', cuerpo: ['line_id', 'circle_id', 'quantity'] },
  { metodo: 'POST', camino: '/v1/inquiries/{id}/no-stock', op: 'inquiries.no_stock', cuerpo: [] },
  { metodo: 'GET', camino: '/v1/offers', op: 'offers.list', query: { changed_since: texto, limit: entero } },
  // Existe para contestar que no: aceptar es de una persona (ADR-006 D-4).
  { metodo: 'POST', camino: '/v1/offers/{id}/accept', op: 'offers.accept', cuerpo: [] },
  { metodo: 'PUT', camino: '/v1/inventory/lines', op: 'inventory.upsert', cuerpo: ['lines'] },
  { metodo: 'GET', camino: '/v1/events', op: 'events.list', query: { cursor: texto, limit: entero } },
].map((r) => ({
  ...r,
  patron: new RegExp('^' + r.camino.replace('{id}', `(${UUID})`) + '$'),
}))

function responder(status, body, cabeceras = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...cabeceras,
    },
  })
}

const error = (status, code, message, cabeceras) => responder(status, { error: { code, message } }, cabeceras)

async function leerCuerpo(request) {
  if (!request.body) return ''
  const trozos = []
  let total = 0
  for await (const trozo of request.body) {
    total += trozo.byteLength
    if (total > MAX_BYTES) return null
    trozos.push(trozo)
  }
  return Buffer.concat(trozos).toString('utf8')
}

/**
 * @param {object} deps
 * @param {(secreto: string, op: string, clave: string | null, args: object) => Promise<{status: number, body: unknown, replayed?: boolean}>} deps.llamar
 * @param {object} deps.openapi  El contrato, servido en /v1/openapi.json.
 * @param {string} [deps.clavePublicaWebhooks]  `whpk_…`, servida en /v1/webhook-key.
 * @param {(linea: string) => void} [deps.registrar]
 */
export function crearManejador({ llamar, openapi, clavePublicaWebhooks, registrar = (l) => console.error(l) }) {
  return async function manejar(request) {
    const url = new URL(request.url)
    const camino = url.pathname

    if (request.method === 'GET' && camino === '/v1/openapi.json') return responder(200, openapi)
    if (request.method === 'GET' && camino === '/v1/webhook-key') {
      return clavePublicaWebhooks
        ? responder(200, { algorithm: 'ed25519', public_key: clavePublicaWebhooks })
        : error(404, 'not_found', 'Esta instalación no envía avisos.')
    }

    let ruta = null
    let id = null
    const metodos = []
    for (const r of RUTAS) {
      const m = r.patron.exec(camino)
      if (!m) continue
      metodos.push(r.metodo)
      if (r.metodo === request.method) {
        ruta = r
        id = m[1] ?? null
      }
    }
    if (!ruta) {
      return metodos.length
        ? error(405, 'method_not_allowed', 'Esa dirección no admite ese método.', { allow: metodos.join(', ') })
        : error(404, 'not_found', 'Esa dirección no existe en la API.')
    }

    const bearer = /^Bearer ([\x21-\x7e]{1,512})$/i.exec(request.headers.get('authorization') ?? '')
    if (!bearer) return error(401, 'unauthorized', 'Credencial no válida.', { 'www-authenticate': 'Bearer' })
    // Separación de audiencias (RFC 8707): lo que emite el servidor de autorización del MCP (acceso `rwat_`, refresco
    // `rwrt_`, código `rwc_`) vale solo en /mcp. Se rechaza aquí, sin llegar a la base, que no distingue la ruta.
    if (/^rw(at|rt|c)_/.test(bearer[1])) {
      return error(401, 'invalid_token', 'Ese testigo es de un agente de IA conectado por MCP: solo vale en /mcp.', {
        'www-authenticate': 'Bearer error="invalid_token"',
      })
    }

    const args = { ...ruta.fijos }
    if (id) args.id = id.toLowerCase()

    const permitidos = ruta.query ?? {}
    for (const [k, v] of url.searchParams) {
      if (!Object.hasOwn(permitidos, k) || k in args) {
        return error(422, 'invalid_request', `Parámetro no admitido o repetido: ${k.slice(0, 64)}.`)
      }
      args[k] = permitidos[k](v)
    }

    if (ruta.cuerpo) {
      const crudo = await leerCuerpo(request)
      if (crudo === null) return error(413, 'payload_too_large', 'El cuerpo pasa de 4 MiB.')
      let cuerpo = {}
      if (crudo.trim() !== '') {
        if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
          return error(415, 'unsupported_media_type', 'El cuerpo va en application/json.')
        }
        try {
          cuerpo = JSON.parse(crudo)
        } catch {
          return error(400, 'invalid_json', 'El cuerpo no es JSON válido.')
        }
        if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
          return error(422, 'invalid_request', 'El cuerpo es un objeto JSON.')
        }
      }
      for (const k of Object.keys(cuerpo)) {
        if (!ruta.cuerpo.includes(k)) return error(422, 'invalid_request', `Campo no admitido: ${k.slice(0, 64)}.`)
        args[k] = cuerpo[k]
      }
    }

    const clave = ruta.metodo === 'GET' ? null : request.headers.get('idempotency-key')

    try {
      const res = await llamar(bearer[1], ruta.op, clave, args)
      const cabeceras = {}
      if (res.replayed) cabeceras['idempotent-replayed'] = 'true'
      if (res.status === 401) cabeceras['www-authenticate'] = 'Bearer'
      if (res.status === 429) cabeceras['retry-after'] = '300'
      return responder(res.status, res.body, cabeceras)
    } catch (e) {
      const estado = typeof e?.code === 'string' ? e.code : ''
      if (/^22/.test(estado)) return error(422, 'invalid_request', 'Algún campo no tiene el formato esperado.')
      // Solo el código: el mensaje de la base puede llevar valores de la petición.
      registrar(`api ${ruta.op}: fallo ${estado || e?.name || 'desconocido'}`)
      return error(503, 'unavailable', 'La API no puede atender ahora. Repite la petición con la misma Idempotency-Key.', {
        'retry-after': '5',
      })
    }
  }
}
