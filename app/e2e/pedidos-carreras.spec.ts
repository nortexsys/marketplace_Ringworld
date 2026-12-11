import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { ALPHA, BETA, canResetFixture, haveCreds } from './fixtures';
import { resetDemo } from '../scripts/demo-reset.mjs';

/**
 * E4 del PLAN (`add-purchase-orders` 6.1): pedidos concurrentes contra la base de e2e, sin navegador.
 *
 * 1. Diez aceptaciones simultáneas de la misma oferta sembrada → UN pedido (el trigger es idempotente y el filtro
 *    de estado de la oferta deja pasar una sola).
 * 2. Cancelado (cliente) y Entregado (proveedor) a la vez sobre el mismo pedido, varias rondas → en cada ronda gana
 *    uno, el otro recibe el error de `order-states`, y el estado final casa con el ÚNICO evento de estado del
 *    historial (`set_order_status` toma `for update` la fila del pedido).
 * 3. Veinte `set_order_number` simultáneos del proveedor → un valor final y tantos eventos como escrituras que la
 *    base dio por buenas, ni uno más.
 *
 * El pedido directo masivo (create_direct_order en ráfaga con el mismo `client_request_id`) necesita una tarifa
 * de círculo sembrada que la demo no tiene: lo cubre el banco `27_pedido_directo.sql` (T-11, idempotencia), no esto.
 *
 * Escrito por Claude Code (Opus 5.5): prueba la base que escribió a mano, no código del Coder.
 */

const OFERTA_SEMBRADA = '12111111-0000-4000-8000-000000000001';
const URL = process.env.VITE_SUPABASE_URL ?? '';
const ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const RONDAS = 5;

function admin(): SupabaseClient {
  return createClient(URL, process.env.SUPABASE_SERVICE_KEY ?? '', { auth: { persistSession: false } });
}

async function como(cuenta: { email: string; password: string }): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password });
  if (error) throw error;
  return c;
}

async function reponerSiembra() {
  await resetDemo({
    url: URL,
    serviceKey: process.env.SUPABASE_SERVICE_KEY,
    seed: process.env.VITE_DEMO_KEY_SEED,
    reanchor: false,
  });
}

/** Acepta la oferta sembrada diez veces a la vez y devuelve el id del único pedido. */
async function aceptarEnRafaga(alpha: SupabaseClient, db: SupabaseClient): Promise<string> {
  const intentos = await Promise.all(
    Array.from({ length: 10 }, () =>
      alpha
        .from('thread_items')
        .update({ estado_oferta: 'Aceptada' })
        .eq('id', OFERTA_SEMBRADA)
        .eq('estado_oferta', 'Pendiente')
        .select('id'),
    ),
  );
  const aceptadas = intentos.filter((r) => !r.error && (r.data ?? []).length === 1).length;
  expect(aceptadas, 'una sola aceptación debía pasar el filtro de estado').toBe(1);
  const { data, error } = await db.from('orders').select('id, status').eq('offer_item_id', OFERTA_SEMBRADA);
  expect(error).toBeNull();
  expect(data ?? [], 'diez aceptaciones a la vez debían dejar UN pedido').toHaveLength(1);
  expect(data![0]!.status).toBe('EN_CURSO');
  return data![0]!.id as string;
}

test.describe('E4 · pedidos concurrentes (add-purchase-orders 6.1)', () => {
  test.skip(!haveCreds || !canResetFixture || !ANON, 'sin credenciales E2E_*, clave anónima o clave de servicio');

  test.beforeEach(async () => {
    await reponerSiembra();
  });

  test.afterAll(async () => {
    await reponerSiembra();
  });

  test('aceptación en ráfaga → un pedido; números en ráfaga → un valor y sus eventos', async () => {
    test.setTimeout(120_000);
    const db = admin();
    const [alpha, beta] = await Promise.all([como(ALPHA), como(BETA)]);
    const pedido = await aceptarEnRafaga(alpha, db);

    const valores = Array.from({ length: 20 }, (_, i) => `ALB-E4-${String(i).padStart(2, '0')}`);
    const escrituras = await Promise.all(
      valores.map((v) => beta.rpc('set_order_number', { p_order: pedido, p_field: 'shipment_number', p_value: v })),
    );
    const buenas = escrituras.filter((r) => !r.error).length;
    expect(buenas, 'la base debía aceptar alguna escritura').toBeGreaterThan(0);

    const { data: fila } = await db.from('orders').select('shipment_number').eq('id', pedido).single();
    expect(valores).toContain(fila!.shipment_number);

    const { data: eventos } = await db
      .from('order_events')
      .select('event, data, occurred_at')
      .eq('order_id', pedido)
      .eq('event', 'order.number_set');
    const deEnvio = (eventos ?? []).filter((e) => (e.data as Record<string, string>).field === 'shipment_number');
    expect(deEnvio.length, 'un evento por escritura aceptada, ni uno más').toBe(buenas);
  });

  for (let ronda = 1; ronda <= RONDAS; ronda++) {
    test(`carrera Cancelado/Entregado, ronda ${ronda}: gana uno y el historial lo dice`, async () => {
      test.setTimeout(120_000);
      const db = admin();
      const [alpha, beta] = await Promise.all([como(ALPHA), como(BETA)]);
      const pedido = await aceptarEnRafaga(alpha, db);

      const { error: eNum } = await beta.rpc('set_order_number', {
        p_order: pedido,
        p_field: 'shipment_number',
        p_value: `ALB-E4-R${ronda}`,
      });
      expect(eNum).toBeNull();

      // Las dos a la vez; el orden de lanzamiento se alterna para no favorecer a ninguna.
      const cancelar = () => alpha.rpc('set_order_status', { p_order: pedido, p_to: 'CANCELADO', p_return_number: null });
      const entregar = () => beta.rpc('set_order_status', { p_order: pedido, p_to: 'ENTREGADO', p_return_number: null });
      const [rCancelar, rEntregar] =
        ronda % 2 === 0
          ? await Promise.all([cancelar(), entregar()])
          : await Promise.all([entregar(), cancelar()]).then(([e, c]) => [c, e] as const);

      const ganadores = [rCancelar, rEntregar].filter((r) => !r.error);
      expect(ganadores, 'exactamente una de las dos transiciones debía ganar').toHaveLength(1);
      const perdedor = rCancelar.error ? rCancelar : rEntregar;
      expect(perdedor.error?.message ?? '').toMatch(/no puede pasar a/);

      const { data: fila } = await db.from('orders').select('status').eq('id', pedido).single();
      const esperado = rCancelar.error ? 'ENTREGADO' : 'CANCELADO';
      expect(fila!.status).toBe(esperado);

      const { data: eventos } = await db
        .from('order_events')
        .select('event')
        .eq('order_id', pedido)
        .in('event', ['order.delivered', 'order.cancelled']);
      expect((eventos ?? []).map((e) => e.event), 'un solo evento de estado, y el del ganador').toEqual([
        esperado === 'ENTREGADO' ? 'order.delivered' : 'order.cancelled',
      ]);
    });
  }
});
