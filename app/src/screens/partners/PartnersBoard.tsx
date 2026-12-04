import type { CircleCard, KeyDelivery, OpenVote, PartnerRow, PartnersView } from '../../lib/partners';
import styles from './PartnersBoard.module.css';

export interface PartnersBoardProps {
  view: PartnersView;
  /** El nombre de mi empresa, para el texto de la formación pendiente. */
  myOrgName: string;
  /** Mientras una acción está en curso, los botones de acción se deshabilitan. */
  busy: boolean;
  onCreate: () => void;
  onInvite: () => void;
  onAcceptFormation: (circleId: string) => void;
  onDeclineFormation: (circleId: string) => void;
  onDeliverKey: (delivery: KeyDelivery) => void;
  onVote: (vote: OpenVote, yes: boolean) => void;
  onPropose: (circle: CircleCard) => void;
  onLeave: (circle: CircleCard) => void;
  onExpel: (circle: CircleCard, member: PartnerRow) => void;
}

/**
 * MARCADOR. SOC-01 · el cuerpo de la pantalla Socios (`add-trade-circles` 4.1). Lo sustituye entero la
 * corrida del arnés (`harness/tasks/SOC-01.json`).
 */
export function PartnersBoard(_props: PartnersBoardProps) {
  return <div className={styles.root} />;
}
