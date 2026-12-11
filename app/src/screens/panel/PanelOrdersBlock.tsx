import { useEffect, useState } from 'react';
import { loadPanelOrders, type PanelOrdersData } from '../../lib/panel-orders';
import { onOrdersChanged } from '../../lib/realtime';
import { errorMessage, type MemberProfile } from '../../lib/session';
import { PanelOrders } from './PanelOrders';

/**
 * Montaje del bloque «Pedidos» del Panel (`add-purchase-orders` 4.4), a mano: carga recuentos, importes del mes y
 * nuevos, y se refresca con Realtime. Lo que se pinta es `PanelOrders` (el Coder).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export function PanelOrdersBlock({ profile, onOpen }: { profile: MemberProfile; onOpen: () => void }) {
  const [data, setData] = useState<PanelOrdersData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    const carga = () =>
      loadPanelOrders(profile.orgId)
        .then((d) => {
          if (activo) {
            setData(d);
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (activo) setError(errorMessage(e));
        });
    void carga();
    let baja: (() => void) | undefined;
    try {
      baja = onOrdersChanged(() => void carga());
    } catch {
      baja = undefined;
    }
    return () => {
      activo = false;
      baja?.();
    };
  }, [profile.orgId]);

  return <PanelOrders data={data} error={error} onOpen={onOpen} />;
}
