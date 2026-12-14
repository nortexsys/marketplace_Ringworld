import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  THREAD_SCOPE_TEXTS,
  WRITE_STATES,
  fetchWriteStates,
  isReadOnly,
  loadScopeFilters,
  loadThreadScope,
  readOnlyNotice,
  scopeTag,
  sortScopeOptions,
  withCurrent,
  withoutActions,
} from './thread-scope';

/**
 * `add-trade-circles` 4.2 · capa de datos del ámbito de un hilo (ADR-004 D-5, D-9; MSG-01-C, MSG-02-C).
 * Escrito a mano por Claude Code; no es contrato del arnés.
 */

type Fila = Record<string, unknown>;
const YO = 'a0000000-0000-4000-8000-000000000001';
const BETA = 'b0000000-0000-4000-8000-000000000002';
const GAMMA = 'c0000000-0000-4000-8000-000000000003';
const NORTE = '10000000-0000-4000-8000-000000000001';
const SUR = '20000000-0000-4000-8000-000000000002';
const ESTE = '30000000-0000-4000-8000-000000000003';
const OESTE = '40000000-0000-4000-8000-000000000004';

const orgs: Record<string, { id: string; name: string }> = {
  [YO]: { id: YO, name: 'Yo SA' },
  [BETA]: { id: BETA, name: 'Beta SL' },
  [GAMMA]: { id: GAMMA, name: 'Gamma SA' },
};
const circulos: Record<string, { name: string; status: string }> = {
  [NORTE]: { name: 'Norte', status: 'ACTIVO' },
  [SUR]: { name: 'Sur', status: 'DISUELTO' },
  [ESTE]: { name: 'Este', status: 'ACTIVO' },
  [OESTE]: { name: 'Oeste', status: 'FORMANDOSE' },
};

const hilo = (id: string, otra: string, circle: string | null): Fila => ({
  id,
  org_low_id: YO,
  org_high_id: otra,
  circle_id: circle,
  circle: circle ? { name: circulos[circle]!.name } : null,
  org_low: orgs[YO],
  org_high: orgs[otra],
});
const miembro = (circle: string, org: string, status = 'ACTIVA', suspended: string | null = null): Fila => ({
  circle_id: circle,
  org_id: org,
  status,
  suspended_since: suspended,
  circle: circulos[circle],
});

interface Escena {
  threads: Fila[];
  circle_members: Fila[];
  estado?: () => { data: unknown; error: unknown };
  sinLeer?: Fila[];
}

function base(e: Escena) {
  const llamadas: { rpc: string; args: Fila | undefined }[] = [];
  const selects: { tabla: string; cols: string }[] = [];
  const client = {
    from(tabla: string) {
      const filtros: ((r: Fila) => boolean)[] = [];
      const filas = () =>
        ((tabla === 'threads' ? e.threads : tabla === 'circle_members' ? e.circle_members : []) as Fila[]).filter((r) =>
          filtros.every((f) => f(r)),
        );
      const q = {
        select(cols: string) {
          selects.push({ tabla, cols });
          return q;
        },
        eq(c: string, v: unknown) {
          filtros.push((r) => r[c] === v);
          return q;
        },
        in(c: string, vs: unknown[]) {
          filtros.push((r) => vs.includes(r[c]));
          return q;
        },
        maybeSingle() {
          return Promise.resolve({ data: filas()[0] ?? null, error: null });
        },
        then(ok: (v: unknown) => unknown) {
          return Promise.resolve({ data: filas(), error: null }).then(ok);
        },
      };
      return q;
    },
    rpc(nombre: string, args?: Fila) {
      llamadas.push({ rpc: nombre, args });
      if (nombre === 'thread_write_state') return Promise.resolve((e.estado ?? (() => ({ data: 'ESCRIBE', error: null })))());
      if (nombre === 'unread_threads') return Promise.resolve({ data: e.sinLeer ?? [], error: null });
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as SupabaseClient;
  return { client, llamadas, selects };
}

/** Yo y Beta: hilo de mercado, hilo de Norte (activo) y de Sur (disuelto); compartimos también Este, sin hilo. */
const escena = (extra: Partial<Escena> = {}): Escena => ({
  threads: [hilo('h-sur', BETA, SUR), hilo('h-mercado', BETA, null), hilo('h-norte', BETA, NORTE), hilo('h-gamma', GAMMA, null)],
  circle_members: [
    miembro(NORTE, YO),
    miembro(NORTE, BETA),
    miembro(SUR, YO),
    miembro(SUR, BETA),
    miembro(ESTE, YO),
    miembro(ESTE, BETA),
    miembro(OESTE, YO),
  ],
  ...extra,
});

describe('thread-scope · lógica pura', () => {
  it('un hilo sin círculo es de Mercado; uno de círculo lleva su nombre', () => {
    expect(scopeTag(null, null)).toEqual({ circleId: null, label: 'Mercado' });
    expect(scopeTag(NORTE, 'Norte')).toEqual({ circleId: NORTE, label: 'Norte' });
    expect(scopeTag(NORTE, null).label).toBe(THREAD_SCOPE_TEXTS.unknownCircle);
    expect(scopeTag(NORTE, '   ').label).toBe(THREAD_SCOPE_TEXTS.unknownCircle);
  });

  it('cada estado de solo lectura tiene su texto; ESCRIBE, SIN_MERCADO y desconocido no avisan', () => {
    expect(readOnlyNotice('SALIDA')).toBe('Cerrado por salida del círculo');
    expect(readOnlyNotice('CIRCULO_SUSPENDIDO')).toBe('Círculo suspendido');
    expect(readOnlyNotice('EMPRESA_SUSPENDIDA')).toBe('Tu empresa está suspendida en este círculo');
    expect(readOnlyNotice('CIRCULO_DISUELTO')).toBe('Círculo disuelto');
    expect(readOnlyNotice('ESCRIBE')).toBeNull();
    expect(readOnlyNotice('SIN_MERCADO')).toBeNull();
    expect(readOnlyNotice(null)).toBeNull();
    for (const s of WRITE_STATES) expect(isReadOnly(s)).toBe(s !== 'ESCRIBE' && s !== 'SIN_MERCADO');
  });

  it('Mercado primero y los círculos por nombre', () => {
    const t = (circleId: string | null, label: string) => ({ circleId, label });
    expect(sortScopeOptions([t(SUR, 'Sur'), t(NORTE, 'Norte'), t(null, 'Mercado')]).map((x) => x.label)).toEqual([
      'Mercado',
      'Norte',
      'Sur',
    ]);
  });

  it('el texto de ayuda del campo dice el ámbito', () => {
    expect(THREAD_SCOPE_TEXTS.composerPlaceholder('Beta SL', scopeTag(null, null))).toBe('Escribe a Beta SL en el mercado');
    expect(THREAD_SCOPE_TEXTS.composerPlaceholder('Beta SL', scopeTag(NORTE, 'Norte'))).toBe(
      'Escribe a Beta SL en el círculo «Norte»',
    );
  });
});

describe('thread-scope · loadThreadScope (MSG-02-C)', () => {
  it('Mercado, los hilos con esa empresa y los círculos compartidos sin hilo; no los de otra empresa', async () => {
    const { client, llamadas } = base(escena());
    const v = await loadThreadScope(client, 'h-norte', YO);
    expect(v.counterpartyId).toBe(BETA);
    expect(v.counterpartyName).toBe('Beta SL');
    expect(v.current).toMatchObject({ key: NORTE, threadId: 'h-norte', label: 'Norte' });
    expect(v.options.map((o) => [o.label, o.threadId])).toEqual([
      ['Mercado', 'h-mercado'],
      ['Este', null],
      ['Norte', 'h-norte'],
      ['Sur', 'h-sur'],
    ]);
    expect(v.readOnlyNotice).toBeNull();
    expect(v.composerPlaceholder).toBe('Escribe a Beta SL en el círculo «Norte»');
    expect(llamadas).toContainEqual({ rpc: 'thread_write_state', args: { t_id: 'h-norte' } });
  });

  it('Mercado siempre está, aunque no haya hilo de mercado todavía', async () => {
    const { client } = base(escena({ threads: [hilo('h-norte', BETA, NORTE)] }));
    const v = await loadThreadScope(client, 'h-norte', YO);
    expect(v.options[0]).toMatchObject({ key: 'mercado', label: 'Mercado', threadId: null });
  });

  it('no ofrece un círculo en el que la otra no puede escribir (suspendida o fuera) ni uno que se forma', async () => {
    const members = escena().circle_members.map((m) =>
      m.circle_id === ESTE && m.org_id === BETA ? { ...m, suspended_since: '2026-12-01T00:00:00Z' } : m,
    );
    const { client } = base(escena({ circle_members: members }));
    const v = await loadThreadScope(client, 'h-mercado', YO);
    expect(v.options.map((o) => o.label)).toEqual(['Mercado', 'Norte', 'Sur']);
  });

  it('marca con un punto los hilos con algo sin leer', async () => {
    const { client } = base(escena({ sinLeer: [{ thread_id: 'h-sur', unread_count: 2 }] }));
    const v = await loadThreadScope(client, 'h-norte', YO);
    expect(v.options.filter((o) => o.unread).map((o) => o.label)).toEqual(['Sur']);
  });

  it('si la base dice SALIDA, el aviso es «Cerrado por salida del círculo» (circle-thread-access#4)', async () => {
    const { client } = base(escena({ estado: () => ({ data: 'SALIDA', error: null }) }));
    expect((await loadThreadScope(client, 'h-norte', YO)).readOnlyNotice).toBe('Cerrado por salida del círculo');
  });

  it('suspended-counterparty#2 · con la otra suspendida, el aviso sale en mercado y en círculo sin decir por qué', async () => {
    const aviso = 'Esta empresa no está disponible en Bearingworld.io ahora mismo';
    expect(readOnlyNotice('OTRA_NO_DISPONIBLE')).toBe(aviso);
    expect(aviso).not.toMatch(/suspend|impago|pago|cobro/i);
    const { client } = base(escena({ estado: () => ({ data: 'OTRA_NO_DISPONIBLE', error: null }) }));
    expect((await loadThreadScope(client, 'h-mercado', YO)).readOnlyNotice).toBe(aviso);
    expect((await loadThreadScope(client, 'h-norte', YO)).readOnlyNotice).toBe(aviso);
  });

  it('si el estado falla o no es uno conocido, no se afirma nada (F-023)', async () => {
    const falla = base(escena({ estado: () => ({ data: null, error: { message: 'boom' } }) }));
    expect((await loadThreadScope(falla.client, 'h-norte', YO)).readOnlyNotice).toBeNull();
    const raro = base(escena({ estado: () => ({ data: 'OTRA_COSA', error: null }) }));
    expect((await loadThreadScope(raro.client, 'h-norte', YO)).readOnlyNotice).toBeNull();
  });

  it('los embeds van con la clave ajena nombrada (F-020)', async () => {
    const { client, selects } = base(escena());
    await loadThreadScope(client, 'h-mercado', YO);
    const deHilos = selects.filter((s) => s.tabla === 'threads');
    expect(deHilos.length).toBe(2);
    expect(deHilos.every((s) => s.cols.includes('circles!threads_circle_id_fkey(name)'))).toBe(true);
    expect(deHilos[0]!.cols).toContain('organizations!threads_org_low_id_fkey');
  });

  it('un hilo que no leo se trata como inexistente', async () => {
    const { client } = base(escena());
    await expect(loadThreadScope(client, 'no-existe', YO)).rejects.toThrow('no existe o no es de tu organización');
  });

  it('withCurrent abre otro ámbito: sin aviso, con su texto de ayuda; una clave que no está no cambia nada', async () => {
    const { client } = base(escena({ estado: () => ({ data: 'CIRCULO_DISUELTO', error: null }) }));
    const v = await loadThreadScope(client, 'h-sur', YO);
    expect(v.readOnlyNotice).toBe('Círculo disuelto');
    const este = withCurrent(v, ESTE);
    expect(este.current).toMatchObject({ key: ESTE, threadId: null });
    expect(este.readOnlyNotice).toBeNull();
    expect(este.composerPlaceholder).toBe('Escribe a Beta SL en el círculo «Este»');
    expect(withCurrent(v, 'no-esta')).toBe(v);
    expect(withCurrent(v, SUR).readOnlyNotice).toBe('Círculo disuelto');
  });
});

describe('thread-scope · filtro de la lista (MSG-01-C)', () => {
  it('Todos, Mercado y mis círculos por nombre, sin los que se están formando', async () => {
    const { client } = base(escena());
    expect(await loadScopeFilters(client, YO)).toEqual([
      { value: 'todos', label: 'Todos' },
      { value: 'mercado', label: 'Mercado' },
      { value: ESTE, label: 'Este' },
      { value: NORTE, label: 'Norte' },
      { value: SUR, label: 'Sur' },
    ]);
  });

  it('fetchWriteStates pide el lote y descarta lo que no reconoce', async () => {
    const llamadas: unknown[] = [];
    const client = {
      rpc: (n: string, a: unknown) => {
        llamadas.push([n, a]);
        return Promise.resolve({
          data: [
            { thread_id: 'h1', state: 'SALIDA' },
            { thread_id: 'h2', state: 'RARO' },
          ],
          error: null,
        });
      },
    } as unknown as SupabaseClient;
    const m = await fetchWriteStates(client, ['h1', 'h2']);
    expect(llamadas).toEqual([['thread_write_states', { p_ids: ['h1', 'h2'] }]]);
    expect([...m.entries()]).toEqual([['h1', 'SALIDA']]);
    expect((await fetchWriteStates(client, [])).size).toBe(0);
  });
});

describe('thread-scope · solo lectura en las tablas de negociación (circle-thread-access#4)', () => {
  it('quita las acciones de cada fila y deja las filas', () => {
    const filas = [
      { id: 'a', actions: ['aceptar', 'rechazar'] },
      { id: 'b', actions: [] as string[] },
    ];
    const sin = withoutActions(filas);
    expect(sin.map((f) => [f.id, f.actions.length])).toEqual([
      ['a', 0],
      ['b', 0],
    ]);
    expect(filas[0]!.actions).toHaveLength(2);
  });
});
