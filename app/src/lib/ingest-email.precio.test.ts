/**
 * `add-trade-circles` circle-price-entry#3 (T-44): el correo no trae precios. Las columnas que parecen de precio
 * se descartan, no llegan a `importLines` y el historial (`price_columns_discarded`) las nombra. Todo con el
 * recorrido real de `processNotification` y la red, S3 y la base sustituidas por falsos.
 */
import { describe, expect, it } from 'vitest';
import type { SesNotification } from '../../../supabase/functions/ingest-email/mail-rules';
import { priceColumnsOf } from '../../../supabase/functions/ingest-email/import-core';
import {
  processNotification,
  type Deps,
  type IngestEvent,
  type ResolvedAddress,
} from '../../../supabase/functions/ingest-email/pipeline';

type ImportLinePayload = Parameters<Deps['importLines']>[1][number];

const DOMINIO = 'ingest.nortexsys.com';
const TOKEN = 'a3f7k9m2q8wz';
const ORG = '00000000-0000-0000-0000-0000000000a1';

const aviso: SesNotification = {
  notificationType: 'Received',
  mail: {
    messageId: 'msg-precio',
    source: 'erp@rodamientosdelsur.es',
    commonHeaders: { from: ['ERP Sur <erp@rodamientosdelsur.es>'] },
  },
  receipt: {
    recipients: [`ingest-${TOKEN}@${DOMINIO}`],
    spfVerdict: { status: 'PASS' },
    dkimVerdict: { status: 'PASS' },
    dmarcVerdict: { status: 'PASS' },
    virusVerdict: { status: 'PASS' },
    action: { type: 'S3', bucketName: 'nortexsys-ingest-mail-eu', objectKey: 'inbox/abc' },
  },
};

/** Perfil guardado que ya sabe ignorar la última columna (la de precio): `price` no se puede guardar en un perfil. */
function direccion(firma: string, mapping: ResolvedAddress['profiles'][number]['mapping']): ResolvedAddress {
  return {
    address_id: '00000000-0000-0000-0000-0000000000b1',
    org_id: ORG,
    org_country: 'ES',
    senders: ['erp@rodamientosdelsur.es'],
    profiles: [{ header_signature: firma, mapping }],
  };
}

function banco(csv: string, addr: ResolvedAddress) {
  const eventos: IngestEvent[] = [];
  const lineas: ImportLinePayload[] = [];
  const deps: Deps = {
    domain: DOMINIO,
    resolve: async (t) => (t === TOKEN ? addr : null),
    objectSize: async () => 5000,
    getObject: async () => new Uint8Array(),
    attachmentsOf: async () => [{ filename: 'stock.csv', content: new TextEncoder().encode(csv) }],
    importLines: async (_org, l) => {
      lineas.push(...l);
      return l.length;
    },
    mailsLastHour: async () => 0,
    alreadyHandled: async () => false,
    record: async (e) => {
      eventos.push(e);
    },
  };
  return { deps, eventos, lineas };
}

describe('priceColumnsOf (ingest-email): qué cabeceras parecen de precio', () => {
  it('detecta precio, price, PVP, tarifa, importe, coste y cost, con acentos y mayúsculas, en su orden y tal cual vienen', () => {
    const h = ['Referencia', 'Precio unitario', 'Marca', 'PVP', 'Price (EUR)', 'Tarifa 2026', 'Importe', 'Coste', 'Cost', 'Cantidad'];
    expect(priceColumnsOf(h)).toEqual(['Precio unitario', 'PVP', 'Price (EUR)', 'Tarifa 2026', 'Importe', 'Coste', 'Cost']);
    expect(priceColumnsOf(['PRECIO'])).toEqual(['PRECIO']);
  });

  it('un fichero sin columnas de precio devuelve una lista vacía', () => {
    expect(priceColumnsOf(['Referencia', 'Marca', 'Cantidad', 'País'])).toEqual([]);
    expect(priceColumnsOf([])).toEqual([]);
  });
});

describe('un correo de stock con columna de precio', () => {
  const CSV = 'Referencia;Marca;Cantidad;Precio\n6205-2RS;SKF;120;4,85\nNU 210;FAG;40;19,90\n';
  const addr = direccion('referencia|marca|cantidad|precio', ['part_number', 'brand', 'quantity', 'ignore']);

  it('se importa el stock, ningún importe llega a la importación y el historial nombra la columna descartada', async () => {
    const b = banco(CSV, addr);
    const r = await processNotification(aviso, b.deps);
    expect(r).toEqual({ result: 'PROCESADO', reason: null, rows: 2 });
    expect(b.lineas).toHaveLength(2);
    const serial = JSON.stringify(b.lineas);
    expect(serial).not.toContain('4,85');
    expect(serial).not.toContain('4.85');
    expect(serial).not.toContain('19,90');
    expect(serial).not.toContain('19.9');
    expect(b.lineas.every((l) => !Object.keys(l).some((k) => /price|precio|importe/i.test(k)))).toBe(true);
    expect(b.eventos).toHaveLength(1);
    expect(b.eventos[0]?.price_columns_discarded).toEqual(['Precio']);
  });

  it('varias columnas de precio se nombran todas, en su orden', async () => {
    const csv = 'Referencia;PVP;Marca;Cantidad;Coste\n6205-2RS;5,10;SKF;120;3,20\n';
    const b = banco(csv, direccion('referencia|pvp|marca|cantidad|coste', ['part_number', 'ignore', 'brand', 'quantity', 'ignore']));
    const r = await processNotification(aviso, b.deps);
    expect(r.result).toBe('PROCESADO');
    expect(b.eventos[0]?.price_columns_discarded).toEqual(['PVP', 'Coste']);
    expect(JSON.stringify(b.lineas)).not.toMatch(/5[.,]10|3[.,]20/);
  });

  it('un correo sin columna de precio no escribe price_columns_discarded', async () => {
    const b = banco(
      'Referencia;Marca;Cantidad\n6205-2RS;SKF;120\n',
      direccion('referencia|marca|cantidad', ['part_number', 'brand', 'quantity']),
    );
    expect((await processNotification(aviso, b.deps)).result).toBe('PROCESADO');
    expect(b.eventos[0]).not.toHaveProperty('price_columns_discarded');
  });

  it('un correo rechazado (formato sin perfil) no registra columnas descartadas: solo lo procesado las nombra', async () => {
    const b = banco(CSV, direccion('otra|firma', ['part_number', 'brand']));
    const r = await processNotification(aviso, b.deps);
    expect(r.reason).toBe('FORMATO_NO_RECONOCIDO');
    expect(b.lineas).toEqual([]);
    expect(b.eventos[0]).not.toHaveProperty('price_columns_discarded');
  });
});
