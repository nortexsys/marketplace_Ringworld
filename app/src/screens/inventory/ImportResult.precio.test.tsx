/**
 * `add-trade-circles` circle-price-entry#7: el resumen de la importación (INV-03) avisa de las columnas de precio
 * descartadas y remite a «Precios para socios». Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { IMPORT_EXAMPLES, type ImportSummary } from '../../lib/import-result';
import { ImportResult } from './ImportResult';

function montar(summary: ImportSummary) {
  return render(
    <ImportResult summary={summary} onBackToInventory={vi.fn()} onUploadCorrections={vi.fn()} now={new Date(2026, 11, 13, 12, 0)} />,
  );
}

describe('ImportResult · columnas de precio descartadas', () => {
  it('con una columna descartada el resumen la nombra y remite a «Precios para socios»', () => {
    montar({ ...IMPORT_EXAMPLES.ok, discardedPriceColumns: ['Precio'] });
    const nota = screen.getByTestId('discarded-price-note');
    expect(nota).toHaveTextContent('Se ha descartado la columna «Precio»');
    expect(nota).toHaveTextContent('el fichero de stock no lleva precio');
    expect(nota).toHaveTextContent('«Precios para socios», en Inventario');
  });

  it('con varias, las nombra todas', () => {
    montar({ ...IMPORT_EXAMPLES.warn, discardedPriceColumns: ['Precio', 'PVP'] });
    expect(screen.getByTestId('discarded-price-note')).toHaveTextContent('«Precio» y «PVP»');
  });

  it('sin columnas de precio no hay aviso, y el resto del resumen no cambia', () => {
    const a = montar(IMPORT_EXAMPLES.ok);
    expect(screen.queryByTestId('discarded-price-note')).not.toBeInTheDocument();
    const sin = a.container.innerHTML;
    a.unmount();
    const b = montar({ ...IMPORT_EXAMPLES.ok, discardedPriceColumns: [] });
    expect(screen.queryByTestId("discarded-price-note")).not.toBeInTheDocument();
    expect(b.container.innerHTML).toBe(sin);
  });
});
