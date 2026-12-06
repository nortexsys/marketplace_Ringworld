import type {
  CircleScope,
  PartnerPricesView,
  TariffFilter,
  TariffPage,
  TariffRow,
} from '../../lib/partner-prices';

/**
 * INV-08 · Precios para socios: MARCADOR del montaje (`add-trade-circles` 4.3). Lo sustituye entero la corrida del
 * arnés (`harness/tasks/INV-08.json`), que conserva `PartnerPricesBoardProps` tal cual. Pinta lo mínimo para que el
 * montaje (`PartnerPrices.tsx`) compile y se pueda probar a mano.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export interface PartnerPricesBoardProps {
  view: PartnerPricesView;
  /** Avisos del recifrado en curso («Actualizando los precios del círculo X: n de m»), ya escritos. */
  progress: string[];
  /** Lo escrito en el buscador (controlado por el montaje). */
  search: string;
  filter: TariffFilter | null;
  /** `null`: no se ha buscado ni filtrado (la tabla vacía del diseño). */
  page: TariffPage | null;
  searching: boolean;
  busy: boolean;
  /** Mensaje de la última acción que la base rechazó, o un aviso (por ejemplo, «Precios guardados.»). */
  error: string | null;
  notice: string | null;
  onBack: () => void;
  onSearchChange: (text: string) => void;
  onSearchSubmit: () => void;
  onSearchClear: () => void;
  onFilter: (filter: TariffFilter | null) => void;
  onPage: (page: number) => void;
  onEdit: (row: TariffRow) => void;
  onPartnersOnly: (row: TariffRow, value: boolean) => void;
  onMarketHidden: (hidden: boolean) => void;
  onCircleScope: (circleId: string, scope: CircleScope) => void;
  onDownload: () => void;
  onImport: () => void;
}

export function PartnerPricesBoard(props: PartnerPricesBoardProps) {
  return (
    <div data-testid="partner-prices">
      <h1>Precios para socios</h1>
      {props.page ? <p>{props.page.caption}</p> : null}
    </div>
  );
}
