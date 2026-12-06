import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PartnerPricesDialogs, type PartnerPricesDialog, type PartnerPricesDialogsProps } from './PartnerPricesDialogs';
import {
  CURRENCIES,
  PARTNER_PRICES_TEXTS as T,
  type PartnerPricesView,
  type PriceEditor,
  type TariffCircle,
} from '../../lib/partner-prices';

/**
 * CONTRATO DE ACEPTACIÓN · `PartnerPricesDialogs` (INV-08 · Precios para socios, `harness/tasks/INV-08.json`).
 * Escrito por Claude Sonnet 5.5 antes de la corrida; el Coder no lo ve. Los dos diálogos («Editar» e «Importar
 * tarifa»): estado inicial, reglas de habilitado y argumentos EXACTOS de cada callback. Los literales vienen de
 * `PARTNER_PRICES_TEXTS` y de `CURRENCIES`.
 */

const circulo = (id: string, name: string, canWrite: boolean): TariffCircle => ({
  id,
  name,
  scope: 'TODO',
  canWrite,
  priced: 0,
  pending: 0,
  withoutStock: 0,
  lastLoad: null,
});

const NORTE = circulo('c-norte', 'Norte', true);
const CENTRO = circulo('c-centro', 'Centro', false);
const SUR = circulo('c-sur', 'Sur', true);

function vista(over: Partial<PartnerPricesView> = {}): PartnerPricesView {
  return { circles: [NORTE, CENTRO, SUR], marketHidden: false, isAdmin: true, notices: [], ...over };
}

function editor(over: Partial<PriceEditor> = {}): PriceEditor {
  return {
    partKey: '62052RS',
    brandKey: 'SKF',
    title: T.editorTitle('6205-2RS', 'SKF'),
    circles: [
      { circleId: 'c-norte', label: T.circleColumn('Norte'), amount: ' 4,85 ', currency: 'EUR', disabled: false, badge: null },
      {
        circleId: 'c-centro',
        label: T.circleColumn('Centro'),
        amount: '',
        currency: 'EUR',
        disabled: true,
        badge: T.editorPendingBadge,
      },
      { circleId: 'c-sur', label: T.circleColumn('Sur'), amount: '12,00', currency: 'GBP', disabled: false, badge: null },
    ],
    ...over,
  };
}

function props(dialog: PartnerPricesDialog | null, over: Partial<PartnerPricesDialogsProps> = {}) {
  const fns = { onClose: vi.fn(), onSave: vi.fn(), onImport: vi.fn() };
  const p: PartnerPricesDialogsProps = { dialog, view: vista(), busy: false, error: null, importResult: null, ...fns, ...over };
  return { p, fns };
}

function montar(dialog: PartnerPricesDialog | null, over: Partial<PartnerPricesDialogsProps> = {}) {
  const { p, fns } = props(dialog, over);
  const r = render(<PartnerPricesDialogs {...p} />);
  return {
    ...fns,
    ...r,
    /** Vuelve a pintar con otro diálogo (o con otras props) sobre el mismo montaje. */
    cambia: (d: PartnerPricesDialog | null, o: Partial<PartnerPricesDialogsProps> = {}) =>
      r.rerender(<PartnerPricesDialogs {...p} {...fns} {...o} dialog={d} />),
  };
}

const reEscapada = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Un radio por el texto de su etiqueta (subcadena: la etiqueta puede envolver más cosas). */
const radio = (texto: string) => screen.getByRole('radio', { name: new RegExp(reEscapada(texto)) });
const filaEditor = (id: string) =>
  screen.getAllByTestId('price-editor-row').find((f) => f.getAttribute('data-circle-id') === id) as HTMLElement;
const cancelar = () => screen.getByRole('button', { name: T.cancel });
const guardar = () => screen.getByTestId('price-editor-save');

describe('PartnerPricesDialogs · sin diálogo', () => {
  it('con dialog null no pinta nada en el DOM', () => {
    const { container } = montar(null);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('PartnerPricesDialogs · «Editar»', () => {
  const abrir = (over: Partial<PartnerPricesDialogsProps> = {}, ed: PriceEditor = editor()) =>
    montar({ kind: 'edit', editor: ed }, over);

  it('es un role=dialog aria-modal, rotulado por su h2 con editor.title, con ayuda y pista de vacío', () => {
    abrir();
    const d = screen.getByRole('dialog', { name: T.editorTitle('6205-2RS', 'SKF') });
    expect(d).toHaveAttribute('aria-modal', 'true');
    const h2 = within(d).getByRole('heading', { level: 2 });
    expect(h2).toHaveTextContent(T.editorTitle('6205-2RS', 'SKF'));
    expect(d.getAttribute('aria-labelledby')).toBe(h2.id);
    expect(within(d).getByText(T.editorIntro)).toBeInTheDocument();
    expect(within(d).getByText(T.editorEmptyHint).tagName).toBe('P');
  });

  it('una fila por círculo del editor en su orden, con su nombre, su svg y su aviso si lo hay', () => {
    abrir();
    const filas = screen.getAllByTestId('price-editor-row');
    expect(filas.map((f) => f.getAttribute('data-circle-id'))).toEqual(['c-norte', 'c-centro', 'c-sur']);
    expect(filas[0]).toHaveTextContent(T.circleColumn('Norte'));
    expect(filas[1]).toHaveTextContent(T.circleColumn('Centro'));
    for (const f of filas) expect(f.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(filas[0]).not.toHaveTextContent(T.editorPendingBadge);
    expect(filas[1]).toHaveTextContent(T.editorPendingBadge);
    expect(filas[2]).not.toHaveTextContent(T.editorPendingBadge);
  });

  it('cada importe es un input type=text inputMode=decimal con su etiqueta, su placeholder y su valor inicial', () => {
    abrir();
    const norte = within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) });
    expect(norte).toHaveAttribute('type', 'text');
    expect(norte).toHaveAttribute('inputmode', 'decimal');
    expect(norte).toHaveAttribute('placeholder', T.editorAmountPlaceholder);
    expect(norte).toHaveValue(' 4,85 ');
    const centro = within(filaEditor('c-centro')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Centro')) });
    expect(centro).toHaveValue('');
    const sur = within(filaEditor('c-sur')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Sur')) });
    expect(sur).toHaveValue('12,00');
  });

  it('cada moneda es un select con una opción por moneda de CURRENCIES en su orden y su valor inicial', () => {
    abrir();
    const sur = within(filaEditor('c-sur')).getByRole('combobox', { name: T.editorCurrencyLabel(T.circleColumn('Sur')) });
    expect(within(sur).getAllByRole('option').map((o) => o.textContent?.trim())).toEqual([...CURRENCIES]);
    expect(sur).toHaveValue('GBP');
    const norte = within(filaEditor('c-norte')).getByRole('combobox', { name: T.editorCurrencyLabel(T.circleColumn('Norte')) });
    expect(norte).toHaveValue('EUR');
  });

  it('la fila con disabled tiene el campo y el select deshabilitados; las demás no', () => {
    abrir();
    const ctl = (id: string, nombre: string) => ({
      campo: within(filaEditor(id)).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn(nombre)) }),
      moneda: within(filaEditor(id)).getByRole('combobox', { name: T.editorCurrencyLabel(T.circleColumn(nombre)) }),
    });
    expect(ctl('c-centro', 'Centro').campo).toBeDisabled();
    expect(ctl('c-centro', 'Centro').moneda).toBeDisabled();
    expect(ctl('c-norte', 'Norte').campo).toBeEnabled();
    expect(ctl('c-norte', 'Norte').moneda).toBeEnabled();
    expect(ctl('c-sur', 'Sur').campo).toBeEnabled();
  });

  it('Guardar sin tocar nada envía un borrador por fila, en orden, con el importe exactamente como llegó', async () => {
    const m = abrir();
    expect(guardar()).toHaveTextContent(T.save);
    expect(guardar()).toBeEnabled();
    await userEvent.click(guardar());
    expect(m.onSave).toHaveBeenCalledTimes(1);
    expect(m.onSave).toHaveBeenCalledWith([
      { circleId: 'c-norte', amount: ' 4,85 ', currency: 'EUR' },
      { circleId: 'c-centro', amount: '', currency: 'EUR' },
      { circleId: 'c-sur', amount: '12,00', currency: 'GBP' },
    ]);
  });

  it('lo que se escribe y se elige sale en el borrador, sin trim ni conversión', async () => {
    const m = abrir();
    const campo = within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) });
    await userEvent.clear(campo);
    await userEvent.type(campo, ' 5,10x ');
    await userEvent.selectOptions(
      within(filaEditor('c-sur')).getByRole('combobox', { name: T.editorCurrencyLabel(T.circleColumn('Sur')) }),
      'USD',
    );
    await userEvent.click(guardar());
    expect(m.onSave).toHaveBeenCalledWith([
      { circleId: 'c-norte', amount: ' 5,10x ', currency: 'EUR' },
      { circleId: 'c-centro', amount: '', currency: 'EUR' },
      { circleId: 'c-sur', amount: '12,00', currency: 'USD' },
    ]);
  });

  it('vaciar un importe envía «» (vacío = sin precio, lo decide el montaje)', async () => {
    const m = abrir();
    await userEvent.clear(within(filaEditor('c-sur')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Sur')) }));
    await userEvent.click(guardar());
    const drafts = m.onSave.mock.calls[0]?.[0] as { circleId: string; amount: string }[];
    expect(drafts.find((d) => d.circleId === 'c-sur')?.amount).toBe('');
  });

  it('el estado empieza de nuevo con los datos de la prop cada vez que se abre otra referencia', async () => {
    const m = abrir();
    const campo = within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) });
    await userEvent.clear(campo);
    await userEvent.type(campo, '9,99');
    expect(campo).toHaveValue('9,99');
    m.cambia({
      kind: 'edit',
      editor: editor({
        partKey: '62062RS',
        brandKey: 'FAG',
        title: T.editorTitle('6206-2RS', 'FAG'),
        circles: [{ circleId: 'c-norte', label: T.circleColumn('Norte'), amount: '1,00', currency: 'USD', disabled: false, badge: null }],
      }),
    });
    const nuevo = within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) });
    expect(nuevo).toHaveValue('1,00');
    expect(screen.getByRole('dialog', { name: T.editorTitle('6206-2RS', 'FAG') })).toBeInTheDocument();
    await userEvent.click(guardar());
    expect(m.onSave).toHaveBeenCalledWith([{ circleId: 'c-norte', amount: '1,00', currency: 'USD' }]);
  });

  it('Cancelar llama onClose y nunca está disabled, ni con busy', async () => {
    const a = abrir();
    expect(cancelar()).toBeEnabled();
    expect(cancelar()).toHaveAttribute('type', 'button');
    await userEvent.click(cancelar());
    expect(a.onClose).toHaveBeenCalledTimes(1);
    a.unmount();
    const b = abrir({ busy: true });
    expect(cancelar()).toBeEnabled();
    await userEvent.click(cancelar());
    expect(b.onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape dentro del diálogo llama onClose', async () => {
    const m = abrir();
    const campo = within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) });
    campo.focus();
    await userEvent.keyboard('{Escape}');
    expect(m.onClose).toHaveBeenCalledTimes(1);
  });

  it('otra tecla no cierra', async () => {
    const m = abrir();
    within(filaEditor('c-norte')).getByRole('textbox', { name: T.editorAmountLabel(T.circleColumn('Norte')) }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('a');
    expect(m.onClose).not.toHaveBeenCalled();
  });

  it('con busy: Guardar, todos los campos y todos los selects deshabilitados', () => {
    abrir({ busy: true });
    expect(guardar()).toBeDisabled();
    for (const c of screen.getAllByRole('textbox')) expect(c).toBeDisabled();
    for (const c of screen.getAllByRole('combobox')) expect(c).toBeDisabled();
  });

  it('con busy a true, Guardar no llama a onSave', async () => {
    const m = abrir({ busy: true });
    await userEvent.click(guardar());
    expect(m.onSave).not.toHaveBeenCalled();
  });

  it('el error sale como <p role=alert> solo si no es null', () => {
    const a = abrir();
    expect(screen.queryByRole('alert')).toBeNull();
    a.unmount();
    abrir({ error: 'El precio de Círculo Norte no es un importe válido' });
    const al = screen.getByRole('alert');
    expect(al.tagName).toBe('P');
    expect(al).toHaveTextContent('El precio de Círculo Norte no es un importe válido');
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toBe(al);
  });

  it('no se ve nada del diálogo de importar', () => {
    abrir();
    expect(screen.queryByTestId('tariff-file')).toBeNull();
    expect(screen.queryByTestId('tariff-import-apply')).toBeNull();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });
});

describe('PartnerPricesDialogs · «Importar tarifa»', () => {
  const abrir = (over: Partial<PartnerPricesDialogsProps> = {}) => montar({ kind: 'import' }, over);
  const fichero = () => new File(['Referencia;Marca;Precio · Norte\n6205;SKF;4,85'], 'tarifa.csv', { type: 'text/csv' });
  const aplicar = () => screen.getByTestId('tariff-import-apply');
  const selectCirculo = () => screen.getByRole('combobox', { name: T.importSingleCircleLabel });

  it('es un role=dialog aria-modal rotulado por su h2, con ayuda, nota de «sin precio de mercado» y Cancelar', () => {
    abrir();
    const d = screen.getByRole('dialog', { name: T.importTitle });
    expect(d).toHaveAttribute('aria-modal', 'true');
    const h2 = within(d).getByRole('heading', { level: 2 });
    expect(h2).toHaveTextContent(T.importTitle);
    expect(d.getAttribute('aria-labelledby')).toBe(h2.id);
    expect(within(d).getByText(T.importIntro)).toBeInTheDocument();
    expect(within(d).getByText(T.importNoMarketColumn).tagName).toBe('P');
    expect(cancelar()).toBeEnabled();
    expect(aplicar()).toHaveTextContent(T.importApply);
  });

  it('dos fieldset con su legend: formato y qué hacer con la tarifa, cada uno con dos radios', () => {
    abrir();
    const grupos = screen.getAllByRole('group');
    const formato = grupos.find((g) => g.tagName === 'FIELDSET' && within(g).queryByText(T.importLayoutGroup));
    const modo = grupos.find((g) => g.tagName === 'FIELDSET' && within(g).queryByText(T.importModeGroup));
    expect(formato).toBeDefined();
    expect(modo).toBeDefined();
    expect(within(formato as HTMLElement).getAllByRole('radio')).toHaveLength(2);
    expect(within(modo as HTMLElement).getAllByRole('radio')).toHaveLength(2);
    expect((formato as HTMLElement).querySelector('legend')).toHaveTextContent(T.importLayoutGroup);
    expect((modo as HTMLElement).querySelector('legend')).toHaveTextContent(T.importModeGroup);
  });

  it('al abrir: «una columna por círculo» y «añadir y actualizar» marcados', () => {
    abrir();
    expect(radio(T.importLayoutColumns)).toBeChecked();
    expect(radio(T.importLayoutSingle)).not.toBeChecked();
    expect(radio(T.importModeMerge)).toBeChecked();
    expect(radio(T.importModeReplace)).not.toBeChecked();
  });

  it('el select de círculo ofrece solo los círculos con canWrite, en su orden, con el primero elegido', () => {
    abrir();
    const s = selectCirculo();
    const opciones = within(s).getAllByRole('option') as HTMLOptionElement[];
    expect(opciones.map((o) => o.textContent?.trim())).toEqual(['Norte', 'Sur']);
    expect(opciones.map((o) => o.value)).toEqual(['c-norte', 'c-sur']);
    expect(s).toHaveValue('c-norte');
  });

  it('el select está disabled mientras no se marque «un solo círculo», y se habilita al marcarlo', async () => {
    abrir();
    expect(selectCirculo()).toBeDisabled();
    await userEvent.click(radio(T.importLayoutSingle));
    expect(radio(T.importLayoutSingle)).toBeChecked();
    expect(radio(T.importLayoutColumns)).not.toBeChecked();
    expect(selectCirculo()).toBeEnabled();
    await userEvent.click(radio(T.importLayoutColumns));
    expect(selectCirculo()).toBeDisabled();
  });

  it('el campo de fichero: label «Elegir fichero» asociada a un input file con su testid y accept', () => {
    abrir();
    const f = screen.getByLabelText(T.importChoose);
    expect(f).toBe(screen.getByTestId('tariff-file'));
    expect(f).toHaveAttribute('type', 'file');
    expect(f).toHaveAttribute('accept', '.csv,.tsv,.txt,.xlsx');
  });

  it('Importar está disabled sin fichero y no llama a nada', async () => {
    const m = abrir();
    expect(aplicar()).toBeDisabled();
    await userEvent.click(aplicar());
    expect(m.onImport).not.toHaveBeenCalled();
  });

  it('con fichero y los valores por defecto llama onImport(fichero, {kind: columns}, MERGE)', async () => {
    const m = abrir();
    const f = fichero();
    await userEvent.upload(screen.getByTestId('tariff-file'), f);
    expect(aplicar()).toBeEnabled();
    await userEvent.click(aplicar());
    expect(m.onImport).toHaveBeenCalledTimes(1);
    const [file, layout, mode] = m.onImport.mock.calls[0] as [File, unknown, unknown];
    expect(file).toBe(f);
    expect(layout).toEqual({ kind: 'columns' });
    expect(mode).toBe('MERGE');
  });

  it('un solo círculo con el primero preseleccionado: {kind: single, circleId: c-norte}', async () => {
    const m = abrir();
    await userEvent.upload(screen.getByTestId('tariff-file'), fichero());
    await userEvent.click(radio(T.importLayoutSingle));
    await userEvent.click(aplicar());
    expect(m.onImport.mock.calls[0]?.[1]).toEqual({ kind: 'single', circleId: 'c-norte' });
  });

  it('un solo círculo con otro elegido y «reemplazar»: {kind: single, circleId: c-sur} y REPLACE', async () => {
    const m = abrir();
    await userEvent.upload(screen.getByTestId('tariff-file'), fichero());
    await userEvent.click(radio(T.importLayoutSingle));
    await userEvent.selectOptions(selectCirculo(), 'c-sur');
    await userEvent.click(radio(T.importModeReplace));
    expect(radio(T.importModeReplace)).toBeChecked();
    expect(radio(T.importModeMerge)).not.toBeChecked();
    await userEvent.click(aplicar());
    const [, layout, mode] = m.onImport.mock.calls[0] as [File, unknown, unknown];
    expect(layout).toEqual({ kind: 'single', circleId: 'c-sur' });
    expect(mode).toBe('REPLACE');
  });

  it('elegir un círculo y volver a «una columna por círculo» envía {kind: columns} sin circleId', async () => {
    const m = abrir();
    await userEvent.upload(screen.getByTestId('tariff-file'), fichero());
    await userEvent.click(radio(T.importLayoutSingle));
    await userEvent.selectOptions(selectCirculo(), 'c-sur');
    await userEvent.click(radio(T.importLayoutColumns));
    await userEvent.click(aplicar());
    expect(m.onImport.mock.calls[0]?.[1]).toEqual({ kind: 'columns' });
  });

  it('con busy: Importar disabled aunque haya fichero, estado «Leyendo…» y Cancelar sigue activo', async () => {
    const m = abrir({ busy: true });
    expect(screen.getByRole('status')).toHaveTextContent(T.importReading);
    await userEvent.upload(screen.getByTestId('tariff-file'), fichero());
    expect(aplicar()).toBeDisabled();
    expect(cancelar()).toBeEnabled();
    await userEvent.click(cancelar());
    expect(m.onClose).toHaveBeenCalledTimes(1);
  });

  it('sin busy no hay «Leyendo…»', () => {
    abrir();
    expect(screen.queryByText(T.importReading)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('importResult se pinta tal cual en un <p role=status data-testid=tariff-import-result>; null, no', () => {
    const a = abrir();
    expect(screen.queryByTestId('tariff-import-result')).toBeNull();
    a.unmount();
    abrir({ importResult: 'Se han importado 12.345 precios. 2 filas del fichero no se han podido leer.' });
    const r = screen.getByTestId('tariff-import-result');
    expect(r.tagName).toBe('P');
    expect(r).toHaveAttribute('role', 'status');
    expect(r).toHaveTextContent('Se han importado 12.345 precios. 2 filas del fichero no se han podido leer.');
  });

  it('el error sale como role=alert dentro del diálogo; sin error, no', () => {
    const a = abrir();
    expect(screen.queryByRole('alert')).toBeNull();
    a.unmount();
    abrir({ error: 'No se ha podido leer «tarifa.csv».' });
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('No se ha podido leer «tarifa.csv».');
  });

  it('Escape dentro del diálogo llama onClose', async () => {
    const m = abrir();
    radio(T.importModeMerge).focus();
    await userEvent.keyboard('{Escape}');
    expect(m.onClose).toHaveBeenCalledTimes(1);
  });

  it('Cancelar llama onClose', async () => {
    const m = abrir();
    await userEvent.click(cancelar());
    expect(m.onClose).toHaveBeenCalledTimes(1);
  });

  it('el estado empieza de nuevo al reabrir: el fichero y las opciones no sobreviven', async () => {
    const m = abrir();
    await userEvent.upload(screen.getByTestId('tariff-file'), fichero());
    await userEvent.click(radio(T.importModeReplace));
    expect(aplicar()).toBeEnabled();
    m.cambia(null);
    expect(screen.queryByRole('dialog')).toBeNull();
    m.cambia({ kind: 'import' });
    expect(aplicar()).toBeDisabled();
    expect(radio(T.importModeMerge)).toBeChecked();
  });

  it('no se ve nada del diálogo de editar', () => {
    abrir();
    expect(screen.queryByTestId('price-editor-row')).toBeNull();
    expect(screen.queryByTestId('price-editor-save')).toBeNull();
  });
});
