import { useCallback, useEffect, useState } from 'react';
import type { CircleKey } from '../../lib/circle-crypto';
import { loadCircleKeyring } from '../../lib/circle-keyring';
import { currentKeyPair } from '../../lib/keys';
import {
  checkDirectOrderForSupplier,
  downloadOrderAttachment,
  fetchOrder,
  fetchOrderAttachments,
  fetchOrderEvents,
  fetchOrdersOverStock,
  setOrderNumber,
  setOrderStatus,
  uploadOrderAttachment,
  voidOrderAttachment,
  type AttachmentKind,
  type Order,
  type OrderAttachment,
  type OrderEvent,
  type OrderOverStock,
} from '../../lib/orders';
import { ORDER_DETAIL_TEXTS } from '../../lib/orders-texts';
import { onOrdersChanged } from '../../lib/realtime';
import type { MemberProfile } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { OrderDetail, type OrderCheckView } from './OrderDetail';

/**
 * PED-02 · Ficha del pedido: el montaje, a mano (`add-purchase-orders` 4.2). Carga pedido, adjuntos e historial,
 * hace la comprobación del proveedor de un pedido directo (I-K8, T-13), ejecuta las acciones por las funciones de
 * la base y recarga; Realtime trae los cambios de la otra empresa sin recargar. Lo que se pinta lo escribe
 * `OrderDetail` (el Coder).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export function OrderDetailPage({
  profile,
  orderId,
  onBack,
}: {
  profile: MemberProfile;
  orderId: string;
  onBack: () => void;
}) {
  const [order, setOrder] = useState<Order | null>(null);
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [attachments, setAttachments] = useState<OrderAttachment[]>([]);
  const [check, setCheck] = useState<OrderCheckView>({ state: 'none' });
  const [overStock, setOverStock] = useState<OrderOverStock | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recarga = useCallback(async () => {
    try {
      const o = await fetchOrder(orderId, profile.orgId);
      const [ev, at] = await Promise.all([fetchOrderEvents(orderId), fetchOrderAttachments(orderId)]);
      setOrder(o);
      // Solo el proveedor recibe filas (0107); si falla, la ficha sale sin el aviso.
      setOverStock(o.role === 'PROVEEDOR' ? ((await fetchOrdersOverStock().catch(() => null))?.get(orderId) ?? null) : null);
      setEvents(ev);
      setAttachments(at);
      setLoadError(null);
      setCheck(await comprobacion(o, profile));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [orderId, profile]);

  useEffect(() => {
    void recarga();
    try {
      return onOrdersChanged(() => void recarga());
    } catch {
      return undefined;
    }
  }, [recarga]);

  /** Una acción: deshabilita, llama, recarga; si la base la rechaza, la ficha enseña su mensaje. */
  const ejecuta = (accion: () => Promise<unknown>) => {
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        await accion();
        await recarga();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    })();
  };

  const adjunta = async (kind: AttachmentKind, file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await uploadOrderAttachment({ orderId, kind, name: file.name, bytes });
  };

  if (loadError) return <p role="alert">{loadError}</p>;
  if (!order) return <p role="status">{ORDER_DETAIL_TEXTS.loading}</p>;

  return (
    <OrderDetail
      order={order}
      ownOrgName={profile.orgName}
      events={events}
      attachments={attachments}
      check={check}
      overStock={overStock}
      busy={busy}
      error={error}
      onBack={onBack}
      onSaveNumber={(field, value) => ejecuta(() => setOrderNumber(orderId, field, value))}
      onDeliver={() => ejecuta(() => setOrderStatus(orderId, 'ENTREGADO'))}
      onCancel={() => ejecuta(() => setOrderStatus(orderId, 'CANCELADO'))}
      onReturn={(numero, file) =>
        ejecuta(async () => {
          // P-2b: primero el documento (la base exige que exista), después el estado con su número.
          await adjunta('DEVOLUCION', file);
          await setOrderStatus(orderId, 'DEVUELTO', numero);
        })
      }
      onAttach={(kind, file) => ejecuta(() => adjunta(kind, file))}
      onVoid={(att) => ejecuta(() => voidOrderAttachment(att.id))}
      onDownload={(att) =>
        ejecuta(async () => {
          const blob = await downloadOrderAttachment(att, orderId);
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = att.meta?.name ?? 'documento';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        })
      }
    />
  );
}

/** I-K8 y T-13 para el proveedor de un pedido directo; `none` en los demás casos. */
async function comprobacion(o: Order, profile: MemberProfile): Promise<OrderCheckView> {
  if (o.origin !== 'DIRECTO' || o.role !== 'PROVEEDOR' || !o.circleId) return { state: 'none' };
  const keyPair = currentKeyPair();
  if (!keyPair) return { state: 'unavailable' };
  try {
    const k = await loadCircleKeyring(supabase, { circleId: o.circleId, me: { memberId: profile.id, orgId: profile.orgId, keyPair } });
    const claves = new Map<number, CircleKey>([...k.held].map(([v, h]) => [v, h.key]));
    const r = await checkDirectOrderForSupplier(o, profile.id, (_c, v) => claves.get(v) ?? null);
    if (r === 'ilegible') return { state: 'unreadable' };
    return r ? { state: 'done', result: r } : { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}
