import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PartnerPricesBoard, type PartnerPricesBoardProps } from './PartnerPricesBoard';
import {
  PARTNER_PRICES_TEXTS as T,
  TARIFF_FILTERS,
  type CirclePriceCell,
  type PartnerPricesView,
  type TariffCircle,
  type TariffPage,
  type TariffRow,
} from '../../lib/partner-prices';

/**
 * CONTRATO DE ACEPTACIÓN · `PartnerPricesBoard` (INV-08 · Precios para socios, `harness/tasks/INV-08.json`).
 * Escrito por Claude Sonnet 5.5 antes de la corrida; el Coder no lo ve. Cubre los nueve puntos de su
 * `component_api` con datos de prueba a mano (sin red). Todo literal que se espera sale de `PARTNER_PRICES_TEXTS`
 * o de `TARIFF_FILTERS`; los nombres de círculo, las cifras y los importes son datos de prueba.
 */

const NORTE: TariffCircle = {
  id: 'c-norte',
  name: 'Norte',
  scope: 'TODO',
  canWrite: true,
  priced: 12345,
  pending: 3,
  withoutStock: 7,
  lastLoad: '28 Nov 2026 · María López',
};
const CENTRO: TariffCircle = {
  id: 'c-centro',
  name: 'Centro',
  scope: 'TARIFA',
  canWrite: false,
  priced: 0,
  pending: 0,
  withoutStock: 0,
  lastLoad: null,
};

function vista(over: Partial<PartnerPricesView> = {}): PartnerPricesView {
  return { circles: [NORTE, CENTRO], marketHidden: false, isAdmin: true, notices: [], ...over };
}

function fila(over: Partial<TariffRow> = {}): TariffRow {
  return {
    key: 'line-1',
    lineId: 'line-1',
    partNumber: '6205-2RS',
    brand: 'SKF',
    partKey: '62052RS',
    brandKey: 'SKF',
    quantity: 840,
    country: 'ES',
    stateLabel: `${T.stateStock} · ES`,
    stateTone: 'ok',
    partnersOnly: false,
    prices: {
      'c-norte': { state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' },
      'c-centro': { state: 'none' },
    },
    ...over,
  };
}

function pagina(rows: TariffRow[], over: Partial<TariffPage> = {}): TariffPage {
  return { rows, total: rows.length, page: 1, pages: 1, caption: '1 resultado para «6205»', ...over };
}

function props(over: Partial<PartnerPricesBoardProps> = {}) {
  const fns = {
    onBack: vi.fn(),
    onSearchChange: vi.fn(),
    onSearchSubmit: vi.fn(),
    onSearchClear: vi.fn(),
    onFilter: vi.fn(),
    onPage: vi.fn(),
    onEdit: vi.fn(),
    onPartnersOnly: vi.fn(),
    onMarketHidden: vi.fn(),
    onCircleScope: vi.fn(),
    onDownload: vi.fn(),
    onImport: vi.fn(),
  };
  const p: PartnerPricesBoardProps = {
    view: vista(),
    progress: [],
    search: '',
    filter: null,
    page: null,
    searching: false,
    busy: false,
    error: null,
    notice: null,
    ...fns,
    ...over,
  };
  return { p, fns };
}

function montar(over: Partial<PartnerPricesBoardProps> = {}) {
  const { p, fns } = props(over);
  const r = render(<PartnerPricesBoard {...p} />);
  return { ...fns, ...r };
}

const es = (n: number) => n.toLocaleString('es-ES');
const tabla = () => screen.getByTestId('tariff-table');
const filas = () => screen.getAllByTestId('tariff-row');
const celdasPrecio = (f: HTMLElement) => within(f).getAllByTestId('price-cell');

describe('PartnerPricesBoard · (1) cabecera', () => {
  it('raíz, miga con botón «Inventario», separador oculto, antetítulo, h1 e intro', async () => {
    const m = montar();
    const raiz = screen.getByTestId('partner-prices');
    const nav = within(raiz).getByRole('navigation');
    const atras = within(nav).getByTestId('partner-prices-back');
    expect(atras.tagName).toBe('BUTTON');
    expect(atras).toHaveAttribute('type', 'button');
    expect(atras).toHaveTextContent(T.breadcrumbParent);
    const sep = within(nav).getByText('/');
    expect(sep.tagName).toBe('SPAN');
    expect(sep).toHaveAttribute('aria-hidden', 'true');
    expect(nav).toHaveTextContent(T.breadcrumbCurrent);
    await userEvent.click(atras);
    expect(m.onBack).toHaveBeenCalledTimes(1);

    // El antetítulo «Inventario» está fuera de la miga.
    const eyebrows = screen.getAllByText(T.eyebrow).filter((el) => !nav.contains(el));
    expect(eyebrows.length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1, name: T.title })).toBeInTheDocument();
    expect(screen.getByText(T.intro).tagName).toBe('P');
  });

  it('el orden de la raíz es cabecera, audiencia, resumen, barra, tabla y ayuda', () => {
    montar();
    const h1 = screen.getByRole('heading', { level: 1 });
    const orden = [
      h1,
      screen.getByTestId('audience'),
      screen.getByTestId('tariff-summary'),
      screen.getByTestId('tariff-search'),
      screen.getByTestId('tariff-table'),
      screen.getByText(T.footerHint),
    ];
    for (let i = 0; i < orden.length - 1; i++) {
      const a = orden[i] as HTMLElement;
      const b = orden[i + 1] as HTMLElement;
      expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe('PartnerPricesBoard · (2) avisos, error y notice', () => {
  it('un aviso por cada texto de view.notices y después uno por cada de progress, en orden, con svg', () => {
    montar({ view: vista({ notices: ['Aviso de clave A', 'Aviso de clave B'] }), progress: ['Recifrando 1 de 9'] });
    const avisos = screen.getAllByTestId('partner-prices-notice');
    expect(avisos.map((a) => a.textContent?.trim())).toEqual(['Aviso de clave A', 'Aviso de clave B', 'Recifrando 1 de 9']);
    for (const a of avisos) {
      expect(a).toHaveAttribute('role', 'status');
      const svg = a.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('sin avisos, ni error ni notice, no hay ninguno de los tres', () => {
    montar();
    expect(screen.queryByTestId('partner-prices-notice')).toBeNull();
    expect(screen.queryByTestId('partner-prices-error')).toBeNull();
    expect(screen.queryByTestId('partner-prices-ok')).toBeNull();
  });

  it('error es un <p role=alert> y notice un <p role=status>', () => {
    montar({ error: 'La base lo rechazó', notice: T.savedNotice });
    const e = screen.getByTestId('partner-prices-error');
    expect(e.tagName).toBe('P');
    expect(e).toHaveAttribute('role', 'alert');
    expect(e).toHaveTextContent('La base lo rechazó');
    const ok = screen.getByTestId('partner-prices-ok');
    expect(ok.tagName).toBe('P');
    expect(ok).toHaveAttribute('role', 'status');
    expect(ok).toHaveTextContent(T.savedNotice);
  });
});

describe('PartnerPricesBoard · (3) sin círculos', () => {
  it('solo el texto: ni audiencia, ni resumen, ni barra, ni tabla, ni ayuda', () => {
    montar({ view: vista({ circles: [] }) });
    const p = screen.getByTestId('partner-prices-no-circles');
    expect(p.tagName).toBe('P');
    expect(p).toHaveTextContent(T.noCircles);
    expect(screen.queryByTestId('audience')).toBeNull();
    expect(screen.queryByTestId('tariff-summary')).toBeNull();
    expect(screen.queryByTestId('tariff-search')).toBeNull();
    expect(screen.queryByTestId('tariff-table')).toBeNull();
    expect(screen.queryByTestId('tariff-filter')).toBeNull();
    expect(screen.queryByTestId('tariff-download')).toBeNull();
    expect(screen.queryByTestId('tariff-import')).toBeNull();
    expect(screen.queryByText(T.footerHint)).toBeNull();
    expect(screen.queryByText(T.audienceAdminOnly)).toBeNull();
  });

  it('la cabecera y los avisos siguen saliendo, y el aviso va antes que el texto', () => {
    montar({ view: vista({ circles: [], notices: ['Un aviso'] }), error: 'Un error' });
    expect(screen.getByRole('heading', { level: 1, name: T.title })).toBeInTheDocument();
    const aviso = screen.getByTestId('partner-prices-notice');
    const error = screen.getByTestId('partner-prices-error');
    const sin = screen.getByTestId('partner-prices-no-circles');
    expect(aviso.compareDocumentPosition(sin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(error.compareDocumentPosition(sin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('con círculos no sale el texto de «sin círculos»', () => {
    montar();
    expect(screen.queryByTestId('partner-prices-no-circles')).toBeNull();
  });
});

describe('PartnerPricesBoard · (4) audiencia', () => {
  const grupoMercado = () => within(screen.getByTestId('audience-market')).getByRole('group', { name: T.audienceGroupLabel(T.audienceMarket) });
  const filaCirculo = (id: string) =>
    screen.getAllByTestId('audience-circle').find((f) => f.getAttribute('data-circle-id') === id) as HTMLElement;

  it('título, fila del mercado con nombre, ayuda y grupo con sus dos botones', () => {
    montar();
    const sec = screen.getByTestId('audience');
    expect(sec.tagName).toBe('SECTION');
    expect(sec).toHaveTextContent(T.audienceTitle);
    const m = screen.getByTestId('audience-market');
    expect(m).toHaveTextContent(T.audienceMarket);
    expect(m).toHaveTextContent(T.audienceMarketHint);
    const botones = within(grupoMercado()).getAllByRole('button');
    expect(botones.map((b) => b.textContent?.trim())).toEqual([T.audienceMarketAll, T.audienceMarketNone]);
    for (const b of botones) expect(b).toHaveAttribute('type', 'button');
  });

  it('mercado visible: «Todo menos Solo socios» activo; pulsar el otro llama onMarketHidden(true), el activo no llama', async () => {
    const m = montar();
    const g = grupoMercado();
    const todo = within(g).getByRole('button', { name: T.audienceMarketAll });
    const nada = within(g).getByRole('button', { name: T.audienceMarketNone });
    expect(todo).toHaveAttribute('aria-pressed', 'true');
    expect(nada).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(todo);
    expect(m.onMarketHidden).not.toHaveBeenCalled();
    await userEvent.click(nada);
    expect(m.onMarketHidden).toHaveBeenCalledTimes(1);
    expect(m.onMarketHidden).toHaveBeenCalledWith(true);
  });

  it('mercado oculto: «Nada» activo y pulsar «Todo…» llama onMarketHidden(false)', async () => {
    const m = montar({ view: vista({ marketHidden: true }) });
    const g = grupoMercado();
    expect(within(g).getByRole('button', { name: T.audienceMarketNone })).toHaveAttribute('aria-pressed', 'true');
    expect(within(g).getByRole('button', { name: T.audienceMarketAll })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(within(g).getByRole('button', { name: T.audienceMarketNone }));
    expect(m.onMarketHidden).not.toHaveBeenCalled();
    await userEvent.click(within(g).getByRole('button', { name: T.audienceMarketAll }));
    expect(m.onMarketHidden).toHaveBeenCalledWith(false);
  });

  it('una fila por círculo en su orden, con su id, su svg, su nombre y su grupo', () => {
    montar();
    const f = screen.getAllByTestId('audience-circle');
    expect(f.map((x) => x.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-centro']);
    for (const x of f) {
      expect(x.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    expect(f[0]).toHaveTextContent(T.circleColumn('Norte'));
    expect(f[1]).toHaveTextContent(T.circleColumn('Centro'));
    const g = within(filaCirculo('c-norte')).getByRole('group', { name: T.audienceGroupLabel(T.circleColumn('Norte')) });
    expect(within(g).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      T.audienceCircleAll,
      T.audienceCircleTariff,
    ]);
  });

  it('aria-pressed sigue c.scope y pulsar el no activo llama onCircleScope(id, scope); el activo no llama', async () => {
    const m = montar();
    const norte = filaCirculo('c-norte');
    const centro = filaCirculo('c-centro');
    expect(within(norte).getByRole('button', { name: T.audienceCircleAll })).toHaveAttribute('aria-pressed', 'true');
    expect(within(norte).getByRole('button', { name: T.audienceCircleTariff })).toHaveAttribute('aria-pressed', 'false');
    expect(within(centro).getByRole('button', { name: T.audienceCircleAll })).toHaveAttribute('aria-pressed', 'false');
    expect(within(centro).getByRole('button', { name: T.audienceCircleTariff })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(norte).getByRole('button', { name: T.audienceCircleAll }));
    await userEvent.click(within(centro).getByRole('button', { name: T.audienceCircleTariff }));
    expect(m.onCircleScope).not.toHaveBeenCalled();
    await userEvent.click(within(norte).getByRole('button', { name: T.audienceCircleTariff }));
    expect(m.onCircleScope).toHaveBeenLastCalledWith('c-norte', 'TARIFA');
    await userEvent.click(within(centro).getByRole('button', { name: T.audienceCircleAll }));
    expect(m.onCircleScope).toHaveBeenLastCalledWith('c-centro', 'TODO');
    expect(m.onCircleScope).toHaveBeenCalledTimes(2);
  });

  it('si no es ADMIN, todos los botones de audiencia están disabled; la nota del administrador sale siempre', () => {
    montar({ view: vista({ isAdmin: false }) });
    const sec = screen.getByTestId('audience');
    for (const b of within(sec).getAllByRole('button')) expect(b).toBeDisabled();
    expect(within(sec).getAllByRole('button')).toHaveLength(2 + 2 * 2);
    expect(screen.getByText(T.audienceAdminOnly).tagName).toBe('P');
  });

  it('con busy, los botones de audiencia están disabled aunque sea ADMIN', () => {
    montar({ busy: true });
    for (const b of within(screen.getByTestId('audience')).getAllByRole('button')) expect(b).toBeDisabled();
  });

  it('ADMIN y sin busy: ninguno está disabled, y la nota del administrador sale también', () => {
    montar();
    for (const b of within(screen.getByTestId('audience')).getAllByRole('button')) expect(b).toBeEnabled();
    expect(screen.getByText(T.audienceAdminOnly)).toBeInTheDocument();
  });
});

describe('PartnerPricesBoard · (5) resumen', () => {
  it('título, cabecera de cinco columnas y una fila por círculo en su orden', () => {
    montar();
    const sec = screen.getByTestId('tariff-summary');
    expect(sec.tagName).toBe('SECTION');
    expect(sec).toHaveTextContent(T.summaryTitle);
    const t = within(sec).getByRole('table');
    expect(within(t).getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual([
      T.summaryCircle,
      T.summaryPriced,
      T.summaryPending,
      T.summaryWithoutStock,
      T.summaryLastLoad,
    ]);
    const filasResumen = screen.getAllByTestId('summary-row');
    expect(filasResumen.map((f) => f.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-centro']);
  });

  it('las cifras van con toLocaleString es-ES y la última carga tal cual', () => {
    montar();
    const [norte] = screen.getAllByTestId('summary-row') as [HTMLElement, HTMLElement];
    const c = within(norte).getAllByRole('cell');
    expect(c).toHaveLength(5);
    expect(c[0]).toHaveTextContent('Norte');
    expect(c[0]?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(c[1]).toHaveTextContent(es(12345));
    expect(c[2]).toHaveTextContent(es(3));
    expect(c[3]).toHaveTextContent(es(7));
    expect(c[4]).toHaveTextContent('28 Nov 2026 · María López');
  });

  it('lastLoad null se pinta «—»', () => {
    montar();
    const centro = screen.getAllByTestId('summary-row')[1] as HTMLElement;
    const c = within(centro).getAllByRole('cell');
    expect(c[4]).toHaveTextContent('—');
    expect(c[4]?.textContent?.trim()).toBe('—');
  });

  it('los pendientes mayores que 0 van dentro de un badge (un elemento propio); con 0 no hace falta', () => {
    montar();
    const [norte] = screen.getAllByTestId('summary-row') as [HTMLElement, HTMLElement];
    const celda = within(norte).getAllByRole('cell')[2] as HTMLElement;
    const badge = within(celda).getByText(es(3));
    expect(badge).not.toBe(celda);
    expect(celda.contains(badge)).toBe(true);
  });
});

describe('PartnerPricesBoard · (6) barra de filtros, buscador, descargar e importar', () => {
  it('un botón por cada filtro de TARIFF_FILTERS en su orden, dentro del grupo «Filtros de trabajo»', () => {
    montar();
    const g = screen.getByRole('group', { name: T.filterGroupLabel });
    const botones = within(g).getAllByTestId('tariff-filter');
    expect(botones.map((b) => b.textContent?.trim())).toEqual(TARIFF_FILTERS.map((f) => f.label));
    for (const b of botones) {
      expect(b.tagName).toBe('BUTTON');
      expect(b).toHaveAttribute('type', 'button');
      expect(b).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('el filtro activo lleva aria-pressed true; pulsar el activo llama onFilter(null) y otro llama onFilter(valor)', async () => {
    const activo = TARIFF_FILTERS[1];
    const otro = TARIFF_FILTERS[2];
    if (!activo || !otro) throw new Error('TARIFF_FILTERS tiene menos de tres filtros');
    const m = montar({ filter: activo.value });
    const botones = screen.getAllByTestId('tariff-filter');
    expect(botones.map((b) => b.getAttribute('aria-pressed'))).toEqual(
      TARIFF_FILTERS.map((f) => (f.value === activo.value ? 'true' : 'false')),
    );
    await userEvent.click(screen.getByRole('button', { name: activo.label }));
    expect(m.onFilter).toHaveBeenLastCalledWith(null);
    await userEvent.click(screen.getByRole('button', { name: otro.label }));
    expect(m.onFilter).toHaveBeenLastCalledWith(otro.value);
    expect(m.onFilter).toHaveBeenCalledTimes(2);
  });

  it('el buscador es un form role=search con un input type=search controlado, con etiqueta y placeholder', async () => {
    const m = montar({ search: '62' });
    const form = screen.getByTestId('tariff-search');
    expect(form.tagName).toBe('FORM');
    expect(form).toHaveAttribute('role', 'search');
    const campo = within(form).getByRole('searchbox', { name: T.searchLabel });
    expect(campo).toHaveAttribute('type', 'search');
    expect(campo).toHaveAttribute('placeholder', T.searchPlaceholder);
    expect(campo).toHaveValue('62');
    // Controlado: lo escrito no se queda en el campo, sale por onSearchChange con el texto completo.
    await userEvent.type(campo, '0');
    expect(m.onSearchChange).toHaveBeenCalledWith('620');
    expect(campo).toHaveValue('62');
  });

  it('Enter en el campo envía el formulario: onSearchSubmit una vez y sin recargar', async () => {
    const m = montar({ search: '6205' });
    const campo = screen.getByRole('searchbox', { name: T.searchLabel });
    await userEvent.type(campo, '{Enter}');
    expect(m.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it('el botón Buscar es el submit del formulario, con un svg oculto', async () => {
    const m = montar({ search: 'x' });
    const b = screen.getByRole('button', { name: T.searchSubmit });
    expect(b).toHaveAttribute('type', 'submit');
    expect(b.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await userEvent.click(b);
    expect(m.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it('el botón Borrar solo aparece con texto, con filtro o con página', async () => {
    const { unmount } = montar();
    expect(screen.queryByRole('button', { name: T.searchClear })).toBeNull();
    unmount();

    const a = montar({ search: 'abc' });
    const borrar = screen.getByRole('button', { name: T.searchClear });
    expect(borrar.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await userEvent.click(borrar);
    expect(a.onSearchClear).toHaveBeenCalledTimes(1);
    a.unmount();

    const f = montar({ filter: 'SIN_STOCK' });
    expect(screen.getByRole('button', { name: T.searchClear })).toBeInTheDocument();
    f.unmount();

    const p = montar({ page: pagina([fila()]) });
    expect(screen.getByRole('button', { name: T.searchClear })).toBeInTheDocument();
    p.unmount();
  });

  it('Descargar llama onDownload; Importar llama onImport', async () => {
    const m = montar();
    const d = screen.getByTestId('tariff-download');
    const i = screen.getByTestId('tariff-import');
    expect(d).toHaveTextContent(T.download);
    expect(i).toHaveTextContent(T.import);
    expect(d).toHaveAttribute('type', 'button');
    expect(i).toHaveAttribute('type', 'button');
    await userEvent.click(d);
    await userEvent.click(i);
    expect(m.onDownload).toHaveBeenCalledTimes(1);
    expect(m.onImport).toHaveBeenCalledTimes(1);
  });

  it('Importar está disabled si ningún círculo tiene canWrite, y Descargar no', async () => {
    const m = montar({ view: vista({ circles: [{ ...NORTE, canWrite: false }, CENTRO] }) });
    expect(screen.getByTestId('tariff-import')).toBeDisabled();
    expect(screen.getByTestId('tariff-download')).toBeEnabled();
    await userEvent.click(screen.getByTestId('tariff-import'));
    expect(m.onImport).not.toHaveBeenCalled();
  });

  it('Importar está activo en cuanto UN círculo tiene canWrite', () => {
    montar();
    expect(screen.getByTestId('tariff-import')).toBeEnabled();
  });
});

describe('PartnerPricesBoard · (7) tabla', () => {
  it('cabecera en dos filas con rowSpan, colSpan de las columnas de precio y «Acciones» oculto a la vista', () => {
    montar();
    const t = tabla();
    const filasCab = within(t).getAllByRole('row');
    const primera = filasCab[0] as HTMLElement;
    const segunda = filasCab[1] as HTMLElement;
    const ths1 = Array.from(primera.querySelectorAll('th'));
    expect(ths1.map((h) => h.textContent?.trim())).toEqual([
      T.colReference,
      T.colBrand,
      T.colQuantity,
      T.colState,
      T.colPartnersOnly,
      T.colPriceGroup,
      T.colActions,
    ]);
    const spans = ths1.map((h) => [h.getAttribute('rowspan'), h.getAttribute('colspan')]);
    for (const i of [0, 1, 2, 3, 4, 6]) expect(spans[i]?.[0]).toBe('2');
    expect(spans[5]?.[1]).toBe('2');
    const ths2 = Array.from(segunda.querySelectorAll('th'));
    expect(ths2.map((h) => h.textContent?.trim())).toEqual([T.circleColumn('Norte'), T.circleColumn('Centro')]);
    // «Acciones» solo para lectores: ni un texto visible suelto; la clase concreta es del Coder, pero el texto existe.
    expect(within(t).getByText(T.colActions)).toBeInTheDocument();
  });

  it('el colSpan del grupo de precio sigue al número de círculos', () => {
    montar({ view: vista({ circles: [NORTE] }) });
    const th = screen.getByText(T.colPriceGroup);
    expect(th).toHaveAttribute('colspan', '1');
  });

  it('la tabla está dentro de un contenedor propio (para el scroll horizontal)', () => {
    montar();
    expect(tabla().parentElement).not.toBeNull();
    expect(tabla().parentElement).not.toBe(screen.getByTestId('partner-prices'));
  });

  it('(a) searching: una sola fila de estado con role=status, todo el ancho y el texto de búsqueda', () => {
    montar({ searching: true, page: pagina([fila()]) });
    const s = screen.getByTestId('tariff-searching');
    expect(s).toHaveAttribute('role', 'status');
    expect(s).toHaveTextContent(T.searching);
    expect(s).toHaveAttribute('colspan', String(5 + 2 + 1));
    expect(screen.queryByTestId('tariff-row')).toBeNull();
    expect(screen.queryByTestId('tariff-empty')).toBeNull();
    expect(screen.queryByTestId('tariff-no-results')).toBeNull();
    expect(screen.queryByTestId('tariff-pager')).toBeNull();
  });

  it('(b) page null: fila vacía con svg, título y ayuda, a todo el ancho', () => {
    montar();
    const e = screen.getByTestId('tariff-empty');
    expect(e).toHaveTextContent(T.emptyTitle);
    expect(e).toHaveTextContent(T.emptyHint);
    expect(e.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const celda = e.querySelector('td');
    expect(celda).toHaveAttribute('colspan', String(5 + 2 + 1));
    expect(screen.queryByTestId('tariff-row')).toBeNull();
    expect(screen.queryByTestId('tariff-searching')).toBeNull();
    expect(screen.queryByTestId('tariff-pager')).toBeNull();
  });

  it('(c) página sin filas: «Ninguna fila coincide.»', () => {
    montar({ page: pagina([], { total: 0, caption: '0 resultados para «zzz»' }) });
    expect(screen.getByTestId('tariff-no-results')).toHaveTextContent(T.noResults);
    expect(screen.queryByTestId('tariff-empty')).toBeNull();
    expect(screen.queryByTestId('tariff-row')).toBeNull();
  });

  it('(d) una fila por cada page.rows en su orden, con su key; ni vacío ni sin resultados', () => {
    const a = fila({ key: 'k-a', lineId: 'k-a', partNumber: '6205-2RS' });
    const b = fila({ key: 'k-b', lineId: 'k-b', partNumber: '6206-2RS', brand: 'FAG' });
    montar({ page: pagina([a, b]) });
    expect(filas().map((f) => f.getAttribute('data-key'))).toEqual(['k-a', 'k-b']);
    expect(screen.queryByTestId('tariff-empty')).toBeNull();
    expect(screen.queryByTestId('tariff-no-results')).toBeNull();
    expect(screen.queryByTestId('tariff-searching')).toBeNull();
  });

  it('las celdas de una fila: referencia, marca, cantidad es-ES y estado, en su orden', () => {
    montar({ page: pagina([fila({ quantity: 12345 })]) });
    const c = within(filas()[0] as HTMLElement).getAllByRole('cell');
    expect(c).toHaveLength(5 + 2 + 1);
    expect(c[0]).toHaveTextContent('6205-2RS');
    expect(c[1]).toHaveTextContent('SKF');
    expect(c[2]).toHaveTextContent(es(12345));
    expect(c[3]).toHaveTextContent(`${T.stateStock} · ES`);
  });

  it('una fila de tarifa sin stock: cantidad «—», estado «Sin stock» y la celda de solo socios vacía', () => {
    const sinStock = fila({
      key: '62052RS|SKF',
      lineId: null,
      quantity: null,
      country: null,
      stateLabel: T.stateNoStock,
      stateTone: 'neu',
      partnersOnly: null,
    });
    montar({ page: pagina([sinStock]) });
    const f = filas()[0] as HTMLElement;
    const c = within(f).getAllByRole('cell');
    expect(c[2]?.textContent?.trim()).toBe('—');
    expect(c[3]).toHaveTextContent(T.stateNoStock);
    expect(c[4]?.textContent?.trim()).toBe('');
    expect(within(f).queryByTestId('partners-only-toggle')).toBeNull();
    expect(within(f).queryByRole('switch')).toBeNull();
  });
});

describe('PartnerPricesBoard · (7) celdas de precio', () => {
  function conCeldas(prices: Record<string, CirclePriceCell>) {
    return montar({ page: pagina([fila({ prices })]) });
  }
  const celda = (id: string) =>
    celdasPrecio(filas()[0] as HTMLElement).find((c) => c.getAttribute('data-circle-id') === id) as HTMLElement;

  it('una celda por círculo en su orden, con data-circle-id y data-state', () => {
    conCeldas({
      'c-norte': { state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' },
      'c-centro': { state: 'unavailable' },
    });
    const c = celdasPrecio(filas()[0] as HTMLElement);
    expect(c.map((x) => x.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-centro']);
    expect(c.map((x) => x.getAttribute('data-state'))).toEqual(['price', 'unavailable']);
  });

  it('price: el importe, un candado oculto y el rótulo «Cifrado en tu navegador» para lectores', () => {
    conCeldas({ 'c-norte': { state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' }, 'c-centro': { state: 'none' } });
    const c = celda('c-norte');
    expect(c).toHaveTextContent('4,85 EUR');
    expect(c).toHaveTextContent(T.priceLockedLabel);
    expect(c.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(c).not.toHaveTextContent(T.pricePending);
    expect(c).not.toHaveTextContent(T.priceNone);
    expect(c).not.toHaveTextContent(T.priceUnavailable);
  });

  it('pending: el importe y el badge «Pendiente»', () => {
    conCeldas({
      'c-norte': { state: 'pending', text: '3,10 USD', amount: '3.1', currency: 'USD' },
      'c-centro': { state: 'none' },
    });
    const c = celda('c-norte');
    expect(c).toHaveAttribute('data-state', 'pending');
    expect(c).toHaveTextContent('3,10 USD');
    expect(c).toHaveTextContent(T.pricePending);
    expect(c).not.toHaveTextContent(T.priceLockedLabel);
  });

  it('none: «Sin precio»', () => {
    conCeldas({ 'c-norte': { state: 'none' }, 'c-centro': { state: 'none' } });
    const c = celda('c-norte');
    expect(c).toHaveAttribute('data-state', 'none');
    expect(c).toHaveTextContent(T.priceNone);
    expect(c.querySelector('svg')).toBeNull();
  });

  it('unavailable: «Sin clave»', () => {
    conCeldas({ 'c-norte': { state: 'unavailable' }, 'c-centro': { state: 'none' } });
    const c = celda('c-norte');
    expect(c).toHaveAttribute('data-state', 'unavailable');
    expect(c).toHaveTextContent(T.priceUnavailable);
    expect(c).not.toHaveTextContent(T.priceNone);
  });

  it('un círculo que falta en row.prices se pinta como «none»', () => {
    conCeldas({ 'c-norte': { state: 'price', text: '4,85 EUR', amount: '4.85', currency: 'EUR' } });
    const c = celda('c-centro');
    expect(c).toHaveAttribute('data-state', 'none');
    expect(c).toHaveTextContent(T.priceNone);
  });

  it('un precio que no viene en row.prices no se pinta: sin importes inventados', () => {
    conCeldas({ 'c-norte': { state: 'none' }, 'c-centro': { state: 'none' } });
    expect(filas()[0]?.textContent).not.toMatch(/\d+,\d{2} (EUR|USD|GBP|CHF)/);
  });
});

describe('PartnerPricesBoard · (7) interruptor «Solo socios» y Editar', () => {
  it('es un <button role=switch> sin texto visible, con nombre accesible y aria-checked', () => {
    const si = fila({ key: 'a', lineId: 'a', partNumber: '6205-2RS', brand: 'SKF', partnersOnly: true });
    const no = fila({ key: 'b', lineId: 'b', partNumber: '6206-2RS', brand: 'FAG', partnersOnly: false });
    montar({ page: pagina([si, no]) });
    const [fa, fb] = filas() as [HTMLElement, HTMLElement];
    const ta = within(fa).getByTestId('partners-only-toggle');
    const tb = within(fb).getByTestId('partners-only-toggle');
    expect(ta.tagName).toBe('BUTTON');
    expect(ta).toHaveAttribute('role', 'switch');
    expect(ta).toHaveAttribute('type', 'button');
    expect(ta).toHaveAttribute('aria-checked', 'true');
    expect(tb).toHaveAttribute('aria-checked', 'false');
    expect(ta).toHaveAccessibleName(T.partnersOnlyLabel('6205-2RS', 'SKF'));
    expect(tb).toHaveAccessibleName(T.partnersOnlyLabel('6206-2RS', 'FAG'));
    expect(ta.textContent?.trim()).toBe('');
  });

  it('pulsarlo llama onPartnersOnly(row, !valor) con la misma fila', async () => {
    const si = fila({ key: 'a', lineId: 'a', partnersOnly: true });
    const no = fila({ key: 'b', lineId: 'b', partNumber: '6206-2RS', brand: 'FAG', partnersOnly: false });
    const m = montar({ page: pagina([si, no]) });
    const [fa, fb] = filas() as [HTMLElement, HTMLElement];
    await userEvent.click(within(fa).getByRole('switch'));
    expect(m.onPartnersOnly).toHaveBeenLastCalledWith(si, false);
    await userEvent.click(within(fb).getByRole('switch'));
    expect(m.onPartnersOnly).toHaveBeenLastCalledWith(no, true);
    expect(m.onPartnersOnly).toHaveBeenCalledTimes(2);
  });

  it('Editar: botón con nombre accesible propio que llama onEdit(row)', async () => {
    const a = fila({ key: 'a', lineId: 'a' });
    const b = fila({ key: 'b', lineId: 'b', partNumber: '6206-2RS', brand: 'FAG' });
    const m = montar({ page: pagina([a, b]) });
    const botones = screen.getAllByTestId('tariff-edit');
    expect(botones).toHaveLength(2);
    expect(botones[1]).toHaveTextContent(T.edit);
    expect(botones[1]).toHaveAccessibleName(T.editLabel('6206-2RS', 'FAG'));
    expect(botones[1]).toHaveAttribute('type', 'button');
    await userEvent.click(botones[1] as HTMLElement);
    expect(m.onEdit).toHaveBeenCalledTimes(1);
    expect(m.onEdit).toHaveBeenCalledWith(b);
    await userEvent.click(botones[0] as HTMLElement);
    expect(m.onEdit).toHaveBeenLastCalledWith(a);
  });

  it('Editar es la última celda de la fila', () => {
    montar({ page: pagina([fila()]) });
    const c = within(filas()[0] as HTMLElement).getAllByRole('cell');
    expect(within(c[c.length - 1] as HTMLElement).getByTestId('tariff-edit')).toBeInTheDocument();
  });
});

describe('PartnerPricesBoard · (8) paginación', () => {
  it('sin página o buscando no hay paginación', () => {
    const a = montar();
    expect(screen.queryByTestId('tariff-pager')).toBeNull();
    a.unmount();
    montar({ searching: true, page: pagina([fila()]) });
    expect(screen.queryByTestId('tariff-pager')).toBeNull();
  });

  it('caption tal cual y dos botones; en la primera de varias, Anterior disabled y Siguiente no', async () => {
    const m = montar({ page: pagina([fila()], { page: 1, pages: 3, total: 120, caption: '120 resultados para «62» · página 1 de 3' }) });
    const p = screen.getByTestId('tariff-pager');
    expect(p).toHaveTextContent('120 resultados para «62» · página 1 de 3');
    const prev = within(p).getByRole('button', { name: T.pagePrev });
    const next = within(p).getByRole('button', { name: T.pageNext });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(m.onPage).toHaveBeenCalledWith(2);
  });

  it('en una página intermedia los dos están activos y llaman a page-1 y page+1', async () => {
    const m = montar({ page: pagina([fila()], { page: 2, pages: 3, total: 120 }) });
    const p = screen.getByTestId('tariff-pager');
    await userEvent.click(within(p).getByRole('button', { name: T.pagePrev }));
    expect(m.onPage).toHaveBeenLastCalledWith(1);
    await userEvent.click(within(p).getByRole('button', { name: T.pageNext }));
    expect(m.onPage).toHaveBeenLastCalledWith(3);
  });

  it('en la última, Siguiente disabled; en una página única, los dos', async () => {
    const a = montar({ page: pagina([fila()], { page: 3, pages: 3, total: 120 }) });
    const p = screen.getByTestId('tariff-pager');
    expect(within(p).getByRole('button', { name: T.pageNext })).toBeDisabled();
    expect(within(p).getByRole('button', { name: T.pagePrev })).toBeEnabled();
    a.unmount();
    const b = montar({ page: pagina([fila()], { page: 1, pages: 1 }) });
    const q = screen.getByTestId('tariff-pager');
    expect(within(q).getByRole('button', { name: T.pageNext })).toBeDisabled();
    expect(within(q).getByRole('button', { name: T.pagePrev })).toBeDisabled();
    await userEvent.click(within(q).getByRole('button', { name: T.pageNext }));
    expect(b.onPage).not.toHaveBeenCalled();
  });
});

describe('PartnerPricesBoard · (9) ayuda', () => {
  it('el texto de ayuda es un <p> al final de la pantalla', () => {
    montar();
    const ayuda = screen.getByText(T.footerHint);
    expect(ayuda.tagName).toBe('P');
    const raiz = screen.getByTestId('partner-prices');
    expect(tabla().compareDocumentPosition(ayuda) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(raiz.contains(ayuda)).toBe(true);
  });
});

describe('PartnerPricesBoard · busy', () => {
  it('deshabilita audiencia, filtros, interruptores, Editar, Descargar, Importar y paginación', () => {
    montar({ busy: true, page: pagina([fila()], { page: 2, pages: 3, total: 120 }) });
    for (const b of within(screen.getByTestId('audience')).getAllByRole('button')) expect(b).toBeDisabled();
    for (const b of screen.getAllByTestId('tariff-filter')) expect(b).toBeDisabled();
    for (const b of screen.getAllByTestId('partners-only-toggle')) expect(b).toBeDisabled();
    for (const b of screen.getAllByTestId('tariff-edit')) expect(b).toBeDisabled();
    expect(screen.getByTestId('tariff-download')).toBeDisabled();
    expect(screen.getByTestId('tariff-import')).toBeDisabled();
    const p = screen.getByTestId('tariff-pager');
    for (const b of within(p).getAllByRole('button')) expect(b).toBeDisabled();
  });

  it('NO deshabilita el buscador (campo, Buscar y Borrar) ni la miga', async () => {
    const m = montar({ busy: true, search: 'abc', filter: 'PENDIENTES' });
    expect(screen.getByRole('searchbox', { name: T.searchLabel })).toBeEnabled();
    expect(screen.getByRole('button', { name: T.searchSubmit })).toBeEnabled();
    const borrar = screen.getByRole('button', { name: T.searchClear });
    expect(borrar).toBeEnabled();
    await userEvent.click(borrar);
    expect(m.onSearchClear).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('partner-prices-back')).toBeEnabled();
  });

  it('con busy a false no hay ningún botón de acción deshabilitado por ello', () => {
    montar({ page: pagina([fila()], { page: 2, pages: 3, total: 120 }) });
    for (const b of screen.getAllByTestId('tariff-filter')) expect(b).toBeEnabled();
    for (const b of screen.getAllByTestId('partners-only-toggle')) expect(b).toBeEnabled();
    for (const b of screen.getAllByTestId('tariff-edit')) expect(b).toBeEnabled();
    expect(screen.getByTestId('tariff-download')).toBeEnabled();
  });
});
