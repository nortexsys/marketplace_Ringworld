/**
 * Criptografía de los pedidos (`add-purchase-orders` §2; design §4 y §6; ADR-003 D-12, ADR-005 D-9).
 *
 * Tres piezas, todas en el navegador; la base no descifra nada:
 *
 * 1. **Adjuntos** (T-41, I-8). Cada fichero lleva su propia CEK (AES-256-GCM), envuelta para los destinatarios del
 *    pedido con `wrapCekFor`. El objeto que se sube es `iv (12) ‖ cifrado+etiqueta`; nombre y tipo van aparte, en
 *    `meta_ciphertext`, cifrados con la misma CEK y otro IV. Los dos cifrados llevan como AAD la ruta del objeto
 *    (`{pedido}/{uuid}`) con una etiqueta distinta para cada uno: un servidor que cambie un fichero de pedido, o
 *    cambie el fichero por sus metadatos, hace fallar el descifrado.
 *    AAD exacta: UTF-8 de `${LABEL}|${ruta}` (`LABEL_ATTACHMENT_FILE` o `LABEL_ATTACHMENT_META`). Los
 *    metadatos en claro son el JSON `{"name":…,"type":…}` en ese orden.
 * 2. **Contenido del pedido directo**: precio, divisa y unidad tal como salen de la fila de tarifa descifrada, y una
 *    nota opcional de quien pide. Sin transporte ni plazo (design §4).
 * 3. **Comprobación del proveedor** (I-K8) y **frescura** (T-13): el navegador del proveedor compara el precio del
 *    pedido con la copia de la fila, y la marca de esa copia con la que recuerda haber escrito.
 *
 * Escrito por Claude Code (Opus 5.5) a mano; contrato en `order-crypto.test.ts` (Sonnet 5.5).
 */

import { timestampToMicros, type Price } from './circle-crypto';
import { IV_BYTES } from './crypto';

// ── Adjuntos ─────────────────────────────────────────────────────────────────────────────────────────────────

/** 10 MB: el máximo de un adjunto en claro (§10 Q-3). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Lo que el cifrado añade al fichero: IV (12) y etiqueta de GCM (16). */
export const ATTACHMENT_OVERHEAD_BYTES = 28;

export const ATTACHMENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export const LABEL_ATTACHMENT_FILE = 'ringworld/order-attachment-file/v1';
export const LABEL_ATTACHMENT_META = 'ringworld/order-attachment-meta/v1';

export interface AttachmentMeta {
  name: string;
  type: AttachmentType;
}

export interface EncryptedAttachment {
  /** Lo que se sube al bucket: `iv ‖ cifrado+etiqueta`. */
  body: Uint8Array;
  metaCiphertext: Uint8Array;
  metaIv: Uint8Array;
}

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function buf(b: Uint8Array): ArrayBuffer {
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

function aad(label: string, path: string): ArrayBuffer {
  return buf(enc.encode(`${label}|${path}`));
}

function empieza(bytes: Uint8Array, firma: number[]): boolean {
  return bytes.length >= firma.length && firma.every((b, i) => bytes[i] === b);
}

/**
 * El tipo real del fichero por sus primeros bytes (PDF `%PDF-`, PNG, JPEG `FF D8 FF`), o `null`. No se fía de la
 * extensión ni del `type` que da el navegador.
 */
export function sniffAttachmentType(bytes: Uint8Array): AttachmentType | null {
  if (empieza(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (empieza(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (empieza(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}

/**
 * Antes de cifrar (§10 Q-3): `null` si el fichero vale; si no, el motivo en castellano para la pantalla. Rechaza
 * vacío, más de `MAX_ATTACHMENT_BYTES` y todo lo que no sea PDF, PNG o JPG por sus bytes.
 */
export function checkAttachment(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return 'El fichero está vacío.';
  if (bytes.length > MAX_ATTACHMENT_BYTES) return 'El fichero pasa de 10 MB.';
  if (!sniffAttachmentType(bytes)) return 'Solo se admiten PDF, PNG o JPG.';
  return null;
}

/** La ruta de un objeto: `{pedido}/{uuid}` en minúsculas. Lanza si alguno no es un UUID. */
export function attachmentPath(orderId: string, objectId: string): string {
  const a = orderId.toLowerCase();
  const b = objectId.toLowerCase();
  if (!UUID.test(a) || !UUID.test(b)) throw new Error('La ruta de un adjunto es {pedido}/{uuid}.');
  return `${a}/${b}`;
}

/** Cifra fichero y metadatos con `cek` (una CEK nueva por fichero, de `generateCek`). */
export async function encryptAttachment(
  bytes: Uint8Array,
  meta: AttachmentMeta,
  path: string,
  cek: CryptoKey,
): Promise<EncryptedAttachment> {
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(meta.type)) throw new Error('Tipo de adjunto no admitido.');
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(LABEL_ATTACHMENT_FILE, path) }, cek, buf(bytes)),
  );
  const body = new Uint8Array(IV_BYTES + ct.length);
  body.set(iv);
  body.set(ct, IV_BYTES);
  const metaIv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const metaPlano = enc.encode(JSON.stringify({ name: meta.name, type: meta.type }));
  const metaCiphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: metaIv, additionalData: aad(LABEL_ATTACHMENT_META, path) },
      cek,
      buf(metaPlano),
    ),
  );
  return { body, metaCiphertext, metaIv };
}

/** Descifra el cuerpo descargado. Lanza si no abre (clave, ruta o bytes cambiados). */
export async function decryptAttachment(body: Uint8Array, path: string, cek: CryptoKey): Promise<Uint8Array> {
  if (body.length < ATTACHMENT_OVERHEAD_BYTES) throw new Error('El adjunto cifrado está incompleto.');
  const plano = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: buf(body.subarray(0, IV_BYTES)), additionalData: aad(LABEL_ATTACHMENT_FILE, path) },
    cek,
    buf(body.subarray(IV_BYTES)),
  );
  return new Uint8Array(plano);
}

/** Descifra los metadatos. Lanza si no abren o no tienen la forma de `AttachmentMeta`. */
export async function decryptAttachmentMeta(
  ciphertext: Uint8Array,
  iv: Uint8Array,
  path: string,
  cek: CryptoKey,
): Promise<AttachmentMeta> {
  const plano = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: buf(iv), additionalData: aad(LABEL_ATTACHMENT_META, path) },
    cek,
    buf(ciphertext),
  );
  const v = JSON.parse(dec.decode(plano)) as Partial<AttachmentMeta> | null;
  if (
    !v || typeof v !== 'object' || typeof v.name !== 'string' ||
    !(ATTACHMENT_TYPES as readonly string[]).includes(v.type as string)
  ) {
    throw new Error('Los metadatos del adjunto no tienen la forma esperada.');
  }
  return { name: v.name, type: v.type as AttachmentType };
}

// ── Contenido del pedido directo ────────────────────────────────────────────────────────────────────────────

export interface DirectOrderContent {
  kind: 'PEDIDO_DIRECTO';
  price: Price;
  notes: string | null;
}

/** El contenido que se cifra con la CEK del pedido. La nota se recorta; vacía queda `null`. */
export function buildDirectOrderContent(price: Price, notes?: string | null): DirectOrderContent {
  const nota = (notes ?? '').trim();
  return {
    kind: 'PEDIDO_DIRECTO',
    price: { amount: price.amount, currency: price.currency, unit: price.unit },
    notes: nota || null,
  };
}

/** Valida lo descifrado. Lanza si no es un `DirectOrderContent`. */
export function parseDirectOrderContent(value: unknown): DirectOrderContent {
  const v = value as { kind?: unknown; price?: Partial<Record<keyof Price, unknown>> | null; notes?: unknown } | null;
  const p = v?.price;
  if (
    !v || typeof v !== 'object' || v.kind !== 'PEDIDO_DIRECTO' || !p || typeof p !== 'object' ||
    typeof p.amount !== 'string' || typeof p.currency !== 'string' || typeof p.unit !== 'string' ||
    !(v.notes === null || typeof v.notes === 'string')
  ) {
    throw new Error('El contenido no es el de un pedido directo.');
  }
  return {
    kind: 'PEDIDO_DIRECTO',
    price: { amount: p.amount, currency: p.currency, unit: p.unit },
    notes: v.notes as string | null,
  };
}

// ── Comprobación del proveedor ──────────────────────────────────────────────────────────────────────────────

export type Freshness = 'ok' | 'anterior' | 'sin-registro';

export interface SupplierCheck {
  /** I-K8: el precio del pedido es el de la copia de la fila (importe, divisa y unidad). */
  matches: boolean;
  /** T-13: `anterior` si la copia es anterior a la marca recordada y esa marca es anterior al pedido. */
  freshness: Freshness;
}

/**
 * Pura. `rowUpdatedAt`, `orderCreatedAt` y `rememberedUpdatedAt` son marcas de la base (ISO de PostgREST); se
 * comparan en microsegundos (`timestampToMicros`). `rememberedUpdatedAt = null`: sin registro en este dispositivo.
 */
export function checkDirectOrder(a: {
  orderPrice: Price;
  rowPrice: Price;
  rowUpdatedAt: string;
  orderCreatedAt: string;
  rememberedUpdatedAt: string | null;
}): SupplierCheck {
  const matches =
    a.orderPrice.amount === a.rowPrice.amount &&
    a.orderPrice.currency === a.rowPrice.currency &&
    a.orderPrice.unit === a.rowPrice.unit;
  if (a.rememberedUpdatedAt === null) return { matches, freshness: 'sin-registro' };
  const fila = timestampToMicros(a.rowUpdatedAt);
  const recordada = timestampToMicros(a.rememberedUpdatedAt);
  const pedido = timestampToMicros(a.orderCreatedAt);
  return { matches, freshness: fila < recordada && recordada < pedido ? 'anterior' : 'ok' };
}
