import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CircleKey,
  type Price,
  commitCircleKey,
  createCircleKeyBytes,
  decryptCirclePrice,
  encryptCirclePrice,
  importCircleKey,
  timestampToMicros,
  unwrapCircleKey,
  wrapCircleKey,
} from './circle-crypto';
import {
  type CircleKeyring,
  type Me,
  type PendingRecipient,
  deliverKeyToAdmittedOrg,
  deliverPendingKeys,
  fetchKeyReceipts,
  loadCircleKeyring,
  planPendingDelivery,
  rotateIfPending,
  syncCircleKeys,
} from './circle-keyring';
import { WRITE_BATCH } from './circle-prices';
import { READ_PAGE, reencryptOwnCirclePrices } from './circle-reencrypt';
import { reencryptRows } from './circle-reencrypt-rows';
import { type SessionKeyPair, fromBytea, generateKeyPair, toBytea, toHex } from './crypto';

// F-313: con la suite entera y la máquina cargada estas pruebas pasan de los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

/**
 * Tarea 2.3 de `add-trade-circles`: reparto pendiente con la regla de T-03, reparación, rotación y recifrado
 * reanudable (ADR-005 D-2, D-3, D-6; MODELO-AMENAZAS-1.5 T-03; spec `circle-pricing`: circle-key-pending,
 * circle-key-repair, circle-key-rotation, circle-price-reencryption).
 *
 * Una base falsa en memoria con las cuatro tablas y las RPC que usa el cliente, que reproduce las guardias de la
 * 0088 que el cliente tiene que respetar (versión siguiente, T-03, `from_version`, solo lo propio). Las guardias
 * de verdad las prueba el banco SQL (`17_precio_por_circulo.sql`); aquí se prueba que el cliente no les pide
 * nada que vayan a rechazar y que, si la base dejara pasar algo, el cliente tampoco lo haría (T-03). Criptografía
 * real, sin red. Todo lo que se pasa al cliente se registra para la regla de I-K1.
 *
 * Escrito por Claude Code (Opus 5.5), a mano junto al código (tarea 2.3); no es contrato del arnés.
 */

const CIRCLE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const ALPHA = 'a1000000-0000-4000-8000-000000000001';
const BETA = 'b2000000-0000-4000-8000-000000000002';
const DELTA = 'd4000000-0000-4000-8000-000000000004';
const PRICE: Price = { amount: '12.5', currency: 'EUR', unit: 'UD' };

interface Persona {
  id: string;
  org: string;
  kp: SessionKeyPair;
}

let aA: Persona; // ADMIN de Alpha, el navegador del test
let eA: Persona;
let nA: Persona; // persona nueva de Alpha
let aB: Persona;
let dD: Persona; // de Delta, admitida y sin la clave

function me(p: Persona): Me {
  return { memberId: p.id, orgId: p.org, keyPair: p.kp };
}

// -----------------------------------------------------------------------------
// La base falsa
// -----------------------------------------------------------------------------

class Rechazo extends Error {
  constructor(
    msg: string,
    public code: string,
  ) {
    super(msg);
  }
}

interface FilaWrap {
  circle_id: string;
  version: number;
  recipient_member_id: string;
  recipient_public_key: Uint8Array;
  wrapped_key: Uint8Array;
  wrap_iv: Uint8Array;
  ephemeral_public_key: Uint8Array;
  wrapped_by_member_id: string;
}

interface FilaPrecio {
  owner_org_id: string;
  circle_id: string;
  part_key: string;
  brand_key: string;
  key_version: number;
  price_ciphertext: Uint8Array;
  price_iv: Uint8Array;
  updated_at: string;
  updated_by_member_id: string;
}

class BaseFalsa {
  yo = '';
  circulo = { key_version: 0, key_rotation_pending: true };
  claves: { version: number; key_commitment: Uint8Array }[] = [];
  envolturas: FilaWrap[] = [];
  precios: FilaPrecio[] = [];
  /** Personas con derecho de precio (circle_public_keys). */
  conDerecho: Persona[] = [];
  /** Quién votó SI a qué empresa (circle_may_deliver). */
  votos = new Map<string, Set<string>>();
  llamadas: { que: string; args: unknown }[] = [];
  /** Han pasado 24 horas desde la versión vigente (request_circle_rotation). */
  reenvioVencido = false;
  /** Para simular carreras y fallos: se llama antes de cada RPC. */
  antes: (nombre: string, args: Record<string, unknown>) => void = () => {};

  orgDe(member: string): string {
    const p = this.conDerecho.find((x) => x.id === member);
    if (!p) throw new Error(`persona desconocida ${member}`);
    return p.org;
  }
  tuvoClave(org: string): boolean {
    return this.envolturas.some((w) => this.conDerecho.some((p) => p.id === w.recipient_member_id && p.org === org));
  }
  pendientes() {
    const salida: { member_id: string; org_id: string; public_key: string; version: number; needs_vote: boolean }[] =
      [];
    for (const p of this.conDerecho) {
      for (const k of this.claves) {
        const vigente = k.version === this.circulo.key_version;
        const conPrecios = this.precios.some((x) => x.owner_org_id === p.org && x.key_version === k.version);
        if (!vigente && !conPrecios) continue;
        const tiene = this.envolturas.some(
          (w) =>
            w.version === k.version &&
            w.recipient_member_id === p.id &&
            toHex(w.recipient_public_key) === toHex(p.kp.publicKey),
        );
        if (tiene) continue;
        salida.push({
          member_id: p.id,
          org_id: p.org,
          public_key: toBytea(p.kp.publicKey),
          version: k.version,
          needs_vote: !this.tuvoClave(p.org),
        });
      }
    }
    return salida;
  }
  puedeEntregar(org: string, primera: boolean): boolean {
    const miOrg = this.orgDe(this.yo);
    return org === miOrg || this.tuvoClave(org) || primera || (this.votos.get(this.yo)?.has(org) ?? false);
  }
  compruebaEnvolturas(version: number, wraps: Record<string, string>[], primera: boolean) {
    for (const w of wraps) {
      const p = this.conDerecho.find((x) => x.id === w.member_id);
      if (!p || toHex(p.kp.publicKey) !== w.public_key || !this.puedeEntregar(p.org, primera)) {
        throw new Rechazo('Una envoltura va a alguien que no puede recibir esta versión', '42501');
      }
      if (fromBytea(w.wrapped_key!).length !== 48) throw new Rechazo('envoltura de 48 bytes', '23514');
    }
    void version;
  }
  inserta(version: number, wraps: Record<string, string>[]): number {
    let n = 0;
    for (const w of wraps) {
      const fila: FilaWrap = {
        circle_id: CIRCLE,
        version,
        recipient_member_id: w.member_id!,
        recipient_public_key: fromBytea(w.public_key!),
        wrapped_key: fromBytea(w.wrapped_key!),
        wrap_iv: fromBytea(w.wrap_iv!),
        ephemeral_public_key: fromBytea(w.ephemeral_public_key!),
        wrapped_by_member_id: this.yo,
      };
      const i = this.envolturas.findIndex((x) => x.version === version && x.recipient_member_id === w.member_id);
      if (i < 0) {
        this.envolturas.push(fila);
        n++;
      } else if (toHex(this.envolturas[i]!.recipient_public_key) !== w.public_key) {
        this.envolturas[i] = fila;
        n++;
      }
    }
    return n;
  }

  rpc(nombre: string, args: Record<string, unknown> = {}): unknown {
    this.antes(nombre, args);
    switch (nombre) {
      case 'circle_key_pending':
        return this.pendientes();
      case 'circle_public_keys':
        return this.conDerecho.map((p) => ({ member_id: p.id, org_id: p.org, public_key: toBytea(p.kp.publicKey) }));
      case 'rotate_circle_key': {
        const v = args.p_new_version as number;
        if (!this.circulo.key_rotation_pending || v !== this.circulo.key_version + 1) {
          throw new Rechazo(`La clave de este círculo ya está en la versión ${this.circulo.key_version}`, '40001');
        }
        const miOrg = this.orgDe(this.yo);
        if (this.circulo.key_version > 0 && !this.tuvoClave(miOrg)) {
          throw new Rechazo('Tu empresa no puede crear la clave de este círculo', '42501');
        }
        const wraps = args.p_wraps as Record<string, string>[];
        this.compruebaEnvolturas(v, wraps, this.circulo.key_version === 0);
        if (!wraps.some((w) => w.member_id === this.yo)) throw new Rechazo('Quien rota se envuelve también', 'P0001');
        if (
          this.conDerecho.some(
            (p) =>
              (this.circulo.key_version === 0 || this.tuvoClave(p.org)) && !wraps.some((w) => w.member_id === p.id),
          )
        ) {
          throw new Rechazo('Faltan personas por recibir la clave nueva', '40001');
        }
        this.claves.push({ version: v, key_commitment: fromBytea(args.p_commitment as string) });
        this.inserta(v, wraps);
        this.circulo = { key_version: v, key_rotation_pending: false };
        return v;
      }
      case 'wrap_circle_key': {
        const v = args.p_version as number;
        if (!this.envolturas.some((w) => w.version === v && w.recipient_member_id === this.yo)) {
          throw new Rechazo('Sin esa versión de la clave de este círculo', '42501');
        }
        const wraps = args.p_wraps as Record<string, string>[];
        if (wraps.length > 5000) throw new Rechazo('Como mucho 5.000 envolturas por llamada', 'P0001');
        this.compruebaEnvolturas(v, wraps, false);
        return this.inserta(v, wraps);
      }
      case 'request_circle_rotation': {
        const falta = !this.envolturas.some(
          (w) => w.version === this.circulo.key_version && w.recipient_member_id === this.yo,
        );
        if (!this.reenvioVencido || !falta || !this.tuvoClave(this.orgDe(this.yo))) return false;
        this.circulo.key_rotation_pending = true;
        return true;
      }
      case 'reject_circle_wrap': {
        const antes = this.envolturas.length;
        this.envolturas = this.envolturas.filter(
          (w) => !(w.version === args.p_version && w.recipient_member_id === this.yo),
        );
        return this.envolturas.length < antes;
      }
      case 'reencrypt_circle_prices': {
        if (this.circulo.key_rotation_pending) throw new Rechazo('rotación pendiente', '40001');
        const filas = args.p_rows as Record<string, string | number>[];
        if (filas.length < 1 || filas.length > 5000) throw new Rechazo('Entre 1 y 5.000 precios por llamada', 'P0001');
        const miOrg = this.orgDe(this.yo);
        let n = 0;
        for (const r of filas) {
          const p = this.precios.find(
            (x) =>
              x.owner_org_id === miOrg &&
              x.part_key === r.part_key &&
              x.brand_key === r.brand_key &&
              x.key_version === r.from_version &&
              x.key_version < this.circulo.key_version,
          );
          if (!p) continue;
          p.key_version = this.circulo.key_version;
          p.price_ciphertext = fromBytea(r.ciphertext as string);
          p.price_iv = fromBytea(r.iv as string);
          n++;
        }
        return n;
      }
      case 'circle_key_receipts':
        return [
          {
            circle_id: CIRCLE,
            circle_name: 'Norte',
            recipient_member_id: nA.id,
            recipient_email: 'na@alpha.test',
            wrapped_by_org_id: BETA,
            wrapped_by_org_name: 'Beta',
            received_at: '2026-12-04T10:00:00.000001+00:00',
          },
        ];
      default:
        throw new Error(`RPC no prevista: ${nombre}`);
    }
  }

  filas(tabla: string): Record<string, unknown>[] {
    const bytea = (o: object) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v instanceof Uint8Array ? toBytea(v) : v]));
    switch (tabla) {
      case 'circles':
        return [{ id: CIRCLE, ...this.circulo }];
      case 'circle_keys':
        return this.claves.map((k) => bytea({ circle_id: CIRCLE, ...k }));
      case 'circle_key_wraps':
        // RLS: solo las propias.
        return this.envolturas.filter((w) => w.recipient_member_id === this.yo).map(bytea);
      case 'circle_prices':
        return this.precios.map(bytea);
      default:
        throw new Error(`tabla no prevista: ${tabla}`);
    }
  }

  cliente(): SupabaseClient {
    const base = this;
    const consulta = (tabla: string) => {
      const filtros: ((r: Record<string, unknown>) => boolean)[] = [];
      const orden: string[] = [];
      let columnas: string[] | null = null;
      let cabecera = false;
      let rango: [number, number] | null = null;
      let una = false;
      const q = {
        select(cols: string, opts?: { count?: string; head?: boolean }) {
          columnas = cols.split(',');
          cabecera = !!opts?.head;
          base.llamadas.push({ que: `from.${tabla}.select`, args: [cols, opts] });
          return q;
        },
        eq(c: string, v: unknown) {
          filtros.push((r) => r[c] === v);
          base.llamadas.push({ que: `eq`, args: [c, v] });
          return q;
        },
        lt(c: string, v: number) {
          filtros.push((r) => (r[c] as number) < v);
          return q;
        },
        order(c: string) {
          orden.push(c);
          return q;
        },
        range(a: number, b: number) {
          rango = [a, b];
          return q;
        },
        maybeSingle() {
          una = true;
          return q;
        },
        then(ok: (v: unknown) => void) {
          let filas = base.filas(tabla).filter((r) => filtros.every((f) => f(r)));
          for (const c of [...orden].reverse()) {
            filas = [...filas].sort((x, y) => String(x[c]).localeCompare(String(y[c])));
          }
          const count = filas.length;
          if (rango) {
            if (rango[1] - rango[0] + 1 > READ_PAGE) throw new Error('PostgREST corta en max_rows');
            filas = filas.slice(rango[0], rango[1] + 1);
          }
          const proyecta = (r: Record<string, unknown>) =>
            columnas ? Object.fromEntries(columnas.map((c) => [c, r[c]])) : r;
          if (cabecera) return ok({ data: null, error: null, count });
          if (una) return ok({ data: filas[0] ? proyecta(filas[0]) : null, error: null });
          return ok({ data: filas.map(proyecta), error: null });
        },
      };
      return q;
    };
    return {
      from: (tabla: string) => consulta(tabla),
      rpc: async (nombre: string, args?: Record<string, unknown>) => {
        base.llamadas.push({ que: `rpc.${nombre}`, args });
        try {
          return { data: base.rpc(nombre, args), error: null };
        } catch (e) {
          if (e instanceof Rechazo) return { data: null, error: { message: e.message, code: e.code } };
          throw e;
        }
      },
    } as unknown as SupabaseClient;
  }
}

/** Crea la versión `v` con una CK conocida y la envuelve a `para`, como si la hubiera hecho `por`. */
async function siembraVersion(b: BaseFalsa, v: number, para: Persona[], por: Persona): Promise<Uint8Array> {
  const raw = createCircleKeyBytes();
  b.claves.push({ version: v, key_commitment: await commitCircleKey(raw) });
  for (const p of para) {
    const w = await wrapCircleKey(raw, {
      circleId: CIRCLE,
      version: v,
      recipientMemberId: p.id,
      recipientPublicKey: p.kp.publicKey,
    });
    b.envolturas.push({
      circle_id: CIRCLE,
      version: v,
      recipient_member_id: p.id,
      recipient_public_key: p.kp.publicKey,
      wrapped_key: w.wrappedKey,
      wrap_iv: w.wrapIv,
      ephemeral_public_key: w.ephemeralPublicKey,
      wrapped_by_member_id: por.id,
    });
  }
  b.circulo = { key_version: v, key_rotation_pending: false };
  return raw;
}

async function abreComo(b: BaseFalsa, p: Persona, v: number): Promise<CircleKey> {
  const w = b.envolturas.find((x) => x.version === v && x.recipient_member_id === p.id);
  if (!w) throw new Error(`${p.id} no tiene la ${v}`);
  const k = b.claves.find((x) => x.version === v)!;
  return unwrapCircleKey(
    { wrappedKey: w.wrapped_key, wrapIv: w.wrap_iv, ephemeralPublicKey: w.ephemeral_public_key },
    { circleId: CIRCLE, version: v, recipientMemberId: p.id, recipientPublicKey: p.kp.publicKey },
    p.kp,
    k.key_commitment,
  );
}

function marca(i: number): string {
  return `2026-12-0${1 + (i % 3)}T10:00:00.${String(100000 + i).slice(-6)}+00:00`;
}

/** `n` precios de una empresa cifrados con `ck`, cada uno con su marca de tiempo. */
async function siembraPrecios(b: BaseFalsa, org: string, ck: CircleKey, n: number, prefijo = 'P'): Promise<void> {
  for (let i = 0; i < n; i++) {
    const part = `${prefijo}${String(i).padStart(6, '0')}`;
    const updated_at = marca(i);
    const e = await encryptCirclePrice(
      ck,
      {
        partKey: part,
        brandKey: 'SKF',
        circleId: CIRCLE,
        ownerOrgId: org,
        keyVersion: ck.version,
        updatedAtMicros: timestampToMicros(updated_at),
      },
      { ...PRICE, amount: String(i) },
    );
    b.precios.push({
      owner_org_id: org,
      circle_id: CIRCLE,
      part_key: part,
      brand_key: 'SKF',
      key_version: ck.version,
      price_ciphertext: e.ciphertext,
      price_iv: e.iv,
      updated_at,
      updated_by_member_id: 'autor-original',
    });
  }
}

let b: BaseFalsa;

beforeEach(async () => {
  const persona = async (id: string, org: string): Promise<Persona> => ({ id, org, kp: await generateKeyPair() });
  aA = await persona('aa000000-0000-4000-8000-000000000001', ALPHA);
  eA = await persona('ea000000-0000-4000-8000-000000000002', ALPHA);
  nA = await persona('0a000000-0000-4000-8000-000000000003', ALPHA);
  aB = await persona('ab000000-0000-4000-8000-000000000004', BETA);
  dD = await persona('dd000000-0000-4000-8000-000000000005', DELTA);
  b = new BaseFalsa();
  b.yo = aA.id;
  b.conDerecho = [aA, eA, aB];
});

// -----------------------------------------------------------------------------
// Cargar y reparar (D-1, D-2; circle-key-repair; I-K12)
// -----------------------------------------------------------------------------

describe('loadCircleKeyring · abrir y reparar', () => {
  it('abre mis envolturas con su compromiso y la CK queda no extraíble', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const k = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(k.currentVersion).toBe(1);
    expect(k.rotationPending).toBe(false);
    expect([...k.held.keys()]).toEqual([1]);
    expect(k.held.get(1)!.key.key.extractable).toBe(false);
    expect(k.repaired).toEqual([]);
  });

  it('una envoltura con la CK de otra clave se anula con reject_circle_wrap y queda pendiente', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    // El compromiso de la 1 pasa a ser el de otra CK: mi envoltura abre pero no casa.
    b.claves[0]!.key_commitment = await commitCircleKey(createCircleKeyBytes());
    const k = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(k.held.size).toBe(0);
    expect(k.repaired).toEqual([1]);
    expect(b.llamadas.filter((l) => l.que === 'rpc.reject_circle_wrap')).toHaveLength(1);
    expect(b.envolturas.some((w) => w.recipient_member_id === aA.id)).toBe(false);
    expect(b.pendientes().some((p) => p.member_id === aA.id && !p.needs_vote)).toBe(true);
  });

  it('una envoltura a una pública mía anterior no se anula: el reparto pendiente la reemplaza', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    aA.kp = await generateKeyPair(); // recuperó la privada con otra pública (ADR-001)
    const k = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(k.stale).toEqual([1]);
    expect(k.repaired).toEqual([]);
    expect(b.llamadas.some((l) => l.que === 'rpc.reject_circle_wrap')).toBe(false);
  });

  it('sin acceso al círculo, lanza', async () => {
    b.filas = ((orig) => (t: string) => (t === 'circles' ? [] : orig.call(b, t)))(b.filas);
    await expect(loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) })).rejects.toThrow(/Sin acceso/);
  });
});

// -----------------------------------------------------------------------------
// El plan del reparto (T-03)
// -----------------------------------------------------------------------------

describe('planPendingDelivery · T-03 en el cliente', () => {
  const kr = (held: number[], current: number): CircleKeyring => ({
    circleId: CIRCLE,
    currentVersion: current,
    rotationPending: false,
    held: new Map(held.map((v) => [v, {} as never])),
    repaired: [],
    stale: [],
  });
  const fila = (p: Persona, version: number, needsVote: boolean): PendingRecipient => ({
    memberId: p.id,
    orgId: p.org,
    publicKey: p.kp.publicKey,
    version,
    needsVote,
  });

  it('una fila con needsVote no se completa nunca sola, aunque sea de la vigente y la tenga', () => {
    const plan = planPendingDelivery([fila(dD, 2, true), fila(nA, 2, false)], kr([1, 2], 2), me(aA));
    expect(plan.automatic.get(2)!.map((p) => p.memberId)).toEqual([nA.id]);
    expect(plan.awaitingVote).toEqual([{ orgId: DELTA, version: 2, memberIds: [dD.id] }]);
  });

  it('una empresa nueva solo espera la vigente: una versión vieja con needsVote se ignora (I-K10)', () => {
    const plan = planPendingDelivery([fila(dD, 1, true)], kr([1, 2], 2), me(aA));
    expect(plan.awaitingVote).toEqual([]);
    expect(plan.automatic.size).toBe(0);
  });

  it('lo que no tengo lo deja para otro navegador, y a mí no me envuelvo', () => {
    const plan = planPendingDelivery([fila(nA, 1, false), fila(aA, 2, false)], kr([2], 2), me(aA));
    expect(plan.automatic.size).toBe(0);
    expect(plan.notHeld).toEqual([1]);
  });
});

// -----------------------------------------------------------------------------
// Completar lo pendiente (D-3)
// -----------------------------------------------------------------------------

describe('deliverPendingKeys · persona nueva de una empresa que ya tenía la clave', () => {
  it('envuelve la vigente a nA, que la abre con su compromiso; a Delta no', async () => {
    const raw = await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(nA, dD);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    const r = await deliverPendingKeys(b.cliente(), { keyring: kr, me: me(aA) });

    expect(r.delivered).toEqual([{ memberId: nA.id, orgId: ALPHA, version: 1 }]);
    expect(r.awaitingVote).toEqual([{ orgId: DELTA, version: 1, memberIds: [dD.id] }]);
    expect(b.envolturas.some((w) => w.recipient_member_id === dD.id)).toBe(false);

    const suya = await abreComo(b, nA, 1);
    const mia = await importCircleKey(raw, CIRCLE, 1);
    const ctx = { partKey: 'X', brandKey: 'SKF', circleId: CIRCLE, ownerOrgId: ALPHA, keyVersion: 1, updatedAtMicros: 1n };
    expect(await decryptCirclePrice(suya, ctx, await encryptCirclePrice(mia, ctx, PRICE))).toEqual({
      ...PRICE,
      amount: '12.500000',
    });
  });

  it('I-K1 · ni los bytes de la CK ni un precio salen en nada de lo que se pasa al cliente', async () => {
    const raw = await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(nA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    await deliverPendingKeys(b.cliente(), { keyring: kr, me: me(aA) });
    const todo = JSON.stringify(b.llamadas);
    expect(b.llamadas.some((l) => l.que === 'rpc.wrap_circle_key')).toBe(true); // ancla: algo salió
    expect(todo).not.toContain(toHex(raw));
    expect(todo).not.toContain(btoa(String.fromCharCode(...raw)));
  });

  it('versiones viejas: solo a quien su empresa tiene precios en ellas', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const ck1 = await abreComo(b, aA, 1);
    await siembraPrecios(b, ALPHA, ck1, 1);
    await siembraVersion(b, 2, [aA, eA, aB], aA);
    b.conDerecho.push(nA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    const r = await deliverPendingKeys(b.cliente(), { keyring: kr, me: me(aA) });
    expect(r.delivered.map((d) => `${d.memberId}:${d.version}`).sort()).toEqual([`${nA.id}:1`, `${nA.id}:2`]);
  });

  it('sin nada pendiente no llama a wrap_circle_key', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    const r = await deliverPendingKeys(b.cliente(), { keyring: kr, me: me(aA) });
    expect(r.delivered).toEqual([]);
    expect(b.llamadas.some((l) => l.que === 'rpc.wrap_circle_key')).toBe(false);
  });
});

describe('deliverKeyToAdmittedOrg · empresa nueva, solo con voto', () => {
  it('un ADMIN que votó SI entrega la vigente a las personas de Delta', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(dD);
    b.votos.set(aA.id, new Set([DELTA]));
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(await deliverKeyToAdmittedOrg(b.cliente(), { keyring: kr, me: me(aA), orgId: DELTA })).toBe(1);
    await expect(abreComo(b, dD, 1)).resolves.toBeTruthy();
  });

  it('la base rechaza a quien no votó, y el error sale', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(dD);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    await expect(deliverKeyToAdmittedOrg(b.cliente(), { keyring: kr, me: me(aA), orgId: DELTA })).rejects.toThrow(
      /wrap_circle_key/,
    );
  });

  it('no envuelve a personas nuevas de otras empresas ni a la propia por esta vía', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(nA, dD);
    b.votos.set(aA.id, new Set([DELTA]));
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    await deliverKeyToAdmittedOrg(b.cliente(), { keyring: kr, me: me(aA), orgId: DELTA });
    expect(b.envolturas.some((w) => w.recipient_member_id === nA.id)).toBe(false);
    await expect(deliverKeyToAdmittedOrg(b.cliente(), { keyring: kr, me: me(aA), orgId: ALPHA })).rejects.toThrow(
      /propia empresa/,
    );
  });
});

// -----------------------------------------------------------------------------
// Rotar (D-1, D-6 paso 1, I-K9)
// -----------------------------------------------------------------------------

describe('rotateIfPending', () => {
  it('la versión 1 la crea el primer navegador y se envuelve a todas las legítimas', async () => {
    b.conDerecho.push(dD); // en la 1, Delta como fundadora legítima también la recibe (p_first)
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(await rotateIfPending(b.cliente(), { keyring: kr, me: me(aA) })).toBe('rotated');
    expect(b.circulo).toEqual({ key_version: 1, key_rotation_pending: false });
    expect(new Set(b.envolturas.map((w) => w.recipient_member_id))).toEqual(new Set([aA.id, eA.id, aB.id, dD.id]));
  });

  it('después de la 1, deja fuera a las empresas que nunca tuvieron la clave (T-03): la base no rechaza', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(dD);
    b.circulo.key_rotation_pending = true;
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(await rotateIfPending(b.cliente(), { keyring: kr, me: me(aA) })).toBe('rotated');
    expect(b.envolturas.filter((w) => w.version === 2).map((w) => w.recipient_member_id).sort()).toEqual(
      [aA.id, eA.id, aB.id].sort(),
    );
    const nueva = await abreComo(b, aB, 2);
    expect(nueva.version).toBe(2);
  });

  it('dos rotaciones a la vez: la segunda recibe 40001 y toma la que quedó (I-K9)', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.circulo.key_rotation_pending = true;
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    // Otro navegador rota justo antes de que llegue la nuestra.
    b.antes = (nombre) => {
      if (nombre === 'rotate_circle_key' && b.circulo.key_rotation_pending) {
        b.circulo = { key_version: 2, key_rotation_pending: false };
      }
    };
    expect(await rotateIfPending(b.cliente(), { keyring: kr, me: me(aA) })).toBe('lost-race');
  });

  it('sin rotación pendiente no hace nada', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(await rotateIfPending(b.cliente(), { keyring: kr, me: me(aA) })).toBe('not-pending');
    expect(b.llamadas.some((l) => l.que === 'rpc.circle_public_keys')).toBe(false);
  });

  it('desde una empresa que espera voto, no rota', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(dD);
    b.circulo.key_rotation_pending = true;
    b.yo = dD.id;
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(dD) });
    expect(await rotateIfPending(b.cliente(), { keyring: kr, me: me(dD) })).toBe('not-allowed');
    expect(b.llamadas.some((l) => l.que === 'rpc.rotate_circle_key')).toBe(false);
  });
});

describe('syncCircleKeys · al entrar', () => {
  it('con la rotación pendiente rota a quienes tenían la clave (la persona nueva incluida) y deja fuera a Delta', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(nA, dD);
    b.circulo.key_rotation_pending = true;
    const r = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(r.rotation).toBe('rotated');
    expect(r.keyring.currentVersion).toBe(2);
    expect([...r.keyring.held.keys()].sort()).toEqual([1, 2]);
    expect(r.delivery.delivered).toEqual([]);
    expect(r.delivery.awaitingVote.map((o) => o.orgId)).toEqual([DELTA]);
    await expect(abreComo(b, nA, 2)).resolves.toBeTruthy();
    expect(b.envolturas.some((w) => w.recipient_member_id === dD.id)).toBe(false);
  });

  it('sin rotación, completa lo pendiente sin voto', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.conDerecho.push(nA, dD);
    const r = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(r.rotation).toBe('not-pending');
    expect(r.delivery.delivered).toEqual([{ memberId: nA.id, orgId: ALPHA, version: 1 }]);
    expect(r.delivery.awaitingVote.map((o) => o.orgId)).toEqual([DELTA]);
  });

  it('si entra alguien mientras se envuelve, vuelve a leer la lista y rota para todos', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.circulo.key_rotation_pending = true;
    let intentos = 0;
    b.antes = (nombre) => {
      if (nombre === 'rotate_circle_key' && ++intentos === 1) b.conDerecho.push(nA);
    };
    const r = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(intentos).toBe(2);
    expect(r.rotation).toBe('rotated');
    await expect(abreComo(b, nA, 2)).resolves.toBeTruthy();
  });

  it('sin la vigente y sin que nadie la reenvíe, pide una versión nueva y la crea para todos', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    b.envolturas = b.envolturas.filter((w) => w.recipient_member_id !== eA.id);
    b.yo = eA.id;
    const antes = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(eA) });
    expect(antes.rotation).toBe('not-pending'); // aún no han pasado 24 horas
    b.reenvioVencido = true;
    const r = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(eA) });
    expect(r.rotation).toBe('rotated');
    expect(r.keyring.currentVersion).toBe(2);
    expect(r.keyring.held.has(2)).toBe(true);
    await expect(abreComo(b, aB, 2)).resolves.toBeTruthy();
  });

  it('una envoltura mala se repara y, al volver a entrar otro navegador, se la reenvía', async () => {
    const raw = await siembraVersion(b, 1, [aA, eA, aB], aA);
    // La envoltura de eA lleva la CK de otro círculo (I-K12).
    const otra = await wrapCircleKey(createCircleKeyBytes(), {
      circleId: CIRCLE, version: 1, recipientMemberId: eA.id, recipientPublicKey: eA.kp.publicKey,
    });
    const i = b.envolturas.findIndex((w) => w.recipient_member_id === eA.id);
    b.envolturas[i] = { ...b.envolturas[i]!, wrapped_key: otra.wrappedKey, wrap_iv: otra.wrapIv, ephemeral_public_key: otra.ephemeralPublicKey };

    b.yo = eA.id;
    const deEA = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(eA) });
    expect(deEA.keyring.repaired).toEqual([1]);
    expect(deEA.keyring.held.size).toBe(0);

    b.yo = aA.id;
    const deAA = await syncCircleKeys(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    expect(deAA.delivery.delivered).toEqual([{ memberId: eA.id, orgId: ALPHA, version: 1 }]);
    const buena = await abreComo(b, eA, 1);
    const ctx = { partKey: 'X', brandKey: 'SKF', circleId: CIRCLE, ownerOrgId: ALPHA, keyVersion: 1, updatedAtMicros: 1n };
    const e = await encryptCirclePrice(await importCircleKey(raw, CIRCLE, 1), ctx, PRICE);
    await expect(decryptCirclePrice(buena, ctx, e)).resolves.toBeTruthy();
  });
});

describe('fetchKeyReceipts · el aviso a los ADMIN (0090)', () => {
  it('traduce las filas de circle_key_receipts', async () => {
    const r = await fetchKeyReceipts(b.cliente(), '2026-12-01T00:00:00Z');
    expect(r).toEqual([
      {
        circleId: CIRCLE,
        circleName: 'Norte',
        recipientMemberId: nA.id,
        recipientEmail: 'na@alpha.test',
        wrappedByOrgId: BETA,
        wrappedByOrgName: 'Beta',
        receivedAt: '2026-12-04T10:00:00.000001+00:00',
      },
    ]);
    expect(b.llamadas.find((l) => l.que === 'rpc.circle_key_receipts')!.args).toEqual({
      p_since: '2026-12-01T00:00:00Z',
    });
  });
});

// -----------------------------------------------------------------------------
// Recifrar (D-6 paso 3, Q-5, §10; circle-price-reencryption)
// -----------------------------------------------------------------------------

describe('reencryptOwnCirclePrices', () => {
  async function rotadoA2(nAlpha: number, nBeta = 0) {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const ck1 = await abreComo(b, aA, 1);
    await siembraPrecios(b, ALPHA, ck1, nAlpha);
    if (nBeta) await siembraPrecios(b, BETA, ck1, nBeta, 'B');
    await siembraVersion(b, 2, [aA, eA, aB], aA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    return { ck1, kr };
  }

  it('recifra lo de Alpha a la 2 con la misma marca y el mismo autor; lo de Beta no se toca', async () => {
    const { ck1, kr } = await rotadoA2(3, 2);
    const antes = b.precios.map((p) => ({ ...p }));
    const progreso: number[] = [];
    const r = await reencryptOwnCirclePrices(b.cliente(), {
      keyring: kr,
      ownerOrgId: ALPHA,
      onProgress: (p) => progreso.push(p.done),
    });
    expect(r).toMatchObject({ done: 3, total: 3, failed: 0, missingVersions: [], aborted: false });
    expect(progreso.at(-1)).toBe(3);

    const ck2 = kr.held.get(2)!.key;
    for (const p of b.precios.filter((x) => x.owner_org_id === ALPHA)) {
      const viejo = antes.find((x) => x.part_key === p.part_key && x.owner_org_id === ALPHA)!;
      expect(p.key_version).toBe(2);
      expect(p.updated_at).toBe(viejo.updated_at);
      expect(p.updated_by_member_id).toBe('autor-original');
      expect(toHex(p.price_iv)).not.toBe(toHex(viejo.price_iv));
      const ctx = {
        partKey: p.part_key,
        brandKey: p.brand_key,
        circleId: CIRCLE,
        ownerOrgId: ALPHA,
        updatedAtMicros: timestampToMicros(p.updated_at),
      };
      const claro = await decryptCirclePrice(ck2, { ...ctx, keyVersion: 2 }, { ciphertext: p.price_ciphertext, iv: p.price_iv });
      expect(claro.amount).toBe(`${Number(p.part_key.slice(1))}.000000`);
      // I-K3: con la clave vieja ya no se lee.
      await expect(
        decryptCirclePrice({ ...ck1, version: 2 }, { ...ctx, keyVersion: 2 }, { ciphertext: p.price_ciphertext, iv: p.price_iv }),
      ).rejects.toThrow();
    }
    expect(b.precios.filter((x) => x.owner_org_id === BETA).every((x) => x.key_version === 1)).toBe(true);
    expect(b.llamadas.filter((l) => l.que === 'eq').some((l) => JSON.stringify(l.args) === JSON.stringify(['owner_org_id', ALPHA]))).toBe(true);
  });

  it('se reanuda: parado tras el primer lote, la siguiente pasada sigue con lo que queda', async () => {
    const { kr } = await rotadoA2(WRITE_BATCH + 7);
    const parar = new AbortController();
    const r1 = await reencryptOwnCirclePrices(b.cliente(), {
      keyring: kr,
      ownerOrgId: ALPHA,
      onProgress: (p) => {
        if (p.done > 0) parar.abort();
      },
      signal: parar.signal,
    });
    expect(r1).toMatchObject({ done: WRITE_BATCH, total: WRITE_BATCH + 7, aborted: true });
    expect(b.precios.filter((p) => p.key_version === 1)).toHaveLength(7);

    const r2 = await reencryptOwnCirclePrices(b.cliente(), { keyring: kr, ownerOrgId: ALPHA });
    expect(r2).toMatchObject({ done: 7, total: 7, aborted: false });
    expect(b.precios.every((p) => p.key_version === 2)).toBe(true);

    // F-290: ningún lote de escritura pasa de 5.000; ninguna lectura de max_rows.
    for (const l of b.llamadas.filter((x) => x.que === 'rpc.reencrypt_circle_prices')) {
      expect((l.args as { p_rows: unknown[] }).p_rows.length).toBeLessThanOrEqual(WRITE_BATCH);
    }
  }, 60_000);

  it('una fila alterada no se escribe, se cuenta y no frena al resto; la versión que no tengo se dice', async () => {
    const { kr } = await rotadoA2(4);
    b.precios[1]!.price_ciphertext = new Uint8Array(80).fill(9);
    // Una fila de una versión 0,5 que no existe en mi llavero.
    b.precios.push({ ...b.precios[0]!, part_key: 'ZZZ', key_version: -1 });
    const r = await reencryptOwnCirclePrices(b.cliente(), { keyring: kr, ownerOrgId: ALPHA });
    expect(r).toMatchObject({ done: 3, total: 5, failed: 1, missingVersions: [-1] });
    expect(b.precios.filter((p) => p.key_version === 1).map((p) => p.part_key)).toEqual(['P000001']);
  });

  it('sin la clave vigente, o con la rotación pendiente, lanza antes de leer precios', async () => {
    const { kr } = await rotadoA2(1);
    const n = b.llamadas.length;
    await expect(
      reencryptOwnCirclePrices(b.cliente(), { keyring: { ...kr, rotationPending: true }, ownerOrgId: ALPHA }),
    ).rejects.toThrow(/clave vigente/);
    const sinVigente = { ...kr, held: new Map([...kr.held].filter(([v]) => v !== 2)) };
    await expect(reencryptOwnCirclePrices(b.cliente(), { keyring: sinVigente, ownerOrgId: ALPHA })).rejects.toThrow();
    expect(b.llamadas.length).toBe(n);
  });

  it('el motor se inyecta: la pantalla usa el worker y el hilo solo mueve JSON', async () => {
    const { kr } = await rotadoA2(2);
    const trabajos: number[] = [];
    const r = await reencryptOwnCirclePrices(b.cliente(), {
      keyring: kr,
      ownerOrgId: ALPHA,
      engine: async (job) => {
        trabajos.push(job.rows.length);
        expect(job.newKey.key.extractable).toBe(false);
        return reencryptRows(job);
      },
    });
    expect(trabajos).toEqual([2]);
    expect(r.done).toBe(2);
  });

  it('nada pendiente: ni lee filas ni escribe', async () => {
    await siembraVersion(b, 1, [aA, eA, aB], aA);
    const kr = await loadCircleKeyring(b.cliente(), { circleId: CIRCLE, me: me(aA) });
    const r = await reencryptOwnCirclePrices(b.cliente(), { keyring: kr, ownerOrgId: ALPHA });
    expect(r).toMatchObject({ done: 0, total: 0 });
    expect(b.llamadas.some((l) => l.que === 'rpc.reencrypt_circle_prices')).toBe(false);
  });
});
