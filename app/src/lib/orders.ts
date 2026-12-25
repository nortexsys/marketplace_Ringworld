/**
 * Capa de datos de los pedidos (`add-purchase-orders` §4; design §1-§7; spec `purchase-orders`).
 *
 * La base guarda los pedidos con sus metadatos en claro y el contenido comercial cifrado (ADR-003 D-9, P-1). Esta
 * capa trae las filas que RLS deja ver (`app.order_access`), descifra el contenido con la clave del miembro y lo
 * convierte en columnas: precio unitario, divisa e importe. Las escrituras van SOLO por funciones de la base
 * (`set_order_status`, `set_order_number`, `create_direct_order`, `add_order_attachment`): `authenticated` no
 * escribe en ninguna tabla de pedidos (T-22).
 *
 * ⚠ VERA no usa `fetchOrders` con contenido: usa `orderMetadataRows`, que no descifra (T-45).
 *
 * Escrito por Claude Code (Opus 5.5) a mano; las pantallas que lo usan las genera el arnés.
 */

import { supabase } from './supabase';
import { currentKeyPair, fetchOrgRecipients } from './keys';
import {
  decryptContent,
  encryptContent,
  fromBytea,
  generateCek,
  toHex,
  unwrapCek,
  wrapCekFor,
  type SessionKeyPair,
} from './crypto';
import type { OfferContent } from './thread-detail';
import { decryptCirclePrice, timestampToMicros, type CircleKey, type Price } from './circle-crypto';
import { brandKeyOf, partKeyOf } from './partner-prices';
import { rememberedPriceWrite } from './price-freshness';
import {
  attachmentPath,
  buildDirectOrderContent,
  checkAttachment,
  checkDirectOrder,
  decryptAttachment,
  decryptAttachmentMeta,
  encryptAttachment,
  parseDirectOrderContent,
  sniffAttachmentType,
  type AttachmentMeta,
  type DirectOrderContent,
  type SupplierCheck,
} from './order-crypto';

// ── Tipos ────────────────────────────────────────────────────────────────────────────────────────────────────

export type OrderStatus = 'EN_CURSO' | 'ENTREGADO' | 'CANCELADO' | 'DEVUELTO';
export type OrderOrigin = 'OFERTA' | 'DIRECTO';
export type OrderRole = 'CLIENTE' | 'PROVEEDOR';
export type AttachmentKind = 'ORDEN_COMPRA' | 'ALBARAN_FACTURA' | 'DEVOLUCION';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  EN_CURSO: 'En curso',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  DEVUELTO: 'Devuelto',
};

export const ATTACHMENT_KIND_LABEL: Record<AttachmentKind, string> = {
  ORDEN_COMPRA: 'Orden de compra',
  ALBARAN_FACTURA: 'Albarán o factura',
  DEVOLUCION: 'Devolución',
};

/** Lo que se descifra de un pedido, sea cual sea su origen. `null` en cada campo que no lleva. */
export interface OrderTerms {
  unitPrice: number | null;
  currency: string | null;
  unit: string | null;
  leadTimeDays: number | null;
  shippingCost: number | null;
  shippingCostCurrency: string | null;
  notes: string | null;
}

export interface Order {
  id: string;
  origin: OrderOrigin;
  /** Mi papel en este pedido. */
  role: OrderRole;
  customerOrgId: string;
  supplierOrgId: string;
  /** La otra empresa. */
  counterpartyId: string;
  counterpartyName: string;
  counterpartyCountry: string;
  circleId: string | null;
  /** Nombre del círculo, o `null` si es de mercado o ya no se ve el círculo (Q-1). */
  circleName: string | null;
  partNumber: string;
  brand: string;
  quantity: number | null;
  status: OrderStatus;
  customerOrderNumber: string | null;
  shipmentNumber: string | null;
  returnNumber: string | null;
  createdAt: string;
  statusChangedAt: string;
  attachmentCount: number;
  /** Descifrado; `null` si en esta sesión no hay clave o no abre (nunca se inventa). */
  terms: OrderTerms | null;
  /** Precio unitario × cantidad, solo si las dos cifras se conocen. */
  amount: number | null;
}

// ── Lectura ──────────────────────────────────────────────────────────────────────────────────────────────────

interface OrgRow {
  id: string;
  name: string;
  country: string;
}

interface OrderRow {
  id: string;
  origin: OrderOrigin;
  customer_org_id: string;
  supplier_org_id: string;
  circle_id: string | null;
  part_number: string;
  brand: string;
  quantity: number | null;
  status: OrderStatus;
  customer_order_number: string | null;
  shipment_number: string | null;
  return_number: string | null;
  created_at: string;
  status_changed_at: string;
  content_ciphertext: string;
  content_iv: string;
  customer: OrgRow | null;
  supplier: OrgRow | null;
  order_keys: { wrapped_cek: string; wrap_iv: string; ephemeral_pubkey: string }[] | null;
  order_attachments: { count: number }[] | null;
  circle: { name: string } | null;
}

/**
 * ⚠ Las dos empresas van con la clave ajena nombrada: `orders` tiene dos FK hacia `organizations` y el embed a
 * secas da `PGRST201` (F-020). `order_keys` baja como mucho una fila: la política solo deja ver la mía.
 */
const ORDER_COLUMNS =
  'id, origin, customer_org_id, supplier_org_id, circle_id, part_number, brand, quantity, status, ' +
  'customer_order_number, shipment_number, return_number, created_at, status_changed_at, ' +
  'content_ciphertext, content_iv, ' +
  'customer:organizations!orders_customer_org_id_fkey(id, name, country), ' +
  'supplier:organizations!orders_supplier_org_id_fkey(id, name, country), ' +
  'order_keys(wrapped_cek, wrap_iv, ephemeral_pubkey), order_attachments(count), circle:circles(name)';

/** La CEK del pedido; `sin-clave` si esta sesión no tiene con qué abrirlo, `no-abre` si mi copia no abre. */
async function openOrderCek(
  row: Pick<OrderRow, 'order_keys'>,
  keyPair: SessionKeyPair | null,
): Promise<{ cek: CryptoKey } | 'sin-clave' | 'no-abre'> {
  const k = row.order_keys?.[0];
  if (!keyPair || !k) return 'sin-clave';
  try {
    const cek = await unwrapCek(
      {
        wrappedCek: fromBytea(k.wrapped_cek),
        wrapIv: fromBytea(k.wrap_iv),
        ephemeralPublicKey: fromBytea(k.ephemeral_pubkey),
      },
      keyPair,
    );
    return { cek };
  } catch {
    return 'no-abre';
  }
}

/** La CEK del pedido, o `null` si no hay clave mía o no abre. */
async function orderCek(row: Pick<OrderRow, 'order_keys'>, keyPair: SessionKeyPair | null): Promise<CryptoKey | null> {
  const r = await openOrderCek(row, keyPair);
  return typeof r === 'string' ? null : r.cek;
}

/** Convierte el contenido descifrado en condiciones. Lo que no tiene la forma esperada da `null`. */
export function termsFromContent(origin: OrderOrigin, value: unknown): OrderTerms | null {
  if (origin === 'DIRECTO') {
    let c: DirectOrderContent;
    try {
      c = parseDirectOrderContent(value);
    } catch {
      return null;
    }
    const unitPrice = Number(c.price.amount);
    return {
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
      currency: c.price.currency,
      unit: c.price.unit,
      leadTimeDays: null,
      shippingCost: null,
      shippingCostCurrency: null,
      notes: c.notes,
    };
  }
  const o = value as Partial<OfferContent> | null;
  if (!o || typeof o !== 'object' || o.kind !== 'OFERTA' || typeof o.unitPrice !== 'number' || typeof o.currency !== 'string') {
    return null;
  }
  return {
    unitPrice: o.unitPrice,
    currency: o.currency,
    unit: null,
    leadTimeDays: o.leadTimeDays ?? null,
    shippingCost: o.shippingCost ?? null,
    shippingCostCurrency: o.shippingCostCurrency ?? null,
    notes: o.notes ?? null,
  };
}

export function orderAmount(terms: OrderTerms | null, quantity: number | null): number | null {
  if (!terms || terms.unitPrice === null || quantity === null) return null;
  return Math.round(terms.unitPrice * quantity * 10000) / 10000;
}

async function toOrder(row: OrderRow, orgId: string, keyPair: SessionKeyPair | null): Promise<Order> {
  const role: OrderRole = row.customer_org_id === orgId ? 'CLIENTE' : 'PROVEEDOR';
  const other = role === 'CLIENTE' ? row.supplier : row.customer;
  let terms: OrderTerms | null = null;
  const cek = await orderCek(row, keyPair);
  if (cek) {
    try {
      terms = termsFromContent(row.origin, await decryptContent(fromBytea(row.content_ciphertext), fromBytea(row.content_iv), cek));
    } catch {
      terms = null;
    }
  }
  return {
    id: row.id,
    origin: row.origin,
    role,
    customerOrgId: row.customer_org_id,
    supplierOrgId: row.supplier_org_id,
    counterpartyId: other?.id ?? '',
    counterpartyName: other?.name ?? '—',
    counterpartyCountry: other?.country ?? '',
    circleId: row.circle_id,
    circleName: row.circle?.name ?? null,
    partNumber: row.part_number,
    brand: row.brand,
    quantity: row.quantity,
    status: row.status,
    customerOrderNumber: row.customer_order_number,
    shipmentNumber: row.shipment_number,
    returnNumber: row.return_number,
    createdAt: row.created_at,
    statusChangedAt: row.status_changed_at,
    attachmentCount: row.order_attachments?.[0]?.count ?? 0,
    terms,
    amount: orderAmount(terms, row.quantity),
  };
}

/** Todos los pedidos que ve el miembro, los más recientes primero, con el contenido descifrado si se puede. */
export async function fetchOrders(orgId: string): Promise<Order[]> {
  const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS).order('created_at', { ascending: false });
  if (error) throw error;
  const keyPair = currentKeyPair();
  return Promise.all(((data ?? []) as unknown as OrderRow[]).map((r) => toOrder(r, orgId, keyPair)));
}

/** Un pedido. Lanza «no existe» también si RLS no deja verlo: decir otra cosa ya sería filtrar. */
export async function fetchOrder(orderId: string, orgId: string): Promise<Order> {
  const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS).eq('id', orderId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Este pedido no existe o no lo puedes ver.');
  return toOrder(data as unknown as OrderRow, orgId, currentKeyPair());
}

// ── Filtro y orden (en el navegador: el precio solo existe descifrado) ──────────────────────────────────────

export type OrderSortKey = 'fecha' | 'precio' | 'importe' | 'estado' | 'empresa';

export function filterOrders(
  orders: Order[],
  f: { role?: OrderRole; status?: OrderStatus | null; query?: string },
): Order[] {
  const q = (f.query ?? '').trim().toLowerCase();
  return orders.filter(
    (o) =>
      (!f.role || o.role === f.role) &&
      (!f.status || o.status === f.status) &&
      (!q ||
        [o.partNumber, o.brand, o.counterpartyName, o.customerOrderNumber, o.shipmentNumber, o.returnNumber]
          .filter((v): v is string => !!v)
          .some((v) => v.toLowerCase().includes(q))),
  );
}

/** Orden estable; lo que no se conoce (precio sin clave) va siempre al final. */
export function sortOrders(orders: Order[], key: OrderSortKey, dir: 'asc' | 'desc' = 'desc'): Order[] {
  const valor = (o: Order): number | string | null => {
    switch (key) {
      case 'precio':
        return o.terms?.unitPrice ?? null;
      case 'importe':
        return o.amount;
      case 'estado':
        return o.status;
      case 'empresa':
        return o.counterpartyName.toLowerCase();
      default:
        return o.createdAt;
    }
  };
  const signo = dir === 'asc' ? 1 : -1;
  return [...orders].sort((a, b) => {
    const va = valor(a);
    const vb = valor(b);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    return (va < vb ? -1 : va > vb ? 1 : 0) * signo;
  });
}

/** Lo que el miembro puede hacer con el pedido según su papel y el estado (design §2). */
export function orderActions(o: Pick<Order, 'role' | 'status' | 'shipmentNumber'>): {
  canDeliver: boolean;
  canCancel: boolean;
  canReturn: boolean;
  deliverBlockedReason: string | null;
} {
  const enCurso = o.status === 'EN_CURSO';
  const proveedor = o.role === 'PROVEEDOR';
  return {
    canDeliver: enCurso && proveedor && !!o.shipmentNumber,
    canCancel: enCurso,
    canReturn: o.status === 'ENTREGADO' && proveedor,
    deliverBlockedReason: enCurso && proveedor && !o.shipmentNumber ? 'Pon antes el Envío número.' : null,
  };
}

// ── Escrituras ───────────────────────────────────────────────────────────────────────────────────────────────

export async function setOrderStatus(orderId: string, to: Exclude<OrderStatus, 'EN_CURSO'>, returnNumber?: string): Promise<void> {
  const { error } = await supabase.rpc('set_order_status', {
    p_order: orderId,
    p_to: to,
    p_return_number: returnNumber ?? null,
  });
  if (error) throw error;
}

export async function setOrderNumber(
  orderId: string,
  field: 'customer_order_number' | 'shipment_number',
  value: string,
): Promise<void> {
  const { error } = await supabase.rpc('set_order_number', { p_order: orderId, p_field: field, p_value: value });
  if (error) throw error;
}

// ── Panel y aviso ────────────────────────────────────────────────────────────────────────────────────────────

export interface OrderCount {
  role: OrderRole;
  status: OrderStatus;
  n: number;
}

export async function fetchOrderCounts(): Promise<OrderCount[]> {
  const { data, error } = await supabase.rpc('order_counts');
  if (error) throw error;
  return ((data ?? []) as { papel: OrderRole; estado: OrderStatus; n: number }[]).map((r) => ({
    role: r.papel,
    status: r.estado,
    n: Number(r.n),
  }));
}

/**
 * Un pedido en curso que, sumado en orden de llegada con los demás de su línea desde la última carga de stock,
 * supera el stock que el proveedor publica (`supplier-over-stock`, 0107). Solo lo recibe el proveedor.
 */
export interface OrderOverStock {
  orderId: string;
  partNumber: string;
  brand: string;
  /** Stock publicado en la última carga (0 si la línea ya no se publica). */
  stock: number;
  /** Lo pedido en esa línea desde la última carga, hasta este pedido incluido. */
  ordered: number;
}

export async function fetchOrdersOverStock(): Promise<Map<string, OrderOverStock>> {
  const { data, error } = await supabase.rpc('orders_over_stock');
  if (error) throw error;
  const salida = new Map<string, OrderOverStock>();
  for (const r of (data ?? []) as { order_id: string; part_number: string; brand: string; stock: number; ordered: number }[]) {
    salida.set(r.order_id, {
      orderId: r.order_id,
      partNumber: r.part_number,
      brand: r.brand,
      stock: Number(r.stock),
      ordered: Number(r.ordered),
    });
  }
  return salida;
}

/** Importes del mes en curso por papel y divisa (Panel; design §7). Solo pedidos con contenido descifrado. */
export function monthAmountsByCurrency(
  orders: Order[],
  now: Date = new Date(),
): { role: OrderRole; currency: string; amount: number; count: number }[] {
  // El mes en hora de Madrid, el mismo que nombra el Panel (`panel-orders.ts`): en UTC, entre las 00:00 y las 02:00
  // del día 1 el título diría un mes y los importes serían del anterior.
  const mesDe = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' }).format(d);
  const mes = mesDe(now);
  const sumas = new Map<string, { role: OrderRole; currency: string; amount: number; count: number }>();
  for (const o of orders) {
    if (o.status === 'CANCELADO' || o.amount === null || !o.terms?.currency) continue;
    if (mesDe(new Date(o.createdAt)) !== mes) continue;
    const clave = `${o.role}|${o.terms.currency}`;
    const s = sumas.get(clave) ?? { role: o.role, currency: o.terms.currency, amount: 0, count: 0 };
    s.amount = Math.round((s.amount + o.amount) * 10000) / 10000;
    s.count += 1;
    sumas.set(clave, s);
  }
  return [...sumas.values()].sort((a, b) => a.role.localeCompare(b.role) || a.currency.localeCompare(b.currency));
}

export async function fetchOrdersUnseen(): Promise<number> {
  const { data, error } = await supabase.rpc('orders_unseen_count');
  if (error) throw error;
  return Number(data ?? 0);
}

/** Los pedidos con cambios de la otra empresa desde mi última visita (0103). Se piden ANTES de `markOrdersSeen`. */
export async function fetchOrdersUnseenIds(): Promise<Set<string>> {
  const { data, error } = await supabase.rpc('orders_unseen_ids');
  if (error) throw error;
  return new Set(((data ?? []) as unknown[]).map((v) => (typeof v === 'string' ? v : String((v as { orders_unseen_ids?: string }).orders_unseen_ids ?? v))));
}

export async function markOrdersSeen(): Promise<void> {
  const { error } = await supabase.rpc('mark_orders_seen');
  if (error) throw error;
}

// ── Historial ────────────────────────────────────────────────────────────────────────────────────────────────

export interface OrderEvent {
  id: string;
  event: string;
  occurredAt: string;
  data: Record<string, string>;
  /** Nombre (o correo) de quien actuó, y su empresa: lo da `order_history` (0104). */
  actorName: string | null;
  actorOrgId: string | null;
  actorOrgName: string | null;
}

/** El historial del pedido, del más antiguo al más reciente (0104). */
export async function fetchOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const { data, error } = await supabase.rpc('order_history', { p_order: orderId });
  if (error) throw error;
  return ((data ?? []) as {
    id: string;
    event: string;
    occurred_at: string;
    data: Record<string, string> | null;
    actor_name: string | null;
    actor_org_id: string | null;
    actor_org_name: string | null;
  }[]).map((r) => ({
    id: r.id,
    event: r.event,
    occurredAt: r.occurred_at,
    data: r.data ?? {},
    actorName: r.actor_name,
    actorOrgId: r.actor_org_id,
    actorOrgName: r.actor_org_name,
  }));
}

/**
 * Una línea del historial, como en el aprobado: «Ana Ruiz (Rodamientos García SA) puso el Nº de pedido PO-77-118».
 * `origin` y `circleName` dicen cómo nació el pedido.
 */
export function eventLabel(
  e: Pick<OrderEvent, 'event' | 'data' | 'actorName' | 'actorOrgName'>,
  order: { origin: OrderOrigin; circleName: string | null },
): string {
  const quien = e.actorName
    ? `${e.actorName}${e.actorOrgName ? ` (${e.actorOrgName})` : ''}`
    : 'Alguien que ya no está en la plataforma';
  const hecho = (() => {
    switch (e.event) {
      case 'order.created':
        return order.origin === 'DIRECTO'
          ? `creó el pedido directo${order.circleName ? ` en «${order.circleName}»` : ''}`
          : 'aceptó la oferta y creó el pedido';
      case 'order.delivered':
        return 'marcó el pedido Entregado';
      case 'order.cancelled':
        return 'canceló el pedido';
      case 'order.returned':
        return 'registró la devolución';
      case 'order.attachment_voided':
        return e.data.kind === 'ORDEN_COMPRA' ? 'anuló una orden de compra' : 'anuló un albarán o factura';
      case 'order.attachment_added':
        return e.data.kind === 'ORDEN_COMPRA'
          ? 'adjuntó una orden de compra'
          : e.data.kind === 'DEVOLUCION'
            ? 'adjuntó un documento de devolución'
            : 'adjuntó un albarán o factura';
      case 'order.number_set': {
        const campo =
          e.data.field === 'customer_order_number'
            ? 'el Nº de pedido'
            : e.data.field === 'shipment_number'
              ? 'el Envío número'
              : 'el número de devolución';
        return `puso ${campo} ${e.data.value ?? ''}`.trimEnd();
      }
      default:
        return e.event;
    }
  })();
  return `${quien} ${hecho}`;
}

// ── Pedido directo ───────────────────────────────────────────────────────────────────────────────────────────

/** La fila de tarifa tal como la sirve la base (hex sin `\x` y marca ISO), y su precio ya descifrado. */
export interface PriceRowCopy {
  ciphertextHex: string;
  ivHex: string;
  keyVersion: number;
  updatedAt: string;
  price: Price;
}

/**
 * Pide una línea de una socia al precio de su tarifa en el círculo (design §4). Cifra el precio tal como sale de
 * la fila y la nota; la clave va a mi empresa (según su ámbito) y a toda la proveedora, como un primer contacto.
 * `clientRequestId` lo genera la pantalla una vez por intento: reintentar con el mismo devuelve el mismo pedido.
 */
export async function createDirectOrder(a: {
  lineId: string;
  circleId: string;
  ownOrgId: string;
  supplierOrgId: string;
  quantity: number;
  row: PriceRowCopy;
  notes?: string | null;
  customerOrderNumber?: string | null;
  clientRequestId: string;
}): Promise<string> {
  if (!Number.isInteger(a.quantity) || a.quantity <= 0) throw new Error('La cantidad es un entero mayor que cero.');
  if (!currentKeyPair()) {
    throw new Error('Tu clave de cifrado no está lista en esta sesión. Vuelve a entrar antes de pedir.');
  }
  const [propias, proveedora] = await Promise.all([fetchOrgRecipients(a.ownOrgId), fetchOrgRecipients(a.supplierOrgId)]);
  const destinatarios = [...propias, ...proveedora];
  const sinClave = destinatarios.filter((d) => d.publicKey === null);
  if (sinClave.length > 0) {
    throw new Error(
      `No se puede cifrar todavía: ${sinClave.length} ${
        sinClave.length === 1 ? 'destinatario no ha' : 'destinatarios no han'
      } publicado su clave pública. Tienen que entrar una vez en la aplicación.`,
    );
  }
  if (proveedora.length === 0) throw new Error('Esa empresa no tiene miembros a los que hacer llegar el pedido.');

  const cek = await generateCek();
  const { ciphertext, iv } = await encryptContent(buildDirectOrderContent(a.row.price, a.notes), cek);
  const claves = await Promise.all(
    destinatarios.map(async (d) => {
      const w = await wrapCekFor(cek, d.publicKey!);
      return {
        member_id: d.memberId,
        wrapped_cek: toHex(w.wrappedCek),
        wrap_iv: toHex(w.wrapIv),
        ephemeral_pubkey: toHex(w.ephemeralPublicKey),
      };
    }),
  );

  const { data, error } = await supabase.rpc('create_direct_order', {
    p_line_id: a.lineId,
    p_circle_id: a.circleId,
    p_quantity: a.quantity,
    p_client_request_id: a.clientRequestId,
    p_price_row_ciphertext: a.row.ciphertextHex,
    p_price_row_iv: a.row.ivHex,
    p_price_row_key_version: a.row.keyVersion,
    p_price_row_updated_at: a.row.updatedAt,
    p_ciphertext: toHex(ciphertext),
    p_iv: toHex(iv),
    p_keys: claves,
    p_customer_order_number: a.customerOrderNumber?.trim() || null,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('La base no devolvió el pedido.');
  return data;
}

/**
 * La comprobación del proveedor sobre un pedido directo (I-K8 y T-13; design §4). La hace el navegador de un
 * miembro de la proveedora: descifra la copia de la fila con la CK de esa versión (`keyFor`) y la compara con el
 * precio del pedido; la frescura sale del registro local de lo que este miembro escribió.
 *
 * Devuelve `null` si no se puede comprobar en esta sesión (sin clave del pedido o sin la CK de esa versión): la
 * ficha lo dice, no lo da por bueno. Un contenido que se abre y no lleva un precio completo no coincide con
 * ninguna tarifa, y eso no necesita la CK. `ilegible`: hay una clave del pedido para mí y no abre.
 */
export async function checkDirectOrderForSupplier(
  order: Pick<Order, 'id' | 'origin' | 'role' | 'circleId' | 'partNumber' | 'brand' | 'supplierOrgId' | 'createdAt'>,
  memberId: string,
  keyFor: (circleId: string, version: number) => CircleKey | null,
): Promise<SupplierCheck | 'ilegible' | null> {
  if (order.origin !== 'DIRECTO' || order.role !== 'PROVEEDOR' || !order.circleId) return null;
  const { data, error } = await supabase
    .from('orders')
    .select('content_ciphertext, content_iv, price_row_ciphertext, price_row_iv, price_row_key_version, price_row_updated_at, order_keys(wrapped_cek, wrap_iv, ephemeral_pubkey)')
    .eq('id', order.id)
    .maybeSingle();
  if (error) throw error;
  const r = data as unknown as {
    content_ciphertext: string;
    content_iv: string;
    price_row_ciphertext: string | null;
    price_row_iv: string | null;
    price_row_key_version: number | null;
    price_row_updated_at: string | null;
    order_keys: OrderRow['order_keys'];
  } | null;
  if (!r || !r.price_row_ciphertext || !r.price_row_iv || r.price_row_key_version === null || !r.price_row_updated_at) {
    return null;
  }
  const ck = keyFor(order.circleId, r.price_row_key_version);
  const abierta = await openOrderCek(r, currentKeyPair());
  if (abierta === 'sin-clave') return null;
  if (abierta === 'no-abre') return 'ilegible';

  // El precio del pedido, tal como lo cifró quien pidió (no el redondeo numérico de `terms`).
  let contenido: DirectOrderContent;
  try {
    contenido = parseDirectOrderContent(
      await decryptContent(fromBytea(r.content_ciphertext), fromBytea(r.content_iv), abierta.cek),
    );
  } catch {
    return { matches: false, freshness: 'ok' };
  }
  const { amount, currency, unit } = contenido.price;
  if (!amount.trim() || !Number.isFinite(Number(amount)) || !currency.trim() || !unit.trim()) {
    return { matches: false, freshness: 'ok' };
  }
  if (!ck) return null;

  const partKey = partKeyOf(order.partNumber);
  const brandKey = brandKeyOf(order.brand);
  let rowPrice: Price;
  try {
    rowPrice = await decryptCirclePrice(
      ck,
      {
        partKey,
        brandKey,
        circleId: order.circleId,
        ownerOrgId: order.supplierOrgId,
        keyVersion: r.price_row_key_version,
        updatedAtMicros: timestampToMicros(r.price_row_updated_at),
      },
      { ciphertext: fromBytea(r.price_row_ciphertext), iv: fromBytea(r.price_row_iv) },
    );
  } catch {
    // La copia no abre con su contexto: no es un precio de esta tarifa. Se marca como no coincidente.
    return { matches: false, freshness: 'ok' };
  }
  const remembered = await rememberedPriceWrite(memberId, order.circleId, { partKey, brandKey });
  return checkDirectOrder({
    orderPrice: contenido.price,
    rowPrice,
    rowUpdatedAt: r.price_row_updated_at,
    orderCreatedAt: order.createdAt,
    rememberedUpdatedAt: remembered,
  });
}

// ── Adjuntos ─────────────────────────────────────────────────────────────────────────────────────────────────

export const ATTACHMENTS_BUCKET = 'order-attachments';

export interface OrderAttachment {
  id: string;
  kind: AttachmentKind;
  storagePath: string;
  byteSize: number | null;
  createdAt: string;
  /** Cuándo se anuló (0105); `null` si sigue vigente. El fichero no se borra. */
  voidedAt: string | null;
  /** Nombre y tipo descifrados; `null` sin clave. */
  meta: AttachmentMeta | null;
}

interface AttachmentRow {
  id: string;
  kind: AttachmentKind;
  storage_path: string;
  byte_size: number | null;
  created_at: string;
  voided_at: string | null;
  meta_ciphertext: string;
  meta_iv: string;
  order_attachment_keys: { wrapped_cek: string; wrap_iv: string; ephemeral_pubkey: string }[] | null;
}

const ATTACHMENT_COLUMNS =
  'id, kind, storage_path, byte_size, created_at, voided_at, meta_ciphertext, meta_iv, ' +
  'order_attachment_keys(wrapped_cek, wrap_iv, ephemeral_pubkey)';

async function attachmentCek(row: AttachmentRow, keyPair: SessionKeyPair | null): Promise<CryptoKey | null> {
  return orderCek({ order_keys: row.order_attachment_keys }, keyPair);
}

export async function fetchOrderAttachments(orderId: string): Promise<OrderAttachment[]> {
  const { data, error } = await supabase
    .from('order_attachments')
    .select(ATTACHMENT_COLUMNS)
    .eq('order_id', orderId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const keyPair = currentKeyPair();
  return Promise.all(
    ((data ?? []) as unknown as AttachmentRow[]).map(async (r) => {
      let meta: AttachmentMeta | null = null;
      const cek = await attachmentCek(r, keyPair);
      if (cek) {
        try {
          meta = await decryptAttachmentMeta(fromBytea(r.meta_ciphertext), fromBytea(r.meta_iv), r.storage_path, cek);
        } catch {
          meta = null;
        }
      }
      return {
        id: r.id,
        kind: r.kind,
        storagePath: r.storage_path,
        byteSize: r.byte_size,
        createdAt: r.created_at,
        voidedAt: r.voided_at ?? null,
        meta,
      };
    }),
  );
}

/**
 * Anula un adjunto (0105; C5 del PO, 13-dic): queda tachado y en el historial, el fichero no se borra. La base
 * comprueba que anula la empresa que lo subió y que no es el documento de devolución.
 */
export async function voidOrderAttachment(attachmentId: string): Promise<void> {
  const { error } = await supabase.rpc('void_order_attachment', { p_attachment: attachmentId });
  if (error) throw error;
}

/** Qué tipos de adjunto sube cada parte (order-attachments). */
export function attachmentKindsFor(role: OrderRole): AttachmentKind[] {
  return role === 'CLIENTE' ? ['ORDEN_COMPRA'] : ['ALBARAN_FACTURA', 'DEVOLUCION'];
}

/**
 * Cifra y sube un fichero al pedido y lo registra. Comprueba formato y tamaño ANTES de cifrar (§10 Q-3); la
 * clave del fichero va a los mismos destinatarios que la del pedido (`order_recipients`).
 */
export async function uploadOrderAttachment(a: {
  orderId: string;
  kind: AttachmentKind;
  name: string;
  bytes: Uint8Array;
}): Promise<string> {
  const motivo = checkAttachment(a.bytes);
  if (motivo) throw new Error(motivo);
  const type = sniffAttachmentType(a.bytes)!;
  if (!currentKeyPair()) throw new Error('Tu clave de cifrado no está lista en esta sesión. Vuelve a entrar.');

  const destinatarios = await fetchOrderRecipients(a.orderId);
  const sinClave = destinatarios.filter((d) => d.publicKey === null);
  if (sinClave.length > 0 || destinatarios.length === 0) {
    throw new Error('No se puede cifrar el adjunto: algún destinatario del pedido no tiene clave pública.');
  }

  const path = attachmentPath(a.orderId, crypto.randomUUID());
  const cek = await generateCek();
  const e = await encryptAttachment(a.bytes, { name: a.name.trim() || 'documento', type }, path, cek);

  const subida = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(path, new Blob([e.body as BlobPart], { type: 'application/octet-stream' }), {
      contentType: 'application/octet-stream',
      upsert: false,
    });
  if (subida.error) throw subida.error;

  const claves = await Promise.all(
    destinatarios.map(async (d) => {
      const w = await wrapCekFor(cek, d.publicKey!);
      return {
        member_id: d.memberId,
        wrapped_cek: toHex(w.wrappedCek),
        wrap_iv: toHex(w.wrapIv),
        ephemeral_pubkey: toHex(w.ephemeralPublicKey),
      };
    }),
  );
  const { data, error } = await supabase.rpc('add_order_attachment', {
    p_order: a.orderId,
    p_kind: a.kind,
    p_object_name: path,
    p_meta_ciphertext: toHex(e.metaCiphertext),
    p_meta_iv: toHex(e.metaIv),
    p_keys: claves,
  });
  if (error) throw error;
  return data as string;
}

/** Descarga con la sesión (RLS del almacenamiento, sin URL pública) y descifra. */
export async function downloadOrderAttachment(att: OrderAttachment, orderId: string): Promise<Blob> {
  const { data: fila, error: e1 } = await supabase
    .from('order_attachments')
    .select(ATTACHMENT_COLUMNS)
    .eq('id', att.id)
    .eq('order_id', orderId)
    .maybeSingle();
  if (e1) throw e1;
  if (!fila) throw new Error('Este adjunto no existe o no lo puedes ver.');
  const cek = await attachmentCek(fila as unknown as AttachmentRow, currentKeyPair());
  if (!cek) throw new Error('No tienes la clave de este adjunto en esta sesión.');
  const { data, error } = await supabase.storage.from(ATTACHMENTS_BUCKET).download(att.storagePath);
  if (error) throw error;
  const claro = await decryptAttachment(new Uint8Array(await data.arrayBuffer()), att.storagePath, cek);
  return new Blob([claro as BlobPart], { type: att.meta?.type ?? 'application/octet-stream' });
}

/** Los destinatarios de la clave del pedido que siguen activos, con su clave pública. */
export async function fetchOrderRecipients(
  orderId: string,
): Promise<{ memberId: string; publicKey: Uint8Array | null }[]> {
  const { data, error } = await supabase.rpc('order_recipients', { p_order: orderId });
  if (error) throw error;
  return ((data ?? []) as { member_id: string; public_key: string | null }[]).map((r) => ({
    memberId: r.member_id,
    publicKey: r.public_key ? fromBytea(r.public_key) : null,
  }));
}

// ── VERA: solo metadatos (T-45) ──────────────────────────────────────────────────────────────────────────────

export interface OrderMetadataRow {
  role: OrderRole;
  counterpartyName: string;
  partNumber: string;
  brand: string;
  quantity: number | null;
  status: OrderStatus;
  customerOrderNumber: string | null;
  shipmentNumber: string | null;
  returnNumber: string | null;
  createdAt: string;
}

/** Las columnas en claro de los pedidos y nada más: ni contenido, ni claves, ni adjuntos. */
export async function orderMetadataRows(orgId: string): Promise<OrderMetadataRow[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      'customer_org_id, part_number, brand, quantity, status, customer_order_number, shipment_number, return_number, ' +
        'created_at, customer:organizations!orders_customer_org_id_fkey(name), ' +
        'supplier:organizations!orders_supplier_org_id_fkey(name)',
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as {
    customer_org_id: string;
    part_number: string;
    brand: string;
    quantity: number | null;
    status: OrderStatus;
    customer_order_number: string | null;
    shipment_number: string | null;
    return_number: string | null;
    created_at: string;
    customer: { name: string } | null;
    supplier: { name: string } | null;
  }[]).map((r) => {
    const role: OrderRole = r.customer_org_id === orgId ? 'CLIENTE' : 'PROVEEDOR';
    return {
      role,
      counterpartyName: (role === 'CLIENTE' ? r.supplier?.name : r.customer?.name) ?? '—',
      partNumber: r.part_number,
      brand: r.brand,
      quantity: r.quantity,
      status: r.status,
      customerOrderNumber: r.customer_order_number,
      shipmentNumber: r.shipment_number,
      returnNumber: r.return_number,
      createdAt: r.created_at,
    };
  });
}
