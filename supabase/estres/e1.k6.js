// E1 contra PostgREST (`UMBRAL-ESTRES-RINGWORLD.md`): 50 usuarios, 1 min de calentamiento que no cuenta y 10 en
// régimen; después, lotes de 50 referencias como los manda la web (5 a la vez). Se lanza con k6.mjs.
// Escrito por Claude Code (Sonnet 5.5).
import http from 'k6/http';
import { check, sleep, fail } from 'k6';
import exec from 'k6/execution';
import { Trend, Rate } from 'k6/metrics';

const URL = __ENV.STRESS_API_URL;
const KEY = __ENV.STRESS_API_KEY;
const PW = __ENV.STRESS_USER_PW;
const busqueda = new Trend('busqueda_dos_fases', true);
const lote = new Trend('lote_50', true);
const errores = new Rate('errores');

// Las mismas familias que `medir.sql`, con más variedad.
const PREFIJOS = ['60', '62', '63', '68', '69', '72', '22', '30', '32', 'NU2'];
const SUFIJOS = ['', '-2RS', '-ZZ', '-2Z', ' C3', '-2RS C3', ' E', ' K'];
const azar = (a) => a[Math.floor(Math.random() * a.length)];
const dos = () => String(Math.floor(Math.random() ** 2 * 100)).padStart(2, '0');

function referencia() {
  const r = Math.random();
  if (r < 0.5) return { p_ref: azar(PREFIJOS) + dos() + azar(SUFIJOS) };
  if (r < 0.8) return { p_ref: azar(PREFIJOS) + dos() };
  if (r < 0.85) return { p_ref: azar(PREFIJOS) };
  if (r < 0.95) return { p_ref: '2RS', p_contains: true };
  return { p_ref: 'ZZZZ9' };
}

const DUR = __ENV.DURACION || '10m';
export const options = {
  setupTimeout: '15m',
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max', 'count'],
  scenarios: {
    calentamiento: { executor: 'constant-vus', vus: 50, duration: '1m', exec: 'buscar', tags: { fase: 'calentamiento' } },
    regimen: { executor: 'constant-vus', vus: 50, duration: DUR, startTime: '1m', exec: 'buscar', tags: { fase: 'regimen' } },
    lotes: { executor: 'per-vu-iterations', vus: 1, iterations: 20, startTime: __ENV.INICIO_LOTES || '11m30s', maxDuration: '10m', exec: 'loteDe50' },
  },
  // Los límites de rechazo de la tabla de E1 con 500k.
  thresholds: {
    'busqueda_dos_fases{fase:regimen}': ['p(95)<1000'],
    lote_50: ['p(95)<10000'],
    errores: ['rate<0.01'],
  },
};

export function setup() {
  const sesiones = [];
  for (let i = 1; i <= 50; i++) {
    // Supabase limita los inicios de sesión por IP (429): se espera y se reintenta.
    let r;
    for (let intento = 0; intento < 60; intento++) {
      r = http.post(`${URL}/auth/v1/token?grant_type=password`, JSON.stringify({ email: `u${i}@estres.test`, password: PW }), {
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
      });
      if (r.status !== 429) break;
      sleep(10);
    }
    if (r.status !== 200) fail(`no entra u${i}: ${r.status}`);
    sesiones.push(r.json('access_token'));
    sleep(0.3);
  }
  return { sesiones };
}

const cabeceras = (t) => ({ headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } });
const rpc = (fn, cuerpo, t) => http.post(`${URL}/rest/v1/rpc/${fn}`, JSON.stringify(cuerpo), { ...cabeceras(t), tags: { rpc: fn } });

function bien(r) {
  const ok = check(r, { 'responde 200': (x) => x.status === 200 });
  errores.add(!ok);
  // Una muestra de los fallos, para saber de qué son.
  if (!ok && Math.random() < 0.1) console.warn(`fallo ${r.status} ${String(r.body).slice(0, 160)}`);
  return ok;
}

export function buscar(data) {
  const t = data.sesiones[(exec.vu.idInTest - 1) % data.sesiones.length];
  const a = rpc('search_part_keys', referencia(), t);
  if (bien(a)) {
    let ms = a.timings.duration;
    const claves = a.json().map((f) => f.part_key);
    if (claves.length) {
      const b = rpc('search_offers', { p_keys: claves }, t);
      bien(b);
      ms += b.timings.duration;
    }
    busqueda.add(ms);
  }
  sleep(1 + Math.random() * 2);
}

export function loteDe50(data) {
  const t = azar(data.sesiones);
  const refs = Array.from({ length: 50 }, () => azar(PREFIJOS) + dos() + azar(SUFIJOS));
  const inicio = Date.now();
  for (let i = 0; i < refs.length; i += 5) {
    const peticiones = refs.slice(i, i + 5).map((ref) => ({
      method: 'POST', url: `${URL}/rest/v1/rpc/search_offers`,
      body: JSON.stringify({ p_keys: [ref], p_page_size: 200 }), params: cabeceras(t),
    }));
    http.batch(peticiones).forEach(bien);
  }
  lote.add(Date.now() - inicio);
}
