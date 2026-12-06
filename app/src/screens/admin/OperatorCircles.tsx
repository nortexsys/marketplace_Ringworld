import type { OrgCirclesView, OrgKind, RequestCircleView } from '../../lib/operator-circles';

/**
 * ADMIN-01 y ADMIN-02 · las piezas de los círculos en el panel del operador: MARCADOR del montaje
 * (`add-trade-circles` 4.4). Lo sustituye entero la corrida del arnés (`harness/tasks/OPER-CIRCULOS.json`), que
 * conserva `RequestCircleSectionProps`, `MarketAccessSectionProps` y `CircleBillingSectionProps` tal cual.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export interface RequestCircleSectionProps {
  /** `null` mientras se carga: no se pinta nada. */
  view: RequestCircleView | null;
  busy: boolean;
  onChangeKind: (kind: OrgKind) => void;
}

export interface MarketAccessSectionProps {
  view: OrgCirclesView;
  busy: boolean;
  /** Mensaje de la base, ya escrito. */
  error: string | null;
  /** Lo hecho, ya escrito («Permiso de mercado concedido.»). */
  done: string | null;
  onSetAccess: (access: boolean, note: string) => void;
}

export interface CircleBillingSectionProps {
  view: OrgCirclesView;
  busy: boolean;
  error: string | null;
  done: string | null;
  /** `YYYY-MM-DD` de hoy: el valor inicial de la fecha del pago. */
  today: string;
  onConfirm: (circleId: string, date: string, note: string) => void;
}

export function RequestCircleSection(props: RequestCircleSectionProps) {
  if (!props.view) return null;
  return <section data-testid="request-circle" />;
}

export function MarketAccessSection(props: MarketAccessSectionProps) {
  return <section data-testid="market-access">{props.view.marketLabel}</section>;
}

export function CircleBillingSection(props: CircleBillingSectionProps) {
  return <section data-testid="circle-billing">{props.view.circles.length}</section>;
}
