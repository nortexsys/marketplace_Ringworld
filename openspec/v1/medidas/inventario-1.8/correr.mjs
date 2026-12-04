// Medida 1.8 B en ringworld-e2e por la Management API (`database/query`). Solo el ref de e2e. El token se lee de
// app/.env y no se imprime. Uso, desde la raíz del repositorio:
//   node openspec/v1/medidas/inventario-1.8/correr.mjs montaje
//   node openspec/v1/medidas/inventario-1.8/correr.mjs medir [repeticiones=40] [llamadas=6] [referencia=6205-12] [quienes=mercado,todo,tarifa]
//   node openspec/v1/medidas/inventario-1.8/correr.mjs limpieza
// `medir` escribe resultados-<quienes>[-<variante>].json junto a este fichero. Con VARIANTE=x en el entorno, mide
// con variante-x.sql puesta dentro de la misma transacción, que se deshace al terminar.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
// La puerta de Playwright de la CI corre contra esta misma base: medir a la vez ensucia la medida y los `alter
// policy` de la medida bloquean sus pruebas (4-dic, un interbloqueo). Sin CI en marcha, o no se mide.
const enMarcha = execSync('gh run list --branch mvp/bootstrap --status in_progress --json databaseId -q length',
  { encoding: 'utf8' }).trim();
if (enMarcha !== '0') { console.error(`hay ${enMarcha} ejecución(es) de CI en marcha contra e2e: espera`); process.exit(3); }
const REF = 'ogdhyzgjjbbikjbkhxmu';
const env = readFileSync('app/.env', 'utf8');
const token = env.match(/^SUPABASE_ACCESS_TOKEN=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, '');
if (!token) { console.error('sin token'); process.exit(2); }
const leer = (f) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');

async function sql(query, etiqueta) {
  const t0 = Date.now();
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const cuerpo = await res.json().catch(() => ({}));
  console.log(`${etiqueta}: HTTP ${res.status} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { ok: res.ok, mensaje: String(cuerpo.message ?? '') };
}

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const r2 = (x) => Math.round(x * 100) / 100;

// La 0089 entera como un EXECUTE dentro del bloque de la medida: se deshace con él.
const migracion = () => {
  const m = readFileSync('supabase/migrations/0089_rendimiento_de_los_circulos.sql', 'utf8');
  if (m.includes('$mig$')) throw new Error('la 0089 contiene $mig$');
  return 'execute $mig$' + m + '$mig$;';
};
const [modo, ...args] = process.argv.slice(2);
if (modo === 'montaje') {
  for (let paso = 0; paso <= 6; paso++) {
    const { ok, mensaje } = await sql(leer('montaje.sql').replaceAll('__PASO__', String(paso)), `montaje ${paso}`);
    if (!ok) { console.error(mensaje.slice(0, 800)); process.exit(1); }
  }
} else if (modo === 'limpieza') {
  for (let k = 0; k < 20; k++) {
    const { ok, mensaje } = await sql(leer('limpieza.sql').replaceAll('__LOTE__', '100000').replaceAll('__FINAL__', 'false'), `limpieza ${k}`);
    if (!ok) { console.error(mensaje.slice(0, 800)); process.exit(1); }
    const quedan = await sql(`select count(*) from public.inventory_lines where org_id = 'e1900000-0000-4000-8000-000000000001'`, 'quedan');
    if (!quedan.ok) process.exit(1);
    // La respuesta de database/query es el JSON de filas; aquí basta con volver a probar la final.
    const fin = await sql(leer('limpieza.sql').replaceAll('__LOTE__', '0').replaceAll('__FINAL__', 'true'), 'limpieza final');
    if (fin.ok) break;
  }
} else if (modo === 'medir') {
  const [n = '40', llamadas = '6', ref = '6205-12', quienes = 'mercado,todo,tarifa'] = args;
  const Q = quienes.split(',');
  const VARIANTE = process.env.VARIANTE ?? '';  // vacío: la base tal cual; si no, variante-<VARIANTE>.sql
  const muestras = {}; let vistas = null;
  for (let k = 0; k < Number(llamadas); k++) {
    const orden = Q.map((_, i) => Q[(i + k) % Q.length]);  // el orden rota en cada llamada
    const q = leer('medir.sql').replaceAll('__N__', String(Number(n))).replaceAll('__REF__', ref.replace(/'/g, ''))
      .replaceAll('__ORDEN__', orden.map((o) => `'${o}'`).join(', '))
      .replaceAll('__PROLOGO__', () => (VARIANTE === '0089' ? migracion()  // función: sin patrones $
        : VARIANTE ? leer(`variante-${VARIANTE}.sql`) : ''));
    const { mensaje } = await sql(q, `medir ${orden.join(',')}`);
    const m = mensaje.match(/MEDIDA_1_8B (\{[\s\S]*?\})\s*\nCONTEXT/);
    if (!m) { console.error(mensaje.slice(0, 800)); process.exit(1); }
    const d = JSON.parse(m[1]);
    vistas = d.vistas;
    for (const [quien, xs] of Object.entries(d.tiempos)) (muestras[quien] ??= []).push(...xs);
  }
  const base = muestras.mercado ? pct(muestras.mercado, 0.95) : NaN;
  const resumen = Object.fromEntries(Object.entries(muestras).map(([quien, xs]) => [quien, {
    n: xs.length, p50: r2(pct(xs, 0.5)), p95: r2(pct(xs, 0.95)),
    p95_frente_a_mercado_pct: r2((pct(xs, 0.95) / base - 1) * 100), lo_que_ve: vistas[quien] }]));
  console.log(JSON.stringify(resumen, null, 1));
  writeFileSync(new URL(`./resultados-${Q.join('-')}${VARIANTE ? '-' + VARIANTE : ''}.json`, import.meta.url),
    JSON.stringify({ medido: new Date().toISOString(), ref: REF, variante: VARIANTE || 'base', referencia: ref, repeticiones: Number(n),
                     llamadas: Number(llamadas), resumen, muestras }, null, 1));
} else {
  console.error('modo: montaje | medir | limpieza'); process.exit(2);
}
