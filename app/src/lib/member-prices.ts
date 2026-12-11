/**
 * «Precio de socio» en la búsqueda, del lado de quien compra (`add-purchase-orders` 4.3; design §4; spec
 * `purchase-orders/direct-order`; ADR-005 D-9, §14 E-6 y E-7).
 *
 * Para cada línea de otra empresa con la que comparto círculos (los ámbitos de `inquiry_scopes`, 0098), busca en
 * cada círculo la fila de tarifa de esa empresa para la referencia y la marca, y la descifra con la CK de su versión:
 *
 * - `price`: fila de la versión vigente y sin rotación pendiente → se puede «Pedir» con ese precio, y la copia de
 *   la fila (`row`) es la que viaja al pedido directo (T-11).
 * - `stale`: hay fila pero de una versión anterior, o el círculo rota su clave → «Precio pendiente de actualizar».
 * - `none`: sin fila en ese círculo → «Sin precio en este círculo».
 *
 * Una fila que no abre con su contexto (AAD) se trata como `none`: nunca se enseña un precio que no se ha podido
 * verificar (riesgo #1).
 *
 * Escrito por Claude Code (Opus 5.5) a mano; es precondición de la pantalla que genera el arnés.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptCirclePrice, timestampToMicros, type CircleKey, type Price } from './circle-crypto';
import { loadCircleKeyring, type Me } from './circle-keyring';
import { fromBytea } from './crypto';
import type { LineScopes } from './inquiry-scopes';
import type { PriceRowCopy } from './orders';
import { brandKeyOf, partKeyOf } from './partner-prices';

export type MemberPriceState = 'price' | 'stale' | 'none';

export interface MemberPriceCell {
  circleId: string;
  circleName: string;
  state: MemberPriceState;
  /** Solo con `state === 'price'`. */
  price: Price | null;
  /** Solo con `state === 'price'`: la copia exacta de la fila para `createDirectOrder`. */
  row: PriceRowCopy | null;
}

export interface PricedLine {
  id: string;
  orgId: string;
  partNumber: string;
  brand: string;
}

export const MEMBER_PRICE_TEXTS = {
  column: 'Precio de socio',
  stale: 'Precio pendiente de actualizar',
  none: 'Sin precio en este círculo',
  noCircle: '—',
  order: 'Pedir',
  orderTitle: (ref: string, marca: string, empresa: string) => `Pedir ${ref} · ${marca} a ${empresa}`,
  orderBody:
    'Pedido directo al precio que la empresa cargó para el círculo, sin consulta ni oferta. El pedido guarda ese precio aunque después cambie.',
  circleLabel: 'Círculo',
  quantityLabel: 'Cantidad',
  overStock: (stock: number) => `Supera el stock declarado (${stock}). Puedes pedir igualmente; el proveedor puede cancelar.`,
  orderNumberLabel: 'Tu Nº de pedido',
  notesLabel: 'Nota para el proveedor',
  optional: '(opcional)',
  encryptedHint: 'Precio y nota se cifran en tu navegador.',
  cancel: 'Cancelar',
  submit: 'Hacer pedido',
  sending: 'Enviando…',
  done: 'Pedido hecho. Lo tienes en Pedidos.',
  quantityInvalid: 'La cantidad es un entero mayor que cero.',
} as const;

interface CircleRow {
  id: string;
  key_version: number | null;
  key_rotation_pending: boolean;
}

interface PriceRow {
  owner_org_id: string;
  circle_id: string;
  part_key: string;
  brand_key: string;
  price_ciphertext: string;
  price_iv: string;
  key_version: number;
  updated_at: string;
}

/** Hex pelado (sin `\x`) de un `bytea` tal como lo da PostgREST. */
function hexDe(bytea: string): string {
  return bytea.startsWith('\\x') ? bytea.slice(2) : bytea;
}

/**
 * Los precios de socio de cada línea, por círculo, en el orden de los ámbitos (los círculos de `scopes`). Una línea
 * sin círculos no aparece en el mapa.
 */
export async function loadMemberPrices(
  client: SupabaseClient,
  a: { me: Me; lines: PricedLine[]; scopes: Map<string, LineScopes> },
): Promise<Map<string, MemberPriceCell[]>> {
  const salida = new Map<string, MemberPriceCell[]>();
  const conCirculos = a.lines.filter((l) => (a.scopes.get(l.id)?.circles.length ?? 0) > 0);
  if (conCirculos.length === 0) return salida;

  const circulos = [...new Set(conCirculos.flatMap((l) => a.scopes.get(l.id)!.circles.map((c) => c.circleId)))];
  const owners = [...new Set(conCirculos.map((l) => l.orgId))];
  const partKeys = [...new Set(conCirculos.map((l) => partKeyOf(l.partNumber)))];

  const [estado, filas] = await Promise.all([
    client.from('circles').select('id, key_version, key_rotation_pending').in('id', circulos),
    client
      .from('circle_prices')
      .select('owner_org_id, circle_id, part_key, brand_key, price_ciphertext, price_iv, key_version, updated_at')
      .in('circle_id', circulos)
      .in('owner_org_id', owners)
      .in('part_key', partKeys),
  ]);
  if (estado.error) throw estado.error;
  if (filas.error) throw filas.error;

  const vigente = new Map(((estado.data ?? []) as CircleRow[]).map((c) => [c.id, c]));
  const porClave = new Map<string, PriceRow>();
  for (const f of (filas.data ?? []) as PriceRow[]) {
    porClave.set(`${f.owner_org_id}|${f.circle_id}|${f.part_key}|${f.brand_key}`, f);
  }

  // Una CK por (círculo, versión): se cargan solo los llaveros de los círculos con alguna fila vigente.
  const llaveros = new Map<string, Map<number, CircleKey>>();
  const llave = async (circleId: string, version: number): Promise<CircleKey | null> => {
    if (!llaveros.has(circleId)) {
      try {
        const k = await loadCircleKeyring(client, { circleId, me: a.me });
        llaveros.set(circleId, new Map([...k.held].map(([v, h]) => [v, h.key])));
      } catch {
        llaveros.set(circleId, new Map());
      }
    }
    return llaveros.get(circleId)?.get(version) ?? null;
  };

  for (const l of conCirculos) {
    const partKey = partKeyOf(l.partNumber);
    const brandKey = brandKeyOf(l.brand);
    const celdas: MemberPriceCell[] = [];
    for (const c of a.scopes.get(l.id)!.circles) {
      const base = { circleId: c.circleId, circleName: c.name, price: null, row: null };
      const f = porClave.get(`${l.orgId}|${c.circleId}|${partKey}|${brandKey}`);
      const circ = vigente.get(c.circleId);
      if (!f) {
        celdas.push({ ...base, state: 'none' });
        continue;
      }
      if (!circ || circ.key_rotation_pending || circ.key_version === null || f.key_version !== circ.key_version) {
        celdas.push({ ...base, state: 'stale' });
        continue;
      }
      const ck = await llave(c.circleId, f.key_version);
      if (!ck) {
        celdas.push({ ...base, state: 'stale' });
        continue;
      }
      try {
        const price = await decryptCirclePrice(
          ck,
          {
            partKey,
            brandKey,
            circleId: c.circleId,
            ownerOrgId: l.orgId,
            keyVersion: f.key_version,
            updatedAtMicros: timestampToMicros(f.updated_at),
          },
          { ciphertext: fromBytea(f.price_ciphertext), iv: fromBytea(f.price_iv) },
        );
        celdas.push({
          ...base,
          state: 'price',
          price,
          row: {
            ciphertextHex: hexDe(f.price_ciphertext),
            ivHex: hexDe(f.price_iv),
            keyVersion: f.key_version,
            updatedAt: f.updated_at,
            price,
          },
        });
      } catch {
        celdas.push({ ...base, state: 'none' });
      }
    }
    salida.set(l.id, celdas);
  }
  return salida;
}

/** Los círculos de una línea donde se puede «Pedir» (precio vigente), en su orden. */
export function orderableCells(cells: MemberPriceCell[] | undefined): MemberPriceCell[] {
  return (cells ?? []).filter((c) => c.state === 'price' && c.row !== null);
}

/** `148,20 EUR` a partir de un `Price` (importe normalizado con punto). */
export function formatMemberPrice(p: Price): string {
  const n = Number(p.amount);
  if (!Number.isFinite(n)) return `${p.amount} ${p.currency}`;
  return `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(n)} ${p.currency}`;
}
