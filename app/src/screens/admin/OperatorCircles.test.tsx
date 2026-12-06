import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ORG_KIND_OPTIONS,
  OPERATOR_CIRCLES_TEXTS as T,
  type CircleBillingRow,
  type OrgCirclesView,
  type OrgKind,
  type RequestCircleView,
} from '../../lib/operator-circles';
import { CircleBillingSection, MarketAccessSection, RequestCircleSection } from './OperatorCircles';

/**
 * CONTRATO DE ACEPTACIÓN · ADMIN-01 y ADMIN-02 · las tres secciones de círculos (tarea OPER-CIRCULOS).
 *
 * Escrito antes que el código y por Sonnet 5.5 (CLAUDE.md §3). El Coder no lo ve. Todo literal sale de
 * `OPERATOR_CIRCLES_TEXTS` / `ORG_KIND_OPTIONS` o de los campos de las vistas; no se copia a mano.
 */

// ---------------------------------------------------------------------------
// RequestCircleSection
// ---------------------------------------------------------------------------

function requestView(over: Partial<RequestCircleView> = {}): RequestCircleView {
  return {
    kind: 'DISTRIBUIDOR',
    kindEditable: true,
    invitation: T.requestInvited('Norte', 'Alpha Rodamientos'),
    invited: true,
    marketNote: T.requestMarketNote('DISTRIBUIDOR'),
    ...over,
  };
}

function renderRequest(over: Partial<Parameters<typeof RequestCircleSection>[0]> = {}) {
  const onChangeKind = vi.fn<(kind: OrgKind) => void>();
  const utils = render(<RequestCircleSection view={requestView()} busy={false} onChangeKind={onChangeKind} {...over} />);
  return { onChangeKind, ...utils };
}

describe('RequestCircleSection', () => {
  it('con view null no pinta nada', () => {
    const { container } = renderRequest({ view: null });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('request-circle')).not.toBeInTheDocument();
  });

  it('la raíz es una section request-circle con aria-label y rótulo del título', () => {
    renderRequest();
    const sec = screen.getByTestId('request-circle');
    expect(sec.tagName).toBe('SECTION');
    expect(sec).toHaveAttribute('aria-label', T.requestSectionTitle);
    expect(within(sec).getByText(T.requestSectionTitle)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: T.requestSectionTitle })).toBe(sec);
  });

  it('pinta la invitación y la nota de mercado de la vista tal cual', () => {
    renderRequest({ view: requestView({ invitation: T.requestNoCircle, marketNote: T.requestMarketNote('OTRA') }) });
    expect(screen.getByTestId('request-circle-invitation')).toHaveTextContent(T.requestNoCircle);
    expect(screen.getByTestId('request-market-note')).toHaveTextContent(T.requestMarketNote('OTRA'));
  });

  it('editable: un select con aria-label, el valor de la vista y una opción por ORG_KIND_OPTIONS', () => {
    renderRequest({ view: requestView({ kind: 'OTRA' }) });
    const select = screen.getByTestId('request-kind-select') as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    expect(screen.getByRole('combobox', { name: T.requestKindLabel })).toBe(select);
    expect(select.value).toBe('OTRA');
    const options = within(select).getAllByRole('option') as HTMLOptionElement[];
    expect(options.map((o) => o.value)).toEqual(ORG_KIND_OPTIONS.map((o) => o.value));
    expect(options.map((o) => o.textContent)).toEqual(ORG_KIND_OPTIONS.map((o) => o.label));
  });

  it('editable: no pinta el texto fijo ni el aviso de bloqueo', () => {
    renderRequest();
    expect(screen.queryByTestId('request-kind')).not.toBeInTheDocument();
    expect(screen.queryByText(T.requestKindLocked)).not.toBeInTheDocument();
  });

  it('cambiar el select llama a onChangeKind una vez con el valor elegido', async () => {
    const { onChangeKind } = renderRequest({ view: requestView({ kind: 'DISTRIBUIDOR' }) });
    await userEvent.selectOptions(screen.getByTestId('request-kind-select'), 'OTRA');
    expect(onChangeKind).toHaveBeenCalledTimes(1);
    expect(onChangeKind).toHaveBeenCalledWith('OTRA');
  });

  it('busy deshabilita el select; sin busy está habilitado', () => {
    const a = renderRequest({ busy: true });
    expect(screen.getByTestId('request-kind-select')).toBeDisabled();
    a.unmount();
    renderRequest({ busy: false });
    expect(screen.getByTestId('request-kind-select')).toBeEnabled();
  });

  it('no editable: el rótulo de la opción y el aviso de bloqueo, sin select', () => {
    renderRequest({ view: requestView({ kind: 'OTRA', kindEditable: false }) });
    const otra = ORG_KIND_OPTIONS.find((o) => o.value === 'OTRA');
    expect(screen.queryByTestId('request-kind-select')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByTestId('request-kind')).toHaveTextContent(otra?.label ?? 'x');
    expect(screen.getByText(T.requestKindLocked)).toBeInTheDocument();
  });

  it('no editable con DISTRIBUIDOR muestra el rótulo de DISTRIBUIDOR', () => {
    renderRequest({ view: requestView({ kind: 'DISTRIBUIDOR', kindEditable: false }) });
    const dist = ORG_KIND_OPTIONS.find((o) => o.value === 'DISTRIBUIDOR');
    expect(screen.getByTestId('request-kind')).toHaveTextContent(dist?.label ?? 'x');
  });

  it('no editable: no llama a nada y no hay controles de acción', () => {
    const { onChangeKind } = renderRequest({ view: requestView({ kindEditable: false }) });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(onChangeKind).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// MarketAccessSection
// ---------------------------------------------------------------------------

function circle(over: Partial<CircleBillingRow> = {}): CircleBillingRow {
  return {
    circleId: 'c-norte',
    circleName: 'Norte',
    stateLabel: T.stateLabel('ACTIVA', false, 'ACTIVO'),
    tone: 'ok',
    paidUntil: '30 Jun 2027',
    canConfirm: true,
    ...over,
  };
}

function orgView(over: Partial<OrgCirclesView> = {}): OrgCirclesView {
  return {
    kind: 'OTRA',
    kindLabel: T.marketKind('OTRA'),
    marketAccess: false,
    marketLabel: T.marketOff,
    marketEvents: [],
    circles: [],
    ...over,
  };
}

function renderMarket(over: Partial<Parameters<typeof MarketAccessSection>[0]> = {}) {
  const onSetAccess = vi.fn<(access: boolean, note: string) => void>();
  const utils = render(
    <MarketAccessSection view={orgView()} busy={false} error={null} done={null} onSetAccess={onSetAccess} {...over} />,
  );
  return { onSetAccess, ...utils };
}

describe('MarketAccessSection', () => {
  it('la raíz es una section market-access con h3 del título', () => {
    renderMarket();
    const sec = screen.getByTestId('market-access');
    expect(sec.tagName).toBe('SECTION');
    expect(within(sec).getByRole('heading', { level: 3, name: T.marketTitle })).toBeInTheDocument();
  });

  it('muestra el tipo (kindLabel) y el badge con la etiqueta y data-access=false', () => {
    renderMarket();
    expect(screen.getByTestId('market-access')).toHaveTextContent(T.marketKind('OTRA'));
    const badge = screen.getByTestId('market-state');
    expect(badge).toHaveAttribute('data-access', 'false');
    expect(badge).toHaveTextContent(T.marketOff);
  });

  it('con permiso: badge data-access=true y botón de retirar', () => {
    renderMarket({
      view: orgView({ kind: 'DISTRIBUIDOR', kindLabel: T.marketKind('DISTRIBUIDOR'), marketAccess: true, marketLabel: T.marketOn }),
    });
    const badge = screen.getByTestId('market-state');
    expect(badge).toHaveAttribute('data-access', 'true');
    expect(badge).toHaveTextContent(T.marketOn);
    expect(screen.getByTestId('market-access')).toHaveTextContent(T.marketKind('DISTRIBUIDOR'));
    const btn = screen.getByTestId('market-toggle');
    expect(btn).toHaveTextContent(T.marketRevoke);
    expect(btn).not.toHaveTextContent(T.marketGrant);
  });

  it('sin permiso: el botón dice conceder y es un button type=button', () => {
    renderMarket();
    const btn = screen.getByTestId('market-toggle');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toHaveTextContent(T.marketGrant);
    expect(screen.getByRole('button', { name: T.marketGrant })).toBe(btn);
  });

  it('la nota es un input de texto con aria-label y placeholder, vacía al inicio', () => {
    renderMarket();
    const nota = screen.getByTestId('market-note') as HTMLInputElement;
    expect(nota.tagName).toBe('INPUT');
    expect(nota.type).toBe('text');
    expect(nota).toHaveAttribute('aria-label', T.marketNoteLabel);
    expect(nota).toHaveAttribute('placeholder', T.marketNotePlaceholder);
    expect(nota.value).toBe('');
    expect(screen.getByRole('textbox', { name: T.marketNoteLabel })).toBe(nota);
  });

  it('conceder sin permiso: onSetAccess(true, nota) y la nota se vacía', async () => {
    const { onSetAccess } = renderMarket();
    const nota = screen.getByTestId('market-note') as HTMLInputElement;
    await userEvent.type(nota, 'Compra a granel');
    expect(nota.value).toBe('Compra a granel');
    await userEvent.click(screen.getByTestId('market-toggle'));
    expect(onSetAccess).toHaveBeenCalledTimes(1);
    expect(onSetAccess).toHaveBeenCalledWith(true, 'Compra a granel');
    expect(nota.value).toBe('');
  });

  it('retirar con permiso: onSetAccess(false, nota) y la nota se vacía', async () => {
    const { onSetAccess } = renderMarket({ view: orgView({ marketAccess: true, marketLabel: T.marketOn }) });
    const nota = screen.getByTestId('market-note') as HTMLInputElement;
    await userEvent.type(nota, 'Fin del acuerdo');
    await userEvent.click(screen.getByTestId('market-toggle'));
    expect(onSetAccess).toHaveBeenCalledWith(false, 'Fin del acuerdo');
    expect(nota.value).toBe('');
  });

  it('sin escribir nota, la nota que se envía es la cadena vacía', async () => {
    const { onSetAccess } = renderMarket();
    await userEvent.click(screen.getByTestId('market-toggle'));
    expect(onSetAccess).toHaveBeenCalledWith(true, '');
  });

  it('busy deshabilita el botón y no llama a nada; sin busy está habilitado', async () => {
    const a = renderMarket({ busy: true });
    const btn = screen.getByTestId('market-toggle');
    expect(btn).toBeDisabled();
    await userEvent.click(btn);
    expect(a.onSetAccess).not.toHaveBeenCalled();
    a.unmount();
    renderMarket({ busy: false });
    expect(screen.getByTestId('market-toggle')).toBeEnabled();
  });

  it('sin eventos: el estado vacío del historial y ninguna lista', () => {
    renderMarket();
    const sec = screen.getByTestId('market-access');
    expect(within(sec).getByRole('heading', { level: 4, name: T.marketHistoryTitle })).toBeInTheDocument();
    expect(screen.getByTestId('market-history-empty')).toHaveTextContent(T.marketHistoryEmpty);
    expect(screen.queryByTestId('market-event')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('con eventos: una lista con nombre y un li por evento, en el orden recibido, sin el vacío', () => {
    renderMarket({
      view: orgView({
        marketEvents: [
          { id: 'e2', text: T.marketEvent(false, '2 Dic 2026', 'Impago') },
          { id: 'e1', text: T.marketEvent(true, '1 Nov 2026', null) },
        ],
      }),
    });
    expect(screen.queryByTestId('market-history-empty')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: T.marketHistoryTitle });
    const items = within(list).getAllByTestId('market-event');
    expect(items).toHaveLength(2);
    expect(items[0]?.tagName).toBe('LI');
    expect(items[0]).toHaveTextContent(T.marketEvent(false, '2 Dic 2026', 'Impago'));
    expect(items[1]).toHaveTextContent(T.marketEvent(true, '1 Nov 2026', null));
  });

  it('error: un role=alert con el mensaje; sin error no hay alerta', () => {
    const a = renderMarket({ error: 'La base ha rechazado el cambio.' });
    const alerta = screen.getByTestId('market-error');
    expect(alerta).toHaveAttribute('role', 'alert');
    expect(alerta).toHaveTextContent('La base ha rechazado el cambio.');
    a.unmount();
    renderMarket({ error: null });
    expect(screen.queryByTestId('market-error')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('done: un role=status con el aviso; sin done no hay status', () => {
    const a = renderMarket({ done: T.marketDone(true) });
    const ok = screen.getByTestId('market-done');
    expect(ok).toHaveAttribute('role', 'status');
    expect(ok).toHaveTextContent(T.marketDone(true));
    a.unmount();
    renderMarket({ done: null });
    expect(screen.queryByTestId('market-done')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// CircleBillingSection
// ---------------------------------------------------------------------------

const NORTE = circle();
const SUR = circle({
  circleId: 'c-sur',
  circleName: 'Sur',
  stateLabel: T.stateLabel('ACTIVA', true, 'ACTIVO'),
  tone: 'warn',
  paidUntil: '1 Ene 2026',
  canConfirm: true,
});
const ESTE = circle({
  circleId: 'c-este',
  circleName: 'Este',
  stateLabel: T.stateLabel('ACTIVA', false, 'DISUELTO'),
  tone: 'neutral',
  paidUntil: T.neverPaid,
  canConfirm: false,
});

function renderBilling(over: Partial<Parameters<typeof CircleBillingSection>[0]> = {}) {
  const onConfirm = vi.fn<(circleId: string, date: string, note: string) => void>();
  const utils = render(
    <CircleBillingSection
      view={orgView({ circles: [NORTE, SUR, ESTE] })}
      busy={false}
      error={null}
      done={null}
      today="2026-12-06"
      onConfirm={onConfirm}
      {...over}
    />,
  );
  return { onConfirm, ...utils };
}

function confirmButtonOf(circleId: string): HTMLElement {
  const row = screen.getAllByTestId('circle-billing-row').find((r) => r.getAttribute('data-circle-id') === circleId);
  if (!row) throw new Error(`sin fila ${circleId}`);
  return within(row).getByTestId('circle-confirm');
}

describe('CircleBillingSection', () => {
  it('la raíz es una section circle-billing con h3 del título', () => {
    renderBilling();
    const sec = screen.getByTestId('circle-billing');
    expect(sec.tagName).toBe('SECTION');
    expect(within(sec).getByRole('heading', { level: 3, name: T.circlesTitle })).toBeInTheDocument();
  });

  it('sin círculos: el estado vacío y ninguna tabla', () => {
    renderBilling({ view: orgView({ circles: [] }) });
    expect(screen.getByTestId('circle-billing-empty')).toHaveTextContent(T.circlesEmpty);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('circle-billing-row')).not.toBeInTheDocument();
  });

  it('con círculos: una tabla con las cuatro cabeceras y sin el estado vacío', () => {
    renderBilling();
    expect(screen.queryByTestId('circle-billing-empty')).not.toBeInTheDocument();
    const table = screen.getByRole('table');
    for (const h of [T.colCircle, T.colState, T.colPaidUntil, T.colActions]) {
      expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument();
    }
  });

  it('una fila por círculo, en el orden recibido, con data-circle-id', () => {
    renderBilling();
    const rows = screen.getAllByTestId('circle-billing-row');
    expect(rows.map((r) => r.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-sur', 'c-este']);
    expect(rows[0]?.tagName).toBe('TR');
  });

  it('cada fila pinta nombre, estado con su tono y fecha de pagado', () => {
    renderBilling();
    const rows = screen.getAllByTestId('circle-billing-row');
    const datos = [NORTE, SUR, ESTE];
    datos.forEach((c, i) => {
      const row = rows[i] as HTMLElement;
      expect(row).toHaveTextContent(c.circleName);
      expect(row).toHaveTextContent(c.paidUntil);
      const estado = within(row).getByTestId('circle-state');
      expect(estado).toHaveTextContent(c.stateLabel);
      expect(estado).toHaveAttribute('data-tone', c.tone);
    });
  });

  it('circle-confirm solo aparece en las filas con canConfirm, con su nombre accesible y texto', () => {
    renderBilling();
    expect(screen.getAllByTestId('circle-confirm')).toHaveLength(2);
    const rows = screen.getAllByTestId('circle-billing-row');
    expect(within(rows[0] as HTMLElement).getByTestId('circle-confirm')).toHaveTextContent(T.confirmPayment);
    expect(within(rows[2] as HTMLElement).queryByTestId('circle-confirm')).not.toBeInTheDocument();
    const btn = screen.getByRole('button', { name: T.confirmPaymentLabel('Norte') });
    expect(btn).toBe(confirmButtonOf('c-norte'));
    expect(btn).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: T.confirmPaymentLabel('Sur') })).toBe(confirmButtonOf('c-sur'));
  });

  it('sin formulario abierto no hay campos de pago', () => {
    renderBilling();
    expect(screen.queryByTestId('circle-payment-form')).not.toBeInTheDocument();
    expect(screen.queryByTestId('circle-payment-submit')).not.toBeInTheDocument();
  });

  it('pulsar confirmar abre justo debajo de esa fila su formulario, con fecha=today y nota vacía', async () => {
    renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    const form = screen.getByTestId('circle-payment-form');
    expect(form.tagName).toBe('TR');
    expect(form).toHaveAttribute('data-circle-id', 'c-norte');
    const row = screen.getAllByTestId('circle-billing-row')[0] as HTMLElement;
    expect(row.nextElementSibling).toBe(form);
    const fecha = within(form).getByLabelText(T.paymentDateLabel) as HTMLInputElement;
    expect(fecha.type).toBe('date');
    expect(fecha.value).toBe('2026-12-06');
    expect(fecha).toHaveAttribute('max', '2026-12-06');
    const nota = within(form).getByLabelText(T.paymentNoteLabel) as HTMLInputElement;
    expect(nota.type).toBe('text');
    expect(nota.value).toBe('');
    expect(within(form).getByTestId('circle-payment-submit')).toHaveTextContent(T.paymentSubmit);
    expect(within(form).getByTestId('circle-payment-cancel')).toHaveTextContent(T.paymentCancel);
  });

  it('el formulario de la segunda fila se abre debajo de la segunda', async () => {
    renderBilling();
    await userEvent.click(confirmButtonOf('c-sur'));
    const form = screen.getByTestId('circle-payment-form');
    expect(form).toHaveAttribute('data-circle-id', 'c-sur');
    const row = screen.getAllByTestId('circle-billing-row')[1] as HTMLElement;
    expect(row.nextElementSibling).toBe(form);
  });

  it('registrar llama a onConfirm(circleId, fecha, nota) con lo escrito y cierra el formulario', async () => {
    const { onConfirm } = renderBilling();
    await userEvent.click(confirmButtonOf('c-sur'));
    const form = screen.getByTestId('circle-payment-form');
    const fecha = within(form).getByLabelText(T.paymentDateLabel);
    await userEvent.clear(fecha);
    await userEvent.type(fecha, '2026-11-20');
    await userEvent.type(within(form).getByLabelText(T.paymentNoteLabel), 'Transferencia 8841');
    await userEvent.click(within(form).getByTestId('circle-payment-submit'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith('c-sur', '2026-11-20', 'Transferencia 8841');
    expect(screen.queryByTestId('circle-payment-form')).not.toBeInTheDocument();
  });

  it('registrar sin tocar nada envía today y nota vacía', async () => {
    const { onConfirm } = renderBilling({ today: '2026-12-06' });
    await userEvent.click(confirmButtonOf('c-norte'));
    await userEvent.click(screen.getByTestId('circle-payment-submit'));
    expect(onConfirm).toHaveBeenCalledWith('c-norte', '2026-12-06', '');
  });

  it('Cancelar cierra el formulario sin llamar a onConfirm', async () => {
    const { onConfirm } = renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    await userEvent.type(screen.getByLabelText(T.paymentNoteLabel), 'algo');
    await userEvent.click(screen.getByTestId('circle-payment-cancel'));
    expect(screen.queryByTestId('circle-payment-form')).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('al reabrir tras cancelar, el formulario vuelve a empezar en today y vacío', async () => {
    renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    const f1 = screen.getByTestId('circle-payment-form');
    const fecha = within(f1).getByLabelText(T.paymentDateLabel);
    await userEvent.clear(fecha);
    await userEvent.type(fecha, '2026-10-01');
    await userEvent.type(within(f1).getByLabelText(T.paymentNoteLabel), 'borrador');
    await userEvent.click(within(f1).getByTestId('circle-payment-cancel'));
    await userEvent.click(confirmButtonOf('c-norte'));
    const f2 = screen.getByTestId('circle-payment-form');
    expect((within(f2).getByLabelText(T.paymentDateLabel) as HTMLInputElement).value).toBe('2026-12-06');
    expect((within(f2).getByLabelText(T.paymentNoteLabel) as HTMLInputElement).value).toBe('');
  });

  it('un solo formulario abierto a la vez: abrir otro cierra el primero', async () => {
    renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    await userEvent.click(confirmButtonOf('c-sur'));
    const forms = screen.getAllByTestId('circle-payment-form');
    expect(forms).toHaveLength(1);
    expect(forms[0]).toHaveAttribute('data-circle-id', 'c-sur');
  });

  it('busy deshabilita los confirmar y el registrar, pero nunca Cancelar', async () => {
    const { rerender, onConfirm } = renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    rerender(
      <CircleBillingSection
        view={orgView({ circles: [NORTE, SUR, ESTE] })}
        busy={true}
        error={null}
        done={null}
        today="2026-12-06"
        onConfirm={onConfirm}
      />,
    );
    for (const b of screen.getAllByTestId('circle-confirm')) expect(b).toBeDisabled();
    expect(screen.getByTestId('circle-payment-submit')).toBeDisabled();
    expect(screen.getByTestId('circle-payment-cancel')).toBeEnabled();
    await userEvent.click(screen.getByTestId('circle-payment-submit'));
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('circle-payment-cancel'));
    expect(screen.queryByTestId('circle-payment-form')).not.toBeInTheDocument();
  });

  it('sin busy los botones están habilitados', async () => {
    renderBilling({ busy: false });
    for (const b of screen.getAllByTestId('circle-confirm')) expect(b).toBeEnabled();
    await userEvent.click(confirmButtonOf('c-norte'));
    expect(screen.getByTestId('circle-payment-submit')).toBeEnabled();
    expect(screen.getByTestId('circle-payment-cancel')).toBeEnabled();
  });

  it('el componente no valida: una fecha vacía se envía tal cual', async () => {
    const { onConfirm } = renderBilling();
    await userEvent.click(confirmButtonOf('c-norte'));
    await userEvent.clear(screen.getByLabelText(T.paymentDateLabel));
    await userEvent.click(screen.getByTestId('circle-payment-submit'));
    expect(onConfirm).toHaveBeenCalledWith('c-norte', '', '');
  });

  it('error: un role=alert con el mensaje; sin error no hay alerta', () => {
    const a = renderBilling({ error: T.paymentInvalidDate });
    const alerta = screen.getByTestId('circle-billing-error');
    expect(alerta).toHaveAttribute('role', 'alert');
    expect(alerta).toHaveTextContent(T.paymentInvalidDate);
    a.unmount();
    renderBilling({ error: null });
    expect(screen.queryByTestId('circle-billing-error')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('done: un role=status con el aviso; sin done no hay status', () => {
    const a = renderBilling({ done: T.paymentDone('Norte') });
    const ok = screen.getByTestId('circle-billing-done');
    expect(ok).toHaveAttribute('role', 'status');
    expect(ok).toHaveTextContent(T.paymentDone('Norte'));
    a.unmount();
    renderBilling({ done: null });
    expect(screen.queryByTestId('circle-billing-done')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
