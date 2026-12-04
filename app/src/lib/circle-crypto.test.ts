import { describe, expect, it, vi } from 'vitest';
import {
  CIRCLE_KEY_BYTES,
  COMMITMENT_BYTES,
  CircleKeyCommitmentError,
  CircleKeyUnwrapError,
  CirclePriceDecryptError,
  LABEL_COMMIT,
  LABEL_PRICE,
  LABEL_PRICE_KEY,
  LABEL_WRAP,
  PRICE_CIPHERTEXT_BYTES,
  PRICE_PLAINTEXT_BYTES,
  type EncryptedPrice,
  type Price,
  type PriceContext,
  type WrapContext,
  WRAPPED_KEY_BYTES,
  commitCircleKey,
  createCircleKeyBytes,
  decodePrice,
  decryptCirclePrice,
  derivePriceKey,
  encodePrice,
  encryptCirclePrice,
  importCircleKey,
  priceAad,
  reencryptCirclePrice,
  timestampToMicros,
  unwrapCircleKey,
  wrapAad,
  wrapCircleKey,
} from './circle-crypto';
import { IV_BYTES, PUBLIC_KEY_BYTES, type SessionKeyPair, fromBytea, generateKeyPair, toHex } from './crypto';
import vectores from './circle-crypto.vectors.json';

/**
 * Contrato de la clave por círculo (ADR-005 §5 D-1, D-2, D-4, D-6 y §14 E-2; tarea 2.1 de
 * `add-trade-circles`). El módulo `circle-crypto.ts` se escribe DESPUÉS de este fichero y por otra
 * mano: estos tests son el contrato, no se ajustan al código.
 *
 * Orden (lección de F-059): primero el ANCLA POSITIVA —crear la CK, envolverla para B, B la abre
 * con el compromiso, cifra un precio y se descifra igual—. Todo lo que viene detrás dice «esto
 * NO se puede», y un «no se puede» lo cumple también un módulo que no hace nada.
 *
 * Los vectores de `circle-crypto.vectors.json` salen de `app/scripts/vectores-circle-crypto.mjs`
 * con `node:crypto`, no de este módulo.
 *
 * Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */

// -----------------------------------------------------------------------------
// Entradas comunes
// -----------------------------------------------------------------------------

const CIRCLE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const OTRO_CIRCLE = '7a7a7a7a-1111-4222-8333-444455556666';
const ORG_A = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const ORG_B = 'b2c3d4e5-f607-4891-9bcd-ef0123456789';
const MIEMBRO_B = 'c3d4e5f6-0718-4902-acde-f01234567890';
const OTRO_MIEMBRO = 'd4e5f607-1829-4a13-8bef-012345678901';

const PRECIO: Price = { amount: '12.5', currency: 'EUR', unit: 'UD' };
const PRECIO_NORMALIZADO: Price = { amount: '12.500000', currency: 'EUR', unit: 'UD' };

const sub = globalThis.crypto.subtle;
const enc = new TextEncoder();

const aBytes = (hex: string) => fromBytea(hex);

function ctxPrecio(extra: Partial<PriceContext> = {}): PriceContext {
  return {
    partKey: '6204.2RS/C3',
    brandKey: 'SKF',
    circleId: CIRCLE,
    ownerOrgId: ORG_A,
    keyVersion: 1,
    updatedAtMicros: 1796385600123456n,
    ...extra,
  };
}

function ctxEnvoltura(b: SessionKeyPair, extra: Partial<WrapContext> = {}): WrapContext {
  return {
    circleId: CIRCLE,
    version: 1,
    recipientMemberId: MIEMBRO_B,
    recipientPublicKey: b.publicKey,
    ...extra,
  };
}

async function ckNueva(version = 1, circleId = CIRCLE) {
  const raw = createCircleKeyBytes();
  return { raw, ck: await importCircleKey(raw, circleId, version), commitment: await commitCircleKey(raw) };
}

/** HKDF-SHA-256 con la API de WebCrypto, escrito aquí a mano para no depender del módulo. */
async function hkdfBytes(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array): Promise<Uint8Array> {
  const material = await sub.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await sub.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
    material,
    256,
  );
  return new Uint8Array(bits);
}

/**
 * Abre una envoltura leyendo el formato de la ADR directamente (X25519 → HKDF → AES-GCM con la
 * AAD de `wrapAad`), sin pasar por `unwrapCircleKey`. Devuelve los bytes de la CK: la única forma
 * de que un test los vea, porque la CK importada no es extraíble.
 */
async function abrirEnvolturaAMano(
  w: { wrappedKey: Uint8Array; wrapIv: Uint8Array; ephemeralPublicKey: Uint8Array },
  ctx: WrapContext,
  kp: SessionKeyPair,
): Promise<Uint8Array> {
  const efimera = await sub.importKey('raw', w.ephemeralPublicKey as BufferSource, { name: 'X25519' }, false, []);
  const shared = new Uint8Array(await sub.deriveBits({ name: 'X25519', public: efimera }, kp.privateKey, 256));
  const salt = new Uint8Array([...w.ephemeralPublicKey, ...ctx.recipientPublicKey]);
  const clave = await hkdfBytes(shared, salt, enc.encode(LABEL_WRAP));
  const aes = await sub.importKey('raw', clave as BufferSource, 'AES-GCM', false, ['decrypt']);
  const raw = await sub.decrypt(
    { name: 'AES-GCM', iv: w.wrapIv as BufferSource, additionalData: wrapAad(ctx) as BufferSource },
    aes,
    w.wrappedKey as BufferSource,
  );
  return new Uint8Array(raw);
}

// -----------------------------------------------------------------------------
// ANCLA
// -----------------------------------------------------------------------------

describe('ANCLA · el camino entero, de una empresa a la otra', () => {
  it('A crea la CK y la envuelve para B; B la abre con el compromiso, cifra un precio y se descifra igual', async () => {
    const b = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const compromiso = await commitCircleKey(raw);
    const ctx = ctxEnvoltura(b);

    const envuelta = await wrapCircleKey(raw, ctx);
    const ckDeB = await unwrapCircleKey(envuelta, ctx, b, compromiso);

    expect(ckDeB.circleId).toBe(CIRCLE);
    expect(ckDeB.version).toBe(1);

    const p = ctxPrecio();
    const cifrado = await encryptCirclePrice(ckDeB, p, PRECIO);
    expect(await decryptCirclePrice(ckDeB, p, cifrado)).toEqual(PRECIO_NORMALIZADO);

    // Y quien tiene la CK por otro camino (la importó A de los bytes) lee lo mismo: es la misma clave.
    const ckDeA = await importCircleKey(raw, CIRCLE, 1);
    expect(await decryptCirclePrice(ckDeA, p, cifrado)).toEqual(PRECIO_NORMALIZADO);
  });

  it('el formato de la envoltura es el de la ADR: se abre a mano con X25519 + HKDF + AES-GCM y la AAD', async () => {
    const b = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const ctx = ctxEnvoltura(b);
    const w = await wrapCircleKey(raw, ctx);

    const abierta = await abrirEnvolturaAMano(w, ctx, b);
    expect(toHex(abierta)).toBe(toHex(raw));
  });
});

// -----------------------------------------------------------------------------
// Constantes y primitivas simples
// -----------------------------------------------------------------------------

describe('constantes', () => {
  it('las medidas que la base exige (0088) y las etiquetas de la ADR', () => {
    expect(CIRCLE_KEY_BYTES).toBe(32);
    expect(COMMITMENT_BYTES).toBe(32);
    expect(PRICE_PLAINTEXT_BYTES).toBe(64);
    expect(PRICE_CIPHERTEXT_BYTES).toBe(80);
    expect(WRAPPED_KEY_BYTES).toBe(48);
    expect(LABEL_COMMIT).toBe(vectores.labels.commit);
    expect(LABEL_WRAP).toBe(vectores.labels.wrap);
    expect(LABEL_PRICE_KEY).toBe(vectores.labels.priceKey);
    expect(LABEL_PRICE).toBe(vectores.labels.price);
  });
});

describe('la CK y su compromiso', () => {
  it('createCircleKeyBytes da 32 bytes al azar', () => {
    const a = createCircleKeyBytes();
    const b = createCircleKeyBytes();
    expect(a).toHaveLength(CIRCLE_KEY_BYTES);
    expect(toHex(a)).not.toBe(toHex(b));
  });

  it('el compromiso mide 32 bytes, es determinista y no es la CK', async () => {
    const raw = createCircleKeyBytes();
    const c1 = await commitCircleKey(raw);
    const c2 = await commitCircleKey(raw);
    expect(c1).toHaveLength(COMMITMENT_BYTES);
    expect(toHex(c1)).toBe(toHex(c2));
    expect(toHex(c1)).not.toBe(toHex(raw));
    expect(toHex(await commitCircleKey(createCircleKeyBytes()))).not.toBe(toHex(c1));
  });
});

// -----------------------------------------------------------------------------
// Vectores de respuesta conocida (node:crypto, no este módulo)
// -----------------------------------------------------------------------------

describe('vectores de respuesta conocida', () => {
  it('compromiso: HKDF-SHA-256(CK, sal vacía, info = etiqueta) de dos CK fijas', async () => {
    expect(vectores.commitment).toHaveLength(2);
    for (const v of vectores.commitment) {
      expect(toHex(await commitCircleKey(aBytes(v.ck)))).toBe(v.commitment);
    }
  });

  it('wrapAad de un contexto fijo', () => {
    for (const v of vectores.wrapAad) {
      const aad = wrapAad({
        circleId: v.ctx.circleId,
        version: v.ctx.version,
        recipientMemberId: v.ctx.recipientMemberId,
        recipientPublicKey: aBytes(v.ctx.recipientPublicKey),
      });
      expect(toHex(aad)).toBe(v.aad);
    }
  });

  it('priceAad de dos contextos, uno con `/` y `.` en el part_key', () => {
    expect(vectores.priceAad).toHaveLength(2);
    expect(vectores.priceAad[0]!.ctx.partKey).toMatch(/[/.]/);
    for (const v of vectores.priceAad) {
      const ctx: PriceContext = { ...v.ctx, updatedAtMicros: BigInt(v.ctx.updatedAtMicros) };
      expect(toHex(priceAad(ctx))).toBe(v.aad);
    }
  });

  it('subclave de precio: cifrar con ella una sonda da el texto cifrado de la clave HKDF de node (dos empresas)', async () => {
    expect(vectores.priceKey).toHaveLength(2);
    expect(vectores.priceKey[0]!.key).not.toBe(vectores.priceKey[1]!.key);
    for (const v of vectores.priceKey) {
      const ck = await importCircleKey(aBytes(v.ck), v.circleId, v.version);
      const subclave = await derivePriceKey(ck, v.ownerOrgId);
      // No es extraíble, así que se mide por efecto: mismo IV, misma AAD, mismo texto → mismo cifrado.
      const cifrado = await sub.encrypt(
        { name: 'AES-GCM', iv: aBytes(v.probe.iv) as BufferSource, additionalData: aBytes(v.probe.aad) as BufferSource },
        subclave,
        aBytes(v.probe.plaintext) as BufferSource,
      );
      expect(toHex(new Uint8Array(cifrado))).toBe(v.probe.ciphertext);
    }
  });

  it('un precio cifrado fuera de este módulo (IV, subclave y AAD fijos) se descifra con decryptCirclePrice', async () => {
    for (const v of vectores.priceCipher) {
      const ck = await importCircleKey(aBytes(v.ck), v.ctx.circleId, v.version);
      const ctx: PriceContext = { ...v.ctx, updatedAtMicros: BigInt(v.ctx.updatedAtMicros) };
      const e: EncryptedPrice = { ciphertext: aBytes(v.ciphertext), iv: aBytes(v.iv) };
      expect(e.ciphertext).toHaveLength(PRICE_CIPHERTEXT_BYTES);
      expect(await decryptCirclePrice(ck, ctx, e)).toEqual(v.price);
      // Ancla negativa: el mismo vector con otra marca de tiempo NO abre; el aserto de arriba mide algo.
      await expect(
        decryptCirclePrice(ck, { ...ctx, updatedAtMicros: ctx.updatedAtMicros + 1n }, e),
      ).rejects.toBeInstanceOf(CirclePriceDecryptError);
    }
  });

  it('encodePrice de tres precios da los 64 bytes de la ADR', () => {
    expect(vectores.encodePrice).toHaveLength(3);
    for (const v of vectores.encodePrice) {
      expect(toHex(encodePrice(v.input))).toBe(v.bytes);
    }
  });

  it('timestampToMicros de cuatro marcas: con 6 decimales, sin decimales, con huso y anterior a la época', () => {
    expect(vectores.timestampToMicros).toHaveLength(4);
    for (const v of vectores.timestampToMicros) {
      expect(timestampToMicros(v.iso)).toBe(BigInt(v.micros));
    }
  });
});

// -----------------------------------------------------------------------------
// D-1 · no extraíble
// -----------------------------------------------------------------------------

describe('D-1 · la CK y la subclave no se pueden sacar', () => {
  it('la CK importada no es extraíble y exportKey la rechaza', async () => {
    const { ck } = await ckNueva(2);
    expect(ck.version).toBe(2);
    expect(ck.circleId).toBe(CIRCLE);
    expect(ck.key.extractable).toBe(false);
    await expect(sub.exportKey('raw', ck.key)).rejects.toThrow();
  });

  it('la CK que sale de desenvolver tampoco es extraíble', async () => {
    const b = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const ctx = ctxEnvoltura(b);
    const ck = await unwrapCircleKey(await wrapCircleKey(raw, ctx), ctx, b, await commitCircleKey(raw));
    expect(ck.key.extractable).toBe(false);
    await expect(sub.exportKey('raw', ck.key)).rejects.toThrow();
  });

  it('la subclave de precio es AES-GCM y no es extraíble', async () => {
    const { ck } = await ckNueva();
    const subclave = await derivePriceKey(ck, ORG_A);
    expect(subclave.algorithm.name).toBe('AES-GCM');
    expect(subclave.extractable).toBe(false);
    await expect(sub.exportKey('raw', subclave)).rejects.toThrow();
  });

  it('cada empresa tiene su subclave: la de B no abre lo cifrado con la de A, aunque la AAD sea la buena', async () => {
    const { ck } = await ckNueva();
    const ctx = ctxPrecio();
    const e = await encryptCirclePrice(ck, ctx, PRECIO);
    const params = { name: 'AES-GCM', iv: e.iv as BufferSource, additionalData: priceAad(ctx) as BufferSource };

    // Ancla: la subclave de A, con la AAD buena, abre.
    await expect(sub.decrypt(params, await derivePriceKey(ck, ORG_A), e.ciphertext as BufferSource)).resolves.toBeDefined();
    // La de B no.
    await expect(sub.decrypt(params, await derivePriceKey(ck, ORG_B), e.ciphertext as BufferSource)).rejects.toThrow();
  });
});

// -----------------------------------------------------------------------------
// I-K4 · la AAD
// -----------------------------------------------------------------------------

describe('I-K4 · un precio no se descifra fuera de su contexto', () => {
  const cambios: [string, Partial<PriceContext>][] = [
    ['part_key', { partKey: '6204.2RS/C4' }],
    ['brand_key', { brandKey: 'FAG' }],
    ['owner_org_id', { ownerOrgId: ORG_B }],
    ['updated_at', { updatedAtMicros: 1796385600123457n }],
  ];

  it('ancla: con el contexto exacto, abre', async () => {
    const { ck } = await ckNueva();
    const ctx = ctxPrecio();
    const e = await encryptCirclePrice(ck, ctx, PRECIO);
    expect(await decryptCirclePrice(ck, ctx, e)).toEqual(PRECIO_NORMALIZADO);
  });

  it.each(cambios)('cambiar %s hace fallar el descifrado con CirclePriceDecryptError', async (_campo, cambio) => {
    const { ck } = await ckNueva();
    const ctx = ctxPrecio();
    const e = await encryptCirclePrice(ck, ctx, PRECIO);
    await expect(decryptCirclePrice(ck, { ...ctx, ...cambio }, e)).rejects.toBeInstanceOf(CirclePriceDecryptError);
  });

  it.each([
    ['circle_id', { circleId: OTRO_CIRCLE }],
    ['key_version', { keyVersion: 2 }],
  ] as [string, Partial<PriceContext>][])(
    'cambiar %s en la AAD hace fallar el descifrado (medido sobre la subclave, porque el contexto ya no puede discrepar de la CK)',
    async (_campo, cambio) => {
      const { ck } = await ckNueva();
      const ctx = ctxPrecio();
      const e = await encryptCirclePrice(ck, ctx, PRECIO);
      const subclave = await derivePriceKey(ck, ORG_A);
      const abrir = (c: PriceContext) =>
        sub.decrypt(
          { name: 'AES-GCM', iv: e.iv as BufferSource, additionalData: priceAad(c) as BufferSource },
          subclave,
          e.ciphertext as BufferSource,
        );
      await expect(abrir(ctx)).resolves.toBeDefined(); // ancla
      await expect(abrir({ ...ctx, ...cambio })).rejects.toThrow();
    },
  );

  it('el resumen de part_key‖0x00‖brand_key no se confunde al mover el límite entre los dos', async () => {
    const { ck } = await ckNueva();
    const ctx = ctxPrecio({ partKey: 'AB', brandKey: 'C' });
    const e = await encryptCirclePrice(ck, ctx, PRECIO);
    await expect(decryptCirclePrice(ck, { ...ctx, partKey: 'A', brandKey: 'BC' }, e)).rejects.toBeInstanceOf(
      CirclePriceDecryptError,
    );
  });

  it('un bit cambiado en el texto cifrado, o en el IV, o una CK distinta con la misma versión, no abren', async () => {
    const { ck } = await ckNueva();
    const ctx = ctxPrecio();
    const e = await encryptCirclePrice(ck, ctx, PRECIO);

    const textoMalo = new Uint8Array(e.ciphertext);
    textoMalo[0] = textoMalo[0]! ^ 1;
    await expect(decryptCirclePrice(ck, ctx, { ...e, ciphertext: textoMalo })).rejects.toBeInstanceOf(
      CirclePriceDecryptError,
    );

    const ivMalo = new Uint8Array(e.iv);
    ivMalo[0] = ivMalo[0]! ^ 1;
    await expect(decryptCirclePrice(ck, ctx, { ...e, iv: ivMalo })).rejects.toBeInstanceOf(CirclePriceDecryptError);

    const { ck: otra } = await ckNueva(1);
    await expect(decryptCirclePrice(otra, ctx, e)).rejects.toBeInstanceOf(CirclePriceDecryptError);
  });
});

// -----------------------------------------------------------------------------
// I-K3 · rotación
// -----------------------------------------------------------------------------

describe('I-K3 · tras rotar, lo nuevo no se lee con la clave vieja', () => {
  it('un precio escrito con la CK nueva (versión + 1) no abre con la vieja', async () => {
    const { ck: vieja } = await ckNueva(1);
    const { ck: nueva } = await ckNueva(2);
    const ctxNuevo = ctxPrecio({ keyVersion: 2 });

    const e = await encryptCirclePrice(nueva, ctxNuevo, PRECIO);
    // Ancla: con la nueva abre.
    expect(await decryptCirclePrice(nueva, ctxNuevo, e)).toEqual(PRECIO_NORMALIZADO);
    // Con la vieja, ni con el contexto nuevo ni con el viejo.
    await expect(decryptCirclePrice(vieja, ctxNuevo, e)).rejects.toThrow(); // el contexto ya discrepa de la CK
    await expect(decryptCirclePrice(vieja, ctxPrecio({ keyVersion: 1 }), e)).rejects.toBeInstanceOf(
      CirclePriceDecryptError,
    );
  });

  describe('reencryptCirclePrice', () => {
    async function preparar() {
      const { ck: vieja } = await ckNueva(1);
      const { ck: nueva } = await ckNueva(2);
      const ctxViejo = ctxPrecio({ keyVersion: 1 });
      const original = await encryptCirclePrice(vieja, ctxViejo, PRECIO);
      const recifrado = await reencryptCirclePrice(vieja, nueva, ctxViejo, original);
      return { vieja, nueva, ctxViejo, ctxNuevo: { ...ctxViejo, keyVersion: nueva.version }, original, recifrado };
    }

    it('abre con la nueva y el contexto de la versión nueva, con el mismo updatedAtMicros', async () => {
      const { nueva, ctxViejo, ctxNuevo, recifrado } = await preparar();
      expect(ctxNuevo.updatedAtMicros).toBe(ctxViejo.updatedAtMicros);
      expect(await decryptCirclePrice(nueva, ctxNuevo, recifrado)).toEqual(PRECIO_NORMALIZADO);
      // La marca de tiempo es la de siempre, no una nueva: con otra, no abre.
      await expect(
        decryptCirclePrice(nueva, { ...ctxNuevo, updatedAtMicros: ctxNuevo.updatedAtMicros + 1n }, recifrado),
      ).rejects.toBeInstanceOf(CirclePriceDecryptError);
    });

    it('cambia el IV y el texto cifrado, y mide lo mismo', async () => {
      const { original, recifrado } = await preparar();
      expect(toHex(recifrado.iv)).not.toBe(toHex(original.iv));
      expect(toHex(recifrado.ciphertext)).not.toBe(toHex(original.ciphertext));
      expect(recifrado.iv).toHaveLength(IV_BYTES);
      expect(recifrado.ciphertext).toHaveLength(PRICE_CIPHERTEXT_BYTES);
    });

    it('lo recifrado no abre con la CK vieja', async () => {
      const { vieja, ctxViejo, ctxNuevo, recifrado } = await preparar();
      await expect(decryptCirclePrice(vieja, ctxNuevo, recifrado)).rejects.toThrow(); // contexto de otra versión
      await expect(decryptCirclePrice(vieja, ctxViejo, recifrado)).rejects.toBeInstanceOf(CirclePriceDecryptError);
    });

    it('recifrar con una CK vieja equivocada falla con CirclePriceDecryptError, no escribe basura', async () => {
      const { nueva, ctxViejo, original } = await preparar();
      const { ck: otraVieja } = await ckNueva(1);
      await expect(reencryptCirclePrice(otraVieja, nueva, ctxViejo, original)).rejects.toBeInstanceOf(
        CirclePriceDecryptError,
      );
    });
  });
});

// -----------------------------------------------------------------------------
// I-K12 · la envoltura
// -----------------------------------------------------------------------------

describe('I-K12 · una envoltura con otra clave se detecta', () => {
  it('con la CK de otro círculo (el compromiso no casa) → CircleKeyCommitmentError, y no es un error de GCM', async () => {
    const b = await generateKeyPair();
    const ctx = ctxEnvoltura(b);
    const buena = createCircleKeyBytes();
    const ajena = createCircleKeyBytes(); // la CK de otro círculo, colada en la envoltura
    const compromisoBueno = await commitCircleKey(buena);

    // Ancla: la envoltura de la CK buena abre.
    await expect(unwrapCircleKey(await wrapCircleKey(buena, ctx), ctx, b, compromisoBueno)).resolves.toBeDefined();

    const mala = await wrapCircleKey(ajena, ctx); // abre por GCM, pero su compromiso es otro
    const error = await unwrapCircleKey(mala, ctx, b, compromisoBueno).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CircleKeyCommitmentError);
    expect(error).not.toBeInstanceOf(CircleKeyUnwrapError);
  });

  const otrosContextos: [string, (b: SessionKeyPair, c: SessionKeyPair) => Partial<WrapContext>][] = [
    ['otro círculo', () => ({ circleId: OTRO_CIRCLE })],
    ['otra versión', () => ({ version: 2 })],
    ['otro miembro', () => ({ recipientMemberId: OTRO_MIEMBRO })],
    ['otra clave pública', (_b, c) => ({ recipientPublicKey: c.publicKey })],
  ];

  it.each(otrosContextos)('la envoltura se abre con la AAD de %s → CircleKeyUnwrapError', async (_n, otro) => {
    const b = await generateKeyPair();
    const c = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const compromiso = await commitCircleKey(raw);
    const ctx = ctxEnvoltura(b);
    const w = await wrapCircleKey(raw, ctx);

    // Ancla: con su contexto, abre.
    await expect(unwrapCircleKey(w, ctx, b, compromiso)).resolves.toBeDefined();
    await expect(unwrapCircleKey(w, { ...ctx, ...otro(b, c) }, b, compromiso)).rejects.toBeInstanceOf(
      CircleKeyUnwrapError,
    );
  });

  it('una envoltura para otro destinatario no la abre quien no es: CircleKeyUnwrapError', async () => {
    const b = await generateKeyPair();
    const c = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const compromiso = await commitCircleKey(raw);
    const paraB = await wrapCircleKey(raw, ctxEnvoltura(b));

    // C con su propia privada, tanto con el contexto de B como con el suyo.
    await expect(unwrapCircleKey(paraB, ctxEnvoltura(b), c, compromiso)).rejects.toBeInstanceOf(CircleKeyUnwrapError);
    await expect(unwrapCircleKey(paraB, ctxEnvoltura(c), c, compromiso)).rejects.toBeInstanceOf(CircleKeyUnwrapError);
  });

  it('una envoltura manipulada (un bit del texto, del IV o de la efímera) no abre', async () => {
    const b = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const compromiso = await commitCircleKey(raw);
    const ctx = ctxEnvoltura(b);
    const w = await wrapCircleKey(raw, ctx);
    const voltear = (x: Uint8Array) => {
      const y = new Uint8Array(x);
      y[0] = y[0]! ^ 1;
      return y;
    };

    await expect(unwrapCircleKey({ ...w, wrappedKey: voltear(w.wrappedKey) }, ctx, b, compromiso)).rejects.toBeInstanceOf(
      CircleKeyUnwrapError,
    );
    await expect(unwrapCircleKey({ ...w, wrapIv: voltear(w.wrapIv) }, ctx, b, compromiso)).rejects.toBeInstanceOf(
      CircleKeyUnwrapError,
    );
    await expect(
      unwrapCircleKey({ ...w, ephemeralPublicKey: voltear(w.ephemeralPublicKey) }, ctx, b, compromiso),
    ).rejects.toBeInstanceOf(CircleKeyUnwrapError);
  });
});

describe('la envoltura: medidas y frescura', () => {
  it('wrappedKey mide 48, wrapIv 12 y la efímera 32', async () => {
    const b = await generateKeyPair();
    const w = await wrapCircleKey(createCircleKeyBytes(), ctxEnvoltura(b));
    expect(w.wrappedKey).toHaveLength(WRAPPED_KEY_BYTES);
    expect(w.wrapIv).toHaveLength(IV_BYTES);
    expect(w.ephemeralPublicKey).toHaveLength(PUBLIC_KEY_BYTES);
  });

  it('dos envolturas de la misma CK para el mismo destinatario no se parecen: efímera e IV nuevos cada vez', async () => {
    const b = await generateKeyPair();
    const raw = createCircleKeyBytes();
    const ctx = ctxEnvoltura(b);
    const w1 = await wrapCircleKey(raw, ctx);
    const w2 = await wrapCircleKey(raw, ctx);
    expect(toHex(w1.ephemeralPublicKey)).not.toBe(toHex(w2.ephemeralPublicKey));
    expect(toHex(w1.wrapIv)).not.toBe(toHex(w2.wrapIv));
    expect(toHex(w1.wrappedKey)).not.toBe(toHex(w2.wrappedKey));
  });

  it('wrapAad: etiqueta ‖ 16 ‖ 4 ‖ 16 ‖ 32 bytes', async () => {
    const b = await generateKeyPair();
    const aad = wrapAad(ctxEnvoltura(b, { version: 7 }));
    expect(aad).toHaveLength(enc.encode(LABEL_WRAP).length + 16 + 4 + 16 + 32);
    // version en u32 big-endian, justo tras etiqueta y circle_id
    const desde = enc.encode(LABEL_WRAP).length + 16;
    expect(Array.from(aad.slice(desde, desde + 4))).toEqual([0, 0, 0, 7]);
  });
});

// -----------------------------------------------------------------------------
// Relleno, codificación, marcas de tiempo
// -----------------------------------------------------------------------------

describe('el precio de longitud fija (D-4)', () => {
  it('con 1 a 15 cifras enteras el texto cifrado mide siempre 80 bytes y el IV 12', async () => {
    const { ck } = await ckNueva();
    for (let n = 1; n <= 15; n++) {
      const e = await encryptCirclePrice(ck, ctxPrecio(), { amount: `${'9'.repeat(n)}.123456`, currency: 'EUR', unit: 'UD' });
      expect(e.ciphertext).toHaveLength(PRICE_CIPHERTEXT_BYTES);
      expect(e.iv).toHaveLength(IV_BYTES);
    }
  });

  it('con la unidad más larga y la más corta también mide 80', async () => {
    const { ck } = await ckNueva();
    for (const unit of ['A', 'U'.repeat(16)]) {
      const e = await encryptCirclePrice(ck, ctxPrecio(), { amount: '1', currency: 'USD', unit });
      expect(e.ciphertext).toHaveLength(80);
    }
  });

  it('dos cifrados del mismo precio llevan IV distinto y texto cifrado distinto', async () => {
    const { ck } = await ckNueva();
    const e1 = await encryptCirclePrice(ck, ctxPrecio(), PRECIO);
    const e2 = await encryptCirclePrice(ck, ctxPrecio(), PRECIO);
    expect(toHex(e1.iv)).not.toBe(toHex(e2.iv));
    expect(toHex(e1.ciphertext)).not.toBe(toHex(e2.ciphertext));
  });

  it('encodePrice mide 64 bytes y normaliza el importe a 6 decimales', () => {
    const bytes = encodePrice(PRECIO);
    expect(bytes).toHaveLength(PRICE_PLAINTEXT_BYTES);
    expect(new TextDecoder().decode(bytes.slice(0, 16))).toBe('12.500000|EUR|UD');
    expect(Array.from(bytes.slice(16)).every((b) => b === 0)).toBe(true);
    expect(decodePrice(encodePrice({ amount: '7', currency: 'USD', unit: 'UD' })).amount).toBe('7.000000');
  });

  it('encode/decode va y vuelve, y el importe sale normalizado', () => {
    const casos: [Price, Price][] = [
      [{ amount: '12.5', currency: 'EUR', unit: 'UD' }, { amount: '12.500000', currency: 'EUR', unit: 'UD' }],
      [{ amount: '0', currency: 'USD', unit: 'CAJA 10' }, { amount: '0.000000', currency: 'USD', unit: 'CAJA 10' }],
      [{ amount: '0.000001', currency: 'GBP', unit: 'kg' }, { amount: '0.000001', currency: 'GBP', unit: 'kg' }],
      [
        { amount: '999999999999999.999999', currency: 'EUR', unit: 'U'.repeat(16) },
        { amount: '999999999999999.999999', currency: 'EUR', unit: 'U'.repeat(16) },
      ],
    ];
    for (const [entrada, salida] of casos) {
      expect(decodePrice(encodePrice(entrada))).toEqual(salida);
    }
  });

  it.each([
    ['con signo menos', { amount: '-1', currency: 'EUR', unit: 'UD' }],
    ['con signo más', { amount: '+1', currency: 'EUR', unit: 'UD' }],
    ['con exponente', { amount: '1e3', currency: 'EUR', unit: 'UD' }],
    ['con coma decimal', { amount: '1,5', currency: 'EUR', unit: 'UD' }],
    ['importe vacío', { amount: '', currency: 'EUR', unit: 'UD' }],
    ['sin parte entera', { amount: '.5', currency: 'EUR', unit: 'UD' }],
    ['sin decimales tras el punto', { amount: '1.', currency: 'EUR', unit: 'UD' }],
    ['con 7 decimales', { amount: '1.1234567', currency: 'EUR', unit: 'UD' }],
    ['con 16 cifras enteras', { amount: '1234567890123456', currency: 'EUR', unit: 'UD' }],
    ['con espacios', { amount: ' 1', currency: 'EUR', unit: 'UD' }],
    ['moneda de 2 letras', { amount: '1', currency: 'EU', unit: 'UD' }],
    ['moneda en minúsculas', { amount: '1', currency: 'eur', unit: 'UD' }],
    ['moneda de 4 letras', { amount: '1', currency: 'EURO', unit: 'UD' }],
    ['moneda con un dígito', { amount: '1', currency: 'E1R', unit: 'UD' }],
    ['unidad con `|`', { amount: '1', currency: 'EUR', unit: 'a|b' }],
    ['unidad de 17 caracteres', { amount: '1', currency: 'EUR', unit: 'U'.repeat(17) }],
    ['unidad vacía', { amount: '1', currency: 'EUR', unit: '' }],
    ['unidad con un carácter no ASCII', { amount: '1', currency: 'EUR', unit: 'caña' }],
    ['unidad con un salto de línea', { amount: '1', currency: 'EUR', unit: 'a\nb' }],
  ] as [string, Price][])('encodePrice rechaza un precio %s', (_n, p) => {
    expect(() => encodePrice(p)).toThrow();
  });

  it('y no lo cifra: encryptCirclePrice con una entrada inválida también lanza', async () => {
    const { ck } = await ckNueva();
    await expect(encryptCirclePrice(ck, ctxPrecio(), { amount: '-1', currency: 'EUR', unit: 'UD' })).rejects.toThrow();
  });

  it('decodePrice rechaza un relleno que no es todo 0x00 y un texto al que le falta un campo', () => {
    const bytes = encodePrice(PRECIO);
    const sucio = new Uint8Array(bytes);
    sucio[63] = 1;
    expect(() => decodePrice(sucio)).toThrow();

    const sinCampo = new Uint8Array(64);
    sinCampo.set(enc.encode('12.500000|EUR'));
    expect(() => decodePrice(sinCampo)).toThrow();
  });
});

describe('timestampToMicros', () => {
  it('no pierde los microsegundos: dos marcas que difieren en 1 µs dan dos valores que difieren en 1n', () => {
    const a = timestampToMicros('2026-12-04T12:00:00.123456+00:00');
    const b = timestampToMicros('2026-12-04T12:00:00.123457+00:00');
    expect(typeof a).toBe('bigint');
    expect(b - a).toBe(1n);
    // `Date.parse` se quedaría en milisegundos: esto es lo que no vale.
    expect(a % 1000n).toBe(456n);
  });

  it('una marca sin decimales termina en 000000 y un decimal suelto cuenta como décimas', () => {
    expect(timestampToMicros('2026-12-04T12:00:00+00:00') % 1_000_000n).toBe(0n);
    expect(timestampToMicros('2026-12-04T12:00:00.5+00:00') - timestampToMicros('2026-12-04T12:00:00+00:00')).toBe(
      500_000n,
    );
  });
});

// -----------------------------------------------------------------------------
// El contexto debe casar con la CK (decisión del coordinador)
// -----------------------------------------------------------------------------

describe('el contexto de precio debe casar con la CK, antes de tocar ninguna primitiva', () => {
  const primitivas = ['encrypt', 'decrypt', 'deriveKey', 'deriveBits', 'digest', 'importKey'] as const;

  /** Cuenta cuántas veces se toca WebCrypto mientras corre `f`. */
  async function usosDeWebCrypto(f: () => Promise<unknown>): Promise<{ usos: number; error: unknown }> {
    const espias = primitivas.map((m) => vi.spyOn(sub, m));
    let error: unknown = null;
    let usos = 0;
    try {
      await f();
    } catch (e) {
      error = e;
    } finally {
      usos = espias.reduce((n, e) => n + e.mock.calls.length, 0);
      for (const e of espias) e.mockRestore();
    }
    return { usos, error };
  }

  const discrepancias: [string, Partial<PriceContext>][] = [
    ['circle_id', { circleId: OTRO_CIRCLE }],
    ['key_version', { keyVersion: 2 }],
  ];

  it.each(discrepancias)('encryptCirclePrice con otro %s lanza un Error sin tocar WebCrypto', async (_c, cambio) => {
    const { ck } = await ckNueva(1);
    // Ancla: con el contexto bueno cifra.
    await expect(encryptCirclePrice(ck, ctxPrecio(), PRECIO)).resolves.toBeDefined();
    const { usos, error } = await usosDeWebCrypto(() => encryptCirclePrice(ck, ctxPrecio(cambio), PRECIO));
    expect(error).toBeInstanceOf(Error);
    expect(usos).toBe(0);
  });

  it.each(discrepancias)(
    'decryptCirclePrice con otro %s lanza un Error que no es CirclePriceDecryptError, sin tocar WebCrypto',
    async (_c, cambio) => {
      const { ck } = await ckNueva(1);
      const e = await encryptCirclePrice(ck, ctxPrecio(), PRECIO);
      const { usos, error } = await usosDeWebCrypto(() => decryptCirclePrice(ck, ctxPrecio(cambio), e));
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(CirclePriceDecryptError);
      expect(usos).toBe(0);
    },
  );

  it.each(discrepancias)(
    'reencryptCirclePrice con un contexto con otro %s respecto a la CK vieja lanza un Error sin tocar WebCrypto',
    async (_c, cambio) => {
      const { ck: vieja } = await ckNueva(1);
      const { ck: nueva } = await ckNueva(2);
      const e = await encryptCirclePrice(vieja, ctxPrecio(), PRECIO);
      // Ancla: con el contexto bueno recifra.
      await expect(reencryptCirclePrice(vieja, nueva, ctxPrecio(), e)).resolves.toBeDefined();
      const { usos, error } = await usosDeWebCrypto(() => reencryptCirclePrice(vieja, nueva, ctxPrecio(cambio), e));
      expect(error).toBeInstanceOf(Error);
      expect(usos).toBe(0);
    },
  );

  it('reencryptCirclePrice con una CK nueva de otro círculo lanza un Error sin tocar WebCrypto', async () => {
    const { ck: vieja } = await ckNueva(1);
    const { ck: ajena } = await ckNueva(2, OTRO_CIRCLE);
    const e = await encryptCirclePrice(vieja, ctxPrecio(), PRECIO);
    const { usos, error } = await usosDeWebCrypto(() => reencryptCirclePrice(vieja, ajena, ctxPrecio(), e));
    expect(error).toBeInstanceOf(Error);
    expect(usos).toBe(0);
  });
});
