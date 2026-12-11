/**
 * Las tarifas de círculo contra la base (ADR-005 D-2, D-4, D-6 y §14; RPC de la `0088`; tarea 2.2 de
 * `add-trade-circles`). Todo cifrado aquí, en el navegador: a Supabase solo le llegan ids, referencia y
 * marca (en claro por diseño, §14 E-1), la versión, la marca de tiempo que la propia base dio, el
 * compromiso de la CK y los textos cifrados (I-K1). Solo por `rpc`: las tablas no se escriben directas.
 *
 * Un `{ error }` de la base lanza siempre. Un lote que falla corta los siguientes: la tarifa queda a
 * medias, pero lo escrito es correcto y se puede repetir (la RPC hace `on conflict … do update`).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type CircleKey,
  CircleKeyCommitmentError,
  CircleKeyUnwrapError,
  type Price,
  type WrapContext,
  type WrappedCircleKey,
  commitCircleKey,
  createCircleKeyBytes,
  importCircleKey,
  priceEncryptor,
  timestampToMicros,
  unwrapCircleKey,
  wrapCircleKey,
} from './circle-crypto';
import { type SessionKeyPair, toHex } from './crypto';
import { recordPriceWrites } from './price-freshness';

/** F-290: la `0088` rechaza más de 5.000 filas por llamada. */
export const WRITE_BATCH = 5000;

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = args === undefined ? await client.rpc(nombre) : await client.rpc(nombre, args);
  if (error) throw new Error(`${nombre}: ${error.message}`, { cause: error });
  return data as T;
}

/**
 * Sube filas de la tarifa de mi empresa en un círculo, con la versión de `ck`.
 *
 * La marca de tiempo la da la base (`circle_price_stamp`, D-4) y entra en la AAD, así que se pide antes
 * de cifrar y una sola vez: todas las filas de la subida llevan la misma. Devuelve lo que la base dice
 * haber escrito, sumado por lotes.
 */
export async function uploadCirclePrices(
  client: SupabaseClient,
  ck: CircleKey,
  a: {
    circleId: string;
    ownerOrgId: string;
    rows: { partKey: string; brandKey: string; price: Price }[];
    /** Quien escribe: con él, el navegador recuerda la marca de cada fila (T-13, `price-freshness.ts`). */
    memberId?: string;
  },
): Promise<number> {
  if (a.circleId !== ck.circleId) {
    throw new Error(`La tarifa es del círculo ${a.circleId} y la clave, del ${ck.circleId}.`);
  }
  if (a.rows.length === 0) return 0;

  const marca = await rpc<string>(client, 'circle_price_stamp');
  if (typeof marca !== 'string') throw new Error('circle_price_stamp no devolvió una marca de tiempo.');
  const cifra = await priceEncryptor(ck, {
    circleId: a.circleId,
    ownerOrgId: a.ownerOrgId,
    keyVersion: ck.version,
    updatedAtMicros: timestampToMicros(marca),
  });

  let total = 0;
  for (let desde = 0; desde < a.rows.length; desde += WRITE_BATCH) {
    const lote = a.rows.slice(desde, desde + WRITE_BATCH);
    const p_rows = [];
    for (const f of lote) {
      const e = await cifra(f.partKey, f.brandKey, f.price);
      p_rows.push({ part_key: f.partKey, brand_key: f.brandKey, ciphertext: toHex(e.ciphertext), iv: toHex(e.iv) });
    }
    const escritas = await rpc<number>(client, 'write_circle_prices', {
      p_circle_id: a.circleId,
      p_key_version: ck.version,
      p_updated_at: marca,
      p_rows,
    });
    total += Number(escritas ?? 0);
  }
  if (a.memberId) {
    // add-purchase-orders 2.2: el registro local con el que el proveedor detecta una copia anterior al pedido.
    await recordPriceWrites(a.memberId, a.circleId, a.rows, marca);
  }
  return total;
}

/**
 * Rota la clave del círculo a `newVersion` (D-6, paso 1): genera la CK, su compromiso y una envoltura por
 * destinatario, y lo manda todo de una vez. Si la base lo rechaza (otro navegador rotó antes), lanza y la
 * CK generada se pierde: hay que tomar la que quedó.
 */
export async function rotateCircleKey(
  client: SupabaseClient,
  a: { circleId: string; newVersion: number; recipients: { memberId: string; publicKey: Uint8Array }[] },
): Promise<CircleKey> {
  const raw = createCircleKeyBytes();
  try {
    const compromiso = await commitCircleKey(raw);
    const p_wraps = [];
    for (const r of a.recipients) {
      const w = await wrapCircleKey(raw, {
        circleId: a.circleId,
        version: a.newVersion,
        recipientMemberId: r.memberId,
        recipientPublicKey: r.publicKey,
      });
      p_wraps.push({
        member_id: r.memberId,
        public_key: toHex(r.publicKey),
        wrapped_key: toHex(w.wrappedKey),
        wrap_iv: toHex(w.wrapIv),
        ephemeral_public_key: toHex(w.ephemeralPublicKey),
      });
    }
    const ck = await importCircleKey(raw, a.circleId, a.newVersion);
    await rpc(client, 'rotate_circle_key', {
      p_circle_id: a.circleId,
      p_new_version: a.newVersion,
      p_commitment: toHex(compromiso),
      p_wraps,
    });
    return ck;
  } finally {
    raw.fill(0);
  }
}

/**
 * Abre mi envoltura de una versión del círculo. Si no abre o trae otra clave (I-K12), la anula con
 * `reject_circle_wrap` y devuelve `null`: vuelvo a estar pendiente y otro navegador me la reenvía (D-2,
 * D-3). Un fallo propio (una privada que no sirve) se propaga sin anular nada: borrar una envoltura buena
 * dejaría a la persona sin clave.
 */
export async function openCircleKeyOrReject(
  client: SupabaseClient,
  a: { wrap: WrappedCircleKey; ctx: WrapContext; keyPair: SessionKeyPair; commitment: Uint8Array },
): Promise<CircleKey | null> {
  try {
    return await unwrapCircleKey(a.wrap, a.ctx, a.keyPair, a.commitment);
  } catch (e) {
    if (!(e instanceof CircleKeyUnwrapError) && !(e instanceof CircleKeyCommitmentError)) throw e;
    await rpc(client, 'reject_circle_wrap', { p_circle_id: a.ctx.circleId, p_version: a.ctx.version });
    return null;
  }
}
