import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MemberProfile } from './session';
import { TOOL_NAMES, runTool, type Screen, type ToolContext } from './vera-tools';

/**
 * Círculos en VERA (`add-trade-circles` 5.2): `vera-circles` (ámbito en `listar_mis_hilos`, navegar a Socios, nada
 * cifrado hacia el modelo) y `circle-price-vera` (`estado_precio_socio`: el estado, nunca el precio; T-45).
 * Cliente LLM, Supabase y la capa de datos mockeados (`CLAUDE.md` §5). Los mocks devuelven, además de lo que
 * toca, CENTINELAS (importe, divisa, cifrado, clave envuelta) como si el servidor o el descifrado los hubiera
 * colado: ninguno puede llegar al retorno de las herramientas.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
const TOOLS_JSON = resolve(aqui, '../../../supabase/functions/vera/tools.json');

const PERFIL: MemberProfile = {
  id: 'member-beta',
  email: 'beta@bearingworld.io',
  fullName: 'Beta Uno',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'org-beta',
  orgName: 'Beta Lager',
  orgCountry: 'DE',
};

const S = {
  importe: 1234.56,
  importeTxt: '1234.56',
  divisa: 'ZZQ',
  cifrado: 'SENTINELA_PRICE_CIPHERTEXT_618',
  iv: 'SENTINELA_PRICE_IV_729',
  clave: 'SENTINELA_WRAPPED_KEY_830',
  secreta: 'SENTINELA_SECRET_KEY_941',
};

const fetchOffers = vi.fn();
const fetchThreadPage = vi.fn();
const loadInquiryScopes = vi.fn();
const loadMemberPrices = vi.fn();
let llavero: unknown = { publicKey: 'pk', secretKey: S.secreta };

vi.mock('./part-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./part-search')>()),
  fetchOffers: (...a: unknown[]) => fetchOffers(...a),
}));
vi.mock('./threads', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./threads')>()),
  fetchThreadPage: (...a: unknown[]) => fetchThreadPage(...a),
}));
vi.mock('./inquiry-scopes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./inquiry-scopes')>()),
  loadInquiryScopes: (...a: unknown[]) => loadInquiryScopes(...a),
}));
vi.mock('./member-prices', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./member-prices')>()),
  loadMemberPrices: (...a: unknown[]) => loadMemberPrices(...a),
}));
vi.mock('./keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./keys')>()),
  currentKeyPair: () => llavero,
}));
vi.mock('./orders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./orders')>()),
  orderMetadataRows: async () => [],
}));
vi.mock('./supabase', () => ({
  supabase: { from: vi.fn(() => ({})), rpc: vi.fn(), auth: { getSession: vi.fn() } },
}));

let navegadoA: Screen[] = [];
function contexto(): ToolContext {
  return {
    profile: PERFIL,
    navigate: (s) => navegadoA.push(s),
    setCriteria: () => {},
    threadOpen: false,
    prepareDraft: () => {},
  };
}

// -----------------------------------------------------------------------------
// listar_mis_hilos: el ámbito
// -----------------------------------------------------------------------------

function hilo(over: Record<string, unknown>) {
  return {
    id: 't',
    counterpartyName: 'Alpha Rodamientos',
    counterpartyCountry: 'ES',
    state: 'CON OFERTA PENDIENTE',
    lastItemAt: '2026-12-10T09:00:00Z',
    lastItem: { type: 'OFERTA', partNumber: '6205-2RS', isOwn: false },
    ...over,
    // Lo que no debería estar y se cuela:
    content_ciphertext: S.cifrado,
    wrapped_key: S.clave,
  };
}

beforeEach(() => {
  navegadoA = [];
  llavero = { publicKey: 'pk', secretKey: S.secreta };
  fetchOffers.mockReset();
  fetchThreadPage.mockReset();
  loadInquiryScopes.mockReset();
  loadMemberPrices.mockReset();
});

describe('vera-circles#1 · listar_mis_hilos dice el ámbito', () => {
  it('mercado, círculo y círculo de solo lectura, cada uno en su fila', async () => {
    fetchThreadPage.mockResolvedValue({
      threads: [
        hilo({ id: 't1', counterpartyName: 'Anadolu Rulman', scope: { circleId: null, label: 'Mercado' } }),
        hilo({ id: 't2', counterpartyName: 'Alpha Rodamientos', scope: { circleId: 'c-norte', label: 'Norte' }, readOnly: false }),
        hilo({ id: 't3', counterpartyName: 'Gamma Cuscinetti', scope: { circleId: 'c-sur', label: 'Sur' }, readOnly: true }),
      ],
      total: 3,
    });
    const r = await runTool('listar_mis_hilos', {}, contexto());
    expect(r.isError).toBe(false);
    const filas = r.content.split('\n');
    const de = (n: string) => filas.find((f) => f.startsWith(n))!;
    expect(de('Anadolu Rulman')).toContain('ámbito: mercado');
    expect(de('Alpha Rodamientos')).toContain('ámbito: círculo «Norte»');
    expect(de('Alpha Rodamientos')).not.toContain('solo lectura');
    expect(de('Gamma Cuscinetti')).toContain('ámbito: círculo «Sur» (solo lectura)');
    // El de mercado nunca lleva «solo lectura» ni nombre de círculo.
    expect(de('Anadolu Rulman')).not.toContain('círculo');
  });

  it('un hilo sin ámbito conocido no inventa uno', async () => {
    fetchThreadPage.mockResolvedValue({ threads: [hilo({})], total: 1 });
    const r = await runTool('listar_mis_hilos', {}, contexto());
    expect(r.content).toContain('Alpha Rodamientos');
    expect(r.content).not.toContain('ámbito');
  });

  it('solo dice lo que le llega: un hilo de un círculo que la RLS ya no sirve no aparece', async () => {
    fetchThreadPage.mockResolvedValue({
      threads: [hilo({ id: 't1', scope: { circleId: 'c-norte', label: 'Norte' } })],
      total: 1,
    });
    const r = await runTool('listar_mis_hilos', {}, contexto());
    expect(r.content).toContain('1 negociación');
    expect(r.content).not.toContain('Sur');
  });

  it('T-45 · el retorno no lleva cifrado ni clave envuelta', async () => {
    fetchThreadPage.mockResolvedValue({
      threads: [hilo({ scope: { circleId: 'c-norte', label: 'Norte' }, readOnly: true })],
      total: 1,
    });
    const r = await runTool('listar_mis_hilos', {}, contexto());
    expect(r.content).toContain('ámbito: círculo «Norte»'); // ancla positiva
    for (const s of [S.cifrado, S.clave, S.secreta, 'price_ciphertext', 'wrapped_key', 'content_ciphertext']) {
      expect(r.content).not.toContain(s);
    }
  });
});

// -----------------------------------------------------------------------------
// navegar a Socios
// -----------------------------------------------------------------------------

describe('vera-circles#3 · navegar a Socios', () => {
  it('abre Socios sin confirmación y llama a ctx.navigate', async () => {
    const r = await runTool('navegar', { pantalla: 'Socios' }, contexto());
    expect(r.isError).toBe(false);
    expect(r.content).toContain('Socios');
    expect(navegadoA).toEqual(['Socios']);
  });

  it('el filtro de país sigue valiendo solo con Empresas', async () => {
    const r = await runTool('navegar', { pantalla: 'Socios', pais: 'PL' }, contexto());
    expect(r.isError).toBe(true);
    expect(navegadoA).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// estado_precio_socio
// -----------------------------------------------------------------------------

function linea(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    partNumber: '6205-2RS',
    brand: 'SKF',
    quantity: 100,
    leadTimeDays: 5,
    orgId: `org-${id}`,
    orgName: `Empresa ${id}`,
    country: 'ES',
    lastUploadAt: '2026-12-01T10:00:00Z',
    favoriteCount: 0,
    isFavorite: false,
    consulted: false,
    ...over,
  };
}

const circulo = (circleId: string, name: string) => ({ circleId, name });
const ambitos = (entries: Record<string, { name: string }[] | null>) =>
  new Map(
    Object.entries(entries).map(([id, cs]) => [
      id,
      { market: cs === null, circles: (cs ?? []).map((c, i) => circulo(`c-${c.name}-${i}`, c.name)) },
    ]),
  );
/** Una celda de `loadMemberPrices` con los datos que NUNCA deben salir: importe, divisa, fila cifrada. */
const celda = (circleName: string, state: 'price' | 'stale' | 'none') => ({
  circleId: `c-${circleName}`,
  circleName,
  state,
  price: state === 'price' ? { amount: S.importe, currency: S.divisa } : null,
  row:
    state === 'price'
      ? { price_ciphertext: S.cifrado, price_iv: S.iv, wrapped_key: S.clave, amount: S.importe, currency: S.divisa }
      : null,
});

function dado(opts: {
  lineas: ReturnType<typeof linea>[];
  scopes: Map<string, unknown>;
  celdas?: Record<string, ReturnType<typeof celda>[]>;
}) {
  fetchOffers.mockResolvedValue({ rows: opts.lineas, total: opts.lineas.length, page: 1, pageCount: 1 });
  loadInquiryScopes.mockResolvedValue(opts.scopes);
  loadMemberPrices.mockResolvedValue(new Map(Object.entries(opts.celdas ?? {})));
}

const estado = (input: unknown = { referencia: '6205-2RS' }) => runTool('estado_precio_socio', input, contexto());

describe('circle-price-vera#1 · estado_precio_socio', () => {
  it('está declarada en tools.json y en TOOL_NAMES, y tiene ejecutor', async () => {
    const defs = JSON.parse(readFileSync(TOOLS_JSON, 'utf8')) as { name: string }[];
    expect(defs.map((d) => d.name)).toContain('estado_precio_socio');
    expect(TOOL_NAMES).toContain('estado_precio_socio');
    // Sin referencia no sale a la red: error propio de la herramienta, no «no existe».
    const r = await estado({});
    expect(r.content).not.toMatch(/no existe/i);
  });

  it('dice los tres estados, cada uno por su círculo', async () => {
    dado({
      lineas: [linea('a'), linea('b'), linea('c')],
      scopes: ambitos({ a: [{ name: 'Norte' }], b: [{ name: 'Norte' }], c: [{ name: 'Norte' }] }),
      celdas: { a: [celda('Norte', 'price')], b: [celda('Norte', 'stale')], c: [celda('Norte', 'none')] },
    });
    const r = await estado();
    expect(r.isError).toBe(false);
    const filas = r.content.split('\n');
    expect(filas.find((f) => f.startsWith('Empresa a'))).toContain('círculo «Norte»: con precio de socio vigente');
    expect(filas.find((f) => f.startsWith('Empresa b'))).toContain('círculo «Norte»: precio pendiente de actualizar');
    expect(filas.find((f) => f.startsWith('Empresa c'))).toContain('círculo «Norte»: sin precio en este círculo');
    expect(r.content).toContain('3 líneas de socias');
    // Pide a la herramienta lo que toca: el usuario, su clave y solo las líneas de socias.
    expect(loadMemberPrices.mock.calls[0]![1]).toMatchObject({
      me: { memberId: 'member-beta', orgId: 'org-beta', keyPair: llavero },
    });
    expect(loadMemberPrices.mock.calls[0]![1].lines.map((l: { id: string }) => l.id)).toEqual(['a', 'b', 'c']);
  });

  it('una línea en dos círculos dice el estado de cada uno', async () => {
    dado({
      lineas: [linea('a')],
      scopes: ambitos({ a: [{ name: 'Norte' }, { name: 'Sur' }] }),
      celdas: { a: [celda('Norte', 'price'), celda('Sur', 'none')] },
    });
    const r = await estado();
    expect(r.content).toContain('círculo «Norte»: con precio de socio vigente (se puede pedir desde Comprando); círculo «Sur»: sin precio en este círculo');
  });

  it('una línea sin celdas dice que no se ha podido comprobar, no «sin precio»', async () => {
    dado({ lineas: [linea('a')], scopes: ambitos({ a: [{ name: 'Norte' }] }), celdas: {} });
    const r = await estado();
    expect(r.isError).toBe(false);
    expect(r.content).toContain('Empresa a');
    expect(r.content).toContain('no se ha podido comprobar');
    expect(r.content).not.toContain('sin precio en este círculo');
  });

  it('sin clave de sesión lo dice y no consulta nada', async () => {
    llavero = null;
    const r = await estado();
    expect(r.isError).toBe(false);
    expect(r.content).toContain('la clave de cifrado no está lista');
    expect(r.content).toContain('no supongas');
    expect(fetchOffers).not.toHaveBeenCalled();
    expect(loadMemberPrices).not.toHaveBeenCalled();
  });

  it('sin líneas de socias lo dice (las de mercado no tienen precio de socio) y no descifra nada', async () => {
    dado({
      lineas: [linea('a'), linea('b')],
      scopes: ambitos({ a: null, b: null }),
    });
    const r = await estado();
    expect(r.isError).toBe(false);
    expect(r.content).toContain('Ninguna empresa con la que el usuario comparte círculo');
    // La referencia sale tal como la dijo el usuario; la búsqueda usa la normalizada.
    expect(r.content).toContain('«6205-2RS»');
    expect(fetchOffers.mock.calls[0]![0].criteria.ref).toBe('62052RS');
    expect(r.content).toContain('Las ofertas de mercado no tienen precio de socio');
    expect(loadMemberPrices).not.toHaveBeenCalled();
  });

  it('sin referencia es un error que pide preguntar al usuario, sin salir a la red', async () => {
    for (const input of [{}, { referencia: '' }, { referencia: '   ' }, { marca: 'SKF' }]) {
      const r = await estado(input);
      expect(r.isError).toBe(true);
      expect(r.content).toContain('Falta la referencia');
    }
    expect(fetchOffers).not.toHaveBeenCalled();
  });

  it('la marca filtra, sin importar mayúsculas, y solo se descifra lo filtrado', async () => {
    dado({
      lineas: [linea('a', { brand: 'SKF' }), linea('b', { brand: 'FAG' })],
      scopes: ambitos({ a: [{ name: 'Norte' }], b: [{ name: 'Norte' }] }),
      celdas: { a: [celda('Norte', 'price')], b: [celda('Norte', 'none')] },
    });
    const r = await estado({ referencia: '6205-2RS', marca: 'fag' });
    expect(r.content).toContain('Empresa b');
    expect(r.content).not.toContain('Empresa a');
    expect(r.content).toContain('1 línea de socia');
    expect(loadMemberPrices.mock.calls[0]![1].lines.map((l: { id: string }) => l.id)).toEqual(['b']);
  });

  it('una marca sin líneas lo dice con la marca', async () => {
    dado({ lineas: [linea('a')], scopes: ambitos({ a: [{ name: 'Norte' }] }), celdas: { a: [celda('Norte', 'price')] } });
    const r = await estado({ referencia: '6205-2RS', marca: 'NSK' });
    expect(r.content).toContain('de NSK');
    expect(loadMemberPrices).not.toHaveBeenCalled();
  });

  it('con más de 25 líneas enseña 25 y dice cuántas no', async () => {
    const lineas = Array.from({ length: 30 }, (_, i) => linea(`l${String(i).padStart(2, '0')}`));
    dado({
      lineas,
      scopes: ambitos(Object.fromEntries(lineas.map((l) => [l.id, [{ name: 'Norte' }]]))),
      celdas: Object.fromEntries(lineas.map((l) => [l.id, [celda('Norte', 'none')]])),
    });
    const r = await estado();
    expect(r.content).toContain('30 líneas de socias');
    expect(r.content).toContain('AQUÍ SOLO VES 25');
    expect(r.content).toContain('Las otras 5 NO se te han mostrado');
    expect(r.content.split('\n').filter((f) => f.startsWith('Empresa l'))).toHaveLength(25);
    expect(r.content).toContain('Empresa l24');
    expect(r.content).not.toContain('Empresa l25');
  });

  it('si hay más líneas que las devueltas, avisa de que solo se han comprobado las primeras', async () => {
    dado({ lineas: [linea('a'), linea('b')], scopes: ambitos({ a: [{ name: 'Norte' }], b: [{ name: 'Norte' }] }), celdas: { a: [celda('Norte', 'none')], b: [celda('Norte', 'none')] } });
    fetchOffers.mockResolvedValue({ rows: [linea('a'), linea('b')], total: 250, page: 1, pageCount: 3 });
    const r = await estado();
    expect(r.content).toContain('Empresa a'); // ancla positiva
    expect(r.content).toContain('Solo se han comprobado las 2 primeras líneas de «6205-2RS» de las 250 que hay');
  });

  it('sin truncado no hay aviso', async () => {
    dado({ lineas: [linea('a')], scopes: ambitos({ a: [{ name: 'Norte' }] }), celdas: { a: [celda('Norte', 'none')] } });
    const r = await estado();
    expect(r.content).toContain('Empresa a');
    expect(r.content).not.toContain('Solo se han comprobado');
  });

  it('no mueve la pantalla', async () => {
    dado({ lineas: [linea('a')], scopes: ambitos({ a: [{ name: 'Norte' }] }), celdas: { a: [celda('Norte', 'price')] } });
    await estado();
    expect(navegadoA).toEqual([]);
  });

  it('T-45 · el centinela: ni importe, ni divisa, ni cifrado, ni clave en ningún retorno', async () => {
    const casos: Array<() => void> = [
      // Con los tres estados y precio de verdad en la celda.
      () =>
        dado({
          lineas: [linea('a'), linea('b'), linea('c')],
          scopes: ambitos({ a: [{ name: 'Norte' }], b: [{ name: 'Norte' }], c: [{ name: 'Sur' }] }),
          celdas: { a: [celda('Norte', 'price')], b: [celda('Norte', 'stale')], c: [celda('Sur', 'price')] },
        }),
      // Con la línea misma contaminada por el servidor.
      () =>
        dado({
          lineas: [linea('a', { price: S.importe, amount: S.importeTxt, currency: S.divisa, price_ciphertext: S.cifrado, wrapped_key: S.clave })],
          scopes: ambitos({ a: [{ name: 'Norte' }] }),
          celdas: { a: [celda('Norte', 'price')] },
        }),
    ];
    for (const montar of casos) {
      montar();
      const r = await estado();
      expect(r.content).toContain('con precio de socio vigente'); // ancla positiva: se descifró y aun así no sale
      const salida = JSON.stringify(r);
      for (const s of [S.importeTxt, '1234', S.divisa, S.cifrado, S.iv, S.clave, S.secreta, 'price_ciphertext', 'wrapped_key', 'price_iv']) {
        expect(salida).not.toContain(s);
      }
      // La advertencia al modelo dice que no tiene el importe.
      expect(r.content).toContain('no tienes ese dato');
    }
  });

  it('T-45 · tampoco con el error: el mensaje de fallo no arrastra la clave ni el cifrado', async () => {
    dado({ lineas: [linea('a')], scopes: ambitos({ a: [{ name: 'Norte' }] }) });
    loadMemberPrices.mockRejectedValue(new Error(`boom ${S.cifrado}`));
    const r = await estado();
    // Lo que haga runTool con el error es cosa suya; lo que se exige es que sea un error y no un precio.
    expect(r.isError).toBe(true);
    expect(r.content).not.toContain(S.importeTxt);
    expect(r.content).not.toContain(S.secreta);
  });
});
