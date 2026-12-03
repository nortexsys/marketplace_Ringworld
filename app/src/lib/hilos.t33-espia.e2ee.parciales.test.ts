import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type SessionKeyPair, decryptContent, fromBytea, generateKeyPair, unwrapCek } from './crypto';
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

const { supabase, llamadas } = vi.hoisted(() => {
  const llamadas: Llamada[] = [];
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

  return { supabase: nodo([], null), llamadas };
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
const CENTINELAS = ['SENTINELA', '3.7183', '3,7183', 'CHF', '41.9', '2031-02-03', '"unitPrice"', '"leadTimeDays"'];
const TAG = { partNumber: '6207-2RS', brand: 'NSK' };

// ── Las reglas ────────────────────────────────────────────────────────────────
const EN_CLARO_PERMITIDO = new Set([
  'p_thread_id', 'p_item_type', 'p_old_item_id', 'p_inquiry_id', 'p_line_id', 'p_org_id', // ids y tipo
  'p_part_number', 'p_brand', // etiqueta de referencia (0080, 0081, 0083)
  'p_quantity', // ADR-002 D-3
  'p_ciphertext', 'p_iv', 'p_keys', // lo cifrado y sus envolturas
]);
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
      if (!a || !('p_ciphertext' in a)) continue;
      for (const k of Object.keys(a)) {
        if (!EN_CLARO_PERMITIDO.has(k)) fallos.push(`${fn}: campo en claro no previsto «${k}»`);
      }
      for (const k of ['p_ciphertext', 'p_iv']) {
        if (typeof a[k] !== 'string' || !HEX.test(a[k] as string)) fallos.push(`${fn}: ${k} no es hex`);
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
    if (!src.includes('p_ciphertext')) continue;
    for (const m of src.matchAll(/\.rpc\(\s*'(\w+)'\s*,\s*\{([\s\S]*?)\}\s*\)/g)) {
      if (m[2]!.includes('p_ciphertext')) nombres.add(`${m[1]} (${relative(raiz, f).replace(/\\/g, '/')})`);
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
  // Metadatos: solo estados. Lo que respondan da igual; importa lo que mandan.
  await markOutOfStock('consulta-1', 'org-a');
  await acceptOffer('oferta-1', 'org-a').catch(() => {});
  await rejectOffer('oferta-2', 'org-a').catch(() => {});
  await closeThreadWithoutAgreement('hilo-1');
  await revertAgreement('hilo-1');
}

const rpcCifradas = () =>
  llamadas.filter((l) => l.cadena === 'rpc' && 'p_ciphertext' in ((l.args[1] ?? {}) as object));

describe('T-33 · espía de todo el cliente de Supabase en las escrituras de hilos', () => {
  it('T-33 · ningún centinela (texto, notas, precio, divisa, portes, validez) llega a Supabase en ninguna llamada', async () => {
    await escribirDeTodo();
    expect(rpcCifradas()).toHaveLength(5);
    const wire = JSON.stringify(llamadas);
    for (const c of CENTINELAS) expect(wire, `«${c}» viaja en claro`).not.toContain(c);
  });

  it('T-33 · lo enviado se abre con la clave de cada destinatario y devuelve lo escrito (el aserto negativo mide algo)', async () => {
    await escribirDeTodo();
    const [msg, oferta, contra, consulta, contacto] = rpcCifradas().map((l) => l.args[1] as Record<string, unknown>);
    for (const [par, id] of [[llavero!, 'yo'], [otro!, 'otro']] as const) {
      expect(await abrirPara(msg!, par, id)).toEqual({ kind: 'MENSAJE', text: TEXTO });
      expect(await abrirPara(oferta!, par, id)).toEqual(OFERTA);
      expect(await abrirPara(contra!, par, id)).toEqual(OFERTA);
      expect(await abrirPara(consulta!, par, id)).toMatchObject({ kind: 'CONSULTA', comment: NOTA_CONSULTA });
      expect(await abrirPara(contacto!, par, id)).toEqual({ kind: 'MENSAJE', text: TEXTO_CONTACTO });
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
    const ejercidas = new Set(rpcCifradas().map((l) => l.args[0] as string));
    const delCodigo = [...rpcsCifradasDelCodigo()];
    expect(delCodigo.length).toBeGreaterThan(0);
    const sinEjercer = delCodigo.filter((d) => !ejercidas.has(d.split(' ')[0]!));
    expect(sinEjercer, 'RPC cifradas que este test no ejerce: añádelas a escribirDeTodo()').toEqual([]);
  });
});
