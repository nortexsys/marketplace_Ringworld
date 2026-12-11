/**
 * Bloque «Pedidos» del Panel (`add-purchase-orders` 4.4; spec `dashboard-orders`; PANEL-01-C). Recuentos por papel y
 * estado del servidor (`order_counts`, sin campo comercial) e importes del mes sumados en el navegador, por divisa y
 * sin convertir (`monthAmountsByCurrency`).
 *
 * Escrito por Claude Code (Opus 5.5) a mano; es precondición de la pantalla que genera el arnés.
 */

import {
  fetchOrderCounts,
  fetchOrders,
  fetchOrdersUnseen,
  monthAmountsByCurrency,
  type OrderCount,
  type OrderRole,
  type OrderStatus,
} from './orders';

export const PANEL_ORDERS_TEXTS = {
  title: 'Pedidos',
  newCount: (n: number) => (n === 1 ? '1 nuevo' : `${n} nuevos`),
  purchases: 'Compras',
  sales: 'Ventas',
  statusLabels: {
    EN_CURSO: 'En curso',
    ENTREGADO: 'Entregados',
    CANCELADO: 'Cancelados',
    DEVUELTO: 'Devueltos',
  } as Record<OrderStatus, string>,
  monthPurchases: (mes: string) => `Compras de ${mes}:`,
  monthSales: (mes: string) => `Ventas de ${mes}:`,
  noAmounts: '—',
  hint: 'Recuentos del servidor. Importes sumados en tu navegador, por divisa y sin convertir.',
  open: 'Abrir Pedidos',
  error: 'No se han podido cargar los pedidos.',
} as const;

/** El orden fijo de los cuatro recuentos de cada columna. */
export const PANEL_ORDER_STATUSES: readonly OrderStatus[] = ['EN_CURSO', 'ENTREGADO', 'CANCELADO', 'DEVUELTO'];

export interface PanelOrdersSide {
  role: OrderRole;
  /** Recuento por estado, con los cuatro siempre presentes (0 si no hay). */
  counts: Record<OrderStatus, number>;
  /** Importe del mes por divisa, ya formateado (`194,00 EUR`), en orden alfabético de divisa. Vacío: ninguno. */
  monthAmounts: string[];
}

export interface PanelOrdersData {
  purchases: PanelOrdersSide;
  sales: PanelOrdersSide;
  unseen: number;
  /** El mes en curso en español y minúscula (`diciembre`), hora de Madrid. */
  monthName: string;
}

function lado(role: OrderRole, conteos: OrderCount[], importes: ReturnType<typeof monthAmountsByCurrency>): PanelOrdersSide {
  const counts = { EN_CURSO: 0, ENTREGADO: 0, CANCELADO: 0, DEVUELTO: 0 } as Record<OrderStatus, number>;
  for (const c of conteos) if (c.role === role) counts[c.status] += c.n;
  const fmt = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const monthAmounts = importes
    .filter((i) => i.role === role)
    .sort((a, b) => a.currency.localeCompare(b.currency))
    .map((i) => `${fmt.format(i.amount)} ${i.currency}`);
  return { role, counts, monthAmounts };
}

/** Pure: arma el bloque a partir de lo que da la base. */
export function buildPanelOrders(
  conteos: OrderCount[],
  importes: ReturnType<typeof monthAmountsByCurrency>,
  unseen: number,
  now: Date,
): PanelOrdersData {
  const monthName = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', month: 'long' }).format(now);
  return {
    purchases: lado('CLIENTE', conteos, importes),
    sales: lado('PROVEEDOR', conteos, importes),
    unseen,
    monthName,
  };
}

export async function loadPanelOrders(orgId: string, now: Date = new Date()): Promise<PanelOrdersData> {
  const [conteos, pedidos, unseen] = await Promise.all([fetchOrderCounts(), fetchOrders(orgId), fetchOrdersUnseen()]);
  return buildPanelOrders(conteos, monthAmountsByCurrency(pedidos, now), unseen, now);
}
