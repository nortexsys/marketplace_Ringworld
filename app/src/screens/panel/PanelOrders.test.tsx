import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PanelOrders, type PanelOrdersProps } from './PanelOrders';
import source from './PanelOrders.tsx?raw';
import { PANEL_ORDERS_TEXTS as T, PANEL_ORDER_STATUSES, type PanelOrdersData } from '../../lib/panel-orders';

/**
 * CONTRATO DE ACEPTACIÓN · `PanelOrders` (PANEL-01-C · bloque «Pedidos» del Panel,
 * `harness/tasks/PANEL-PEDIDOS.json`; `add-purchase-orders` 4.4). Escrito por Claude Sonnet 5.5 antes de la
 * corrida del arnés (CLAUDE.md §3); el Coder no lo ve. Aserta lo que `component_api` fija (estructura, data-testid,
 * aria, orden de los recuentos, callbacks) con los literales de `PANEL_ORDERS_TEXTS`, y las restricciones de los dos
 * ficheros de salida. El CSS se lee con `import.meta.glob`: si `PanelOrders.module.css` no existe, sus tests fallan.
 */

const DATOS: PanelOrdersData = {
  purchases: {
    role: 'CLIENTE',
    counts: { EN_CURSO: 3, ENTREGADO: 12, CANCELADO: 0, DEVUELTO: 1 },
    monthAmounts: ['194,00 EUR', '1.250,50 USD'],
  },
  sales: {
    role: 'PROVEEDOR',
    counts: { EN_CURSO: 7, ENTREGADO: 0, CANCELADO: 2, DEVUELTO: 5 },
    monthAmounts: [],
  },
  unseen: 4,
  monthName: 'diciembre',
};

const OTROS: PanelOrdersData = {
  purchases: {
    role: 'CLIENTE',
    counts: { EN_CURSO: 21, ENTREGADO: 22, CANCELADO: 23, DEVUELTO: 24 },
    monthAmounts: ['10,00 GBP'],
  },
  sales: {
    role: 'PROVEEDOR',
    counts: { EN_CURSO: 31, ENTREGADO: 32, CANCELADO: 33, DEVUELTO: 34 },
    monthAmounts: ['5,00 CHF', '6,00 EUR', '7,00 USD'],
  },
  unseen: 1,
  monthName: 'marzo',
};

function montar(over: Partial<PanelOrdersProps> = {}) {
  const props: PanelOrdersProps = { data: DATOS, error: null, onOpen: vi.fn(), ...over };
  const user = userEvent.setup();
  const utils = render(<PanelOrders {...props} />);
  return { ...utils, user, props };
}

const raiz = () => screen.getByTestId('panel-orders');
const compras = () => screen.getByTestId('panel-orders-purchases');
const ventas = () => screen.getByTestId('panel-orders-sales');
const cuentas = (col: HTMLElement) => within(col).getAllByTestId('panel-orders-count');
const antes = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('PanelOrders · estructura', () => {
  it('es un section con data-testid panel-orders, rotulado por su h2', () => {
    montar();
    expect(raiz().tagName).toBe('SECTION');
    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h2.textContent).toBe(T.title);
    const id = raiz().getAttribute('aria-labelledby');
    expect(id).toBeTruthy();
    expect(h2.id).toBe(id);
    expect(screen.getByRole('region', { name: T.title })).toBe(raiz());
  });

  it('la cabecera lleva un svg decorativo antes del título', () => {
    const { container } = montar();
    const h2 = screen.getByRole('heading', { level: 2 });
    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs.length).toBeGreaterThan(0);
    for (const s of svgs) expect(s).toHaveAttribute('aria-hidden', 'true');
    expect(svgs.some((s) => antes(s, h2) && raiz().contains(s))).toBe(true);
  });

  it('todo button es type=button', () => {
    montar();
    const botones = screen.getAllByRole('button');
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) expect(b).toHaveAttribute('type', 'button');
  });
});

describe('PanelOrders · píldora de nuevos', () => {
  it('con unseen > 0 muestra newCount(unseen) con su data-testid, fuera del h2', () => {
    montar();
    const pildora = screen.getByTestId('panel-orders-new');
    expect(pildora.textContent).toBe(T.newCount(4));
    expect(pildora.textContent).toBe('4 nuevos');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(T.title);
    expect(raiz().contains(pildora)).toBe(true);
  });

  it('en singular dice «1 nuevo»', () => {
    montar({ data: { ...DATOS, unseen: 1 } });
    expect(screen.getByTestId('panel-orders-new').textContent).toBe(T.newCount(1));
    expect(screen.getByTestId('panel-orders-new').textContent).toBe('1 nuevo');
  });

  it('con unseen 0 no hay píldora', () => {
    montar({ data: { ...DATOS, unseen: 0 } });
    expect(screen.getByTestId('panel-orders-purchases')).toBeInTheDocument();
    expect(screen.queryByTestId('panel-orders-new')).toBeNull();
  });

  it('sin datos (cargando) no hay píldora', () => {
    montar({ data: null });
    expect(screen.getByTestId('panel-orders-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('panel-orders-new')).toBeNull();
  });
});

describe('PanelOrders · botón abrir', () => {
  it('es un button nativo con aria-label y llama a onOpen una vez por clic', async () => {
    const { user, props } = montar();
    const boton = screen.getByTestId('panel-orders-open');
    expect(boton.tagName).toBe('BUTTON');
    expect(boton).toHaveAttribute('type', 'button');
    expect(boton).toHaveAttribute('aria-label', T.open);
    expect(screen.getByRole('button', { name: T.open })).toBe(boton);
    expect(boton.querySelector('svg')).not.toBeNull();
    expect(props.onOpen).not.toHaveBeenCalled();
    await user.click(boton);
    expect(props.onOpen).toHaveBeenCalledTimes(1);
    expect(props.onOpen).toHaveBeenCalledWith();
  });

  it('también está mientras carga y con error', async () => {
    const a = montar({ data: null });
    expect(screen.getByTestId('panel-orders-open')).toHaveAttribute('aria-label', T.open);
    await a.user.click(screen.getByTestId('panel-orders-open'));
    expect(a.props.onOpen).toHaveBeenCalledTimes(1);
    a.unmount();
    const b = montar({ error: 'caída' });
    expect(screen.getByTestId('panel-orders-open')).toHaveAttribute('aria-label', T.open);
    await b.user.click(screen.getByTestId('panel-orders-open'));
    expect(b.props.onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('PanelOrders · error', () => {
  it('es un p role=alert con el texto fijo, un espacio y el error tal cual', () => {
    montar({ data: null, error: 'timeout de red' });
    const alerta = screen.getByTestId('panel-orders-error');
    expect(alerta.tagName).toBe('P');
    expect(alerta).toHaveAttribute('role', 'alert');
    expect(alerta.textContent).toBe(`${T.error} timeout de red`);
    expect(screen.getByRole('alert')).toBe(alerta);
  });

  it('con error no pinta columnas, recuentos, carga ni pista, aunque haya datos', () => {
    montar({ data: DATOS, error: 'fallo' });
    expect(screen.queryByTestId('panel-orders-purchases')).toBeNull();
    expect(screen.queryByTestId('panel-orders-sales')).toBeNull();
    expect(screen.queryAllByTestId('panel-orders-count')).toHaveLength(0);
    expect(screen.queryByTestId('panel-orders-loading')).toBeNull();
    expect(screen.queryByText(T.hint)).toBeNull();
    expect(screen.queryByTestId('panel-orders-new')).toBeNull();
  });

  it('sin error no hay alerta', () => {
    montar();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByTestId('panel-orders-error')).toBeNull();
  });
});

describe('PanelOrders · cargando', () => {
  it('es un p aria-busy vacío, sin texto, y no pinta columnas ni pista ni alerta', () => {
    montar({ data: null });
    const carga = screen.getByTestId('panel-orders-loading');
    expect(carga.tagName).toBe('P');
    expect(carga).toHaveAttribute('aria-busy', 'true');
    expect((carga.textContent ?? '').trim()).toBe('');
    expect(screen.queryByTestId('panel-orders-purchases')).toBeNull();
    expect(screen.queryByTestId('panel-orders-sales')).toBeNull();
    expect(screen.queryByText(T.hint)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con datos no hay indicador de carga', () => {
    montar();
    expect(screen.queryByTestId('panel-orders-loading')).toBeNull();
  });
});

describe('PanelOrders · las dos columnas', () => {
  it('Compras primero y Ventas después, cada una con su título', () => {
    montar();
    expect(antes(compras(), ventas())).toBe(true);
    expect(within(compras()).getByText(T.purchases)).toBeInTheDocument();
    expect(within(ventas()).getByText(T.sales)).toBeInTheDocument();
    expect(within(compras()).queryByText(T.sales)).toBeNull();
    expect(within(ventas()).queryByText(T.purchases)).toBeNull();
  });

  it('cada columna lleva cuatro recuentos en el orden de PANEL_ORDER_STATUSES con su data-status', () => {
    montar();
    for (const col of [compras(), ventas()]) {
      const c = cuentas(col);
      expect(c).toHaveLength(4);
      expect(c.map((x) => x.getAttribute('data-status'))).toEqual([...PANEL_ORDER_STATUSES]);
      expect(PANEL_ORDER_STATUSES).toEqual(['EN_CURSO', 'ENTREGADO', 'CANCELADO', 'DEVUELTO']);
    }
  });

  it('cada recuento lleva el número grande y debajo la etiqueta del estado', () => {
    montar();
    const esperado = (lado: PanelOrdersData['purchases']) =>
      PANEL_ORDER_STATUSES.map((e) => [String(lado.counts[e]), T.statusLabels[e]]);
    const lee = (col: HTMLElement) =>
      cuentas(col).map((c) => {
        const t = c.textContent ?? '';
        return [t.replace(T.statusLabels[c.getAttribute('data-status') as keyof typeof T.statusLabels], '').trim(), t];
      });
    esperado(DATOS.purchases).forEach(([n, etiqueta], i) => {
      const [numero, completo] = lee(compras())[i]!;
      expect(numero).toBe(n);
      expect(completo!.indexOf(n!)).toBeLessThan(completo!.indexOf(etiqueta!));
    });
    esperado(DATOS.sales).forEach(([n, etiqueta], i) => {
      const [numero, completo] = lee(ventas())[i]!;
      expect(numero).toBe(n);
      expect(completo!.indexOf(n!)).toBeLessThan(completo!.indexOf(etiqueta!));
    });
  });

  it('el cero se pinta como 0, no se omite', () => {
    montar();
    expect(cuentas(compras())[2]!.textContent).toContain('0');
    expect(cuentas(compras())[2]!.textContent).toContain(T.statusLabels.CANCELADO);
    expect(cuentas(ventas())[1]!.textContent).toContain('0');
  });

  it('los números salen de cada lado: Compras de purchases, Ventas de sales', () => {
    montar({ data: OTROS });
    expect(cuentas(compras()).map((c) => c.getAttribute('data-status'))).toEqual([...PANEL_ORDER_STATUSES]);
    expect(cuentas(compras()).map((c) => (c.textContent ?? '').match(/\d+/)?.[0])).toEqual(['21', '22', '23', '24']);
    expect(cuentas(ventas()).map((c) => (c.textContent ?? '').match(/\d+/)?.[0])).toEqual(['31', '32', '33', '34']);
  });

  it('las etiquetas de los cuatro estados vienen de PANEL_ORDERS_TEXTS.statusLabels', () => {
    montar();
    for (const e of PANEL_ORDER_STATUSES) {
      expect(within(compras()).getByText(T.statusLabels[e])).toBeInTheDocument();
      expect(within(ventas()).getByText(T.statusLabels[e])).toBeInTheDocument();
    }
  });
});

describe('PanelOrders · línea del mes', () => {
  it('Compras: el texto del mes y, en negrita, los importes unidos por « · »', () => {
    montar();
    const b = within(compras()).getByTestId('panel-orders-month');
    expect(b.tagName).toBe('B');
    expect(b.textContent).toBe('194,00 EUR · 1.250,50 USD');
    expect(b.textContent).toBe(DATOS.purchases.monthAmounts.join(' · '));
    const linea = b.parentElement!;
    expect(linea.textContent).toContain(T.monthPurchases('diciembre'));
    expect((linea.textContent ?? '').indexOf(T.monthPurchases('diciembre'))).toBeLessThan((linea.textContent ?? '').indexOf('194,00'));
  });

  it('Ventas sin importes: muestra noAmounts en la negrita', () => {
    montar();
    const b = within(ventas()).getByTestId('panel-orders-month');
    expect(b.tagName).toBe('B');
    expect(b.textContent).toBe(T.noAmounts);
    expect(b.parentElement!.textContent).toContain(T.monthSales('diciembre'));
  });

  it('el nombre del mes sale de los datos y cada columna lleva el suyo', () => {
    montar({ data: OTROS });
    const bc = within(compras()).getByTestId('panel-orders-month');
    const bv = within(ventas()).getByTestId('panel-orders-month');
    expect(bc.parentElement!.textContent).toContain(T.monthPurchases('marzo'));
    expect(bv.parentElement!.textContent).toContain(T.monthSales('marzo'));
    expect(bc.parentElement!.textContent).not.toContain('diciembre');
    expect(bc.textContent).toBe('10,00 GBP');
    expect(bv.textContent).toBe('5,00 CHF · 6,00 EUR · 7,00 USD');
  });

  it('un solo importe va sin separador', () => {
    montar({ data: OTROS });
    expect(within(compras()).getByTestId('panel-orders-month').textContent).not.toContain('·');
  });
});

describe('PanelOrders · pista', () => {
  it('la pista va tal cual, debajo de las dos columnas', () => {
    montar();
    const pista = screen.getByText(T.hint);
    expect(raiz().contains(pista)).toBe(true);
    expect(antes(compras(), pista)).toBe(true);
    expect(antes(ventas(), pista)).toBe(true);
    expect(compras().contains(pista)).toBe(false);
    expect(ventas().contains(pista)).toBe(false);
  });
});

// ── Restricciones de los ficheros de salida ──────────────────────────────────────────────────────────────────

const cssFiles = import.meta.glob('./PanelOrders.module.css', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const css = cssFiles['./PanelOrders.module.css'];
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('PanelOrders.tsx · restricciones del fuente', () => {
  it('importa los textos y el orden de lib/panel-orders, sin reimplementarlos ni formatear', () => {
    expect(source).toMatch(/from ['"]\.\.\/\.\.\/lib\/panel-orders['"]/);
    expect(source).toContain('PANEL_ORDERS_TEXTS');
    expect(source).toContain('PANEL_ORDER_STATUSES');
    expect(source).not.toMatch(/Intl\.|toLocale(Date|String|Time)|toFixed/);
    expect(source).not.toMatch(/\.reduce\s*\(/);
  });

  it('ningún literal visible a mano: nada de PANEL_ORDERS_TEXTS entre comillas ni como texto de JSX', () => {
    const planos = (Object.values(T) as unknown[]).filter((v): v is string => typeof v === 'string');
    for (const v of planos) {
      expect(source, `«${v}» está escrito a mano`).not.toContain(`'${v}'`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`"${v}"`);
      expect(source, `«${v}» está escrito a mano`).not.toContain(`>${v}<`);
    }
    for (const v of Object.values(T.statusLabels)) {
      expect(source).not.toContain(`'${v}'`);
      expect(source).not.toContain(`"${v}"`);
      expect(source).not.toContain(`>${v}<`);
    }
    expect(source).not.toMatch(/\b\d+ nuevos?\b/);
    expect(source).not.toMatch(/(Compras|Ventas) de /);
  });

  it('sin hooks, sin estado ni efectos', () => {
    expect(source).not.toMatch(/\buse[A-Z]\w*\s*[(<]/);
    expect(source).not.toMatch(/from ['"]react['"]/);
  });

  it('sin red, sin almacenamiento, sin any, sin console, sin HTML crudo', () => {
    expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|supabase|localStorage|sessionStorage|WebSocket/);
    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
    expect(source).not.toMatch(/:\s*any\b|<any>|\bas any\b/);
    expect(source).not.toMatch(/\bconsole\./);
    expect(source).not.toMatch(/Rinworld|Ringworld/);
  });

  it('no usa iconos de fuente ti ti-*', () => {
    expect(source).not.toMatch(/\bti ti-|className=["'`][^"'`]*\bti-/);
  });

  it('exporta PanelOrders y PanelOrdersProps con la interfaz de la tarea', () => {
    expect(source).toMatch(/export interface PanelOrdersProps/);
    expect(source).toMatch(/export function PanelOrders\(/);
    for (const campo of ['data: PanelOrdersData | null', 'error: string | null', 'onOpen: () => void']) {
      expect(source).toContain(campo);
    }
  });

  it('usa el módulo CSS de al lado', () => {
    expect(source).toMatch(/from ['"]\.\/PanelOrders\.module\.css['"]/);
  });
});

describe('PanelOrders.module.css · restricciones del estilo', () => {
  it('el fichero existe', () => {
    expect(css, 'falta app/src/screens/panel/PanelOrders.module.css').toBeTruthy();
  });

  it('ni un color literal: ni hex, ni rgb(), ni rgba(), ni hsl()', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio.length).toBeGreaterThan(200);
    expect(limpio).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(limpio).not.toMatch(/\b(rgb|rgba|hsl|hsla)\s*\(/i);
    expect(limpio).toMatch(/var\(--bw-/);
  });

  it('sin scroll propio: ni height, ni max-height, ni overflow-y', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio.length).toBeGreaterThan(200);
    expect(limpio).not.toMatch(/(?<![-\w])(max-)?height\s*:/);
    expect(limpio).not.toMatch(/overflow-y\s*:/);
    expect(limpio).not.toMatch(/\boverflow\s*:\s*(auto|scroll)/);
  });

  it('usa los tokens del aprobado y una sola columna por debajo de 700 px', () => {
    const limpio = sinComentarios(css ?? '');
    expect(limpio).toContain('var(--bw-font-title)');
    expect(limpio).toContain('var(--bw-ink-steel)');
    expect(limpio).toContain('var(--bw-text-secondary)');
    expect(limpio).toMatch(/repeat\(\s*4\s*,/);
    expect(limpio).toMatch(/@media\s*\(\s*max-width:\s*700px\s*\)/);
  });
});
