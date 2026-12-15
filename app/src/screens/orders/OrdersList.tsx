/**
 * PED-01 · Pedidos (lista). Componente presentacional: recibe los pedidos ya descifrados y avisa al abrir uno.
 * No lee ni escribe en red; el filtro y el orden se calculan en el navegador sobre lo descifrado.
 * Todo literal visible sale de `ORDERS_TEXTS`, `ORDER_STATUS_LABEL` o los formateadores (F-048).
 */

import { useMemo, useState } from 'react';
import {
  ORDER_STATUS_LABEL,
  filterOrders,
  sortOrders,
  type Order,
  type OrderOverStock,
  type OrderRole,
  type OrderSortKey,
  type OrderStatus,
} from '../../lib/orders';
import {
  ORDERS_TEXTS,
  ORDER_STATUS_TONE,
  formatOrderDate,
  formatOrderMoney,
} from '../../lib/orders-texts';
import styles from './OrdersList.module.css';

export interface OrdersListProps {
  orders: Order[];
  newIds: ReadonlySet<string>;
  flaggedIds: ReadonlySet<string>;
  loading: boolean;
  error: string | null;
  onOpen: (orderId: string) => void;
  /** Texto con el que arranca el buscador (VERA, `vera-orders#3`; montaje a mano). Sin él, vacío. */
  initialQuery?: string;
  /**
   * Pedidos en curso en los que soy proveedor y que superan el stock que publico (`supplier-over-stock`, 0107).
   * Añadido a mano por Claude Code (Opus 5.5), PO 15-dic-2026.
   */
  overStock?: ReadonlyMap<string, OrderOverStock>;
}

const SIN_SOBRE_STOCK: ReadonlyMap<string, OrderOverStock> = new Map();

/** Los estados con chip, en el orden del aprobado. */
const STATUS_CHIPS: OrderStatus[] = ['EN_CURSO', 'ENTREGADO', 'CANCELADO', 'DEVUELTO'];

type SortDir = 'asc' | 'desc';
type SortState = { key: OrderSortKey; dir: SortDir };
type AriaSort = 'ascending' | 'descending' | 'none';

function IconLock() {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function IconClip() {
  return (
    <svg
      aria-hidden="true"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7.5-7.5" />
    </svg>
  );
}

function IconFlag() {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 21V4" />
      <path d="M5 4h11l-1.5 4L16 12H5" />
    </svg>
  );
}

function IconCircles() {
  return (
    <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
    </svg>
  );
}

export function OrdersList(props: OrdersListProps) {
  const { orders, newIds, flaggedIds, loading, error, onOpen } = props;
  const overStock = props.overStock ?? SIN_SOBRE_STOCK;

  const [role, setRole] = useState<OrderRole>('CLIENTE');
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [query, setQuery] = useState(props.initialQuery ?? '');
  const [sort, setSort] = useState<SortState>({ key: 'fecha', dir: 'desc' });

  const customerOrders = useMemo(() => orders.filter((o) => o.role === 'CLIENTE'), [orders]);
  const supplierOrders = useMemo(() => orders.filter((o) => o.role === 'PROVEEDOR'), [orders]);
  const customerNew = useMemo(() => customerOrders.filter((o) => newIds.has(o.id)).length, [customerOrders, newIds]);
  const supplierNew = useMemo(() => supplierOrders.filter((o) => newIds.has(o.id)).length, [supplierOrders, newIds]);
  const overStockCount = useMemo(
    () => supplierOrders.filter((o) => overStock.has(o.id)).length,
    [supplierOrders, overStock],
  );

  const rows = useMemo(
    () => sortOrders(filterOrders(orders, { role, status, query }), sort.key, sort.dir),
    [orders, role, status, query, sort],
  );

  const ariaSortOf = (key: OrderSortKey): AriaSort => {
    if (sort.key !== key) return 'none';
    return sort.dir === 'asc' ? 'ascending' : 'descending';
  };

  const toggleSort = (key: OrderSortKey): void => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  };

  const sortIndicator = (key: OrderSortKey) => {
    if (sort.key !== key) return null;
    return (
      <svg
        aria-hidden="true"
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {sort.dir === 'asc' ? <path d="M6 15l6-6 6 6" /> : <path d="M6 9l6 6 6-6" />}
      </svg>
    );
  };

  const hasFilter = status !== null || query.trim() !== '';
  const emptyMessage = hasFilter
    ? ORDERS_TEXTS.emptyFiltered
    : role === 'CLIENTE'
      ? ORDERS_TEXTS.emptyCustomer
      : ORDERS_TEXTS.emptySupplier;

  return (
    <section data-testid="orders-screen" className={styles.screen ?? ''}>
      <div>
        <p className={styles.eyebrow ?? ''}>{ORDERS_TEXTS.eyebrow}</p>
        <h1 className={styles.title ?? ''}>{ORDERS_TEXTS.title}</h1>
        <p className={styles.subtitle ?? ''}>{ORDERS_TEXTS.subtitle}</p>
        <div className={styles.e2ee ?? ''}>
          <IconLock />
          {ORDERS_TEXTS.e2ee}
        </div>
      </div>

      {overStockCount > 0 ? (
        <div role="status" data-testid="orders-over-stock" className={styles.overStock ?? ''}>
          <p className={styles.overStockText ?? ''}>
            <strong>{ORDERS_TEXTS.overStockBanner(overStockCount)}</strong> {ORDERS_TEXTS.overStockHint}
          </p>
          {role !== 'PROVEEDOR' ? (
            <button
              type="button"
              data-testid="orders-over-stock-show"
              className={styles.overStockShow ?? ''}
              onClick={() => {
                setRole('PROVEEDOR');
                setStatus(null);
              }}
            >
              {ORDERS_TEXTS.overStockShow}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.tabs ?? ''} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={role === 'CLIENTE'}
          data-testid="orders-tab-customer"
          className={`${styles.tab ?? ''} ${role === 'CLIENTE' ? styles.tabActive ?? '' : ''}`}
          onClick={() => setRole('CLIENTE')}
        >
          {ORDERS_TEXTS.tabCustomer}
          <span className={styles.cnt ?? ''} data-testid="orders-tab-count">
            {customerOrders.length}
          </span>
          {customerNew > 0 ? (
            <span className={styles.nuevos ?? ''} data-testid="orders-tab-new">
              {ORDERS_TEXTS.newInTab(customerNew)}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === 'PROVEEDOR'}
          data-testid="orders-tab-supplier"
          className={`${styles.tab ?? ''} ${role === 'PROVEEDOR' ? styles.tabActive ?? '' : ''}`}
          onClick={() => setRole('PROVEEDOR')}
        >
          {ORDERS_TEXTS.tabSupplier}
          <span className={styles.cnt ?? ''} data-testid="orders-tab-count">
            {supplierOrders.length}
          </span>
          {supplierNew > 0 ? (
            <span className={styles.nuevos ?? ''} data-testid="orders-tab-new">
              {ORDERS_TEXTS.newInTab(supplierNew)}
            </span>
          ) : null}
        </button>
      </div>

      <div className={styles.toolbar ?? ''}>
        <div className={styles.chips ?? ''}>
          <button
            type="button"
            data-testid="orders-chip"
            aria-pressed={status === null}
            className={`${styles.chip ?? ''} ${status === null ? styles.chipActive ?? '' : ''}`}
            onClick={() => setStatus(null)}
          >
            {ORDERS_TEXTS.chipAll}
          </button>
          {STATUS_CHIPS.map((s) => (
            <button
              key={s}
              type="button"
              data-testid="orders-chip"
              aria-pressed={status === s}
              className={`${styles.chip ?? ''} ${status === s ? styles.chipActive ?? '' : ''}`}
              onClick={() => setStatus(s)}
            >
              {ORDER_STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <div className={styles.toolbarRight ?? ''}>
          <div className={styles.search ?? ''}>
            <input
              type="search"
              className={styles.searchInput ?? ''}
              aria-label={ORDERS_TEXTS.searchLabel}
              placeholder={ORDERS_TEXTS.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query !== '' ? (
              <button
                type="button"
                className={styles.clearBtn ?? ''}
                aria-label={ORDERS_TEXTS.clearSearch}
                onClick={() => setQuery('')}
              >
                <svg
                  aria-hidden="true"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {loading ? (
        <p role="status" className={styles.status ?? ''}>
          {ORDERS_TEXTS.loading}
        </p>
      ) : error !== null ? (
        <p role="alert" className={styles.errorMsg ?? ''}>
          {error}
        </p>
      ) : (
        <>
          {rows.length === 0 ? (
            <p data-testid="orders-empty" className={styles.empty ?? ''}>
              {emptyMessage}
            </p>
          ) : (
            <div className={styles.tableWrap ?? ''}>
              <table data-testid="orders-table" className={styles.table ?? ''}>
                <thead>
                  <tr>
                    <th scope="col" className={styles.th ?? ''}>
                      {ORDERS_TEXTS.colNumbers}
                    </th>
                    <th scope="col" className={styles.th ?? ''}>
                      {ORDERS_TEXTS.colCompany}
                    </th>
                    <th scope="col" className={styles.th ?? ''}>
                      {ORDERS_TEXTS.colReference}
                    </th>
                    <th scope="col" className={`${styles.th ?? ''} ${styles.thNum ?? ''}`}>
                      {ORDERS_TEXTS.colQuantity}
                    </th>
                    <th
                      scope="col"
                      aria-sort={ariaSortOf('precio')}
                      className={`${styles.th ?? ''} ${styles.thNum ?? ''}`}
                    >
                      <button type="button" className={styles.sortBtn ?? ''} onClick={() => toggleSort('precio')}>
                        {ORDERS_TEXTS.colPrice}
                        {sortIndicator('precio')}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={ariaSortOf('importe')}
                      className={`${styles.th ?? ''} ${styles.thNum ?? ''}`}
                    >
                      <button type="button" className={styles.sortBtn ?? ''} onClick={() => toggleSort('importe')}>
                        {ORDERS_TEXTS.colAmount}
                        {sortIndicator('importe')}
                      </button>
                    </th>
                    <th scope="col" className={styles.th ?? ''}>
                      {ORDERS_TEXTS.colStatus}
                    </th>
                    <th scope="col" aria-sort={ariaSortOf('fecha')} className={styles.th ?? ''}>
                      <button type="button" className={styles.sortBtn ?? ''} onClick={() => toggleSort('fecha')}>
                        {ORDERS_TEXTS.colDate}
                        {sortIndicator('fecha')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((order) => {
                    const numberLabel = order.customerOrderNumber ?? ORDERS_TEXTS.noNumber;
                    const unitPrice = formatOrderMoney(order.terms?.unitPrice ?? null, order.terms?.currency ?? null);
                    const amount = formatOrderMoney(order.amount, order.terms?.currency ?? null);
                    const tone = ORDER_STATUS_TONE[order.status];
                    const statusClass = `${styles.badge ?? ''} ${styles[tone] ?? ''}`;
                    const flagged = flaggedIds.has(order.id);
                    const isNew = newIds.has(order.id);
                    return (
                      <tr
                        key={order.id}
                        data-testid="order-row"
                        data-order-id={order.id}
                        data-new={isNew ? 'true' : 'false'}
                        data-flagged={flagged ? 'true' : 'false'}
                        tabIndex={0}
                        className={`${styles.row ?? ''} ${isNew ? styles.rowNew ?? '' : ''}`}
                        onClick={() => onOpen(order.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            onOpen(order.id);
                          }
                        }}
                      >
                        <td className={styles.td ?? ''}>
                          <div className={styles.emp ?? ''}>
                            <span className={styles.numbers ?? ''}>
                              {numberLabel}
                              {order.attachmentCount > 0 ? (
                                <span
                                  className={styles.att ?? ''}
                                  data-testid="order-attachments"
                                  title={ORDERS_TEXTS.attachmentsTitle}
                                >
                                  <IconClip />
                                  {order.attachmentCount}
                                </span>
                              ) : null}
                              {flagged ? (
                                <span
                                  className={styles.flag ?? ''}
                                  data-testid="order-flag"
                                  title={ORDERS_TEXTS.flaggedTitle}
                                >
                                  <IconFlag />
                                </span>
                              ) : null}
                            </span>
                            {order.shipmentNumber !== null ? (
                              <span className={styles.muted ?? ''}>
                                {`${ORDERS_TEXTS.shipmentPrefix} ${order.shipmentNumber}`}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className={styles.td ?? ''}>
                          <div className={styles.emp ?? ''}>
                            <span>{order.counterpartyName}</span>
                            {order.circleId !== null ? (
                              order.circleName !== null ? (
                                <span data-testid="order-scope" className={`${styles.scope ?? ''} ${styles.cir ?? ''}`}>
                                  <IconCircles />
                                  {order.circleName}
                                </span>
                              ) : (
                                <span data-testid="order-scope" className={`${styles.scope ?? ''} ${styles.cir ?? ''}`}>
                                  {ORDERS_TEXTS.scopeCircleUnknown}
                                </span>
                              )
                            ) : (
                              <span data-testid="order-scope" className={`${styles.scope ?? ''} ${styles.mkt ?? ''}`}>
                                {ORDERS_TEXTS.scopeMarket}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={styles.td ?? ''}>
                          <span className={styles.refCode ?? ''}>{order.partNumber}</span>{' '}
                          <span className={`${styles.badge ?? ''} ${styles.brand ?? ''}`}>{order.brand}</span>
                        </td>
                        <td className={`${styles.td ?? ''} ${styles.tdNum ?? ''}`}>
                          {order.quantity !== null ? order.quantity : ORDERS_TEXTS.noNumber}
                          {order.role === 'PROVEEDOR' && overStock.has(order.id) ? (
                            <span
                              data-testid="order-over-stock"
                              className={`${styles.badge ?? ''} ${styles.warn ?? ''} ${styles.overStockBadge ?? ''}`}
                              title={ORDERS_TEXTS.overStockTitle(overStock.get(order.id)!.ordered, overStock.get(order.id)!.stock)}
                            >
                              {ORDERS_TEXTS.overStockBadge}
                            </span>
                          ) : null}
                        </td>
                        <td className={`${styles.td ?? ''} ${styles.tdNum ?? ''}`}>
                          <span
                            title={
                              unitPrice === ORDERS_TEXTS.unknownValue ? ORDERS_TEXTS.unknownValueTitle : undefined
                            }
                          >
                            {unitPrice}
                          </span>
                        </td>
                        <td className={`${styles.td ?? ''} ${styles.tdNum ?? ''}`}>
                          <span title={amount === ORDERS_TEXTS.unknownValue ? ORDERS_TEXTS.unknownValueTitle : undefined}>
                            {amount}
                          </span>
                        </td>
                        <td className={styles.td ?? ''}>
                          <span data-testid="order-status" className={statusClass}>
                            {ORDER_STATUS_LABEL[order.status]}
                          </span>
                        </td>
                        <td className={`${styles.td ?? ''} ${styles.mono ?? ''}`}>{formatOrderDate(order.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className={styles.legend ?? ''}>
            <p className={styles.legendItem ?? ''}>
              <span className={styles.flag ?? ''}>
                <IconFlag />
              </span>
              {ORDERS_TEXTS.legendFlagged}
            </p>
            <p className={styles.legendItem ?? ''}>{ORDERS_TEXTS.legendNew}</p>
          </div>
        </>
      )}
    </section>
  );
}
