/**
 * `add-trade-circles` circle-price-entry#7 (T-44; ADR-003 D-5): el fichero de stock no lleva precio. Las columnas que
 * parecen de precio no se proponen, no viajan en `p_lines`, la importación no toca la tarifa de los círculos y el
 * aviso del resumen lo dice y remite a «Precios para socios». Sin red: el cliente de Supabase es un espía.
 * Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();
vi.mock('./supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) },
}));

import {
  type ImportChoice,
  type ParsedFile,
  columnsOf,
  discardedPriceNote,
  priceColumnsOf,
  proposeMapping,
  runImport,
} from './inventory-import';

const FICHERO: ParsedFile = {
  name: 'stock.csv',
  headers: ['Referencia', 'Marca', 'Cantidad', 'Precio', 'PVP'],
  rows: [
    ['6205-2RS', 'SKF', '120', '4,85', '5,10'],
    ['NU 210', 'FAG', '40', '19,90', '21,00'],
  ],
};

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
  rpc.mockResolvedValue({ data: { published: 2, removed: null }, error: null });
});

describe('priceColumnsOf: las cabeceras de precio, tal cual vienen y en orden', () => {
  it('detecta las variantes y deja pasar el resto', () => {
    expect(priceColumnsOf(FICHERO.headers)).toEqual(['Precio', 'PVP']);
    expect(priceColumnsOf(['Ref', 'Price EUR', 'Tarifa', 'Importe neto', 'Coste', 'Cost', 'Marca'])).toEqual([
      'Price EUR',
      'Tarifa',
      'Importe neto',
      'Coste',
      'Cost',
    ]);
    expect(priceColumnsOf(['Referencia', 'Marca', 'Cantidad'])).toEqual([]);
  });
});

describe('discardedPriceNote: el aviso del resumen', () => {
  it('sin columnas no hay aviso', () => {
    expect(discardedPriceNote([])).toBeNull();
    expect(discardedPriceNote(null)).toBeNull();
    expect(discardedPriceNote(undefined)).toBeNull();
  });

  it('con una columna la nombra, dice que el stock no lleva precio y remite a «Precios para socios»', () => {
    const t = discardedPriceNote(['Precio']);
    expect(t).toContain('Se ha descartado la columna «Precio»');
    expect(t).toContain('el fichero de stock no lleva precio');
    expect(t).toContain('«Precios para socios»');
    expect(t).toContain('Inventario');
  });

  it('con varias las nombra todas, en plural y en su orden', () => {
    const t = discardedPriceNote(['Precio', 'PVP', 'Coste']);
    expect(t).toContain('Se han descartado las columnas «Precio», «PVP» y «Coste»');
    expect(t).toContain('«Precios para socios»');
  });
});

describe('importar stock con columna de precio', () => {
  const choice = (fichero: ParsedFile): ImportChoice => ({
    mapping: proposeMapping(columnsOf(fichero)).map((p) => p.field),
    policy: 'ACCUMULATE',
    profileName: null,
    defaultCountry: 'ES',
  });

  it('la columna de precio no se propone como campo: queda en «ignorar»', () => {
    const m = proposeMapping(columnsOf(FICHERO)).map((p) => p.field);
    expect(m).not.toContain('price');
    expect(m[3]).toBe('ignore');
    expect(m[4]).toBe('ignore');
  });

  it('ningún importe viaja a la base y lo único que se llama es import_inventory: la tarifa no cambia', async () => {
    const r = await runImport(FICHERO, choice(FICHERO));
    expect(r.published).toBe(2);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe('import_inventory');
    const args = JSON.stringify(rpc.mock.calls);
    for (const importe of ['4,85', '4.85', '5,10', '5.1', '19,90', '19.9', '21,00']) {
      expect(args, importe).not.toContain(importe);
    }
    const lineas = (rpc.mock.calls[0]?.[1] as { p_lines: Record<string, unknown>[] }).p_lines;
    expect(lineas).toHaveLength(2);
    expect(lineas.every((l) => !Object.keys(l).some((k) => /price|precio|pvp|importe/i.test(k)))).toBe(true);
    // Ninguna otra tabla ni RPC: ni circle_prices, ni write_circle_prices, ni delete_circle_prices.
    expect(from).not.toHaveBeenCalled();
    expect(rpc.mock.calls.some(([n]) => /circle_price/.test(String(n)))).toBe(false);
  });
});
