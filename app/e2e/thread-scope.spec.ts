import './env';
import { expect, test, type Page } from '@playwright/test';
import { ALPHA_STORAGE, haveCreds, topNav } from './fixtures';

/**
 * CONTRATO DE ACEPTACIÓN · MSG-AMBITO · el ámbito de los hilos, contra `bearingworld-e2e`. Escrito por
 * Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo ve.
 *
 * LIMITACIÓN CONOCIDA: en la base de e2e no se llega a un círculo ACTIVO por la UI (la suscripción la
 * confirma el Operador, sin pantalla), así que no hay hilos de círculo ni «Solo lectura». Lo que sí se
 * puede comprobar, y es lo que mide esto, es lo heredado (ADR-004 I-C6): todo hilo de mercado entre dos
 * empresas sin círculo compartido sigue igual que antes de los círculos, con su etiqueta «Mercado», sin
 * selector de ámbito y con el campo de escribir. Los componentes con círculos los cubre el contrato de
 * unidad (`ThreadScope.test.tsx`). El filtro `scope-filter` solo sale si la cuenta está en un círculo que
 * ya no se está formando (el montaje lo pinta con más de dos opciones): no se asierta ni su presencia ni
 * su ausencia.
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio de texto en
 * `THREAD_SCOPE_TEXTS` debe romper este contrato.
 */
if (process.env.CI && !haveCreds) {
  throw new Error('En CI hacen falta E2E_ALPHA_* y E2E_BETA_*. Sin ellas este contrato no prueba nada.');
}

const MERCADO = 'Mercado';
const SOLO_LECTURA = 'Solo lectura';

async function irAHilos(page: Page) {
  await page.goto('/');
  await topNav(page).getByRole('button', { name: 'Hilos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hilos' })).toBeVisible();
  await expect(page.getByRole('listitem').first()).toBeVisible();
}

test.describe('MSG-AMBITO · el ámbito de los hilos heredados', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.use({ storageState: ALPHA_STORAGE });

  test('cada fila de la lista lleva la etiqueta «Mercado» y ninguna la marca «Solo lectura»', async ({ page }) => {
    await irAHilos(page);
    const filas = page.getByRole('listitem');
    const n = await filas.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const fila = filas.nth(i);
      const etiqueta = fila.getByTestId('thread-scope');
      await expect(etiqueta).toHaveCount(1);
      await expect(etiqueta).toHaveAttribute('data-scope', 'mercado');
      await expect(etiqueta).toHaveText(MERCADO);
      await expect(fila.getByTestId('thread-readonly-mark')).toHaveCount(0);
    }
    await expect(page.getByText(SOLO_LECTURA, { exact: true })).toHaveCount(0);
  });

  test('la etiqueta va dentro del botón de la fila, que sigue abriendo el hilo', async ({ page }) => {
    await irAHilos(page);
    const boton = page.getByRole('button', { name: /Nordwälz Lager/ }).first();
    await expect(boton.getByTestId('thread-scope')).toHaveText(MERCADO);
    await boton.click();
    await expect(page.getByTestId('thread-body')).toBeVisible();
  });

  test('un hilo de mercado sin círculo compartido no muestra el selector de ámbito y sí el campo de escribir', async ({ page }) => {
    await irAHilos(page);
    await page.getByRole('button', { name: /Nordwälz Lager/ }).first().click();
    await expect(page.getByTestId('thread-body')).toBeVisible();
    // El campo de escribir es lo que ancla que el hilo ya cargó: no se mira la ausencia antes de que cargue.
    await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible();
    await expect(page.getByTestId('thread-scope-bar')).toHaveCount(0);
    await expect(page.getByTestId('scope-option')).toHaveCount(0);
    await expect(page.getByTestId('thread-readonly-notice')).toHaveCount(0);
  });

  test('el ámbito no rompe lo heredado: las pestañas del hilo siguen siendo tres', async ({ page }) => {
    await irAHilos(page);
    await page.getByRole('button', { name: /Nordwälz Lager/ }).first().click();
    await expect(page.getByTestId('thread-body')).toBeVisible();
    const pestanas = page.getByRole('tab');
    await expect(pestanas).toHaveCount(3);
    await expect(pestanas.nth(0)).toHaveText('Mensajes');
  });
});
