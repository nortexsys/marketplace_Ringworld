// Postgres desechable con las migraciones reales del repositorio y el esquema del prototipo encima.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { deriveKeyPairFromSeed } from '../../app/src/lib/crypto.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..');
export const SEMILLA = 'prototipo-puente: datos inventados, no es una clave de nadie';
export const ANA = { id: '4b100000-0000-4000-8000-0000000000a1', org: '4b100000-0000-4000-8000-00000000000a' };
export const BLAS = { id: '4b100000-0000-4000-8000-0000000000b1', org: '4b100000-0000-4000-8000-00000000000b' };
export const HILO = '4b100000-0000-4000-8000-0000000000d1';

const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export async function levantarBase({ nombre = 'rw-prototipo-puente', puerto = 55433 } = {}) {
  const parar = () => {
    try { docker('rm', '-f', nombre); } catch { /* no estaba */ }
  };
  parar();
  const clave = randomBytes(18).toString('hex');
  const claveApi = randomBytes(18).toString('hex');
  docker('run', '-d', '--name', nombre, '-e', `POSTGRES_PASSWORD=${clave}`, '-p', `127.0.0.1:${puerto}:5432`,
    'postgres:16-alpine');
  const conexion = { host: '127.0.0.1', port: puerto, database: 'postgres' };
  const suelta = async (sql) => {
    const c = new pg.Client({ ...conexion, user: 'postgres', password: clave });
    c.on('error', () => {});
    try {
      await c.connect();
      await c.query(sql);
    } finally {
      await c.end().catch(() => {});
    }
  };

  // La imagen arranca dos veces (F-053): por TCP solo responde la definitiva.
  let lista = false;
  for (let i = 0; i < 90 && !lista; i++) {
    try { await suelta('select 1'); lista = true; } catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  if (!lista) { parar(); throw new Error('Postgres no arrancó en 90 s.'); }

  const ficheros = [
    join(RAIZ, 'supabase/tests/00_auth_stub.sql'),
    ...readdirSync(join(RAIZ, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
      .map((f) => join(RAIZ, 'supabase/migrations', f)),
    join(AQUI, 'esquema.sql'),
  ];
  for (const f of ficheros) {
    try { await suelta(readFileSync(f, 'utf8')); } catch (e) { parar(); throw new Error(`${f}: ${e.message}`); }
  }
  await suelta(`alter role ringworld_api password '${claveApi}'`);

  const dueno = new pg.Pool({ ...conexion, user: 'postgres', password: clave, max: 5 });
  const api = new pg.Pool({ ...conexion, user: 'ringworld_api', password: claveApi, max: 5 });
  dueno.on('error', () => {});
  api.on('error', () => {});

  await dueno.query(`insert into public.organizations (id, name, country, continent, status) values
    ($1, 'Rodamientos Alpha', 'ES', 'EU', 'APPROVED'), ($2, 'Suministros Beta', 'ES', 'EU', 'APPROVED')`,
  [ANA.org, BLAS.org]);
  for (const p of [ANA, BLAS]) {
    const par = await deriveKeyPairFromSeed(SEMILLA, p.id);
    const correo = `${p.id.slice(-2)}@prototipo.test`;
    await dueno.query('insert into auth.users (id, email) values ($1, $2)', [p.id, correo]);
    await dueno.query(`insert into public.members (id, org_id, email, role, state)
      values ($1, $2, $3, 'EDITOR', 'PENDING_REVIEW')`, [p.id, p.org, correo]);
    await dueno.query(`update public.members set state = 'ACTIVE', public_key = $2, visibility_scope = 'ORG_METADATA'
      where id = $1`, [p.id, Buffer.from(par.publicKey)]);
  }
  await dueno.query('insert into public.threads (id, org_low_id, org_high_id, created_by_org_id) values ($1, $2, $3, $2)',
    [HILO, ANA.org, BLAS.org]);

  /** Una consulta como la haría PostgREST con la sesión de esa persona. */
  const comoPersona = async (id, sql, args = []) => {
    const c = await dueno.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id]);
      await c.query('set local role authenticated');
      const r = await c.query(sql, args);
      await c.query('commit');
      return r.rows;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  };
  const cerrar = async () => {
    await dueno.end().catch(() => {});
    await api.end().catch(() => {});
    parar();
  };
  return { dueno, api, comoPersona, cerrar };
}
