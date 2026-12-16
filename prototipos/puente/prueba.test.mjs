// El recorrido de la puerta 4B.1 y los intentos de saltárselo, contra las migraciones reales en local.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { deriveKeyPairFromSeed, unwrapCek, decryptContent } from '../../app/src/lib/crypto.ts';
import { ANA, BLAS, HILO, SEMILLA, levantarBase } from './base.mjs';
import { Puente } from './cliente-puente.mjs';
import { hexABytes, huella, prepararOferta, sha256, toHex } from './comun.ts';
import { crearServidor } from './servidor.mjs';

let base, servidor, url, dir, puente, pendiente;

const web = async (quien, accion, datos = {}) => {
  const r = await fetch(`${url}/web/${quien}/${accion}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error), { estado: r.status });
  return j;
};
const codigoNuevo = async () => {
  const codigo = randomBytes(8).toString('hex').toUpperCase();
  await web('alpha', 'codigo', { resumen: toHex(await sha256(new TextEncoder().encode(codigo))) });
  return codigo;
};
const preparar = async (d, referencia, precio, cantidad = 500) => prepararOferta(BLAS.org, d, {
  referencia, marca: 'SKF', cantidad, contenido: { kind: 'OFERTA', unitPrice: precio, currency: 'EUR', quantity: cantidad },
});
const ofertar = async (referencia, precio) =>
  (await web('beta', 'ofertar', await preparar(await web('beta', 'destinatarios'), referencia, precio))).id;
const leeAna = async (referencia) => {
  const o = (await web('alpha', 'ofertas')).find((x) => x.part_number === referencia);
  const cek = await unwrapCek(
    { wrappedCek: hexABytes(o.wrapped_cek), wrapIv: hexABytes(o.wrap_iv), ephemeralPublicKey: hexABytes(o.ephemeral_pubkey) },
    await deriveKeyPairFromSeed(SEMILLA, ANA.id),
  );
  return (await decryptContent(hexABytes(o.content_ciphertext), hexABytes(o.content_iv), cek)).unitPrice;
};

before(async () => {
  base = await levantarBase({ nombre: 'rw-prototipo-puente-test', puerto: 55434 });
  servidor = crearServidor(base);
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${servidor.address().port}`;
  dir = mkdtempSync(join(tmpdir(), 'rw-puente-'));
}, { timeout: 180_000 });

after(async () => {
  servidor?.closeAllConnections();
  servidor?.close();
  await base?.cerrar();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('una oferta anterior al puente no la recibe nunca', async () => {
  await ofertar('ANTES-1', 1.11);
});

test('alta: el código vale una vez y el puente queda pendiente, sin leer nada (I-P4)', async () => {
  puente = await new Puente(url, join(dir, 'puente.json')).cargar();
  const codigo = await codigoNuevo();
  await assert.rejects(puente.darDeAlta('NOESESTE', 'x'), /no válido/);
  await puente.darDeAlta(codigo, 'Puente de prueba');
  const otro = await new Puente(url, join(dir, 'otro.json')).cargar();
  await assert.rejects(otro.darDeAlta(codigo, 'x'), /no válido, usado/);
  assert.equal(await puente.estado(), 'PENDIENTE');
  await assert.rejects(puente.ofertas(), /no está activo/);
  assert.equal((await web('beta', 'destinatarios')).puentes.length, 0);
});

test('la huella casa en los dos lados y no casa si el servidor cambia una clave (B-04)', async () => {
  [pendiente] = await web('alpha', 'puentes');
  const d = { sign: hexABytes(pendiente.sign_public_key) };
  assert.equal(await huella({ ...d, box: hexABytes(pendiente.box_public_key) }), await puente.huella());
  assert.notEqual(await huella({ ...d, box: randomBytes(32) }), await puente.huella());
});

test('no se aprueba con otras claves ni desde otra empresa (I-P8)', async () => {
  const bueno = { id: pendiente.id, box: pendiente.box_public_key, sign: pendiente.sign_public_key };
  await assert.rejects(web('alpha', 'aprobar', { ...bueno, box: 'ab'.repeat(32) }), /no son las que has comprobado/);
  await assert.rejects(web('beta', 'aprobar', bueno), /no está pendiente/);
  await assert.rejects(
    base.dueno.query('update public.technical_principals set box_public_key = $1 where id = $2', [randomBytes(32), bueno.id]),
    /no cambian/,
  );
  await web('alpha', 'aprobar', bueno);
  assert.equal(await puente.estado(), 'ACTIVO');
});

test('PUERTA · aprobado, abre una oferta nueva y solo esa', async () => {
  await ofertar('6205-2RS', 3.42);
  const o = await puente.ofertas();
  assert.deepEqual(o.map((x) => [x.referencia, x.cantidad, x.contenido?.unitPrice]), [['6205-2RS', 500, 3.42]]);
  assert.equal(await leeAna('6205-2RS'), 3.42);
});

test('petición repetida, caducada, alterada o firmada por otro: rechazada (I-P7)', async () => {
  const ir = async (ruta, h) => (await fetch(url + ruta, { headers: h })).status;
  const h = await puente.cabeceras('GET', '/v1/estado');
  assert.equal(await ir('/v1/estado', h), 200);
  assert.equal(await ir('/v1/estado', h), 401, 'repetida');
  assert.equal(await ir('/v1/ofertas', await puente.cabeceras('GET', '/v1/estado')), 401, 'otra ruta');
  assert.equal(await ir('/v1/ofertas?desde=1', await puente.cabeceras('GET', '/v1/ofertas')), 401, 'consulta añadida');
  assert.equal(await ir('/v1/ofertas?desde=1', await puente.cabeceras('GET', '/v1/ofertas?desde=1')), 200, 'consulta firmada');
  puente.servidor = 'otro.servidor';
  assert.equal(await ir('/v1/estado', await puente.cabeceras('GET', '/v1/estado')), 401, 'firmada para otro servidor');
  puente.servidor = new URL(url).host;
  assert.equal(await ir('/v1/estado', await puente.cabeceras('GET', '/v1/estado', { hora: Date.now() - 61_000 })), 401, 'vieja');
  const otro = await new Puente(url, join(dir, 'otro.json')).cargar();
  otro.datos.id = puente.datos.id;
  assert.equal(await ir('/v1/ofertas', await otro.cabeceras('GET', '/v1/ofertas')), 401, 'otra clave');
  assert.equal(await ir('/v1/ofertas', {}), 401, 'sin firma');
});

test('cambiar cantidad, referencia, empresa o contenido impide abrir (I-P9)', async () => {
  const [o] = await puente.pedir('/v1/ofertas');
  assert.equal((await puente.abrir(o)).unitPrice, 3.42);
  const cambios = {
    quantity: 5, part_number: '6206', brand: 'FAG', sender_org_id: ANA.org, receiver_org_id: BLAS.org, circle_id: HILO,
    iv: '00'.repeat(12), ciphertext: o.ciphertext.replace(/^../, (b) => (b === '00' ? '01' : '00')),
  };
  for (const [campo, valor] of Object.entries(cambios)) {
    await assert.rejects(puente.abrir({ ...o, [campo]: valor }), /no abre/, campo);
  }
});

test('la base exige envolver para el puente: ni falta ni sobra (D-6)', async () => {
  const d = await web('beta', 'destinatarios');
  assert.equal(d.puentes.length, 1);
  await assert.rejects(web('beta', 'ofertar', await preparar({ ...d, puentes: [] }, 'SIN-PUENTE', 1)), { estado: 409 });
  const { rows } = await base.dueno.query(`select 1 from public.thread_items where part_number = 'SIN-PUENTE'`);
  assert.equal(rows.length, 0, 'la oferta tampoco queda a medias');

  // Y tampoco entra escribiendo en la tabla sin pasar por la función.
  await assert.rejects(base.comoPersona(BLAS.id, `insert into public.thread_items (thread_id, sender_org_id, sender_member_id,
    item_type, part_number, brand, estado_oferta, quantity, content_ciphertext, content_iv)
    values ($1, $2, $3, 'OFERTA', 'DIRECTA', 'SKF', 'Pendiente', 1, '\\x00', decode(repeat('00', 12), 'hex'))`,
  [HILO, BLAS.org, BLAS.id]), /puentes de esta conversación/);
});

test('una pública que no sirve para cifrar no se da de alta (B-27)', async () => {
  const p = await new Puente(url, join(dir, 'orden-bajo.json')).cargar();
  p.par = { ...p.par, publicKey: new Uint8Array(32) };
  await assert.rejects(p.darDeAlta(await codigoNuevo(), 'x'), /no sirve/);
});

test('ninguna máquina acepta: ni el rol de la API ni el dueño de la base sin persona (I-P1)', async () => {
  const [{ id }] = await puente.ofertas();
  const sql = `update public.thread_items set estado_oferta = 'Aceptada' where id = $1`;
  await assert.rejects(base.api.query(sql, [id]), /permission denied/);
  await assert.rejects(base.dueno.query(sql, [id]), /exige una persona/);
  await assert.rejects(base.comoPersona(BLAS.id, sql, [id]), /Una oferta la decide quien la recibe|exige una persona/);

  // Una función de la API con un fallo, y alguien que se hace pasar por Ana en el ajuste de sesión.
  await base.dueno.query(`create function api.con_fallo(p uuid) returns void language sql security definer
    set search_path = public, pg_temp as $$ update public.thread_items set estado_oferta = 'Aceptada' where id = p $$`);
  await base.dueno.query('grant execute on function api.con_fallo(uuid) to ringworld_api');
  const c = await base.api.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ANA.id]);
    await assert.rejects(c.query('select api.con_fallo($1)', [id]), /exige una persona/, 'identidad falsificada');
  } finally {
    c.release(true);
    await base.dueno.query('drop function api.con_fallo(uuid)');
  }

  // Ni naciendo ya aceptada, ni creando el pedido a mano.
  await assert.rejects(base.dueno.query(`insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type,
    part_number, brand, estado_oferta, quantity, content_ciphertext, content_iv)
    select thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, 'Aceptada', quantity, content_ciphertext,
           content_iv from public.thread_items where id = $1`, [id]), /exige una persona/);
  await assert.rejects(base.dueno.query(`insert into public.orders (origin, customer_org_id, supplier_org_id, offer_item_id,
    part_number, brand, quantity, content_ciphertext, content_iv)
    select 'OFERTA', $2, sender_org_id, id, part_number, brand, quantity, content_ciphertext, content_iv
      from public.thread_items where id = $1`, [id, ANA.org]), /Un pedido nace de una persona/);

  await base.comoPersona(ANA.id, sql, [id]);
  const { rows } = await base.dueno.query('select customer_org_id from public.orders where offer_item_id = $1', [id]);
  assert.equal(rows[0].customer_org_id, ANA.org, 'con una persona sí, y nace su pedido');
});

test('una función de la API con un fallo no reescribe lo escrito en un hilo (N-1)', async () => {
  const [{ id }] = await puente.ofertas();
  await base.dueno.query(`create function api.con_fallo(p uuid) returns void language sql security definer
    set search_path = public, pg_temp as $$ update public.thread_items set quantity = 99999 where id = p $$`);
  await base.dueno.query('grant execute on function api.con_fallo(uuid) to ringworld_api');
  try {
    await assert.rejects(base.api.query('select api.con_fallo($1)', [id]), /no se reescribe/);
  } finally {
    await base.dueno.query('drop function api.con_fallo(uuid)');
  }
});

test('una fecha atrasada no se salta la envoltura del puente (N-4)', async () => {
  await assert.rejects(base.comoPersona(BLAS.id, `insert into public.thread_items (thread_id, sender_org_id, sender_member_id,
    item_type, part_number, brand, estado_oferta, quantity, content_ciphertext, content_iv, created_at)
    values ($1, $2, $3, 'OFERTA', 'ATRASADA', 'SKF', 'Pendiente', 1, '\\x00', decode(repeat('00', 12), 'hex'), '2000-01-01')`,
  [HILO, BLAS.org, BLAS.id]), /puentes de esta conversación/);
});

test('el rol de la API no tiene ninguna tabla ni ninguna función fuera de `api` (I-P2)', async () => {
  const { rows: tablas } = await base.dueno.query(`select c.oid::regclass::text as t from pg_class c
    join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'app', 'auth', 'api') and c.relkind in ('r', 'v', 'm', 'p')
     and has_table_privilege('ringworld_api', c.oid, 'select, insert, update, delete')`);
  assert.deepEqual(tablas, []);
  const { rows: funciones } = await base.dueno.query(`select p.oid::regprocedure::text as f from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app') and p.prosecdef
     and has_schema_privilege('ringworld_api', n.oid, 'usage') and has_function_privilege('ringworld_api', p.oid, 'execute')`);
  assert.deepEqual(funciones, []);
  const { rows: [rol] } = await base.dueno.query(`select rolbypassrls, rolsuper from pg_roles where rolname = 'ringworld_api'`);
  assert.deepEqual(rol, { rolbypassrls: false, rolsuper: false });
});

test('una sesión de persona no lee las tablas del puente', async () => {
  for (const t of ['technical_principals', 'principal_enrollment_codes', 'thread_item_principal_keys', 'api_request_nonces']) {
    await assert.rejects(base.comoPersona(ANA.id, `select * from public.${t}`), /permission denied/, t);
  }
});

test('PUERTA · retirado, no abre la siguiente; la persona sí (I-P5)', async () => {
  const preparada = await preparar(await web('beta', 'destinatarios'), 'EN-VUELO', 9);
  await web('alpha', 'retirar', { id: puente.datos.id });

  await assert.rejects(web('beta', 'ofertar', preparada), { estado: 409 }, 'lo cifrado para él antes de retirarlo no entra');
  await ofertar('6306-ZZ', 7.77);
  await assert.rejects(puente.ofertas(), /no está activo/);
  assert.equal(await leeAna('6306-ZZ'), 7.77);

  const { rows } = await base.dueno.query('select count(*)::int as n from public.thread_item_principal_keys');
  assert.equal(rows[0].n, 0, 'no queda ninguna envoltura suya');
  await assert.rejects(
    base.dueno.query(`update public.technical_principals set state = 'ACTIVO' where id = $1`, [puente.datos.id]), /no vuelve/);
});

test('retirar y ofertar a la vez: la oferta espera a la retirada y se rechaza', async () => {
  const p = await new Puente(url, join(dir, 'carrera.json')).cargar();
  await p.darDeAlta(await codigoNuevo(), 'Carrera');
  const f = (await web('alpha', 'puentes')).find((x) => x.id === p.datos.id);
  await web('alpha', 'aprobar', { id: f.id, box: f.box_public_key, sign: f.sign_public_key });
  const preparada = await preparar(await web('beta', 'destinatarios'), 'CARRERA', 5);

  // La retirada está hecha y sin confirmar cuando llega la oferta.
  const c = await base.dueno.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ANA.id]);
    await c.query('set local role authenticated');
    await c.query('select public.revoke_bridge($1)', [f.id]);
    let acabada = false;
    const oferta = web('beta', 'ofertar', preparada).then(() => 'entra', (e) => e.estado).finally(() => { acabada = true; });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(acabada, false, 'la oferta espera');
    await c.query('commit');
    assert.equal(await oferta, 409);
  } finally {
    c.release();
  }
  const { rows } = await base.dueno.query('select count(*)::int as n from public.thread_item_principal_keys');
  assert.equal(rows[0].n, 0);
});

test('las claves privadas no salen del puente (I-P6)', () => {
  const d = JSON.parse(readFileSync(join(dir, 'puente.json'), 'utf8'));
  const salido = JSON.stringify(puente.rastro);
  assert.ok(puente.rastro.length > 5 && salido.includes(d.signPublica));
  const semillaFirma = d.signPrivada.slice(-64);
  for (const secreto of [d.boxPrivada, d.signPrivada, semillaFirma]) assert.ok(!salido.includes(secreto));
});
