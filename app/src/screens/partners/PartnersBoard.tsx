import { useId } from 'react';
import {
  PARTNERS_TEXTS,
  invitableCircles,
  shortDate,
  type CircleCard,
  type CircleStatus,
  type KeyDelivery,
  type MemberStatus,
  type OpenVote,
  type PartnerRow,
  type PartnersView,
} from '../../lib/partners';
import styles from './PartnersBoard.module.css';

export interface PartnersBoardProps {
  view: PartnersView;
  myOrgName: string;
  busy: boolean;
  onCreate: () => void;
  onInvite: () => void;
  onAcceptFormation: (circleId: string) => void;
  onDeclineFormation: (circleId: string) => void;
  onDeliverKey: (delivery: KeyDelivery) => void;
  onVote: (vote: OpenVote, yes: boolean) => void;
  onPropose: (circle: CircleCard) => void;
  onLeave: (circle: CircleCard) => void;
  onExpel: (circle: CircleCard, member: PartnerRow) => void;
}

/**
 * El tono de cada estado del círculo. `Record<CircleStatus, string | undefined>` porque los CSS Modules
 * tipados con `noUncheckedIndexedAccess` devuelven `string | undefined` (F-143); el `?? ''` va en el
 * único sitio donde se consume.
 */
const CIRCLE_STATUS_CLASS: Record<CircleStatus, string | undefined> = {
  FORMANDOSE: styles.badgeInfo,
  ACTIVO: styles.badgeOk,
  SUSPENDIDO: styles.badgeWarn,
  DISUELTO: styles.badgeNeu,
};

const MEMBER_STATUS_CLASS: Record<MemberStatus, string | undefined> = {
  PROPUESTA: styles.badgeInfo,
  ACTIVA: styles.badgeOk,
  SALIDA: styles.badgeNeu,
};

/** La línea meta de la cabecera de un círculo, según su estado. */
function circleMeta(c: CircleCard): string {
  if (c.status === 'FORMANDOSE') return PARTNERS_TEXTS.circleForming(c.proposedByOrgName, shortDate(c.expiresAt));
  if (c.status === 'DISUELTO') return PARTNERS_TEXTS.circleDissolved(shortDate(c.date));
  return PARTNERS_TEXTS.circleSince(shortDate(c.date), c.activeCount);
}

/** Un check en línea: el HTML aprobado usa la fuente de iconos y aquí no existe. */
function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/**
 * SOC-01 · Socios, cuerpo de la pantalla (sin los diálogos).
 *
 * Presentacional: recibe `PartnersView` ya calculada y avisa por callback. No lee ni escribe en red, no
 * guarda estado y no decide nada. Los literales visibles salen siempre de `PARTNERS_TEXTS` (F-048) y las
 * fechas pasan siempre por `shortDate`. El sentido de un voto abierto NUNCA se pinta (F-293).
 */
export function PartnersBoard({
  view,
  myOrgName,
  busy,
  onCreate,
  onInvite,
  onAcceptFormation,
  onDeclineFormation,
  onDeliverKey,
  onVote,
  onPropose,
  onLeave,
  onExpel,
}: PartnersBoardProps) {
  const baseId = useId();
  const pendingTitleId = `${baseId}-pendiente`;
  const votesTitleId = `${baseId}-votaciones`;
  const noticesTitleId = `${baseId}-avisos-circulo`;
  const circlesTitleId = `${baseId}-circulos`;

  const circleNotices = view.circleNotices ?? [];
  const canInvite = invitableCircles(view).length > 0;

  return (
    <div>
      <p className={styles.eyebrow}>{PARTNERS_TEXTS.eyebrow}</p>
      <h1 className={styles.title}>{PARTNERS_TEXTS.title}</h1>
      <p className={styles.intro}>{PARTNERS_TEXTS.intro}</p>

      {view.keyNotices.map((text, index) => (
        <div key={`key-${index}`} role="status" data-testid="partners-key-notice" className={styles.notice}>
          {text}
        </div>
      ))}

      {view.isAdmin && (
        <div className={styles.toolbar}>
          <button type="button" className={styles.btnPrimary} disabled={busy} onClick={onCreate}>
            {PARTNERS_TEXTS.createCircle}
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={busy || !canInvite}
            onClick={onInvite}
          >
            {PARTNERS_TEXTS.inviteCompany}
          </button>
        </div>
      )}

      {view.formations.length + view.keyDeliveries.length > 0 && (
        <section aria-labelledby={pendingTitleId}>
          <h2 id={pendingTitleId} className={styles.sectionTitle}>
            {PARTNERS_TEXTS.pendingTitle}
          </h2>
          {view.formations.map((f) => (
            <div key={f.circleId} data-testid="partners-formation" className={styles.invCard}>
              <div className={styles.invText}>
                {PARTNERS_TEXTS.formationText(f.proposedByOrgName, f.circleName, myOrgName)}
              </div>
              {view.isAdmin && (
                <div className={styles.invActions}>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={busy}
                    onClick={() => onAcceptFormation(f.circleId)}
                  >
                    {PARTNERS_TEXTS.accept}
                  </button>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    disabled={busy}
                    onClick={() => onDeclineFormation(f.circleId)}
                  >
                    {PARTNERS_TEXTS.decline}
                  </button>
                </div>
              )}
            </div>
          ))}
          {view.keyDeliveries.map((d) => (
            <div
              key={`${d.circleId}-${d.orgId}`}
              data-testid="partners-key-delivery"
              className={styles.invCard}
            >
              <div className={styles.invText}>
                {PARTNERS_TEXTS.keyDeliveryText(d.orgName, d.circleName)}
              </div>
              <button
                type="button"
                className={`${styles.btnPrimary} ${styles.deliverButton}`}
                disabled={busy}
                onClick={() => onDeliverKey(d)}
              >
                {PARTNERS_TEXTS.keyDeliveryButton(d.circleName, d.orgName)}
              </button>
            </div>
          ))}
        </section>
      )}

      {view.votes.length > 0 && (
        <section aria-labelledby={votesTitleId}>
          <h2 id={votesTitleId} className={styles.sectionTitle}>
            {PARTNERS_TEXTS.votesTitle}
          </h2>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {PARTNERS_TEXTS.votesColumns.map((label, index) => {
                    const isLast = index === PARTNERS_TEXTS.votesColumns.length - 1;
                    if (isLast && !view.isAdmin) return null;
                    return (
                      <th key={`vote-col-${index}`} scope="col" className={styles.th}>
                        {label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {view.votes.map((v) => {
                  const voted = v.votedOrgNames;
                  const pending = v.pendingOrgNames ?? [];
                  return (
                    <tr key={`${v.kind}-${v.id}`} data-testid="partners-vote-row" className={styles.row}>
                      <td className={styles.td}>
                        <span className={`${styles.badge} ${styles.badgeInfo ?? ''}`}>
                          {PARTNERS_TEXTS.voteKind[v.kind]}
                        </span>
                      </td>
                      <td className={styles.td}>{v.orgName}</td>
                      <td className={styles.td}>
                        <span className={`${styles.scope} ${styles.cir ?? ''}`}>{v.circleName}</span>
                      </td>
                      <td className={styles.td}>{v.proposedByOrgName}</td>
                      <td className={styles.td}>
                        {voted.length === 0 && pending.length === 0 ? (
                          PARTNERS_TEXTS.none
                        ) : (
                          <ul className={styles.votos}>
                            {voted.map((name, index) => (
                              <li key={`voted-${index}`} className={`${styles.voto} ${styles.hecho ?? ''}`}>
                                <CheckIcon />
                                {name}
                              </li>
                            ))}
                            {pending.map((name, index) => (
                              <li key={`pending-${index}`} className={styles.voto}>
                                {name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      {view.isAdmin && (
                        <td className={styles.td}>
                          {v.myOrgVoted ? (
                            <span className={`${styles.badge} ${styles.badgeNeu ?? ''}`}>
                              {PARTNERS_TEXTS.voted}
                            </span>
                          ) : v.canVote ? (
                            <>
                              <button
                                type="button"
                                className={`${styles.btnPrimary} ${styles.btnSmall}`}
                                disabled={busy}
                                onClick={() => onVote(v, true)}
                              >
                                {PARTNERS_TEXTS.voteYes}
                              </button>{' '}
                              <button
                                type="button"
                                className={`${styles.btnDanger} ${styles.btnSmall}`}
                                disabled={busy}
                                onClick={() => onVote(v, false)}
                              >
                                {PARTNERS_TEXTS.voteNo}
                              </button>
                            </>
                          ) : (
                            PARTNERS_TEXTS.none
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={styles.votesNote}>{PARTNERS_TEXTS.votesNote}</p>
        </section>
      )}

      {circleNotices.length > 0 && (
        <section aria-labelledby={noticesTitleId}>
          <h2 id={noticesTitleId} className={styles.sectionTitle}>
            {PARTNERS_TEXTS.circleNoticesTitle}
          </h2>
          <ul className={styles.circleNotices}>
            {circleNotices.map((text, index) => (
              <li key={`circle-notice-${index}`} data-testid="partners-circle-notice" className={styles.circleNotice}>
                {text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby={circlesTitleId}>
        <h2 id={circlesTitleId} className={styles.sectionTitle}>
          {PARTNERS_TEXTS.circlesTitle}
        </h2>
        {view.circles.length === 0 ? (
          <p className={styles.empty}>{PARTNERS_TEXTS.noCircles}</p>
        ) : (
          view.circles.map((c) => {
            const titleId = `${baseId}-circle-${c.id}`;
            const mine = c.members.find((m) => m.isMine);
            const showSubscription = (c.status === 'ACTIVO' || c.status === 'SUSPENDIDO') && c.myStatus === 'ACTIVA';
            const subscriptionLabel =
              c.myPaidUntil !== null && mine?.paymentOk === true
                ? PARTNERS_TEXTS.myPaidUntil(shortDate(c.myPaidUntil))
                : PARTNERS_TEXTS.myUnpaid;
            return (
              <article
                key={c.id}
                data-testid="partners-circle"
                aria-labelledby={titleId}
                className={
                  c.status === 'DISUELTO'
                    ? `${styles.circCard} ${styles.circCardDissolved}`
                    : styles.circCard
                }
              >
                <div className={styles.circHd}>
                  <div className={styles.circId}>
                    <h3 id={titleId} className={styles.circName}>
                      {c.name}
                    </h3>
                    <div className={styles.circMeta}>{circleMeta(c)}</div>
                  </div>
                  <span className={`${styles.badge} ${CIRCLE_STATUS_CLASS[c.status] ?? ''} ${styles.headerBadge}`}>
                    {PARTNERS_TEXTS.circleStatus[c.status]}
                  </span>
                  {showSubscription && (
                    <span
                      className={`${styles.badge} ${
                        c.myPaidUntil !== null && mine?.paymentOk === true
                          ? styles.badgeOk ?? ''
                          : styles.badgeWarn ?? ''
                      } ${styles.headerBadge}`}
                    >
                      {subscriptionLabel}
                    </span>
                  )}
                  {(c.canPropose || c.canLeave) && (
                    <div className={styles.circActs}>
                      {c.canPropose && (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          disabled={busy}
                          onClick={() => onPropose(c)}
                        >
                          {PARTNERS_TEXTS.proposeCompany}
                        </button>
                      )}
                      {c.canLeave && (
                        <button
                          type="button"
                          className={styles.btnDanger}
                          disabled={busy}
                          onClick={() => onLeave(c)}
                        >
                          {PARTNERS_TEXTS.leaveCircle}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {c.status !== 'DISUELTO' && (
                  <div className={styles.membersWrap}>
                    <table className={styles.members}>
                      <thead>
                        <tr>
                          {PARTNERS_TEXTS.membersColumns.map((label, index) => {
                            const isLast = index === PARTNERS_TEXTS.membersColumns.length - 1;
                            if (isLast && !view.isAdmin) return null;
                            return (
                              <th key={`member-col-${index}`} scope="col" className={styles.th}>
                                {label}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {c.members.map((m) => (
                          <tr key={m.orgId} data-testid="partners-member-row" className={styles.row}>
                            <td className={styles.td}>
                              {m.name}
                              {m.isMine && <span className={styles.muted}>{PARTNERS_TEXTS.myOrgSuffix}</span>}
                            </td>
                            <td className={styles.td}>
                              <span className={`${styles.badge} ${styles.badgeNeu ?? ''}`}>{m.country}</span>
                            </td>
                            <td className={styles.td}>
                              <span className={`${styles.badge} ${MEMBER_STATUS_CLASS[m.status] ?? ''}`}>
                                {PARTNERS_TEXTS.memberStatus[m.status]}
                              </span>
                            </td>
                            <td className={styles.td}>
                              {m.paymentOk === null ? (
                                <span className={styles.muted}>{PARTNERS_TEXTS.none}</span>
                              ) : m.paymentOk ? (
                                <span className={`${styles.badge} ${styles.badgeOk ?? ''}`}>
                                  {PARTNERS_TEXTS.paymentOk}
                                </span>
                              ) : (
                                <span className={`${styles.badge} ${styles.badgeWarn ?? ''}`}>
                                  {PARTNERS_TEXTS.paymentPending}
                                </span>
                              )}
                            </td>
                            <td className={styles.td}>
                              <span className={styles.mono}>{shortDate(m.since)}</span>
                            </td>
                            {view.isAdmin && (
                              <td className={styles.td}>
                                {m.canExpel && (
                                  <button
                                    type="button"
                                    className={`${styles.btnSecondary} ${styles.btnSmall}`}
                                    disabled={busy}
                                    onClick={() => onExpel(c, m)}
                                  >
                                    {PARTNERS_TEXTS.proposeExpulsion}
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
