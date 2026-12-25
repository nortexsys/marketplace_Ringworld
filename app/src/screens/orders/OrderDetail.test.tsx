import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrderDetail, type OrderCheckView, type OrderDetailProps } from './OrderDetail';
import source from './OrderDetail.tsx?raw';
import tokens from '../../styles/tokens.css?raw';
import {
  ATTACHMENT_KIND_LABEL,
  ORDER_STATUS_LABEL,
  eventLabel,
  type AttachmentKind,
  type Order,
  type OrderAttachment,
  type OrderEvent,
  type OrderStatus,
  type OrderTerms,
} from '../../lib/orders';
import {
  ORDER_DETAIL_TEXTS as T,
  ORDERS_TEXTS,
  formatOrderCreated,
  formatOrderDateTime,
  formatOrderMoney,
} from '../../lib/orders-texts';

/**
 * CONTRATO DE ACEPTACIÓN · `OrderDetail` (PED-02 · Ficha del pedido, `harness/tasks/PED-02.json`;
 * `add-purchase-orders` 4.2). Escrito por Claude Sonnet 5.5 antes de la corrida del arnés (CLAUDE.md §3); el Coder
 * no lo ve. Aserta lo que `component_api` fija (data-testid, roles, aria, orden, callbacks) con los literales de
 * `ORDER_DETAIL_TEXTS`, `ORDER_STATUS_LABEL`, `ATTACHMENT_KIND_LABEL`, `eventLabel` y los formateadores
 * importados, y las restricciones de los dos ficheros de salida. El CSS se lee con `import.meta.glob`: si
 * `OrderDetail.module.css` no existe, los tests del CSS fallan.
 */

// ── Datos de prueba ──────────────────────────────────────────────────────────────────────────────────────────

function condiciones(over: Partial<OrderTerms> = {}): OrderTerms {
  return {
    unitPrice: 4.85,
    currency: 'EUR',
    unit: null,
    leadTimeDays: 14,
    shippingCost: 12.5,
    shippingCostCurrency: 'USD',
    notes: 'Entregar por la puerta trasera',
    ...over,
  };
}

function pedido(over: Partial<Order> = {}): Order {
  return {
    id: 'ped-1',
    origin: 'OFERTA',
    role: 'CLIENTE',
    customerOrgId: 'org-cliente',
    supplierOrgId: 'org-proveedor',
    counterpartyId: 'org-proveedor',
    counterpartyName: 'Nordwälz Lager',
    counterpartyCountry: 'DE',
    circleId: null,
    circleName: null,
    partNumber: '6205-2RS',
    brand: 'NSK',
    quantity: 10,
    status: 'EN_CURSO',
    customerOrderNumber: 'PO-1001',
    shipmentNumber: null,
    returnNumber: null,
    createdAt: '2026-12-01T09:14:00Z',
    statusChangedAt: '2026-12-01T09:14:00Z',
    attachmentCount: 0,
    terms: condiciones(),
    amount: 48.5,
    ...over,
  };
}

const MI_EMPRESA = 'Rodamientos García SA';

function adjunto(
  id: string,
  kind: AttachmentKind,
  nombre: string | null,
  createdAt = '2026-12-02T08:05:00Z',
  voidedAt: string | null = null,
): OrderAttachment {
  return {
    id,
    kind,
    storagePath: `ped-1/${id}`,
    byteSize: 1234,
    createdAt,
    voidedAt,
    meta: nombre === null ? null : { name: nombre, type: 'application/pdf' },
  };
}

function evento(id: string, ev: string, occurredAt: string, over: Partial<OrderEvent> = {}): OrderEvent {
  return {
    id,
    event: ev,
    occurredAt,
    data: {},
    actorName: 'Ana Ruiz',
    actorOrgId: 'org-cliente',
    actorOrgName: MI_EMPRESA,
    ...over,
  };
}

function montar(over: Partial<OrderDetailProps> = {}) {
  const props: OrderDetailProps = {
    order: pedido(),
    ownOrgName: MI_EMPRESA,
    events: [],
    attachments: [],
    check: { state: 'none' },
    busy: false,
    error: null,
    onBack: vi.fn(),
    onSaveNumber: vi.fn(),
    onDeliver: vi.fn(),
    onCancel: vi.fn(),
    onReturn: vi.fn(),
    onAttach: vi.fn(),
    onDownload: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<OrderDetail {...props} />);
  return { ...utils, user, props };
}

const ficha = () => screen.getByTestId('order-detail');
const prov = (over: Partial<Order> = {}) => pedido({ role: 'PROVEEDOR', counterpartyName: 'Rodamientos Ibéricos', ...over });

/** El `<dd>` que acompaña a la etiqueta `etiqueta` de la tarjeta «Pedido». */
function valor(etiqueta: string): HTMLElement {
  const dt = within(ficha()).getByText(etiqueta, { selector: 'dt' });
  const dd = dt.nextElementSibling;
  if (!dd || dd.tagName !== 'DD') throw new Error(`Tras «${etiqueta}» no hay un <dd>`);
  return dd as HTMLElement;
}

/** El contenedor de la miga: el ancestro más alto del botón «Pedidos» que aún no contiene el título. */
function miga(): HTMLElement {
  const h1 = screen.getByRole('heading', { level: 1 });
  let el = screen.getByTestId('order-back') as HTMLElement;
  while (el.parentElement && !el.parentElement.contains(h1)) el = el.parentElement;
  return el;
}

const filaNumero = (cual: 'customer' | 'shipment') => screen.getByTestId(`order-number-${cual}`);
const botonGuardar = (cual: 'customer' | 'shipment') => within(filaNumero(cual)).getByRole('button', { name: T.save });
const campoNumero = (cual: 'customer' | 'shipment') =>
  within(filaNumero(cual)).getByLabelText(cual === 'customer' ? T.customerOrderNumber : T.shipmentNumber) as HTMLInputElement;

/** El `role=dialog` abierto, comprobando que el testid del diálogo es él, lo contiene o está dentro. */
function dialogo(testid: string): HTMLElement {
  const d = screen.getByRole('dialog');
  const t = screen.getByTestId(testid);
  expect(d === t || d.contains(t) || t.contains(d), `«${testid}» no es el diálogo ni está con él`).toBe(true);
  return d;
}

const archivo = (nombre = 'doc.pdf', tipo = 'application/pdf') => new File(['x'], nombre, { type: tipo });

afterEach(() => {
  vi.restoreAllMocks();
});

// ── (1) Miga y (2) cabecera ──────────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · raíz y miga', () => {
  it('la raíz es un <section data-testid=order-detail>', () => {
    montar();
    expect(ficha().tagName).toBe('SECTION');
  });

  it('la miga: botón order-back con el texto back, de tipo button, antes del título', () => {
    montar();
    const volver = screen.getByTestId('order-back');
    expect(volver.tagName).toBe('BUTTON');
    expect(volver).toHaveAttribute('type', 'button');
    expect(volver.textContent).toBe(T.back);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(Boolean(volver.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('pulsar la miga llama onBack una vez', async () => {
    const { user, props } = montar();
    await user.click(screen.getByTestId('order-back'));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('la miga lleva un «/» y el papel: breadcrumbCustomer si soy cliente', () => {
    montar({ order: pedido({ role: 'CLIENTE' }) });
    const m = miga();
    expect(m.textContent).toContain('/');
    expect(m.textContent).toContain(T.breadcrumbCustomer);
    expect(m.textContent).not.toContain(T.breadcrumbSupplier);
  });

  it('la miga lleva breadcrumbSupplier si soy proveedor', () => {
    montar({ order: prov() });
    const m = miga();
    expect(m.textContent).toContain('/');
    expect(m.textContent).toContain(T.breadcrumbSupplier);
    expect(m.textContent).not.toContain(T.breadcrumbCustomer);
  });
});

describe('OrderDetail · cabecera', () => {
  it('un único h1 con title(customerOrderNumber)', () => {
    montar({ order: pedido({ customerOrderNumber: 'PO-77-118' }) });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(T.title('PO-77-118'));
  });

  it('sin número de pedido el título dice «Pedido sin número» (el del texto)', () => {
    montar({ order: pedido({ customerOrderNumber: null }) });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(T.title(null));
  });

  it.each(['EN_CURSO', 'ENTREGADO', 'CANCELADO', 'DEVUELTO'] as OrderStatus[])(
    'el estado %s se pinta en order-status con su etiqueta',
    (status) => {
      montar({ order: pedido({ status }) });
      const s = screen.getByTestId('order-status');
      expect(s.tagName).toBe('SPAN');
      expect(s.textContent).toBe(ORDER_STATUS_LABEL[status]);
    },
  );

  it('el ámbito es el nombre del círculo si lo hay', () => {
    montar({ order: pedido({ circleId: 'ci-sur', circleName: 'Sur' }) });
    expect(within(ficha()).getByText('Sur')).toBeInTheDocument();
    expect(within(ficha()).queryByText(ORDERS_TEXTS.scopeMarket)).toBeNull();
  });

  it('un círculo sin nombre visible dice scopeCircleUnknown', () => {
    montar({ order: pedido({ circleId: 'ci-viejo', circleName: null }) });
    expect(within(ficha()).getByText(ORDERS_TEXTS.scopeCircleUnknown)).toBeInTheDocument();
    expect(within(ficha()).queryByText(ORDERS_TEXTS.scopeMarket)).toBeNull();
  });

  it('un pedido sin círculo dice scopeMarket', () => {
    montar({ order: pedido({ circleId: null, circleName: null }) });
    expect(within(ficha()).getByText(ORDERS_TEXTS.scopeMarket)).toBeInTheDocument();
    expect(within(ficha()).queryByText(ORDERS_TEXTS.scopeCircleUnknown)).toBeNull();
  });

  it('el origen: originOffer para una oferta y originDirect para un pedido directo, y solo uno', () => {
    const { unmount } = montar({ order: pedido({ origin: 'OFERTA' }) });
    expect(within(ficha()).getByText(T.originOffer)).toBeInTheDocument();
    expect(within(ficha()).queryByText(T.originDirect)).toBeNull();
    unmount();
    montar({ order: pedido({ origin: 'DIRECTO' }) });
    expect(within(ficha()).getByText(T.originDirect)).toBeInTheDocument();
    expect(within(ficha()).queryByText(T.originOffer)).toBeNull();
  });

  it('soy cliente: «Proveedor: …» y la fecha de creación en el mismo párrafo, en ese orden', () => {
    montar({ order: pedido({ role: 'CLIENTE', counterpartyName: 'Nordwälz Lager' }) });
    const { fecha, hora } = formatOrderCreated('2026-12-01T09:14:00Z');
    const p = screen.getAllByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes(T.supplier('Nordwälz Lager')))[0]!;
    const texto = p.textContent ?? '';
    expect(texto).toContain(T.createdAt(fecha, hora));
    expect(texto.indexOf(T.supplier('Nordwälz Lager'))).toBeLessThan(texto.indexOf(T.createdAt(fecha, hora)));
    expect(ficha().textContent).not.toContain(T.customer('Nordwälz Lager'));
  });

  it('soy proveedor: «Cliente: …» y la fecha de creación', () => {
    montar({ order: prov({ counterpartyName: 'Rodamientos Ibéricos' }) });
    const { fecha, hora } = formatOrderCreated('2026-12-01T09:14:00Z');
    const p = screen.getAllByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes(T.customer('Rodamientos Ibéricos')))[0]!;
    expect(p.textContent).toContain(T.createdAt(fecha, hora));
    expect(ficha().textContent).not.toContain(T.supplier('Rodamientos Ibéricos'));
  });
});

// ── (3) Avisos de la comprobación ────────────────────────────────────────────────────────────────────────────

const AVISOS = ['order-check-unavailable', 'order-flag-mismatch', 'order-flag-stale', 'order-freshness-unknown'];
const hechoOk = (matches: boolean, freshness: 'ok' | 'anterior' | 'sin-registro'): OrderCheckView => ({
  state: 'done',
  result: { matches, freshness },
});

describe('OrderDetail · avisos de la comprobación del proveedor', () => {
  it('check none: ningún aviso y ningún role=alert', () => {
    montar({ check: { state: 'none' } });
    for (const id of AVISOS) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    expect(screen.queryAllByRole('note')).toHaveLength(0);
  });

  it('check unreadable: un role=alert con su texto y nada más', () => {
    montar({ order: prov(), check: { state: 'unreadable' } });
    const n = screen.getByTestId('order-unreadable');
    expect(n).toHaveAttribute('role', 'alert');
    expect(n).toHaveTextContent(T.unreadable);
    expect(n).toHaveTextContent(T.unreadableBody);
    for (const id of AVISOS) expect(screen.queryByTestId(id)).toBeNull();
  });

  it('check unavailable: un role=note con checkUnavailable y nada más', () => {
    montar({ check: { state: 'unavailable' } });
    const n = screen.getByTestId('order-check-unavailable');
    expect(n).toHaveAttribute('role', 'note');
    expect(n).toHaveTextContent(T.checkUnavailable);
    expect(screen.getAllByRole('note')).toHaveLength(1);
    for (const id of AVISOS.filter((x) => x !== 'order-check-unavailable')) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('done, coincide y frescura ok: sin avisos', () => {
    montar({ check: hechoOk(true, 'ok') });
    for (const id of AVISOS) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('done con matches false: role=alert con flagMismatch en un elemento propio y el cuerpo con el círculo', () => {
    montar({ order: prov({ circleId: 'ci-norte', circleName: 'Norte' }), check: hechoOk(false, 'ok') });
    const a = screen.getByTestId('order-flag-mismatch');
    expect(a).toHaveAttribute('role', 'alert');
    expect(within(a).getByText(T.flagMismatch)).toBeInTheDocument();
    expect(a.textContent).toContain(T.flagMismatchBody('Norte'));
    expect(screen.queryByTestId('order-flag-stale')).toBeNull();
    expect(screen.queryByTestId('order-freshness-unknown')).toBeNull();
  });

  it('el cuerpo del aviso de precio usa scopeCircleUnknown si no hay nombre de círculo', () => {
    montar({ order: prov({ circleId: null, circleName: null }), check: hechoOk(false, 'ok') });
    expect(screen.getByTestId('order-flag-mismatch').textContent).toContain(
      T.flagMismatchBody(ORDERS_TEXTS.scopeCircleUnknown),
    );
  });

  it('freshness anterior: role=alert con flagStale en un elemento propio y flagStaleBody', () => {
    montar({ order: prov(), check: hechoOk(true, 'anterior') });
    const a = screen.getByTestId('order-flag-stale');
    expect(a).toHaveAttribute('role', 'alert');
    expect(within(a).getByText(T.flagStale)).toBeInTheDocument();
    expect(a.textContent).toContain(T.flagStaleBody);
    expect(screen.queryByTestId('order-flag-mismatch')).toBeNull();
    expect(screen.queryByTestId('order-freshness-unknown')).toBeNull();
  });

  it('freshness sin-registro: role=note con freshnessUnknown, no es una alerta', () => {
    montar({ order: prov(), check: hechoOk(true, 'sin-registro') });
    const n = screen.getByTestId('order-freshness-unknown');
    expect(n).toHaveAttribute('role', 'note');
    expect(n).toHaveTextContent(T.freshnessUnknown);
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('combinación: no coincide y es anterior → las dos alertas, y ninguna nota', () => {
    montar({ order: prov({ circleName: 'Norte', circleId: 'ci' }), check: hechoOk(false, 'anterior') });
    expect(screen.getByTestId('order-flag-mismatch')).toBeInTheDocument();
    expect(screen.getByTestId('order-flag-stale')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(screen.queryByTestId('order-freshness-unknown')).toBeNull();
  });

  it('combinación: no coincide y sin registro → alerta de precio y nota de frescura', () => {
    montar({ order: prov(), check: hechoOk(false, 'sin-registro') });
    expect(screen.getByTestId('order-flag-mismatch')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('order-freshness-unknown')).toHaveAttribute('role', 'note');
    expect(screen.queryByTestId('order-flag-stale')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('los avisos van antes de la rejilla de tarjetas (antes de «Pedido»)', () => {
    montar({ order: prov(), check: hechoOk(false, 'ok') });
    const aviso = screen.getByTestId('order-flag-mismatch');
    const tarjeta = within(ficha()).getByText(T.sectionOrder);
    expect(Boolean(aviso.compareDocumentPosition(tarjeta) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});

// ── (4a) Condiciones ─────────────────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · tarjeta «Pedido»: condiciones', () => {
  it('lleva el título sectionOrder y las siete etiquetas como <dt> de una <dl>', () => {
    montar();
    expect(within(ficha()).getByText(T.sectionOrder)).toBeInTheDocument();
    for (const k of [T.reference, T.quantity, T.unitPrice, T.amount, T.shipping, T.leadTime, T.notes]) {
      const dt = within(ficha()).getByText(k, { selector: 'dt' });
      expect(dt.closest('dl')).not.toBeNull();
    }
  });

  it('referencia: partNumber y marca, cada uno en su elemento', () => {
    montar({ order: pedido({ partNumber: '22210E', brand: 'SKF' }) });
    const dd = valor(T.reference);
    expect(within(dd).getByText('22210E')).toBeInTheDocument();
    expect(within(dd).getByText('SKF')).toBeInTheDocument();
  });

  it('cantidad: el número tal cual, o «—» si no hay', () => {
    const { unmount } = montar({ order: pedido({ quantity: 120 }) });
    expect(valor(T.quantity).textContent).toBe('120');
    unmount();
    montar({ order: pedido({ quantity: null }) });
    expect(valor(T.quantity).textContent).toBe(T.none);
  });

  it('precio unitario con formatOrderMoney y un candado <svg aria-hidden>', () => {
    montar({ order: pedido({ terms: condiciones({ unitPrice: 4.85, currency: 'EUR' }) }) });
    const dd = valor(T.unitPrice);
    expect(dd.textContent).toContain(formatOrderMoney(4.85, 'EUR'));
    const svg = dd.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('importe con la divisa de las condiciones', () => {
    montar({ order: pedido({ amount: 48.5, terms: condiciones({ currency: 'USD' }) }) });
    expect(valor(T.amount).textContent).toBe(formatOrderMoney(48.5, 'USD'));
  });

  it('transporte con su propia divisa', () => {
    montar({ order: pedido({ terms: condiciones({ shippingCost: 12.5, shippingCostCurrency: 'USD' }) }) });
    expect(valor(T.shipping).textContent).toBe(formatOrderMoney(12.5, 'USD'));
  });

  it('plazo con leadTimeDays, en singular y plural; sin plazo, «—»', () => {
    const { unmount } = montar({ order: pedido({ terms: condiciones({ leadTimeDays: 14 }) }) });
    expect(valor(T.leadTime).textContent).toBe(T.leadTimeDays(14));
    unmount();
    const o2 = montar({ order: pedido({ terms: condiciones({ leadTimeDays: 1 }) }) });
    expect(valor(T.leadTime).textContent).toBe(T.leadTimeDays(1));
    o2.unmount();
    montar({ order: pedido({ terms: condiciones({ leadTimeDays: null }) }) });
    expect(valor(T.leadTime).textContent).toBe(T.none);
  });

  it('nota: el texto, o «—» si no hay', () => {
    const { unmount } = montar({ order: pedido({ terms: condiciones({ notes: 'Con prisa' }) }) });
    expect(valor(T.notes).textContent).toBe('Con prisa');
    unmount();
    montar({ order: pedido({ terms: condiciones({ notes: null }) }) });
    expect(valor(T.notes).textContent).toBe(T.none);
  });

  it('un transporte sin importe vale «—»', () => {
    montar({ order: pedido({ terms: condiciones({ shippingCost: null, shippingCostCurrency: null }) }) });
    expect(valor(T.shipping).textContent).toBe(T.none);
  });

  it('con terms null: precio, importe, transporte, plazo y nota valen «—»; referencia y cantidad siguen', () => {
    montar({ order: pedido({ terms: null, amount: null, quantity: 7, partNumber: 'NU216', brand: 'FAG' }) });
    for (const k of [T.unitPrice, T.amount, T.shipping, T.leadTime, T.notes]) {
      expect(valor(k).textContent, k).toBe(T.none);
    }
    expect(valor(T.quantity).textContent).toBe('7');
    expect(within(valor(T.reference)).getByText('NU216')).toBeInTheDocument();
  });

  it('con terms null el precio unitario es solo «—»', () => {
    montar({ order: pedido({ terms: null, amount: null }) });
    expect(valor(T.unitPrice).textContent).toBe(T.none);
  });
});

// ── (4b) Números ─────────────────────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · tarjeta «Números»', () => {
  it('lleva sectionNumbers, las dos filas y numbersHint', () => {
    montar();
    expect(within(ficha()).getByText(T.sectionNumbers)).toBeInTheDocument();
    expect(filaNumero('customer')).toBeInTheDocument();
    expect(filaNumero('shipment')).toBeInTheDocument();
    expect(within(ficha()).getByText(T.numbersHint)).toBeInTheDocument();
  });

  it('cliente EN_CURSO: su fila es editable, con label, maxLength 64, valor actual y placeholder', () => {
    montar({ order: pedido({ role: 'CLIENTE', customerOrderNumber: 'PO-1001' }) });
    const c = campoNumero('customer');
    expect(c.tagName).toBe('INPUT');
    expect(c.maxLength).toBe(64);
    expect(c.value).toBe('PO-1001');
    expect(c).toHaveAttribute('placeholder', T.customerNumberPlaceholder);
    expect(within(filaNumero('customer')).getByRole('textbox')).toBe(c);
  });

  it('cliente EN_CURSO: la fila del envío (ajena) solo lee: valor o notSet, sin campo ni botón', () => {
    const { unmount } = montar({ order: pedido({ role: 'CLIENTE', shipmentNumber: 'ALB-1' }) });
    expect(within(filaNumero('shipment')).queryByRole('textbox')).toBeNull();
    expect(within(filaNumero('shipment')).queryByRole('button')).toBeNull();
    expect(filaNumero('shipment').textContent).toContain('ALB-1');
    unmount();
    montar({ order: pedido({ role: 'CLIENTE', shipmentNumber: null }) });
    expect(filaNumero('shipment').textContent).toContain(T.notSet);
  });

  it('proveedor EN_CURSO: edita el Envío número (placeholder propio) y el Nº de pedido es de solo lectura', () => {
    montar({ order: prov({ shipmentNumber: 'ALB-9', customerOrderNumber: 'PO-5' }) });
    const e = campoNumero('shipment');
    expect(e.maxLength).toBe(64);
    expect(e.value).toBe('ALB-9');
    expect(e).toHaveAttribute('placeholder', T.shipmentNumberPlaceholder);
    expect(within(filaNumero('customer')).queryByRole('textbox')).toBeNull();
    expect(within(filaNumero('customer')).queryByRole('button')).toBeNull();
    expect(filaNumero('customer').textContent).toContain('PO-5');
  });

  it('proveedor: el Nº de pedido ajeno vacío dice notSet', () => {
    montar({ order: prov({ customerOrderNumber: null }) });
    expect(filaNumero('customer').textContent).toContain(T.notSet);
  });

  it.each(['ENTREGADO', 'CANCELADO', 'DEVUELTO'] as OrderStatus[])(
    'fuera de En curso (%s) no hay ningún campo de número editable, ni de cliente ni de proveedor',
    (status) => {
      const a = montar({ order: pedido({ role: 'CLIENTE', status, customerOrderNumber: 'PO-1', shipmentNumber: 'S-1' }) });
      expect(within(filaNumero('customer')).queryByRole('textbox')).toBeNull();
      expect(within(filaNumero('shipment')).queryByRole('textbox')).toBeNull();
      expect(filaNumero('customer').textContent).toContain('PO-1');
      expect(filaNumero('shipment').textContent).toContain('S-1');
      a.unmount();
      montar({ order: prov({ status, customerOrderNumber: 'PO-1', shipmentNumber: 'S-1' }) });
      expect(within(filaNumero('customer')).queryByRole('textbox')).toBeNull();
      expect(within(filaNumero('shipment')).queryByRole('textbox')).toBeNull();
      expect(screen.queryByRole('button', { name: T.save })).toBeNull();
    },
  );

  it('fuera de En curso el propio sin poner dice notSet', () => {
    montar({ order: pedido({ role: 'CLIENTE', status: 'ENTREGADO', customerOrderNumber: null }) });
    expect(filaNumero('customer').textContent).toContain(T.notSet);
  });

  it('el botón Guardar es nativo, de tipo button, y está deshabilitado mientras no se cambie nada', () => {
    montar({ order: pedido({ customerOrderNumber: 'PO-1001' }) });
    const g = botonGuardar('customer');
    expect(g.tagName).toBe('BUTTON');
    expect(g).toHaveAttribute('type', 'button');
    expect(g).toBeDisabled();
  });

  it('con el número vacío, Guardar sigue deshabilitado aunque se escriba solo espacios', async () => {
    const { user } = montar({ order: pedido({ customerOrderNumber: null }) });
    expect(campoNumero('customer').value).toBe('');
    expect(botonGuardar('customer')).toBeDisabled();
    await user.type(campoNumero('customer'), '   ');
    expect(botonGuardar('customer')).toBeDisabled();
  });

  it('un valor que, recortado, es igual al actual no se puede guardar', async () => {
    const { user } = montar({ order: pedido({ customerOrderNumber: 'PO-1001' }) });
    await user.type(campoNumero('customer'), '  ');
    expect(campoNumero('customer').value).toBe('PO-1001  ');
    expect(botonGuardar('customer')).toBeDisabled();
  });

  it('borrar el número deja Guardar deshabilitado (no se guarda vacío)', async () => {
    const { user, props } = montar({ order: pedido({ customerOrderNumber: 'PO-1001' }) });
    await user.clear(campoNumero('customer'));
    expect(botonGuardar('customer')).toBeDisabled();
    expect(props.onSaveNumber).not.toHaveBeenCalled();
  });

  it('cliente: escribir uno nuevo habilita Guardar y llama onSaveNumber con el campo del cliente y el valor recortado', async () => {
    const { user, props } = montar({ order: pedido({ customerOrderNumber: 'PO-1001' }) });
    await user.clear(campoNumero('customer'));
    await user.type(campoNumero('customer'), '  PO-2002  ');
    expect(botonGuardar('customer')).toBeEnabled();
    await user.click(botonGuardar('customer'));
    expect(props.onSaveNumber).toHaveBeenCalledTimes(1);
    expect(props.onSaveNumber).toHaveBeenCalledWith('customer_order_number', 'PO-2002');
  });

  it('proveedor sin envío: escribir el Envío número y guardar llama con shipment_number', async () => {
    const { user, props } = montar({ order: prov({ shipmentNumber: null }) });
    expect(botonGuardar('shipment')).toBeDisabled();
    await user.type(campoNumero('shipment'), 'ALB-88231');
    await user.click(botonGuardar('shipment'));
    expect(props.onSaveNumber).toHaveBeenCalledTimes(1);
    expect(props.onSaveNumber).toHaveBeenCalledWith('shipment_number', 'ALB-88231');
  });

  it('con busy, Guardar está deshabilitado aunque haya un valor nuevo', async () => {
    const { user } = montar({ order: pedido({ customerOrderNumber: 'PO-1' }), busy: true });
    await user.type(campoNumero('customer'), 'X');
    expect(botonGuardar('customer')).toBeDisabled();
  });

  it('el número de devolución solo aparece si existe, como fila de solo lectura', () => {
    const { unmount } = montar({ order: pedido({ status: 'DEVUELTO', returnNumber: null }) });
    expect(within(ficha()).queryByText(T.returnNumber)).toBeNull();
    unmount();
    montar({ order: pedido({ status: 'DEVUELTO', returnNumber: 'DEV-2026-031' }) });
    const etiqueta = within(ficha()).getByText(T.returnNumber);
    expect(etiqueta.parentElement?.textContent).toContain('DEV-2026-031');
    expect(within(etiqueta.parentElement as HTMLElement).queryByRole('textbox')).toBeNull();
  });
});

// ── (4c) Acciones ────────────────────────────────────────────────────────────────────────────────────────────

const sinAcciones = () => {
  expect(screen.queryByTestId('order-deliver')).toBeNull();
  expect(screen.queryByTestId('order-cancel')).toBeNull();
  expect(screen.queryByTestId('order-return')).toBeNull();
};

describe('OrderDetail · tarjeta «Acciones»', () => {
  it('lleva el título sectionActions', () => {
    montar();
    expect(within(ficha()).getByText(T.sectionActions)).toBeInTheDocument();
  });

  it('cliente EN_CURSO: solo «Cancelar pedido» (de peligro, tipo button); ni entregar ni devolver ni solo lectura', () => {
    montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    const c = screen.getByTestId('order-cancel');
    expect(c.tagName).toBe('BUTTON');
    expect(c).toHaveAttribute('type', 'button');
    expect(c.textContent).toBe(T.cancelOrder);
    expect(screen.queryByTestId('order-deliver')).toBeNull();
    expect(screen.queryByTestId('order-return')).toBeNull();
    expect(within(ficha()).queryByText(T.readOnly)).toBeNull();
    expect(within(ficha()).queryByText(T.deliverNeedsShipment)).toBeNull();
  });

  it('proveedor EN_CURSO con envío: «Marcar entregado» habilitado y «Cancelar pedido»; sin el aviso de envío', () => {
    montar({ order: prov({ shipmentNumber: 'ALB-1' }) });
    const d = screen.getByTestId('order-deliver');
    expect(d.tagName).toBe('BUTTON');
    expect(d).toHaveAttribute('type', 'button');
    expect(d.textContent).toBe(T.markDelivered);
    expect(d).toBeEnabled();
    expect(screen.getByTestId('order-cancel')).toBeInTheDocument();
    expect(screen.queryByTestId('order-return')).toBeNull();
    expect(within(ficha()).queryByText(T.deliverNeedsShipment)).toBeNull();
    expect(within(ficha()).queryByText(T.readOnly)).toBeNull();
  });

  it('pulsar «Marcar entregado» llama onDeliver una vez', async () => {
    const { user, props } = montar({ order: prov({ shipmentNumber: 'ALB-1' }) });
    await user.click(screen.getByTestId('order-deliver'));
    expect(props.onDeliver).toHaveBeenCalledTimes(1);
  });

  it('proveedor EN_CURSO sin envío: «Marcar entregado» está, deshabilitado, y debajo deliverNeedsShipment', async () => {
    const { user, props } = montar({ order: prov({ shipmentNumber: null }) });
    const d = screen.getByTestId('order-deliver');
    expect(d).toBeDisabled();
    expect(within(ficha()).getByText(T.deliverNeedsShipment)).toBeInTheDocument();
    expect(screen.getByTestId('order-cancel')).toBeInTheDocument();
    await user.click(d);
    expect(props.onDeliver).not.toHaveBeenCalled();
  });

  it('el texto de envío necesario va después del botón de entregar', () => {
    montar({ order: prov({ shipmentNumber: null }) });
    const d = screen.getByTestId('order-deliver');
    const t = within(ficha()).getByText(T.deliverNeedsShipment);
    expect(Boolean(d.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('con busy, «Marcar entregado» queda deshabilitado aunque haya envío', () => {
    montar({ order: prov({ shipmentNumber: 'ALB-1' }), busy: true });
    expect(screen.getByTestId('order-deliver')).toBeDisabled();
  });

  it('proveedor ENTREGADO: solo «Registrar devolución»', () => {
    montar({ order: prov({ status: 'ENTREGADO', shipmentNumber: 'ALB-1' }) });
    const r = screen.getByTestId('order-return');
    expect(r.tagName).toBe('BUTTON');
    expect(r).toHaveAttribute('type', 'button');
    expect(r.textContent).toBe(T.registerReturn);
    expect(screen.queryByTestId('order-deliver')).toBeNull();
    expect(screen.queryByTestId('order-cancel')).toBeNull();
    expect(within(ficha()).queryByText(T.readOnly)).toBeNull();
  });

  it('cliente ENTREGADO: sin acciones y «Solo lectura»', () => {
    montar({ order: pedido({ role: 'CLIENTE', status: 'ENTREGADO' }) });
    sinAcciones();
    expect(within(ficha()).getByText(T.readOnly)).toBeInTheDocument();
  });

  it.each(['CANCELADO', 'DEVUELTO'] as OrderStatus[])('%s: sin acciones y «Solo lectura», sea cual sea el papel', (status) => {
    const a = montar({ order: pedido({ role: 'CLIENTE', status }) });
    sinAcciones();
    expect(within(ficha()).getByText(T.readOnly)).toBeInTheDocument();
    a.unmount();
    montar({ order: prov({ status, shipmentNumber: 'ALB-1' }) });
    sinAcciones();
    expect(within(ficha()).getByText(T.readOnly)).toBeInTheDocument();
  });
});

// ── (6) Diálogo de cancelar ──────────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · diálogo de cancelar', () => {
  it('está cerrado al principio', () => {
    montar();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('order-cancel-dialog')).toBeNull();
  });

  it('«Cancelar pedido» lo abre: role=dialog aria-modal, nombre accesible = cancelTitle, con el cuerpo', async () => {
    const { user, props } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    const d = dialogo('order-cancel-dialog');
    expect(d).toHaveAttribute('aria-modal', 'true');
    const titulo = document.getElementById(d.getAttribute('aria-labelledby') ?? '') as HTMLElement;
    expect(titulo?.textContent).toBe(T.cancelTitle);
    expect(titulo.id).not.toBe('');
    expect(d).toHaveAttribute('aria-labelledby', titulo.id);
    expect(screen.getByRole('dialog', { name: T.cancelTitle })).toBe(d);
    expect(within(d).getByText(T.cancelBody)).toBeInTheDocument();
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it('lleva «Volver» y el botón de confirmar con testid order-cancel-confirm y el texto cancelOrder', async () => {
    const { user } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    const d = dialogo('order-cancel-dialog');
    const volver = within(d).getByRole('button', { name: T.dialogBack });
    expect(volver).toHaveAttribute('type', 'button');
    const ok = screen.getByTestId('order-cancel-confirm');
    expect(d.contains(ok)).toBe(true);
    expect(ok.textContent).toBe(T.cancelOrder);
    expect(ok).toHaveAttribute('type', 'button');
  });

  it('«Volver» cierra sin llamar onCancel', async () => {
    const { user, props } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    dialogo('order-cancel-dialog');
    await user.click(screen.getByRole('button', { name: T.dialogBack }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it('confirmar llama onCancel una vez y cierra el diálogo', async () => {
    const { user, props } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    await user.click(screen.getByTestId('order-cancel-confirm'));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape lo cierra sin cancelar', async () => {
    const { user, props } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    dialogo('order-cancel-dialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it('Escape con el diálogo cerrado no hace nada ni rompe', async () => {
    const { user, props } = montar();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(props.onBack).not.toHaveBeenCalled();
  });

  it('se puede volver a abrir tras cerrarlo', async () => {
    const { user } = montar();
    await user.click(screen.getByTestId('order-cancel'));
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('order-cancel'));
    expect(screen.getByRole('dialog', { name: T.cancelTitle })).toBeInTheDocument();
  });
});

// ── (7) Diálogo de devolución ────────────────────────────────────────────────────────────────────────────────

const devolucion = () => prov({ status: 'ENTREGADO', shipmentNumber: 'ALB-1' });

async function abrirDevolucion() {
  const m = montar({ order: devolucion() });
  await m.user.click(screen.getByTestId('order-return'));
  const d = dialogo('order-return-dialog');
  return { ...m, d };
}
const campoDevolucion = (d: HTMLElement) => within(d).getByLabelText(T.returnNumberLabel) as HTMLInputElement;
const confirmarDevolucion = () => screen.getByTestId('order-return-confirm');

describe('OrderDetail · diálogo de devolución', () => {
  it('está cerrado al principio', () => {
    montar({ order: devolucion() });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('order-return-dialog')).toBeNull();
  });

  it('«Registrar devolución» lo abre: role=dialog aria-modal, nombre = returnTitle, cuerpo y pista', async () => {
    const { d } = await abrirDevolucion();
    expect(d).toHaveAttribute('aria-modal', 'true');
    const titulo = document.getElementById(d.getAttribute('aria-labelledby') ?? '') as HTMLElement;
    expect(titulo?.textContent).toBe(T.returnTitle);
    expect(d).toHaveAttribute('aria-labelledby', titulo.id);
    expect(screen.getByRole('dialog', { name: T.returnTitle })).toBe(d);
    expect(within(d).getByText(T.returnBody)).toBeInTheDocument();
    expect(within(d).getByText(T.returnFileHint)).toBeInTheDocument();
  });

  it('el campo de número: label returnNumberLabel, maxLength 64, vacío y con placeholder', async () => {
    const { d } = await abrirDevolucion();
    const c = campoDevolucion(d);
    expect(c.maxLength).toBe(64);
    expect(c.value).toBe('');
    expect(c).toHaveAttribute('placeholder', T.returnNumberPlaceholder);
  });

  it('el campo de fichero: etiqueta returnFileLabel, botón «Elegir fichero» y un input file oculto', async () => {
    const { d } = await abrirDevolucion();
    expect(within(d).getByText(T.returnFileLabel)).toBeInTheDocument();
    const boton = within(d).getByRole('button', { name: T.chooseFile });
    expect(boton).toHaveAttribute('type', 'button');
    const input = screen.getByTestId('order-return-file') as HTMLInputElement;
    expect(input.tagName).toBe('INPUT');
    expect(input.type).toBe('file');
    expect(input.hidden).toBe(true);
    expect(d.contains(input)).toBe(true);
  });

  it('«Elegir fichero» abre el selector: hace click() sobre el input oculto', async () => {
    const { d, user } = await abrirDevolucion();
    const espia = vi.spyOn(HTMLInputElement.prototype, 'click');
    await user.click(within(d).getByRole('button', { name: T.chooseFile }));
    const tocados = espia.mock.contexts.filter((c) => (c as HTMLElement).dataset?.testid === 'order-return-file');
    expect(tocados.length).toBeGreaterThanOrEqual(1);
  });

  it('el botón de registrar y «Volver» son nativos de tipo button; registrar empieza deshabilitado', async () => {
    const { d } = await abrirDevolucion();
    expect(within(d).getByRole('button', { name: T.dialogBack })).toHaveAttribute('type', 'button');
    const ok = confirmarDevolucion();
    expect(ok).toHaveAttribute('type', 'button');
    expect(ok.textContent).toBe(T.registerReturn);
    expect(ok).toBeDisabled();
  });

  it('solo con número no basta', async () => {
    const { d, user } = await abrirDevolucion();
    await user.type(campoDevolucion(d), 'DEV-1');
    expect(confirmarDevolucion()).toBeDisabled();
  });

  it('solo con fichero no basta, y se muestra su nombre', async () => {
    const { d, user } = await abrirDevolucion();
    await user.upload(screen.getByTestId('order-return-file'), archivo('albaran-dev.pdf'));
    expect(within(d).getByText('albaran-dev.pdf')).toBeInTheDocument();
    expect(confirmarDevolucion()).toBeDisabled();
  });

  it('número en blanco y fichero: sigue deshabilitado', async () => {
    const { d, user } = await abrirDevolucion();
    await user.type(campoDevolucion(d), '   ');
    await user.upload(screen.getByTestId('order-return-file'), archivo());
    expect(confirmarDevolucion()).toBeDisabled();
  });

  it('número y fichero habilitan; confirmar llama onReturn(número recortado, fichero) y cierra', async () => {
    const { d, user, props } = await abrirDevolucion();
    const f = archivo('dev.pdf');
    await user.type(campoDevolucion(d), '  DEV-2026-031  ');
    await user.upload(screen.getByTestId('order-return-file'), f);
    expect(confirmarDevolucion()).toBeEnabled();
    await user.click(confirmarDevolucion());
    expect(props.onReturn).toHaveBeenCalledTimes(1);
    expect(props.onReturn).toHaveBeenCalledWith('DEV-2026-031', f);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Volver» cierra sin llamar onReturn', async () => {
    const { d, user, props } = await abrirDevolucion();
    await user.type(campoDevolucion(d), 'DEV-1');
    await user.click(within(d).getByRole('button', { name: T.dialogBack }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onReturn).not.toHaveBeenCalled();
  });

  it('Escape lo cierra sin llamar onReturn', async () => {
    const { user, props } = await abrirDevolucion();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onReturn).not.toHaveBeenCalled();
  });

  it('el diálogo de devolución no existe en una ficha donde no se puede devolver', () => {
    montar({ order: pedido({ role: 'CLIENTE', status: 'ENTREGADO' }) });
    expect(screen.queryByTestId('order-return')).toBeNull();
    expect(screen.queryByTestId('order-return-dialog')).toBeNull();
  });
});

// ── (4d) Adjuntos ────────────────────────────────────────────────────────────────────────────────────────────

const filasAdjunto = () => screen.queryAllByTestId('order-attachment');

describe('OrderDetail · tarjeta «Adjuntos»', () => {
  it('lleva sectionAttachments y attachmentsHint', () => {
    montar();
    expect(within(ficha()).getByText(T.sectionAttachments)).toBeInTheDocument();
    expect(within(ficha()).getByText(T.attachmentsHint)).toBeInTheDocument();
  });

  it('sin adjuntos: noAttachments y ninguna fila', () => {
    montar({ attachments: [] });
    expect(filasAdjunto()).toHaveLength(0);
    expect(within(ficha()).getByText(T.noAttachments)).toBeInTheDocument();
  });

  it('con adjuntos: una fila por cada uno, en su orden, sin noAttachments', () => {
    montar({
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'), adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf')],
    });
    expect(filasAdjunto()).toHaveLength(2);
    expect(filasAdjunto()[0]!.textContent).toContain('oc.pdf');
    expect(filasAdjunto()[1]!.textContent).toContain('alb.pdf');
    expect(within(ficha()).queryByText(T.noAttachments)).toBeNull();
  });

  it('cada fila lleva un icono <svg aria-hidden>, el nombre y la línea tipo · empresa · fecha', () => {
    montar({ attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', '2026-12-02T08:05:00Z')] });
    const fila = filasAdjunto()[0]!;
    const svgs = fila.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(1);
    for (const s of Array.from(svgs)) expect(s).toHaveAttribute('aria-hidden', 'true');
    expect(within(fila).getByText('oc.pdf')).toBeInTheDocument();
    expect(fila.textContent).toContain(
      T.attachmentLine(ATTACHMENT_KIND_LABEL.ORDEN_COMPRA, MI_EMPRESA, formatOrderDateTime('2026-12-02T08:05:00Z')),
    );
  });

  it('soy cliente: la orden de compra es mía (ownOrgName) y el albarán es de la proveedora (counterpartyName)', () => {
    montar({
      order: pedido({ role: 'CLIENTE', counterpartyName: 'Nordwälz Lager' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'), adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf')],
    });
    const [oc, alb] = filasAdjunto();
    const cuando = formatOrderDateTime('2026-12-02T08:05:00Z');
    expect(oc!.textContent).toContain(T.attachmentLine(ATTACHMENT_KIND_LABEL.ORDEN_COMPRA, MI_EMPRESA, cuando));
    expect(alb!.textContent).toContain(T.attachmentLine(ATTACHMENT_KIND_LABEL.ALBARAN_FACTURA, 'Nordwälz Lager', cuando));
  });

  it('soy proveedor: la orden de compra es del cliente (counterpartyName) y albarán y devolución son míos', () => {
    montar({
      order: prov({ counterpartyName: 'Rodamientos Ibéricos' }),
      attachments: [
        adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'),
        adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf'),
        adjunto('a3', 'DEVOLUCION', 'dev.pdf'),
      ],
    });
    const [oc, alb, dev] = filasAdjunto();
    const cuando = formatOrderDateTime('2026-12-02T08:05:00Z');
    expect(oc!.textContent).toContain(T.attachmentLine(ATTACHMENT_KIND_LABEL.ORDEN_COMPRA, 'Rodamientos Ibéricos', cuando));
    expect(alb!.textContent).toContain(T.attachmentLine(ATTACHMENT_KIND_LABEL.ALBARAN_FACTURA, MI_EMPRESA, cuando));
    expect(dev!.textContent).toContain(T.attachmentLine(ATTACHMENT_KIND_LABEL.DEVOLUCION, MI_EMPRESA, cuando));
  });

  it('soy cliente: un documento de devolución es de la proveedora', () => {
    montar({
      order: pedido({ role: 'CLIENTE', counterpartyName: 'Nordwälz Lager', status: 'DEVUELTO' }),
      attachments: [adjunto('a1', 'DEVOLUCION', 'dev.pdf')],
    });
    expect(filasAdjunto()[0]!.textContent).toContain(
      T.attachmentLine(ATTACHMENT_KIND_LABEL.DEVOLUCION, 'Nordwälz Lager', formatOrderDateTime('2026-12-02T08:05:00Z')),
    );
  });

  it('el botón de descargar lleva aria-label download(nombre) y llama onDownload con ese adjunto', async () => {
    const a = adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf');
    const b = adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf');
    const { user, props } = montar({ attachments: [a, b] });
    const boton = within(filasAdjunto()[1]!).getByRole('button', { name: T.download('alb.pdf') });
    expect(boton).toHaveAttribute('type', 'button');
    expect(boton).toBeEnabled();
    await user.click(boton);
    expect(props.onDownload).toHaveBeenCalledTimes(1);
    expect(props.onDownload).toHaveBeenCalledWith(b);
  });

  it('sin clave (meta null): el nombre es attachmentLocked y descargar está deshabilitado', async () => {
    const a = adjunto('a1', 'ORDEN_COMPRA', null);
    const { user, props } = montar({ attachments: [a] });
    const fila = filasAdjunto()[0]!;
    expect(within(fila).getByText(T.attachmentLocked)).toBeInTheDocument();
    const boton = within(fila).getByRole('button');
    expect(boton).toBeDisabled();
    await user.click(boton);
    expect(props.onDownload).not.toHaveBeenCalled();
    expect(fila.textContent).toContain(
      T.attachmentLine(ATTACHMENT_KIND_LABEL.ORDEN_COMPRA, MI_EMPRESA, formatOrderDateTime('2026-12-02T08:05:00Z')),
    );
  });
});

describe('OrderDetail · anular un adjunto propio', () => {
  const ANULADO_EL = '2026-12-13T10:30:00Z';
  const anular = (fila: HTMLElement) => within(fila).queryByTestId('order-attachment-void');
  const dialogo = () => screen.queryByTestId('order-void-dialog');

  it('cliente: «Anular» sale en su orden de compra y no en el albarán de la proveedora', () => {
    montar({
      order: pedido({ role: 'CLIENTE' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'), adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf')],
      onVoid: vi.fn(),
    });
    const [oc, alb] = filasAdjunto();
    const boton = anular(oc!)!;
    expect(boton).toBeInTheDocument();
    expect(boton).toHaveAttribute('type', 'button');
    expect(boton).toHaveAccessibleName(T.voidAria('oc.pdf'));
    expect(boton.textContent).toBe(T.voidAction);
    expect(anular(alb!)).toBeNull();
  });

  it('proveedora: «Anular» sale en su albarán y no en la orden de compra del cliente', () => {
    montar({
      order: prov(),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'), adjunto('a2', 'ALBARAN_FACTURA', 'alb.pdf')],
      onVoid: vi.fn(),
    });
    const [oc, alb] = filasAdjunto();
    expect(anular(alb!)).toBeInTheDocument();
    expect(anular(alb!)).toHaveAccessibleName(T.voidAria('alb.pdf'));
    expect(anular(oc!)).toBeNull();
  });

  it('un documento de devolución no se anula, ni siquiera el propio', () => {
    montar({ order: prov({ status: 'DEVUELTO' }), attachments: [adjunto('a1', 'DEVOLUCION', 'dev.pdf')], onVoid: vi.fn() });
    expect(anular(filasAdjunto()[0]!)).toBeNull();
  });

  it('un adjunto ya anulado no se vuelve a anular', () => {
    montar({
      order: pedido({ role: 'CLIENTE' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', undefined, ANULADO_EL)],
      onVoid: vi.fn(),
    });
    expect(anular(filasAdjunto()[0]!)).toBeNull();
  });

  it('sin onVoid la ficha no ofrece «Anular»', () => {
    montar({ order: pedido({ role: 'CLIENTE' }), attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf')] });
    expect(screen.queryAllByTestId('order-attachment-void')).toHaveLength(0);
  });

  it('pulsar «Anular» abre el diálogo con voidTitle y voidBody(nombre), sin llamar todavía a onVoid', async () => {
    const { user, props } = montar({
      order: pedido({ role: 'CLIENTE' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf')],
      onVoid: vi.fn(),
    });
    expect(dialogo()).toBeNull();
    await user.click(anular(filasAdjunto()[0]!)!);
    const d = dialogo()!;
    expect(d).toBeInTheDocument();
    expect(d).toHaveAttribute('role', 'dialog');
    expect(d).toHaveAttribute('aria-modal', 'true');
    expect(within(d).getByText(T.voidTitle)).toBeInTheDocument();
    expect(within(d).getByText(T.voidBody('oc.pdf'))).toBeInTheDocument();
    expect(props.onVoid).not.toHaveBeenCalled();
  });

  it('confirmar llama a onVoid una vez con ese adjunto y cierra el diálogo', async () => {
    const a = adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf');
    const b = adjunto('a2', 'ORDEN_COMPRA', 'oc2.pdf');
    const { user, props } = montar({ order: pedido({ role: 'CLIENTE' }), attachments: [a, b], onVoid: vi.fn() });
    await user.click(anular(filasAdjunto()[1]!)!);
    await user.click(screen.getByTestId('order-void-confirm'));
    expect(props.onVoid).toHaveBeenCalledTimes(1);
    expect(props.onVoid).toHaveBeenCalledWith(b);
    expect(dialogo()).toBeNull();
  });

  it('«Volver» cierra el diálogo sin llamar a onVoid', async () => {
    const { user, props } = montar({
      order: pedido({ role: 'CLIENTE' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf')],
      onVoid: vi.fn(),
    });
    await user.click(anular(filasAdjunto()[0]!)!);
    await user.click(within(dialogo()!).getByRole('button', { name: T.dialogBack }));
    expect(dialogo()).toBeNull();
    expect(props.onVoid).not.toHaveBeenCalled();
  });

  it('Escape cierra el diálogo sin llamar a onVoid', async () => {
    const { user, props } = montar({
      order: pedido({ role: 'CLIENTE' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf')],
      onVoid: vi.fn(),
    });
    await user.click(anular(filasAdjunto()[0]!)!);
    expect(dialogo()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(dialogo()).toBeNull();
    expect(props.onVoid).not.toHaveBeenCalled();
  });

  it('el anulado lleva data-voided y la nota «Anulado por Nombre (Empresa) · fecha» sacada del evento de su id', () => {
    montar({
      order: prov(),
      attachments: [
        adjunto('a1', 'ALBARAN_FACTURA', 'alb1.pdf', undefined, ANULADO_EL),
        adjunto('a2', 'ALBARAN_FACTURA', 'alb2.pdf'),
      ],
      events: [
        evento('e1', 'order.attachment_voided', ANULADO_EL, {
          data: { kind: 'ALBARAN_FACTURA', value: 'otro-id' },
          actorName: 'Pedro Gil',
          actorOrgName: 'Otra SL',
        }),
        evento('e2', 'order.attachment_voided', ANULADO_EL, {
          data: { kind: 'ALBARAN_FACTURA', value: 'a1' },
          actorName: 'Luis Mora',
          actorOrgName: 'Rodamientos Ibéricos',
        }),
      ],
      onVoid: vi.fn(),
    });
    const [anulado, vigente] = filasAdjunto();
    expect(anulado).toHaveAttribute('data-voided', 'true');
    expect(within(anulado!).getByTestId('order-attachment-voided').textContent).toBe(
      T.voidedBy('Luis Mora (Rodamientos Ibéricos)', formatOrderDateTime(ANULADO_EL)),
    );
    expect(vigente).not.toHaveAttribute('data-voided');
    expect(within(vigente!).queryByTestId('order-attachment-voided')).toBeNull();
  });

  it('anulado por quien no tiene empresa en el evento: «Anulado por Nombre · fecha»', () => {
    montar({
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', undefined, ANULADO_EL)],
      events: [
        evento('e1', 'order.attachment_voided', ANULADO_EL, {
          data: { kind: 'ORDEN_COMPRA', value: 'a1' },
          actorName: 'Ana Ruiz',
          actorOrgName: null,
        }),
      ],
    });
    expect(screen.getByTestId('order-attachment-voided').textContent).toBe(
      T.voidedBy('Ana Ruiz', formatOrderDateTime(ANULADO_EL)),
    );
  });

  it('sin evento de anulación: la nota es solo «Anulado»', () => {
    montar({ attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', undefined, ANULADO_EL)], events: [] });
    expect(filasAdjunto()[0]).toHaveAttribute('data-voided', 'true');
    expect(screen.getByTestId('order-attachment-voided').textContent).toBe(T.voided);
  });

  it('el anulado sigue siendo descargable: onDownload recibe ese adjunto', async () => {
    const a = adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', undefined, ANULADO_EL);
    const { user, props } = montar({ attachments: [a] });
    const boton = within(filasAdjunto()[0]!).getByRole('button', { name: T.download('oc.pdf') });
    expect(boton).toBeEnabled();
    await user.click(boton);
    expect(props.onDownload).toHaveBeenCalledTimes(1);
    expect(props.onDownload).toHaveBeenCalledWith(a);
  });

  it('el anulado se ve tachado: la fila lleva una clase propia y el módulo CSS la define con line-through', () => {
    montar({ attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf', undefined, ANULADO_EL)] });
    expect(filasAdjunto()[0]!.className.trim().split(/\s+/).length).toBeGreaterThanOrEqual(2);
    expect(sinComentarios(css ?? '')).toMatch(/line-through/);
  });
});

describe('OrderDetail · adjuntar', () => {
  it('cliente EN_CURSO: «Adjuntar orden de compra» y un input file oculto con el accept de PDF, PNG y JPG', () => {
    montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    const boton = within(ficha()).getByRole('button', { name: T.attachCustomer });
    expect(boton).toHaveAttribute('type', 'button');
    const input = screen.getByTestId('order-attach-input') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.hidden).toBe(true);
    expect(input).toHaveAttribute('accept', 'application/pdf,image/png,image/jpeg');
    expect(within(ficha()).queryByRole('button', { name: T.attachSupplier })).toBeNull();
  });

  it('el botón de adjuntar abre el selector: click() sobre el input oculto', async () => {
    const { user } = montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    const espia = vi.spyOn(HTMLInputElement.prototype, 'click');
    await user.click(within(ficha()).getByRole('button', { name: T.attachCustomer }));
    const tocados = espia.mock.contexts.filter((c) => (c as HTMLElement).dataset?.testid === 'order-attach-input');
    expect(tocados.length).toBeGreaterThanOrEqual(1);
  });

  it('cliente: elegir fichero NO llama onAttach: abre el diálogo de confirmación con el nombre del fichero', async () => {
    const { user, props } = montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    expect(screen.queryByTestId('order-attach-dialog')).toBeNull();
    await user.upload(screen.getByTestId('order-attach-input'), archivo('oc.pdf'));
    expect(props.onAttach).not.toHaveBeenCalled();
    const dialogo = screen.getByTestId('order-attach-dialog');
    expect(dialogo).toHaveAttribute('role', 'dialog');
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByText(T.attachConfirmTitle)).toBeInTheDocument();
    expect(dialogo.textContent).toContain(T.attachConfirmBody('oc.pdf'));
  });

  it('cliente: «Adjuntar» en el diálogo llama onAttach(ORDEN_COMPRA, fichero) una vez y cierra', async () => {
    const { user, props } = montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    const f = archivo('oc.pdf');
    await user.upload(screen.getByTestId('order-attach-input'), f);
    await user.click(screen.getByTestId('order-attach-confirm'));
    expect(props.onAttach).toHaveBeenCalledTimes(1);
    expect(props.onAttach).toHaveBeenCalledWith('ORDEN_COMPRA', f);
    expect(screen.queryByTestId('order-attach-dialog')).toBeNull();
  });

  it('«Volver» cierra el diálogo sin llamar onAttach', async () => {
    const { user, props } = montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    await user.upload(screen.getByTestId('order-attach-input'), archivo('oc.pdf'));
    const dialogo = screen.getByTestId('order-attach-dialog');
    await user.click(within(dialogo).getByRole('button', { name: T.dialogBack }));
    expect(screen.queryByTestId('order-attach-dialog')).toBeNull();
    expect(props.onAttach).not.toHaveBeenCalled();
  });

  it('Escape cierra el diálogo sin llamar onAttach', async () => {
    const { user, props } = montar({ order: pedido({ role: 'CLIENTE', status: 'EN_CURSO' }) });
    await user.upload(screen.getByTestId('order-attach-input'), archivo('oc.pdf'));
    expect(screen.getByTestId('order-attach-dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('order-attach-dialog')).toBeNull();
    expect(props.onAttach).not.toHaveBeenCalled();
  });

  it('proveedor EN_CURSO: «Adjuntar albarán o factura» y, tras confirmar, onAttach(ALBARAN_FACTURA, fichero)', async () => {
    const { user, props } = montar({ order: prov({ status: 'EN_CURSO', shipmentNumber: 'ALB-1' }) });
    expect(within(ficha()).getByRole('button', { name: T.attachSupplier })).toBeInTheDocument();
    expect(within(ficha()).queryByRole('button', { name: T.attachCustomer })).toBeNull();
    const f = archivo('alb.png', 'image/png');
    await user.upload(screen.getByTestId('order-attach-input'), f);
    expect(props.onAttach).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('order-attach-confirm'));
    expect(props.onAttach).toHaveBeenCalledTimes(1);
    expect(props.onAttach).toHaveBeenCalledWith('ALBARAN_FACTURA', f);
  });

  it.each(['ENTREGADO', 'CANCELADO', 'DEVUELTO'] as OrderStatus[])('fuera de En curso (%s) no se adjunta, sea cual sea el papel', (status) => {
    const a = montar({ order: pedido({ role: 'CLIENTE', status }) });
    expect(within(ficha()).queryByRole('button', { name: T.attachCustomer })).toBeNull();
    expect(within(ficha()).queryByRole('button', { name: T.attachSupplier })).toBeNull();
    a.unmount();
    montar({ order: prov({ status, shipmentNumber: 'ALB-1' }) });
    expect(within(ficha()).queryByRole('button', { name: T.attachCustomer })).toBeNull();
    expect(within(ficha()).queryByRole('button', { name: T.attachSupplier })).toBeNull();
  });
});

// ── (4e) Historial ───────────────────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · tarjeta «Historial»', () => {
  const E1 = evento('e1', 'order.created', '2026-12-01T09:14:00Z');
  const E2 = evento('e2', 'order.number_set', '2026-12-01T10:30:00Z', {
    data: { field: 'customer_order_number', value: 'PO-77-118' },
  });
  const E3 = evento('e3', 'order.delivered', '2026-12-03T16:45:00Z', {
    actorName: 'Luis Pérez',
    actorOrgName: 'Nordwälz Lager',
  });

  it('lleva sectionHistory', () => {
    montar();
    expect(within(ficha()).getByText(T.sectionHistory)).toBeInTheDocument();
  });

  it('sin eventos no hay ningún order-event', () => {
    montar({ events: [] });
    expect(screen.queryAllByTestId('order-event')).toHaveLength(0);
  });

  it('un order-event por evento, con la fecha formateada y eventLabel', () => {
    const o = pedido();
    montar({ order: o, events: [E1, E2, E3] });
    const filas = screen.getAllByTestId('order-event');
    expect(filas).toHaveLength(3);
    for (const e of [E1, E2, E3]) {
      const fila = filas.find((f) => (f.textContent ?? '').includes(eventLabel(e, o)));
      expect(fila, e.id).toBeDefined();
      expect(fila!.textContent).toContain(formatOrderDateTime(e.occurredAt));
    }
  });

  it('del más reciente al más antiguo (los eventos llegan del más antiguo al más reciente)', () => {
    const o = pedido();
    montar({ order: o, events: [E1, E2, E3] });
    const textos = screen.getAllByTestId('order-event').map((f) => f.textContent ?? '');
    expect(textos[0]).toContain(eventLabel(E3, o));
    expect(textos[1]).toContain(eventLabel(E2, o));
    expect(textos[2]).toContain(eventLabel(E1, o));
  });

  it('el orden sale de las fechas, no del orden de la lista', () => {
    const o = pedido();
    montar({ order: o, events: [E2, E3, E1] });
    const textos = screen.getAllByTestId('order-event').map((f) => f.textContent ?? '');
    expect(textos[0]).toContain(eventLabel(E3, o));
    expect(textos[1]).toContain(eventLabel(E2, o));
    expect(textos[2]).toContain(eventLabel(E1, o));
  });

  it('dice quién y de qué empresa: nombre, empresa y el hecho', () => {
    montar({ order: pedido(), events: [E2] });
    const t = screen.getByTestId('order-event').textContent ?? '';
    expect(t).toContain('Ana Ruiz');
    expect(t).toContain(MI_EMPRESA);
    expect(t).toContain('PO-77-118');
  });

  it('un actor que ya no está se pinta con el texto de eventLabel, sin inventar nombre', () => {
    const o = pedido();
    const huerfano = evento('e9', 'order.cancelled', '2026-12-04T10:00:00Z', {
      actorName: null,
      actorOrgId: null,
      actorOrgName: null,
    });
    montar({ order: o, events: [huerfano] });
    expect(screen.getByTestId('order-event').textContent).toContain(eventLabel(huerfano, o));
  });

  it('un pedido directo con círculo cuenta su origen en el primer evento', () => {
    const o = pedido({ origin: 'DIRECTO', circleId: 'ci', circleName: 'Sur' });
    montar({ order: o, events: [E1] });
    expect(screen.getByTestId('order-event').textContent).toContain(eventLabel(E1, o));
    expect(screen.getByTestId('order-event').textContent).toContain('Sur');
  });
});

// ── (5) Error y estado ocupado ───────────────────────────────────────────────────────────────────────────────

describe('OrderDetail · error de una acción', () => {
  it('sin error no hay order-error', () => {
    montar({ error: null });
    expect(screen.queryByTestId('order-error')).toBeNull();
  });

  it('con error: un <p role=alert data-testid=order-error> con el texto tal cual', () => {
    montar({ error: 'La base ha rechazado el cambio: pedido no editable' });
    const e = screen.getByTestId('order-error');
    expect(e.tagName).toBe('P');
    expect(e).toHaveAttribute('role', 'alert');
    expect(e.textContent).toBe('La base ha rechazado el cambio: pedido no editable');
  });

  it('el error convive con los avisos de la comprobación', () => {
    montar({ order: prov(), check: hechoOk(false, 'ok'), error: 'Fallo' });
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(screen.getByTestId('order-error')).toBeInTheDocument();
  });
});

describe('OrderDetail · accesibilidad general', () => {
  it('todo <svg> es aria-hidden, con o sin diálogos abiertos', async () => {
    const { container, user } = montar({
      order: prov({ shipmentNumber: 'ALB-1' }),
      attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf'), adjunto('a2', 'ALBARAN_FACTURA', null)],
    });
    await user.click(screen.getByTestId('order-cancel'));
    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs.length).toBeGreaterThan(0);
    for (const s of svgs) expect(s).toHaveAttribute('aria-hidden', 'true');
  });

  it('todos los botones son type=button, también los de los diálogos', async () => {
    const { container, user } = montar({ order: prov({ shipmentNumber: 'ALB-1' }), attachments: [adjunto('a1', 'ORDEN_COMPRA', 'oc.pdf')] });
    await user.click(screen.getByTestId('order-cancel'));
    const botones = Array.from(container.querySelectorAll('button'));
    expect(botones.length).toBeGreaterThan(4);
    for (const b of botones) expect(b, b.textContent ?? '').toHaveAttribute('type', 'button');
  });

  it('no abre diálogos ni llama a nadie por el solo hecho de pintarse', () => {
    const { props } = montar({ order: prov({ shipmentNumber: 'ALB-1' }), check: hechoOk(false, 'anterior') });
    expect(screen.queryByRole('dialog')).toBeNull();
    for (const f of Object.values(props)) if (typeof f === 'function') expect(f).not.toHaveBeenCalled();
  });
});

// ── Restricciones de los ficheros de salida ──────────────────────────────────────────────────────────────────

const cssFiles = import.meta.glob('./OrderDetail.module.css', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const css = cssFiles['./OrderDetail.module.css'];
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('OrderDetail.tsx · restricciones del fuente', () => {
  it('importa permisos, etiquetas, formatos y textos de lib, sin reimplementarlos', () => {
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/orders['"]/);
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/orders-texts['"]/);
    for (const nombre of [
      'orderActions',
      'attachmentKindsFor',
      'eventLabel',
      'ORDER_STATUS_LABEL',
      'ATTACHMENT_KIND_LABEL',
      'ORDER_DETAIL_TEXTS',
      'ORDER_STATUS_TONE',
      'formatOrderMoney',
      'formatOrderDateTime',
      'formatOrderCreated',
    ]) {
      expect(source, nombre).toContain(nombre);
    }
    expect(source).not.toMatch(/Intl\.(NumberFormat|DateTimeFormat)|toLocale(Date|String|Time)/);
  });

  it('el accept del selector sale de ATTACHMENT_TYPES de lib/order-crypto, no escrito a mano', () => {
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/order-crypto['"]/);
    expect(source).toContain('ATTACHMENT_TYPES');
    expect(source).not.toContain('application/pdf');
    expect(source).not.toContain('image/png');
  });

  it('ningún literal visible a mano: los textos de ORDER_DETAIL_TEXTS, de estado y de tipo no van entre comillas ni como JSX', () => {
    const literales = (Object.values(T) as unknown[]).filter((v): v is string => typeof v === 'string' && v.length > 3);
    expect(literales.length).toBeGreaterThan(30);
    for (const v of literales) {
      expect(source, `«${v}» está escrito a mano`).not.toContain(`'${v}'`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`"${v}"`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`>${v}<`);
    }
    for (const v of [...Object.values(ORDER_STATUS_LABEL), ...Object.values(ATTACHMENT_KIND_LABEL)]) {
      expect(source).not.toContain(`'${v}'`);
      expect(source).not.toContain(`"${v}"`);
      expect(source).not.toContain(`>${v}<`);
    }
  });

  it('solo useState, useRef, useId y un useEffect; sin red, almacenamiento, any, console ni diálogos del navegador', () => {
    expect(source).not.toMatch(/\buse(LayoutEffect|Callback|Memo|Reducer|Context|Transition|Deferred\w*)\b/);
    expect((source.match(/\buseEffect\s*\(/g) ?? []).length).toBeLessThanOrEqual(1);
    expect(source).toMatch(/\buseState\b/);
    expect(source).toMatch(/\buseRef\b/);
    expect(source).toMatch(/\buseId\b/);
    expect(source).toMatch(/\buseEffect\b/);
    expect(source).toMatch(/Escape/);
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

  it('conserva OrderCheckView, OrderDetailProps (con sus campos) y OrderDetail', () => {
    expect(source).toMatch(/export type OrderCheckView/);
    expect(source).toMatch(/export interface OrderDetailProps/);
    expect(source).toMatch(/export function OrderDetail\(/);
    for (const campo of [
      'order: Order',
      'ownOrgName: string',
      'events: OrderEvent[]',
      'attachments: OrderAttachment[]',
      'check: OrderCheckView',
      'busy: boolean',
      'error: string | null',
      'onBack: () => void',
      "onSaveNumber: (field: 'customer_order_number' | 'shipment_number', value: string) => void",
      'onDeliver: () => void',
      'onCancel: () => void',
      'onReturn: (returnNumber: string, file: File) => void',
      'onAttach: (kind: AttachmentKind, file: File) => void',
      'onDownload: (attachment: OrderAttachment) => void',
    ]) {
      expect(source, campo).toContain(campo);
    }
  });

  it('usa el módulo CSS propio y toda clase que pide existe en él', () => {
    expect(source).toMatch(/from ['"]\.\/OrderDetail\.module\.css['"]/);
    expect(css, 'falta app/src/screens/orders/OrderDetail.module.css').toBeTruthy();
    const definidas = new Set([...sinComentarios(css ?? '').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
    const usadas = [
      ...[...source.matchAll(/\bstyles\.([A-Za-z_]\w*)/g)].map((m) => m[1]!),
      ...[...source.matchAll(/\bstyles\[\s*['"]([\w-]+)['"]\s*\]/g)].map((m) => m[1]!),
    ];
    expect(usadas.length).toBeGreaterThan(10);
    for (const c of usadas) expect(definidas.has(c), `la clase «${c}» no está en OrderDetail.module.css`).toBe(true);
  });
});

describe('OrderDetail.module.css · restricciones del estilo', () => {
  it('el fichero existe', () => {
    expect(css, 'falta app/src/screens/orders/OrderDetail.module.css').toBeTruthy();
  });

  it('ni un color literal: ni hex, ni rgb(), ni rgba(), ni hsl()', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio.length).toBeGreaterThan(400);
    expect(limpio).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(limpio).not.toMatch(/\b(rgb|rgba|hsl|hsla)\s*\(/i);
    expect(limpio).toMatch(/var\(--bw-/);
  });

  it('todo var(--bw-…) es un token que existe en tokens.css', () => {
    const limpio = sinComentarios(css ?? '');
    const usados = [...limpio.matchAll(/var\(\s*(--bw-[\w-]+)/g)].map((m) => m[1]!);
    expect(usados.length).toBeGreaterThan(5);
    const conocidos = [...tokens.matchAll(/(--bw-[\w-]+)\s*:/g)].map((m) => m[1]!);
    expect(conocidos.length).toBeGreaterThan(50);
    for (const t of usados) expect(conocidos, `token «${t}» desconocido`).toContain(t);
  });

  it('la rejilla: dos columnas 1.2fr 1fr con gap de 16px y, bajo 900px, una sola columna', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/grid-template-columns:\s*1\.2fr\s+1fr/);
    expect(limpio).toMatch(/gap:\s*16px/);
    expect(limpio).toMatch(/@media[^{]*max-width:\s*900px/);
    const media = limpio.slice(limpio.search(/@media[^{]*max-width:\s*900px/));
    expect(media).toMatch(/grid-template-columns:\s*1fr\s*;/);
  });

  it('la tarjeta: borde de 1px line-steel, radio 6px, padding 16px 18px y margen inferior 14px', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/1px solid var\(--bw-line-steel\)/);
    expect(limpio).toMatch(/border-radius:\s*6px/);
    expect(limpio).toMatch(/padding:\s*16px\s+18px/);
    expect(limpio).toMatch(/margin-bottom:\s*14px/);
  });

  it('los pares clave/valor: 130px 1fr con 7px, y el importe grande en mono', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/grid-template-columns:\s*130px\s+1fr/);
    expect(limpio).toMatch(/7px/);
    expect(limpio).toContain('var(--bw-text-secondary)');
    expect(limpio).toContain('var(--bw-ink-steel)');
    expect(limpio).toContain('var(--bw-font-title)');
    expect(limpio).toContain('var(--bw-font-mono)');
    expect(limpio).toMatch(/text-transform:\s*uppercase/);
  });

  it('el diálogo como InquiryCircleChoice: velo --bw-sidebar-overlay, z-index 200, 480px y padding 26px 28px', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toContain('var(--bw-sidebar-overlay)');
    expect(limpio).toMatch(/z-index:\s*200\b/);
    expect(limpio).toMatch(/480px/);
    expect(limpio).toMatch(/padding:\s*26px\s+28px/);
    expect(limpio).toMatch(/position:\s*fixed/);
  });

  it('SCROLL: max-height solo en el diálogo (90vh); el único overflow de pantalla es el de .section, con flex 1 y min-height 0', () => {
    const limpio = sinComentarios(css ?? '');
    const reglas = [...limpio.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), cuerpo: m[2]! }));
    for (const r of reglas) {
      if (/overflow-y\s*:|max-height\s*:/.test(r.cuerpo)) {
        expect(r.sel, `«${r.sel}» declara scroll vertical y no es un diálogo`).toMatch(/modal|dialog|overlay/i);
      }
    }
    for (const m of limpio.matchAll(/max-height\s*:\s*([^;}]+)/g)) expect(m[1]!.trim()).toBe('90vh');
    expect(limpio).not.toMatch(/(^|[;{\s])height\s*:\s*(\d+vh|100%|calc\()/);
    // Solo .section (la pantalla) puede llevar `overflow: auto`; ninguna otra regla.
    for (const r of reglas) {
      if (/\boverflow\s*:\s*(auto|scroll)/.test(r.cuerpo)) {
        expect(r.sel, `«${r.sel}» hace scroll y no es la pantalla`).toBe('.section');
      }
    }
    const section = reglas.find((r) => r.sel === '.section');
    expect(section, 'falta .section').toBeTruthy();
    expect(section!.cuerpo).toMatch(/overflow\s*:\s*auto/);
    expect(section!.cuerpo).toMatch(/flex\s*:\s*1\b/);
    expect(section!.cuerpo).toMatch(/min-height\s*:\s*0\b/);
    expect(section!.cuerpo).toMatch(/padding\s*:\s*var\(--bw-screen-pad\)/);
  });

  it('a 375px nada se sale: el texto largo se parte o las rejillas admiten encoger (overflow-wrap, min-width 0 o minmax(0, …))', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(
      /overflow-wrap:\s*(anywhere|break-word)|word-break:\s*break-word|min-width:\s*0|minmax\(\s*0/,
    );
  });

  it('el estado de cursor: los botones pueden pulsarse (cursor pointer)', () => {
    expect(sinComentarios(css ?? '')).toMatch(/cursor:\s*pointer/);
  });
});
