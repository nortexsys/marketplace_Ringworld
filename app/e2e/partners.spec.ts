import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { ALPHA, BETA, canResetFixture, GAMMA, haveCreds, haveGammaCreds, NO_SESSION, signIn, topNav } from './fixtures';

/**
 * CONTRATO DE ACEPTACIÓN · SOC-01 · Socios, de punta a punta contra `bearingworld-e2e` (ref
 * `ogdhyzgjjbbikjbkhxmu`). Escrito por Claude Sonnet 5.5 antes de la corrida del arnés; el Coder no lo ve.
 *
 * LO QUE ES ALCANZABLE POR LA UI (medido contra la base e2e y las migraciones 0084-0090):
 *   · Crear un círculo proponiendo a otras empresas, aceptar y rechazar la formación, ver «Tus círculos»
 *     con sus empresas, invitar a un tercero (enlace de alta + mailto; desde la 0096 solo desde un círculo ACTIVO, así que aquí se
 *     comprueba que desde uno que se forma no se ofrece) y salir de un círculo.
 *   · Un círculo NO pasa de FORMANDOSE por la UI: se activa cuando dos empresas ACTIVA tienen la suscripción
 *     del círculo al día (`app.circle_recompute_status`), y esa suscripción solo la confirma el Operador con
 *     `confirm_circle_payment`, sin pantalla en la app. Sin círculo ACTIVO no hay `propose_admission` ni
 *     `propose_expulsion`, así que NO se puede abrir una votación por la UI: «Votaciones abiertas», votar,
 *     proponer una empresa, proponer expulsión, la suscripción «al día» y la entrega de clave por voto NO se
 *     prueban aquí (los cubre el contrato de unidad y el banco SQL 15_circulos.sql).
 *
 * REPETIBLE: cada corrida crea su propio círculo con un nombre único (sufijo de tiempo) y lo disuelve al
 * final (la última empresa ACTIVA que sale lo disuelve). Una corrida que se corta antes (CI cancelada) deja
 * su círculo a medio formar con ALPHA dentro, e INV-08 y la búsqueda por círculo lo ven (F-306): por eso, con
 * service key, `beforeAll` borra al empezar todo círculo con el prefijo de este contrato.
 *
 * Los literales de la pantalla están copiados a mano a propósito: Playwright no importa el código de `src/`,
 * y un cambio de texto en `PARTNERS_TEXTS` debe romper este contrato.
 */
if (process.env.CI && !haveCreds) {
  throw new Error('En CI hacen falta E2E_ALPHA_* y E2E_BETA_*. Sin ellas este contrato no prueba nada.');
}

const PREFIJO = 'E2E Círculo ';
const NOMBRE = `${PREFIJO}${Date.now()}`;

/**
 * Tablas con `circle_id` que cuelgan de `circles`, en orden de borrado (hijas antes que padres). Sacadas de
 * `pg_constraint` en e2e el 14-dic-2026; `registration_requests` no está porque solo la toca el alta por invitación,
 * que este contrato no completa. Si una corrida futura deja filas en otra tabla, el borrado de `circles` falla y lo
 * dice: mejor eso que un borrado a ciegas.
 */
const HIJAS_DE_CIRCULO = [
  'threads',
  'orders',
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

/**
 * F-306 · Borra los círculos de corridas anteriores de este contrato que no llegaron a disolverse (una CI cancelada
 * entre la creación y la salida) y todo lo que cuelga de ellos. Los DISUELTOS se dejan: ya no los ve nadie. Sigue
 * aunque un paso falle y avisa al final.
 */
async function barrerRestos() {
  const db: SupabaseClient = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
  const { data, error } = await db.from('circles').select('id').like('name', `${PREFIJO}%`).neq('status', 'DISUELTO');
  if (error) throw new Error(`No se pudieron listar los restos de Socios: ${error.message}`);
  const fallos: string[] = [];
  for (const { id } of (data ?? []) as { id: string }[]) {
    for (const tabla of HIJAS_DE_CIRCULO) {
      const r = await db.from(tabla).delete().eq('circle_id', id);
      if (r.error) fallos.push(`${tabla} ${id}: ${r.error.message}`);
    }
    const r = await db.from('circles').delete().eq('id', id);
    if (r.error) fallos.push(`circles ${id}: ${r.error.message}`);
  }
  if (fallos.length > 0) throw new Error(`Limpieza incompleta de los restos de Socios: ${fallos.join(' · ')}`);
}
const EDITOR = {
  email: process.env.E2E_EDITOR_EMAIL ?? '',
  password: process.env.E2E_EDITOR_PASSWORD ?? '',
};

// La corrida es una cadena: cada test usa lo que dejó el anterior.
test.describe.configure({ mode: 'serial' });

let gammaPropuesta = false;

async function entrarEnSocios(browser: Browser, who: { email: string; password: string }) {
  const ctx = await browser.newContext({ storageState: NO_SESSION });
  const page = await ctx.newPage();
  await signIn(page, who);
  await topNav(page).getByRole('button', { name: 'Socios' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Socios', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Tus círculos', exact: true })).toBeVisible();
  return { ctx, page };
}

const tarjeta = (page: Page): Locator =>
  page.getByTestId('partners-circle').filter({ has: page.getByRole('heading', { level: 3, name: NOMBRE, exact: true }) });

const filaDe = (card: Locator, org: string): Locator => card.getByTestId('partners-member-row').filter({ hasText: org });

test.describe('Socios · formación, aceptación, invitación y salida de un círculo', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.use({ storageState: NO_SESSION });

  test.beforeAll(async () => {
    if (canResetFixture) await barrerRestos();
  });

  test('un ADMIN entra en Socios desde la navegación y ve el título, la barra y las secciones', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, ALPHA);
    try {
      await expect(page.getByRole('button', { name: 'Crear círculo', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Invitar a una empresa', exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Tus círculos', exact: true })).toBeVisible();
      await expect(page.getByText('Bearingworld.io').first()).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test('ALPHA crea un círculo proponiendo a BETA (y a GAMMA si la ve) y lo ve formándose con sus empresas', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, ALPHA);
    try {
      await page.getByRole('button', { name: 'Crear círculo', exact: true }).click();
      const dialogo = page.getByRole('dialog', { name: 'Crear círculo', exact: true });
      await expect(dialogo).toBeVisible();
      await expect(dialogo.getByRole('button', { name: 'Crear y proponer', exact: true })).toBeDisabled();

      await dialogo.getByLabel('Nombre del círculo').fill(NOMBRE);
      await expect(dialogo.getByRole('button', { name: 'Crear y proponer', exact: true })).toBeDisabled();
      await dialogo.getByLabel(BETA.org, { exact: true }).check();
      if (haveGammaCreds) {
        const gamma = dialogo.getByLabel(GAMMA.org, { exact: true });
        if ((await gamma.count()) > 0) {
          await gamma.check();
          gammaPropuesta = true;
        }
      }
      await expect(dialogo.getByRole('button', { name: 'Crear y proponer', exact: true })).toBeEnabled();
      await dialogo.getByRole('button', { name: 'Crear y proponer', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      const card = tarjeta(page);
      await expect(card).toBeVisible();
      await expect(card.getByText('Formándose', { exact: true })).toBeVisible();
      await expect(card).toContainText(`Propuesto por ${ALPHA.org}`);
      await expect(card.getByRole('button', { name: 'Salir del círculo', exact: true })).toBeVisible();
      // En formación no se propone: eso es de un círculo ACTIVO.
      await expect(card.getByRole('button', { name: 'Proponer una empresa' })).toHaveCount(0);

      const mia = filaDe(card, ALPHA.org);
      await expect(mia).toContainText('(tu empresa)');
      await expect(mia).toContainText('Activa');
      await expect(mia).toContainText('Suspendida · pago pendiente');
      const beta = filaDe(card, BETA.org);
      await expect(beta).toContainText('Propuesta');
      await expect(beta).not.toContainText('(tu empresa)');
      await expect(card.getByRole('columnheader')).toHaveCount(6);
      if (gammaPropuesta) await expect(filaDe(card, GAMMA.org)).toContainText('Propuesta');
    } finally {
      await ctx.close();
    }
  });

  test('un EDITOR de la empresa propuesta ve el círculo y lo pendiente, pero ningún botón de acción', async ({ browser }) => {
    test.skip(!EDITOR.email || !EDITOR.password, 'sin E2E_EDITOR_* no hay cuenta de EDITOR');
    const { ctx, page } = await entrarEnSocios(browser, EDITOR);
    try {
      const card = tarjeta(page);
      await expect(card).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: 'Pendiente de ti', exact: true })).toBeVisible();
      await expect(page.getByTestId('partners-formation').filter({ hasText: NOMBRE })).toBeVisible();
      for (const nombre of [
        'Crear círculo',
        'Invitar a una empresa',
        'Aceptar',
        'Rechazar',
        'Salir del círculo',
        'Proponer una empresa',
        'Proponer expulsión',
        'Votar sí',
        'Votar no',
      ]) {
        await expect(page.getByRole('button', { name: nombre, exact: true })).toHaveCount(0);
      }
      await expect(card.getByRole('columnheader')).toHaveCount(5);
    } finally {
      await ctx.close();
    }
  });

  test('BETA ve la formación en «Pendiente de ti» y la acepta: pasa a Activa en «Tus círculos» de ambas', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, BETA);
    try {
      await expect(page.getByRole('heading', { level: 2, name: 'Pendiente de ti', exact: true })).toBeVisible();
      const formacion = page.getByTestId('partners-formation').filter({ hasText: NOMBRE });
      await expect(formacion).toBeVisible();
      await expect(formacion).toContainText(`${ALPHA.org} propone formar el círculo «${NOMBRE}» con ${BETA.org}`);
      await expect(tarjeta(page)).toBeVisible();

      await formacion.getByRole('button', { name: 'Aceptar', exact: true }).click();
      await expect(page.getByTestId('partners-formation').filter({ hasText: NOMBRE })).toHaveCount(0);

      const card = tarjeta(page);
      await expect(card).toBeVisible();
      const mia = filaDe(card, BETA.org);
      await expect(mia).toContainText('(tu empresa)');
      await expect(mia).toContainText('Activa');
      // Sin suscripción del círculo pagada, el círculo sigue formándose y no hay insignia de suscripción.
      await expect(card.getByText('Formándose', { exact: true })).toBeVisible();
      await expect(card.getByText(/Tu suscripción/)).toHaveCount(0);
      await expect(filaDe(card, ALPHA.org)).toContainText('Activa');
      await expect(card.getByRole('button', { name: 'Salir del círculo', exact: true })).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  // 0096 · F-301 (PO, 9-dic-2026, «Solo invitar con el círculo activo»): desde un círculo que se forma ya no se invita,
  // y este no sale de FORMANDOSE por la UI (cabecera). Cambio a mano de Claude Code (Opus 5.5) sobre el contrato de
  // SOC-01: el enlace de alta y el correo los cubren `PartnersDialogs.test.tsx` y el banco `15b`.
  test('ALPHA ve a BETA como Activa en su círculo, y desde él, que se está formando, no se le ofrece invitar', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, ALPHA);
    try {
      const card = tarjeta(page);
      await expect(filaDe(card, BETA.org)).toContainText('Activa');
      await expect(card.getByText('Formándose', { exact: true })).toBeVisible();

      const invitar = page.getByRole('button', { name: 'Invitar a una empresa', exact: true });
      await expect(invitar).toBeVisible();
      if (await invitar.isEnabled()) {
        // ALPHA está en otro círculo activo: se puede invitar, pero no desde este.
        await invitar.click();
        const dialogo = page.getByRole('dialog', { name: 'Invitar a una empresa', exact: true });
        await expect(dialogo).toBeVisible();
        await expect(dialogo.getByLabel('Círculo', { exact: true }).locator('option', { hasText: NOMBRE })).toHaveCount(0);
        await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    } finally {
      await ctx.close();
    }
  });

  test('GAMMA rechaza la formación y el círculo desaparece de su pantalla', async ({ browser }) => {
    test.skip(!haveGammaCreds || !gammaPropuesta, 'sin GAMMA, o ALPHA no la veía como candidata');
    const { ctx, page } = await entrarEnSocios(browser, GAMMA);
    try {
      const formacion = page.getByTestId('partners-formation').filter({ hasText: NOMBRE });
      await expect(formacion).toBeVisible();
      await formacion.getByRole('button', { name: 'Rechazar', exact: true }).click();
      await expect(page.getByTestId('partners-formation').filter({ hasText: NOMBRE })).toHaveCount(0);
      await expect(tarjeta(page)).toHaveCount(0);
    } finally {
      await ctx.close();
    }

    // El rechazo lo leen los ADMIN de las empresas ACTIVA del círculo: ALPHA, que lo creó.
    const alpha = await entrarEnSocios(browser, ALPHA);
    try {
      await expect(alpha.page.getByRole('heading', { level: 2, name: 'Avisos de tus círculos', exact: true })).toBeVisible();
      const aviso = alpha.page.getByTestId('partners-circle-notice').filter({ hasText: `ha rechazado entrar en «${NOMBRE}».` });
      await expect(aviso.first()).toBeVisible();
      await expect(aviso.first()).not.toHaveAttribute('role', 'status');
      await expect(aviso.first().getByRole('button')).toHaveCount(0);
    } finally {
      await alpha.ctx.close();
    }
  });

  test('BETA sale del círculo por el diálogo y deja de verlo', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, BETA);
    try {
      const card = tarjeta(page);
      await card.getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      const dialogo = page.getByRole('dialog', { name: `Salir de «${NOMBRE}»`, exact: true });
      await expect(dialogo).toBeVisible();
      await dialogo.getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(tarjeta(page)).toHaveCount(0);
    } finally {
      await ctx.close();
    }
  });

  test('ALPHA ya no ve a BETA entre las empresas del círculo, y al salir ella el círculo queda Disuelto', async ({ browser }) => {
    const { ctx, page } = await entrarEnSocios(browser, ALPHA);
    try {
      let card = tarjeta(page);
      await expect(card).toBeVisible();
      await expect(filaDe(card, ALPHA.org)).toBeVisible();
      await expect(filaDe(card, BETA.org)).toHaveCount(0);

      await card.getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      const dialogo = page.getByRole('dialog', { name: `Salir de «${NOMBRE}»`, exact: true });
      await expect(dialogo).toBeVisible();
      await dialogo.getByRole('button', { name: 'Salir del círculo', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      card = tarjeta(page);
      await expect(card.getByText('Disuelto', { exact: true })).toBeVisible();
      await expect(card).toContainText('Disuelto el');
      await expect(card.getByTestId('partners-member-row')).toHaveCount(0);
      await expect(card.getByRole('button')).toHaveCount(0);
      await expect(card.getByText('Activo', { exact: true })).toHaveCount(0);

      // El aviso de disolución lo lee también la que sale y la provoca.
      await expect(page.getByRole('heading', { level: 2, name: 'Avisos de tus círculos', exact: true })).toBeVisible();
      await expect(page.getByTestId('partners-circle-notice').filter({ hasText: `«${NOMBRE}» se ha disuelto.` }).first()).toBeVisible();
    } finally {
      await ctx.close();
    }
  });
});
