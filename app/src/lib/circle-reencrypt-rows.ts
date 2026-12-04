/**
 * El trabajo de un lote de recifrado, sin red ni DOM (ADR-005 D-6 paso 3; tarea 2.3 de `add-trade-circles`).
 *
 * Lo ejecuta el *worker* (`circle-reencrypt.worker.ts`) y, donde no hay `Worker` (Vitest), el hilo que llama.
 * Recibe las filas tal como las da PostgREST (bytea en `\x…`, marca de tiempo con microsegundos) y devuelve las
 * filas listas para `reencrypt_circle_prices` (hex sin prefijo), para que el hilo de la pantalla no toque ni un
 * byte: solo mueve JSON (umbral de ADR-005 §10, ninguna tarea de más de 100 ms).
 *
 * Una fila que no descifra (texto cifrado alterado, o de una versión cuya clave no se tiene) no se escribe y se
 * cuenta: se queda en la versión vieja, «pendiente», y el resto sigue.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import { type CircleKey, priceReencryptor, timestampToMicros } from './circle-crypto';
import { fromBytea, toHex } from './crypto';

/** Una fila de `circle_prices` como la devuelve el `select` del recifrado. */
export interface StoredPriceRow {
  part_key: string;
  brand_key: string;
  key_version: number;
  price_ciphertext: string;
  price_iv: string;
  updated_at: string;
}

/** Una fila para `reencrypt_circle_prices` (0088): hex sin prefijo, `from_version` para no recifrar dos veces. */
export interface ReencryptedRow {
  part_key: string;
  brand_key: string;
  from_version: number;
  ciphertext: string;
  iv: string;
}

export interface ReencryptJob {
  circleId: string;
  ownerOrgId: string;
  /** Las versiones viejas que se tienen. Una fila de otra versión cuenta como `missing`. */
  oldKeys: CircleKey[];
  newKey: CircleKey;
  rows: StoredPriceRow[];
}

export interface ReencryptResult {
  rows: ReencryptedRow[];
  /** Filas de una versión que se tiene y que no descifraron. */
  failed: number;
  /** Filas de una versión cuya clave no se tiene. */
  missing: number;
  missingVersions: number[];
}

type Recifrador = Awaited<ReturnType<typeof priceReencryptor>>;

export async function reencryptRows(job: ReencryptJob): Promise<ReencryptResult> {
  const { circleId, ownerOrgId, newKey } = job;
  if (newKey.circleId !== circleId) throw new Error(`La clave nueva es del círculo ${newKey.circleId}.`);

  const porVersion = new Map<number, Recifrador>();
  for (const k of job.oldKeys) {
    if (k.circleId !== circleId || k.version >= newKey.version) continue;
    porVersion.set(k.version, await priceReencryptor(k, newKey, ownerOrgId));
  }

  const out: ReencryptedRow[] = [];
  let failed = 0;
  let missing = 0;
  const faltan = new Set<number>();
  for (const f of job.rows) {
    const recifra = porVersion.get(f.key_version);
    if (!recifra) {
      missing++;
      faltan.add(f.key_version);
      continue;
    }
    try {
      const e = await recifra(
        {
          partKey: f.part_key,
          brandKey: f.brand_key,
          circleId,
          ownerOrgId,
          keyVersion: f.key_version,
          updatedAtMicros: timestampToMicros(f.updated_at),
        },
        { ciphertext: fromBytea(f.price_ciphertext), iv: fromBytea(f.price_iv) },
      );
      out.push({
        part_key: f.part_key,
        brand_key: f.brand_key,
        from_version: f.key_version,
        ciphertext: toHex(e.ciphertext),
        iv: toHex(e.iv),
      });
    } catch {
      failed++;
    }
  }
  return { rows: out, failed, missing, missingVersions: [...faltan].sort((a, b) => a - b) };
}
