import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Anular un adjunto (0105; C5 del PO, 13-dic-2026; `purchase-orders/order-attachments`, «anular un adjunto propio»).
 * Parte de cliente: la etiqueta del historial, la rpc `void_order_attachment` y la lectura de `voided_at`, con el
 * cliente supabase mockeado. La base la prueba `supabase/tests/29_anular_adjunto.sql`.
 */

const { supabase, estado } = vi.hoisted(() => {
  const estado = {
    rpc: [] as { fn: string; args: unknown }[],
    rpcError: null as unknown,
    select: [] as string[],
    filas: [] as unknown[],
  };
  const consulta = {
    select: (cols: string) => {
      estado.select.push(cols);
      return consulta;
    },
    eq: () => consulta,
    order: () => Promise.resolve({ data: estado.filas, error: null }),
  };
  const supabase = {
    rpc: (fn: string, args: unknown) => {
      estado.rpc.push({ fn, args });
      return Promise.resolve({ data: null, error: estado.rpcError });
    },
    from: () => consulta,
  };
  return { supabase, estado };
});

vi.mock('./supabase', () => ({ supabase }));
vi.mock('./keys', () => ({ currentKeyPair: () => null, fetchOrgRecipients: async () => [] }));

import { eventLabel, fetchOrderAttachments, voidOrderAttachment } from './orders';

beforeEach(() => {
  estado.rpc = [];
  estado.rpcError = null;
  estado.select = [];
  estado.filas = [];
});

const pedido = { origin: 'OFERTA' as const, circleName: null };

function anulacion(kind: string) {
  return {
    event: 'order.attachment_voided',
    data: { kind, value: 'adj-1' },
    actorName: 'Ana Ruiz',
    actorOrgName: 'Beta SL',
  };
}

describe('eventLabel · order.attachment_voided', () => {
  it('orden de compra: «Ana Ruiz (Beta SL) anuló una orden de compra»', () => {
    expect(eventLabel(anulacion('ORDEN_COMPRA'), pedido)).toBe('Ana Ruiz (Beta SL) anuló una orden de compra');
  });

  it('albarán o factura: «anuló un albarán o factura»', () => {
    expect(eventLabel(anulacion('ALBARAN_FACTURA'), pedido)).toBe('Ana Ruiz (Beta SL) anuló un albarán o factura');
  });

  it('sin autor, el sujeto es el de siempre y la acción se conserva', () => {
    const e = { ...anulacion('ORDEN_COMPRA'), actorName: null, actorOrgName: null };
    expect(eventLabel(e, pedido)).toBe('Alguien que ya no está en la plataforma anuló una orden de compra');
  });
});

describe('voidOrderAttachment', () => {
  it('llama a la rpc void_order_attachment con p_attachment y nada más', async () => {
    await voidOrderAttachment('adj-1');
    expect(estado.rpc).toEqual([{ fn: 'void_order_attachment', args: { p_attachment: 'adj-1' } }]);
  });

  it('propaga el error de la base', async () => {
    const fallo = { message: 'solo anula la empresa que lo subió' };
    estado.rpcError = fallo;
    await expect(voidOrderAttachment('adj-1')).rejects.toBe(fallo);
  });
});

describe('fetchOrderAttachments · voided_at', () => {
  const fila = (id: string, voided: string | null | undefined) => ({
    id,
    kind: 'ALBARAN_FACTURA',
    storage_path: `ped-1/${id}`,
    byte_size: 10,
    created_at: '2026-12-02T08:05:00Z',
    ...(voided === undefined ? {} : { voided_at: voided }),
    meta_ciphertext: '\\x00',
    meta_iv: '\\x00',
    order_attachment_keys: [],
  });

  it('pide voided_at en el select', async () => {
    await fetchOrderAttachments('ped-1');
    expect(estado.select[0]).toMatch(/\bvoided_at\b/);
  });

  it('lo mapea a voidedAt: la fecha si está anulado, null si no', async () => {
    estado.filas = [fila('a1', '2026-12-13T10:00:00Z'), fila('a2', null)];
    const r = await fetchOrderAttachments('ped-1');
    expect(r.map((a) => [a.id, a.voidedAt])).toEqual([
      ['a1', '2026-12-13T10:00:00Z'],
      ['a2', null],
    ]);
  });

  it('si la fila no trae voided_at, voidedAt es null y no undefined', async () => {
    estado.filas = [fila('a3', undefined)];
    const r = await fetchOrderAttachments('ped-1');
    expect(r[0]!.voidedAt).toBeNull();
  });
});
