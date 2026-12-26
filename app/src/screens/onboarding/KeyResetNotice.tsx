/**
 * AVISO-CLAVES · «Se generaron claves nuevas en tu cuenta» (0129; PO, 25-dic-2026).
 *
 * Una banda por encima del contenido, durante 30 días, para que la persona se entere si no fue ella. No hay
 * correo (F-212). «Entendido» la oculta SOLO en este navegador: en los demás se sigue viendo, y otro cambio
 * la vuelve a enseñar aquí. Escrita a mano; la banda es la de AVISO-CAD.
 */
import { useEffect, useState } from 'react';
import { fetchKeyReset } from '../../lib/key-recovery';
import styles from '../integrations/ExpiryNotice.module.css';

const seenKey = (memberId: string) => `bw-aviso-claves-${memberId}`;

function seen(memberId: string): string | null {
  try {
    return window.localStorage.getItem(seenKey(memberId));
  } catch {
    return null;
  }
}

const dateTime = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function KeyResetNotice({ memberId }: { memberId: string }) {
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    setAt(null);
    fetchKeyReset().then(
      (reset) => {
        if (!cancelled && reset && seen(memberId) !== reset.toISOString()) setAt(reset);
      },
      () => undefined, // Sin aviso antes que un error en todas las pantallas.
    );
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  if (at === null) return null;

  return (
    <div className={styles.notice} role="status" data-testid="aviso-claves">
      <div className={styles.body}>
        <strong>Se generaron claves nuevas en tu cuenta el {dateTime.format(at)}.</strong>
        <span className={styles.sub}>
          Si fuiste tú, no tienes que hacer nada. Si no has sido tú, avisa cuanto antes al administrador de tu empresa o a
          Bearingworld.io.
        </span>
      </div>
      <span className={styles.acts}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            try {
              window.localStorage.setItem(seenKey(memberId), at.toISOString());
            } catch {
              // Sin almacenamiento, se oculta hasta la próxima carga.
            }
            setAt(null);
          }}
        >
          Entendido
        </button>
      </span>
    </div>
  );
}
