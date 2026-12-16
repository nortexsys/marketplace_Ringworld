// Hace de web (dos sesiones simuladas, solo en este equipo) y de función `api` (ADR-006 D-2, D-3).
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { ANA, BLAS, HILO, SEMILLA } from './base.mjs';
import { wrapBytesFor } from '../../app/src/lib/crypto.ts';
import { mensajeAFirmar } from './comun.ts';

const leer = (r) => readFileSync(new URL(r, import.meta.url), 'utf8');
const PREFIJO_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
const VENTANA_MS = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX32 = /^[0-9a-f]{64}$/i;
const aHex = (fila) =>
  Object.fromEntries(Object.entries(fila).map(([k, v]) => [k, Buffer.isBuffer(v) ? v.toString('hex') : v]));

class Rechazo extends Error {
  constructor(estado, m) { super(m); this.estado = estado; }
}

function firmaVale(publica, mensaje, firma) {
  if (!/^[0-9a-f]{128}$/i.test(firma ?? '')) return false;
  const clave = createPublicKey({ key: Buffer.concat([PREFIJO_ED25519, publica]), format: 'der', type: 'spki' });
  return verify(null, mensaje, clave, Buffer.from(firma, 'hex'));
}

export function crearServidor({ api, comoPersona }) {
  const yo = { alpha: ANA, beta: BLAS };
  const web = {
    yo: async (p) => ({ ...p, semilla: SEMILLA }),
    codigo: async (p, b) =>
      (await comoPersona(p.id, 'select public.create_bridge_code($1) as caduca', [b.resumen]))[0],
    puentes: async (p) => (await comoPersona(p.id, 'select * from public.my_bridges()')).map(aHex),
    aprobar: (p, b) => comoPersona(p.id, 'select public.approve_bridge($1, $2, $3)', [b.id, b.box, b.sign]),
    retirar: (p, b) => comoPersona(p.id, 'select public.revoke_bridge($1)', [b.id]),
    destinatarios: async (p) => ({
      personas: (await comoPersona(p.id, 'select * from public.thread_public_keys($1)', [HILO])).map(aHex),
      puentes: (await comoPersona(p.id, 'select * from public.thread_principal_keys($1)', [HILO])).map(aHex),
    }),
    ofertar: async (p, b) => (await comoPersona(p.id,
      'select public.create_offer_with_principals($1, $2, $3, $4, $5, $6, $7, $8) as id',
      [HILO, b.referencia, b.marca, b.ciphertext, b.iv, JSON.stringify(b.claves), b.cantidad,
        JSON.stringify(b.puentes)]))[0],
    ofertas: async (p) => (await comoPersona(p.id,
      `select i.id, i.part_number, i.brand, i.quantity, i.content_ciphertext, i.content_iv,
              k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey
         from public.thread_items i
         join public.thread_item_keys k on k.item_id = i.id and k.recipient_member_id = auth.uid()
        where i.item_type = 'OFERTA' order by i.created_at desc limit 100`)).map(aHex),
  };

  async function v1(req, ruta, cuerpo) {
    const servidor = req.headers.host; // en producción, el nombre fijo de la API y no la cabecera
    if (req.method === 'POST' && ruta === '/v1/alta') {
      const b = JSON.parse(cuerpo);
      if (!HEX32.test(b.box) || !HEX32.test(b.sign) || typeof b.codigo !== 'string' || typeof b.nombre !== 'string') {
        throw new Rechazo(400, 'Alta mal formada.');
      }
      const m = await mensajeAFirmar({ principal: '', servidor, metodo: 'POST', ruta, cuerpo, hora: '', numero: '' });
      if (!firmaVale(Buffer.from(b.sign, 'hex'), m, req.headers['x-rw-firma'])) {
        throw new Rechazo(401, 'La firma del alta no vale.');
      }
      // Una pública de orden bajo no sirve para cifrar y dejaría sin enviar a quien escribiera a esta empresa (B-27).
      await wrapBytesFor(new Uint8Array(32), new Uint8Array(Buffer.from(b.box, 'hex')), { info: 'ringworld/prueba-de-clave' })
        .catch(() => { throw new Rechazo(400, 'La clave del puente no sirve.'); });
      const resumen = createHash('sha256').update(b.codigo).digest('hex');
      return (await api.query('select * from api.enroll($1, $2, $3, $4)', [resumen, b.nombre, b.box, b.sign])).rows[0];
    }

    const { 'x-rw-principal': principal, 'x-rw-hora': hora, 'x-rw-numero': numero, 'x-rw-firma': firma } = req.headers;
    if (!UUID.test(principal ?? '') || !/^\d{13}$/.test(hora ?? '') || !/^[0-9a-f]{32}$/.test(numero ?? '')) {
      throw new Rechazo(401, 'Falta la firma.');
    }
    if (Math.abs(Date.now() - Number(hora)) > VENTANA_MS) throw new Rechazo(401, 'Petición caducada.');
    const publica = (await api.query('select api.sign_key($1) as k', [principal])).rows[0].k;
    const m = await mensajeAFirmar({ principal, servidor, metodo: req.method, ruta, cuerpo, hora, numero });
    if (!publica || !firmaVale(publica, m, firma)) throw new Rechazo(401, 'La firma no vale.');
    await api.query('select api.use_nonce($1, $2)', [principal, numero]);

    const camino = ruta.split('?')[0];
    if (req.method === 'GET' && camino === '/v1/estado') {
      return (await api.query('select api.my_state($1) as estado', [principal])).rows[0];
    }
    if (req.method === 'GET' && camino === '/v1/ofertas') {
      return (await api.query('select * from api.offers($1)', [principal])).rows.map(aHex);
    }
    throw new Rechazo(404, 'No existe.');
  }

  return createServer(async (req, res) => {
    const enviar = (estado, tipo, c) => {
      res.writeHead(estado, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-store' });
      res.end(c);
    };
    try {
      const ruta = new URL(req.url, 'http://x').pathname;
      let cuerpo = '';
      for await (const t of req) {
        cuerpo += t;
        if (cuerpo.length > 200_000) throw new Rechazo(413, 'Demasiado grande.');
      }
      if (ruta === '/') return enviar(200, 'text/html', leer('./web.html'));
      // El navegador usa el mismo TypeScript que la aplicación, con los tipos quitados al servirlo.
      if (ruta === '/prototipos/puente/comun.ts') {
        return enviar(200, 'text/javascript', stripTypeScriptTypes(leer('./comun.ts')));
      }
      if (ruta === '/app/src/lib/crypto.ts') {
        return enviar(200, 'text/javascript', stripTypeScriptTypes(leer('../../app/src/lib/crypto.ts')));
      }
      if (ruta.startsWith('/v1/')) return enviar(200, 'application/json', JSON.stringify(await v1(req, req.url, cuerpo)));

      const [, w, quien, accion] = ruta.split('/');
      if (w === 'web' && req.method === 'POST' && Object.hasOwn(yo, quien) && Object.hasOwn(web, accion)) {
        // Exigir JSON impide que otra web abierta en este navegador use las sesiones simuladas.
        if (req.headers['content-type'] !== 'application/json') throw new Rechazo(415, 'Solo JSON.');
        const r = await web[accion](yo[quien], JSON.parse(cuerpo || '{}'));
        return enviar(200, 'application/json', JSON.stringify(r ?? null));
      }
      throw new Rechazo(404, 'No existe.');
    } catch (e) {
      const porCodigo = { 28000: 401, 42501: 403, 40001: 409 };
      enviar(e.estado ?? porCodigo[e.code] ?? 400, 'application/json', JSON.stringify({ error: e.message }));
    }
  });
}
