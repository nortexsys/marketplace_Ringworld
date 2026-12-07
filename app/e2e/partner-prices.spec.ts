import './env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { ALPHA_STORAGE, canResetFixture, haveCreds, topNav } from './fixtures';
import { ALPHA_ORG, NORDWALZ_ORG } from '../../supabase/seed/demo-content.mjs';

/**
 * CONTRATO DE ACEPTACIÓN · INV-08 · Precios para socios (`add-trade-circles` 4.3), de punta a punta contra
 * `bearingworld-e2e`. Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo
 * ve. Cubre `circle-pricing/circle-price-entry` («la pantalla abre con el resumen y sin filas», «precio en la ficha
 * de la línea») y `trade-circles/circle-inventory-scope` (la entrada solo existe con un círculo activo).
 *
 * Qué recorre:
 *   · sin círculo activo, Inventario NO ofrece «Precios para socios»;
 *   · con un círculo ACTIVO entre ALPHA y BETA (creado con la service key, `key_version` 0 y rotación pendiente
 *     como lo deja la primera activación), el botón aparece; la pantalla abre con el resumen y la tabla VACÍA;
 *     al abrirla el montaje sincroniza el llavero y rota la clave (`syncCircleKeys`), así que se puede escribir;
 *   · buscar una referencia publicada de ALPHA enseña la fila con «Sin precio»; Editar → escribir 4,85 → Guardar
 *     deja la celda en `data-state="price"` con «4,85 EUR»; el resumen cuenta 1 con precio;
 *   · el precio vive cifrado en `circle_prices` (nunca el importe en claro) y sobrevive a salir y volver a entrar.
 *
 * Datos: el círculo es único por corrida y TODO lo que cuelga de él (precios, claves, envíos de clave, miembros)
 * se borra en `afterAll` con la service key, haya fallado algo o no. La referencia usada es una línea publicada de
 * la siembra de demo; solo se lee, nunca se escribe en ella (los precios van en `circle_prices`).
 *
 * Los literales están copiados a mano a propósito: Playwright no importa `src/`, y un cambio en
 * `PARTNER_PRICES_TEXTS` debe romper este contrato.
 */
if (process.env.CI && (!haveCreds || !canResetFixture)) {
  throw new Error(
    'En CI hacen falta E2E_ALPHA_*, E2E_BETA_* y SUPABASE_SERVICE_KEY. Sin ellas este contrato no prueba nada.',
  );
}

const PREFIJO = 'ZZ e2e tarifa ';
const CIRCULO = `${PREFIJO}${Date.now()}`;
const COLUMNA = `Círculo ${CIRCULO}`;
const REFERENCIA = '6004-2RS';
const MARCA = 'SKF';

function admin(): SupabaseClient {
  return createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false },
  });
}

let circleId = '';

/** Borra un círculo y todo lo que cuelga de él; sigue aunque un paso falle y avisa al final. */
async function borrarCirculo(db: SupabaseClient, id: string) {
  const fallos: string[] = [];
  const paso = async (nombre: string, p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) fallos.push(`${nombre}: ${error.message}`);
  };
  await paso('threads', db.from('threads').delete().eq('circle_id', id));
  await paso('circle_events', db.from('circle_events').delete().eq('circle_id', id));
  await paso('circle_prices', db.from('circle_prices').delete().eq('circle_id', id));
  await paso('circle_key_wraps', db.from('circle_key_wraps').delete().eq('circle_id', id));
  await paso('circle_keys', db.from('circle_keys').delete().eq('circle_id', id));
  await paso('circle_formation_acceptances', db.from('circle_formation_acceptances').delete().eq('circle_id', id));
  await paso('circle_members', db.from('circle_members').delete().eq('circle_id', id));
  await paso('circles', db.from('circles').delete().eq('id', id));
  if (fallos.length > 0) throw new Error(`Limpieza incompleta del círculo ${id}: ${fallos.join(' · ')}`);
}

/** Restos de una corrida anterior que se cayó antes de su `afterAll`. */
async function barrerRestos(db: SupabaseClient) {
  const { data } = await db.from('circles').select('id').like('name', `${PREFIJO}%`);
  for (const c of (data ?? []) as { id: string }[]) await borrarCirculo(db, c.id);
}

/** Cuántos círculos ACTIVOS tiene ALPHA ahora mismo (si es 0, «sin círculo activo» se puede probar). */
async function circulosActivosDeAlpha(db: SupabaseClient): Promise<number> {
  const { data: miembros } = await db
    .from('circle_members')
    .select('circle_id')
    .eq('org_id', ALPHA_ORG)
    .eq('status', 'ACTIVA');
  const ids = ((miembros ?? []) as { circle_id: string }[]).map((m) => m.circle_id);
  if (ids.length === 0) return 0;
  const { data } = await db.from('circles').select('id').in('id', ids).eq('status', 'ACTIVO');
  return (data ?? []).length;
}

async function irAInventario(page: Page) {
  await page.goto('/');
  await topNav(page).getByRole('button', { name: 'Inventario' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mi inventario', exact: true })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
}

const entrada = (page: Page) => page.getByRole('button', { name: 'Precios para socios', exact: true });

/** Busca la referencia de la corrida y devuelve su fila (con la marca, por si la referencia se repite). */
async function buscar(page: Page) {
  await page.getByRole('searchbox', { name: 'Buscar en tus tarifas' }).fill(REFERENCIA);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const fila = page.getByTestId('tariff-row').filter({ hasText: MARCA });
  await expect(fila).toHaveCount(1);
  return fila;
}

const celdaDelCirculo = (fila: ReturnType<Page['getByTestId']>) =>
  fila.locator(`[data-testid="price-cell"][data-circle-id="${circleId}"]`);

test.describe.serial('INV-08 · Precios para socios', () => {
  test.skip(!haveCreds, 'sin credenciales E2E_*');
  test.skip(!canResetFixture, 'sin service key no se puede crear el círculo ni garantizar su borrado');
  test.use({ storageState: ALPHA_STORAGE });

  test.beforeAll(async () => {
    await barrerRestos(admin());
  });

  test.afterAll(async () => {
    if (circleId) await borrarCirculo(admin(), circleId);
    await barrerRestos(admin());
  });

  test('sin círculo activo, Inventario no ofrece «Precios para socios»', async ({ page }) => {
    test.skip((await circulosActivosDeAlpha(admin())) > 0, 'ALPHA ya está en un círculo activo de otra corrida');
    await irAInventario(page);
    // La entrada se decide con una consulta al entrar: se espera a que la pantalla esté quieta antes de afirmar.
    await page.waitForLoadState('networkidle');
    await expect(entrada(page)).toHaveCount(0);
  });

  test('con un círculo activo la pantalla abre con el resumen y la tabla vacía', async ({ page }) => {
    const db = admin();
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
    // Una fundadora solo es legítima con su aceptación de la formación (`app.circle_org_legit`, 0084): sin ella
    // `circle_public_keys` no la devuelve y nadie puede rotar la clave. La deja `create_circle`/`accept_circle_formation`.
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

    await irAInventario(page);
    await expect(entrada(page)).toBeVisible();
    await entrada(page).click();

    await expect(page.getByTestId('partner-prices')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Precios para socios', exact: true })).toBeVisible();
    // Miga: «Inventario» es un botón, no un enlace.
    await expect(page.getByTestId('partner-prices-back')).toHaveText('Inventario');

    // Audiencia y resumen traen el círculo; la tabla abre vacía por diseño (no se descifra nada sin pedirlo).
    await expect(page.getByTestId('audience-circle').and(page.locator(`[data-circle-id="${circleId}"]`))).toBeVisible();
    const resumen = page.getByTestId('summary-row').and(page.locator(`[data-circle-id="${circleId}"]`));
    await expect(resumen).toBeVisible();
    await expect(resumen).toContainText(CIRCULO);
    await expect(page.getByTestId('tariff-empty')).toBeVisible();
    await expect(page.getByTestId('tariff-row')).toHaveCount(0);
    await expect(page.getByTestId('tariff-pager')).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: COLUMNA })).toBeVisible();

    // Al abrir, el montaje ha sincronizado el llavero y rotado la clave: se puede escribir en el círculo.
    await expect(page.getByTestId('tariff-import')).toBeEnabled();
    await expect(page.getByTestId('partner-prices-notice')).toHaveCount(0);
    await expect(page.getByTestId('partner-prices-error')).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const { data } = await db.from('circles').select('key_version,key_rotation_pending').eq('id', circleId).single();
          return data as { key_version: number; key_rotation_pending: boolean } | null;
        },
        { timeout: 20_000, message: 'El círculo no llegó a rotar su clave al abrir INV-08' },
      )
      .toMatchObject({ key_version: 1, key_rotation_pending: false });
  });

  test('buscar una referencia, ponerle precio en el círculo y verlo cifrado y descifrado', async ({ page }) => {
    const db = admin();
    await irAInventario(page);
    await entrada(page).click();
    await expect(page.getByTestId('tariff-empty')).toBeVisible();

    const fila = await buscar(page);
    await expect(page.getByTestId('tariff-empty')).toHaveCount(0);
    await expect(fila).toContainText(REFERENCIA);
    await expect(page.getByTestId('tariff-pager')).toBeVisible();
    await expect(celdaDelCirculo(fila)).toHaveAttribute('data-state', 'none');
    await expect(celdaDelCirculo(fila)).toContainText('Sin precio');

    await fila.getByTestId('tariff-edit').click();
    const dialogo = page.getByRole('dialog', { name: `Precios para socios de ${REFERENCIA} · ${MARCA}` });
    await expect(dialogo).toBeVisible();
    const campo = dialogo.getByRole('textbox', { name: `Precio en ${COLUMNA}` });
    await expect(campo).toBeEnabled();
    await expect(campo).toHaveValue('');
    await campo.fill('4,85');
    await dialogo.getByTestId('price-editor-save').click();

    await expect(dialogo).toHaveCount(0);
    await expect(page.getByTestId('partner-prices-ok')).toHaveText('Precios guardados.');
    const filaTrasGuardar = page.getByTestId('tariff-row').filter({ hasText: MARCA });
    await expect(celdaDelCirculo(filaTrasGuardar)).toHaveAttribute('data-state', 'price');
    await expect(celdaDelCirculo(filaTrasGuardar)).toContainText('4,85 EUR');
    await expect(celdaDelCirculo(filaTrasGuardar)).toContainText('Cifrado en tu navegador');

    // El resumen cuenta el precio nuevo.
    const resumen = page.getByTestId('summary-row').and(page.locator(`[data-circle-id="${circleId}"]`));
    await expect(resumen.getByRole('cell').nth(1)).toHaveText('1');

    // En la base hay UNA fila cifrada con la versión vigente de la clave, y el importe no está en claro.
    const { data, error } = await db.from('circle_prices').select('*').eq('circle_id', circleId);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(1);
    const guardada = (data ?? [])[0] as Record<string, unknown>;
    expect(guardada.key_version).toBe(1);
    expect(JSON.stringify(guardada)).not.toMatch(/4[.,]85/);
  });

  test('el precio sobrevive a salir de la pantalla y volver a entrar, y el vaciado lo borra', async ({ page }) => {
    const db = admin();
    await irAInventario(page);
    await entrada(page).click();
    await expect(page.getByTestId('tariff-empty')).toBeVisible();

    // Salir con la miga y volver a entrar.
    await page.getByTestId('partner-prices-back').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mi inventario', exact: true })).toBeVisible();
    await entrada(page).click();
    await expect(page.getByTestId('tariff-empty')).toBeVisible();
    const fila = await buscar(page);
    await expect(celdaDelCirculo(fila)).toHaveAttribute('data-state', 'price');
    await expect(celdaDelCirculo(fila)).toContainText('4,85 EUR');

    // El buscador se borra y la tabla vuelve a abrir vacía.
    await page.getByRole('button', { name: 'Borrar la búsqueda' }).click();
    await expect(page.getByTestId('tariff-empty')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Borrar la búsqueda' })).toHaveCount(0);

    // Dejar el campo vacío borra el precio de ese círculo.
    const otra = await buscar(page);
    await otra.getByTestId('tariff-edit').click();
    const dialogo = page.getByRole('dialog', { name: `Precios para socios de ${REFERENCIA} · ${MARCA}` });
    const campo = dialogo.getByRole('textbox', { name: `Precio en ${COLUMNA}` });
    await expect(campo).toHaveValue('4,85');
    await campo.fill('');
    await dialogo.getByTestId('price-editor-save').click();
    await expect(dialogo).toHaveCount(0);
    const trasBorrar = page.getByTestId('tariff-row').filter({ hasText: MARCA });
    await expect(celdaDelCirculo(trasBorrar)).toHaveAttribute('data-state', 'none');
    const { data } = await db.from('circle_prices').select('part_key').eq('circle_id', circleId);
    expect(data ?? []).toHaveLength(0);
  });
});
