/**
 * INTEG-IA · la tarjeta «IA conectadas» de «Integraciones» (4B.3, `add-remote-mcp` tarea 5.2; maqueta
 * `openspec/v1/diseno/INTEG-IA · IA conectadas v1.0.html`, aprobada por el PO el 19-dic-2026).
 *
 * El administrador ve todas las IA de la empresa, también las caducadas y las de personas que ya no están (lápidas,
 * 0117); cada persona ve y gestiona las suyas («Mis IA conectadas»). Quién ve qué lo decide `integration_agents()`:
 * aquí se pinta lo que llega, sin esconder nada. Desconectar no pide contraseña; renovar sí.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  MCP_CONNECTOR_URL,
  agentStatus,
  daysLeft,
  fetchAgents,
  shortDate,
  type Agent,
} from '../../lib/ai-agents';
import { announceIntegrationsChanged, onIntegrationsChanged } from '../../lib/integrations';
import { errorMessage, type MemberProfile } from '../../lib/session';
import { RenewAgentDialog, RevokeAgentDialog, type AgentRef } from './IntegrationDialogs';
import styles from './Integrations.module.css';

/** Los textos de la maqueta, revisables de un vistazo (design-system §6.3). */
const TEXTS = {
  titleAdmin: 'IA conectadas',
  titleOwn: 'Mis IA conectadas',
  help: 'Asistentes de IA (Claude y otros) que actúan por una persona de tu empresa. Solo buscan, leen el estado de lo que esa persona ve y envían consultas sin comentario. Nunca aceptan, compran ni ven precios.',
  howTo:
    'Para conectar una IA, añade esta dirección como conector (por ejemplo, en Claude: Ajustes › Conectores › Añadir conector personalizado). La IA te traerá aquí para que lo apruebes.',
  emptyAdmin: 'Ninguna IA actúa por nadie de tu empresa. Con la dirección de arriba, cualquier persona puede conectar la suya.',
  emptyOwn: 'Ninguna IA actúa por ti. Con la dirección de arriba puedes conectar la tuya.',
  unverified: 'Nombre de la IA · sin verificar',
  goneActor: 'Actuaba por una persona que ya no está en Bearingworld.io',
} as const;

function days(n: number): string {
  return n === 1 ? '1 día' : `${n} días`;
}

function CopyIcon() {
  return (
    <svg className={styles.icon} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8v-2a2 2 0 0 0 -2 -2h-8a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

function AgentRow({ agent, now, onRenew, onRevoke }: { agent: Agent; now: Date; onRenew: () => void; onRevoke: () => void }) {
  const status = agentStatus(agent, now);
  const actor = agent.mine ? 'ti' : (agent.person?.name ?? '');
  const approved = agent.approvedAt ? shortDate(agent.approvedAt) : null;
  const left = daysLeft(agent.expiresAt, now);

  let first: string;
  let second: string;
  let badge: { text: string; tone: 'ok' | 'warn' | 'off' };
  switch (status) {
    case 'person_deleted':
      first = TEXTS.goneActor;
      second = `Conectada el ${approved ?? '—'}${agent.revokedAt ? ` · desconectada el ${shortDate(agent.revokedAt)}` : ''}`;
      badge = { text: 'Persona eliminada', tone: 'off' };
      break;
    case 'revoked':
      first = `Actuaba por ${actor}`;
      second = `Conectada el ${approved ?? '—'}${agent.revokedAt ? ` · desconectada el ${shortDate(agent.revokedAt)}` : ''}`;
      badge = { text: 'Desconectada', tone: 'off' };
      break;
    case 'expired':
      first = `Actuaba por ${actor}${approved ? ` · conectada el ${approved}` : ''}`;
      second = `Caducó el ${shortDate(agent.expiresAt)}`;
      badge = { text: 'Caducada', tone: 'off' };
      break;
    default:
      first = `Actúa por ${actor}${approved ? ` · conectada el ${approved}` : ''}`;
      second = `Vale hasta el ${shortDate(agent.expiresAt)} · ${left === 1 ? 'queda' : 'quedan'} ${days(left)}`;
      badge = status === 'expiring' ? { text: `Caduca en ${days(left)}`, tone: 'warn' } : { text: 'Activa', tone: 'ok' };
  }
  const usable = status === 'active' || status === 'expiring';

  return (
    <li className={styles.row} data-testid="agent-row">
      <span className={styles.rowMain}>
        <span className={styles.agentName}>
          {/* El nombre lo escribe la propia IA: texto, nunca HTML, y siempre con su etiqueta. */}
          <span>{agent.name}</span>
          <span className={styles.tag}>{TEXTS.unverified}</span>
        </span>
        <span className={styles.meta}>{first}</span>
        <span className={styles.meta}>{second}</span>
      </span>
      <span className={styles.rowActions}>
        <span className={`${styles.badge} ${styles[`badge_${badge.tone}`]}`}>{badge.text}</span>
        {usable && (
          <>
            <button type="button" className={styles.secondary} onClick={onRenew}>
              Renovar 90 días
            </button>
            <button type="button" className={styles.secondary} onClick={onRevoke}>
              Desconectar
            </button>
          </>
        )}
      </span>
    </li>
  );
}

type Open = { kind: 'renew' | 'revoke'; agent: AgentRef };

export function ConnectedAgents({ profile, now }: { profile: MemberProfile; now?: Date }) {
  const admin = profile.role === 'ADMIN';
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');

  const load = useCallback(async () => {
    try {
      setAgents(await fetchAgents());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
    return onIntegrationsChanged(() => void load());
  }, [load]);

  const close = useCallback(() => setOpen(null), []);

  function done() {
    setOpen(null);
    announceIntegrationsChanged();
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(MCP_CONNECTOR_URL);
      setCopy('done');
    } catch {
      setCopy('failed');
    }
  }

  const ref = (a: Agent): AgentRef => ({ id: a.id, name: a.name, person: a.person?.name ?? '' });
  const today = now ?? new Date();

  return (
    <section className={styles.card} aria-labelledby="integraciones-ia">
      <div className={styles.cardHead}>
        <h2 id="integraciones-ia" className={styles.cardTitle}>
          {admin ? TEXTS.titleAdmin : TEXTS.titleOwn}
        </h2>
      </div>
      <p className={styles.help}>{TEXTS.help}</p>
      <p className={styles.help}>{TEXTS.howTo}</p>
      <div className={styles.urlBox}>
        <code className={styles.urlCode}>{MCP_CONNECTOR_URL}</code>
        <button type="button" className={styles.secondary} onClick={() => void copyUrl()}>
          <CopyIcon /> {copy === 'done' ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      {copy === 'failed' && (
        <p className={styles.alert} role="alert">
          No se pudo copiar. Selecciona la dirección y cópiala a mano.
        </p>
      )}

      {error !== null && (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      )}
      {agents === null && error === null && <p className={styles.status}>Cargando…</p>}
      {agents !== null &&
        (agents.length === 0 ? (
          <p className={`${styles.empty} ${styles.afterUrl}`}>{admin ? TEXTS.emptyAdmin : TEXTS.emptyOwn}</p>
        ) : (
          <ul className={`${styles.list} ${styles.agentList}`}>
            {agents.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                now={today}
                onRenew={() => setOpen({ kind: 'renew', agent: ref(a) })}
                onRevoke={() => setOpen({ kind: 'revoke', agent: ref(a) })}
              />
            ))}
          </ul>
        ))}

      {open?.kind === 'renew' && <RenewAgentDialog email={profile.email} agent={open.agent} onClose={close} onDone={done} />}
      {open?.kind === 'revoke' && <RevokeAgentDialog agent={open.agent} onClose={close} onDone={done} />}
    </section>
  );
}
