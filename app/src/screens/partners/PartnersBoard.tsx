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
  /** El nombre de mi empresa, tal como lo pinta el texto de la propuesta de formación. */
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
 * Compone clases de un CSS Module tipado con `noUncheckedIndexedAccess`: cada
 * clase es `string | undefined` (F-143), así que se filtran los huecos antes de
 * unirlas en vez de arrastrar un `undefined` literal al atributo `class`.
 */
function cx(...parts: Array<string | undefined | false>): string {
  return parts.filter((part): part is string => typeof part === 'string' && part.length > 0).join(' ');
}

/**
 * Tono del badge de estado del círculo. Tipado contra `CircleStatus`: si el
 * esquema ganara un estado, TS obliga a decidir su tono.
 */
const CIRCLE_STATUS_CLASS: Record<CircleStatus, string | undefined> = {
  FORMANDOSE: styles.badgeNeu,
  ACTIVO: styles.badgeOk,
  SUSPENDIDO: styles.badgeWarn,
  DISUELTO: styles.badgeNeu,
};

/** Tono del badge de situación de una empresa dentro del círculo. */
const MEMBER_STATUS_CLASS: Record<MemberStatus, string | undefined> = {
  PROPUESTA: styles.badgeInfo,
  ACTIVA: styles.badgeOk,
  SALIDA: styles.badgeNeu,
};

/** La línea meta de la tarjeta, según el estado del círculo. */
function circleMeta(circle: CircleCard): string {
  switch (circle.status) {
    case 'FORMANDOSE':
      return PARTNERS_TEXTS.circleForming(circle.proposedByOrgName, shortDate(circle.expiresAt));
    case 'DISUELTO':
      return PARTNERS_TEXTS.circleDissolved(shortDate(circle.date));
    default:
      return PARTNERS_TEXTS.circleSince(shortDate(circle.date), circle.activeCount);
  }
}

function PaymentBadge({ paymentOk }: { paymentOk: boolean | null }) {
  if (paymentOk === null) {
    return <span className={styles.muted}>{PARTNERS_TEXTS.none}</span>;
  }
  return (
    <span className={cx(styles.badge, paymentOk ? styles.badgeOk : styles.badgeWarn)}>
      {paymentOk ? PARTNERS_TEXTS.paymentOk : PARTNERS_TEXTS.paymentPending}
    </span>
  );
}

/**
 * SOC-01 · Socios. Presentacional: recibe `PartnersView` ya calculada por
 * `lib/partners.ts` y avisa por callback. No lee, no escribe, no decide.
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
  const invitable = invitableCircles(view);
  const pendingCount = view.formations.length + view.keyDeliveries.length;

  return (
    <div>
      <p className={styles.eyebrow}>{PARTNERS_TEXTS.eyebrow}</p>
      <h1 className={styles.title}>{PARTNERS_TEXTS.title}</h1>
      <p className={styles.intro}>{PARTNERS_TEXTS.intro}</p>

      {view.keyNotices.map((notice, index) => (
        <div
          key={`key-notice-${index}`}
          role="status"
          data-testid="partners-key-notice"
          className={styles.notice}
        >
          {notice}
        </div>
      ))}

      {view.isAdmin && (
        <div className={styles.toolbar}>
          <button type="button" className={styles.btnPri} onClick={onCreate} disabled={busy}>
            {PARTNERS_TEXTS.createCircle}
          </button>
          <button
            type="button"
            className={styles.btnSec}
            onClick={onInvite}
            disabled={busy || invitable.length === 0}
          >
            {PARTNERS_TEXTS.inviteCompany}
          </button>
        </div>
      )}

      {pendingCount > 0 && (
        <section aria-labelledby="partners-pending-title">
          <h2 id="partners-pending-title" className={styles.sectionTitle}>
            {PARTNERS_TEXTS.pendingTitle}
          </h2>

          {view.formations.map((formation) => (
            <div
              key={`formation-${formation.circleId}`}
              className={styles.invCard}
              data-testid="partners-formation"
            >
              <p className={styles.invText}>
                {PARTNERS_TEXTS.formationText(
                  formation.proposedByOrgName,
                  formation.circleName,
                  myOrgName,
                )}
              </p>
              {view.isAdmin && (
                <div className={styles.invActions}>
                  <button
                    type="button"
                    className={styles.btnPri}
                    onClick={() => onAcceptFormation(formation.circleId)}
                    disabled={busy}
                  >
                    {PARTNERS_TEXTS.accept}
                  </button>
                  <button
                    type="button"
                    className={styles.btnSec}
                    onClick={() => onDeclineFormation(formation.circleId)}
                    disabled={busy}
                  >
                    {PARTNERS_TEXTS.decline}
                  </button>
                </div>
              )}
            </div>
          ))}

          {view.keyDeliveries.map((delivery) => (
            <div
              key={`key-delivery-${delivery.circleId}-${delivery.orgId}`}
              className={styles.invCard}
              data-testid="partners-key-delivery"
            >
              <p className={styles.invText}>
                {PARTNERS_TEXTS.keyDeliveryText(delivery.orgName, delivery.circleName)}
              </p>
              <button
                type="button"
                className={styles.btnPri}
                onClick={() => onDeliverKey(delivery)}
                disabled={busy}
              >
                {PARTNERS_TEXTS.keyDeliveryButton(delivery.circleName, delivery.orgName)}
              </button>
            </div>
          ))}
        </section>
      )}

      {view.votes.length > 0 && (
        <section aria-labelledby="partners-votes-title">
          <h2 id="partners-votes-title" className={styles.sectionTitle}>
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
                {view.votes.map((vote) => (
                  <tr key={`${vote.kind}-${vote.id}`} data-testid="partners-vote-row">
                    <td className={styles.td}>
                      <span className={cx(styles.badge, styles.badgeInfo)}>
                        {PARTNERS_TEXTS.voteKind[vote.kind]}
                      </span>
                    </td>
                    <td className={styles.td}>{vote.orgName}</td>
                    <td className={styles.td}>
                      <span className={styles.scope}>{vote.circleName}</span>
                    </td>
                    <td className={styles.td}>{vote.proposedByOrgName}</td>
                    <td className={styles.td}>
                      {vote.votedOrgNames.length === 0 && (vote.pendingOrgNames ?? []).length === 0 ? (
                        PARTNERS_TEXTS.none
                      ) : (
                        <ul className={styles.voteList}>
                          {vote.votedOrgNames.map((voterName, index) => (
                            <li key={`${voterName}-${index}`} className={styles.vote}>
                              <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
                                <path d="M1.5 5.2 4 7.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                              </svg>
                              {voterName}
                            </li>
                          ))}
                          {(vote.pendingOrgNames ?? []).map((pendingName, index) => (
                            <li key={`pendiente-${pendingName}-${index}`} className={styles.votePending}>
                              {pendingName}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    {view.isAdmin && (
                      <td className={styles.td}>
                        {vote.myOrgVoted ? (
                          <span className={cx(styles.badge, styles.badgeOk)}>
                            {PARTNERS_TEXTS.voted}
                          </span>
                        ) : vote.canVote ? (
                          <>
                            <button
                              type="button"
                              className={styles.btnPri}
                              onClick={() => onVote(vote, true)}
                              disabled={busy}
                            >
                              {PARTNERS_TEXTS.voteYes}
                            </button>{' '}
                            <button
                              type="button"
                              className={styles.btnDng}
                              onClick={() => onVote(vote, false)}
                              disabled={busy}
                            >
                              {PARTNERS_TEXTS.voteNo}
                            </button>
                          </>
                        ) : (
                          <span className={styles.muted}>{PARTNERS_TEXTS.none}</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className={styles.note}>{PARTNERS_TEXTS.votesNote}</p>
        </section>
      )}

      <section aria-labelledby="partners-circles-title">
        <h2 id="partners-circles-title" className={styles.sectionTitle}>
          {PARTNERS_TEXTS.circlesTitle}
        </h2>

        {view.circles.length === 0 ? (
          <p className={styles.note}>{PARTNERS_TEXTS.noCircles}</p>
        ) : (
          view.circles.map((circle) => {
            const showMySubscription =
              (circle.status === 'ACTIVO' || circle.status === 'SUSPENDIDO') &&
              circle.myStatus === 'ACTIVA';
            const paidThrough =
              circle.myPaidUntil !== null &&
              circle.members.find((member) => member.isMine)?.paymentOk === true;

            return (
              <article
                key={circle.id}
                className={cx(styles.circCard, circle.status === 'DISUELTO' && styles.circCardOff)}
                data-testid="partners-circle"
                aria-labelledby={`partners-circle-name-${circle.id}`}
              >
                <div className={styles.circHead}>
                  <div className={styles.circHeading}>
                    <h3 id={`partners-circle-name-${circle.id}`} className={styles.circName}>
                      {circle.name}
                    </h3>
                    <p className={styles.circMeta}>{circleMeta(circle)}</p>
                  </div>

                  <div className={styles.circBadges}>
                    <span className={cx(styles.badge, CIRCLE_STATUS_CLASS[circle.status])}>
                      {PARTNERS_TEXTS.circleStatus[circle.status]}
                    </span>
                    {showMySubscription && (
                      <span
                        className={cx(styles.badge, paidThrough ? styles.badgeOk : styles.badgeWarn)}
                      >
                        {paidThrough
                          ? PARTNERS_TEXTS.myPaidUntil(shortDate(circle.myPaidUntil))
                          : PARTNERS_TEXTS.myUnpaid}
                      </span>
                    )}
                  </div>

                  {(circle.canPropose || circle.canLeave) && (
                    <div className={styles.circActs}>
                      {circle.canPropose && (
                        <button
                          type="button"
                          className={styles.btnSec}
                          onClick={() => onPropose(circle)}
                          disabled={busy}
                        >
                          {PARTNERS_TEXTS.proposeCompany}
                        </button>
                      )}
                      {circle.canLeave && (
                        <button
                          type="button"
                          className={styles.btnDng}
                          onClick={() => onLeave(circle)}
                          disabled={busy}
                        >
                          {PARTNERS_TEXTS.leaveCircle}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {circle.status !== 'DISUELTO' && (
                  <div className={cx(styles.tableWrap, styles.tableWrapFlat)}>
                    <table className={styles.table}>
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
                        {circle.members.map((member) => (
                          <tr key={member.orgId} data-testid="partners-member-row">
                            <td className={styles.td}>
                              {member.name}
                              {member.isMine && (
                                <span className={styles.muted}>{PARTNERS_TEXTS.myOrgSuffix}</span>
                              )}
                            </td>
                            <td className={styles.td}>
                              <span className={cx(styles.badge, styles.badgeNeu)}>
                                {member.country}
                              </span>
                            </td>
                            <td className={styles.td}>
                              <span className={cx(styles.badge, MEMBER_STATUS_CLASS[member.status])}>
                                {PARTNERS_TEXTS.memberStatus[member.status]}
                              </span>
                            </td>
                            <td className={styles.td}>
                              <PaymentBadge paymentOk={member.paymentOk} />
                            </td>
                            <td className={cx(styles.td, styles.mono)}>{shortDate(member.since)}</td>
                            {view.isAdmin && (
                              <td className={styles.td}>
                                {member.canExpel && (
                                  <button
                                    type="button"
                                    className={styles.btnSec}
                                    onClick={() => onExpel(circle, member)}
                                    disabled={busy}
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
