/**
 * Recifrado de la tarifa propia tras una rotación (ADR-005 D-6 paso 3, Q-5, §10; tarea 2.3 de
 * `add-trade-circles`; F-290 para los lotes).
 *
 * Cada empresa recifra solo lo suyo: lee sus filas de `circle_prices` en una versión anterior a la vigente, las
 * recifra en un *worker* con la clave vieja y la vigente (misma marca de tiempo, IV nuevo) y las escribe con
 * `reencrypt_circle_prices`, en lotes de hasta 5.000. **Reanudable por `key_version`**: lo recifrado deja de
 * salir en la consulta, así que cerrar la pestaña a medias no pierde nada; la siguiente sesión sigue con lo que
 * queda. La RPC solo toca filas que siguen en `from_version`, así que dos pestañas a la vez no recifran dos veces.
 *
 * Paginación sin cursor: el orden es `(part_key, brand_key)` y cada lote escrito desaparece de la consulta, así que
 * lo que queda delante son exactamente las filas que este recorrido ya saltó (no descifraron, o su versión no se
 * tiene). Por eso el desplazamiento es el número de saltadas. Si otra pestaña recifra a la vez, puede saltarse
 * alguna fila; se queda pendiente y la recoge la siguiente pasada.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CircleKeyring } from './circle-keyring';
import { WRITE_BATCH } from './circle-prices';
import { type ReencryptJob, type ReencryptResult, type StoredPriceRow, reencryptRows } from './circle-reencrypt-rows';
import type { ReencryptRequest, ReencryptResponse } from './circle-reencrypt.worker';

/** PostgREST de Supabase corta cada `select` en `max_rows` (1.000 por defecto): se lee por páginas. */
export const READ_PAGE = 1000;

/** Quien hace el trabajo de cifrado de un lote: el *worker* en el navegador, el propio hilo en Vitest. */
export type ReencryptEngine = (job: ReencryptJob) => Promise<ReencryptResult>;

export interface ReencryptProgress {
  /** Filas ya en la versión vigente desde que empezó esta pasada. */
  done: number;
  /** Filas propias que estaban pendientes al empezar. */
  total: number;
}

export interface ReencryptReport extends ReencryptProgress {
  /** No descifraron con la clave de su versión: siguen pendientes. */
  failed: number;
  /** Versiones de las que no tengo envoltura todavía (D-3 la completará): sus filas siguen pendientes. */
  missingVersions: number[];
  /** Se paró por `signal` entre dos lotes. */
  aborted: boolean;
}

const COLUMNAS = 'part_key,brand_key,key_version,price_ciphertext,price_iv,updated_at';

/** En el navegador, un *worker* por pasada. Fuera de él (Vitest), en el mismo hilo. */
export function defaultReencryptEngine(): { engine: ReencryptEngine; dispose: () => void } {
  if (typeof Worker === 'undefined') return { engine: reencryptRows, dispose: () => {} };
  const worker = new Worker(new URL('./circle-reencrypt.worker.ts', import.meta.url), { type: 'module' });
  const esperando = new Map<number, { resolve: (r: ReencryptResult) => void; reject: (e: Error) => void }>();
  let siguiente = 0;
  worker.onmessage = (event: MessageEvent<ReencryptResponse>) => {
    const r = event.data;
    const p = esperando.get(r.id);
    if (!p) return;
    esperando.delete(r.id);
    if (r.ok) p.resolve(r.result);
    else p.reject(new Error(r.message));
  };
  worker.onerror = () => {
    for (const p of esperando.values()) p.reject(new Error('El worker de recifrado se ha caído.'));
    esperando.clear();
  };
  return {
    engine: (job) =>
      new Promise((resolve, reject) => {
        const id = ++siguiente;
        esperando.set(id, { resolve, reject });
        worker.postMessage({ id, job } satisfies ReencryptRequest);
      }),
    dispose: () => {
      worker.terminate();
      for (const p of esperando.values()) p.reject(new Error('Recifrado detenido.'));
      esperando.clear();
    },
  };
}

function pendientes(client: SupabaseClient, circleId: string, ownerOrgId: string, current: number) {
  return client
    .from('circle_prices')
    .select(COLUMNAS)
    .eq('circle_id', circleId)
    .eq('owner_org_id', ownerOrgId)
    .lt('key_version', current);
}

/**
 * Recifra a la versión vigente las filas propias que estén en una anterior. Exige el llavero ya sincronizado
 * (`syncCircleKeys`): sin la clave vigente, o con la rotación pendiente, lanza antes de leer nada.
 */
export async function reencryptOwnCirclePrices(
  client: SupabaseClient,
  a: {
    keyring: CircleKeyring;
    ownerOrgId: string;
    engine?: ReencryptEngine;
    onProgress?: (p: ReencryptProgress) => void;
    signal?: AbortSignal;
  },
): Promise<ReencryptReport> {
  const { keyring, ownerOrgId } = a;
  const current = keyring.currentVersion;
  const newKey = keyring.held.get(current)?.key;
  if (keyring.rotationPending || current < 1 || !newKey) {
    throw new Error('Sin la clave vigente del círculo no se recifra: sincroniza el llavero antes.');
  }
  const oldKeys = [...keyring.held.values()].map((h) => h.key).filter((k) => k.version < current);

  const conteo = await client
    .from('circle_prices')
    .select('part_key', { count: 'exact', head: true })
    .eq('circle_id', keyring.circleId)
    .eq('owner_org_id', ownerOrgId)
    .lt('key_version', current);
  if (conteo.error) throw new Error(`circle_prices: ${conteo.error.message}`, { cause: conteo.error });
  const total = conteo.count ?? 0;

  const propio = a.engine ? null : defaultReencryptEngine();
  const engine = a.engine ?? propio!.engine;
  const report: ReencryptReport = { done: 0, total, failed: 0, missingVersions: [], aborted: false };
  const faltan = new Set<number>();
  let saltadas = 0;
  try {
    if (total === 0) return report;
    a.onProgress?.({ done: 0, total });
    for (;;) {
      if (a.signal?.aborted) {
        report.aborted = true;
        break;
      }
      const lote: StoredPriceRow[] = [];
      while (lote.length < WRITE_BATCH) {
        const desde = saltadas + lote.length;
        const hasta = desde + Math.min(READ_PAGE, WRITE_BATCH - lote.length) - 1;
        const { data, error } = await pendientes(client, keyring.circleId, ownerOrgId, current)
          .order('part_key')
          .order('brand_key')
          .range(desde, hasta);
        if (error) throw new Error(`circle_prices: ${error.message}`, { cause: error });
        const pagina = (data ?? []) as StoredPriceRow[];
        lote.push(...pagina);
        if (pagina.length < hasta - desde + 1) break;
      }
      if (lote.length === 0) break;

      const r = await engine({ circleId: keyring.circleId, ownerOrgId, oldKeys, newKey, rows: lote });
      for (const v of r.missingVersions) faltan.add(v);
      report.failed += r.failed;
      saltadas += r.failed + r.missing;
      if (r.rows.length > 0) {
        const { error } = await client.rpc('reencrypt_circle_prices', {
          p_circle_id: keyring.circleId,
          p_rows: r.rows,
        });
        if (error) throw new Error(`reencrypt_circle_prices: ${error.message}`, { cause: error });
        report.done += r.rows.length;
      }
      a.onProgress?.({ done: report.done, total });
      // Un lote corto es que no quedaba más: lo saltado sigue pendiente para otra pasada.
      if (lote.length < WRITE_BATCH) break;
    }
  } finally {
    propio?.dispose();
    report.missingVersions = [...faltan].sort((x, y) => x - y);
  }
  return report;
}
