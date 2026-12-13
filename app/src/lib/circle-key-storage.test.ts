/**
 * `add-trade-circles` circle-key-versions#3 (T-01; ADR-005 D-1): la CK no es extraíble y NINGÚN almacenamiento del
 * navegador guarda sus bytes. `circle-crypto.test.ts` ya prueba `extractable = false`; aquí se espía el
 * almacenamiento durante la carga del llavero (abrir mi envoltura) y durante el uso de la CK (cifrar, descifrar,
 * subir precios): `localStorage`, `sessionStorage` e IndexedDB (con `fake-indexeddb`, de verdad). Va con ancla
 * positiva (F-047): el espía ve lo que SÍ se guarda (la marca de frescura del precio, en IndexedDB) y la CK carga y
 * descifra, así que el aserto negativo mide algo. Sin red. Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */
import 'fake-indexeddb/auto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  commitCircleKey,
  createCircleKeyBytes,
  decryptCirclePrice,
  encryptCirclePrice,
  timestampToMicros,
  wrapCircleKey,
} from './circle-crypto';
import { type Me, loadCircleKeyring } from './circle-keyring';
import { uploadCirclePrices } from './circle-prices';
import { generateKeyPair, toHex } from './crypto';
import { FRESHNESS_DB } from './price-freshness';

const CIRCLE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const ORG = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const MIEMBRO = 'b1b2c3d4-e5f6-4789-8abc-def012345679';
const STAMP = '2026-12-13T10:00:00.123456+00:00';

const enBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const enBase64Url = (b: Uint8Array) => enBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Vuelca todo lo que hay en todas las bases IndexedDB. */
async function volcadoIdb(): Promise<string> {
  const dbs = (await indexedDB.databases()).map((d) => d.name!).filter(Boolean);
  const out: unknown[] = [];
  for (const nombre of dbs) {
    const db = await new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open(nombre);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    for (const store of Array.from(db.objectStoreNames)) {
      const tx = db.transaction(store, 'readonly');
      const os = tx.objectStore(store);
      const claves = await new Promise<IDBValidKey[]>((ok) => {
        const r = os.getAllKeys();
        r.onsuccess = () => ok(r.result);
      });
      const valores = await new Promise<unknown[]>((ok) => {
        const r = os.getAll();
        r.onsuccess = () => ok(r.result);
      });
      out.push({ nombre, store, claves, valores });
    }
    db.close();
  }
  return JSON.stringify(out, (_k, v) => (v instanceof Uint8Array ? toHex(v) : v));
}

function volcadoWebStorage(): string {
  const v = (s: Storage) => Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)]));
  return JSON.stringify({ local: v(localStorage), session: v(sessionStorage) });
}

let raw: Uint8Array;
let me: Me;
const escrituras: { donde: string; que: string }[] = [];

/** Doble de la base para `loadCircleKeyring` y para `uploadCirclePrices`. */
async function montaCliente(): Promise<SupabaseClient> {
  me = { memberId: MIEMBRO, orgId: ORG, keyPair: await generateKeyPair() };
  raw = createCircleKeyBytes();
  const copia = raw.slice();
  const compromiso = await commitCircleKey(copia);
  const w = await wrapCircleKey(copia, { circleId: CIRCLE, version: 1, recipientMemberId: MIEMBRO, recipientPublicKey: me.keyPair.publicKey });
  const hex = (b: Uint8Array) => `\\x${toHex(b)}`;
  const datos: Record<string, unknown> = {
    circles: { key_version: 1, key_rotation_pending: false },
    circle_keys: [{ version: 1, key_commitment: hex(compromiso) }],
    circle_key_wraps: [
      {
        version: 1,
        recipient_public_key: hex(me.keyPair.publicKey),
        wrapped_key: hex(w.wrappedKey),
        wrap_iv: hex(w.wrapIv),
        ephemeral_public_key: hex(w.ephemeralPublicKey),
      },
    ],
  };
  return {
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.maybeSingle = () => Promise.resolve({ data: datos[t], error: null });
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: datos[t], error: null }).then(ok);
      return q;
    },
    rpc: async (n: string) => ({ data: n === 'circle_price_stamp' ? STAMP : 1, error: null }),
  } as unknown as SupabaseClient;
}

beforeEach(() => {
  escrituras.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    escrituras.push({ donde: 'webstorage', que: `${k}=${v}` });
  });
  const put = IDBObjectStore.prototype.put;
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
    escrituras.push({ donde: 'indexeddb', que: JSON.stringify([v, k], (_x, y) => (y instanceof Uint8Array ? toHex(y) : y)) });
    return put.call(this, v, k);
  });
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
    escrituras.push({ donde: 'indexeddb', que: JSON.stringify([v, k], (_x, y) => (y instanceof Uint8Array ? toHex(y) : y)) });
    return add.call(this, v, k);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('la CK no acaba en ningún almacenamiento del navegador', () => {
  it('cargar el llavero, cifrar, descifrar y subir precios no escribe los bytes de la CK en localStorage, sessionStorage ni IndexedDB', async () => {
    const client = await montaCliente();

    // Carga del llavero: abre mi envoltura y deja la CK en memoria.
    const keyring = await loadCircleKeyring(client, { circleId: CIRCLE, me });
    const held = keyring.held.get(1);
    expect(held, 'la CK se abre').toBeDefined();
    const ck = held!.key;

    // Uso de la CK: cifrar y descifrar un precio, y subirlo (que apunta la marca en IndexedDB).
    const ctx = { partKey: '62052RS', brandKey: 'SKF', circleId: CIRCLE, ownerOrgId: ORG, keyVersion: 1, updatedAtMicros: timestampToMicros(STAMP) };
    const e = await encryptCirclePrice(ck, ctx, { amount: '4.85', currency: 'EUR', unit: 'UD' });
    expect((await decryptCirclePrice(ck, ctx, e)).amount).toMatch(/^4\.85/);
    expect(
      await uploadCirclePrices(client, ck, {
        circleId: CIRCLE,
        ownerOrgId: ORG,
        memberId: MIEMBRO,
        rows: [{ partKey: '62052RS', brandKey: 'SKF', price: { amount: '4.85', currency: 'EUR', unit: 'UD' } }],
      }),
    ).toBe(1);

    // Ancla positiva: el espía de IndexedDB ve escribir lo que sí se guarda (la marca de frescura) y esa base existe.
    expect(escrituras.some((x) => x.donde === 'indexeddb' && x.que.includes(STAMP))).toBe(true);
    expect((await indexedDB.databases()).map((d) => d.name)).toContain(FRESHNESS_DB);

    // Lo que se escribió y lo que quedó guardado: ni hex, ni base64, ni base64url de la CK.
    const todo = [JSON.stringify(escrituras), volcadoWebStorage(), await volcadoIdb()].join('\n');
    const hex = toHex(raw);
    for (const s of [hex, hex.toUpperCase(), enBase64(raw), enBase64Url(raw)]) expect(todo).not.toContain(s);
    // Ni la CK importada como objeto serializable: una CryptoKey no extraíble se serializa vacía.
    expect(JSON.stringify(ck.key)).toBe('{}');
    // Y la CK sigue sin poder exportarse.
    await expect(crypto.subtle.exportKey('raw', ck.key)).rejects.toThrow();
  });

  it('las claves y los valores de Web Storage no se tocan: no hay un solo setItem durante la carga y el uso', async () => {
    const client = await montaCliente();
    const keyring = await loadCircleKeyring(client, { circleId: CIRCLE, me });
    const ck = keyring.held.get(1)!.key;
    await uploadCirclePrices(client, ck, {
      circleId: CIRCLE,
      ownerOrgId: ORG,
      rows: [{ partKey: '6206', brandKey: 'FAG', price: { amount: '9.99', currency: 'EUR', unit: 'UD' } }],
    });
    expect(escrituras.filter((x) => x.donde === 'webstorage')).toEqual([]);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
