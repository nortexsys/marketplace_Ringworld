import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InquiryCircleModal, PartnersOnlyBadge } from './InquiryCircleChoice';
import source from './InquiryCircleChoice.tsx?raw';
import css from './InquiryCircleChoice.module.css?raw';
import { INQUIRY_SCOPE_TEXTS as T, type InquiryCircle } from '../../lib/inquiry-scopes';

/**
 * CONTRATO DE ACEPTACIÓN · PartnersOnlyBadge e InquiryCircleModal (SRCH-CIRCULO,
 * `harness/tasks/SRCH-CIRCULO.json`; `add-trade-circles` 4.6). Escrito por Claude Sonnet 5.5 antes de la corrida
 * del arnés; el Coder no lo ve. Aserta lo que `component_api` fija (data-testid, roles, aria, orden, callbacks)
 * con los literales de `INQUIRY_SCOPE_TEXTS` importados, y las restricciones de los dos ficheros.
 */

const ORG = 'Nordwälz Lager';
const NORTE: InquiryCircle = { circleId: 'c-norte', name: 'Norte' };
const SUR: InquiryCircle = { circleId: 'c-sur', name: 'Sur' };
const ESTE: InquiryCircle = { circleId: 'c-este', name: 'Este' };

function montar(over: { circles?: InquiryCircle[]; onChoose?: (id: string) => void; onCancel?: () => void } = {}) {
  const onChoose = over.onChoose ?? vi.fn();
  const onCancel = over.onCancel ?? vi.fn();
  const utils = render(
    <InquiryCircleModal orgName={ORG} circles={over.circles ?? [NORTE, SUR, ESTE]} onChoose={onChoose} onCancel={onCancel} />,
  );
  return { ...utils, onChoose, onCancel };
}

const dialogo = () => screen.getByRole('dialog');
const grupo = () => screen.getByRole('radiogroup', { name: T.chooseGroupLabel });
const consultar = () => screen.getByRole('button', { name: T.submit });
const cancelar = () => screen.getByRole('button', { name: T.cancel });

describe('PartnersOnlyBadge', () => {
  it('es un span partners-only-badge con el texto exacto y nada más', () => {
    const { container } = render(<PartnersOnlyBadge />);
    const badge = screen.getByTestId('partners-only-badge');
    expect(badge.tagName).toBe('SPAN');
    expect(badge.textContent).toBe(T.partnersOnlyBadge);
    expect(badge.children).toHaveLength(0);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toBe(badge);
  });

  it('cabe dentro de una celda de tabla junto a otro texto sin romper el DOM', () => {
    render(
      <table>
        <tbody>
          <tr>
            <td>
              <span>SKF</span> <PartnersOnlyBadge />
            </td>
          </tr>
        </tbody>
      </table>,
    );
    const celda = screen.getByRole('cell');
    expect(within(celda).getByTestId('partners-only-badge')).toHaveTextContent(T.partnersOnlyBadge);
    expect(celda.querySelector('div')).toBeNull();
  });
});

describe('InquiryCircleModal · el diálogo', () => {
  it('es un role=dialog aria-modal con data-testid inquiry-circle-dialog', () => {
    montar();
    expect(dialogo()).toBe(screen.getByTestId('inquiry-circle-dialog'));
    expect(dialogo()).toHaveAttribute('aria-modal', 'true');
    expect(dialogo().tagName).toBe('DIV');
  });

  it('su nombre accesible es el título, por aria-labelledby apuntando al h2', () => {
    montar();
    const titulo = screen.getByRole('heading', { level: 2, name: T.chooseTitle });
    expect(titulo.textContent).toBe(T.chooseTitle);
    expect(titulo.id).not.toBe('');
    expect(dialogo()).toHaveAttribute('aria-labelledby', titulo.id);
    expect(screen.getByRole('dialog', { name: T.chooseTitle })).toBe(dialogo());
  });

  it('el diálogo va dentro de un div de fondo que es la raíz', () => {
    const { container } = montar();
    const fondo = container.firstElementChild as HTMLElement;
    expect(fondo.tagName).toBe('DIV');
    expect(fondo).not.toBe(dialogo());
    expect(fondo.contains(dialogo())).toBe(true);
    expect(container.children).toHaveLength(1);
  });

  it('el cuerpo es un párrafo con chooseBody(orgName) tal cual', () => {
    montar();
    const cuerpo = within(dialogo()).getByText(T.chooseBody(ORG));
    expect(cuerpo.tagName).toBe('P');
    expect(cuerpo.textContent).toBe(T.chooseBody(ORG));
  });

  it('el cuerpo cambia con orgName', () => {
    render(<InquiryCircleModal orgName="Otra SA" circles={[NORTE]} onChoose={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(T.chooseBody('Otra SA'))).toBeInTheDocument();
  });

  it('orden: título, cuerpo, grupo de radios y botones, en ese orden del documento', () => {
    montar();
    const titulo = screen.getByRole('heading', { level: 2 });
    const cuerpo = screen.getByText(T.chooseBody(ORG));
    const antes = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(antes(titulo, cuerpo)).toBe(true);
    expect(antes(cuerpo, grupo())).toBe(true);
    expect(antes(grupo(), cancelar())).toBe(true);
    expect(antes(cancelar(), consultar())).toBe(true);
    for (const el of [titulo, cuerpo, grupo(), cancelar(), consultar()]) expect(dialogo().contains(el)).toBe(true);
  });
});

describe('InquiryCircleModal · los círculos', () => {
  it('un radiogroup con el nombre chooseGroupLabel y un radio por círculo, en su orden', () => {
    montar();
    const radios = within(grupo()).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(['c-norte', 'c-sur', 'c-este']);
    expect(radios.map((r) => r.getAttribute('type'))).toEqual(['radio', 'radio', 'radio']);
  });

  it('cada radio va en un label data-testid=circle-option, con el nombre del círculo', () => {
    montar();
    const opciones = screen.getAllByTestId('circle-option');
    expect(opciones).toHaveLength(3);
    for (const op of opciones) {
      expect(op.tagName).toBe('LABEL');
      expect(grupo().contains(op)).toBe(true);
      expect(op.querySelectorAll('input[type="radio"]')).toHaveLength(1);
    }
    expect(opciones.map((o) => o.textContent?.trim())).toEqual(['Norte', 'Sur', 'Este']);
    expect(within(grupo()).getByRole('radio', { name: 'Sur' })).toHaveAttribute('value', 'c-sur');
  });

  it('todos los radios comparten el mismo name', () => {
    montar();
    const nombres = within(grupo())
      .getAllByRole('radio')
      .map((r) => r.getAttribute('name'));
    expect(nombres[0]).toBeTruthy();
    expect(new Set(nombres).size).toBe(1);
  });

  it('cada opción lleva un svg aria-hidden con el icono', () => {
    montar();
    for (const op of screen.getAllByTestId('circle-option')) {
      const svg = op.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('al abrir, el primero está elegido y su label lleva data-checked=true, los demás false', () => {
    montar();
    const radios = within(grupo()).getAllByRole('radio');
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false, false]);
    expect(screen.getAllByTestId('circle-option').map((o) => o.getAttribute('data-checked'))).toEqual([
      'true',
      'false',
      'false',
    ]);
  });

  it('elegir otro círculo mueve la selección y data-checked', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(within(grupo()).getByRole('radio', { name: 'Este' }));
    const radios = within(grupo()).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((r) => r.checked)).toEqual([false, false, true]);
    expect(screen.getAllByTestId('circle-option').map((o) => o.getAttribute('data-checked'))).toEqual([
      'false',
      'false',
      'true',
    ]);
  });

  it('pulsar el texto del label también elige (el radio va dentro del label)', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByText('Sur'));
    expect((within(grupo()).getByRole('radio', { name: 'Sur' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByTestId('circle-option')[1]).toHaveAttribute('data-checked', 'true');
  });

  it('con un solo círculo se pinta un solo radio, elegido', () => {
    montar({ circles: [SUR] });
    const radios = within(grupo()).getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(1);
    expect(radios[0]?.checked).toBe(true);
  });
});

describe('InquiryCircleModal · las acciones', () => {
  it('«Consultar» sin tocar nada llama onChoose UNA vez con el primero', async () => {
    const user = userEvent.setup();
    const { onChoose, onCancel } = montar();
    await user.click(consultar());
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith('c-norte');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cambiar de radio no avisa; «Consultar» llama onChoose UNA vez con el id elegido', async () => {
    const user = userEvent.setup();
    const { onChoose, onCancel } = montar();
    await user.click(within(grupo()).getByRole('radio', { name: 'Sur' }));
    expect(onChoose).not.toHaveBeenCalled();
    await user.click(consultar());
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith('c-sur');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('el último círculo elegido es el que se envía', async () => {
    const user = userEvent.setup();
    const { onChoose } = montar();
    await user.click(within(grupo()).getByRole('radio', { name: 'Este' }));
    await user.click(within(grupo()).getByRole('radio', { name: 'Sur' }));
    await user.click(consultar());
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith('c-sur');
  });

  it('«Cancelar» llama onCancel una vez y no onChoose', async () => {
    const user = userEvent.setup();
    const { onChoose, onCancel } = montar();
    await user.click(cancelar());
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('los textos de los botones son los de INQUIRY_SCOPE_TEXTS', () => {
    montar();
    expect(cancelar().textContent).toBe(T.cancel);
    expect(consultar().textContent).toBe(T.submit);
    expect(consultar()).toBeEnabled();
  });

  it('todos los botones son type=button y solo hay dos', () => {
    montar();
    const botones = within(dialogo()).getAllByRole('button');
    expect(botones).toHaveLength(2);
    for (const b of botones) expect(b).toHaveAttribute('type', 'button');
  });

  it('todo svg lleva aria-hidden=true', () => {
    const { container } = montar();
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(3);
    for (const svg of svgs) expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('InquiryCircleModal · Escape', () => {
  it('Escape en el documento llama onCancel', () => {
    const { onCancel, onChoose } = montar();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('Escape pulsado con el foco dentro del diálogo también llama onCancel', async () => {
    const user = userEvent.setup();
    const { onCancel } = montar();
    await user.click(within(grupo()).getByRole('radio', { name: 'Sur' }));
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('otras teclas no cancelan', () => {
    const { onCancel } = montar();
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('al desmontar se quita el listener: Escape ya no llama', () => {
    const { onCancel, unmount } = montar();
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('el listener quitado es el mismo que se añadió', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const { unmount } = montar();
    const alta = add.mock.calls.filter(([tipo]) => tipo === 'keydown').map(([, fn]) => fn);
    expect(alta.length).toBeGreaterThanOrEqual(1);
    unmount();
    const baja = remove.mock.calls.filter(([tipo]) => tipo === 'keydown').map(([, fn]) => fn);
    for (const fn of alta) expect(baja).toContain(fn);
    add.mockRestore();
    remove.mockRestore();
  });
});

describe('InquiryCircleModal · sin círculos', () => {
  it('«Consultar» está deshabilitado, no hay radios y pulsarlo no llama a nada', async () => {
    const user = userEvent.setup();
    const { onChoose } = montar({ circles: [] });
    expect(within(grupo()).queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByTestId('circle-option')).toHaveLength(0);
    expect(consultar()).toBeDisabled();
    await user.click(consultar());
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('«Cancelar» sigue funcionando', async () => {
    const user = userEvent.setup();
    const { onCancel } = montar({ circles: [] });
    expect(cancelar()).toBeEnabled();
    await user.click(cancelar());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('InquiryCircleModal · cambia de círculos sin romperse', () => {
  it('con otra lista de círculos pinta la nueva y envía uno de ella', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const { rerender } = render(
      <InquiryCircleModal orgName={ORG} circles={[NORTE, SUR]} onChoose={onChoose} onCancel={vi.fn()} />,
    );
    rerender(<InquiryCircleModal orgName={ORG} circles={[ESTE, SUR]} onChoose={onChoose} onCancel={vi.fn()} />);
    expect(screen.getAllByTestId('circle-option').map((o) => o.textContent?.trim())).toEqual(['Este', 'Sur']);
    await user.click(within(grupo()).getByRole('radio', { name: 'Sur' }));
    await user.click(consultar());
    expect(onChoose).toHaveBeenCalledWith('c-sur');
  });
});

describe('restricciones de los dos ficheros', () => {
  it('el componente no usa red, almacenamiento, diálogos nativos, console, any ni HTML crudo', () => {
    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/localStorage|sessionStorage/);
    expect(source).not.toMatch(/window\.(prompt|alert|confirm)/);
    expect(source).not.toMatch(/console\./);
    expect(source).not.toMatch(/:\s*any\b|<any>|\bas any\b/);
    const importaciones = source.match(/^import[^;]*;/gm)?.join(' ') ?? '';
    expect(importaciones).not.toMatch(/loadInquiryScopes|inquiryPlan|isPartnersOnly|supabase/);
  });

  it('importa los literales de INQUIRY_SCOPE_TEXTS en vez de copiarlos', () => {
    expect(source).toMatch(/import[^;]*INQUIRY_SCOPE_TEXTS[^;]*from\s+'\.\.\/\.\.\/lib\/inquiry-scopes'/);
    expect(source).toMatch(/INQUIRY_SCOPE_TEXTS\.chooseTitle/);
    expect(source).toMatch(/INQUIRY_SCOPE_TEXTS\.chooseBody/);
    expect(source).toMatch(/INQUIRY_SCOPE_TEXTS\.partnersOnlyBadge/);
  });

  it('el CSS no lleva colores literales: solo var(--bw-...)', () => {
    expect(css.length).toBeGreaterThan(0);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\s*\(/i);
    expect(css).not.toMatch(/\bhsla?\s*\(/i);
    expect(css).toMatch(/var\(--bw-/);
  });

  it('el CSS solo declara overflow-y junto al max-height de 90vh del diálogo', () => {
    const usos = css.match(/overflow-y\s*:[^;]*;/g) ?? [];
    expect(usos.length).toBeLessThanOrEqual(1);
    if (usos.length === 1) expect(css).toMatch(/max-height\s*:\s*90vh/);
  });
});
