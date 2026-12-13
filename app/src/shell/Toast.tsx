import { useEffect, useRef } from 'react';
import styles from './Toast.module.css';

/**
 * Mensaje emergente informativo (C5 del PO, 13-dic: «Pedido hecho» no va como texto suelto en la pantalla).
 * Flota abajo a la derecha, se anuncia a los lectores de pantalla y se cierra solo a los `ms` o con ×.
 */
export function Toast({
  message,
  onClose,
  ms = 6000,
  testId,
}: {
  message: string;
  onClose: () => void;
  ms?: number;
  testId?: string;
}) {
  // El temporizador no se reinicia si el padre pasa un `onClose` nuevo en cada render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const t = window.setTimeout(() => onCloseRef.current(), ms);
    return () => window.clearTimeout(t);
  }, [ms]);

  return (
    <div role="status" aria-live="polite" data-testid={testId} className={styles.toast}>
      <svg className={styles.icon} aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 11v5M12 7.6v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <span className={styles.text}>{message}</span>
      <button type="button" className={styles.close} aria-label="Cerrar aviso" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
