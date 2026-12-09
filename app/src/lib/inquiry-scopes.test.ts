import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { inquiryPlan, isPartnersOnly, loadInquiryScopes } from './inquiry-scopes';

/**
 * Capa de datos de la tarea 4.6 de `add-trade-circles` (`circle-thread-scope#3`): leer `inquiry_scopes` (0098) y
 * decidir a qué ámbito va la consulta. La regla de qué ámbitos valen es de la base (`25_ambitos_de_consulta.sql`).
 * Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
 */

function cliente(filas: { line_id: string; circle_id: string | null; circle_name: string | null }[]) {
  const rpc = vi.fn().mockResolvedValue({ data: filas, error: null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('loadInquiryScopes', () => {
  it('agrupa por línea: mercado si viene la fila sin círculo, y los círculos en su orden', async () => {
    const { client, rpc } = cliente([
      { line_id: 'l1', circle_id: null, circle_name: null },
      { line_id: 'l1', circle_id: 'c-norte', circle_name: 'Norte' },
      { line_id: 'l2', circle_id: 'c-norte', circle_name: 'Norte' },
      { line_id: 'l2', circle_id: 'c-sur', circle_name: 'Sur' },
    ]);
    const m = await loadInquiryScopes(client, ['l1', 'l2', 'l3', 'l1']);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('inquiry_scopes', { p_line_ids: ['l1', 'l2', 'l3'] });
    expect(m.get('l1')).toEqual({ market: true, circles: [{ circleId: 'c-norte', name: 'Norte' }] });
    expect(m.get('l2')).toEqual({
      market: false,
      circles: [
        { circleId: 'c-norte', name: 'Norte' },
        { circleId: 'c-sur', name: 'Sur' },
      ],
    });
    expect(m.has('l3')).toBe(false);
  });

  it('parte en tandas de 200, el máximo de la RPC', async () => {
    const { client, rpc } = cliente([]);
    await loadInquiryScopes(client, Array.from({ length: 450 }, (_, i) => `l${i}`));
    expect(rpc).toHaveBeenCalledTimes(3);
    expect((rpc.mock.calls[2]![1] as { p_line_ids: string[] }).p_line_ids).toHaveLength(50);
  });

  it('el error de la base se propaga', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error('caída') });
    await expect(loadInquiryScopes({ rpc } as unknown as SupabaseClient, ['l1'])).rejects.toThrow('caída');
  });
});

describe('isPartnersOnly e inquiryPlan', () => {
  const norte = { circleId: 'c-norte', name: 'Norte' };
  const sur = { circleId: 'c-sur', name: 'Sur' };

  it('con mercado va al mercado y no es «solo socios», aunque haya círculos', () => {
    const s = { market: true, circles: [norte] };
    expect(isPartnersOnly(s)).toBe(false);
    expect(inquiryPlan(s)).toEqual({ kind: 'market' });
  });

  it('sin datos de ámbito, al mercado y sin insignia: decide la base', () => {
    expect(isPartnersOnly(undefined)).toBe(false);
    expect(inquiryPlan(undefined)).toEqual({ kind: 'market' });
  });

  it('«solo socios» con un círculo va a él sin preguntar', () => {
    const s = { market: false, circles: [norte] };
    expect(isPartnersOnly(s)).toBe(true);
    expect(inquiryPlan(s)).toEqual({ kind: 'circle', circleId: 'c-norte' });
  });

  it('«solo socios» con varios pide elegir, con los círculos en su orden', () => {
    expect(inquiryPlan({ market: false, circles: [norte, sur] })).toEqual({ kind: 'choose', circles: [norte, sur] });
  });

  it('sin mercado ni círculos no hay ámbito', () => {
    const s = { market: false, circles: [] };
    expect(isPartnersOnly(s)).toBe(false);
    expect(inquiryPlan(s)).toEqual({ kind: 'none' });
  });
});
