/**
 * `loadMemberPrices` (`member-prices.ts`): el precio de socio de una línea ajena, por círculo (`add-trade-circles`
 * circle-price-rights#1 y circle-price-multi-circle#1; ADR-005 D-5, §14 E-6; riesgo #1).
 *
 * Criptografía real: las CK se generan aquí y los precios se cifran con `encryptCirclePrice`, así que lo que se
 * comprueba es que se descifra de verdad y que una AAD que no casa no enseña nada. Se sustituyen la base (un doble
 * mínimo de `circles` y `circle_prices`) y la apertura del llavero (`loadCircleKeyring`), que ya prueba
 * `circle-keyring.test.ts`. Sin red. Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CircleKey,
  type Price,
  createCircleKeyBytes,
  encryptCirclePrice,
  importCircleKey,
  timestampToMicros,
} from './circle-crypto';
import type { Me } from './circle-keyring';
import { toHex } from './crypto';
import type { LineScopes } from './inquiry-scopes';
import { type PricedLine, loadMemberPrices } from './member-prices';

const llaveros = vi.hoisted(() => new Map<string, Map<number, unknown>>());
const falloLlavero = vi.hoisted(() => new Set<string>());
const cargas = vi.hoisted(() => ({ n: 0 }));

vi.mock('./circle-keyring', async (importOriginal) => {
  const real = await importOriginal<typeof import('./circle-keyring')>();
  return {
    ...real,
    loadCircleKeyring: async (_c: unknown, a: { circleId: string }) => {
      cargas.n++;
      if (falloLlavero.has(a.circleId)) throw new Error('sin acceso');
      const held = new Map(
        [...(llaveros.get(a.circleId) ?? new Map())].map(([v, key]) => [v, { key, wrap: {}, commitment: new Uint8Array() }]),
      );
      return { circleId: a.circleId, currentVersion: 0, rotationPending: false, held, repaired: [], stale: [] };
    },
  };
});

const NORTE = '00000000-0000-4000-8000-00000000000a';
const SUR = '00000000-0000-4000-8000-00000000000b';
const PROVEEDORA = '00000000-0000-4000-8000-0000000000a1';
const OTRA = '00000000-0000-4000-8000-0000000000a2';
const MARCA = '2026-12-06T10:00:00.123456+00:00';
const me = { memberId: 'm-beta', orgId: 'org-beta', keyPair: {} } as unknown as Me;

const linea: PricedLine = { id: 'l1', orgId: PROVEEDORA, partNumber: '6205-2RS', brand: 'skf' };

interface FilaBd {
  owner_org_id: string;
  circle_id: string;
  part_key: string;
  brand_key: string;
  price_ciphertext: string;
  price_iv: string;
  key_version: number;
  updated_at: string;
}

async function ck(circleId: string, version: number): Promise<CircleKey> {
  const k = await importCircleKey(createCircleKeyBytes(), circleId, version);
  const m = llaveros.get(circleId) ?? new Map();
  m.set(version, k);
  llaveros.set(circleId, m);
  return k;
}

/** Una fila de `circle_prices` cifrada de verdad; `ctx` permite fabricar una AAD que no casa. */
async function fila(
  k: CircleKey,
  amount: string,
  over: { owner?: string; ctxOwner?: string; marcaCtx?: string; partKey?: string; brandKey?: string; version?: number } = {},
): Promise<FilaBd> {
  const owner = over.owner ?? PROVEEDORA;
  const partKey = over.partKey ?? '62052RS';
  const brandKey = over.brandKey ?? 'SKF';
  const e = await encryptCirclePrice(
    k,
    {
      partKey,
      brandKey,
      circleId: k.circleId,
      ownerOrgId: over.ctxOwner ?? owner,
      keyVersion: over.version ?? k.version,
      updatedAtMicros: timestampToMicros(over.marcaCtx ?? MARCA),
    },
    { amount, currency: 'EUR', unit: 'UD' } as Price,
  );
  return {
    owner_org_id: owner,
    circle_id: k.circleId,
    part_key: partKey,
    brand_key: brandKey,
    price_ciphertext: `\\x${toHex(e.ciphertext)}`,
    price_iv: `\\x${toHex(e.iv)}`,
    key_version: over.version ?? k.version,
    updated_at: MARCA,
  };
}

interface Circ {
  id: string;
  key_version: number | null;
  key_rotation_pending: boolean;
}

function base(circulos: Circ[], filas: FilaBd[]): { client: SupabaseClient; consultas: string[] } {
  const consultas: string[] = [];
  const tabla = (nombre: string, datos: unknown[]) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.in = (col: string) => {
      consultas.push(`${nombre}.in.${col}`);
      return q;
    };
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: datos, error: null }).then(ok);
    return q;
  };
  const client = {
    from: (nombre: string) => (nombre === 'circles' ? tabla(nombre, circulos) : tabla(nombre, filas)),
  } as unknown as SupabaseClient;
  return { client, consultas };
}

const un = (...c: [string, string][]): Map<string, LineScopes> =>
  new Map([['l1', { market: false, circles: c.map(([circleId, name]) => ({ circleId, name })) }]]);

beforeEach(() => {
  llaveros.clear();
  falloLlavero.clear();
  cargas.n = 0;
});

describe('loadMemberPrices: los tres estados de la celda', () => {
  it('price: fila de la versión vigente, descifrada de verdad con la CK, con la copia exacta de la fila para el pedido', async () => {
    const k = await ck(NORTE, 2);
    const f = await fila(k, '4.85');
    const { client } = base([{ id: NORTE, key_version: 2, key_rotation_pending: false }], [f]);
    const r = await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) });
    const [c] = r.get('l1') ?? [];
    expect(c).toMatchObject({ circleId: NORTE, circleName: 'Norte', state: 'price' });
    expect(c?.price?.amount).toMatch(/^4\.85/);
    expect(c?.price?.currency).toBe('EUR');
    expect(c?.row).toEqual({
      ciphertextHex: f.price_ciphertext.slice(2),
      ivHex: f.price_iv.slice(2),
      keyVersion: 2,
      updatedAt: MARCA,
      price: c?.price,
    });
  });

  it('stale: la fila es de una versión anterior a la vigente del círculo', async () => {
    const k1 = await ck(NORTE, 1);
    await ck(NORTE, 2);
    const { client } = base([{ id: NORTE, key_version: 2, key_rotation_pending: false }], [await fila(k1, '4.85')]);
    const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c).toMatchObject({ state: 'stale', price: null, row: null });
  });

  it('stale: el círculo rota su clave aunque la fila sea de la versión vigente', async () => {
    const k = await ck(NORTE, 2);
    const { client } = base([{ id: NORTE, key_version: 2, key_rotation_pending: true }], [await fila(k, '4.85')]);
    const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c).toMatchObject({ state: 'stale', price: null, row: null });
  });

  it('stale: no tengo la CK de esa versión (o el llavero no abre): nunca un precio sin poder abrirlo', async () => {
    const k = await ck(NORTE, 2);
    const f = await fila(k, '4.85');
    llaveros.set(NORTE, new Map()); // la envoltura de la 2 no es mía
    const { client } = base([{ id: NORTE, key_version: 2, key_rotation_pending: false }], [f]);
    let [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c?.state).toBe('stale');
    falloLlavero.add(NORTE);
    [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c?.state).toBe('stale');
  });

  it('stale: el círculo ya no está en la lectura o no tiene versión', async () => {
    const k = await ck(NORTE, 1);
    const f = await fila(k, '4.85');
    for (const circ of [[], [{ id: NORTE, key_version: null, key_rotation_pending: false }]] as Circ[][]) {
      const { client } = base(circ, [f]);
      const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
      expect(c?.state).toBe('stale');
    }
  });

  it('none: sin fila de esa empresa en ese círculo para esa referencia y marca', async () => {
    const k = await ck(NORTE, 1);
    const otraRef = await fila(k, '9', { partKey: '6206' });
    const otraMarca = await fila(k, '9', { brandKey: 'FAG' });
    const otraEmpresa = await fila(k, '9', { owner: OTRA });
    const { client } = base([{ id: NORTE, key_version: 1, key_rotation_pending: false }], [otraRef, otraMarca, otraEmpresa]);
    const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c).toMatchObject({ circleId: NORTE, state: 'none', price: null, row: null });
  });

  it('el precio no se abre con la CK de otro círculo ni de otra versión: no sale ningún importe', async () => {
    const kNorte = await ck(NORTE, 1);
    const kSur = await ck(SUR, 1);
    // Una fila de Norte, pero la CK que se tiene para Norte es la de Sur (llavero mal armado).
    const f = await fila(kNorte, '4.85');
    llaveros.set(NORTE, new Map([[1, kSur]]));
    const { client } = base([{ id: NORTE, key_version: 1, key_rotation_pending: false }], [f]);
    const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
    expect(c?.state).toBe('none');
    expect(c?.price).toBeNull();
  });
});

describe('loadMemberPrices: una fila con la AAD manipulada da «none»', () => {
  const casos: [string, (k: CircleKey) => Promise<FilaBd>][] = [
    ['cifrada para otro propietario', (k) => fila(k, '4.85', { ctxOwner: OTRA })],
    ['con otra marca de tiempo en la AAD', (k) => fila(k, '4.85', { marcaCtx: '2026-12-06T10:00:00.123457+00:00' })],
    [
      'con otra versión en la AAD (la misma clave, cifrada como versión 2 y presentada como 1)',
      async () => {
        // Mismos bytes de CK en las dos versiones: lo único que no casa es la versión de la AAD.
        const raw = createCircleKeyBytes();
        const k1 = await importCircleKey(raw.slice(), NORTE, 1);
        const k2 = await importCircleKey(raw.slice(), NORTE, 2);
        llaveros.set(NORTE, new Map([[1, k1]]));
        return { ...(await fila(k2, '4.85')), key_version: 1 };
      },
    ],
    [
      'copiada de otra referencia (la AAD lleva la clave de la fila)',
      async (k) => ({ ...(await fila(k, '99', { partKey: '6206' })), part_key: '62052RS' }),
    ],
    [
      'con el texto cifrado alterado',
      async (k) => {
        const f = await fila(k, '4.85');
        const hex = f.price_ciphertext.slice(2);
        const cambiado = (hex[0] === '0' ? '1' : '0') + hex.slice(1);
        return { ...f, price_ciphertext: `\\x${cambiado}` };
      },
    ],
  ];
  for (const [nombre, fabrica] of casos) {
    it(nombre, async () => {
      const k = await ck(NORTE, 1);
      const f = await fabrica(k);
      const { client } = base([{ id: NORTE, key_version: 1, key_rotation_pending: false }], [f]);
      const [c] = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).get('l1') ?? [];
      expect(c).toMatchObject({ circleId: NORTE, state: 'none', price: null, row: null });
    });
  }

  it('la manipulada no contamina a la buena: la fila válida de otro círculo sigue dando su precio', async () => {
    const kN = await ck(NORTE, 1);
    const kS = await ck(SUR, 1);
    const mala = await fila(kN, '4.85', { ctxOwner: OTRA });
    const buena = await fila(kS, '4.61');
    const { client } = base(
      [
        { id: NORTE, key_version: 1, key_rotation_pending: false },
        { id: SUR, key_version: 1, key_rotation_pending: false },
      ],
      [mala, buena],
    );
    const celdas = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte'], [SUR, 'Sur']) })).get('l1') ?? [];
    expect(celdas.map((c) => c.state)).toEqual(['none', 'price']);
  });
});

describe('loadMemberPrices: una línea en dos círculos da dos celdas', () => {
  it('cada círculo con su CK y su precio, en el orden de los ámbitos', async () => {
    const kN = await ck(NORTE, 1);
    const kS = await ck(SUR, 3);
    const { client } = base(
      [
        { id: NORTE, key_version: 1, key_rotation_pending: false },
        { id: SUR, key_version: 3, key_rotation_pending: false },
      ],
      [await fila(kS, '4.61'), await fila(kN, '4.85')], // el orden de la base no manda
    );
    const celdas = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte'], [SUR, 'Sur']) })).get('l1') ?? [];
    expect(celdas.map((c) => [c.circleId, c.circleName, c.state])).toEqual([
      [NORTE, 'Norte', 'price'],
      [SUR, 'Sur', 'price'],
    ]);
    expect(celdas[0]?.price?.amount).toMatch(/^4\.85/);
    expect(celdas[1]?.price?.amount).toMatch(/^4\.61/);
    expect(celdas[0]?.row?.keyVersion).toBe(1);
    expect(celdas[1]?.row?.keyVersion).toBe(3);
  });

  it('con precio en uno y sin precio en el otro: price y none, y se abre solo el llavero del que tiene fila', async () => {
    const kN = await ck(NORTE, 1);
    await ck(SUR, 1);
    const { client } = base(
      [
        { id: NORTE, key_version: 1, key_rotation_pending: false },
        { id: SUR, key_version: 1, key_rotation_pending: false },
      ],
      [await fila(kN, '4.85')],
    );
    const celdas = (await loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte'], [SUR, 'Sur']) })).get('l1') ?? [];
    expect(celdas.map((c) => c.state)).toEqual(['price', 'none']);
    expect(cargas.n).toBe(1);
  });

  it('dos líneas de dos empresas: cada celda toma la fila de su empresa', async () => {
    const k = await ck(NORTE, 1);
    const l2: PricedLine = { id: 'l2', orgId: OTRA, partNumber: '6205-2RS', brand: 'SKF' };
    const { client } = base(
      [{ id: NORTE, key_version: 1, key_rotation_pending: false }],
      [await fila(k, '4.85'), await fila(k, '5.50', { owner: OTRA })],
    );
    const scopes = new Map<string, LineScopes>([
      ['l1', { market: false, circles: [{ circleId: NORTE, name: 'Norte' }] }],
      ['l2', { market: false, circles: [{ circleId: NORTE, name: 'Norte' }] }],
    ]);
    const r = await loadMemberPrices(client, { me, lines: [linea, l2], scopes });
    expect(r.get('l1')?.[0]?.price?.amount).toMatch(/^4\.85/);
    expect(r.get('l2')?.[0]?.price?.amount).toMatch(/^5\.5/);
  });

  it('una línea sin círculos no aparece y, si ninguna tiene, no se llama a la base', async () => {
    const { client, consultas } = base([], []);
    const r = await loadMemberPrices(client, {
      me,
      lines: [linea],
      scopes: new Map([['l1', { market: true, circles: [] }]]),
    });
    expect(r.size).toBe(0);
    expect(consultas).toEqual([]);
  });
});

describe('loadMemberPrices: errores de la base', () => {
  it('un error al leer los círculos o las filas se propaga y no se enseña nada', async () => {
    const client = {
      from: () => {
        const q: Record<string, unknown> = {};
        q.select = () => q;
        q.in = () => q;
        q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: new Error('rls') }).then(ok);
        return q;
      },
    } as unknown as SupabaseClient;
    await expect(loadMemberPrices(client, { me, lines: [linea], scopes: un([NORTE, 'Norte']) })).rejects.toThrow('rls');
  });
});
