import type { MemberProfile } from './session';
import { ORDER_STATUS_LABEL, orderMetadataRows, type OrderStatus } from './orders';
import { ZONES, countryName, leadTimeLabel, quantityLabel, type Zone } from './search';
import {
  PART_KEYS_PAGE_SIZE,
  canSearch,
  fetchOffers,
  fetchPartKeys,
  normalizeRef,
  type Area,
  type PartSearchCriteria,
} from './part-search';
import {
  FILTERS,
  ageLabel,
  ageLevel,
  daysSince,
  fetchPage,
  type AgeLevel,
  type Filter,
} from './inventory';
import { fetchThreadPage, type ItemType } from './threads';
import { loadInquiryScopes } from './inquiry-scopes';
import { loadMemberPrices, type MemberPriceState } from './member-prices';
import { currentKeyPair } from './keys';
import { supabase } from './supabase';

/** Cómo se describe a VERA un MENSAJE con etiqueta de referencia (`0080`). */
export const MENSAJE_ETIQUETADO = 'conversación sobre esa referencia, no es consulta ni oferta';
import { newThreadValid, NEW_THREAD_BODY_MAX, NEW_THREAD_BODY_MIN, NEW_THREAD_TITLE_MAX, NEW_THREAD_TITLE_MIN } from './forum';
import { fetchDirectoryCountries } from './directory';
import { NOTES_MAX } from './inquiry-form';

/**
 * Las cuatro herramientas de VERA · lado cliente (D-09-01, D-09-05).
 *
 * **Se ejecutan aquí y no en la Edge Function, y es la decisión del día**: así
 * `spec.md:223` —*"con los permisos del usuario autenticado sin posibilidad de
 * escalar privilegios"*— lo impone RLS con el JWT que ya vive en el navegador,
 * en vez de depender de que el servidor use bien unas credenciales.
 *
 * Nada de esto reimplementa consultas: las cuatro se apoyan en la capa de datos
 * que ya existe y ya está probada (`search.ts` del día 6, `inventory.ts` del 3,
 * `threads.ts` del 5). Una segunda implementación de "mi inventario" acabaría
 * discrepando de la primera, y la discrepancia no daría error: daría dos
 * respuestas distintas a la misma pregunta según quién la hiciera.
 */

export const TOOL_NAMES = [
  'buscar_en_catalogo',
  'consultar_mi_inventario',
  'listar_mis_hilos',
  'listar_mis_pedidos',
  'estado_precio_socio',
  'navegar',
  'preparar_consulta',
  'preparar_oferta',
  'resumir_hilo_foro',
  'preparar_hilo_foro',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

/**
 * Las pantallas a las que `navegar` puede llevar: nueve de los ítems de `NAV_ITEMS` (todos menos Contacto).
 *
 * ⚠ La lista se repite aquí a propósito en vez de derivarse de `NAV_ITEMS`:
 * `NAV_ITEMS` son los ítems del menú aprobado —diez— y estas son las que
 * existen —nueve—. Derivarla borraría justo la diferencia que hay que vigilar:
 * `Contacto` está en el menú y pinta `NotAvailable`.
 *
 * Empresas y Foros entran el 14-oct-2026 (decisión del PO): estaban construidas
 * desde agosto y la lista seguía siendo la del MVP. Se llega a su entrada —el
 * Directorio, la lista de categorías—, porque `navigate()` de `App.tsx` limpia la
 * ficha, la categoría y el hilo del foro al cambiar de ítem.
 *
 * Pedidos entra el 11-dic-2026 (`add-purchase-orders` 5.1): lleva a la lista, no a la ficha de un pedido.
 *
 * Socios entra el 13-dic-2026 (`add-trade-circles` 5.1, `vera-circles#3`): lleva a la pantalla de sus círculos.
 *
 * Y NO es la lista de dónde está el usuario: esa es `veraScreenName` (`F-255`).
 */
export const SCREENS = ['Panel', 'Vendiendo', 'Comprando', 'Hilos', 'Pedidos', 'Inventario', 'Socios', 'Empresas', 'Foros'] as const;
export type Screen = (typeof SCREENS)[number];

/**
 * Lo que VERA deja preparado en el hilo abierto (MSG-03 §5, F-249). Es un BORRADOR: el formulario se abre
 * relleno y lo revisa y lo envía el usuario. Ninguno de los dos lleva precio, y no es un descuido: el
 * precio unitario no se pre-rellena nunca desde VERA (§4.2 y §7; decisión del PO, 12-oct-2026).
 */
export type DraftRequest =
  | { kind: 'consulta'; reference: string; brand: string; quantity: number; notes: string | null }
  | {
      kind: 'oferta';
      reference: string;
      brand: string;
      quantity: number | null;
      leadTimeDays: number | null;
      currency: string | null;
      notes: string | null;
    };

/** Lo que VERA deja puesto en Inventario cuando la respuesta es una lista de líneas (decisión del PO, 14-oct-2026). */
export interface InventoryView {
  filter: Filter;
  search: string;
}

/** Lo que VERA deja puesto en el Directorio de Empresas: el país por el que filtrar (código ISO de dos letras, en mayúsculas). */
export interface DirectoryView {
  country: string;
}

export interface ToolContext {
  profile: MemberProfile;
  navigate: (screen: Screen) => void;
  /** Pone los criterios en Comprando y lleva allí; la pantalla lanza la fase A (lista previa). */
  setCriteria: (criteria: PartSearchCriteria) => void;
  /** Hay un hilo abierto en pantalla: sin él no hay formulario donde preparar nada. */
  threadOpen: boolean;
  /**
   * Con quién es el hilo abierto (F-285). Sin él, VERA nombraba la empresa del hilo del que se habló antes
   * en la conversación. `null` mientras el hilo carga.
   */
  threadCounterparty?: string | null;
  prepareDraft: (draft: DraftRequest) => void;
  /**
   * Lleva a Inventario con ese filtro y esa búsqueda puestos. Opcional: sin él, la herramienta lo dice
   * y contesta en texto, en vez de prometer una pantalla que no se ha movido.
   */
  showInventory?: (view: InventoryView) => void;
  /**
   * Lleva al Directorio con ese país puesto en el filtro (`directory-access-from-vera`). Opcional: sin él, la
   * herramienta lo dice en vez de prometer un filtro que no se ha aplicado.
   */
  showDirectory?: (view: DirectoryView) => void;
  /**
   * Lleva a Pedidos con ese texto en el buscador (`vera-orders#3`: «enséñame el pedido PO-77-118»). Opcional:
   * sin él, la herramienta lo dice en vez de prometer una búsqueda que no se ha puesto.
   */
  showOrders?: (view: { query: string }) => void;
  /**
   * Lo que el usuario quitó o cambió a mano en Comprando desde los últimos filtros puestos (`removedFilters`),
   * calculado al enviar la pregunta. `buscar_en_catalogo` no los repone sin confirmación (`F-258`, B2).
   */
  removedFilters?: readonly RemovedFilter[];
  /** Categoría del Foro abierta en pantalla, o `null` fuera del Foro: sin ella no hay dónde abrir un hilo nuevo. */
  forumCategorySlug?: string | null;
  /** Hilo del Foro abierto en pantalla, si lo hay. Solo el foro: los hilos de negociación van por `threadOpen`. */
  forumThreadId?: string | null;
  /** Abre el formulario de hilo nuevo con este borrador. NO publica: lo hace el usuario. */
  prepareForumDraft?: (draft: ForumDraft) => void;
  /** Lee un hilo del Foro (título y publicaciones) para que VERA lo resuma. El foro no está cifrado. */
  readForumThread?: (threadId: string) => Promise<ForumThreadText>;
}

/** Un borrador de hilo del Foro que VERA deja en el formulario de hilo nuevo. */
export interface ForumDraft {
  title: string;
  body: string;
}

/** El texto de un hilo del Foro, tal como lo ve cualquier miembro: no hay nada cifrado que leer aquí. */
export interface ForumThreadText {
  title: string;
  posts: { author: string; date: string; body: string }[];
}

/** Cuántas publicaciones y caracteres como máximo se le pasan al modelo para resumir un hilo. */
const FORUM_POSTS_MAX = 40;
const FORUM_TEXT_MAX = 12_000;

/** Un borrador ya pedido, con un número que cambia en cada petición: la misma petición dos veces tiene que reabrir el formulario. */
export type VeraDraft = DraftRequest & { nonce: number };

/** Las divisas del formulario de oferta (`OfferCounterForm`); un test las compara con las de allí. */
export const OFFER_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'PLN'] as const;
const NOTES_OFFER_MAX = 500;
/** Diez años: por encima, casi seguro un año o unos días mal leídos. */
const LEAD_TIME_MAX_DAYS = 3650;

export interface ToolResult {
  content: string;
  isError: boolean;
}

/**
 * Cuántas filas se le enseñan al modelo.
 *
 * ⚠ **ERA 10, Y ESO PROVOCÓ EL PRIMER CASO REAL DE RIESGO #1 DEL PROYECTO
 * (F-075).** En la primera corrida contra Sonnet, la herramienta devolvió 10 de
 * 13 filas y el pie decía *"13 coincidencias (se listan 10)"*. VERA contestó
 * nombrando la marca `NTN` y un stock *"desde 150"* — **ninguna de las dos cosas
 * estaba en su retorno**: eran los puestos 11-13, que no vio. No sonaron raras
 * porque eran valores reales de la base; rellenó el hueco con conocimiento del
 * mundo que casualmente encajaba.
 *
 * Dársele un recuento cuyo contenido no puede ver es una invitación a especular.
 * Se ataca por los dos lados: **el tope sube** —estas líneas son cortas y 25
 * caben de sobra— y **cuando aun así se recorta, se le prohíbe explícitamente
 * suponer nada de lo que no ve** (ver `recorte`).
 */
const MAX_FILAS = 25;

export const FORBIDDEN_THREAD_FIELDS = [
  'content_ciphertext',
  'contentCiphertext',
  'wrapped_cek',
  'ephemeral_pubkey',
] as const;

/**
 * ¿Se ha colado algo cifrado en lo que va a ver el modelo?
 *
 * Existe como función y no como comentario porque es lo único que separa
 * "metadata-only" de una promesa. Se prueba en los dos sentidos: contra la
 * salida real, y contra un caso construido que SÍ lleva ciphertext (F-066).
 */
export function leaksCiphertext(payload: unknown): boolean {
  const texto = typeof payload === 'string' ? payload : JSON.stringify(payload ?? '');
  return FORBIDDEN_THREAD_FIELDS.some((campo) => texto.includes(campo));
}

// -----------------------------------------------------------------------------
// Lo que han escrito otros
// -----------------------------------------------------------------------------

/**
 * Los nombres de empresa, de círculo, de autor, los títulos, las referencias y las publicaciones los escriben otras
 * empresas. Llegan al modelo dentro de `<datos_de_terceros>`, que el prompt declara como datos y nunca como
 * instrucciones, y sin los signos que usa el propio formato (corchetes, comillas angulares, saltos de línea).
 */
export function deTerceros(bloque: string): string {
  return `<datos_de_terceros>\n${bloque}\n</datos_de_terceros>`;
}

/** Un dato corto de otra empresa, en una sola línea. */
export function enLinea(v: string | null | undefined): string {
  return (v ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>[\]«»·]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Un texto largo de otra empresa: conserva los saltos de línea. */
function enBloque(v: string): string {
  return v
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')');
}

// -----------------------------------------------------------------------------
// Lectura de la entrada del modelo
// -----------------------------------------------------------------------------

function campo(input: unknown, clave: string): unknown {
  if (typeof input !== 'object' || input === null) return undefined;
  return (input as Record<string, unknown>)[clave];
}

function texto(input: unknown, clave: string): string {
  const v = campo(input, clave);
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Un entero, aceptando también el número escrito como cadena: los modelos mandan
 * `"500"` con la misma naturalidad que `500`, y rechazarlo perdería el filtro
 * sin decir nada.
 */
function entero(input: unknown, clave: string): number | null {
  const v = campo(input, clave);
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

/**
 * La entrada del modelo puesta en los criterios de SRCH-01 en dos fases (`part-search.ts`).
 *
 * Zona (continente de la sede) y país (dónde está el stock) son un solo filtro en pantalla, ARE: uno u otro,
 * nunca los dos. Si llegan los dos, aquí gana el país —lo más concreto—, pero `buscar_en_catalogo` ni siquiera
 * llega a llamar a esto: lo rechaza antes y se lo dice al modelo, para que no crea que ha filtrado por ambos.
 */
export function criteriaFromInput(input: unknown): PartSearchCriteria {
  const zonaCruda = texto(input, 'zona').toUpperCase();
  const zona = (ZONES as readonly string[]).includes(zonaCruda) ? (zonaCruda as Zone) : null;
  const pais = texto(input, 'pais').toUpperCase();
  const area: Area = /^[A-Z]{2}$/.test(pais)
    ? { kind: 'country', country: pais }
    : zona
      ? { kind: 'zone', zone: zona }
      : null;
  return {
    ref: texto(input, 'referencia'),
    contains: campo(input, 'contiene') === true,
    brand: texto(input, 'marca'),
    minQuantity: entero(input, 'cantidad_minima'),
    include: texto(input, 'incluir'),
    exclude: texto(input, 'excluir'),
    area,
  };
}

/**
 * Los filtros de Comprando dichos al modelo con los nombres de los parámetros de `buscar_en_catalogo`
 * (`F-101`). Con los nombres de los chips tendría que traducir «Europa · España» de vuelta a `EU` y
 * `ES` para afinar la búsqueda; así los copia tal cual. Y no depende de cómo se pinten los chips.
 */
export function describeCriteria(c: PartSearchCriteria): string {
  const p = comoParametros(c);
  const partes = PARAMETROS.filter((k) => p[k] !== '').map((k) => `${k}=${p[k]}`);
  return partes.length ? partes.join(' · ') : 'ninguno';
}

/**
 * Lo que el usuario cambió A MANO en Comprando desde la última búsqueda de VERA, o `null` si nada.
 *
 * Entra el 14-oct-2026 por `F-258` (B2): con solo la lista de filtros vivos, Sonnet 5 volvió a poner dos
 * veces una zona que el usuario había quitado con la ×, porque la conversación decía «6204 en Europa».
 * La diferencia, dicha como un hecho («quitó zona=EU»), no se puede leer de otra manera.
 */
/** Los criterios con los nombres de los parámetros de `buscar_en_catalogo`, en su orden; vacío si no hay. */
const PARAMETROS = ['referencia', 'contiene', 'marca', 'cantidad_minima', 'incluir', 'excluir', 'zona', 'pais'] as const;
type Parametro = (typeof PARAMETROS)[number];

function comoParametros(c: PartSearchCriteria): Record<Parametro, string> {
  return {
    referencia: c.ref.trim(),
    // «contiene» es un booleano: puesto se dice `true`, y desmarcado es «no puesto», como un filtro vacío.
    contiene: c.contains ? 'true' : '',
    marca: c.brand.trim(),
    cantidad_minima: c.minQuantity === null ? '' : String(c.minQuantity),
    incluir: c.include.trim(),
    excluir: c.exclude.trim(),
    zona: c.area?.kind === 'zone' ? c.area.zone : '',
    pais: c.area?.kind === 'country' ? c.area.country : '',
  };
}

export function describeManualChanges(vera: PartSearchCriteria | null, vivos: PartSearchCriteria | null): string | null {
  if (!vera || !vivos) return null;
  const antes = comoParametros(vera);
  const ahora = comoParametros(vivos);
  const cambios = PARAMETROS.filter((p) => antes[p] !== ahora[p]).map((p) =>
    !ahora[p] ? `quitó ${p}=${antes[p]}` : !antes[p] ? `añadió ${p}=${ahora[p]}` : `cambió ${p}=${antes[p]} por ${p}=${ahora[p]}`,
  );
  return cambios.length ? cambios.join('; ') : null;
}

/** Un filtro que estaba puesto y el usuario quitó o sustituyó a mano: el valor que ya no quiere. */
export interface RemovedFilter {
  param: Parametro;
  value: string;
}

/**
 * Los filtros que el usuario quitó o cambió a mano desde los últimos que se pusieron (`F-258`, B2).
 * Es la versión estructurada de `describeManualChanges`, para que `buscar_en_catalogo` pueda comprobar,
 * sin interpretar nada, si el modelo intenta volver a ponerlos.
 */
export function removedFilters(vera: PartSearchCriteria | null, vivos: PartSearchCriteria | null): RemovedFilter[] {
  if (!vera || !vivos) return [];
  const antes = comoParametros(vera);
  const ahora = comoParametros(vivos);
  return PARAMETROS.filter((p) => antes[p] !== '' && antes[p] !== ahora[p]).map((p) => ({ param: p, value: antes[p] }));
}

const igual = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/**
 * La cabecera del retorno.
 *
 * Cuando hay más filas que las mostradas **se lo dice y le prohíbe suponer**.
 * Decirle solo *"13 (se listan 10)"* fue lo que produjo F-075: un recuento sin
 * contenido es un hueco, y este modelo rellena huecos con fluidez.
 */
function recorte(mostradas: number, total: number, singular: string, plural: string, ninguno = 'Ninguna'): string {
  if (total === 0) return `${ninguno} ${singular}.`;
  const cabeza = total === 1 ? `1 ${singular}` : `${total} ${plural}`;
  if (total <= mostradas) return cabeza;
  const ocultas = total - mostradas;
  return (
    `${cabeza}, y AQUÍ SOLO VES ${mostradas}. Las otras ${ocultas} NO se te han mostrado: ` +
    `no menciones marcas, cantidades, plazos ni empresas que no estén en la lista de abajo, ` +
    `y si te preguntan por el resto di que hay ${ocultas} más y que hace falta afinar la búsqueda.`
  );
}

/**
 * La antigüedad del dato, con su nivel dicho y no solo los días.
 *
 * ⚠ **ENTRA EL 17-AGO POR LA PREGUNTA DE `F-102` HECHA A LAS OTRAS TRES
 * HERRAMIENTAS:** *¿qué pregunta razonable no puede contestarse con lo que
 * devuelvo, y qué va a inventar el modelo para taparlo?*.
 *
 * *"¿Ese stock está actualizado?"* es lo que pregunta cualquier comprador antes
 * de fiarse de una cifra, y la frescura es media demo —221 líneas, 159 frescas,
 * 53 naranja, 9 rojas (`F-094`)—. `search.ts` e `inventory.ts` ya traían
 * `lastUploadAt` en cada fila: se pedía a la base, se pintaba en pantalla **y se
 * tiraba antes de llegar al modelo**. Misma familia que `F-102`: el dato existe,
 * está pagado y no se propaga; el modelo solo puede callarse o suponer.
 *
 * Va el nivel además del literal porque *"hace 12 días"* no le dice al modelo si
 * eso es normal o es un aviso: los umbrales (>7 y >30) son del proyecto, no
 * suyos, y sin ellos tendría que inventarse uno.
 */
const NIVEL_FRESCURA: Record<AgeLevel, string> = {
  fresh: 'al día',
  stale: 'desactualizada',
  critical: 'muy desactualizada',
};

function frescura(iso: string): string {
  const dias = daysSince(iso);
  return `${ageLabel(dias).toLowerCase()}, ${NIVEL_FRESCURA[ageLevel(dias)]}`;
}

// -----------------------------------------------------------------------------
// Las cuatro
// -----------------------------------------------------------------------------

async function buscarEnCatalogo(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  /*
   * ZONA Y PAÍS A LA VEZ NO SE PUEDE: en Comprando son un solo desplegable (ARE, `SRCH-01_cambios.md` §4).
   * Se rechaza en vez de quedarse con uno en silencio, porque el modelo contaría que ha filtrado por los dos.
   */
  if (texto(input, 'zona') && texto(input, 'pais')) {
    return {
      content:
        'NO se ha buscado: zona y pais son excluyentes, Comprando filtra por uno o por otro. ' +
        'zona es el continente de la sede de la empresa que vende; pais, dónde está el stock. Repite la búsqueda con el que corresponda a lo que te han pedido.',
      isError: true,
    };
  }

  const criteria = criteriaFromInput(input);

  /*
   * LA REFERENCIA ES OBLIGATORIA (`single-reference-search`, 25-oct-2026): Comprando no busca sin ella. Hasta
   * entonces VERA podía buscar solo por marca o zona; ya no hay pantalla que enseñe eso.
   */
  if (!canSearch(criteria)) {
    return {
      content:
        'NO se ha buscado: buscar_en_catalogo necesita una referencia (o el principio de una), y no me has pasado ninguna que sirva. ' +
        'No la deduzcas: pregúntale al usuario qué referencia busca.',
      isError: true,
    };
  }

  /*
   * ⚠ EL FILTRO QUE EL USUARIO QUITÓ A MANO NO SE REPONE SIN QUE LO DIGA (`F-258`, B2; PO, 15-oct-2026).
   * Con el aviso en el contexto, Sonnet 5 lo reponía 4 de 4: entre lo que el usuario dijo («6204 en Europa»)
   * y lo que hizo con la ×, se quedaba con lo dicho. Aquí se comprueba sin interpretar nada: si la llamada
   * vuelve a poner un valor que el usuario quitó o sustituyó, no se aplica —ni pantalla ni criterios— y se le
   * pide que decida. Reponerlo exige `confirmar_filtros_quitados`, que solo vale si lo ha pedido ahora.
   */
  const pedidos = comoParametros(criteria);
  const repuestos = (ctx.removedFilters ?? []).filter((r) => pedidos[r.param] !== '' && igual(pedidos[r.param], r.value));
  if (repuestos.length > 0 && campo(input, 'confirmar_filtros_quitados') !== true) {
    const lista = repuestos.map((r) => `${r.param}=${r.value}`).join(', ');
    return {
      content:
        `NO se ha buscado: vuelves a poner ${lista}, y el usuario lo quitó A MANO en Comprando después de tu última búsqueda. ` +
        'Si en su último mensaje no te ha pedido expresamente volver a ponerlo, repite la búsqueda sin ese filtro. ' +
        'Si te lo ha pedido, repítela con confirmar_filtros_quitados: true. No lo deduzcas de mensajes anteriores: lo que hizo a mano es posterior.',
      isError: true,
    };
  }

  /*
   * Escribe CRITERIOS, no chips, y lleva a Comprando: la pantalla lanza ella la fase A y enseña la lista previa.
   * La herramienta pide la misma página 1 para saber qué ve el usuario.
   */
  ctx.setCriteria(criteria);
  const claves = await fetchPartKeys(criteria, 1);

  const buscada = normalizeRef(criteria.ref);
  /** «Ninguna referencia EMPIEZA POR…» (singular) y «NO hay ninguna que EMPIECE POR…» (subjuntivo). */
  const modo = criteria.contains ? 'contiene' : 'empieza por';
  const filtros = describeCriteria(criteria);
  const pantalla =
    `Esta búsqueda ha llevado al usuario a Comprando con estos filtros puestos: ${filtros}. ` +
    'Allí ve la LISTA DE REFERENCIAS (una casilla por referencia con su número de ofertas) y él marca cuáles quiere para ver sus ofertas: ' +
    'tú no las marcas ni las eliges por él. NO repitas la lista. Si solo pidió la búsqueda, contesta en una línea con los filtros, ' +
    'cuántas referencias y cuántas ofertas hay, y que marque las que le interesen; si además preguntó algo, contesta solo eso.';

  // Caso 1.4: ni el primer carácter casa con nada visible.
  if (claves.totalKeys === 0) {
    return {
      content: [
        `Ninguna referencia ${modo} «${buscada}» con estos filtros: no hay ofertas que enseñar.`,
        pantalla,
        'Dile que no hay coincidencias y propón qué cambiar: ' +
          (criteria.area ? 'quitar la zona o el país, ' : '') +
          'quitar otros filtros si los hay, o revisar la referencia. No sugieras una referencia que no te haya devuelto ninguna herramienta.',
      ].join('\n'),
      isError: false,
    };
  }

  const lineas: string[] = [];
  const cabeza =
    `${claves.totalKeys === 1 ? '1 referencia distinta' : `${claves.totalKeys} referencias distintas`} ` +
    `con ${claves.totalOffers === 1 ? '1 oferta' : `${claves.totalOffers} ofertas`} en total.`;

  // Caso 1.3: se encontró recortando por el final.
  if (claves.truncated && claves.matchedRef) {
    lineas.push(
      // Nombrar las dos claves (`vera.real` D1, 26-oct-2026): con solo «al recortar» no decía a qué.
      `Con estos filtros NO hay ninguna referencia que ${criteria.contains ? 'contenga' : 'empiece por'} «${buscada}». ` +
        `La búsqueda se ha recortado por el final a «${claves.matchedRef}»: lo de abajo es lo que ${criteria.contains ? 'contiene' : 'empieza por'} «${claves.matchedRef}», ` +
        `y la pantalla se lo avisa al usuario. Díselo tú también en tu línea, nombrando las dos: lo que pidió y a qué se ha recortado.`,
    );
  }
  lineas.push(cabeza);

  /*
   * Cada clave es una DESIGNACIÓN distinta (`F-254`): «6204» trae 6204, 6204-2RS, 6204-ZZ, 6204-C3… que
   * comparten medidas pero no son intercambiables. Se le dan separadas y se le prohíbe juntarlas.
   */
  lineas.push(
    ...claves.keys.map((k) => `${k.key} · ${k.offers === 1 ? '1 oferta' : `${quantityLabel(k.offers)} ofertas`}`),
  );
  if (claves.totalKeys > claves.keys.length) {
    const ocultas = claves.totalKeys - claves.keys.length;
    lineas.push(
      `AQUÍ SOLO VES las ${claves.keys.length} referencias con más ofertas; las otras ${ocultas} NO se te han mostrado y no puedes decir nada de ellas. ` +
        `La pantalla del usuario las enseña todas, en páginas de ${PART_KEYS_PAGE_SIZE}.`,
    );
  }
  lineas.push(
    'Cada referencia de esta lista es una designación DISTINTA (cambia la protección, el juego, la jaula o el material): ' +
      'no las sumes ni las presentes como un solo producto, y no digas que una sustituye a otra.',
  );

  /*
   * La referencia EXACTA que pidió, si existe: sus ofertas, para que «¿quién tiene más stock de 6205-2RS?» se
   * pueda contestar sin mezclar variantes. Solo esa clave, nunca las demás, y solo si no hubo recorte.
   */
  const exacta = !claves.truncated ? claves.keys.find((k) => k.key === buscada) : undefined;
  if (exacta) {
    const ofertas = await fetchOffers({
      orgId: ctx.profile.orgId,
      memberId: ctx.profile.id,
      criteria,
      selection: { kind: 'keys', keys: [exacta.key] },
      pageSize: 200,
    });
    /*
     * Por cantidad, como se midió contra Sonnet 5 (`F-258`): con más de 25 filas, «¿quién tiene más stock?» solo
     * se contesta bien si las de más stock están entre las que ve.
     */
    const porCantidad = [...ofertas.rows].sort((a, b) => b.quantity - a.quantity || a.id.localeCompare(b.id));
    const vistas = porCantidad.slice(0, MAX_FILAS);
    lineas.push(
      '',
      `Ofertas de la referencia exacta ${exacta.key} (SOLO de esa; las de las demás referencias de la lista NO se te muestran): ` +
        recorte(vistas.length, ofertas.total, 'oferta', 'ofertas'),
      /*
       * Lo que no ve, con su número (`vera.real` C04, 26-oct-2026): sin esta línea daba las marcas de la exacta
       * como si fueran las de toda la búsqueda.
       */
      ...(claves.totalKeys > 1
        ? [
            `Además hay ${claves.totalOffers - exacta.offers === 1 ? '1 oferta' : `${quantityLabel(claves.totalOffers - exacta.offers)} ofertas`} ` +
              `de las otras ${claves.totalKeys - 1 === 1 ? 'referencia' : `${quantityLabel(claves.totalKeys - 1)} referencias`} de la lista que NO se te muestran. ` +
              'Si hablas de marcas, empresas o cantidades, di que son solo de la referencia exacta y cuántas ofertas no has visto.',
          ]
        : []),
      deTerceros(vistas.map((r) =>
        [
          enLinea(r.partNumber),
          enLinea(r.brand),
          `${quantityLabel(r.quantity)} u`,
          // «plazo»: sin la palabra, «6 días» junto a «actualizada hace 16 días» se leía como frescura (`F-279`, B7).
          `plazo ${leadTimeLabel(r.leadTimeDays)}`,
          countryName(r.country),
          enLinea(r.orgName),
          `actualizada ${frescura(r.lastUploadAt)}`,
          ...(r.consulted ? ['YA CONSULTADA por tu organización'] : []),
        ].join(' · '),
      ).join('\n')),
    );

    /*
     * «¿Cuál es la más fresca?» (`F-279`, B7 turno 2): con el retorno correcto delante, Sonnet 5 invertía la
     * comparación 3 de 6 veces. Se le da la comparación hecha, sobre las filas que ve.
     */
    const edades = vistas.map((r) => ({ org: enLinea(r.orgName), dias: daysSince(r.lastUploadAt) }));
    if (edades.length >= 2) {
      const masFresca = Math.min(...edades.map((e) => e.dias));
      const masAntigua = Math.max(...edades.map((e) => e.dias));
      const orgsCon = (d: number) => [...new Set(edades.filter((e) => e.dias === d).map((e) => e.org))].join(', ');
      lineas.push(
        masFresca === masAntigua
          ? `Frescura: todas estas filas se actualizaron ${ageLabel(masFresca).toLowerCase()}.`
          : `Frescura: la más reciente es la de ${orgsCon(masFresca)} (${ageLabel(masFresca).toLowerCase()}) y la más antigua la de ${orgsCon(masAntigua)} (${ageLabel(masAntigua).toLowerCase()}). Menos días = más fresca.`,
      );
    }
    lineas.push(
      // Los avisos finales no son de cortesía: sin ellos, el modelo lee la ausencia de una columna como un hecho
      // —«es gratis», «nadie ha preguntado», «estas son las mejores»— y lo dice con aplomo.
      'Ninguna de estas filas incluye condiciones económicas: eso se negocia cifrado dentro de un hilo.',
      'Las filas que no llevan «YA CONSULTADA» son las que tu organización todavía no ha consultado.',
      'Este orden no es un ranking de idoneidad. Si eliges unas cuantas para recomendar, di cuántas había y con qué criterio has elegido.',
      'Estas filas te llegan ordenadas por cantidad, de más a menos. El usuario todavía no las ve: verá las ofertas cuando marque la referencia en la lista, y entonces irán de la más reciente a la más antigua.',
    );
  } else {
    lineas.push(
      /*
       * «no tienes ofertas de ninguna» se leía como «no hay stock» (`vera.real` D1, 26-oct-2026): lo que falta es
       * que la herramienta se las pase, no que existan.
       */
      `Con estos filtros no hay ninguna referencia que sea exactamente «${buscada}»${claves.truncated ? '' : ' entre las que ves'}, ` +
        'así que aquí no se te muestra ninguna oferta. Eso NO quiere decir que no haya stock: las ofertas de la lista existen, pero solo las ve el usuario al marcar la referencia. ' +
        'Si te preguntan quién tiene stock, cantidades o empresas, di que hay que marcar la referencia en la lista para verlas, o búscala exacta.',
    );
  }

  lineas.push('', pantalla);
  return { content: lineas.join('\n'), isError: false };
}

async function consultarMiInventario(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const filtroCrudo = texto(input, 'filtro').toLowerCase();
  if (filtroCrudo && !(FILTERS as readonly string[]).includes(filtroCrudo)) {
    return {
      content: `No existe el filtro «${filtroCrudo}». Los que hay son: ${FILTERS.join(', ')}.`,
      isError: true,
    };
  }
  const filter = (filtroCrudo || 'todos') as Filter;

  const busqueda = texto(input, 'referencia');

  /*
   * Decisión del PO del 14-oct-2026: si la respuesta es una LISTA de líneas, se enseña en Inventario
   * con el mismo filtro y la misma búsqueda (la pantalla tiene exactamente los mismos), y VERA contesta
   * en una línea. Si es un número o un sí/no, no se mueve la pantalla: el usuario puede estar en un hilo.
   * Lo decide el modelo con `mostrar_en_pantalla`; por defecto, no se mueve.
   */
  const mostrar = campo(input, 'mostrar_en_pantalla') === true;
  const enPantalla = mostrar && ctx.showInventory !== undefined;
  if (enPantalla) ctx.showInventory!({ filter, search: busqueda });

  const page = await fetchPage({
    orgId: ctx.profile.orgId,
    filter,
    search: busqueda,
    page: 1,
  });

  const filas = page.lines
    .slice(0, MAX_FILAS)
    .map((l) =>
      [
        l.partNumber,
        l.brand,
        `${quantityLabel(l.quantity)} u`,
        l.status,
        // Misma revisión que arriba: "¿qué tengo que actualizar?" es LA pregunta
        // de quien mira su propio inventario, y `lastUploadAt` ya venía en la
        // línea. Sin él, el modelo solo puede callarse o estimar.
        `actualizada ${frescura(l.lastUploadAt)}`,
      ].join(' · '),
    );

  return {
    content: [
      /*
       * ⚠ EL RECUENTO SIN DECIR SOBRE QUÉ SE HA CONTADO ES UN HUECO (`F-102`).
       * "14 líneas" no significa lo mismo con el filtro `todos` que con
       * `publicados`, y cuando el modelo redacta la respuesta ya no tiene
       * delante con qué argumentos llamó: puede decir "tienes 14 líneas" de un
       * recuento que era solo de las publicadas. Se dice aquí, que es donde se
       * sabe.
       */
      `Esto es tu propio inventario, filtro «${filter}»${busqueda ? ` y búsqueda «${busqueda}»` : ''}. El recuento de abajo es SOLO de lo que cumple ese filtro.`,
      recorte(filas.length, page.total, 'línea', 'líneas'),
      ...filas,
      enPantalla
        ? 'Esto ha llevado al usuario a la pantalla Inventario con ese filtro y esa búsqueda puestos: ya ve las líneas. ' +
          'NO las repitas: contesta en una línea con el recuento, o con lo que te haya preguntado.'
        : mostrar
          ? 'No se ha podido abrir Inventario desde aquí: la pantalla no se ha movido, así que tu respuesta es lo único que verá. Sé breve.'
          : 'La pantalla no se ha movido: tu respuesta es lo único que el usuario verá de esto. Contesta lo que te ha preguntado, sin listar más de lo necesario.',
    ].join('\n'),
    isError: false,
  };
}

async function listarMisHilos(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const page = await fetchThreadPage({
    orgId: ctx.profile.orgId,
    search: texto(input, 'contraparte'),
    page: 1,
    reference: texto(input, 'referencia') || undefined,
  });

  /*
   * ⚠ AQUÍ NO SE PIDE NI SE PINTA CONTENIDO, Y ES LA MITAD DEL PRODUCTO.
   * `ThreadSummary` ya es metadata-only por construcción (`threads.ts`: la vista
   * previa nunca muestra contenido descifrado), así que lo único que hay que no
   * hacer es añadirlo. `leaksCiphertext` comprueba que sigue siendo verdad.
   */
  /*
   * ⚠ LA DIRECCIÓN DEL ÚLTIMO ELEMENTO VA EN LA FILA, Y NO ES ADORNO (`F-102`).
   * Sin ella, el único indicio que le quedaba al modelo era el estado del hilo,
   * y afirmó —con datos por lo demás correctos y con todo el aplomo— que el
   * usuario tenía dos hilos «que requieren tu atención», incluyendo una CONSULTA
   * que había enviado él mismo. Quién envió el último elemento es lo que decide
   * de quién es el turno; el estado, por sí solo, no lo dice.
   */
  /*
   * Desde `0080` un MENSAJE puede llevar `part_number`/`brand` como ETIQUETA: dice de qué referencia se
   * habla, pero no es una consulta ni una oferta. Con «MENSAJE sobre 6205-2RS» a secas el modelo tiene
   * todo para contar una negociación que no existe (riesgo #1), así que la fila lo dice.
   */
  const referenciaDe = (type: ItemType, partNumber: string | null, brand: string | null) => {
    if (!partNumber) return '';
    const ref = `${enLinea(partNumber)}${brand ? ` (${enLinea(brand)})` : ''}`;
    return type === 'MENSAJE' ? ` etiquetado con ${ref} (${MENSAJE_ETIQUETADO})` : ` sobre ${ref}`;
  };
  const filas = page.threads.slice(0, MAX_FILAS).map((t) => {
    const ultimo = t.lastItem
      ? `último: ${t.lastItem.type}` +
        referenciaDe(t.lastItem.type, t.lastItem.partNumber, null) +
        `, ${t.lastItem.isOwn ? 'lo enviaste tú' : `lo envió ${enLinea(t.counterpartyName)}`}`
      : 'sin elementos';
    // F-027 a: sin leer para quien pregunta. Si no se pudo saber, no se dice nada (ni «todo leído»).
    const sinLeer = t.unread === undefined ? [] : [t.unread > 0 ? `${t.unread} sin leer` : 'nada sin leer'];
    /*
     * `vera-circles#1`: el ámbito de cada hilo, como en la lista de Hilos. Un hilo de un círculo del que la empresa
     * salió no llega aquí: la RLS (`app.circle_access`) ya no lo sirve.
     */
    const ambito = t.scope
      ? t.scope.circleId === null
        ? 'ámbito: mercado'
        : `ámbito: círculo «${enLinea(t.scope.label)}»${t.readOnly ? ' (solo lectura)' : ''}`
      : null;
    const base = [
      enLinea(t.counterpartyName),
      countryName(t.counterpartyCountry),
      ...(ambito ? [ambito] : []),
      t.state,
      ultimo,
      ...sinLeer,
    ].join(' · ');
    if (!t.referenceMatches || t.referenceMatches.length === 0) return base;
    // Búsqueda por referencia: se dicen TODOS los elementos que la llevan, no
    // solo el último (un hilo puede tener varias referencias).
    const coincidencias = t.referenceMatches
      .map(
        (m) =>
          `${m.type}${m.state ? ` ${m.state}` : ''}${referenciaDe(m.type, m.partNumber, m.brand) || ' sobre —'}, ${
            m.isOwn ? 'lo enviaste tú' : 'lo envió la contraparte'
          }`,
      )
      .join('; ');
    return `${base} · con esa referencia: ${coincidencias}`;
  });

  return {
    content: [
      recorte(filas.length, page.total, 'negociación', 'negociaciones'),
      ...(filas.length ? [deTerceros(filas.join('\n'))] : []),
      /*
       * El nombre del estado empuja al error por sí mismo, así que se desactiva
       * aquí: `CON CONSULTA PENDIENTE` describe el hilo, no de quién es el turno.
       */
      'El estado describe el hilo, no de quién es el turno: «CON CONSULTA PENDIENTE» significa ' +
        'que hay una consulta esperando respuesta, la enviara quien la enviara. Quién tiene que ' +
        'responder se deduce SOLO de quién envió el último elemento, que va dicho en cada fila.',
      'Solo metadatos: el contenido de estos hilos va cifrado y no se puede leer desde aquí.',
      // La lista de Hilos no filtra por referencia ni por turno: no hay pantalla que enseñe esto, así
      // que aquí el texto SÍ es la respuesta (decisión del PO, 14-oct-2026). Breve, no un volcado.
      'La pantalla no se ha movido y la lista de Hilos no puede enseñar esto filtrado: tu respuesta es lo único que verá. Contesta solo lo que te ha preguntado, una línea por hilo como mucho.',
    ].join('\n'),
    isError: false,
  };
}

/**
 * Un entero positivo EXACTO, o `null`. A diferencia de `entero`, no trunca: «2,5» o 300.5 son un dato
 * que el modelo ha entendido mal, y redondearlo a 2 o a 300 es escribir una cifra que nadie dijo.
 */
function enteroPositivo(input: unknown, clave: string): number | null {
  const v = campo(input, clave);
  if (typeof v === 'number' && Number.isInteger(v) && v > 0) return v;
  if (typeof v === 'string' && /^\d+$/.test(v.trim()) && Number(v.trim()) > 0) return Number(v.trim());
  return null;
}

/** ¿Vino el campo con algo? (para distinguir «no lo dijo» de «lo dijo mal»). */
function presente(input: unknown, clave: string): boolean {
  const v = campo(input, clave);
  return v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '');
}

const SIN_HILO: ToolResult = {
  content:
    'No hay ningún hilo abierto en pantalla, así que no hay formulario donde preparar nada. No inventes ' +
    'a qué empresa se refiere: dile que abra el hilo con ella (puedes llevarle a Hilos con la herramienta navegar).',
  isError: true,
};

/** «en el hilo con X» con la empresa que está en pantalla (F-285); sin nombre, sin inventarlo. */
function enHiloCon(ctx: ToolContext): string {
  const nombre = enLinea(ctx.threadCounterparty);
  return nombre
    ? `en el hilo con ${nombre}, que es el que está abierto en pantalla (si en la conversación se habló de otra empresa, manda este)`
    : 'en el hilo abierto en pantalla';
}

function prepararConsulta(input: unknown, ctx: ToolContext): ToolResult {
  if (!ctx.threadOpen) return SIN_HILO;

  const referencia = texto(input, 'referencia');
  if (!referencia) {
    return { content: 'Falta la referencia. Pregúntale al usuario sobre cuál quiere consultar; no la supongas.', isError: true };
  }
  const cantidad = enteroPositivo(input, 'cantidad');
  if (cantidad === null) {
    return {
      content:
        'Falta la cantidad, o no es un entero positivo. Es obligatoria y tiene que ser la que dijo el usuario: ' +
        'pregúntasela. No la supongas ni propongas una (tampoco la de stock).',
      isError: true,
    };
  }
  const notas = texto(input, 'notas');
  if (notas.length > NOTES_MAX) {
    return { content: `Las notas pasan de ${NOTES_MAX} caracteres. Acórtalas o déjalas fuera.`, isError: true };
  }
  const marca = texto(input, 'marca');

  ctx.prepareDraft({ kind: 'consulta', reference: referencia, brand: marca, quantity: cantidad, notes: notas || null });
  return {
    content: [
      `Formulario de consulta abierto ${enHiloCon(ctx)}: referencia ${referencia}${marca ? ` (${marca})` : ''}, cantidad ${cantidad}${notas ? ', y notas' : ''}.`,
      'NO está enviada: el usuario tiene que revisarla y pulsar «Enviar consulta».',
      'Si la referencia no coincide con una sola línea publicada de esa empresa, antes verá un selector para elegirla: no sabes cuál de los dos casos ha ocurrido, así que no lo afirmes.',
      'Díselo en una o dos frases —qué has rellenado— y pídele que lo revise antes de enviar. No digas que la has enviado.',
    ].join('\n'),
    isError: false,
  };
}

/**
 * Resumir: VERA recibe el texto del hilo abierto y lo resume SOLO si el usuario lo pidió. El foro es texto
 * plano visible para todos los miembros (spec `vera-drafting-and-summary`), así que no hay nada que descifrar
 * ni que ocultar; el límite es de tamaño, no de privacidad.
 */
async function resumirHiloForo(ctx: ToolContext): Promise<ToolResult> {
  if (!ctx.forumThreadId || !ctx.readForumThread) {
    return {
      content: 'No hay ningún hilo del Foro abierto en pantalla. Pídele que abra el hilo que quiere resumir.',
      isError: true,
    };
  }
  const hilo = await ctx.readForumThread(ctx.forumThreadId);
  const lineas = hilo.posts.slice(0, FORUM_POSTS_MAX).map((p) => `[${enLinea(p.author)} · ${p.date}] ${enBloque(p.body)}`);
  let texto = lineas.join('\n\n');
  if (texto.length > FORUM_TEXT_MAX) texto = texto.slice(0, FORUM_TEXT_MAX) + '\n\n[texto recortado por longitud]';
  const recortadas = hilo.posts.length > FORUM_POSTS_MAX ? ` Solo se incluyen las primeras ${FORUM_POSTS_MAX}.` : '';
  return {
    content: `Hilo «${enLinea(hilo.title)}», ${hilo.posts.length} publicaciones.${recortadas} Resume solo lo que pidió el usuario:\n\n${deTerceros(texto)}`,
    isError: false,
  };
}

/**
 * Redactar: VERA deja un borrador en el formulario de hilo nuevo de la categoría abierta. No publica nada;
 * el usuario lo revisa y pulsa «Publicar hilo» (spec: el hilo no se crea hasta la confirmación explícita).
 */
function prepararHiloForo(input: unknown, ctx: ToolContext): ToolResult {
  if (!ctx.forumCategorySlug || !ctx.prepareForumDraft) {
    return {
      content:
        'No hay una categoría del Foro abierta en pantalla. Pídele que abra la categoría donde quiere publicar y vuelve a pedírselo.',
      isError: true,
    };
  }
  const titulo = texto(input, 'titulo');
  const cuerpo = texto(input, 'cuerpo');
  if (!newThreadValid(titulo, cuerpo)) {
    return {
      content:
        `El título tiene que tener entre ${NEW_THREAD_TITLE_MIN} y ${NEW_THREAD_TITLE_MAX} caracteres y el cuerpo ` +
        `entre ${NEW_THREAD_BODY_MIN} y ${NEW_THREAD_BODY_MAX}. Corrígelo antes de preparar el hilo.`,
      isError: true,
    };
  }
  ctx.prepareForumDraft({ title: titulo, body: cuerpo });
  return {
    content: [
      `Formulario de hilo nuevo abierto con el título «${titulo}» y el cuerpo redactado.`,
      'NO está publicado: el usuario tiene que revisarlo y pulsar «Publicar hilo».',
      'Díselo en una frase y pídele que lo revise antes de publicar. No digas que lo has publicado.',
    ].join('\n'),
    isError: false,
  };
}

function prepararOferta(input: unknown, ctx: ToolContext): ToolResult {
  if (!ctx.threadOpen) return SIN_HILO;

  const referencia = texto(input, 'referencia');
  const marca = texto(input, 'marca');

  let cantidad: number | null = null;
  if (presente(input, 'cantidad')) {
    cantidad = enteroPositivo(input, 'cantidad');
    if (cantidad === null) {
      return { content: 'La cantidad no es un entero positivo. Pregúntale al usuario cuántas unidades ofrece; no la redondees.', isError: true };
    }
  }

  let plazo: number | null = null;
  if (presente(input, 'plazo_dias')) {
    plazo = enteroPositivo(input, 'plazo_dias');
    if (plazo === null || plazo > LEAD_TIME_MAX_DAYS) {
      return { content: 'El plazo no es un número de días entero y razonable. Pregúntale al usuario el plazo en días.', isError: true };
    }
  }

  let divisa: string | null = null;
  if (presente(input, 'divisa')) {
    const d = texto(input, 'divisa').toUpperCase();
    if (!(OFFER_CURRENCIES as readonly string[]).includes(d)) {
      return { content: `Divisa no admitida: ${OFFER_CURRENCIES.join(', ')}. Pregúntale al usuario en cuál ofrece.`, isError: true };
    }
    divisa = d;
  }

  const notas = texto(input, 'notas');
  if (notas.length > NOTES_OFFER_MAX) {
    return { content: `Las notas pasan de ${NOTES_OFFER_MAX} caracteres. Acórtalas o déjalas fuera.`, isError: true };
  }

  ctx.prepareDraft({
    kind: 'oferta',
    reference: referencia,
    brand: marca,
    quantity: cantidad,
    leadTimeDays: plazo,
    currency: divisa,
    notes: notas || null,
  });

  const rellenado = [
    referencia ? `referencia ${referencia}${marca ? ` (${marca})` : ''}` : null,
    cantidad !== null ? `cantidad ${cantidad}` : null,
    plazo !== null ? `plazo ${plazo} días` : null,
    divisa ? `divisa ${divisa}` : null,
    notas ? 'notas' : null,
  ].filter((x): x is string => x !== null);

  return {
    content: [
      `Formulario de oferta abierto ${enHiloCon(ctx)}${rellenado.length ? `. Rellenado: ${rellenado.join(', ')}` : ', sin ningún campo rellenado'}.`,
      'NO está enviada: el usuario tiene que revisarla y pulsar «Enviar oferta».',
      'EL PRECIO UNITARIO ESTÁ VACÍO A PROPÓSITO y lo escribe siempre el usuario: no se rellena desde aquí. ' +
        'Si te lo dijo, repítelo en tu respuesta para que lo teclee; no propongas, sugieras, calcules ni completes ninguna cifra de precio.',
      'Díselo en una o dos frases —qué has rellenado y que falta el precio— y pídele que lo revise antes de enviar. No digas que la has enviado.',
    ].join('\n'),
    isError: false,
  };
}

const ESTADOS_PEDIDO: Record<string, OrderStatus> = {
  'en curso': 'EN_CURSO',
  en_curso: 'EN_CURSO',
  entregado: 'ENTREGADO',
  cancelado: 'CANCELADO',
  devuelto: 'DEVUELTO',
};

/**
 * Los pedidos del usuario, SOLO con lo que viaja en claro (`add-purchase-orders` 5.1; design §7; T-45): papel,
 * empresa, referencia y marca, cantidad, estado, fecha y los tres números. Ni precio, ni importe, ni divisa, ni
 * condiciones, ni adjuntos: van cifrados y esta herramienta ni los pide (`orderMetadataRows` no descifra).
 */
async function listarMisPedidos(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const estadoTexto = texto(input, 'estado').toLowerCase();
  const estado = estadoTexto ? ESTADOS_PEDIDO[estadoTexto] : undefined;
  if (estadoTexto && !estado) {
    return {
      content: `«${estadoTexto}» no es un estado de pedido. Los que hay: En curso, Entregado, Cancelado, Devuelto.`,
      isError: true,
    };
  }
  const contraparte = texto(input, 'contraparte').toLowerCase();
  const referencia = texto(input, 'referencia').toLowerCase();
  const numero = texto(input, 'numero').toLowerCase();

  const todas = await orderMetadataRows(ctx.profile.orgId);
  const filas = todas.filter(
    (o) =>
      (!estado || o.status === estado) &&
      (!contraparte || o.counterpartyName.toLowerCase().includes(contraparte)) &&
      (!referencia || o.partNumber.toLowerCase().includes(referencia)) &&
      (!numero ||
        [o.customerOrderNumber, o.shipmentNumber, o.returnNumber].some((n) => !!n && n.toLowerCase().includes(numero))),
  );

  const lineas = filas.slice(0, MAX_FILAS).map((o) =>
    [
      o.role === 'CLIENTE' ? `compra a ${enLinea(o.counterpartyName)}` : `venta a ${enLinea(o.counterpartyName)}`,
      `${enLinea(o.partNumber)} (${enLinea(o.brand)})`,
      o.quantity === null ? 'cantidad no indicada' : `${o.quantity} uds`,
      ORDER_STATUS_LABEL[o.status],
      `del ${o.createdAt.slice(0, 10)}`,
      o.customerOrderNumber ? `Nº de pedido ${enLinea(o.customerOrderNumber)}` : 'sin Nº de pedido',
      o.shipmentNumber ? `Envío número ${enLinea(o.shipmentNumber)}` : 'sin Envío número',
      ...(o.returnNumber ? [`devolución ${enLinea(o.returnNumber)}`] : []),
    ].join(' · '),
  );

  return {
    content: [
      recorte(lineas.length, filas.length, 'pedido', 'pedidos', 'Ningún'),
      ...(lineas.length ? [deTerceros(lineas.join('\n'))] : []),
      'Solo metadatos: el precio, el importe, la divisa, las condiciones y los adjuntos de los pedidos van cifrados y NO los tienes. Si te preguntan por un precio o un importe, di «no tengo ese dato» y que lo vea en la pantalla Pedidos.',
      'Ninguna herramienta cambia un pedido: si el usuario quiere marcarlo, cancelarlo o poner un número, que lo haga él en la ficha.',
    ].join('\n'),
    isError: false,
  };
}

/** Cómo se le dice a VERA cada estado del precio de socio. Nunca un importe (`circle-price-vera`, T-45). */
const ESTADO_PRECIO: Record<MemberPriceState, string> = {
  price: 'con precio de socio vigente (se puede pedir desde Comprando)',
  stale: 'precio pendiente de actualizar',
  none: 'sin precio en este círculo',
};

/**
 * `circle-price-vera` (`add-trade-circles` 5.1): si las líneas de una referencia que tienen las socias del usuario
 * llevan precio de socio en cada círculo compartido. Descifra en el navegador, como la columna «Precio de socio»
 * de Comprando (`member-prices.ts`), y de ahí solo sale el ESTADO: el importe, la divisa, el cifrado y la clave no
 * llegan nunca al retorno (ADR-005 D-11, ADR-003 D-6, T-45). No mueve la pantalla.
 */
async function estadoPrecioSocio(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const dicha = texto(input, 'referencia').trim();
  const ref = normalizeRef(dicha);
  const marca = texto(input, 'marca').toUpperCase();
  if (!ref) {
    return {
      content: 'Falta la referencia. No la deduzcas: pregúntale al usuario de qué referencia quiere saber el precio de socio.',
      isError: true,
    };
  }
  const keyPair = currentKeyPair();
  if (!keyPair) {
    return {
      content:
        'No se puede comprobar el precio de socio: la clave de cifrado no está lista en esta sesión. Díselo así; no supongas si hay precio o no.',
      isError: false,
    };
  }

  const criteria: PartSearchCriteria = { ...criteriaFromInput({}), ref, contains: false };
  const page = await fetchOffers({
    orgId: ctx.profile.orgId,
    memberId: ctx.profile.id,
    criteria,
    selection: { kind: 'all', matchedRef: ref },
    page: 1,
    pageSize: 100,
  });
  const lineas = page.rows.filter((r) => !marca || r.brand.toUpperCase() === marca);
  const ambitos = await loadInquiryScopes(supabase, lineas.map((l) => l.id));
  const deSocias = lineas.filter((l) => (ambitos.get(l.id)?.circles.length ?? 0) > 0);
  if (deSocias.length === 0) {
    return {
      content:
        `Ninguna empresa con la que el usuario comparte círculo tiene líneas de «${dicha}»${marca ? ` de ${marca}` : ''} ` +
        'en lo que se puede ver: no hay precio de socio que comprobar. Las ofertas de mercado no tienen precio de socio.',
      isError: false,
    };
  }

  const precios = await loadMemberPrices(supabase, {
    me: { memberId: ctx.profile.id, orgId: ctx.profile.orgId, keyPair },
    lines: deSocias,
    scopes: ambitos,
  });
  const filas = deSocias.slice(0, MAX_FILAS).map((l) => {
    const celdas = precios.get(l.id) ?? [];
    const estados = celdas.length
      ? celdas.map((c) => `círculo «${enLinea(c.circleName)}»: ${ESTADO_PRECIO[c.state]}`).join('; ')
      : 'no se ha podido comprobar';
    return `${enLinea(l.orgName)} · ${enLinea(l.partNumber)} (${enLinea(l.brand)}) · ${estados}`;
  });
  return {
    content: [
      recorte(filas.length, deSocias.length, 'línea de socia', 'líneas de socias'),
      deTerceros(filas.join('\n')),
      ...(page.total > page.rows.length
        ? [
            `Solo se han comprobado las ${page.rows.length} primeras líneas de «${dicha}» de las ${page.total} que hay: puede haber más de socias. Dilo si importa.`,
          ]
        : []),
      'Solo el ESTADO del precio: el importe no lo tienes y no lo puedes saber desde aquí. Si te lo piden, di que no ' +
        'tienes ese dato y que lo ven en Comprando, en la columna «Precio de socio».',
      'La pantalla no se ha movido: tu respuesta es lo único que verá. Una línea por empresa como mucho.',
    ].join('\n'),
    isError: false,
  };
}

async function navegar(input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const destino = texto(input, 'pantalla');
  const pais = texto(input, 'pais');
  const buscar = texto(input, 'buscar');
  if (!destino) {
    return { content: 'Falta la pantalla de destino.', isError: true };
  }
  if (!(SCREENS as readonly string[]).includes(destino)) {
    /*
     * `navIndexOf` devuelve 0 —Panel— para cualquier etiqueta que no encuentre,
     * y `Contacto` SÍ está en el menú. Sin este corte, "llévame a Contacto"
     * aterrizaría en Panel y VERA diría que ya está: un recorte silencioso
     * contado con aplomo. El mensaje distingue Contacto (existe en el menú, no
     * está construida) de un nombre que no es ninguna pantalla.
     */
    return {
      content:
        destino === 'Contacto'
          ? `«Contacto» está en el menú pero todavía no está construida. A las que puedes llevar: ${SCREENS.join(', ')}.`
          : `«${destino}» no es una pantalla a la que puedas llevar al usuario. Las que hay: ${SCREENS.join(', ')}.`,
      isError: true,
    };
  }
  if (pais) {
    // `directory-access-from-vera`: "las organizaciones de Polonia" -> el Directorio con el país puesto.
    if (destino !== 'Empresas') {
      return {
        content: 'El filtro de país solo vale con la pantalla Empresas (el Directorio). La pantalla no se ha movido.',
        isError: true,
      };
    }
    const code = pais.toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      return {
        content: `«${pais}» no es un código de país: pasa el código ISO de dos letras (PL para Polonia, DE para Alemania). La pantalla no se ha movido.`,
        isError: true,
      };
    }
    // Solo se filtra por un país que tenga organizaciones: otro dejaría una tabla vacía que VERA no vería
    // y que contaría como "no hay" sin saberlo. Los países salen de la base, igual que el desplegable.
    const disponibles = await fetchDirectoryCountries();
    const encontrado = disponibles.find((c) => c.code === code);
    if (!encontrado) {
      return {
        content:
          `En el Directorio no hay ninguna organización de ${code}. La pantalla no se ha movido. ` +
          `Países con organizaciones: ${disponibles.map((c) => `${c.label} (${c.code})`).join(', ') || 'ninguno'}.`,
        isError: false,
      };
    }
    if (!ctx.showDirectory) {
      ctx.navigate('Empresas');
      return {
        content: `Abierta la pantalla Empresas, pero NO se ha podido dejar filtrada por ${encontrado.label}: el usuario verá el Directorio entero. Díselo y que use el desplegable de país.`,
        isError: false,
      };
    }
    ctx.showDirectory({ country: code });
    return {
      content: `Abierta la pantalla Empresas con el filtro de país ${encontrado.label} (${code}) puesto: el usuario ya ve la tabla filtrada. No cuentes ni nombres organizaciones: no las has visto.`,
      isError: false,
    };
  }
  if (buscar) {
    // `vera-orders#3`: «enséñame el pedido PO-77-118» -> Pedidos con ese número en el buscador.
    if (destino !== 'Pedidos') {
      return {
        content: `'buscar' solo vale con la pantalla Pedidos. La pantalla no se ha movido.`,
        isError: true,
      };
    }
    if (!ctx.showOrders) {
      ctx.navigate('Pedidos');
      return {
        content: `Abierta la pantalla Pedidos, pero NO se ha podido poner «${buscar}» en el buscador. Díselo y que lo escriba él.`,
        isError: false,
      };
    }
    ctx.showOrders({ query: buscar });
    return {
      content: `Abierta la pantalla Pedidos con «${buscar}» en el buscador (busca en empresa, referencia, marca y números). No digas qué pedidos salen: no los has visto.`,
      isError: false,
    };
  }
  // NAVEGACIÓN va sin confirmación (`spec.md:205`): es reversible.
  ctx.navigate(destino as Screen);
  return { content: `Abierta la pantalla ${destino}.`, isError: false };
}

// -----------------------------------------------------------------------------
// Despacho
// -----------------------------------------------------------------------------

export async function runTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
): Promise<ToolResult> {
  try {
    switch (name) {
      case 'buscar_en_catalogo':
        return await buscarEnCatalogo(input, ctx);
      case 'consultar_mi_inventario':
        return await consultarMiInventario(input, ctx);
      case 'listar_mis_hilos':
        return await listarMisHilos(input, ctx);
      case 'listar_mis_pedidos':
        return await listarMisPedidos(input, ctx);
      case 'estado_precio_socio':
        return await estadoPrecioSocio(input, ctx);
      case 'navegar':
        return await navegar(input, ctx);
      case 'preparar_consulta':
        return prepararConsulta(input, ctx);
      case 'preparar_oferta':
        return prepararOferta(input, ctx);
      case 'resumir_hilo_foro':
        return await resumirHiloForo(ctx);
      case 'preparar_hilo_foro':
        return prepararHiloForo(input, ctx);
      default:
        /*
         * Un nombre que no existe se dice tal cual. La tentación es responder
         * algo vacío y dejar que el modelo siga; el resultado de eso es que
         * VERA rellena el hueco, que es exactamente el riesgo #1.
         */
        return { content: `La herramienta «${name}» no existe.`, isError: true };
    }
  } catch (e) {
    // Un fallo de red o de RLS vuelve COMO FALLO. Devolver vacío le haría
    // indistinguible de "no hay resultados", y sobre eso VERA respondería con
    // aplomo que no hay nada.
    const motivo = e instanceof Error ? e.message : String(e);
    return { content: `No se ha podido consultar: ${motivo}`, isError: true };
  }
}
