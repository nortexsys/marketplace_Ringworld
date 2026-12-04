/**
 * Recifrado de precios de círculo fuera del hilo de la pantalla (ADR-005 §10: «en segundo plano, sin bloquear la
 * pantalla más de 100 ms seguidos»; medido en MEDIDA-1.3 con este reparto del trabajo).
 *
 * No sabe nada de Supabase: recibe un lote con las `CryptoKey` (se clonan al worker sin dejar de ser no
 * extraíbles) y devuelve las filas recifradas. El error que se devuelve es solo un mensaje: no lleva precios.
 *
 * Escrito por Claude Code (Opus 5.5).
 */
import { type ReencryptJob, type ReencryptResult, reencryptRows } from './circle-reencrypt-rows';

export interface ReencryptRequest {
  id: number;
  job: ReencryptJob;
}

export type ReencryptResponse =
  | { id: number; ok: true; result: ReencryptResult }
  | { id: number; ok: false; message: string };

/** Lo poco del ámbito del worker que hace falta, sin mezclar la lib `webworker` con la del DOM. */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ReencryptRequest>) => void) | null;
  postMessage(message: ReencryptResponse): void;
};

scope.onmessage = async (event: MessageEvent<ReencryptRequest>) => {
  const { id, job } = event.data;
  try {
    scope.postMessage({ id, ok: true, result: await reencryptRows(job) });
  } catch (e) {
    scope.postMessage({ id, ok: false, message: e instanceof Error ? e.message : 'Fallo al recifrar el lote.' });
  }
};
