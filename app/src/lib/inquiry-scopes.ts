import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * En qué ámbito va la consulta sobre una línea (tarea 4.6 de `add-trade-circles`, `circle-thread-scope#3`, ADR-004
 * D-6). Una línea que no admite consulta de mercado y sí de uno o varios círculos que la pareja comparte es «solo
 * socios»: con un círculo, la consulta va a él; con varios, la pantalla pide elegir (SRCH-01-C, «¿En qué círculo
 * consultas?»).
 *
 * No se reimplementa la regla: la da la base con `inquiry_scopes` (0098), que pregunta a las mismas funciones que
 * aplican `create_inquiry` y `create_circle_inquiry`. Mirar solo `partners_only` no basta: también cuentan
 * `market_inventory_hidden`, `market_access`, `inventory_scope` y la tarifa del círculo.
 *
 * Escrito a mano por Claude Code (Opus 5.5); es la capa de datos de la tarea, no artefacto del Coder.
 */

/** Un círculo donde la consulta sobre la línea se aceptaría. */
export interface InquiryCircle {
  circleId: string;
  name: string;
}

/** Los ámbitos de una línea: si admite consulta de mercado y en qué círculos, por nombre. */
export interface LineScopes {
  market: boolean;
  circles: InquiryCircle[];
}

/** Qué hacer al consultar una línea. */
export type InquiryPlan =
  | { kind: 'market' }
  | { kind: 'circle'; circleId: string }
  | { kind: 'choose'; circles: InquiryCircle[] }
  | { kind: 'none' };

/** Los literales de la elección de círculo y de la insignia, tal cual el HTML aprobado `SRCH-01-C`. */
export const INQUIRY_SCOPE_TEXTS = {
  partnersOnlyBadge: 'Solo socios',
  chooseTitle: '¿En qué círculo consultas?',
  chooseBody: (orgName: string) =>
    `Esta línea es solo para socios: la consulta va al hilo del círculo que elijas con ${orgName}.`,
  chooseGroupLabel: 'Círculo',
  cancel: 'Cancelar',
  submit: 'Consultar',
} as const;

/** Como mucho, las líneas que acepta `inquiry_scopes` en una llamada (0098). */
const MAX_LINEAS = 200;

/**
 * Los ámbitos de cada línea pedida, por id. Una línea que no sale en el mapa no admite consulta en ningún ámbito
 * (no la ve, es propia, ya no está publicada o no comparten círculo).
 */
export async function loadInquiryScopes(client: SupabaseClient, lineIds: string[]): Promise<Map<string, LineScopes>> {
  const ids = [...new Set(lineIds)];
  const mapa = new Map<string, LineScopes>();
  for (let i = 0; i < ids.length; i += MAX_LINEAS) {
    const tanda = ids.slice(i, i + MAX_LINEAS);
    const { data, error } = await client.rpc('inquiry_scopes', { p_line_ids: tanda });
    if (error) throw error;
    for (const fila of (data ?? []) as { line_id: string; circle_id: string | null; circle_name: string | null }[]) {
      const s = mapa.get(fila.line_id) ?? { market: false, circles: [] };
      if (fila.circle_id === null) s.market = true;
      else s.circles.push({ circleId: fila.circle_id, name: fila.circle_name ?? '—' });
      mapa.set(fila.line_id, s);
    }
  }
  return mapa;
}

/** «Solo socios»: no admite consulta de mercado y sí la de algún círculo. Sin datos todavía, no se marca. */
export function isPartnersOnly(scopes: LineScopes | undefined): boolean {
  return scopes !== undefined && !scopes.market && scopes.circles.length > 0;
}

/**
 * Qué hacer al consultar. Si el mercado vale, va al mercado, como siempre. Sin datos de ámbito (la carga falló o no
 * ha llegado), también: la base es quien decide y, si no vale, lo rechaza con su mensaje.
 */
export function inquiryPlan(scopes: LineScopes | undefined): InquiryPlan {
  if (scopes === undefined || scopes.market) return { kind: 'market' };
  const [primero, ...resto] = scopes.circles;
  if (!primero) return { kind: 'none' };
  if (resto.length === 0) return { kind: 'circle', circleId: primero.circleId };
  return { kind: 'choose', circles: scopes.circles };
}
