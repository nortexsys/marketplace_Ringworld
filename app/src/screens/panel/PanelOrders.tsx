/**
 * PANEL-01-C · bloque «Pedidos» del Panel (spec `dashboard-orders`).
 *
 * Presentacional puro: recibe los recuentos y los importes ya armados por
 * `lib/panel-orders.ts`. No lee ni escribe nada, no tiene estado ni efectos.
 * Todo literal visible sale de `PANEL_ORDERS_TEXTS` o de los datos (F-048).
 */

import {
  PANEL_ORDER_STATUSES,
  PANEL_ORDERS_TEXTS,
  type PanelOrdersData,
  type PanelOrdersSide,
} from '../../lib/panel-orders';

import styles from './PanelOrders.module.css';

const TITLE_ID = 'panel-orders-title';

/**
 * Props del bloque. Las tres son obligatorias en la interfaz; el componente
 * tolera que falten en tiempo de ejecución, de ahí el `Partial` de la firma.
 */
export interface PanelOrdersProps {
  data: PanelOrdersData | null;
  error: string | null;
  onOpen: () => void;
}

/** Importes del mes unidos por ` · `, o el guion de `noAmounts` si no hay. */
function amountsLine(side: PanelOrdersSide): string {
  return side.monthAmounts.length > 0
    ? side.monthAmounts.join(' · ')
    : PANEL_ORDERS_TEXTS.noAmounts;
}

/** Los cuatro recuentos, en el orden fijo de `PANEL_ORDER_STATUSES`. */
function Counts({ side }: { side: PanelOrdersSide }) {
  return (
    <div className={styles.cnts ?? ''}>
      {PANEL_ORDER_STATUSES.map((estado) => (
        <div key={estado} data-testid="panel-orders-count" data-status={estado}>
          <div className={styles['cnt-n'] ?? ''}>{side.counts[estado]}</div>
          <div className={styles['cnt-l'] ?? ''}>
            {PANEL_ORDERS_TEXTS.statusLabels[estado]}
          </div>
        </div>
      ))}
    </div>
  );
}

export function PanelOrders({ data, error, onOpen }: Partial<PanelOrdersProps>) {
  const hayError = error != null;
  /* Con error no se pinta nada que venga de los datos: ni la píldora. */
  const unseen = !hayError && data != null && data.unseen > 0 ? data.unseen : 0;

  return (
    <section
      className={styles.card ?? ''}
      data-testid="panel-orders"
      aria-labelledby={TITLE_ID}
    >
      <div className={styles.head ?? ''}>
        <span className={styles.icon ?? ''} aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M6 3h9l4 4v14H6z" />
            <path d="M15 3v4h4" />
            <path d="M9 12h6M9 16h4" />
          </svg>
        </span>
        <h2 id={TITLE_ID} className={styles.title ?? ''}>
          {PANEL_ORDERS_TEXTS.title}
        </h2>
        <div className={styles.actions ?? ''}>
          {unseen > 0 && (
            <span className={styles.pill ?? ''} data-testid="panel-orders-new">
              {PANEL_ORDERS_TEXTS.newCount(unseen)}
            </span>
          )}
          <button
            type="button"
            className={styles.open ?? ''}
            data-testid="panel-orders-open"
            aria-label={PANEL_ORDERS_TEXTS.open}
            onClick={() => onOpen?.()}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>

      {hayError && (
        <p
          role="alert"
          className={styles.error ?? ''}
          data-testid="panel-orders-error"
        >
          {`${PANEL_ORDERS_TEXTS.error} ${error}`}
        </p>
      )}

      {!hayError && data == null && (
        <p
          className={styles.loading ?? ''}
          aria-busy="true"
          data-testid="panel-orders-loading"
        />
      )}

      {!hayError && data != null && (
        <>
          <div className={styles.cols ?? ''}>
            <div data-testid="panel-orders-purchases">
              <div className={styles['col-t'] ?? ''}>
                {PANEL_ORDERS_TEXTS.purchases}
              </div>
              <Counts side={data.purchases} />
              <div className={styles.mes ?? ''}>
                {PANEL_ORDERS_TEXTS.monthPurchases(data.monthName)}{' '}
                <b data-testid="panel-orders-month">
                  {amountsLine(data.purchases)}
                </b>
              </div>
            </div>
            <div data-testid="panel-orders-sales">
              <div className={styles['col-t'] ?? ''}>
                {PANEL_ORDERS_TEXTS.sales}
              </div>
              <Counts side={data.sales} />
              <div className={styles.mes ?? ''}>
                {PANEL_ORDERS_TEXTS.monthSales(data.monthName)}{' '}
                <b data-testid="panel-orders-month">
                  {amountsLine(data.sales)}
                </b>
              </div>
            </div>
          </div>
          <div className={styles.hint ?? ''}>{PANEL_ORDERS_TEXTS.hint}</div>
        </>
      )}
    </section>
  );
}

export default PanelOrders;
