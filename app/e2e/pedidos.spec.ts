import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { ALPHA, BETA, canResetFixture, haveCreds, NO_SESSION, signIn, topNav } from './fixtures';
import { resetDemo } from '../scripts/demo-reset.mjs';

/**
 * CONTRATO DE ACEPTACIÓN · PED-01 · Pedidos (`add-purchase-orders` 4.1) contra `bearingworld-e2e`, nunca contra
 * producción. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo ve.
 *
 * Qué hace, de punta a punta, con las dos empresas de demo:
 *   · la siembra trae un hilo Alpha–Beta con UNA oferta pendiente de BETA (6205-2RS NSK, 4,82 EUR; el vendedor es
 *     BETA, así que ALPHA es la cliente). ALPHA la ACEPTA en Hilos: el trigger `order_from_offer` (0099) crea el
 *     pedido y sus claves;
 *   · con la service key se comprueba que el pedido existe en la base (EN_CURSO, OFERTA, cliente ALPHA, proveedor
 *     BETA): si falla aquí no es la pantalla, es la base;
 *   · ALPHA entra en Pedidos: pestaña «Soy cliente», una fila con la referencia, BETA como empresa y «En curso»;
 *   · BETA entra DESPUÉS (sesión nueva, así que el aviso sale de la lectura inicial y no depende de Realtime): el
 *     menú muestra `nav-count-Pedidos` con 1; en Pedidos «Soy cliente» está vacía, «Soy proveedor» trae la fila
 *     con `data-new="true"`, ALPHA como empresa y «En curso»; y el contador del menú desaparece al entrar.
 *
 * Datos: ninguno propio. `beforeAll` y `afterAll` reponen la siembra de demo (`resetDemo`, como
 * `restore.teardown.ts`); al borrar y reinsertar los elementos del hilo, el pedido cae en cascada
 * (`orders.offer_item_id … on delete cascade`, 0099) y con él sus claves y eventos.
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en `ORDERS_TEXTS`
 * debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const HILO = '11111111-0000-4000-8000-000000000001';
const OFERTA_SEMBRADA = '12111111-0000-4000-8000-000000000001';
const REFERENCIA = '6205-2RS';
const ORG_ALPHA = 'a1000000-0000-4000-8000-000000000001';
const ORG_BETA = 'b2000000-0000-4000-8000-000000000002';

const TITULO = 'Pedidos';
const TAB_CLIENTE = 'Soy cliente';
const TAB_PROVEEDOR = 'Soy proveedor';
const EN_CURSO = 'En curso';
const NUEVO_EN_PESTANA = '· 1 nuevo';
const VACIO_CLIENTE = 'Todavía no tienes pedidos como cliente.';

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

async function reponerSiembra() {
  await resetDemo({
    url: process.env.VITE_SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_KEY,
    seed: process.env.VITE_DEMO_KEY_SEED,
    reanchor: false,
  });
}

test.describe('PED-01 · una oferta aceptada crea un pedido que ven las dos empresas', () => {
  test.skip(!haveCreds || !canResetFixture, 'sin credenciales E2E_* o sin clave de servicio para reponer la siembra');
  test.use({ storageState: NO_SESSION });

  test.beforeAll(async () => {
    await reponerSiembra();
  });

  test.afterAll(async () => {
    await reponerSiembra();
  });

  test('purchase-orders#orders-screen · aceptar la oferta sembrada: Pedidos de ALPHA (cliente) y de BETA (proveedor, nuevo, con aviso)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const ctxAlpha = await browser.newContext();
    const ctxBeta = await browser.newContext();
    const alpha = await ctxAlpha.newPage();
    const beta = await ctxBeta.newPage();

    try {
      // 0 · Punto de partida: la oferta sembrada está pendiente y no hay pedido.
      const db = admin();
      const { count: previos, error: ePrevios } = await db
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('offer_item_id', OFERTA_SEMBRADA);
      expect(ePrevios).toBeNull();
      expect(previos).toBe(0);

      // 1 · ALPHA (cliente) abre el hilo con BETA y acepta la oferta.
      await signIn(alpha, ALPHA);
      await topNav(alpha).getByRole('button', { name: 'Hilos' }).click();
      await expect(alpha.getByRole('heading', { level: 1, name: 'Hilos' })).toBeVisible();
      await expect(alpha.getByRole('listitem').first()).toBeVisible();
      await alpha.getByRole('button', { name: new RegExp(BETA.org) }).click();
      await expect(alpha.getByTestId('thread-body')).toBeVisible();
      await alpha.getByRole('tab', { name: TAB_CLIENTE, exact: true }).click();
      await expect(alpha.getByRole('button', { name: 'Aceptar', exact: true })).toBeVisible();
      await alpha.getByRole('button', { name: 'Aceptar', exact: true }).click();
      await expect(alpha.getByText('ACUERDO ALCANZADO').first()).toBeVisible();

      // 2 · La base lo dice: el trigger creó el pedido.
      await expect
        .poll(
          async () => {
            const { data } = await db
              .from('orders')
              .select('origin, status, customer_org_id, supplier_org_id, part_number')
              .eq('offer_item_id', OFERTA_SEMBRADA);
            return JSON.stringify(data ?? []);
          },
          { timeout: 30_000, message: 'Aceptar la oferta no creó el pedido en la base' },
        )
        .toBe(
          JSON.stringify([
            { origin: 'OFERTA', status: 'EN_CURSO', customer_org_id: ORG_ALPHA, supplier_org_id: ORG_BETA, part_number: REFERENCIA },
          ]),
        );
      const { data: hilo } = await db.from('threads').select('id').eq('id', HILO).single();
      expect(hilo).not.toBeNull();

      // 3 · ALPHA: Pedidos, pestaña «Soy cliente», una fila con la referencia, BETA y «En curso».
      await topNav(alpha).getByRole('button', { name: /^Pedidos/ }).click();
      await expect(alpha.getByRole('heading', { level: 1, name: TITULO })).toBeVisible();
      await expect(alpha.getByTestId('orders-screen')).toBeVisible();
      await expect(alpha.getByTestId('orders-tab-customer')).toHaveAttribute('aria-selected', 'true');
      const filaAlpha = alpha.getByTestId('order-row').filter({ hasText: REFERENCIA });
      await expect(filaAlpha).toHaveCount(1);
      await expect(filaAlpha).toContainText(BETA.org);
      await expect(filaAlpha.getByTestId('order-status')).toHaveText(EN_CURSO);
      await expect(filaAlpha.getByTestId('order-scope')).toHaveText('Mercado');
      // ALPHA no es proveedora de nada: su otra pestaña no trae esta fila.
      await alpha.getByTestId('orders-tab-supplier').click();
      await expect(alpha.getByTestId('orders-tab-supplier')).toHaveAttribute('aria-selected', 'true');
      await expect(alpha.getByTestId('order-row').filter({ hasText: REFERENCIA })).toHaveCount(0);

      // 4 · BETA (proveedora) entra después: el aviso del menú sale de la lectura inicial.
      await signIn(beta, BETA);
      const contador = beta.getByTestId('nav-count-Pedidos');
      await expect(contador).toBeVisible();
      await expect(contador).toHaveText('1');

      await topNav(beta).getByRole('button', { name: /^Pedidos/ }).click();
      await expect(beta.getByRole('heading', { level: 1, name: TITULO })).toBeVisible();
      await expect(beta.getByTestId('orders-screen')).toBeVisible();

      // Como cliente BETA no tiene nada (y no se le cuela el pedido del otro papel).
      await expect(beta.getByTestId('orders-tab-customer')).toHaveAttribute('aria-selected', 'true');
      await expect(beta.getByTestId('orders-empty')).toHaveText(VACIO_CLIENTE);

      // Como proveedora, el pedido está, es nuevo y lo anuncia su pestaña.
      const tabProveedor = beta.getByTestId('orders-tab-supplier');
      await expect(tabProveedor).toContainText(TAB_PROVEEDOR);
      await expect(tabProveedor.getByTestId('orders-tab-count')).toHaveText('1');
      await expect(tabProveedor.getByTestId('orders-tab-new')).toHaveText(NUEVO_EN_PESTANA);
      await tabProveedor.click();
      await expect(tabProveedor).toHaveAttribute('aria-selected', 'true');
      const filaBeta = beta.getByTestId('order-row').filter({ hasText: REFERENCIA });
      await expect(filaBeta).toHaveCount(1);
      await expect(filaBeta).toHaveAttribute('data-new', 'true');
      await expect(filaBeta).toHaveAttribute('data-flagged', 'false');
      await expect(filaBeta).toContainText(ALPHA.org);
      await expect(filaBeta.getByTestId('order-status')).toHaveText(EN_CURSO);

      // Al entrar en Pedidos se marca la visita: el contador del menú desaparece.
      await expect(beta.getByTestId('nav-count-Pedidos')).toHaveCount(0);
    } finally {
      await ctxAlpha.close();
      await ctxBeta.close();
    }
  });
});
