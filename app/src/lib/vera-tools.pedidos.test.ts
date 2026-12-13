import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MemberProfile } from './session';
import { SCREENS, TOOL_NAMES, runTool, type Screen, type ToolContext } from './vera-tools';

/**
 * `listar_mis_pedidos` y la navegación a Pedidos (`add-purchase-orders` 5.2; T-45). Cliente LLM y Supabase
 * mockeados (`CLAUDE.md` §5): la capa real `orderMetadataRows` corre contra un `supabase` falso que, además de las
 * columnas en claro, devuelve CENTINELAS de precio, importe, divisa, condiciones y adjuntos como si el servidor (o
 * un descifrado) los hubiera colado. Nada de eso puede llegar al JSON que ve el modelo.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
const TOOLS_JSON = resolve(aqui, '../../../supabase/functions/vera/tools.json');
const PROMPT = readFileSync(resolve(aqui, '../../../supabase/functions/vera/index.ts'), 'utf8');

const PERFIL: MemberProfile = {
  id: 'member-alpha',
  email: 'alpha@bearingworld.io',
  fullName: 'Alpha Uno',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'org-alpha',
  orgName: 'Alpha Rodamientos',
  orgCountry: 'ES',
};

// Centinelas: ninguna de estas cadenas puede aparecer en lo que se le devuelve al modelo.
const S = {
  precio: 'SENTINELA_PRECIO_731',
  importe: 'SENTINELA_IMPORTE_842',
  divisa: 'SENTINELA_DIVISA_953',
  condiciones: 'SENTINELA_CONDICIONES_164',
  adjunto: 'SENTINELA_ADJUNTO_275.pdf',
  cifrado: 'SENTINELA_CIPHERTEXT_386',
  notas: 'SENTINELA_NOTAS_497',
};

function fila(over: Record<string, unknown> = {}) {
  return {
    customer_org_id: 'org-alpha',
    part_number: '6205-2RS',
    brand: 'SKF',
    quantity: 100,
    status: 'EN_CURSO',
    customer_order_number: 'PO-2026-0412',
    shipment_number: null,
    return_number: null,
    created_at: '2026-12-01T10:00:00Z',
    customer: { name: 'Alpha Rodamientos' },
    supplier: { name: 'Anadolu Rulman' },
    // Lo que NO debería estar y se cuela:
    unit_price: S.precio,
    amount: S.importe,
    currency: S.divisa,
    terms: { notes: S.notas, unitPrice: S.condiciones },
    content_ciphertext: S.cifrado,
    attachment_name: S.adjunto,
    ...over,
  };
}

const FILAS = [
  fila(),
  fila({
    part_number: 'NU216',
    brand: 'FAG',
    quantity: null,
    status: 'ENTREGADO',
    customer_order_number: 'PO-2026-0399',
    shipment_number: 'SH-900',
    created_at: '2026-11-20T10:00:00Z',
    supplier: { name: 'Beta Lager' },
  }),
  fila({
    customer_org_id: 'org-otra',
    part_number: '32007',
    brand: 'KOYO',
    quantity: 5,
    status: 'DEVUELTO',
    customer_order_number: null,
    shipment_number: 'SH-1',
    return_number: 'RT-77',
    created_at: '2026-11-10T10:00:00Z',
    customer: { name: 'Gamma Cuscinetti' },
    supplier: { name: 'Alpha Rodamientos' },
  }),
  fila({
    part_number: '7210',
    brand: 'NSK',
    status: 'CANCELADO',
    customer_order_number: 'PO-2026-0100',
    created_at: '2026-10-10T10:00:00Z',
    supplier: { name: 'Anadolu Rulman' },
  }),
];

let seleccionado = '';
let respuesta: { data: unknown; error: unknown } = { data: FILAS, error: null };
const from = vi.fn((tabla: string) => {
  void tabla;
  return {
    select: (cols: string) => {
      seleccionado = cols;
      return { order: () => Promise.resolve(respuesta) };
    },
  };
});

vi.mock('./supabase', () => ({
  supabase: { from: (t: string) => from(t), rpc: vi.fn(), auth: { getSession: vi.fn() } },
}));

let navegadoA: Screen[] = [];
function contexto(): ToolContext {
  return {
    profile: PERFIL,
    navigate: (s) => navegadoA.push(s),
    setCriteria: () => {},
    threadOpen: false,
    prepareDraft: () => {},
  };
}

beforeEach(() => {
  navegadoA = [];
  seleccionado = '';
  from.mockClear();
  respuesta = { data: FILAS, error: null };
});

const llamar = (input: unknown = {}) => runTool('listar_mis_pedidos', input, contexto());

describe('listar_mis_pedidos · despacho', () => {
  it('está en TOOL_NAMES y el dispatcher la despacha a la tabla orders', async () => {
    expect(TOOL_NAMES).toContain('listar_mis_pedidos');
    const r = await llamar();
    expect(r.isError).toBe(false);
    expect(from).toHaveBeenCalledWith('orders');
    expect(r.content).toContain('4 pedidos');
  });

  it('el papel sale del lado: compra si la organización es el cliente, venta si es el proveedor', async () => {
    const r = await llamar();
    expect(r.content).toContain('compra a Anadolu Rulman · 6205-2RS (SKF) · 100 uds · En curso · del 2026-12-01 · Nº de pedido PO-2026-0412');
    expect(r.content).toContain('venta a Gamma Cuscinetti · 32007 (KOYO) · 5 uds · Devuelto · del 2026-11-10');
    expect(r.content).toContain('Envío número SH-1');
    expect(r.content).toContain('devolución RT-77');
    expect(r.content).toContain('cantidad no indicada');
    expect(r.content).toContain('sin Nº de pedido');
  });

  it('sin pedidos dice que no hay ninguno', async () => {
    respuesta = { data: [], error: null };
    const r = await llamar();
    expect(r.isError).toBe(false);
    expect(r.content).toContain('Ningún pedido');
    expect(r.content).not.toContain('compra a');
  });

  it('un error de la base se devuelve como error, no como lista vacía', async () => {
    respuesta = { data: null, error: new Error('boom') };
    const r = await llamar();
    expect(r.isError).toBe(true);
  });
});

describe('listar_mis_pedidos · filtros', () => {
  it('estado, sin importar mayúsculas ni guion bajo', async () => {
    for (const e of ['Entregado', 'entregado', 'ENTREGADO']) {
      const r = await llamar({ estado: e });
      expect(r.content).toContain('1 pedido');
      expect(r.content).toContain('NU216');
      expect(r.content).not.toContain('6205-2RS');
    }
    const enCurso = await llamar({ estado: 'En curso' });
    expect(enCurso.content).toContain('6205-2RS');
    expect(enCurso.content).not.toContain('NU216');
    const enCurso2 = await llamar({ estado: 'en_curso' });
    expect(enCurso2.content).toContain('6205-2RS');
  });

  it('un estado que no existe es un error que lista los que hay', async () => {
    const r = await llamar({ estado: 'Perdido' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('En curso, Entregado, Cancelado, Devuelto');
  });

  it('contraparte, total o parcial y sin mayúsculas', async () => {
    const r = await llamar({ contraparte: 'anadolu' });
    expect(r.content).toContain('2 pedidos');
    expect(r.content).toContain('6205-2RS');
    expect(r.content).toContain('7210');
    expect(r.content).not.toContain('NU216');
  });

  it('referencia parcial', async () => {
    const r = await llamar({ referencia: '6205' });
    expect(r.content).toContain('1 pedido');
    expect(r.content).toContain('6205-2RS');
    expect(r.content).not.toContain('NU216');
  });

  it('numero busca en los tres números', async () => {
    const porPedido = await llamar({ numero: 'PO-2026-0412' });
    expect(porPedido.content).toContain('1 pedido');
    expect(porPedido.content).toContain('6205-2RS');
    const porEnvio = await llamar({ numero: 'sh-900' });
    expect(porEnvio.content).toContain('NU216');
    expect(porEnvio.content).not.toContain('6205-2RS');
    const porDevolucion = await llamar({ numero: 'RT-77' });
    expect(porDevolucion.content).toContain('32007');
    expect(porDevolucion.content).toContain('1 pedido');
  });

  it('los filtros se combinan con Y', async () => {
    const r = await llamar({ contraparte: 'Anadolu', estado: 'Cancelado' });
    expect(r.content).toContain('1 pedido');
    expect(r.content).toContain('7210');
    expect(r.content).not.toContain('6205-2RS');
  });

  it('un filtro sin coincidencias dice que no hay ninguno', async () => {
    const r = await llamar({ referencia: 'ZZZ' });
    expect(r.isError).toBe(false);
    expect(r.content).toContain('Ningún pedido');
  });

  it('más de veinticinco pedidos: dice cuántos hay y que solo ve veinticinco', async () => {
    respuesta = {
      data: Array.from({ length: 30 }, (_, i) => fila({ part_number: `REF${String(i).padStart(2, '0')}` })),
      error: null,
    };
    const r = await llamar();
    expect(r.content).toContain('30 pedidos');
    expect(r.content).toContain('AQUÍ SOLO VES 25');
    expect(r.content).toContain('REF24');
    expect(r.content).not.toContain('REF25');
  });
});

describe('listar_mis_pedidos · nunca lleva lo cifrado', () => {
  it('la consulta pide solo columnas en claro', () => {
    return llamar().then(() => {
      expect(seleccionado).toContain('part_number');
      for (const prohibido of ['content', 'ciphertext', 'wrapped', 'attachment', 'price', 'amount', 'currency', 'terms', 'notes', 'cek']) {
        expect(seleccionado.toLowerCase(), `la consulta pide «${prohibido}»`).not.toContain(prohibido);
      }
    });
  });

  it('ni los centinelas de precio, importe, divisa, condiciones, notas, cifrado y adjunto llegan al modelo', async () => {
    const variantes = [{}, { estado: 'En curso' }, { contraparte: 'a' }, { referencia: '6' }, { numero: 'P' }];
    for (const v of variantes) {
      const r = await llamar(v);
      const json = JSON.stringify(r);
      for (const [k, valor] of Object.entries(S)) {
        expect(json, `centinela ${k} filtrado con ${JSON.stringify(v)}`).not.toContain(valor);
      }
      expect(json).not.toMatch(/SENTINELA/);
    }
  });

  it('control positivo: las columnas en claro sí aparecen (el detector no está ciego)', async () => {
    const r = await llamar();
    expect(JSON.stringify(r)).toContain('PO-2026-0412');
    expect(JSON.stringify(r)).toContain('Anadolu Rulman');
  });

  it('lleva la instrucción «no tengo ese dato» y que lo vea en Pedidos', async () => {
    const r = await llamar();
    expect(r.content).toContain('Solo metadatos');
    expect(r.content).toContain('«no tengo ese dato»');
    expect(r.content).toContain('pantalla Pedidos');
    expect(r.content).toMatch(/precio, el importe, la divisa, las condiciones y los adjuntos/);
  });

  it('dice que ninguna herramienta cambia un pedido', async () => {
    const r = await llamar();
    expect(r.content).toContain('Ninguna herramienta cambia un pedido');
  });

  it('no mueve la pantalla', async () => {
    await llamar();
    expect(navegadoA).toEqual([]);
  });
});

describe('listar_mis_pedidos · tools.json y prompt', () => {
  type Tool = {
    name: string;
    description: string;
    input_schema: { type: string; properties: Record<string, { type: string; enum?: string[] }>; required?: string[] };
  };
  const tools = JSON.parse(readFileSync(TOOLS_JSON, 'utf8')) as Tool[];
  const t = tools.find((x) => x.name === 'listar_mis_pedidos');

  it('tools.json la declara', () => {
    expect(t).toBeDefined();
  });

  it('el esquema acepta exactamente estado, contraparte, referencia y numero, y ninguno es obligatorio', () => {
    expect(Object.keys(t!.input_schema.properties).sort()).toEqual(['contraparte', 'estado', 'numero', 'referencia']);
    for (const p of Object.values(t!.input_schema.properties)) expect(p.type).toBe('string');
    expect(t!.input_schema.required ?? []).toEqual([]);
  });

  it('el enum de estado son los cuatro estados que la función entiende, y todos se aceptan', async () => {
    expect(t!.input_schema.properties.estado!.enum).toEqual(['En curso', 'Entregado', 'Cancelado', 'Devuelto']);
    for (const e of t!.input_schema.properties.estado!.enum!) {
      const r = await llamar({ estado: e });
      expect(r.isError, `«${e}» rechazado`).toBe(false);
    }
  });

  it('todas las herramientas de TOOL_NAMES con esquema están en tools.json y al revés', () => {
    expect(tools.map((x) => x.name)).toContain('listar_mis_pedidos');
    for (const x of tools) expect(TOOL_NAMES as readonly string[]).toContain(x.name);
  });

  it('la descripción dice que no devuelve precio ni importe y manda a «no tengo ese dato»', () => {
    expect(t!.description).toContain('SOLO METADATOS');
    expect(t!.description).toContain('NO devuelve precio, importe, divisa, condiciones ni adjuntos');
    expect(t!.description).toContain('no tengo ese dato');
  });

  it('el prompt menciona listar_mis_pedidos, «no tengo ese dato» y que no estima precios de pedidos', () => {
    expect(PROMPT).toContain('listar_mis_pedidos');
    const i = PROMPT.indexOf('listar_mis_pedidos tampoco mueve la pantalla');
    expect(i).toBeGreaterThan(-1);
    const parrafo = PROMPT.slice(i, PROMPT.indexOf('\n', i));
    expect(parrafo).toContain('«no tengo ese dato»');
    expect(parrafo).toContain('El precio, el importe, la divisa, las condiciones y los adjuntos');
    expect(parrafo).toContain('sin estimarlos ni deducirlos de una oferta');
    expect(parrafo).toContain('lo hace el usuario');
  });
});

describe('navegar a Pedidos', () => {
  it('SCREENS tiene Pedidos justo después de Hilos y nueve pantallas (con Socios)', () => {
    expect(SCREENS).toHaveLength(9);
    expect(SCREENS.indexOf('Pedidos')).toBe(SCREENS.indexOf('Hilos') + 1);
  });

  it('navegar acepta Pedidos y mueve la pantalla sin confirmación', async () => {
    const r = await runTool('navegar', { pantalla: 'Pedidos' }, contexto());
    expect(r.isError).toBe(false);
    expect(r.content).toBe('Abierta la pantalla Pedidos.');
    expect(navegadoA).toEqual(['Pedidos']);
  });

  it('el filtro de país sigue valiendo solo con Empresas', async () => {
    const r = await runTool('navegar', { pantalla: 'Pedidos', pais: 'PL' }, contexto());
    expect(r.isError).toBe(true);
    expect(navegadoA).toEqual([]);
  });

  it('tools.json lista Pedidos en el enum de navegar', () => {
    const navegar = (JSON.parse(readFileSync(TOOLS_JSON, 'utf8')) as {
      name: string;
      input_schema: { properties: { pantalla: { enum: string[] } } };
    }[]).find((x) => x.name === 'navegar')!;
    expect(navegar.input_schema.properties.pantalla.enum).toContain('Pedidos');
  });
});
