/**
 * Los diálogos de «Integraciones», en un solo sitio: los usa la pantalla y el aviso de caducidad del cascarón
 * (AVISO-CAD). «Renovar secreto» es el mismo diálogo en los dos sitios y la lógica del secreto no se repite: vive en
 * `rotateCredential` (`lib/integrations.ts`).
 *
 * Todos atrapan el foco, se cierran con Esc y devuelven el foco a quien los abrió.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { errorMessage } from '../../lib/session';
import { rotateCredential } from '../../lib/integrations';
import { renewAgent, revokeAgent, shortDate } from '../../lib/ai-agents';
import styles from './Integrations.module.css';

const FOCUSABLE = 'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

/**
 * Un diálogo modal no deja salir al foco: Tab y Mayús+Tab dan la vuelta dentro, y al cerrarlo el foco vuelve a quien
 * lo abrió. Va declarado antes que el foco inicial para guardar el elemento que lo tenía.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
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

interface DialogProps {
  title: string;
  confirm: string;
  danger?: boolean;
  disabled?: boolean;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

export function FormDialog({ title, confirm, danger, disabled, onSubmit, onClose, children }: DialogProps) {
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

export function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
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

/** El campo de contraseña de las maquetas de 4B.3: con asterisco, ejemplo en `placeholder` y la pista debajo. */
export function RecentPasswordField({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  const id = useId();
  return (
    <div className={styles.fieldBox}>
      <label htmlFor={id} className={styles.fieldLabel}>
        Tu contraseña <span className={styles.req} aria-hidden="true">*</span>
      </label>
      <input
        id={id}
        type="password"
        className={styles.input}
        autoComplete="current-password"
        placeholder="La de tu cuenta de Bearingworld.io"
        aria-describedby={`${id}-pista`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
      <span id={`${id}-pista`} className={styles.hint}>
        {hint}
      </span>
    </div>
  );
}

export function SecretDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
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

/**
 * «Renovar secreto» de una credencial de ERP: secreto nuevo y un año más (`integration_rotate_credential`, 0115). El
 * mismo desde «Integraciones» y desde el aviso de caducidad; el secreto lo enseña quien lo abrió, con `SecretDialog`.
 */
export function RotateCredentialDialog({
  email,
  credential,
  onClose,
  onSecret,
}: {
  email: string;
  credential: { id: string; name: string };
  onClose: () => void;
  onSecret: (secret: string) => void;
}) {
  const [password, setPassword] = useState('');
  return (
    <FormDialog
      title={`Renovar el secreto de «${credential.name}»`}
      confirm="Renovar"
      onClose={onClose}
      onSubmit={async () => onSecret(await rotateCredential(email, password, credential.id))}
    >
      <p className={styles.text}>
        El secreto actual deja de valer en el acto: el sistema que lo usa se quedará sin acceso hasta que le pongas el nuevo.
      </p>
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
}

/** Lo que los dos diálogos de una IA necesitan saber de ella. */
export interface AgentRef {
  id: string;
  name: string;
  /** La persona por la que actúa. */
  person: string;
}

const NINETY_DAYS = 90 * 86_400_000;

/** Renovar una IA 90 días (INTEG-IA y AVISO-CAD, «Diálogo: renovar»): pide la contraseña. */
export function RenewAgentDialog({
  email,
  agent,
  onClose,
  onDone,
}: {
  email: string;
  agent: AgentRef;
  onClose: () => void;
  onDone: () => void;
}) {
  const [password, setPassword] = useState('');
  // La base pone «ahora + 90 días» al renovar; aquí se anuncia la misma fecha.
  const [until] = useState(() => shortDate(new Date(Date.now() + NINETY_DAYS)));
  return (
    <FormDialog
      title={`Renovar «${agent.name}» otros 90 días`}
      confirm="Renovar"
      onClose={onClose}
      onSubmit={async () => {
        await renewAgent(email, password, agent.id);
        onDone();
      }}
    >
      <p className={styles.text}>
        Seguirá actuando por {agent.person} con los mismos permisos, hasta el {until}. No hace falta volver a conectarla desde
        la IA.
      </p>
      <RecentPasswordField
        value={password}
        onChange={setPassword}
        hint="Ampliar un acceso pide tu contraseña. Vale durante 10 minutos."
      />
    </FormDialog>
  );
}

/** Desconectar una IA (INTEG-IA, «Diálogo: desconectar»): sin contraseña, y no se puede reactivar. */
export function RevokeAgentDialog({ agent, onClose, onDone }: { agent: AgentRef; onClose: () => void; onDone: () => void }) {
  return (
    <FormDialog
      title={`¿Desconectar «${agent.name}»?`}
      confirm="Desconectar"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await revokeAgent(agent.id);
        onDone();
      }}
    >
      <p className={styles.text}>
        La IA que actúa por {agent.person} deja de funcionar ahora mismo y no se puede reactivar: habría que conectarla otra
        vez desde la IA.
      </p>
      <p className={styles.text}>
        Lo que envió se queda donde está (las consultas siguen en sus hilos, firmadas como de esa IA).
      </p>
    </FormDialog>
  );
}
