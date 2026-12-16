// La capa HTTP, con la base simulada. Lo que decide la base se prueba en supabase/tests/36_api.sql.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearManejador, RUTAS } from '../src/manejador.mjs'
import { leerOpenapi } from '../src/local.mjs'
import { opcionesDeConexion } from '../src/base.mjs'

const ID = '11111111-2222-4333-8444-555555555555'
const openapi = leerOpenapi()

function montar(respuesta = { status: 200, body: {} }) {
  const llamadas = []
  const registro = []
  const manejar = crearManejador({
    openapi,
    clavePublicaWebhooks: 'whpk_prueba',
    registrar: (l) => registro.push(l),
    llamar: async (...a) => {
      llamadas.push(a)
      if (respuesta instanceof Error) throw respuesta
      return respuesta
    },
  })
  const pedir = (metodo, camino, { cuerpo, cabeceras = {}, secreto = 'rw_cred_x' } = {}) =>
    manejar(new Request(`http://api.test${camino}`, {
      method: metodo,
      headers: {
        ...(secreto ? { authorization: `Bearer ${secreto}` } : {}),
        ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}),
        ...cabeceras,
      },
      body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
    }))
  return { pedir, llamadas, registro }
}

test('cada ruta está en el contrato OpenAPI, y cada operación del contrato tiene ruta', () => {
  const contrato = []
  for (const [camino, item] of Object.entries(openapi.paths)) {
    for (const metodo of ['get', 'put', 'post', 'patch', 'delete']) {
      if (item[metodo]) contrato.push(`${metodo.toUpperCase()} ${camino}`)
    }
  }
  const servidas = [...RUTAS.map((r) => `${r.metodo} ${r.camino}`), 'GET /v1/webhook-key', 'GET /v1/openapi.json']
  assert.deepEqual(contrato.sort(), servidas.sort())
})

test('toda escritura del contrato exige Idempotency-Key', () => {
  for (const [camino, item] of Object.entries(openapi.paths)) {
    for (const metodo of ['put', 'post', 'patch', 'delete']) {
      if (!item[metodo]) continue
      const refs = (item[metodo].parameters ?? []).map((p) => p.$ref)
      assert.ok(refs.includes('#/components/parameters/IdempotencyKey'), `${metodo} ${camino}`)
    }
  }
})

test('todas las referencias del contrato existen', () => {
  const refs = [...JSON.stringify(openapi).matchAll(/"\$ref":"#\/([^"]+)"/g)].map((m) => m[1])
  assert.ok(refs.length > 30)
  for (const ref of refs) {
    assert.ok(ref.split('/').reduce((o, k) => o?.[k], openapi), ref)
  }
})

test('sin credencial, 401 y la base no se toca', async () => {
  const { pedir, llamadas } = montar()
  const r = await pedir('GET', '/v1/me', { secreto: null })
  assert.equal(r.status, 401)
  assert.equal(r.headers.get('www-authenticate'), 'Bearer')
  assert.equal(llamadas.length, 0)
})

test('lo que no es Bearer no llega a la base', async () => {
  const { pedir, llamadas } = montar()
  const r = await pedir('GET', '/v1/me', { secreto: null, cabeceras: { authorization: 'Basic abc' } })
  assert.equal(r.status, 401)
  assert.equal(llamadas.length, 0)
})

test('entregar: el id sale de la ruta y la clave de la cabecera', async () => {
  const { pedir, llamadas } = montar()
  await pedir('POST', `/v1/orders/${ID}/deliver`, { cabeceras: { 'idempotency-key': 'k1' } })
  assert.deepEqual(llamadas, [['rw_cred_x', 'orders.deliver', 'k1', { id: ID }]])
})

test('una escritura sin Idempotency-Key llega con clave nula: la rechaza y la anota la base', async () => {
  const { pedir, llamadas } = montar({ status: 400, body: { error: { code: 'idempotency_key_required' } } })
  const r = await pedir('POST', `/v1/orders/${ID}/deliver`)
  assert.equal(r.status, 400)
  assert.equal(llamadas[0][2], null)
})

test('una lectura no manda clave aunque traiga la cabecera', async () => {
  const { pedir, llamadas } = montar()
  await pedir('GET', '/v1/orders', { cabeceras: { 'idempotency-key': 'k1' } })
  assert.equal(llamadas[0][2], null)
})

test('el campo del número lo decide la ruta, no el cuerpo', async () => {
  const { pedir, llamadas } = montar()
  await pedir('PUT', `/v1/orders/${ID}/shipment-number`, { cuerpo: { value: 'ENV-1' } })
  assert.deepEqual(llamadas[0][3], { field: 'shipment_number', id: ID, value: 'ENV-1' })
  const r = await pedir('PUT', `/v1/orders/${ID}/shipment-number`, { cuerpo: { value: 'x', field: 'customer_order_number' } })
  assert.equal(r.status, 422)
  assert.equal(llamadas.length, 1)
})

test('un id en el cuerpo no sustituye al de la ruta', async () => {
  const { pedir, llamadas } = montar()
  const r = await pedir('POST', `/v1/orders/${ID}/deliver`, { cuerpo: { id: 'otro' } })
  assert.equal(r.status, 422)
  assert.equal(llamadas.length, 0)
})

test('una consulta con comentario no sale de aquí', async () => {
  const { pedir, llamadas } = montar()
  const r = await pedir('POST', '/v1/inquiries', { cuerpo: { line_id: ID, comment: 'hola' } })
  assert.equal(r.status, 422)
  assert.equal(llamadas.length, 0)
})

test('parámetros de consulta: solo los del contrato, una vez, y los enteros como enteros', async () => {
  const { pedir, llamadas } = montar()
  await pedir('GET', '/v1/search?ref=6205&min_quantity=10&limit=5')
  assert.deepEqual(llamadas[0][3], { ref: '6205', min_quantity: 10, limit: 5 })
  assert.equal((await pedir('GET', '/v1/search?ref=6205&org_id=x')).status, 422)
  assert.equal((await pedir('GET', '/v1/search?ref=6205&ref=6206')).status, 422)
  assert.equal(llamadas.length, 1)
})

test('aceptar una oferta llega a la base, que contesta y lo anota', async () => {
  const { pedir, llamadas } = montar({ status: 403, body: { error: { code: 'person_required' } } })
  const r = await pedir('POST', `/v1/offers/${ID}/accept`, { cabeceras: { 'idempotency-key': 'k' } })
  assert.equal(r.status, 403)
  assert.equal(llamadas[0][1], 'offers.accept')
})

test('una repetición se marca en la cabecera', async () => {
  const { pedir } = montar({ status: 200, body: {}, replayed: true })
  const r = await pedir('POST', `/v1/orders/${ID}/deliver`, { cabeceras: { 'idempotency-key': 'k1' } })
  assert.equal(r.headers.get('idempotent-replayed'), 'true')
})

test('429 lleva Retry-After', async () => {
  const { pedir } = montar({ status: 429, body: {} })
  assert.ok((await pedir('GET', '/v1/me')).headers.get('retry-after'))
})

test('ruta que no existe, 404; método que no toca, 405', async () => {
  const { pedir } = montar()
  assert.equal((await pedir('GET', '/v1/nada')).status, 404)
  assert.equal((await pedir('GET', '/v1/orders/no-es-un-uuid')).status, 404)
  const r = await pedir('DELETE', `/v1/orders/${ID}`)
  assert.equal(r.status, 405)
  assert.equal(r.headers.get('allow'), 'GET')
})

test('JSON roto, 400; otro tipo de contenido, 415; una lista, 422; más de 4 MiB, 413', async () => {
  const { pedir, llamadas } = montar()
  assert.equal((await pedir('POST', '/v1/inquiries', { cuerpo: '{' })).status, 400)
  assert.equal((await pedir('POST', '/v1/inquiries', { cuerpo: 'a=1', cabeceras: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await pedir('POST', '/v1/inquiries', { cuerpo: '[]' })).status, 422)
  assert.equal((await pedir('PUT', '/v1/inventory/lines', { cuerpo: ' '.repeat(4 * 1024 * 1024 + 1) })).status, 413)
  assert.equal(llamadas.length, 0)
})

test('si la base falla, 503 sin detalles, y el registro no lleva ni el mensaje ni el secreto', async () => {
  const fallo = Object.assign(new Error('clave rw_cred_secretisima en la fila'), { code: '57P01' })
  const { pedir, registro } = montar(fallo)
  const r = await pedir('GET', '/v1/me', { secreto: 'rw_cred_secretisima' })
  assert.equal(r.status, 503)
  assert.doesNotMatch(await r.text(), /secretisima|57P01/)
  assert.equal(registro.length, 1)
  assert.doesNotMatch(registro[0], /secretisima|fila/)
})

test('el contrato y la clave de los avisos se sirven sin credencial', async () => {
  const { pedir } = montar()
  assert.equal((await pedir('GET', '/v1/openapi.json', { secreto: null })).status, 200)
  assert.deepEqual(await (await pedir('GET', '/v1/webhook-key', { secreto: null })).json(), {
    algorithm: 'ed25519', public_key: 'whpk_prueba',
  })
})

test('fuera de la propia máquina la conexión a la base va con TLS comprobado', () => {
  assert.deepEqual(opcionesDeConexion('postgres://u@db.example.com:6543/postgres').ssl, { rejectUnauthorized: true })
  assert.deepEqual(opcionesDeConexion('postgres://u@db.example.com/postgres', 'PEM').ssl, { rejectUnauthorized: true, ca: 'PEM' })
  assert.equal(opcionesDeConexion('postgres://u@127.0.0.1:5432/postgres').ssl, false)
})
