/**
 * SOC-01 · Socios: la capa de datos (`add-trade-circles` tarea 4.1; spec `trade-circles/partners-screen`,
 * `circle-formation`, `circle-admission`, `circle-exit`, `third-party-invitation`; `circle-pricing/
 * circle-key-pending#1` y `#2`). Escrita a mano antes del Coder (UMBRAL-FABRICA-V1 §1): el Coder recibe
 * `PartnersView` ya calculada y los textos de `PARTNERS_TEXTS`, y no decide nada.
 *
 * Lee con la sesión del usuario y la RLS de la 0084 decide qué llega. Lo que esta capa añade encima:
 *   · **El sentido de un voto abierto no se pide** (`partners-screen#2`): de una votación abierta solo se lee
 *     qué empresas han votado. La RLS de la 0084 sí lo deja leer a las socias activas; la pantalla no lo usa (F-293).
 *   · Las acciones de ADMIN solo salen marcadas como posibles para un ADMIN (`partners-screen#1`); la base las
 *     rechaza igual a quien no lo es.
 *   · Los avisos de círculo (0091, `circle-notifications`) llegan hechos texto; el de un voto dice quién ha votado y
 *     nunca el sentido, porque la base no lo guarda en el aviso.
 *   · La entrega de clave por voto (T-03) se ofrece solo a un ADMIN cuya empresa votó SI a esa empresa, o
 *     aceptó la formación si es fundadora; la base lo comprueba otra vez (0088, decisión 3).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { type Me, deliverKeyToAdmittedOrg, fetchKeyReceipts, syncCircleKeys } from './circle-keyring';

// -----------------------------------------------------------------------------
// Tipos de la vista
// -----------------------------------------------------------------------------

export type CircleStatus = 'FORMANDOSE' | 'ACTIVO' | 'SUSPENDIDO' | 'DISUELTO';
export type MemberStatus = 'PROPUESTA' | 'ACTIVA' | 'SALIDA';

export interface PartnerRow {
  orgId: string;
  name: string;
  country: string;
  status: MemberStatus;
  /** `null` mientras no está ACTIVA. */
  paymentOk: boolean | null;
  /** `joined_at` (o `proposed_at` si aún es propuesta). */
  since: string | null;
  isMine: boolean;
  /** Un ADMIN de una empresa ACTIVA puede proponer su expulsión (no la propia, no si ya hay una abierta). */
  canExpel: boolean;
}

export interface CircleCard {
  id: string;
  name: string;
  status: CircleStatus;
  /** Activo/suspendido: `activated_at`; formándose: `created_at`; disuelto: `status_changed_at`. */
  date: string;
  /** Formándose: el día que caduca si no se forma (30 días, 0084). */
  expiresAt: string | null;
  proposedByOrgName: string;
  activeCount: number;
  /** Mi `paid_until` en este círculo, si mi empresa tiene suscripción. */
  myPaidUntil: string | null;
  myStatus: MemberStatus;
  /** Las que siguen en el círculo (sin las que salieron). */
  members: PartnerRow[];
  canPropose: boolean;
  canLeave: boolean;
}

export interface OpenVote {
  kind: 'ADMISION' | 'EXPULSION';
  id: string;
  circleId: string;
  circleName: string;
  orgName: string;
  proposedByOrgName: string;
  /** Empresas que ya votaron, sin el sentido (partners-screen#2). */
  votedOrgNames: string[];
  /** Empresas activas del círculo que aún deben votar (sin la que se vota), como el HTML aprobado. */
  pendingOrgNames?: string[];
  myOrgVoted: boolean;
  canVote: boolean;
}

export interface FormationInvite {
  circleId: string;
  circleName: string;
  proposedByOrgName: string;
}

export interface KeyDelivery {
  circleId: string;
  circleName: string;
  orgId: string;
  orgName: string;
  orgCountry: string;
  admittedAt: string | null;
}

export interface Candidate {
  orgId: string;
  name: string;
  country: string;
}

export interface PartnersView {
  isAdmin: boolean;
  myOrgId: string;
  /** «<persona> recibe la clave del círculo <C>», solo para un ADMIN (0090). */
  keyNotices: string[];
  /**
   * Avisos de círculo de los últimos 30 días, el más reciente primero, solo para un ADMIN (0091,
   * `circle-notifications`): rechazos, votos (sin su sentido), cierres, admisiones, constitución y disolución.
   * Opcional hasta que el contrato de SOC-01 se amplíe (tarea 7.3): sus pruebas construyen la vista sin él.
   * `loadPartners` siempre la rellena.
   */
  circleNotices?: string[];
  formations: FormationInvite[];
  keyDeliveries: KeyDelivery[];
  votes: OpenVote[];
  circles: CircleCard[];
  /** Empresas que puedo proponer: visibles, aprobadas y que no son la mía. */
  candidates: Candidate[];
}

// -----------------------------------------------------------------------------
// Literales (el Coder no escribe ni uno)
// -----------------------------------------------------------------------------

export const PARTNERS_TEXTS = {
  eyebrow: 'Círculos',
  title: 'Socios',
  intro:
    'Tus círculos privados con otras empresas de Bearingworld.io. Dentro de cada círculo las empresas ven el precio que cada una cargó en su inventario y conversan en hilos propios del círculo.',
  createCircle: 'Crear círculo',
  inviteCompany: 'Invitar a una empresa',
  pendingTitle: 'Pendiente de ti',
  formationText: (by: string, circle: string, myOrg: string) =>
    `${by} propone formar el círculo «${circle}» con ${myOrg}. Aceptar cuenta como tu voto a favor de las demás empresas fundadoras.`,
  accept: 'Aceptar',
  decline: 'Rechazar',
  keyDeliveryText: (org: string, circle: string) =>
    `${org} ha sido admitida en «${circle}». Tu empresa votó a favor: entrega la clave del círculo para que vea los precios.`,
  keyDeliveryButton: (circle: string, org: string) => `Entregar la clave de ${circle} a ${org}`,
  votesTitle: 'Votaciones abiertas',
  votesColumns: ['Tipo', 'Empresa', 'Círculo', 'Propuesta por', 'Han votado', 'Tu voto'] as const,
  voteKind: { ADMISION: 'Admisión', EXPULSION: 'Expulsión' } as const,
  voteYes: 'Votar sí',
  voteNo: 'Votar no',
  voted: 'Votado',
  votesNote: 'El sentido de cada voto no se muestra hasta que la votación se cierra. Un solo «no» la rechaza.',
  circlesTitle: 'Tus círculos',
  noCircles: 'Tu empresa no está en ningún círculo todavía.',
  circleStatus: { FORMANDOSE: 'Formándose', ACTIVO: 'Activo', SUSPENDIDO: 'Suspendido', DISUELTO: 'Disuelto' } as const,
  circleSince: (date: string, n: number) => `Desde ${date} · ${n} ${n === 1 ? 'empresa' : 'empresas'}`,
  circleForming: (by: string, date: string) => `Propuesto por ${by} · caduca el ${date} si no se forma`,
  circleDissolved: (date: string) => `Disuelto el ${date} · sus hilos quedan en solo lectura`,
  myPaidUntil: (date: string) => `Tu suscripción al día hasta ${date}`,
  myUnpaid: 'Tu suscripción no está al día',
  proposeCompany: 'Proponer una empresa',
  leaveCircle: 'Salir del círculo',
  membersColumns: ['Empresa', 'País', 'En el círculo', 'Pago', 'Desde', ''] as const,
  myOrgSuffix: ' (tu empresa)',
  memberStatus: { PROPUESTA: 'Propuesta', ACTIVA: 'Activa', SALIDA: 'Salió' } as const,
  paymentOk: 'Al día',
  paymentPending: 'Suspendida · pago pendiente',
  none: '—',
  proposeExpulsion: 'Proponer expulsión',
  cancel: 'Cancelar',
  dialogs: {
    create: {
      title: 'Crear círculo',
      help: 'El círculo se activa cuando al menos otra empresa acepta y las dos tenéis la suscripción del círculo al día.',
      nameLabel: 'Nombre del círculo',
      orgsLabel: 'Empresas que propones',
      orgsHelp: 'Puedes proponer varias. Si no está en Bearingworld.io, invítala.',
      submit: 'Crear y proponer',
    },
    invite: {
      title: 'Invitar a una empresa',
      help: 'Para una empresa que aún no está en Bearingworld.io. Recibirá un enlace de alta; primero aprueba su registro el administrador de la plataforma y después vota el círculo.',
      nameLabel: 'Nombre de la empresa',
      emailLabel: 'Email de contacto',
      circleLabel: 'Círculo',
      submit: 'Enviar invitación',
      ready: 'Invitación lista. El enlace vale 7 días y se usa una sola vez:',
      openMail: 'Abrir en el correo',
    },
    propose: {
      title: (circle: string) => `Proponer una empresa en «${circle}»`,
      help: 'Entra si votan a favor los administradores de todas las empresas activas y al día del círculo. Un solo «no» la rechaza.',
      orgLabel: 'Empresa',
      submit: 'Proponer',
    },
    expel: {
      title: 'Proponer expulsión',
      help: 'La expulsión necesita el voto favorable de todas las demás empresas activas y al día del círculo. Si sale adelante, la empresa pierde los hilos del círculo y la clave se renueva.',
      submit: 'Proponer expulsión',
    },
    leave: {
      title: (circle: string) => `Salir de «${circle}»`,
      help: 'Tu empresa perderá las conversaciones de este círculo y dejará de ver los precios de las socias. Tus precios en este círculo se borran. Los pedidos del círculo se conservan. No se puede deshacer: para volver, el círculo tendría que admitiros de nuevo.',
      submit: 'Salir del círculo',
    },
    deliver: {
      title: (circle: string, org: string) => `Entregar la clave de ${circle} a ${org}`,
      help: 'Con la clave, las personas de esta empresa verán los precios del círculo. Comprueba que es la empresa que votaste.',
      detail: (org: string, country: string, circle: string, date: string) =>
        `${org} · ${country} · admitida en «${circle}» el ${date}`,
      confirmLabel: 'Escribe el nombre de la empresa para confirmar',
      submit: 'Entregar la clave',
    },
  },
  keyNotice: (who: string, circle: string) => `${who} recibe la clave del círculo ${circle}`,
  // Avisos de círculo (0091). Ninguno dice el sentido de un voto ni promete precios: eso llega con la clave.
  circleNoticesTitle: 'Avisos de tus círculos',
  circleNotice: {
    RECHAZO: (org: string, circle: string) => `${org} ha rechazado entrar en «${circle}».`,
    VOTO: (voter: string, kind: 'ADMISION' | 'EXPULSION', org: string, circle: string) =>
      `${voter} ha votado en la ${kind === 'ADMISION' ? 'admisión' : 'expulsión'} de ${org} en «${circle}».`,
    VOTACION_CERRADA: (kind: 'ADMISION' | 'EXPULSION', org: string, circle: string, approved: boolean) =>
      `Votación cerrada: la ${kind === 'ADMISION' ? 'admisión' : 'expulsión'} de ${org} en «${circle}» ha sido ${
        approved ? 'aprobada' : 'rechazada'
      }.`,
    ADMITIDA: (org: string, circle: string) =>
      `${org} entra en «${circle}». Verá los precios del círculo cuando reciba su clave.`,
    ADMITIDA_MINE: (circle: string) =>
      `Tu empresa entra en «${circle}». Verás los precios del círculo cuando una socia te entregue su clave.`,
    CONSTITUIDO_PARCIAL: (circle: string) =>
      `«${circle}» queda constituido. Alguna empresa fundadora aún no ha respondido.`,
    CONSTITUIDO_TOTAL: (circle: string) => `«${circle}» queda constituido con todas sus empresas fundadoras.`,
    DISUELTO: (circle: string) => `«${circle}» se ha disuelto. Sus hilos quedan en solo lectura.`,
  },
  circleNoticeLine: (date: string, text: string) => `${date} · ${text}`,
  loading: 'Cargando tus círculos…',
} as const;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «3-oct-2026», como el HTML aprobado. Fecha local. `—` si no hay. */
export function shortDate(iso: string | null): string {
  if (!iso) return PARTNERS_TEXTS.none;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return PARTNERS_TEXTS.none;
  return `${d.getDate()}-${MESES[d.getMonth()]}-${d.getFullYear()}`;
}

/**
 * Los círculos desde los que puedo invitar a un tercero: ADMIN, el círculo ACTIVO y mi empresa ACTIVA y al día (0096:
 * F-301, no se invita desde un círculo que se forma; F-304, una suspendida no invita). La base lo exige igual.
 */
export function invitableCircles(view: PartnersView): CircleCard[] {
  if (!view.isAdmin) return [];
  return view.circles.filter(
    (c) => c.status === 'ACTIVO' && c.myStatus === 'ACTIVA' && !c.members.some((m) => m.isMine && m.paymentOk === false),
  );
}

export { isValidEmail } from './invitations';

/** Las candidatas a proponer en un círculo: las visibles que no están ya en él (propuestas o activas). */
export function proposableFor(view: PartnersView, circle: CircleCard): Candidate[] {
  const dentro = new Set(circle.members.map((m) => m.orgId));
  return view.candidates.filter((c) => !dentro.has(c.orgId));
}

/** El botón de entregar la clave se habilita solo si se escribe el nombre exacto (sin distinguir mayúsculas). */
export function deliveryConfirmed(typed: string, orgName: string): boolean {
  return typed.trim().toLocaleLowerCase('es') === orgName.trim().toLocaleLowerCase('es');
}

/** El enlace de alta de una invitación. La solicitud de registro (tarea 4.4) lee `?invitacion=`. */
export function invitationLink(origin: string, token: string): string {
  return `${origin}/?invitacion=${encodeURIComponent(token)}`;
}

/** Un `mailto:` para que el ADMIN la mande desde su correo: Bearingworld.io no envía correo por él. */
export function invitationMailto(email: string, companyName: string, circleName: string, link: string): string {
  const asunto = `Invitación al círculo ${circleName} en Bearingworld.io`;
  const cuerpo = `Hola, ${companyName}:\n\nOs invitamos al círculo «${circleName}» en Bearingworld.io. Para solicitar el alta, usad este enlace (vale 7 días y una sola vez):\n\n${link}\n`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

// -----------------------------------------------------------------------------
// Lectura
// -----------------------------------------------------------------------------

interface FilaCirculo {
  id: string;
  name: string;
  status: CircleStatus;
  created_by_org_id: string;
  created_at: string;
  status_changed_at: string;
  activated_at: string | null;
}
interface FilaMiembro {
  circle_id: string;
  org_id: string;
  status: MemberStatus;
  via: 'FUNDADORA' | 'ADMISION';
  suspended_since: string | null;
  proposed_at: string;
  joined_at: string | null;
}
interface FilaMocion {
  id: string;
  circle_id: string;
  org_id: string;
  proposed_by_org_id: string;
  status: string;
  closed_at: string | null;
}

async function lee<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(`${que}: ${error.message}`, { cause: error });
  return (data ?? []) as T[];
}

const FORMACION_DIAS = 30; // 0084, `circle_evaluate_expirations`
const AVISOS_DIAS = 30; // como los avisos de clave (0090)

interface FilaAviso {
  kind: string;
  circle_name: string;
  org_id: string | null;
  org_name: string | null;
  actor_org_name: string | null;
  motion_kind: 'ADMISION' | 'EXPULSION' | null;
  result: 'APROBADA' | 'RECHAZADA' | null;
  created_at: string;
}

/** Un aviso de `circle_events` hecho texto. `null` para un tipo que esta versión no conoce: no se pinta. */
export function circleNoticeText(a: FilaAviso, myOrgId: string): string | null {
  const T = PARTNERS_TEXTS.circleNotice;
  const org = a.org_name ?? PARTNERS_TEXTS.none;
  const c = a.circle_name;
  switch (a.kind) {
    case 'RECHAZO':
      return T.RECHAZO(org, c);
    case 'VOTO':
      return a.motion_kind ? T.VOTO(a.actor_org_name ?? PARTNERS_TEXTS.none, a.motion_kind, org, c) : null;
    case 'VOTACION_CERRADA':
      return a.motion_kind && a.result ? T.VOTACION_CERRADA(a.motion_kind, org, c, a.result === 'APROBADA') : null;
    case 'ADMITIDA':
      return a.org_id === myOrgId ? T.ADMITIDA_MINE(c) : T.ADMITIDA(org, c);
    case 'CONSTITUIDO_PARCIAL':
      return T.CONSTITUIDO_PARCIAL(c);
    case 'CONSTITUIDO_TOTAL':
      return T.CONSTITUIDO_TOTAL(c);
    case 'DISUELTO':
      return T.DISUELTO(c);
    default:
      return null;
  }
}

/**
 * Los avisos de círculo de los últimos 30 días (0091). No se cruzan con `circles`: un ex-miembro ya no lee el
 * círculo disuelto o del que salió, y el aviso trae su nombre copiado. La RLS deja leer solo a un ADMIN.
 */
async function loadCircleNotices(client: SupabaseClient, myOrgId: string): Promise<string[]> {
  const desde = new Date(Date.now() - AVISOS_DIAS * 86_400_000).toISOString();
  const filas = await lee<FilaAviso>(
    client
      .from('circle_events')
      .select('kind,circle_name,org_id,org_name,actor_org_name,motion_kind,result,created_at')
      .gte('created_at', desde),
    'circle_events',
  );
  return filas
    .slice()
    .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
    .flatMap((a) => {
      const texto = circleNoticeText(a, myOrgId);
      return texto ? [PARTNERS_TEXTS.circleNoticeLine(shortDate(a.created_at), texto)] : [];
    });
}

/**
 * Todo lo que pinta SOC-01. `me.role` decide qué acciones salen como posibles; la RLS decide qué se ve.
 */
export async function loadPartners(
  client: SupabaseClient,
  me: { memberId: string; orgId: string; role: 'ADMIN' | 'EDITOR' },
): Promise<PartnersView> {
  const isAdmin = me.role === 'ADMIN';
  const circulos = await lee<FilaCirculo>(
    client.from('circles').select('id,name,status,created_by_org_id,created_at,status_changed_at,activated_at'),
    'circles',
  );
  const ids = circulos.map((c) => c.id);
  const vacio: PartnersView = {
    isAdmin,
    myOrgId: me.orgId,
    keyNotices: [],
    circleNotices: [],
    formations: [],
    keyDeliveries: [],
    votes: [],
    circles: [],
    candidates: [],
  };

  const [miembros, admisiones, expulsiones, suscripciones, aceptaciones] = ids.length
    ? await Promise.all([
        lee<FilaMiembro>(
          client
            .from('circle_members')
            .select('circle_id,org_id,status,via,suspended_since,proposed_at,joined_at')
            .in('circle_id', ids),
          'circle_members',
        ),
        lee<FilaMocion>(
          client
            .from('circle_admissions')
            .select('id,circle_id,org_id,proposed_by_org_id,status,closed_at')
            .in('circle_id', ids)
            .in('status', ['ABIERTA', 'APROBADA']),
          'circle_admissions',
        ),
        lee<FilaMocion>(
          client
            .from('circle_expulsions')
            .select('id,circle_id,org_id,proposed_by_org_id,status,closed_at')
            .in('circle_id', ids)
            .eq('status', 'ABIERTA'),
          'circle_expulsions',
        ),
        lee<{ circle_id: string; paid_until: string }>(
          client.from('circle_subscriptions').select('circle_id,paid_until').eq('org_id', me.orgId),
          'circle_subscriptions',
        ),
        lee<{ circle_id: string; org_id: string }>(
          client.from('circle_formation_acceptances').select('circle_id,org_id').in('circle_id', ids),
          'circle_formation_acceptances',
        ),
      ])
    : [[], [], [], [], []];

  // Votos: de las abiertas, solo quién votó (sin `vote`); de las aprobadas, si mi empresa votó SI (para la clave).
  const abiertasAdm = admisiones.filter((a) => a.status === 'ABIERTA').map((a) => a.id);
  const aprobadas = admisiones.filter((a) => a.status === 'APROBADA').map((a) => a.id);
  const [votosAdm, votosExp, misSi] = await Promise.all([
    abiertasAdm.length
      ? lee<{ admission_id: string; voter_org_id: string }>(
          client.from('circle_admission_votes').select('admission_id,voter_org_id').in('admission_id', abiertasAdm),
          'circle_admission_votes',
        )
      : [],
    expulsiones.length
      ? lee<{ expulsion_id: string; voter_org_id: string }>(
          client
            .from('circle_expulsion_votes')
            .select('expulsion_id,voter_org_id')
            .in('expulsion_id', expulsiones.map((e) => e.id)),
          'circle_expulsion_votes',
        )
      : [],
    isAdmin && aprobadas.length
      ? lee<{ admission_id: string }>(
          client
            .from('circle_admission_votes')
            .select('admission_id')
            .in('admission_id', aprobadas)
            .eq('voter_org_id', me.orgId)
            .eq('vote', 'SI'),
          'circle_admission_votes',
        )
      : [],
  ]);

  const orgIds = new Set<string>([me.orgId]);
  for (const c of circulos) orgIds.add(c.created_by_org_id);
  for (const m of miembros) orgIds.add(m.org_id);
  for (const a of [...admisiones, ...expulsiones]) {
    orgIds.add(a.org_id);
    orgIds.add(a.proposed_by_org_id);
  }
  for (const v of [...votosAdm, ...votosExp]) orgIds.add(v.voter_org_id);
  // Las empresas aprobadas que veo: nombres y candidatas a proponer. La RLS (0085) decide cuáles.
  const empresas = await lee<{ id: string; name: string; country: string; status: string }>(
    client.from('organizations').select('id,name,country,status').eq('status', 'APPROVED'),
    'organizations',
  );
  const faltan = [...orgIds].filter((id) => !empresas.some((e) => e.id === id));
  const extra = faltan.length
    ? await lee<{ id: string; name: string; country: string; status: string }>(
        client.from('organizations').select('id,name,country,status').in('id', faltan),
        'organizations',
      )
    : [];
  const org = new Map([...empresas, ...extra].map((e) => [e.id, e]));
  const nombre = (id: string) => org.get(id)?.name ?? PARTNERS_TEXTS.none;
  const pais = (id: string) => org.get(id)?.country ?? PARTNERS_TEXTS.none;

  const porCirculo = (id: string) => miembros.filter((m) => m.circle_id === id);
  const yoEn = (id: string) => porCirculo(id).find((m) => m.org_id === me.orgId);
  const pagado = new Map(suscripciones.map((s) => [s.circle_id, s.paid_until]));

  // Votaciones abiertas
  const votes: OpenVote[] = [];
  const mocion = (kind: OpenVote['kind'], m: FilaMocion, votantes: string[]) => {
    const c = circulos.find((x) => x.id === m.circle_id);
    const mia = yoEn(m.circle_id);
    const yaVote = votantes.includes(me.orgId);
    votes.push({
      kind,
      id: m.id,
      circleId: m.circle_id,
      circleName: c?.name ?? PARTNERS_TEXTS.none,
      orgName: nombre(m.org_id),
      proposedByOrgName: nombre(m.proposed_by_org_id),
      votedOrgNames: votantes.map(nombre),
      // Solo cuentan y votan las ACTIVA al día: una suspendida por impago ni falta ni vota (0092, PO 6-dic).
      pendingOrgNames: porCirculo(m.circle_id)
        .filter(
          (x) =>
            x.status === 'ACTIVA' && x.suspended_since === null && x.org_id !== m.org_id && !votantes.includes(x.org_id),
        )
        .map((x) => nombre(x.org_id)),
      myOrgVoted: yaVote,
      canVote: isAdmin && !yaVote && mia?.status === 'ACTIVA' && mia.suspended_since === null && m.org_id !== me.orgId,
    });
  };
  for (const a of admisiones.filter((x) => x.status === 'ABIERTA')) {
    mocion('ADMISION', a, votosAdm.filter((v) => v.admission_id === a.id).map((v) => v.voter_org_id));
  }
  for (const e of expulsiones) {
    mocion('EXPULSION', e, votosExp.filter((v) => v.expulsion_id === e.id).map((v) => v.voter_org_id));
  }

  // Formaciones pendientes de mí
  // La misma regla que `accept_circle` (0084): fundadora propuesta, y el círculo formándose (dentro de sus 30 días)
  // o ya activo o suspendido mientras no haya entrado nadie por admisión. Antes solo se miraba FORMANDOSE, y al
  // activarse el círculo la fundadora que aún no había aceptado perdía el botón (PO, 5-dic-2026).
  const TREINTA_DIAS = 30 * 24 * 3600 * 1000;
  const aceptable = (c: FilaCirculo) => {
    const mia = yoEn(c.id);
    if (mia?.status !== 'PROPUESTA' || mia.via !== 'FUNDADORA') return false;
    if (c.status === 'FORMANDOSE') return Date.parse(c.created_at) > Date.now() - TREINTA_DIAS;
    if (c.status === 'ACTIVO' || c.status === 'SUSPENDIDO') {
      return !porCirculo(c.id).some((m) => m.status === 'ACTIVA' && m.via !== 'FUNDADORA');
    }
    return false;
  };
  const formations: FormationInvite[] = circulos
    .filter(aceptable)
    .map((c) => ({ circleId: c.id, circleName: c.name, proposedByOrgName: nombre(c.created_by_org_id) }));

  // Tarjetas
  const conExpulsionAbierta = new Set(expulsiones.map((e) => `${e.circle_id}|${e.org_id}`));
  const circles: CircleCard[] = circulos
    .map((c) => {
      const mia = yoEn(c.id);
      const vivos = porCirculo(c.id).filter((m) => m.status !== 'SALIDA');
      const activa = mia?.status === 'ACTIVA';
      // Proponer y expulsar, solo al día (0092): una suspendida por impago no propone ni vota.
      const alDia = activa && mia.suspended_since === null;
      const enMarcha = c.status === 'ACTIVO' || c.status === 'SUSPENDIDO';
      const members: PartnerRow[] = vivos
        .map((m) => ({
          orgId: m.org_id,
          name: nombre(m.org_id),
          country: pais(m.org_id),
          status: m.status,
          paymentOk: m.status === 'ACTIVA' ? m.suspended_since === null : null,
          since: m.status === 'ACTIVA' ? (m.joined_at ?? m.proposed_at) : null,
          isMine: m.org_id === me.orgId,
          canExpel:
            isAdmin &&
            alDia &&
            enMarcha &&
            m.status === 'ACTIVA' &&
            m.org_id !== me.orgId &&
            !conExpulsionAbierta.has(`${c.id}|${m.org_id}`),
        }))
        .sort((x, y) => Number(y.isMine) - Number(x.isMine) || x.name.localeCompare(y.name, 'es'));
      const fecha =
        c.status === 'DISUELTO' ? c.status_changed_at : c.status === 'FORMANDOSE' ? c.created_at : (c.activated_at ?? c.created_at);
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        date: fecha,
        expiresAt:
          c.status === 'FORMANDOSE' ? new Date(Date.parse(c.created_at) + FORMACION_DIAS * 86_400_000).toISOString() : null,
        proposedByOrgName: nombre(c.created_by_org_id),
        activeCount: vivos.filter((m) => m.status === 'ACTIVA').length,
        myPaidUntil: pagado.get(c.id) ?? null,
        myStatus: mia?.status ?? 'SALIDA',
        members,
        canPropose: isAdmin && alDia && c.status === 'ACTIVO',
        canLeave: isAdmin && activa && c.status !== 'DISUELTO',
      } satisfies CircleCard;
    })
    .filter((c) => c.myStatus !== 'SALIDA' || c.status === 'DISUELTO')
    .sort((x, y) => ordenEstado(x.status) - ordenEstado(y.status) || Date.parse(y.date) - Date.parse(x.date));

  // Entregas de clave por voto (T-03): solo ADMIN, solo empresas que mi empresa votó o con las que fundó.
  const keyDeliveries: KeyDelivery[] = [];
  if (isAdmin) {
    const conPrecio = circles.filter((c) => c.status === 'ACTIVO' && c.myStatus === 'ACTIVA');
    const pendientes = await Promise.all(
      conPrecio.map(async (c) => {
        const { data, error } = await client.rpc('circle_key_pending', { p_circle_id: c.id });
        if (error) throw new Error(`circle_key_pending: ${error.message}`, { cause: error });
        return { c, filas: (data ?? []) as { org_id: string; needs_vote: boolean }[] };
      }),
    );
    const votadas = new Set(admisiones.filter((a) => misSi.some((v) => v.admission_id === a.id)).map((a) => `${a.circle_id}|${a.org_id}`));
    const acepte = new Set(aceptaciones.filter((a) => a.org_id === me.orgId).map((a) => a.circle_id));
    for (const { c, filas } of pendientes) {
      const orgs = [...new Set(filas.filter((f) => f.needs_vote).map((f) => f.org_id))];
      for (const o of orgs) {
        const fila = porCirculo(c.id).find((m) => m.org_id === o);
        const puedo =
          fila?.via === 'FUNDADORA' ? acepte.has(c.id) : votadas.has(`${c.id}|${o}`);
        if (!puedo || o === me.orgId) continue;
        const adm = admisiones.find((a) => a.circle_id === c.id && a.org_id === o && a.status === 'APROBADA');
        keyDeliveries.push({
          circleId: c.id,
          circleName: c.name,
          orgId: o,
          orgName: nombre(o),
          orgCountry: pais(o),
          admittedAt: adm?.closed_at ?? fila?.joined_at ?? null,
        });
      }
    }
  }

  const keyNotices = isAdmin
    ? (await fetchKeyReceipts(client, new Date(Date.now() - 30 * 86_400_000).toISOString()))
        .filter((r) => r.recipientMemberId !== me.memberId)
        .map((r) => PARTNERS_TEXTS.keyNotice(r.recipientEmail, r.circleName))
    : [];

  const candidates: Candidate[] = empresas
    .filter((e) => e.id !== me.orgId)
    .map((e) => ({ orgId: e.id, name: e.name, country: e.country }))
    .sort((x, y) => x.name.localeCompare(y.name, 'es'));

  const circleNotices = isAdmin ? await loadCircleNotices(client, me.orgId) : [];

  return { ...vacio, keyNotices, circleNotices, formations, keyDeliveries, votes, circles, candidates };
}

function ordenEstado(s: CircleStatus): number {
  return { ACTIVO: 0, SUSPENDIDO: 1, FORMANDOSE: 2, DISUELTO: 3 }[s];
}

// -----------------------------------------------------------------------------
// Acciones (todas por RPC; la base decide)
// -----------------------------------------------------------------------------

async function rpc<T>(client: SupabaseClient, nombre: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(nombre, args);
  if (error) throw new Error(error.message, { cause: error });
  return data as T;
}

export const partnersActions = {
  createCircle: (c: SupabaseClient, name: string, orgIds: string[]) =>
    rpc<string>(c, 'create_circle', { p_name: name.trim(), p_org_ids: orgIds }),
  acceptCircle: (c: SupabaseClient, circleId: string) => rpc<void>(c, 'accept_circle', { p_circle_id: circleId }),
  declineCircle: (c: SupabaseClient, circleId: string) => rpc<void>(c, 'decline_circle', { p_circle_id: circleId }),
  proposeAdmission: (c: SupabaseClient, circleId: string, orgId: string) =>
    rpc<string>(c, 'propose_admission', { p_circle_id: circleId, p_org_id: orgId }),
  proposeExpulsion: (c: SupabaseClient, circleId: string, orgId: string) =>
    rpc<string>(c, 'propose_expulsion', { p_circle_id: circleId, p_org_id: orgId }),
  vote: (c: SupabaseClient, kind: OpenVote['kind'], id: string, yes: boolean) =>
    kind === 'ADMISION'
      ? rpc<string>(c, 'cast_admission_vote', { p_admission_id: id, p_vote: yes ? 'SI' : 'NO' })
      : rpc<string>(c, 'cast_expulsion_vote', { p_expulsion_id: id, p_vote: yes ? 'SI' : 'NO' }),
  leaveCircle: (c: SupabaseClient, circleId: string) => rpc<void>(c, 'leave_circle', { p_circle_id: circleId }),
  /** Devuelve el enlace de alta (el token solo se ve esta vez). */
  inviteThirdParty: async (c: SupabaseClient, circleId: string, origin: string) => {
    const filas = await rpc<{ token: string; expires_at: string }[]>(c, 'issue_circle_invitation', {
      p_circle_id: circleId,
    });
    const f = filas?.[0];
    if (!f) throw new Error('La base no devolvió la invitación.');
    return { link: invitationLink(origin, f.token), expiresAt: f.expires_at };
  },
  /** Entrega por voto (T-03): sincroniza el llavero del círculo y envuelve la vigente a esa empresa. */
  deliverKey: async (c: SupabaseClient, circleId: string, orgId: string, me: Me) => {
    const { keyring } = await syncCircleKeys(c, { circleId, me });
    return deliverKeyToAdmittedOrg(c, { keyring, me, orgId });
  },
};

export type PartnersActions = typeof partnersActions;
