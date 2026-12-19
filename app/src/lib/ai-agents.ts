/**
 * IA conectadas (4B.3, `add-remote-mcp` design §2, §2.1 y §3; migraciones 0116 y 0117).
 *
 * Una IA entra como un AGENTE que actúa por la persona que la aprobó. Aquí está lo que la web le pide a la base:
 * abrir y decidir el consentimiento (`/conectar-ia`, CONECT-01), listar, desconectar y renovar las IA (INTEG-IA) y
 * leer lo que está a punto de caducar (AVISO-CAD). La base decide quién ve qué y qué se puede hacer; esta capa no
 * filtra de más.
 *
 * Lo que no se hace nunca: registrar en consola la contraseña, el `state` ni el `code`; guardar el `state` o la
 * petición en el navegador; o volver a una dirección que no sea la que devuelve la base.
 */
import { supabase } from './supabase';
import { call, needsPassword, withPassword, WrongPasswordError } from './integrations';

/**
 * La dirección del conector MCP que se añade en la IA (Claude: Ajustes › Conectores). Constante y no `VITE_*`: hay un
 * solo servidor MCP (el VPS, `api-publica`, `resource` = `<RINGWORLD_PUBLIC_URL>/mcp`) y no es un secreto.
 */
export const MCP_CONNECTOR_URL = 'https://api.ringworld.es/mcp';

// ── Fechas, como las escriben las maquetas («19 mar 2027», «26 sep 2026», «18:40»), en hora de Madrid ──────────

const MADRID = 'Europe/Madrid';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;
const dayParts = new Intl.DateTimeFormat('en-CA', { timeZone: MADRID, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function parts(d: Date): { y: number; m: number; d: number } {
  const p = Object.fromEntries(dayParts.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/** «19 mar 2027». A mano y no con `Intl`: el ICU actual escribe «sept» y la maqueta, «sep». */
export function shortDate(iso: string | Date): string {
  const { y, m, d } = parts(new Date(iso));
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** «18:40». */
export function clockTime(iso: string | Date): string {
  return timeFormat.format(new Date(iso));
}

/** El día de Madrid, `AAAA-MM-DD`: la unidad de «Más tarde» y de «hoy / mañana». */
export function madridDay(d: Date = new Date()): string {
  const p = parts(d);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Días que quedan, redondeando hacia arriba como `integration_expiring_principals` (0116). */
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  return Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / 86_400_000);
}

/** «hoy» o «mañana» de algo que caduca en un día o menos. */
export function todayOrTomorrow(expiresAt: string, now: Date = new Date()): 'hoy' | 'mañana' {
  return madridDay(new Date(expiresAt)) === madridDay(now) ? 'hoy' : 'mañana';
}

// ── La vuelta a la IA ─────────────────────────────────────────────────────────────────────────────────────────

/** La dirección de vuelta no es https ni un bucle local: no se navega a ella. */
export class InvalidReturnError extends Error {
  constructor() {
    super('La IA ha dado una dirección de vuelta que no es válida: no te llevamos a ella.');
    this.name = 'InvalidReturnError';
  }
}

/**
 * Si se puede volver a esa dirección: https, o el bucle local de RFC 8252 (`http://localhost` o `http://127.0.0.1`).
 * Sin usuario ni contraseña en la dirección. La base ya solo admite las de Claude y el bucle local (0116,
 * `app.oauth_redirect_allowed`); esto es la segunda llave, en el navegador.
 */
export function isAllowedReturn(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.username !== '' || u.password !== '') return false;
  if (u.protocol === 'https:') return u.hostname !== '';
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
}

/** La dirección completa de vuelta: la de la base más los parámetros, con `URL` y no pegando texto. */
export function returnUrl(redirectUri: string, params: Record<string, string | null>): string {
  if (!isAllowedReturn(redirectUri)) throw new InvalidReturnError();
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) {
    if (v !== null) u.searchParams.set(k, v);
  }
  return u.toString();
}

// ── El consentimiento (CONECT-01) ───────────────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La petición de `/conectar-ia?request=<id>`, o `null` si la dirección no es esa pantalla. */
export function consentRequestFrom(location: Pick<Location, 'pathname' | 'search'>): string | null {
  if (location.pathname.replace(/\/+$/, '') !== '/conectar-ia') return null;
  return new URLSearchParams(location.search).get('request') ?? '';
}

export function isRequestId(id: string): boolean {
  return UUID.test(id);
}

export interface ConsentScreen {
  requestId: string;
  /** El `state` de esta pantalla: vive en memoria y solo vuelve a la base al decidir. */
  state: string;
  /** Lo escribe la propia IA al registrarse: dato ajeno, se pinta como texto y «sin verificar». */
  clientName: string;
  redirectUri: string;
  organization: { id: string; name: string };
  actions: string[];
  expiresAt: string;
}

interface ConsentOpenRow {
  request_id: string;
  state: string;
  client: { id: string; name: string };
  redirect_uri: string;
  organization: { id: string; name: string } | null;
  actions: string[] | null;
  expires_at: string;
}

/** Abre la pantalla: la base reclama la petición para esta persona y esta sesión y da un `state` (0116). */
export async function openConsent(requestId: string): Promise<ConsentScreen> {
  const r = await call<ConsentOpenRow>(supabase, 'oauth_consent_open', { p_request: requestId });
  return {
    requestId: r.request_id,
    state: r.state,
    clientName: r.client.name,
    redirectUri: r.redirect_uri,
    organization: r.organization ?? { id: '', name: '' },
    actions: r.actions ?? [],
    expiresAt: r.expires_at,
  };
}

interface ConsentDecision {
  redirect_uri: string;
  code?: string;
  error?: string;
  state: string | null;
}

/**
 * Aprueba y devuelve la dirección de vuelta con el código (60 s, un solo uso), lista para navegar.
 *
 * La contraseña se comprueba como en «Integraciones» (`withPassword`: un cliente aparte que no guarda sesión). La
 * base exige a la vez la contraseña escrita hace menos de 10 minutos (`app.password_recent`) y **la misma sesión que
 * abrió la pantalla** (`oauth_consent_approve`, 0116). Se pide primero con esa sesión, que vale si se entró con
 * contraseña hace menos de 10 minutos (lo normal al llegar sin sesión y pasar por el inicio de sesión); si la base
 * contesta `password_required`, con la sesión recién autenticada. Hoy la base rechaza esa segunda por no ser la que
 * abrió la pantalla: es el hueco de la 0118 propuesta (`tasks.md` 5.2). El código solo existe dentro de la dirección
 * que se devuelve.
 */
export async function approveConsent(email: string, password: string, requestId: string, state: string): Promise<string> {
  const args = { p_request: requestId, p_state: state };
  const decision = await withPassword(email, password, async (fresh) => {
    try {
      return await call<ConsentDecision>(supabase, 'oauth_consent_approve', args);
    } catch (e) {
      if (!needsPassword(e)) throw e;
      return call<ConsentDecision>(fresh, 'oauth_consent_approve', args);
    }
  });
  return returnUrl(decision.redirect_uri, { code: decision.code ?? null, state: decision.state });
}

/** Rechaza: la IA recibe `error=access_denied` y su `state`, y ningún acceso. No pide contraseña. */
export async function denyConsent(requestId: string, state: string): Promise<string> {
  const decision = await call<ConsentDecision>(supabase, 'oauth_consent_deny', { p_request: requestId, p_state: state });
  return returnUrl(decision.redirect_uri, { error: decision.error ?? 'access_denied', state: decision.state });
}

export type ConsentProblem = 'wrong_password' | 'gone' | 'other_session' | 'limit' | 'bad_return';

/**
 * Qué estado de CONECT-01 corresponde a un error. La base no da un código propio a cada caso (0116): se reconoce por
 * el principio de su mensaje, que es fijo. Lo que no se reconoce se enseña tal cual.
 */
export function consentProblem(e: unknown): ConsentProblem | null {
  if (e instanceof WrongPasswordError) return 'wrong_password';
  if (e instanceof InvalidReturnError) return 'bad_return';
  const message = typeof e === 'object' && e !== null ? (e as { message?: unknown }).message : null;
  if (typeof message !== 'string') return null;
  if (message.startsWith('Este enlace de conexión ya no vale')) return 'gone';
  if (message.includes('lo abrió otra persona u otra sesión')) return 'other_session';
  if (message.startsWith('Como mucho diez IA')) return 'limit';
  return null;
}

// ── Las IA de la empresa (INTEG-IA) ─────────────────────────────────────────────────────────────────────────────

export interface Agent {
  id: string;
  /** Dato ajeno, como el del consentimiento. */
  name: string;
  state: string;
  /** `null`: se borró a la persona y el agente quedó como lápida (0117). Solo le llega al administrador. */
  person: { id: string; name: string } | null;
  mine: boolean;
  approvedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
}

interface AgentRow {
  id: string;
  name: string;
  state: string;
  person: { id: string | null; name: string | null } | null;
  mine: boolean | null;
  approved_at: string | null;
  expires_at: string;
  revoked_at: string | null;
}

export async function fetchAgents(): Promise<Agent[]> {
  const rows = (await call<AgentRow[] | null>(supabase, 'integration_agents')) ?? [];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    state: r.state,
    // `integration_agents` construye `person` aunque no haya persona: con el `id` nulo es la lápida.
    person: r.person && r.person.id ? { id: r.person.id, name: r.person.name ?? '' } : null,
    mine: r.mine === true,
    approvedAt: r.approved_at,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
  }));
}

export type AgentStatus = 'active' | 'expiring' | 'expired' | 'revoked' | 'person_deleted';

export function agentStatus(a: Agent, now: Date = new Date()): AgentStatus {
  if (a.person === null) return 'person_deleted';
  if (a.state !== 'ACTIVO') return 'revoked';
  const left = daysLeft(a.expiresAt, now);
  if (left <= 0) return 'expired';
  return left <= 7 ? 'expiring' : 'active';
}

/** Desconectar: sin contraseña (cortar un acceso nunca debe costar nada, propuesta, decisión 5). */
export async function revokeAgent(id: string): Promise<void> {
  await call(supabase, 'integration_revoke_agent', { p_principal: id });
}

/** Renovar 90 días: con contraseña reciente, como dar un permiso (ADR-006 D-5). Devuelve la nueva caducidad. */
export async function renewAgent(email: string, password: string, id: string): Promise<string> {
  return withPassword(email, password, (c) => call<string>(c, 'integration_reapprove_agent', { p_principal: id }));
}

// ── El aviso de caducidad (AVISO-CAD) ───────────────────────────────────────────────────────────────────────────

export interface ExpiringItem {
  id: string;
  kind: 'AGENTE' | 'CREDENCIAL';
  name: string;
  /** La persona por la que actúa, si es un agente. */
  person: string | null;
  expiresAt: string;
  daysLeft: number;
  /** Un día o menos. */
  urgent: boolean;
}

interface ExpiringRow {
  id: string;
  kind: string;
  name: string;
  person: string | null;
  expires_at: string;
  days_left: number;
  urgent: boolean;
}

/** Lo que caduca en 7 días o menos, ordenado por fecha. La base decide a quién: los ADMIN y la persona del agente. */
export async function fetchExpiring(): Promise<ExpiringItem[]> {
  const rows = (await call<ExpiringRow[] | null>(supabase, 'integration_expiring_principals')) ?? [];
  return rows
    .filter((r) => r.kind === 'AGENTE' || r.kind === 'CREDENCIAL')
    .map((r) => ({
      id: r.id,
      kind: r.kind as ExpiringItem['kind'],
      name: r.name,
      person: r.person,
      expiresAt: r.expires_at,
      daysLeft: r.days_left,
      urgent: r.urgent,
    }))
    .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());
}

/**
 * «Más tarde» (propuesta, decisión 2): oculta hasta el día siguiente lo que caduca a 7 días, nunca lo urgente. Se
 * guarda en este navegador por principal y por día; solo identificadores y fechas, nada que diga qué es ni de quién.
 */
const LATER_KEY = 'bw-caducidad-mas-tarde';

function readLater(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LATER_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function postponedToday(id: string, now: Date = new Date()): boolean {
  return readLater()[id] === madridDay(now);
}

export function postponeToday(ids: string[], now: Date = new Date()): void {
  const today = madridDay(now);
  const kept = Object.fromEntries(Object.entries(readLater()).filter(([, day]) => day === today));
  for (const id of ids) kept[id] = today;
  try {
    window.localStorage.setItem(LATER_KEY, JSON.stringify(kept));
  } catch {
    // Sin almacenamiento (modo privado estricto): el aviso vuelve a salir. Mejor que perderlo.
  }
}
