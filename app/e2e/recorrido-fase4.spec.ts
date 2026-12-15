import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { ALPHA_ORG } from '../../supabase/seed/demo-content.mjs';
import {
  ALPHA,
  BETA,
  GAMMA,
  OPERATOR,
  abrirComprando,
  buscarReferencia,
  canResetFixture,
  haveCreds,
  haveGammaCreds,
  haveOperatorCreds,
  NO_SESSION,
  signIn,
  topNav,
  verOfertasDeTodas,
} from './fixtures';

/**
 * RECORRIDO DE LA FASE 4 · tres empresas y el operador, todo por la interfaz, contra `bearingworld-e2e`
 * (`PLAN-LANZAMIENTO-RINGWORLD.md`, fase 4: «crear círculo, admitir, pedido directo, cancelar, entregar, devolver,
 * salir del círculo y comprobar que se pierde el acceso»). Es el ensayo del recorrido que hará el PO; cada pieza
 * tiene ya su contrato (`partners.spec`, `pedidos-directo.spec`, `pedidos-ficha.spec`, `operator-circles.spec`),
 * y aquí se comprueba que encajan seguidas. Escrito por Claude Code (Opus 5.5) el 15-dic-2026 sobre pantallas ya
 * aprobadas: es regresión, no contrato del Coder.
 *
 *   1. ALPHA crea el círculo con BETA; BETA acepta. Sigue formándose: falta el cobro.
 *   2. El operador registra en Cobros el pago de ALPHA y el de BETA: el círculo pasa a Activo.
 *   3. ALPHA abre «Precios para socios» (la clave del círculo pasa a la v1) y pone 4,82 a su línea.
 *   4. ALPHA propone a GAMMA; el operador registra su pago; ALPHA y BETA votan sí; GAMMA entra.
 *   5. BETA le entrega a GAMMA la clave del círculo, con el nombre de la empresa como confirmación.
 *   6. BETA pide 25 con «Pedir» y lo cancela desde la ficha.
 *   7. GAMMA ve el precio de socio de ALPHA (prueba de que la clave le llegó) y hace dos pedidos: 10 y 5.
 *   8. ALPHA pone el Envío número al de 10, lo marca entregado y registra la devolución con su documento; al de 5
 *      solo le pone el Envío número.
 *   9. GAMMA sale del círculo: deja de verlo y de leer su tarifa, y conserva sus pedidos con precio y adjunto
 *      (`order-visibility#6`); como cliente, cancela el de 5 aunque ya tenga Envío número (`order-states#2`).
 *
 * Datos: los votos de admisión no se borran ni con la service key (`app.guard_vote_immutable`, T-27), así que el
 * círculo no se puede borrar: al acabar se DISUELVE y se borra todo lo que sí se puede (pedidos con sus adjuntos y
 * ficheros, tarifa, claves, cobros, miembros). Ninguna empresa lo ve después. `beforeAll` hace lo mismo con los
 * restos vivos de una corrida cortada (`F-306`).
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio de texto debe romper
 * este recorrido igual que rompería el guion del PO.
 */
if (process.env.CI && (!haveCreds || !haveGammaCreds || !haveOperatorCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_*, E2E_GAMMA_*, E2E_OPERATOR_* y SUPABASE_SERVICE_KEY. Sin ellas el recorrido no prueba nada.',
  );
}

const PREFIJO = 'ZZ e2e recorrido ';
const SELLO = Date.now();
const CIRCULO = `${PREFIJO}${SELLO}`;
const REFERENCIA = `ZZREC-${SELLO}`;
const MARCA = 'NSK';
const FAMILIA = 'ZZ e2e recorrido';
const PEDIDO_BETA = `E2E-REC-B-${SELLO}`;
const PEDIDO_GAMMA = `E2E-REC-G-${SELLO}`;
const PEDIDO_GAMMA_2 = `E2E-REC-G2-${SELLO}`;
const ENVIO = `ALB-${SELLO}`;
const ENVIO_2 = `ALB2-${SELLO}`;
const DEVOLUCION = `DEV-${SELLO}`;
/** Un PDF mínimo: la ficha comprueba la firma `%PDF-` antes de cifrarlo (`order-crypto.ts`). */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

const ATTACHMENTS_BUCKET = 'order-attachments';

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

let circleId = '';
let lineaId = '';
let gammaOrg = '';

/**
 * Lo que cuelga de `circles` y se puede borrar, hijas antes que padres. Fuera quedan `circle_admission_votes` (no se
 * borran nunca) y `circle_admissions` (los votos apuntan a ellas): por eso el círculo se disuelve y no se borra.
 */
const BORRABLES_DE_CIRCULO = [
  'threads',
  'circle_events',
  'circle_prices',
  'circle_key_wraps',
  'circle_keys',
  'circle_formation_acceptances',
  'circle_subscription_payments',
  'circle_subscriptions',
  'access_tokens',
  'circle_members',
];

/** Disuelve el círculo y borra sus pedidos (con eventos, claves, adjuntos y ficheros) y todo lo borrable que cuelga de él. */
async function disolverCirculo(db: SupabaseClient, id: string) {
  const fallos: string[] = [];
  // Primero el estado: el disparador de `circles` deja un evento, que se borra después con los demás.
  const d = await db.from('circles').update({ status: 'DISUELTO' }).eq('id', id);
  if (d.error) fallos.push(`circles: ${d.error.message}`);

  const { data: pedidos } = await db.from('orders').select('id').eq('circle_id', id);
  const ids = ((pedidos ?? []) as { id: string }[]).map((p) => p.id);
  if (ids.length > 0) {
    const { data: adjuntos } = await db.from('order_attachments').select('storage_path').in('order_id', ids);
    const rutas = ((adjuntos ?? []) as { storage_path: string }[]).map((a) => a.storage_path).filter(Boolean);
    if (rutas.length > 0) {
      const r = await db.storage.from(ATTACHMENTS_BUCKET).remove(rutas);
      if (r.error) fallos.push(`storage: ${r.error.message}`);
    }
    for (const tabla of ['order_events', 'order_keys', 'order_attachments']) {
      const r = await db.from(tabla).delete().in('order_id', ids);
      if (r.error) fallos.push(`${tabla}: ${r.error.message}`);
    }
    const r = await db.from('orders').delete().in('id', ids);
    if (r.error) fallos.push(`orders: ${r.error.message}`);
  }
  for (const tabla of BORRABLES_DE_CIRCULO) {
    const r = await db.from(tabla).delete().eq('circle_id', id);
    if (r.error) fallos.push(`${tabla}: ${r.error.message}`);
  }
  if (fallos.length > 0) throw new Error(`Limpieza incompleta del círculo ${id}: ${fallos.join(' · ')}`);
}

async function borrarLinea(db: SupabaseClient, id: string) {
  const { error } = await db.from('inventory_lines').delete().eq('id', id);
  if (error) throw new Error(`No se pudo borrar la línea ${id}: ${error.message}`);
}

/** Restos vivos de una corrida que se cayó antes de su `afterAll` (los DISUELTOS ya no los ve nadie). */
async function barrerRestos(db: SupabaseClient) {
  const { data: circulos } = await db.from('circles').select('id').like('name', `${PREFIJO}%`).neq('status', 'DISUELTO');
  for (const c of (circulos ?? []) as { id: string }[]) await disolverCirculo(db, c.id);
  const { data: lineas } = await db.from('inventory_lines').select('id').eq('product_family', FAMILIA);
  for (const l of (lineas ?? []) as { id: string }[]) await borrarLinea(db, l.id);
}

async function entrar(browser: Browser, who: { email: string; password: string }) {
  const ctx = await browser.newContext({ storageState: NO_SESSION });
  const page = await ctx.newPage();
  await signIn(page, who);
  return { ctx, page };
}

async function abrirSocios(page: Page) {
  await topNav(page).getByRole('button', { name: 'Socios' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Socios', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Tus círculos', exact: true })).toBeVisible();
}

const tarjeta = (page: Page): Locator =>
  page.getByTestId('partners-circle').filter({ has: page.getByRole('heading', { level: 3, name: CIRCULO, exact: true }) });

const filaDe = (card: Locator, org: string): Locator => card.getByTestId('partners-member-row').filter({ hasText: org });

/** El operador registra hoy el pago del círculo de `org` desde Cobros → organización → «Círculos y su cobro». */
async function registrarPago(page: Page, org: string) {
  await topNav(page).getByRole('button', { name: 'Cobros' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gestión de cobros' })).toBeVisible();
  await page.getByRole('button', { name: org, exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Detalle de organización' });
  await expect(panel.getByRole('heading', { name: org })).toBeVisible();
  const fila = panel.getByTestId('circle-billing-row').filter({ hasText: CIRCULO });
  await expect(fila).toHaveCount(1);
  await fila.getByTestId('circle-confirm').click();
  const form = panel.getByTestId('circle-payment-form');
  await expect(form).toHaveCount(1);
  await expect(form.getByLabel('Fecha del pago')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await form.getByLabel('Nota (opcional)').fill(`e2e recorrido ${SELLO}`);
  await form.getByTestId('circle-payment-submit').click();
  await expect(panel.getByTestId('circle-billing-done')).toBeVisible();
  await expect(panel.getByTestId('circle-billing-error')).toHaveCount(0);
}

async function abrirPedidos(page: Page) {
  await topNav(page).getByRole('button', { name: /^Pedidos/ }).click();
  await expect(page.getByTestId('orders-screen')).toBeVisible();
}

/** «Pedir» desde Comprando: la fila de ALPHA con su precio de socio, cantidad, Nº de pedido y envío. */
async function pedir(page: Page, cantidad: number, numero: string) {
  await abrirComprando(page, true);
  await buscarReferencia(page, REFERENCIA);
  await verOfertasDeTodas(page);
  const fila = page.getByRole('row').filter({ hasText: REFERENCIA });
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText(ALPHA.org);
  const precio = fila.locator(`[data-testid="member-price-circle"][data-circle-id="${circleId}"]`);
  await expect(precio).toHaveAttribute('data-state', 'price');
  await expect(precio).toContainText('4,82 EUR');

  await fila.getByTestId('order-button').click();
  const dialogo = page.getByTestId('direct-order-dialog');
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByTestId('direct-order-circle').filter({ hasText: CIRCULO })).toHaveAttribute('data-checked', 'true');
  await dialogo.getByTestId('direct-order-quantity').fill(String(cantidad));
  await dialogo.getByTestId('direct-order-number').fill(numero);
  await dialogo.getByTestId('direct-order-submit').click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByTestId('direct-order-done')).toContainText('Pedido hecho. Lo tienes en Pedidos.');
}

async function estadoEnBase(db: SupabaseClient, numero: string) {
  const { data } = await db.from('orders').select('status').eq('circle_id', circleId).eq('customer_order_number', numero);
  return ((data ?? []) as { status: string }[]).map((p) => p.status).join(',');
}

test.describe.serial('Fase 4 · recorrido completo con tres empresas y el operador', () => {
  test.skip(!haveCreds || !haveGammaCreds, 'sin credenciales E2E_ALPHA/BETA/GAMMA');
  test.skip(!haveOperatorCreds, 'sin credenciales E2E_OPERATOR_*: sin cobro el círculo no se activa');
  test.skip(!canResetFixture, 'sin service key no se puede sembrar la línea ni limpiar el círculo');
  test.use({ storageState: NO_SESSION });
  test.setTimeout(180_000);

  test.beforeAll(async () => {
    const db = admin();
    await barrerRestos(db);

    const { data: gamma, error: eGamma } = await db.from('organizations').select('id').eq('name', GAMMA.org).single();
    if (eGamma || !gamma) throw new Error(`No encuentro la organización de GAMMA (${GAMMA.org}): ${eGamma?.message}`);
    gammaOrg = (gamma as { id: string }).id;

    // Una línea PUBLICADA de ALPHA con una referencia propia de la corrida, en el país de otra suya publicada.
    const { data: ejemplo, error: eEjemplo } = await db
      .from('inventory_lines')
      .select('location_country')
      .eq('org_id', ALPHA_ORG)
      .eq('status', 'PUBLISHED')
      .limit(1)
      .single();
    if (eEjemplo || !ejemplo) throw new Error(`ALPHA no tiene ninguna línea publicada de ejemplo: ${eEjemplo?.message}`);
    const { data: linea, error: eLinea } = await db
      .from('inventory_lines')
      .insert({
        org_id: ALPHA_ORG,
        part_number: REFERENCIA,
        brand: MARCA,
        // 12: los dos pedidos de GAMMA (10 y 5) suman 15 y el segundo supera el stock (supplier-over-stock, 0107).
        quantity: 12,
        location_country: (ejemplo as { location_country: string }).location_country,
        product_family: FAMILIA,
        status: 'PUBLISHED',
      })
      .select('id')
      .single();
    if (eLinea || !linea) throw new Error(`No se pudo crear la línea: ${eLinea?.message}`);
    lineaId = (linea as { id: string }).id;
  });

  test.afterAll(async () => {
    const db = admin();
    const fallos: string[] = [];
    if (circleId) await disolverCirculo(db, circleId).catch((e: Error) => fallos.push(e.message));
    if (lineaId) await borrarLinea(db, lineaId).catch((e: Error) => fallos.push(e.message));
    await barrerRestos(db).catch((e: Error) => fallos.push(e.message));
    if (fallos.length > 0) throw new Error(fallos.join(' · '));
  });

  test('1 · ALPHA crea el círculo con BETA y BETA lo acepta; sin cobro sigue formándose', async ({ browser }) => {
    const db = admin();
    const alpha = await entrar(browser, ALPHA);
    try {
      await abrirSocios(alpha.page);
      await alpha.page.getByRole('button', { name: 'Crear círculo', exact: true }).click();
      const dialogo = alpha.page.getByRole('dialog', { name: 'Crear círculo', exact: true });
      await dialogo.getByLabel('Nombre del círculo').fill(CIRCULO);
      await dialogo.getByLabel(BETA.org, { exact: true }).check();
      await dialogo.getByRole('button', { name: 'Crear y proponer', exact: true }).click();
      await expect(alpha.page.getByRole('dialog')).toHaveCount(0);
      await expect(tarjeta(alpha.page).getByText('Formándose', { exact: true })).toBeVisible();
    } finally {
      await alpha.ctx.close();
    }
    const { data: c } = await db.from('circles').select('id').eq('name', CIRCULO).single();
    circleId = (c as { id: string } | null)?.id ?? '';
    expect(circleId, 'el círculo existe en la base').not.toBe('');

    const beta = await entrar(browser, BETA);
    try {
      await abrirSocios(beta.page);
      const formacion = beta.page.getByTestId('partners-formation').filter({ hasText: CIRCULO });
      await formacion.getByRole('button', { name: 'Aceptar', exact: true }).click();
      await expect(beta.page.getByTestId('partners-formation').filter({ hasText: CIRCULO })).toHaveCount(0);
      const card = tarjeta(beta.page);
      await expect(filaDe(card, BETA.org)).toContainText('Activa');
      await expect(card.getByText('Formándose', { exact: true })).toBeVisible();
    } finally {
      await beta.ctx.close();
    }
  });

  test('2 · el operador registra el pago de ALPHA y el de BETA, y el círculo pasa a Activo', async ({ browser }) => {
    const db = admin();
    const op = await entrar(browser, OPERATOR);
    try {
      await expect(op.page.getByTestId('operator-home')).toBeVisible();
      await registrarPago(op.page, ALPHA.org);
      await registrarPago(op.page, BETA.org);
    } finally {
      await op.ctx.close();
    }
    await expect
      .poll(async () => (await db.from('circles').select('status').eq('id', circleId).single()).data?.status, {
        timeout: 15_000,
      })
      .toBe('ACTIVO');

    const alpha = await entrar(browser, ALPHA);
    try {
      await abrirSocios(alpha.page);
      const card = tarjeta(alpha.page);
      await expect(card.getByText('Activo', { exact: true })).toBeVisible();
      await expect(filaDe(card, ALPHA.org)).toContainText('Al día');
      await expect(filaDe(card, BETA.org)).toContainText('Al día');
    } finally {
      await alpha.ctx.close();
    }
  });

  test('3 · ALPHA pone 4,82 a su línea en «Precios para socios», cifrado en su navegador', async ({ browser }) => {
    const db = admin();
    const alpha = await entrar(browser, ALPHA);
    try {
      const page = alpha.page;
      await topNav(page).getByRole('button', { name: 'Inventario' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Mi inventario', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Precios para socios', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Precios para socios', exact: true })).toBeVisible();
      await expect(page.getByTestId('tariff-import')).toBeEnabled();
      await expect
        .poll(async () => (await db.from('circles').select('key_version').eq('id', circleId).single()).data?.key_version, {
          timeout: 20_000,
          message: 'El círculo no llegó a rotar su clave a la v1 al abrir «Precios para socios»',
        })
        .toBe(1);

      await page.getByRole('searchbox', { name: 'Buscar en tus tarifas' }).fill(REFERENCIA);
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      const fila = page.getByTestId('tariff-row').filter({ hasText: REFERENCIA });
      await expect(fila).toHaveCount(1);
      await fila.getByTestId('tariff-edit').click();
      const dialogo = page.getByRole('dialog', { name: `Precios para socios de ${REFERENCIA} · ${MARCA}` });
      await dialogo.getByRole('textbox', { name: `Precio en Círculo ${CIRCULO}` }).fill('4,82');
      await dialogo.getByTestId('price-editor-save').click();
      await expect(dialogo).toHaveCount(0);
      await expect(page.getByTestId('partner-prices-ok')).toHaveText('Precios guardados.');
    } finally {
      await alpha.ctx.close();
    }
    const { data } = await db.from('circle_prices').select('*').eq('circle_id', circleId);
    expect(data ?? []).toHaveLength(1);
    expect(JSON.stringify(data)).not.toMatch(/4[.,]82/);
  });

  test('4 · ALPHA propone a GAMMA, el operador cobra a GAMMA, ALPHA y BETA votan sí y GAMMA entra', async ({ browser }) => {
    const db = admin();
    const alpha = await entrar(browser, ALPHA);
    try {
      await abrirSocios(alpha.page);
      await tarjeta(alpha.page).getByRole('button', { name: 'Proponer una empresa', exact: true }).click();
      const dialogo = alpha.page.getByRole('dialog');
      await expect(dialogo).toContainText(`Proponer una empresa en «${CIRCULO}»`);
      await dialogo.getByRole('combobox', { name: 'Empresa' }).selectOption({ label: GAMMA.org });
      await dialogo.getByRole('button', { name: 'Proponer', exact: true }).click();
      await expect(alpha.page.getByRole('dialog')).toHaveCount(0);
      await expect(filaDe(tarjeta(alpha.page), GAMMA.org)).toContainText('Propuesta');
    } finally {
      await alpha.ctx.close();
    }

    // Con el pago antes de cerrar la votación, GAMMA entra al día y puede recibir la clave.
    const op = await entrar(browser, OPERATOR);
    try {
      await expect(op.page.getByTestId('operator-home')).toBeVisible();
      await registrarPago(op.page, GAMMA.org);
    } finally {
      await op.ctx.close();
    }

    for (const quien of [ALPHA, BETA]) {
      const s = await entrar(browser, quien);
      try {
        await abrirSocios(s.page);
        const voto = s.page.getByTestId('partners-vote-row').filter({ hasText: GAMMA.org }).filter({ hasText: CIRCULO });
        await expect(voto).toContainText('Admisión');
        await voto.getByRole('button', { name: 'Votar sí', exact: true }).click();
        await expect(
          s.page.getByTestId('partners-vote-row').filter({ hasText: GAMMA.org }).filter({ hasText: CIRCULO }).getByRole('button'),
        ).toHaveCount(0);
      } finally {
        await s.ctx.close();
      }
    }

    await expect
      .poll(
        async () =>
          (await db.from('circle_members').select('status,suspended_since').eq('circle_id', circleId).eq('org_id', gammaOrg).single())
            .data,
        { timeout: 15_000 },
      )
      .toEqual({ status: 'ACTIVA', suspended_since: null });
  });

  test('5 · BETA le entrega a GAMMA la clave del círculo, confirmando con su nombre', async ({ browser }) => {
    const beta = await entrar(browser, BETA);
    try {
      await abrirSocios(beta.page);
      const entrega = beta.page.getByTestId('partners-key-delivery').filter({ hasText: GAMMA.org });
      await expect(entrega).toContainText(`${GAMMA.org} ha sido admitida en «${CIRCULO}»`);
      await entrega.getByRole('button', { name: `Entregar la clave de ${CIRCULO} a ${GAMMA.org}`, exact: true }).click();
      const dialogo = beta.page.getByRole('dialog', { name: `Entregar la clave de ${CIRCULO} a ${GAMMA.org}` });
      await expect(dialogo).toBeVisible();
      const confirmar = dialogo.getByRole('button', { name: 'Entregar la clave', exact: true });
      await expect(confirmar).toBeDisabled();
      await dialogo.getByLabel('Escribe el nombre de la empresa para confirmar').fill(GAMMA.org);
      await expect(confirmar).toBeEnabled();
      await confirmar.click();
      await expect(beta.page.getByRole('dialog')).toHaveCount(0);
      await expect(beta.page.getByTestId('partners-key-delivery').filter({ hasText: GAMMA.org })).toHaveCount(0);
    } finally {
      await beta.ctx.close();
    }
  });

  test('6 · BETA pide 25 a ALPHA con «Pedir» y lo cancela desde la ficha', async ({ browser }) => {
    const db = admin();
    const beta = await entrar(browser, BETA);
    try {
      await pedir(beta.page, 25, PEDIDO_BETA);
      await abrirPedidos(beta.page);
      await beta.page.getByTestId('order-row').filter({ hasText: PEDIDO_BETA }).click();
      await expect(beta.page.getByTestId('order-detail')).toBeVisible();
      await expect(beta.page.getByTestId('order-status')).toHaveText('En curso');
      await beta.page.getByTestId('order-cancel').click();
      const dialogo = beta.page.getByTestId('order-cancel-dialog');
      await expect(dialogo).toContainText('No se puede deshacer');
      await dialogo.getByTestId('order-cancel-confirm').click();
      await expect(beta.page.getByTestId('order-status')).toHaveText('Cancelado');
      await expect(beta.page.getByTestId('order-cancel')).toHaveCount(0);
    } finally {
      await beta.ctx.close();
    }
    await expect.poll(() => estadoEnBase(db, PEDIDO_BETA), { timeout: 15_000 }).toBe('CANCELADO');
  });

  test('7 · GAMMA, recién entrada, ve el precio de socio de ALPHA y le hace dos pedidos', async ({ browser }) => {
    const db = admin();
    const gamma = await entrar(browser, GAMMA);
    try {
      await pedir(gamma.page, 10, PEDIDO_GAMMA);
      await pedir(gamma.page, 5, PEDIDO_GAMMA_2);
      // supplier-over-stock#4 · quien pide no recibe el aviso del proveedor.
      await abrirPedidos(gamma.page);
      await expect(gamma.page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA_2 })).toHaveCount(1);
      await expect(gamma.page.getByTestId('orders-over-stock')).toHaveCount(0);
      await expect(gamma.page.getByTestId('order-over-stock')).toHaveCount(0);
    } finally {
      await gamma.ctx.close();
    }
    const { data } = await db
      .from('orders')
      .select('origin,status,customer_org_id,supplier_org_id,quantity')
      .eq('circle_id', circleId)
      .eq('customer_order_number', PEDIDO_GAMMA)
      .single();
    expect(data).toEqual({
      origin: 'DIRECTO',
      status: 'EN_CURSO',
      customer_org_id: gammaOrg,
      supplier_org_id: ALPHA_ORG,
      quantity: 10,
    });
  });

  test('8 · ALPHA pone el Envío número, lo marca entregado y registra la devolución con su documento', async ({ browser }) => {
    const db = admin();
    const alpha = await entrar(browser, ALPHA);
    try {
      const page = alpha.page;
      await abrirPedidos(page);
      // supplier-over-stock#1 · 12 publicadas: el de 10 cabe, el de 5 de después ya no (15 > 12).
      await expect(page.getByTestId('orders-over-stock')).toContainText('Tienes 1 pedido en curso que supera el stock');
      await page.getByTestId('orders-over-stock-show').click();
      await expect(page.getByTestId('orders-tab-supplier')).toHaveAttribute('aria-selected', 'true');
      await expect(
        page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA_2 }).getByTestId('order-over-stock'),
      ).toHaveAttribute('title', 'Desde tu última carga te han pedido 15 y publicas 12.');
      await expect(page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA }).getByTestId('order-over-stock')).toHaveCount(0);
      await page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA_2 }).click();
      await expect(page.getByTestId('order-over-stock-notice')).toContainText('te han pedido 15');
      await abrirPedidos(page);
      await page.getByTestId('orders-tab-supplier').click();
      await page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA }).click();
      await expect(page.getByTestId('order-detail')).toBeVisible();
      await expect(page.getByTestId('order-detail')).toContainText(GAMMA.org);
      await expect(page.getByTestId('order-status')).toHaveText('En curso');

      const filaEnvio = page.getByTestId('order-number-shipment');
      await filaEnvio.getByRole('textbox').fill(ENVIO);
      await filaEnvio.getByRole('button', { name: 'Guardar', exact: true }).click();
      const entregar = page.getByTestId('order-deliver');
      await expect(entregar).toBeEnabled();
      await entregar.click();
      await expect(page.getByTestId('order-status')).toHaveText('Entregado');

      await page.getByTestId('order-return').click();
      const dialogo = page.getByTestId('order-return-dialog');
      await expect(dialogo).toBeVisible();
      const registrar = dialogo.getByTestId('order-return-confirm');
      await expect(registrar).toBeDisabled();
      await dialogo.getByLabel('Número de devolución').fill(DEVOLUCION);
      await dialogo.getByTestId('order-return-file').setInputFiles({
        name: 'devolucion.pdf',
        mimeType: 'application/pdf',
        buffer: PDF,
      });
      await expect(registrar).toBeEnabled();
      await registrar.click();
      await expect(page.getByTestId('order-return-dialog')).toHaveCount(0);
      await expect(page.getByTestId('order-status')).toHaveText('Devuelto');
      await expect(page.getByTestId('order-error')).toHaveCount(0);

      // Al segundo pedido de GAMMA solo le pone el Envío número: sale, pero no se marca entregado.
      await page.getByTestId('order-back').click();
      await page.getByTestId('orders-tab-supplier').click();
      await page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA_2 }).click();
      await expect(page.getByTestId('order-status')).toHaveText('En curso');
      const filaEnvio2 = page.getByTestId('order-number-shipment');
      await filaEnvio2.getByRole('textbox').fill(ENVIO_2);
      await filaEnvio2.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(page.getByTestId('order-deliver')).toBeEnabled();
      await expect(page.getByTestId('order-status')).toHaveText('En curso');
    } finally {
      await alpha.ctx.close();
    }
    await expect.poll(() => estadoEnBase(db, PEDIDO_GAMMA), { timeout: 15_000 }).toBe('DEVUELTO');
    const { data: pedido } = await db
      .from('orders')
      .select('id')
      .eq('circle_id', circleId)
      .eq('customer_order_number', PEDIDO_GAMMA)
      .single();
    const { data: adjuntos } = await db
      .from('order_attachments')
      .select('kind,meta_ciphertext')
      .eq('order_id', (pedido as { id: string }).id);
    expect(((adjuntos ?? []) as { kind: string }[]).map((a) => a.kind)).toEqual(['DEVOLUCION']);
    // El nombre del fichero va cifrado: no está en claro en la fila.
    expect(JSON.stringify(adjuntos)).not.toContain('devolucion.pdf');
  });

  test('9 · GAMMA sale del círculo: deja de verlo y de leer la tarifa, y conserva y sigue llevando sus pedidos', async ({
    browser,
  }) => {
    const db = admin();
    const gamma = await entrar(browser, GAMMA);
    try {
      const page = gamma.page;
      await abrirSocios(page);
      await tarjeta(page).getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      const dialogo = page.getByRole('dialog', { name: `Salir de «${CIRCULO}»`, exact: true });
      await expect(dialogo).toContainText('Tu empresa perderá las conversaciones de este círculo');
      await dialogo.getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(tarjeta(page)).toHaveCount(0);

      // Sin la tarifa del círculo: la búsqueda ya no trae su precio de socio (la fila puede seguir por mercado).
      await abrirComprando(page, true);
      await buscarReferencia(page, REFERENCIA);
      await expect(page.locator(`[data-testid="member-price-circle"][data-circle-id="${circleId}"]`)).toHaveCount(0);

      // order-visibility#6 · los pedidos siguen en Pedidos, con su precio y su adjunto descifrados.
      await abrirPedidos(page);
      const fila = page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA });
      await expect(fila).toHaveCount(1);
      await expect(fila).toContainText('Devuelto');
      await fila.click();
      const ficha = page.getByTestId('order-detail');
      await expect(page.getByTestId('order-status')).toHaveText('Devuelto');
      await expect(ficha).toContainText('4,82');
      const adjunto = page.getByTestId('order-attachment');
      await expect(adjunto).toHaveCount(1);
      await expect(adjunto).toContainText('devolucion.pdf');
      await expect(adjunto).toContainText('Devolución');

      // order-states#2 · como cliente, y ya fuera del círculo, cancela el pedido que tiene Envío número sin entregar.
      await page.getByTestId('order-back').click();
      await page.getByTestId('order-row').filter({ hasText: PEDIDO_GAMMA_2 }).click();
      await expect(page.getByTestId('order-status')).toHaveText('En curso');
      await expect(ficha).toContainText('4,82');
      await expect(page.getByTestId('order-number-shipment')).toContainText(ENVIO_2);
      await page.getByTestId('order-cancel').click();
      await page.getByTestId('order-cancel-dialog').getByTestId('order-cancel-confirm').click();
      await expect(page.getByTestId('order-status')).toHaveText('Cancelado');
      await expect(page.getByTestId('order-error')).toHaveCount(0);
    } finally {
      await gamma.ctx.close();
    }
    await expect.poll(() => estadoEnBase(db, PEDIDO_GAMMA_2), { timeout: 15_000 }).toBe('CANCELADO');

    // Lo mismo, preguntado a la base con la sesión de GAMMA: ni una fila de la tarifa del círculo.
    const c = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '', {
      auth: { persistSession: false },
    });
    const { error } = await c.auth.signInWithPassword({ email: GAMMA.email, password: GAMMA.password });
    expect(error).toBeNull();
    const { data: tarifa, error: eTarifa } = await c.from('circle_prices').select('circle_id').eq('circle_id', circleId);
    expect(eTarifa).toBeNull();
    expect(tarifa ?? []).toHaveLength(0);
    await c.auth.signOut({ scope: 'local' });

    // El círculo sigue Activo con ALPHA y BETA.
    const { data: circulo } = await admin().from('circles').select('status').eq('id', circleId).single();
    expect((circulo as { status: string }).status).toBe('ACTIVO');
  });
});
