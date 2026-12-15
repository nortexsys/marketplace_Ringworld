#!/usr/bin/env node
/**
 * `npm run dev:e2e-project` · la app en local contra `bearingworld-e2e`, sin tocar `app/.env`.
 *
 * `app/.env` apunta a producción (el localhost del PO es real). Para el recorrido de la fase 4 hace falta una app
 * contra la base de e2e, donde crear círculos, pedidos y devoluciones no deja registro fiscal. Este script arranca
 * Vite con las `VITE_*` de e2e, sacadas de las `SUPABASE_E2E_*` de `app/.env`, como hace
 * `run-e2e-against-e2e-project.mjs`. Usa el puerto 5180, para que no se confunda con el localhost de producción
 * (5173).
 *
 * Solo pasa al proceso las variables públicas del navegador. La service key no entra: Vite solo expone `VITE_*`, pero
 * aun así no se le da la ocasión (CLAUDE.md §1.1, F-038).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';

function parseEnvPreferNonEmpty(path) {
  const raw = readFileSync(path, 'utf8');
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    const [, key, val] = m;
    if (val.length > 0 || !(key in out)) out[key] = val;
  }
  return out;
}

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = parseEnvPreferNonEmpty(join(APP_DIR, '.env'));

function need(key) {
  const v = env[key];
  if (!v) throw new Error(`Falta ${key} en app/.env`);
  return v;
}

const url = need('SUPABASE_E2E_URL');
if (url.includes('troxminloxkjwihwfevs')) {
  throw new Error('SUPABASE_E2E_URL apunta a PRODUCCIÓN: este script es solo para bearingworld-e2e.');
}

const childEnv = { ...process.env };
// Que ninguna clave de servidor heredada del entorno llegue al proceso de Vite.
for (const k of Object.keys(childEnv)) if (/SERVICE_KEY|SERVICE_ROLE/i.test(k)) delete childEnv[k];
Object.assign(childEnv, {
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: need('SUPABASE_E2E_PUBLISHABLE_KEY'),
  VITE_DEMO_KEY_SEED: need('VITE_DEMO_KEY_SEED'),
});

console.log('App contra bearingworld-e2e en http://localhost:5180 (no es producción).');
const child = spawn('npx', ['vite', '--port', '5180', '--strictPort'], {
  cwd: APP_DIR,
  env: childEnv,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code) => process.exit(code ?? 1));
