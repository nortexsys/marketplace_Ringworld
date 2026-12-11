/**
 * «Precio de socio», el botón «Pedir» y el diálogo del pedido directo (SRCH-01-C; spec
 * `purchase-orders/direct-order` y `direct-order-entry`).
 *
 * Todo es presentacional: los precios llegan ya descifrados por `lib/member-prices.ts` y cada
 * decisión del usuario sale por callback. Aquí no se lee ni se escribe en red: quien crea el
 * pedido es `PartSearch.tsx` con `createDirectOrder`.
 *
 * Contrato público del esqueleto, que no se cambia:
 *
 * - `MemberPriceCell({ cells })` — props `{ cells?: MemberPriceCell[] }`.
 * - `OrderButton({ cells, onOrder })` — props `{ cells?: MemberPriceCell[]; onOrder: () => void }`.
 * - `DirectOrderModal(props)` — props `partNumber: string`, `brand: string`, `orgName: string`,
 *   `cells: MemberPriceCell[]`, `stock: number | null`, `busy: boolean` (opcional para quien no
 *   tenga el dato: `busy?: boolean`), `error: string | null` (`error?: string | null`),
 *   `onCancel: () => void` y `onSubmit: (draft: DirectOrderDraft) => void`.
 */

import { useEffect, useId, useState } from 'react';
import type { MemberPriceCell as MemberPriceCellData } from '../../lib/member-prices';
import { MEMBER_PRICE_TEXTS, formatMemberPrice, orderableCells } from '../../lib/member-prices';
import styles from './DirectOrder.module.css';

/** Icono de círculo, dibujado a mano: hereda el color del texto que lo acompaña. */
function CircleIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="12" r="6" stroke="currentColor" strokeWidth="2" />
      <circle cx="15" cy="12" r="6" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** Candado: el precio se descifra en el navegador. */
function LockIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export interface MemberPriceCellProps {
  /** Las celdas de esa línea, en el orden de los ámbitos. Ya descifradas. */
  cells?: MemberPriceCellData[];
}

/**
 * La celda «Precio de socio» de la lista de ofertas: una línea por círculo compartido con la
 * empresa, con su precio vigente, el aviso de precio pendiente o el «sin precio».
 */
export function MemberPriceCell({ cells }: MemberPriceCellProps) {
  if (!cells || cells.length === 0) {
    return (
      <div className={styles.root ?? ''} data-testid="member-price">
        {MEMBER_PRICE_TEXTS.noCircle}
      </div>
    );
  }

  return (
    <div className={styles.root ?? ''} data-testid="member-price">
      {cells.map((cell) => (
        <div
          key={cell.circleId}
          className={styles.line ?? ''}
          data-testid="member-price-circle"
          data-circle-id={cell.circleId}
          data-state={cell.state}
        >
          <span className={styles.circle ?? ''}>
            <span className={styles.icon ?? ''}>
              <CircleIcon />
            </span>
            {cell.circleName}
          </span>
          {cell.state === 'price' && cell.price !== null ? (
            <span className={styles.price ?? ''}>
              {formatMemberPrice(cell.price)}
              <span className={styles.lock ?? ''}>
                <LockIcon />
              </span>
            </span>
          ) : null}
          {cell.state === 'stale' ? (
            <span className={styles.stale ?? ''}>{MEMBER_PRICE_TEXTS.stale}</span>
          ) : null}
          {cell.state === 'none' ? (
            <span className={styles.none ?? ''}>{MEMBER_PRICE_TEXTS.none}</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export interface OrderButtonProps {
  /** Las celdas de esa línea: el botón existe solo si alguna tiene precio vigente. */
  cells?: MemberPriceCellData[];
  /** Abre el diálogo de pedido: la pantalla elige qué hacer con la línea y los círculos. */
  onOrder: () => void;
}

/** «Pedir» solo donde hay una fila de precio vigente; en cualquier otro caso no hay botón. */
export function OrderButton({ cells, onOrder }: OrderButtonProps) {
  if (orderableCells(cells).length === 0) return null;

  return (
    <button type="button" className={styles.orderBtn ?? ''} data-testid="order-button" onClick={() => onOrder()}>
      {MEMBER_PRICE_TEXTS.order}
    </button>
  );
}

/** Lo que el diálogo entrega al confirmar: la base valida la copia de la fila y crea el pedido. */
export interface DirectOrderDraft {
  circleId: string;
  quantity: number;
  customerOrderNumber: string | null;
  notes: string | null;
}

export interface DirectOrderModalProps {
  partNumber: string;
  brand: string;
  orgName: string;
  /** Las celdas de la línea con precio vigente: una opción de círculo por cada una. */
  cells: MemberPriceCellData[];
  /** Stock declarado por la proveedora; `null` si no lo declaró. */
  stock: number | null;
  /** Mientras se envía: el botón muestra «Enviando…» y queda deshabilitado. */
  busy?: boolean;
  /** Error de la creación del pedido, ya en texto para el usuario. */
  error?: string | null;
  onCancel: () => void;
  onSubmit: (draft: DirectOrderDraft) => void;
}

/**
 * Diálogo «Pedir»: se elige el círculo (el primero de inicio), la cantidad, el Nº de pedido y la
 * nota. Pedir por encima del stock avisa sin bloquear. Escapar cancela.
 */
export function DirectOrderModal({
  partNumber,
  brand,
  orgName,
  cells,
  stock,
  busy = false,
  error = null,
  onCancel,
  onSubmit,
}: DirectOrderModalProps) {
  const titleId = useId();
  const radioGroupName = useId();
  const quantityId = useId();
  const orderNumberId = useId();
  const notesId = useId();

  const [circleId, setCircleId] = useState(cells[0]?.circleId ?? '');
  const [quantity, setQuantity] = useState('');
  const [customerOrderNumber, setCustomerOrderNumber] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const parsedQuantity = Number(quantity);
  const isInteger = quantity.trim() !== '' && Number.isInteger(parsedQuantity);
  const canSubmit = !busy && isInteger && parsedQuantity > 0;
  const overStockWarning =
    isInteger && stock !== null && parsedQuantity > stock ? MEMBER_PRICE_TEXTS.overStock(stock) : null;

  const handleSubmit = () => {
    if (!canSubmit) return;
    const number = customerOrderNumber.trim();
    const note = notes.trim();
    onSubmit({
      circleId,
      quantity: parsedQuantity,
      customerOrderNumber: number === '' ? null : number,
      notes: note === '' ? null : note,
    });
  };

  return (
    <div className={styles.overlay ?? ''}>
      <div
        className={styles.modal ?? ''}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="direct-order-dialog"
      >
        <h2 className={styles.title ?? ''} id={titleId}>
          {MEMBER_PRICE_TEXTS.orderTitle(partNumber, brand, orgName)}
        </h2>
        <p className={styles.body ?? ''}>{MEMBER_PRICE_TEXTS.orderBody}</p>

        <fieldset className={styles.group ?? ''}>
          <legend className={styles.label ?? ''}>{MEMBER_PRICE_TEXTS.circleLabel}</legend>
          {cells.map((cell) => (
            <label
              key={cell.circleId}
              className={styles.radioOpt ?? ''}
              data-testid="direct-order-circle"
              data-checked={cell.circleId === circleId}
            >
              <input
                type="radio"
                name={radioGroupName}
                value={cell.circleId}
                checked={cell.circleId === circleId}
                onChange={() => setCircleId(cell.circleId)}
              />
              <span className={styles.optionName ?? ''}>
                <span className={styles.icon ?? ''}>
                  <CircleIcon />
                </span>
                {cell.circleName}
              </span>
              {cell.price !== null ? (
                <span className={styles.radioPrice ?? ''}>{formatMemberPrice(cell.price)}</span>
              ) : null}
            </label>
          ))}
        </fieldset>

        <div className={styles.field ?? ''}>
          <label className={styles.label ?? ''} htmlFor={quantityId}>
            {MEMBER_PRICE_TEXTS.quantityLabel}
          </label>
          <input
            id={quantityId}
            className={styles.input ?? ''}
            type="number"
            min={1}
            step={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            data-testid="direct-order-quantity"
          />
          {overStockWarning !== null ? (
            <p className={styles.stockWarning ?? ''} data-testid="direct-order-over-stock">
              {overStockWarning}
            </p>
          ) : null}
        </div>

        <div className={styles.field ?? ''}>
          <label className={styles.label ?? ''} htmlFor={orderNumberId}>
            {MEMBER_PRICE_TEXTS.orderNumberLabel}{' '}
            <span className={styles.optional ?? ''}>{MEMBER_PRICE_TEXTS.optional}</span>
          </label>
          <input
            id={orderNumberId}
            className={styles.input ?? ''}
            type="text"
            maxLength={64}
            placeholder="PO-2026-0412"
            value={customerOrderNumber}
            onChange={(event) => setCustomerOrderNumber(event.target.value)}
            data-testid="direct-order-number"
          />
        </div>

        <div className={styles.field ?? ''}>
          <label className={styles.label ?? ''} htmlFor={notesId}>
            {MEMBER_PRICE_TEXTS.notesLabel}{' '}
            <span className={styles.optional ?? ''}>{MEMBER_PRICE_TEXTS.optional}</span>
          </label>
          <input
            id={notesId}
            className={styles.input ?? ''}
            type="text"
            maxLength={500}
            placeholder="Entrega en almacén de Valencia"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            data-testid="direct-order-notes"
          />
        </div>

        <p className={styles.hint ?? ''}>{MEMBER_PRICE_TEXTS.encryptedHint}</p>

        {error !== null ? (
          <p className={styles.error ?? ''} role="alert" data-testid="direct-order-error">
            {error}
          </p>
        ) : null}

        <div className={styles.actions ?? ''}>
          <button type="button" className={styles.btnSec ?? ''} onClick={() => onCancel()}>
            {MEMBER_PRICE_TEXTS.cancel}
          </button>
          <button
            type="button"
            className={styles.btnPri ?? ''}
            data-testid="direct-order-submit"
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            {busy ? MEMBER_PRICE_TEXTS.sending : MEMBER_PRICE_TEXTS.submit}
          </button>
        </div>
      </div>
    </div>
  );
}
