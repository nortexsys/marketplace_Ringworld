import "./env";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  ALPHA,
  BETA,
  canResetFixture,
  haveCreds,
  NO_SESSION,
  signIn,
  topNav,
} from "./fixtures";
import { resetDemo } from "../scripts/demo-reset.mjs";

/**
 * CONTRATO DE ACEPTACIÓN · PED-03 · Los cambios del pedido llegan sin recargar (`add-purchase-orders`
 * orders-screen#7) contra `bearingworld-e2e`, nunca contra producción. Escrito por Claude Sonnet 5.5 (CLAUDE.md §3).
 * Hermano de `pedidos.spec.ts` y `pedidos-ficha.spec.ts`, que no se tocan.
 *
 * Dos contextos de navegador, ALPHA (cliente) y BETA (proveedora) del mismo pedido (la oferta sembrada de BETA,
 * 6205-2RS NSK, que ALPHA acepta en Hilos), y NINGUNA de las dos páginas se recarga: cada una lleva una marca en
 * `window` que una recarga borraría.
 *   · Tramo 1 · ficha: las dos están en la ficha; ALPHA pone su Nº de pedido y la ficha de BETA pasa a «Pedido
 *     PO-RT-001» sin tocarla (`onOrdersChanged` en `OrderDetailPage`).
 *   · Tramo 2 · lista: ALPHA vuelve a Pedidos y se queda ahí; BETA pone el Envío número y marca Entregado, y la FILA
 *     de ALPHA pasa de «En curso» a «Entregado» sin navegar ni recargar (`onOrdersChanged` en `OrdersPage`).
 *
 * Una pausa de dos segundos antes de cada cambio deja que el canal Realtime de la otra página termine de
 * suscribirse: `postgres_changes` no repite lo que pasó antes de la suscripción, y no hay una señal visible de que
 * ya esté lista.
 *
 * Datos: ninguno propio. `beforeAll` y `afterAll` reponen la siembra de demo (`resetDemo`); al borrar y reinsertar
 * los elementos del hilo, el pedido cae en cascada.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    "En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.",
  );
}

const OFERTA_SEMBRADA = "12111111-0000-4000-8000-000000000001";
const REFERENCIA = "6205-2RS";
const NUM_PEDIDO = "PO-RT-001";
const NUM_ENVIO = "ALB-RT-001";
const TAB_CLIENTE = "Soy cliente";
const EN_CURSO = "En curso";
const ENTREGADO = "Entregado";
const SIN_RECARGAR = "__sinRecargar";
const ASENTAR_CANAL_MS = 2_000;

const reEscapada = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function admin(): SupabaseClient {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.SUPABASE_SERVICE_KEY ?? "",
    {
      auth: { persistSession: false },
    },
  );
}

async function reponerSiembra() {
  await resetDemo({
    url: process.env.VITE_SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_KEY,
    seed: process.env.VITE_DEMO_KEY_SEED,
    reanchor: false,
  });
}

test.describe("PED-03 · los cambios del pedido llegan a la otra empresa sin recargar", () => {
  test.skip(
    !haveCreds || !canResetFixture,
    "sin credenciales E2E_* o sin clave de servicio para reponer la siembra",
  );
  test.use({ storageState: NO_SESSION });

  test.beforeAll(async () => {
    await reponerSiembra();
  });

  test.afterAll(async () => {
    await reponerSiembra();
  });

  test("purchase-orders#orders-screen-7 · el Nº de pedido llega a la ficha de BETA y Entregado a la lista de ALPHA, sin recargar", async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const ctxAlpha = await browser.newContext();
    const ctxBeta = await browser.newContext();
    const alpha = await ctxAlpha.newPage();
    const beta = await ctxBeta.newPage();

    try {
      const db = admin();

      // 1 · ALPHA acepta la oferta sembrada: el trigger crea el pedido.
      await signIn(alpha, ALPHA);
      await topNav(alpha).getByRole("button", { name: "Hilos" }).click();
      await expect(
        alpha.getByRole("heading", { level: 1, name: "Hilos" }),
      ).toBeVisible();
      await expect(alpha.getByRole("listitem").first()).toBeVisible();
      await alpha
        .getByRole("button", { name: new RegExp(reEscapada(BETA.org)) })
        .click();
      await expect(alpha.getByTestId("thread-body")).toBeVisible();
      await alpha.getByRole("tab", { name: TAB_CLIENTE, exact: true }).click();
      await alpha.getByRole("button", { name: "Aceptar", exact: true }).click();
      await expect(alpha.getByText("ACUERDO ALCANZADO").first()).toBeVisible();
      await expect
        .poll(
          async () => {
            const { data } = await db
              .from("orders")
              .select("status")
              .eq("offer_item_id", OFERTA_SEMBRADA);
            return JSON.stringify(data ?? []);
          },
          {
            timeout: 30_000,
            message: "Aceptar la oferta no creó el pedido en la base",
          },
        )
        .toBe(JSON.stringify([{ status: "EN_CURSO" }]));

      // 2 · Las dos empresas abren la ficha del pedido y se marcan para detectar una recarga.
      await topNav(alpha)
        .getByRole("button", { name: /^Pedidos/ })
        .click();
      await alpha
        .getByTestId("order-row")
        .filter({ hasText: REFERENCIA })
        .click();
      await expect(alpha.getByTestId("order-detail")).toBeVisible();

      await signIn(beta, BETA);
      await topNav(beta)
        .getByRole("button", { name: /^Pedidos/ })
        .click();
      await beta.getByTestId("orders-tab-supplier").click();
      await beta
        .getByTestId("order-row")
        .filter({ hasText: REFERENCIA })
        .click();
      await expect(beta.getByTestId("order-detail")).toBeVisible();
      await expect(beta.getByRole("heading", { level: 1 })).toHaveText(
        "Pedido sin número",
      );

      for (const p of [alpha, beta])
        await p.evaluate(
          (k) => ((window as unknown as Record<string, unknown>)[k] = true),
          SIN_RECARGAR,
        );

      // 3 · Tramo 1 · ALPHA pone su Nº de pedido; la ficha de BETA lo recibe sin tocarla.
      await alpha.waitForTimeout(ASENTAR_CANAL_MS);
      const filaCliente = alpha.getByTestId("order-number-customer");
      await filaCliente.getByRole("textbox").fill(NUM_PEDIDO);
      await filaCliente
        .getByRole("button", { name: "Guardar", exact: true })
        .click();
      await expect(alpha.getByRole("heading", { level: 1 })).toHaveText(
        `Pedido ${NUM_PEDIDO}`,
      );
      await expect(beta.getByRole("heading", { level: 1 })).toHaveText(
        `Pedido ${NUM_PEDIDO}`,
        { timeout: 20_000 },
      );
      await expect(beta.getByTestId("order-number-customer")).toContainText(
        NUM_PEDIDO,
      );

      // 4 · Tramo 2 · ALPHA vuelve a la lista y se queda ahí; BETA pone el Envío y entrega.
      await alpha.getByTestId("order-back").click();
      await expect(alpha.getByTestId("orders-screen")).toBeVisible();
      const filaAlpha = alpha
        .getByTestId("order-row")
        .filter({ hasText: REFERENCIA });
      await expect(filaAlpha.getByTestId("order-status")).toHaveText(EN_CURSO);
      await alpha.waitForTimeout(ASENTAR_CANAL_MS);

      const filaEnvio = beta.getByTestId("order-number-shipment");
      await filaEnvio.getByRole("textbox").fill(NUM_ENVIO);
      await filaEnvio
        .getByRole("button", { name: "Guardar", exact: true })
        .click();
      await expect(beta.getByTestId("order-deliver")).toBeEnabled();
      await beta.getByTestId("order-deliver").click();
      await expect(beta.getByTestId("order-status")).toHaveText(ENTREGADO);

      await expect(filaAlpha.getByTestId("order-status")).toHaveText(
        ENTREGADO,
        { timeout: 20_000 },
      );

      // 5 · Ninguna de las dos se recargó: la marca de `window` sigue puesta.
      for (const p of [alpha, beta]) {
        expect(
          await p.evaluate(
            (k) => (window as unknown as Record<string, unknown>)[k] === true,
            SIN_RECARGAR,
          ),
        ).toBe(true);
      }
    } finally {
      await ctxAlpha.close();
      await ctxBeta.close();
    }
  });
});
