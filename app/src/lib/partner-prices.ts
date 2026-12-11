/**
 * INV-08 · Precios para socios: la capa de datos (`add-trade-circles` 4.3; `design.md` §7; spec `circle-pricing`
 * circle-price-entry, circle-price-storage, circle-price-reencryption; `trade-circles` partners-only-lines y
 * circle-inventory-scope). La pantalla la pinta el Coder (`harness/tasks/INV-08.json`); esto la carga y escribe.
 *
 * Lo que manda:
 * - **La pantalla abre sin filas** (PO, 2-dic): el resumen por círculo sale de `circle_price_summary` (0088), que
 *   solo cuenta metadatos. Las filas salen de `own_tariff_rows` (0095) al buscar o filtrar, y solo entonces se leen
 *   y descifran los precios de las referencias de esa página.
 * - **I-K1**: a Supabase no le llega nunca un importe en claro ni los bytes de una CK. Cifrar y descifrar es de
 *   `circle-crypto.ts`; subir, de `uploadCirclePrices` (lotes de 5.000, F-290); borrar, de `delete_circle_prices`
 *   (también por lotes de 5.000).
 * - **Al entrar**, cada círculo con derecho de precio sincroniza su llavero (`syncCircleKeys`: repara, rota si toca
 *   y entrega lo pendiente sin voto) y, si quedan precios propios en una versión vieja, el montaje los recifra en
 *   segundo plano (`reencryptOwnCirclePrices`) con el aviso «Actualizando los precios del círculo X: n de m».
 * - **Todo literal que se ve** está en `PARTNER_PRICES_TEXTS` o sale de funciones de aquí: el Coder no escribe
 *   textos (F-048).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type CircleKey,
  type Price,
  decryptCirclePrice,
  timestampToMicros,
} from './circle-crypto';
import { type CircleKeyring, type Me, syncCircleKeys } from './circle-keyring';
import { WRITE_BATCH, uploadCirclePrices } from './circle-prices';
import { fromBytea } from './crypto';
import type { ParsedFile } from './inventory-import';

// -----------------------------------------------------------------------------
// Textos
// -----------------------------------------------------------------------------

export const PARTNER_PRICES_TEXTS = {
  breadcrumbParent: 'Inventario',
  breadcrumbCurrent: 'Precios para socios',
  eyebrow: 'Inventario',
  title: 'Precios para socios',
  intro:
    'Aquí pones la tarifa de cada uno de tus círculos: un precio por referencia y marca, que solo ven las empresas de ese círculo. El precio no va en tu fichero de stock: aunque recargues el stock cada día o una referencia se quede sin existencias, la tarifa se conserva. Se cifra en tu navegador: Bearingworld.io no lo ve. El resto del mercado ve tus líneas sin precio, como hoy.',
  loading: 'Cargando tus tarifas…',
  noCircles: 'Tu empresa no está en ningún círculo activo. Las tarifas se ponen por círculo, desde Socios.',

  audienceTitle: 'Qué ve cada uno de tu inventario',
  audienceMarket: 'Mercado',
  audienceMarketHint: 'Las líneas «Solo socios» nunca salen en el mercado.',
  audienceMarketAll: 'Todo menos «Solo socios»',
  audienceMarketNone: 'Nada',
  audienceCircleAll: 'Todo mi inventario',
  audienceCircleTariff: 'Solo lo de su tarifa',
  audienceAdminOnly: 'Solo el administrador de tu empresa cambia estos ajustes.',
  audienceGroupLabel: (name: string) => `Qué ve ${name} de tu inventario`,

  summaryTitle: 'Tus tarifas',
  summaryCircle: 'Círculo',
  summaryPriced: 'Con precio',
  summaryPending: 'Pendientes',
  summaryWithoutStock: 'En tarifa, sin stock',
  summaryLastLoad: 'Última carga',

  filterGroupLabel: 'Filtros de trabajo',
  searchPlaceholder: 'Busca una referencia o marca',
  searchLabel: 'Buscar en tus tarifas',
  searchSubmit: 'Buscar',
  searchClear: 'Borrar la búsqueda',
  download: 'Descargar tarifa',
  import: 'Importar tarifa',

  colReference: 'Referencia',
  colBrand: 'Marca',
  colQuantity: 'Cantidad',
  colState: 'Estado',
  colPartnersOnly: 'Solo socios',
  colPriceGroup: 'Precio para socios',
  colActions: 'Acciones',
  circleColumn: (name: string) => `Círculo ${name}`,
  edit: 'Editar',
  editLabel: (ref: string, brand: string) => `Editar los precios de ${ref} · ${brand}`,
  partnersOnlyLabel: (ref: string, brand: string) => `Solo socios: ${ref} · ${brand}`,

  emptyTitle: 'Busca una referencia o marca, o elige un filtro de arriba.',
  emptyHint: 'No se muestra nada hasta entonces: los precios solo se descifran en tu navegador cuando los pides.',
  noResults: 'Ninguna fila coincide.',
  searching: 'Buscando y descifrando…',
  pagePrev: 'Anterior',
  pageNext: 'Siguiente',

  stateStock: 'Publicada',
  stateNoStock: 'Sin stock',
  pricePending: 'Pendiente',
  priceNone: 'Sin precio',
  priceUnavailable: 'Sin clave',
  priceLockedLabel: 'Cifrado en tu navegador',

  footerHint:
    'El precio va por referencia y marca: vale para todos tus almacenes y se conserva aunque la referencia se quede sin stock. «Pendiente»: el precio espera a que el círculo termine de renovar su clave. «Descargar tarifa» genera en tu navegador un fichero con el mismo formato que se importa, para corregirlo en Excel. Una empresa que comparte varios círculos contigo ve el precio de cada uno y elige en cuál pide. El fichero de stock y el correo de ingestión descartan cualquier columna de precio.',

  editorTitle: (ref: string, brand: string) => `Precios para socios de ${ref} · ${brand}`,
  editorIntro:
    'Un precio por círculo, para esta referencia y marca en todos tus almacenes. Se cifra en tu navegador antes de salir; Bearingworld.io no lo ve.',
  editorAmountLabel: (name: string) => `Precio en ${name}`,
  editorCurrencyLabel: (name: string) => `Moneda en ${name}`,
  editorAmountPlaceholder: '0,00',
  editorPendingBadge: 'Precio pendiente de actualizar',
  editorEmptyHint:
    'Déjalo vacío para no mostrar precio en ese círculo: sus empresas verán «Sin precio en este círculo».',
  editorInvalid: (name: string) => `El precio de ${name} no es un importe válido (por ejemplo, 4,85).`,
  cancel: 'Cancelar',
  save: 'Guardar precios',

  importTitle: 'Importar tarifa',
  importIntro: 'Un fichero con «Referencia», «Marca» y precio. No lleva cantidades: el stock se carga en Inventario.',
  importLayoutColumns: 'Una columna por círculo («Precio · Norte», «Precio · Centro»)',
  importLayoutSingle: 'Un fichero para un solo círculo',
  importSingleCircleLabel: 'Círculo del fichero',
  importModeMerge: 'Añadir y actualizar: lo que no viene en el fichero se queda como está',
  importModeReplace: 'Reemplazar la tarifa: lo que no viene en el fichero se queda sin precio en ese círculo',
  importNoMarketColumn: 'Una columna de precio sin círculo no se acepta: no hay precio de mercado.',
  importChoose: 'Elegir fichero',
  importLayoutGroup: 'Formato del fichero',
  importModeGroup: 'Qué hacer con la tarifa',
  importApply: 'Importar',
  importRejected: (n: number) =>
    n === 1 ? '1 fila del fichero no se ha podido leer y se ha descartado.' : `${n.toLocaleString('es-ES')} filas del fichero no se han podido leer y se han descartado.`,
  importReading: 'Leyendo el fichero y cifrando los precios…',
  importUnreadable: (name: string) =>
    `No se ha podido leer «${name}». Sube un CSV, TSV, TXT o XLSX de máx. 50 MB con las columnas «Referencia», «Marca» y precio.`,
  savedNotice: 'Precios guardados.',
  partnersEntry: 'Precios para socios',
  importDone: (n: number) => (n === 1 ? 'Se ha importado 1 precio.' : `Se han importado ${n.toLocaleString('es-ES')} precios.`),

  rotationNotice: (name: string) =>
    `El círculo «${name}» está renovando su clave. Hasta que termine no se pueden escribir precios en «${name}».`,
  noKeyNotice: (name: string) =>
    `Todavía no tienes la clave del círculo «${name}»: te la entrega otra persona del círculo cuando entra. Hasta entonces no ves ni escribes sus precios.`,
  reencryptNotice: (name: string, done: number, total: number) =>
    `Actualizando los precios del círculo ${name}: ${done.toLocaleString('es-ES')} de ${total.toLocaleString('es-ES')}`,
  resultCaption: (total: number, page: number, pages: number, what: string) =>
    `${total.toLocaleString('es-ES')} ${total === 1 ? 'resultado' : 'resultados'} ${what} · página ${page} de ${pages}`,
} as const;

// -----------------------------------------------------------------------------
// Tipos de la vista
// -----------------------------------------------------------------------------

export type TariffFilter = 'SIN_PRECIO' | 'PENDIENTES' | 'SIN_STOCK' | 'SOLO_SOCIOS';

export const TARIFF_FILTERS: readonly { value: TariffFilter; label: string }[] = [
  { value: 'SIN_PRECIO', label: 'Sin precio en algún círculo' },
  { value: 'PENDIENTES', label: 'Pendientes' },
  { value: 'SIN_STOCK', label: 'En tarifa, sin stock' },
  { value: 'SOLO_SOCIOS', label: 'Solo socios' },
];

export type CircleScope = 'TODO' | 'TARIFA';

export interface TariffCircle {
  id: string;
  name: string;
  /** Qué ve este círculo de mi inventario (circle-inventory-scope). */
  scope: CircleScope;
  /** Se pueden escribir precios: tengo la clave vigente y no hay rotación pendiente. */
  canWrite: boolean;
  priced: number;
  pending: number;
  withoutStock: number;
  /** «28 Nov 2026 · María López», o `null` si la tarifa está vacía. */
  lastLoad: string | null;
}

export interface PartnerPricesView {
  circles: TariffCircle[];
  /** «El mercado no ve mi inventario» (`organizations.market_inventory_hidden`). */
  marketHidden: boolean;
  isAdmin: boolean;
  /** Avisos de clave (rotación pendiente, sin clave), ya escritos. */
  notices: string[];
}

export type CirclePriceCell =
  | { state: 'price'; text: string; amount: string; currency: string }
  | { state: 'pending'; text: string; amount: string; currency: string }
  | { state: 'none' }
  | { state: 'unavailable' };

export interface TariffRow {
  /** Única en la página: id de la línea, o `part_key|brand_key` si es una fila de tarifa sin stock. */
  key: string;
  lineId: string | null;
  partNumber: string;
  brand: string;
  partKey: string;
  brandKey: string;
  /** `null` en una fila de tarifa sin stock. */
  quantity: number | null;
  country: string | null;
  stateLabel: string;
  stateTone: 'ok' | 'neu';
  /** `null` en una fila de tarifa sin stock: no hay línea que marcar. */
  partnersOnly: boolean | null;
  /** Una celda por círculo de la vista, por id. */
  prices: Record<string, CirclePriceCell>;
}

export interface TariffQuery {
  text: string;
  filter: TariffFilter | null;
  page: number;
}

export interface TariffPage {
  rows: TariffRow[];
  total: number;
  page: number;
  pages: number;
  caption: string;
}

export const PAGE_SIZE = 50;

// -----------------------------------------------------------------------------
// Normalización (la misma que la base)
// -----------------------------------------------------------------------------

/** `app.part_key_of` (0088) en el navegador: la tarifa se ata a esta clave. */
export function partKeyOf(partNumber: string): string {
  const limpio = partNumber.replace(/[^A-Za-z0-9/.,]/g, '').replace(/(?<![0-9])[/.,]|[/.,](?![0-9])/g, '');
  return limpio.toUpperCase().replace(/,/g, '.');
}

/** `upper(btrim(brand))`. */
export function brandKeyOf(brand: string): string {
  return brand.trim().toUpperCase();
}

// -----------------------------------------------------------------------------
// Importes
// -----------------------------------------------------------------------------

const MONEDAS = ['EUR', 'USD', 'GBP', 'CHF'] as const;
export const CURRENCIES: readonly string[] = MONEDAS;
export const DEFAULT_CURRENCY = 'EUR';
/** La unidad no se pide en v1: todo precio es por unidad. */
export const PRICE_UNIT = 'UD';

/**
 * «4,85», «4.85», «1.234,50», «1,234.50», «12» → importe normalizado con punto («4.85»). `null` si no es un importe
 * positivo con hasta 6 decimales. Una cadena vacía también da `null`: la decide quien llama (vacío = sin precio).
 */
export function parseAmount(text: string): string | null {
  const t = text.trim().replace(/\s/g, '');
  if (t === '') return null;
  let entero: string;
  let decimales = '';
  const coma = t.lastIndexOf(',');
  const punto = t.lastIndexOf('.');
  if (coma >= 0 && punto >= 0) {
    const dec = coma > punto ? ',' : '.';
    const mil = dec === ',' ? '.' : ',';
    const [e, d = ''] = t.split(dec);
    if (t.split(dec).length !== 2) return null;
    entero = (e ?? '').split(mil).join('');
    decimales = d;
  } else if (coma >= 0 || punto >= 0) {
    const sep = coma >= 0 ? ',' : '.';
    const partes = t.split(sep);
    if (partes.length === 2 && (partes[1] ?? '').length !== 3) {
      entero = partes[0] ?? '';
      decimales = partes[1] ?? '';
    } else if (partes.length === 2 && sep === ',') {
      // «4,850» es un decimal en español; los miles con coma solo se aceptan junto a un punto decimal.
      entero = partes[0] ?? '';
      decimales = partes[1] ?? '';
    } else {
      // «1.234» o «1.234.567»: miles con punto.
      if (!partes.slice(1).every((p) => p.length === 3)) return null;
      entero = partes.join('');
    }
  } else {
    entero = t;
  }
  if (!/^\d{1,15}$/.test(entero) || !/^\d{0,6}$/.test(decimales)) return null;
  const e = entero.replace(/^0+(?=\d)/, '');
  const d = decimales.replace(/0+$/, '');
  if (/^0*$/.test(e) && d === '') return null; // cero no es un precio
  return d === '' ? e : `${e}.${d}`;
}

/** «4.85» y «EUR» → «4,85 EUR» (al menos dos decimales). */
export function formatPrice(amount: string, currency: string): string {
  const [e = '0', d0 = ''] = amount.split('.');
  const d = d0.replace(/0+$/, '');
  const miles = e.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${miles},${d.padEnd(2, '0')} ${currency}`;
}

/** Importe normalizado → lo que se escribe en el campo («4.85» → «4,85»). */
export function amountForInput(amount: string): string {
  const [e = '0', d0 = ''] = amount.split('.');
  const d = d0.replace(/0+$/, '');
  return `${e},${d.padEnd(2, '0')}`;
}

// -----------------------------------------------------------------------------
// Carga de la vista y llaveros
// -----------------------------------------------------------------------------

/** Lo que el montaje guarda entre acciones: quién soy y el llavero de cada círculo. */
export interface TariffSession {
  me: Me;
  role: 'ADMIN' | 'EDITOR';
  keyrings: Map<string, CircleKeyring>;
}

function falla(nombre: string, error: { message: string } | null): void {
  if (error) throw new Error(`${nombre}: ${error.message}`, { cause: error });
}

function fechaCorta(iso: string): string {
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const mes = m ? MESES[Number(m[2]) - 1] : undefined;
  return m && mes ? `${Number(m[3])} ${mes} ${m[1]}` : iso;
}

function puedeEscribir(k: CircleKeyring | undefined): boolean {
  return !!k && !k.rotationPending && k.currentVersion >= 1 && k.held.has(k.currentVersion);
}

/**
 * Sincroniza el llavero de un círculo. Un fallo de un círculo no tumba la pantalla: ese círculo queda sin clave
 * (no se ve ni se escribe su precio) y los demás siguen.
 */
async function llavero(client: SupabaseClient, circleId: string, me: Me): Promise<CircleKeyring | undefined> {
  try {
    return (await syncCircleKeys(client, { circleId, me })).keyring;
  } catch {
    return undefined;
  }
}

/**
 * Carga INV-08: el resumen por círculo (solo metadatos), qué ve cada círculo y el mercado, y el llavero de cada
 * círculo. No lee ni descifra ningún precio.
 */
export async function loadPartnerPrices(
  client: SupabaseClient,
  a: { me: Me; role: 'ADMIN' | 'EDITOR' },
): Promise<{ view: PartnerPricesView; session: TariffSession }> {
  const { me, role } = a;
  const resumen = await client.rpc('circle_price_summary');
  falla('circle_price_summary', resumen.error);
  const filas = (resumen.data ?? []) as {
    circle_id: string;
    circle_name: string;
    priced: number | string;
    pending: number | string;
    without_stock: number | string;
    last_updated_at: string | null;
    last_updated_by: string | null;
  }[];

  const ambitos = await client
    .from('circle_members')
    .select('circle_id,inventory_scope')
    .eq('org_id', me.orgId)
    .eq('status', 'ACTIVA');
  falla('circle_members', ambitos.error);
  const ambito = new Map(
    ((ambitos.data ?? []) as { circle_id: string; inventory_scope: CircleScope }[]).map((f) => [
      f.circle_id,
      f.inventory_scope,
    ]),
  );

  const org = await client.from('organizations').select('market_inventory_hidden').eq('id', me.orgId).maybeSingle();
  falla('organizations', org.error);

  const autores = [...new Set(filas.map((f) => f.last_updated_by).filter((x): x is string => !!x))];
  const nombres = new Map<string, string>();
  if (autores.length > 0) {
    const m = await client.from('members').select('id,full_name,email').in('id', autores);
    falla('members', m.error);
    for (const p of (m.data ?? []) as { id: string; full_name: string | null; email: string | null }[]) {
      nombres.set(p.id, p.full_name?.trim() || p.email || '');
    }
  }

  const keyrings = new Map<string, CircleKeyring>();
  const ordenadas = [...filas].sort((x, y) => x.circle_name.localeCompare(y.circle_name, 'es'));
  for (const f of ordenadas) {
    const k = await llavero(client, f.circle_id, me);
    if (k) keyrings.set(f.circle_id, k);
  }

  const notices: string[] = [];
  const circles: TariffCircle[] = ordenadas.map((f) => {
    const k = keyrings.get(f.circle_id);
    if (k?.rotationPending) notices.push(PARTNER_PRICES_TEXTS.rotationNotice(f.circle_name));
    else if (!puedeEscribir(k)) notices.push(PARTNER_PRICES_TEXTS.noKeyNotice(f.circle_name));
    const autor = f.last_updated_by ? nombres.get(f.last_updated_by) : undefined;
    return {
      id: f.circle_id,
      name: f.circle_name,
      scope: ambito.get(f.circle_id) ?? 'TODO',
      canWrite: puedeEscribir(k),
      priced: Number(f.priced),
      pending: Number(f.pending),
      withoutStock: Number(f.without_stock),
      lastLoad: f.last_updated_at
        ? `${fechaCorta(f.last_updated_at)}${autor ? ` · ${autor}` : ''}`
        : null,
    };
  });

  return {
    view: {
      circles,
      marketHidden: !!(org.data as { market_inventory_hidden?: boolean } | null)?.market_inventory_hidden,
      isAdmin: role === 'ADMIN',
      notices,
    },
    session: { me, role, keyrings },
  };
}

// -----------------------------------------------------------------------------
// Filas: buscar, filtrar y descifrar
// -----------------------------------------------------------------------------

interface StoredPrice {
  circle_id: string;
  part_key: string;
  brand_key: string;
  key_version: number;
  price_ciphertext: string;
  price_iv: string;
  updated_at: string;
}

async function descifra(row: StoredPrice, keyring: CircleKeyring | undefined, ownerOrgId: string): Promise<Price | null> {
  const ck: CircleKey | undefined = keyring?.held.get(row.key_version)?.key;
  if (!ck) return null;
  try {
    return await decryptCirclePrice(
      ck,
      {
        partKey: row.part_key,
        brandKey: row.brand_key,
        circleId: row.circle_id,
        ownerOrgId,
        keyVersion: row.key_version,
        updatedAtMicros: timestampToMicros(row.updated_at),
      },
      { ciphertext: fromBytea(row.price_ciphertext), iv: fromBytea(row.price_iv) },
    );
  } catch {
    return null;
  }
}

function celda(row: StoredPrice | undefined, price: Price | null, keyring: CircleKeyring | undefined): CirclePriceCell {
  if (!row) return { state: 'none' };
  if (!price) return { state: 'unavailable' };
  // La base guarda 6 decimales fijos («4.850000»); la vista, el importe corto («4.85»).
  const amount = price.amount.includes('.') ? price.amount.replace(/0+$/, '').replace(/\.$/, '') : price.amount;
  price = { ...price, amount };
  const text = formatPrice(price.amount, price.currency);
  if (keyring && row.key_version < keyring.currentVersion) {
    return { state: 'pending', text, amount: price.amount, currency: price.currency };
  }
  return { state: 'price', text, amount: price.amount, currency: price.currency };
}

/** Lee y descifra los precios propios de un conjunto de referencias, en todos los círculos de la vista. */
async function preciosDe(
  client: SupabaseClient,
  session: TariffSession,
  circleIds: string[],
  pares: { partKey: string; brandKey: string }[],
): Promise<Map<string, CirclePriceCell>> {
  const out = new Map<string, CirclePriceCell>();
  if (pares.length === 0 || circleIds.length === 0) return out;
  const partKeys = [...new Set(pares.map((p) => p.partKey))];
  const r = await client
    .from('circle_prices')
    .select('circle_id,part_key,brand_key,key_version,price_ciphertext,price_iv,updated_at')
    .eq('owner_org_id', session.me.orgId)
    .in('circle_id', circleIds)
    .in('part_key', partKeys);
  falla('circle_prices', r.error);
  const quiero = new Set(pares.map((p) => `${p.partKey}|${p.brandKey}`));
  for (const row of (r.data ?? []) as StoredPrice[]) {
    if (!quiero.has(`${row.part_key}|${row.brand_key}`)) continue;
    const k = session.keyrings.get(row.circle_id);
    const price = await descifra(row, k, session.me.orgId);
    out.set(`${row.circle_id}|${row.part_key}|${row.brand_key}`, celda(row, price, k));
  }
  return out;
}

/** Busca o filtra una página de filas y descifra sus precios. Sin texto ni filtro no busca: devuelve `null`. */
export async function searchTariff(
  client: SupabaseClient,
  session: TariffSession,
  view: PartnerPricesView,
  q: TariffQuery,
): Promise<TariffPage | null> {
  const text = q.text.trim();
  if (text === '' && q.filter === null) return null;
  const page = Math.max(1, Math.floor(q.page));
  const r = await client.rpc('own_tariff_rows', {
    p_query: text === '' ? null : text,
    p_filter: q.filter,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  falla('own_tariff_rows', r.error);
  const filas = (r.data ?? []) as {
    line_id: string | null;
    part_number: string;
    brand: string;
    part_key: string;
    brand_key: string;
    quantity: number | null;
    location_country: string | null;
    partners_only: boolean | null;
    total_count: number | string;
  }[];
  const total = Number(filas[0]?.total_count ?? 0);
  const circleIds = view.circles.map((c) => c.id);
  const precios = await preciosDe(
    client,
    session,
    circleIds,
    filas.map((f) => ({ partKey: f.part_key, brandKey: f.brand_key })),
  );

  const rows: TariffRow[] = filas.map((f) => {
    const prices: Record<string, CirclePriceCell> = {};
    for (const id of circleIds) {
      const c = precios.get(`${id}|${f.part_key}|${f.brand_key}`);
      prices[id] = c ?? (session.keyrings.get(id) ? { state: 'none' } : { state: 'unavailable' });
    }
    const conStock = f.line_id !== null;
    return {
      key: f.line_id ?? `${f.part_key}|${f.brand_key}`,
      lineId: f.line_id,
      partNumber: f.part_number,
      brand: f.brand,
      partKey: f.part_key,
      brandKey: f.brand_key,
      quantity: conStock ? (f.quantity ?? 0) : null,
      country: f.location_country,
      stateLabel: conStock
        ? `${PARTNER_PRICES_TEXTS.stateStock}${f.location_country ? ` · ${f.location_country}` : ''}`
        : PARTNER_PRICES_TEXTS.stateNoStock,
      stateTone: conStock ? 'ok' : 'neu',
      partnersOnly: conStock ? !!f.partners_only : null,
      prices,
    };
  });

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtro = TARIFF_FILTERS.find((x) => x.value === q.filter)?.label;
  const what =
    text !== '' && filtro
      ? `para «${text}» en «${filtro}»`
      : text !== ''
        ? `para «${text}»`
        : `en «${filtro ?? ''}»`;
  return { rows, total, page, pages, caption: PARTNER_PRICES_TEXTS.resultCaption(total, page, pages, what) };
}

// -----------------------------------------------------------------------------
// Editar los precios de una referencia
// -----------------------------------------------------------------------------

export interface PriceEditorCircle {
  circleId: string;
  label: string;
  /** Lo que el campo trae escrito al abrir («4,85»), o «» sin precio. */
  amount: string;
  currency: string;
  disabled: boolean;
  /** «Precio pendiente de actualizar» si el precio espera a la rotación o a la clave; si no, `null`. */
  badge: string | null;
}

export interface PriceEditor {
  partKey: string;
  brandKey: string;
  title: string;
  circles: PriceEditorCircle[];
}

/** El diálogo «Editar» de una fila: un campo por círculo, con lo que hay ahora. */
export function priceEditorFor(row: TariffRow, view: PartnerPricesView): PriceEditor {
  return {
    partKey: row.partKey,
    brandKey: row.brandKey,
    title: PARTNER_PRICES_TEXTS.editorTitle(row.partNumber, row.brand),
    circles: view.circles.map((c) => {
      const cell = row.prices[c.id] ?? { state: 'none' as const };
      const tiene = cell.state === 'price' || cell.state === 'pending';
      return {
        circleId: c.id,
        label: PARTNER_PRICES_TEXTS.circleColumn(c.name),
        amount: tiene ? amountForInput(cell.amount) : '',
        currency: tiene ? cell.currency : DEFAULT_CURRENCY,
        disabled: !c.canWrite,
        badge: !c.canWrite || cell.state === 'pending' ? PARTNER_PRICES_TEXTS.editorPendingBadge : null,
      };
    }),
  };
}

export interface PriceDraft {
  circleId: string;
  amount: string;
  currency: string;
}

/** Comprueba lo escrito en el diálogo. Devuelve el primer error, ya escrito, o `null`. */
export function validatePriceDrafts(drafts: PriceDraft[], view: PartnerPricesView): string | null {
  for (const d of drafts) {
    const c = view.circles.find((x) => x.id === d.circleId);
    if (!c || !c.canWrite) continue;
    if (d.amount.trim() !== '' && parseAmount(d.amount) === null) {
      return PARTNER_PRICES_TEXTS.editorInvalid(PARTNER_PRICES_TEXTS.circleColumn(c.name));
    }
  }
  return null;
}

function ckVigente(session: TariffSession, circleId: string): CircleKey {
  const k = session.keyrings.get(circleId);
  const ck = k && !k.rotationPending ? k.held.get(k.currentVersion)?.key : undefined;
  if (!ck) throw new Error('Sin la clave vigente de este círculo no se escriben precios.');
  return ck;
}

async function borra(client: SupabaseClient, circleId: string, claves: { partKey: string; brandKey: string }[]) {
  let n = 0;
  for (let desde = 0; desde < claves.length; desde += WRITE_BATCH) {
    const lote = claves.slice(desde, desde + WRITE_BATCH).map((k) => ({ part_key: k.partKey, brand_key: k.brandKey }));
    const r = await client.rpc('delete_circle_prices', { p_circle_id: circleId, p_rows: lote });
    falla('delete_circle_prices', r.error);
    n += Number(r.data ?? 0);
  }
  return n;
}

/**
 * Guarda los precios del diálogo: cada círculo escribible con importe se cifra y sube; vacío, se borra de esa
 * tarifa. Los círculos sin clave vigente no se tocan.
 */
export async function savePrices(
  client: SupabaseClient,
  session: TariffSession,
  view: PartnerPricesView,
  a: { partKey: string; brandKey: string; drafts: PriceDraft[] },
): Promise<void> {
  const error = validatePriceDrafts(a.drafts, view);
  if (error) throw new Error(error);
  for (const d of a.drafts) {
    const c = view.circles.find((x) => x.id === d.circleId);
    if (!c?.canWrite) continue;
    const amount = parseAmount(d.amount);
    if (amount === null) {
      await borra(client, d.circleId, [{ partKey: a.partKey, brandKey: a.brandKey }]);
      continue;
    }
    await uploadCirclePrices(client, ckVigente(session, d.circleId), {
      circleId: d.circleId,
      ownerOrgId: session.me.orgId,
      memberId: session.me.memberId,
      rows: [{ partKey: a.partKey, brandKey: a.brandKey, price: { amount, currency: d.currency, unit: PRICE_UNIT } }],
    });
  }
}

// -----------------------------------------------------------------------------
// Solo socios y audiencia
// -----------------------------------------------------------------------------

/** Marca o desmarca una línea propia como «solo socios» (partners-only-lines). */
export async function setPartnersOnly(client: SupabaseClient, lineId: string, value: boolean): Promise<void> {
  const r = await client.from('inventory_lines').update({ partners_only: value }).eq('id', lineId).select('id');
  falla('inventory_lines', r.error);
  if (!r.data || r.data.length !== 1) throw new Error('No se ha podido cambiar la línea: ya no existe o no es tuya.');
}

/** Qué ve un círculo de mi inventario. Solo el ADMIN: la base lo exige. */
export async function setCircleScope(client: SupabaseClient, circleId: string, scope: CircleScope): Promise<void> {
  const r = await client.rpc('set_circle_inventory_scope', { p_circle_id: circleId, p_scope: scope });
  falla('set_circle_inventory_scope', r.error);
}

/** «El mercado no ve mi inventario». Solo el ADMIN: la base lo exige. */
export async function setMarketHidden(client: SupabaseClient, hidden: boolean): Promise<void> {
  const r = await client.rpc('set_market_inventory_hidden', { p_hidden: hidden });
  falla('set_market_inventory_hidden', r.error);
}

// -----------------------------------------------------------------------------
// Importar
// -----------------------------------------------------------------------------

export type ImportLayout = { kind: 'columns' } | { kind: 'single'; circleId: string };
export type ImportMode = 'MERGE' | 'REPLACE';

export interface TariffImportCircle {
  circleId: string;
  name: string;
  rows: { partKey: string; brandKey: string; price: Price }[];
  /** Referencias que vienen sin precio en una columna de este círculo (vacío = sin precio). */
  cleared: { partKey: string; brandKey: string }[];
}

export interface TariffImportPlan {
  /** Error que impide importar, ya escrito; `null` si se puede. */
  error: string | null;
  circles: TariffImportCircle[];
  /** Filas descartadas, con el motivo y su número en el fichero (1 = primera fila de datos). */
  rejected: { row: number; reason: string }[];
}

const PRECIO = /^precio\b/;

/** Minúsculas, sin acentos, y lo que no es letra o dígito como un solo espacio («Precio · Norte» → «precio norte»). */
function cabecera(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** El círculo de una cabecera «Precio · Norte», «Precio - Norte», «Precio Norte» o «Precio Círculo Norte». */
function circuloDeCabecera(h: string, circles: TariffCircle[]): TariffCircle | null | 'sin' {
  const n = cabecera(h);
  if (!PRECIO.test(n)) return null;
  const resto = n.replace(PRECIO, '').trim().replace(/^circulo\s+/, '').trim();
  if (resto === '') return 'sin';
  return circles.find((c) => cabecera(c.name) === resto) ?? 'sin';
}

/** «4,85 EUR», «4,85», «EUR 4,85» → precio. `null` si no se entiende. */
export function parseCellPrice(cell: string): { amount: string; currency: string } | null {
  const t = cell.trim();
  const m = /^([A-Za-z]{3})?\s*([\d.,\s]+?)\s*([A-Za-z]{3}|€|\$)?$/.exec(t);
  if (!m) return null;
  const amount = parseAmount(m[2] ?? '');
  if (amount === null) return null;
  const raw = (m[1] ?? m[3] ?? DEFAULT_CURRENCY).toUpperCase();
  const currency = raw === '€' ? 'EUR' : raw === '$' ? 'USD' : raw;
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  return { amount, currency };
}

/**
 * Lee un fichero de tarifa y dice qué se va a escribir en cada círculo, sin tocar la base. Las columnas obligatorias
 * son «Referencia» y «Marca»; el precio, una columna por círculo («Precio · Norte») o una sola («Precio») si el
 * fichero es de un círculo. Una columna de precio sin círculo se rechaza (no hay precio de mercado, ADR-005 D-4).
 */
export function planTariffImport(
  file: ParsedFile,
  layout: ImportLayout,
  view: PartnerPricesView,
): TariffImportPlan {
  const vacio = (error: string): TariffImportPlan => ({ error, circles: [], rejected: [] });
  const heads = file.headers.map(cabecera);
  const iRef = heads.findIndex((h) => h === 'referencia' || h === 'ref' || h === 'part number');
  const iMarca = heads.findIndex((h) => h === 'marca' || h === 'brand');
  if (iRef < 0 || iMarca < 0) return vacio('El fichero tiene que llevar las columnas «Referencia» y «Marca».');

  const columnas: { index: number; circle: TariffCircle }[] = [];
  if (layout.kind === 'single') {
    const circle = view.circles.find((c) => c.id === layout.circleId);
    if (!circle) return vacio('Elige el círculo del fichero.');
    const precio = file.headers
      .map((h, i) => ({ h, i }))
      .filter(({ h }) => PRECIO.test(cabecera(h)));
    if (precio.length !== 1 || !precio[0]) {
      return vacio('Un fichero para un solo círculo lleva una sola columna de precio («Precio»).');
    }
    const suya = circuloDeCabecera(precio[0].h, view.circles);
    if (suya !== 'sin' && suya !== null && suya.id !== circle.id) {
      return vacio(`La columna «${precio[0].h}» es de otro círculo, no de «${circle.name}».`);
    }
    columnas.push({ index: precio[0].i, circle });
  } else {
    for (let i = 0; i < file.headers.length; i++) {
      const h = file.headers[i] ?? '';
      const c = circuloDeCabecera(h, view.circles);
      if (c === null) continue;
      if (c === 'sin') {
        return vacio(
          `La columna «${h}» no dice de cuál de tus círculos es. ${PARTNER_PRICES_TEXTS.importNoMarketColumn}`,
        );
      }
      if (columnas.some((x) => x.circle.id === c.id)) return vacio(`Hay dos columnas de precio para «${c.name}».`);
      columnas.push({ index: i, circle: c });
    }
    if (columnas.length === 0) {
      return vacio('El fichero no trae ninguna columna de precio con el nombre de un círculo («Precio · Norte»).');
    }
  }
  for (const col of columnas) {
    if (!col.circle.canWrite) {
      return vacio(PARTNER_PRICES_TEXTS.rotationNotice(col.circle.name));
    }
  }

  const porCirculo = new Map<string, TariffImportCircle>(
    columnas.map((c) => [c.circle.id, { circleId: c.circle.id, name: c.circle.name, rows: [], cleared: [] }]),
  );
  const rejected: { row: number; reason: string }[] = [];
  const vistas = new Set<string>();
  file.rows.forEach((celdas, idx) => {
    const fila = idx + 1;
    const ref = (celdas[iRef] ?? '').trim();
    const marca = (celdas[iMarca] ?? '').trim();
    if (ref === '' && marca === '' && columnas.every((c) => (celdas[c.index] ?? '').trim() === '')) return;
    const partKey = partKeyOf(ref);
    const brandKey = brandKeyOf(marca);
    if (partKey === '' || brandKey === '') {
      rejected.push({ row: fila, reason: 'Falta la referencia o la marca.' });
      return;
    }
    const clave = `${partKey}|${brandKey}`;
    if (vistas.has(clave)) {
      rejected.push({ row: fila, reason: `${ref} · ${marca} está repetida en el fichero; vale la primera.` });
      return;
    }
    vistas.add(clave);
    for (const col of columnas) {
      const destino = porCirculo.get(col.circle.id);
      if (!destino) continue;
      const valor = (celdas[col.index] ?? '').trim();
      if (valor === '') {
        destino.cleared.push({ partKey, brandKey });
        continue;
      }
      const p = parseCellPrice(valor);
      if (!p) {
        rejected.push({ row: fila, reason: `«${valor}» no es un precio válido en «${col.circle.name}».` });
        continue;
      }
      destino.rows.push({ partKey, brandKey, price: { amount: p.amount, currency: p.currency, unit: PRICE_UNIT } });
    }
  });
  return { error: null, circles: [...porCirculo.values()], rejected };
}

/** Las claves de toda mi tarifa en un círculo, por páginas de 1.000 (el `max_rows` de PostgREST). */
async function clavesDeLaTarifa(
  client: SupabaseClient,
  ownerOrgId: string,
  circleId: string,
): Promise<{ partKey: string; brandKey: string }[]> {
  const out: { partKey: string; brandKey: string }[] = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await client
      .from('circle_prices')
      .select('part_key,brand_key')
      .eq('owner_org_id', ownerOrgId)
      .eq('circle_id', circleId)
      .order('part_key')
      .order('brand_key')
      .range(desde, desde + 999);
    falla('circle_prices', r.error);
    const filas = (r.data ?? []) as { part_key: string; brand_key: string }[];
    out.push(...filas.map((f) => ({ partKey: f.part_key, brandKey: f.brand_key })));
    if (filas.length < 1000) return out;
  }
}

/**
 * Aplica un plan de importación. «Añadir y actualizar» escribe lo que trae precio y borra lo que viene con la celda
 * vacía; «Reemplazar» además borra de ese círculo todo lo que no viene en el fichero. Devuelve cuántos precios se
 * han escrito.
 */
export async function applyTariffImport(
  client: SupabaseClient,
  session: TariffSession,
  plan: TariffImportPlan,
  mode: ImportMode,
): Promise<number> {
  if (plan.error) throw new Error(plan.error);
  let escritos = 0;
  for (const c of plan.circles) {
    const ck = ckVigente(session, c.circleId);
    escritos += await uploadCirclePrices(client, ck, {
      circleId: c.circleId,
      ownerOrgId: session.me.orgId,
      memberId: session.me.memberId,
      rows: c.rows,
    });
    let quitar = c.cleared;
    if (mode === 'REPLACE') {
      const quedan = new Set(c.rows.map((r) => `${r.partKey}|${r.brandKey}`));
      quitar = (await clavesDeLaTarifa(client, session.me.orgId, c.circleId)).filter(
        (k) => !quedan.has(`${k.partKey}|${k.brandKey}`),
      );
    }
    if (quitar.length > 0) await borra(client, c.circleId, quitar);
  }
  return escritos;
}

// -----------------------------------------------------------------------------
// Descargar
// -----------------------------------------------------------------------------

/** Celda de CSV con `;` (lo que abre Excel en español), entre comillas si hace falta. */
function csvCelda(v: string): string {
  return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** La cabecera de la columna de un círculo, igual al importar y al descargar. */
export function priceColumnHeader(circleName: string): string {
  return `Precio · ${circleName}`;
}

/**
 * La tarifa de mis círculos, descifrada en el navegador, con el formato que se importa: «Referencia», «Marca» y
 * una columna «Precio · <círculo>» por círculo. Las referencias van normalizadas (la tarifa no guarda cómo se
 * escribieron) y el importe con coma y moneda («4,85 EUR»). Una celda vacía es «sin precio» (o sin clave).
 */
export async function downloadTariffCsv(
  client: SupabaseClient,
  session: TariffSession,
  view: PartnerPricesView,
): Promise<string> {
  const filas = new Map<string, Map<string, string>>();
  for (const c of view.circles) {
    const k = session.keyrings.get(c.id);
    for (let desde = 0; ; desde += 1000) {
      const r = await client
        .from('circle_prices')
        .select('circle_id,part_key,brand_key,key_version,price_ciphertext,price_iv,updated_at')
        .eq('owner_org_id', session.me.orgId)
        .eq('circle_id', c.id)
        .order('part_key')
        .order('brand_key')
        .range(desde, desde + 999);
      falla('circle_prices', r.error);
      const datos = (r.data ?? []) as StoredPrice[];
      for (const row of datos) {
        const clave = `${row.part_key}|${row.brand_key}`;
        const fila = filas.get(clave) ?? new Map<string, string>();
        const p = await descifra(row, k, session.me.orgId);
        if (p) fila.set(c.id, formatPrice(p.amount, p.currency).replace(/\./g, ''));
        filas.set(clave, fila);
      }
      if (datos.length < 1000) break;
    }
  }
  const cab = ['Referencia', 'Marca', ...view.circles.map((c) => priceColumnHeader(c.name))];
  const lineas = [cab.map(csvCelda).join(';')];
  for (const clave of [...filas.keys()].sort()) {
    const [pk = '', bk = ''] = clave.split('|');
    const fila = filas.get(clave) ?? new Map<string, string>();
    lineas.push([pk, bk, ...view.circles.map((c) => fila.get(c.id) ?? '')].map(csvCelda).join(';'));
  }
  return `﻿${lineas.join('\r\n')}\r\n`;
}

/** Nombre del fichero descargado: `tarifa-socios-AAAA-MM-DD.csv`. */
export function tariffFileName(now: Date = new Date()): string {
  return `tarifa-socios-${now.toISOString().slice(0, 10)}.csv`;
}

// -----------------------------------------------------------------------------
// ¿Se enseña la entrada en Inventario?
// -----------------------------------------------------------------------------

/** INV-01-C: el botón «Precios para socios» solo aparece si mi empresa está ACTIVA en algún círculo ACTIVO. */
export async function hasActiveCircle(client: SupabaseClient, orgId: string): Promise<boolean> {
  const m = await client.from('circle_members').select('circle_id').eq('org_id', orgId).eq('status', 'ACTIVA');
  falla('circle_members', m.error);
  const ids = ((m.data ?? []) as { circle_id: string }[]).map((f) => f.circle_id);
  if (ids.length === 0) return false;
  const c = await client.from('circles').select('id').in('id', ids).eq('status', 'ACTIVO').limit(1);
  falla('circles', c.error);
  return (c.data ?? []).length > 0;
}
