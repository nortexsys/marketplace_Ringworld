import './env';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { ALPHA, BETA, GAMMA, canResetFixture, haveCreds } from './fixtures';
import { ALPHA_ORG, NORDWALZ_ORG } from '../../supabase/seed/demo-content.mjs';

/**
 * CONTRATO · `trade-circles/circle-thread-access#3` «Realtime tampoco» (`add-trade-circles` 3.1; T-39; I-C1 por
 * Realtime), contra `bearingworld-e2e`. Escrito por Claude Sonnet 5.5 (CLAUDE.md §3); no es código del Coder.
 *
 *   GIVEN un miembro de Beta suscrito a `threads` y `thread_items` antes de salir de un círculo
 *   WHEN  después de la salida Alpha escribe en el hilo de ese círculo
 *   THEN  Beta no recibe el cambio
 *
 * Sin navegador: dos clientes supabase-js con las sesiones reales de ALPHA y BETA, cada uno con su canal
 * `postgres_changes` SIN filtro (así lo que decide es la RLS de Realtime, no un filtro del cliente).
 *
 * Orden:
 *   1. Control positivo: antes de la salida Alpha escribe por `create_thread_item` y BETA SÍ lo recibe. Sin esto,
 *      un canal mal suscrito haría pasar el negativo.
 *   2. BETA sale por `leave_circle` con su sesión. Su canal sigue abierto.
 *   3. Alpha intenta escribir por la RPC. La base lo rechaza (ADR-004 D-3, I-C2: Beta ya no es `ACTIVA`), y por eso
 *      el escenario, tal como está redactado, no produciría ningún cambio que Beta pudiera recibir. Para que el
 *      negativo pruebe algo, se fuerza el cambio con la service key: un INSERT en `thread_items` firmado por
 *      Alpha y un UPDATE de `threads`. Es lo que vería Realtime si ese cambio llegara a la tabla por cualquier vía
 *      (una RPC futura con un fallo, un trabajo de servidor). Es lo que mide T-39: que la RLS filtra el evento.
 *   4. Control positivo del cambio forzado: el canal de ALPHA (que sigue siendo socia) SÍ recibe el INSERT y el
 *      UPDATE. Así se sabe que Realtime los emitió y que los vio quien tenía derecho.
 *   5. Espera fija y, pasada, BETA no ha recibido nada de ese hilo.
 *
 * Datos: círculo propio por corrida (prefijo único) con tres empresas ACTIVA, como `thread-scope-circulo.spec.ts`
 * (con dos, la salida disolvería el círculo). Se borra todo en `afterAll`, falle o no algo. NO se escribe en
 * ningún hilo de demo: el hilo del círculo es nuevo y cae por `circle_id` (items y claves en cascada, 0003).
 * Los textos cifrados son bytes de mentira, como en `16_hilos_por_circulo.sql`: la base solo exige que haya una
 * CEK envuelta para cada miembro activo de las dos empresas.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_*, E2E_GAMMA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const URL = process.env.VITE_SUPABASE_URL ?? '';
const ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const PREFIJO = 'ZZ e2e realtime ';
const CIRCULO = `${PREFIJO}${Date.now()}`;

/** Máximo para que llegue un evento que SÍ debe llegar (controles positivos). */
const ESPERA_POSITIVO_MS = 20_000;
/**
 * Espera fija del negativo, ya con el evento del control positivo de ALPHA recibido. Realtime entrega en
 * décimas de segundo; los eventos del canal de BETA y del de ALPHA salen del mismo WAL y se evalúan en el mismo
 * servidor, así que si el de ALPHA ya llegó, el de BETA (si hubiera) llega a continuación. 8 s deja un margen
 * holgado sin alargar la suite; una espera mayor no cambia lo que mide, que es la ausencia.
 */
const ESPERA_NEGATIVO_MS = 8_000;

type Evento = { tabla: string; tipo: string; threadId: string | null; id: string | null };

function admin(): SupabaseClient {
  return createClient(URL, process.env.SUPABASE_SERVICE_KEY ?? '', { auth: { persistSession: false } });
}

async function como(cuenta: { email: string; password: string }): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password });
  if (error) throw error;
  const { data } = await c.auth.getSession();
  if (data.session) await c.realtime.setAuth(data.session.access_token);
  return c;
}

/** Suscribe a `threads` y `thread_items` sin filtro y resuelve cuando el servidor confirma. */
async function suscribir(c: SupabaseClient, nombre: string, eventos: Evento[], estados: string[]): Promise<RealtimeChannel> {
  const registrar = (tabla: string) => (p: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }) => {
    const fila = Object.keys(p.new ?? {}).length > 0 ? p.new : p.old;
    eventos.push({
      tabla,
      tipo: p.eventType,
      threadId: ((tabla === 'threads' ? fila?.id : fila?.thread_id) as string | undefined) ?? null,
      id: (fila?.id as string | undefined) ?? null,
    });
  };
  const canal = c.channel(nombre);
  canal
    .on('postgres_changes', { event: '*', schema: 'public', table: 'threads' }, registrar('threads'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'thread_items' }, registrar('thread_items'));
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`El canal ${nombre} no llegó a SUBSCRIBED`)), 20_000);
    canal.subscribe((estado, err) => {
      estados.push(estado);
      if (estado === 'SUBSCRIBED') {
        clearTimeout(t);
        resolve();
      } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') {
        clearTimeout(t);
        reject(new Error(`El canal ${nombre} falló: ${estado} ${err?.message ?? ''}`));
      }
    });
  });
  return canal;
}

/** Una CEK de mentira para cada miembro activo de las dos empresas (lo que pide `guard_cek_recipients`). */
async function clavesDeMentira(db: SupabaseClient): Promise<unknown[]> {
  const { data, error } = await db
    .from('members')
    .select('id')
    .in('org_id', [ALPHA_ORG, NORDWALZ_ORG])
    .eq('state', 'ACTIVE');
  if (error) throw new Error(`No se pudieron leer los miembros: ${error.message}`);
  return (data ?? []).map((m: { id: string }) => ({
    member_id: m.id,
    wrapped_cek: 'cd'.repeat(40),
    wrap_iv: '2b'.repeat(12),
    ephemeral_pubkey: 'ef'.repeat(32),
  }));
}

/** Borra un círculo y lo que cuelga de él; sigue aunque un paso falle y avisa al final. */
async function borrarCirculo(db: SupabaseClient, id: string) {
  const fallos: string[] = [];
  const paso = async (nombre: string, p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) fallos.push(`${nombre}: ${error.message}`);
  };
  await paso('threads', db.from('threads').delete().eq('circle_id', id));
  await paso('circle_events', db.from('circle_events').delete().eq('circle_id', id));
  await paso('circle_key_wraps', db.from('circle_key_wraps').delete().eq('circle_id', id));
  await paso('circle_prices', db.from('circle_prices').delete().eq('circle_id', id));
  await paso('circle_keys', db.from('circle_keys').delete().eq('circle_id', id));
  await paso('circle_members', db.from('circle_members').delete().eq('circle_id', id));
  await paso('circles', db.from('circles').delete().eq('id', id));
  if (fallos.length > 0) throw new Error(`Limpieza incompleta del círculo ${id}: ${fallos.join(' · ')}`);
}

async function barrerRestos(db: SupabaseClient) {
  const { data } = await db.from('circles').select('id').like('name', `${PREFIJO}%`);
  for (const c of (data ?? []) as { id: string }[]) await borrarCirculo(db, c.id);
}

test.describe.serial('circle-thread-access#3 · Realtime tampoco (T-39)', () => {
  test.skip(!haveCreds || !ANON, 'sin credenciales E2E_* o clave publicable');
  test.skip(!canResetFixture, 'sin service key no se puede crear el círculo ni garantizar su borrado');

  let circleId = '';
  let threadId = '';
  let alpha: SupabaseClient | undefined;
  let beta: SupabaseClient | undefined;
  let canalAlpha: RealtimeChannel | undefined;
  let canalBeta: RealtimeChannel | undefined;
  const eventosAlpha: Evento[] = [];
  const eventosBeta: Evento[] = [];
  const estadosBeta: string[] = [];
  const estadosAlpha: string[] = [];

  test.beforeAll(async () => {
    const db = admin();
    await barrerRestos(db);

    const { data: gamma, error: eGamma } = await db.from('organizations').select('id').eq('name', GAMMA.org).single();
    if (eGamma || !gamma) throw new Error(`No existe la tercera empresa «${GAMMA.org}» en la base de e2e.`);
    const gammaOrgId = (gamma as { id: string }).id;

    // ACTIVO directo (`key_version` 0 y rotación pendiente, como la primera activación, 0084): el alta por RPC
    // pasa por la votación, que no es lo que mide este contrato.
    const { data: circulo, error: eCirculo } = await db
      .from('circles')
      .insert({
        name: CIRCULO,
        status: 'ACTIVO',
        created_by_org_id: ALPHA_ORG,
        activated_at: new Date().toISOString(),
        key_version: 0,
        key_rotation_pending: true,
      })
      .select('id')
      .single();
    if (eCirculo || !circulo) throw new Error(`No se pudo crear el círculo: ${eCirculo?.message}`);
    circleId = (circulo as { id: string }).id;

    const ahora = new Date().toISOString();
    const { error: eMiembros } = await db.from('circle_members').insert(
      [ALPHA_ORG, NORDWALZ_ORG, gammaOrgId].map((org_id) => ({
        circle_id: circleId,
        org_id,
        status: 'ACTIVA',
        via: 'FUNDADORA',
        joined_at: ahora,
      })),
    );
    if (eMiembros) throw new Error(`No se pudieron crear los miembros del círculo: ${eMiembros.message}`);

    alpha = await como(ALPHA);
    beta = await como(BETA);

    // El hilo del círculo lo abre ALPHA por la RPC real, con su primer elemento.
    const claves = await clavesDeMentira(db);
    const { data: hilo, error: eHilo } = await alpha.rpc('open_circle_thread', {
      p_circle_id: circleId,
      p_org_id: NORDWALZ_ORG,
      p_ciphertext: 'ab'.repeat(48),
      p_iv: '1a'.repeat(12),
      p_keys: claves,
    });
    if (eHilo || typeof hilo !== 'string') throw new Error(`No se pudo abrir el hilo del círculo: ${eHilo?.message}`);
    threadId = hilo;

    // Las dos suscripciones, ANTES de la salida y antes de escribir nada del control.
    canalAlpha = await suscribir(alpha, 'e2e-alpha', eventosAlpha, estadosAlpha);
    canalBeta = await suscribir(beta, 'e2e-beta', eventosBeta, estadosBeta);
  });

  test.afterAll(async () => {
    const fallos: string[] = [];
    for (const [c, canal] of [[alpha, canalAlpha], [beta, canalBeta]] as const) {
      try {
        if (c && canal) await c.removeChannel(canal);
        // 'local': sin él, signOut revoca TODAS las sesiones de la cuenta, la de Playwright incluida, y tumba
        // los specs que vienen detrás (CI de bddd9fa: partner-prices y zz-h5).
        if (c) await c.auth.signOut({ scope: 'local' });
      } catch (e) {
        fallos.push((e as Error).message);
      }
    }
    if (circleId) await borrarCirculo(admin(), circleId);
    if (fallos.length > 0) throw new Error(`Cierre incompleto: ${fallos.join(' · ')}`);
  });

  test('control positivo: antes de la salida BETA recibe lo que ALPHA escribe en el hilo del círculo', async () => {
    const db = admin();
    const claves = await clavesDeMentira(db);
    const { error } = await alpha!.rpc('create_thread_item', {
      p_thread_id: threadId,
      p_item_type: 'MENSAJE',
      p_ciphertext: 'ab'.repeat(48),
      p_iv: '1b'.repeat(12),
      p_keys: claves,
      p_part_number: null,
      p_brand: null,
    });
    expect(error, `ALPHA no pudo escribir en el hilo del círculo: ${error?.message}`).toBeNull();

    const delHilo = (e: Evento) => e.tabla === 'thread_items' && e.tipo === 'INSERT' && e.threadId === threadId;
    await expect
      .poll(() => eventosBeta.filter(delHilo).length, {
        timeout: ESPERA_POSITIVO_MS,
        message: 'BETA, aún socia, no recibió el INSERT de thread_items: el canal no sirve para el negativo',
      })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => eventosAlpha.filter(delHilo).length, { timeout: ESPERA_POSITIVO_MS })
      .toBeGreaterThanOrEqual(1);
    expect(estadosBeta).toEqual(['SUBSCRIBED']);
  });

  test('BETA sale del círculo y, después, lo que se escribe en el hilo no le llega por Realtime', async () => {
    const db = admin();

    // 2 · BETA sale con su propia sesión por la RPC real.
    const { error: eSalida } = await beta!.rpc('leave_circle', { p_circle_id: circleId });
    expect(eSalida, `BETA no pudo salir del círculo: ${eSalida?.message}`).toBeNull();
    const { data: miembro } = await db
      .from('circle_members')
      .select('status')
      .eq('circle_id', circleId)
      .eq('org_id', NORDWALZ_ORG)
      .single();
    expect((miembro as { status: string }).status).toBe('SALIDA');
    const { data: circulo } = await db.from('circles').select('status').eq('id', circleId).single();
    expect((circulo as { status: string }).status, 'con tres empresas el círculo sigue ACTIVO').toBe('ACTIVO');

    // Las salidas generan sus propios cambios (eventos de círculo, etc.); lo que cuenta es lo posterior.
    // Se deja asentar lo que la salida emita y se parte de cero.
    await new Promise((r) => setTimeout(r, 2_000));
    eventosBeta.length = 0;
    eventosAlpha.length = 0;

    // 3 · ALPHA escribe «como el escenario dice»: la base lo rechaza (D-3, I-C2).
    const claves = await clavesDeMentira(db);
    const { error: eAlpha } = await alpha!.rpc('create_thread_item', {
      p_thread_id: threadId,
      p_item_type: 'MENSAJE',
      p_ciphertext: 'ab'.repeat(48),
      p_iv: '1c'.repeat(12),
      p_keys: claves,
      p_part_number: null,
      p_brand: null,
    });
    test.info().annotations.push({
      type: 'escritura-de-alpha-tras-la-salida',
      description: eAlpha ? `rechazada: ${eAlpha.message}` : 'ACEPTADA (la base no la rechazó)',
    });

    // Si la base la hubiera aceptado, ese ya es el cambio; si la rechazó, se fuerza uno con la service key
    // (ver cabecera, punto 3): un INSERT firmado por ALPHA y un UPDATE del hilo.
    if (eAlpha) {
      const { data: alphaUser } = await alpha!.auth.getUser();
      const { error: eIns } = await db.from('thread_items').insert({
        thread_id: threadId,
        sender_org_id: ALPHA_ORG,
        sender_member_id: alphaUser.user!.id,
        item_type: 'MENSAJE',
        content_ciphertext: '\\x' + 'bb'.repeat(48),
        content_iv: '\\x' + '1d'.repeat(12),
      });
      if (eIns) throw new Error(`No se pudo forzar el INSERT tras la salida: ${eIns.message}`);
    }
    const { error: eUpd } = await db
      .from('threads')
      .update({ last_item_at: new Date().toISOString() })
      .eq('id', threadId);
    if (eUpd) throw new Error(`No se pudo forzar el UPDATE del hilo: ${eUpd.message}`);

    // 4 · Control positivo del cambio: ALPHA, que sigue siendo socia, sí lo recibe (INSERT y UPDATE).
    await expect
      .poll(() => eventosAlpha.filter((e) => e.tabla === 'thread_items' && e.tipo === 'INSERT' && e.threadId === threadId).length, {
        timeout: ESPERA_POSITIVO_MS,
        message: 'ALPHA no recibió el INSERT posterior a la salida: Realtime no lo emitió y el negativo no prueba nada',
      })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => eventosAlpha.filter((e) => e.tabla === 'threads' && e.tipo === 'UPDATE' && e.id === threadId).length, {
        timeout: ESPERA_POSITIVO_MS,
        message: 'ALPHA no recibió el UPDATE del hilo posterior a la salida',
      })
      .toBeGreaterThanOrEqual(1);

    // 5 · Espera fija y ausencia.
    await new Promise((r) => setTimeout(r, ESPERA_NEGATIVO_MS));
    const deEseHilo = eventosBeta.filter(
      (e) => e.threadId === threadId || (e.tabla === 'threads' && e.id === threadId),
    );
    expect(deEseHilo, `BETA recibió cambios del hilo del círculo tras salir: ${JSON.stringify(deEseHilo)}`).toEqual([]);
    // El canal no se cayó: la ausencia no es un canal muerto.
    expect(estadosBeta).toEqual(['SUBSCRIBED']);
  });
});
