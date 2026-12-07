/* =============================================================================
   INV-08 · Precios para socios — cabecera, avisos, audiencia, resumen por
   círculo, barra de trabajo, tabla y paginación.
   Transcripción del bloque de pantalla del HTML aprobado `INV-08 · INV v1.0.html`.
   =============================================================================
   Presentacional puro: no lee ni escribe en red, no tiene estado propio (el
   buscador es controlado con `search` / `onSearchChange`) y todo lo que hace
   sale por callback. Ningún literal escrito a mano (F-048): todo sale de
   `PARTNER_PRICES_TEXTS` o de `TARIFF_FILTERS`, pintado tal cual.
   Ningún hex: los colores viven en `PartnerPricesBoard.module.css` y salen de
   los tokens del sistema.
   ========================================================================== */

import {
  PARTNER_PRICES_TEXTS,
  TARIFF_FILTERS,
  type CirclePriceCell,
  type CircleScope,
  type PartnerPricesView,
  type TariffFilter,
  type TariffPage,
  type TariffRow,
} from '../../lib/partner-prices';
import styles from './PartnerPricesBoard.module.css';

export interface PartnerPricesBoardProps {
  view: PartnerPricesView;
  search: string;
  filter: TariffFilter | null;
  page: TariffPage | null;
  searching: boolean;
  busy: boolean;
  progress: string[];
  error: string | null;
  notice: string | null;
  onBack: () => void;
  onMarketHidden: (hidden: boolean) => void;
  onCircleScope: (circleId: string, scope: CircleScope) => void;
  onFilter: (filter: TariffFilter | null) => void;
  onSearchChange: (text: string) => void;
  onSearchSubmit: () => void;
  onSearchClear: () => void;
  onDownload: () => void;
  onImport: () => void;
  onPartnersOnly: (row: TariffRow, value: boolean) => void;
  onEdit: (row: TariffRow) => void;
  onPage: (page: number) => void;
}

/** Une clases del módulo sin arrastrar los `undefined` de F-143. */
function cls(...names: (string | undefined)[]): string {
  return names.filter((n): n is string => !!n).join(' ');
}

/** Icono de círculo compartido (dos aros), el del HTML aprobado. */
function CirclesIcon({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="9.5" cy="12" r="6" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="14.5" cy="12" r="6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function PartnerPricesBoard(props: PartnerPricesBoardProps) {
  const { view, search, filter, page, searching, busy, progress, error, notice } = props;
  const {
    onBack,
    onMarketHidden,
    onCircleScope,
    onFilter,
    onSearchChange,
    onSearchSubmit,
    onSearchClear,
    onDownload,
    onImport,
    onPartnersOnly,
    onEdit,
    onPage,
  } = props;

  const circles = view.circles;
  const totalCols = circles.length + 6;
  const audienceLocked = !view.isAdmin || busy;
  const canWriteAny = circles.some((c) => c.canWrite);

  const renderPrice = (cell: CirclePriceCell) => {
    switch (cell.state) {
      case 'price':
        return (
          <>
            <span className={styles.price}>{cell.text}</span>
            <svg
              className={styles.lock}
              aria-hidden="true"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
            >
              <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span className={styles.srOnly}>{PARTNER_PRICES_TEXTS.priceLockedLabel}</span>
          </>
        );
      case 'pending':
        return (
          <>
            <span className={styles.price}>{cell.text}</span>
            <span className={cls(styles.badge, styles.warn)}>{PARTNER_PRICES_TEXTS.pricePending}</span>
          </>
        );
      case 'none':
        return <span className={styles.priceNone}>{PARTNER_PRICES_TEXTS.priceNone}</span>;
      case 'unavailable':
        return <span className={styles.priceNone}>{PARTNER_PRICES_TEXTS.priceUnavailable}</span>;
    }
  };

  return (
    <div data-testid="partner-prices">
      {/* (1) Cabecera ------------------------------------------------------ */}
      <nav className={styles.breadcrumb}>
        <button
          type="button"
          className={styles.breadcrumbBtn}
          data-testid="partner-prices-back"
          onClick={onBack}
        >
          {PARTNER_PRICES_TEXTS.breadcrumbParent}
        </button>
        <span aria-hidden="true">/</span>
        <span>{PARTNER_PRICES_TEXTS.breadcrumbCurrent}</span>
      </nav>
      <div className={styles.eyebrow}>{PARTNER_PRICES_TEXTS.eyebrow}</div>
      <h1 className={styles.title}>{PARTNER_PRICES_TEXTS.title}</h1>
      <p className={styles.intro}>{PARTNER_PRICES_TEXTS.intro}</p>

      {/* (2) Avisos ------------------------------------------------------- */}
      {view.notices.map((text, i) => (
        <div
          key={`notice-${i}`}
          role="status"
          data-testid="partner-prices-notice"
          className={styles.notice}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12 7.5v5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="12" cy="16.5" r="1" fill="currentColor" />
          </svg>
          <span>{text}</span>
        </div>
      ))}
      {progress.map((text, i) => (
        <div
          key={`progress-${i}`}
          role="status"
          data-testid="partner-prices-notice"
          className={styles.notice}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12 7.5v5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="12" cy="16.5" r="1" fill="currentColor" />
          </svg>
          <span>{text}</span>
        </div>
      ))}
      {error !== null && (
        <p role="alert" data-testid="partner-prices-error" className={styles.alert}>
          {error}
        </p>
      )}
      {notice !== null && (
        <p role="status" data-testid="partner-prices-ok" className={styles.okMsg}>
          {notice}
        </p>
      )}

      {/* (3) Sin círculos: no se pinta nada más --------------------------- */}
      {circles.length === 0 ? (
        <p data-testid="partner-prices-no-circles" className={styles.noCircles}>
          {PARTNER_PRICES_TEXTS.noCircles}
        </p>
      ) : (
        <>
          {/* (4) Audiencia ------------------------------------------------ */}
          <section data-testid="audience" className={styles.audCard}>
            <div className={styles.audTitle}>{PARTNER_PRICES_TEXTS.audienceTitle}</div>

            <div data-testid="audience-market" className={styles.audRow}>
              <div className={styles.audName}>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M3 12h18" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
                <span>{PARTNER_PRICES_TEXTS.audienceMarket}</span>
              </div>
              <span className={styles.audHint}>{PARTNER_PRICES_TEXTS.audienceMarketHint}</span>
              <div
                role="group"
                aria-label={PARTNER_PRICES_TEXTS.audienceGroupLabel(PARTNER_PRICES_TEXTS.audienceMarket)}
                className={styles.seg}
              >
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!view.marketHidden}
                  disabled={audienceLocked}
                  onClick={() => {
                    if (view.marketHidden) onMarketHidden(false);
                  }}
                >
                  {PARTNER_PRICES_TEXTS.audienceMarketAll}
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={view.marketHidden}
                  disabled={audienceLocked}
                  onClick={() => {
                    if (!view.marketHidden) onMarketHidden(true);
                  }}
                >
                  {PARTNER_PRICES_TEXTS.audienceMarketNone}
                </button>
              </div>
            </div>

            {circles.map((c) => (
              <div key={c.id} data-testid="audience-circle" data-circle-id={c.id} className={styles.audRow}>
                <div className={styles.audName}>
                  <CirclesIcon />
                  <span>{PARTNER_PRICES_TEXTS.circleColumn(c.name)}</span>
                </div>
                <div
                  role="group"
                  aria-label={PARTNER_PRICES_TEXTS.audienceGroupLabel(
                    PARTNER_PRICES_TEXTS.circleColumn(c.name),
                  )}
                  className={styles.seg}
                >
                  <button
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={c.scope === 'TODO'}
                    disabled={audienceLocked}
                    onClick={() => {
                      if (c.scope !== 'TODO') onCircleScope(c.id, 'TODO');
                    }}
                  >
                    {PARTNER_PRICES_TEXTS.audienceCircleAll}
                  </button>
                  <button
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={c.scope === 'TARIFA'}
                    disabled={audienceLocked}
                    onClick={() => {
                      if (c.scope !== 'TARIFA') onCircleScope(c.id, 'TARIFA');
                    }}
                  >
                    {PARTNER_PRICES_TEXTS.audienceCircleTariff}
                  </button>
                </div>
              </div>
            ))}

            <p className={styles.audFoot}>{PARTNER_PRICES_TEXTS.audienceAdminOnly}</p>
          </section>

          {/* (5) Resumen por círculo -------------------------------------- */}
          <section data-testid="tariff-summary" className={styles.sumCard}>
            <div className={styles.sumTitle}>{PARTNER_PRICES_TEXTS.summaryTitle}</div>
            <div className={styles.sumWrap}>
              <table className={styles.sum}>
                <thead>
                  <tr>
                    <th>{PARTNER_PRICES_TEXTS.summaryCircle}</th>
                    <th className={styles.num}>{PARTNER_PRICES_TEXTS.summaryPriced}</th>
                    <th className={styles.num}>{PARTNER_PRICES_TEXTS.summaryPending}</th>
                    <th className={styles.num}>{PARTNER_PRICES_TEXTS.summaryWithoutStock}</th>
                    <th>{PARTNER_PRICES_TEXTS.summaryLastLoad}</th>
                  </tr>
                </thead>
                <tbody>
                  {circles.map((c) => (
                    <tr key={c.id} data-testid="summary-row" data-circle-id={c.id}>
                      <td>
                        <span className={styles.sumCircle}>
                          <CirclesIcon size={13} />
                          <span>{c.name}</span>
                        </span>
                      </td>
                      <td className={styles.num}>{c.priced.toLocaleString('es-ES')}</td>
                      <td className={styles.num}>
                        {c.pending > 0 ? (
                          <span className={cls(styles.badge, styles.warn)}>
                            {c.pending.toLocaleString('es-ES')}
                          </span>
                        ) : (
                          c.pending.toLocaleString('es-ES')
                        )}
                      </td>
                      <td className={styles.num}>{c.withoutStock.toLocaleString('es-ES')}</td>
                      <td>{c.lastLoad ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* (6) Barra de trabajo ----------------------------------------- */}
          <div className={styles.toolbar}>
            <div role="group" aria-label={PARTNER_PRICES_TEXTS.filterGroupLabel} className={styles.chips}>
              {TARIFF_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  data-testid="tariff-filter"
                  className={styles.chip}
                  aria-pressed={f.value === filter}
                  disabled={busy}
                  onClick={() => onFilter(f.value === filter ? null : f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <form
              role="search"
              data-testid="tariff-search"
              className={styles.srch}
              onSubmit={(e) => {
                e.preventDefault();
                onSearchSubmit();
              }}
            >
              <input
                type="search"
                className={styles.srchInput}
                aria-label={PARTNER_PRICES_TEXTS.searchLabel}
                placeholder={PARTNER_PRICES_TEXTS.searchPlaceholder}
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
              />
              <button type="submit" className={styles.srchBtn} aria-label={PARTNER_PRICES_TEXTS.searchSubmit}>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
              {(search !== '' || filter !== null || page !== null) && (
                <button
                  type="button"
                  className={styles.srchClear}
                  aria-label={PARTNER_PRICES_TEXTS.searchClear}
                  onClick={onSearchClear}
                >
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none">
                    <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </form>

            <button
              type="button"
              data-testid="tariff-download"
              className={styles.btnSec}
              disabled={busy}
              onClick={onDownload}
            >
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none">
                <path d="M12 4v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path
                  d="M8 10.5 12 14.5 16 10.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M4.5 17.5v1a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-1"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <span>{PARTNER_PRICES_TEXTS.download}</span>
            </button>
            <button
              type="button"
              data-testid="tariff-import"
              className={styles.btnPri}
              disabled={busy || !canWriteAny}
              onClick={onImport}
            >
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none">
                <path d="M12 15V5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path
                  d="M8 8.5 12 4.5 16 8.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M4.5 17.5v1A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-1"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <span>{PARTNER_PRICES_TEXTS.import}</span>
            </button>
          </div>

          {/* (7) Tabla ----------------------------------------------------- */}
          <div className={styles.tableWrap}>
            <table data-testid="tariff-table" className={styles.table}>
              <thead>
                <tr>
                  <th rowSpan={2}>{PARTNER_PRICES_TEXTS.colReference}</th>
                  <th rowSpan={2}>{PARTNER_PRICES_TEXTS.colBrand}</th>
                  <th rowSpan={2} className={styles.num}>
                    {PARTNER_PRICES_TEXTS.colQuantity}
                  </th>
                  <th rowSpan={2}>{PARTNER_PRICES_TEXTS.colState}</th>
                  <th rowSpan={2}>{PARTNER_PRICES_TEXTS.colPartnersOnly}</th>
                  <th colSpan={circles.length} className={styles.grupo}>
                    {PARTNER_PRICES_TEXTS.colPriceGroup}
                  </th>
                  <th rowSpan={2}>
                    <span className={styles.srOnly}>{PARTNER_PRICES_TEXTS.colActions}</span>
                  </th>
                </tr>
                <tr>
                  {circles.map((c) => (
                    <th key={c.id} className={styles.sub}>
                      {PARTNER_PRICES_TEXTS.circleColumn(c.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {searching ? (
                  <tr>
                    <td colSpan={totalCols} role="status" data-testid="tariff-searching" className={styles.empty}>
                      {PARTNER_PRICES_TEXTS.searching}
                    </td>
                  </tr>
                ) : page === null ? (
                  <tr data-testid="tariff-empty">
                    <td colSpan={totalCols} className={styles.empty}>
                      <div>
                        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
                          <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.6" />
                          <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                      </div>
                      <div>{PARTNER_PRICES_TEXTS.emptyTitle}</div>
                      <div className={styles.emptyHint}>{PARTNER_PRICES_TEXTS.emptyHint}</div>
                    </td>
                  </tr>
                ) : page.rows.length === 0 ? (
                  <tr data-testid="tariff-no-results">
                    <td colSpan={totalCols} className={styles.empty}>
                      {PARTNER_PRICES_TEXTS.noResults}
                    </td>
                  </tr>
                ) : (
                  page.rows.map((row) => {
                    const partnersOnly = row.partnersOnly;
                    return (
                      <tr key={row.key} data-testid="tariff-row" data-key={row.key}>
                        <td className={styles.refCode}>{row.partNumber}</td>
                        <td>
                          <span className={styles.brandBadge}>{row.brand}</span>
                        </td>
                        <td className={styles.num}>
                          {row.quantity === null ? '—' : row.quantity.toLocaleString('es-ES')}
                        </td>
                        <td>
                          <span className={cls(styles.badge, row.stateTone === 'ok' ? styles.ok : styles.neu)}>
                            {row.stateLabel}
                          </span>
                        </td>
                        <td>
                          {partnersOnly !== null && (
                            <button
                              type="button"
                              role="switch"
                              className={styles.toggle}
                              data-testid="partners-only-toggle"
                              aria-checked={partnersOnly ? 'true' : 'false'}
                              aria-label={PARTNER_PRICES_TEXTS.partnersOnlyLabel(row.partNumber, row.brand)}
                              disabled={busy}
                              onClick={() => onPartnersOnly(row, !partnersOnly)}
                            />
                          )}
                        </td>
                        {circles.map((c) => {
                          const cell: CirclePriceCell = row.prices[c.id] ?? { state: 'none' };
                          return (
                            <td
                              key={c.id}
                              className={styles.priceCell}
                              data-testid="price-cell"
                              data-circle-id={c.id}
                              data-state={cell.state}
                            >
                              {renderPrice(cell)}
                            </td>
                          );
                        })}
                        <td>
                          <button
                            type="button"
                            className={styles.rowAct}
                            data-testid="tariff-edit"
                            aria-label={PARTNER_PRICES_TEXTS.editLabel(row.partNumber, row.brand)}
                            disabled={busy}
                            onClick={() => onEdit(row)}
                          >
                            {PARTNER_PRICES_TEXTS.edit}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* (8) Paginación ------------------------------------------------ */}
          {page !== null && !searching && (
            <div data-testid="tariff-pager" className={styles.pager}>
              <span className={styles.pagerCaption}>{page.caption}</span>
              <button
                type="button"
                className={cls(styles.btnSec, styles.pagerBtn)}
                disabled={busy || page.page <= 1}
                onClick={() => onPage(page.page - 1)}
              >
                {PARTNER_PRICES_TEXTS.pagePrev}
              </button>
              <button
                type="button"
                className={cls(styles.btnSec, styles.pagerBtn)}
                disabled={busy || page.page >= page.pages}
                onClick={() => onPage(page.page + 1)}
              >
                {PARTNER_PRICES_TEXTS.pageNext}
              </button>
            </div>
          )}

          {/* (9) Ayuda ----------------------------------------------------- */}
          <p className={styles.footerHint}>{PARTNER_PRICES_TEXTS.footerHint}</p>
        </>
      )}
    </div>
  );
}
