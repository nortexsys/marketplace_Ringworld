import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_OVERHEAD_BYTES,
  LABEL_ATTACHMENT_FILE,
  LABEL_ATTACHMENT_META,
  MAX_ATTACHMENT_BYTES,
  attachmentPath,
  buildDirectOrderContent,
  checkAttachment,
  checkDirectOrder,
  decryptAttachment,
  decryptAttachmentMeta,
  encryptAttachment,
  parseDirectOrderContent,
  sniffAttachmentType,
} from './order-crypto';
import type { Price } from './circle-crypto';
import { IV_BYTES, fromBytea, generateCek } from './crypto';
import vectores from './order-crypto.vectors.json';

/**
 * Contrato de `order-crypto.ts` (add-purchase-orders 2.1; design §4 y §6; ADR-005 D-9, I-K8, T-13).
 * Escrito antes que el código y por otra mano: no se ajusta a la implementación.
 */

const subtle = globalThis.crypto.subtle;
const hex = (s: string) => fromBytea(s);
const importCek = (h: string) => subtle.importKey('raw', new Uint8Array(hex(h)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const enc = new TextEncoder();

const PEDIDO = '11111111-2222-4333-8444-555555555555';
const OBJETO = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const RUTA = `${PEDIDO}/${OBJETO}`;
const OTRA_RUTA = `${PEDIDO}/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee`;

const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 1, 2, 3]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]);
const GIF = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]);
const EXE = Uint8Array.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]);
const TEXTO = enc.encode('hola, esto es texto plano');

const precio = (amount = '12.50', currency = 'EUR', unit = 'ud'): Price => ({ amount, currency, unit });

describe('vectores de respuesta conocida (adjuntos)', () => {
  it('hay al menos un nombre con acentos y ñ', () => {
    expect(vectores.attachments.some((v) => /[áéíóúñÑ]/.test(v.meta.name))).toBe(true);
  });

  it('las etiquetas son las del contrato', () => {
    expect(vectores.labels.file).toBe(LABEL_ATTACHMENT_FILE);
    expect(vectores.labels.meta).toBe(LABEL_ATTACHMENT_META);
  });

  for (const [i, v] of vectores.attachments.entries()) {
    it(`vector ${i}: decryptAttachment abre el cuerpo`, async () => {
      const cek = await importCek(v.cek);
      const claro = await decryptAttachment(hex(v.body), v.path, cek);
      expect(Array.from(claro)).toEqual(Array.from(hex(v.plaintext)));
    });

    it(`vector ${i}: decryptAttachmentMeta abre los metadatos`, async () => {
      const cek = await importCek(v.cek);
      const meta = await decryptAttachmentMeta(hex(v.metaCiphertext), hex(v.metaIv), v.path, cek);
      expect(meta).toEqual(v.meta);
    });

    it(`vector ${i}: el cuerpo empieza por el IV y mide claro + sobrecoste`, () => {
      const body = hex(v.body);
      expect(Array.from(body.slice(0, IV_BYTES))).toEqual(Array.from(hex(v.iv)));
      expect(body.length).toBe(hex(v.plaintext).length + ATTACHMENT_OVERHEAD_BYTES);
    });

    it(`vector ${i}: con otra ruta no abre`, async () => {
      const cek = await importCek(v.cek);
      await expect(decryptAttachment(hex(v.body), OTRA_RUTA, cek)).rejects.toThrow();
      await expect(decryptAttachmentMeta(hex(v.metaCiphertext), hex(v.metaIv), OTRA_RUTA, cek)).rejects.toThrow();
    });
  }
});

describe('encryptAttachment / decryptAttachment', () => {
  it('ida y vuelta de fichero y metadatos', async () => {
    const cek = await generateCek();
    const meta = { name: 'albarán ñandú.pdf', type: 'application/pdf' as const };
    const e = await encryptAttachment(PDF, meta, RUTA, cek);
    expect(Array.from(await decryptAttachment(e.body, RUTA, cek))).toEqual(Array.from(PDF));
    expect(await decryptAttachmentMeta(e.metaCiphertext, e.metaIv, RUTA, cek)).toEqual(meta);
  });

  it('el cuerpo mide el claro más ATTACHMENT_OVERHEAD_BYTES', async () => {
    const cek = await generateCek();
    const e = await encryptAttachment(PNG, { name: 'a.png', type: 'image/png' }, RUTA, cek);
    expect(e.body.length).toBe(PNG.length + ATTACHMENT_OVERHEAD_BYTES);
    expect(e.metaIv.length).toBe(IV_BYTES);
  });

  it('dos cifrados del mismo fichero llevan IV distinto', async () => {
    const cek = await generateCek();
    const m = { name: 'a.pdf', type: 'application/pdf' as const };
    const a = await encryptAttachment(PDF, m, RUTA, cek);
    const b = await encryptAttachment(PDF, m, RUTA, cek);
    expect(Array.from(a.body.slice(0, IV_BYTES))).not.toEqual(Array.from(b.body.slice(0, IV_BYTES)));
    expect(Array.from(a.metaIv)).not.toEqual(Array.from(b.metaIv));
  });

  it('no descifra con otra ruta (fichero movido de pedido)', async () => {
    const cek = await generateCek();
    const e = await encryptAttachment(PDF, { name: 'a.pdf', type: 'application/pdf' }, RUTA, cek);
    const movida = `99999999-2222-4333-8444-555555555555/${OBJETO}`;
    await expect(decryptAttachment(e.body, movida, cek)).rejects.toThrow();
    await expect(decryptAttachmentMeta(e.metaCiphertext, e.metaIv, movida, cek)).rejects.toThrow();
  });

  it('no descifra con otra CEK', async () => {
    const e = await encryptAttachment(PDF, { name: 'a.pdf', type: 'application/pdf' }, RUTA, await generateCek());
    const otra = await generateCek();
    await expect(decryptAttachment(e.body, RUTA, otra)).rejects.toThrow();
    await expect(decryptAttachmentMeta(e.metaCiphertext, e.metaIv, RUTA, otra)).rejects.toThrow();
  });

  it('no descifra con un byte cambiado', async () => {
    const cek = await generateCek();
    const e = await encryptAttachment(PDF, { name: 'a.pdf', type: 'application/pdf' }, RUTA, cek);
    const body = e.body.slice();
    body[body.length - 1]! ^= 1;
    await expect(decryptAttachment(body, RUTA, cek)).rejects.toThrow();
    const iv = body.slice();
    iv[0]! ^= 1;
    await expect(decryptAttachment(iv, RUTA, cek)).rejects.toThrow();
    const meta = e.metaCiphertext.slice();
    meta[0]! ^= 1;
    await expect(decryptAttachmentMeta(meta, e.metaIv, RUTA, cek)).rejects.toThrow();
  });

  it('intercambiar fichero y metadatos no abre (etiquetas distintas)', async () => {
    const cek = await generateCek();
    const e = await encryptAttachment(PDF, { name: 'a.pdf', type: 'application/pdf' }, RUTA, cek);
    // Meta presentado como fichero: cuerpo = metaIv ‖ metaCiphertext
    const comoFichero = new Uint8Array([...e.metaIv, ...e.metaCiphertext]);
    await expect(decryptAttachment(comoFichero, RUTA, cek)).rejects.toThrow();
    // Fichero presentado como meta
    await expect(
      decryptAttachmentMeta(e.body.slice(IV_BYTES), e.body.slice(0, IV_BYTES), RUTA, cek),
    ).rejects.toThrow();
  });
});

describe('sniffAttachmentType / checkAttachment', () => {
  it('reconoce PDF, PNG y JPEG por sus bytes', () => {
    expect(sniffAttachmentType(PDF)).toBe('application/pdf');
    expect(sniffAttachmentType(PNG)).toBe('image/png');
    expect(sniffAttachmentType(JPEG)).toBe('image/jpeg');
  });

  it('devuelve null para GIF, texto, ejecutable y vacío', () => {
    expect(sniffAttachmentType(GIF)).toBeNull();
    expect(sniffAttachmentType(TEXTO)).toBeNull();
    expect(sniffAttachmentType(EXE)).toBeNull();
    expect(sniffAttachmentType(new Uint8Array(0))).toBeNull();
  });

  it('checkAttachment acepta PDF, PNG y JPEG', () => {
    expect(checkAttachment(PDF)).toBeNull();
    expect(checkAttachment(PNG)).toBeNull();
    expect(checkAttachment(JPEG)).toBeNull();
  });

  it('checkAttachment acepta justo MAX_ATTACHMENT_BYTES', () => {
    const grande = new Uint8Array(MAX_ATTACHMENT_BYTES);
    grande.set(PDF);
    expect(checkAttachment(grande)).toBeNull();
  });

  it('checkAttachment rechaza vacío, demasiado grande, GIF, texto y .exe con un motivo en castellano', () => {
    const demasiado = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
    demasiado.set(PDF);
    for (const malo of [new Uint8Array(0), demasiado, GIF, TEXTO, EXE]) {
      const motivo = checkAttachment(malo);
      expect(typeof motivo).toBe('string');
      expect((motivo as string).length).toBeGreaterThan(5);
    }
  });
});

describe('attachmentPath', () => {
  it('forma {uuid}/{uuid} en minúsculas', () => {
    expect(attachmentPath(PEDIDO.toUpperCase(), OBJETO.toUpperCase())).toBe(RUTA);
    expect(attachmentPath(PEDIDO, OBJETO)).toBe(RUTA);
  });

  it('lanza con algo que no es UUID', () => {
    expect(() => attachmentPath('no-es-uuid', OBJETO)).toThrow();
    expect(() => attachmentPath(PEDIDO, 'tampoco')).toThrow();
    expect(() => attachmentPath('', OBJETO)).toThrow();
  });

  it("lanza con '/' o '..' colados", () => {
    expect(() => attachmentPath(`${PEDIDO}/x`, OBJETO)).toThrow();
    expect(() => attachmentPath(PEDIDO, `../${OBJETO}`)).toThrow();
    expect(() => attachmentPath('..', OBJETO)).toThrow();
    expect(() => attachmentPath(PEDIDO, `${OBJETO}/..`)).toThrow();
  });
});

describe('contenido del pedido directo', () => {
  it('buildDirectOrderContent: kind PEDIDO_DIRECTO, precio tal cual y nota recortada', () => {
    const c = buildDirectOrderContent(precio(), '  entregar por la mañana  ');
    expect(c).toEqual({ kind: 'PEDIDO_DIRECTO', price: precio(), notes: 'entregar por la mañana' });
  });

  it('nota vacía, en blanco, null o ausente queda null', () => {
    expect(buildDirectOrderContent(precio(), '').notes).toBeNull();
    expect(buildDirectOrderContent(precio(), '   \n ').notes).toBeNull();
    expect(buildDirectOrderContent(precio(), null).notes).toBeNull();
    expect(buildDirectOrderContent(precio()).notes).toBeNull();
  });

  it('no incluye transporte ni plazo', () => {
    const c = buildDirectOrderContent(precio(), 'x') as unknown as Record<string, unknown>;
    expect(Object.keys(c).sort()).toEqual(['kind', 'notes', 'price']);
    expect(JSON.stringify(c)).not.toMatch(/transport|plazo|lead/i);
  });

  it('parse acepta lo que construye build (también tras JSON)', () => {
    const c = buildDirectOrderContent(precio('3.1415', 'USD', 'kg'), 'ok');
    expect(parseDirectOrderContent(JSON.parse(JSON.stringify(c)))).toEqual(c);
    const sinNota = buildDirectOrderContent(precio());
    expect(parseDirectOrderContent(JSON.parse(JSON.stringify(sinNota)))).toEqual(sinNota);
  });

  it('parse rechaza formas malas', () => {
    const bueno = { kind: 'PEDIDO_DIRECTO', price: precio(), notes: null };
    const malos: unknown[] = [
      null,
      undefined,
      'texto',
      42,
      [],
      {},
      { kind: 'PEDIDO_DIRECTO', notes: null },
      { ...bueno, kind: 'OFERTA' },
      { ...bueno, kind: undefined },
      { ...bueno, price: null },
      { ...bueno, price: { amount: 12.5, currency: 'EUR', unit: 'ud' } },
      { ...bueno, price: { amount: '12.5', currency: 'EUR' } },
      { ...bueno, price: { amount: '12.5', currency: 3, unit: 'ud' } },
      { ...bueno, price: { amount: '12.5', currency: 'EUR', unit: null } },
      { ...bueno, notes: 5 },
      { ...bueno, notes: undefined },
    ];
    for (const m of malos) expect(() => parseDirectOrderContent(m)).toThrow();
  });
});

describe('checkDirectOrder', () => {
  const base = {
    orderPrice: precio(),
    rowPrice: precio(),
    rowUpdatedAt: '2026-12-01T10:00:00.000000+00:00',
    orderCreatedAt: '2026-12-01T11:00:00.000000+00:00',
    rememberedUpdatedAt: '2026-12-01T10:00:00.000000+00:00' as string | null,
  };

  // Escenario «el precio del pedido no coincide con la copia» (I-K8)
  it('I-K8 coincide: mismo importe, divisa y unidad', () => {
    expect(checkDirectOrder(base).matches).toBe(true);
  });

  it('I-K8 «el precio del pedido no coincide con la copia»: importe distinto', () => {
    expect(checkDirectOrder({ ...base, orderPrice: precio('12.51') }).matches).toBe(false);
  });

  it('I-K8 no coincide: divisa distinta', () => {
    expect(checkDirectOrder({ ...base, orderPrice: precio('12.50', 'USD') }).matches).toBe(false);
  });

  it('I-K8 no coincide: unidad distinta', () => {
    expect(checkDirectOrder({ ...base, orderPrice: precio('12.50', 'EUR', 'kg') }).matches).toBe(false);
  });

  // Escenario «un pedido honrado no se marca»
  it('«un pedido honrado no se marca»: el precio cambia después y el pedido sigue en ok', () => {
    // El pedido copia la fila de las 10:00; Beta cambia el precio a las 12:00 (la copia del pedido no cambia).
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:00:00.000000+00:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.000000+00:00',
    });
    expect(r).toEqual({ matches: true, freshness: 'ok' });
  });

  it('«un pedido honrado no se marca»: una marca recordada posterior al pedido no lo marca', () => {
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:00:00.000000+00:00',
      orderCreatedAt: '2026-12-01T11:00:00.000000+00:00',
      rememberedUpdatedAt: '2026-12-01T12:00:00.000000+00:00',
    });
    expect(r.freshness).toBe('ok');
    expect(r.matches).toBe(true);
  });

  // Escenario «el servidor sirve una fila anterior» (T-13)
  it('«el servidor sirve una fila anterior»: fila de 9:00, recuerda 10:00, pedido 11:00 -> anterior', () => {
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T09:00:00.000000+00:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.000000+00:00',
      orderCreatedAt: '2026-12-01T11:00:00.000000+00:00',
    });
    expect(r.freshness).toBe('anterior');
    expect(r.matches).toBe(true);
  });

  it('T-13 la copia igual a la recordada es ok', () => {
    expect(checkDirectOrder(base).freshness).toBe('ok');
  });

  it('T-13 la copia más nueva que la recordada es ok', () => {
    expect(
      checkDirectOrder({ ...base, rowUpdatedAt: '2026-12-01T10:30:00.000000+00:00' }).freshness,
    ).toBe('ok');
  });

  // Escenario «sin registro local no hay comprobación de frescura»
  it('«sin registro local no hay comprobación de frescura»: sin-registro y matches se calcula igual', () => {
    expect(checkDirectOrder({ ...base, rememberedUpdatedAt: null })).toEqual({
      matches: true,
      freshness: 'sin-registro',
    });
    expect(checkDirectOrder({ ...base, rememberedUpdatedAt: null, orderPrice: precio('99') })).toEqual({
      matches: false,
      freshness: 'sin-registro',
    });
  });

  it('I-K8 y T-13 son independientes: precio distinto y fila anterior marcan las dos', () => {
    const r = checkDirectOrder({
      ...base,
      orderPrice: precio('1'),
      rowUpdatedAt: '2026-12-01T09:00:00.000000+00:00',
    });
    expect(r).toEqual({ matches: false, freshness: 'anterior' });
  });

  it('compara con microsegundos: la copia un microsegundo anterior a la recordada es anterior', () => {
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:00:00.123455+00:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.123456+00:00',
    });
    expect(r.freshness).toBe('anterior');
  });

  it('compara con microsegundos: marcas iguales al microsegundo son ok', () => {
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:00:00.123456+00:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.123456+00:00',
    });
    expect(r.freshness).toBe('ok');
  });

  it('compara con microsegundos: la copia un microsegundo posterior es ok', () => {
    const r = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:00:00.123457+00:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.123456+00:00',
    });
    expect(r.freshness).toBe('ok');
  });

  it('una recordada que difiere del pedido solo en el microsegundo: anterior solo si es estrictamente anterior', () => {
    const anterior = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:59:59.000000+00:00',
      rememberedUpdatedAt: '2026-12-01T11:00:00.000000+00:00',
      orderCreatedAt: '2026-12-01T11:00:00.000001+00:00',
    });
    expect(anterior.freshness).toBe('anterior');
    const igual = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T10:59:59.000000+00:00',
      rememberedUpdatedAt: '2026-12-01T11:00:00.000000+00:00',
      orderCreatedAt: '2026-12-01T11:00:00.000000+00:00',
    });
    expect(igual.freshness).toBe('ok');
  });

  it('distintos husos: +00:00, Z y +02:00 son el mismo instante', () => {
    const mismoInstante = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T12:00:00.500000+02:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.500000Z',
      orderCreatedAt: '2026-12-01T11:00:00+00:00',
    });
    expect(mismoInstante.freshness).toBe('ok');
    const anterior = checkDirectOrder({
      ...base,
      rowUpdatedAt: '2026-12-01T11:59:59.999999+02:00',
      rememberedUpdatedAt: '2026-12-01T10:00:00.000000Z',
      orderCreatedAt: '2026-12-01T11:00:00+00:00',
    });
    expect(anterior.freshness).toBe('anterior');
  });
});
