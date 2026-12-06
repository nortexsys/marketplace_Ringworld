import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ORG_KIND_OPTIONS, OPERATOR_CIRCLES_TEXTS as T, type OrgKind } from '../../lib/operator-circles';
import { OrgKindField } from './OrgKindField';

/**
 * CONTRATO DE ACEPTACIÓN · REG-00 · `OrgKindField` (tarea OPER-CIRCULOS).
 *
 * Escrito antes que el código y por Sonnet 5.5 (CLAUDE.md §3). El Coder no lo ve. Todo literal sale de
 * `OPERATOR_CIRCLES_TEXTS` y `ORG_KIND_OPTIONS`; no se copia a mano.
 */

function renderField(over: Partial<Parameters<typeof OrgKindField>[0]> = {}) {
  const onChange = vi.fn<(kind: OrgKind) => void>();
  render(<OrgKindField value="DISTRIBUIDOR" invited={false} disabled={false} onChange={onChange} {...over} />);
  return { onChange };
}

describe('OrgKindField', () => {
  it('raíz: un fieldset con data-testid org-kind-field y la leyenda del tipo de empresa', () => {
    renderField();
    const root = screen.getByTestId('org-kind-field');
    expect(root.tagName).toBe('FIELDSET');
    const legend = root.querySelector('legend');
    expect(legend).not.toBeNull();
    expect(legend?.textContent).toBe(T.kindLegend);
  });

  it('una opción por cada ORG_KIND_OPTIONS, en orden, con data-kind', () => {
    renderField();
    const opts = screen.getAllByTestId('org-kind-option');
    expect(opts).toHaveLength(ORG_KIND_OPTIONS.length);
    ORG_KIND_OPTIONS.forEach((o, i) => {
      expect(opts[i]).toHaveAttribute('data-kind', o.value);
      expect(opts[i]?.tagName).toBe('LABEL');
    });
  });

  it('cada opción es un radio name=org_kind con su value, dentro de su label, con rótulo y ayuda', () => {
    renderField();
    const opts = screen.getAllByTestId('org-kind-option');
    ORG_KIND_OPTIONS.forEach((o, i) => {
      const opt = opts[i] as HTMLElement;
      const radio = within(opt).getByRole('radio') as HTMLInputElement;
      expect(radio.type).toBe('radio');
      expect(radio.name).toBe('org_kind');
      expect(radio.value).toBe(o.value);
      expect(opt).toHaveTextContent(o.label);
      expect(opt).toHaveTextContent(o.help);
    });
  });

  it('los radios se encuentran por su nombre accesible (el texto de la opción)', () => {
    renderField();
    for (const o of ORG_KIND_OPTIONS) {
      expect(screen.getByRole('radio', { name: new RegExp(o.label.replace(/[.*+?^${}()|[\]\\…]/g, '\\$&')) })).toBeInTheDocument();
    }
  });

  it('checked sigue a value: solo el radio del valor actual está marcado', () => {
    renderField({ value: 'OTRA' });
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(ORG_KIND_OPTIONS.length);
    for (const r of radios) expect(r.checked).toBe(r.value === 'OTRA');
  });

  it('con value DISTRIBUIDOR, el marcado es el de DISTRIBUIDOR', () => {
    renderField({ value: 'DISTRIBUIDOR' });
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    for (const r of radios) expect(r.checked).toBe(r.value === 'DISTRIBUIDOR');
  });

  it('elegir la otra opción llama a onChange una vez con su valor exacto', async () => {
    const { onChange } = renderField({ value: 'DISTRIBUIDOR' });
    const otra = ORG_KIND_OPTIONS.find((o) => o.value === 'OTRA');
    const opt = screen.getAllByTestId('org-kind-option').find((e) => e.getAttribute('data-kind') === 'OTRA') as HTMLElement;
    await userEvent.click(within(opt).getByRole('radio'));
    expect(otra).toBeDefined();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('OTRA');
  });

  it('pulsar el texto de la opción (el label) también elige', async () => {
    const { onChange } = renderField({ value: 'OTRA' });
    const dist = ORG_KIND_OPTIONS.find((o) => o.value === 'DISTRIBUIDOR');
    await userEvent.click(screen.getByText(dist?.label ?? ''));
    expect(onChange).toHaveBeenCalledWith('DISTRIBUIDOR');
  });

  it('el texto de ayuda general (kindHelp) se pinta siempre', () => {
    renderField();
    expect(within(screen.getByTestId('org-kind-field')).getByText(T.kindHelp)).toBeInTheDocument();
  });

  it('sin invitación no hay aviso', () => {
    renderField({ invited: false });
    expect(screen.queryByTestId('org-kind-invited')).not.toBeInTheDocument();
    expect(screen.queryByText(T.invitedNotice)).not.toBeInTheDocument();
  });

  it('con invitación, el aviso es un role=status con invitedNotice verbatim', () => {
    renderField({ invited: true });
    const aviso = screen.getByTestId('org-kind-invited');
    expect(aviso).toHaveAttribute('role', 'status');
    expect(aviso.tagName).toBe('P');
    expect(aviso).toHaveTextContent(T.invitedNotice);
    expect(screen.getByRole('status')).toBe(aviso);
  });

  it('disabled deshabilita el fieldset y con él todos los radios', () => {
    renderField({ disabled: true });
    expect(screen.getByTestId('org-kind-field')).toBeDisabled();
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
  });

  it('disabled impide que un clic llame a onChange', async () => {
    const { onChange } = renderField({ value: 'DISTRIBUIDOR', disabled: true });
    const opt = screen.getAllByTestId('org-kind-option').find((e) => e.getAttribute('data-kind') === 'OTRA') as HTMLElement;
    await userEvent.click(within(opt).getByRole('radio'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('habilitado, ni el fieldset ni los radios están deshabilitados', () => {
    renderField({ disabled: false });
    expect(screen.getByTestId('org-kind-field')).toBeEnabled();
    for (const r of screen.getAllByRole('radio')) expect(r).toBeEnabled();
  });

  it('sin estado propio: tras clicar sin que el padre cambie value, el marcado no se mueve', async () => {
    renderField({ value: 'DISTRIBUIDOR' });
    const opt = screen.getAllByTestId('org-kind-option').find((e) => e.getAttribute('data-kind') === 'OTRA') as HTMLElement;
    await userEvent.click(within(opt).getByRole('radio'));
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    for (const r of radios) expect(r.checked).toBe(r.value === 'DISTRIBUIDOR');
  });
});
