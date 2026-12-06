import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ScopeFilterBar, ScopeTag, ThreadScopeBar } from './ThreadScope';
import source from './ThreadScope.tsx?raw';
import css from './ThreadScope.module.css?raw';
import {
  THREAD_SCOPE_TEXTS as T,
  type ScopeFilterOption,
  type ScopeOption,
  type ThreadScopeTag,
  type ThreadScopeView,
} from '../../lib/thread-scope';

/**
 * CONTRATO DE ACEPTACIÓN · ScopeTag, ScopeFilterBar y ThreadScopeBar (MSG-AMBITO,
 * `harness/tasks/MSG-AMBITO.json`; `add-trade-circles` 4.2). Escrito por Claude Sonnet 5.5 antes de la
 * corrida; el Coder no lo ve. Aserta lo que `component_api` fija (data-testid, roles, aria, orden,
 * callbacks) con los literales de `THREAD_SCOPE_TEXTS` importados, y las restricciones de los dos ficheros.
 */

const MERCADO: ThreadScopeTag = { circleId: null, label: T.market };
const NORTE: ThreadScopeTag = { circleId: 'c-norte', label: 'Norte' };

function opcion(over: Partial<ScopeOption> = {}): ScopeOption {
  return { circleId: null, label: T.market, key: 'mercado', threadId: 't-1', unread: false, ...over };
}

const OP_MERCADO = opcion();
const OP_NORTE = opcion({ circleId: 'c-norte', label: 'Norte', key: 'c-norte', threadId: 't-2' });
const OP_SUR = opcion({ circleId: 'c-sur', label: 'Sur', key: 'c-sur', threadId: null });

function vista(over: Partial<ThreadScopeView> = {}): ThreadScopeView {
  return {
    counterpartyId: 'org-nordwalz',
    counterpartyName: 'Nordwälz Lager',
    current: OP_MERCADO,
    options: [OP_MERCADO, OP_NORTE, OP_SUR],
    readOnlyNotice: null,
    composerPlaceholder: 'Escribe a Nordwälz Lager en el mercado',
    ...over,
  };
}

const FILTROS: ScopeFilterOption[] = [
  { value: 'todos', label: T.filterAll },
  { value: 'mercado', label: T.market },
  { value: 'c-norte', label: 'Norte' },
  { value: 'c-sur', label: 'Sur' },
];

describe('ScopeTag', () => {
  it('un hilo de mercado: span thread-scope con data-scope mercado, el label y sin icono', () => {
    const { container } = render(<ScopeTag scope={MERCADO} />);
    const tag = screen.getByTestId('thread-scope');
    expect(tag.tagName).toBe('SPAN');
    expect(tag).toHaveAttribute('data-scope', 'mercado');
    expect(tag).toHaveTextContent(T.market);
    expect(tag.textContent?.trim()).toBe(T.market);
    expect(tag.querySelector('svg')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('un hilo de círculo: data-scope circulo, el nombre del círculo y un svg aria-hidden', () => {
    render(<ScopeTag scope={NORTE} />);
    const tag = screen.getByTestId('thread-scope');
    expect(tag).toHaveAttribute('data-scope', 'circulo');
    expect(tag.textContent?.trim()).toBe('Norte');
    const svg = tag.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('el texto es scope.label tal cual, sea cual sea', () => {
    render(<ScopeTag scope={{ circleId: 'c-x', label: 'Círculo Ñandú · 2' }} />);
    expect(screen.getByTestId('thread-scope').textContent?.trim()).toBe('Círculo Ñandú · 2');
  });

  it('readOnly true: aparece thread-readonly-mark con el texto de readOnlyMark y un svg aria-hidden', () => {
    render(<ScopeTag scope={NORTE} readOnly />);
    const mark = screen.getByTestId('thread-readonly-mark');
    expect(mark.tagName).toBe('SPAN');
    expect(mark.textContent?.trim()).toBe(T.readOnlyMark);
    const svg = mark.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('la marca va después de la etiqueta, y la etiqueta no la contiene', () => {
    render(<ScopeTag scope={NORTE} readOnly />);
    const tag = screen.getByTestId('thread-scope');
    const mark = screen.getByTestId('thread-readonly-mark');
    expect(tag).not.toContainElement(mark);
    expect(tag.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('readOnly false: no hay marca', () => {
    render(<ScopeTag scope={NORTE} readOnly={false} />);
    expect(screen.getByTestId('thread-scope')).toBeInTheDocument();
    expect(screen.queryByTestId('thread-readonly-mark')).toBeNull();
    expect(screen.queryByText(T.readOnlyMark)).toBeNull();
  });

  it('readOnly ausente o undefined: no hay marca', () => {
    const { rerender } = render(<ScopeTag scope={MERCADO} />);
    expect(screen.queryByTestId('thread-readonly-mark')).toBeNull();
    rerender(<ScopeTag scope={MERCADO} readOnly={undefined} />);
    expect(screen.queryByTestId('thread-readonly-mark')).toBeNull();
  });

  it('el mercado también puede llevar la marca de solo lectura', () => {
    render(<ScopeTag scope={MERCADO} readOnly />);
    expect(screen.getByTestId('thread-scope')).toHaveAttribute('data-scope', 'mercado');
    expect(screen.getByTestId('thread-readonly-mark')).toHaveTextContent(T.readOnlyMark);
  });

  it('dentro de un button solo hay span y svg: nunca div, p ni button', () => {
    const { container } = render(
      <button type="button">
        <ScopeTag scope={NORTE} readOnly />
      </button>,
    );
    const btn = container.querySelector('button') as HTMLButtonElement;
    expect(btn.querySelectorAll('div, p, button, a, ul, li, input').length).toBe(0);
    for (const el of Array.from(btn.querySelectorAll('*'))) {
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      expect(['span', 'svg']).toContain(el.tagName.toLowerCase());
    }
  });

  it('devuelve un fragmento: la etiqueta y la marca son hermanas directas del contenedor', () => {
    const { container } = render(<ScopeTag scope={NORTE} readOnly />);
    expect(container.children).toHaveLength(2);
    expect(container.children[0]).toBe(screen.getByTestId('thread-scope'));
    expect(container.children[1]).toBe(screen.getByTestId('thread-readonly-mark'));
  });
});

describe('ScopeFilterBar', () => {
  it('pinta scope-filter con el rótulo scopeLabel y un grupo con filterGroupLabel', () => {
    render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={() => {}} />);
    const bar = screen.getByTestId('scope-filter');
    expect(bar.tagName).toBe('DIV');
    expect(within(bar).getByText(T.scopeLabel)).toBeInTheDocument();
    const group = within(bar).getByRole('group', { name: T.filterGroupLabel });
    expect(group).toBeInTheDocument();
    expect(group).toHaveAttribute('aria-label', T.filterGroupLabel);
  });

  it('un botón por filtro, en su orden y con su label', () => {
    render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={() => {}} />);
    const group = screen.getByRole('group', { name: T.filterGroupLabel });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(FILTROS.map((f) => f.label));
  });

  it('aria-pressed true solo en el activo y false en los demás', () => {
    render(<ScopeFilterBar filters={FILTROS} value="c-norte" onChange={() => {}} />);
    const group = screen.getByRole('group', { name: T.filterGroupLabel });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
  });

  it('con value que no coincide con nadie, todos están en false', () => {
    render(<ScopeFilterBar filters={FILTROS} value="inexistente" onChange={() => {}} />);
    const buttons = within(screen.getByRole('group', { name: T.filterGroupLabel })).getAllByRole('button');
    for (const b of buttons) expect(b).toHaveAttribute('aria-pressed', 'false');
  });

  it('pulsar un filtro llama onChange con su value', async () => {
    const onChange = vi.fn();
    render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sur' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('c-sur');
    await userEvent.click(screen.getByRole('button', { name: T.market }));
    expect(onChange).toHaveBeenLastCalledWith('mercado');
  });

  it('pulsar el filtro ya activo también llama onChange (aquí no se filtra)', async () => {
    const onChange = vi.fn();
    render(<ScopeFilterBar filters={FILTROS} value="c-norte" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Norte' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('c-norte');
  });

  it('con filters vacía no pinta nada', () => {
    const { container } = render(<ScopeFilterBar filters={[]} value="todos" onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('scope-filter')).toBeNull();
  });

  it('todos los botones son type="button" y ninguno es una pestaña', () => {
    render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={() => {}} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(FILTROS.length);
    for (const b of buttons) expect(b).toHaveAttribute('type', 'button');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('no declara data-testid de la barra del hilo ni de la etiqueta', () => {
    render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={() => {}} />);
    expect(screen.queryByTestId('thread-scope-bar')).toBeNull();
    expect(screen.queryByTestId('scope-option')).toBeNull();
    expect(screen.queryByTestId('thread-scope')).toBeNull();
  });

  it('todo svg que pinte lleva aria-hidden', () => {
    const { container } = render(<ScopeFilterBar filters={FILTROS} value="todos" onChange={() => {}} />);
    for (const svg of Array.from(container.querySelectorAll('svg'))) {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });
});

describe('ThreadScopeBar', () => {
  it('pinta thread-scope-bar con el rótulo y un grupo con selectorGroupLabel', () => {
    render(<ThreadScopeBar view={vista()} busy={false} onSelect={() => {}} />);
    const bar = screen.getByTestId('thread-scope-bar');
    expect(bar.tagName).toBe('DIV');
    expect(within(bar).getByText(T.scopeLabel)).toBeInTheDocument();
    const group = within(bar).getByRole('group', { name: T.selectorGroupLabel });
    expect(group).toHaveAttribute('aria-label', T.selectorGroupLabel);
  });

  it('un scope-option por opción, en su orden y con su label', () => {
    render(<ThreadScopeBar view={vista()} busy={false} onSelect={() => {}} />);
    const options = screen.getAllByTestId('scope-option');
    expect(options).toHaveLength(3);
    expect(options.map((o) => o.textContent?.trim())).toEqual([T.market, 'Norte', 'Sur']);
    for (const o of options) {
      expect(o.tagName).toBe('BUTTON');
      expect(o).toHaveAttribute('type', 'button');
      expect(screen.getByRole('group', { name: T.selectorGroupLabel })).toContainElement(o);
    }
  });

  it('respeta el orden de view.options aunque no sea el alfabético', () => {
    const view = vista({ options: [OP_MERCADO, OP_SUR, OP_NORTE] });
    render(<ThreadScopeBar view={view} busy={false} onSelect={() => {}} />);
    expect(screen.getAllByTestId('scope-option').map((o) => o.textContent?.trim())).toEqual([T.market, 'Sur', 'Norte']);
  });

  it('el mercado no lleva svg; los círculos llevan un svg aria-hidden', () => {
    render(<ThreadScopeBar view={vista()} busy={false} onSelect={() => {}} />);
    const [mercado, norte, sur] = screen.getAllByTestId('scope-option');
    expect(mercado!.querySelector('svg')).toBeNull();
    for (const c of [norte!, sur!]) {
      const svg = c.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('aria-pressed true solo en la opción cuya key es la de view.current', () => {
    render(<ThreadScopeBar view={vista({ current: OP_NORTE })} busy={false} onSelect={() => {}} />);
    expect(screen.getAllByTestId('scope-option').map((o) => o.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('se compara por key, no por identidad del objeto', () => {
    const copia = { ...OP_SUR };
    render(<ThreadScopeBar view={vista({ current: copia })} busy={false} onSelect={() => {}} />);
    expect(screen.getAllByTestId('scope-option').map((o) => o.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'true',
    ]);
  });

  it('con busy true los botones están deshabilitados; con false, habilitados', () => {
    const { rerender } = render(<ThreadScopeBar view={vista()} busy={true} onSelect={() => {}} />);
    for (const o of screen.getAllByTestId('scope-option')) expect(o).toBeDisabled();
    rerender(<ThreadScopeBar view={vista()} busy={false} onSelect={() => {}} />);
    for (const o of screen.getAllByTestId('scope-option')) expect(o).toBeEnabled();
  });

  it('pulsar una opción llama onSelect con el objeto tal cual', async () => {
    const onSelect = vi.fn();
    render(<ThreadScopeBar view={vista()} busy={false} onSelect={onSelect} />);
    await userEvent.click(screen.getAllByTestId('scope-option')[2]!);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]![0]).toBe(OP_SUR);
  });

  it('pulsar la opción activa también llama onSelect (decide el montaje)', async () => {
    const onSelect = vi.fn();
    render(<ThreadScopeBar view={vista({ current: OP_NORTE })} busy={false} onSelect={onSelect} />);
    await userEvent.click(screen.getAllByTestId('scope-option')[1]!);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]![0]).toBe(OP_NORTE);
  });

  it('con busy true, pulsar no llama onSelect', async () => {
    const onSelect = vi.fn();
    render(<ThreadScopeBar view={vista()} busy={true} onSelect={onSelect} />);
    await userEvent.click(screen.getAllByTestId('scope-option')[1]!);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('el punto de sin leer solo está en las opciones con unread, dentro del botón y después del texto', () => {
    const view = vista({ options: [OP_MERCADO, opcion({ ...OP_NORTE, unread: true }), OP_SUR] });
    render(<ThreadScopeBar view={view} busy={false} onSelect={() => {}} />);
    const [mercado, norte, sur] = screen.getAllByTestId('scope-option');
    expect(within(mercado!).queryByTestId('scope-unread-dot')).toBeNull();
    expect(within(sur!).queryByTestId('scope-unread-dot')).toBeNull();
    const dot = within(norte!).getByTestId('scope-unread-dot');
    expect(dot).toHaveAttribute('role', 'img');
    expect(dot).toHaveAttribute('aria-label', T.unreadDot);
    expect(dot).toBeEmptyDOMElement();
    expect(screen.getAllByTestId('scope-unread-dot')).toHaveLength(1);
    expect(norte!.lastElementChild).toBe(dot);
    expect(screen.getByRole('img', { name: T.unreadDot })).toBe(dot);
  });

  it('el texto del botón con punto sigue siendo el label (el punto no añade texto)', () => {
    const view = vista({ options: [opcion({ unread: true })], current: opcion({ unread: true }) });
    render(<ThreadScopeBar view={view} busy={false} onSelect={() => {}} />);
    expect(screen.getByTestId('scope-option').textContent?.trim()).toBe(T.market);
  });

  it('sin ninguna opción con unread no existe ningún punto', () => {
    render(<ThreadScopeBar view={vista()} busy={false} onSelect={() => {}} />);
    expect(screen.queryByTestId('scope-unread-dot')).toBeNull();
  });

  it('readOnlyNotice null: no existe el aviso en el DOM', () => {
    render(<ThreadScopeBar view={vista({ readOnlyNotice: null })} busy={false} onSelect={() => {}} />);
    expect(screen.queryByTestId('thread-readonly-notice')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('readOnlyNotice con texto: div role=status con el texto tal cual y un svg aria-hidden', () => {
    const texto = T.readOnly.SALIDA;
    render(<ThreadScopeBar view={vista({ readOnlyNotice: texto })} busy={false} onSelect={() => {}} />);
    const notice = screen.getByTestId('thread-readonly-notice');
    expect(notice.tagName).toBe('DIV');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice.textContent?.trim()).toBe(texto);
    const svg = notice.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('status')).toBe(notice);
  });

  it('el aviso se pinta TAL CUAL, sea cual sea el texto de la vista', () => {
    render(
      <ThreadScopeBar view={vista({ readOnlyNotice: 'Aviso de prueba, no de la tabla' })} busy={false} onSelect={() => {}} />,
    );
    expect(screen.getByTestId('thread-readonly-notice').textContent?.trim()).toBe('Aviso de prueba, no de la tabla');
  });

  it('con cada texto de solo lectura de la capa de datos', () => {
    for (const texto of Object.values(T.readOnly)) {
      const { unmount } = render(<ThreadScopeBar view={vista({ readOnlyNotice: texto })} busy={false} onSelect={() => {}} />);
      expect(screen.getByTestId('thread-readonly-notice').textContent?.trim()).toBe(texto);
      unmount();
    }
  });

  it('el aviso va después de la fila del selector, dentro de la barra', () => {
    render(<ThreadScopeBar view={vista({ readOnlyNotice: T.readOnly.SALIDA })} busy={false} onSelect={() => {}} />);
    const bar = screen.getByTestId('thread-scope-bar');
    const notice = screen.getByTestId('thread-readonly-notice');
    const group = screen.getByRole('group', { name: T.selectorGroupLabel });
    expect(bar).toContainElement(notice);
    expect(group.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice).not.toContainElement(group);
  });

  it('el aviso no deshabilita el selector: se puede cambiar de ámbito', async () => {
    const onSelect = vi.fn();
    render(<ThreadScopeBar view={vista({ readOnlyNotice: T.readOnly.SALIDA })} busy={false} onSelect={onSelect} />);
    for (const o of screen.getAllByTestId('scope-option')) expect(o).toBeEnabled();
    await userEvent.click(screen.getAllByTestId('scope-option')[0]!);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('NO pinta composerPlaceholder ni el nombre de la contraparte, y no ofrece campo de escribir', () => {
    const view = vista({
      counterpartyName: 'Nordwälz Lager',
      composerPlaceholder: 'Texto de ayuda del campo de prueba',
      readOnlyNotice: T.readOnly.CIRCULO_DISUELTO,
    });
    const { container } = render(<ThreadScopeBar view={view} busy={false} onSelect={() => {}} />);
    expect(container.textContent).not.toContain('Texto de ayuda del campo de prueba');
    expect(container.textContent).not.toContain('Nordwälz Lager');
    expect(container.querySelector('textarea, input')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByPlaceholderText(/Texto de ayuda/)).toBeNull();
  });

  it('no usa role="tab" ni tablist: las pestañas del hilo van justo debajo', () => {
    render(<ThreadScopeBar view={vista({ readOnlyNotice: T.readOnly.SALIDA })} busy={false} onSelect={() => {}} />);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('todos los botones son type="button" y todo svg lleva aria-hidden', () => {
    const { container } = render(
      <ThreadScopeBar view={vista({ readOnlyNotice: T.readOnly.SALIDA })} busy={false} onSelect={() => {}} />,
    );
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAttribute('type', 'button');
    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('con una sola opción (mercado) pinta ese botón, activo', () => {
    const view = vista({ options: [OP_MERCADO], current: OP_MERCADO });
    render(<ThreadScopeBar view={view} busy={false} onSelect={() => {}} />);
    const options = screen.getAllByTestId('scope-option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('restricciones de ThreadScope.tsx y ThreadScope.module.css', () => {
  it('el CSS no lleva colores literales: ni hexadecimales ni rgb()/rgba()/hsl()', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\s*\(/i);
    expect(css).not.toMatch(/\bhsla?\s*\(/i);
  });

  it('el CSS usa tokens var(--bw-...) y define clases', () => {
    expect(css).toMatch(/var\(--bw-/);
    expect(css).toMatch(/\.[A-Za-z_][\w-]*\s*\{/);
  });

  it('el CSS no declara max-height ni overflow-y (el punto de 6x6 sí lleva height; el scroll es de la raíz de la pantalla)', () => {
    expect(css).not.toMatch(/max-height\s*:/);
    expect(css).not.toMatch(/overflow-y\s*:/);
  });

  it('el CSS parte la fila y el grupo en varias líneas (flex-wrap) y deja encoger el aviso (min-width)', () => {
    expect(css).toMatch(/flex-wrap:\s*wrap/);
    expect(css).toMatch(/min-width:\s*0/);
  });

  it('el TSX no usa any, dangerouslySetInnerHTML, console. ni diálogos del navegador', () => {
    expect(source).not.toMatch(/:\s*any\b/);
    expect(source).not.toMatch(/\bas\s+any\b/);
    expect(source).not.toMatch(/<any>/);
    expect(source).not.toMatch(/\bany\[\]/);
    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
    expect(source).not.toMatch(/\bconsole\./);
    expect(source).not.toMatch(/window\.(prompt|alert|confirm)/);
  });

  it('el TSX no usa useEffect ni useState, ni red ni almacenamiento', () => {
    expect(source).not.toMatch(/\buseEffect\b/);
    expect(source).not.toMatch(/\buseState\b/);
    expect(source).not.toMatch(/\blocalStorage\b/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/supabase/i);
  });

  it('el TSX no usa iconos de fuente (ti ti-) ni role="tab"', () => {
    expect(source).not.toMatch(/ti ti-/);
    expect(css).not.toMatch(/ti ti-/);
    expect(source).not.toMatch(/role=["']tab(list)?["']/);
  });

  it('el TSX no escribe a mano los literales de THREAD_SCOPE_TEXTS ni llama a la capa de datos que lee de red', () => {
    for (const literal of [T.readOnlyMark, T.unreadDot, T.filterGroupLabel, T.selectorGroupLabel, T.scopeLabel]) {
      expect(source).not.toContain(`'${literal}'`);
      expect(source).not.toContain(`"${literal}"`);
      expect(source).not.toContain(`>${literal}<`);
    }
    for (const literal of Object.values(T.readOnly)) expect(source).not.toContain(literal);
    expect(source).not.toMatch(/loadThreadScope|loadScopeFilters|fetchWriteStates/);
  });

  it('el TSX importa THREAD_SCOPE_TEXTS y conserva las interfaces exportadas', () => {
    expect(source).toMatch(/THREAD_SCOPE_TEXTS/);
    expect(source).toMatch(/export interface ScopeTagProps/);
    expect(source).toMatch(/export interface ScopeFilterBarProps/);
    expect(source).toMatch(/export interface ThreadScopeBarProps/);
    expect(source).toMatch(/export function ScopeTag\b/);
    expect(source).toMatch(/export function ScopeFilterBar\b/);
    expect(source).toMatch(/export function ThreadScopeBar\b/);
  });
});
