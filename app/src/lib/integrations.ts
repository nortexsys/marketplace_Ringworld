/**
 * Integraciones: las credenciales con las que el sistema de una empresa entra por la API, lo que cada una
 * puede hacer y los avisos que recibe (0113–0115, ADR-006 D-2, D-5, D-9).
 *
 * El secreto de una credencial nace en este navegador y no se manda nunca: a la base va solo su SHA-256.
 *
 * Dar permisos —crear una credencial, renovarla, ampliar su mandato, dar de alta un aviso— exige haber escrito
 * la contraseña hace menos de diez minutos (D-5). Se comprueba con un cliente aparte que no guarda sesión, para
 * no sustituir la sesión abierta. Quitar permisos no la pide.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type IntegrationAction =
  | 'search'
  | 'read'
  | 'inquiry.create'
  | 'inquiry.no_stock'
  | 'inventory.write'
  | 'order.number'
  | 'order.deliver';

export const ACTIONS: readonly { id: IntegrationAction; label: string }[] = [
  { id: 'search', label: 'Buscar inventario de otras empresas' },
  { id: 'read', label: 'Leer pedidos, consultas, ofertas (sin precios) y novedades' },
  { id: 'inquiry.create', label: 'Enviar consultas, sin comentario' },
  { id: 'inquiry.no_stock', label: 'Contestar «Sin stock» a consultas recibidas' },
  { id: 'inventory.write', label: 'Publicar y actualizar nuestro inventario' },
  { id: 'order.number', label: 'Escribir nuestro número de pedido o de envío' },
  { id: 'order.deliver', label: 'Marcar pedidos como entregados' },
];

export interface Mandate {
  actions: IntegrationAction[];
  market: boolean;
  /** `null` = todos los círculos de la empresa. */
  circle_ids: string[] | null;
  /** `null` = todas las empresas que la nuestra puede ver. */
  counterparty_ids: string[] | null;
  max_quantity: number | null;
  ops_per_hour: number;
  ops_per_day: number;
  searches_per_day: number;
}

export const DEFAULT_MANDATE: Mandate = {
  actions: ['search', 'read'],
  market: true,
  circle_ids: null,
  counterparty_ids: null,
  max_quantity: null,
  ops_per_hour: 600,
  ops_per_day: 5000,
  searches_per_day: 500,
};

export interface Credential {
  id: string;
  name: string;
  state: string;
  expiresAt: string | null;
  mandate: Mandate;
}

export interface Webhook {
  id: string;
  url: string;
  pending: number;
  failed: number;
  lastDeliveredAt: string | null;
}

export interface ActivityRow {
  id: number;
  occurredAt: string;
  action: string;
  status: number;
  code: string;
  credential: string | null;
  member: string | null;
}

export interface Overview {
  credentials: Credential[];
  webhooks: Webhook[];
  activity: ActivityRow[];
}

export interface Notice {
  occurredAt: string;
  action: string;
  credential: string | null;
  member: string | null;
}

export interface ScopeOption {
  id: string;
  name: string;
}

export function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `rw_cred_${b64}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** El servidor pide la contraseña: se reintenta con `withPassword`. */
export function needsPassword(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { hint?: unknown }).hint === 'password_required';
}

/** La contraseña escrita no es la de la cuenta. El mensaje es el de siempre; la clase deja distinguirlo sin leerlo. */
export class WrongPasswordError extends Error {
  constructor() {
    super('La contraseña no es correcta.');
    this.name = 'WrongPasswordError';
  }
}

export type Rpc = Pick<SupabaseClient, 'rpc'>;

export async function call<T>(client: Rpc, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/**
 * Algo de integraciones ha cambiado (una credencial, una IA): quien pinta algo de ellas —la pantalla, la tarjeta de
 * las IA o el aviso de caducidad del cascarón— vuelve a leer. Un evento de `window` y no un estado compartido: los
 * tres viven en ramas distintas del árbol y ninguno tiene que saber de los otros.
 */
const CHANGED = 'bw-integraciones-cambiadas';

export function announceIntegrationsChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

export function onIntegrationsChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

/**
 * Ejecuta `fn` con una sesión recién autenticada con contraseña, en un cliente que no persiste nada y que se
 * cierra al acabar.
 */
export async function withPassword<T>(
  email: string,
  password: string,
  fn: (client: Rpc) => Promise<T>,
): Promise<T> {
  const client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bw-integrations-reauth' },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    throw error.status === 400 ? new WrongPasswordError() : error;
  }
  try {
    return await fn(client);
  } finally {
    // `local`: cierra esta sesión de paso y ninguna otra de la persona.
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}

interface OverviewRow {
  credentials: {
    id: string;
    name: string;
    kind: string;
    state: string;
    expires_at: string | null;
    mandate: Partial<Mandate> | null;
  }[];
  webhooks: { id: string; url: string; pending: number; failed: number; last_delivered_at: string | null }[];
  activity: {
    id: number;
    occurred_at: string;
    action: string;
    status: number;
    code: string;
    credential: string | null;
    member: string | null;
  }[];
}

function mandateOf(raw: Partial<Mandate> | null): Mandate {
  if (!raw) return { ...DEFAULT_MANDATE, actions: [] };
  return {
    actions: raw.actions ?? [],
    market: raw.market ?? true,
    circle_ids: raw.circle_ids ?? null,
    counterparty_ids: raw.counterparty_ids ?? null,
    max_quantity: raw.max_quantity ?? null,
    ops_per_hour: raw.ops_per_hour ?? DEFAULT_MANDATE.ops_per_hour,
    ops_per_day: raw.ops_per_day ?? DEFAULT_MANDATE.ops_per_day,
    searches_per_day: raw.searches_per_day ?? DEFAULT_MANDATE.searches_per_day,
  };
}

export async function fetchOverview(): Promise<Overview> {
  const data = await call<OverviewRow>(supabase, 'integration_overview');
  return {
    credentials: data.credentials
      .filter((c) => c.kind === 'CREDENCIAL' && c.state === 'ACTIVO')
      .map((c) => ({ id: c.id, name: c.name, state: c.state, expiresAt: c.expires_at, mandate: mandateOf(c.mandate) })),
    webhooks: data.webhooks.map((w) => ({
      id: w.id,
      url: w.url,
      pending: w.pending,
      failed: w.failed,
      lastDeliveredAt: w.last_delivered_at,
    })),
    activity: data.activity.map((a) => ({
      id: a.id,
      occurredAt: a.occurred_at,
      action: a.action,
      status: a.status,
      code: a.code,
      credential: a.credential,
      member: a.member,
    })),
  };
}

export async function fetchNotices(): Promise<Notice[]> {
  const rows = await call<{ occurred_at: string; action: string; credential: string | null; member: string | null }[]>(
    supabase,
    'integration_notices',
  );
  return (rows ?? []).map((r) => ({ occurredAt: r.occurred_at, action: r.action, credential: r.credential, member: r.member }));
}

/** Los círculos y las empresas entre los que se puede acotar un mandato: lo que esta empresa ya ve. */
export async function fetchScopeOptions(ownOrgId: string): Promise<{ circles: ScopeOption[]; companies: ScopeOption[] }> {
  const [circles, companies] = await Promise.all([
    supabase.from('circles').select('id, name').eq('status', 'ACTIVO').order('name'),
    supabase.from('organizations').select('id, name').eq('status', 'APPROVED').neq('id', ownOrgId).order('name'),
  ]);
  if (circles.error) throw circles.error;
  if (companies.error) throw companies.error;
  return { circles: (circles.data ?? []) as ScopeOption[], companies: (companies.data ?? []) as ScopeOption[] };
}

/** Crea la credencial y devuelve su secreto, que solo existe en esta llamada. */
export async function createCredential(email: string, password: string, name: string, mandate: Mandate): Promise<string> {
  const secret = newSecret();
  const hash = await sha256Hex(secret);
  await withPassword(email, password, (c) =>
    call(c, 'integration_create_credential', { p_name: name, p_secret_hash: hash, p_mandate: mandate }),
  );
  return secret;
}

export async function rotateCredential(email: string, password: string, id: string): Promise<string> {
  const secret = newSecret();
  const hash = await sha256Hex(secret);
  await withPassword(email, password, (c) => call(c, 'integration_rotate_credential', { p_principal: id, p_secret_hash: hash }));
  return secret;
}

/**
 * Guarda un mandato. Sin contraseña, el servidor lo acepta si solo quita permisos y contesta `password_required`
 * si da alguno nuevo: quién decide qué es ampliar es la base, no esta pantalla.
 */
export async function setMandate(id: string, mandate: Mandate, auth?: { email: string; password: string }): Promise<void> {
  const run = (c: Rpc) => call(c, 'integration_set_mandate', { p_principal: id, p_mandate: mandate });
  if (auth) await withPassword(auth.email, auth.password, run);
  else await run(supabase);
}

export async function revokeCredential(id: string): Promise<void> {
  await call(supabase, 'integration_revoke_principal', { p_principal: id });
}

export async function createWebhook(email: string, password: string, url: string): Promise<void> {
  await withPassword(email, password, (c) => call(c, 'integration_create_webhook', { p_url: url }));
}

export async function revokeWebhook(id: string): Promise<void> {
  await call(supabase, 'integration_revoke_webhook', { p_endpoint: id });
}

const ACTIVITY_LABELS: Record<string, string> = {
  me: 'Comprobó su credencial',
  search: 'Buscó inventario',
  'orders.list': 'Leyó pedidos',
  'orders.get': 'Leyó un pedido',
  'orders.number': 'Escribió un número de pedido o de envío',
  'orders.deliver': 'Marcó un pedido como entregado',
  'inquiries.list': 'Leyó consultas',
  'inquiries.create': 'Envió una consulta',
  'inquiries.no_stock': 'Contestó «Sin stock»',
  'offers.list': 'Leyó ofertas',
  'offers.accept': 'Intentó aceptar una oferta',
  'inventory.upsert': 'Actualizó el inventario',
  'events.list': 'Preguntó por novedades',
  'credential.created': 'Creó la credencial',
  'credential.renewed': 'Renovó el secreto de la credencial',
  'credential.revoked': 'Retiró la credencial',
  'mandate.widened': 'Amplió los permisos',
  'mandate.reduced': 'Redujo los permisos',
  'webhook.created': 'Dio de alta un aviso',
  'webhook.revoked': 'Retiró un aviso',
  // IA conectadas (0116, 0117). En la tabla, con quién lo hizo en «Quién» y la IA entre comillas en «Qué».
  'agent.approved': 'Conectó la IA',
  // La escribe el canje del código (0116): la conexión queda completada. Va a nombre de la persona que autorizó.
  'agent.connected': 'Completó la conexión de la IA',
  'agent.renewed': 'Renovó la IA',
  'agent.revoked': 'Desconectó la IA',
  // 0118: al conectar una IA, la petición pasa a la sesión en la que se acaba de escribir la contraseña. Sin IA aún.
  'agent.consent_rebound': 'Confirmó con su contraseña la conexión de una IA',
};

export function activityLabel(action: string): string {
  return ACTIVITY_LABELS[action] ?? action;
}

const RESULT_LABELS: Record<string, string> = {
  ok: 'Hecho',
  replayed: 'Repetida: no se volvió a hacer',
  unauthorized: 'Rechazada: credencial caducada o retirada',
  action_not_allowed: 'Rechazada: fuera de sus permisos',
  person_required: 'Rechazada: lo decide una persona',
  forbidden: 'Rechazada: no le corresponde',
  not_found: 'Rechazada: fuera de su alcance',
  conflict: 'Rechazada: el estado no lo permite',
  invalid_request: 'Rechazada: petición mal formada',
  rate_limited: 'Rechazada: llegó a su límite',
  unknown_operation: 'Rechazada: esa operación no existe',
  idempotency_key_required: 'Rechazada: sin clave de idempotencia',
  idempotency_key_reused: 'Rechazada: clave de idempotencia reutilizada',
  internal_error: 'Falló',
  // Por qué cayó una IA (`app.agent_revoke`, 0116; `person_deleted`, 0117).
  person_inactive: 'Hecho: la persona dejó de estar activa',
  person_deleted: 'Hecho: se borró a la persona',
  code_reused: 'Hecho: su código se usó dos veces',
  refresh_reused: 'Hecho: su testigo de refresco se usó dos veces',
  client_revoked: 'Hecho: la propia IA pidió desconectarse',
};

export function resultLabel(code: string): string {
  return RESULT_LABELS[code] ?? code;
}

export function noticeText(n: Notice): string {
  // Una IA la conecta o la renueva una persona, no necesariamente un administrador (INTEG-IA).
  if (n.action === 'agent.approved' || n.action === 'agent.renewed') {
    const person = n.member ?? 'Una persona que ya no está en Bearingworld.io';
    const ai = n.credential ? `la IA «${n.credential}»` : 'una IA';
    return `${person} ${n.action === 'agent.approved' ? 'conectó' : 'renovó'} ${ai}`;
  }
  const who = n.member ?? 'Un administrador';
  const what = n.credential ? `«${n.credential}»` : 'una credencial';
  switch (n.action) {
    case 'credential.created':
      return `${who} autorizó un sistema nuevo, ${what}.`;
    case 'credential.renewed':
      return `${who} renovó el secreto de ${what}.`;
    case 'mandate.widened':
      return `${who} amplió lo que puede hacer ${what}.`;
    case 'webhook.created':
      return `${who} dio de alta una dirección a la que se envían avisos.`;
    default:
      return `${who} cambió las integraciones.`;
  }
}
