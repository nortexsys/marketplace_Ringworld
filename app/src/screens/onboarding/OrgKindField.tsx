import type { OrgKind } from '../../lib/operator-circles';

/**
 * REG-00 · tipo de empresa e invitación de círculo: MARCADOR del montaje (`add-trade-circles` 4.4). Lo sustituye entero
 * la corrida del arnés (`harness/tasks/OPER-CIRCULOS.json`), que conserva `OrgKindFieldProps` tal cual.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export interface OrgKindFieldProps {
  value: OrgKind;
  /** Se llegó con el enlace de invitación de un círculo (`?invitacion=`). */
  invited: boolean;
  disabled: boolean;
  onChange: (kind: OrgKind) => void;
}

export function OrgKindField(props: OrgKindFieldProps) {
  return <fieldset data-testid="org-kind-field" disabled={props.disabled} />;
}
