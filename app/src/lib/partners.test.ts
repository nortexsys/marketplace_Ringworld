import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  PARTNERS_TEXTS,
  circleNoticeText,
  deliveryConfirmed,
  invitationLink,
  invitableCircles,
  invitationMailto,
  loadPartners,
  partnersActions,
  shortDate,
} from './partners';

/**
 * SOC-01, la capa de datos (`lib/partners.ts`). Tablas falsas que ya vienen filtradas «como la RLS»: lo que se
 * prueba es lo que la capa decide encima (qué acciones salen, qué no se pide, qué se ofrece). Sin red.
 *
 * Escrito por Claude Code (Opus 5.5), a mano junto a la capa de datos; no es contrato del arnés.
 */

const A = 'a1000000-0000-4000-8000-000000000001';
const B = 'b2000000-0000-4000-8000-000000000002';
const C = 'c7000000-0000-4000-8000-000000000007';
const D = 'd4000000-0000-4000-8000-000000000004';
const NORTE = '10000000-0000-4000-8000-000000000001';
const SUR = '20000000-0000-4000-8000-000000000002';
const ESTE = '30000000-0000-4000-8000-000000000003';

type Fila = Record<string, unknown>;

function base(tablas: Record<string, Fila[]>, rpcs: Record<string, (a: Fila) => unknown> = {}) {
  const selects: { tabla: string; cols: string; filtros: string[] }[] = [];
  const llamadas: { nombre: string; args: Fila }[] = [];
  const client = {
    from(tabla: string) {
      const filtros: ((r: Fila) => boolean)[] = [];
      const reg = { tabla, cols: '', filtros: [] as string[] };
      selects.push(reg);
      const q = {
        select(cols: string) {
          reg.cols = cols;
          return q;
        },
        eq(c: string, v: unknown) {
          reg.filtros.push(`${c}=${String(v)}`);
          filtros.push((r) => r[c] === v);
          return q;
        },
        gte(c: string, v: string) {
          reg.filtros.push(`${c}>=`);
          filtros.push((r) => String(r[c]) >= v);
          return q;
        },
        in(c: string, vs: unknown[]) {
          reg.filtros.push(`${c} in`);
          filtros.push((r) => vs.includes(r[c]));
          return q;
        },
        then(ok: (v: unknown) => void) {
          const cols = reg.cols.split(',');
          const filas = (tablas[tabla] ?? [])
            .filter((r) => filtros.every((f) => f(r)))
            .map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
          ok({ data: filas, error: null });
        },
      };
      return q;
    },
    async rpc(nombre: string, args: Fila) {
      llamadas.push({ nombre, args });
      const f = rpcs[nombre];
      return { data: f ? f(args) : null, error: null };
    },
  } as unknown as SupabaseClient;
  return { client, selects, llamadas };
}

const hoy = '2026-12-01T10:00:00Z';
const orgs: Fila[] = [
  { id: A, name: 'Rodamientos Ibéricos', country: 'ES', status: 'APPROVED' },
  { id: B, name: 'Nordwälz Lager', country: 'DE', status: 'APPROVED' },
  { id: C, name: 'Kullager Gamma AB', country: 'SE', status: 'APPROVED' },
  { id: D, name: 'Łożyska Wschód', country: 'PL', status: 'APPROVED' },
];
const miembro = (circle: string, org: string, status: string, extra: Fila = {}): Fila => ({
  circle_id: circle,
  org_id: org,
  status,
  via: 'FUNDADORA',
  suspended_since: null,
  proposed_at: '2026-10-01T10:00:00Z',
  joined_at: status === 'ACTIVA' ? '2026-10-03T10:00:00Z' : null,
  ...extra,
});

function escena() {
  return {
    circles: [
      { id: NORTE, name: 'Norte', status: 'ACTIVO', created_by_org_id: A, created_at: '2026-10-01T10:00:00Z', status_changed_at: '2026-10-03T10:00:00Z', activated_at: '2026-10-03T10:00:00Z' },
      { id: SUR, name: 'Sur', status: 'FORMANDOSE', created_by_org_id: B, created_at: hoy, status_changed_at: hoy, activated_at: null },
      { id: ESTE, name: 'Este', status: 'DISUELTO', created_by_org_id: A, created_at: '2026-09-01T10:00:00Z', status_changed_at: '2026-11-14T10:00:00Z', activated_at: '2026-09-02T10:00:00Z' },
    ],
    circle_members: [
      miembro(NORTE, A, 'ACTIVA'),
      miembro(NORTE, B, 'ACTIVA', { suspended_since: '2026-11-20T00:00:00Z' }),
      miembro(NORTE, D, 'ACTIVA', { via: 'ADMISION', joined_at: '2026-11-20T10:00:00Z' }),
      miembro(SUR, B, 'ACTIVA'),
      miembro(SUR, A, 'PROPUESTA'),
      miembro(ESTE, A, 'SALIDA', { exit_reason: 'DISOLUCION' }),
    ],
    circle_admissions: [
      { id: 'adm-c', circle_id: NORTE, org_id: C, proposed_by_org_id: B, status: 'ABIERTA', closed_at: null },
      { id: 'adm-d', circle_id: NORTE, org_id: D, proposed_by_org_id: A, status: 'APROBADA', closed_at: '2026-11-20T10:00:00Z' },
    ],
    circle_admission_votes: [
      { admission_id: 'adm-c', voter_org_id: B, vote: 'SI' },
      { admission_id: 'adm-d', voter_org_id: A, vote: 'SI' },
      { admission_id: 'adm-d', voter_org_id: B, vote: 'SI' },
    ],
    circle_expulsions: [],
    circle_expulsion_votes: [],
    circle_subscriptions: [{ circle_id: NORTE, org_id: A, paid_until: '2027-10-02T10:00:00Z' }],
    circle_formation_acceptances: [{ circle_id: NORTE, org_id: A }],
    organizations: orgs,
  };
}

const rpcs = {
  circle_key_pending: () => [{ member_id: 'x', org_id: D, public_key: '\\x00', version: 2, needs_vote: true }],
  circle_key_receipts: () => [
    { circle_id: NORTE, circle_name: 'Norte', recipient_member_id: 'nueva', recipient_email: 'ana@iberico.test', wrapped_by_org_id: B, wrapped_by_org_name: 'Nordwälz Lager', received_at: hoy },
    { circle_id: NORTE, circle_name: 'Norte', recipient_member_id: 'yo', recipient_email: 'yo@iberico.test', wrapped_by_org_id: A, wrapped_by_org_name: 'Rodamientos Ibéricos', received_at: hoy },
  ],
};
const ADMIN = { memberId: 'yo', orgId: A, role: 'ADMIN' as const };
const EDITOR = { memberId: 'yo', orgId: A, role: 'EDITOR' as const };

describe('loadPartners · lo que ve un ADMIN (partners-screen#2)', () => {
  it('círculos con su estado, empresas y pago; la mía primero y con «(tu empresa)» fuera del dato', async () => {
    const { client } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.circles.map((c) => `${c.name}:${c.status}`)).toEqual(['Norte:ACTIVO', 'Sur:FORMANDOSE', 'Este:DISUELTO']);
    const norte = v.circles[0]!;
    expect(norte.members.map((m) => m.name)).toEqual(['Rodamientos Ibéricos', 'Łożyska Wschód', 'Nordwälz Lager']);
    expect(norte.members[0]!.isMine).toBe(true);
    expect(norte.members.find((m) => m.orgId === B)!.paymentOk).toBe(false);
    expect(norte.myPaidUntil).toBe('2027-10-02T10:00:00Z');
    expect(norte.activeCount).toBe(3);
    expect(norte.canPropose && norte.canLeave).toBe(true);
    expect(norte.members.filter((m) => m.canExpel).map((m) => m.orgId).sort()).toEqual([B, D].sort());
  });

  it('el círculo que se forma caduca a los 30 días y me pide aceptar', async () => {
    const { client } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    const sur = v.circles.find((c) => c.id === SUR)!;
    expect(sur.expiresAt).toBe('2026-12-31T10:00:00.000Z');
    expect(sur.canLeave).toBe(false); // aún es propuesta
    expect(v.formations).toEqual([{ circleId: SUR, circleName: 'Sur', proposedByOrgName: 'Nordwälz Lager' }]);
  });

  it('una votación abierta dice quién votó y nunca se pide el sentido de un voto abierto', async () => {
    const { client, selects } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.votes).toEqual([
      expect.objectContaining({ kind: 'ADMISION', orgName: 'Kullager Gamma AB', votedOrgNames: ['Nordwälz Lager'], pendingOrgNames: ['Rodamientos Ibéricos', 'Łożyska Wschód'], myOrgVoted: false, canVote: true }),
    ]);
    const lecturasDeVotos = selects.filter((s) => s.tabla === 'circle_admission_votes');
    const abiertas = lecturasDeVotos.filter((s) => !s.filtros.includes('vote=SI'));
    expect(abiertas.length).toBeGreaterThan(0);
    for (const s of abiertas) expect(s.cols.split(',')).not.toContain('vote');
  });

  it('ofrece entregar la clave solo a la empresa que mi empresa votó (T-03), con su fecha de admisión', async () => {
    const { client } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.keyDeliveries).toEqual([
      { circleId: NORTE, circleName: 'Norte', orgId: D, orgName: 'Łożyska Wschód', orgCountry: 'PL', admittedAt: '2026-11-20T10:00:00Z' },
    ]);
    const sinMiVoto = escena();
    sinMiVoto.circle_admission_votes = sinMiVoto.circle_admission_votes.filter((x) => x.voter_org_id !== A);
    const otra = await loadPartners(base(sinMiVoto, rpcs).client, ADMIN);
    expect(otra.keyDeliveries).toEqual([]);
  });

  it('el aviso de clave nombra a la persona y el círculo, y no me avisa de mí mismo', async () => {
    const { client } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.keyNotices).toEqual(['ana@iberico.test recibe la clave del círculo Norte']);
  });
});

describe('loadPartners · aceptar una formación con el círculo ya activo (accept_circle, 0084)', () => {
  /** Sur activo: B y D lo activaron pagando; yo (A) sigo propuesta como fundadora. */
  const surActivo = (extraSur: Fila[] = []) => {
    const e = escena();
    e.circles = e.circles.map((c) => (c.id === SUR ? { ...c, status: 'ACTIVO', activated_at: hoy } : c));
    e.circle_members = [...e.circle_members, miembro(SUR, D, 'ACTIVA'), ...extraSur];
    return e;
  };

  it('la fundadora que aún no aceptó sigue viendo la formación pendiente aunque el círculo ya esté activo', async () => {
    const { client } = base(surActivo(), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.formations.map((f) => f.circleId)).toEqual([SUR]);
  });

  it('en cuanto alguien entra por admisión, la propuesta de formación ya no vale y no se ofrece', async () => {
    const { client } = base(surActivo([miembro(SUR, C, 'ACTIVA', { via: 'ADMISION' })]), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.formations).toEqual([]);
  });
});

describe('loadPartners · lo que ve un EDITOR (partners-screen#1)', () => {
  it('lo mismo que ve, sin ninguna acción posible y sin avisos ni entregas', async () => {
    const { client, llamadas } = base(escena(), rpcs);
    const v = await loadPartners(client, EDITOR);
    expect(v.isAdmin).toBe(false);
    expect(v.circles).toHaveLength(3);
    for (const c of v.circles) {
      expect(c.canPropose || c.canLeave).toBe(false);
      expect(c.members.some((m) => m.canExpel)).toBe(false);
    }
    expect(v.votes.every((x) => !x.canVote)).toBe(true);
    expect(v.keyDeliveries).toEqual([]);
    expect(v.keyNotices).toEqual([]);
    expect(llamadas.map((l) => l.nombre)).not.toContain('circle_key_receipts');
    expect(llamadas.map((l) => l.nombre)).not.toContain('circle_key_pending');
  });

  it('sin círculos, una vista vacía con candidatas', async () => {
    const { client } = base({ circles: [], organizations: orgs }, rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.circles).toEqual([]);
    expect(v.candidates.map((c) => c.orgId)).not.toContain(A);
    expect(v.candidates).toHaveLength(3);
  });
});

describe('acciones y utilidades', () => {
  it('cada acción llama a su RPC con sus argumentos', async () => {
    const { client, llamadas } = base({}, { issue_circle_invitation: () => [{ token: 't/k', expires_at: hoy }] });
    await partnersActions.createCircle(client, '  Norte ', [B]);
    await partnersActions.vote(client, 'EXPULSION', 'e1', false);
    await partnersActions.vote(client, 'ADMISION', 'a1', true);
    const inv = await partnersActions.inviteThirdParty(client, NORTE, 'https://x.test');
    expect(llamadas).toEqual([
      { nombre: 'create_circle', args: { p_name: 'Norte', p_org_ids: [B] } },
      { nombre: 'cast_expulsion_vote', args: { p_expulsion_id: 'e1', p_vote: 'NO' } },
      { nombre: 'cast_admission_vote', args: { p_admission_id: 'a1', p_vote: 'SI' } },
      { nombre: 'issue_circle_invitation', args: { p_circle_id: NORTE } },
    ]);
    expect(inv.link).toBe('https://x.test/?invitacion=t%2Fk');
  });

  it('confirmar la entrega exige el nombre exacto, sin distinguir mayúsculas', () => {
    expect(deliveryConfirmed(' łożyska wschód ', 'Łożyska Wschód')).toBe(true);
    expect(deliveryConfirmed('Łożyska', 'Łożyska Wschód')).toBe(false);
  });

  it('fechas como el HTML aprobado y textos con la marca Bearingworld.io', () => {
    expect(shortDate('2026-10-03T10:00:00Z')).toBe('3-oct-2026');
    expect(shortDate(null)).toBe('—');
    expect(PARTNERS_TEXTS.intro).toContain('Bearingworld.io');
    expect(JSON.stringify(PARTNERS_TEXTS)).not.toMatch(/\bRing?world/i);
    expect(invitationMailto('x@y.test', 'Acme', 'Norte', invitationLink('https://a', 'tok'))).toMatch(/^mailto:x%40y\.test\?subject=/);
  });
  it('se invita solo desde un círculo activo en el que mi empresa está activa y al día, y solo un ADMIN (0096)', async () => {
    const { client } = base(escena(), rpcs);
    const v = await loadPartners(client, ADMIN);
    const esperadas = v.circles
      .filter((c) => c.myStatus === 'ACTIVA' && c.status === 'ACTIVO' && !c.members.some((m) => m.isMine && m.paymentOk === false))
      .map((c) => c.id);
    const formandose = { ...v, circles: v.circles.map((c) => ({ ...c, status: 'FORMANDOSE' as const })) };
    expect(invitableCircles(formandose)).toEqual([]);
    const suspendida = {
      ...v,
      circles: v.circles.map((c) => ({ ...c, members: c.members.map((m) => (m.isMine ? { ...m, paymentOk: false } : m)) })),
    };
    expect(invitableCircles(suspendida)).toEqual([]);
    expect(esperadas.length).toBeGreaterThan(0);
    expect(invitableCircles(v).map((c) => c.id)).toEqual(esperadas);
    expect(invitableCircles(v).map((c) => c.id)).not.toContain(ESTE);
    expect(invitableCircles({ ...v, isAdmin: false })).toEqual([]);
  });
});

describe('loadPartners · avisos de círculo (0091, circle-notifications)', () => {
  const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const aviso = (kind: string, dias: number, extra: Fila = {}): Fila => ({
    kind,
    circle_name: 'Norte',
    org_id: null,
    org_name: null,
    actor_org_name: null,
    motion_kind: null,
    result: null,
    created_at: haceDias(dias),
    ...extra,
  });
  const conAvisos = (avisos: Fila[]) => ({ ...escena(), circle_events: avisos });

  it('un ADMIN los recibe hechos texto, el más reciente primero, con su fecha', async () => {
    const avisos = [
      aviso('RECHAZO', 5, { org_id: C, org_name: 'Kullager Gamma AB' }),
      aviso('CONSTITUIDO_PARCIAL', 3),
      aviso('CONSTITUIDO_TOTAL', 1),
    ];
    const v = await loadPartners(base(conAvisos(avisos), rpcs).client, ADMIN);
    expect(v.circleNotices).toEqual([
      `${shortDate(haceDias(1))} · «Norte» queda constituido con todas sus empresas fundadoras.`,
      `${shortDate(haceDias(3))} · «Norte» queda constituido. Alguna empresa fundadora aún no ha respondido.`,
      `${shortDate(haceDias(5))} · Kullager Gamma AB ha rechazado entrar en «Norte».`,
    ]);
  });

  it('solo pide los de los últimos 30 días, y los más viejos no llegan', async () => {
    const { client, selects } = base(conAvisos([aviso('DISUELTO', 40), aviso('DISUELTO', 2)]), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.circleNotices).toHaveLength(1);
    expect(selects.find((s) => s.tabla === 'circle_events')?.filtros).toEqual(['created_at>=']);
  });

  it('un voto dice quién ha votado y nunca el sentido; el cierre da el resultado sin decir quién votó no', async () => {
    const voto = aviso('VOTO', 1, { org_id: D, org_name: 'Łożyska Wschód', actor_org_name: 'Nordwälz Lager', motion_kind: 'ADMISION' });
    const cierre = aviso('VOTACION_CERRADA', 0, { org_id: D, org_name: 'Łożyska Wschód', motion_kind: 'ADMISION', result: 'RECHAZADA' });
    const { client, selects } = base(conAvisos([voto, cierre]), rpcs);
    const v = await loadPartners(client, ADMIN);
    expect(v.circleNotices![1]).toContain('Nordwälz Lager ha votado en la admisión de Łożyska Wschód en «Norte».');
    expect(v.circleNotices![0]).toContain('Votación cerrada: la admisión de Łożyska Wschód en «Norte» ha sido rechazada.');
    for (const n of v.circleNotices!) expect(n).not.toMatch(/(sí|SI|NO|a favor|en contra)/);
    expect(selects.find((s) => s.tabla === 'circle_events')?.cols).not.toMatch(/vote/);
  });

  it('la admisión aprobada no promete precios; a la admitida le habla de «tu empresa»', () => {
    const adm = aviso('ADMITIDA', 0, { org_id: D, org_name: 'Łożyska Wschód' }) as never;
    expect(circleNoticeText(adm, A)).toBe('Łożyska Wschód entra en «Norte». Verá los precios del círculo cuando reciba su clave.');
    expect(circleNoticeText(adm, D)).toBe(
      'Tu empresa entra en «Norte». Verás los precios del círculo cuando una socia te entregue su clave.',
    );
  });

  it('expulsión, disolución y un tipo desconocido (que no se pinta)', () => {
    const exp = aviso('VOTACION_CERRADA', 0, { org_id: C, org_name: 'Kullager Gamma AB', motion_kind: 'EXPULSION', result: 'APROBADA' }) as never;
    expect(circleNoticeText(exp, A)).toBe('Votación cerrada: la expulsión de Kullager Gamma AB en «Norte» ha sido aprobada.');
    expect(circleNoticeText(aviso('DISUELTO', 0) as never, A)).toBe('«Norte» se ha disuelto. Sus hilos quedan en solo lectura.');
    expect(circleNoticeText(aviso('OTRO', 0) as never, A)).toBeNull();
  });

  it('ningún texto habla de correo: sin proveedor no se envía nada (F-223)', () => {
    const textos = Object.values(PARTNERS_TEXTS.circleNotice).map((f) =>
      (f as (...a: string[]) => string)('X', 'ADMISION', 'Y', 'Z'),
    );
    for (const s of textos) expect(s).not.toMatch(/correo|email|mail|enviad/i);
  });

  it('un EDITOR no los pide', async () => {
    const { client, selects } = base(conAvisos([aviso('DISUELTO', 1)]), rpcs);
    const v = await loadPartners(client, EDITOR);
    expect(v.circleNotices).toEqual([]);
    expect(selects.map((s) => s.tabla)).not.toContain('circle_events');
  });
});

describe('loadPartners · una empresa suspendida no vota, no propone y no falta (0092, PO 6-dic)', () => {
  it('una suspendida que no ha votado no sale entre las que faltan', async () => {
    const e = escena();
    e.circle_admission_votes = e.circle_admission_votes.filter((v) => v.admission_id !== 'adm-c');
    const v = await loadPartners(base(e, rpcs).client, ADMIN);
    const adm = v.votes.find((x) => x.id === 'adm-c')!;
    // Norte: A y D al día, B suspendida desde el 20-nov.
    expect(adm.pendingOrgNames).toEqual(['Rodamientos Ibéricos', 'Łożyska Wschód']);
    expect(adm.pendingOrgNames).not.toContain('Nordwälz Lager');
  });

  it('si mi empresa está suspendida, ni voto ni propongo ni expulso; salir sí', async () => {
    const e = escena();
    e.circle_members = e.circle_members.map((m) =>
      m.circle_id === NORTE && m.org_id === A ? { ...m, suspended_since: '2026-12-01T00:00:00Z' } : m,
    );
    const v = await loadPartners(base(e, rpcs).client, ADMIN);
    expect(v.votes.find((x) => x.id === 'adm-c')!.canVote).toBe(false);
    const norte = v.circles.find((c) => c.id === NORTE)!;
    expect(norte.canPropose).toBe(false);
    expect(norte.members.some((m) => m.canExpel)).toBe(false);
    expect(norte.canLeave).toBe(true);
  });

  it('al día, la misma empresa vota, propone y puede proponer expulsiones', async () => {
    const v = await loadPartners(base(escena(), rpcs).client, ADMIN);
    expect(v.votes.find((x) => x.id === 'adm-c')!.canVote).toBe(true);
    const norte = v.circles.find((c) => c.id === NORTE)!;
    expect(norte.canPropose).toBe(true);
    expect(norte.members.some((m) => m.canExpel)).toBe(true);
  });

  it('las ayudas de proponer y expulsar dicen «activas y al día»', () => {
    expect(PARTNERS_TEXTS.dialogs.propose.help).toContain('activas y al día');
    expect(PARTNERS_TEXTS.dialogs.expel.help).toContain('activas y al día');
  });
});
