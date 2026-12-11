import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { haveCreds, canResetFixture } from './fixtures';

/**
 * CONTRATO DE ACEPTACIÓN · SRCH-PEDIR · «Precio de socio» y «Pedir» (`add-purchase-orders` 4.3) contra
 * `bearingworld-e2e`, nunca contra producción. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés
 * (CLAUDE.md §3); el Coder no lo ve.
 *
 * ⚠ ESTÁ EN `test.skip` A PROPÓSITO. La siembra de demo NO trae ningún círculo con una tarifa de precios vigente
 * (comprobado con lectura el 11-dic-2026 contra bearingworld-e2e: `circle_prices` y `circle_keys` tienen 0 filas,
 * y todos los círculos que hay son restos DISUELTOS de otras corridas). «Pedir» solo aparece con una celda
 * `price` (`orderableCells`), y un precio de círculo va CIFRADO con la clave del círculo (`circle_prices` +
 * `circle_keys` + `circle_key_wraps`), que solo se genera en el navegador de un miembro: no se puede sembrar con
 * la service key sin reimplementar la cripto en el test.
 *
 * Lo que FALTA para activarlo (una de las dos):
 *   (a) una siembra que deje, para la pareja ALPHA–BETA, un círculo ACTIVO con `circle_keys` y `circle_key_wraps`
 *       de sus dos miembros, y UNA fila de `circle_prices` de BETA para 6205-2RS / NSK cifrada con la clave del
 *       círculo en su versión vigente (precio 4,82 EUR, unidad `ud`), más una línea publicada de BETA con esa
 *       referencia; o
 *   (b) que el test cree el círculo y la tarifa por la interfaz, como `partner-prices.spec.ts` (círculo con
 *       invitación aceptada, BETA sube su tarifa en «Precios de socio»), y limpie con la service key como
 *       `search-circulo.spec.ts` (`borrarCirculo`).
 *
 * Qué comprobará cuando se active (el esqueleto de abajo): ALPHA busca la referencia en SRCH-01, la fila de BETA
 * muestra en «Precio de socio» una línea `member-price-circle` con `data-state="price"` y `4,82 EUR`; pulsa
 * «Pedir» (`order-button`), el diálogo `direct-order-dialog` trae el círculo marcado y la cantidad vacía; con
 * cantidad 25, nota y Nº de pedido, «Hacer pedido» crea el pedido; con la service key, `orders` tiene una fila
 * `origin = 'DIRECTO'`, `status = 'EN_CURSO'`, cliente ALPHA, proveedor BETA, círculo el elegido y cantidad 25;
 * y en Pedidos de ALPHA aparece «En curso» con el ámbito del círculo.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

test.describe('SRCH-PEDIR · pedido directo a una socia al precio de su tarifa', () => {
  test.skip(
    true,
    'La siembra de demo no tiene un círculo con tarifa de precios vigente (circle_prices vacía): ver el comentario de cabecera para la siembra que falta.',
  );

  test('direct-order · «Pedir» crea un pedido directo al precio de la tarifa del círculo', async () => {
    const db = admin();
    const { count } = await db
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('origin', 'DIRECTO');
    expect(count).not.toBeNull();
    // Pendiente de la siembra (a) o del montaje por interfaz (b): ver la cabecera.
    expect(true, 'sin la siembra del círculo con tarifa este test no se puede escribir entero').toBe(false);
  });
});
