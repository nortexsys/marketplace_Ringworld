import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Capa de datos del ámbito de un hilo (`add-trade-circles` 4.2; ADR-004 D-5, D-9; complementos aprobados
 * `MSG-01-C` y `MSG-02-C` de `openspec/design-gui/ringworld-v1/`).
 *
 *   · Lista (MSG-01-C): cada hilo lleva su ámbito, «Mercado» o el nombre del círculo (`scopeTag`), la marca
 *     «Solo lectura» si ya no se puede escribir, y encima un filtro por ámbito (`loadScopeFilters`).
 *   · Hilo (MSG-02-C): en la cabecera, un selector con «Mercado» y un botón por círculo que las dos empresas
 *     comparten, más los hilos que ya existen con ella (`loadThreadScope().options`). Cada botón es un hilo
 *     distinto; si todavía no existe, se crea con el primer mensaje (`threadId: null`). Un punto marca los que
 *     tienen algo sin leer. El texto de ayuda del campo de escribir dice el ámbito.
 *   · Un hilo de círculo que no se puede escribir se lee entero con un aviso y sin campo de escribir
 *     (`trade-circles/circle-thread-access#4`; `design.md` §6). Si se escribe o no lo dice la base
 *     (`public.thread_write_state(s)`, `0093`/`0094`), con la misma función que usan sus políticas: aquí no
 *     se recalcula D-3.
 *
 * El aviso de solo lectura NO es el del mock de MSG-02-C («Tu empresa ya no está en el círculo…»): con
 * ADR-004 D-3 la empresa que sale no lee nada, así que ese caso no existe; el aviso lo ve la que se queda, y su
 * texto es el de la spec. Manda la spec (F-041).
 *
 * **Escrita a mano por Claude Code, no por el Coder** (`CLAUDE.md` §3): el Coder recibe estos tipos y textos
 * ya hechos y no lee ni escribe en red.
 */

/** Lo que devuelve `public.thread_write_state` (`0093`) para un hilo que leo. */
export const WRITE_STATES = [
  'ESCRIBE',
  'SIN_MERCADO',
  'CIRCULO_DISUELTO',
  'EMPRESA_SUSPENDIDA',
  'CIRCULO_SUSPENDIDO',
  'SALIDA',
  'OTRA_SUSPENDIDA',
  'OTRA_NO_DISPONIBLE',
  'SOLO_LECTURA',
] as const;
export type WriteState = (typeof WRITE_STATES)[number];

/** Estados de solo lectura que la pantalla anuncia. `SIN_MERCADO` no está: un hilo de mercado sin permiso
 *  sigue como antes de los círculos (ADR-004 I-C6), y la base rechaza el envío si llega. */
export type ReadOnlyState = Exclude<WriteState, 'ESCRIBE' | 'SIN_MERCADO'>;

/**
 * Todo literal de la 4.2. «Cerrado por salida del círculo» es VERBATIM de `circle-thread-access#4`; «Círculo
 * suspendido», «Tu empresa está suspendida en este círculo» y «Círculo disuelto», de `design.md` §6; «Ámbito»,
 * «Todos», «Mercado», «Solo lectura», «Ámbito del hilo» y «Sin leer», de MSG-01-C y MSG-02-C. `OTRA_SUSPENDIDA`,
 * `SOLO_LECTURA` y el texto de ayuda del campo los pone Claude Code (anotado en la 4.2).
 */
export const THREAD_SCOPE_TEXTS = {
  market: 'Mercado',
  /** Un círculo cuyo nombre no llegó (no debería pasar: si leo el hilo, soy de ese círculo). */
  unknownCircle: 'Círculo',
  /** Rótulo del filtro de la lista y del selector del hilo. */
  scopeLabel: 'Ámbito',
  /** Primera opción del filtro de la lista: sin filtrar. */
  filterAll: 'Todos',
  /** Nombre accesible del grupo de botones del filtro de la lista. */
  filterGroupLabel: 'Filtrar hilos por ámbito',
  /** Nombre accesible del grupo de botones del selector del hilo (MSG-02-C). */
  selectorGroupLabel: 'Ámbito del hilo',
  /** Marca de la fila de un hilo que ya no se puede escribir (MSG-01-C). */
  readOnlyMark: 'Solo lectura',
  /** Nombre accesible del punto de «sin leer» de un botón del selector. */
  unreadDot: 'Sin leer',
  readOnly: {
    SALIDA: 'Cerrado por salida del círculo',
    CIRCULO_SUSPENDIDO: 'Círculo suspendido',
    EMPRESA_SUSPENDIDA: 'Tu empresa está suspendida en este círculo',
    CIRCULO_DISUELTO: 'Círculo disuelto',
    OTRA_SUSPENDIDA: 'La otra empresa está suspendida en este círculo',
    /** `messaging-and-negotiation/suspended-counterparty#2` (0106): la otra suspendida en la plataforma, en
     *  mercado o en círculo. No dice el motivo: el cobro de otra empresa no se enseña (0034). */
    OTRA_NO_DISPONIBLE: 'Esta empresa no está disponible en Bearingworld.io ahora mismo',
    SOLO_LECTURA: 'Este hilo es de solo lectura',
  } satisfies Record<ReadOnlyState, string>,
  /** Texto de ayuda del campo de escribir: dice el ámbito (MSG-02-C). */
  composerPlaceholder: (orgName: string, scope: ThreadScopeTag) =>
    scope.circleId === null
      ? `Escribe a ${orgName} en el mercado`
      : `Escribe a ${orgName} en el círculo «${scope.label}»`,
} as const;

/** El ámbito de un hilo tal como se pinta. `circleId` null = mercado. */
export interface ThreadScopeTag {
  circleId: string | null;
  label: string;
}

/** Un botón del selector del hilo: un ámbito con esa empresa, con su hilo si ya existe. */
export interface ScopeOption extends ThreadScopeTag {
  /** `'mercado'` o el id del círculo: único dentro del selector. */
  key: string;
  /** El hilo de ese ámbito, o null si todavía no existe (se crea con el primer mensaje). */
  threadId: string | null;
  /** Hay algo sin leer en ese hilo. */
  unread: boolean;
}

export interface ThreadScopeView {
  counterpartyId: string;
  counterpartyName: string;
  /** El ámbito abierto. */
  current: ScopeOption;
  /** Mercado primero y después los círculos por nombre; el abierto incluido. */
  options: ScopeOption[];
  /** El aviso de solo lectura, o null si se escribe (o no se pudo saber: entonces no se afirma nada y la
   *  base sigue siendo la que rechaza). Si no es null, la pantalla no ofrece campo de escribir. */
  readOnlyNotice: string | null;
  /** Texto de ayuda del campo de escribir, con el ámbito. */
  composerPlaceholder: string;
}

/** Una opción del filtro de la lista: `'todos'`, `'mercado'` o el id de un círculo. */
export interface ScopeFilterOption {
  value: string;
  label: string;
}

export const SCOPE_FILTER_ALL = 'todos';
export const SCOPE_MARKET_KEY = 'mercado';

// -----------------------------------------------------------------------------
// Lógica pura
// -----------------------------------------------------------------------------

export function scopeTag(circleId: string | null, circleName: string | null | undefined): ThreadScopeTag {
  if (circleId === null) return { circleId: null, label: THREAD_SCOPE_TEXTS.market };
  return { circleId, label: circleName?.trim() || THREAD_SCOPE_TEXTS.unknownCircle };
}

export function scopeKey(circleId: string | null): string {
  return circleId ?? SCOPE_MARKET_KEY;
}

export function isWriteState(v: unknown): v is WriteState {
  return typeof v === 'string' && (WRITE_STATES as readonly string[]).includes(v);
}

/** El aviso de solo lectura de un estado; null si se escribe, si es de mercado o si no se sabe. */
export function readOnlyNotice(state: WriteState | null): string | null {
  if (state === null || state === 'ESCRIBE' || state === 'SIN_MERCADO') return null;
  return THREAD_SCOPE_TEXTS.readOnly[state];
}

/** ¿Marca «Solo lectura» en la lista? Lo mismo que el aviso: solo los estados que se anuncian. */
export function isReadOnly(state: WriteState | null): boolean {
  return readOnlyNotice(state) !== null;
}

/** Mercado primero; después los círculos por nombre (`localeCompare` en español) y, a igual nombre, por id. */
export function sortScopeOptions<T extends ThreadScopeTag>(options: T[]): T[] {
  return [...options].sort((a, b) => {
    if (a.circleId === null) return b.circleId === null ? 0 : -1;
    if (b.circleId === null) return 1;
    return a.label.localeCompare(b.label, 'es') || a.circleId.localeCompare(b.circleId);
  });
}

/**
 * La vista con otro ámbito abierto, para el botón de un ámbito sin hilo: todavía no hay nada que leer ni
 * estado que pedir, así que no hay aviso; el primer mensaje crea el hilo y la base decide.
 */
export function withCurrent(view: ThreadScopeView, key: string): ThreadScopeView {
  const next = view.options.find((o) => o.key === key);
  if (!next) return view;
  return {
    ...view,
    current: next,
    readOnlyNotice: next.key === view.current.key ? view.readOnlyNotice : null,
    composerPlaceholder: THREAD_SCOPE_TEXTS.composerPlaceholder(view.counterpartyName, next),
  };
}

/**
 * Un hilo en solo lectura no ofrece acciones en sus tablas de negociación (`circle-thread-access#4`: las consultas y
 * ofertas pendientes se muestran sin cambiar de estado). Las filas siguen ahí; solo se quitan sus botones. La base
 * las rechazaría de todos modos (`0086`, decisión 2).
 */
export function withoutActions<R extends { actions: readonly unknown[] }>(rows: R[]): R[] {
  return rows.map((r) => (r.actions.length === 0 ? r : { ...r, actions: [] }));
}

// -----------------------------------------------------------------------------
// Consultas
// -----------------------------------------------------------------------------

interface OrgRow {
  id: string;
  name: string;
}

interface ScopeRow {
  id: string;
  org_low_id: string;
  org_high_id: string;
  circle_id: string | null;
  circle: { name: string } | null;
  org_low?: OrgRow | null;
  org_high?: OrgRow | null;
}

interface MemberRow {
  circle_id: string;
  org_id: string;
  status: string;
  suspended_since: string | null;
  circle: { name: string; status: string } | null;
}

/**
 * Las claves ajenas van NOMBRADAS (F-020): `threads` tiene cuatro hacia `organizations` y `circles`, y un
 * embed a secas hacia `organizations` devuelve `PGRST201`.
 */
export const SCOPE_COLUMNS = 'id, org_low_id, org_high_id, circle_id, circle:circles!threads_circle_id_fkey(name)';
const THREAD_COLUMNS =
  SCOPE_COLUMNS +
  ', org_low:organizations!threads_org_low_id_fkey(id, name)' +
  ', org_high:organizations!threads_org_high_id_fkey(id, name)';
const MEMBER_COLUMNS = 'circle_id, org_id, status, suspended_since, circle:circles(name, status)';

/** El estado de escritura de un hilo; null si falla o no se reconoce (F-023: no se afirma lo que no se sabe). */
async function writeState(client: SupabaseClient, threadId: string): Promise<WriteState | null> {
  try {
    const { data, error } = await client.rpc('thread_write_state', { t_id: threadId });
    return error || !isWriteState(data) ? null : data;
  } catch {
    return null;
  }
}

/** Los estados de escritura de varios hilos (`0094`). Vacío si falla: la lista se pinta sin la marca. */
export async function fetchWriteStates(client: SupabaseClient, threadIds: string[]): Promise<Map<string, WriteState>> {
  const out = new Map<string, WriteState>();
  if (threadIds.length === 0) return out;
  try {
    const { data, error } = await client.rpc('thread_write_states', { p_ids: threadIds });
    if (error) return out;
    for (const r of (data ?? []) as { thread_id: string; state: unknown }[]) {
      if (isWriteState(r.state)) out.set(r.thread_id, r.state);
    }
  } catch {
    // Sin el dato, la lista no marca nada.
  }
  return out;
}

/** Los hilos con algo sin leer (`unread_threads`, `0082`). Vacío si falla: entonces no se pinta ningún punto. */
async function unreadThreadIds(client: SupabaseClient): Promise<Set<string>> {
  try {
    const { data, error } = await client.rpc('unread_threads');
    if (error) return new Set();
    return new Set(
      ((data ?? []) as { thread_id: string; unread_count: number }[])
        .filter((r) => r.unread_count > 0)
        .map((r) => r.thread_id),
    );
  } catch {
    return new Set();
  }
}

/**
 * Los círculos que mi empresa comparte con la otra y en los que las dos pueden escribir: círculo ACTIVO y las
 * dos ACTIVA y al día. Es solo la OFERTA de un botón para empezar un hilo; quien decide si se puede escribir
 * sigue siendo la base (`open_circle_thread` rechaza si no). La RLS de `circle_members` (`0084`) deja ver las
 * filas de los círculos en los que mi empresa está ACTIVA, que son los únicos que importan aquí.
 */
async function sharedCircles(client: SupabaseClient, myOrgId: string, otherOrgId: string): Promise<ThreadScopeTag[]> {
  const { data, error } = await client
    .from('circle_members')
    .select(MEMBER_COLUMNS)
    .in('org_id', [myOrgId, otherOrgId]);
  if (error) throw error;
  const rows = (data ?? []) as unknown as MemberRow[];
  const ok = (r: MemberRow) => r.status === 'ACTIVA' && r.suspended_since === null && r.circle?.status === 'ACTIVO';
  const mine = new Map(rows.filter((r) => r.org_id === myOrgId && ok(r)).map((r) => [r.circle_id, r]));
  return rows
    .filter((r) => r.org_id === otherOrgId && ok(r) && mine.has(r.circle_id))
    .map((r) => scopeTag(r.circle_id, r.circle?.name));
}

/**
 * El ámbito del hilo abierto y los botones del selector: Mercado, los círculos compartidos en los que se puede
 * escribir y los hilos que ya existen con esa empresa (los de un círculo disuelto o suspendido incluidos: se
 * siguen leyendo). Los hilos hermanos salen de `threads` con la RLS de siempre (`0086`): uno de un círculo del
 * que mi empresa salió no llega.
 */
export async function loadThreadScope(
  client: SupabaseClient,
  threadId: string,
  myOrgId: string,
): Promise<ThreadScopeView> {
  const { data, error } = await client.from('threads').select(THREAD_COLUMNS).eq('id', threadId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Este hilo no existe o no es de tu organización.');
  const row = data as unknown as ScopeRow;
  const other = row.org_low_id === myOrgId ? row.org_high : row.org_low;
  const otherId = row.org_low_id === myOrgId ? row.org_high_id : row.org_low_id;
  const otherName = other?.name ?? '—';

  const [siblings, state, unread, circles] = await Promise.all([
    client
      .from('threads')
      .select(SCOPE_COLUMNS)
      .eq('org_low_id', row.org_low_id)
      .eq('org_high_id', row.org_high_id)
      .then(({ data: rows, error: e }) => {
        if (e) throw e;
        return (rows ?? []) as unknown as ScopeRow[];
      }),
    writeState(client, threadId),
    unreadThreadIds(client),
    sharedCircles(client, myOrgId, otherId),
  ]);

  const byKey = new Map<string, ScopeOption>();
  const add = (tag: ThreadScopeTag, id: string | null) => {
    const key = scopeKey(tag.circleId);
    const prev = byKey.get(key);
    if (prev?.threadId) return;
    byKey.set(key, { ...tag, key, threadId: id, unread: id !== null && unread.has(id) });
  };
  add(scopeTag(null, null), null);
  for (const c of circles) add(c, null);
  for (const s of [row, ...siblings]) add(scopeTag(s.circle_id, s.circle?.name), s.id);

  const options = sortScopeOptions([...byKey.values()]);
  const current = byKey.get(scopeKey(row.circle_id))!;
  return {
    counterpartyId: otherId,
    counterpartyName: otherName,
    current,
    options,
    readOnlyNotice: readOnlyNotice(state),
    composerPlaceholder: THREAD_SCOPE_TEXTS.composerPlaceholder(otherName, current),
  };
}

/**
 * El filtro de la lista: Todos, Mercado y los círculos en los que mi empresa está (ACTIVA; los disueltos y
 * suspendidos también, porque sus hilos se siguen leyendo; no los que se están formando, que no tienen hilos).
 * Si falla, solo Todos y Mercado.
 */
export async function loadScopeFilters(client: SupabaseClient, myOrgId: string): Promise<ScopeFilterOption[]> {
  const base: ScopeFilterOption[] = [
    { value: SCOPE_FILTER_ALL, label: THREAD_SCOPE_TEXTS.filterAll },
    { value: SCOPE_MARKET_KEY, label: THREAD_SCOPE_TEXTS.market },
  ];
  try {
    const { data, error } = await client
      .from('circle_members')
      .select(MEMBER_COLUMNS)
      .eq('org_id', myOrgId)
      .eq('status', 'ACTIVA');
    if (error) return base;
    const circles = ((data ?? []) as unknown as MemberRow[])
      .filter((r) => r.circle !== null && r.circle.status !== 'FORMANDOSE')
      .map((r) => scopeTag(r.circle_id, r.circle?.name));
    return [...base, ...sortScopeOptions(circles).map((c) => ({ value: c.circleId!, label: c.label }))];
  } catch {
    return base;
  }
}
