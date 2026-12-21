#!/usr/bin/env node
/**
 * Ejecuta ficheros SQL contra el proyecto de estrés (`UMBRAL-ESTRES-RINGWORLD.md`).
 *
 *   node supabase/estres/psql.mjs sembrar.sql lineas=100000
 *
 * La conexión sale de `app/.env.stress` (STRESS_DB_URL, ignorado por git) y la clave viaja por variables de
 * entorno, nunca por argumentos. `psql` es el de la imagen de Docker. Se niega a apuntar a otro proyecto.
 *
 * Escrito por Claude Code (Sonnet 5.5).
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROYECTO = 'fcyseofunexfinarvidi';
const aqui = dirname(fileURLToPath(import.meta.url));
const envPath = join(aqui, '..', '..', 'app', '.env.stress');

function salir(msg) {
  console.error(msg);
  process.exit(1);
}

let env = readFileSync(envPath, 'utf8').replace(/^﻿/, '');
// Sin URL(): la contraseña puede llevar `@`, así que se corta por la última.
const m = env.match(/STRESS_DB_URL\s*=\s*postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/\s]+):(\d+)\/(\w+)\s*$/m);
if (!m) salir('app/.env.stress no tiene una línea STRESS_DB_URL reconocible');
const [, user, clave, host, port, base] = m;
if (!user.endsWith(PROYECTO) || !host.endsWith('.pooler.supabase.com')) salir('El destino no es el proyecto de estrés: paro.');

// Contraseña de las cuentas sintéticas: se genera una vez y se queda en el mismo fichero ignorado.
let pw = env.match(/^STRESS_USER_PW=(\S+)/m)?.[1];
if (!pw) {
  pw = randomBytes(18).toString('base64url');
  appendFileSync(envPath, `${env.endsWith('\n') ? '' : '\r\n'}STRESS_USER_PW=${pw}\r\n`);
}

const [fichero, ...vars] = process.argv.slice(2);
if (!fichero) salir('Uso: node supabase/estres/psql.mjs <fichero.sql> [var=valor ...]');
const cabecera = [`\\set pw '${pw}'`, ...vars.map((v) => `\\set ${v.replace('=', ' ')}`)].join('\n');
const sql = `${cabecera}\n${readFileSync(join(aqui, fichero), 'utf8')}`;

const r = spawnSync(
  'docker',
  ['run', '--rm', '-i', '-e', 'PGHOST', '-e', 'PGPORT', '-e', 'PGUSER', '-e', 'PGPASSWORD', '-e', 'PGDATABASE', '-e', 'PGSSLMODE',
    'postgres:16-alpine', 'psql', '-X', '-v', 'ON_ERROR_STOP=1'],
  {
    input: sql,
    stdio: ['pipe', 'inherit', 'inherit'],
    env: {
      ...process.env,
      PGHOST: host,
      PGPORT: port,
      PGUSER: user,
      PGPASSWORD: clave.replace(/^\[(.*)\]$/, '$1'),
      PGDATABASE: base,
      PGSSLMODE: 'require',
    },
  },
);
process.exit(r.status ?? 1);
