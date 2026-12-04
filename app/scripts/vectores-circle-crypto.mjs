// Generador de los vectores de respuesta conocida de `app/src/lib/circle-crypto.ts`
// (ADR-005 §5 D-1, D-2, D-4 y §14 E-2; tarea 2.1 de `add-trade-circles`).
//
// Usa SOLO `node:crypto` y no importa nada del código bajo prueba: un vector que saliera
// del propio módulo no mediría nada. Es determinista (todo es fijo): volver a correrlo
// reproduce el JSON byte a byte.
//
//   node app/scripts/vectores-circle-crypto.mjs
//
// Escrito por Claude Code como autor de tests; no es del arnés ni lo lee el Coder.

import { createCipheriv, createHash, hkdfSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SALIDA = resolve(dirname(fileURLToPath(import.meta.url)), '../src/lib/circle-crypto.vectors.json');

const LABEL_COMMIT = 'ringworld/circle-key-commit/v1';
const LABEL_WRAP = 'ringworld/circle-key-wrap/v1';
const LABEL_PRICE_KEY = 'ringworld/circle-price-key/v1';
const LABEL_PRICE = 'ringworld/circle-price/v2';

// ---- formatos de la ADR -----------------------------------------------------------------

const utf8 = (s) => Buffer.from(s, 'utf8');
const uuid16 = (u) => {
  const hex = u.replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new Error(`uuid inválido: ${u}`);
  return Buffer.from(hex, 'hex');
};
const u32be = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const i64be = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64BE(BigInt(n));
  return b;
};
const hkdf = (ikm, salt, info, len = 32) => Buffer.from(hkdfSync('sha256', ikm, salt, info, len));

const commitment = (ck) => hkdf(ck, Buffer.alloc(0), utf8(LABEL_COMMIT));

const wrapAad = ({ circleId, version, recipientMemberId, recipientPublicKey }) =>
  Buffer.concat([utf8(LABEL_WRAP), uuid16(circleId), u32be(version), uuid16(recipientMemberId), recipientPublicKey]);

const priceAad = ({ partKey, brandKey, circleId, ownerOrgId, keyVersion, updatedAtMicros }) =>
  Buffer.concat([
    utf8(LABEL_PRICE),
    createHash('sha256').update(Buffer.concat([utf8(partKey), Buffer.from([0]), utf8(brandKey)])).digest(),
    uuid16(circleId),
    uuid16(ownerOrgId),
    u32be(keyVersion),
    i64be(updatedAtMicros),
  ]);

const priceKey = (ck, circleId, ownerOrgId) =>
  hkdf(ck, uuid16(circleId), Buffer.concat([utf8(LABEL_PRICE_KEY), uuid16(ownerOrgId)]));

function encodePrice({ amount, currency, unit }) {
  if (!/^\d{1,15}(\.\d{1,6})?$/.test(amount)) throw new Error(`importe inválido: ${amount}`);
  const [ent, dec = ''] = amount.split('.');
  const normal = `${ent}.${dec.padEnd(6, '0')}`;
  const texto = utf8(`${normal}|${currency}|${unit}`);
  if (texto.length > 64) throw new Error('no cabe en 64 bytes');
  return Buffer.concat([texto, Buffer.alloc(64 - texto.length)]);
}

function aesGcm(key, iv, aad, plaintext) {
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return Buffer.concat([ct, c.getAuthTag()]); // el mismo orden que WebCrypto: texto ‖ etiqueta
}

function timestampToMicros(iso) {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(iso);
  if (!m) throw new Error(`marca inválida: ${iso}`);
  const ms = BigInt(Date.parse(`${m[1]}${m[3]}`)); // sin fracción: los µs se suman aparte
  return ms * 1000n + BigInt((m[2] ?? '').padEnd(6, '0'));
}

// ---- entradas fijas ---------------------------------------------------------------------

const CK1 = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
const CK2 = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i));
const CIRCLE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const OTRO_CIRCLE = '7a7a7a7a-1111-4222-8333-444455556666';
const ORG_A = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const ORG_B = 'b2c3d4e5-f607-4891-9bcd-ef0123456789';
const MIEMBRO = 'c3d4e5f6-0718-4902-acde-f01234567890';
const PUB = Buffer.from(Array.from({ length: 32 }, (_, i) => 0x40 + i));
const hex = (b) => Buffer.from(b).toString('hex');

const marcas = [
  '2026-12-04T12:00:00.123456+00:00',
  '2026-12-04T12:00:00+00:00',
  '2026-12-04T13:30:15.000001+01:00',
  '1969-12-31T23:59:59.999999+00:00', // antes de la época: el i64 es con signo
];

const ctxPrecio1 = {
  partKey: '6204.2RS/C3',
  brandKey: 'SKF',
  circleId: CIRCLE,
  ownerOrgId: ORG_A,
  keyVersion: 2,
  updatedAtMicros: timestampToMicros(marcas[0]),
};
const ctxPrecio2 = {
  partKey: 'NU2208ECP',
  brandKey: 'FAG',
  circleId: OTRO_CIRCLE,
  ownerOrgId: ORG_B,
  keyVersion: 3,
  updatedAtMicros: timestampToMicros(marcas[2]),
};

const ctxEnvoltura = { circleId: CIRCLE, version: 1, recipientMemberId: MIEMBRO, recipientPublicKey: PUB };

const preciosCodificar = [
  { amount: '12.5', currency: 'EUR', unit: 'UD' },
  { amount: '7', currency: 'USD', unit: 'CAJA 10' },
  { amount: '999999999999999.999999', currency: 'GBP', unit: '1000 UDS' },
];

const precioCifrado = { amount: '1234.5', currency: 'EUR', unit: 'UD' };
const ivPrecio = Buffer.from(Array.from({ length: 12 }, (_, i) => 0xa0 + i));
const aadSonda = Buffer.from('deadbeef', 'hex');
const ivSonda = Buffer.from(Array.from({ length: 12 }, (_, i) => 0x10 + i));
const textoSonda = encodePrice({ amount: '1', currency: 'EUR', unit: 'UD' });

const claveA = priceKey(CK1, CIRCLE, ORG_A);
const textoCifrado = aesGcm(claveA, ivPrecio, priceAad(ctxPrecio1), encodePrice(precioCifrado));
if (textoCifrado.length !== 80) throw new Error('el texto cifrado debe medir 80 bytes');

const ctxJson = (c) => ({ ...c, updatedAtMicros: c.updatedAtMicros.toString() });

const vectores = {
  _origen:
    'Generado por app/scripts/vectores-circle-crypto.mjs con node:crypto (hkdfSync, createHash, createCipheriv), ' +
    'sin usar el código bajo prueba. Formatos: ADR-005 §5 D-1/D-2/D-4 y §14 E-2. Para regenerar: ' +
    'node app/scripts/vectores-circle-crypto.mjs',
  labels: { commit: LABEL_COMMIT, wrap: LABEL_WRAP, priceKey: LABEL_PRICE_KEY, price: LABEL_PRICE },
  commitment: [CK1, CK2].map((ck) => ({ ck: hex(ck), commitment: hex(commitment(ck)) })),
  wrapAad: [
    {
      ctx: { ...ctxEnvoltura, recipientPublicKey: hex(PUB) },
      aad: hex(wrapAad(ctxEnvoltura)),
    },
  ],
  priceAad: [ctxPrecio1, ctxPrecio2].map((c) => ({ ctx: ctxJson(c), aad: hex(priceAad(c)) })),
  // La subclave no es extraíble: el test la comprueba cifrando con ella la sonda y comparando el
  // texto cifrado con el de aquí, que sale de la clave de HKDF de node (`key`).
  priceKey: [ORG_A, ORG_B].map((org) => {
    const key = priceKey(CK1, CIRCLE, org);
    return {
      ck: hex(CK1),
      version: 2,
      circleId: CIRCLE,
      ownerOrgId: org,
      key: hex(key),
      probe: {
        iv: hex(ivSonda),
        aad: hex(aadSonda),
        plaintext: hex(textoSonda),
        ciphertext: hex(aesGcm(key, ivSonda, aadSonda, textoSonda)),
      },
    };
  }),
  priceCipher: [
    {
      ck: hex(CK1),
      version: 2,
      ctx: ctxJson(ctxPrecio1),
      iv: hex(ivPrecio),
      ciphertext: hex(textoCifrado),
      price: { amount: '1234.500000', currency: 'EUR', unit: 'UD' },
    },
  ],
  encodePrice: preciosCodificar.map((p) => ({ input: p, bytes: hex(encodePrice(p)) })),
  timestampToMicros: marcas.map((iso) => ({ iso, micros: timestampToMicros(iso).toString() })),
};

writeFileSync(SALIDA, `${JSON.stringify(vectores, null, 2)}\n`);
console.log(`vectores escritos en ${SALIDA}`);
