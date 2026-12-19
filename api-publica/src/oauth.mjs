// El servidor de autorización del MCP remoto (change `add-remote-mcp`, design §2; ADR-006 D-2, D-12). Traduce HTTP a
// las cuatro `api.oauth_*` de la base (0116) y devuelve su `{status, body}` tal cual. Quién es, qué cliente vale, qué
// dirección de vuelta casa, el PKCE y el refresco rotatorio los decide la base. Aquí solo: forma de la petición, topes,
// que `resource` sea este servidor (RFC 8707) y que una redirección nunca vaya a un sitio que la base no haya validado.
//
// Nunca se registran códigos, testigos, verificadores, `state` ni el cuerpo: solo la función y el código de error.
import { CABECERAS_SEGURAS, json, leerCuerpo, tipoDe } from './comun.mjs'

export const MAX_OAUTH = 16 * 1024
export const ALCANCE = 'mcp:read'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Las direcciones de vuelta que admite la base (`app.oauth_redirect_allowed`, 0116), repetidas aquí: si la base dijera
// por error que se puede redirigir a otra, el servidor tampoco lo hace.
const VUELTA_PERMITIDA = /^(https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback|http:\/\/(localhost|127\.0\.0\.1)(:[0-9]{1,5})?\/callback)$/
// RFC 6749 §4.1.2.1 y RFC 8707 §2: los únicos `error` que vuelven al cliente desde /authorize.
const ERRORES_AUTORIZACION = new Set([
  'invalid_request', 'unauthorized_client', 'access_denied', 'unsupported_response_type', 'invalid_scope',
  'server_error', 'temporarily_unavailable', 'invalid_target',
])
const PARAMS_AUTORIZACION = ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'scope', 'state', 'resource']
const PARAMS_TOKEN = ['grant_type', 'code', 'code_verifier', 'redirect_uri', 'client_id', 'refresh_token', 'resource']
const CAMPOS_REGISTRO = ['client_name', 'redirect_uris', 'token_endpoint_auth_method', 'grant_types', 'response_types']
const MAX_VALOR = 2048

/** RFC 9728. `scopes_supported` sin `offline_access`: el refresco no es un requisito del recurso (MCP 2026-07-28). */
export function metadatosRecurso(publicUrl) {
  return {
    resource: `${publicUrl}/mcp`,
    authorization_servers: [publicUrl],
    scopes_supported: [ALCANCE],
    bearer_methods_supported: ['header'],
    resource_name: 'Bearingworld.io',
  }
}

/**
 * RFC 8414. Sin `client_id_metadata_document_supported`: no hay CIMD y, sin anunciarlo, Claude usa DCR (design §2.2).
 * Sin `authorization_response_iss_parameter_supported` (RFC 9207): anunciarlo obliga a que la vuelta con el código, que
 * la construye la web (5.2), lleve `iss`; se activa cuando las dos lo lleven (design §2.2).
 */
export function metadatosServidor(publicUrl) {
  return {
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}/authorize`,
    token_endpoint: `${publicUrl}/token`,
    registration_endpoint: `${publicUrl}/register`,
    revocation_endpoint: `${publicUrl}/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [ALCANCE, 'offline_access'],
  }
}

/** ¿Es `valor` este servidor MCP? Mismo origen (esquema y dominio sin distinguir mayúsculas) y camino `/mcp`, sin más. */
export function esEsteRecurso(valor, publicUrl) {
  if (typeof valor !== 'string') return false
  try {
    const u = new URL(valor)
    return u.origin === publicUrl && u.pathname === '/mcp' && !u.search && !u.hash && !u.username && !u.password
      && !valor.includes('#') && !valor.includes('?')
  } catch {
    return false
  }
}

/** `error_description` solo admite ASCII visible sin `"` ni `\` (RFC 6749 §4.1.2.1). */
export function descripcionAscii(texto) {
  return String(texto ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x21\x23-\x5b\x5d-\x7e]/g, '')
    .slice(0, 300)
}

const MENSAJES_PAGINA = {
  cliente: 'La aplicación que te ha traído hasta aquí no está registrada en Bearingworld.io, o la dirección a la que quiere volver no es la que registró. Por seguridad no se te devuelve a ella.',
  peticion: 'La petición de conexión no tiene la forma esperada. Por seguridad no se te devuelve a la aplicación.',
  metodo: 'Esta dirección solo se abre desde el enlace que genera tu IA.',
  caida: 'Bearingworld.io no puede atender la conexión ahora mismo.',
}

/** Página mínima de error. Textos fijos: no refleja nada de la petición. */
function pagina(status, clave) {
  const cuerpo = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bearingworld.io · No se puede conectar</title></head>
<body><main><h1>No se puede conectar la IA</h1><p>${MENSAJES_PAGINA[clave]}</p>
<p>Vuelve a tu IA e inicia la conexión de nuevo. Si se repite, avisa a la persona que administra Bearingworld.io en tu empresa.</p></main></body></html>`
  return new Response(cuerpo, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', ...CABECERAS_SEGURAS, ...(status === 405 ? { allow: 'GET' } : {}) },
  })
}

const redirigir = (destino) => new Response(null, { status: 302, headers: { location: destino, ...CABECERAS_SEGURAS } })

/** Parámetros de un cuerpo `x-www-form-urlencoded` o JSON. `null` si no tiene la forma: repetidos, no texto o no objeto. */
function leerParametros(tipo, texto) {
  const out = {}
  if (tipo === 'application/x-www-form-urlencoded') {
    for (const [k, v] of new URLSearchParams(texto)) {
      if (Object.hasOwn(out, k)) return null
      out[k] = v
    }
    return out
  }
  let cuerpo
  try {
    cuerpo = JSON.parse(texto || '{}')
  } catch {
    return null
  }
  if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return null
  for (const [k, v] of Object.entries(cuerpo)) {
    if (typeof v !== 'string') return null
    out[k] = v
  }
  return out
}

const elegir = (params, claves) => Object.fromEntries(claves.filter((k) => Object.hasOwn(params, k)).map((k) => [k, params[k]]))

/**
 * @param {object} deps
 * @param {(fn: 'register'|'authorize'|'token'|'revoke', params: object) => Promise<{status: number, body: object, redirect?: boolean}>} deps.oauth
 * @param {string} deps.publicUrl  Origen público del servidor (issuer), sin barra final.
 * @param {string} deps.webUrl     Origen de la web, donde vive `/conectar-ia`.
 * @param {(linea: string) => void} deps.registrar
 * @returns {Record<string, (request: Request) => Promise<Response>>} Las rutas, por camino exacto.
 */
export function crearOAuth({ oauth, publicUrl, webUrl, registrar }) {
  const recurso = metadatosRecurso(publicUrl)
  const servidor = metadatosServidor(publicUrl)
  const publico = { 'cache-control': 'public, max-age=300' }

  async function base(fn, params) {
    try {
      const r = await oauth(fn, params)
      if (!r || !Number.isInteger(r.status) || r.status < 200 || r.status > 599 || typeof r.body !== 'object') {
        throw Object.assign(new Error('respuesta sin forma'), { code: 'forma' })
      }
      return r
    } catch (e) {
      registrar(`oauth ${fn}: fallo ${typeof e?.code === 'string' ? e.code : e?.name || 'desconocido'}`)
      return null
    }
  }

  const caida = () => json(503, { error: 'temporarily_unavailable', error_description: 'Vuelve a intentarlo en unos segundos.' }, { 'retry-after': '5' })
  const metodo = (permitido) => json(405, { error: 'invalid_request', error_description: `Solo ${permitido}.` }, { allow: permitido })

  // POST con cuerpo pequeño, del tipo que toque. Devuelve los parámetros o la respuesta de error.
  async function cuerpoOAuth(request, tipos) {
    if (request.method !== 'POST') return { error: metodo('POST') }
    const tipo = tipoDe(request)
    if (!tipos.includes(tipo)) {
      return { error: json(415, { error: 'invalid_request', error_description: `El cuerpo va en ${tipos.join(' o ')}.` }) }
    }
    const c = await leerCuerpo(request, MAX_OAUTH)
    if (!c.ok) return { error: json(413, { error: 'invalid_request', error_description: 'El cuerpo pasa de 16 KiB.' }) }
    return { tipo, texto: c.texto }
  }

  async function registrarCliente(request) {
    const c = await cuerpoOAuth(request, ['application/json'])
    if (c.error) return c.error
    let meta
    try {
      meta = JSON.parse(c.texto)
    } catch {
      meta = null
    }
    if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) {
      return json(400, { error: 'invalid_client_metadata', error_description: 'El registro es un objeto JSON.' })
    }
    const r = await base('register', elegir(meta, CAMPOS_REGISTRO))
    return r ? json(r.status, r.body) : caida()
  }

  async function autorizar(request) {
    if (request.method !== 'GET') return pagina(405, 'metodo')
    const q = new URL(request.url).searchParams
    const vistos = new Set()
    for (const [k, v] of q) {
      // Un parámetro repetido (RFC 6749 §3.1) o desmesurado: no se sabe a quién devolver, así que no se devuelve.
      if (vistos.has(k) || v.length > MAX_VALOR) return pagina(400, 'peticion')
      vistos.add(k)
    }
    const p = elegir(Object.fromEntries(q), PARAMS_AUTORIZACION)

    // Lo que el servidor comprueba antes que la base. Para saber si el error puede volver al cliente se le pregunta a la
    // base solo por el cliente y la dirección: sin response_type, contesta `redirect: true` si los dos casan y no guarda
    // nada (0116, `api.oauth_authorize`).
    let propio = null
    if (Object.hasOwn(p, 'resource') && !esEsteRecurso(p.resource, publicUrl)) {
      propio = ['invalid_target', `resource tiene que ser ${publicUrl}/mcp.`]
    } else if (Object.hasOwn(p, 'code_challenge_method') && p.code_challenge_method !== 'S256') {
      propio = ['invalid_request', 'PKCE es obligatorio, con code_challenge_method=S256.']
    }
    const r = await base('authorize', propio ? elegir(p, ['client_id', 'redirect_uri']) : p)
    if (!r) return pagina(503, 'caida')

    if (!propio && r.status === 200 && UUID.test(String(r.body?.request_id ?? ''))) {
      return redirigir(`${webUrl}/conectar-ia?request=${encodeURIComponent(r.body.request_id.toLowerCase())}`)
    }
    // RFC 6749 §4.1.2.1: con un cliente o una dirección que no casan, nunca se redirige.
    if (r.redirect !== true || typeof p.redirect_uri !== 'string' || !VUELTA_PERMITIDA.test(p.redirect_uri)) {
      return pagina(400, 'cliente')
    }
    const [codigo, descripcion] = propio ?? [r.body?.error, r.body?.error_description]
    const destino = new URL(p.redirect_uri)
    destino.searchParams.set('error', ERRORES_AUTORIZACION.has(codigo) ? codigo : 'invalid_request')
    const d = descripcionAscii(descripcion)
    if (d) destino.searchParams.set('error_description', d)
    if (Object.hasOwn(p, 'state')) destino.searchParams.set('state', p.state)
    return redirigir(destino.href)
  }

  async function token(request) {
    const c = await cuerpoOAuth(request, ['application/x-www-form-urlencoded', 'application/json'])
    if (c.error) return c.error
    const sinCache = { pragma: 'no-cache' }
    const params = leerParametros(c.tipo, c.texto)
    if (!params) return json(400, { error: 'invalid_request', error_description: 'Parámetros repetidos o con otra forma.' }, sinCache)
    const p = elegir(params, PARAMS_TOKEN)
    if (Object.hasOwn(p, 'resource') && !esEsteRecurso(p.resource, publicUrl)) {
      return json(400, { error: 'invalid_target', error_description: `resource tiene que ser ${publicUrl}/mcp.` }, sinCache)
    }
    const r = await base('token', p)
    return r ? json(r.status, r.body, sinCache) : caida()
  }

  async function revocar(request) {
    const c = await cuerpoOAuth(request, ['application/x-www-form-urlencoded', 'application/json'])
    if (c.error) return c.error
    const params = leerParametros(c.tipo, c.texto)
    if (!params || typeof params.token !== 'string' || params.token === '') {
      return json(400, { error: 'invalid_request', error_description: 'Falta token.' })
    }
    const r = await base('revoke', elegir(params, ['token', 'client_id']))
    return r ? json(r.status, r.body) : caida()
  }

  const documento = (doc) => async (request) =>
    request.method === 'GET' || request.method === 'HEAD' ? json(200, doc, publico) : metodo('GET')

  return {
    '/.well-known/oauth-protected-resource/mcp': documento(recurso),
    '/.well-known/oauth-protected-resource': documento(recurso),
    '/.well-known/oauth-authorization-server': documento(servidor),
    '/register': registrarCliente,
    '/authorize': autorizar,
    '/token': token,
    '/revoke': revocar,
  }
}
