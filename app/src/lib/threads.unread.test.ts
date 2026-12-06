import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnreadThread } from './thread-reads';

/**
 * F-027 a · la lista de Hilos lleva cuántos elementos sin leer tiene cada hilo (`0082`). Si no se pudo
 * saber, el hilo no lleva el dato: la lista no afirma «todo leído» sin haberlo mirado. Escrito a mano.
 */

/** Una consulta de supabase-js de mentira: cualquier cadena de filtros acaba en `resultado`. */
const filtrosThreads: string[] = [];
let estados: () => { data: unknown; error: unknown } = () => ({ data: [], error: null });
const rpcs: { nombre: string; args: unknown }[] = [];

function consulta(resultado: { data: unknown; error: unknown; count?: number }, filtros: string[] = []) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'in', 'order', 'range', 'or', 'ilike']) q[m] = () => q;
  q.eq = (c: string, v: unknown) => (filtros.push(`${c}=${String(v)}`), q);
  q.is = (c: string, v: unknown) => (filtros.push(`${c} is ${String(v)}`), q);
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok);
  return q;
}

vi.mock('./supabase', () => ({
  supabase: {
    from: (tabla: string) =>
      tabla === 'threads'
        ? consulta({
            data: [
              { id: 'h1', org_low_id: 'yo', org_high_id: 'b', state: 'ABIERTO', last_item_at: '2026-11-18T10:00:00Z', org_low: { name: 'Yo', country: 'ES' }, org_high: { name: 'Levante', country: 'ES' } },
              { id: 'h2', org_low_id: 'yo', org_high_id: 'c', state: 'ABIERTO', last_item_at: '2026-11-17T10:00:00Z', circle_id: 'norte', circle: { name: 'Norte' }, org_low: { name: 'Yo', country: 'ES' }, org_high: { name: 'Julsa', country: 'ES' } },
            ],
            error: null,
            count: 2,
          }, filtrosThreads)
        : consulta({ data: [], error: null }),
    rpc: (nombre: string, args: unknown) => {
      rpcs.push({ nombre, args });
      return Promise.resolve(nombre === 'thread_write_states' ? estados() : { data: [], error: null });
    },
  },
}));

let sinLeer: () => Promise<UnreadThread[]>;
vi.mock('./thread-reads', () => ({ fetchUnreadThreads: () => sinLeer() }));

const { fetchThreadPage } = await import('./threads');

beforeEach(() => {
  sinLeer = async () => [];
  estados = () => ({ data: [], error: null });
  filtrosThreads.length = 0;
  rpcs.length = 0;
});

describe('fetchThreadPage · sin leer (F-027 a)', () => {
  it('cada hilo lleva sus elementos sin leer, y 0 si no tiene ninguno', async () => {
    sinLeer = async () => [
      { threadId: 'h1', counterpartyName: 'Levante', threadState: 'ABIERTO', count: 2, lastUnreadAt: '2026-11-18T10:00:00Z' },
    ];
    const page = await fetchThreadPage({ orgId: 'yo', search: '', page: 1 });
    expect(page.threads.map((t) => [t.id, t.unread])).toEqual([
      ['h1', 2],
      ['h2', 0],
    ]);
  });

  it('si no se puede saber, la lista sale igual y sin el dato', async () => {
    sinLeer = async () => {
      throw new Error('permission denied');
    };
    const page = await fetchThreadPage({ orgId: 'yo', search: '', page: 1 });
    expect(page.threads).toHaveLength(2);
    expect(page.threads.every((t) => !('unread' in t))).toBe(true);
  });
});

describe('fetchThreadPage · ámbito (add-trade-circles 4.2, ADR-004 D-9)', () => {
  it('cada hilo lleva su ámbito: Mercado sin círculo, el nombre del círculo si lo tiene', async () => {
    const page = await fetchThreadPage({ orgId: 'yo', search: '', page: 1 });
    expect(page.threads.map((t) => [t.id, t.scope])).toEqual([
      ['h1', { circleId: null, label: 'Mercado' }],
      ['h2', { circleId: 'norte', label: 'Norte' }],
    ]);
  });

  it('el filtro de ámbito: mercado es circle_id nulo, un círculo es su id, todos no filtra', async () => {
    await fetchThreadPage({ orgId: 'yo', search: '', page: 1, scope: 'mercado' });
    expect(filtrosThreads).toEqual(['circle_id is null']);
    filtrosThreads.length = 0;
    await fetchThreadPage({ orgId: 'yo', search: '', page: 1, scope: 'norte' });
    expect(filtrosThreads).toEqual(['circle_id=norte']);
    filtrosThreads.length = 0;
    await fetchThreadPage({ orgId: 'yo', search: '', page: 1, scope: 'todos' });
    expect(filtrosThreads).toEqual([]);
  });

  it('marca solo lectura los hilos de círculo que ya no se escriben, y solo pregunta por esos', async () => {
    estados = () => ({ data: [{ thread_id: 'h2', state: 'SALIDA' }], error: null });
    const page = await fetchThreadPage({ orgId: 'yo', search: '', page: 1 });
    expect(rpcs.find((r) => r.nombre === 'thread_write_states')?.args).toEqual({ p_ids: ['h2'] });
    expect(page.threads.map((t) => [t.id, t.readOnly])).toEqual([
      ['h1', undefined],
      ['h2', true],
    ]);
  });

  it('un hilo de círculo que se escribe va sin marca; si el estado falla, ningún hilo lleva el dato', async () => {
    estados = () => ({ data: [{ thread_id: 'h2', state: 'ESCRIBE' }], error: null });
    expect((await fetchThreadPage({ orgId: 'yo', search: '', page: 1 })).threads[1]?.readOnly).toBe(false);
    estados = () => ({ data: null, error: { message: 'boom' } });
    const page = await fetchThreadPage({ orgId: 'yo', search: '', page: 1 });
    expect(page.threads.every((t) => !('readOnly' in t))).toBe(true);
  });
});
