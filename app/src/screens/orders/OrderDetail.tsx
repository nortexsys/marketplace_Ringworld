/**
 * PED-02 · Ficha del pedido (`add-purchase-orders` §4; design §5; spec `purchase-orders`).
 *
 * Componente presentacional: recibe el pedido, sus eventos, sus adjuntos y la comprobación que el
 * navegador del proveedor ya hizo (I-K8, T-13). No lee ni escribe en red ni en la base: cada acción
 * sale por su callback. Quién puede hacer qué en cada estado lo dicen `orderActions` y
 * `attachmentKindsFor`; aquí no se recalcula.
 *
 * Ningún literal visible se escribe aquí (F-048): todo sale de `ORDER_DETAIL_TEXTS`, de
 * `ORDER_STATUS_LABEL` / `ATTACHMENT_KIND_LABEL`, de `eventLabel` o de los formateadores, y se
 * pinta tal cual.
 */

import { useEffect, useId, useRef, useState } from 'react';
import {
  ATTACHMENT_KIND_LABEL,
  ORDER_STATUS_LABEL,
  attachmentKindsFor,
  eventLabel,
  orderActions,
  type AttachmentKind,
  type Order,
  type OrderAttachment,
  type OrderEvent,
  type OrderOverStock,
} from '../../lib/orders';
import { ATTACHMENT_TYPES } from '../../lib/order-crypto';
import {
  ORDERS_TEXTS,
  ORDER_DETAIL_TEXTS,
  ORDER_STATUS_TONE,
  formatOrderCreated,
  formatOrderDateTime,
  formatOrderMoney,
} from '../../lib/orders-texts';
import styles from './OrderDetail.module.css';

/**
 * Lo que la ficha sabe de la comprobación del proveedor sobre un pedido directo. Llega hecha de
 * `checkDirectOrderForSupplier`: la ficha no comprueba nada, solo cuenta lo que le dan.
 */
export type OrderCheckView =
  | { state: 'none' }
  | { state: 'unavailable' }
  /** Hay una clave de este pedido para mí y no abre su contenido. */
  | { state: 'unreadable' }
  | { state: 'done'; result: { matches: boolean; freshness: 'ok' | 'anterior' | 'sin-registro' } };

export interface OrderDetailProps {
  order: Order;
  /** Los eventos del pedido, del más antiguo al más reciente (la ficha los pinta al revés). */
  events: OrderEvent[];
  attachments: OrderAttachment[];
  check: OrderCheckView;
  /** El nombre de mi empresa, para atribuir los adjuntos que he subido yo. */
  ownOrgName: string;
  /** Una acción está en vuelo: los controles que escriben se deshabilitan (`busy: boolean`). */
  busy?: boolean;
  /** Error de la última acción, ya en texto (`error: string | null`). */
  error?: string | null;
  onBack: () => void;
  onSaveNumber: (field: 'customer_order_number' | 'shipment_number', value: string) => void;
  onDeliver: () => void;
  onCancel: () => void;
  onReturn: (returnNumber: string, file: File) => void;
  onAttach: (kind: AttachmentKind, file: File) => void;
  onDownload: (attachment: OrderAttachment) => void;
  /** Anula un adjunto propio (0105; C5 del PO, 13-dic). Sin él, la ficha no ofrece «Anular». */
  onVoid?: (attachment: OrderAttachment) => void;
  /**
   * Este pedido, en curso, supera el stock que publico (`supplier-over-stock`, 0107). Solo llega al proveedor.
   * Añadido a mano por Claude Code (Opus 5.5), PO 15-dic-2026.
   */
  overStock?: OrderOverStock | null;
}

/** Une clases de un módulo CSS, que son `string | undefined` (F-143). */
function cn(...names: (string | undefined)[]): string {
  return names
    .map((n) => n ?? '')
    .filter((n) => n !== '')
    .join(' ');
}

/**
 * El `accept` de los selectores de fichero sale de `ATTACHMENT_TYPES` (`lib/order-crypto`), que es
 * la única lista de formatos admitidos: si mañana cambia allí, cambia aquí. Se acepta tanto una
 * lista de tipos MIME como un mapa tipo→extensión.
 */
function acceptFromTypes(tipos: unknown): string {
  if (Array.isArray(tipos)) {
    return tipos.filter((t): t is string => typeof t === 'string').join(',');
  }
  if (tipos !== null && typeof tipos === 'object') {
    const valores = Object.values(tipos as Record<string, unknown>);
    const mimes = valores.filter((v): v is string => typeof v === 'string' && v.includes('/'));
    if (mimes.length > 0) return mimes.join(',');
    return Object.keys(tipos as Record<string, unknown>).join(',');
  }
  return '';
}

const ATTACH_ACCEPT = acceptFromTypes(ATTACHMENT_TYPES);

/** Los eventos, del más reciente al más antiguo: lo manda la fecha, no el orden de la lista. */
function newestFirst(events: OrderEvent[]): OrderEvent[] {
  const cuando = (e: OrderEvent): number => new Date(e.occurredAt).getTime();
  return [...events].sort((a, b) => {
    const ta = cuando(a);
    const tb = cuando(b);
    const na = Number.isNaN(ta);
    const nb = Number.isNaN(tb);
    if (na && nb) return 0;
    if (na) return 1;
    if (nb) return -1;
    return tb - ta;
  });
}

export function OrderDetail(props: OrderDetailProps) {
  const { order, attachments, check, ownOrgName, busy, error } = props;
  const events = props.events ?? [];
  const acts = orderActions(order);
  const kinds = attachmentKindsFor(order.role);

  const baseId = useId();
  const customerInputId = `${baseId}-customer-number`;
  const shipmentInputId = `${baseId}-shipment-number`;
  const returnNumberInputId = `${baseId}-return-number`;
  const returnFileInputId = `${baseId}-return-file`;
  const cancelTitleId = `${baseId}-cancel-title`;
  const returnTitleId = `${baseId}-return-title`;
  const attachTitleId = `${baseId}-attach-title`;
  const voidTitleId = `${baseId}-void-title`;

  // Borradores de los números propios: solo viven mientras se teclea.
  const [customerDraft, setCustomerDraft] = useState(order.customerOrderNumber ?? '');
  const [shipmentDraft, setShipmentDraft] = useState(order.shipmentNumber ?? '');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnNumber, setReturnNumber] = useState('');
  const [returnFile, setReturnFile] = useState<File | null>(null);
  // C5 del PO (13-dic): un adjunto no se borra (order-attachments), así que se confirma antes de subirlo.
  const [pendingAttach, setPendingAttach] = useState<{ kind: AttachmentKind; file: File } | null>(null);
  const [pendingVoid, setPendingVoid] = useState<OrderAttachment | null>(null);

  const attachInputRef = useRef<HTMLInputElement>(null);
  const returnFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!cancelOpen && !returnOpen && !pendingAttach && !pendingVoid) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCancelOpen(false);
        setReturnOpen(false);
        setPendingAttach(null);
        setPendingVoid(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [cancelOpen, returnOpen, pendingAttach, pendingVoid]);

  const iAmCustomer = order.role === 'CLIENTE';
  const enCurso = order.status === 'EN_CURSO';
  const terms = order.terms;
  const created = formatOrderCreated(order.createdAt);

  const scopeLabel =
    order.circleName ?? (order.circleId ? ORDERS_TEXTS.scopeCircleUnknown : ORDERS_TEXTS.scopeMarket);
  const scopeIsCircle = order.circleName !== null || order.circleId !== null;

  const customerCurrent = order.customerOrderNumber ?? '';
  const customerTrimmed = customerDraft.trim();
  const customerSaveDisabled = customerTrimmed === '' || customerTrimmed === customerCurrent || !!busy;
  const customerEditable = iAmCustomer && enCurso;

  const shipmentCurrent = order.shipmentNumber ?? '';
  const shipmentTrimmed = shipmentDraft.trim();
  const shipmentSaveDisabled = shipmentTrimmed === '' || shipmentTrimmed === shipmentCurrent || !!busy;
  const shipmentEditable = !iAmCustomer && enCurso;

  // Qué adjunto me toca subir a mí, si el estado lo permite. Quién decide los tipos es la capa de datos.
  const attachKind: AttachmentKind | null = !enCurso
    ? null
    : iAmCustomer
      ? kinds.includes('ORDEN_COMPRA')
        ? 'ORDEN_COMPRA'
        : null
      : kinds.includes('ALBARAN_FACTURA')
        ? 'ALBARAN_FACTURA'
        : null;

  const noActions = !acts.canDeliver && !acts.deliverBlockedReason && !acts.canCancel && !acts.canReturn;

  const returnReady = returnNumber.trim() !== '' && returnFile !== null;

  return (
    <section data-testid="order-detail" className={styles.section ?? ''}>
      <div className={styles.breadcrumb ?? ''}>
        <button
          type="button"
          data-testid="order-back"
          className={styles.back ?? ''}
          onClick={() => props.onBack()}
        >
          {ORDER_DETAIL_TEXTS.back}
        </button>
        <span aria-hidden="true">/</span>
        <span>
          {iAmCustomer ? ORDER_DETAIL_TEXTS.breadcrumbCustomer : ORDER_DETAIL_TEXTS.breadcrumbSupplier}
        </span>
      </div>

      <div className={styles.hdr ?? ''}>
        <h1 className={styles.title ?? ''}>{ORDER_DETAIL_TEXTS.title(order.customerOrderNumber)}</h1>
        <span data-testid="order-status" className={cn(styles.badge, styles[ORDER_STATUS_TONE[order.status]])}>
          {ORDER_STATUS_LABEL[order.status]}
        </span>
        <span className={cn(styles.scope, styles[scopeIsCircle ? 'cir' : 'mkt'])}>
          {scopeIsCircle ? (
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
            </svg>
          ) : null}
          {scopeLabel}
        </span>
        <span className={cn(styles.badge, styles.neu)}>
          {order.origin === 'DIRECTO' ? ORDER_DETAIL_TEXTS.originDirect : ORDER_DETAIL_TEXTS.originOffer}
        </span>
      </div>

      <p className={styles.sub ?? ''}>
        {iAmCustomer
          ? ORDER_DETAIL_TEXTS.supplier(order.counterpartyName)
          : ORDER_DETAIL_TEXTS.customer(order.counterpartyName)}{' '}
        {ORDER_DETAIL_TEXTS.createdAt(created.fecha, created.hora)}
      </p>

      {props.overStock && order.role === 'PROVEEDOR' && order.status === 'EN_CURSO' ? (
        <p role="note" data-testid="order-over-stock-notice" className={cn(styles.notice, styles.wrn)}>
          <svg
            className={styles.noticeIcon ?? ''}
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M12 3.5 21 19.5H3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M12 10v4M12 17v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span>
            <strong>{ORDER_DETAIL_TEXTS.overStock}</strong>{' '}
            {ORDER_DETAIL_TEXTS.overStockBody(props.overStock.ordered, props.overStock.stock)}
          </span>
        </p>
      ) : null}

      {check.state !== 'none' ? (
        <div>
          {check.state === 'unavailable' ? (
            <p role="note" data-testid="order-check-unavailable" className={styles.notice ?? ''}>
              <svg
                className={styles.noticeIcon ?? ''}
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                <path d="M12 11v5M12 7.6v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <span>{ORDER_DETAIL_TEXTS.checkUnavailable}</span>
            </p>
          ) : null}

          {check.state === 'unreadable' ? (
            <p role="alert" data-testid="order-unreadable" className={cn(styles.notice, styles.dng)}>
              <svg
                className={styles.noticeIcon ?? ''}
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
              >
                <path d="M12 3.5 21 19.5H3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M12 10v4M12 17v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <span>
                <strong>{ORDER_DETAIL_TEXTS.unreadable}</strong> {ORDER_DETAIL_TEXTS.unreadableBody}
              </span>
            </p>
          ) : null}

          {check.state === 'done' ? (
            <>
              {!check.result.matches ? (
                <p role="alert" data-testid="order-flag-mismatch" className={cn(styles.notice, styles.dng)}>
                  <svg
                    className={styles.noticeIcon ?? ''}
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <path d="M12 3.5 21 19.5H3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                    <path d="M12 10v4M12 17v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                  <span>
                    <strong>{ORDER_DETAIL_TEXTS.flagMismatch}</strong>{' '}
                    {ORDER_DETAIL_TEXTS.flagMismatchBody(order.circleName ?? ORDERS_TEXTS.scopeCircleUnknown)}
                  </span>
                </p>
              ) : null}

              {check.result.freshness === 'anterior' ? (
                <p role="alert" data-testid="order-flag-stale" className={cn(styles.notice, styles.dng)}>
                  <svg
                    className={styles.noticeIcon ?? ''}
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <path d="M12 3.5 21 19.5H3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                    <path d="M12 10v4M12 17v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                  <span>
                    <strong>{ORDER_DETAIL_TEXTS.flagStale}</strong> {ORDER_DETAIL_TEXTS.flagStaleBody}
                  </span>
                </p>
              ) : null}

              {check.result.freshness === 'sin-registro' ? (
                <p role="note" data-testid="order-freshness-unknown" className={styles.notice ?? ''}>
                  <svg
                    className={styles.noticeIcon ?? ''}
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                    <path d="M12 11v5M12 7.6v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                  <span>{ORDER_DETAIL_TEXTS.freshnessUnknown}</span>
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      <div className={styles['ped-grid'] ?? ''}>
        <div className={styles.col ?? ''}>
          <div className={styles.card ?? ''}>
            <h2 className={styles['card-t'] ?? ''}>{ORDER_DETAIL_TEXTS.sectionOrder}</h2>
            <dl className={styles.kv ?? ''}>
              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.reference}</dt>
              <dd className={styles.v ?? ''}>
                <span className={styles.ref ?? ''}>{order.partNumber}</span>{' '}
                <span className={cn(styles.badge, styles.brand)}>{order.brand}</span>
              </dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.quantity}</dt>
              <dd className={styles.v ?? ''}>
                {order.quantity === null ? ORDER_DETAIL_TEXTS.none : String(order.quantity)}
              </dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.unitPrice}</dt>
              <dd className={cn(styles.v, styles.big)}>
                {formatOrderMoney(terms?.unitPrice ?? null, terms?.currency ?? null)}
                <svg
                  className={styles.lock ?? ''}
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.amount}</dt>
              <dd className={styles.v ?? ''}>{formatOrderMoney(order.amount, terms?.currency ?? null)}</dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.shipping}</dt>
              <dd className={styles.v ?? ''}>
                {formatOrderMoney(terms?.shippingCost ?? null, terms?.shippingCostCurrency ?? null)}
              </dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.leadTime}</dt>
              <dd className={styles.v ?? ''}>
                {terms?.leadTimeDays != null
                  ? ORDER_DETAIL_TEXTS.leadTimeDays(terms.leadTimeDays)
                  : ORDER_DETAIL_TEXTS.none}
              </dd>

              <dt className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.notes}</dt>
              <dd className={styles.v ?? ''}>{terms?.notes ?? ORDER_DETAIL_TEXTS.none}</dd>
            </dl>
          </div>

          <div className={styles.card ?? ''}>
            <h2 className={styles['card-t'] ?? ''}>{ORDER_DETAIL_TEXTS.sectionNumbers}</h2>

            {customerEditable ? (
              <div className={styles.numRow ?? ''} data-testid="order-number-customer">
                <label className={styles.k ?? ''} htmlFor={customerInputId}>
                  {ORDER_DETAIL_TEXTS.customerOrderNumber}
                </label>
                <input
                  id={customerInputId}
                  className={styles.inp ?? ''}
                  type="text"
                  maxLength={64}
                  value={customerDraft}
                  placeholder={ORDER_DETAIL_TEXTS.customerNumberPlaceholder}
                  onChange={(e) => setCustomerDraft(e.target.value)}
                />
                <button
                  type="button"
                  className={styles.btnSec ?? ''}
                  disabled={customerSaveDisabled}
                  onClick={() => props.onSaveNumber('customer_order_number', customerTrimmed)}
                >
                  {ORDER_DETAIL_TEXTS.save}
                </button>
              </div>
            ) : (
              <div className={styles.numRow ?? ''} data-testid="order-number-customer">
                <span className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.customerOrderNumber}</span>
                <span className={styles.mono ?? ''}>
                  {order.customerOrderNumber ?? ORDER_DETAIL_TEXTS.notSet}
                </span>
              </div>
            )}

            {shipmentEditable ? (
              <div className={styles.numRow ?? ''} data-testid="order-number-shipment">
                <label className={styles.k ?? ''} htmlFor={shipmentInputId}>
                  {ORDER_DETAIL_TEXTS.shipmentNumber}
                </label>
                <input
                  id={shipmentInputId}
                  className={styles.inp ?? ''}
                  type="text"
                  maxLength={64}
                  value={shipmentDraft}
                  placeholder={ORDER_DETAIL_TEXTS.shipmentNumberPlaceholder}
                  onChange={(e) => setShipmentDraft(e.target.value)}
                />
                <button
                  type="button"
                  className={styles.btnSec ?? ''}
                  disabled={shipmentSaveDisabled}
                  onClick={() => props.onSaveNumber('shipment_number', shipmentTrimmed)}
                >
                  {ORDER_DETAIL_TEXTS.save}
                </button>
              </div>
            ) : (
              <div className={styles.numRow ?? ''} data-testid="order-number-shipment">
                <span className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.shipmentNumber}</span>
                <span className={styles.mono ?? ''}>
                  {order.shipmentNumber ?? ORDER_DETAIL_TEXTS.notSet}
                </span>
              </div>
            )}

            {order.returnNumber ? (
              <div className={styles.numRow ?? ''}>
                <span className={styles.k ?? ''}>{ORDER_DETAIL_TEXTS.returnNumber}</span>
                <span className={styles.mono ?? ''}>{order.returnNumber}</span>
              </div>
            ) : null}

            <p className={styles.hint ?? ''}>{ORDER_DETAIL_TEXTS.numbersHint}</p>
          </div>

          <div className={styles.card ?? ''}>
            <h2 className={styles['card-t'] ?? ''}>{ORDER_DETAIL_TEXTS.sectionActions}</h2>
            <div className={styles.acts ?? ''}>
              {acts.canDeliver || acts.deliverBlockedReason ? (
                <button
                  type="button"
                  data-testid="order-deliver"
                  className={styles.btnPri ?? ''}
                  disabled={!acts.canDeliver || !!busy}
                  onClick={() => props.onDeliver()}
                >
                  {ORDER_DETAIL_TEXTS.markDelivered}
                </button>
              ) : null}

              {acts.canCancel ? (
                <button
                  type="button"
                  data-testid="order-cancel"
                  className={styles.btnDng ?? ''}
                  onClick={() => setCancelOpen(true)}
                >
                  {ORDER_DETAIL_TEXTS.cancelOrder}
                </button>
              ) : null}

              {acts.canReturn ? (
                <button
                  type="button"
                  data-testid="order-return"
                  className={styles.btnSec ?? ''}
                  onClick={() => setReturnOpen(true)}
                >
                  {ORDER_DETAIL_TEXTS.registerReturn}
                </button>
              ) : null}

              {noActions ? <p className={styles.readOnly ?? ''}>{ORDER_DETAIL_TEXTS.readOnly}</p> : null}
            </div>
            {acts.deliverBlockedReason ? (
              <p className={styles.hint ?? ''}>{ORDER_DETAIL_TEXTS.deliverNeedsShipment}</p>
            ) : null}
          </div>
        </div>

        <div className={styles.col ?? ''}>
          <div className={styles.card ?? ''}>
            <h2 className={styles['card-t'] ?? ''}>{ORDER_DETAIL_TEXTS.sectionAttachments}</h2>

            {attachments.length === 0 ? (
              <p className={styles.muted ?? ''}>{ORDER_DETAIL_TEXTS.noAttachments}</p>
            ) : (
              attachments.map((att) => {
                const nombre = att.meta ? att.meta.name : ORDER_DETAIL_TEXTS.attachmentLocked;
                const subioElCliente = att.kind === 'ORDEN_COMPRA';
                const empresa = subioElCliente === iAmCustomer ? ownOrgName : order.counterpartyName;
                const anulado = att.voidedAt !== null;
                const puedoAnular =
                  !anulado && props.onVoid !== undefined && att.kind !== 'DEVOLUCION' && subioElCliente === iAmCustomer;
                const anulacion = anulado
                  ? events.find((e) => e.event === 'order.attachment_voided' && e.data.value === att.id)
                  : undefined;
                const anuladoPor = anulacion?.actorName
                  ? `${anulacion.actorName}${anulacion.actorOrgName ? ` (${anulacion.actorOrgName})` : ''}`
                  : null;
                return (
                  <div
                    key={att.id}
                    data-testid="order-attachment"
                    data-voided={anulado ? 'true' : undefined}
                    className={cn(styles.attRow, anulado ? styles.attVoided : undefined)}
                  >
                    <svg
                      className={styles.attIcon ?? ''}
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <path
                        d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <path d="M14 3v5h5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                    </svg>
                    <div className={styles.attBody ?? ''}>
                      <div className={styles.attName ?? ''}>{nombre}</div>
                      <div className={styles.attMeta ?? ''}>
                        {ORDER_DETAIL_TEXTS.attachmentLine(
                          ATTACHMENT_KIND_LABEL[att.kind],
                          empresa,
                          formatOrderDateTime(att.createdAt),
                        )}
                      </div>
                      {anulado ? (
                        <div data-testid="order-attachment-voided" className={styles.attVoidedNote ?? ''}>
                          {anuladoPor
                            ? ORDER_DETAIL_TEXTS.voidedBy(anuladoPor, formatOrderDateTime(att.voidedAt ?? ''))
                            : ORDER_DETAIL_TEXTS.voided}
                        </div>
                      ) : null}
                    </div>
                    {puedoAnular ? (
                      <button
                        type="button"
                        data-testid="order-attachment-void"
                        className={styles.btnSec ?? ''}
                        aria-label={ORDER_DETAIL_TEXTS.voidAria(nombre)}
                        onClick={() => setPendingVoid(att)}
                      >
                        {ORDER_DETAIL_TEXTS.voidAction}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={cn(styles.btnSec, styles.iconBtn)}
                      aria-label={ORDER_DETAIL_TEXTS.download(nombre)}
                      disabled={att.meta === null}
                      onClick={() => props.onDownload(att)}
                    >
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M12 4v10m0 0 4-4m-4 4-4-4M4 18h16"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </div>
                );
              })
            )}

            {attachKind ? (
              <div className={styles.attachActions ?? ''}>
                <button
                  type="button"
                  className={styles.btnSec ?? ''}
                  onClick={() => attachInputRef.current?.click()}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M20 11.5 12.3 19a4.6 4.6 0 0 1-6.5-6.5l7.4-7.4a3 3 0 0 1 4.3 4.3l-7.4 7.4a1.5 1.5 0 0 1-2.2-2.2l6.7-6.7"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {attachKind === 'ORDEN_COMPRA'
                    ? ORDER_DETAIL_TEXTS.attachCustomer
                    : ORDER_DETAIL_TEXTS.attachSupplier}
                </button>
                <input
                  ref={attachInputRef}
                  type="file"
                  hidden
                  data-testid="order-attach-input"
                  accept={ATTACH_ACCEPT}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && attachKind) setPendingAttach({ kind: attachKind, file });
                    e.target.value = '';
                  }}
                />
              </div>
            ) : null}

            <p className={styles.hint ?? ''}>{ORDER_DETAIL_TEXTS.attachmentsHint}</p>
          </div>

          <div className={styles.card ?? ''}>
            <h2 className={styles['card-t'] ?? ''}>{ORDER_DETAIL_TEXTS.sectionHistory}</h2>
            {newestFirst(events).map((e) => (
              <div key={e.id} data-testid="order-event" className={styles.ev ?? ''}>
                <span className={styles.t ?? ''}>{formatOrderDateTime(e.occurredAt)}</span>
                <span className={styles.d ?? ''}>{eventLabel(e, order)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" data-testid="order-error" className={styles.errText ?? ''}>
          {error}
        </p>
      ) : null}

      {pendingVoid ? (
        <div className={styles.overlay ?? ''}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={voidTitleId}
            data-testid="order-void-dialog"
            className={styles.modal ?? ''}
          >
            <h2 id={voidTitleId} className={styles.modalTitle ?? ''}>
              {ORDER_DETAIL_TEXTS.voidTitle}
            </h2>
            <p className={styles.modalBody ?? ''}>
              {ORDER_DETAIL_TEXTS.voidBody(pendingVoid.meta ? pendingVoid.meta.name : ORDER_DETAIL_TEXTS.attachmentLocked)}
            </p>
            <div className={styles.modalActions ?? ''}>
              <button type="button" className={styles.btnSec ?? ''} onClick={() => setPendingVoid(null)}>
                {ORDER_DETAIL_TEXTS.dialogBack}
              </button>
              <button
                type="button"
                data-testid="order-void-confirm"
                className={styles.btnDng ?? ''}
                onClick={() => {
                  props.onVoid?.(pendingVoid);
                  setPendingVoid(null);
                }}
              >
                {ORDER_DETAIL_TEXTS.voidAction}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pendingAttach ? (
        <div className={styles.overlay ?? ''}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={attachTitleId}
            data-testid="order-attach-dialog"
            className={styles.modal ?? ''}
          >
            <h2 id={attachTitleId} className={styles.modalTitle ?? ''}>
              {ORDER_DETAIL_TEXTS.attachConfirmTitle}
            </h2>
            <p className={styles.modalBody ?? ''}>{ORDER_DETAIL_TEXTS.attachConfirmBody(pendingAttach.file.name)}</p>
            <div className={styles.modalActions ?? ''}>
              <button type="button" className={styles.btnSec ?? ''} onClick={() => setPendingAttach(null)}>
                {ORDER_DETAIL_TEXTS.dialogBack}
              </button>
              <button
                type="button"
                data-testid="order-attach-confirm"
                className={styles.btnPri ?? ''}
                onClick={() => {
                  props.onAttach(pendingAttach.kind, pendingAttach.file);
                  setPendingAttach(null);
                }}
              >
                {ORDER_DETAIL_TEXTS.attachConfirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {cancelOpen ? (
        <div className={styles.overlay ?? ''}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={cancelTitleId}
            data-testid="order-cancel-dialog"
            className={styles.modal ?? ''}
          >
            <h2 id={cancelTitleId} className={styles.modalTitle ?? ''}>
              {ORDER_DETAIL_TEXTS.cancelTitle}
            </h2>
            <p className={styles.modalBody ?? ''}>{ORDER_DETAIL_TEXTS.cancelBody}</p>
            <div className={styles.modalActions ?? ''}>
              <button type="button" className={styles.btnSec ?? ''} onClick={() => setCancelOpen(false)}>
                {ORDER_DETAIL_TEXTS.dialogBack}
              </button>
              <button
                type="button"
                data-testid="order-cancel-confirm"
                className={styles.btnDng ?? ''}
                onClick={() => {
                  props.onCancel();
                  setCancelOpen(false);
                }}
              >
                {ORDER_DETAIL_TEXTS.cancelOrder}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {returnOpen ? (
        <div className={styles.overlay ?? ''}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={returnTitleId}
            data-testid="order-return-dialog"
            className={styles.modal ?? ''}
          >
            <h2 id={returnTitleId} className={styles.modalTitle ?? ''}>
              {ORDER_DETAIL_TEXTS.returnTitle}
            </h2>
            <p className={styles.modalBody ?? ''}>{ORDER_DETAIL_TEXTS.returnBody}</p>

            <div className={styles.field ?? ''}>
              <label className={styles.lbl ?? ''} htmlFor={returnNumberInputId}>
                {ORDER_DETAIL_TEXTS.returnNumberLabel}
              </label>
              <input
                id={returnNumberInputId}
                className={styles.inp ?? ''}
                type="text"
                maxLength={64}
                value={returnNumber}
                placeholder={ORDER_DETAIL_TEXTS.returnNumberPlaceholder}
                onChange={(e) => setReturnNumber(e.target.value)}
              />
            </div>

            <div className={styles.field ?? ''}>
              <label className={styles.lbl ?? ''} htmlFor={returnFileInputId}>
                {ORDER_DETAIL_TEXTS.returnFileLabel}
              </label>
              <div className={styles.acts ?? ''}>
                <button
                  type="button"
                  className={styles.btnSec ?? ''}
                  onClick={() => returnFileRef.current?.click()}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M20 11.5 12.3 19a4.6 4.6 0 0 1-6.5-6.5l7.4-7.4a3 3 0 0 1 4.3 4.3l-7.4 7.4a1.5 1.5 0 0 1-2.2-2.2l6.7-6.7"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {ORDER_DETAIL_TEXTS.chooseFile}
                </button>
                {returnFile ? <span className={styles.fileName ?? ''}>{returnFile.name}</span> : null}
              </div>
              <input
                id={returnFileInputId}
                ref={returnFileRef}
                type="file"
                hidden
                data-testid="order-return-file"
                accept={ATTACH_ACCEPT}
                onChange={(e) => setReturnFile(e.target.files?.[0] ?? null)}
              />
              <p className={styles.hint ?? ''}>{ORDER_DETAIL_TEXTS.returnFileHint}</p>
            </div>

            <div className={styles.modalActions ?? ''}>
              <button type="button" className={styles.btnSec ?? ''} onClick={() => setReturnOpen(false)}>
                {ORDER_DETAIL_TEXTS.dialogBack}
              </button>
              <button
                type="button"
                data-testid="order-return-confirm"
                className={styles.btnPri ?? ''}
                disabled={!returnReady}
                onClick={() => {
                  if (!returnReady || !returnFile) return;
                  props.onReturn(returnNumber.trim(), returnFile);
                  setReturnOpen(false);
                }}
              >
                {ORDER_DETAIL_TEXTS.registerReturn}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
