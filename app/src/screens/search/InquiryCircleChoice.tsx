import { useEffect, useId, useState } from 'react';

import { INQUIRY_SCOPE_TEXTS, type InquiryCircle } from '../../lib/inquiry-scopes';

import styles from './InquiryCircleChoice.module.css';

export interface InquiryCircleModalProps {
  orgName: string;
  circles: InquiryCircle[];
  onChoose: (circleId: string) => void;
  onCancel: () => void;
}

/**
 * La insignia «Solo socios» de una línea que no admite consulta de mercado y sí la de algún círculo
 * (`partners-only-lines`, `circle-thread-scope#3`). Va dentro de una celda de tabla, junto a la marca:
 * por eso es un `<span>` y nunca un `<div>`. El texto sale de `INQUIRY_SCOPE_TEXTS`, tal cual.
 */
export function PartnersOnlyBadge() {
  return (
    <span data-testid="partners-only-badge" className={`${styles.badge ?? ''} ${styles.neu ?? ''}`}>
      {INQUIRY_SCOPE_TEXTS.partnersOnlyBadge}
    </span>
  );
}

/**
 * «¿En qué círculo consultas?» (SRCH-01-C): la empresa dueña de la línea comparte varios círculos con la
 * que consulta y la consulta tiene que ir al hilo de uno de ellos. Presentacional: elige y avisa por
 * callback; quién abre el diálogo y qué se hace con el círculo elegido es del montaje de la pantalla.
 */
export function InquiryCircleModal({ orgName, circles, onChoose, onCancel }: InquiryCircleModalProps) {
  const titleId = useId();
  const radioGroupName = useId();
  const [chosen, setChosen] = useState<string>(circles[0]?.circleId ?? '');

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div className={styles.overlay ?? ''}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="inquiry-circle-dialog"
        className={styles.modal ?? ''}
      >
        <h2 id={titleId} className={styles['modal-title'] ?? ''}>
          {INQUIRY_SCOPE_TEXTS.chooseTitle}
        </h2>
        <p className={styles['modal-body'] ?? ''}>{INQUIRY_SCOPE_TEXTS.chooseBody(orgName)}</p>
        <div role="radiogroup" aria-label={INQUIRY_SCOPE_TEXTS.chooseGroupLabel}>
          {circles.map((circle) => (
            <label
              key={circle.circleId}
              data-testid="circle-option"
              data-checked={chosen === circle.circleId ? 'true' : 'false'}
              className={styles['radio-opt'] ?? ''}
            >
              <input
                type="radio"
                name={radioGroupName}
                value={circle.circleId}
                checked={chosen === circle.circleId}
                onChange={() => setChosen(circle.circleId)}
              />
              <svg
                aria-hidden="true"
                className={styles.icon ?? ''}
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <circle cx="9" cy="12" r="6" />
                <circle cx="15" cy="12" r="6" />
              </svg>
              {circle.name}
            </label>
          ))}
        </div>
        <div className={styles['modal-actions'] ?? ''}>
          <button type="button" className={styles['btn-sec'] ?? ''} onClick={onCancel}>
            {INQUIRY_SCOPE_TEXTS.cancel}
          </button>
          <button
            type="button"
            className={styles['btn-pri'] ?? ''}
            disabled={circles.length === 0}
            onClick={() => {
              if (chosen !== '') onChoose(chosen);
            }}
          >
            {INQUIRY_SCOPE_TEXTS.submit}
          </button>
        </div>
      </div>
    </div>
  );
}
