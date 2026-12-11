import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DirectOrderModal,
  MemberPriceCell,
  OrderButton,
  type DirectOrderDraft,
  type DirectOrderModalProps,
} from './DirectOrder';
import source from './DirectOrder.tsx?raw';
import tokens from '../../styles/tokens.css?raw';
import {
  MEMBER_PRICE_TEXTS as T,
  formatMemberPrice,
  type MemberPriceCell as Cell,
} from '../../lib/member-prices';
import type { Price } from '../../lib/circle-crypto';
import type { PriceRowCopy } from '../../lib/orders';

/**
 * CONTRATO DE ACEPTACIÓN · `MemberPriceCell`, `OrderButton` y `DirectOrderModal` (SRCH-PEDIR,
 * `harness/tasks/SRCH-PEDIR.json`; `add-purchase-orders` 4.3). Escrito por Claude Sonnet 5.5 antes de la corrida
 * del arnés (CLAUDE.md §3); el Coder no lo ve. Aserta lo que `component_api` fija (data-testid, roles, aria,
 * orden, callbacks) con los literales de `MEMBER_PRICE_TEXTS` y `formatMemberPrice` importados, y las
 * restricciones de los dos ficheros de salida. El CSS se lee con `import.meta.glob`: si `DirectOrder.module.css`
 * no existe, los tests del CSS fallan.
 */

// ── Datos de prueba ──────────────────────────────────────────────────────────────────────────────────────────

const P1: Price = { amount: '148.2', currency: 'EUR', unit: 'ud' };
const P2: Price = { amount: '151', currency: 'USD', unit: 'ud' };

function copia(price: Price): PriceRowCopy {
  return { ciphertextHex: 'aa', ivHex: 'bb', keyVersion: 1, updatedAt: '2026-12-01T10:00:00Z', price };
}

const NORTE: Cell = { circleId: 'c-norte', circleName: 'Norte', state: 'price', price: P1, row: copia(P1) };
const SUR: Cell = { circleId: 'c-sur', circleName: 'Sur', state: 'price', price: P2, row: copia(P2) };
const VIEJO: Cell = { circleId: 'c-viejo', circleName: 'Viejo', state: 'stale', price: null, row: null };
const VACIO: Cell = { circleId: 'c-vacio', circleName: 'Vacío', state: 'none', price: null, row: null };

// ── MemberPriceCell ──────────────────────────────────────────────────────────────────────────────────────────

describe('MemberPriceCell', () => {
  it('la raíz es data-testid=member-price', () => {
    render(<MemberPriceCell cells={[NORTE]} />);
    expect(screen.getByTestId('member-price')).toBeInTheDocument();
  });

  it('sin círculos (undefined) dice noCircle y no pinta líneas', () => {
    render(<MemberPriceCell cells={undefined} />);
    expect(screen.getByTestId('member-price').textContent).toBe(T.noCircle);
    expect(screen.queryAllByTestId('member-price-circle')).toHaveLength(0);
  });

  it('con una lista vacía también dice noCircle', () => {
    render(<MemberPriceCell cells={[]} />);
    expect(screen.getByTestId('member-price').textContent).toBe(T.noCircle);
    expect(screen.queryAllByTestId('member-price-circle')).toHaveLength(0);
  });

  it('una línea por celda, en su orden, con data-circle-id y data-state', () => {
    render(<MemberPriceCell cells={[NORTE, VIEJO, VACIO, SUR]} />);
    const lineas = screen.getAllByTestId('member-price-circle');
    expect(lineas.map((l) => l.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-viejo', 'c-vacio', 'c-sur']);
    expect(lineas.map((l) => l.getAttribute('data-state'))).toEqual(['price', 'stale', 'none', 'price']);
    for (const l of lineas) expect(screen.getByTestId('member-price').contains(l)).toBe(true);
  });

  it('cada línea lleva el nombre del círculo', () => {
    render(<MemberPriceCell cells={[NORTE, VIEJO, VACIO]} />);
    const [a, b, c] = screen.getAllByTestId('member-price-circle');
    expect(within(a!).getByText('Norte')).toBeInTheDocument();
    expect(within(b!).getByText('Viejo')).toBeInTheDocument();
    expect(within(c!).getByText('Vacío')).toBeInTheDocument();
  });

  it('state price: formatMemberPrice(price) y un candado <svg aria-hidden>', () => {
    render(<MemberPriceCell cells={[NORTE]} />);
    const l = screen.getByTestId('member-price-circle');
    expect(l.textContent).toContain(formatMemberPrice(P1));
    const svg = l.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(l.textContent).not.toContain(T.stale);
    expect(l.textContent).not.toContain(T.none);
  });

  it('state price con otra divisa: usa el precio de su celda', () => {
    render(<MemberPriceCell cells={[NORTE, SUR]} />);
    const [a, b] = screen.getAllByTestId('member-price-circle');
    expect(a!.textContent).toContain(formatMemberPrice(P1));
    expect(a!.textContent).not.toContain(formatMemberPrice(P2));
    expect(b!.textContent).toContain(formatMemberPrice(P2));
  });

  it('state stale: el texto stale y ningún precio', () => {
    render(<MemberPriceCell cells={[VIEJO]} />);
    const l = screen.getByTestId('member-price-circle');
    expect(within(l).getByText(T.stale)).toBeInTheDocument();
    expect(l.textContent).not.toContain(T.none);
    expect(l.textContent).not.toMatch(/\d+,\d{2}/);
  });

  it('state none: el texto none y ningún precio', () => {
    render(<MemberPriceCell cells={[VACIO]} />);
    const l = screen.getByTestId('member-price-circle');
    expect(within(l).getByText(T.none)).toBeInTheDocument();
    expect(l.textContent).not.toContain(T.stale);
    expect(l.textContent).not.toMatch(/\d+,\d{2}/);
  });

  it('con círculos no aparece noCircle', () => {
    render(<MemberPriceCell cells={[NORTE]} />);
    expect(screen.getByTestId('member-price').textContent).not.toBe(T.noCircle);
  });

  it('no es interactiva: no hay botones ni campos', () => {
    render(<MemberPriceCell cells={[NORTE, VIEJO, VACIO]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });
});

// ── OrderButton ──────────────────────────────────────────────────────────────────────────────────────────────

describe('OrderButton', () => {
  it('con algún círculo con precio vigente: un botón primario order-button «Pedir» de tipo button', () => {
    render(<OrderButton cells={[VIEJO, NORTE]} onOrder={vi.fn()} />);
    const b = screen.getByTestId('order-button');
    expect(b.tagName).toBe('BUTTON');
    expect(b).toHaveAttribute('type', 'button');
    expect(b.textContent).toBe(T.order);
    expect(b).toBeEnabled();
  });

  it('pulsarlo llama onOrder una vez', async () => {
    const onOrder = vi.fn();
    render(<OrderButton cells={[NORTE]} onOrder={onOrder} />);
    await userEvent.click(screen.getByTestId('order-button'));
    expect(onOrder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['undefined', undefined],
    ['vacío', []],
    ['solo stale', [VIEJO]],
    ['solo none', [VACIO]],
    ['stale y none', [VIEJO, VACIO]],
  ] as [string, Cell[] | undefined][])('no pinta nada si no hay círculo con precio vigente (%s)', (_n, cells) => {
    const { container } = render(<OrderButton cells={cells} onOrder={vi.fn()} />);
    expect(screen.queryByTestId('order-button')).toBeNull();
    expect(container.firstChild).toBeNull();
  });
});

// ── DirectOrderModal ─────────────────────────────────────────────────────────────────────────────────────────

function montar(over: Partial<DirectOrderModalProps> = {}) {
  const props: DirectOrderModalProps = {
    partNumber: '6205-2RS',
    brand: 'NSK',
    orgName: 'Nordwälz Lager',
    stock: 100,
    cells: [NORTE, SUR],
    busy: false,
    error: null,
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<DirectOrderModal {...props} />);
  return { ...utils, user, props };
}

const dialogo = () => screen.getByRole('dialog');
const cantidad = () => screen.getByTestId('direct-order-quantity') as HTMLInputElement;
const numero = () => screen.getByTestId('direct-order-number') as HTMLInputElement;
const nota = () => screen.getByTestId('direct-order-notes') as HTMLInputElement;
const enviar = () => screen.getByTestId('direct-order-submit');
const radios = () => within(dialogo()).getAllByRole('radio') as HTMLInputElement[];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DirectOrderModal · el diálogo', () => {
  it('es un div role=dialog aria-modal con data-testid direct-order-dialog', () => {
    montar();
    expect(dialogo()).toBe(screen.getByTestId('direct-order-dialog'));
    expect(dialogo().tagName).toBe('DIV');
    expect(dialogo()).toHaveAttribute('aria-modal', 'true');
  });

  it('su nombre accesible es el título orderTitle(partNumber, brand, orgName), por aria-labelledby', () => {
    montar();
    const titulo = within(dialogo()).getByText(T.orderTitle('6205-2RS', 'NSK', 'Nordwälz Lager'));
    expect(titulo.id).not.toBe('');
    expect(dialogo()).toHaveAttribute('aria-labelledby', titulo.id);
    expect(screen.getByRole('dialog', { name: T.orderTitle('6205-2RS', 'NSK', 'Nordwälz Lager') })).toBe(dialogo());
  });

  it('el título cambia con la referencia, la marca y la empresa', () => {
    montar({ partNumber: 'NU216', brand: 'FAG', orgName: 'Otra SA' });
    expect(within(dialogo()).getByText(T.orderTitle('NU216', 'FAG', 'Otra SA'))).toBeInTheDocument();
  });

  it('lleva el cuerpo orderBody y la pista encryptedHint', () => {
    montar();
    expect(within(dialogo()).getByText(T.orderBody)).toBeInTheDocument();
    expect(within(dialogo()).getByText(T.encryptedHint)).toBeInTheDocument();
  });

  it('va sobre un fondo: la raíz del render es un div distinto del diálogo que lo contiene', () => {
    const { container } = montar();
    const fondo = container.firstElementChild as HTMLElement;
    expect(fondo.tagName).toBe('DIV');
    expect(fondo).not.toBe(dialogo());
    expect(fondo.contains(dialogo())).toBe(true);
  });
});

describe('DirectOrderModal · círculos', () => {
  it('un <fieldset> con <legend> circleLabel y un radio nativo por celda, en su orden', () => {
    montar();
    const campo = dialogo().querySelector('fieldset') as HTMLFieldSetElement;
    expect(campo).not.toBeNull();
    expect(campo.querySelector('legend')?.textContent).toBe(T.circleLabel);
    expect(radios()).toHaveLength(2);
    expect(radios().map((r) => r.value)).toEqual(['c-norte', 'c-sur']);
    for (const r of radios()) expect(r.type).toBe('radio');
    expect(new Set(radios().map((r) => r.name)).size).toBe(1);
    expect(radios()[0]!.name).not.toBe('');
  });

  it('cada opción es un direct-order-circle con el nombre del círculo y su precio formateado', () => {
    montar();
    const ops = screen.getAllByTestId('direct-order-circle');
    expect(ops).toHaveLength(2);
    expect(ops[0]!.textContent).toContain('Norte');
    expect(ops[0]!.textContent).toContain(formatMemberPrice(P1));
    expect(ops[1]!.textContent).toContain('Sur');
    expect(ops[1]!.textContent).toContain(formatMemberPrice(P2));
    for (const o of ops) expect(o.querySelectorAll('input[type="radio"]')).toHaveLength(1);
  });

  it('el nombre accesible de cada radio incluye el círculo', () => {
    montar();
    expect(within(dialogo()).getByRole('radio', { name: /Sur/ })).toHaveAttribute('value', 'c-sur');
  });

  it('el PRIMERO viene marcado de inicio', () => {
    montar();
    expect(radios()[0]!.checked).toBe(true);
    expect(radios()[1]!.checked).toBe(false);
  });

  it('elegir otro círculo cambia la marca', async () => {
    const { user } = montar();
    await user.click(radios()[1]!);
    expect(radios()[1]!.checked).toBe(true);
    expect(radios()[0]!.checked).toBe(false);
  });

  it('con un solo círculo, está marcado', () => {
    montar({ cells: [SUR] });
    expect(radios()).toHaveLength(1);
    expect(radios()[0]!.checked).toBe(true);
  });
});

describe('DirectOrderModal · cantidad', () => {
  it('es un <input type=number min=1 step=1> con label quantityLabel, vacío de inicio', () => {
    montar();
    const c = cantidad();
    expect(c.type).toBe('number');
    expect(c).toHaveAttribute('min', '1');
    expect(c).toHaveAttribute('step', '1');
    expect(c.value).toBe('');
    expect(within(dialogo()).getByLabelText(T.quantityLabel)).toBe(c);
  });

  it('«Hacer pedido» empieza deshabilitado', () => {
    montar();
    expect(enviar()).toBeDisabled();
    expect(enviar().textContent).toBe(T.submit);
    expect(enviar()).toHaveAttribute('type', 'button');
  });

  it.each(['0', '-3', '1.5'])('la cantidad %s no habilita el envío', async (v) => {
    const { user } = montar();
    await user.type(cantidad(), v);
    expect(enviar()).toBeDisabled();
  });

  it('un entero mayor que cero habilita el envío', async () => {
    const { user } = montar();
    await user.type(cantidad(), '5');
    expect(enviar()).toBeEnabled();
  });

  it('borrar la cantidad vuelve a deshabilitarlo', async () => {
    const { user } = montar();
    await user.type(cantidad(), '5');
    await user.clear(cantidad());
    expect(enviar()).toBeDisabled();
  });

  it('por encima del stock: aviso overStock(stock) en un <p>, y NO bloquea el envío', async () => {
    const { user } = montar({ stock: 10 });
    expect(screen.queryByTestId('direct-order-over-stock')).toBeNull();
    await user.type(cantidad(), '11');
    const aviso = screen.getByTestId('direct-order-over-stock');
    expect(aviso.tagName).toBe('P');
    expect(aviso.textContent).toBe(T.overStock(10));
    expect(enviar()).toBeEnabled();
  });

  it('igual al stock: sin aviso', async () => {
    const { user } = montar({ stock: 10 });
    await user.type(cantidad(), '10');
    expect(screen.queryByTestId('direct-order-over-stock')).toBeNull();
  });

  it('el aviso se quita al bajar la cantidad', async () => {
    const { user } = montar({ stock: 10 });
    await user.type(cantidad(), '50');
    expect(screen.getByTestId('direct-order-over-stock')).toBeInTheDocument();
    await user.clear(cantidad());
    await user.type(cantidad(), '3');
    expect(screen.queryByTestId('direct-order-over-stock')).toBeNull();
  });

  it('con stock null no hay aviso nunca, ni con cantidades enormes', async () => {
    const { user } = montar({ stock: null });
    await user.type(cantidad(), '99999999');
    expect(screen.queryByTestId('direct-order-over-stock')).toBeNull();
    expect(enviar()).toBeEnabled();
  });

  it('una cantidad no entera no dispara el aviso de stock', async () => {
    const { user } = montar({ stock: 1 });
    await user.type(cantidad(), '2.5');
    expect(screen.queryByTestId('direct-order-over-stock')).toBeNull();
  });
});

describe('DirectOrderModal · número, nota y pista', () => {
  it('Nº de pedido: label orderNumberLabel + optional, maxLength 64 y placeholder PO-2026-0412', () => {
    montar();
    expect(numero().maxLength).toBe(64);
    expect(numero()).toHaveAttribute('placeholder', 'PO-2026-0412');
    expect(numero().value).toBe('');
    const etiqueta = numero().labels?.[0];
    expect(etiqueta?.textContent).toContain(T.orderNumberLabel);
    expect(etiqueta?.textContent).toContain(T.optional);
  });

  it('Nota: label notesLabel + optional, maxLength 500 y placeholder de Valencia', () => {
    montar();
    expect(nota().maxLength).toBe(500);
    expect(nota()).toHaveAttribute('placeholder', 'Entrega en almacén de Valencia');
    expect(nota().value).toBe('');
    const etiqueta = nota().labels?.[0];
    expect(etiqueta?.textContent).toContain(T.notesLabel);
    expect(etiqueta?.textContent).toContain(T.optional);
  });

  it('el campo de la cantidad no lleva el rótulo «opcional»', () => {
    montar();
    expect(cantidad().labels?.[0]?.textContent).not.toContain(T.optional);
  });
});

describe('DirectOrderModal · enviar', () => {
  it('manda circleId del primero, cantidad numérica y número y nota a null si están vacíos', async () => {
    const { user, props } = montar();
    await user.type(cantidad(), '12');
    await user.click(enviar());
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    expect(props.onSubmit).toHaveBeenCalledWith({
      circleId: 'c-norte',
      quantity: 12,
      customerOrderNumber: null,
      notes: null,
    } satisfies DirectOrderDraft);
  });

  it('manda el círculo elegido', async () => {
    const { user, props } = montar();
    await user.click(radios()[1]!);
    await user.type(cantidad(), '3');
    await user.click(enviar());
    expect((props.onSubmit as ReturnType<typeof vi.fn>).mock.calls[0]![0].circleId).toBe('c-sur');
  });

  it('número y nota se mandan recortados', async () => {
    const { user, props } = montar();
    await user.type(cantidad(), '2');
    await user.type(numero(), '  PO-77  ');
    await user.type(nota(), '  Entrega el lunes  ');
    await user.click(enviar());
    expect(props.onSubmit).toHaveBeenCalledWith({
      circleId: 'c-norte',
      quantity: 2,
      customerOrderNumber: 'PO-77',
      notes: 'Entrega el lunes',
    });
  });

  it('número y nota en blanco se mandan como null', async () => {
    const { user, props } = montar();
    await user.type(cantidad(), '2');
    await user.type(numero(), '   ');
    await user.type(nota(), '   ');
    await user.click(enviar());
    const d = (props.onSubmit as ReturnType<typeof vi.fn>).mock.calls[0]![0] as DirectOrderDraft;
    expect(d.customerOrderNumber).toBeNull();
    expect(d.notes).toBeNull();
  });

  it('por encima del stock se envía igualmente', async () => {
    const { user, props } = montar({ stock: 5 });
    await user.type(cantidad(), '50');
    await user.click(enviar());
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    expect((props.onSubmit as ReturnType<typeof vi.fn>).mock.calls[0]![0].quantity).toBe(50);
  });

  it('el envío deshabilitado no llama a onSubmit', async () => {
    const { user, props } = montar();
    await user.click(enviar());
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it('busy: el botón dice sending y está deshabilitado aunque la cantidad sea válida', async () => {
    const { user } = montar({ busy: true });
    await user.type(cantidad(), '4');
    expect(enviar().textContent).toBe(T.sending);
    expect(enviar()).toBeDisabled();
  });

  it('sin busy el botón dice submit', () => {
    montar({ busy: false });
    expect(enviar().textContent).toBe(T.submit);
  });
});

describe('DirectOrderModal · error y cancelar', () => {
  it('sin error no hay direct-order-error', () => {
    montar({ error: null });
    expect(screen.queryByTestId('direct-order-error')).toBeNull();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('con error: <p role=alert data-testid=direct-order-error> con el texto tal cual', () => {
    montar({ error: 'La tarifa ya no está vigente' });
    const e = screen.getByTestId('direct-order-error');
    expect(e.tagName).toBe('P');
    expect(e).toHaveAttribute('role', 'alert');
    expect(e.textContent).toBe('La tarifa ya no está vigente');
  });

  it('«Cancelar» es un botón nativo que llama onCancel', async () => {
    const { user, props } = montar();
    const b = within(dialogo()).getByRole('button', { name: T.cancel });
    expect(b).toHaveAttribute('type', 'button');
    await user.click(b);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it('Escape llama onCancel', async () => {
    const { user, props } = montar();
    await user.keyboard('{Escape}');
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('Escape deja de oírse al desmontar', async () => {
    const { user, props, unmount } = montar();
    unmount();
    await user.keyboard('{Escape}');
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it('todos los botones son type=button y los svg son aria-hidden', () => {
    const { container } = montar();
    for (const b of Array.from(container.querySelectorAll('button'))) expect(b).toHaveAttribute('type', 'button');
    for (const s of Array.from(container.querySelectorAll('svg'))) expect(s).toHaveAttribute('aria-hidden', 'true');
  });

  it('orden: título, cuerpo, círculos, cantidad, número, nota, pista y botones', () => {
    montar();
    const antes = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const titulo = within(dialogo()).getByText(T.orderTitle('6205-2RS', 'NSK', 'Nordwälz Lager'));
    const orden = [
      titulo,
      within(dialogo()).getByText(T.orderBody),
      dialogo().querySelector('fieldset') as Node,
      cantidad(),
      numero(),
      nota(),
      within(dialogo()).getByText(T.encryptedHint),
      within(dialogo()).getByRole('button', { name: T.cancel }),
      enviar(),
    ];
    for (let i = 0; i < orden.length - 1; i++) expect(antes(orden[i]!, orden[i + 1]!), `paso ${i}`).toBe(true);
  });
});

// ── Restricciones de los ficheros de salida ──────────────────────────────────────────────────────────────────

const cssFiles = import.meta.glob('./DirectOrder.module.css', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const css = cssFiles['./DirectOrder.module.css'];
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('DirectOrder.tsx · restricciones del fuente', () => {
  it('importa textos, formato y celdas de lib/member-prices, sin reimplementarlos', () => {
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/member-prices['"]/);
    for (const nombre of ['MEMBER_PRICE_TEXTS', 'orderableCells', 'formatMemberPrice']) expect(source, nombre).toContain(nombre);
    expect(source).not.toMatch(/Intl\.(NumberFormat|DateTimeFormat)|toLocale(Date|String|Time)/);
  });

  it('ningún literal visible a mano: los textos de MEMBER_PRICE_TEXTS no van entre comillas ni como JSX', () => {
    const literales = (Object.values(T) as unknown[]).filter((v): v is string => typeof v === 'string' && v.length > 3);
    expect(literales.length).toBeGreaterThan(8);
    for (const v of literales) {
      expect(source, `«${v}» está escrito a mano`).not.toContain(`'${v}'`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`"${v}"`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`>${v}<`);
    }
  });

  it('solo useState, useId y un useEffect; sin red, almacenamiento, any, console ni diálogos del navegador', () => {
    expect(source).not.toMatch(/\buse(LayoutEffect|Callback|Memo|Reducer|Context|Transition|Deferred\w*|Ref)\b/);
    expect((source.match(/\buseEffect\s*\(/g) ?? []).length).toBeLessThanOrEqual(1);
    expect(source).toMatch(/\buseState\b/);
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

  it('conserva los exports y las props del esqueleto', () => {
    for (const e of [
      /export interface MemberPriceCellProps/,
      /export function MemberPriceCell\(/,
      /export interface OrderButtonProps/,
      /export function OrderButton\(/,
      /export interface DirectOrderDraft/,
      /export interface DirectOrderModalProps/,
      /export function DirectOrderModal\(/,
    ]) {
      expect(source).toMatch(e);
    }
    for (const campo of [
      'cells: Cell[] | undefined',
      'onOrder: () => void',
      'circleId: string',
      'quantity: number',
      'customerOrderNumber: string | null',
      'notes: string | null',
      'partNumber: string',
      'brand: string',
      'orgName: string',
      'stock: number | null',
      'cells: Cell[]',
      'busy: boolean',
      'error: string | null',
      'onSubmit: (draft: DirectOrderDraft) => void',
      'onCancel: () => void',
    ]) {
      expect(source, campo).toContain(campo);
    }
  });

  it('usa el módulo CSS propio y toda clase que pide existe en él', () => {
    expect(source).toMatch(/from ['"]\.\/DirectOrder\.module\.css['"]/);
    expect(css, 'falta app/src/screens/search/DirectOrder.module.css').toBeTruthy();
    const definidas = new Set([...sinComentarios(css ?? '').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
    const usadas = [
      ...[...source.matchAll(/\bstyles\.([A-Za-z_]\w*)/g)].map((m) => m[1]!),
      ...[...source.matchAll(/\bstyles\[\s*['"]([\w-]+)['"]\s*\]/g)].map((m) => m[1]!),
    ];
    expect(usadas.length).toBeGreaterThan(5);
    for (const c of usadas) expect(definidas.has(c), `la clase «${c}» no está en DirectOrder.module.css`).toBe(true);
  });
});

describe('DirectOrder.module.css · restricciones del estilo', () => {
  it('el fichero existe', () => {
    expect(css, 'falta app/src/screens/search/DirectOrder.module.css').toBeTruthy();
  });

  it('ni un color literal: ni hex, ni rgb(), ni rgba(), ni hsl()', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio.length).toBeGreaterThan(300);
    expect(limpio).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(limpio).not.toMatch(/\b(rgb|rgba|hsl|hsla)\s*\(/i);
    expect(limpio).toMatch(/var\(--bw-/);
  });

  it('todo var(--bw-…) es un token que existe en tokens.css', () => {
    const limpio = sinComentarios(css ?? '');
    const usados = [...limpio.matchAll(/var\(\s*(--bw-[\w-]+)/g)].map((m) => m[1]!);
    expect(usados.length).toBeGreaterThan(3);
    const conocidos = [...tokens.matchAll(/(--bw-[\w-]+)\s*:/g)].map((m) => m[1]!);
    expect(conocidos.length).toBeGreaterThan(50);
    for (const t of usados) expect(conocidos, `token «${t}» desconocido`).toContain(t);
  });

  it('el precio va en mono con peso 600', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toContain('var(--bw-font-mono)');
    expect(limpio).toMatch(/font-weight:\s*600/);
  });

  it('el diálogo: velo --bw-sidebar-overlay, z-index 200, 480px máximo, padding 26px 28px y radio 10px', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toContain('var(--bw-sidebar-overlay)');
    expect(limpio).toMatch(/z-index:\s*200\b/);
    expect(limpio).toMatch(/max-width:\s*480px/);
    expect(limpio).toMatch(/padding:\s*26px\s+28px/);
    expect(limpio).toMatch(/border-radius:\s*10px/);
    expect(limpio).toMatch(/position:\s*fixed/);
  });

  it('la opción de círculo: borde 1px, radio 6px, padding 9px 12px, y la marcada con borde y fondo de acento', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/border-radius:\s*6px/);
    expect(limpio).toMatch(/padding:\s*9px\s+12px/);
    expect(limpio).toMatch(/border:\s*1px solid var\(--bw-/);
    expect(limpio).toContain('var(--bw-calibration-blue)');
    expect(limpio).toContain('var(--bw-icon-tint-blue)');
  });

  it('la segunda línea de precio lleva 4px de margen superior y el aviso de stock 12px', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toMatch(/margin-top:\s*4px/);
    expect(limpio).toMatch(/font-size:\s*12px/);
  });

  it('SCROLL: max-height y overflow-y solo en reglas del diálogo, y max-height es 90vh', () => {
    const limpio = sinComentarios(css ?? '');
    const reglas = [...limpio.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), cuerpo: m[2]! }));
    for (const r of reglas) {
      if (/overflow-y\s*:|max-height\s*:/.test(r.cuerpo)) {
        expect(r.sel, `«${r.sel}» declara scroll vertical y no es un diálogo`).toMatch(/modal|dialog|overlay/i);
      }
    }
    for (const m of limpio.matchAll(/max-height\s*:\s*([^;}]+)/g)) expect(m[1]!.trim()).toBe('90vh');
    expect(limpio).not.toMatch(/(^|[;{\s])height\s*:\s*(\d+vh|100%|calc\()/);
    expect(limpio).not.toMatch(/\boverflow\s*:\s*(auto|scroll)/);
  });

  it('a 375px nada se sale: el texto largo se parte o los flex admiten encoger (overflow-wrap, min-width 0)', () => {
    expect(sinComentarios(css ?? '')).toMatch(
      /overflow-wrap:\s*(anywhere|break-word)|word-break:\s*break-word|min-width:\s*0/,
    );
  });
});
