/**
 * La clave por círculo y el precio cifrado (ADR-005 §5 D-1, D-2, D-4, D-6 y §14 E-2; tarea 2.2 de
 * `add-trade-circles`). Solo WebCrypto, sin red: la capa que habla con Supabase es `circle-prices.ts`.
 *
 * - **CK** (clave del círculo): 32 bytes al azar que genera un navegador. Se usa importada como base de
 *   HKDF **no extraíble**; los bytes solo existen mientras se envuelven o se comprueban, y se borran.
 * - **Compromiso**: HKDF-SHA-256(CK, sal vacía, `LABEL_COMMIT`). Quien desenvuelve lo comprueba antes de
 *   usar la clave: nadie cuela otra CK, la de otro círculo ni basura en una envoltura (D-1, I-K12).
 * - **Envoltura**: X25519 con una efímera por envoltura → HKDF(`LABEL_WRAP`) → AES-256-GCM, con la AAD de
 *   `wrapAad` (círculo, versión, persona y su pública, D-2). La primitiva es la de los hilos
 *   (`crypto.ts`, `wrapBytesFor`), con su `info` y su AAD.
 * - **Subclave de precio**: HKDF(CK, sal = circle_id, `LABEL_PRICE_KEY` ‖ owner_org_id): una por empresa y
 *   versión (D-4), no extraíble.
 * - **Precio**: `importe|moneda|unidad` rellenado con 0x00 a 64 bytes (la longitud no dice la magnitud),
 *   AES-256-GCM con IV al azar y la AAD de seis campos de `priceAad` (§14 E-2, I-K4): 80 bytes cifrados.
 *
 * Decisiones del contrato (tarea 2.1, Opus 5.5; las revisa Fable 5.2 en la fase 6): `info` de la
 * envoltura es solo la etiqueta y el contexto va en la AAD; el compromiso usa sal vacía; el importe va con
 * 6 decimales fijos; un contexto que no casa con la CK lanza antes de tocar WebCrypto.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import { IV_BYTES, PUBLIC_KEY_BYTES, type SessionKeyPair, WrapOpenError, unwrapBytes, wrapBytesFor } from './crypto';

export const CIRCLE_KEY_BYTES = 32;
export const COMMITMENT_BYTES = 32;
/** Relleno fijo del texto en claro (D-4). */
export const PRICE_PLAINTEXT_BYTES = 64;
/** 64 + 16 de etiqueta GCM; la base lo exige (0088). */
export const PRICE_CIPHERTEXT_BYTES = 80;
/** 32 + 16 de etiqueta GCM; la base lo exige (0088). */
export const WRAPPED_KEY_BYTES = 48;

export const LABEL_COMMIT = 'ringworld/circle-key-commit/v1';
export const LABEL_WRAP = 'ringworld/circle-key-wrap/v1';
export const LABEL_PRICE_KEY = 'ringworld/circle-price-key/v1';
export const LABEL_PRICE = 'ringworld/circle-price/v2';

/** La envoltura abre, pero la CK que trae no es la del compromiso del círculo (D-1, I-K12). */
export class CircleKeyCommitmentError extends Error {
  constructor() {
    super('La clave desenvuelta no casa con el compromiso de esa versión del círculo.');
    this.name = 'CircleKeyCommitmentError';
  }
}

/** La envoltura no abre: GCM no la autentica con este contexto y esta privada (D-2, I-K12). */
export class CircleKeyUnwrapError extends Error {
  constructor(cause?: unknown) {
    super('La envoltura de la clave del círculo no abre con este contexto.', { cause });
    this.name = 'CircleKeyUnwrapError';
  }
}

/** El precio no abre: otra clave, otro contexto (AAD) o bytes cambiados (I-K4). */
export class CirclePriceDecryptError extends Error {
  constructor(cause?: unknown) {
    super('El precio no se descifra con esta clave y este contexto.', { cause });
    this.name = 'CirclePriceDecryptError';
  }
}

export interface WrapContext {
  circleId: string;
  version: number;
  recipientMemberId: string;
  recipientPublicKey: Uint8Array;
}

export interface WrappedCircleKey {
  wrappedKey: Uint8Array;
  wrapIv: Uint8Array;
  ephemeralPublicKey: Uint8Array;
}

/** La CK de una versión de un círculo, importada como base de HKDF no extraíble. */
export interface CircleKey {
  circleId: string;
  version: number;
  key: CryptoKey;
}

export interface PriceContext {
  partKey: string;
  brandKey: string;
  circleId: string;
  ownerOrgId: string;
  keyVersion: number;
  /** `updated_at` de la base en microsegundos desde la época (`timestampToMicros`). */
  updatedAtMicros: bigint;
}

export interface Price {
  amount: string;
  currency: string;
  unit: string;
}

export interface EncryptedPrice {
  ciphertext: Uint8Array;
  iv: Uint8Array;
}

// -----------------------------------------------------------------------------
// Bytes
// -----------------------------------------------------------------------------

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) {
    throw new Error(
      'Este navegador no expone WebCrypto. El cifrado extremo a extremo exige un contexto seguro (https o localhost).',
    );
  }
  return s;
}

function buf(bytes: Uint8Array): ArrayBuffer {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  return copia.buffer;
}

function concat(...partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un uuid en sus 16 bytes. Lanza si no es un uuid: un id mal formado no puede acabar en una AAD. */
function uuidBytes(id: string): Uint8Array {
  if (!UUID.test(id)) throw new Error(`No es un uuid: ${id}`);
  const hex = id.replace(/-/g, '');
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

function u32be(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error(`Versión fuera de rango: ${n}`);
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, false);
  return out;
}

function i64be(n: bigint): Uint8Array {
  if (n < -(2n ** 63n) || n >= 2n ** 63n) throw new Error(`Marca de tiempo fuera de rango: ${n}`);
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigInt64(0, n, false);
  return out;
}

function mismosBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!;
  return d === 0;
}

function exigeCk(raw: Uint8Array): void {
  if (raw.length !== CIRCLE_KEY_BYTES) {
    throw new Error(`Una clave de círculo tiene ${CIRCLE_KEY_BYTES} bytes y esta tiene ${raw.length}.`);
  }
}

// -----------------------------------------------------------------------------
// SHA-256 síncrono (FIPS 180-4). `priceAad` es síncrona y WebCrypto solo da `digest` asíncrono; los
// vectores de `node:crypto` (circle-crypto.vectors.json, priceAad) lo comprueban.
// -----------------------------------------------------------------------------

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256(msg: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  // Relleno: 0x80, ceros y la longitud en bits en 64 bits big-endian, hasta un múltiplo de 64 bytes.
  const largo = Math.ceil((msg.length + 9) / 64) * 64;
  const m = new Uint8Array(largo);
  m.set(msg);
  m[msg.length] = 0x80;
  const vista = new DataView(m.buffer);
  vista.setUint32(largo - 8, Math.floor((msg.length * 8) / 2 ** 32), false);
  vista.setUint32(largo - 4, (msg.length * 8) >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < largo; off += 64) {
    for (let t = 0; t < 16; t++) w[t] = vista.getUint32(off + 4 * t, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15]!, 7) ^ rotr(w[t - 15]!, 18) ^ (w[t - 15]! >>> 3);
      const s1 = rotr(w[t - 2]!, 17) ^ rotr(w[t - 2]!, 19) ^ (w[t - 2]! >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[t]! + w[t]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const vo = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) vo.setUint32(4 * i, h[i]!, false);
  return out;
}

// -----------------------------------------------------------------------------
// La CK y su compromiso (D-1)
// -----------------------------------------------------------------------------

/** 32 bytes al azar. Quien los pide los envuelve, los compromete y los borra (`fill(0)`). */
export function createCircleKeyBytes(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(CIRCLE_KEY_BYTES));
}

async function hkdfBase(raw: Uint8Array): Promise<CryptoKey> {
  exigeCk(raw);
  return subtle().importKey('raw', buf(raw), 'HKDF', false, ['deriveKey', 'deriveBits']);
}

export async function commitCircleKey(raw: Uint8Array): Promise<Uint8Array> {
  const base = await hkdfBase(raw);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(LABEL_COMMIT) },
    base,
    COMMITMENT_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** La CK como base de HKDF no extraíble, atada a su círculo y versión. */
export async function importCircleKey(raw: Uint8Array, circleId: string, version: number): Promise<CircleKey> {
  uuidBytes(circleId);
  u32be(version);
  return { circleId, version, key: await hkdfBase(raw) };
}

// -----------------------------------------------------------------------------
// La envoltura (D-2)
// -----------------------------------------------------------------------------

export function wrapAad(ctx: WrapContext): Uint8Array {
  if (ctx.recipientPublicKey.length !== PUBLIC_KEY_BYTES) {
    throw new Error(`Una clave pública X25519 tiene ${PUBLIC_KEY_BYTES} bytes y esta tiene ${ctx.recipientPublicKey.length}.`);
  }
  return concat(
    enc.encode(LABEL_WRAP),
    uuidBytes(ctx.circleId),
    u32be(ctx.version),
    uuidBytes(ctx.recipientMemberId),
    ctx.recipientPublicKey,
  );
}

export async function wrapCircleKey(raw: Uint8Array, ctx: WrapContext): Promise<WrappedCircleKey> {
  exigeCk(raw);
  const w = await wrapBytesFor(raw, ctx.recipientPublicKey, { info: LABEL_WRAP, aad: wrapAad(ctx) });
  return { wrappedKey: w.wrappedCek, wrapIv: w.wrapIv, ephemeralPublicKey: w.ephemeralPublicKey };
}

/**
 * Abre la envoltura y comprueba el compromiso antes de devolver nada.
 *
 * `CircleKeyUnwrapError` si GCM no la autentica; `CircleKeyCommitmentError` si abre pero la CK no es la
 * de esa versión. Cualquier otro fallo (una privada que no sirve) sale tal cual: quien llame anula la
 * envoltura solo en los dos primeros casos (`openCircleKeyOrReject`).
 */
export async function unwrapCircleKey(
  w: WrappedCircleKey,
  ctx: WrapContext,
  keyPair: SessionKeyPair,
  expectedCommitment: Uint8Array,
): Promise<CircleKey> {
  return withCircleKeyBytes(w, ctx, keyPair, expectedCommitment, (raw) =>
    importCircleKey(raw, ctx.circleId, ctx.version),
  );
}

/**
 * Abre la envoltura, comprueba el compromiso y presta los bytes de la CK a `fn` (D-1: «solo el código que la
 * envuelve tiene los bytes, y no los guarda»). Es lo que usa el reparto pendiente para reenvolver la CK a otras
 * personas sin que una `CryptoKey` extraíble exista nunca. Los bytes se borran al volver de `fn`, también si
 * lanza: `fn` no debe quedárselos. Mismos errores que `unwrapCircleKey`.
 */
export async function withCircleKeyBytes<T>(
  w: WrappedCircleKey,
  ctx: WrapContext,
  keyPair: SessionKeyPair,
  expectedCommitment: Uint8Array,
  fn: (raw: Uint8Array) => Promise<T>,
): Promise<T> {
  const aad = wrapAad(ctx);
  let raw: Uint8Array;
  try {
    raw = await unwrapBytes(
      { wrappedCek: w.wrappedKey, wrapIv: w.wrapIv, ephemeralPublicKey: w.ephemeralPublicKey },
      keyPair,
      { info: LABEL_WRAP, aad },
    );
  } catch (e) {
    if (e instanceof WrapOpenError) throw new CircleKeyUnwrapError(e);
    throw e;
  }
  try {
    if (raw.length !== CIRCLE_KEY_BYTES) throw new CircleKeyCommitmentError();
    if (!mismosBytes(await commitCircleKey(raw), expectedCommitment)) throw new CircleKeyCommitmentError();
    return await fn(raw);
  } finally {
    raw.fill(0);
  }
}

// -----------------------------------------------------------------------------
// El precio (D-4, §14 E-2)
// -----------------------------------------------------------------------------

/** La subclave de una empresa en esta versión del círculo: AES-256-GCM, no extraíble. */
export async function derivePriceKey(ck: CircleKey, ownerOrgId: string): Promise<CryptoKey> {
  const info = concat(enc.encode(LABEL_PRICE_KEY), uuidBytes(ownerOrgId));
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: buf(uuidBytes(ck.circleId)), info: buf(info) },
    ck.key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function priceAad(ctx: PriceContext): Uint8Array {
  const resumen = sha256(concat(enc.encode(ctx.partKey), new Uint8Array([0]), enc.encode(ctx.brandKey)));
  return concat(
    enc.encode(LABEL_PRICE),
    resumen,
    uuidBytes(ctx.circleId),
    uuidBytes(ctx.ownerOrgId),
    u32be(ctx.keyVersion),
    i64be(ctx.updatedAtMicros),
  );
}

const IMPORTE = /^\d{1,15}(\.\d{1,6})?$/;
const IMPORTE_NORMALIZADO = /^\d{1,15}\.\d{6}$/;
const MONEDA = /^[A-Z]{3}$/;
const UNIDAD = /^[\x20-\x7b\x7d\x7e]{1,16}$/; // ASCII imprimible sin `|` (0x7c)

function normalizaImporte(amount: string): string {
  if (!IMPORTE.test(amount)) throw new Error(`Importe no válido: «${amount}» (sin signo, punto decimal, hasta 15+6 cifras).`);
  const [entera, decimales = ''] = amount.split('.');
  return `${entera!.replace(/^0+(?=\d)/, '')}.${decimales.padEnd(6, '0')}`;
}

function exigeMonedaYUnidad(p: Price): void {
  if (!MONEDA.test(p.currency)) throw new Error(`Moneda no válida: «${p.currency}» (ISO 4217, tres mayúsculas).`);
  if (!UNIDAD.test(p.unit)) throw new Error(`Unidad no válida: «${p.unit}» (1 a 16 caracteres ASCII, sin «|»).`);
}

/** `importe|moneda|unidad` en UTF-8, relleno con 0x00 hasta 64 bytes (D-4). */
export function encodePrice(p: Price): Uint8Array {
  const amount = normalizaImporte(p.amount);
  exigeMonedaYUnidad(p);
  const texto = enc.encode(`${amount}|${p.currency}|${p.unit}`);
  if (texto.length > PRICE_PLAINTEXT_BYTES) throw new Error('El precio no cabe en 64 bytes.');
  const out = new Uint8Array(PRICE_PLAINTEXT_BYTES);
  out.set(texto);
  return out;
}

export function decodePrice(bytes: Uint8Array): Price {
  if (bytes.length !== PRICE_PLAINTEXT_BYTES) throw new Error(`Un precio en claro mide ${PRICE_PLAINTEXT_BYTES} bytes.`);
  const fin = bytes.indexOf(0);
  const largo = fin === -1 ? bytes.length : fin;
  for (let i = largo; i < bytes.length; i++) {
    if (bytes[i] !== 0) throw new Error('El relleno del precio no es todo 0x00.');
  }
  const partes = dec.decode(bytes.subarray(0, largo)).split('|');
  if (partes.length !== 3) throw new Error('Al precio le falta o le sobra un campo.');
  const [amount, currency, unit] = partes as [string, string, string];
  if (!IMPORTE_NORMALIZADO.test(amount)) throw new Error(`Importe no normalizado: «${amount}».`);
  const p = { amount, currency, unit };
  exigeMonedaYUnidad(p);
  return p;
}

const MARCA =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/;

/**
 * Una marca de la base (`timestamptz` como la da PostgREST) en microsegundos desde la época, sin pasar
 * por `Date`, que se queda en milisegundos: el microsegundo entra en la AAD.
 */
export function timestampToMicros(iso: string): bigint {
  const m = MARCA.exec(iso);
  if (!m) throw new Error(`Marca de tiempo no reconocida: ${iso}`);
  const [, y, mo, d, h, mi, s, frac = '', huso] = m as unknown as string[];
  const segundos = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) / 1000;
  let desfase = 0n; // en segundos
  if (huso !== 'Z') {
    const signo = huso!.startsWith('-') ? -1n : 1n;
    const digitos = huso!.slice(1).replace(':', '');
    desfase = signo * (BigInt(digitos.slice(0, 2)) * 3600n + BigInt(digitos.slice(2, 4) || '0') * 60n);
  }
  return (BigInt(segundos) - desfase) * 1_000_000n + BigInt(frac.padEnd(6, '0'));
}

/** El contexto tiene que ser de esta CK: se comprueba antes de tocar WebCrypto. */
function exigeContexto(ck: CircleKey, ctx: PriceContext): void {
  if (ctx.circleId !== ck.circleId) {
    throw new Error(`El precio es del círculo ${ctx.circleId} y la clave, del ${ck.circleId}.`);
  }
  if (ctx.keyVersion !== ck.version) {
    throw new Error(`El precio es de la versión ${ctx.keyVersion} y la clave, de la ${ck.version}.`);
  }
}

async function cifra(subclave: CryptoKey, ctx: PriceContext, p: Price): Promise<EncryptedPrice> {
  const claro = encodePrice(p);
  try {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ct = await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: buf(priceAad(ctx)) },
      subclave,
      buf(claro),
    );
    return { ciphertext: new Uint8Array(ct), iv };
  } finally {
    claro.fill(0);
  }
}

async function descifra(subclave: CryptoKey, ctx: PriceContext, e: EncryptedPrice): Promise<Price> {
  let claro: Uint8Array;
  try {
    claro = new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv: buf(e.iv), additionalData: buf(priceAad(ctx)) },
        subclave,
        buf(e.ciphertext),
      ),
    );
  } catch (err) {
    throw new CirclePriceDecryptError(err);
  }
  try {
    return decodePrice(claro);
  } catch (err) {
    // GCM lo autentica, así que lo escribió alguien con la clave y un formato que no es el de D-4.
    throw new CirclePriceDecryptError(err);
  } finally {
    claro.fill(0);
  }
}

export async function encryptCirclePrice(ck: CircleKey, ctx: PriceContext, p: Price): Promise<EncryptedPrice> {
  exigeContexto(ck, ctx);
  encodePrice(p); // una entrada inválida lanza antes de derivar nada
  return cifra(await derivePriceKey(ck, ctx.ownerOrgId), ctx, p);
}

export async function decryptCirclePrice(ck: CircleKey, ctx: PriceContext, e: EncryptedPrice): Promise<Price> {
  exigeContexto(ck, ctx);
  return descifra(await derivePriceKey(ck, ctx.ownerOrgId), ctx, e);
}

/**
 * Recifra un precio de la versión de `oldCk` a la de `newCk` (D-6, paso 3): mismo `updatedAtMicros`, IV
 * nuevo. `ctx` es el de la versión vieja; el resultado abre con `{ ...ctx, keyVersion: newCk.version }`.
 */
export async function reencryptCirclePrice(
  oldCk: CircleKey,
  newCk: CircleKey,
  ctx: PriceContext,
  e: EncryptedPrice,
): Promise<EncryptedPrice> {
  exigeContexto(oldCk, ctx);
  if (newCk.circleId !== oldCk.circleId) {
    throw new Error(`No se recifra con la clave de otro círculo (${newCk.circleId}).`);
  }
  const precio = await decryptCirclePrice(oldCk, ctx, e);
  return encryptCirclePrice(newCk, { ...ctx, keyVersion: newCk.version }, precio);
}

/**
 * Recifra muchas filas de una empresa de la versión de `oldCk` a la de `newCk` derivando las dos subclaves una
 * sola vez (tarea 2.3, el *worker* de recifrado). Cada fila trae su propio contexto de la versión vieja, porque
 * la marca de tiempo es de la fila y se conserva (D-6 paso 3). Mismo resultado que `reencryptCirclePrice`.
 */
export async function priceReencryptor(
  oldCk: CircleKey,
  newCk: CircleKey,
  ownerOrgId: string,
): Promise<(ctx: PriceContext, e: EncryptedPrice) => Promise<EncryptedPrice>> {
  if (newCk.circleId !== oldCk.circleId) {
    throw new Error(`No se recifra con la clave de otro círculo (${newCk.circleId}).`);
  }
  const vieja = await derivePriceKey(oldCk, ownerOrgId);
  const nueva = await derivePriceKey(newCk, ownerOrgId);
  return async (ctx, e) => {
    exigeContexto(oldCk, ctx);
    if (ctx.ownerOrgId !== ownerOrgId) {
      throw new Error(`El precio es de la empresa ${ctx.ownerOrgId} y el recifrado, de la ${ownerOrgId}.`);
    }
    const precio = await descifra(vieja, ctx, e);
    return cifra(nueva, { ...ctx, keyVersion: newCk.version }, precio);
  };
}

/**
 * Cifra muchas filas de la misma empresa, círculo, versión y marca de tiempo derivando la subclave una
 * sola vez (`circle-prices.ts`, lotes de hasta 5.000).
 */
export async function priceEncryptor(
  ck: CircleKey,
  base: Omit<PriceContext, 'partKey' | 'brandKey'>,
): Promise<(partKey: string, brandKey: string, p: Price) => Promise<EncryptedPrice>> {
  exigeContexto(ck, { ...base, partKey: '', brandKey: '' });
  const subclave = await derivePriceKey(ck, base.ownerOrgId);
  return (partKey, brandKey, p) => cifra(subclave, { ...base, partKey, brandKey }, p);
}
