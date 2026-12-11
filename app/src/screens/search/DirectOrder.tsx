import type { MemberPriceCell as Cell } from '../../lib/member-prices';

/**
 * SRCH-01-C · «Precio de socio» y «Pedir» (`add-purchase-orders` 4.3). ESQUEMA: lo sustituye entero el Coder del
 * arnés (`harness/tasks/SRCH-PEDIR.json`), conservando estos exports y sus props tal cual. El montaje es
 * `ResultsTable.tsx` (la columna) y `PartSearch.tsx` (carga, diálogo y envío), a mano.
 */

export interface MemberPriceCellProps {
  /** Los círculos que comparto con la empresa de la línea, con su estado de precio; `undefined` o vacío: ninguno. */
  cells: Cell[] | undefined;
}

export function MemberPriceCell(props: MemberPriceCellProps) {
  void props;
  return <span data-testid="member-price-skeleton" />;
}

export interface OrderButtonProps {
  cells: Cell[] | undefined;
  /** Abre el diálogo «Pedir» de esta línea. */
  onOrder: () => void;
}

/** «Pedir», en Acciones junto a «Consultar»: solo si algún círculo tiene precio vigente. */
export function OrderButton(props: OrderButtonProps) {
  void props;
  return null;
}

export interface DirectOrderDraft {
  circleId: string;
  quantity: number;
  customerOrderNumber: string | null;
  notes: string | null;
}

export interface DirectOrderModalProps {
  partNumber: string;
  brand: string;
  orgName: string;
  /** Stock declarado de la línea, o `null` si no lo hay. */
  stock: number | null;
  /** Solo los círculos con precio vigente (`orderableCells`), en su orden. */
  cells: Cell[];
  busy: boolean;
  error: string | null;
  onSubmit: (draft: DirectOrderDraft) => void;
  onCancel: () => void;
}

export function DirectOrderModal(props: DirectOrderModalProps) {
  void props;
  return <div data-testid="direct-order-skeleton" />;
}
