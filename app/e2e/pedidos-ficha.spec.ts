import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { ALPHA, BETA, canResetFixture, haveCreds, NO_SESSION, signIn, topNav } from './fixtures';
import { resetDemo } from '../scripts/demo-reset.mjs';

/**
 * CONTRATO DE ACEPTACIÓN · PED-02 · Ficha del pedido (`add-purchase-orders` 4.2) contra `bearingworld-e2e`, nunca
 * contra producción. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo ve.
 * Hermano de `pedidos.spec.ts` (PED-01), que no se toca.
 *
 * Qué hace, de punta a punta, con las dos empresas de demo (mismo arranque que `pedidos.spec.ts`: la oferta
 * sembrada de BETA, 6205-2RS NSK, la acepta ALPHA en Hilos y el trigger `order_from_offer` crea el pedido):
 *   · ALPHA (cliente) abre la ficha desde la fila de Pedidos; sin número, el título dice «Pedido sin número»; pone
 *     su Nº de pedido y el título pasa a «Pedido PO-FICHA-001» (la base lo dice también);
 *   · BETA (proveedora) abre la ficha: ve el Nº de pedido de ALPHA como solo lectura, «Marcar entregado» está
 *     deshabilitado con el aviso del Envío número; pone el Envío número, marca entregado y el estado pasa a
 *     «Entregado» (con la base: `ENTREGADO`);
 *   · el historial muestra, del más reciente al más antiguo, los cuatro eventos con el nombre de empresa de quien
 *     actuó, y ALPHA, al reentrar, ve el mismo estado y los números de los dos.
 *
 * Datos: ninguno propio. `beforeAll` y `afterAll` reponen la siembra de demo (`resetDemo`); al borrar y reinsertar
 * los elementos del hilo, el pedido cae en cascada.
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en
 * `ORDER_DETAIL_TEXTS` debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const OFERTA_SEMBRADA = '12111111-0000-4000-8000-000000000001';
const REFERENCIA = '6205-2RS';
const NUM_PEDIDO = 'PO-FICHA-001';
const NUM_ENVIO = 'ALB-FICHA-001';

const TAB_CLIENTE = 'Soy cliente';
const SIN_NUMERO = 'Pedido sin número';
const GUARDAR = 'Guardar';
const NO_ENVIO = 'Para marcarlo entregado hace falta el Envío número.';
const ENTREGADO = 'Entregado';
const EN_CURSO = 'En curso';
const SIN_PONER = 'Sin poner';

const reEscapada = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

test.describe('PED-02 · la ficha del pedido: números por papel, entregar e historial', () => {
  test.skip(!haveCreds || !canResetFixture, 'sin credenciales E2E_* o sin clave de servicio para reponer la siembra');
  test.use({ storageState: NO_SESSION });

  test.beforeAll(async () => {
    await reponerSiembra();
  });

  test.afterAll(async () => {
    await reponerSiembra();
  });

  test('purchase-orders#order-screen · cada parte pone su número, la proveedora entrega y el historial lo cuenta', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const ctxAlpha = await browser.newContext();
    const ctxBeta = await browser.newContext();
    const alpha = await ctxAlpha.newPage();
    const beta = await ctxBeta.newPage();

    try {
      const db = admin();

      // 1 · ALPHA (cliente) acepta la oferta sembrada: el trigger crea el pedido.
      await signIn(alpha, ALPHA);
      await topNav(alpha).getByRole('button', { name: 'Hilos' }).click();
      await expect(alpha.getByRole('heading', { level: 1, name: 'Hilos' })).toBeVisible();
      await expect(alpha.getByRole('listitem').first()).toBeVisible();
      await alpha.getByRole('button', { name: new RegExp(reEscapada(BETA.org)) }).click();
      await expect(alpha.getByTestId('thread-body')).toBeVisible();
      await alpha.getByRole('tab', { name: TAB_CLIENTE, exact: true }).click();
      await alpha.getByRole('button', { name: 'Aceptar', exact: true }).click();
      await expect(alpha.getByText('ACUERDO ALCANZADO').first()).toBeVisible();
      await expect
        .poll(
          async () => {
            const { data } = await db.from('orders').select('status').eq('offer_item_id', OFERTA_SEMBRADA);
            return JSON.stringify(data ?? []);
          },
          { timeout: 30_000, message: 'Aceptar la oferta no creó el pedido en la base' },
        )
        .toBe(JSON.stringify([{ status: 'EN_CURSO' }]));

      // 2 · ALPHA abre la ficha desde la fila de Pedidos.
      await topNav(alpha).getByRole('button', { name: /^Pedidos/ }).click();
      await expect(alpha.getByTestId('orders-screen')).toBeVisible();
      await alpha.getByTestId('order-row').filter({ hasText: REFERENCIA }).click();
      await expect(alpha.getByTestId('order-detail')).toBeVisible();
      await expect(alpha.getByRole('heading', { level: 1 })).toHaveText(SIN_NUMERO);
      await expect(alpha.getByTestId('order-status')).toHaveText(EN_CURSO);
      await expect(alpha.getByTestId('order-detail')).toContainText(BETA.org);
      await expect(alpha.getByTestId('order-detail')).toContainText(REFERENCIA);

      // El cliente edita SU número; el Envío número es ajeno y solo se lee.
      const filaCliente = alpha.getByTestId('order-number-customer');
      const filaEnvioAlpha = alpha.getByTestId('order-number-shipment');
      await expect(filaEnvioAlpha.getByRole('textbox')).toHaveCount(0);
      await expect(filaEnvioAlpha).toContainText(SIN_PONER);
      const guardar = filaCliente.getByRole('button', { name: GUARDAR, exact: true });
      await expect(guardar).toBeDisabled();
      await filaCliente.getByRole('textbox').fill(`  ${NUM_PEDIDO}  `);
      await expect(guardar).toBeEnabled();
      await guardar.click();
      await expect(alpha.getByRole('heading', { level: 1 })).toHaveText(`Pedido ${NUM_PEDIDO}`);
      await expect(alpha.getByTestId('order-error')).toHaveCount(0);
      const { data: tras1 } = await db
        .from('orders')
        .select('customer_order_number, shipment_number')
        .eq('offer_item_id', OFERTA_SEMBRADA)
        .single();
      expect(tras1).toEqual({ customer_order_number: NUM_PEDIDO, shipment_number: null });
      // El cliente no puede marcar entregado: la acción no existe en su ficha.
      await expect(alpha.getByTestId('order-deliver')).toHaveCount(0);
      await expect(alpha.getByTestId('order-cancel')).toBeVisible();

      // 3 · BETA (proveedora): su ficha enseña el número de ALPHA como solo lectura.
      await signIn(beta, BETA);
      await topNav(beta).getByRole('button', { name: /^Pedidos/ }).click();
      await expect(beta.getByTestId('orders-screen')).toBeVisible();
      await beta.getByTestId('orders-tab-supplier').click();
      await beta.getByTestId('order-row').filter({ hasText: REFERENCIA }).click();
      await expect(beta.getByTestId('order-detail')).toBeVisible();
      await expect(beta.getByRole('heading', { level: 1 })).toHaveText(`Pedido ${NUM_PEDIDO}`);
      await expect(beta.getByTestId('order-detail')).toContainText(ALPHA.org);
      const filaPedidoBeta = beta.getByTestId('order-number-customer');
      await expect(filaPedidoBeta).toContainText(NUM_PEDIDO);
      await expect(filaPedidoBeta.getByRole('textbox')).toHaveCount(0);

      // Sin Envío número no se puede entregar, y la ficha dice por qué.
      const entregar = beta.getByTestId('order-deliver');
      await expect(entregar).toBeDisabled();
      await expect(beta.getByTestId('order-detail')).toContainText(NO_ENVIO);

      // Pone el Envío número: se habilita la entrega y desaparece el aviso.
      const filaEnvio = beta.getByTestId('order-number-shipment');
      await filaEnvio.getByRole('textbox').fill(NUM_ENVIO);
      await filaEnvio.getByRole('button', { name: GUARDAR, exact: true }).click();
      await expect(entregar).toBeEnabled();
      await expect(beta.getByTestId('order-detail')).not.toContainText(NO_ENVIO);

      // Marca entregado.
      await entregar.click();
      await expect(beta.getByTestId('order-status')).toHaveText(ENTREGADO);
      await expect(beta.getByTestId('order-error')).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const { data } = await db.from('orders').select('status, shipment_number').eq('offer_item_id', OFERTA_SEMBRADA);
            return JSON.stringify(data ?? []);
          },
          { timeout: 30_000 },
        )
        .toBe(JSON.stringify([{ status: 'ENTREGADO', shipment_number: NUM_ENVIO }]));
      // Entregado: ya no se edita ningún número y la proveedora puede registrar una devolución.
      await expect(beta.getByTestId('order-number-shipment').getByRole('textbox')).toHaveCount(0);
      await expect(beta.getByTestId('order-deliver')).toHaveCount(0);
      await expect(beta.getByTestId('order-cancel')).toHaveCount(0);
      await expect(beta.getByTestId('order-return')).toBeVisible();

      // 4 · Historial de BETA: el más reciente primero, con nombre y empresa de quien actuó.
      const eventos = beta.getByTestId('order-event');
      await expect(eventos).toHaveCount(4);
      await expect(eventos.nth(0)).toContainText(`(${BETA.org}) marcó el pedido Entregado`);
      await expect(eventos.nth(1)).toContainText(`(${BETA.org}) puso el Envío número ${NUM_ENVIO}`);
      await expect(eventos.nth(2)).toContainText(`(${ALPHA.org}) puso el Nº de pedido ${NUM_PEDIDO}`);
      await expect(eventos.nth(3)).toContainText(`(${ALPHA.org}) aceptó la oferta y creó el pedido`);

      // 5 · ALPHA recarga la ficha desde Pedidos y ve lo mismo (estado, ambos números y el mismo historial).
      await alpha.reload();
      await topNav(alpha).getByRole('button', { name: /^Pedidos/ }).click();
      await alpha.getByTestId('order-row').filter({ hasText: REFERENCIA }).click();
      await expect(alpha.getByTestId('order-status')).toHaveText(ENTREGADO);
      await expect(alpha.getByTestId('order-number-shipment')).toContainText(NUM_ENVIO);
      await expect(alpha.getByTestId('order-number-customer')).toContainText(NUM_PEDIDO);
      await expect(alpha.getByTestId('order-event')).toHaveCount(4);
      await expect(alpha.getByTestId('order-event').nth(0)).toContainText(`(${BETA.org}) marcó el pedido Entregado`);

      // La miga vuelve a la lista.
      await alpha.getByTestId('order-back').click();
      await expect(alpha.getByTestId('orders-screen')).toBeVisible();
      await expect(alpha.getByTestId('order-row').filter({ hasText: REFERENCIA }).getByTestId('order-status')).toHaveText(
        ENTREGADO,
      );
    } finally {
      await ctxAlpha.close();
      await ctxBeta.close();
    }
  });
});
