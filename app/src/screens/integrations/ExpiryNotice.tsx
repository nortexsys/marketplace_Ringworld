/**
 * AVISO-CAD · aviso de caducidad en el cascarón (4B.3, `add-remote-mcp` §2.1, tarea 5.2; maqueta
 * `openspec/v1/diseno/AVISO-CAD · Caducidad v1.0.html`, aprobada por el PO el 19-dic-2026).
 *
 * Una banda por encima del contenido, en cualquier pantalla: lo que caduca en 7 días o menos, según
 * `integration_expiring_principals()` (0116), que decide a quién se le enseña (los administradores y, si es un agente,
 * su persona). A 7 días es `role="status"`, ámbar, con «Renovar» y «Más tarde» (oculta hasta el día siguiente). A un
 * día o menos es `role="alert"`, rojo y sin «Más tarde». Con más de uno, un solo aviso con la lista, por fecha.
 *
 * Se lee al abrir la web, cada 15 minutos mientras está abierta y al volver a la pestaña si han pasado 5; y en cuanto
 * algo de integraciones cambia (renovar aquí o en «Integraciones»).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clockTime,
  fetchAgents,
  fetchExpiring,
  postponeToday,
  postponedToday,
  shortDate,
  todayOrTomorrow,
  type ExpiringItem,
} from '../../lib/ai-agents';
import { announceIntegrationsChanged, onIntegrationsChanged } from '../../lib/integrations';
import type { MemberProfile } from '../../lib/session';
import { RenewAgentDialog, RotateCredentialDialog, SecretDialog } from './IntegrationDialogs';
import styles from './ExpiryNotice.module.css';

const EVERY = 15 * 60_000;
const ON_RETURN = 5 * 60_000;

type Item = ExpiringItem & { mine: boolean };

type Open =
  | { kind: 'renew'; item: Item }
  | { kind: 'rotate'; item: Item }
  | { kind: 'secret'; secret: string };

function ClockIcon() {
  return (
    <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 9v4" />
      <path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z" />
      <path d="M12 16h.01" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg className={styles.ti} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.785 6l8.215 8.215l-2.054 2.054a5.81 5.81 0 1 1 -8.215 -8.215l2.054 -2.054z" />
      <path d="M4 20l3.5 -3.5" />
      <path d="M15 4l-3.5 3.5" />
      <path d="M20 9l-3.5 3.5" />
    </svg>
  );
}

const days = (n: number) => (n === 1 ? '1 día' : `${n} días`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «mañana a las 18:40» / «hoy a las 18:40». */
function when(item: Item, now: Date): string {
  return `${todayOrTomorrow(item.expiresAt, now)} a las ${clockTime(item.expiresAt)}`;
}

function actor(item: Item): string {
  return item.mine ? 'ti' : (item.person ?? '');
}

function SingleText({ item, now }: { item: Item; now: Date }) {
  const credential = item.kind === 'CREDENCIAL';
  const credentialSub =
    'Al renovarla se crea un secreto nuevo y el anterior deja de valer: el sistema de tu ERP tendrá que usar el nuevo.';
  if (item.urgent) {
    return (
      <div>
        <strong>
          {credential ? `La credencial «${item.name}»` : `La IA «${item.name}»`} caduca {when(item, now)}.
        </strong>{' '}
        <span className={styles.sub}>
          {credential ? credentialSub : `Actúa por ${actor(item)}. A esa hora deja de funcionar.`}
        </span>
      </div>
    );
  }
  return (
    <div>
      <strong>
        {credential ? `La credencial «${item.name}»` : `La conexión de la IA «${item.name}»`} caduca en {days(item.daysLeft)}
      </strong>{' '}
      (el {shortDate(item.expiresAt)}).{' '}
      <span className={styles.sub}>
        {credential
          ? credentialSub
          : `Actúa por ${actor(item)}. Si caduca, la IA deja de funcionar hasta que la conectes de nuevo.`}
      </span>
    </div>
  );
}

export function ExpiryNotice({ profile, now: fixedNow }: { profile: MemberProfile; now?: Date }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [, setLaterTick] = useState(0);
  const lastRead = useRef(0);
  const admin = profile.role === 'ADMIN';

  const load = useCallback(async () => {
    lastRead.current = Date.now();
    try {
      const expiring = await fetchExpiring();
      // «tú» en vez del nombre: a quien no es administrador solo le llegan sus agentes; al administrador se le
      // pregunta cuáles son suyos (`integration_agents().mine`), y si no se puede saber, sale el nombre.
      let mine = new Set<string>();
      if (expiring.some((i) => i.kind === 'AGENTE')) {
        if (!admin) mine = new Set(expiring.map((i) => i.id));
        else mine = await fetchAgents().then((a) => new Set(a.filter((x) => x.mine).map((x) => x.id)), () => new Set<string>());
      }
      setItems(expiring.map((i) => ({ ...i, mine: i.kind === 'AGENTE' && mine.has(i.id) })));
    } catch {
      // Sin aviso antes que un error en todas las pantallas: «Integraciones» enseña el detalle y su error.
      setItems([]);
    }
  }, [admin]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), EVERY);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRead.current >= ON_RETURN) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    const off = onIntegrationsChanged(() => void load());
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      off();
    };
  }, [load]);

  const close = useCallback(() => setOpen(null), []);
  const now = fixedNow ?? new Date();
  const visible = items.filter((i) => i.urgent || !postponedToday(i.id, now));

  function renewButton(item: Item, primary: boolean, describedBy?: string) {
    const credential = item.kind === 'CREDENCIAL';
    return (
      <button
        type="button"
        className={primary ? styles.primary : styles.secondary}
        aria-describedby={describedBy}
        onClick={() => setOpen({ kind: credential ? 'rotate' : 'renew', item })}
      >
        {credential ? 'Renovar secreto' : 'Renovar'}
      </button>
    );
  }

  function later() {
    postponeToday(
      visible.map((i) => i.id),
      now,
    );
    setLaterTick((t) => t + 1);
  }

  const dialogs = (
    <>
      {open?.kind === 'renew' && (
        <RenewAgentDialog
          email={profile.email}
          agent={{ id: open.item.id, name: open.item.name, person: open.item.person ?? '' }}
          onClose={close}
          onDone={() => {
            setOpen(null);
            announceIntegrationsChanged();
          }}
        />
      )}
      {open?.kind === 'rotate' && (
        <RotateCredentialDialog
          email={profile.email}
          credential={{ id: open.item.id, name: open.item.name }}
          onClose={close}
          onSecret={(secret) => {
            setOpen({ kind: 'secret', secret });
            announceIntegrationsChanged();
          }}
        />
      )}
      {open?.kind === 'secret' && <SecretDialog secret={open.secret} onClose={close} />}
    </>
  );

  if (visible.length === 0) return dialogs;

  const urgent = visible.some((i) => i.urgent);
  const first = visible[0]!;
  const Icon = urgent ? AlertIcon : visible.length === 1 && first.kind === 'CREDENCIAL' ? KeyIcon : ClockIcon;

  return (
    <>
      <div
        className={`${styles.notice} ${urgent ? styles.urg : ''}`}
        role={urgent ? 'alert' : 'status'}
        data-testid="aviso-caducidad"
      >
        <Icon />
        {visible.length === 1 ? (
          <SingleText item={first} now={now} />
        ) : (
          <div className={styles.body}>
            <strong>{visible.length} accesos caducan pronto.</strong> El primero,{' '}
            {first.urgent ? todayOrTomorrow(first.expiresAt, now) : `en ${days(first.daysLeft)}`}.
            <ul className={styles.sublist}>
              {visible.map((i) => {
                const label = `aviso-${i.id}`;
                return (
                  <li key={i.id}>
                    <span id={label} className={styles.what}>
                      <span className={`${styles.badge} ${i.urgent ? styles.badgeUrg : styles.badgeWarn}`}>
                        {i.urgent ? `${capital(todayOrTomorrow(i.expiresAt, now))} ${clockTime(i.expiresAt)}` : days(i.daysLeft)}
                      </span>
                      <span>
                        {i.kind === 'CREDENCIAL' ? `Credencial «${i.name}»` : `IA «${i.name}» · ${i.mine ? 'tú' : (i.person ?? '')}`}
                      </span>
                    </span>
                    <span className={styles.acts}>{renewButton(i, i.urgent, label)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {(visible.length === 1 || !urgent) && (
          <span className={styles.acts}>
            {visible.length === 1 && renewButton(first, true)}
            {!urgent && (
              <button type="button" className={styles.secondary} onClick={later}>
                Más tarde
              </button>
            )}
          </span>
        )}
      </div>
      {dialogs}
    </>
  );
}
