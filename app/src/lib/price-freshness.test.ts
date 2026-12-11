import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FRESHNESS_DB, recordPriceWrites, rememberedPriceWrite } from './price-freshness';

/**
 * Contrato del registro local de frescura (add-purchase-orders 2.1; design §4; ADR-005 §14 E-7; T-13, A-2).
 */

const M1 = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const C1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const C2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const K = { partKey: 'part-1', brandKey: 'brand-1' };

let n = 0;
// Un miembro distinto por test evita arrastrar estado entre ellos sin borrar la base.
const miembro = () => `m-${++n}-${Math.random().toString(36).slice(2)}`;

describe('registro local de frescura', () => {
  it('el nombre de la base es FRESHNESS_DB', () => {
    expect(FRESHNESS_DB).toBe('ringworld-price-freshness');
  });

  it('registra y recupera la marca', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000000+00:00');
  });

  it('registra varias filas a la vez', async () => {
    const m = miembro();
    const otra = { partKey: 'part-2', brandKey: 'brand-2' };
    await recordPriceWrites(m, C1, [K, otra], '2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, otra)).toBe('2026-12-01T10:00:00.000000+00:00');
  });

  it('null sin registro', async () => {
    expect(await rememberedPriceWrite(miembro(), C1, K)).toBeNull();
  });

  it('solo avanza: una marca anterior no pisa la guardada', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    await recordPriceWrites(m, C1, [K], '2026-12-01T09:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000000+00:00');
  });

  it('una marca posterior sí avanza', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    await recordPriceWrites(m, C1, [K], '2026-12-01T11:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T11:00:00.000000+00:00');
  });

  it('compara en microsegundos al avanzar', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000002+00:00');
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000001+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000002+00:00');
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000003+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000003+00:00');
  });

  it('es por miembro: otro miembro no la ve', async () => {
    const a = miembro();
    const b = miembro();
    await recordPriceWrites(a, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(b, C1, K)).toBeNull();
  });

  it('es por círculo', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C2, K)).toBeNull();
    await recordPriceWrites(m, C2, [K], '2026-12-02T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, K)).toBe('2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C2, K)).toBe('2026-12-02T10:00:00.000000+00:00');
  });

  it('es por fila: otra parte o marca no la ve', async () => {
    const m = miembro();
    await recordPriceWrites(m, C1, [K], '2026-12-01T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(m, C1, { partKey: 'part-9', brandKey: K.brandKey })).toBeNull();
    expect(await rememberedPriceWrite(m, C1, { partKey: K.partKey, brandKey: 'brand-9' })).toBeNull();
  });

  it('los miembros de ejemplo no se confunden entre sí', async () => {
    await recordPriceWrites(M1, C1, [K], '2026-12-05T10:00:00.000000+00:00');
    expect(await rememberedPriceWrite(M2, C1, K)).toBeNull();
  });
});

describe('sin IndexedDB', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
  });

  it('recordPriceWrites no lanza y rememberedPriceWrite da null', async () => {
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
    expect(globalThis.indexedDB).toBeUndefined();
    await expect(
      recordPriceWrites('m-sin-idb', C1, [K], '2026-12-01T10:00:00.000000+00:00'),
    ).resolves.toBeUndefined();
    expect(await rememberedPriceWrite('m-sin-idb', C1, K)).toBeNull();
  });
});
