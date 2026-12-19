// El servidor de autorización del MCP remoto (change `add-remote-mcp`, tareas 4.1 y 4.3), con la base simulada.
// Metadatos, registro, /authorize (y que nunca redirige a donde la base no validó), /token, /revoke, topes y registro
// sin secretos. Lo que decide la base (PKCE, códigos de un uso, refresco rotatorio) se prueba en supabase/tests/38.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearServidorPublico } from '../src/servidor.mjs'
import { leerOpenapi } from '../src/local.mjs'
import { descripcionAscii, esEsteRecurso } from '../src/oauth.mjs'

const PUBLICA = 'https://mcp.ringworld.test'
const WEB = 'https://web.ringworld.test'
const CLIENTE = '0b1e5a3c-1111-4222-8333-444455556666'
const PETICION = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const VUELTA = 'https://claude.ai/api/mcp/auth_callback'
const RETO = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
const CODIGO = 'rwc_' + 'c3'.repeat(32)
const REFRESCO = 'rwrt_' + 'b2'.repeat(32)
const ACCESO = 'rwat_' + 'a1'.repeat(32)

function montar(respuestas = {}) {
  const llamadas = []
  const registro = []
  const manejar = crearServidorPublico({
    openapi: leerOpenapi(),
    registrar: (l) => registro.push(l),
    llamar: async (...a) => { llamadas.push(['call', ...a]); return { status: 200, body: {} } },
    mcp: { publicUrl: PUBLICA, webUrl: WEB, origenes: [] },
    oauth: async (fn, params) => {
      llamadas.push([fn, params])
      const r = respuestas[fn]
      if (r instanceof Error) throw r
      return typeof r === 'function' ? r(params) : r ?? { status: 200, body: {} }
    },
  })
  const pedir = async (metodo, camino, { cuerpo, tipo, cabeceras = {} } = {}) => {
    const r = await manejar(new Request(`http://interno${camino}`, {
      method: metodo,
      redirect: 'manual',
      headers: { ...(tipo ? { 'content-type': tipo } : {}), ...cabeceras },
      body: cuerpo,
    }))
    const texto = await r.text()
    let datos = null
    try { datos = JSON.parse(texto) } catch { /* HTML o vacío */ }
    return { status: r.status, cabeceras: r.headers, texto, datos }
  }
  return { pedir, llamadas, registro }
}

const consulta = (p) => '/authorize?' + new URLSearchParams(p).toString()
const autorizacion = (extra = {}) => ({
  client_id: CLIENTE, redirect_uri: VUELTA, response_type: 'code', code_challenge: RETO, code_challenge_method: 'S256',
  scope: 'mcp:read offline_access', state: 'estado-1', resource: `${PUBLICA}/mcp`, ...extra,
})

// ── Metadatos ────────────────────────────────────────────────────────────────────────────────────────────────

test('metadatos del recurso (RFC 9728), en la ruta con /mcp y en la raíz: resource exacto y el servidor de autorización', async () => {
  const { pedir, llamadas } = montar()
  for (const camino of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
    const r = await pedir('GET', camino)
    assert.equal(r.status, 200)
    assert.deepEqual(r.datos, {
      resource: `${PUBLICA}/mcp`, authorization_servers: [PUBLICA], scopes_supported: ['mcp:read'],
      bearer_methods_supported: ['header'], resource_name: 'Bearingworld.io',
    })
  }
  assert.equal(llamadas.length, 0)
})

test('metadatos del servidor (RFC 8414): solo code, S256, clientes públicos, mcp:read y offline_access, y sin CIMD', async () => {
  const { pedir } = montar()
  const r = await pedir('GET', '/.well-known/oauth-authorization-server')
  assert.equal(r.status, 200)
  const m = r.datos
  assert.equal(m.issuer, PUBLICA)
  assert.equal(m.authorization_endpoint, `${PUBLICA}/authorize`)
  assert.equal(m.token_endpoint, `${PUBLICA}/token`)
  assert.equal(m.registration_endpoint, `${PUBLICA}/register`)
  assert.equal(m.revocation_endpoint, `${PUBLICA}/revoke`)
  assert.deepEqual(m.response_types_supported, ['code'])
  assert.deepEqual(m.grant_types_supported, ['authorization_code', 'refresh_token'])
  assert.deepEqual(m.code_challenge_methods_supported, ['S256'])
  assert.deepEqual(m.token_endpoint_auth_methods_supported, ['none'])
  assert.deepEqual(m.scopes_supported, ['mcp:read', 'offline_access'])
  assert.ok(!Object.hasOwn(m, 'client_id_metadata_document_supported'))
  assert.ok(!Object.hasOwn(m, 'authorization_response_iss_parameter_supported'))
  assert.equal((await pedir('POST', '/.well-known/oauth-authorization-server')).status, 405)
  assert.equal((await pedir('GET', '/.well-known/openid-configuration')).status, 404)
})

// ── Registro ─────────────────────────────────────────────────────────────────────────────────────────────────

test('/register: JSON, solo los campos de RFC 7591 que usa la base, y la respuesta de la base tal cual', async () => {
  const { pedir, llamadas } = montar({ register: { status: 201, body: { client_id: CLIENTE, redirect_uris: [VUELTA] } } })
  const r = await pedir('POST', '/register', {
    tipo: 'application/json',
    cuerpo: JSON.stringify({ client_name: 'Claude', redirect_uris: [VUELTA], token_endpoint_auth_method: 'none', application_type: 'web', logo_uri: 'https://x/y.png' }),
  })
  assert.equal(r.status, 201)
  assert.equal(r.datos.client_id, CLIENTE)
  assert.equal(r.cabeceras.get('cache-control'), 'no-store')
  assert.deepEqual(llamadas, [['register', { client_name: 'Claude', redirect_uris: [VUELTA], token_endpoint_auth_method: 'none' }]])
})

test('/register: otro tipo de contenido 415, más de 16 KiB 413, una lista 400; nada llega a la base', async () => {
  const { pedir, llamadas } = montar()
  assert.equal((await pedir('POST', '/register', { tipo: 'application/x-www-form-urlencoded', cuerpo: 'a=1' })).status, 415)
  assert.equal((await pedir('POST', '/register', { tipo: 'application/json', cuerpo: ' '.repeat(16 * 1024 + 1) })).status, 413)
  const lista = await pedir('POST', '/register', { tipo: 'application/json', cuerpo: '[]' })
  assert.equal(lista.status, 400)
  assert.equal(lista.datos.error, 'invalid_client_metadata')
  assert.equal((await pedir('GET', '/register')).status, 405)
  assert.equal(llamadas.length, 0)
})

test('/register: una dirección de vuelta que la base no admite vuelve como invalid_redirect_uri', async () => {
  const { pedir } = montar({ register: { status: 400, body: { error: 'invalid_redirect_uri', error_description: 'Solo …' } } })
  const r = await pedir('POST', '/register', { tipo: 'application/json', cuerpo: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) })
  assert.equal(r.status, 400)
  assert.equal(r.datos.error, 'invalid_redirect_uri')
})

// ── /authorize ───────────────────────────────────────────────────────────────────────────────────────────────

test('/authorize: con todo en orden, 302 a la pantalla de consentimiento de la web con el id de la petición', async () => {
  const { pedir, llamadas } = montar({ authorize: { status: 200, body: { request_id: PETICION.toUpperCase(), expires_at: 'x' } } })
  const r = await pedir('GET', consulta(autorizacion()))
  assert.equal(r.status, 302)
  assert.equal(r.cabeceras.get('location'), `${WEB}/conectar-ia?request=${PETICION}`)
  assert.equal(r.cabeceras.get('cache-control'), 'no-store')
  assert.deepEqual(llamadas, [['authorize', autorizacion()]])
})

test('/authorize: cliente o dirección que no casan (redirect false): página de error sin redirigir y sin reflejar nada', async () => {
  const { pedir } = montar({ authorize: { status: 400, body: { error: 'invalid_client', error_description: 'Cliente desconocido.' }, redirect: false } })
  const trampa = autorizacion({ redirect_uri: 'https://evil.example/cb?x=<script>alert(1)</script>', state: '"><script>x</script>' })
  const r = await pedir('GET', consulta(trampa))
  assert.equal(r.status, 400)
  assert.equal(r.cabeceras.get('location'), null)
  assert.match(r.cabeceras.get('content-type'), /^text\/html/)
  assert.match(r.cabeceras.get('content-security-policy'), /default-src 'none'/)
  assert.ok(!r.texto.includes('evil.example') && !r.texto.includes('<script>') && !r.texto.includes(CLIENTE))
})

test('/authorize: aunque la base dijera redirect true, a una dirección fuera de la lista no se redirige', async () => {
  const { pedir } = montar({ authorize: { status: 400, body: { error: 'invalid_scope', error_description: 'x' }, redirect: true } })
  for (const uri of ['https://evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'http://localhost:3000/otra', 'javascript:alert(1)']) {
    const r = await pedir('GET', consulta(autorizacion({ redirect_uri: uri })))
    assert.equal(r.status, 400, uri)
    assert.equal(r.cabeceras.get('location'), null, uri)
  }
})

test('/authorize: un error que sí puede volver redirige con error, error_description en ASCII y el state codificado', async () => {
  const { pedir } = montar({ authorize: { status: 400, body: { error: 'invalid_scope', error_description: 'Los alcances son mcp:read y offline_access. Ñandú "x"' }, redirect: true } })
  const vuelta = 'http://127.0.0.1:53280/callback'
  const r = await pedir('GET', consulta(autorizacion({ redirect_uri: vuelta, state: 'a b&c=d\r\nSet-Cookie: x=1' })))
  assert.equal(r.status, 302)
  const l = r.cabeceras.get('location')
  assert.doesNotMatch(l, /[\r\n ]/)
  const u = new URL(l)
  assert.equal(`${u.origin}${u.pathname}`, vuelta)
  assert.equal(u.searchParams.get('error'), 'invalid_scope')
  assert.equal(u.searchParams.get('state'), 'a b&c=d\r\nSet-Cookie: x=1')
  assert.equal(u.searchParams.get('error_description'), 'Los alcances son mcp:read y offline_access. Nandu x')
  assert.equal(descripcionAscii('código "malo" \\ ñ'), 'codigo malo  n')
})

test('/authorize: resource que no es este servidor da invalid_target; solo se pregunta a la base por cliente y dirección', async () => {
  const { pedir, llamadas } = montar({
    authorize: (p) => (Object.hasOwn(p, 'response_type')
      ? { status: 200, body: { request_id: PETICION } }
      : { status: 400, body: { error: 'unsupported_response_type' }, redirect: true }),
  })
  for (const otro of ['https://otro.example/mcp', `${PUBLICA}/v1`, `${PUBLICA}/mcp/`, `${PUBLICA}/mcp?x=1`, `${PUBLICA}`]) {
    const r = await pedir('GET', consulta(autorizacion({ resource: otro })))
    assert.equal(r.status, 302, otro)
    assert.equal(new URL(r.cabeceras.get('location')).searchParams.get('error'), 'invalid_target', otro)
  }
  assert.ok(llamadas.every(([, p]) => Object.keys(p).sort().join() === 'client_id,redirect_uri'))
  assert.ok(esEsteRecurso('HTTPS://MCP.RINGWORLD.TEST/mcp', PUBLICA))
  assert.ok(esEsteRecurso('https://mcp.ringworld.test:443/mcp', PUBLICA))
  assert.ok(!esEsteRecurso(`${PUBLICA}/mcp#`, PUBLICA))
})

test('/authorize: PKCE plain o sin S256 no pasa del servidor aunque la base lo aceptara', async () => {
  const { pedir, llamadas } = montar({
    authorize: (p) => (Object.hasOwn(p, 'response_type')
      ? { status: 200, body: { request_id: PETICION } }
      : { status: 400, body: { error: 'unsupported_response_type' }, redirect: true }),
  })
  for (const metodo of ['plain', 's256', '']) {
    const r = await pedir('GET', consulta(autorizacion({ code_challenge_method: metodo })))
    assert.equal(r.status, 302)
    const u = new URL(r.cabeceras.get('location'))
    assert.equal(`${u.origin}${u.pathname}`, VUELTA, metodo)
    assert.equal(u.searchParams.get('error'), 'invalid_request')
  }
  assert.ok(llamadas.every(([, p]) => !Object.hasOwn(p, 'code_challenge')))
})

test('/authorize: un parámetro repetido o desmesurado da la página de error sin tocar la base; POST, 405', async () => {
  const { pedir, llamadas } = montar()
  const r = await pedir('GET', consulta(autorizacion()) + `&redirect_uri=${encodeURIComponent('https://evil.example/cb')}`)
  assert.equal(r.status, 400)
  assert.equal(r.cabeceras.get('location'), null)
  assert.equal((await pedir('GET', consulta(autorizacion({ state: 'x'.repeat(3000) })))).status, 400)
  assert.equal((await pedir('POST', '/authorize')).status, 405)
  assert.equal(llamadas.length, 0)
})

test('/authorize: si la base no contesta, 503 sin redirigir', async () => {
  const { pedir, registro } = montar({ authorize: Object.assign(new Error(`fallo con ${RETO}`), { code: '08006' }) })
  const r = await pedir('GET', consulta(autorizacion()))
  assert.equal(r.status, 503)
  assert.equal(r.cabeceras.get('location'), null)
  assert.deepEqual(registro, ['oauth authorize: fallo 08006'])
})

// ── /token y /revoke ─────────────────────────────────────────────────────────────────────────────────────────

test('/token: form-urlencoded (y JSON), solo los parámetros de RFC 6749, la respuesta de la base tal cual y sin caché', async () => {
  const par = { access_token: ACCESO, token_type: 'Bearer', expires_in: 3600, refresh_token: REFRESCO, scope: 'mcp:read offline_access' }
  const { pedir, llamadas, registro } = montar({ token: { status: 200, body: par } })
  const forma = new URLSearchParams({
    grant_type: 'authorization_code', code: CODIGO, code_verifier: 'v'.repeat(43), redirect_uri: VUELTA, client_id: CLIENTE,
    resource: `${PUBLICA}/mcp`, client_secret: 'ignorado', otro: 'x',
  }).toString()
  const r = await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded; charset=utf-8', cuerpo: forma })
  assert.equal(r.status, 200)
  assert.deepEqual(r.datos, par)
  assert.equal(r.cabeceras.get('cache-control'), 'no-store')
  assert.equal(r.cabeceras.get('pragma'), 'no-cache')
  assert.deepEqual(llamadas[0], ['token', {
    grant_type: 'authorization_code', code: CODIGO, code_verifier: 'v'.repeat(43), redirect_uri: VUELTA, client_id: CLIENTE, resource: `${PUBLICA}/mcp`,
  }])
  const j = await pedir('POST', '/token', { tipo: 'application/json', cuerpo: JSON.stringify({ grant_type: 'refresh_token', refresh_token: REFRESCO, client_id: CLIENTE }) })
  assert.equal(j.status, 200)
  assert.deepEqual(llamadas[1], ['token', { grant_type: 'refresh_token', refresh_token: REFRESCO, client_id: CLIENTE }])
  assert.deepEqual(registro, [])
})

test('/token: el error de la base (invalid_grant) vuelve tal cual, también sin caché', async () => {
  const { pedir } = montar({ token: { status: 400, body: { error: 'invalid_grant', error_description: 'Código no válido.' } } })
  const r = await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: `grant_type=authorization_code&code=${CODIGO}` })
  assert.equal(r.status, 400)
  assert.equal(r.datos.error, 'invalid_grant')
  assert.equal(r.cabeceras.get('pragma'), 'no-cache')
})

test('/token: resource ajeno invalid_target, repetido invalid_request, otro tipo 415, grande 413, GET 405; nada llega a la base', async () => {
  const { pedir, llamadas } = montar()
  const ajeno = await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: `grant_type=refresh_token&resource=${encodeURIComponent('https://otro.example/mcp')}` })
  assert.equal(ajeno.status, 400)
  assert.equal(ajeno.datos.error, 'invalid_target')
  const doble = await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: 'grant_type=refresh_token&grant_type=authorization_code' })
  assert.equal(doble.datos.error, 'invalid_request')
  assert.equal((await pedir('POST', '/token', { tipo: 'application/json', cuerpo: JSON.stringify({ code: 1 }) })).datos.error, 'invalid_request')
  assert.equal((await pedir('POST', '/token', { tipo: 'text/plain', cuerpo: 'x' })).status, 415)
  assert.equal((await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: 'a='.padEnd(16 * 1024 + 10, 'x') })).status, 413)
  assert.equal((await pedir('GET', '/token')).status, 405)
  assert.equal(llamadas.length, 0)
})

test('/revoke (RFC 7009): token y client_id a la base, 200; sin token, invalid_request sin tocarla', async () => {
  const { pedir, llamadas } = montar({ revoke: { status: 200, body: {} } })
  const r = await pedir('POST', '/revoke', { tipo: 'application/x-www-form-urlencoded', cuerpo: `token=${REFRESCO}&token_type_hint=refresh_token&client_id=${CLIENTE}` })
  assert.equal(r.status, 200)
  assert.deepEqual(llamadas, [['revoke', { token: REFRESCO, client_id: CLIENTE }]])
  assert.equal((await pedir('POST', '/revoke', { tipo: 'application/x-www-form-urlencoded', cuerpo: `client_id=${CLIENTE}` })).status, 400)
  assert.equal(llamadas.length, 1)
})

test('servidor de autorización: si la base falla, 503 y el registro no lleva códigos, testigos ni verificadores', async () => {
  const fallo = Object.assign(new Error(`${CODIGO} ${REFRESCO} ${'v'.repeat(43)}`), { code: '57P01' })
  const { pedir, registro } = montar({ token: fallo, revoke: fallo, register: fallo })
  const t = await pedir('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: `grant_type=authorization_code&code=${CODIGO}&code_verifier=${'v'.repeat(43)}` })
  const v = await pedir('POST', '/revoke', { tipo: 'application/x-www-form-urlencoded', cuerpo: `token=${REFRESCO}` })
  const g = await pedir('POST', '/register', { tipo: 'application/json', cuerpo: '{}' })
  for (const r of [t, v, g]) {
    assert.equal(r.status, 503)
    assert.ok(!r.texto.includes(CODIGO) && !r.texto.includes(REFRESCO))
  }
  assert.deepEqual(registro, ['oauth token: fallo 57P01', 'oauth revoke: fallo 57P01', 'oauth register: fallo 57P01'])
})

test('las rutas /v1 siguen como estaban junto al servidor de autorización', async () => {
  const { pedir, llamadas } = montar()
  assert.equal((await pedir('GET', '/v1/openapi.json')).status, 200)
  assert.equal((await pedir('GET', '/v1/me', { cabeceras: { authorization: 'Bearer rw_cred_x' } })).status, 200)
  assert.deepEqual(llamadas.map((l) => l.slice(0, 3)), [['call', 'rw_cred_x', 'me']])
  assert.equal((await pedir('GET', '/otra')).status, 404)
})
