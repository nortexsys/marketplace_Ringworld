import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import {
  ACTIONS,
  DEFAULT_MANDATE,
  activityLabel,
  createCredential,
  createWebhook,
  fetchNotices,
  fetchOverview,
  fetchScopeOptions,
  needsPassword,
  noticeText,
  resultLabel,
  revokeCredential,
  revokeWebhook,
  rotateCredential,
  setMandate,
  type Credential,
  type Mandate,
  type Notice,
  type Overview,
  type ScopeOption,
  type Webhook,
} from '../../lib/integrations';
import { errorMessage, type MemberProfile } from '../../lib/session';
import styles from './Integrations.module.css';

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'Europe/Madrid' });
const dateTimeFormat = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Madrid',
});

type Scopes = { circles: ScopeOption[]; companies: ScopeOption[] };

type Open =
  | { kind: 'create' }
  | { kind: 'mandate'; credential: Credential }
  | { kind: 'rotate'; credential: Credential }
  | { kind: 'revoke'; credential: Credential }
  | { kind: 'webhook' }
  | { kind: 'revokeWebhook'; webhook: Webhook }
  | { kind: 'secret'; secret: string };

function summary(m: Mandate): string {
  const actions = ACTIONS.filter((a) => m.actions.includes(a.id)).map((a) => a.label);
  const parts = [actions.length ? actions.join(' · ') : 'Sin ningún permiso'];
  if (!m.market) parts.push('sin mercado abierto');
  if (m.circle_ids !== null) parts.push(m.circle_ids.length === 1 ? '1 círculo' : `${m.circle_ids.length} círculos`);
  if (m.counterparty_ids !== null) {
    parts.push(m.counterparty_ids.length === 1 ? '1 empresa' : `${m.counterparty_ids.length} empresas`);
  }
  if (m.max_quantity !== null) parts.push(`hasta ${m.max_quantity} unidades por consulta`);
  return parts.join(' — ');
}

interface DialogProps {
  title: string;
  confirm: string;
  danger?: boolean;
  disabled?: boolean;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

const FOCUSABLE = 'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

/**
 * Un diálogo modal no deja salir al foco: Tab y Mayús+Tab dan la vuelta dentro, y al cerrarlo el foco vuelve a quien
 * lo abrió. Va declarado antes que el foco inicial para guardar el elemento que lo tenía.
 */
function useFocusTrap(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    function onKeyDown(event: KeyboardEvent) {
      const box = ref.current;
      if (event.key !== 'Tab' || !box) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!active || !box.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, [ref]);
}

function FormDialog({ title, confirm, danger, disabled, onSubmit, onClose, children }: DialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className={styles.overlay}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={styles.dialog}>
        <h2 className={styles.dialogTitle}>{title}</h2>
        <form onSubmit={(e) => void submit(e)}>
          {children}
          {error !== null && (
            <p className={styles.alert} role="alert">
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <button type="submit" className={danger ? styles.danger : styles.button} disabled={busy || disabled}>
              {confirm}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className={styles.field}>
      Tu contraseña
      <input
        type="password"
        className={styles.input}
        autoComplete="current-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </label>
  );
}

function ScopePicker(props: {
  legend: string;
  all: string;
  some: string;
  options: ScopeOption[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
}) {
  const { legend, all, some, options, value, onChange } = props;
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLocaleLowerCase('es');
  const shown = needle ? options.filter((o) => o.name.toLocaleLowerCase('es').includes(needle)) : options;

  return (
    <fieldset className={styles.group}>
      <legend>{legend}</legend>
      <label className={styles.option}>
        <input type="radio" name={legend} checked={value === null} onChange={() => onChange(null)} />
        {all}
      </label>
      <label className={styles.option}>
        <input type="radio" name={legend} checked={value !== null} onChange={() => onChange(value ?? [])} />
        {some}
      </label>
      {value !== null && (
        <>
          {options.length > 8 && (
            <input
              className={styles.input}
              aria-label={`Filtrar: ${legend}`}
              placeholder="Filtrar por nombre"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <div className={styles.options}>
            {shown.map((o) => (
              <label key={o.id} className={styles.option}>
                <input
                  type="checkbox"
                  checked={value.includes(o.id)}
                  onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((id) => id !== o.id))}
                />
                {o.name}
              </label>
            ))}
            {options.length === 0 && <p className={styles.meta}>No hay ninguno todavía.</p>}
          </div>
        </>
      )}
    </fieldset>
  );
}

function MandateFields({
  value,
  scopes,
  onChange,
}: {
  value: Mandate;
  scopes: Scopes;
  onChange: (m: Mandate) => void;
}) {
  const number = (key: 'ops_per_hour' | 'ops_per_day' | 'searches_per_day', label: string) => (
    <label className={styles.field}>
      {label}
      <input
        type="number"
        className={styles.input}
        min={1}
        step={1}
        required
        value={value[key] || ''}
        onChange={(e) => onChange({ ...value, [key]: Math.trunc(Number(e.target.value)) })}
      />
    </label>
  );

  return (
    <>
      <fieldset className={styles.group}>
        <legend>Qué puede hacer</legend>
        {ACTIONS.map((a) => (
          <label key={a.id} className={styles.option}>
            <input
              type="checkbox"
              checked={value.actions.includes(a.id)}
              onChange={(e) =>
                onChange({
                  ...value,
                  actions: e.target.checked ? [...value.actions, a.id] : value.actions.filter((x) => x !== a.id),
                })
              }
            />
            {a.label}
          </label>
        ))}
        <p className={styles.meta}>
          Aceptar una oferta, ofertar, crear o cancelar un pedido y votar no se pueden dar: lo decide siempre una persona.
        </p>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Mercado abierto</legend>
        <label className={styles.option}>
          <input type="checkbox" checked={value.market} onChange={(e) => onChange({ ...value, market: e.target.checked })} />
          Puede operar en el mercado abierto
        </label>
      </fieldset>
      <ScopePicker
        legend="Círculos"
        all="Todos nuestros círculos"
        some="Solo estos"
        options={scopes.circles}
        value={value.circle_ids}
        onChange={(circle_ids) => onChange({ ...value, circle_ids })}
      />
      <ScopePicker
        legend="Empresas"
        all="Todas las que nuestra empresa puede ver"
        some="Solo estas"
        options={scopes.companies}
        value={value.counterparty_ids}
        onChange={(counterparty_ids) => onChange({ ...value, counterparty_ids })}
      />
      <label className={styles.field}>
        Unidades máximas por consulta (vacío: sin tope)
        <input
          type="number"
          className={styles.input}
          min={1}
          step={1}
          value={value.max_quantity ?? ''}
          onChange={(e) => onChange({ ...value, max_quantity: e.target.value === '' ? null : Math.trunc(Number(e.target.value)) })}
        />
      </label>
      {number('ops_per_hour', 'Operaciones por hora')}
      {number('ops_per_day', 'Operaciones por día')}
      {number('searches_per_day', 'Búsquedas por día')}
    </>
  );
}

function SecretDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useFocusTrap(boxRef);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
      inputRef.current?.select();
    }
  }

  return (
    <div className={styles.overlay}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label="Secreto de la credencial" className={styles.dialog}>
        <h2 className={styles.dialogTitle}>Secreto de la credencial</h2>
        <p className={styles.warning}>
          Cópialo ahora y guárdalo en el sistema que lo va a usar. No se vuelve a mostrar: no lo tenemos. Si se pierde, se
          renueva.
        </p>
        <label className={styles.field}>
          Secreto
          <input ref={inputRef} className={`${styles.input} ${styles.secret}`} readOnly value={secret} />
        </label>
        {copyFailed && (
          <p className={styles.alert} role="alert">
            No se pudo copiar. Selecciona el secreto y cópialo a mano.
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => void copy()}>
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button type="button" className={styles.button} onClick={onClose}>
            Ya lo he guardado
          </button>
        </div>
      </div>
    </div>
  );
}

function NoticeList({ notices }: { notices: Notice[] }) {
  if (notices.length === 0) {
    return <p className={styles.empty}>En los últimos 30 días no se ha autorizado nada nuevo.</p>;
  }
  return (
    <ul className={styles.list}>
      {notices.map((n, i) => (
        <li key={`${n.occurredAt}-${i}`} className={styles.row}>
          <span className={styles.rowMain}>
            <span className={styles.noticeText}>{noticeText(n)}</span>
            <span className={styles.meta}>{dateTimeFormat.format(new Date(n.occurredAt))}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Integrations({ profile }: { profile: MemberProfile }) {
  const admin = profile.role === 'ADMIN';
  const [overview, setOverview] = useState<Overview | null>(null);
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [password, setPassword] = useState('');
  const [mandate, setMandateDraft] = useState<Mandate>(DEFAULT_MANDATE);
  const [askPassword, setAskPassword] = useState(false);
  const [scopes, setScopes] = useState<Scopes>({ circles: [], companies: [] });

  const load = useCallback(async () => {
    try {
      if (admin) {
        const [o, n, s] = await Promise.all([fetchOverview(), fetchNotices(), fetchScopeOptions(profile.orgId)]);
        setOverview(o);
        setNotices(n);
        setScopes(s);
      } else {
        setNotices(await fetchNotices());
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [admin, profile.orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = useCallback(() => {
    setOpen(null);
    setPassword('');
    setAskPassword(false);
  }, []);

  function show(next: Open) {
    setName('');
    setUrl('');
    setPassword('');
    setAskPassword(false);
    setMandateDraft(next.kind === 'mandate' ? next.credential.mandate : DEFAULT_MANDATE);
    setOpen(next);
  }

  function done() {
    close();
    void load();
  }

  function reveal(secret: string) {
    setPassword('');
    setOpen({ kind: 'secret', secret });
    void load();
  }

  async function saveMandate(credential: Credential) {
    try {
      await setMandate(credential.id, mandate, askPassword ? { email: profile.email, password } : undefined);
    } catch (e) {
      if (!askPassword && needsPassword(e)) setAskPassword(true);
      throw e;
    }
    done();
  }

  return (
    <div className={styles.screen}>
      <p className={styles.eyebrow}>Configuración</p>
      <h1 className={styles.title}>Integraciones</h1>
      <p className={styles.subtitle}>
        {admin
          ? 'Conecta el sistema de tu empresa con Bearingworld.io. Cada credencial hace solo lo que le permitas aquí, y nunca ve precios ni mensajes: van cifrados de extremo a extremo.'
          : 'Aquí ves qué sistemas se han autorizado a actuar en nombre de tu empresa. Los gestiona un administrador.'}
      </p>

      {error !== null && (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      )}

      {admin && overview !== null && (
        <>
          <section className={styles.card} aria-labelledby="integraciones-credenciales">
            <div className={styles.cardHead}>
              <h2 id="integraciones-credenciales" className={styles.cardTitle}>
                Credenciales de la API
              </h2>
              <button type="button" className={styles.button} onClick={() => show({ kind: 'create' })}>
                Nueva credencial
              </button>
            </div>
            {overview.credentials.length === 0 ? (
              <p className={styles.empty}>Ningún sistema tiene acceso a tu empresa por la API.</p>
            ) : (
              <ul className={styles.list}>
                {overview.credentials.map((c) => (
                  <li key={c.id} className={styles.row} data-testid="credential-row">
                    <span className={styles.rowMain}>
                      <span className={styles.name}>{c.name}</span>
                      <span className={styles.meta}>{summary(c.mandate)}</span>
                      {c.expiresAt !== null && (
                        <span className={styles.meta}>
                          {new Date(c.expiresAt) <= new Date() ? 'Caducó el' : 'Vale hasta el'}{' '}
                          {dateFormat.format(new Date(c.expiresAt))}
                        </span>
                      )}
                    </span>
                    <span className={styles.rowActions}>
                      <button type="button" className={styles.secondary} onClick={() => show({ kind: 'mandate', credential: c })}>
                        Permisos
                      </button>
                      <button type="button" className={styles.secondary} onClick={() => show({ kind: 'rotate', credential: c })}>
                        Renovar secreto
                      </button>
                      <button type="button" className={styles.secondary} onClick={() => show({ kind: 'revoke', credential: c })}>
                        Retirar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.card} aria-labelledby="integraciones-avisos">
            <div className={styles.cardHead}>
              <h2 id="integraciones-avisos" className={styles.cardTitle}>
                Avisos a tu sistema
              </h2>
              <button type="button" className={styles.button} onClick={() => show({ kind: 'webhook' })}>
                Nueva dirección
              </button>
            </div>
            {overview.webhooks.length === 0 ? (
              <p className={styles.empty}>
                No se envían avisos. Con una dirección aquí, tu sistema se entera cuando llega una consulta, una oferta o cambia
                un pedido.
              </p>
            ) : (
              <ul className={styles.list}>
                {overview.webhooks.map((w) => (
                  <li key={w.id} className={styles.row} data-testid="webhook-row">
                    <span className={styles.rowMain}>
                      <span className={styles.name}>{w.url}</span>
                      <span className={styles.meta}>
                        {w.lastDeliveredAt
                          ? `Último aviso entregado: ${dateTimeFormat.format(new Date(w.lastDeliveredAt))}`
                          : 'Todavía no se ha entregado ninguno'}
                        {w.pending > 0 ? ` · ${w.pending} en espera` : ''}
                        {w.failed > 0 ? ` · ${w.failed} sin entregar tras ocho intentos` : ''}
                      </span>
                    </span>
                    <span className={styles.rowActions}>
                      <button type="button" className={styles.secondary} onClick={() => show({ kind: 'revokeWebhook', webhook: w })}>
                        Retirar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.card} aria-labelledby="integraciones-actividad">
            <div className={styles.cardHead}>
              <h2 id="integraciones-actividad" className={styles.cardTitle}>
                Registro de actividad
              </h2>
              <button type="button" className={styles.secondary} onClick={() => void load()}>
                Actualizar
              </button>
            </div>
            {overview.activity.length === 0 ? (
              <p className={styles.empty}>Todavía no hay actividad.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Cuándo</th>
                      <th scope="col">Quién</th>
                      <th scope="col">Qué</th>
                      <th scope="col">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.activity.map((a) => (
                      <tr key={a.id}>
                        <td>{dateTimeFormat.format(new Date(a.occurredAt))}</td>
                        <td>{a.member ?? a.credential ?? '—'}</td>
                        <td>
                          {activityLabel(a.action)}
                          {a.member && a.credential ? ` «${a.credential}»` : ''}
                        </td>
                        <td>{resultLabel(a.code)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {notices !== null && (
        <section className={styles.card} aria-labelledby="integraciones-autorizado">
          <div className={styles.cardHead}>
            <h2 id="integraciones-autorizado" className={styles.cardTitle}>
              Autorizado en los últimos 30 días
            </h2>
          </div>
          <NoticeList notices={notices} />
        </section>
      )}

      {notices === null && error === null && <p className={styles.status}>Cargando…</p>}

      {open?.kind === 'create' && (
        <FormDialog
          title="Nueva credencial"
          confirm="Crear credencial"
          onClose={close}
          onSubmit={async () => reveal(await createCredential(profile.email, password, name.trim(), mandate))}
        >
          <label className={styles.field}>
            Nombre
            <input
              className={styles.input}
              placeholder="Por ejemplo: ERP del almacén"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <MandateFields value={mandate} scopes={scopes} onChange={setMandateDraft} />
          <p className={styles.text}>Toda tu empresa verá que has autorizado este sistema.</p>
          <PasswordField value={password} onChange={setPassword} />
        </FormDialog>
      )}

      {open?.kind === 'mandate' && (
        <FormDialog
          title={`Permisos de «${open.credential.name}»`}
          confirm="Guardar"
          onClose={close}
          onSubmit={() => saveMandate(open.credential)}
        >
          <MandateFields value={mandate} scopes={scopes} onChange={setMandateDraft} />
          {askPassword && <PasswordField value={password} onChange={setPassword} />}
        </FormDialog>
      )}

      {open?.kind === 'rotate' && (
        <FormDialog
          title={`Renovar el secreto de «${open.credential.name}»`}
          confirm="Renovar"
          onClose={close}
          onSubmit={async () => reveal(await rotateCredential(profile.email, password, open.credential.id))}
        >
          <p className={styles.text}>
            El secreto actual deja de valer en el acto: el sistema que lo usa se quedará sin acceso hasta que le pongas el nuevo.
          </p>
          <PasswordField value={password} onChange={setPassword} />
        </FormDialog>
      )}

      {open?.kind === 'revoke' && (
        <FormDialog
          title={`Retirar «${open.credential.name}»`}
          confirm="Retirar credencial"
          danger
          onClose={close}
          onSubmit={async () => {
            await revokeCredential(open.credential.id);
            done();
          }}
        >
          <p className={styles.text}>
            Deja de poder hacer nada en nombre de tu empresa desde este momento. Lo que ya hizo se conserva. No se puede deshacer:
            para volver a conectarlo se crea otra credencial.
          </p>
        </FormDialog>
      )}

      {open?.kind === 'webhook' && (
        <FormDialog
          title="Nueva dirección para avisos"
          confirm="Dar de alta"
          onClose={close}
          onSubmit={async () => {
            await createWebhook(profile.email, password, url.trim());
            done();
          }}
        >
          <p className={styles.text}>
            Enviaremos ahí qué ha cambiado y el identificador de lo que cambió, firmado. Nunca precios ni mensajes.
          </p>
          <label className={styles.field}>
            Dirección https
            <input
              type="url"
              className={styles.input}
              placeholder="https://erp.tuempresa.com/bearingworld"
              maxLength={500}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </label>
          <PasswordField value={password} onChange={setPassword} />
        </FormDialog>
      )}

      {open?.kind === 'revokeWebhook' && (
        <FormDialog
          title="Retirar la dirección de avisos"
          confirm="Retirar"
          danger
          onClose={close}
          onSubmit={async () => {
            await revokeWebhook(open.webhook.id);
            done();
          }}
        >
          <p className={styles.text}>Se deja de enviar nada a {open.webhook.url}, incluido lo que estaba en espera.</p>
        </FormDialog>
      )}

      {open?.kind === 'secret' && <SecretDialog secret={open.secret} onClose={close} />}
    </div>
  );
}
