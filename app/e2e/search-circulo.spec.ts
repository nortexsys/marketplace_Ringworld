import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { ALPHA_STORAGE, BETA, GAMMA, abrirComprando, buscarReferencia, canResetFixture, haveCreds, verOfertasDeTodas } from './fixtures';
import { ALPHA_ORG, NORDWALZ_ORG } from '../../supabase/seed/demo-content.mjs';

/**
 * CONTRATO DE ACEPTACIÓN · SRCH-CIRCULO (`add-trade-circles` 4.6) contra `bearingworld-e2e`, nunca contra
 * producción. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo ve.
 * Cubre `trade-circles/circle-thread-scope#3`: la consulta sobre una línea «solo socios» pide elegir el círculo
 * y va al hilo del elegido.
 *
 * Qué hace, de punta a punta:
 *   · con la service key, dos círculos ACTIVOS entre ALPHA y BETA (como `thread-scope-circulo.spec.ts`; Gamma va
 *     de tercera para que ninguna recomputación los disuelva) y UNA línea PUBLICADA propia de BETA con
 *     `partners_only = true`. Se crea la línea en vez de tocar una de la siembra: así no hay nada que restaurar y
 *     ninguna consulta previa de ALPHA la vuelve «Ya consultada»;
 *   · ALPHA busca su referencia en SRCH-01, ve la insignia «Solo socios» en la fila, marca la fila y pulsa
 *     «Consultar»: sale «¿En qué círculo consultas?» con los dos círculos; elige el SEGUNDO, rellena la cantidad
 *     del formulario que viene después y envía;
 *   · con la service key se comprueba que la CONSULTA de esa línea quedó en un hilo cuyo `circle_id` es el
 *     círculo elegido (y no el otro, ni el de mercado).
 *
 * Datos: nombres y referencia únicos por corrida (`Date.now()`); `afterAll` borra con la service key los hilos
 * del círculo (sus elementos y claves caen en cascada, 0003), los círculos y la línea, haya fallado algo o no.
 * `beforeAll` barre además los restos de una corrida anterior caída.
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en
 * `INQUIRY_SCOPE_TEXTS` debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const INSIGNIA = 'Solo socios';
const TITULO = '¿En qué círculo consultas?';
const GRUPO = 'Círculo';
const CONSULTAR = 'Consultar';
const FORMULARIO = 'Nueva tarjeta de consulta';
const CANTIDAD = 'Cantidad solicitada (quantity)';
const ENVIAR = 'Enviar consulta';

const PREFIJO = 'ZZ e2e consulta ';
const PREFIJO_REF = 'ZZSRCH';
const AHORA = Date.now();
const CIRCULO_A = `${PREFIJO}A ${AHORA}`;
const CIRCULO_B = `${PREFIJO}B ${AHORA}`;
const REFERENCIA = `${PREFIJO_REF}${AHORA}`;
const MARCA = 'ZZE2E';

const reEscapada = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

let circuloAId = '';
let circuloBId = '';
let lineaId = '';

/** Borra un círculo y todo lo que cuelga de él; sigue aunque un paso falle y avisa al final. */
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

/** Borra una línea de prueba y las consultas que la citan (los hilos de mercado de demo no se tocan). */
async function borrarLinea(db: SupabaseClient, id: string) {
  const { error: eItems } = await db.from('thread_items').delete().eq('inventory_line_id', id);
  if (eItems) throw new Error(`No se pudieron borrar las consultas de la línea ${id}: ${eItems.message}`);
  const { error } = await db.from('inventory_lines').delete().eq('id', id);
  if (error) throw new Error(`No se pudo borrar la línea ${id}: ${error.message}`);
}

/** Restos de una corrida anterior que se cayó antes de su `afterAll`. */
async function barrerRestos(db: SupabaseClient) {
  const { data: circulos } = await db.from('circles').select('id').like('name', `${PREFIJO}%`);
  for (const c of (circulos ?? []) as { id: string }[]) await borrarCirculo(db, c.id);
  const { data: lineas } = await db.from('inventory_lines').select('id').like('part_number', `${PREFIJO_REF}%`);
  for (const l of (lineas ?? []) as { id: string }[]) await borrarLinea(db, l.id);
}

async function crearCirculoActivo(db: SupabaseClient, nombre: string, gammaOrgId: string): Promise<string> {
  // Directo como ACTIVO (`key_version` 0 y rotación pendiente, como deja la primera activación, 0084): el alta
  // por RPC pasa por la votación de las fundadoras, que no es lo que mide este contrato.
  const { data, error } = await db
    .from('circles')
    .insert({
      name: nombre,
      status: 'ACTIVO',
      created_by_org_id: ALPHA_ORG,
      activated_at: new Date().toISOString(),
      key_version: 0,
      key_rotation_pending: true,
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(`No se pudo crear el círculo «${nombre}»: ${error?.message}`);
  const id = (data as { id: string }).id;
  const ahora = new Date().toISOString();
  const { error: eMiembros } = await db.from('circle_members').insert(
    [ALPHA_ORG, NORDWALZ_ORG, gammaOrgId].map((org_id) => ({
      circle_id: id,
      org_id,
      status: 'ACTIVA',
      via: 'FUNDADORA',
      joined_at: ahora,
    })),
  );
  if (eMiembros) throw new Error(`No se pudieron crear los miembros del círculo «${nombre}»: ${eMiembros.message}`);
  return id;
}

test.describe.serial('SRCH-01 · consulta sobre una línea «solo socios» con varios círculos', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.skip(!canResetFixture, 'sin service key no se pueden crear los círculos ni garantizar su borrado');
  test.use({ storageState: ALPHA_STORAGE });

  test.beforeAll(async () => {
    const db = admin();
    await barrerRestos(db);

    const { data: gamma, error: eGamma } = await db.from('organizations').select('id').eq('name', GAMMA.org).single();
    if (eGamma || !gamma) throw new Error(`No existe la tercera empresa «${GAMMA.org}» en la base de e2e.`);
    const gammaOrgId = (gamma as { id: string }).id;

    circuloAId = await crearCirculoActivo(db, CIRCULO_A, gammaOrgId);
    circuloBId = await crearCirculoActivo(db, CIRCULO_B, gammaOrgId);

    // País de una línea ya existente de BETA: cae en la misma zona de búsqueda que la siembra.
    const { data: ejemplo, error: eEjemplo } = await db
      .from('inventory_lines')
      .select('location_country')
      .eq('org_id', NORDWALZ_ORG)
      .eq('status', 'PUBLISHED')
      .limit(1)
      .single();
    if (eEjemplo || !ejemplo) throw new Error(`BETA no tiene ninguna línea publicada de ejemplo: ${eEjemplo?.message}`);

    const { data: linea, error: eLinea } = await db
      .from('inventory_lines')
      .insert({
        org_id: NORDWALZ_ORG,
        part_number: REFERENCIA,
        brand: MARCA,
        quantity: 40,
        location_country: (ejemplo as { location_country: string }).location_country,
        product_family: 'ZZ e2e',
        status: 'PUBLISHED',
        partners_only: true,
      })
      .select('id')
      .single();
    if (eLinea || !linea) throw new Error(`No se pudo crear la línea «solo socios»: ${eLinea?.message}`);
    lineaId = (linea as { id: string }).id;
  });

  test.afterAll(async () => {
    const db = admin();
    const fallos: string[] = [];
    // Primero los hilos de los círculos (con la consulta dentro) y la línea; después los círculos.
    if (lineaId) await borrarLinea(db, lineaId).catch((e: Error) => fallos.push(e.message));
    for (const id of [circuloAId, circuloBId]) {
      if (id) await borrarCirculo(db, id).catch((e: Error) => fallos.push(e.message));
    }
    if (fallos.length > 0) throw new Error(fallos.join(' · '));
  });

  test('circle-thread-scope#3 · insignia «Solo socios», elegir el segundo círculo y la consulta va a su hilo', async ({
    page,
  }) => {
    await abrirComprando(page);
    await buscarReferencia(page, REFERENCIA);
    await verOfertasDeTodas(page);

    const fila = page.getByRole('row').filter({ hasText: new RegExp(reEscapada(REFERENCIA)) });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText(BETA.org);

    // La insignia sale junto a la marca, en la propia fila.
    const insignia = fila.getByTestId('partners-only-badge');
    await expect(insignia).toHaveCount(1);
    await expect(insignia).toHaveText(INSIGNIA);

    await fila.getByRole('checkbox').check();
    await fila.getByRole('button', { name: CONSULTAR, exact: true }).click();

    // Primero se pide el círculo; el formulario de consulta todavía no.
    const dialogo = page.getByTestId('inquiry-circle-dialog');
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toHaveAttribute('aria-modal', 'true');
    await expect(dialogo.getByRole('heading', { level: 2, name: TITULO })).toBeVisible();
    await expect(dialogo).toContainText(BETA.org);
    await expect(page.getByRole('dialog', { name: FORMULARIO })).toHaveCount(0);

    const grupo = dialogo.getByRole('radiogroup', { name: GRUPO });
    const opciones = grupo.getByTestId('circle-option');
    await expect(opciones).toHaveCount(2);
    // Orden por nombre: A y luego B. El primero viene elegido.
    await expect(opciones.nth(0)).toHaveText(CIRCULO_A);
    await expect(opciones.nth(1)).toHaveText(CIRCULO_B);
    await expect(opciones.nth(0)).toHaveAttribute('data-checked', 'true');
    await expect(opciones.nth(1)).toHaveAttribute('data-checked', 'false');

    // Se elige el SEGUNDO.
    await grupo.getByRole('radio', { name: CIRCULO_B }).check();
    await expect(opciones.nth(0)).toHaveAttribute('data-checked', 'false');
    await expect(opciones.nth(1)).toHaveAttribute('data-checked', 'true');
    await dialogo.getByRole('button', { name: CONSULTAR, exact: true }).click();

    // Después, el formulario de siempre: el de círculo se cierra y se pide la cantidad.
    await expect(dialogo).toHaveCount(0);
    const formulario = page.getByRole('dialog', { name: FORMULARIO });
    await expect(formulario).toBeVisible();
    await formulario.getByLabel(CANTIDAD).fill('5');
    await formulario.getByRole('button', { name: ENVIAR }).click();

    // La consulta queda en un hilo del círculo B: la base lo dice, no la pantalla.
    const db = admin();
    await expect
      .poll(
        async () => {
          const { data } = await db
            .from('thread_items')
            .select('thread_id')
            .eq('item_type', 'CONSULTA')
            .eq('inventory_line_id', lineaId);
          return data?.length ?? 0;
        },
        { timeout: 30_000, message: 'No se creó la consulta sobre la línea «solo socios» en la base' },
      )
      .toBe(1);

    const { data: items, error: eItems } = await db
      .from('thread_items')
      .select('thread_id')
      .eq('item_type', 'CONSULTA')
      .eq('inventory_line_id', lineaId);
    expect(eItems).toBeNull();
    const threadId = (items as { thread_id: string }[])[0]?.thread_id;
    expect(threadId).toBeTruthy();

    const { data: hilo, error: eHilo } = await db.from('threads').select('circle_id').eq('id', threadId!).single();
    expect(eHilo).toBeNull();
    expect((hilo as { circle_id: string | null }).circle_id).toBe(circuloBId);
    expect((hilo as { circle_id: string | null }).circle_id).not.toBe(circuloAId);

    // Y ningún hilo del círculo A ni de mercado recibió esa consulta.
    const { data: enA } = await db.from('threads').select('id').eq('circle_id', circuloAId);
    expect(enA ?? []).toHaveLength(0);
  });
});
