import type { Order } from '../../lib/orders';

/**
 * PED-01 · Pedidos: la lista (`add-purchase-orders` 4.1). ESQUEMA: lo sustituye entero el Coder del arnés
 * (`harness/tasks/PED-01.json`), conservando este export y sus props tal cual. El montaje es `OrdersPage.tsx`.
 */
export interface OrdersListProps {
  /** Todos los pedidos que ve el miembro, de los dos papeles. */
  orders: Order[];
  /** Pedidos con cambios de la otra empresa desde la última visita (la marca azul). */
  newIds: ReadonlySet<string>;
  /** Pedidos directos que el navegador del proveedor ha marcado (I-K8 o T-13). */
  flaggedIds: ReadonlySet<string>;
  loading: boolean;
  error: string | null;
  onOpen: (orderId: string) => void;
}

export function OrdersList(props: OrdersListProps) {
  void props;
  return <div data-testid="orders-list-skeleton" />;
}
