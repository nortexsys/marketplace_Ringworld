import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type SessionKeyPair, decryptContent, fromBytea, generateKeyPair, toHex, unwrapCek } from './crypto';
import { decryptAttachment, decryptAttachmentMeta } from './order-crypto';
import { uploadOrderAttachment, createDirectOrder } from './orders';
import type { ThreadRecipient } from './keys';
import { acceptOffer, closeThreadWithoutAgreement, rejectOffer, revertAgreement } from './offers';
import {
  type OfferContent,
  contactOrganization,
  counterOffer,
  createOffer,
  markOutOfStock,
  sendInquiries,
  sendMessage,
} from './thread-detail';

/**
 * T-33 · el operador no lee contenido E2EE de los hilos desde la base (`MODELO-AMENAZAS-1.5.md` §6).
 *
 * `thread-detail.mensajeria.parciales.test.ts` ya espía `supabase.rpc` en cuatro envíos. Aquí se
 * espía TODO el cliente de Supabase (rpc, from().insert/update/upsert, functions, channel…) y se
 * mide por REGLA, no por lista (F-136):
 *
 *   1. Ninguna llamada de ninguna escritura de hilos lleva un centinela en claro: texto, notas,
 *      precio, divisa, portes ni validez.
 *   2. Cada RPC que lleva `p_ciphertext` solo manda en claro los campos que el diseño deja en claro:
 *      ids, la etiqueta de referencia (0080) y la cantidad (ADR-002 D-3). Un campo nuevo en claro falla.
 *   3. Las escrituras directas a tablas de hilos solo mueven estados, nunca contenido.
 *   4. Cobertura: toda RPC del código que lleva `p_ciphertext` se ejerce aquí. Una RPC cifrada nueva
 *      que nadie añada a este test lo rompe.
 *
 * Las reglas 2 y 3 llevan ancla negativa (F-047). Lo enviado se descifra con la clave del
 * destinatario y devuelve lo escrito: el aserto negativo mide algo.
 *
 * Escrito por Claude Code; no es contrato del arnés.
 */

interface Llamada {
  cadena: string;
  args: unknown[];
}

const { supabase, llamadas, destinatariosPedido } = vi.hoisted(() => {
  const llamadas: Llamada[] = [];
  // Respuesta de `order_recipients` (hex de la clave pública); la rellena `beforeEach`.
  const destinatariosPedido: { member_id: string; public_key: string }[] = [];
  type Paso = { metodo: string; args: unknown[] };

  // Un nodo por punto de la cadena (`supabase.from('x').update({...}).eq(...)`). Cada llamada
  // se registra con la cadena entera; `await` sobre cualquier nodo responde sin error.
  function nodo(pasos: Paso[], pendiente: string | null): unknown {
    return new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === 'then') {
          if (pasos.length === 0) return undefined;
          const primero = pasos[0]!;
          const datos =
            primero.metodo === 'rpc' && primero.args[0] === 'open_thread'
              ? 'hilo-nuevo'
              : primero.metodo === 'rpc' && primero.args[0] === 'create_direct_order'
                ? 'pedido-1'
                : primero.metodo === 'rpc' && primero.args[0] === 'add_order_attachment'
                  ? 'adjunto-1'
                  : primero.metodo === 'rpc' && primero.args[0] === 'order_recipients'
                    ? destinatariosPedido
                    : pasos.some((p) => p.metodo === 'select')
                ? [{ id: 'fila-1' }]
                : null;
          return (ok: (v: unknown) => void) => ok({ data: datos, error: null });
        }
        if (typeof prop === 'symbol') return undefined;
        return nodo(pasos, pendiente ? `${pendiente}.${prop}` : prop);
      },
      apply(_t, _this, args: unknown[]) {
        const nuevos = [...pasos, { metodo: pendiente ?? '(llamada)', args }];
        llamadas.push({ cadena: nuevos.map((p) => p.metodo).join('.'), args });
        return nodo(nuevos, null);
      },
    });
  }

  return { supabase: nodo([], null), llamadas, destinatariosPedido };
});

vi.mock('./supabase', () => ({ supabase }));

let llavero: SessionKeyPair | null = null;
let otro: SessionKeyPair | null = null;

vi.mock('./keys', () => ({
  currentKeyPair: () => llavero,
  fetchThreadRecipients: async (): Promise<ThreadRecipient[]> => [
    { memberId: 'yo', orgId: 'org-a', publicKey: llavero!.publicKey },
    { memberId: 'otro', orgId: 'org-b', publicKey: otro!.publicKey },
  ],
  fetchOrgRecipients: async (orgId: string): Promise<ThreadRecipient[]> =>
    orgId === 'org-a'
      ? [{ memberId: 'yo', orgId: 'org-a', publicKey: llavero!.publicKey }]
      : [{ memberId: 'otro', orgId, publicKey: otro!.publicKey }],
}));

beforeEach(async () => {
  llamadas.length = 0;
  llavero = await generateKeyPair();
  otro = await generateKeyPair();
  destinatariosPedido.length = 0;
  destinatariosPedido.push(
    { member_id: 'yo', public_key: toHex(llavero.publicKey) },
    { member_id: 'otro', public_key: toHex(otro.publicKey) },
  );
});

// ── Centinelas ────────────────────────────────────────────────────────────────
const TEXTO = 'SENTINELA-t33-mensaje-a83';
const TEXTO_CONTACTO = 'SENTINELA-t33-contacto-b19';
const NOTA_OFERTA = 'SENTINELA-t33-nota-oferta-c44';
const NOTA_CONSULTA = 'SENTINELA-t33-nota-consulta-d02';
const OFERTA: OfferContent = {
  kind: 'OFERTA',
  unitPrice: 3.7183,
  currency: 'CHF',
  quantity: 7351,
  leadTimeDays: 17,
  shippingCost: 41.9,
  shippingCostCurrency: 'CHF',
  validUntil: '2031-02-03T00:00:00.000Z',
  notes: NOTA_OFERTA,
};
// La cantidad (7351) no está: viaja también en claro por diseño (ADR-002 D-3).
// Pedido directo (orders.ts): importe, divisa (ya en la lista), unidad y nota. La cantidad del pedido y el
// `customer_order_number` viajan en claro por diseño y no son centinelas; la copia cifrada de la fila la da el llamante.
const IMPORTE_DIRECTO = '7.3191';
const UNIDAD_DIRECTA = 'ud-SENTINELA-t33-unidad-e77';
const NOTA_PEDIDO = 'SENTINELA-t33-nota-pedido-e31';
const FILA_CIFRADA_HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const FILA_IV_HEX = '00112233445566778899aabb';
// Adjunto (orders.ts): contenido del PDF y nombre del fichero.
const PDF_TEXTO = 'SENTINELA-t33-pdf-contenido-f31';
const PDF_NOMBRE = 'SENTINELA-t33-nombre-g58.pdf';
const PEDIDO_UUID = '3f2b8c1e-9a4d-4e7b-8c55-1d2e3f4a5b6c';
const CENTINELAS = [
  'SENTINELA', '3.7183', '3,7183', 'CHF', '41.9', '2031-02-03', '"unitPrice"', '"leadTimeDays"',
  IMPORTE_DIRECTO, '"amount"', UNIDAD_DIRECTA, 'PEDIDO_DIRECTO', PDF_TEXTO, PDF_NOMBRE,
];
const TAG = { partNumber: '6207-2RS', brand: 'NSK' };

// ── Las reglas ────────────────────────────────────────────────────────────────
const EN_CLARO_PERMITIDO = new Set([
  'p_thread_id', 'p_item_type', 'p_old_item_id', 'p_inquiry_id', 'p_line_id', 'p_org_id', // ids y tipo
  'p_part_number', 'p_brand', // etiqueta de referencia (0080, 0081, 0083)
  'p_quantity', // ADR-002 D-3
  'p_ciphertext', 'p_iv', 'p_keys', // lo cifrado y sus envolturas
  // Pedidos (orders.ts): ids, tipo de adjunto, ruta del objeto, nº de pedido del cliente (en claro por diseño,
  // como la cantidad) y la copia cifrada de la fila de tarifa con sus metadatos de versión.
  'p_order', 'p_kind', 'p_object_name', 'p_circle_id', 'p_client_request_id', 'p_customer_order_number',
  'p_price_row_ciphertext', 'p_price_row_iv', 'p_price_row_key_version', 'p_price_row_updated_at',
  'p_meta_ciphertext', 'p_meta_iv', // nombre y tipo del adjunto, cifrados
]);
const CAMPOS_HEX = ['p_ciphertext', 'p_iv', 'p_meta_ciphertext', 'p_meta_iv', 'p_price_row_ciphertext', 'p_price_row_iv'];
const LLEVA_CIFRADO = (a: Record<string, unknown>) => 'p_ciphertext' in a || 'p_meta_ciphertext' in a;
const CLAVES_DE_ENVOLTURA = ['ephemeral_pubkey', 'member_id', 'wrap_iv', 'wrapped_cek'];
const TABLAS_DE_HILOS = /^(threads|thread_items|thread_item_keys|thread_reads|outbox)$/;
const ESTADOS = new Set(['estado_oferta', 'estado_consulta', 'state', 'last_read_at']);
const HEX = /^[0-9a-f]+$/;

function violaciones(ls: Llamada[]): string[] {
  const fallos: string[] = [];
  let tabla: string | null = null;
  for (const l of ls) {
    if (l.cadena === 'from') tabla = String(l.args[0]);
    if (l.cadena === 'rpc') {
      const [fn, a] = l.args as [string, Record<string, unknown> | undefined];
      if (!a || !LLEVA_CIFRADO(a)) continue;
      for (const k of Object.keys(a)) {
        if (!EN_CLARO_PERMITIDO.has(k)) fallos.push(`${fn}: campo en claro no previsto «${k}»`);
      }
      for (const k of CAMPOS_HEX) {
        if (!(k in a)) continue;
        if (typeof a[k] !== 'string' || !HEX.test(a[k] as string)) fallos.push(`${fn}: ${k} no es hex`);
      }
      for (const k of ['p_ciphertext', 'p_iv']) {
        if (a.p_meta_ciphertext === undefined && !(k in a)) fallos.push(`${fn}: falta ${k}`);
      }
      for (const env of (a.p_keys as Record<string, unknown>[] | undefined) ?? []) {
        const ks = Object.keys(env).sort();
        if (ks.join() !== CLAVES_DE_ENVOLTURA.join()) fallos.push(`${fn}: envoltura con campos ${ks.join(',')}`);
      }
    }
    const escritura = /^from\.(insert|upsert|update)$/.exec(l.cadena);
    if (escritura && tabla && TABLAS_DE_HILOS.test(tabla)) {
      if (escritura[1] !== 'update') {
        fallos.push(`${tabla}: ${escritura[1]} directo desde el cliente (el contenido va por RPC)`);
      } else {
        for (const k of Object.keys((l.args[0] ?? {}) as object)) {
          if (!ESTADOS.has(k)) fallos.push(`${tabla}: update de «${k}», que no es un estado`);
        }
      }
    }
  }
  return fallos;
}

/** RPC del código fuente (sin tests) cuyas llamadas llevan `p_ciphertext`. */
function rpcsCifradasDelCodigo(): Set<string> {
  const raiz = resolve(process.cwd(), 'src');
  const fuentes = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const ruta = join(dir, n);
      if (statSync(ruta).isDirectory()) return fuentes(ruta);
      return /\.(ts|tsx)$/.test(n) && !/\.test\.(ts|tsx)$/.test(n) ? [ruta] : [];
    });
  const nombres = new Set<string>();
  for (const f of fuentes(raiz)) {
    const src = readFileSync(f, 'utf8');
    if (!src.includes('p_ciphertext') && !src.includes('p_meta_ciphertext')) continue;
    for (const m of src.matchAll(/\.rpc\(\s*'(\w+)'\s*,\s*\{([\s\S]*?)\}\s*\)/g)) {
      if (/\bp_(meta_)?ciphertext\b/.test(m[2]!)) nombres.add(`${m[1]} (${relative(raiz, f).replace(/\\/g, '/')})`);
    }
  }
  return nombres;
}

async function abrirPara(a: Record<string, unknown>, par: SessionKeyPair, memberId: string) {
  const env = (a.p_keys as { member_id: string; wrapped_cek: string; wrap_iv: string; ephemeral_pubkey: string }[]).find(
    (k) => k.member_id === memberId,
  )!;
  const cek = await unwrapCek(
    { wrappedCek: fromBytea(env.wrapped_cek), wrapIv: fromBytea(env.wrap_iv), ephemeralPublicKey: fromBytea(env.ephemeral_pubkey) },
    par,
  );
  return decryptContent(fromBytea(a.p_ciphertext as string), fromBytea(a.p_iv as string), cek);
}

/** Todas las escrituras de hilos del cliente, con centinelas, en una tanda. */
async function escribirDeTodo() {
  await sendMessage('hilo-1', TEXTO, TAG);
  await createOffer('hilo-1', 'consulta-1', TAG, OFERTA);
  await counterOffer('oferta-vieja', 'hilo-1', OFERTA);
  const consultas = await sendInquiries(
    [{ lineId: 'linea-1', distributorOrgId: 'org-b', quantity: 7351, notes: NOTA_CONSULTA }],
    'org-a',
  );
  expect(consultas.every((c) => c.ok)).toBe(true);
  expect(await contactOrganization('org-b', 'org-a', TEXTO_CONTACTO, TAG)).toBe('hilo-nuevo');
  // Pedido directo (orders.ts): precio y nota cifrados; cantidad y nº de pedido del cliente, en claro por diseño.
  expect(
    await createDirectOrder({
      lineId: 'linea-1',
      circleId: 'circulo-1',
      ownOrgId: 'org-a',
      supplierOrgId: 'org-b',
      quantity: 12,
      row: {
        ciphertextHex: FILA_CIFRADA_HEX,
        ivHex: FILA_IV_HEX,
        keyVersion: 3,
        updatedAt: '2026-12-01T10:00:00.000000+00:00',
        price: { amount: IMPORTE_DIRECTO, currency: 'CHF', unit: UNIDAD_DIRECTA },
      },
      notes: NOTA_PEDIDO,
      customerOrderNumber: 'OC-0001',
      clientRequestId: 'req-1',
    }),
  ).toBe('pedido-1');
  // Adjunto: un PDF mínimo cuyo contenido y nombre llevan centinelas.
  await uploadOrderAttachment({
    orderId: PEDIDO_UUID,
    kind: 'ORDEN_COMPRA',
    name: PDF_NOMBRE,
    bytes: new TextEncoder().encode(`%PDF-1.4\n${PDF_TEXTO}\n%%EOF`),
  });
  // Metadatos: solo estados. Lo que respondan da igual; importa lo que mandan.
  await markOutOfStock('consulta-1', 'org-a');
  await acceptOffer('oferta-1', 'org-a').catch(() => {});
  await rejectOffer('oferta-2', 'org-a').catch(() => {});
  await closeThreadWithoutAgreement('hilo-1');
  await revertAgreement('hilo-1');
}

const rpcCifradas = () =>
  llamadas.filter((l) => l.cadena === 'rpc' && 'p_ciphertext' in ((l.args[1] ?? {}) as object));
const rpcAdjuntos = () => llamadas.filter((l) => l.cadena === 'rpc' && l.args[0] === 'add_order_attachment');

/** Lo subido al storage (`storage.from(b).upload(ruta, cuerpo)`): el cuerpo, que el JSON de las llamadas no ve. */
const subidas = () => llamadas.filter((l) => l.cadena === 'storage.from.upload');
async function bytesDe(cuerpo: unknown): Promise<Uint8Array> {
  if (cuerpo instanceof Blob) {
    // jsdom no trae `Blob.arrayBuffer`: se lee con FileReader.
    if (typeof cuerpo.arrayBuffer === 'function') return new Uint8Array(await cuerpo.arrayBuffer());
    return new Promise<Uint8Array>((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
      r.onerror = () => ko(r.error);
      r.readAsArrayBuffer(cuerpo);
    });
  }
  if (cuerpo instanceof Uint8Array) return cuerpo;
  if (cuerpo instanceof ArrayBuffer) return new Uint8Array(cuerpo);
  throw new Error('cuerpo de subida de un tipo que este test no sabe leer');
}
/** Todo lo que sale del cliente: las llamadas en JSON más los cuerpos subidos, en latin1 y en hex. */
async function cable(): Promise<string> {
  let s = JSON.stringify(llamadas);
  for (const u of subidas()) {
    const b = await bytesDe(u.args[1]);
    s += `\n${new TextDecoder('latin1').decode(b)}\n${toHex(b)}`;
  }
  return s;
}

describe('T-33 · espía de todo el cliente de Supabase en las escrituras de hilos', () => {
  it('T-33 · ningún centinela (texto, notas, precio, divisa, portes, validez) llega a Supabase en ninguna llamada', async () => {
    await escribirDeTodo();
    expect(rpcCifradas()).toHaveLength(6);
    expect(rpcAdjuntos()).toHaveLength(1);
    expect(subidas()).toHaveLength(1);
    const wire = await cable();
    for (const c of CENTINELAS) expect(wire, `«${c}» viaja en claro`).not.toContain(c);
  });

  it('T-33 · lo enviado se abre con la clave de cada destinatario y devuelve lo escrito (el aserto negativo mide algo)', async () => {
    await escribirDeTodo();
    const [msg, oferta, contra, consulta, contacto, directo] = rpcCifradas().map((l) => l.args[1] as Record<string, unknown>);
    for (const [par, id] of [[llavero!, 'yo'], [otro!, 'otro']] as const) {
      expect(await abrirPara(msg!, par, id)).toEqual({ kind: 'MENSAJE', text: TEXTO });
      expect(await abrirPara(oferta!, par, id)).toEqual(OFERTA);
      expect(await abrirPara(contra!, par, id)).toEqual(OFERTA);
      expect(await abrirPara(consulta!, par, id)).toMatchObject({ kind: 'CONSULTA', comment: NOTA_CONSULTA });
      expect(await abrirPara(contacto!, par, id)).toEqual({ kind: 'MENSAJE', text: TEXTO_CONTACTO });
      expect(await abrirPara(directo!, par, id)).toEqual({
        kind: 'PEDIDO_DIRECTO',
        price: { amount: IMPORTE_DIRECTO, currency: 'CHF', unit: UNIDAD_DIRECTA },
        notes: NOTA_PEDIDO,
      });
    }
  });

  it('T-33 · el adjunto: el cuerpo subido y los args de add_order_attachment no llevan nombre ni contenido en claro, y se abren con la clave de cada destinatario', async () => {
    await escribirDeTodo();
    const [subida] = subidas();
    const [adj] = rpcAdjuntos();
    const a = adj!.args[1] as Record<string, unknown>;
    const path = subida!.args[0] as string;
    expect(a.p_object_name).toBe(path);
    expect(path.startsWith(`${PEDIDO_UUID}/`)).toBe(true);
    const cuerpo = await bytesDe(subida!.args[1]);
    const textos = [new TextDecoder('latin1').decode(cuerpo), JSON.stringify(adj!.args)];
    for (const t of textos) for (const c of CENTINELAS) expect(t, `«${c}» viaja en claro`).not.toContain(c);
    expect(new TextDecoder('latin1').decode(cuerpo.subarray(0, 5))).not.toBe('%PDF-');
    // Ancla: abierto con la clave de cada destinatario, devuelve el PDF y el nombre escritos.
    for (const [par, id] of [[llavero!, 'yo'], [otro!, 'otro']] as const) {
      const env = (a.p_keys as { member_id: string; wrapped_cek: string; wrap_iv: string; ephemeral_pubkey: string }[]).find(
        (k) => k.member_id === id,
      )!;
      const cek = await unwrapCek(
        { wrappedCek: fromBytea(env.wrapped_cek), wrapIv: fromBytea(env.wrap_iv), ephemeralPublicKey: fromBytea(env.ephemeral_pubkey) },
        par,
      );
      const claro = await decryptAttachment(cuerpo, path, cek);
      expect(new TextDecoder().decode(claro)).toContain(PDF_TEXTO);
      expect(await decryptAttachmentMeta(fromBytea(a.p_meta_ciphertext as string), fromBytea(a.p_meta_iv as string), path, cek)).toEqual({
        name: PDF_NOMBRE,
        type: 'application/pdf',
      });
    }
  });

  it('T-33 · las RPC cifradas solo mandan en claro ids, etiqueta y cantidad; las escrituras directas solo mueven estados', async () => {
    await escribirDeTodo();
    expect(violaciones(llamadas)).toEqual([]);
    // Y la tanda tocó de verdad las escrituras directas, o la regla 3 no habría mirado nada.
    expect(llamadas.filter((l) => l.cadena === 'from.update')).toHaveLength(5);
  });

  it('T-33 · ancla negativa: las reglas ven un campo en claro nuevo, una envoltura con extras y un insert directo', () => {
    const cebo: Llamada[] = [
      { cadena: 'rpc', args: ['create_thread_item', { p_ciphertext: 'ab', p_iv: 'cd', p_keys: [], p_text: 'hola' }] },
      {
        cadena: 'rpc',
        args: ['create_offer', { p_ciphertext: 'ab', p_iv: 'cd', p_keys: [{ member_id: 'x', wrapped_cek: 'a', wrap_iv: 'b', ephemeral_pubkey: 'c', cek: 'd' }] }],
      },
      { cadena: 'rpc', args: ['open_thread', { p_ciphertext: 'no es hex', p_iv: 'cd', p_keys: [] }] },
      { cadena: 'from', args: ['thread_items'] },
      { cadena: 'from.insert', args: [{ content: 'x' }] },
      { cadena: 'from', args: ['threads'] },
      { cadena: 'from.update', args: [{ subject: 'x' }] },
    ];
    const v = violaciones(cebo);
    expect(v.some((x) => x.includes('«p_text»'))).toBe(true);
    expect(v.some((x) => x.includes('envoltura con campos'))).toBe(true);
    expect(v.some((x) => x.includes('p_ciphertext no es hex'))).toBe(true);
    expect(v.some((x) => x.includes('insert directo'))).toBe(true);
    expect(v.some((x) => x.includes('«subject»'))).toBe(true);
  });

  it('T-33 · cobertura: toda RPC del código que lleva p_ciphertext se ejerce en este test', async () => {
    await escribirDeTodo();
    const ejercidas = new Set(
      llamadas
        .filter((l) => l.cadena === 'rpc' && LLEVA_CIFRADO((l.args[1] ?? {}) as Record<string, unknown>))
        .map((l) => l.args[0] as string),
    );
    const delCodigo = [...rpcsCifradasDelCodigo()];
    expect(delCodigo.length).toBeGreaterThan(0);
    const sinEjercer = delCodigo.filter((d) => !ejercidas.has(d.split(' ')[0]!));
    expect(sinEjercer, 'RPC cifradas que este test no ejerce: añádelas a escribirDeTodo()').toEqual([]);
  });
});
