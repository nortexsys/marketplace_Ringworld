import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { ALPHA, ALPHA_STORAGE, BETA, GAMMA, NO_SESSION, canResetFixture, haveCreds, signIn, topNav } from './fixtures';
import { ALPHA_ORG, NORDWALZ_ORG } from '../../supabase/seed/demo-content.mjs';

/**
 * CONTRATO DE ACEPTACIÓN · MSG-AMBITO (`add-trade-circles` 4.2) con un círculo de confianza ACTIVO, contra
 * `bearingworld-e2e`. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no
 * lo ve. Cubre `trade-circles/circle-thread-scope#1` y `circle-thread-access#4` (ADR-004 D-3).
 *
 * `thread-scope.spec.ts` solo llega a lo heredado (la base de e2e no tenía círculos). Este fichero crea uno con
 * la service key y lo recorre por la pantalla:
 *   · círculo ACTIVO con tres empresas ACTIVA (ALPHA, BETA y Gamma): con dos, la salida de una disolvería el
 *     círculo (`app.circle_recompute_status`, 0084) y el aviso sería «Círculo disuelto», no el de la salida;
 *   · ALPHA abre su hilo de mercado con BETA, elige el círculo y escribe: el primer mensaje crea el hilo del
 *     círculo (`open_circle_thread`, 0086);
 *   · BETA sale del círculo y la que se queda lo lee entero, sin campo de escribir (D-3).
 *
 * Datos: el nombre del círculo es único por corrida y todo lo que se crea se borra en `afterAll` con la service
 * key, haya fallado algo o no. NO se escribe en ningún hilo de demo: `demo-reset.mjs` exige que los cinco tengan
 * exactamente un elemento, así que el hilo de mercado ALPHA-BETA solo se abre y se navega. Los hilos del círculo
 * son nuevos y se borran por `circle_id` (`thread_items` y `thread_item_keys` caen en cascada, 0003).
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en
 * `THREAD_SCOPE_TEXTS` debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const MERCADO = 'Mercado';
const SOLO_LECTURA = 'Solo lectura';
const AVISO_SALIDA = 'Cerrado por salida del círculo';
const PREFIJO = 'ZZ e2e círculo ';
const CIRCULO = `${PREFIJO}${Date.now()}`;
const PRIMER_MENSAJE = `Primer mensaje del círculo ${Date.now()}`;

const reEscapada = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

let circleId = '';
let gammaOrgId = '';

/** Borra un círculo y todo lo que cuelga de él; sigue aunque un paso falle y avisa al final. */
async function borrarCirculo(db: SupabaseClient, id: string) {
  const fallos: string[] = [];
  const paso = async (nombre: string, p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) fallos.push(`${nombre}: ${error.message}`);
  };
  // Los hilos del círculo: sus elementos y las claves de cada elemento caen en cascada.
  await paso('threads', db.from('threads').delete().eq('circle_id', id));
  await paso('circle_events', db.from('circle_events').delete().eq('circle_id', id));
  await paso('circle_key_wraps', db.from('circle_key_wraps').delete().eq('circle_id', id));
  await paso('circle_prices', db.from('circle_prices').delete().eq('circle_id', id));
  await paso('circle_keys', db.from('circle_keys').delete().eq('circle_id', id));
  await paso('circle_members', db.from('circle_members').delete().eq('circle_id', id));
  await paso('circles', db.from('circles').delete().eq('id', id));
  if (fallos.length > 0) throw new Error(`Limpieza incompleta del círculo ${id}: ${fallos.join(' · ')}`);
}

/** Restos de una corrida anterior que se cayó antes de su `afterAll`. */
async function barrerRestos(db: SupabaseClient) {
  const { data } = await db.from('circles').select('id').like('name', `${PREFIJO}%`);
  for (const c of (data ?? []) as { id: string }[]) await borrarCirculo(db, c.id);
}

async function irAHilos(page: Page) {
  await page.goto('/');
  await topNav(page).getByRole('button', { name: 'Hilos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hilos' })).toBeVisible();
  await expect(page.getByRole('listitem').first()).toBeVisible();
}

/** La fila del hilo de mercado con la otra empresa (la etiqueta «Mercado» va dentro del botón). */
const filaMercado = (page: Page, contraparte: string = BETA.org) =>
  page
    .getByRole('button', { name: new RegExp(reEscapada(contraparte)) })
    .filter({ has: page.getByTestId('thread-scope').filter({ hasText: new RegExp(`^${MERCADO}$`) }) });

const filaCirculo = (page: Page) =>
  page.getByRole('button', { name: /Abrir hilo con/ }).filter({ hasText: CIRCULO });

/** BETA en su propio contexto, ya con la sesión abierta y en la lista de hilos. */
async function betaEnHilos(browser: Browser) {
  const context = await browser.newContext({ storageState: NO_SESSION });
  const page = await context.newPage();
  await signIn(page, BETA);
  await topNav(page).getByRole('button', { name: 'Hilos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hilos' })).toBeVisible();
  await expect(page.getByRole('listitem').first()).toBeVisible();
  return { context, page };
}

/**
 * BETA sale del círculo por la RPC real (`leave_circle`, 0084: un ADMIN de su empresa, sin voto), con su
 * propia sesión y la clave publicable. Sin ella, o si BETA no es ADMIN, se escribe lo que la RPC produce
 * (`app.circle_apply_exit`, 0084 l.489: SALIDA, `left_at`, `exit_reason` y fuera la suspensión).
 */
async function salirBeta(db: SupabaseClient, id: string): Promise<'rpc' | 'service'> {
  const url = process.env.VITE_SUPABASE_URL;
  const publicable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (url && publicable) {
    const beta = createClient(url, publicable, { auth: { persistSession: false } });
    const { error: eLogin } = await beta.auth.signInWithPassword({ email: BETA.email, password: BETA.password });
    if (!eLogin) {
      const { error } = await beta.rpc('leave_circle', { p_circle_id: id });
      await beta.auth.signOut({ scope: 'local' }); // sin 'local' revoca también la sesión de Playwright
      if (!error) return 'rpc';
    }
  }
  const { error } = await db
    .from('circle_members')
    .update({ status: 'SALIDA', left_at: new Date().toISOString(), exit_reason: 'SALIDA', suspended_since: null })
    .eq('circle_id', id)
    .eq('org_id', NORDWALZ_ORG)
    .eq('status', 'ACTIVA');
  if (error) throw new Error(`BETA no pudo salir del círculo: ${error.message}`);
  return 'service';
}

test.describe.serial('MSG-AMBITO · hilos con un círculo de confianza activo', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.skip(!canResetFixture, 'sin service key no se puede crear el círculo ni garantizar su borrado');
  test.use({ storageState: ALPHA_STORAGE });

  test.beforeAll(async () => {
    const db = admin();
    await barrerRestos(db);

    const { data: gamma, error: eGamma } = await db.from('organizations').select('id').eq('name', GAMMA.org).single();
    if (eGamma || !gamma) throw new Error(`No existe la tercera empresa «${GAMMA.org}» en la base de e2e.`);
    gammaOrgId = (gamma as { id: string }).id;

    // Directo como ACTIVO (`key_version` 0 y rotación pendiente, como deja la primera activación, 0084 l.461):
    // el alta por RPC pasa por la votación de las fundadoras, que no es lo que mide este contrato.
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
  });

  test.afterAll(async () => {
    if (circleId) await borrarCirculo(admin(), circleId);
  });

  test('circle-thread-scope#1 · el hilo de mercado ofrece «Mercado» y el círculo compartido', async ({ page }) => {
    await irAHilos(page);
    await filaMercado(page).first().click();
    await expect(page.getByTestId('thread-body')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible();

    const barra = page.getByTestId('thread-scope-bar');
    await expect(barra).toBeVisible();
    const grupo = barra.getByRole('group', { name: 'Ámbito del hilo' });
    const opciones = grupo.getByTestId('scope-option');
    await expect(opciones).toHaveCount(2);
    await expect(opciones.filter({ hasText: new RegExp(`^${MERCADO}$`) })).toHaveAttribute('aria-pressed', 'true');
    await expect(opciones.filter({ hasText: CIRCULO })).toHaveAttribute('aria-pressed', 'false');
    // Sin hilo de círculo todavía: nada en solo lectura.
    await expect(page.getByTestId('thread-readonly-notice')).toHaveCount(0);
    // Solo se ha mirado: el hilo de mercado es de demo y no se escribe en él.
  });

  test('circle-thread-scope#1 · elegir el círculo y escribir crea el hilo del círculo, con su etiqueta y su filtro', async ({
    page,
  }) => {
    await irAHilos(page);
    const antes = await page.getByRole('listitem').count();
    await filaMercado(page).first().click();
    await expect(page.getByTestId('thread-scope-bar')).toBeVisible();

    await page.getByTestId('scope-option').filter({ hasText: CIRCULO }).click();
    await expect(page.getByTestId('scope-option').filter({ hasText: CIRCULO })).toHaveAttribute('aria-pressed', 'true');
    const campo = page.getByRole('textbox', { name: 'Escribe un mensaje' });
    await expect(campo).toHaveAttribute(
      'placeholder',
      new RegExp(`^Escribe a .+ en el círculo «${reEscapada(CIRCULO)}»$`),
    );

    await campo.fill(PRIMER_MENSAJE);
    await page.getByRole('button', { name: 'Enviar mensaje' }).click();

    // El envío es asíncrono (`contactOrganization` y luego `onOpenThread`) y el botón del círculo ya estaba
    // pulsado en el borrador: hay que esperar una señal de que el hilo EXISTE antes de recargar con `irAHilos`.
    // 1) La base: un hilo con ese `circle_id` (si falla aquí, falló la creación y no la pantalla).
    await expect
      .poll(
        async () => {
          const { data } = await admin().from('threads').select('id').eq('circle_id', circleId);
          return data?.length ?? 0;
        },
        { timeout: 20_000, message: 'No se creó ningún hilo con el círculo en la base' },
      )
      .toBe(1);
    // 2) La pantalla: el hilo nuevo se abre y enseña el mensaje (si falla aquí, la creación fue bien).
    await expect(page.getByText(PRIMER_MENSAJE)).toBeVisible({ timeout: 20_000 });

    // El hilo nuevo queda abierto con el círculo como ámbito, y el campo sigue ahí (se escribe).
    await expect(page.getByTestId('scope-option').filter({ hasText: CIRCULO })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible();
    await expect(page.getByTestId('thread-readonly-notice')).toHaveCount(0);

    // Lista: una fila más, con la etiqueta del círculo, y la de mercado intacta.
    await irAHilos(page);
    await expect(page.getByRole('listitem')).toHaveCount(antes + 1);
    const fila = filaCirculo(page);
    await expect(fila).toHaveCount(1);
    const etiqueta = fila.getByTestId('thread-scope');
    await expect(etiqueta).toHaveAttribute('data-scope', 'circulo');
    await expect(etiqueta).toHaveText(CIRCULO);
    await expect(fila.getByTestId('thread-readonly-mark')).toHaveCount(0);
    await expect(filaMercado(page).first().getByTestId('thread-scope')).toHaveText(MERCADO);

    // Filtro por ámbito: solo ese círculo.
    const filtro = page.getByRole('group', { name: 'Filtrar hilos por ámbito' });
    await expect(filtro.getByRole('button', { name: 'Todos', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await filtro.getByRole('button', { name: CIRCULO, exact: true }).click();
    await expect(filtro.getByRole('button', { name: CIRCULO, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem').getByTestId('thread-scope')).toHaveCount(1);
    await expect(page.getByRole('listitem').getByTestId('thread-scope')).toHaveText(CIRCULO);
    // Solo las FILAS: el botón «Mercado» del filtro sigue en la barra con el círculo elegido.
    await expect(
      page.getByRole('listitem').getByTestId('thread-scope').filter({ hasText: new RegExp(`^${MERCADO}$`) }),
    ).toHaveCount(0);
  });

  test('BETA, miembro del círculo, ve el hilo del círculo con su etiqueta', async ({ browser }) => {
    const { context, page } = await betaEnHilos(browser);
    try {
      const fila = filaCirculo(page);
      await expect(fila).toHaveCount(1);
      await expect(fila.getByTestId('thread-scope')).toHaveAttribute('data-scope', 'circulo');
      await expect(fila.getByTestId('thread-scope')).toHaveText(CIRCULO);
      await expect(fila.getByTestId('thread-readonly-mark')).toHaveCount(0);
      await fila.click();
      await expect(page.getByTestId('thread-body')).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('circle-thread-access#4 · si BETA sale, ALPHA lee el hilo entero con el aviso y sin campo de escribir; BETA ya no lo ve', async ({
    page,
    browser,
  }) => {
    const como = await salirBeta(admin(), circleId);
    test.info().annotations.push({ type: 'salida', description: como });

    // ALPHA, la que se queda: lista con «Solo lectura» en la fila del círculo y solo en ella.
    await irAHilos(page);
    const fila = filaCirculo(page);
    await expect(fila).toHaveCount(1);
    await expect(fila.getByTestId('thread-readonly-mark')).toHaveText(SOLO_LECTURA);
    await expect(page.getByText(SOLO_LECTURA, { exact: true })).toHaveCount(1);
    await expect(filaMercado(page).first().getByTestId('thread-readonly-mark')).toHaveCount(0);

    // El hilo se abre y se lee entero: aviso, sin compositor.
    await fila.click();
    await expect(page.getByTestId('thread-body')).toBeVisible();
    const aviso = page.getByTestId('thread-readonly-notice');
    await expect(aviso).toBeVisible();
    await expect(aviso).toHaveText(AVISO_SALIDA);
    await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Enviar mensaje' })).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(3);

    // BETA, la que sale, no lee nada de ese hilo (D-3): ni fila ni etiqueta con el círculo.
    const { context, page: beta } = await betaEnHilos(browser);
    try {
      await expect(filaCirculo(beta)).toHaveCount(0);
      await expect(beta.getByRole('listitem').getByText(CIRCULO)).toHaveCount(0);
      await expect(beta.getByText(SOLO_LECTURA, { exact: true })).toHaveCount(0);
      // El mercado le sigue igual.
      await expect(filaMercado(beta, ALPHA.org).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
