/**
 * Registro local de frescura de precios (`add-purchase-orders` 2.2; design §4; ADR-005 §14 E-7; T-13, A-2).
 *
 * Al escribir precios en un círculo, el navegador guarda en IndexedDB, por miembro,
 * `(circle_id, part_key, brand_key) → updated_at` de la última escritura. Al abrir un pedido directo, el proveedor
 * compara la marca de la copia de la fila con la que recuerda (`checkDirectOrder`).
 *
 * El registro solo avanza: escribir una marca anterior a la guardada no la cambia. Sin IndexedDB (o en otro
 * dispositivo) no hay registro y la ficha lo dice.
 *
 * Escrito por Claude Code (Opus 5.5) a mano; contrato en `price-freshness.test.ts` (Sonnet 5.5).
 */

import { timestampToMicros } from './circle-crypto';

export const FRESHNESS_DB = 'ringworld-price-freshness';

export interface PriceWriteKey {
  partKey: string;
  brandKey: string;
}

const STORE = 'writes';

function abrir(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(FRESHNESS_DB, 1);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

function clave(memberId: string, circleId: string, k: PriceWriteKey): string {
  return JSON.stringify([memberId, circleId, k.partKey, k.brandKey]);
}

function terminar(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Guarda la marca `updatedAt` (ISO de la base) para cada fila escrita. Sin IndexedDB, no hace nada. */
export async function recordPriceWrites(
  memberId: string,
  circleId: string,
  rows: PriceWriteKey[],
  updatedAt: string,
): Promise<void> {
  if (rows.length === 0) return;
  const nueva = timestampToMicros(updatedAt);
  const db = await abrir();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const r of rows) {
      const k = clave(memberId, circleId, r);
      const get = store.get(k);
      get.onsuccess = () => {
        const vieja = get.result as string | undefined;
        // Solo avanza: una escritura con marca anterior no borra lo que se recuerda (T-13).
        if (vieja === undefined || timestampToMicros(vieja) < nueva) store.put(updatedAt, k);
      };
    }
    await terminar(tx);
  } finally {
    db.close();
  }
}

/** La última marca recordada para esa fila, o `null` si no hay registro (o no hay IndexedDB). */
export async function rememberedPriceWrite(
  memberId: string,
  circleId: string,
  key: PriceWriteKey,
): Promise<string | null> {
  const db = await abrir();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(clave(memberId, circleId, key));
    const valor = await new Promise<unknown>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return typeof valor === 'string' ? valor : null;
  } finally {
    db.close();
  }
}
