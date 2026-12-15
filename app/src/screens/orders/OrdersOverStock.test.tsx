/**
 * `supplier-over-stock` (PO, 15-dic-2026; 0107): el aviso al proveedor en Pedidos y en la ficha.
 *
 * Qué pedidos superan el stock lo decide la base (`orders_over_stock`, banco `31_pedidos_sobre_stock.sql`); aquí se
 * prueba lo que se pinta con esa respuesta: el aviso arriba en Pedidos, la marca en cada pedido afectado y el aviso
 * en su ficha, solo del lado del proveedor.
 *
 * Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrdersList, type OrdersListProps } from './OrdersList';
import { OrderDetail, type OrderDetailProps } from './OrderDetail';
import type { Order, OrderOverStock } from '../../lib/orders';
import { ORDERS_TEXTS as T, ORDER_DETAIL_TEXTS as D } from '../../lib/orders-texts';

function pedido(id: string, over: Partial<Order> = {}): Order {
  return {
    id,
    origin: 'DIRECTO',
    role: 'PROVEEDOR',
    customerOrgId: 'org-cliente',
    supplierOrgId: 'org-proveedor',
    counterpartyId: 'org-cliente',
    counterpartyName: 'Kullager Gamma AB',
    counterpartyCountry: 'SE',
    circleId: 'c1',
    circleName: 'Norte',
    partNumber: '6205-2RS',
    brand: 'NSK',
    quantity: 10,
    status: 'EN_CURSO',
    customerOrderNumber: null,
    shipmentNumber: null,
    returnNumber: null,
    createdAt: '2026-12-15T16:00:00Z',
    statusChangedAt: '2026-12-15T16:00:00Z',
    attachmentCount: 0,
    terms: null,
    amount: null,
    ...over,
  };
}

const sobre = (orderId: string, ordered: number, stock: number): [string, OrderOverStock] => [
  orderId,
  { orderId, partNumber: '6205-2RS', brand: 'NSK', stock, ordered },
];

const MANANA = pedido('m', { quantity: 25, createdAt: '2026-12-15T09:00:00Z' });
const TARDE = pedido('t', { quantity: 10 });
const OTRA = pedido('o', { quantity: 7, partNumber: '6306', brand: 'FAG' });
const COMPRA = pedido('c', { role: 'CLIENTE', counterpartyName: 'Lagerhaus Beta GmbH' });

function lista(over: Partial<OrdersListProps> = {}) {
  const props: OrdersListProps = {
    orders: [MANANA, TARDE, OTRA, COMPRA],
    newIds: new Set(),
    flaggedIds: new Set(),
    loading: false,
    error: null,
    onOpen: vi.fn(),
    overStock: new Map([sobre('t', 35, 30), sobre('o', 8, 0)]),
    ...over,
  };
  return { user: userEvent.setup(), ...render(<OrdersList {...props} />) };
}

const fila = (id: string) => {
  const f = screen.getAllByTestId('order-row').find((r) => r.getAttribute('data-order-id') === id);
  if (!f) throw new Error(`no hay fila ${id}`);
  return f;
};

describe('supplier-over-stock · Pedidos', () => {
  it('#1 el aviso dice cuántos pedidos en curso superan el stock, también desde «Soy cliente»', async () => {
    const { user } = lista();
    const aviso = screen.getByTestId('orders-over-stock');
    expect(aviso).toHaveTextContent(T.overStockBanner(2));
    expect(aviso).toHaveTextContent(T.overStockHint);
    // Pedidos arranca en «Soy cliente»: el aviso ofrece ir a «Soy proveedor».
    expect(screen.getByTestId('orders-tab-customer')).toHaveAttribute('aria-selected', 'true');
    await user.click(within(aviso).getByTestId('orders-over-stock-show'));
    expect(screen.getByTestId('orders-tab-supplier')).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByTestId('orders-over-stock')).queryByTestId('orders-over-stock-show')).toBeNull();
  });

  it('#1 la marca sale en el pedido de la tarde y no en el de la mañana, con lo pedido y lo publicado', async () => {
    const { user } = lista();
    await user.click(screen.getByTestId('orders-tab-supplier'));
    const marca = within(fila('t')).getByTestId('order-over-stock');
    expect(marca).toHaveTextContent(T.overStockBadge);
    expect(marca).toHaveAttribute('title', T.overStockTitle(35, 30));
    expect(within(fila('m')).queryByTestId('order-over-stock')).toBeNull();
    expect(within(fila('o')).getByTestId('order-over-stock')).toHaveAttribute('title', T.overStockTitle(8, 0));
  });

  it('una sola: el texto va en singular', () => {
    lista({ overStock: new Map([sobre('t', 35, 30)]) });
    expect(screen.getByTestId('orders-over-stock')).toHaveTextContent(T.overStockBanner(1));
    expect(T.overStockBanner(1)).toMatch(/^Tienes 1 pedido en curso que supera/);
  });

  it('sin pedidos por encima del stock no hay aviso ni marca', async () => {
    const { user } = lista({ overStock: new Map() });
    expect(screen.queryByTestId('orders-over-stock')).toBeNull();
    await user.click(screen.getByTestId('orders-tab-supplier'));
    expect(screen.queryAllByTestId('order-over-stock')).toHaveLength(0);
  });

  it('sin la prop, la lista se pinta como antes', () => {
    render(
      <OrdersList orders={[TARDE]} newIds={new Set()} flaggedIds={new Set()} loading={false} error={null} onOpen={vi.fn()} />,
    );
    expect(screen.queryByTestId('orders-over-stock')).toBeNull();
  });

  it('#4 un pedido en el que soy cliente nunca lleva la marca', () => {
    lista({ overStock: new Map([sobre('c', 99, 1)]) });
    expect(screen.queryByTestId('orders-over-stock')).toBeNull();
    expect(within(fila('c')).queryByTestId('order-over-stock')).toBeNull();
  });
});

function ficha(order: Order, overStock: OrderOverStock | null) {
  const props: OrderDetailProps = {
    order,
    events: [],
    attachments: [],
    check: { state: 'none' },
    ownOrgName: 'Rodamientos Alpha SL',
    onBack: vi.fn(),
    onSaveNumber: vi.fn(),
    onDeliver: vi.fn(),
    onCancel: vi.fn(),
    onReturn: vi.fn(),
    onAttach: vi.fn(),
    onDownload: vi.fn(),
    overStock,
  };
  return render(<OrderDetail {...props} />);
}

describe('supplier-over-stock · ficha', () => {
  it('#1 el proveedor ve en la ficha lo pedido desde su última carga y lo que publica', () => {
    ficha(TARDE, sobre('t', 35, 30)[1]);
    const aviso = screen.getByTestId('order-over-stock-notice');
    expect(aviso).toHaveTextContent(D.overStock);
    expect(aviso).toHaveTextContent(D.overStockBody(35, 30));
  });

  it('sin fila de la base, la ficha no avisa', () => {
    ficha(TARDE, null);
    expect(screen.queryByTestId('order-over-stock-notice')).toBeNull();
  });

  it('#4 en la ficha de quien pide no hay aviso aunque llegara una fila', () => {
    ficha(COMPRA, sobre('c', 99, 1)[1]);
    expect(screen.queryByTestId('order-over-stock-notice')).toBeNull();
  });

  it('un pedido que ya no está en curso no avisa', () => {
    ficha(pedido('t', { status: 'CANCELADO' }), sobre('t', 35, 30)[1]);
    expect(screen.queryByTestId('order-over-stock-notice')).toBeNull();
  });
});
