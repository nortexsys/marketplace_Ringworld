/**
 * Registro con tipo de empresa e invitación de círculo, y panel del operador con permiso de mercado y cobro de
 * círculos: la capa de datos (`add-trade-circles` 4.4; `design.md` §3.4 y §4; spec `trade-circles` market-access,
 * circle-subscription y third-party-invitation). Las piezas que se pintan las escribe el Coder
 * (`harness/tasks/OPER-CIRCULOS.json`); esto lee, escribe y da los textos.
 *
 * La base ya lo tenía todo (`0084`, `0087`): `registration_requests.org_kind`, `attach_circle_invitation` (solo por
 * la función de servicio `access-request`), `set_org_market_access` y `confirm_circle_payment` (solo el operador,
 * con registro), y lectura del operador sobre círculos, miembros, suscripciones, pagos y `market_access_events`.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { billingDateLabel, isValidPaymentDate, isValidPaymentNote, PAYMENT_NOTE_MAX } from './admin-billing';

export type OrgKind = 'DISTRIBUIDOR' | 'OTRA';

export const ORG_KIND_OPTIONS: readonly { value: OrgKind; label: string; help: string }[] = [
  {
    value: 'DISTRIBUIDOR',
    label: 'Distribuidor de rodamientos',
    help: 'Vendes rodamientos a otras empresas. Entras en el mercado: te ven y ves al resto de distribuidores.',
  },
  {
    value: 'OTRA',
    label: 'Otra empresa (fabricante, cliente final, mantenimiento…)',
    help: 'Compras o trabajas con tus distribuidores habituales. Entras sin mercado: solo tratas con las empresas de tus círculos, salvo que el operador te dé permiso.',
  },
];

export const OPERATOR_CIRCLES_TEXTS = {
  // Registro
  kindLegend: 'Tipo de empresa',
  kindHelp: 'El equipo de Bearingworld.io lo confirma al revisar tu solicitud.',
  invitedNotice:
    'Vienes con una invitación a un círculo de confianza. Al aprobarse tu alta, entrarás propuesta en ese círculo.',
  invitationInvalid: 'El enlace de invitación no es válido o ha caducado. Pide otro a la empresa que te invitó.',

  // Solicitud, en el panel del operador
  requestSectionTitle: 'Tipo de empresa y círculo',
  requestKindLabel: 'Tipo de empresa',
  requestKindLocked: 'El tipo se confirma durante la revisión; la solicitud ya está decidida.',
  requestNoCircle: 'Sin invitación de círculo.',
  requestInvited: (circle: string, inviter: string) => `Invitada al círculo «${circle}» por ${inviter}.`,
  requestMarketNote: (kind: OrgKind) =>
    kind === 'DISTRIBUIDOR'
      ? 'Al aprobarla, entra con permiso de mercado.'
      : 'Al aprobarla, entra sin permiso de mercado: solo trata con sus círculos.',

  // Permiso de mercado
  marketTitle: 'Permiso de mercado',
  marketKind: (kind: OrgKind) => (kind === 'DISTRIBUIDOR' ? 'Distribuidor' : 'Otra empresa'),
  marketOn: 'Con permiso de mercado',
  marketOff: 'Sin permiso de mercado',
  marketGrant: 'Conceder permiso de mercado',
  marketRevoke: 'Retirar permiso de mercado',
  marketNoteLabel: 'Nota (opcional)',
  marketNotePlaceholder: 'Por qué se cambia',
  marketHistoryTitle: 'Cambios del permiso',
  marketHistoryEmpty: 'Sin cambios: el permiso es el de su alta.',
  marketEvent: (to: boolean, when: string, note: string | null) =>
    `${to ? 'Concedido' : 'Retirado'} el ${when}${note ? ` · ${note}` : ''}`,
  marketDone: (to: boolean) => (to ? 'Permiso de mercado concedido.' : 'Permiso de mercado retirado.'),

  // Cobro de círculos
  circlesTitle: 'Círculos y su cobro',
  circlesEmpty: 'No está en ningún círculo.',
  colCircle: 'Círculo',
  colState: 'Estado',
  colPaidUntil: 'Pagado hasta',
  colActions: 'Acciones',
  stateLabel: (memberStatus: string, suspended: boolean, circleStatus: string) =>
    circleStatus === 'DISUELTO'
      ? 'Círculo disuelto'
      : memberStatus === 'PROPUESTA'
        ? 'Propuesta'
        : memberStatus === 'SALIDA'
          ? 'Fuera del círculo'
          : suspended
            ? 'Suspendida por impago'
            : 'Al día',
  neverPaid: 'Sin pagos',
  confirmPayment: 'Confirmar pago',
  confirmPaymentLabel: (circle: string) => `Confirmar un pago del círculo ${circle}`,
  paymentDateLabel: 'Fecha del pago',
  paymentNoteLabel: 'Nota (opcional)',
  paymentSubmit: 'Registrar pago',
  paymentCancel: 'Cancelar',
  paymentInvalidDate: 'La fecha del pago no puede ser futura ni estar vacía.',
  paymentInvalidNote: `La nota admite hasta ${PAYMENT_NOTE_MAX} caracteres.`,
  paymentDone: (circle: string) => `Pago del círculo ${circle} registrado: un año desde la fecha del pago.`,
} as const;

function falla(nombre: string, error: { message: string } | null): void {
  if (error) throw new Error(`${nombre}: ${error.message}`, { cause: error });
}

// -----------------------------------------------------------------------------
// Registro: la invitación en la URL
// -----------------------------------------------------------------------------

/** `?invitacion=<token>` (el enlace de `invitationLink`, Socios). `null` si no viene. */
export function circleInvitationFrom(search: string): string | null {
  const t = new URLSearchParams(search).get('invitacion');
  return t && /^[A-Za-z0-9_-]{16,200}$/.test(t) ? t : null;
}

/** Quita `invitacion` de la URL sin recargar, una vez enviada la solicitud: el token es de un solo uso. */
export function dropCircleInvitationFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('invitacion')) return;
  url.searchParams.delete('invitacion');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

// -----------------------------------------------------------------------------
// La solicitud, en el panel del operador
// -----------------------------------------------------------------------------

export interface RequestCircleView {
  kind: OrgKind;
  /** El operador lo cambia solo mientras la solicitud está en revisión (guardia de la 0087). */
  kindEditable: boolean;
  /** «Invitada al círculo «Norte» por Alpha Rodamientos.» o `requestNoCircle`. */
  invitation: string;
  invited: boolean;
  marketNote: string;
}

export async function fetchRequestCircle(client: SupabaseClient, requestId: string): Promise<RequestCircleView> {
  const r = await client
    .from('registration_requests')
    .select('org_kind, state, origin_circle_id, invited_by_org_id')
    .eq('id', requestId)
    .maybeSingle();
  falla('registration_requests', r.error);
  const row = r.data as {
    org_kind: OrgKind;
    state: string;
    origin_circle_id: string | null;
    invited_by_org_id: string | null;
  } | null;
  if (!row) throw new Error('La solicitud no existe.');
  let invitation: string = OPERATOR_CIRCLES_TEXTS.requestNoCircle;
  if (row.origin_circle_id && row.invited_by_org_id) {
    const [c, o] = await Promise.all([
      client.from('circles').select('name').eq('id', row.origin_circle_id).maybeSingle(),
      client.from('organizations').select('name').eq('id', row.invited_by_org_id).maybeSingle(),
    ]);
    falla('circles', c.error);
    falla('organizations', o.error);
    invitation = OPERATOR_CIRCLES_TEXTS.requestInvited(
      (c.data as { name?: string } | null)?.name ?? '—',
      (o.data as { name?: string } | null)?.name ?? '—',
    );
  }
  return {
    kind: row.org_kind,
    kindEditable: row.state === 'PENDING_REVIEW',
    invitation,
    invited: !!row.origin_circle_id,
    marketNote: OPERATOR_CIRCLES_TEXTS.requestMarketNote(row.org_kind),
  };
}

/** El operador confirma o corrige el tipo declarado, solo en revisión (la base lo exige). */
export async function setRequestOrgKind(client: SupabaseClient, requestId: string, kind: OrgKind): Promise<void> {
  const r = await client.from('registration_requests').update({ org_kind: kind }).eq('id', requestId).select('id');
  falla('registration_requests', r.error);
  if (!r.data || r.data.length !== 1) throw new Error('No se ha podido cambiar el tipo: la solicitud ya no está en revisión.');
}

// -----------------------------------------------------------------------------
// Una empresa, en el panel de cobro: permiso de mercado y círculos
// -----------------------------------------------------------------------------

export interface MarketAccessEvent {
  id: string;
  text: string;
}

export interface CircleBillingRow {
  circleId: string;
  circleName: string;
  stateLabel: string;
  /** Tono del estado: `ok` al día, `warn` suspendida, `neutral` el resto. */
  tone: 'ok' | 'warn' | 'neutral';
  paidUntil: string;
  /** Se puede confirmar un pago: el círculo no está disuelto y la empresa está propuesta o activa. */
  canConfirm: boolean;
}

export interface OrgCirclesView {
  kind: OrgKind;
  kindLabel: string;
  marketAccess: boolean;
  marketLabel: string;
  marketEvents: MarketAccessEvent[];
  circles: CircleBillingRow[];
}

export async function fetchOrgCircles(client: SupabaseClient, orgId: string): Promise<OrgCirclesView> {
  const org = await client.from('organizations').select('org_kind, market_access').eq('id', orgId).maybeSingle();
  falla('organizations', org.error);
  const o = org.data as { org_kind: OrgKind; market_access: boolean } | null;
  if (!o) throw new Error('La empresa no existe.');

  const ev = await client
    .from('market_access_events')
    .select('id, to_access, note, changed_at')
    .eq('org_id', orgId)
    .order('changed_at', { ascending: false })
    .limit(20);
  falla('market_access_events', ev.error);

  const mem = await client
    .from('circle_members')
    .select('circle_id, status, suspended_since')
    .eq('org_id', orgId)
    .in('status', ['PROPUESTA', 'ACTIVA', 'SALIDA']);
  falla('circle_members', mem.error);
  const miembros = (mem.data ?? []) as { circle_id: string; status: string; suspended_since: string | null }[];
  const ids = miembros.map((m) => m.circle_id);

  const circulos = new Map<string, { name: string; status: string }>();
  const pagos = new Map<string, string>();
  if (ids.length > 0) {
    const c = await client.from('circles').select('id, name, status').in('id', ids);
    falla('circles', c.error);
    for (const x of (c.data ?? []) as { id: string; name: string; status: string }[]) {
      circulos.set(x.id, { name: x.name, status: x.status });
    }
    const s = await client.from('circle_subscriptions').select('circle_id, paid_until').eq('org_id', orgId).in('circle_id', ids);
    falla('circle_subscriptions', s.error);
    for (const x of (s.data ?? []) as { circle_id: string; paid_until: string }[]) pagos.set(x.circle_id, x.paid_until);
  }

  const circles: CircleBillingRow[] = miembros
    .map((m) => {
      const c = circulos.get(m.circle_id) ?? { name: '—', status: '' };
      const suspended = m.status === 'ACTIVA' && m.suspended_since !== null;
      const paid = pagos.get(m.circle_id);
      return {
        circleId: m.circle_id,
        circleName: c.name,
        stateLabel: OPERATOR_CIRCLES_TEXTS.stateLabel(m.status, suspended, c.status),
        tone: (c.status === 'DISUELTO' || m.status !== 'ACTIVA' ? 'neutral' : suspended ? 'warn' : 'ok') as
          | 'ok'
          | 'warn'
          | 'neutral',
        paidUntil: paid ? billingDateLabel(paid) : OPERATOR_CIRCLES_TEXTS.neverPaid,
        canConfirm: c.status !== 'DISUELTO' && (m.status === 'PROPUESTA' || m.status === 'ACTIVA'),
      };
    })
    .sort((a, b) => a.circleName.localeCompare(b.circleName, 'es'));

  return {
    kind: o.org_kind,
    kindLabel: OPERATOR_CIRCLES_TEXTS.marketKind(o.org_kind),
    marketAccess: o.market_access,
    marketLabel: o.market_access ? OPERATOR_CIRCLES_TEXTS.marketOn : OPERATOR_CIRCLES_TEXTS.marketOff,
    marketEvents: ((ev.data ?? []) as { id: string; to_access: boolean; note: string | null; changed_at: string }[]).map(
      (e) => ({ id: e.id, text: OPERATOR_CIRCLES_TEXTS.marketEvent(e.to_access, billingDateLabel(e.changed_at), e.note) }),
    ),
    circles,
  };
}

/** Concede o retira el permiso de mercado, con registro (market-access#4). Solo el operador. */
export async function setOrgMarketAccess(
  client: SupabaseClient,
  orgId: string,
  access: boolean,
  note: string,
): Promise<void> {
  const nota = note.trim();
  if (!isValidPaymentNote(nota)) throw new Error(OPERATOR_CIRCLES_TEXTS.paymentInvalidNote);
  const r = await client.rpc('set_org_market_access', { p_org_id: orgId, p_access: access, p_note: nota === '' ? null : nota });
  falla('set_org_market_access', r.error);
}

/** Comprueba la fecha y la nota de un pago de círculo. Devuelve el error ya escrito, o `null`. */
export function validateCirclePayment(date: string, note: string, now: Date = new Date()): string | null {
  if (!isValidPaymentDate(date, now)) return OPERATOR_CIRCLES_TEXTS.paymentInvalidDate;
  if (!isValidPaymentNote(note.trim())) return OPERATOR_CIRCLES_TEXTS.paymentInvalidNote;
  return null;
}

/** Registra un pago de la suscripción de un círculo (circle-subscription#2). Solo el operador. */
export async function confirmCirclePayment(
  client: SupabaseClient,
  a: { circleId: string; orgId: string; date: string; note: string },
): Promise<void> {
  const error = validateCirclePayment(a.date, a.note);
  if (error) throw new Error(error);
  const nota = a.note.trim();
  const r = await client.rpc('confirm_circle_payment', {
    p_circle_id: a.circleId,
    p_org_id: a.orgId,
    p_payment_date: a.date,
    p_note: nota === '' ? null : nota,
  });
  falla('confirm_circle_payment', r.error);
}
