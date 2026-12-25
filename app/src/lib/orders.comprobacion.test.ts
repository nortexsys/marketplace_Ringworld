import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Lo que comprueba el navegador de la proveedora sobre un pedido directo (`checkDirectOrderForSupplier`), con cripto
 * de verdad y el cliente supabase mockeado: qué se marca, qué queda sin comprobar y qué no abre.
 */

const { supabase, estado } = vi.hoisted(() => {
  const estado = { fila: null as unknown, par: null as unknown };
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    maybeSingle: () => Promise.resolve({ data: estado.fila, error: null }),
  };
  return { estado, supabase: { from: () => consulta } };
});

vi.mock('./supabase', () => ({ supabase }));
vi.mock('./keys', () => ({ currentKeyPair: () => estado.par, fetchOrgRecipients: async () => [] }));
vi.mock('./price-freshness', () => ({ rememberedPriceWrite: async () => null }));

import { createCircleKeyBytes, encryptCirclePrice, importCircleKey, timestampToMicros, type CircleKey, type Price } from './circle-crypto';
import { encryptContent, generateCek, generateKeyPair, toBytea, wrapCekFor, type SessionKeyPair } from './crypto';
import { buildDirectOrderContent } from './order-crypto';
import { checkDirectOrderForSupplier } from './orders';
import { brandKeyOf, partKeyOf } from './partner-prices';

const CIRCULO = '0a000000-0000-4000-8000-000000000001';
const PROVEEDORA = '0a000000-0000-4000-8000-000000000002';
const FILA_AT = '2026-12-01T10:00:00.000001+00:00';
const PRECIO: Price = { amount: '12.500000', currency: 'EUR', unit: 'ud' };

const pedido = {
  id: 'ped-1',
  origin: 'DIRECTO' as const,
  role: 'PROVEEDOR' as const,
  circleId: CIRCULO,
  partNumber: '6205-2RS',
  brand: 'SKF',
  supplierOrgId: PROVEEDORA,
  createdAt: '2026-12-02T10:00:00+00:00',
};

let yo: SessionKeyPair;
let ck: CircleKey;

async function fila(contenido: unknown, para: SessionKeyPair | null = yo) {
  const cek = await generateCek();
  const { ciphertext, iv } = await encryptContent(contenido, cek);
  const copia = await encryptCirclePrice(
    ck,
    {
      partKey: partKeyOf(pedido.partNumber),
      brandKey: brandKeyOf(pedido.brand),
      circleId: CIRCULO,
      ownerOrgId: PROVEEDORA,
      keyVersion: 1,
      updatedAtMicros: timestampToMicros(FILA_AT),
    },
    PRECIO,
  );
  const w = para ? await wrapCekFor(cek, para.publicKey) : null;
  return {
    content_ciphertext: toBytea(ciphertext),
    content_iv: toBytea(iv),
    price_row_ciphertext: toBytea(copia.ciphertext),
    price_row_iv: toBytea(copia.iv),
    price_row_key_version: 1,
    price_row_updated_at: FILA_AT,
    order_keys: w
      ? [{ wrapped_cek: toBytea(w.wrappedCek), wrap_iv: toBytea(w.wrapIv), ephemeral_pubkey: toBytea(w.ephemeralPublicKey) }]
      : [],
  };
}

const conClave = () => ck;
const sinClave = () => null;
const comprueba = (keyFor: () => CircleKey | null) => checkDirectOrderForSupplier(pedido, 'yo', keyFor);

beforeEach(async () => {
  yo = await generateKeyPair();
  ck = await importCircleKey(createCircleKeyBytes(), CIRCULO, 1);
  estado.par = yo;
});

describe('checkDirectOrderForSupplier', () => {
  it('el precio de la tarifa coincide; otro importe, no', async () => {
    estado.fila = await fila(buildDirectOrderContent(PRECIO));
    expect(await comprueba(conClave)).toEqual({ matches: true, freshness: 'sin-registro' });
    estado.fila = await fila(buildDirectOrderContent({ ...PRECIO, amount: '1.250000' }));
    expect(await comprueba(conClave)).toMatchObject({ matches: false });
  });

  const incompletos: [string, unknown][] = [
    ['unidad vacía', { kind: 'PEDIDO_DIRECTO', price: { ...PRECIO, unit: '' }, notes: null }],
    ['divisa vacía', { kind: 'PEDIDO_DIRECTO', price: { ...PRECIO, currency: ' ' }, notes: null }],
    ['importe que no es un número', { kind: 'PEDIDO_DIRECTO', price: { ...PRECIO, amount: 'doce' }, notes: null }],
    ['importe vacío', { kind: 'PEDIDO_DIRECTO', price: { ...PRECIO, amount: '' }, notes: null }],
    ['otro tipo de contenido', { kind: 'OFERTA', unitPrice: 1, currency: 'EUR' }],
    ['nada', null],
  ];
  it.each(incompletos)('un contenido sin precio completo se marca, con y sin la clave del círculo · %s', async (_n, contenido) => {
    estado.fila = await fila(contenido);
    expect(await comprueba(conClave)).toMatchObject({ matches: false });
    expect(await comprueba(sinClave)).toMatchObject({ matches: false });
  });

  it('un contenido que no abre con la clave del pedido se marca', async () => {
    estado.fila = { ...(await fila(buildDirectOrderContent(PRECIO))), content_ciphertext: '\\x' + 'ab'.repeat(40) };
    expect(await comprueba(sinClave)).toMatchObject({ matches: false });
  });

  it('una clave del pedido que no abre se dice aparte', async () => {
    estado.fila = await fila(buildDirectOrderContent(PRECIO), await generateKeyPair());
    expect(await comprueba(conClave)).toBe('ilegible');
  });

  it('sin clave del pedido, sin sesión o sin la clave del círculo: no se pudo comprobar', async () => {
    estado.fila = await fila(buildDirectOrderContent(PRECIO), null);
    expect(await comprueba(conClave)).toBeNull();
    estado.fila = await fila(buildDirectOrderContent(PRECIO));
    expect(await comprueba(sinClave)).toBeNull();
    estado.par = null;
    expect(await comprueba(conClave)).toBeNull();
  });
});
