import { useEffect, useRef, useState } from 'react';
import {
  PARTNERS_TEXTS,
  deliveryConfirmed,
  invitableCircles,
  invitationMailto,
  isValidEmail,
  proposableFor,
  shortDate,
  type CircleCard,
  type KeyDelivery,
  type PartnerRow,
  type PartnersView,
} from '../../lib/partners';
import styles from './PartnersDialogs.module.css';

export type PartnersDialog =
  | { kind: 'create' }
  | { kind: 'invite' }
  | { kind: 'propose'; circle: CircleCard }
  | { kind: 'expel'; circle: CircleCard; member: PartnerRow }
  | { kind: 'leave'; circle: CircleCard }
  | { kind: 'deliver'; delivery: KeyDelivery };

export interface PartnersDialogsProps {
  view: PartnersView;
  dialog: PartnersDialog | null;
  error: string | null;
  busy: boolean;
  /** El enlace de alta, cuando la base ya lo ha emitido. Solo lo usa `invite`. */
  invitationLink: string | null;
  onClose: () => void;
  onCreate: (name: string, orgIds: string[]) => void;
  onInvite: (circleId: string, name: string, email: string) => void;
  onPropose: (circleId: string, orgId: string) => void;
  onExpel: (circleId: string, orgId: string) => void;
  onLeave: (circleId: string) => void;
  onDeliver: (circleId: string, orgId: string) => void;
}

/** El `id` del `<h2>` de turno: solo hay un diálogo abierto a la vez. */
const TITLE_ID = 'partners-dialog-title';

interface BaseFormProps {
  busy: boolean;
  error: string | null;
  onClose: () => void;
}

/** Pie común: el error (solo si lo hay) y la fila de acciones. Cancelar nunca se apaga. */
function DialogFoot({
  error,
  busy,
  submitLabel,
  submitDisabled = false,
  danger = false,
  onClose,
  onSubmit,
}: {
  error: string | null;
  busy: boolean;
  submitLabel: string;
  submitDisabled?: boolean;
  danger?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.btnSec} onClick={onClose}>
          {PARTNERS_TEXTS.cancel}
        </button>
        <button
          type="button"
          className={danger ? styles.btnDng : styles.btnPri}
          onClick={onSubmit}
          disabled={busy || submitDisabled}
        >
          {submitLabel}
        </button>
      </div>
    </>
  );
}

function CreateForm({
  view,
  busy,
  error,
  onClose,
  onCreate,
}: BaseFormProps & {
  view: PartnersView;
  onCreate: PartnersDialogsProps['onCreate'];
}) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && picked.length > 0;

  const toggle = (orgId: string) =>
    setPicked((previous) =>
      previous.includes(orgId) ? previous.filter((id) => id !== orgId) : [...previous, orgId],
    );

  const submit = () => {
    // Los `orgId` salen EN EL ORDEN de `view.candidates`, no en el de marcado.
    const orgIds = view.candidates.filter((c) => picked.includes(c.orgId)).map((c) => c.orgId);
    onCreate(trimmedName, orgIds);
  };

  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.create.title}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.create.help}</p>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-create-name">
          {PARTNERS_TEXTS.dialogs.create.nameLabel}
        </label>
        <input
          id="partners-create-name"
          className={styles.input}
          type="text"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{PARTNERS_TEXTS.dialogs.create.orgsLabel}</legend>
        <div className={styles.checkList}>
          {view.candidates.map((candidate) => {
            const inputId = `partners-create-org-${candidate.orgId}`;
            return (
              <div key={candidate.orgId} className={styles.checkRow}>
                <input
                  id={inputId}
                  type="checkbox"
                  checked={picked.includes(candidate.orgId)}
                  onChange={() => toggle(candidate.orgId)}
                />
                <label htmlFor={inputId}>{candidate.name}</label>
              </div>
            );
          })}
        </div>
      </fieldset>
      <p className={styles.hint}>{PARTNERS_TEXTS.dialogs.create.orgsHelp}</p>

      <DialogFoot
        error={error}
        busy={busy}
        submitLabel={PARTNERS_TEXTS.dialogs.create.submit}
        submitDisabled={!canSubmit}
        onClose={onClose}
        onSubmit={submit}
      />
    </>
  );
}

function InviteForm({
  view,
  busy,
  error,
  invitationLink,
  onClose,
  onInvite,
}: BaseFormProps & {
  view: PartnersView;
  invitationLink: string | null;
  onInvite: PartnersDialogsProps['onInvite'];
}) {
  const circles = invitableCircles(view);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [circleId, setCircleId] = useState(circles[0]?.id ?? '');

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const circleName = circles.find((circle) => circle.id === circleId)?.name ?? '';
  const canSubmit = trimmedName.length > 0 && isValidEmail(trimmedEmail) && circleId.length > 0;

  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.invite.title}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.invite.help}</p>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-invite-name">
          {PARTNERS_TEXTS.dialogs.invite.nameLabel}
        </label>
        <input
          id="partners-invite-name"
          className={styles.input}
          type="text"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-invite-email">
          {PARTNERS_TEXTS.dialogs.invite.emailLabel}
        </label>
        <input
          id="partners-invite-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-invite-circle">
          {PARTNERS_TEXTS.dialogs.invite.circleLabel}
        </label>
        <select
          id="partners-invite-circle"
          className={styles.select}
          value={circleId}
          onChange={(event) => setCircleId(event.target.value)}
        >
          {circles.map((circle) => (
            <option key={circle.id} value={circle.id}>
              {circle.name}
            </option>
          ))}
        </select>
      </div>

      {invitationLink !== null ? (
        <>
          <p className={styles.ready}>{PARTNERS_TEXTS.dialogs.invite.ready}</p>
          <p data-testid="partners-invitation-link" className={styles.link}>
            {invitationLink}
          </p>
          <a
            className={styles.mailLink}
            href={invitationMailto(trimmedEmail, trimmedName, circleName, invitationLink)}
          >
            {PARTNERS_TEXTS.dialogs.invite.openMail}
          </a>
          {error !== null && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.btnSec} onClick={onClose}>
              {PARTNERS_TEXTS.cancel}
            </button>
          </div>
        </>
      ) : (
        <DialogFoot
          error={error}
          busy={busy}
          submitLabel={PARTNERS_TEXTS.dialogs.invite.submit}
          submitDisabled={!canSubmit}
          onClose={onClose}
          onSubmit={() => onInvite(circleId, trimmedName, trimmedEmail)}
        />
      )}
    </>
  );
}

function ProposeForm({
  view,
  circle,
  busy,
  error,
  onClose,
  onPropose,
}: BaseFormProps & {
  view: PartnersView;
  circle: CircleCard;
  onPropose: PartnersDialogsProps['onPropose'];
}) {
  const options = proposableFor(view, circle);
  const [orgId, setOrgId] = useState(options[0]?.orgId ?? '');
  const canSubmit = options.length > 0 && orgId.length > 0;

  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.propose.title(circle.name)}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.propose.help}</p>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-propose-org">
          {PARTNERS_TEXTS.dialogs.propose.orgLabel}
        </label>
        <select
          id="partners-propose-org"
          className={styles.select}
          value={orgId}
          onChange={(event) => setOrgId(event.target.value)}
        >
          {options.map((candidate) => (
            <option key={candidate.orgId} value={candidate.orgId}>
              {candidate.name}
            </option>
          ))}
        </select>
      </div>

      <DialogFoot
        error={error}
        busy={busy}
        submitLabel={PARTNERS_TEXTS.dialogs.propose.submit}
        submitDisabled={!canSubmit}
        onClose={onClose}
        onSubmit={() => onPropose(circle.id, orgId)}
      />
    </>
  );
}

function ExpelForm({
  circle,
  member,
  busy,
  error,
  onClose,
  onExpel,
}: BaseFormProps & {
  circle: CircleCard;
  member: PartnerRow;
  onExpel: PartnersDialogsProps['onExpel'];
}) {
  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.expel.title}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.expel.help}</p>
      <p data-testid="partners-expel-org" className={styles.target}>
        {member.name}
      </p>

      <DialogFoot
        error={error}
        busy={busy}
        submitLabel={PARTNERS_TEXTS.dialogs.expel.submit}
        danger
        onClose={onClose}
        onSubmit={() => onExpel(circle.id, member.orgId)}
      />
    </>
  );
}

function LeaveForm({
  circle,
  busy,
  error,
  onClose,
  onLeave,
}: BaseFormProps & {
  circle: CircleCard;
  onLeave: PartnersDialogsProps['onLeave'];
}) {
  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.leave.title(circle.name)}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.leave.help}</p>

      <DialogFoot
        error={error}
        busy={busy}
        submitLabel={PARTNERS_TEXTS.dialogs.leave.submit}
        danger
        onClose={onClose}
        onSubmit={() => onLeave(circle.id)}
      />
    </>
  );
}

function DeliverForm({
  delivery,
  busy,
  error,
  onClose,
  onDeliver,
}: BaseFormProps & {
  delivery: KeyDelivery;
  onDeliver: PartnersDialogsProps['onDeliver'];
}) {
  const [typed, setTyped] = useState('');
  const canSubmit = deliveryConfirmed(typed, delivery.orgName);

  return (
    <>
      <h2 id={TITLE_ID} className={styles.modalTitle}>
        {PARTNERS_TEXTS.dialogs.deliver.title(delivery.circleName, delivery.orgName)}
      </h2>
      <p className={styles.help}>{PARTNERS_TEXTS.dialogs.deliver.help}</p>
      <p data-testid="partners-deliver-detail" className={styles.keyconf}>
        {PARTNERS_TEXTS.dialogs.deliver.detail(
          delivery.orgName,
          delivery.orgCountry,
          delivery.circleName,
          shortDate(delivery.admittedAt),
        )}
      </p>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="partners-deliver-confirm">
          {PARTNERS_TEXTS.dialogs.deliver.confirmLabel}
        </label>
        <input
          id="partners-deliver-confirm"
          className={styles.input}
          type="text"
          value={typed}
          placeholder={delivery.orgName}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>

      <DialogFoot
        error={error}
        busy={busy}
        submitLabel={PARTNERS_TEXTS.dialogs.deliver.submit}
        submitDisabled={!canSubmit}
        onClose={onClose}
        onSubmit={() => onDeliver(delivery.circleId, delivery.orgId)}
      />
    </>
  );
}

/**
 * Los seis diálogos de SOC-01. Presentacional: cada formulario arranca VACÍO
 * (el `key` del tipo y del círculo/empresa lo remonta al abrirse) y avisa por
 * callback; el único efecto permitido es el que escucha Escape.
 */
export function PartnersDialogs({
  view,
  dialog,
  error,
  busy,
  invitationLink,
  onClose,
  onCreate,
  onInvite,
  onPropose,
  onExpel,
  onLeave,
  onDeliver,
}: PartnersDialogsProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogKey = dialog === null ? null : dialog.kind;
  // Al abrir, el foco entra en el diálogo: su primer campo o, si no tiene, su primer botón.
  useEffect(() => {
    if (dialogKey === null) return;
    const box = dialogRef.current;
    const first =
      box?.querySelector<HTMLElement>('input, select, textarea') ?? box?.querySelector<HTMLElement>('button');
    first?.focus();
  }, [dialogKey]);

  useEffect(() => {
    if (dialog === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialog, onClose]);

  if (dialog === null) return null;

  return (
    <div className={styles.overlay}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={TITLE_ID} className={styles.modal}>
        {dialog.kind === 'create' && (
          <CreateForm
            key="create"
            view={view}
            busy={busy}
            error={error}
            onClose={onClose}
            onCreate={onCreate}
          />
        )}

        {dialog.kind === 'invite' && (
          <InviteForm
            key="invite"
            view={view}
            busy={busy}
            error={error}
            invitationLink={invitationLink}
            onClose={onClose}
            onInvite={onInvite}
          />
        )}

        {dialog.kind === 'propose' && (
          <ProposeForm
            key={`propose-${dialog.circle.id}`}
            view={view}
            circle={dialog.circle}
            busy={busy}
            error={error}
            onClose={onClose}
            onPropose={onPropose}
          />
        )}

        {dialog.kind === 'expel' && (
          <ExpelForm
            key={`expel-${dialog.circle.id}-${dialog.member.orgId}`}
            circle={dialog.circle}
            member={dialog.member}
            busy={busy}
            error={error}
            onClose={onClose}
            onExpel={onExpel}
          />
        )}

        {dialog.kind === 'leave' && (
          <LeaveForm
            key={`leave-${dialog.circle.id}`}
            circle={dialog.circle}
            busy={busy}
            error={error}
            onClose={onClose}
            onLeave={onLeave}
          />
        )}

        {dialog.kind === 'deliver' && (
          <DeliverForm
            key={`deliver-${dialog.delivery.circleId}-${dialog.delivery.orgId}`}
            delivery={dialog.delivery}
            busy={busy}
            error={error}
            onClose={onClose}
            onDeliver={onDeliver}
          />
        )}
      </div>
    </div>
  );
}
