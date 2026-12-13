import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrdersList, type OrdersListProps } from './OrdersList';
import source from './OrdersList.tsx?raw';
import { ORDER_STATUS_LABEL, type Order, type OrderStatus, type OrderTerms } from '../../lib/orders';
import { ORDERS_TEXTS as T, formatOrderDate, formatOrderMoney } from '../../lib/orders-texts';

/**
 * CONTRATO DE ACEPTACIÓN · `OrdersList` (PED-01 · Pedidos, `harness/tasks/PED-01.json`; `add-purchase-orders`
 * 4.1). Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder no lo ve.
 * Aserta lo que `component_api` fija (data-testid, roles, aria, orden de columnas, callbacks) con los literales
 * de `ORDERS_TEXTS` y los formateadores importados, y las restricciones de los dos ficheros de salida.
 * El CSS se lee con `import.meta.glob`: si `OrdersList.module.css` no existe, los tests del CSS fallan.
 */

// ── Datos de prueba, construidos a mano ──────────────────────────────────────────────────────────────────────

function terms(price: number | null, currency: string | null = 'EUR'): OrderTerms {
  return {
    unitPrice: price,
    currency,
    unit: null,
    leadTimeDays: null,
    shippingCost: null,
    shippingCostCurrency: null,
    notes: null,
  };
}

function pedido(id: string, over: Partial<Order> = {}): Order {
  return {
    id,
    origin: 'OFERTA',
    role: 'CLIENTE',
    customerOrgId: 'org-cliente',
    supplierOrgId: 'org-proveedor',
    counterpartyId: 'org-otra',
    counterpartyName: 'Nordwälz Lager',
    counterpartyCountry: 'DE',
    circleId: null,
    circleName: null,
    partNumber: '6205-2RS',
    brand: 'NSK',
    quantity: 10,
    status: 'EN_CURSO',
    customerOrderNumber: null,
    shipmentNumber: null,
    returnNumber: null,
    createdAt: '2026-12-01T10:00:00Z',
    statusChangedAt: '2026-12-01T10:00:00Z',
    attachmentCount: 0,
    terms: terms(5),
    amount: 50,
    ...over,
  };
}

// Papel CLIENTE (cuatro). Por fecha descendente: d, b, c, a. Por precio descendente: b, c, a, d (d sin clave).
const A = pedido('a', {
  counterpartyName: 'Alfa Rodamientos',
  partNumber: '6205-2RS',
  brand: 'NSK',
  quantity: 10,
  terms: terms(5),
  amount: 50,
  createdAt: '2026-12-01T10:00:00Z',
  status: 'EN_CURSO',
  customerOrderNumber: 'PO-1001',
});
const B = pedido('b', {
  counterpartyName: 'Beta Lager',
  partNumber: 'NU216',
  brand: 'FAG',
  quantity: 1,
  terms: terms(20),
  amount: 20,
  createdAt: '2026-12-03T10:00:00Z',
  status: 'ENTREGADO',
  customerOrderNumber: 'PO-1002',
  shipmentNumber: 'SH-900',
  attachmentCount: 3,
});
const C = pedido('c', {
  counterpartyName: 'Gamma Cuscinetti',
  partNumber: '32007',
  brand: 'KOYO',
  quantity: 10,
  terms: terms(10),
  amount: 100,
  createdAt: '2026-12-02T10:00:00Z',
  status: 'CANCELADO',
  circleId: 'ci-sur',
  circleName: 'Sur',
});
const D = pedido('d', {
  counterpartyName: 'Delta Bearings',
  partNumber: '22210E',
  brand: 'SKF',
  quantity: null,
  terms: null,
  amount: null,
  createdAt: '2026-12-04T10:00:00Z',
  status: 'DEVUELTO',
  shipmentNumber: 'SH-1',
  returnNumber: 'RT-1',
  circleId: 'ci-viejo',
  circleName: null,
});
// Papel PROVEEDOR (dos).
const E = pedido('e', {
  role: 'PROVEEDOR',
  counterpartyName: 'Epsilon SA',
  partNumber: '6306',
  brand: 'SKF',
  quantity: 100,
  terms: terms(7),
  amount: 700,
  createdAt: '2026-12-05T10:00:00Z',
});
const F = pedido('f', {
  role: 'PROVEEDOR',
  counterpartyName: 'Zeta GmbH',
  partNumber: '7210',
  brand: 'FAG',
  createdAt: '2026-12-06T10:00:00Z',
  circleId: 'ci-norte',
  circleName: 'Norte',
});

const TODOS = [A, B, C, D, E, F];

function montar(over: Partial<OrdersListProps> = {}) {
  const props: OrdersListProps = {
    orders: TODOS,
    newIds: new Set(['b', 'e', 'f']),
    flaggedIds: new Set(['c']),
    loading: false,
    error: null,
    onOpen: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<OrdersList {...props} />);
  return { ...utils, user, props };
}

const filas = () => screen.queryAllByTestId('order-row');
const ids = () => filas().map((f) => f.getAttribute('data-order-id'));
const fila = (id: string) => {
  const f = filas().find((r) => r.getAttribute('data-order-id') === id);
  if (!f) throw new Error(`No hay fila para el pedido ${id}`);
  return f;
};
const celdas = (id: string) => Array.from(fila(id).children) as HTMLElement[];
const cabeceras = () => screen.getAllByRole('columnheader');
const cabecera = (nombre: string) => {
  const th = cabeceras().find((h) => (h.textContent ?? '').includes(nombre));
  if (!th) throw new Error(`No hay cabecera «${nombre}»`);
  return th;
};
const botonCol = (nombre: string) => within(cabecera(nombre)).getByRole('button', { name: new RegExp(nombre) });
const chips = () => screen.getAllByTestId('orders-chip');
const chip = (texto: string) => {
  const c = chips().find((x) => (x.textContent ?? '').trim() === texto);
  if (!c) throw new Error(`No hay chip «${texto}»`);
  return c;
};
const pestanaCliente = () => screen.getByTestId('orders-tab-customer');
const pestanaProveedor = () => screen.getByTestId('orders-tab-supplier');
const buscador = () => screen.getByRole('searchbox', { name: T.searchLabel });
const titulo = (el: HTMLElement) => el.getAttribute('title') ?? el.querySelector('[title]')?.getAttribute('title') ?? null;
/** `a` aparece antes que `b` en el documento. */
const antes = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

// ── Cabecera ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · cabecera y esqueleto', () => {
  it('es un section orders-screen', () => {
    montar();
    const raiz = screen.getByTestId('orders-screen');
    expect(raiz.tagName).toBe('SECTION');
  });

  it('pinta eyebrow, h1, subtítulo y barra E2EE con los literales exactos, en ese orden', () => {
    montar();
    const eyebrow = screen.getByText(T.eyebrow);
    const h1 = screen.getByRole('heading', { level: 1, name: T.title });
    const sub = screen.getByText(T.subtitle);
    const e2ee = screen.getByText(T.e2ee);
    expect(h1.textContent).toBe(T.title);
    expect(antes(eyebrow, h1)).toBe(true);
    expect(antes(h1, sub)).toBe(true);
    expect(antes(sub, e2ee)).toBe(true);
    expect(antes(e2ee, screen.getByRole('tablist'))).toBe(true);
  });

  it('la barra E2EE lleva un candado svg', () => {
    montar();
    const barra = screen.getByText(T.e2ee).closest('div');
    expect(barra).not.toBeNull();
    expect(barra!.querySelector('svg')).not.toBeNull();
  });

  it('todo svg es decorativo (aria-hidden)', () => {
    const { container } = montar();
    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs.length).toBeGreaterThan(0);
    for (const s of svgs) expect(s).toHaveAttribute('aria-hidden', 'true');
  });

  it('todo button es type=button', () => {
    montar();
    const botones = screen.getAllByRole('button');
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) expect(b).toHaveAttribute('type', 'button');
  });
});

// ── Pestañas ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · pestañas por papel', () => {
  it('hay un tablist con dos tab, Soy cliente primero y seleccionada', () => {
    montar();
    const lista = screen.getByRole('tablist');
    const tabs = within(lista).getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toBe(pestanaCliente());
    expect(tabs[1]).toBe(pestanaProveedor());
    expect(pestanaCliente()).toHaveTextContent(T.tabCustomer);
    expect(pestanaProveedor()).toHaveTextContent(T.tabSupplier);
    expect(pestanaCliente()).toHaveAttribute('aria-selected', 'true');
    expect(pestanaProveedor()).toHaveAttribute('aria-selected', 'false');
  });

  it('cada pestaña lleva el recuento de los pedidos de su papel', () => {
    montar();
    expect(within(pestanaCliente()).getByTestId('orders-tab-count').textContent).toBe('4');
    expect(within(pestanaProveedor()).getByTestId('orders-tab-count').textContent).toBe('2');
  });

  it('el recuento no cambia al filtrar por estado ni al buscar', async () => {
    const { user } = montar();
    await user.click(chip(ORDER_STATUS_LABEL.ENTREGADO));
    await user.type(buscador(), 'beta');
    expect(ids()).toEqual(['b']);
    expect(within(pestanaCliente()).getByTestId('orders-tab-count').textContent).toBe('4');
    expect(within(pestanaProveedor()).getByTestId('orders-tab-count').textContent).toBe('2');
  });

  it('«nuevos» por pestaña: solo cuenta los de su papel, con newInTab(n)', () => {
    montar();
    // b es de cliente; e y f, de proveedor.
    expect(within(pestanaCliente()).getByTestId('orders-tab-new').textContent).toBe(T.newInTab(1));
    expect(within(pestanaProveedor()).getByTestId('orders-tab-new').textContent).toBe(T.newInTab(2));
  });

  it('sin nuevos de un papel no hay orders-tab-new en su pestaña', () => {
    montar({ newIds: new Set(['e']) });
    expect(within(pestanaCliente()).queryByTestId('orders-tab-new')).toBeNull();
    expect(within(pestanaProveedor()).getByTestId('orders-tab-new').textContent).toBe(T.newInTab(1));
  });

  it('sin ningún nuevo no hay ningún orders-tab-new', () => {
    montar({ newIds: new Set() });
    expect(screen.queryByTestId('orders-tab-new')).toBeNull();
  });

  it('empieza en Soy cliente: solo se ven los pedidos de cliente', () => {
    montar();
    expect(ids().sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('pulsar Soy proveedor cambia de papel y de aria-selected', async () => {
    const { user } = montar();
    await user.click(pestanaProveedor());
    expect(pestanaProveedor()).toHaveAttribute('aria-selected', 'true');
    expect(pestanaCliente()).toHaveAttribute('aria-selected', 'false');
    expect(ids().sort()).toEqual(['e', 'f']);
    await user.click(pestanaCliente());
    expect(pestanaCliente()).toHaveAttribute('aria-selected', 'true');
    expect(ids().sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

// ── Chips y buscador ─────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · chips de estado', () => {
  it('hay cinco chips en orden Todos, En curso, Entregado, Cancelado, Devuelto, con aria-pressed', () => {
    montar();
    const textos = chips().map((c) => (c.textContent ?? '').trim());
    expect(textos).toEqual([
      T.chipAll,
      ORDER_STATUS_LABEL.EN_CURSO,
      ORDER_STATUS_LABEL.ENTREGADO,
      ORDER_STATUS_LABEL.CANCELADO,
      ORDER_STATUS_LABEL.DEVUELTO,
    ]);
    expect(chips().map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    for (const c of chips()) expect(c.tagName).toBe('BUTTON');
  });

  it.each<[OrderStatus, string]>([
    ['EN_CURSO', 'a'],
    ['ENTREGADO', 'b'],
    ['CANCELADO', 'c'],
    ['DEVUELTO', 'd'],
  ])('el chip %s deja solo los pedidos de ese estado', async (estado, id) => {
    const { user } = montar();
    await user.click(chip(ORDER_STATUS_LABEL[estado]));
    expect(ids()).toEqual([id]);
    expect(chip(ORDER_STATUS_LABEL[estado])).toHaveAttribute('aria-pressed', 'true');
    expect(chip(T.chipAll)).toHaveAttribute('aria-pressed', 'false');
  });

  it('Todos quita el filtro de estado', async () => {
    const { user } = montar();
    await user.click(chip(ORDER_STATUS_LABEL.CANCELADO));
    expect(ids()).toEqual(['c']);
    await user.click(chip(T.chipAll));
    expect(ids().sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(chip(T.chipAll)).toHaveAttribute('aria-pressed', 'true');
    expect(chip(ORDER_STATUS_LABEL.CANCELADO)).toHaveAttribute('aria-pressed', 'false');
  });

  it('solo un chip a la vez está pulsado', async () => {
    const { user } = montar();
    await user.click(chip(ORDER_STATUS_LABEL.EN_CURSO));
    await user.click(chip(ORDER_STATUS_LABEL.ENTREGADO));
    expect(chips().filter((c) => c.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(ids()).toEqual(['b']);
  });
});

describe('OrdersList · buscador', () => {
  it('es un input type=search con aria-label y placeholder de ORDERS_TEXTS', () => {
    montar();
    const input = buscador() as HTMLInputElement;
    expect(input.tagName).toBe('INPUT');
    expect(input.type).toBe('search');
    expect(input).toHaveAttribute('aria-label', T.searchLabel);
    expect(input).toHaveAttribute('placeholder', T.searchPlaceholder);
    expect(input.value).toBe('');
  });

  it('filtra por empresa sin distinguir mayúsculas', async () => {
    const { user } = montar();
    await user.type(buscador(), 'DELTA');
    expect(ids()).toEqual(['d']);
  });

  it('filtra por referencia', async () => {
    const { user } = montar();
    await user.type(buscador(), '32007');
    expect(ids()).toEqual(['c']);
  });

  it('filtra por número de pedido, de envío y de devolución', async () => {
    const { user } = montar();
    await user.type(buscador(), 'PO-1001');
    expect(ids()).toEqual(['a']);
    await user.clear(buscador());
    await user.type(buscador(), 'SH-900');
    expect(ids()).toEqual(['b']);
    await user.clear(buscador());
    await user.type(buscador(), 'RT-1');
    expect(ids()).toEqual(['d']);
  });

  it('busca solo dentro del papel de la pestaña activa', async () => {
    const { user } = montar();
    await user.type(buscador(), 'epsilon');
    expect(filas()).toHaveLength(0);
    expect(screen.getByTestId('orders-empty')).toHaveTextContent(T.emptyFiltered);
    await user.click(pestanaProveedor());
    expect(ids()).toEqual(['e']);
  });

  it('el botón de borrar solo existe con texto, lo vacía y devuelve la lista', async () => {
    const { user } = montar();
    expect(screen.queryByRole('button', { name: T.clearSearch })).toBeNull();
    await user.type(buscador(), 'delta');
    const borrar = screen.getByRole('button', { name: T.clearSearch });
    expect(ids()).toEqual(['d']);
    await user.click(borrar);
    expect((buscador() as HTMLInputElement).value).toBe('');
    expect(ids().sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(screen.queryByRole('button', { name: T.clearSearch })).toBeNull();
  });

  it('el estado y la búsqueda se combinan', async () => {
    const { user } = montar();
    await user.click(chip(ORDER_STATUS_LABEL.EN_CURSO));
    await user.type(buscador(), 'alfa');
    expect(ids()).toEqual(['a']);
    await user.clear(buscador());
    await user.type(buscador(), 'delta');
    expect(filas()).toHaveLength(0);
    expect(screen.getByTestId('orders-empty')).toHaveTextContent(T.emptyFiltered);
  });
});

// ── Carga, error y vacíos ────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · cargando, error y vacíos', () => {
  it('con loading: un role=status con el texto y nada de tabla ni de vacío', () => {
    montar({ loading: true });
    const estado = screen.getByRole('status');
    expect(estado).toHaveTextContent(T.loading);
    expect(estado.tagName).toBe('P');
    expect(screen.queryByTestId('orders-table')).toBeNull();
    expect(screen.queryByTestId('orders-empty')).toBeNull();
    expect(filas()).toHaveLength(0);
  });

  it('con loading y sin pedidos sigue siendo carga, no vacío', () => {
    montar({ loading: true, orders: [] });
    expect(screen.getByRole('status')).toHaveTextContent(T.loading);
    expect(screen.queryByTestId('orders-empty')).toBeNull();
  });

  it('sin loading no hay role=status', () => {
    montar();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('con error: un role=alert con el texto tal cual y nada de tabla', () => {
    montar({ error: 'No se pudieron leer los pedidos: 503' });
    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toBe('No se pudieron leer los pedidos: 503');
    expect(alerta.tagName).toBe('P');
    expect(screen.queryByTestId('orders-table')).toBeNull();
    expect(filas()).toHaveLength(0);
  });

  it('sin error no hay role=alert', () => {
    montar();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sin pedidos de cliente: emptyCustomer, sin tabla', () => {
    montar({ orders: [E, F] });
    const vacio = screen.getByTestId('orders-empty');
    expect(vacio.tagName).toBe('P');
    expect(vacio.textContent).toBe(T.emptyCustomer);
    expect(screen.queryByTestId('orders-table')).toBeNull();
  });

  it('sin pedidos de proveedor: emptySupplier al cambiar de pestaña', async () => {
    const { user } = montar({ orders: [A, B] });
    expect(screen.queryByTestId('orders-empty')).toBeNull();
    await user.click(pestanaProveedor());
    expect(screen.getByTestId('orders-empty').textContent).toBe(T.emptySupplier);
    expect(screen.queryByTestId('orders-table')).toBeNull();
  });

  it('sin ningún pedido: emptyCustomer, y emptySupplier en la otra pestaña', async () => {
    const { user } = montar({ orders: [] });
    expect(screen.getByTestId('orders-empty').textContent).toBe(T.emptyCustomer);
    await user.click(pestanaProveedor());
    expect(screen.getByTestId('orders-empty').textContent).toBe(T.emptySupplier);
  });

  it('con un estado filtrado que no coincide con nada: emptyFiltered', async () => {
    const { user } = montar({ orders: [A] });
    await user.click(chip(ORDER_STATUS_LABEL.CANCELADO));
    expect(screen.getByTestId('orders-empty').textContent).toBe(T.emptyFiltered);
    expect(screen.queryByTestId('orders-table')).toBeNull();
  });

  it('con una búsqueda sin resultados: emptyFiltered, y al borrarla vuelve la tabla', async () => {
    const { user } = montar();
    await user.type(buscador(), 'zzz-no-existe');
    expect(screen.getByTestId('orders-empty').textContent).toBe(T.emptyFiltered);
    await user.click(screen.getByRole('button', { name: T.clearSearch }));
    expect(screen.queryByTestId('orders-empty')).toBeNull();
    expect(screen.getByTestId('orders-table')).toBeInTheDocument();
  });

  it('las pestañas y los chips siguen ahí aunque no haya filas', () => {
    montar({ orders: [] });
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(chips()).toHaveLength(5);
    expect(buscador()).toBeInTheDocument();
  });
});

// ── La tabla ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · tabla y columnas', () => {
  it('es una table orders-table con ocho columnas en el orden de ORDERS_TEXTS', () => {
    montar();
    const tabla = screen.getByTestId('orders-table');
    expect(tabla.tagName).toBe('TABLE');
    const textos = within(tabla)
      .getAllByRole('columnheader')
      .map((h) => (h.textContent ?? '').trim());
    expect(textos).toHaveLength(8);
    const esperado = [T.colNumbers, T.colCompany, T.colReference, T.colQuantity, T.colPrice, T.colAmount, T.colStatus, T.colDate];
    esperado.forEach((nombre, i) => expect(textos[i]).toContain(nombre));
  });

  it('cada fila tiene ocho celdas', () => {
    montar();
    for (const f of filas()) expect(f.children).toHaveLength(8);
  });

  it('las filas son tr dentro del tbody', () => {
    montar();
    for (const f of filas()) {
      expect(f.tagName).toBe('TR');
      expect(f.parentElement?.tagName).toBe('TBODY');
    }
  });

  it('Precio, Importe y Fecha son ordenables: th con aria-sort y un button con su nombre', () => {
    montar();
    for (const nombre of [T.colPrice, T.colAmount, T.colDate]) {
      expect(cabecera(nombre)).toHaveAttribute('aria-sort');
      expect(botonCol(nombre).tagName).toBe('BUTTON');
    }
  });

  it('el orden inicial es por fecha descendente', () => {
    montar();
    expect(cabecera(T.colDate)).toHaveAttribute('aria-sort', 'descending');
    expect(cabecera(T.colPrice)).toHaveAttribute('aria-sort', 'none');
    expect(cabecera(T.colAmount)).toHaveAttribute('aria-sort', 'none');
    expect(ids()).toEqual(['d', 'b', 'c', 'a']);
  });

  it('pulsar Fecha (la activa) invierte el orden', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colDate));
    expect(cabecera(T.colDate)).toHaveAttribute('aria-sort', 'ascending');
    expect(ids()).toEqual(['a', 'c', 'b', 'd']);
    await user.click(botonCol(T.colDate));
    expect(cabecera(T.colDate)).toHaveAttribute('aria-sort', 'descending');
    expect(ids()).toEqual(['d', 'b', 'c', 'a']);
  });

  it('pulsar Precio ordena de mayor a menor, deja Fecha en none y el pedido sin clave al final', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colPrice));
    expect(cabecera(T.colPrice)).toHaveAttribute('aria-sort', 'descending');
    expect(cabecera(T.colDate)).toHaveAttribute('aria-sort', 'none');
    expect(cabecera(T.colAmount)).toHaveAttribute('aria-sort', 'none');
    expect(ids()).toEqual(['b', 'c', 'a', 'd']);
  });

  it('pulsar Precio otra vez lo invierte, y el pedido sin clave sigue al final', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colPrice));
    await user.click(botonCol(T.colPrice));
    expect(cabecera(T.colPrice)).toHaveAttribute('aria-sort', 'ascending');
    expect(ids()).toEqual(['a', 'c', 'b', 'd']);
    expect(ids().at(-1)).toBe('d');
  });

  it('pulsar Importe ordena por importe descendente y lo invierte al repetir', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colAmount));
    expect(cabecera(T.colAmount)).toHaveAttribute('aria-sort', 'descending');
    expect(cabecera(T.colPrice)).toHaveAttribute('aria-sort', 'none');
    expect(ids()).toEqual(['c', 'a', 'b', 'd']);
    await user.click(botonCol(T.colAmount));
    expect(cabecera(T.colAmount)).toHaveAttribute('aria-sort', 'ascending');
    expect(ids()).toEqual(['b', 'a', 'c', 'd']);
  });

  it('pulsar otra columna la pone descendente aunque la anterior estuviera ascendente', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colPrice));
    await user.click(botonCol(T.colPrice)); // ascendente
    await user.click(botonCol(T.colAmount));
    expect(cabecera(T.colAmount)).toHaveAttribute('aria-sort', 'descending');
    expect(cabecera(T.colPrice)).toHaveAttribute('aria-sort', 'none');
    expect(ids()).toEqual(['c', 'a', 'b', 'd']);
  });

  it('volver a Fecha desde otra columna la deja descendente', async () => {
    const { user } = montar();
    await user.click(botonCol(T.colPrice));
    await user.click(botonCol(T.colDate));
    expect(cabecera(T.colDate)).toHaveAttribute('aria-sort', 'descending');
    expect(ids()).toEqual(['d', 'b', 'c', 'a']);
  });

  it('el orden se aplica sobre lo filtrado', async () => {
    const { user } = montar({ orders: [A, B, C, pedido('g', { terms: terms(15), amount: 150, createdAt: '2026-12-07T10:00:00Z' })] });
    await user.click(botonCol(T.colPrice));
    expect(ids()).toEqual(['b', 'g', 'c', 'a']);
    await user.type(buscador(), 'lager');
    expect(ids()).toEqual(['b', 'g']); // Nordwälz Lager (g) y Beta Lager (b)
  });

  it('el orden por Precio y los pedidos sin clave: terms null o sin precio van al final', async () => {
    const sinPrecio = pedido('h', { terms: terms(null), amount: null, createdAt: '2026-12-09T10:00:00Z' });
    const { user } = montar({ orders: [A, D, sinPrecio, B] });
    await user.click(botonCol(T.colPrice));
    expect(ids().slice(0, 2)).toEqual(['b', 'a']);
    expect(ids().slice(2).sort()).toEqual(['d', 'h']);
  });
});

// ── Las filas ────────────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · filas', () => {
  it('data-new y data-flagged según newIds y flaggedIds', () => {
    montar();
    expect(fila('b')).toHaveAttribute('data-new', 'true');
    expect(fila('a')).toHaveAttribute('data-new', 'false');
    expect(fila('c')).toHaveAttribute('data-flagged', 'true');
    expect(fila('a')).toHaveAttribute('data-flagged', 'false');
    expect(fila('b')).toHaveAttribute('data-flagged', 'false');
  });

  it('la fila de proveedor nueva lleva data-new al cambiar de pestaña', async () => {
    const { user } = montar();
    await user.click(pestanaProveedor());
    expect(fila('e')).toHaveAttribute('data-new', 'true');
    expect(fila('f')).toHaveAttribute('data-new', 'true');
  });

  it('cada fila es alcanzable por teclado (tabIndex 0)', () => {
    montar();
    for (const f of filas()) expect(f).toHaveAttribute('tabindex', '0');
  });

  it('clic en la fila llama a onOpen con el id, una vez', async () => {
    const { user, props } = montar();
    await user.click(fila('c'));
    expect(props.onOpen).toHaveBeenCalledTimes(1);
    expect(props.onOpen).toHaveBeenCalledWith('c');
  });

  it('clic en una celda interior (el clip de adjuntos) también abre el pedido', async () => {
    const { user, props } = montar();
    await user.click(within(fila('b')).getByTestId('order-attachments'));
    expect(props.onOpen).toHaveBeenCalledWith('b');
  });

  it('Enter en la fila enfocada llama a onOpen con el id', async () => {
    const { user, props } = montar();
    fila('a').focus();
    expect(fila('a')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(props.onOpen).toHaveBeenCalledTimes(1);
    expect(props.onOpen).toHaveBeenCalledWith('a');
  });

  it('se llega a la fila con Tab', async () => {
    const { user, props } = montar({ orders: [A] });
    for (let i = 0; i < 30 && document.activeElement !== fila('a'); i += 1) await user.tab();
    expect(fila('a')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(props.onOpen).toHaveBeenCalledWith('a');
  });

  it('no se llama a onOpen al renderizar, ni al ordenar, filtrar o cambiar de pestaña', async () => {
    const { user, props } = montar();
    await user.click(botonCol(T.colPrice));
    await user.click(chip(ORDER_STATUS_LABEL.EN_CURSO));
    await user.type(buscador(), 'a');
    await user.click(pestanaProveedor());
    expect(props.onOpen).not.toHaveBeenCalled();
  });
});

describe('OrdersList · celda 1: números, adjuntos, envío y bandera', () => {
  it('muestra el número de pedido del cliente', () => {
    montar();
    expect(celdas('a')[0]).toHaveTextContent('PO-1001');
  });

  it('sin número de pedido muestra noNumber', () => {
    montar();
    expect(celdas('c')[0]).toHaveTextContent(T.noNumber);
  });

  it('con adjuntos: orders-attachments con title, clip svg y el número', () => {
    montar();
    const clip = within(celdas('b')[0]!).getByTestId('order-attachments');
    expect(clip).toHaveAttribute('title', T.attachmentsTitle);
    expect(clip.querySelector('svg')).not.toBeNull();
    expect(clip).toHaveTextContent('3');
  });

  it('sin adjuntos no hay clip', () => {
    montar();
    expect(within(fila('a')).queryByTestId('order-attachments')).toBeNull();
    expect(within(fila('d')).queryByTestId('order-attachments')).toBeNull();
  });

  it('con envío: «Envío NNN» en la celda', () => {
    montar();
    expect(celdas('b')[0]).toHaveTextContent(`${T.shipmentPrefix} SH-900`);
  });

  it('sin envío no sale el prefijo', () => {
    montar();
    expect(celdas('a')[0]!.textContent).not.toContain(T.shipmentPrefix);
  });

  it('marcado: order-flag con title y svg; sin marcar no hay bandera', () => {
    montar();
    const bandera = within(celdas('c')[0]!).getByTestId('order-flag');
    expect(bandera).toHaveAttribute('title', T.flaggedTitle);
    expect(bandera.querySelector('svg')).not.toBeNull();
    expect(screen.getAllByTestId('order-flag')).toHaveLength(1);
  });
});

describe('OrdersList · celda 2: empresa y ámbito', () => {
  it('muestra la empresa y debajo el ámbito', () => {
    montar();
    expect(celdas('a')[1]).toHaveTextContent('Alfa Rodamientos');
    expect(within(celdas('a')[1]!).getByTestId('order-scope')).toBeInTheDocument();
  });

  it('sin círculo: Mercado', () => {
    montar();
    expect(within(fila('a')).getByTestId('order-scope').textContent).toBe(T.scopeMarket);
  });

  it('con círculo y nombre: el nombre del círculo y un svg', () => {
    montar();
    const ambito = within(fila('c')).getByTestId('order-scope');
    expect(ambito).toHaveTextContent('Sur');
    expect(ambito.textContent).not.toContain(T.scopeMarket);
    expect(ambito.querySelector('svg')).not.toBeNull();
  });

  it('con círculo sin nombre: scopeCircleUnknown', () => {
    montar();
    expect(within(fila('d')).getByTestId('order-scope').textContent).toBe(T.scopeCircleUnknown);
  });

  it('una sola marca de ámbito por fila', () => {
    montar();
    for (const f of filas()) expect(within(f).getAllByTestId('order-scope')).toHaveLength(1);
  });
});

describe('OrdersList · celdas 3 y 4: referencia, marca y cantidad', () => {
  it('referencia y la marca como insignia aparte', () => {
    montar();
    const c = celdas('a')[2]!;
    expect(c).toHaveTextContent('6205-2RS');
    const marca = within(c).getByText('NSK');
    expect(marca.textContent).toBe('NSK');
    const referencia = within(c).getByText('6205-2RS');
    expect(referencia).not.toBe(marca);
    expect(referencia.contains(marca)).toBe(false);
  });

  it('la cantidad, tal cual', () => {
    montar();
    expect(celdas('a')[3]!.textContent?.trim()).toBe('10');
    expect(celdas('b')[3]!.textContent?.trim()).toBe('1');
  });

  it('sin cantidad: noNumber', () => {
    montar();
    expect(celdas('d')[3]!.textContent?.trim()).toBe(T.noNumber);
  });
});

describe('OrdersList · celdas 5 y 6: precio e importe', () => {
  it('con clave: formatOrderMoney del precio y del importe, sin title de «cifrado»', () => {
    montar();
    expect(celdas('a')[4]!.textContent?.trim()).toBe(formatOrderMoney(5, 'EUR'));
    expect(celdas('a')[5]!.textContent?.trim()).toBe(formatOrderMoney(50, 'EUR'));
    expect(titulo(celdas('a')[4]!)).toBeNull();
    expect(titulo(celdas('a')[5]!)).toBeNull();
    expect(celdas('b')[4]!.textContent?.trim()).toBe(formatOrderMoney(20, 'EUR'));
    expect(celdas('b')[5]!.textContent?.trim()).toBe(formatOrderMoney(20, 'EUR'));
  });

  it('sin clave (terms null): unknownValue en las dos, con title unknownValueTitle', () => {
    montar();
    for (const i of [4, 5]) {
      expect(celdas('d')[i]!.textContent?.trim()).toBe(T.unknownValue);
      expect(titulo(celdas('d')[i]!)).toBe(T.unknownValueTitle);
    }
  });

  it('precio conocido pero importe no (sin cantidad): solo el importe va con unknownValue y title', () => {
    montar({ orders: [pedido('p', { quantity: null, terms: terms(4.85), amount: null })] });
    expect(celdas('p')[4]!.textContent?.trim()).toBe(formatOrderMoney(4.85, 'EUR'));
    expect(titulo(celdas('p')[4]!)).toBeNull();
    expect(celdas('p')[5]!.textContent?.trim()).toBe(T.unknownValue);
    expect(titulo(celdas('p')[5]!)).toBe(T.unknownValueTitle);
  });

  it('precio con decimales y otra divisa', () => {
    montar({ orders: [pedido('p', { terms: terms(1234.5, 'USD'), amount: 12345 })] });
    expect(celdas('p')[4]!.textContent?.trim()).toBe(formatOrderMoney(1234.5, 'USD'));
    expect(celdas('p')[5]!.textContent?.trim()).toBe(formatOrderMoney(12345, 'USD'));
  });

  it('sin divisa en los términos no se inventa una: unknownValue', () => {
    montar({ orders: [pedido('p', { terms: terms(5, null), amount: 50 })] });
    expect(celdas('p')[4]!.textContent?.trim()).toBe(T.unknownValue);
    expect(celdas('p')[5]!.textContent?.trim()).toBe(T.unknownValue);
  });
});

describe('OrdersList · celdas 7 y 8: estado y fecha', () => {
  it.each<[string, OrderStatus]>([
    ['a', 'EN_CURSO'],
    ['b', 'ENTREGADO'],
    ['c', 'CANCELADO'],
    ['d', 'DEVUELTO'],
  ])('el pedido %s pinta su insignia de estado %s con su texto', (id, estado) => {
    montar();
    const insignia = within(celdas(id)[6]!).getByTestId('order-status');
    expect(insignia.tagName).toBe('SPAN');
    expect(insignia.textContent).toBe(ORDER_STATUS_LABEL[estado]);
  });

  it('la fecha sale con formatOrderDate(createdAt)', () => {
    montar();
    expect(celdas('a')[7]!.textContent?.trim()).toBe(formatOrderDate('2026-12-01T10:00:00Z'));
    expect(celdas('b')[7]!.textContent?.trim()).toBe(formatOrderDate('2026-12-03T10:00:00Z'));
  });

  it('una fila por pedido del papel, ni más ni menos', () => {
    montar();
    expect(filas()).toHaveLength(4);
    expect(screen.getAllByTestId('order-status')).toHaveLength(4);
  });
});

// ── Leyenda ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('OrdersList · leyenda', () => {
  it('debajo de la tabla: lo marcado (con bandera) y lo nuevo', () => {
    montar();
    const tabla = screen.getByTestId('orders-table');
    const marcado = screen.getByText(T.legendFlagged);
    const nuevo = screen.getByText(T.legendNew);
    expect(antes(tabla, marcado)).toBe(true);
    expect(antes(marcado, nuevo)).toBe(true);
    expect(marcado.parentElement?.querySelector('svg') ?? marcado.querySelector('svg')).not.toBeNull();
  });
});

// ── Restricciones de los ficheros de salida ──────────────────────────────────────────────────────────────────

const cssFiles = import.meta.glob('./OrdersList.module.css', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const css = cssFiles['./OrdersList.module.css'];
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('OrdersList.tsx · restricciones del fuente', () => {
  it('importa filtro y orden de lib/orders y los textos de lib/orders-texts, sin reimplementarlos', () => {
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/orders['"]/);
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/orders-texts['"]/);
    expect(source).toContain('filterOrders');
    expect(source).toContain('sortOrders');
    expect(source).toContain('ORDERS_TEXTS');
    expect(source).toContain('formatOrderDate');
    expect(source).toContain('formatOrderMoney');
    expect(source).toContain('ORDER_STATUS_LABEL');
    expect(source).toContain('ORDER_STATUS_TONE');
    expect(source).not.toMatch(/Intl\.(NumberFormat|DateTimeFormat)|toLocale(Date|String|Time)/);
  });

  it('ningún literal visible a mano: los textos de ORDERS_TEXTS no aparecen entre comillas ni como texto de JSX', () => {
    const literales = (Object.values(T) as unknown[]).filter((v): v is string => typeof v === 'string' && v.length > 3);
    for (const v of literales) {
      expect(source, `«${v}» está escrito a mano`).not.toContain(`'${v}'`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`"${v}"`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`>${v}<`);
    }
    for (const v of Object.values(ORDER_STATUS_LABEL)) {
      expect(source).not.toContain(`'${v}'`);
      expect(source).not.toContain(`"${v}"`);
    }
  });

  it('solo useState y useMemo, sin red, sin almacenamiento, sin any, sin console ni diálogos del navegador', () => {
    expect(source).not.toMatch(/\buse(Effect|LayoutEffect|Ref|Callback|Reducer|Context|Transition|Deferred\w*)\b/);
    expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|supabase|localStorage|sessionStorage/);
    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
    expect(source).not.toMatch(/:\s*any\b|<any>|\bas any\b/);
    expect(source).not.toMatch(/\bconsole\./);
    expect(source).not.toMatch(/window\.(prompt|alert|confirm)|\b(prompt|alert|confirm)\(/);
    expect(source).not.toMatch(/Rinworld|Ringworld/);
  });

  it('no usa iconos de fuente ti ti-*', () => {
    expect(source).not.toMatch(/\bti ti-|className=["'`][^"'`]*\bti-/);
  });

  it('exporta OrdersList y OrdersListProps con la interfaz de la tarea', () => {
    expect(source).toMatch(/export interface OrdersListProps/);
    expect(source).toMatch(/export function OrdersList\(/);
    for (const campo of ['orders: Order[]', 'newIds: ReadonlySet<string>', 'flaggedIds: ReadonlySet<string>', 'loading: boolean', 'error: string | null', 'onOpen: (orderId: string) => void']) {
      expect(source).toContain(campo);
    }
  });
});

describe('OrdersList.module.css · restricciones del estilo', () => {
  it('el fichero existe', () => {
    expect(css, 'falta app/src/screens/orders/OrdersList.module.css').toBeTruthy();
  });

  it('ni un color literal: ni hex, ni rgb(), ni rgba(), ni hsl()', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio.length).toBeGreaterThan(200);
    expect(limpio).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(limpio).not.toMatch(/\b(rgb|rgba|hsl|hsla)\s*\(/i);
    expect(limpio).toMatch(/var\(--bw-/);
  });

  it('scroll: la pantalla (.screen) lleva el suyo con flex 1, min-height 0 y --bw-screen-pad; la tabla solo overflow-x; sin overflow-y ni max-height', () => {
    const limpio = sinComentarios(css ?? '');
    const reglas = [...limpio.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), cuerpo: m[2]! }));
    const screenRule = reglas.find((r) => r.sel === '.screen');
    expect(screenRule, 'falta .screen').toBeTruthy();
    expect(screenRule!.cuerpo).toMatch(/overflow\s*:\s*auto/);
    expect(screenRule!.cuerpo).toMatch(/flex\s*:\s*1\b/);
    expect(screenRule!.cuerpo).toMatch(/min-height\s*:\s*0\b/);
    expect(screenRule!.cuerpo).toMatch(/padding\s*:\s*var\(--bw-screen-pad\)/);
    // Ninguna otra regla hace scroll en ambos ejes.
    for (const r of reglas) {
      if (r.sel !== '.screen') expect(r.cuerpo, `«${r.sel}»`).not.toMatch(/\boverflow\s*:\s*(auto|scroll)/);
    }
    expect(limpio).toMatch(/overflow-x:\s*auto/);
    expect(limpio).not.toMatch(/overflow-y\s*:/);
    expect(limpio).not.toMatch(/max-height\s*:/);
  });

  it('la fila nueva lleva la marca azul inset 3px en la primera celda', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/box-shadow:\s*inset\s+3px\s+0\s+0\s+var\(--bw-calibration-blue\)/);
  });

  it('usa los tokens del aprobado: latón del eyebrow, azul de calibración, mono y cursor pointer', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toContain('var(--bw-brass)');
    expect(limpio).toContain('var(--bw-calibration-blue)');
    expect(limpio).toContain('var(--bw-font-mono)');
    expect(limpio).toMatch(/cursor:\s*pointer/);
    expect(limpio).toMatch(/text-align:\s*right/);
  });
});
