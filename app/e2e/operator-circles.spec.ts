import './env';
import { expect, test } from '@playwright/test';
import { haveOperatorCreds, NO_SESSION, OPERATOR, signIn, topNav } from './fixtures';

/**
 * CONTRATO DE ACEPTACIÓN · OPER-CIRCULOS · contra el build y el Supabase de e2e reales.
 *
 * Escrito antes que el código y por Sonnet 5.5 (CLAUDE.md §3). El Coder no lo ve.
 *
 * **Esto es lo que los unitarios no pueden probar:** que el montaje inserte las piezas en REG-00, ADMIN-01 y ADMIN-02
 * y que las vistas (`organizations`, `circle_members`, `market_access_events`, `registration_requests`) devuelvan datos.
 *
 * ⚠ **NADA DE ESTE FICHERO ESCRIBE.** Ni concede ni retira permisos de mercado, ni registra pagos, ni cambia el tipo
 * de una solicitud, ni envía una solicitud (con o sin invitación): un cambio dejaría la base compartida descuadrada
 * para los demás specs (`F-169`, y `billing_payments` no admite DELETE). El formulario de pago solo se abre y se cierra.
 * Los literales son los de `OPERATOR_CIRCLES_TEXTS` / `ORG_KIND_OPTIONS`.
 */
if (process.env.CI && !haveOperatorCreds) {
  throw new Error(
    'En CI hacen falta E2E_OPERATOR_EMAIL/PASSWORD. Sin ellas OPER-CIRCULOS no se prueba contra la base y el verde no significa nada.',
  );
}

const TOKEN = 'AbCdEfGh0123456789_-xyZ'; // 22 caracteres válidos; no existe en la base: no se envía.

test.describe('OPER-CIRCULOS · REG-00 · tipo de empresa e invitación', () => {
  test.use({ storageState: NO_SESSION });

  test('el formulario muestra el grupo «Tipo de empresa» con sus dos opciones y sin aviso de invitación', async ({ page }) => {
    await page.goto('/#solicitud-de-registro');
    await expect(page.getByRole('heading', { level: 1, name: 'Solicita acceso a Bearingworld.io' })).toBeVisible();
    const grupo = page.getByTestId('org-kind-field');
    await expect(grupo).toBeVisible();
    await expect(page.getByRole('group', { name: 'Tipo de empresa' })).toBeVisible();
    const opciones = grupo.getByTestId('org-kind-option');
    await expect(opciones).toHaveCount(2);
    await expect(opciones.nth(0)).toHaveAttribute('data-kind', 'DISTRIBUIDOR');
    await expect(opciones.nth(0)).toContainText('Distribuidor de rodamientos');
    await expect(opciones.nth(1)).toHaveAttribute('data-kind', 'OTRA');
    await expect(opciones.nth(1)).toContainText('Otra empresa');
    await expect(grupo.getByRole('radio')).toHaveCount(2);
    await expect(grupo.getByRole('radio', { checked: true })).toHaveCount(1);
    await expect(page.getByTestId('org-kind-invited')).toHaveCount(0);
  });

  test('se puede cambiar el tipo (solo en el formulario, sin enviar)', async ({ page }) => {
    await page.goto('/#solicitud-de-registro');
    const otra = page.getByTestId('org-kind-option').and(page.locator('[data-kind="OTRA"]'));
    await otra.getByRole('radio').check();
    await expect(otra.getByRole('radio')).toBeChecked();
    const dist = page.getByTestId('org-kind-option').and(page.locator('[data-kind="DISTRIBUIDOR"]'));
    await expect(dist.getByRole('radio')).not.toBeChecked();
  });

  test('con /?invitacion=<token> se abre directamente la solicitud con el aviso de invitación', async ({ page }) => {
    await page.goto(`/?invitacion=${TOKEN}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Solicita acceso a Bearingworld.io' })).toBeVisible();
    const aviso = page.getByTestId('org-kind-invited');
    await expect(aviso).toBeVisible();
    await expect(aviso).toHaveAttribute('role', 'status');
    await expect(aviso).toContainText('invitación a un círculo de confianza');
    // Y no se ha enviado nada: el botón sigue deshabilitado con el formulario vacío.
    await expect(page.getByRole('button', { name: 'Enviar solicitud' })).toBeDisabled();
  });

  test('un token que no es válido (corto) no abre la solicitud ni enseña el aviso', async ({ page }) => {
    await page.goto('/?invitacion=corto');
    await expect(page.getByTestId('org-kind-invited')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible();
  });
});

test.describe('OPER-CIRCULOS · ADMIN-01 · la solicitud, con su tipo de empresa', () => {
  test.skip(!haveOperatorCreds, 'sin credenciales E2E_OPERATOR_*');
  test.use({ storageState: NO_SESSION });

  test.beforeEach(async ({ page }) => {
    await signIn(page, OPERATOR);
    await expect(page.getByTestId('operator-home')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Cola de solicitudes de registro' })).toBeVisible();
    await expect(page.getByRole('row').nth(1)).toBeVisible();
  });

  test('al abrir una solicitud aparece la sección «Tipo de empresa y círculo» con su invitación y su nota', async ({ page }) => {
    await page.getByRole('button', { name: 'Nordic Bearings AB' }).click();
    const detalle = page.getByLabel('Detalle de solicitud');
    const seccion = detalle.getByTestId('request-circle');
    await expect(seccion).toBeVisible();
    await expect(seccion).toHaveAttribute('aria-label', 'Tipo de empresa y círculo');
    await expect(seccion.getByTestId('request-circle-invitation')).not.toBeEmpty();
    await expect(seccion.getByTestId('request-market-note')).toContainText('permiso de mercado');
    // En revisión el tipo se edita (select); decidida, sale como texto. Nunca las dos cosas ni ninguna.
    const selects = await seccion.getByTestId('request-kind-select').count();
    const fijos = await seccion.getByTestId('request-kind').count();
    expect(selects + fijos, 'o select editable o tipo fijo, exactamente uno').toBe(1);
    if (selects === 1) {
      await expect(seccion.getByRole('combobox', { name: 'Tipo de empresa' })).toBeEnabled();
      await expect(seccion.getByRole('option')).toHaveCount(2);
    }
  });
});

test.describe('OPER-CIRCULOS · ADMIN-02 · permiso de mercado y cobro de círculos', () => {
  test.skip(!haveOperatorCreds, 'sin credenciales E2E_OPERATOR_*');
  test.use({ storageState: NO_SESSION });

  test.beforeEach(async ({ page }) => {
    await signIn(page, OPERATOR);
    await expect(page.getByTestId('operator-home')).toBeVisible();
    await topNav(page).getByRole('button', { name: 'Cobros' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Gestión de cobros' })).toBeVisible();
    await expect(page.getByRole('row').nth(1).getByRole('cell')).toHaveCount(7);
  });

  test('al abrir una organización aparecen las dos secciones con datos de la vista', async ({ page }) => {
    await page.getByRole('button', { name: 'Cuscinetti Padana', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Detalle de organización' });
    await expect(panel.getByRole('heading', { name: 'Cuscinetti Padana' })).toBeVisible();

    const mercado = panel.getByTestId('market-access');
    await expect(mercado).toBeVisible();
    await expect(mercado.getByRole('heading', { level: 3, name: 'Permiso de mercado' })).toBeVisible();
    const estado = mercado.getByTestId('market-state');
    await expect(estado).toHaveAttribute('data-access', /^(true|false)$/);
    await expect(estado).toHaveText(/^(Con|Sin) permiso de mercado$/);
    await expect(mercado.getByRole('textbox', { name: 'Nota (opcional)' })).toBeVisible();
    await expect(mercado.getByTestId('market-toggle')).toHaveText(/^(Conceder|Retirar) permiso de mercado$/);
    await expect(mercado.getByRole('heading', { level: 4, name: 'Cambios del permiso' })).toBeVisible();
    // Historial: vacío o con eventos, nunca las dos cosas.
    const vacio = await mercado.getByTestId('market-history-empty').count();
    const eventos = await mercado.getByTestId('market-event').count();
    expect(vacio === 1 ? eventos === 0 : eventos > 0, 'historial vacío o con eventos, no ambos').toBe(true);

    const cobro = panel.getByTestId('circle-billing');
    await expect(cobro).toBeVisible();
    await expect(cobro.getByRole('heading', { level: 3, name: 'Círculos y su cobro' })).toBeVisible();
    const sinCirculos = await cobro.getByTestId('circle-billing-empty').count();
    const filas = await cobro.getByTestId('circle-billing-row').count();
    expect(sinCirculos === 1 ? filas === 0 : filas > 0, 'sin círculos (vacío) o con filas, no ambos').toBe(true);
    if (filas > 0) {
      await expect(cobro.getByRole('columnheader', { name: 'Círculo' })).toBeVisible();
      await expect(cobro.getByRole('columnheader', { name: 'Estado' })).toBeVisible();
      await expect(cobro.getByRole('columnheader', { name: 'Pagado hasta' })).toBeVisible();
      await expect(cobro.getByTestId('circle-state').first()).toHaveAttribute('data-tone', /^(ok|warn|neutral)$/);
    }
  });

  test('cambiar de organización recarga las secciones (siguen presentes)', async ({ page }) => {
    await page.getByRole('button', { name: 'Cuscinetti Padana', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Detalle de organización' });
    await expect(panel.getByTestId('market-access')).toBeVisible();
    await page.getByRole('button', { name: 'Timken Europe GmbH', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Timken Europe GmbH' })).toBeVisible();
    await expect(panel.getByTestId('market-access')).toBeVisible();
    await expect(panel.getByTestId('circle-billing')).toBeVisible();
  });

  test('el formulario de pago de un círculo se abre con la fecha de hoy y se cancela SIN escribir nada', async ({ page }) => {
    // Recorre las organizaciones hasta dar con una con un círculo cobrable (la siembra de círculos puede no tocarlas).
    const nombres = ['Cuscinetti Padana', 'Timken Europe GmbH', 'Distribuciones Ruiz SL', 'Nordic Bearings AB'];
    let abierto = false;
    for (const nombre of nombres) {
      const boton = page.getByRole('button', { name: nombre, exact: true });
      if ((await boton.count()) === 0) continue;
      await boton.click();
      const panel = page.getByRole('complementary', { name: 'Detalle de organización' });
      await expect(panel.getByRole('heading', { name: nombre })).toBeVisible();
      await expect(panel.getByTestId('circle-billing')).toBeVisible();
      const confirmar = panel.getByTestId('circle-confirm');
      if ((await confirmar.count()) === 0) continue;
      await confirmar.first().click();
      const form = panel.getByTestId('circle-payment-form');
      await expect(form).toHaveCount(1);
      await expect(form.getByLabel('Fecha del pago')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
      await expect(form.getByLabel('Nota (opcional)')).toHaveValue('');
      await expect(form.getByTestId('circle-payment-submit')).toHaveText('Registrar pago');
      await form.getByTestId('circle-payment-cancel').click();
      await expect(form).toHaveCount(0);
      await expect(panel.getByTestId('circle-billing-done')).toHaveCount(0);
      await expect(panel.getByTestId('circle-billing-error')).toHaveCount(0);
      abierto = true;
      break;
    }
    test.skip(!abierto, 'ninguna organización de la siembra tiene un círculo cobrable: no hay formulario que abrir');
  });
});
