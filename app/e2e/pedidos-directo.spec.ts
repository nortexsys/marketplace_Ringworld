import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { ALPHA_ORG, NORDWALZ_ORG } from '../../supabase/seed/demo-content.mjs';
import {
  ALPHA,
  ALPHA_STORAGE,
  BETA,
  abrirComprando,
  buscarReferencia,
  canResetFixture,
  haveCreds,
  NO_SESSION,
  signIn,
  topNav,
  verOfertasDeTodas,
} from './fixtures';

/**
 * CONTRATO DE ACEPTACIÓN · SRCH-PEDIR · «Precio de socio» y «Pedir» (`add-purchase-orders` 4.3,
 * `purchase-orders/direct-order`) contra `bearingworld-e2e`, nunca contra producción.
 *
 * Historia: Claude Sonnet 5.5 escribió el esqueleto antes de la corrida del arnés y lo dejó en `test.skip`, porque
 * la siembra de demo no trae ningún círculo con tarifa vigente: el precio de socio va CIFRADO con la clave del
 * círculo, que solo se genera en el navegador de un miembro. Lo completa Claude Code (Opus 5.5) el 14-dic-2026 por
 * la vía (b) de aquel esqueleto: el círculo se monta con la service key y la tarifa se carga por la interfaz, como
 * `partner-prices.spec.ts`. La pantalla ya está aprobada (C5 del PO, 13-dic): esto es regresión, no contrato del
 * Coder.
 *
 * Recorrido:
 *   1. Con la service key: un círculo ACTIVO de ALPHA y BETA (Nordwälz) con sus aceptaciones de formación, y una
 *      línea PUBLICADA de ALPHA con una referencia propia de la corrida.
 *   2. ALPHA abre «Precios para socios»: el montaje rota la clave del círculo a la v1; carga 4,82 a su línea.
 *   3. BETA busca la referencia: la fila de ALPHA trae «Precio de socio» 4,82 EUR del círculo y «Pedir». Pide 25
 *      con su Nº de pedido y una nota.
 *   4. En la base, un pedido `DIRECTO` `EN_CURSO` de BETA a ALPHA en ese círculo, por 25, con el Nº en claro y el
 *      precio y la nota cifrados (el importe no aparece en la fila). En Pedidos de BETA sale «En curso».
 *
 * Datos: todo lo de la corrida (pedido, círculo, línea) se borra en `afterAll` con la service key, falle o no
 * algo, y en `beforeAll` se barren los restos de una corrida cortada.
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en
 * `MEMBER_PRICE_TEXTS` debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const PREFIJO = 'ZZ e2e pedir ';
const SELLO = Date.now();
const CIRCULO = `${PREFIJO}${SELLO}`;
const COLUMNA = `Círculo ${CIRCULO}`;
const REFERENCIA = `ZZPED-${SELLO}`;
const MARCA = 'NSK';
const FAMILIA = 'ZZ e2e pedir';
const NUMERO = `E2E-PED-${SELLO}`;

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

let circleId = '';
let lineaId = '';

/** Tablas con `circle_id` que cuelgan de `circles`, hijas antes que padres (como `partners.spec.ts`, F-306). */
const HIJAS_DE_CIRCULO = [
  'threads',
  'circle_events',
  'circle_prices',
  'circle_key_wraps',
  'circle_keys',
  'circle_formation_acceptances',
  'circle_admission_votes',
  'circle_admissions',
  'circle_expulsion_votes',
  'circle_expulsions',
  'circle_subscription_payments',
  'circle_subscriptions',
  'access_tokens',
  'circle_members',
];

/** Borra los pedidos de un círculo (con sus eventos, claves y adjuntos), el círculo y todo lo que cuelga de él. */
async function borrarCirculo(db: SupabaseClient, id: string) {
  const fallos: string[] = [];
  const { data: pedidos } = await db.from('orders').select('id').eq('circle_id', id);
  const ids = ((pedidos ?? []) as { id: string }[]).map((p) => p.id);
  if (ids.length > 0) {
    for (const tabla of ['order_events', 'order_keys', 'order_attachments']) {
      const r = await db.from(tabla).delete().in('order_id', ids);
      if (r.error) fallos.push(`${tabla}: ${r.error.message}`);
    }
    const r = await db.from('orders').delete().in('id', ids);
    if (r.error) fallos.push(`orders: ${r.error.message}`);
  }
  for (const tabla of HIJAS_DE_CIRCULO) {
    const r = await db.from(tabla).delete().eq('circle_id', id);
    if (r.error) fallos.push(`${tabla}: ${r.error.message}`);
  }
  const r = await db.from('circles').delete().eq('id', id);
  if (r.error) fallos.push(`circles: ${r.error.message}`);
  if (fallos.length > 0) throw new Error(`Limpieza incompleta del círculo ${id}: ${fallos.join(' · ')}`);
}

async function borrarLinea(db: SupabaseClient, id: string) {
  const { error } = await db.from('inventory_lines').delete().eq('id', id);
  if (error) throw new Error(`No se pudo borrar la línea ${id}: ${error.message}`);
}

/** Restos de una corrida anterior que se cayó antes de su `afterAll`. */
async function barrerRestos(db: SupabaseClient) {
  const { data: circulos } = await db.from('circles').select('id').like('name', `${PREFIJO}%`);
  for (const c of (circulos ?? []) as { id: string }[]) await borrarCirculo(db, c.id);
  const { data: lineas } = await db.from('inventory_lines').select('id').eq('product_family', FAMILIA);
  for (const l of (lineas ?? []) as { id: string }[]) await borrarLinea(db, l.id);
}

async function abrirPreciosParaSocios(page: Page) {
  await page.goto('/');
  await topNav(page).getByRole('button', { name: 'Inventario' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mi inventario', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Precios para socios', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Precios para socios', exact: true })).toBeVisible();
}

test.describe.serial('SRCH-PEDIR · pedido directo a una socia al precio de su tarifa', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.skip(!canResetFixture, 'sin service key no se puede montar el círculo ni garantizar su borrado');

  test.beforeAll(async () => {
    const db = admin();
    await barrerRestos(db);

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
      [ALPHA_ORG, NORDWALZ_ORG].map((org_id) => ({
        circle_id: circleId,
        org_id,
        status: 'ACTIVA',
        via: 'FUNDADORA',
        joined_at: ahora,
      })),
    );
    if (eMiembros) throw new Error(`No se pudieron crear los miembros del círculo: ${eMiembros.message}`);
    // Sin la aceptación de la formación, `circle_public_keys` no devuelve a la fundadora y nadie rota la clave
    // (`app.circle_org_legit`, 0084): la dejan `create_circle`/`accept_circle_formation`.
    const { data: admins, error: eAdmins } = await db
      .from('members')
      .select('id,org_id')
      .in('org_id', [ALPHA_ORG, NORDWALZ_ORG])
      .eq('role', 'ADMIN')
      .eq('state', 'ACTIVE');
    if (eAdmins) throw new Error(`No se pudieron leer los administradores: ${eAdmins.message}`);
    const aceptan = [ALPHA_ORG, NORDWALZ_ORG].map((org_id) => {
      const m = ((admins ?? []) as { id: string; org_id: string }[]).find((a) => a.org_id === org_id);
      if (!m) throw new Error(`La organización ${org_id} no tiene administrador activo`);
      return { circle_id: circleId, org_id, member_id: m.id };
    });
    const { error: eAcepta } = await db.from('circle_formation_acceptances').insert(aceptan);
    if (eAcepta) throw new Error(`No se pudieron crear las aceptaciones del círculo: ${eAcepta.message}`);

    // La línea de ALPHA, en el país de una suya ya publicada: cae en la zona por defecto de BETA (Europa).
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
        quantity: 200,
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
    if (circleId) await borrarCirculo(db, circleId).catch((e: Error) => fallos.push(e.message));
    if (lineaId) await borrarLinea(db, lineaId).catch((e: Error) => fallos.push(e.message));
    await barrerRestos(db).catch((e: Error) => fallos.push(e.message));
    if (fallos.length > 0) throw new Error(fallos.join(' · '));
  });

  test.describe('ALPHA carga su tarifa', () => {
    test.use({ storageState: ALPHA_STORAGE });

    test('la proveedora pone 4,82 a su línea en el círculo, cifrado en su navegador', async ({ page }) => {
      const db = admin();
      await abrirPreciosParaSocios(page);
      // Al abrir, el montaje rota la clave del círculo a la v1 y se puede escribir.
      await expect(page.getByTestId('tariff-import')).toBeEnabled();
      await expect
        .poll(
          async () => {
            const { data } = await db.from('circles').select('key_version,key_rotation_pending').eq('id', circleId).single();
            return data as { key_version: number; key_rotation_pending: boolean } | null;
          },
          { timeout: 20_000, message: 'El círculo no llegó a rotar su clave al abrir INV-08' },
        )
        .toMatchObject({ key_version: 1, key_rotation_pending: false });

      await page.getByRole('searchbox', { name: 'Buscar en tus tarifas' }).fill(REFERENCIA);
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      const fila = page.getByTestId('tariff-row').filter({ hasText: REFERENCIA });
      await expect(fila).toHaveCount(1);
      await fila.getByTestId('tariff-edit').click();
      const dialogo = page.getByRole('dialog', { name: `Precios para socios de ${REFERENCIA} · ${MARCA}` });
      await expect(dialogo).toBeVisible();
      await dialogo.getByRole('textbox', { name: `Precio en ${COLUMNA}` }).fill('4,82');
      await dialogo.getByTestId('price-editor-save').click();
      await expect(dialogo).toHaveCount(0);
      await expect(page.getByTestId('partner-prices-ok')).toHaveText('Precios guardados.');

      const { data, error } = await db.from('circle_prices').select('*').eq('circle_id', circleId);
      expect(error).toBeNull();
      expect(data ?? []).toHaveLength(1);
      expect(JSON.stringify(data)).not.toMatch(/4[.,]82/);
    });
  });

  test.describe('BETA pide', () => {
    test.use({ storageState: NO_SESSION });

    test('direct-order · «Pedir» crea un pedido directo al precio de la tarifa del círculo', async ({ browser }) => {
      const db = admin();
      const ctx = await browser.newContext({ storageState: NO_SESSION });
      const page = await ctx.newPage();
      try {
        await signIn(page, BETA);
        await abrirComprando(page, true);
        await buscarReferencia(page, REFERENCIA);
        await verOfertasDeTodas(page);

        const fila = page.getByRole('row').filter({ hasText: REFERENCIA });
        await expect(fila).toHaveCount(1);
        await expect(fila).toContainText(ALPHA.org);
        const precio = fila.locator(`[data-testid="member-price-circle"][data-circle-id="${circleId}"]`);
        await expect(precio).toHaveAttribute('data-state', 'price');
        await expect(precio).toContainText('4,82 EUR');
        await expect(precio).toContainText(CIRCULO);

        await fila.getByTestId('order-button').click();
        const dialogo = page.getByTestId('direct-order-dialog');
        await expect(dialogo).toBeVisible();
        await expect(dialogo.getByRole('heading', { level: 2 })).toHaveText(`Pedir ${REFERENCIA} · ${MARCA} a ${ALPHA.org}`);
        const opcion = dialogo.getByTestId('direct-order-circle').filter({ hasText: CIRCULO });
        await expect(opcion).toHaveAttribute('data-checked', 'true');
        await expect(opcion).toContainText('4,82 EUR');
        await expect(dialogo.getByTestId('direct-order-quantity')).toHaveValue('');

        await dialogo.getByTestId('direct-order-quantity').fill('25');
        await dialogo.getByTestId('direct-order-number').fill(NUMERO);
        await dialogo.getByTestId('direct-order-notes').fill('Entrega en el muelle 3');
        await dialogo.getByTestId('direct-order-submit').click();

        await expect(dialogo).toHaveCount(0);
        await expect(page.getByTestId('direct-order-done')).toContainText('Pedido hecho. Lo tienes en Pedidos.');

        const { data: pedidos, error } = await db.from('orders').select('*').eq('circle_id', circleId);
        expect(error).toBeNull();
        expect(pedidos ?? []).toHaveLength(1);
        const pedido = (pedidos ?? [])[0] as Record<string, unknown>;
        expect(pedido).toMatchObject({
          origin: 'DIRECTO',
          status: 'EN_CURSO',
          customer_org_id: NORDWALZ_ORG,
          supplier_org_id: ALPHA_ORG,
          inventory_line_id: lineaId,
          part_number: REFERENCIA,
          brand: MARCA,
          quantity: 25,
          customer_order_number: NUMERO,
          price_row_key_version: 1,
        });
        // Precio y nota van cifrados: ni el importe ni la nota están en claro en la fila.
        expect(JSON.stringify(pedido)).not.toMatch(/4[.,]82|muelle/);

        // Y BETA lo ve en Pedidos, En curso.
        await topNav(page).getByRole('button', { name: 'Pedidos' }).click();
        const enLista = page.getByRole('row').filter({ hasText: NUMERO });
        await expect(enLista).toHaveCount(1);
        await expect(enLista).toContainText('En curso');
      } finally {
        await ctx.close();
      }
    });
  });
});
