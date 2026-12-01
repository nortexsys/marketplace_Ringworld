/**
 * T-01 del modelo de amenazas (`openspec/v1/MODELO-AMENAZAS-1.5.md`; PO, 1-dic-2026, A-3).
 *
 * La Content-Security-Policy de `vercel.json` es lo que convierte un XSS en un incidente
 * acotado: sin ella, un script inyectado usa la privada no extraíble y saca las CEK y el
 * token a cualquier sitio. Estas pruebas fijan las partes de la política que lo impiden, y
 * que `index.html` no trae nada que la política vaya a bloquear en producción.
 * Que producción sirva la cabecera lo comprueba la CI tras desplegar (`ci.yml`).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = resolve(__dirname, '../..');
const vercel = JSON.parse(readFileSync(resolve(raiz, 'vercel.json'), 'utf-8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const indexHtml = readFileSync(resolve(raiz, 'index.html'), 'utf-8');

const SUPABASE_PROD = 'troxminloxkjwihwfevs.supabase.co';

function politica(): Map<string, string[]> {
  const global = vercel.headers.find((h) => h.source === '/(.*)');
  const csp = global?.headers.find((h) => h.key === 'Content-Security-Policy')?.value;
  if (!csp) throw new Error('vercel.json no declara Content-Security-Policy para /(.*)');
  const m = new Map<string, string[]>();
  for (const d of csp.split(';').map((s) => s.trim()).filter(Boolean)) {
    const [nombre, ...valores] = d.split(/\s+/);
    if (nombre) m.set(nombre, valores);
  }
  return m;
}

describe('Content-Security-Policy (T-01)', () => {
  const p = politica();

  it('scripts solo del propio origen: sin inline, sin eval, sin hosts externos', () => {
    const s = p.get('script-src') ?? [];
    expect(s).toContain("'self'");
    expect(s).not.toContain("'unsafe-inline'");
    expect(s).not.toContain("'unsafe-eval'");
    // 'wasm-unsafe-eval' es para Argon2 (hash-wasm, ADR-001): compila WebAssembly, no texto.
    expect(s.filter((v) => !["'self'", "'wasm-unsafe-eval'"].includes(v))).toEqual([]);
    expect(p.get('worker-src')).toEqual(["'self'"]);
    expect(p.get('default-src')).toEqual(["'self'"]);
  });

  it('conexiones solo al propio origen y a Supabase de producción', () => {
    expect([...(p.get('connect-src') ?? [])].sort()).toEqual(
      ["'self'", `https://${SUPABASE_PROD}`, `wss://${SUPABASE_PROD}`].sort(),
    );
  });

  it('cierra lo que no se usa: incrustar la página, plugins, base y formularios', () => {
    expect(p.get('frame-ancestors')).toEqual(["'none'"]);
    expect(p.get('object-src')).toEqual(["'none'"]);
    expect(p.get('base-uri')).toEqual(["'self'"]);
    expect(p.get('form-action')).toEqual(["'self'"]);
    expect(p.get('style-src')).not.toContain("'unsafe-inline'");
  });

  it('index.html no lleva scripts ni estilos en línea, que la política bloquearía', () => {
    const scripts = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    for (const [, attrs, cuerpo] of scripts) {
      expect(attrs).toMatch(/\bsrc=/);
      expect((cuerpo ?? '').trim()).toBe('');
    }
    expect(indexHtml).not.toMatch(/<style\b/);
    expect(indexHtml).not.toMatch(/\sstyle="/);
  });

  it('cada hoja de estilo externa de index.html está permitida por style-src', () => {
    const permitidos = p.get('style-src') ?? [];
    const hojas = [...indexHtml.matchAll(/<link\b[^>]*href="(https:\/\/[^"]+)"[^>]*rel="stylesheet"/g)]
      .concat([...indexHtml.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="(https:\/\/[^"]+)"/g)])
      .map((m) => new URL(m[1] ?? '').origin);
    expect(hojas.length).toBeGreaterThan(0);
    for (const origen of hojas) expect(permitidos).toContain(origen);
  });
});
