// Lo que se prepara para el servidor: el verificador de contraseña que llega a la base y los ficheros de entorno.
// El verificador se contrastó una vez contra un Postgres 16 real (mismo resultado y entrada por SCRAM); aquí queda el vector.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { contrasenaNueva, verificador } from '../despliegue/scram.mjs'
import { preparar } from '../despliegue/configurar-roles.mjs'
import { leerCa, opcionesDeConexion } from '../src/base.mjs'

test('el verificador SCRAM es el mismo que calcula Postgres para esa contraseña, sal e iteraciones', () => {
  const de_postgres =
    'SCRAM-SHA-256$4096:HteD+2IpSkQLAn5kvOkcTA==$8WqypNOI7jY8ey7g+NOzaB1+B1pZD3pxSjsXQ2x+nNk=:r5rB9FgFTRwnpSeZ/aJ+DS+2M8WSoUk9E6FFSFcDRIs='
  assert.equal(verificador('ABCdef0123456789-prueba', Buffer.from('HteD+2IpSkQLAn5kvOkcTA==', 'base64'), 4096), de_postgres)
})

test('el verificador no contiene la contraseña, y cada uno lleva su sal', () => {
  const c = contrasenaNueva()
  const a = verificador(c)
  const b = verificador(c)
  assert.match(a, /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$/)
  assert.ok(!a.includes(c))
  assert.notEqual(a, b)
})

test('no admite contraseñas cortas ni con caracteres que SASLprep cambiaría', () => {
  assert.throws(() => verificador('corta'))
  assert.throws(() => verificador('con espacio y más de dieciséis'))
  assert.equal(contrasenaNueva().length, 43)
})

const datos = { host: 'aws-0-eu-west-3.pooler.supabase.com', ref: 'abcdefghijklmnopqrst' }

test('preparar: la contraseña va a la URL de su servicio y al SQL solo su verificador', () => {
  const p = preparar(datos)
  const claveApi = /ringworld_api\.abcdefghijklmnopqrst:([^@]+)@/.exec(p.apiEnv)[1]
  const claveAvisos = /ringworld_webhooks\.abcdefghijklmnopqrst:([^@]+)@/.exec(p.avisosEnv)[1]
  assert.notEqual(claveApi, claveAvisos)
  assert.ok(!p.sql.includes(claveApi) && !p.sql.includes(claveAvisos))
  assert.match(p.sql, /alter role ringworld_api with login connection limit 10 password 'SCRAM-SHA-256\$/)
  assert.match(p.sql, /alter role ringworld_webhooks with login connection limit 5 password 'SCRAM-SHA-256\$/)
  assert.ok(p.apiEnv.includes(`:${claveApi}@${datos.host}:5432/postgres`))
})

test('preparar: la clave de firma solo está en el entorno del enviador, y la API solo lleva la pública', () => {
  const p = preparar(datos)
  assert.match(p.avisosEnv, /^RINGWORLD_WEBHOOK_SIGNING_KEY=whsk_/m)
  assert.ok(!p.apiEnv.includes('whsk_') && !p.apiEnv.includes('SIGNING_KEY'))
  assert.ok(p.apiEnv.includes(`RINGWORLD_WEBHOOK_PUBLIC_KEY=${p.publica}`))
  assert.match(p.publica, /^whpk_/)
  // Ninguno lleva la llave de servicio de Supabase.
  assert.ok(!/service/i.test(p.apiEnv + p.avisosEnv))
})

test('preparar: cada ejecución saca contraseñas distintas', () => {
  assert.notEqual(preparar(datos).apiEnv, preparar(datos).apiEnv)
})

test('preparar rechaza un host, un ref o un puerto que no sean los de Supabase', () => {
  assert.throws(() => preparar({ ...datos, host: 'db.example.com' }))
  assert.throws(() => preparar({ ...datos, host: 'x.pooler.supabase.com.malo.com' }))
  assert.throws(() => preparar({ ...datos, ref: 'ABC' }))
  assert.throws(() => preparar({ ...datos, puerto: 3306 }))
})

test('leerCa: el PEM en la variable, o el de un fichero, o nada', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rw-ca-'))
  try {
    const f = join(dir, 'ca.crt')
    writeFileSync(f, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n')
    assert.equal(leerCa({ RINGWORLD_API_DATABASE_CA: 'PEM' }), 'PEM')
    assert.match(leerCa({ RINGWORLD_API_DATABASE_CA_FILE: f }), /BEGIN CERTIFICATE/)
    assert.equal(leerCa({}), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fuera de la máquina la conexión lleva TLS comprobado; en local, sin TLS', () => {
  assert.deepEqual(opcionesDeConexion('postgres://u:p@db.supabase.com:5432/postgres', 'CA').ssl, { rejectUnauthorized: true, ca: 'CA' })
  assert.equal(opcionesDeConexion('postgres://u:p@127.0.0.1:5432/postgres').ssl, false)
})

// ── MCP remoto en el VPS (add-remote-mcp, 4.4) ───────────────────────────────────────────────────────────────
const vps = (f) => readFileSync(new URL(`../despliegue/vps/${f}`, import.meta.url), 'utf8')

test('nginx: cada ruta del MCP y del servidor de autorización tiene su location, con límite y cuerpo mayor que el de Node', async () => {
  const { crearOAuth, MAX_OAUTH } = await import('../src/oauth.mjs')
  const { MAX_MCP } = await import('../src/mcp.mjs')
  const trozo = vps('nginx-mcp.conf')
  const rutas = [...Object.keys(crearOAuth({ oauth: null, publicUrl: 'https://x.test', webUrl: 'https://w.test', registrar: () => {} })), '/mcp']
  const bloques = Object.fromEntries([...trozo.matchAll(/location = (\S+) \{([^}]*)\}/g)].map((m) => [m[1], m[2]]))
  assert.deepEqual(Object.keys(bloques).sort(), rutas.sort())
  const kib = (b) => { const m = /client_max_body_size (\d+)k;/.exec(b); return m ? Number(m[1]) * 1024 : 1024 * 1024 }
  for (const [ruta, b] of Object.entries(bloques)) {
    assert.match(b, /limit_req zone=rw_\w+/, ruta)
    assert.match(b, /proxy_pass http:\/\/rw_api;/, ruta)
    // Las que reciben cuerpo: el tope de nginx por encima del de Node, para que el rechazo lo dé el servidor en JSON.
    if (['/mcp', '/register', '/token', '/revoke'].includes(ruta)) assert.ok(kib(b) > (ruta === '/mcp' ? MAX_MCP : MAX_OAUTH), ruta)
  }
  assert.match(bloques['/register'], /zone=rw_registro_total/)
  assert.match(bloques['/mcp'], /proxy_buffering off;/)
  // Toda zona que se usa está definida, y el sitio incluye el trozo.
  const limites = vps('nginx-limites.conf')
  for (const [, zona] of trozo.matchAll(/zone=(\w+)/g)) assert.match(limites, new RegExp(`zone=${zona}:`), zona)
  assert.match(vps('nginx-sitio.conf'), /include \/etc\/nginx\/snippets\/ringworld-mcp\.conf;/)
})

test('systemd y entorno del MCP: fichero aparte, opcional y sin secretos', () => {
  assert.match(vps('ringworld-api.service'), /^EnvironmentFile=-\/etc\/ringworld\/mcp\.env$/m)
  const ejemplo = vps('mcp.env.ejemplo')
  for (const v of ['RINGWORLD_PUBLIC_URL', 'RINGWORLD_WEB_URL', 'RINGWORLD_MCP_ALLOWED_ORIGINS']) assert.match(ejemplo, new RegExp(`^${v}=`, 'm'))
  assert.doesNotMatch(ejemplo, /DATABASE_URL|SIGNING_KEY|PASSWORD|SECRET=/)
  assert.match(vps('activar-mcp.sh'), /chown root:rwapi "\$ENTORNO"/)
})
