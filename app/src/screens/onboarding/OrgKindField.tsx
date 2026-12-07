import { ORG_KIND_OPTIONS, OPERATOR_CIRCLES_TEXTS as T } from '../../lib/operator-circles';
import type { OrgKind } from '../../lib/operator-circles';
import styles from './OrgKindField.module.css';

export interface OrgKindFieldProps {
  value: OrgKind;
  onChange: (kind: OrgKind) => void;
  invited: boolean;
  disabled: boolean;
}

export function OrgKindField({ value, onChange, invited, disabled }: OrgKindFieldProps) {
  return (
    <fieldset className={styles.field} data-testid="org-kind-field" disabled={disabled}>
      <legend className={styles.legend}>{T.kindLegend}</legend>
      {ORG_KIND_OPTIONS.map((o) => (
        <label className={styles.option} data-testid="org-kind-option" data-kind={o.value} key={o.value}>
          <span className={styles.optionHead}>
            <input
              type="radio"
              name="org_kind"
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </span>
          <span className={styles.optionHelp}>{o.help}</span>
        </label>
      ))}
      <p className={styles.help}>{T.kindHelp}</p>
      {invited ? (
        <p role="status" className={styles.invited} data-testid="org-kind-invited">
          {T.invitedNotice}
        </p>
      ) : null}
    </fieldset>
  );
}
