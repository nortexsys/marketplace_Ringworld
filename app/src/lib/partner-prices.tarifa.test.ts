/**
 * La tarifa de socios contra un doble de la base con estado (`partner-prices.ts`: `applyTariffImport`,
 * `downloadTariffCsv`, `savePrices`; `add-trade-circles` circle-price-entry#2, #4, #5 y #6; ADR-005 §14 E-4; I-K1).
 *
 * Criptografía real y un doble de Supabase que guarda lo que se le escribe y lo devuelve, para comprobar el efecto:
 * el REPLACE de un círculo deja la tarifa de ese círculo con esas referencias y no toca la del otro; lo que se
 * descarga se descifra con la CK; y un espía mide TODO lo que se le pasa al cliente (importes en claro, bytes de la CK
 * en hex y base64). Sin red. Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCircleKeyBytes, decryptCirclePrice, importCircleKey, timestampToMicros } from './circle-crypto';
import type { CircleKeyring, Me } from './circle-keyring';
import { fromBytea, toHex } from './crypto';
import type { ParsedFile } from './inventory-import';
import {
  type PartnerPricesView,
  type TariffCircle,
  type TariffSession,
  applyTariffImport,
  downloadTariffCsv,
  planTariffImport,
  priceColumnHeader,
  savePrices,
  tariffFileName,
} from './partner-prices';

// F-313: con la suite entera y la máquina cargada estas pruebas pasan de los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

const NORTE = '00000000-0000-4000-8000-00000000000a';
const SUR = '00000000-0000-4000-8000-00000000000b';
const ORG = '00000000-0000-4000-8000-0000000000aa';
const OTRA_ORG = '00000000-0000-4000-8000-0000000000bb';
const STAMP = '2026-12-13T10:00:00.123456+00:00';

const circulo = (id: string, name: string, canWrite = true): TariffCircle => ({
  id, name, scope: 'TODO', canWrite, priced: 0, pending: 0, withoutStock: 0, lastLoad: null,
});
const VIEW: PartnerPricesView = {
  circles: [circulo(NORTE, 'Norte'), circulo(SUR, 'Sur')],
  marketHidden: false,
  isAdmin: true,
  notices: [],
};

interface Almacenada {
  circle_id: string;
  owner_org_id: string;
  part_key: string;
  brand_key: string;
  key_version: number;
  price_ciphertext: string;
  price_iv: string;
  updated_at: string;
}

interface Llamada {
  que: string;
  args: unknown;
}

let base: Almacenada[];
let llamadas: Llamada[];
let cks: Record<string, { raw: Uint8Array }>;
let session: TariffSession;

/** Doble de Supabase con estado: las RPC de la tarifa y la lectura paginada de `circle_prices`. */
function cliente(): SupabaseClient {
  return {
    rpc: async (nombre: string, args?: Record<string, unknown>) => {
      llamadas.push({ que: `rpc:${nombre}`, args });
      if (nombre === 'circle_price_stamp') return { data: STAMP, error: null };
      if (nombre === 'write_circle_prices') {
        const a = args as { p_circle_id: string; p_key_version: number; p_updated_at: string; p_rows: Record<string, string>[] };
        for (const r of a.p_rows) {
          base = base.filter((f) => !(f.owner_org_id === ORG && f.circle_id === a.p_circle_id && f.part_key === r.part_key && f.brand_key === r.brand_key));
          base.push({
            circle_id: a.p_circle_id,
            owner_org_id: ORG,
            part_key: r.part_key!,
            brand_key: r.brand_key!,
            key_version: a.p_key_version,
            price_ciphertext: `\\x${r.ciphertext}`,
            price_iv: `\\x${r.iv}`,
            updated_at: a.p_updated_at,
          });
        }
        return { data: a.p_rows.length, error: null };
      }
      if (nombre === 'delete_circle_prices') {
        const a = args as { p_circle_id: string; p_rows: { part_key: string; brand_key: string }[] };
        const antes = base.length;
        base = base.filter(
          (f) => !(f.owner_org_id === ORG && f.circle_id === a.p_circle_id && a.p_rows.some((r) => r.part_key === f.part_key && r.brand_key === f.brand_key)),
        );
        return { data: antes - base.length, error: null };
      }
      return { data: null, error: { message: `rpc inesperada ${nombre}` } };
    },
    from: (tabla: string) => {
      const filtros: Record<string, unknown> = {};
      let rango: [number, number] = [0, 999];
      const q: Record<string, unknown> = {};
      q.select = (cols: string) => { llamadas.push({ que: `from:${tabla}.select`, args: cols }); return q; };
      q.eq = (c: string, v: unknown) => { filtros[c] = v; return q; };
      q.order = () => q;
      q.range = (a: number, b: number) => { rango = [a, b]; return q; };
      q.then = (ok: (v: unknown) => unknown) => {
        llamadas.push({ que: `from:${tabla}.filtros`, args: filtros });
        const filas = base
          .filter((f) => Object.entries(filtros).every(([c, v]) => (f as unknown as Record<string, unknown>)[c] === v))
          .sort((x, y) => (x.part_key + x.brand_key).localeCompare(y.part_key + y.brand_key))
          .slice(rango[0], rango[1] + 1);
        return Promise.resolve({ data: filas, error: null }).then(ok);
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

async function montaSesion(circulos: string[]): Promise<TariffSession> {
  const keyrings = new Map<string, CircleKeyring>();
  for (const id of circulos) {
    const raw = createCircleKeyBytes();
    cks[id] = { raw: raw.slice() };
    const key = await importCircleKey(raw, id, 1);
    keyrings.set(id, {
      circleId: id,
      currentVersion: 1,
      rotationPending: false,
      held: new Map([[1, { key, wrap: {} as never, commitment: new Uint8Array() }]]),
      repaired: [],
      stale: [],
    });
  }
  return { me: { memberId: 'm-a', orgId: ORG, keyPair: {} } as unknown as Me, role: 'ADMIN', keyrings };
}

const fichero = (headers: string[], rows: string[][]): ParsedFile => ({ name: 'tarifa.csv', headers, rows });

/** Lo que hay guardado, descifrado, por círculo: `clave → importe`. */
async function guardado(circleId: string): Promise<Record<string, string>> {
  const k = session.keyrings.get(circleId)!.held.get(1)!.key;
  const out: Record<string, string> = {};
  for (const f of base.filter((x) => x.circle_id === circleId && x.owner_org_id === ORG)) {
    const p = await decryptCirclePrice(
      k,
      { partKey: f.part_key, brandKey: f.brand_key, circleId, ownerOrgId: ORG, keyVersion: f.key_version, updatedAtMicros: timestampToMicros(f.updated_at) },
      { ciphertext: fromBytea(f.price_ciphertext), iv: fromBytea(f.price_iv) },
    );
    out[`${f.part_key}|${f.brand_key}`] = `${Number(p.amount)} ${p.currency}`;
  }
  return out;
}

function enBase64(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

/** Todo lo que se le pasó al cliente (rpc y consultas), como texto. Los bytes, en hex con marca. */
function volcado(): string {
  return JSON.stringify(llamadas, (_k, v) => (v instanceof Uint8Array ? `bytes:${toHex(v)}` : v));
}

/** Ni un importe en claro ni los bytes de ninguna CK (hex o base64) en nada de lo que se pasó al cliente. */
function sinImporteNiClave(importes: string[]) {
  const t = volcado();
  for (const i of importes) expect(t, `importe ${i} en claro`).not.toContain(i);
  for (const { raw } of Object.values(cks)) {
    expect(t).not.toContain(toHex(raw));
    expect(t).not.toContain(enBase64(raw));
  }
}

beforeEach(async () => {
  base = [];
  llamadas = [];
  cks = {};
  session = await montaSesion([NORTE, SUR]);
});

describe('applyTariffImport: cifrado por círculo', () => {
  it('cada precio se cifra para su círculo con la CK de ese círculo y solo se sube texto cifrado (I-K1)', async () => {
    const plan = planTariffImport(
      fichero(
        ['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'],
        [
          ['6205-2RS', 'SKF', '4,85', '4,61'],
          ['NU 210', 'FAG', '31,07 EUR', ''],
        ],
      ),
      { kind: 'columns' },
      VIEW,
    );
    expect(plan.error).toBeNull();
    const n = await applyTariffImport(cliente(), session, plan, 'MERGE');
    expect(n).toBe(3);
    // Se descifra con la CK de CADA círculo: lo que hay en Norte es de Norte y lo de Sur es de Sur.
    expect(await guardado(NORTE)).toEqual({ '62052RS|SKF': '4.85 EUR', 'NU210|FAG': '31.07 EUR' });
    expect(await guardado(SUR)).toEqual({ '62052RS|SKF': '4.61 EUR' });
    // La fila de Norte no abre con la CK de Sur: cada círculo, su clave.
    const fNorte = base.find((f) => f.circle_id === NORTE && f.part_key === '62052RS')!;
    const ckSur = session.keyrings.get(SUR)!.held.get(1)!.key;
    await expect(
      decryptCirclePrice(
        ckSur,
        { partKey: '62052RS', brandKey: 'SKF', circleId: SUR, ownerOrgId: ORG, keyVersion: 1, updatedAtMicros: timestampToMicros(fNorte.updated_at) },
        { ciphertext: fromBytea(fNorte.price_ciphertext), iv: fromBytea(fNorte.price_iv) },
      ),
    ).rejects.toThrow();
    // Un círculo, una marca de la base; una llamada de escritura por círculo.
    const escrituras = llamadas.filter((l) => l.que === 'rpc:write_circle_prices');
    expect(escrituras.map((e) => (e.args as { p_circle_id: string }).p_circle_id).sort()).toEqual([NORTE, SUR].sort());
    sinImporteNiClave(['4.85', '4,85', '4.61', '4,61', '31.07', '31,07']);
  });

  it('MERGE: una celda vacía borra esa referencia de ese círculo y lo que no viene se queda', async () => {
    await applyTariffImport(
      cliente(),
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio · Norte'], [['6205', 'SKF', '4'], ['6206', 'SKF', '5'], ['6207', 'SKF', '6']]), { kind: 'columns' }, VIEW),
      'MERGE',
    );
    await applyTariffImport(
      cliente(),
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio · Norte'], [['6205', 'SKF', '4,5'], ['6206', 'SKF', '']]), { kind: 'columns' }, VIEW),
      'MERGE',
    );
    expect(await guardado(NORTE)).toEqual({ '6205|SKF': '4.5 EUR', '6207|SKF': '6 EUR' });
  });

  it('sin la clave vigente de un círculo no se escribe nada de ese círculo', async () => {
    session.keyrings.get(SUR)!.rotationPending = true;
    const plan = planTariffImport(fichero(['Referencia', 'Marca', 'Precio · Sur'], [['6205', 'SKF', '4']]), { kind: 'columns' }, VIEW);
    await expect(applyTariffImport(cliente(), session, plan, 'MERGE')).rejects.toThrow('Sin la clave vigente');
    expect(base).toEqual([]);
  });

  it('un plan con error no toca la base', async () => {
    const plan = planTariffImport(fichero(['Referencia', 'Marca', 'Precio'], [['6205', 'SKF', '4']]), { kind: 'columns' }, VIEW);
    await expect(applyTariffImport(cliente(), session, plan, 'REPLACE')).rejects.toThrow('no hay precio de mercado');
    expect(llamadas).toEqual([]);
  });
});

describe('applyTariffImport: un fichero por círculo y «reemplazar» (circle-price-entry#5)', () => {
  async function siembra() {
    const c = cliente();
    await applyTariffImport(
      c,
      session,
      planTariffImport(
        fichero(
          ['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'],
          [['6205', 'SKF', '1,11', '2,22'], ['6206', 'SKF', '3,33', '4,44'], ['6207', 'FAG', '5,55', '6,66']],
        ),
        { kind: 'columns' },
        VIEW,
      ),
      'MERGE',
    );
    return c;
  }

  it('REPLACE en Sur deja la tarifa de Sur exactamente con las referencias del fichero y no cambia la de Norte', async () => {
    const c = await siembra();
    const norteAntes = JSON.stringify(base.filter((f) => f.circle_id === NORTE));
    llamadas.length = 0;
    const plan = planTariffImport(
      fichero(['Referencia', 'Marca', 'Precio'], [['6206', 'SKF', '9,99'], ['6300', 'NSK', '8,88']]),
      { kind: 'single', circleId: SUR },
      VIEW,
    );
    expect(await applyTariffImport(c, session, plan, 'REPLACE')).toBe(2);
    expect(await guardado(SUR)).toEqual({ '6206|SKF': '9.99 EUR', '6300|NSK': '8.88 EUR' });
    expect(JSON.stringify(base.filter((f) => f.circle_id === NORTE))).toBe(norteAntes);
    expect(await guardado(NORTE)).toEqual({ '6205|SKF': '1.11 EUR', '6206|SKF': '3.33 EUR', '6207|FAG': '5.55 EUR' });
    // Todas las escrituras y borrados de la importación son de Sur.
    const tocados = llamadas
      .filter((l) => l.que === 'rpc:write_circle_prices' || l.que === 'rpc:delete_circle_prices')
      .map((l) => (l.args as { p_circle_id: string }).p_circle_id);
    expect(new Set(tocados)).toEqual(new Set([SUR]));
    sinImporteNiClave(['9.99', '9,99', '8.88', '8,88']);
  });

  it('REPLACE no borra la tarifa de otra empresa en el mismo círculo ni lo que ya estaba en el fichero', async () => {
    const c = await siembra();
    base.push({ ...base.find((f) => f.circle_id === SUR)!, owner_org_id: OTRA_ORG, part_key: 'AJENA' });
    await applyTariffImport(
      c,
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio'], [['6205', 'SKF', '7']]), { kind: 'single', circleId: SUR }, VIEW),
      'REPLACE',
    );
    expect(await guardado(SUR)).toEqual({ '6205|SKF': '7 EUR' });
    expect(base.some((f) => f.owner_org_id === OTRA_ORG && f.part_key === 'AJENA')).toBe(true);
  });

  it('REPLACE con más de 1.000 referencias en la tarifa recorre todas las páginas', async () => {
    const c = cliente();
    const filas = Array.from({ length: 1205 }, (_, i) => [`R${String(i).padStart(5, '0')}`, 'SKF', '1']);
    await applyTariffImport(c, session, planTariffImport(fichero(['Referencia', 'Marca', 'Precio'], filas), { kind: 'single', circleId: NORTE }, VIEW), 'MERGE');
    expect(base.filter((f) => f.circle_id === NORTE)).toHaveLength(1205);
    await applyTariffImport(
      c,
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio'], [['R00000', 'SKF', '2']]), { kind: 'single', circleId: NORTE }, VIEW),
      'REPLACE',
    );
    expect(Object.keys(await guardado(NORTE))).toEqual(['R00000|SKF']);
  });

  it('«Añadir y actualizar» (MERGE) en un solo círculo no borra lo que no viene', async () => {
    const c = await siembra();
    await applyTariffImport(
      c,
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio'], [['6205', 'SKF', '7']]), { kind: 'single', circleId: SUR }, VIEW),
      'MERGE',
    );
    expect(Object.keys(await guardado(SUR)).sort()).toEqual(['6205|SKF', '6206|SKF', '6207|FAG']);
    expect((await guardado(SUR))['6205|SKF']).toBe('7 EUR');
  });
});

describe('downloadTariffCsv (circle-price-entry#6)', () => {
  it('cabecera con una columna por círculo, referencias normalizadas, importe con coma y moneda, y celda vacía = sin precio', async () => {
    const c = cliente();
    await applyTariffImport(
      c,
      session,
      planTariffImport(
        fichero(['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'], [['6205-2RS', 'skf', '4,85', ''], ['NU 210', 'FAG', '1.234,50 USD', '2,10']]),
        { kind: 'columns' },
        VIEW,
      ),
      'MERGE',
    );
    llamadas.length = 0;
    const csv = await downloadTariffCsv(c, session, VIEW);
    expect(csv.startsWith('﻿')).toBe(true);
    const lineas = csv.slice(1).split('\r\n');
    expect(lineas).toEqual([
      `Referencia;Marca;${priceColumnHeader('Norte')};${priceColumnHeader('Sur')}`,
      '62052RS;SKF;4,85 EUR;',
      'NU210;FAG;1234,50 USD;2,10 EUR',
      '',
    ]);
    expect(csv.endsWith('\r\n')).toBe(true);
    // Descargar solo lee: ninguna escritura, ningún importe ni clave sale hacia la base.
    expect(llamadas.some((l) => l.que.startsWith('rpc:'))).toBe(false);
    sinImporteNiClave(['4.85', '4,85', '1234', '2.10', '2,10']);
  });

  it('el fichero descargado se vuelve a importar sin cambios y deja la misma tarifa (ida y vuelta)', async () => {
    const c = cliente();
    await applyTariffImport(
      c,
      session,
      planTariffImport(
        fichero(['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'], [['6205', 'SKF', '4,85', '4,61'], ['6206', 'FAG', '', '3,07']]),
        { kind: 'columns' },
        VIEW,
      ),
      'MERGE',
    );
    const antesN = await guardado(NORTE);
    const antesS = await guardado(SUR);
    const csv = (await downloadTariffCsv(c, session, VIEW)).replace(/^﻿/, '');
    const [cab, ...resto] = csv.split('\r\n').filter((l) => l !== '');
    const parsed = fichero(cab!.split(';'), resto.map((l) => l.split(';')));
    const plan = planTariffImport(parsed, { kind: 'columns' }, VIEW);
    expect(plan.error).toBeNull();
    expect(plan.rejected).toEqual([]);
    await applyTariffImport(c, session, plan, 'REPLACE');
    expect(await guardado(NORTE)).toEqual(antesN);
    expect(await guardado(SUR)).toEqual(antesS);
  });

  it('una celda de un círculo cuya clave no se tiene sale vacía, y no se inventa un precio (riesgo #1)', async () => {
    const c = cliente();
    await applyTariffImport(
      c,
      session,
      planTariffImport(fichero(['Referencia', 'Marca', 'Precio · Norte', 'Precio · Sur'], [['6205', 'SKF', '4', '5']]), { kind: 'columns' }, VIEW),
      'MERGE',
    );
    session.keyrings.delete(SUR);
    const csv = await downloadTariffCsv(c, session, VIEW);
    expect(csv).toContain('6205;SKF;4,00 EUR;\r\n');
    expect(csv).not.toContain('5,00');
  });

  it('una tarifa vacía da solo la cabecera; las celdas con punto y coma o comillas se escapan', async () => {
    const vacio = await downloadTariffCsv(cliente(), session, VIEW);
    expect(vacio).toBe(`﻿Referencia;Marca;Precio · Norte;Precio · Sur\r\n`);
    const view2: PartnerPricesView = { ...VIEW, circles: [circulo(NORTE, 'Norte; "Sur"')] };
    expect((await downloadTariffCsv(cliente(), session, view2)).split('\r\n')[0]).toBe('﻿Referencia;Marca;"Precio · Norte; ""Sur"""');
  });

  it('el nombre del fichero lleva la fecha', () => {
    expect(tariffFileName(new Date('2026-12-13T23:59:00Z'))).toBe('tarifa-socios-2026-12-13.csv');
  });
});

describe('savePrices (la ficha): sin importe en claro hacia la base (circle-price-entry#4)', () => {
  it('cifra el importe de cada círculo con su CK; un campo vacío borra solo esa tarifa; nada en claro sale', async () => {
    const c = cliente();
    await savePrices(c, session, VIEW, {
      partKey: '62052RS',
      brandKey: 'SKF',
      drafts: [
        { circleId: NORTE, amount: '4,85', currency: 'EUR' },
        { circleId: SUR, amount: '', currency: 'EUR' },
      ],
    });
    expect(await guardado(NORTE)).toEqual({ '62052RS|SKF': '4.85 EUR' });
    expect(await guardado(SUR)).toEqual({});
    expect(llamadas.some((l) => l.que === 'rpc:delete_circle_prices')).toBe(true);
    sinImporteNiClave(['4.85', '4,85']);
    // Cambiar a otro importe y volver a mirar el volcado: tampoco el nuevo.
    llamadas.length = 0;
    await savePrices(c, session, VIEW, { partKey: '62052RS', brandKey: 'SKF', drafts: [{ circleId: NORTE, amount: '7654,32', currency: 'USD' }] });
    sinImporteNiClave(['7654.32', '7654,32', '7.654,32']);
    expect(await guardado(NORTE)).toEqual({ '62052RS|SKF': '7654.32 USD' });
  });

  it('un círculo sin clave vigente no se toca y uno que no puedo escribir se salta', async () => {
    const view: PartnerPricesView = { ...VIEW, circles: [circulo(NORTE, 'Norte'), circulo(SUR, 'Sur', false)] };
    await savePrices(cliente(), session, view, {
      partKey: '6205',
      brandKey: 'SKF',
      drafts: [
        { circleId: NORTE, amount: '1', currency: 'EUR' },
        { circleId: SUR, amount: '2', currency: 'EUR' },
      ],
    });
    expect(Object.keys(await guardado(SUR))).toEqual([]);
    expect(Object.keys(await guardado(NORTE))).toEqual(['6205|SKF']);
  });
});
