// Primero el entorno: este módulo lee process.env en cuanto se evalúa.
import './env';
import { expect, type Page } from '@playwright/test';

/**
 * Credenciales de las dos cuentas de desarrollo. Entran por entorno; en CI van en
 * secrets. Nunca en el repo (CLAUDE.md §1).
 */
export const ALPHA = {
  email: process.env.E2E_ALPHA_EMAIL ?? '',
  password: process.env.E2E_ALPHA_PASSWORD ?? '',
  org: process.env.E2E_ALPHA_ORG ?? 'Rodamientos Ibéricos',
};

export const BETA = {
  email: process.env.E2E_BETA_EMAIL ?? '',
  password: process.env.E2E_BETA_PASSWORD ?? '',
  org: process.env.E2E_BETA_ORG ?? 'Nordwälz Lager',
};

export const haveCreds = !!(ALPHA.email && ALPHA.password && BETA.email && BETA.password);

/**
 * La tercera empresa (`add-trade-circles` 3.1, 4-dic-2026): ADMIN de «Kullager Gamma AB», que solo existe en
 * bearingworld-e2e. Hace falta para lo que dos cuentas no pueden enseñar: un círculo de tres en el que una sale,
 * la clave rota y las otras dos siguen (T-39). Como el Operador, solo la contraseña es secreto (F-071); correo y
 * empresa van literales en `ci.yml`. Fuera de la siembra de demo: `demo-reset.mjs` no la toca.
 */
export const GAMMA = {
  email: process.env.E2E_GAMMA_EMAIL ?? 'gamma@bearingworld.test',
  password: process.env.E2E_GAMMA_PASSWORD ?? '',
  org: process.env.E2E_GAMMA_ORG ?? 'Kullager Gamma AB',
};

export const haveGammaCreds = !!(GAMMA.email && GAMMA.password);

/**
 * El Operador de Plataforma (`0028`, 11-sep-2026): sin `org`, a propósito -- no
 * pertenece a ninguna organización, y `CLAUDE.md` §10.1 dice que su email NO es
 * secreto (va literal en `ci.yml`, solo la password es secreto de CI).
 *
 * Sin `storageState` propio: el único que tiene uno pre-generado es `ALPHA`
 * (`auth.setup.ts`), y `playwright.config.ts` lo aplica por defecto al proyecto
 * `chromium` entero. Un test de ADMIN-01 hace su propio `signIn(page, OPERATOR)`
 * en vez de sumar un segundo proyecto de setup para una sola pantalla.
 */
export const OPERATOR = {
  email: process.env.E2E_OPERATOR_EMAIL ?? 'operador@bearingworld.test',
  password: process.env.E2E_OPERATOR_PASSWORD ?? '',
};

export const haveOperatorCreds = !!(OPERATOR.email && OPERATOR.password);

/**
 * Lo que `fixture.setup.ts` necesita para reponer la siembra de demo antes de la
 * suite.
 *
 * Vive aquí y no en el propio setup porque **Playwright no deja que un fichero de
 * test importe otro fichero de test**, y los tests que dependen de la siembra
 * repuesta tienen que consultarlo para saltarse con motivo. Es la misma bandera
 * que `haveCreds` y por el mismo susto: un skip mudo hizo que la suite dijera
 * *"3 passed"* sin haber probado nada.
 *
 * ⚠ `SUPABASE_SERVICE_KEY` **no existe en la aplicación ni puede existir**: vive
 * solo en el arranque de la suite y nunca la ve el navegador (`CLAUDE.md` §1 y
 * §4). Hace falta porque reponer exige saltarse RLS —borrar filas ajenas y
 * escribir `members.public_key` de las dos cuentas—, y eso la clave publicable no
 * lo puede hacer, que es precisamente el punto de que sea publicable.
 */
export const canResetFixture = !!(
  process.env.VITE_SUPABASE_URL &&
  process.env.SUPABASE_SERVICE_KEY &&
  process.env.VITE_DEMO_KEY_SEED
);

export const ALPHA_STORAGE = '.playwright/alpha.json';

/** Contexto sin sesión, para los tests que tienen que ver el login. */
export const NO_SESSION = { cookies: [], origins: [] };

/**
 * Los dos `aside` del shell, por rol y nombre exacto. `getByLabel` casa por
 * subcadena y 'VERA' aparece en tres sitios (el panel, el botón de colapsar y el
 * textarea), así que por etiqueta no es unívoco.
 */
export const veraPanel = (page: Page) =>
  page.getByRole('complementary', { name: 'VERA', exact: true });

export const sidebar = (page: Page) =>
  page.getByRole('complementary', { name: 'Menú lateral', exact: true });

export const topNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Navegación principal' });

/**
 * SRCH-01 en dos fases (`amend-srch01-busqueda-en-dos-fases`, 25-oct-2026). Comprando ya no carga nada al
 * entrar: hasta que se busca una referencia solo hay el formulario. `yaDentro`: la página ya tiene la sesión
 * abierta (acaba de pasar por `signIn`); recargar la perdería.
 */
export async function abrirComprando(page: Page, yaDentro = false) {
  if (!yaDentro) await page.goto('/');
  await topNav(page).getByRole('button', { name: 'Comprando' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Búsqueda de referencias' })).toBeVisible();
}

/**
 * Busca `ref` (fase A) y espera a la lista previa. `zona` es el texto de una opción del desplegable Zona;
 * sin ella se queda la de por defecto, el continente de la organización (Europa para ALPHA y BETA).
 * Devuelve la lista para que el test lea las claves.
 */
export async function buscarReferencia(page: Page, ref: string, opts: { zona?: string; contiene?: boolean } = {}) {
  if (opts.zona !== undefined || opts.contiene !== undefined) {
    const filtros = page.getByRole('checkbox', { name: 'Filtros', exact: true });
    if (!(await filtros.isChecked())) await filtros.check();
    if (opts.zona !== undefined) await page.getByRole('combobox', { name: 'Zona', exact: true }).selectOption({ label: opts.zona });
    if (opts.contiene !== undefined) await page.getByRole('checkbox', { name: 'Contiene' }).setChecked(opts.contiene);
  }
  await page.getByRole('searchbox', { name: 'Referencia' }).fill(ref);
  await page.getByRole('button', { name: 'Buscar referencia' }).click();
  // Mientras carga sigue a la vista la lista de la búsqueda anterior: hay que esperar a que acabe
  // (`aria-busy`) y luego a la lista o al aviso de «sin coincidencias». Leer antes falla por carrera.
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(
    page.getByRole('list', { name: 'Referencias encontradas' }).or(page.getByText(/^No hay coincidencias para/)),
  ).toBeVisible();
  return page.getByRole('list', { name: 'Referencias encontradas' });
}

/** Fase C con todas las claves de la lista previa, y espera a la primera fila de la tabla de ofertas. */
export async function verOfertasDeTodas(page: Page) {
  await page.getByRole('button', { name: /^Ver ofertas de todas/ }).click();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('row').nth(1)).toBeVisible();
}

export async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/');
  await page.getByLabel('Correo electrónico').fill(who.email);
  await page.getByLabel('Contraseña').fill(who.password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  // Se vacía la caja en cuanto el formulario la ha leído, y no es cosmético.
  // Cuando un test falla, Playwright adjunta al informe un volcado del DOM con
  // el VALOR de cada campo — y ese informe se sube como artefacto de la CI, en
  // un repositorio público. La contraseña de la cuenta de pruebas estuvo
  // descargable así. `submit()` de `Login.tsx` ya capturó el valor al pulsar,
  // así que vaciar aquí no afecta al login. Ver F-038.
  await page.getByLabel('Contraseña').fill('');
}

/**
 * Reescribe SOLO el `state` del perfil propio (la consulta de `loadProfile`), para
 * ver las pantallas del onboarding con una cuenta que en la base sigue ACTIVE. Se
 * registra ANTES de iniciar sesión. `state` es una función para que un test pueda
 * cambiarlo a mitad (REG-07 pasa a `KEY_ACTIVE` al confirmar).
 *
 * **Con reintento, y sin dejar pasar nunca la respuesta real (F-238).** `route.fetch`
 * falla a veces con *«Response has been disposed»* cuando dos lecturas del perfil se
 * cruzan (`getSession` y `onAuthStateChange`, o una recarga): si el manejador lanza,
 * la petición sigue sin reescribir, llega el perfil ACTIVE de verdad y el test ve el
 * panel en vez de la pantalla. Se reintenta; si aun así no se puede, se aborta.
 */
export async function rewriteProfileState(page: Page, state: () => string): Promise<void> {
  await page.route(/\/rest\/v1\/members\?.*organizations/, async (route) => {
    for (let intento = 1; ; intento++) {
      try {
        const response = await route.fetch();
        const body = JSON.parse(await response.text()) as Record<string, unknown> | Array<Record<string, unknown>>;
        const parche = (fila: Record<string, unknown>) => ({ ...fila, state: state() });
        const headers = { ...response.headers() };
        delete headers['content-length'];
        delete headers['content-encoding'];
        await route.fulfill({
          status: response.status(),
          headers,
          json: Array.isArray(body) ? body.map(parche) : parche(body),
        });
        return;
      } catch {
        if (intento >= 3) {
          await route.abort().catch(() => undefined);
          return;
        }
      }
    }
  });
}
