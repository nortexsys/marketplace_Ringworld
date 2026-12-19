// Las puertas de la 4B.2 y de la 4B.3, de punta a punta y en esta máquina:
//   1. marca un pedido como entregado dos veces y cuenta una
//   2. intenta aceptar una oferta con la credencial y se rechaza
//   3. llega el aviso, firmado
//   4. MCP remoto (add-remote-mcp, 4.3), con cada una de las dos revisiones del protocolo: registro, /authorize,
//      consentimiento de una persona en la base, /token con PKCE, tools/list, «quién tiene 500 unidades del 6205»,
//      get_price, herramientas que no existen, una consulta, refresco con rotación, revocación y 401 después
//
//   npm run puerta        (necesita Docker; no toca ninguna base de Supabase)
//
// Levanta un Postgres desechable, le aplica las migraciones del repositorio, sirve la API y el MCP de verdad contra él
// con el rol `ringworld_api` y manda los avisos con el rol `ringworld_webhooks`. Al acabar borra el contenedor.
// El contenedor lleva un nombre propio de esta ejecución y un puerto libre: no toca contenedores ajenos.
import { spawnSync } from 'node:child_process'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { crearLlamador } from '../src/base.mjs'
import { crearServidorPublico } from '../src/servidor.mjs'
import { leerOpenapi, servir } from '../src/local.mjs'
import { clavePrivada, clavePublica, vuelta } from '../enviador/enviar.mjs'
import { recorridoMcp } from './mcp.mjs'

const RAIZ = fileURLToPath(new URL('../..', import.meta.url))
const NOMBRE = process.env.PUERTA_CONTENEDOR || `rw-puerta-${process.pid}-${randomBytes(3).toString('hex')}`
let PUERTO = process.env.PGPORT_PUERTA || ''

function docker(args, entrada) {
  const r = spawnSync('docker', args, { input: entrada, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error) throw r.error
  return r
}
function psql(sql, que) {
  const r = docker(['exec', '-i', NOMBRE, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], sql)
  if (r.status !== 0) throw new Error(`${que}:\n${r.stderr}`)
}
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))

const id = (n) => `4b200000-0000-4000-8000-${String(n).padStart(12, '0')}`
const PROVEEDOR = id(1)
const CLIENTE = id(2)
const PEDIDO = id(321)
const OFERTA = id(312)

let fallos = 0
function comprobar(bien, frase) {
  console.log(`  ${bien ? '✓' : '✗'} ${frase}`)
  if (!bien) fallos++
}

const cerrar = []
try {
  console.log('Preparando una base desechable…')
  const arranque = docker(['run', '-d', '--name', NOMBRE, '--label', 'rw-puerta=1', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
    '-p', `127.0.0.1:${PUERTO}:5432`, 'postgres:16-alpine'])
  if (arranque.status !== 0) throw new Error(`No arranca Docker:\n${arranque.stderr}`)
  cerrar.push(() => docker(['rm', '-f', '-v', NOMBRE]))
  if (!PUERTO) PUERTO = /:(\d+)\s*$/.exec(docker(['port', NOMBRE, '5432/tcp']).stdout.split('\n')[0])?.[1] ?? ''
  if (!PUERTO) throw new Error('Docker no dice en qué puerto quedó Postgres.')

  // La imagen arranca dos veces (F-053): se exige una consulta de verdad, cinco veces seguidas.
  for (let seguidas = 0, n = 0; seguidas < 5; n++) {
    if (n > 90) throw new Error('Postgres no arrancó en 90 s.')
    seguidas = docker(['exec', NOMBRE, 'psql', '-U', 'postgres', '-qtAc', 'select 1']).status === 0 ? seguidas + 1 : 0
    await esperar(1000)
  }

  psql(readFileSync(join(RAIZ, 'supabase/tests/00_auth_stub.sql'), 'utf8'), 'stub de auth')
  const migraciones = join(RAIZ, 'supabase/migrations')
  for (const f of readdirSync(migraciones).filter((f) => f.endsWith('.sql')).sort()) {
    psql(readFileSync(join(migraciones, f), 'utf8'), f)
  }

  const secreto = 'rw_cred_' + randomBytes(32).toString('base64url')
  const huella = createHash('sha256').update(secreto).digest('hex')
  psql(`
    alter role ringworld_api login;
    alter role ringworld_webhooks login;

    -- Dos empresas, un pedido en curso entre ellas y una oferta pendiente de respuesta.
    insert into public.organizations (id, name, country, continent, status, market_access) values
      ('${PROVEEDOR}', 'Rodamientos Proveedor', 'ES', 'EU', 'APPROVED', true),
      ('${CLIENTE}', 'Rodamientos Cliente', 'ES', 'EU', 'APPROVED', true);
    insert into auth.users (id, email) values ('${id(21)}', 'persona@puerta.test');
    insert into public.members (id, org_id, email, role, state)
    values ('${id(21)}', '${CLIENTE}', 'persona@puerta.test', 'ADMIN', 'PENDING_REVIEW');
    update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id = '${id(21)}';

    set session_replication_role = replica;
    insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
    values ('${id(301)}', '${PROVEEDOR}', '${CLIENTE}', '${CLIENTE}');
    insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity, estado_oferta, content_ciphertext, content_iv) values
      ('${id(311)}', '${id(301)}', '${CLIENTE}', '${id(21)}', 'OFERTA', '6205-2RS', 'SKF', 500, 'Aceptada', '\\xc1', decode(repeat('0f', 12), 'hex')),
      ('${OFERTA}', '${id(301)}', '${CLIENTE}', '${id(21)}', 'OFERTA', '6306-ZZ', 'NSK', 40, 'Pendiente', '\\xc1', decode(repeat('0f', 12), 'hex'));
    insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, shipment_number, content_ciphertext, content_iv)
    values ('${PEDIDO}', 'OFERTA', '${CLIENTE}', '${PROVEEDOR}', '${id(311)}', '6205-2RS', 'SKF', 500, 'ENV-2026-117', '\\xc1', decode(repeat('0f', 12), 'hex'));
    insert into public.technical_principals (id, org_id, kind, name, state, secret_hash, expires_at)
    values ('${id(201)}', '${PROVEEDOR}', 'CREDENCIAL', 'ERP del proveedor', 'ACTIVO', '\\x${huella}', now() + interval '1 day');
    insert into public.principal_mandates (principal_id, version, actions)
    values ('${id(201)}', 1, array['read', 'order.deliver']);
    insert into public.webhook_endpoints (id, org_id, url) values ('${id(401)}', '${PROVEEDOR}', 'https://avisos.invalid/bearingworld');
    reset session_replication_role;
  `, 'datos de la puerta')

  const admin = new pg.Client({ host: '127.0.0.1', port: Number(PUERTO), user: 'postgres', database: 'postgres' })
  await admin.connect()
  cerrar.push(() => admin.end())
  const uno = async (sql, v = []) => Object.values((await admin.query(sql, v)).rows[0])[0]

  const base = crearLlamador(`postgres://ringworld_api@127.0.0.1:${PUERTO}/postgres`, { max: 8 })
  cerrar.push(() => base.cerrar())
  // El servidor público entero (API y MCP). Su URL pública es la de esta máquina, que solo se sabe al escuchar.
  let manejar = null
  const servidor = await servir((request) => manejar(request))
  cerrar.push(() => servidor.close())
  const PUBLICA = `http://127.0.0.1:${servidor.address().port}`
  manejar = crearServidorPublico({
    llamar: base.llamar, oauth: base.oauth, openapi: leerOpenapi(),
    mcp: { publicUrl: PUBLICA, webUrl: 'https://web.puerta.test', origenes: [] },
  })
  const api = async (metodo, camino, clave) => {
    const r = await fetch(`http://127.0.0.1:${servidor.address().port}${camino}`, {
      method: metodo,
      headers: { authorization: `Bearer ${secreto}`, ...(clave ? { 'idempotency-key': clave } : {}) },
    })
    return { status: r.status, repetida: r.headers.get('idempotent-replayed') === 'true', body: await r.json() }
  }

  console.log('\n1 · Marcar un pedido como entregado dos veces')
  const primera = await api('POST', `/v1/orders/${PEDIDO}/deliver`, 'albaran-117')
  comprobar(primera.status === 200 && primera.body.status === 'delivered' && !primera.repetida, 'la primera vez queda entregado')
  const segunda = await api('POST', `/v1/orders/${PEDIDO}/deliver`, 'albaran-117')
  comprobar(segunda.status === 200 && segunda.repetida, 'la segunda recibe la misma respuesta, marcada como repetición')
  const otra = await api('POST', `/v1/orders/${PEDIDO}/deliver`, 'albaran-117-bis')
  comprobar(otra.status === 409, 'y con otra clave tampoco: el pedido ya está entregado')
  const cuenta = Number(await uno(`select count(*) from public.order_events where order_id = $1 and actor_principal_id = $2`, [PEDIDO, id(201)]))
  comprobar(cuenta === 1, `en el historial del pedido la entrega cuenta ${cuenta} vez`)

  console.log('\n   Y diez a la vez, con la misma clave, sobre otro pedido')
  psql(`
    set session_replication_role = replica;
    insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity, estado_oferta, content_ciphertext, content_iv)
    values ('${id(313)}', '${id(301)}', '${CLIENTE}', '${id(21)}', 'OFERTA', '7204-B', 'FAG', 10, 'Aceptada', '\\xc1', decode(repeat('0f', 12), 'hex'));
    insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, shipment_number, content_ciphertext, content_iv)
    values ('${id(322)}', 'OFERTA', '${CLIENTE}', '${PROVEEDOR}', '${id(313)}', '7204-B', 'FAG', 10, 'ENV-2026-118', '\\xc1', decode(repeat('0f', 12), 'hex'));
  `, 'segundo pedido')
  const rafaga = await Promise.all(Array.from({ length: 10 }, () => api('POST', `/v1/orders/${id(322)}/deliver`, 'albaran-118')))
  comprobar(rafaga.every((r) => r.status === 200), 'las diez contestan 200')
  comprobar(rafaga.filter((r) => !r.repetida).length === 1, 'solo una se ejecutó; las otras nueve son repeticiones')
  const cuenta2 = Number(await uno(`select count(*) from public.order_events where order_id = $1 and actor_principal_id = $2`, [id(322), id(201)]))
  comprobar(cuenta2 === 1, `en el historial de ese pedido la entrega cuenta ${cuenta2} vez`)

  console.log('\n2 · Intentar aceptar una oferta con la credencial')
  const aceptar = await api('POST', `/v1/offers/${OFERTA}/accept`, 'aceptar-6306')
  comprobar(aceptar.status === 403 && aceptar.body.error?.code === 'person_required', `se rechaza: «${aceptar.body.error?.message}»`)
  comprobar((await uno(`select estado_oferta from public.thread_items where id = $1`, [OFERTA])) === 'Pendiente', 'la oferta sigue pendiente')
  comprobar(Number(await uno(`select count(*) from public.integration_audit where action = 'offers.accept' and code = 'person_required'`)) === 1,
    'el intento queda en el registro de actividad de la empresa')

  console.log('\n3 · Llega el aviso')
  const recibidos = []
  const receptor = createServer((req, res) => {
    let cuerpo = ''
    req.on('data', (d) => (cuerpo += d)).on('end', () => {
      recibidos.push({ cabeceras: req.headers, cuerpo })
      res.writeHead(204).end()
    })
  })
  await new Promise((ok) => receptor.listen(0, '127.0.0.1', ok))
  cerrar.push(() => receptor.close())
  // La tabla solo admite https. Aquí, y solo aquí, se apunta el aviso a un receptor de esta máquina.
  psql(`
    do $$ declare c text; begin
      for c in select conname from pg_constraint where conrelid = 'public.webhook_endpoints'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%https%'
      loop execute format('alter table public.webhook_endpoints drop constraint %I', c); end loop;
    end $$;
    update public.webhook_endpoints set url = 'http://127.0.0.1:${receptor.address().port}/bearingworld' where id = '${id(401)}';
  `, 'receptor local')

  const privada = clavePrivada('whsk_' + randomBytes(32).toString('base64'))
  const avisos = new pg.Client({ host: '127.0.0.1', port: Number(PUERTO), user: 'ringworld_webhooks', database: 'postgres' })
  await avisos.connect()
  cerrar.push(() => avisos.end())
  for (let i = 0; i < 5 && (await vuelta((s, v) => avisos.query(s, v), privada, { permitirLocal: true })) > 0; i++);

  const entregados = recibidos.map((r) => ({ ...r, datos: JSON.parse(r.cuerpo) }))
  const delPedido = entregados.find((r) => r.datos.event === 'order.delivered' && r.datos.object.id === PEDIDO)
  comprobar(Boolean(delPedido), 'el sistema de la empresa recibe «order.delivered» del pedido')
  comprobar(entregados.filter((r) => r.datos.event === 'order.delivered' && r.datos.object.id === PEDIDO).length === 1, 'una vez, aunque se pidiera tres')
  const clave = createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(clavePublica(privada).slice(5), 'base64')]),
    format: 'der', type: 'spki',
  })
  const h = delPedido?.cabeceras ?? {}
  comprobar(Boolean(delPedido) && verify(null, Buffer.from(`${h['webhook-id']}.${h['webhook-timestamp']}.${delPedido.cuerpo}`), clave,
    Buffer.from(String(h['webhook-signature']).replace(/^v1a,/, ''), 'base64')), 'la firma se comprueba con la clave pública')
  comprobar(Number(await uno(`select count(*) from public.webhook_deliveries where delivered_at is null`)) === 0, 'no queda ningún aviso sin entregar')

  await recorridoMcp({ RAIZ, PUERTO, PUBLICA, admin, psql, comprobar, id, llamar: base.llamar })

  console.log(fallos ? `\nPUERTA EN ROJO: ${fallos} comprobaciones fallan.` : '\nPUERTA EN VERDE.')
} catch (e) {
  console.error(`\nLa puerta no ha podido correr: ${e.message}`)
  fallos++
} finally {
  for (const f of cerrar.reverse()) await f()
}
process.exitCode = fallos ? 1 : 0
