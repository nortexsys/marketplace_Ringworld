// Corre medir.sql en ringworld-e2e por la Management API (`database/query`) varias veces y junta las muestras.
// Cada llamada siembra, mide y lo deshace todo (termina en error a propósito; las muestras van en el mensaje).
// Solo el ref de e2e. El token se lee de app/.env y no se imprime.
//
// Uso, desde la raíz del repositorio:
//   node openspec/v1/medidas/hilos-1.8/correr.mjs [repeticiones=150] [llamadas por persona=6] [variantes=con,sin]
// Variantes: con (0086 tal cual), sin (antes de la 0086), arr (el arreglo candidato).
// Escribe resultados-<variantes>.json junto a este fichero.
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
// La 0089 entera como un EXECUTE dentro del bloque de la medida: se deshace con él.
const migracion = () => {
  const m = readFileSync('supabase/migrations/0089_rendimiento_de_los_circulos.sql', 'utf8');
  if (m.includes('$mig$')) throw new Error('la 0089 contiene $mig$');
  return 'execute $mig$' + m + '$mig$;';
};
const [n = '150', llamadas = '6', variantes = 'con,sin'] = process.argv.slice(2);
const LADOS = variantes.split(',');
const plantilla = readFileSync(new URL('./medir.sql', import.meta.url), 'utf8');

async function una(rondas, quien) {
  const query = plantilla
    .replaceAll('__N__', String(Number(n)))
    .replaceAll('__RONDAS__', rondas.map((r) => `'${r}'`).join(', '))
    .replaceAll('__QUIEN__', quien === 'editor' ? 'm_editor' : 'm_admin')
    .replaceAll('__MIGRACION__', () => (rondas.includes('nueva') ? migracion() : ''));  // función: sin patrones $
  const t0 = Date.now();
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const cuerpo = await res.json().catch(() => ({}));
  const m = String(cuerpo.message ?? '').match(/MEDIDA_1_8 (\{[\s\S]*?\})\s*\nCONTEXT/);
  if (!m) throw new Error(`sin muestras (HTTP ${res.status}): ${String(cuerpo.message ?? '').slice(0, 600)}`);
  console.log(`${quien} ${rondas.join(',')}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return JSON.parse(m[1]);
}

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};

const muestras = {};
for (const quien of ['admin', 'editor']) {
  for (let k = 0; k < Number(llamadas); k++) {
    // Cada llamada rota el orden de las variantes, para que la deriva caiga en todas.
    const rondas = LADOS.map((_, i) => LADOS[(i + k) % LADOS.length]);
    let t;
    try { t = await una(rondas, quien); }
    catch (e) { console.error(`reintento tras: ${String(e.message).slice(0, 160)}`); t = await una(rondas, quien); }
    for (const [clave, xs] of Object.entries(t)) (muestras[clave] ??= []).push(...xs);
  }
}

const resumen = {};
for (const quien of ['admin', 'editor']) {
  for (const consulta of ['lista', 'hilo']) {
    const r = (x) => Math.round(x * 100) / 100;
    const sin = muestras[`sin_${quien}_${consulta}`];
    const fila = { n: sin.length };
    for (const lado of LADOS) {
      const xs = muestras[`${lado}_${quien}_${consulta}`];
      fila[lado] = { p50: r(pct(xs, 0.5)), p95: r(pct(xs, 0.95)),
                     ...(lado === 'sin' ? {} : { p95_frente_a_sin_pct: r((pct(xs, 0.95) / pct(sin, 0.95) - 1) * 100) }) };
    }
    resumen[`${quien}_${consulta}`] = fila;
  }
}
console.log(JSON.stringify(resumen, null, 1));
writeFileSync(new URL(`./resultados-${LADOS.join('-')}.json`, import.meta.url),
  JSON.stringify({ medido: new Date().toISOString(), ref: REF, repeticiones: Number(n), llamadas: Number(llamadas),
                   resumen, muestras }, null, 1));
