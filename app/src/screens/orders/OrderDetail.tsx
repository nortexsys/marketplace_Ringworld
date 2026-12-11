import type { SupplierCheck } from '../../lib/order-crypto';
import type { AttachmentKind, Order, OrderAttachment, OrderEvent } from '../../lib/orders';

/**
 * PED-02 · Ficha del pedido (`add-purchase-orders` 4.2). ESQUEMA: lo sustituye entero el Coder del arnés
 * (`harness/tasks/PED-02.json`), conservando estos exports y sus props tal cual. El montaje es `OrderDetailPage.tsx`.
 */

/** La comprobación del proveedor (I-K8, T-13): no aplica, no se pudo hacer en esta sesión, o su resultado. */
export type OrderCheckView =
  | { state: 'none' }
  | { state: 'unavailable' }
  | { state: 'done'; result: SupplierCheck };

export interface OrderDetailProps {
  order: Order;
  /** El nombre de mi empresa (para decir quién subió un adjunto). */
  ownOrgName: string;
  events: OrderEvent[];
  attachments: OrderAttachment[];
  check: OrderCheckView;
  /** Una acción en curso: los botones se deshabilitan. */
  busy: boolean;
  /** El último error de una acción, tal como lo dice la base. */
  error: string | null;
  onBack: () => void;
  onSaveNumber: (field: 'customer_order_number' | 'shipment_number', value: string) => void;
  onDeliver: () => void;
  onCancel: () => void;
  onReturn: (returnNumber: string, file: File) => void;
  onAttach: (kind: AttachmentKind, file: File) => void;
  onDownload: (attachment: OrderAttachment) => void;
}

export function OrderDetail(props: OrderDetailProps) {
  void props;
  return <div data-testid="order-detail-skeleton" />;
}
