#!/usr/bin/env node
/**
 * Lanza un guion de k6 (imagen de Docker) contra el proyecto de estrés.
 *
 *   node supabase/estres/k6.mjs e1.k6.js
 *
 * Necesita en `app/.env.stress`: STRESS_API_KEY (la clave publicable del proyecto) y STRESS_USER_PW (la pone
 * psql.mjs al sembrar). Las dos viajan por variables de entorno. Escrito por Claude Code (Sonnet 5.5).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const env = readFileSync(join(aqui, '..', '..', 'app', '.env.stress'), 'utf8');
const leer = (k) => env.match(new RegExp(`^${k}=(\\S+)`, 'm'))?.[1];
const key = leer('STRESS_API_KEY');
const pw = leer('STRESS_USER_PW');
if (!key || !pw) {
  console.error('Faltan STRESS_API_KEY o STRESS_USER_PW en app/.env.stress');
  process.exit(1);
}

const [guion = 'e1.k6.js'] = process.argv.slice(2);
const r = spawnSync(
  'docker',
  ['run', '--rm', '-i', '-e', 'STRESS_API_URL', '-e', 'STRESS_API_KEY', '-e', 'STRESS_USER_PW', '-e', 'DURACION', '-e', 'INICIO_LOTES',
    'grafana/k6', 'run', '--quiet', '-'],
  {
    input: readFileSync(join(aqui, guion)),
    stdio: ['pipe', 'inherit', 'inherit'],
    env: { ...process.env, STRESS_API_URL: 'https://fcyseofunexfinarvidi.supabase.co', STRESS_API_KEY: key, STRESS_USER_PW: pw },
  },
);
process.exit(r.status ?? 1);
