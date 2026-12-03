// Medida de red y base del recifrado (ADR-005 §10) contra ringworld-e2e, sobre lo que monta `montaje.sql`.
// Por cada lote: lee las filas de la versión vieja por RPC, cifra con AES-256-GCM (IV nuevo, 64 bytes de
// claro) y sube el lote por RPC, con bytea en `\x…` como lo recibe PostgREST. Mide red, base y CPU.
//
// Uso: node medir.mjs <version_vieja> <version_nueva> [secuencial|solapado] [lote]
// La clave de servicio se pide a la Management API con SUPABASE_ACCESS_TOKEN y solo vive en memoria:
// no se imprime ni se escribe (CLAUDE.md §1.1).
import { execFileSync } from 'node:child_process';
import { webcrypto as wc } from 'node:crypto';

const REF = 'ogdhyzgjjbbikjbkhxmu'; // solo e2e: este script no acepta otro destino
const OWNER = '00000000-0000-4000-8000-0000000000a1';
const CIRCLE = '00000000-0000-4000-8000-0000000000c1';
const [vVieja, vNueva] = [Number(process.argv[2] ?? 7), Number(process.argv[3] ?? 8)];
const MODO = process.argv[4] ?? 'secuencial';
const LOTE = Number(process.argv[5] ?? 20000);

let token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token && process.platform === 'win32') {
  const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', 'SUPABASE_ACCESS_TOKEN'], { encoding: 'utf8' });
  token = out.match(/SUPABASE_ACCESS_TOKEN\s+REG_(?:EXPAND_)?SZ\s+(\S+)/)?.[1];
}
if (!token) throw new Error('falta SUPABASE_ACCESS_TOKEN');
const claves = await (await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys?reveal=true`,
  { headers: { Authorization: `Bearer ${token}` } })).json();
const servicio = claves.find((k) => k.name === 'service_role')?.api_key;
if (!servicio) throw new Error('sin clave service_role');

const URL_BASE = `https://${REF}.supabase.co/rest/v1/rpc/`;
const enc = new TextEncoder();
async function rpc(nombre, cuerpo) {
  const json = JSON.stringify(cuerpo);
  const t0 = performance.now();
  const r = await fetch(URL_BASE + nombre, {
    method: 'POST',
    headers: { apikey: servicio, Authorization: `Bearer ${servicio}`, 'Content-Type': 'application/json' },
    body: json,
  });
  const texto = await r.text();
  const ms = performance.now() - t0;
  if (!r.ok) throw new Error(`${nombre} ${r.status}: ${texto.slice(0, 300)}`);
  return { datos: JSON.parse(texto), ms, subida: enc.encode(json).length, bajada: enc.encode(texto).length };
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const hex = (b) => { let s = '\\x'; for (let i = 0; i < b.length; i++) s += HEX[b[i]]; return s; };
const clave = await wc.subtle.importKey('raw', wc.getRandomValues(new Uint8Array(32)), 'AES-GCM', false, ['encrypt']);
const claro = new Uint8Array(64).fill(0x20);

async function recifrar(filas) {
  const t0 = performance.now();
  const salida = await Promise.all(filas.map(async (f) => {
    const iv = wc.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await wc.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(f.part_key) }, clave, claro));
    return { part_key: f.part_key, brand_key: f.brand_key, key_version: vNueva, price_iv: hex(iv), price_ciphertext: hex(ct) };
  }));
  return { salida, ms: performance.now() - t0 };
}

const leer = (desde) => rpc('medida_recifrado_leer', { p_owner: OWNER, p_circle: CIRCLE, p_version: vVieja, p_desde: desde, p_n: LOTE });
const escribir = (rows) => rpc('medida_recifrado_escribir', { p_owner: OWNER, p_circle: CIRCLE, p_version_vieja: vVieja, p_rows: rows });

const tot = { filas: 0, lotes: 0, msLeer: 0, msCpu: 0, msEscribir: 0, msBase: 0, subida: 0, bajada: 0, maxLoteMs: 0 };
const tInicio = performance.now();
let desde = null;
let lectura = await leer(desde);
while (lectura.datos.length > 0) {
  const tl = performance.now();
  const filas = lectura.datos;
  tot.msLeer += lectura.ms; tot.bajada += lectura.bajada;
  desde = filas[filas.length - 1].part_key;
  const siguiente = MODO === 'solapado' ? leer(desde) : null; // la bajada del siguiente lote, mientras tanto
  const { salida, ms: msCpu } = await recifrar(filas);
  const e = await escribir(salida);
  if (e.datos.filas !== filas.length) throw new Error(`lote ${tot.lotes + 1}: escribió ${e.datos.filas} de ${filas.length}`);
  tot.msCpu += msCpu; tot.msEscribir += e.ms; tot.msBase += e.datos.ms_base; tot.subida += e.subida;
  tot.filas += filas.length; tot.lotes++;
  lectura = siguiente ? await siguiente : await leer(desde);
  tot.maxLoteMs = Math.max(tot.maxLoteMs, performance.now() - tl);
  process.stderr.write(`lote ${tot.lotes}: ${filas.length} filas · ${(performance.now() - tl).toFixed(0)} ms\n`);
}
const totalMs = performance.now() - tInicio;
console.log(JSON.stringify({
  modo: MODO, lote: LOTE, versiones: [vVieja, vNueva], filas: tot.filas, lotes: tot.lotes,
  totalS: +(totalMs / 1000).toFixed(1),
  leerS: +(tot.msLeer / 1000).toFixed(1), cpuS: +(tot.msCpu / 1000).toFixed(1),
  escribirS: +(tot.msEscribir / 1000).toFixed(1), dentroDeLaBaseS: +(tot.msBase / 1000).toFixed(1),
  maxLoteS: +(tot.maxLoteMs / 1000).toFixed(1),
  subidaMB: +(tot.subida / 1e6).toFixed(1), bajadaMB: +(tot.bajada / 1e6).toFixed(1),
  subidaMbitS: +((tot.subida * 8 / 1e6) / ((tot.msEscribir - tot.msBase) / 1000)).toFixed(1),
}));
