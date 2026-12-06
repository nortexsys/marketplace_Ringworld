/**
 * `lib/operator-circles.ts` (`add-trade-circles` 4.4). Escritas por Claude Code (Opus 5.5) junto a la capa de datos:
 * no evalúan al Coder (`CLAUDE.md` §3). La base es un doble mínimo que contesta por tabla.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  circleInvitationFrom,
  confirmCirclePayment,
  fetchOrgCircles,
  fetchRequestCircle,
  OPERATOR_CIRCLES_TEXTS as T,
  setOrgMarketAccess,
  setRequestOrgKind,
  validateCirclePayment,
} from './operator-circles';

type Respuesta = { data: unknown; error: { message: string } | null };

/** Un cliente que contesta cada `from(tabla)` con lo dado y apunta las llamadas a `rpc` y `update`. */
function doble(tablas: Record<string, unknown[]>, rpcError: string | null = null) {
  const rpcs: { fn: string; args: unknown }[] = [];
  const updates: { table: string; values: unknown; eq: unknown[] }[] = [];
  const builder = (table: string): unknown => {
    const filas = tablas[table] ?? [];
    const eqs: unknown[] = [];
    let update: unknown = undefined;
    const res = (): Respuesta => ({ data: filas, error: null });
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (...a: unknown[]) => {
        eqs.push(a);
        return b;
      },
      in: () => b,
      order: () => b,
      limit: () => b,
      update: (v: unknown) => {
        update = v;
        updates.push({ table, values: v, eq: eqs });
        return b;
      },
      maybeSingle: () => Promise.resolve({ data: filas[0] ?? null, error: null }),
      then: (ok: (r: Respuesta) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve(update === undefined ? res() : res()).then(ok, ko),
    };
    return b;
  };
  const client = {
    from: (t: string) => builder(t),
    rpc: (fn: string, args: unknown) => {
      rpcs.push({ fn, args });
      return Promise.resolve({ data: null, error: rpcError ? { message: rpcError } : null });
    },
  } as unknown as SupabaseClient;
  return { client, rpcs, updates };
}

const REQ = '00000000-0000-4000-8000-000000000001';
const ORG = '00000000-0000-4000-8000-0000000000aa';
const NORTE = '00000000-0000-4000-8000-00000000000a';
const SUR = '00000000-0000-4000-8000-00000000000b';
const VIEJO = '00000000-0000-4000-8000-00000000000c';

describe('circleInvitationFrom: el token del enlace', () => {
  it('lee un token bien formado', () => {
    expect(circleInvitationFrom('?invitacion=abcdefghijklmnop_-12')).toBe('abcdefghijklmnop_-12');
  });
  it.each(['', '?otra=1', '?invitacion=corto', '?invitacion=con%20espacio%20dentro0000', '?invitacion=<script>aaaaaaaaaaaa'])(
    'rechaza %s',
    (s) => {
      expect(circleInvitationFrom(s)).toBeNull();
    },
  );
});

describe('fetchRequestCircle: el tipo y la invitación de la solicitud', () => {
  it('sin invitación, editable en revisión', async () => {
    const { client } = doble({
      registration_requests: [{ org_kind: 'OTRA', state: 'PENDING_REVIEW', origin_circle_id: null, invited_by_org_id: null }],
    });
    const v = await fetchRequestCircle(client, REQ);
    expect(v).toEqual({
      kind: 'OTRA',
      kindEditable: true,
      invitation: T.requestNoCircle,
      invited: false,
      marketNote: T.requestMarketNote('OTRA'),
    });
  });
  it('con invitación nombra el círculo y quien invita; decidida, no editable', async () => {
    const { client } = doble({
      registration_requests: [
        { org_kind: 'DISTRIBUIDOR', state: 'INVITED_APPROVED', origin_circle_id: NORTE, invited_by_org_id: ORG },
      ],
      circles: [{ name: 'Norte' }],
      organizations: [{ name: 'Alpha Rodamientos' }],
    });
    const v = await fetchRequestCircle(client, REQ);
    expect(v.invited).toBe(true);
    expect(v.kindEditable).toBe(false);
    expect(v.invitation).toBe(T.requestInvited('Norte', 'Alpha Rodamientos'));
    expect(v.marketNote).toBe(T.requestMarketNote('DISTRIBUIDOR'));
  });
  it('una solicitud que no existe es un error', async () => {
    const { client } = doble({ registration_requests: [] });
    await expect(fetchRequestCircle(client, REQ)).rejects.toThrow('no existe');
  });
});

describe('setRequestOrgKind', () => {
  it('escribe el tipo en la solicitud', async () => {
    const { client, updates } = doble({ registration_requests: [{ id: REQ }] });
    await setRequestOrgKind(client, REQ, 'OTRA');
    expect(updates).toHaveLength(1);
    expect(updates[0]?.values).toEqual({ org_kind: 'OTRA' });
  });
  it('si la base no devuelve la fila (ya decidida), avisa', async () => {
    const { client } = doble({ registration_requests: [] });
    await expect(setRequestOrgKind(client, REQ, 'OTRA')).rejects.toThrow('ya no está en revisión');
  });
});

describe('fetchOrgCircles: permiso de mercado y cobro', () => {
  const tablas = {
    organizations: [{ org_kind: 'OTRA', market_access: false }],
    market_access_events: [{ id: 'e1', to_access: false, note: 'impago', changed_at: '2026-11-02T10:00:00Z' }],
    circle_members: [
      { circle_id: SUR, status: 'ACTIVA', suspended_since: '2026-11-01T00:00:00Z' },
      { circle_id: NORTE, status: 'ACTIVA', suspended_since: null },
      { circle_id: VIEJO, status: 'PROPUESTA', suspended_since: null },
    ],
    circles: [
      { id: NORTE, name: 'Norte', status: 'ACTIVO' },
      { id: SUR, name: 'Sur', status: 'ACTIVO' },
      { id: VIEJO, name: 'Antiguo', status: 'DISUELTO' },
    ],
    circle_subscriptions: [{ circle_id: NORTE, paid_until: '2027-03-01' }],
  };
  it('ordena por nombre y da estado, tono, pagado hasta y si se puede cobrar', async () => {
    const { client } = doble(tablas);
    const v = await fetchOrgCircles(client, ORG);
    expect(v.kind).toBe('OTRA');
    expect(v.kindLabel).toBe(T.marketKind('OTRA'));
    expect(v.marketAccess).toBe(false);
    expect(v.marketLabel).toBe(T.marketOff);
    expect(v.marketEvents).toHaveLength(1);
    expect(v.marketEvents[0]?.text).toMatch(/^Retirado el .* · impago$/);
    expect(v.circles.map((c) => c.circleName)).toEqual(['Antiguo', 'Norte', 'Sur']);
    const [antiguo, norte, sur] = v.circles;
    expect(antiguo).toMatchObject({ stateLabel: 'Círculo disuelto', tone: 'neutral', canConfirm: false, paidUntil: T.neverPaid });
    expect(norte).toMatchObject({ stateLabel: 'Al día', tone: 'ok', canConfirm: true });
    expect(norte?.paidUntil).not.toBe(T.neverPaid);
    expect(sur).toMatchObject({ stateLabel: 'Suspendida por impago', tone: 'warn', canConfirm: true });
  });
  it('sin círculos, lista vacía', async () => {
    const { client } = doble({ organizations: [{ org_kind: 'DISTRIBUIDOR', market_access: true }] });
    const v = await fetchOrgCircles(client, ORG);
    expect(v.circles).toEqual([]);
    expect(v.marketLabel).toBe(T.marketOn);
  });
});

describe('setOrgMarketAccess y confirmCirclePayment', () => {
  it('el permiso va por la RPC, con la nota recortada o nula', async () => {
    const { client, rpcs } = doble({});
    await setOrgMarketAccess(client, ORG, true, '  ');
    await setOrgMarketAccess(client, ORG, false, ' impago ');
    expect(rpcs).toEqual([
      { fn: 'set_org_market_access', args: { p_org_id: ORG, p_access: true, p_note: null } },
      { fn: 'set_org_market_access', args: { p_org_id: ORG, p_access: false, p_note: 'impago' } },
    ]);
  });
  it('un error de la base sube con el nombre de la RPC', async () => {
    const { client } = doble({}, 'solo el operador');
    await expect(setOrgMarketAccess(client, ORG, true, '')).rejects.toThrow('set_org_market_access: solo el operador');
  });
  it('el pago valida la fecha antes de llamar', async () => {
    const { client, rpcs } = doble({});
    await expect(confirmCirclePayment(client, { circleId: NORTE, orgId: ORG, date: '2999-01-01', note: '' })).rejects.toThrow(
      T.paymentInvalidDate,
    );
    expect(rpcs).toHaveLength(0);
  });
  it('el pago va por la RPC con sus cuatro argumentos', async () => {
    const { client, rpcs } = doble({});
    await confirmCirclePayment(client, { circleId: NORTE, orgId: ORG, date: '2026-12-01', note: ' transferencia ' });
    expect(rpcs).toEqual([
      {
        fn: 'confirm_circle_payment',
        args: { p_circle_id: NORTE, p_org_id: ORG, p_payment_date: '2026-12-01', p_note: 'transferencia' },
      },
    ]);
  });
});

describe('validateCirclePayment', () => {
  const ahora = new Date('2026-12-06T12:00:00Z');
  it('vacía o futura no vale', () => {
    expect(validateCirclePayment('', '', ahora)).toBe(T.paymentInvalidDate);
    expect(validateCirclePayment('2026-12-31', '', ahora)).toBe(T.paymentInvalidDate);
  });
  it('hoy y sin nota vale', () => {
    expect(validateCirclePayment('2026-12-06', '', ahora)).toBeNull();
  });
  it('una nota demasiado larga no vale', () => {
    expect(validateCirclePayment('2026-12-01', 'x'.repeat(5000), ahora)).toBe(T.paymentInvalidNote);
  });
});
