/**
 * El llavero de un círculo en el navegador: abrir mis envolturas, repararlas, rotar y completar el reparto
 * pendiente (ADR-005 D-1, D-2, D-3, D-6 paso 1; MODELO-AMENAZAS-1.5 T-03 y A-1 opción 2; tarea 2.3 de
 * `add-trade-circles`).
 *
 * Lo que hace al entrar un miembro (`syncCircleKeys`):
 *   1. Abre sus envolturas del círculo y comprueba cada compromiso. Una que no abre o trae otra CK se anula con
 *      `reject_circle_wrap` (reparación, I-K12) y la persona vuelve a quedar pendiente. Una envoltura a una
 *      pública suya anterior (recuperó la privada, ADR-001) no se anula: no es mala, solo vieja, y el reparto
 *      pendiente la reemplaza.
 *   2. Si la rotación está pendiente, rota (`rotate_circle_key`) envolviendo a quienes tienen derecho, **menos las
 *      empresas que nunca han tenido la clave**: esas solo la reciben por un voto (T-03). Si otro navegador rotó
 *      antes, toma la versión que quedó (I-K9).
 *   3. Completa lo pendiente que no necesita voto: personas nuevas de empresas que ya tenían la clave, públicas
 *      nuevas y envolturas anuladas, de la vigente y de las viejas que la base ofrece (D-3, I-K10).
 *   **Nunca** entrega la clave a una empresa que no la tenía (`needs_vote`). Eso solo lo hace
 *   `deliverKeyToAdmittedOrg`, que llama la pantalla de un ADMIN cuando confirma «Entregar la clave de <círculo> a
 *   <empresa>» con el nombre a la vista; la base comprueba además que su empresa votó SI (0088, decisión 3).
 *
 * La CK nunca se guarda en claro: el llavero tiene `CryptoKey` no extraíbles y, para reenvolver, se vuelve a abrir
 * la envoltura propia y se prestan los bytes el tiempo justo (`withCircleKeyBytes`, D-1).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type CircleKey,
  type WrappedCircleKey,
  withCircleKeyBytes,
  wrapCircleKey,
} from './circle-crypto';
import { WRITE_BATCH, openCircleKeyOrReject, rotateCircleKey } from './circle-prices';
import { type SessionKeyPair, fromBytea, toHex } from './crypto';

/** Quien está en el navegador. */
export interface Me {
  memberId: string;
  orgId: string;
  keyPair: SessionKeyPair;
}

/** Una versión de la CK que tengo: la clave para usar y mi envoltura para volver a abrirla al reenvolver. */
export interface HeldCircleKey {
  key: CircleKey;
  wrap: WrappedCircleKey;
  commitment: Uint8Array;
}

export interface CircleKeyring {
  circleId: string;
  /** `circles.key_version`: 0 es que aún no hay clave. */
  currentVersion: number;
  rotationPending: boolean;
  held: Map<number, HeldCircleKey>;
  /** Versiones cuya envoltura propia era mala y se anuló en esta carga (I-K12). */
  repaired: number[];
  /** Versiones con envoltura a una pública mía anterior: las reemplaza el reparto pendiente. */
  stale: number[];
}

/** Una fila de `circle_key_pending` (0088). */
export interface PendingRecipient {
  memberId: string;
  orgId: string;
  publicKey: Uint8Array;
  version: number;
  /** Su empresa no ha tenido la clave desde que entró: solo se le entrega por voto (T-03). */
  needsVote: boolean;
}

/** Una empresa que espera la clave por voto, para que la pantalla de un ADMIN la ofrezca con su nombre. */
export interface OrgAwaitingKey {
  orgId: string;
  version: number;
  memberIds: string[];
}

export interface PendingPlan {
  /** Lo que este navegador puede completar sin voto, por versión. */
  automatic: Map<number, PendingRecipient[]>;
  /** Empresas nuevas: nadie las completa al entrar (T-03). */
  awaitingVote: OrgAwaitingKey[];
  /** Versiones pendientes para alguien que yo no tengo: las completará otro navegador. */
  notHeld: number[];
}

export interface DeliveryReport {
  delivered: { memberId: string; orgId: string; version: number }[];
  awaitingVote: OrgAwaitingKey[];
  notHeld: number[];
}

export type RotationOutcome = 'not-pending' | 'rotated' | 'lost-race' | 'not-allowed';

export interface SyncReport {
  keyring: CircleKeyring;
  rotation: RotationOutcome;
  delivery: DeliveryReport;
}

/** Un aviso de `circle_key_receipts` (0090): una persona de mi empresa recibió la clave de un círculo. */
export interface KeyReceipt {
  circleId: string;
  circleName: string;
  recipientMemberId: string;
  recipientEmail: string;
  wrappedByOrgId: string | null;
  wrappedByOrgName: string | null;
  receivedAt: string;
}

// -----------------------------------------------------------------------------
// Lectura
// -----------------------------------------------------------------------------

async function rpc<T>(client: SupabaseClient, nombre: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(nombre, args);
  if (error) throw new Error(`${nombre}: ${error.message}`, { cause: error });
  return data as T;
}

async function lee<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(`${que}: ${error.message}`, { cause: error });
  return data as T;
}

/** El código de Postgres de un error lanzado por `rpc` (lo lleva en `cause`). */
function codigo(e: unknown): string | undefined {
  const causa = (e as { cause?: { code?: unknown } } | null)?.cause;
  return typeof causa?.code === 'string' ? causa.code : undefined;
}

function mismos(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Carga el estado de la clave del círculo y abre mis envolturas. Repara (anula) las malas. No escribe nada más.
 */
export async function loadCircleKeyring(
  client: SupabaseClient,
  a: { circleId: string; me: Me },
): Promise<CircleKeyring> {
  const { circleId, me } = a;
  const circulo = await lee<{ key_version: number | null; key_rotation_pending: boolean } | null>(
    client.from('circles').select('key_version,key_rotation_pending').eq('id', circleId).maybeSingle(),
    'circles',
  );
  if (!circulo) throw new Error(`Sin acceso al círculo ${circleId}.`);

  const versiones = await lee<{ version: number; key_commitment: string }[] | null>(
    client.from('circle_keys').select('version,key_commitment').eq('circle_id', circleId),
    'circle_keys',
  );
  const compromisos = new Map((versiones ?? []).map((v) => [v.version, fromBytea(v.key_commitment)]));

  const envolturas = await lee<
    {
      version: number;
      recipient_public_key: string;
      wrapped_key: string;
      wrap_iv: string;
      ephemeral_public_key: string;
    }[] | null
  >(
    client
      .from('circle_key_wraps')
      .select('version,recipient_public_key,wrapped_key,wrap_iv,ephemeral_public_key')
      .eq('circle_id', circleId)
      .eq('recipient_member_id', me.memberId),
    'circle_key_wraps',
  );

  const keyring: CircleKeyring = {
    circleId,
    currentVersion: circulo.key_version ?? 0,
    rotationPending: circulo.key_rotation_pending,
    held: new Map(),
    repaired: [],
    stale: [],
  };
  for (const w of [...(envolturas ?? [])].sort((x, y) => x.version - y.version)) {
    const compromiso = compromisos.get(w.version);
    if (!compromiso) continue; // la FK lo impide; sin compromiso no hay con qué comprobarla
    if (!mismos(fromBytea(w.recipient_public_key), me.keyPair.publicKey)) {
      keyring.stale.push(w.version);
      continue;
    }
    const wrap: WrappedCircleKey = {
      wrappedKey: fromBytea(w.wrapped_key),
      wrapIv: fromBytea(w.wrap_iv),
      ephemeralPublicKey: fromBytea(w.ephemeral_public_key),
    };
    const key = await openCircleKeyOrReject(client, {
      wrap,
      ctx: { circleId, version: w.version, recipientMemberId: me.memberId, recipientPublicKey: me.keyPair.publicKey },
      keyPair: me.keyPair,
      commitment: compromiso,
    });
    if (key) keyring.held.set(w.version, { key, wrap, commitment: compromiso });
    else keyring.repaired.push(w.version);
  }
  return keyring;
}

/** `circle_key_pending` del círculo. Sin derecho de precio, la base no devuelve nada (I-K7). */
export async function fetchPendingRecipients(client: SupabaseClient, circleId: string): Promise<PendingRecipient[]> {
  const filas = await rpc<
    { member_id: string; org_id: string; public_key: string; version: number; needs_vote: boolean }[] | null
  >(client, 'circle_key_pending', { p_circle_id: circleId });
  return (filas ?? []).map((f) => ({
    memberId: f.member_id,
    orgId: f.org_id,
    publicKey: fromBytea(f.public_key),
    version: f.version,
    needsVote: f.needs_vote,
  }));
}

/** Los avisos de mi empresa (solo un ADMIN obtiene filas; 0090). */
export async function fetchKeyReceipts(client: SupabaseClient, since?: string): Promise<KeyReceipt[]> {
  const filas = await rpc<
    {
      circle_id: string;
      circle_name: string;
      recipient_member_id: string;
      recipient_email: string;
      wrapped_by_org_id: string | null;
      wrapped_by_org_name: string | null;
      received_at: string;
    }[] | null
  >(client, 'circle_key_receipts', { p_since: since ?? null });
  return (filas ?? []).map((f) => ({
    circleId: f.circle_id,
    circleName: f.circle_name,
    recipientMemberId: f.recipient_member_id,
    recipientEmail: f.recipient_email,
    wrappedByOrgId: f.wrapped_by_org_id,
    wrappedByOrgName: f.wrapped_by_org_name,
    receivedAt: f.received_at,
  }));
}

// -----------------------------------------------------------------------------
// El reparto pendiente (D-3, T-03)
// -----------------------------------------------------------------------------

/**
 * Separa lo pendiente en lo que este navegador completa solo y lo que espera un voto. Pura.
 *
 * T-03 en el cliente: una fila con `needsVote` no entra nunca en `automatic`, venga de donde venga. Es la defensa
 * frente a una base que ofreciera como «persona nueva» a alguien de una empresa sin voto.
 */
export function planPendingDelivery(pending: PendingRecipient[], keyring: CircleKeyring, me: Me): PendingPlan {
  const automatic = new Map<number, PendingRecipient[]>();
  const porEmpresa = new Map<string, OrgAwaitingKey>();
  const noTengo = new Set<number>();
  for (const p of pending) {
    if (p.needsVote) {
      // Solo la vigente se entrega por voto: una empresa nueva no tiene precios en versiones viejas (I-K10).
      if (p.version !== keyring.currentVersion) continue;
      const clave = `${p.orgId}|${p.version}`;
      const o = porEmpresa.get(clave) ?? { orgId: p.orgId, version: p.version, memberIds: [] };
      o.memberIds.push(p.memberId);
      porEmpresa.set(clave, o);
      continue;
    }
    if (p.memberId === me.memberId) continue; // no me envuelvo a mí mismo lo que no tengo
    if (!keyring.held.has(p.version)) {
      noTengo.add(p.version);
      continue;
    }
    const lista = automatic.get(p.version) ?? [];
    lista.push(p);
    automatic.set(p.version, lista);
  }
  return {
    automatic,
    awaitingVote: [...porEmpresa.values()],
    notHeld: [...noTengo].sort((x, y) => x - y),
  };
}

/** Envuelve una versión que tengo a estas personas y la manda con `wrap_circle_key`, en lotes de 5.000. */
async function envuelveYEntrega(
  client: SupabaseClient,
  keyring: CircleKeyring,
  me: Me,
  version: number,
  destinatarios: PendingRecipient[],
): Promise<void> {
  const propia = keyring.held.get(version);
  if (!propia) throw new Error(`No tengo la versión ${version} de la clave de este círculo.`);
  const p_wraps = await withCircleKeyBytes(
    propia.wrap,
    { circleId: keyring.circleId, version, recipientMemberId: me.memberId, recipientPublicKey: me.keyPair.publicKey },
    me.keyPair,
    propia.commitment,
    async (raw) => {
      const salida = [];
      for (const d of destinatarios) {
        const w = await wrapCircleKey(raw, {
          circleId: keyring.circleId,
          version,
          recipientMemberId: d.memberId,
          recipientPublicKey: d.publicKey,
        });
        salida.push({
          member_id: d.memberId,
          public_key: toHex(d.publicKey),
          wrapped_key: toHex(w.wrappedKey),
          wrap_iv: toHex(w.wrapIv),
          ephemeral_public_key: toHex(w.ephemeralPublicKey),
        });
      }
      return salida;
    },
  );
  for (let desde = 0; desde < p_wraps.length; desde += WRITE_BATCH) {
    await rpc(client, 'wrap_circle_key', {
      p_circle_id: keyring.circleId,
      p_version: version,
      p_wraps: p_wraps.slice(desde, desde + WRITE_BATCH),
    });
  }
}

/**
 * Completa lo pendiente que no necesita voto (D-3). Las empresas que esperan voto se devuelven, sin tocarlas,
 * para que la pantalla de un ADMIN que las votó las ofrezca.
 */
export async function deliverPendingKeys(
  client: SupabaseClient,
  a: { keyring: CircleKeyring; me: Me; pending?: PendingRecipient[] },
): Promise<DeliveryReport> {
  const pending = a.pending ?? (await fetchPendingRecipients(client, a.keyring.circleId));
  const plan = planPendingDelivery(pending, a.keyring, a.me);
  const delivered: DeliveryReport['delivered'] = [];
  for (const [version, destinatarios] of [...plan.automatic.entries()].sort((x, y) => x[0] - y[0])) {
    await envuelveYEntrega(client, a.keyring, a.me, version, destinatarios);
    for (const d of destinatarios) delivered.push({ memberId: d.memberId, orgId: d.orgId, version });
  }
  return { delivered, awaitingVote: plan.awaitingVote, notHeld: plan.notHeld };
}

/**
 * Entrega la clave vigente a una empresa admitida que no la tenía (T-03, A-1 opción 2). Solo la llama la pantalla
 * de un ADMIN tras confirmar con el nombre de la empresa a la vista; la base rechaza a quien no votó SI. Devuelve
 * cuántas personas la reciben.
 */
export async function deliverKeyToAdmittedOrg(
  client: SupabaseClient,
  a: { keyring: CircleKeyring; me: Me; orgId: string },
): Promise<number> {
  const { keyring } = a;
  if (a.orgId === a.me.orgId) throw new Error('La clave de mi propia empresa no se entrega por voto.');
  const pending = await fetchPendingRecipients(client, keyring.circleId);
  const destinatarios = pending.filter(
    (p) => p.orgId === a.orgId && p.needsVote && p.version === keyring.currentVersion,
  );
  if (destinatarios.length === 0) return 0;
  await envuelveYEntrega(client, keyring, a.me, keyring.currentVersion, destinatarios);
  return destinatarios.length;
}

// -----------------------------------------------------------------------------
// Rotar (D-1 versión 1, D-6 paso 1, Q-6)
// -----------------------------------------------------------------------------

/**
 * Si la rotación está pendiente, crea la versión siguiente y la envuelve a quienes tienen derecho y ya tenían la
 * clave (o a todas las legítimas si es la versión 1). Las empresas que esperan voto quedan fuera: la RPC rechazaría
 * la llamada entera, y además no deben recibirla así (T-03). `lost-race`: otro navegador rotó antes, o entró alguien
 * mientras se envolvía (0122); hay que recargar el llavero y tomar la que quedó. `not-allowed`: mi empresa no puede rotar (aún no tenía la clave).
 */
export async function rotateIfPending(
  client: SupabaseClient,
  a: { keyring: CircleKeyring; me: Me; pending?: PendingRecipient[] },
): Promise<RotationOutcome> {
  const { keyring, me } = a;
  if (!keyring.rotationPending) return 'not-pending';

  const publicas = await rpc<{ member_id: string; org_id: string; public_key: string }[] | null>(
    client,
    'circle_public_keys',
    { p_circle_id: keyring.circleId },
  );
  let fuera = new Set<string>();
  if (keyring.currentVersion > 0) {
    const pending = a.pending ?? (await fetchPendingRecipients(client, keyring.circleId));
    fuera = new Set(pending.filter((p) => p.needsVote).map((p) => p.orgId));
    if (fuera.has(me.orgId)) return 'not-allowed';
  }
  const recipients = (publicas ?? [])
    .filter((p) => !fuera.has(p.org_id))
    .map((p) => ({ memberId: p.member_id, publicKey: fromBytea(p.public_key) }));
  const yo = recipients.find((r) => r.memberId === me.memberId);
  if (!yo || !mismos(yo.publicKey, me.keyPair.publicKey)) return 'not-allowed';

  try {
    await rotateCircleKey(client, {
      circleId: keyring.circleId,
      newVersion: keyring.currentVersion + 1,
      recipients,
    });
    return 'rotated';
  } catch (e) {
    if (codigo(e) === '40001') return 'lost-race';
    if (codigo(e) === '42501') return 'not-allowed';
    throw e;
  }
}

// -----------------------------------------------------------------------------
// Todo junto, al entrar
// -----------------------------------------------------------------------------

/**
 * Sin envoltura de la vigente (la que había no abría), pide una versión nueva (0122). La base solo lo acepta si
 * nadie me la ha reenviado en 24 horas. No poder pedirla no impide entrar: queda como estaba.
 */
async function pideRotacion(client: SupabaseClient, keyring: CircleKeyring): Promise<boolean> {
  const v = keyring.currentVersion;
  if (keyring.rotationPending || v === 0 || keyring.held.has(v) || keyring.stale.includes(v)) return false;
  try {
    return (await rpc<boolean | null>(client, 'request_circle_rotation', { p_circle_id: keyring.circleId })) === true;
  } catch {
    return false;
  }
}

/**
 * Al entrar en un círculo: carga y repara, rota si toca y completa lo pendiente sin voto. Devuelve el llavero
 * final, que es el que usan la tarifa y el recifrado (`reencryptOwnCirclePrices`).
 */
export async function syncCircleKeys(client: SupabaseClient, a: { circleId: string; me: Me }): Promise<SyncReport> {
  let keyring = await loadCircleKeyring(client, a);
  if (await pideRotacion(client, keyring)) keyring = await loadCircleKeyring(client, a);
  let rotation = await rotateIfPending(client, { keyring, me: a.me });
  if (rotation === 'rotated' || rotation === 'lost-race') keyring = await loadCircleKeyring(client, a);
  if (rotation === 'lost-race' && keyring.rotationPending) {
    // Nadie rotó: la lista de personas cambió mientras se envolvía. Una vez más, con la lista de ahora.
    rotation = await rotateIfPending(client, { keyring, me: a.me });
    if (rotation === 'rotated' || rotation === 'lost-race') keyring = await loadCircleKeyring(client, a);
  }

  const vacio: DeliveryReport = { delivered: [], awaitingVote: [], notHeld: [] };
  if (keyring.rotationPending || keyring.held.size === 0) {
    // Sin ninguna versión no hay nada que entregar; con la rotación aún pendiente, entregar la vieja no sirve.
    return { keyring, rotation, delivery: vacio };
  }
  const delivery = await deliverPendingKeys(client, { keyring, me: a.me });
  return { keyring, rotation, delivery };
}
