import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { clearKeyring, ensureKeyring } from './keys';
import { forgetLoginPassword, rememberLoginPassword } from './login-fingerprint';

/** Lo que la sesión necesita saber del miembro y su organización. */
export interface MemberProfile {
  id: string;
  email: string;
  fullName: string | null;
  role: 'ADMIN' | 'EDITOR';
  state: string;
  orgId: string;
  orgName: string;
  orgCountry: string;
  /**
   * El continente de la sede (`organizations.continent`). Es la zona por defecto de SRCH-01
   * (`initialPartCriteria`, `part-search.ts`). Opcional para no obligar a cada perfil de prueba a traerlo:
   * sin él, la búsqueda arranca en «Cualquiera» y no en un continente inventado.
   */
  orgContinent?: string;
  /**
   * `organizations.market_access` (0084). Sin permiso de mercado no hay foro (PO 9-dic-2026, `0097`): la base lo
   * impide y el cliente no lo ofrece. Opcional para no obligar a cada perfil de prueba a traerlo: sin él, con mercado.
   */
  marketAccess?: boolean;
}

/** Si la empresa del perfil tiene foro: solo el MERCADO lo tiene (PO 9-dic-2026, `0097`). */
export function hasForum(profile: Pick<MemberProfile, 'marketAccess'>): boolean {
  return profile.marketAccess !== false;
}

/**
 * Lo que la sesión necesita saber del Operador de Plataforma (`0028`).
 *
 * ⚠ **No tiene organización, y ese es justo el punto.** El Operador decide sobre
 * organizaciones que todavía no existen, así que no puede pertenecer a ninguna:
 * no hay `orgId`, ni `role`, ni `state`, porque nada de eso significa nada aquí.
 * Un `MemberProfile` con los campos a `null` habría sido más cómodo y habría
 * obligado a cada pantalla a acordarse de comprobarlos.
 */
export interface OperatorProfile {
  id: string;
  email: string;
  fullName: string | null;
}

/**
 * Iniciales para el avatar del sidebar. Función pura y exportada porque es lo
 * único del perfil con lógica propia, y se prueba en session.test.ts.
 */
export function initials(fullName: string | null, email: string): string {
  const source = (fullName ?? '').trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    const out = (first + last).toUpperCase();
    if (out) return out;
  }
  return (email.trim()[0] ?? '?').toUpperCase();
}

/**
 * Mensaje legible de cualquier cosa que se lance aquí.
 *
 * Por qué no vale `String(e)`: los errores de PostgREST y de GoTrue son objetos
 * planos (`{ message, code, details, hint }`), no instancias de `Error`, así que
 * `String(e)` devuelve literalmente `"[object Object]"`. Eso es lo que la pantalla
 * de login estuvo enseñando cuando la migración 0005 rompió el embed del perfil:
 * un error rojo que no decía nada, tapando un `PGRST201` que sí lo decía todo.
 * Un mensaje de error que no identifica el fallo cuesta más que no tenerlo. F-020.
 */
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e !== null) {
    const o = e as { message?: unknown; code?: unknown; hint?: unknown };
    const parts = [
      typeof o.message === 'string' ? o.message : null,
      typeof o.code === 'string' ? `[${o.code}]` : null,
      typeof o.hint === 'string' ? o.hint : null,
    ].filter((p): p is string => !!p);
    if (parts.length) return parts.join(' · ');
  }
  return String(e);
}

/**
 * Estados de `members` en los que la cuenta ya no tiene acceso (F-214). La RLS
 * ya le deja sin datos (`app.is_active_member()`), pero `user-revocation` pide
 * que pierda el acceso, no que vea un shell vacío. Los estados previos a la
 * activación (`PENDING_REVIEW`, `INVITED_APPROVED`, `REGISTERED`, `KEY_ACTIVE`)
 * no cuentan: son cuentas que aún no han llegado, no que se hayan ido.
 */
const REVOKED_STATES = new Set(['SUSPENDED', 'REJECTED', 'CANCELLED']);

export function isRevoked(state: string): boolean {
  return REVOKED_STATES.has(state);
}

/**
 * ¿La organización está suspendida? (`billing-subscription/automatic-suspension#2`). Solo
 * `organizations.status = 'SUSPENDED'`: el billing reusa esa palabra (`0034`), no tiene un estado
 * propio. Un miembro revocado no llega aquí: su caso manda y sale por `isRevoked`.
 */
export function isOrgSuspended(orgStatus: string | null | undefined): boolean {
  return orgStatus === 'SUSPENDED';
}

export const REVOKED_MESSAGE =
  'Tu acceso a Bearingworld.io ha sido revocado. Si crees que es un error, habla con el administrador de tu organización.';

/**
 * El mensaje de un fallo de `signInWithPassword`. Una cuenta con `banned_until`
 * (Edge Function `ban-revoked-member`, F-214) responde `User is banned`: se dice
 * en español y como lo que es, un acceso revocado, no un error de contraseña.
 */
export function signInErrorMessage(message: string): string {
  return /banned/i.test(message) ? REVOKED_MESSAGE : message;
}

type State =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; profile: MemberProfile }
  /** Operador de Plataforma: sin organización a propósito. Ver `OperatorProfile`. */
  | { status: 'operator'; profile: OperatorProfile }
  /** Autenticado en Auth pero sin fila en `members`: cuenta a medio provisionar. */
  | { status: 'orphan'; email: string }
  /** Miembro de una organización `SUSPENDED`: ve la pantalla de suspensión, no el shell. */
  | { status: 'suspended'; profile: MemberProfile };

/**
 * ¿El que entra es Operador de Plataforma?
 *
 * Se pregunta **solo cuando no hay fila en `members`**, que es la única
 * situación en la que la respuesta puede ser que sí: un Operador no pertenece a
 * ninguna organización. Así el camino normal —el de los miembros, que son
 * todos menos un puñado— no paga una consulta de más en cada arranque de sesión.
 *
 * ⚠ **Cero filas aquí NO es un error, y por eso se usa `maybeSingle()`.** La
 * política de `platform_operators` (`0028`) es `app.is_platform_operator()`, así
 * que a quien no es Operador la tabla le devuelve vacío sin quejarse. Lo que sí
 * sería un error es un fallo de red o de permisos, y ese se propaga.
 */
async function loadOperator(userId: string, email: string): Promise<State | null> {
  const { data, error } = await supabase
    .from('platform_operators')
    .select('id, full_name')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    status: 'operator',
    profile: {
      id: data.id as string,
      email,
      fullName: (data.full_name as string | null) ?? null,
    },
  };
}

/**
 * La consulta va sin filtro de organización a propósito: RLS ya limita `members`
 * a la propia organización y `organizations` a las aprobadas. Si esto devolviera
 * filas de otra organización, el fallo estaría en la política, no aquí — y el
 * e2e de dos cuentas lo cazaría.
 *
 * ⚠ EL `!members_org_id_fkey` NO ES OPCIONAL. Escrito como `organizations(...)` a
 * secas, este embed funcionó hasta que la migración 0005 creó
 * `favorite_distributors`, que abre un SEGUNDO camino `members → organizations`
 * (many-to-many, vía sus dos claves ajenas). PostgREST dejó de poder elegir y
 * empezó a devolver `PGRST201` "Could not embed because more than one relationship
 * was found": el login se rompió al añadir una tabla que no toca ni a `members` ni
 * al login. Nombrar la FK hace que la consulta no dependa de cuántas tablas nuevas
 * apunten a `organizations` — y van a apuntar más. Ver F-020.
 */
export async function loadProfile(userId: string, email: string): Promise<State> {
  const { data, error } = await supabase
    .from('members')
    .select(
      'id, email, full_name, role, state, org_id, organizations!members_org_id_fkey(name, country, continent, status, market_access)',
    )
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;

  // Sin fila en `members` quedan dos posibilidades, y hasta el 11-sep-2026 el
  // código solo contemplaba la mala: o es un Operador de Plataforma --que no
  // pertenece a ninguna organización por diseño-- o es una cuenta a medio
  // provisionar. Antes de esto, el Operador acababa en la pantalla de login con
  // el mensaje *"habla con el operador"*. Dicho al operador.
  if (!data) return (await loadOperator(userId, email)) ?? { status: 'orphan', email };

  // `status` de la propia organización: `organizations_select_approved` deja leerla aunque no
  // sea APPROVED (`id = app.current_org_id()`), justo para esto.
  const org = data.organizations as unknown as {
    name: string;
    country: string;
    continent?: string;
    status?: string;
    market_access?: boolean;
  } | null;
  const suspended = isOrgSuspended(org?.status) && !isRevoked(data.state as string);
  return {
    status: suspended ? 'suspended' : 'authenticated',
    profile: {
      id: data.id as string,
      email: data.email as string,
      fullName: (data.full_name as string | null) ?? null,
      role: data.role as 'ADMIN' | 'EDITOR',
      state: data.state as string,
      orgId: data.org_id as string,
      orgName: org?.name ?? '—',
      orgCountry: org?.country ?? '—',
      ...(org?.continent ? { orgContinent: org.continent } : {}),
      ...(org?.market_access === false ? { marketAccess: false } : {}),
    },
  };
}

export function useSession() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [error, setError] = useState<string | null>(null);
  /** Subir esto vuelve a leer el perfil: REG-09 lo usa al activar la cuenta (`KEY_ACTIVE` → `ACTIVE`). */
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;

    const apply = async (userId: string | undefined, email: string | undefined) => {
      if (!userId || !email) {
        clearKeyring();
        forgetLoginPassword();
        if (alive) setState({ status: 'anonymous' });
        return;
      }
      try {
        const next = await loadProfile(userId, email);

        // F-214: un miembro revocado no entra. Se cierra la sesión de Auth (que
        // sigue siendo válida) y se dice por qué, en vez de pintarle un shell vacío.
        if (next.status === 'authenticated' && isRevoked(next.profile.state)) {
          clearKeyring();
          await supabase.auth.signOut();
          if (alive) {
            setError(REVOKED_MESSAGE);
            setState({ status: 'anonymous' });
          }
          return;
        }

        if (alive) setState(next);

        /**
         * El llavero E2EE se monta al establecerse la sesión, no la primera vez
         * que alguien abre un hilo: publicar la clave pública es lo que hace a
         * este miembro **escribible** por la otra parte, y para cuando abriera
         * un hilo ya podrían haber intentado escribirle y haber fallado.
         *
         * ⚠ VA EN SU PROPIO `try` Y NO TUMBA LA SESIÓN, y es deliberado. Si la
         * publicación falla, la sesión es perfectamente válida para leer y
         * navegar; lo que no se puede es fingir que no ha pasado nada, porque el
         * síntoma llegaría días después y desde la otra parte ("no me llega
         * nada"). Se entra, y el fallo se dice. Ver `keys.ts`.
         */
        if (next.status === 'authenticated') {
          try {
            await ensureKeyring(next.profile.id, next.profile.state);
          } catch (e) {
            if (alive) {
              setError(
                'No se pudo publicar tu clave pública, así que la otra parte no podrá escribirte contenido cifrado: ' +
                  errorMessage(e),
              );
            }
          }
        }
      } catch (e) {
        if (alive) {
          setError(errorMessage(e));
          setState({ status: 'anonymous' });
        }
      }
    };

    void supabase.auth.getSession().then(({ data }) => {
      void apply(data.session?.user.id, data.session?.user.email);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void apply(session?.user.id, session?.user.email);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [reloadKey]);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword({ email, password });
    if (e) {
      setError(signInErrorMessage(e.message));
      return false;
    }
    // REG-06 comprueba que la frase de seguridad no sea la contraseña (ADR-001): la
    // huella se queda en memoria y nada más. Ver `login-fingerprint.ts`.
    await rememberLoginPassword(email, password);
    return true;
  }, []);

  /**
   * `notice`, si viene, es lo que dirá la pantalla de login al volver: REG-06 cierra la
   * sesión cuando no tiene la huella de la contraseña y pide entrar de nuevo.
   */
  const signOut = useCallback(async (notice?: string) => {
    // El llavero se tira ANTES de cerrar sesión, no después: es lo que hace que
    // cerrar sesión signifique algo. Sin esto, la privada X25519 del miembro
    // anterior seguiría en memoria mientras la pestaña siguiera abierta, y la
    // siguiente persona que entrara en el mismo navegador la tendría delante.
    clearKeyring();
    forgetLoginPassword();
    await supabase.auth.signOut();
    setError(typeof notice === 'string' ? notice : null);
  }, []);

  return { state, error, signIn, signOut, refresh };
}
