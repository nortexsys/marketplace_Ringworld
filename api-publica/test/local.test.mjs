// El servidor local y los ficheros de nginx: qué camino se acepta y qué cuenta como «una IP».
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { servir, urlDe } from '../src/local.mjs'

const conf = (f) => readFileSync(new URL(`../despliegue/vps/${f}`, import.meta.url), 'utf8')

const pide = (puerto, camino) =>
  new Promise((ok, mal) => {
    const s = connect(puerto, '127.0.0.1', () => s.end(`GET ${camino} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`))
    let t = ''
    s.on('data', (d) => (t += d)).on('end', () => ok(Number(t.split(' ')[1]))).on('error', mal)
  })

test('solo se atiende un camino que nginx y Node leen igual', async () => {
  const vistos = []
  const servidor = await servir(async (r) => {
    vistos.push(new URL(r.url).pathname)
    return new Response('ok')
  })
  const { port } = servidor.address()
  try {
    assert.equal(await pide(port, '/v1/orders?estado=a\\b&x=%2F..'), 200)
    for (const malo of ['/v1/..\\mcp', '/v1/x\\..\\..\\mcp', '/v1/../mcp', '/v1/%2e%2e/mcp', '/v1/./x', '//otro/mcp', 'http://otro/mcp']) {
      assert.equal(await pide(port, malo), 400, malo)
    }
    assert.deepEqual(vistos, ['/v1/orders'])
  } finally {
    servidor.close()
  }
  assert.equal(urlDe(undefined), null)
  assert.equal(urlDe('/mcp').pathname, '/mcp')
})

test('nginx rechaza la barra invertida, escrita o codificada', () => {
  const [, re] = /if \(\$request_uri ~\* "([^"]+)"\) \{\s*return 400;/.exec(conf('nginx-mcp.conf'))
  const r = new RegExp(re, 'i')
  assert.ok(r.test('/v1/..\\mcp') && r.test('/v1/%5Cmcp') && r.test('/v1/%5cmcp'))
  assert.ok(!r.test('/v1/orders/abc?limit=5'))
})

test('los límites por IP cuentan una red IPv6 /64 como una sola', () => {
  const l = conf('nginx-limites.conf')
  assert.ok(!/^limit_\w+_zone \$binary_remote_addr/m.test(l))
  const reglas = [...l.matchAll(/"~(\^[^"]+)" "v6-\$rw_red";/g)].map((m) => new RegExp(m[1]))
  assert.equal(reglas.length, 2)
  const clave = (ip) => {
    for (const r of reglas) {
      const m = r.exec(ip)
      if (m) return m.groups.rw_red
    }
    return ip
  }
  assert.equal(clave('203.0.113.7'), '203.0.113.7')
  assert.equal(clave('2001:db8:1:2:aaaa:1:2:3'), clave('2001:db8:1:2::9'))
  assert.notEqual(clave('2001:db8:1:2::9'), clave('2001:db8:1:3::9'))
  assert.equal(clave('2001:db8::1'), clave('2001:db8::ffff:2'))
  assert.notEqual(clave('2001:db8::1'), clave('2001:db9::1'))
})

test('las rutas que escriben filas sin sesión llevan también un límite total', () => {
  const m = conf('nginx-mcp.conf')
  for (const [ruta, zona] of [['/register', 'rw_registro_total'], ['/authorize', 'rw_autoriza_total']]) {
    const bloque = m.slice(m.indexOf(`location = ${ruta} {`)).split('\n}')[0]
    assert.ok(bloque.includes(`limit_req zone=${zona} `), ruta)
    assert.ok(conf('nginx-limites.conf').includes(`zone=${zona}:`), zona)
  }
})
