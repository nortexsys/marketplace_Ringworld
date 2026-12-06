import type { ImportLayout, ImportMode, PartnerPricesView, PriceDraft, PriceEditor } from '../../lib/partner-prices';

/**
 * INV-08 · los dos diálogos (editar los precios de una referencia e importar tarifa): MARCADOR del montaje
 * (`add-trade-circles` 4.3). Lo sustituye entero la corrida del arnés (`harness/tasks/INV-08.json`), que conserva
 * `PartnerPricesDialog` y `PartnerPricesDialogsProps` tal cual.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export type PartnerPricesDialog = { kind: 'edit'; editor: PriceEditor } | { kind: 'import' };

export interface PartnerPricesDialogsProps {
  dialog: PartnerPricesDialog | null;
  view: PartnerPricesView;
  busy: boolean;
  /** Mensaje de la base o de la validación, ya escrito; se pinta dentro del diálogo abierto. */
  error: string | null;
  /** Tras importar: lo que se ha hecho, ya escrito (importados y descartados). */
  importResult: string | null;
  onClose: () => void;
  onSave: (drafts: PriceDraft[]) => void;
  onImport: (file: File, layout: ImportLayout, mode: ImportMode) => void;
}

export function PartnerPricesDialogs(props: PartnerPricesDialogsProps) {
  if (!props.dialog) return null;
  return (
    <div role="dialog" aria-modal="true">
      <button type="button" onClick={props.onClose}>
        Cancelar
      </button>
    </div>
  );
}
