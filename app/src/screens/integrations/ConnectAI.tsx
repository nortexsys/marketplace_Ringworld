/**
 * CONECT-01 · Conectar una IA (`/conectar-ia?request=<id>`; 4B.3, `add-remote-mcp` tarea 5.2; maqueta
 * `openspec/v1/diseno/CONECT-01 · IA v1.0.html`, aprobada por el PO el 19-dic-2026).
 *
 * Al abrir, la base reclama la petición para esta persona y esta sesión y da un `state` de pantalla
 * (`oauth_consent_open`, 0116), que se queda en memoria. Aprobar pide la contraseña y vuelve a la IA con el código
 * por la `redirect_uri` **que devuelve la base**, nunca por una de la URL; cancelar vuelve con `access_denied`.
 *
 * El nombre de la IA lo escribe la propia aplicación al registrarse: se pinta siempre como texto, con su etiqueta
 * «sin verificar» (propuesta, decisión 3). Foco inicial en la contraseña; Esc = cancelar.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  approveConsent,
  consentProblem,
  denyConsent,
  isRequestId,
  openConsent,
  shortDate,
  type ConsentScreen,
} from '../../lib/ai-agents';
import { errorMessage, type MemberProfile } from '../../lib/session';
import styles from './ConnectAI.module.css';

/** Lo que la persona firma: textos literales de la maqueta (propuesta, decisión 6). */
const CAN = [
  'Buscar por referencia el inventario que publican otras empresas.',
  'Leer el estado de las consultas, ofertas y pedidos que tú ves.',
  'Enviar consultas de stock sin comentario, firmadas como de esa IA.',
] as const;
const CANNOT = [
  'Aceptar una oferta ni comprar: eso solo lo decides tú, en la web.',
  'Ver ni escribir precios, plazos ni transporte.',
  'Cambiar tu inventario, escribir números de pedido ni marcar entregas.',
  'Ver nada que tú no puedas ver.',
] as const;

type Phase =
  | { kind: 'loading' }
  /** `error`: un fallo que la maqueta no pinta aparte (la red, o un rechazo de la base sin estado propio): se puede reintentar. */
  | { kind: 'ask'; wrongPassword: boolean; error?: string }
  | { kind: 'connected' }
  | { kind: 'cancelled' }
  | { kind: 'gone' }
  | { kind: 'other_session' }
  | { kind: 'limit' }
  | { kind: 'bad_return' }
  | { kind: 'failed'; message: string };

export interface ConnectAIProps {
  profile: MemberProfile;
  requestId: string;
  onGoToPanel: () => void;
  onGoToIntegrations: () => void;
  /** Salir de la web hacia la IA. Por defecto, `window.location.assign`; las pruebas lo sustituyen. */
  leave?: (url: string) => void;
}

function Check() {
  return (
    <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5l10 -10" />
    </svg>
  );
}

function Cross() {
  return (
    <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6l-12 12" />
      <path d="M6 6l12 12" />
    </svg>
  );
}

function Corners() {
  return (
    <>
      <span className={`${styles.c} ${styles.tl}`} aria-hidden="true" />
      <span className={`${styles.c} ${styles.tr}`} aria-hidden="true" />
      <span className={`${styles.c} ${styles.bl}`} aria-hidden="true" />
      <span className={`${styles.c} ${styles.br}`} aria-hidden="true" />
    </>
  );
}

function Banner({ strong, text, tone = 'warn' }: { strong: string; text: string; tone?: 'warn' | 'error' }) {
  return (
    <div className={`${styles.banner} ${tone === 'error' ? styles.bannerError : ''}`}>
      <div>
        <strong>{strong}</strong>
        {text}
      </div>
    </div>
  );
}

/** Un mismo `open` aunque React monte dos veces el efecto (StrictMode): una segunda apertura cambiaría el `state`. */
const opening = new Map<string, Promise<ConsentScreen>>();

function openOnce(requestId: string): Promise<ConsentScreen> {
  let p = opening.get(requestId);
  if (!p) {
    p = openConsent(requestId);
    opening.set(requestId, p);
    // Se olvida al acabar: una recarga de la página vuelve a abrir (y la base da otro `state`).
    void p.finally(() => setTimeout(() => opening.delete(requestId), 0)).catch(() => undefined);
  }
  return p;
}

export function ConnectAI({ profile, requestId, onGoToPanel, onGoToIntegrations, leave }: ConnectAIProps) {
  const [screen, setScreen] = useState<ConsentScreen | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const ids = useId();
  const go = leave ?? ((url: string) => window.location.assign(url));

  useEffect(() => {
    if (!isRequestId(requestId)) {
      setPhase({ kind: 'gone' });
      return;
    }
    let alive = true;
    openOnce(requestId).then(
      (s) => {
        if (!alive) return;
        setScreen(s);
        setPhase({ kind: 'ask', wrongPassword: false });
      },
      (e: unknown) => {
        if (!alive) return;
        const problem = consentProblem(e);
        setPhase(problem === 'gone' || problem === 'other_session' ? { kind: problem } : { kind: 'failed', message: errorMessage(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, [requestId]);

  const asking = phase.kind === 'ask';
  const wrongPassword = phase.kind === 'ask' && phase.wrongPassword;

  // Foco inicial en la contraseña, y de vuelta a ella si estaba mal.
  useEffect(() => {
    if (asking) passwordRef.current?.focus();
  }, [asking, wrongPassword]);

  function fail(e: unknown) {
    const problem = consentProblem(e);
    if (problem === 'wrong_password') {
      setPhase({ kind: 'ask', wrongPassword: true });
      // También a la segunda: el campo es el mismo y el efecto de arriba no vuelve a correr.
      passwordRef.current?.focus();
    } else if (problem) setPhase({ kind: problem });
    // La petición sigue abierta y el `state` vale: se dice qué ha pasado y se deja reintentar.
    else setPhase({ kind: 'ask', wrongPassword: false, error: errorMessage(e) });
  }

  async function connect(event: FormEvent) {
    event.preventDefault();
    if (!screen || busy) return;
    // La contraseña se lee una vez y el campo se vacía en el acto (F-038).
    const typed = password;
    setPassword('');
    setBusy(true);
    try {
      const url = await approveConsent(profile.email, typed, screen.requestId, screen.state);
      setPhase({ kind: 'connected' });
      go(url);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!screen || busy) return;
    setPassword('');
    setBusy(true);
    try {
      const url = await denyConsent(screen.requestId, screen.state);
      setPhase({ kind: 'cancelled' });
      go(url);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  // Esc = cancelar, solo mientras se está pidiendo el consentimiento.
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    if (!asking) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        void cancelRef.current();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [asking]);

  const person = profile.fullName ?? profile.email;
  const name = screen?.clientName ?? '';
  const until = screen ? shortDate(screen.expiresAt) : '';
  const back = (() => {
    if (!screen) return '';
    try {
      return new URL(screen.redirectUri).host;
    } catch {
      return '';
    }
  })();

  const errorId = `${ids}-error`;
  const hintId = `${ids}-pista`;
  const inputId = `${ids}-contrasena`;

  return (
    <div className={styles.screen}>
      <div className={styles.card}>
        <Corners />

        {phase.kind === 'loading' && (
          <p className={styles.subtitle} role="status">
            Cargando…
          </p>
        )}

        {phase.kind === 'ask' && screen && (
          <form onSubmit={(e) => void connect(e)} noValidate>
            <p className={styles.eyebrow}>Configuración · Conectar una IA</p>
            <h1 className={styles.title}>Conectar una IA a Bearingworld.io</h1>
            <p className={`${styles.subtitle} ${styles.gap}`}>
              Una aplicación de IA pide actuar por ti dentro de {screen.organization.name || profile.orgName}. Tú decides si la
              conectas.
            </p>
            <div className={styles.kv}>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Aplicación</span>
                <span className={styles.kvV}>
                  {/* Dato ajeno: texto, nunca HTML. */}
                  <span data-testid="nombre-ia">{name}</span>{' '}
                  <span className={styles.tag}>Nombre que da la propia aplicación · sin verificar</span>
                </span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Volverá a</span>
                <span className={styles.kvV}>{back}</span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Actuará por</span>
                <span className={styles.kvV}>
                  {person} <small>· {screen.organization.name || profile.orgName}</small>
                </span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Vale</span>
                <span className={styles.kvV}>
                  90 días, hasta el {until} <small>· después hay que volver a conectarla</small>
                </span>
              </div>
            </div>
            <div className={styles.yn}>
              <div className={styles.yes}>
                <h3>Podrá</h3>
                <ul>
                  {CAN.map((t) => (
                    <li key={t}>
                      <Check />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.no}>
                <h3>No podrá</h3>
                <ul>
                  {CANNOT.map((t) => (
                    <li key={t}>
                      <Cross />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className={styles.roleNotice}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
              <div>
                <strong>Una IA puede equivocarse o dejarse engañar por el texto que lee.</strong> Por eso nunca puede aceptar,
                comprar ni ver precios. Puedes desconectarla cuando quieras en Configuración › Integraciones.
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.fl} htmlFor={inputId}>
                Tu contraseña <span className={styles.req} aria-hidden="true">*</span>
              </label>
              <input
                ref={passwordRef}
                id={inputId}
                className={`${styles.fi} ${wrongPassword ? styles.bad : ''}`}
                type="password"
                autoComplete="current-password"
                placeholder="La de tu cuenta de Bearingworld.io"
                required
                aria-invalid={wrongPassword ? true : undefined}
                aria-describedby={wrongPassword ? errorId : hintId}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {wrongPassword ? (
                <span className={styles.err} id={errorId} role="alert">
                  <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 8v4" />
                    <path d="M12 16h.01" />
                  </svg>
                  La contraseña no es correcta. Inténtalo de nuevo.
                </span>
              ) : (
                <span className={styles.fh} id={hintId}>
                  Conectar una IA amplía lo que actúa por ti: hace falta tu contraseña. Vale durante 10 minutos.
                </span>
              )}
            </div>
            {phase.error !== undefined && (
              <p className={styles.alert} role="alert">
                {phase.error}
              </p>
            )}
            <button className={styles.primary} type="submit" disabled={busy || password === ''}>
              Conectar
            </button>
            <button className={styles.ghost} type="button" onClick={() => void cancel()} disabled={busy}>
              Cancelar, no conectar
            </button>
          </form>
        )}

        {phase.kind === 'connected' && (
          <>
            <div className={styles.ok}>
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M9 12l2 2l4 -4" />
              </svg>
            </div>
            <h1 className={`${styles.title} ${styles.center}`}>IA conectada</h1>
            <p className={`${styles.subtitle} ${styles.center} ${styles.gap}`} role="status">
              {name} ya puede actuar por ti hasta el {until}.
              <br />
              Volviendo a {name}… Si no vuelves en unos segundos, regresa tú a la aplicación: la conexión ya está hecha.
            </p>
            <div className={styles.kv}>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Actúa por</span>
                <span className={styles.kvV}>{person}</span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvK}>Vale hasta</span>
                <span className={styles.kvV}>
                  {until} <small>· te avisaremos 7 días antes y 1 día antes</small>
                </span>
              </div>
            </div>
            <button className={styles.ghost} type="button" onClick={onGoToIntegrations}>
              Ver mis IA conectadas
            </button>
          </>
        )}

        {phase.kind === 'cancelled' && (
          <>
            <h1 className={styles.title}>No se ha conectado nada</h1>
            <p className={`${styles.subtitle} ${styles.gap}`} role="status">
              Has rechazado la conexión. Avisamos a {name} de que dijiste que no; no recibe ningún acceso.
              <br />
              Si fue un error, vuelve a iniciar la conexión desde la propia aplicación.
            </p>
            <button className={styles.ghost} type="button" onClick={onGoToPanel}>
              Ir al Panel
            </button>
          </>
        )}

        {phase.kind === 'gone' && (
          <>
            <h1 className={styles.title}>Este enlace de conexión ya no vale</h1>
            <Banner
              strong="Caducó (duran 10 minutos) o ya se usó."
              text="Vuelve a tu IA e inicia la conexión de nuevo: generará un enlace nuevo."
            />
            <button className={styles.ghost} type="button" onClick={onGoToPanel}>
              Ir al Panel
            </button>
          </>
        )}

        {phase.kind === 'other_session' && (
          <>
            <h1 className={styles.title}>Este enlace lo abrió otra persona</h1>
            <Banner
              strong="Por seguridad, la conexión solo la aprueba quien la abrió, desde su misma sesión."
              text="Vuelve a tu IA e inicia la conexión de nuevo desde este navegador."
            />
            <button className={styles.ghost} type="button" onClick={onGoToPanel}>
              Ir al Panel
            </button>
          </>
        )}

        {phase.kind === 'limit' && (
          <>
            <h1 className={styles.title}>Ya tienes diez IA conectadas</h1>
            <Banner
              strong="Como mucho diez por persona."
              text="Desconecta alguna que ya no uses en Configuración › Integraciones y vuelve a intentarlo."
            />
            <button className={styles.primary} type="button" onClick={onGoToIntegrations}>
              Ir a Integraciones
            </button>
          </>
        )}

        {phase.kind === 'bad_return' && (
          <>
            <h1 className={styles.title}>No se ha conectado nada</h1>
            <div role="alert">
              <Banner
                tone="error"
                strong="La IA ha dado una dirección de vuelta que no es válida: no te llevamos a ella."
                text="El código no sale de esta página y caduca en un minuto sin usarse. Vuelve a iniciar la conexión desde la propia aplicación."
              />
            </div>
            <button className={styles.ghost} type="button" onClick={onGoToPanel}>
              Ir al Panel
            </button>
          </>
        )}

        {phase.kind === 'failed' && (
          <>
            <h1 className={styles.title}>Conectar una IA a Bearingworld.io</h1>
            <p className={styles.alert} role="alert">
              {phase.message}
            </p>
            <button className={styles.ghost} type="button" onClick={onGoToPanel}>
              Ir al Panel
            </button>
          </>
        )}
      </div>
    </div>
  );
}
