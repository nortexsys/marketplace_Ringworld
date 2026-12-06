/**
 * `lib/partner-prices.ts` (INV-08, `add-trade-circles` 4.3). Escritas por Claude Code (Opus 5.5) junto a la capa
 * de datos: no evalúan al Coder (`CLAUDE.md` §3). Criptografía real; la base es un doble mínimo.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createCircleKeyBytes, encryptCirclePrice, importCircleKey, timestampToMicros } from './circle-crypto';
import type { CircleKeyring } from './circle-keyring';
import { toHex } from './crypto';
import type { ParsedFile } from './inventory-import';
import {
  type PartnerPricesView,
  type TariffCircle,
  type TariffRow,
  type TariffSession,
  amountForInput,
  brandKeyOf,
  formatPrice,
  parseAmount,
  parseCellPrice,
  partKeyOf,
  planTariffImport,
  priceColumnHeader,
  priceEditorFor,
  searchTariff,
  validatePriceDrafts,
} from './partner-prices';

const NORTE = '00000000-0000-4000-8000-00000000000a';
const SUR = '00000000-0000-4000-8000-00000000000b';
const ORG = '00000000-0000-4000-8000-0000000000aa';

function circulo(id: string, name: string, canWrite = true): TariffCircle {
  return { id, name, scope: 'TODO', canWrite, priced: 0, pending: 0, withoutStock: 0, lastLoad: null };
}

const VIEW: PartnerPricesView = {
  circles: [circulo(NORTE, 'Norte'), circulo(SUR, 'Sur')],
  marketHidden: false,
  isAdmin: true,
  notices: [],
};

function fichero(headers: string[], rows: string[][]): ParsedFile {
  return { name: 'tarifa.csv', headers, rows };
}

describe('partKeyOf y brandKeyOf: la misma clave que la base', () => {
  it.each([
    ['6205-2RS', '62052RS'],
    ['6205 2rs', '62052RS'],
    ['320/28X', '320/28X'],
    ['12,5-A', '12.5A'],
    ['/6205.', '6205'],
  ])('%s → %s', (entra, sale) => {
    expect(partKeyOf(entra)).toBe(sale);
  });
  it('la marca, recortada y en mayúsculas', () => {
    expect(brandKeyOf('  skf ')).toBe('SKF');
  });
});

describe('parseAmount', () => {
  it.each([
    ['4,85', '4.85'],
    ['4.85', '4.85'],
    ['1.234,50', '1234.5'],
    ['1,234.50', '1234.5'],
    ['1.234', '1234'],
    ['148.250,00', '148250'],
    ['12', '12'],
    ['0,850', '0.85'],
    [' 7 ', '7'],
  ])('%s → %s', (entra, sale) => {
    expect(parseAmount(entra)).toBe(sale);
  });
  it.each(['', 'abc', '-4,85', '0', '0,00', '1,2,3', '4,1234567', '1.23.4'])('«%s» no es un importe', (x) => {
    expect(parseAmount(x)).toBeNull();
  });
});

describe('formatPrice y amountForInput', () => {
  it('coma decimal, punto de miles y al menos dos decimales', () => {
    expect(formatPrice('4.85', 'EUR')).toBe('4,85 EUR');
    expect(formatPrice('148250', 'EUR')).toBe('148.250,00 EUR');
    expect(formatPrice('0.8512', 'USD')).toBe('0,8512 USD');
  });
  it('lo que se escribe en el campo', () => {
    expect(amountForInput('4.85')).toBe('4,85');
    expect(amountForInput('12')).toBe('12,00');
  });
});

describe('parseCellPrice', () => {
  it('con y sin moneda', () => {
    expect(parseCellPrice('4,85 EUR')).toEqual({ amount: '4.85', currency: 'EUR' });
    expect(parseCellPrice('4,85')).toEqual({ amount: '4.85', currency: 'EUR' });
    expect(parseCellPrice('USD 10')).toEqual({ amount: '10', currency: 'USD' });
    expect(parseCellPrice('3,10 €')).toEqual({ amount: '3.1', currency: 'EUR' });
  });
  it('basura, no', () => {
    expect(parseCellPrice('gratis')).toBeNull();
  });
});

describe('planTariffImport: una columna por círculo', () => {
  it('cada columna va a su círculo; una celda vacía es «sin precio»', () => {
    const plan = planTariffImport(
      fichero(
        ['Referencia', 'Marca', priceColumnHeader('Norte'), 'Precio · Sur'],
        [
          ['6205-2RS', 'SKF', '4,85', '4,61 EUR'],
          ['6206', 'fag', '', '3,00'],
        ],
      ),
      { kind: 'columns' },
      VIEW,
    );
    expect(plan.error).toBeNull();
    const norte = plan.circles.find((c) => c.circleId === NORTE);
    const sur = plan.circles.find((c) => c.circleId === SUR);
    expect(norte?.rows).toEqual([
      { partKey: '62052RS', brandKey: 'SKF', price: { amount: '4.85', currency: 'EUR', unit: 'UD' } },
    ]);
    expect(norte?.cleared).toEqual([{ partKey: '6206', brandKey: 'FAG' }]);
    expect(sur?.rows.map((r) => r.price.amount)).toEqual(['4.61', '3']);
  });

  it('una columna «Precio» sin círculo se rechaza: no hay precio de mercado', () => {
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio'], [['6205', 'SKF', '4']]),
      { kind: 'columns' },
      VIEW,
    );
    expect(plan.error).toContain('no hay precio de mercado');
    expect(plan.circles).toEqual([]);
  });

  it('una columna de un círculo que no es mío también se rechaza', () => {
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio · Este'], [['6205', 'SKF', '4']]),
      { kind: 'columns' },
      VIEW,
    );
    expect(plan.error).toContain('no hay precio de mercado');
  });

  it('sin Referencia o Marca, no se importa', () => {
    expect(planTariffImport(fichero(['Ref', 'Precio · Norte'], []), { kind: 'columns' }, VIEW).error).toContain(
      '«Referencia» y «Marca»',
    );
  });

  it('un círculo sin clave vigente no admite importación', () => {
    const v = { ...VIEW, circles: [circulo(NORTE, 'Norte', false)] };
    const plan = planTariffImport(fichero(['Referencia', 'Marca', 'Precio · Norte'], [['1', 'A', '1']]), { kind: 'columns' }, v);
    expect(plan.error).toContain('renovando su clave');
  });

  it('filas malas se descartan con su número; repetidas, vale la primera', () => {
    const plan = planTariffImport(
      fichero(
        ['Referencia', 'Marca', 'Precio · Norte'],
        [
          ['6205', 'SKF', '4'],
          ['', 'SKF', '4'],
          ['6205', 'skf', '5'],
          ['6206', 'SKF', 'mucho'],
          ['', '', ''],
        ],
      ),
      { kind: 'columns' },
      VIEW,
    );
    expect(plan.circles[0]?.rows).toHaveLength(1);
    expect(plan.rejected.map((r) => r.row)).toEqual([2, 3, 4]);
  });
});

describe('planTariffImport: un fichero por círculo', () => {
  it('la única columna «Precio» va al círculo elegido', () => {
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio'], [['6205-2RS', 'SKF', '4,61']]),
      { kind: 'single', circleId: SUR },
      VIEW,
    );
    expect(plan.error).toBeNull();
    expect(plan.circles.map((c) => c.circleId)).toEqual([SUR]);
  });
  it('dos columnas de precio no valen para un solo círculo', () => {
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'], []),
      { kind: 'single', circleId: SUR },
      VIEW,
    );
    expect(plan.error).toContain('una sola columna');
  });
  it('una columna de otro círculo no se carga en este', () => {
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio · Norte'], []),
      { kind: 'single', circleId: SUR },
      VIEW,
    );
    expect(plan.error).toContain('de otro círculo');
  });
});

describe('priceEditorFor y validatePriceDrafts', () => {
  const row: TariffRow = {
    key: 'l1',
    lineId: 'l1',
    partNumber: '6205-2RS',
    brand: 'SKF',
    partKey: '62052RS',
    brandKey: 'SKF',
    quantity: 120,
    country: 'ES',
    stateLabel: 'Publicada · ES',
    stateTone: 'ok',
    partnersOnly: false,
    prices: {
      [NORTE]: { state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' },
      [SUR]: { state: 'pending', text: '4,61 EUR', amount: '4.61', currency: 'EUR' },
    },
  };
  it('un campo por círculo con lo que hay; el pendiente lleva su aviso', () => {
    const e = priceEditorFor(row, VIEW);
    expect(e.title).toBe('Precios para socios de 6205-2RS · SKF');
    expect(e.circles.map((c) => [c.label, c.amount, c.badge])).toEqual([
      ['Círculo Norte', '4,85', null],
      ['Círculo Sur', '4,61', 'Precio pendiente de actualizar'],
    ]);
  });
  it('sin clave, el campo va deshabilitado', () => {
    const v = { ...VIEW, circles: [circulo(NORTE, 'Norte', false)] };
    expect(priceEditorFor(row, v).circles[0]?.disabled).toBe(true);
  });
  it('un importe malo se dice con el nombre del círculo; vacío vale', () => {
    expect(validatePriceDrafts([{ circleId: NORTE, amount: 'x', currency: 'EUR' }], VIEW)).toContain('Círculo Norte');
    expect(validatePriceDrafts([{ circleId: NORTE, amount: '', currency: 'EUR' }], VIEW)).toBeNull();
  });
});

describe('searchTariff: descifra en el navegador solo la página pedida', () => {
  it('sin texto ni filtro no llama a la base', async () => {
    const client = { rpc: () => { throw new Error('no debe llamar'); } } as unknown as SupabaseClient;
    const session = { me: { memberId: 'm', orgId: ORG }, role: 'ADMIN', keyrings: new Map() } as unknown as TariffSession;
    expect(await searchTariff(client, session, VIEW, { text: '  ', filter: null, page: 1 })).toBeNull();
  });

  it('precio vigente, pendiente, sin fila y sin stock', async () => {
    const raw2 = createCircleKeyBytes();
    const raw1 = createCircleKeyBytes();
    const ck2 = await importCircleKey(raw2, NORTE, 2);
    const ck1 = await importCircleKey(raw1, NORTE, 1);
    const marca = '2026-12-06T10:00:00.123456+00:00';
    const cifra = async (ck: typeof ck1, partKey: string, amount: string) => {
      const e = await encryptCirclePrice(
        ck,
        { partKey, brandKey: 'SKF', circleId: NORTE, ownerOrgId: ORG, keyVersion: ck.version, updatedAtMicros: timestampToMicros(marca) },
        { amount, currency: 'EUR', unit: 'UD' },
      );
      return {
        circle_id: NORTE,
        part_key: partKey,
        brand_key: 'SKF',
        key_version: ck.version,
        price_ciphertext: `\\x${toHex(e.ciphertext)}`,
        price_iv: `\\x${toHex(e.iv)}`,
        updated_at: marca,
      };
    };
    const precios = [await cifra(ck2, '62052RS', '4.85'), await cifra(ck1, '62052Z', '5.1')];
    const filas = [
      { line_id: 'l1', part_number: '6205-2RS', brand: 'SKF', part_key: '62052RS', brand_key: 'SKF', quantity: 120, location_country: 'ES', partners_only: true, total_count: 3 },
      { line_id: 'l2', part_number: '6205-2RS', brand: 'SKF', part_key: '62052RS', brand_key: 'SKF', quantity: 40, location_country: 'PT', partners_only: false, total_count: 3 },
      { line_id: null, part_number: '62052Z', brand: 'SKF', part_key: '62052Z', brand_key: 'SKF', quantity: null, location_country: null, partners_only: null, total_count: 3 },
    ];
    const llamadas: unknown[] = [];
    const consulta = {
      select() { return consulta; },
      eq() { return consulta; },
      in(col: string, v: unknown) { llamadas.push([col, v]); return consulta; },
      then(res: (x: unknown) => unknown) { return Promise.resolve({ data: precios, error: null }).then(res); },
    };
    const client = {
      rpc: async (nombre: string, args: unknown) => {
        llamadas.push([nombre, args]);
        return { data: filas, error: null };
      },
      from: () => consulta,
    } as unknown as SupabaseClient;
    const keyring: CircleKeyring = {
      circleId: NORTE,
      currentVersion: 2,
      rotationPending: false,
      held: new Map([
        [1, { key: ck1, wrap: {} as never, commitment: new Uint8Array() }],
        [2, { key: ck2, wrap: {} as never, commitment: new Uint8Array() }],
      ]),
      repaired: [],
      stale: [],
    };
    const session = {
      me: { memberId: 'm', orgId: ORG },
      role: 'ADMIN',
      keyrings: new Map([[NORTE, keyring]]),
    } as unknown as TariffSession;

    const page = await searchTariff(client, session, VIEW, { text: '6205', filter: null, page: 1 });
    expect(llamadas[0]).toEqual(['own_tariff_rows', { p_query: '6205', p_filter: null, p_limit: 50, p_offset: 0 }]);
    expect(page?.caption).toBe('3 resultados para «6205» · página 1 de 1');
    const [a, b, c] = page?.rows ?? [];
    expect(a?.prices[NORTE]).toEqual({ state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' });
    expect(b?.prices[NORTE]).toEqual(a?.prices[NORTE]); // dos almacenes, un precio
    expect(a?.partnersOnly).toBe(true);
    expect(a?.stateLabel).toBe('Publicada · ES');
    expect(c?.stateLabel).toBe('Sin stock');
    expect(c?.partnersOnly).toBeNull();
    expect(c?.prices[NORTE]).toMatchObject({ state: 'pending', text: '5,10 EUR' });
    // Sur: sin llavero, sin clave.
    expect(a?.prices[SUR]).toEqual({ state: 'unavailable' });
  });
});
