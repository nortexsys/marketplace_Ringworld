// Lo que comparten el navegador, el puente y la API del prototipo (ADR-006 D-2, D-5, D-6).
// El cifrado es el de la aplicación, sin copiar.
import {
  encryptContent, generateCek, toHex, unwrapBytes, wrapBytesFor, wrapCekFor, type SessionKeyPair, type WrappedCek,
} from '../../app/src/lib/crypto.ts';

const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;
export const ETIQUETA_HUELLA = 'ringworld/bridge-fingerprint/v1';
export const ETIQUETA_ENVOLTURA = 'ringworld/principal-cek-wrap/v1';
export const ETIQUETA_PETICION = 'ringworld/bridge-request/v1';
export const SIN_CIRCULO = '00000000-0000-0000-0000-000000000000';

export function hexABytes(h: string): Uint8Array<ArrayBuffer> {
  if (!/^([0-9a-f]{2})*$/i.test(h)) throw new Error('Hexadecimal mal formado.');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** Cada campo con su longitud delante: dos listas distintas no pueden dar los mismos bytes. */
export function codificar(campos: (string | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  const partes = campos.map((c) => (typeof c === 'string' ? enc.encode(c) : c));
  const out = new Uint8Array(partes.reduce((n, p) => n + 4 + p.length, 0));
  const vista = new DataView(out.buffer);
  let i = 0;
  for (const p of partes) {
    vista.setUint32(i, p.length, false);
    out.set(p, i + 4);
    i += 4 + p.length;
  }
  return out;
}

export async function sha256(b: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await subtle.digest('SHA-256', new Uint8Array(b)));
}

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin I, O, 0 ni 1

/**
 * 80 bits de resumen: 16 caracteres en grupos de cuatro. Solo entran las claves que generó el puente. Si entrara algo que
 * elige el servidor (un id, la empresa), podría buscar dos valores que casen y 80 bits valdrían como 40.
 */
export async function huella(a: { box: Uint8Array; sign: Uint8Array }): Promise<string> {
  const d = await sha256(codificar([ETIQUETA_HUELLA, a.box, a.sign]));
  let n = 0n;
  for (const b of d.slice(0, 10)) n = (n << 8n) | BigInt(b);
  let s = '';
  for (let i = 0; i < 16; i++) {
    s = ALFABETO[Number(n & 31n)]! + s;
    n >>= 5n;
  }
  return s.match(/.{4}/g)!.join('-');
}

export const normalizar = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export interface Contexto {
  principalId: string;
  publica: Uint8Array;
  emisora: string;
  receptora: string;
  circulo: string | null;
  tipo: 'OFERTA';
  referencia: string;
  marca: string;
  cantidad: number | null;
  ciphertext: Uint8Array;
  iv: Uint8Array;
}

async function aad(c: Contexto): Promise<Uint8Array> {
  return codificar([
    ETIQUETA_ENVOLTURA, c.principalId, c.publica, c.emisora, c.receptora, c.circulo ?? SIN_CIRCULO, c.tipo,
    c.referencia, c.marca, c.cantidad === null ? '' : String(c.cantidad),
    await sha256(codificar([c.iv, c.ciphertext])),
  ]);
}

export async function envolverParaPuente(cek: CryptoKey, c: Contexto): Promise<WrappedCek> {
  const raw = new Uint8Array(await subtle.exportKey('raw', cek));
  try {
    return await wrapBytesFor(raw, c.publica, { info: ETIQUETA_ENVOLTURA, aad: await aad(c) });
  } finally {
    raw.fill(0);
  }
}

export async function abrirComoPuente(w: WrappedCek, par: SessionKeyPair, c: Contexto): Promise<CryptoKey> {
  const raw = await unwrapBytes(w, par, { info: ETIQUETA_ENVOLTURA, aad: await aad(c) });
  try {
    return await subtle.importKey('raw', new Uint8Array(raw), 'AES-GCM', false, ['decrypt']);
  } finally {
    raw.fill(0);
  }
}

/** Lo que firma el puente en cada petición (D-2). `ruta` lleva la consulta (`?…`) incluida. */
export async function mensajeAFirmar(p: {
  principal: string; servidor: string; metodo: string; ruta: string; cuerpo: string; hora: string; numero: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  return codificar([
    ETIQUETA_PETICION, p.principal, p.servidor, p.metodo, p.ruta, await sha256(enc.encode(p.cuerpo)), p.hora, p.numero,
  ]);
}

interface Destinatarios {
  personas: { member_id: string; org_id: string; public_key: string }[];
  puentes: { principal_id: string; org_id: string; public_key: string }[];
}

/** Lo que hace el navegador de quien oferta: cifra una vez y envuelve para personas y puentes. */
export async function prepararOferta(
  miEmpresa: string,
  d: Destinatarios,
  o: { referencia: string; marca: string; cantidad: number; contenido: unknown },
) {
  const cek = await generateCek();
  const c = await encryptContent(o.contenido, cek);
  const receptora = d.personas.find((p) => p.org_id !== miEmpresa)!.org_id;
  const fila = (w: WrappedCek) => ({
    wrapped_cek: toHex(w.wrappedCek), wrap_iv: toHex(w.wrapIv), ephemeral_pubkey: toHex(w.ephemeralPublicKey),
  });
  return {
    referencia: o.referencia,
    marca: o.marca,
    cantidad: o.cantidad,
    ciphertext: toHex(c.ciphertext),
    iv: toHex(c.iv),
    claves: await Promise.all(d.personas.map(async (p) => ({
      member_id: p.member_id, ...fila(await wrapCekFor(cek, hexABytes(p.public_key))),
    }))),
    puentes: await Promise.all(d.puentes.map(async (p) => ({
      principal_id: p.principal_id,
      ...fila(await envolverParaPuente(cek, {
        principalId: p.principal_id, publica: hexABytes(p.public_key), emisora: miEmpresa, receptora, circulo: null,
        tipo: 'OFERTA', referencia: o.referencia, marca: o.marca, cantidad: o.cantidad, ciphertext: c.ciphertext, iv: c.iv,
      })),
    }))),
  };
}

export { toHex };
