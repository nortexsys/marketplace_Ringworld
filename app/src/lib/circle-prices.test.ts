import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CIRCLE_KEY_BYTES,
  CircleKeyCommitmentError,
  LABEL_WRAP,
  PRICE_CIPHERTEXT_BYTES,
  WRAPPED_KEY_BYTES,
  type PriceContext,
  type WrapContext,
  type WrappedCircleKey,
  commitCircleKey,
  createCircleKeyBytes,
  decryptCirclePrice,
  encryptCirclePrice,
  importCircleKey,
  timestampToMicros,
  unwrapCircleKey,
  wrapAad,
  wrapCircleKey,
} from './circle-crypto';
import { WRITE_BATCH, openCircleKeyOrReject, rotateCircleKey, uploadCirclePrices } from './circle-prices';
import { IV_BYTES, PUBLIC_KEY_BYTES, type SessionKeyPair, fromBytea, generateKeyPair, toHex } from './crypto';

/**
 * La capa de servicio de las tarifas de círculo (ADR-005 §5 D-4, D-6, §7 I-K1 e I-K12, §14; tarea
 * 2.1 de `add-trade-circles`; F-290 para el tamaño del lote).
 *
 * Como T-33 (`hilos.t33-espia.e2ee.parciales.test.ts`), se espía TODO el cliente de Supabase, no
 * solo `rpc`, y se mide por REGLA: se serializa todo lo que se le pasa y no puede aparecer un
 * importe en claro, ni los bytes de la CK en hex ni en base64. Va con ancla positiva (F-047): lo
 * que sale se descifra con la CK y devuelve lo escrito; el aserto negativo mide algo.
 *
 * Sin red. Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */

const CIRCLE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const ORG = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const STAMP = '2026-12-04T12:00:00.123456+00:00';

// Centinelas: ninguno puede salir en claro. Todos llevan un carácter que el hex y el base64 de
// bytes al azar no producen por casualidad (el punto, la X mayúscula seguida de Q y Z).
const IMPORTE = '987654.321';
const IMPORTE_NORMALIZADO = '987654.321000';
const IMPORTE_SIN_PUNTO = '987654321';
const MONEDA = 'XQZ';
const UNIDAD = 'CAJA-CENTINELA';

interface Llamada {
  cadena: string;
  args: unknown[];
}

const { cliente, llamadas, respuestas, errores } = vi.hoisted(() => {
  const llamadas: Llamada[] = [];
  // Respuesta de cada RPC, configurable por test.
  const respuestas: Record<string, (args: unknown) => unknown> = {};
  // Error de cada RPC, por test: recibe los argumentos y el nº de llamada (1, 2…) a esa RPC.
  const errores: Record<string, (args: unknown, n: number) => unknown> = {};
  const cuenta: Record<string, number> = {};

  // Cualquier uso del cliente —rpc, from(...).insert, functions.invoke, channel…— se registra.
  // `rpc` responde con lo que haya en `respuestas`; lo demás responde sin error y sin datos.
  function nodo(ruta: string[]): unknown {
    return new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === 'then') {
          if (ruta.length === 0) return undefined;
          return (ok: (v: unknown) => void) => ok({ data: null, error: null });
        }
        if (typeof prop === 'symbol') return undefined;
        return nodo([...ruta, prop]);
      },
      apply(_t, _this, args: unknown[]) {
        const cadena = ruta.join('.');
        llamadas.push({ cadena, args });
        if (cadena === 'rpc') {
          const nombre = args[0] as string;
          const responde = respuestas[nombre];
          cuenta[nombre] = (cuenta[nombre] ?? 0) + 1;
          const falla = errores[nombre]?.(args[1], cuenta[nombre]!);
          if (falla) return Promise.resolve({ data: null, error: falla });
          return Promise.resolve({ data: responde ? responde(args[1]) : null, error: null });
        }
        return nodo([...ruta, '(llamada)']);
      },
    });
  }

  return {
    cliente: nodo([]) as unknown,
    llamadas,
    respuestas,
    errores: Object.assign(errores, {
      __reiniciar: () => {
        for (const k of Object.keys(cuenta)) delete cuenta[k];
      },
    }),
  };
});

const client = cliente as SupabaseClient;

const rpcs = (nombre: string) => llamadas.filter((l) => l.cadena === 'rpc' && l.args[0] === nombre);

/** Todo lo que se le pasó al cliente, como texto. Los `Uint8Array` se vuelcan en hex con marca. */
function volcado(): string {
  return JSON.stringify(
    llamadas.map((l) => ({ cadena: l.cadena, args: l.args })),
    (_k, v) => {
      if (typeof v === 'bigint') return v.toString();
      if (v instanceof Uint8Array) return `bytes:${toHex(v)}`;
      return v;
    },
  );
}

function enBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

const sub = globalThis.crypto.subtle;
const enc = new TextEncoder();

/** Abre una envoltura leyendo el formato de la ADR a mano (X25519 → HKDF → AES-GCM + AAD). */
async function abrirEnvolturaAMano(w: WrappedCircleKey, ctx: WrapContext, kp: SessionKeyPair): Promise<Uint8Array> {
  const efimera = await sub.importKey('raw', w.ephemeralPublicKey as BufferSource, { name: 'X25519' }, false, []);
  const shared = new Uint8Array(await sub.deriveBits({ name: 'X25519', public: efimera }, kp.privateKey, 256));
  const salt = new Uint8Array([...w.ephemeralPublicKey, ...ctx.recipientPublicKey]);
  const material = await sub.importKey('raw', shared as BufferSource, 'HKDF', false, ['deriveBits']);
  const clave = await sub.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: enc.encode(LABEL_WRAP) as BufferSource },
    material,
    256,
  );
  const aes = await sub.importKey('raw', clave, 'AES-GCM', false, ['decrypt']);
  const raw = await sub.decrypt(
    { name: 'AES-GCM', iv: w.wrapIv as BufferSource, additionalData: wrapAad(ctx) as BufferSource },
    aes,
    w.wrappedKey as BufferSource,
  );
  return new Uint8Array(raw);
}

const HEX_MINUSCULAS = /^[0-9a-f]+$/;

beforeEach(() => {
  llamadas.length = 0;
  for (const k of Object.keys(respuestas)) delete respuestas[k];
  for (const k of Object.keys(errores)) if (k !== '__reiniciar') delete errores[k];
  (errores as unknown as { __reiniciar: () => void }).__reiniciar();
  respuestas.circle_price_stamp = () => STAMP;
  respuestas.write_circle_prices = (args) => (args as { p_rows: unknown[] }).p_rows.length;
});

function filas(n: number, desde = 0) {
  return Array.from({ length: n }, (_, i) => ({
    partKey: `REF-${desde + i}`,
    brandKey: 'SKF',
    price: { amount: IMPORTE, currency: MONEDA, unit: UNIDAD },
  }));
}

// -----------------------------------------------------------------------------
// uploadCirclePrices
// -----------------------------------------------------------------------------

describe('uploadCirclePrices', () => {
  it('ANCLA · pide la marca, cifra y escribe; lo escrito se descifra con la CK y devuelve el precio', async () => {
    const raw = createCircleKeyBytes();
    const ck = await importCircleKey(raw, CIRCLE, 3);

    const total = await uploadCirclePrices(client, ck, {
      circleId: CIRCLE,
      ownerOrgId: ORG,
      rows: [{ partKey: '6204.2RS/C3', brandKey: 'SKF', price: { amount: '12.5', currency: 'EUR', unit: 'UD' } }],
    });

    expect(total).toBe(1);
    expect(rpcs('circle_price_stamp')).toHaveLength(1);
    const escrituras = rpcs('write_circle_prices');
    expect(escrituras).toHaveLength(1);

    const args = escrituras[0]!.args[1] as {
      p_circle_id: string;
      p_key_version: number;
      p_updated_at: string;
      p_rows: { part_key: string; brand_key: string; ciphertext: string; iv: string }[];
    };
    expect(args.p_circle_id).toBe(CIRCLE);
    expect(args.p_key_version).toBe(3);
    expect(args.p_updated_at).toBe(STAMP);
    expect(args.p_rows).toHaveLength(1);

    const fila = args.p_rows[0]!;
    expect(fila.part_key).toBe('6204.2RS/C3');
    expect(fila.brand_key).toBe('SKF');
    const ctx: PriceContext = {
      partKey: fila.part_key,
      brandKey: fila.brand_key,
      circleId: CIRCLE,
      ownerOrgId: ORG,
      keyVersion: 3,
      updatedAtMicros: timestampToMicros(STAMP),
    };
    const claro = await decryptCirclePrice(ck, ctx, { ciphertext: fromBytea(fila.ciphertext), iv: fromBytea(fila.iv) });
    expect(claro).toEqual({ amount: '12.500000', currency: 'EUR', unit: 'UD' });
  });

  it('la marca se pide antes de escribir, una sola vez, y las filas van en el orden de entrada', async () => {
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(7) });

    const rpcLlamadas = llamadas.filter((l) => l.cadena === 'rpc').map((l) => l.args[0]);
    expect(rpcLlamadas[0]).toBe('circle_price_stamp');
    expect(rpcLlamadas.filter((n) => n === 'circle_price_stamp')).toHaveLength(1);
    const rows = (rpcs('write_circle_prices')[0]!.args[1] as { p_rows: { part_key: string }[] }).p_rows;
    expect(rows.map((r) => r.part_key)).toEqual(filas(7).map((f) => f.partKey));
  });

  it('I-K1 · ninguna llamada al cliente lleva un importe en claro ni los bytes de la CK (hex, base64)', async () => {
    const raw = createCircleKeyBytes();
    const ck = await importCircleKey(raw, CIRCLE, 2);

    await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(50) });

    // Ancla (F-047): la medida tiene algo que medir. Hubo llamadas, con filas cifradas, y se descifran.
    const escrituras = rpcs('write_circle_prices');
    expect(escrituras.length).toBeGreaterThan(0);
    const primera = (escrituras[0]!.args[1] as { p_rows: { part_key: string; ciphertext: string; iv: string }[] }).p_rows[0]!;
    const claro = await decryptCirclePrice(
      ck,
      {
        partKey: primera.part_key,
        brandKey: 'SKF',
        circleId: CIRCLE,
        ownerOrgId: ORG,
        keyVersion: 2,
        updatedAtMicros: timestampToMicros(STAMP),
      },
      { ciphertext: fromBytea(primera.ciphertext), iv: fromBytea(primera.iv) },
    );
    expect(claro.amount).toBe(IMPORTE_NORMALIZADO);

    // Regla: sobre TODO lo que se le pasó al cliente.
    const todo = volcado();
    for (const centinela of [IMPORTE, IMPORTE_NORMALIZADO, IMPORTE_SIN_PUNTO, MONEDA, UNIDAD]) {
      expect(todo, `centinela en claro: ${centinela}`).not.toContain(centinela);
    }
    expect(todo).not.toContain(toHex(raw));
    expect(todo).not.toContain(enBase64(raw));
    expect(todo).not.toContain(enBase64(raw).replace(/=+$/, ''));
    // Y no se usa más que `rpc`: ninguna tabla, función ni canal por la puerta de atrás.
    expect(llamadas.filter((l) => l.cadena !== 'rpc')).toEqual([]);
  });

  it(
    'F-290 · 12.001 filas → 3 escrituras de 5.000, 5.000 y 2.001, con la misma marca y la versión de la CK',
    async () => {
      expect(WRITE_BATCH).toBe(5000);
      const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 4);

      const total = await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(12001) });

      expect(total).toBe(12001);
      expect(rpcs('circle_price_stamp')).toHaveLength(1);
      const escrituras = rpcs('write_circle_prices').map(
        (l) =>
          l.args[1] as {
            p_circle_id: string;
            p_key_version: number;
            p_updated_at: string;
            p_rows: { part_key: string; ciphertext: string; iv: string }[];
          },
      );
      expect(escrituras.map((e) => e.p_rows.length)).toEqual([5000, 5000, 2001]);
      for (const e of escrituras) {
        expect(e.p_updated_at).toBe(STAMP);
        expect(e.p_key_version).toBe(4);
        expect(e.p_circle_id).toBe(CIRCLE);
        for (const r of e.p_rows) {
          expect(r.ciphertext).toMatch(HEX_MINUSCULAS);
          expect(r.iv).toMatch(HEX_MINUSCULAS);
          if (r.ciphertext.length !== PRICE_CIPHERTEXT_BYTES * 2 || r.iv.length !== IV_BYTES * 2) {
            throw new Error(`fila ${r.part_key}: ciphertext ${r.ciphertext.length / 2} B, iv ${r.iv.length / 2} B`);
          }
        }
      }
      // Todas las filas, una vez, en orden.
      const claves = escrituras.flatMap((e) => e.p_rows.map((r) => r.part_key));
      expect(claves).toHaveLength(12001);
      expect(claves[0]).toBe('REF-0');
      expect(claves[5000]).toBe('REF-5000');
      expect(claves[12000]).toBe('REF-12000');
    },
    120_000,
  );

  it('devuelve la suma de lo que devuelve write_circle_prices en cada lote, no el número de filas enviadas', async () => {
    respuestas.write_circle_prices = () => 7;
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    const total = await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(WRITE_BATCH + 1) });
    expect(rpcs('write_circle_prices')).toHaveLength(2);
    expect(total).toBe(14);
  }, 60_000);

  it('con 0 filas devuelve 0 y no llama a ninguna RPC, ni a circle_price_stamp', async () => {
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    const total = await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: [] });
    expect(total).toBe(0);
    expect(llamadas).toEqual([]);
  });

  it('si circle_price_stamp devuelve un error, lanza y no escribe nada', async () => {
    errores.circle_price_stamp = () => ({ message: 'no hay marca' });
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    await expect(
      uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(3) }),
    ).rejects.toThrow();
    expect(rpcs('write_circle_prices')).toHaveLength(0);
  });

  it('un error en el lote 2 de 3 lanza y no envía el lote 3', async () => {
    errores.write_circle_prices = (_a, n) => (n === 2 ? { message: 'rechazado' } : null);
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    await expect(
      uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(12001) }),
    ).rejects.toThrow();
    expect(rpcs('write_circle_prices')).toHaveLength(2);
  }, 120_000);

  it('exactamente WRITE_BATCH filas van en una sola escritura, y una más en dos', async () => {
    const ck = await importCircleKey(createCircleKeyBytes(), CIRCLE, 1);
    await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(WRITE_BATCH) });
    expect(rpcs('write_circle_prices')).toHaveLength(1);

    llamadas.length = 0;
    await uploadCirclePrices(client, ck, { circleId: CIRCLE, ownerOrgId: ORG, rows: filas(WRITE_BATCH + 1) });
    expect(rpcs('write_circle_prices').map((l) => (l.args[1] as { p_rows: unknown[] }).p_rows.length)).toEqual([
      WRITE_BATCH,
      1,
    ]);
  }, 60_000);
});

// -----------------------------------------------------------------------------
// rotateCircleKey
// -----------------------------------------------------------------------------

describe('rotateCircleKey', () => {
  async function destinatarios(n: number) {
    return Promise.all(
      Array.from({ length: n }, async (_, i) => ({
        memberId: `00000000-0000-4000-8000-00000000000${i + 1}`,
        kp: await generateKeyPair(),
      })),
    );
  }

  type ArgsRotar = {
    p_circle_id: string;
    p_new_version: number;
    p_commitment: string;
    p_wraps: {
      member_id: string;
      public_key: string;
      wrapped_key: string;
      wrap_iv: string;
      ephemeral_public_key: string;
    }[];
  };

  it('ANCLA · manda una envoltura por destinatario con el compromiso de la CK devuelta, y cada uno la abre', async () => {
    const dest = await destinatarios(3);
    const ck = await rotateCircleKey(client, {
      circleId: CIRCLE,
      newVersion: 2,
      recipients: dest.map((d) => ({ memberId: d.memberId, publicKey: d.kp.publicKey })),
    });

    expect(ck.circleId).toBe(CIRCLE);
    expect(ck.version).toBe(2);
    expect(ck.key.extractable).toBe(false);

    const llamadasRotar = rpcs('rotate_circle_key');
    expect(llamadasRotar).toHaveLength(1);
    const args = llamadasRotar[0]!.args[1] as ArgsRotar;
    expect(Object.keys(args).sort()).toEqual(['p_circle_id', 'p_commitment', 'p_new_version', 'p_wraps']);
    expect(args.p_circle_id).toBe(CIRCLE);
    expect(args.p_new_version).toBe(2);
    expect(args.p_commitment).toMatch(HEX_MINUSCULAS);
    expect(args.p_wraps).toHaveLength(3);

    // Cada destinatario abre la suya con el compromiso enviado: la CK devuelta es la de las envolturas.
    const compromiso = fromBytea(args.p_commitment);
    const precioCtx: PriceContext = {
      partKey: 'REF-1',
      brandKey: 'SKF',
      circleId: CIRCLE,
      ownerOrgId: ORG,
      keyVersion: 2,
      updatedAtMicros: 1n,
    };
    const cifrado = await encryptCirclePrice(ck, precioCtx, { amount: '5', currency: 'EUR', unit: 'UD' });

    for (const d of dest) {
      const w = args.p_wraps.find((x) => x.member_id === d.memberId);
      expect(w, `falta la envoltura de ${d.memberId}`).toBeDefined();
      expect(w!.public_key).toBe(toHex(d.kp.publicKey));
      for (const campo of [w!.public_key, w!.wrapped_key, w!.wrap_iv, w!.ephemeral_public_key]) {
        expect(campo).toMatch(HEX_MINUSCULAS);
      }
      expect(fromBytea(w!.wrapped_key)).toHaveLength(WRAPPED_KEY_BYTES);
      expect(fromBytea(w!.wrap_iv)).toHaveLength(IV_BYTES);
      expect(fromBytea(w!.ephemeral_public_key)).toHaveLength(PUBLIC_KEY_BYTES);

      const envuelta: WrappedCircleKey = {
        wrappedKey: fromBytea(w!.wrapped_key),
        wrapIv: fromBytea(w!.wrap_iv),
        ephemeralPublicKey: fromBytea(w!.ephemeral_public_key),
      };
      const ctx: WrapContext = {
        circleId: CIRCLE,
        version: 2,
        recipientMemberId: d.memberId,
        recipientPublicKey: d.kp.publicKey,
      };
      const suya = await unwrapCircleKey(envuelta, ctx, d.kp, compromiso);
      // Es la misma clave: lo cifrado con la devuelta se lee con la desenvuelta.
      expect(await decryptCirclePrice(suya, precioCtx, cifrado)).toEqual({
        amount: '5.000000',
        currency: 'EUR',
        unit: 'UD',
      });
    }

    // Una efímera por envoltura.
    expect(new Set(args.p_wraps.map((w) => w.ephemeral_public_key)).size).toBe(3);
  });

  it('I-K1 · la CK no sale: ni sus bytes en hex ni en base64 aparecen en nada de lo que se pasó al cliente', async () => {
    const dest = await destinatarios(2);
    await rotateCircleKey(client, {
      circleId: CIRCLE,
      newVersion: 2,
      recipients: dest.map((d) => ({ memberId: d.memberId, publicKey: d.kp.publicKey })),
    });

    const args = rpcs('rotate_circle_key')[0]!.args[1] as ArgsRotar;
    // Los bytes de la CK, leyendo una envoltura a mano (la CK importada no se puede exportar).
    const d0 = dest[0]!;
    const w = args.p_wraps.find((x) => x.member_id === d0.memberId)!;
    const raw = await abrirEnvolturaAMano(
      { wrappedKey: fromBytea(w.wrapped_key), wrapIv: fromBytea(w.wrap_iv), ephemeralPublicKey: fromBytea(w.ephemeral_public_key) },
      { circleId: CIRCLE, version: 2, recipientMemberId: d0.memberId, recipientPublicKey: d0.kp.publicKey },
      d0.kp,
    );
    // Ancla: esos son de verdad los bytes de la CK (su compromiso es el enviado) y la medida mide algo.
    expect(raw).toHaveLength(CIRCLE_KEY_BYTES);
    expect(toHex(await commitCircleKey(raw))).toBe(args.p_commitment);

    const todo = volcado();
    expect(todo).not.toContain(toHex(raw));
    expect(todo).not.toContain(enBase64(raw));
    expect(todo).not.toContain(enBase64(raw).replace(/=+$/, ''));
    // El compromiso es lo único derivado de la CK que viaja, y no es la CK.
    expect(args.p_commitment).not.toBe(toHex(raw));
    // Solo `rpc`.
    expect(llamadas.filter((l) => l.cadena !== 'rpc')).toEqual([]);
  });
});

describe('rotateCircleKey · errores de la base', () => {
  it('si rotate_circle_key devuelve un error, lanza (otro navegador rotó antes: no se toma la clave como buena)', async () => {
    errores.rotate_circle_key = () => ({ message: 'versión ya creada' });
    const kp = await generateKeyPair();
    await expect(
      rotateCircleKey(client, {
        circleId: CIRCLE,
        newVersion: 2,
        recipients: [{ memberId: '00000000-0000-4000-8000-000000000001', publicKey: kp.publicKey }],
      }),
    ).rejects.toThrow();
    expect(rpcs('rotate_circle_key')).toHaveLength(1);
  });
});

// -----------------------------------------------------------------------------
// openCircleKeyOrReject
// -----------------------------------------------------------------------------

describe('openCircleKeyOrReject · I-K12 reparación', () => {
  async function envoltura() {
    const kp = await generateKeyPair();
    const ctx: WrapContext = {
      circleId: CIRCLE,
      version: 5,
      recipientMemberId: '00000000-0000-4000-8000-0000000000aa',
      recipientPublicKey: kp.publicKey,
    };
    const raw = createCircleKeyBytes();
    return { kp, ctx, raw, wrap: await wrapCircleKey(raw, ctx), commitment: await commitCircleKey(raw) };
  }

  it('con una envoltura buena no llama a nada y devuelve la CK', async () => {
    const { kp, ctx, wrap, commitment, raw } = await envoltura();
    const ck = await openCircleKeyOrReject(client, { wrap, ctx, keyPair: kp, commitment });

    expect(ck).not.toBeNull();
    expect(ck!.circleId).toBe(CIRCLE);
    expect(ck!.version).toBe(5);
    expect(llamadas).toEqual([]);
    // Es la CK: lo cifrado con ella lo abre la que se importa de los bytes.
    const precioCtx: PriceContext = {
      partKey: 'X',
      brandKey: 'Y',
      circleId: CIRCLE,
      ownerOrgId: ORG,
      keyVersion: 5,
      updatedAtMicros: 7n,
    };
    const e = await encryptCirclePrice(ck!, precioCtx, { amount: '1', currency: 'EUR', unit: 'UD' });
    const importada = await importCircleKey(raw, CIRCLE, 5);
    expect((await decryptCirclePrice(importada, precioCtx, e)).amount).toBe('1.000000');
  });

  it('con un compromiso que no casa llama a reject_circle_wrap con { p_circle_id, p_version } y devuelve null', async () => {
    const { kp, ctx, wrap } = await envoltura();
    const compromisoAjeno = await commitCircleKey(createCircleKeyBytes());

    // Ancla: es un fallo de compromiso, no de otra cosa.
    await expect(unwrapCircleKey(wrap, ctx, kp, compromisoAjeno)).rejects.toBeInstanceOf(CircleKeyCommitmentError);

    const ck = await openCircleKeyOrReject(client, { wrap, ctx, keyPair: kp, commitment: compromisoAjeno });

    expect(ck).toBeNull();
    const rechazos = rpcs('reject_circle_wrap');
    expect(rechazos).toHaveLength(1);
    expect(rechazos[0]!.args[1]).toEqual({ p_circle_id: CIRCLE, p_version: 5 });
    expect(llamadas).toHaveLength(1);
  });

  it('con una envoltura que no abre (GCM) también la anula y devuelve null', async () => {
    const { kp, ctx, wrap, commitment } = await envoltura();
    const rota = { ...wrap, wrappedKey: new Uint8Array(wrap.wrappedKey) };
    rota.wrappedKey[0] = rota.wrappedKey[0]! ^ 1;

    const ck = await openCircleKeyOrReject(client, { wrap: rota, ctx, keyPair: kp, commitment });

    expect(ck).toBeNull();
    expect(rpcs('reject_circle_wrap')).toHaveLength(1);
    expect(rpcs('reject_circle_wrap')[0]!.args[1]).toEqual({ p_circle_id: CIRCLE, p_version: 5 });
  });

  it('si reject_circle_wrap devuelve un error, lanza: no se da por reparada una envoltura que sigue ahí', async () => {
    errores.reject_circle_wrap = () => ({ message: 'no permitido' });
    const { kp, ctx, wrap } = await envoltura();
    const compromisoAjeno = await commitCircleKey(createCircleKeyBytes());
    await expect(
      openCircleKeyOrReject(client, { wrap, ctx, keyPair: kp, commitment: compromisoAjeno }),
    ).rejects.toThrow();
    expect(rpcs('reject_circle_wrap')).toHaveLength(1);
  });

  it('otros errores se propagan y NO anulan la envoltura (un fallo nuestro no debe borrar una fila buena)', async () => {
    const { ctx, wrap, commitment } = await envoltura();
    const parSinPrivada = { privateKey: {} as CryptoKey, publicKey: ctx.recipientPublicKey } as SessionKeyPair;

    await expect(
      openCircleKeyOrReject(client, { wrap, ctx, keyPair: parSinPrivada, commitment }),
    ).rejects.toThrow();
    expect(rpcs('reject_circle_wrap')).toHaveLength(0);
  });
});
