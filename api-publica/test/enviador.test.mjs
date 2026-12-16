// El enviador de avisos: la firma y a dónde se deja conectar. La cola se prueba en supabase/tests/37.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createPublicKey, verify } from 'node:crypto'
import { createServer } from 'node:http'
import { clavePrivada, clavePublica, cabecerasFirmadas, esPublica, lookupPublico, mandar, vuelta } from '../enviador/enviar.mjs'

const privada = clavePrivada('whsk_' + randomBytes(32).toString('base64'))
const spki = Buffer.from('302a300506032b6570032100', 'hex')
const publica = createPublicKey({
  key: Buffer.concat([spki, Buffer.from(clavePublica(privada).slice(5), 'base64')]), format: 'der', type: 'spki',
})
const firmaValida = (h, cuerpo) =>
  verify(null, Buffer.from(`${h['webhook-id']}.${h['webhook-timestamp']}.${cuerpo}`), publica,
    Buffer.from(h['webhook-signature'].replace(/^v1a,/, ''), 'base64'))

test('la firma se comprueba con la clave pública, y deja de valer si cambia el cuerpo, el id o la hora', () => {
  const h = cabecerasFirmadas(privada, 'evt_7', '{"a":1}', 1_800_000_000_000)
  assert.equal(h['webhook-timestamp'], '1800000000')
  assert.ok(firmaValida(h, '{"a":1}'))
  assert.ok(!firmaValida(h, '{"a":2}'))
  assert.ok(!firmaValida({ ...h, 'webhook-id': 'evt_8' }, '{"a":1}'))
  assert.ok(!firmaValida({ ...h, 'webhook-timestamp': '1800000001' }, '{"a":1}'))
})

test('B-25: direcciones privadas, de enlace local, de metadatos y disfrazadas no son públicas', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1',
    '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::', '2001::1', '2001:db8::1', 'no-es-una-ip']) {
    assert.equal(esPublica(ip), false, ip)
  }
  for (const ip of ['8.8.8.8', '93.184.216.34', '172.32.0.1', '2606:4700:4700::1111']) assert.equal(esPublica(ip), true, ip)
})

const resolverA = (...ips) => (host, opciones, hecho) =>
  hecho(null, ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })))

test('B-25: un nombre que resuelve a la red interna no se conecta, ni aunque solo lo haga una de sus direcciones', () => {
  for (const ips of [['10.0.0.5'], ['8.8.8.8', '169.254.169.254'], []]) {
    lookupPublico(resolverA(...ips))('destino.test', {}, (error) => assert.ok(error, ips.join()))
  }
  lookupPublico(resolverA('8.8.8.8'))('destino.test', {}, (error, ip, familia) => {
    assert.equal(error, null)
    assert.equal(ip, '8.8.8.8')
    assert.equal(familia, 4)
  })
})

test('B-25: mandar rechaza http, IPs internas escritas en la URL, credenciales en la URL y nombres que resuelven dentro', async () => {
  const aviso = { id: 1 }
  for (const url of ['http://example.com/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://169.254.169.254/x',
    'https://2130706433/x', 'https://u:p@example.com/x', 'ftp://example.com/x', 'http://127.0.0.1:1/x', 'no es una url']) {
    const r = await mandar(url, aviso, privada)
    assert.equal(r.status, null, url)
    assert.ok(r.error, url)
  }
  const r = await mandar('https://destino.test/x', aviso, privada, { resolver: resolverA('192.168.0.10') })
  assert.deepEqual(r, { status: null, error: 'El destino no es una dirección pública.' })
})

async function conReceptor(responder, fn) {
  const recibidos = []
  const servidor = createServer((req, res) => {
    let cuerpo = ''
    req.on('data', (d) => (cuerpo += d)).on('end', () => {
      recibidos.push({ cabeceras: req.headers, cuerpo, ruta: req.url })
      responder(req, res)
    })
  })
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok))
  try {
    return await fn(`http://127.0.0.1:${servidor.address().port}`, recibidos)
  } finally {
    servidor.closeAllConnections()
    servidor.close()
  }
}

test('lo que llega al receptor lleva una firma válida sobre el cuerpo exacto', async () => {
  await conReceptor((req, res) => res.writeHead(204).end(), async (base, recibidos) => {
    const r = await mandar(base + '/avisos', { id: 42, event: 'order.delivered' }, privada, { permitirLocal: true })
    assert.deepEqual(r, { status: 204, error: null })
    assert.equal(recibidos[0].cabeceras['webhook-id'], 'evt_42')
    assert.ok(firmaValida(recibidos[0].cabeceras, recibidos[0].cuerpo))
  })
})

test('una redirección no se sigue', async () => {
  await conReceptor((req, res) => res.writeHead(302, { location: '/otro' }).end(), async (base, recibidos) => {
    const r = await mandar(base + '/avisos', { id: 1 }, privada, { permitirLocal: true })
    assert.equal(r.status, 302)
    assert.equal(recibidos.length, 1)
  })
})

test('un receptor que no contesta agota el plazo', async () => {
  await conReceptor(() => {}, async (base) => {
    const r = await mandar(base + '/avisos', { id: 1 }, privada, { permitirLocal: true, plazoMs: 300 })
    assert.deepEqual(r, { status: null, error: 'Sin respuesta a tiempo' })
  })
})

test('la vuelta apunta el resultado de cada entrega, también la que falla', async () => {
  await conReceptor((req, res) => res.writeHead(200).end(), async (base) => {
    const apuntado = []
    const consultar = async (sql, valores) => {
      if (sql.includes('claim')) {
        return { rows: [
          { delivery_id: '1', url: base + '/a', payload: { id: 1 } },
          { delivery_id: '2', url: 'https://10.0.0.1/b', payload: { id: 2 } },
        ] }
      }
      apuntado.push(valores)
      return { rows: [] }
    }
    assert.equal(await vuelta(consultar, privada, { permitirLocal: true }), 2)
    assert.deepEqual(apuntado.sort((a, b) => a[0].localeCompare(b[0])), [
      ['1', 200, null],
      ['2', null, 'El destino no es una dirección pública.'],
    ])
  })
})
