import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCircleKeyring } from '../../lib/circle-keyring';
import { currentKeyPair } from '../../lib/keys';
import {
  checkDirectOrderForSupplier,
  fetchOrders,
  fetchOrdersOverStock,
  fetchOrdersUnseenIds,
  markOrdersSeen,
  type Order,
  type OrderOverStock,
} from '../../lib/orders';
import { onOrdersChanged } from '../../lib/realtime';
import type { MemberProfile } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import type { CircleKey } from '../../lib/circle-crypto';
import { OrdersList } from './OrdersList';

/**
 * PED-01 · Pedidos: el montaje, a mano (`add-purchase-orders` 4.1). Carga los pedidos, sabe cuáles son nuevos
 * ANTES de marcar la visita (el aviso del menú vuelve a cero), recarga con Realtime y calcula qué pedidos directos
 * marca el navegador del proveedor (I-K8, T-13). Lo que se pinta lo escribe `OrdersList` (el Coder).
 *
 * `onOpen` abre la ficha (4.2); `onSeen` avisa al menú de que la visita se ha marcado.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export function OrdersPage({
  profile,
  onOpen,
  onSeen,
  initialQuery = null,
}: {
  profile: MemberProfile;
  onOpen: (orderId: string) => void;
  onSeen?: () => void;
  /** Lo que VERA deja en el buscador (`vera-orders#3`); cambiarlo remonta la lista con esa búsqueda. */
  initialQuery?: string | null;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(new Set());
  const [flaggedIds, setFlaggedIds] = useState<ReadonlySet<string>>(new Set());
  const [overStock, setOverStock] = useState<ReadonlyMap<string, OrderOverStock>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const vistos = useRef(new Set<string>());

  const recarga = useCallback(async () => {
    try {
      const [lista, nuevos, sobreStock] = await Promise.all([
        fetchOrders(profile.orgId),
        fetchOrdersUnseenIds(),
        // El aviso de stock no debe tumbar la lista: si falla, la lista sale sin él.
        fetchOrdersOverStock().catch(() => new Map<string, OrderOverStock>()),
      ]);
      // Lo que ya se marcó como nuevo en esta visita sigue marcado hasta salir de Pedidos.
      for (const id of nuevos) vistos.current.add(id);
      setOrders(lista);
      setOverStock(sobreStock);
      setNewIds(new Set(vistos.current));
      setError(null);
      await markOrdersSeen();
      onSeen?.();
      setFlaggedIds(await marcados(lista, profile));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [profile, onSeen]);

  useEffect(() => {
    void recarga();
    return onOrdersChanged(() => void recarga());
  }, [recarga]);

  return (
    <OrdersList
      key={initialQuery ?? ''}
      initialQuery={initialQuery ?? ''}
      orders={orders}
      newIds={newIds}
      flaggedIds={flaggedIds}
      overStock={overStock}
      loading={loading}
      error={error}
      onOpen={onOpen}
    />
  );
}

/** Los pedidos directos en los que soy proveedor y mi navegador ve un precio que no cuadra, una copia anterior o un contenido que no abre. */
async function marcados(orders: Order[], profile: MemberProfile): Promise<Set<string>> {
  const keyPair = currentKeyPair();
  const directos = orders.filter((o) => o.origin === 'DIRECTO' && o.role === 'PROVEEDOR' && o.circleId);
  if (!keyPair || directos.length === 0) return new Set();
  const me = { memberId: profile.id, orgId: profile.orgId, keyPair };
  const llaveros = new Map<string, Map<number, CircleKey>>();
  for (const circleId of new Set(directos.map((o) => o.circleId!))) {
    try {
      const k = await loadCircleKeyring(supabase, { circleId, me });
      llaveros.set(circleId, new Map([...k.held].map(([v, h]) => [v, h.key])));
    } catch {
      llaveros.set(circleId, new Map());
    }
  }
  const salida = new Set<string>();
  for (const o of directos) {
    try {
      const r = await checkDirectOrderForSupplier(o, profile.id, (c, v) => llaveros.get(c)?.get(v) ?? null);
      if (r === 'ilegible' || (r && (!r.matches || r.freshness === 'anterior'))) salida.add(o.id);
    } catch {
      // Sin poder comprobar no se marca aquí: la ficha dice que no se pudo comprobar.
    }
  }
  return salida;
}
