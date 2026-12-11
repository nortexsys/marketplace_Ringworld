import type { PanelOrdersData } from '../../lib/panel-orders';

/**
 * PANEL-01-C · Bloque «Pedidos» del Panel (`add-purchase-orders` 4.4). ESQUEMA: lo sustituye entero el Coder del
 * arnés (`harness/tasks/PANEL-PEDIDOS.json`), conservando estos exports y sus props tal cual. El montaje es
 * `PanelOrdersBlock.tsx`, a mano.
 */
export interface PanelOrdersProps {
  /** `null` mientras carga. */
  data: PanelOrdersData | null;
  error: string | null;
  onOpen: () => void;
}

export function PanelOrders(props: PanelOrdersProps) {
  void props;
  return <div data-testid="panel-orders-skeleton" />;
}
