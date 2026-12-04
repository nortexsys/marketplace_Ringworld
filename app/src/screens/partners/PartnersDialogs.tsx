import type { CircleCard, KeyDelivery, PartnerRow, PartnersView } from '../../lib/partners';
import styles from './PartnersDialogs.module.css';

/** Qué diálogo está abierto. `null` en `dialog` es ninguno. */
export type PartnersDialog =
  | { kind: 'create' }
  | { kind: 'invite' }
  | { kind: 'propose'; circle: CircleCard }
  | { kind: 'expel'; circle: CircleCard; member: PartnerRow }
  | { kind: 'leave'; circle: CircleCard }
  | { kind: 'deliver'; delivery: KeyDelivery };

export interface PartnersDialogsProps {
  dialog: PartnersDialog | null;
  view: PartnersView;
  busy: boolean;
  /** El error de la última acción, tal cual lo dio la base; `null` si no hay. */
  error: string | null;
  /** Tras enviar una invitación, el enlace de alta que devolvió la base. */
  invitationLink: string | null;
  onClose: () => void;
  onCreate: (name: string, orgIds: string[]) => void;
  onInvite: (circleId: string, companyName: string, email: string) => void;
  onPropose: (circleId: string, orgId: string) => void;
  onExpel: (circleId: string, orgId: string) => void;
  onLeave: (circleId: string) => void;
  onDeliver: (circleId: string, orgId: string) => void;
}

/**
 * MARCADOR. SOC-01 · los seis diálogos de Socios (`add-trade-circles` 4.1). Lo sustituye entero la corrida
 * del arnés (`harness/tasks/SOC-01.json`).
 */
export function PartnersDialogs(_props: PartnersDialogsProps) {
  return <div className={styles.root} />;
}
