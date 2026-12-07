import { Fragment, useState } from 'react';
import { ORG_KIND_OPTIONS, OPERATOR_CIRCLES_TEXTS as T } from '../../lib/operator-circles';
import type { OrgCirclesView, OrgKind, RequestCircleView } from '../../lib/operator-circles';
import styles from './OperatorCircles.module.css';

/**
 * Las tres secciones que el montaje inserta en ADMIN-01 (detalle de una
 * solicitud) y ADMIN-02 (detalle de una organización): tipo de empresa y
 * círculo, permiso de mercado y cobro de los círculos. Solo pintan lo que
 * llega por props y avisan hacia arriba; la lectura y la escritura están en
 * `lib/operator-circles.ts`.
 *
 * La fecha de hoy llega por prop (`today`) cuando el montaje la pasa: así el
 * valor inicial del formulario de pago es el mismo que el `max` del campo y que
 * el que esperan los tests, sin depender del reloj del componente.
 */

function todayIso(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// -----------------------------------------------------------------------------
// ADMIN-01 · Tipo de empresa y círculo de una solicitud
// -----------------------------------------------------------------------------

export interface RequestCircleSectionProps {
  view: RequestCircleView | null;
  busy: boolean;
  onChangeKind: (kind: OrgKind) => void;
}

export function RequestCircleSection({ view, busy, onChangeKind }: RequestCircleSectionProps) {
  if (view === null) return null;
  const kindOption = ORG_KIND_OPTIONS.find((o) => o.value === view.kind);
  return (
    <section className={styles.section} data-testid="request-circle" aria-label={T.requestSectionTitle}>
      <h3 className={styles.sectionTitle}>{T.requestSectionTitle}</h3>
      <p className={styles.invitation} data-testid="request-circle-invitation">
        {view.invitation}
      </p>
      {view.kindEditable ? (
        <select
          className={styles.select}
          data-testid="request-kind-select"
          aria-label={T.requestKindLabel}
          value={view.kind}
          disabled={busy}
          onChange={(e) => onChangeKind(e.target.value as OrgKind)}
        >
          {ORG_KIND_OPTIONS.map((o) => (
            <option value={o.value} key={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <>
          <p className={styles.kindValue} data-testid="request-kind">
            {kindOption?.label}
          </p>
          <p className={styles.hint}>{T.requestKindLocked}</p>
        </>
      )}
      <p className={styles.marketNote} data-testid="request-market-note">
        {view.marketNote}
      </p>
    </section>
  );
}

// -----------------------------------------------------------------------------
// ADMIN-02 · Permiso de mercado de una organización
// -----------------------------------------------------------------------------

export interface MarketAccessSectionProps {
  view: OrgCirclesView;
  busy: boolean;
  error: string | null;
  done: string | null;
  onSetAccess: (access: boolean, note: string) => void;
}

export function MarketAccessSection({ view, busy, error, done, onSetAccess }: MarketAccessSectionProps) {
  const [nota, setNota] = useState('');

  return (
    <section className={styles.section} data-testid="market-access">
      <h3 className={styles.sectionTitle}>{T.marketTitle}</h3>
      <p className={styles.kindLine}>
        <span className={styles.kindLabel}>{view.kindLabel}</span>
        <span className={styles.badge} data-testid="market-state" data-access={view.marketAccess ? 'true' : 'false'}>
          {view.marketLabel}
        </span>
      </p>
      <input
        type="text"
        className={styles.input}
        data-testid="market-note"
        aria-label={T.marketNoteLabel}
        placeholder={T.marketNotePlaceholder}
        value={nota}
        onChange={(e) => setNota(e.target.value)}
      />
      <button
        type="button"
        className={styles.primary}
        data-testid="market-toggle"
        disabled={busy}
        onClick={() => {
          onSetAccess(!view.marketAccess, nota);
          setNota('');
        }}
      >
        {view.marketAccess ? T.marketRevoke : T.marketGrant}
      </button>
      <h4 className={styles.historyTitle}>{T.marketHistoryTitle}</h4>
      {view.marketEvents.length === 0 ? (
        <p className={styles.historyEmpty} data-testid="market-history-empty">
          {T.marketHistoryEmpty}
        </p>
      ) : (
        <ul className={styles.historyList} aria-label={T.marketHistoryTitle}>
          {view.marketEvents.map((e) => (
            <li className={styles.historyItem} data-testid="market-event" key={e.id}>
              {e.text}
            </li>
          ))}
        </ul>
      )}
      {error !== null ? (
        <p role="alert" className={styles.error} data-testid="market-error">
          {error}
        </p>
      ) : null}
      {done !== null ? (
        <p role="status" className={styles.done} data-testid="market-done">
          {done}
        </p>
      ) : null}
    </section>
  );
}

// -----------------------------------------------------------------------------
// ADMIN-02 · Círculos de la empresa y sus pagos
// -----------------------------------------------------------------------------

export interface CircleBillingSectionProps {
  view: OrgCirclesView;
  busy: boolean;
  error: string | null;
  done: string | null;
  /** La fecha de hoy, ya en `YYYY-MM-DD`. El montaje la pasa; si falta, se usa la del reloj. */
  today?: string;
  onConfirm: (circleId: string, date: string, note: string) => void;
}

export function CircleBillingSection({ view, busy, error, done, today, onConfirm }: CircleBillingSectionProps) {
  const [openCircleId, setOpenCircleId] = useState<string | null>(null);
  const [fecha, setFecha] = useState('');
  const [nota, setNota] = useState('');
  const hoy = today ?? todayIso();

  return (
    <section className={styles.section} data-testid="circle-billing">
      <h3 className={styles.sectionTitle}>{T.circlesTitle}</h3>
      {view.circles.length === 0 ? (
        <p className={styles.historyEmpty} data-testid="circle-billing-empty">
          {T.circlesEmpty}
        </p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{T.colCircle}</th>
                <th>{T.colState}</th>
                <th>{T.colPaidUntil}</th>
                <th className={styles.visuallyHidden}>{T.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {view.circles.map((c) => (
                <Fragment key={c.circleId}>
                  <tr data-testid="circle-billing-row" data-circle-id={c.circleId}>
                    <td>{c.circleName}</td>
                    <td>
                      <span className={styles.stateBadge} data-testid="circle-state" data-tone={c.tone}>
                        {c.stateLabel}
                      </span>
                    </td>
                    <td className={styles.mono}>{c.paidUntil}</td>
                    <td>
                      {c.canConfirm ? (
                        <button
                          type="button"
                          className={styles.primarySmall}
                          data-testid="circle-confirm"
                          aria-label={T.confirmPaymentLabel(c.circleName)}
                          disabled={busy}
                          onClick={() => {
                            setOpenCircleId(c.circleId);
                            setFecha(hoy);
                            setNota('');
                          }}
                        >
                          {T.confirmPayment}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {openCircleId === c.circleId ? (
                    <tr className={styles.formRow} data-testid="circle-payment-form" data-circle-id={c.circleId}>
                      <td colSpan={4}>
                        <div className={styles.form}>
                          <input
                            type="date"
                            className={styles.input}
                            aria-label={T.paymentDateLabel}
                            max={hoy}
                            value={fecha}
                            onChange={(e) => setFecha(e.target.value)}
                          />
                          <input
                            type="text"
                            className={styles.input}
                            aria-label={T.paymentNoteLabel}
                            value={nota}
                            onChange={(e) => setNota(e.target.value)}
                          />
                          <button
                            type="button"
                            className={styles.primarySmall}
                            data-testid="circle-payment-submit"
                            disabled={busy}
                            onClick={() => {
                              onConfirm(c.circleId, fecha, nota);
                              setOpenCircleId(null);
                            }}
                          >
                            {T.paymentSubmit}
                          </button>
                          <button
                            type="button"
                            className={styles.plainSmall}
                            data-testid="circle-payment-cancel"
                            onClick={() => setOpenCircleId(null)}
                          >
                            {T.paymentCancel}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error !== null ? (
        <p role="alert" className={styles.error} data-testid="circle-billing-error">
          {error}
        </p>
      ) : null}
      {done !== null ? (
        <p role="status" className={styles.done} data-testid="circle-billing-done">
          {done}
        </p>
      ) : null}
    </section>
  );
}
