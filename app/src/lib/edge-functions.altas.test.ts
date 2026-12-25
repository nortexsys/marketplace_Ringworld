import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sourceHash, sourceOf } from '../../../supabase/functions/access-request/origen';

/**
 * Las funciones de borde del alta (`access-request`, `register-additional-member`). Lo que es Deno se comprueba
 * leyendo su fuente, como en `vera-proxy.test.ts`; `origen.ts` es puro y se ejecuta.
 */

const fuente = (f: string) => readFileSync(resolve(process.cwd(), `../supabase/functions/${f}/index.ts`), 'utf8');
const cab = (h: Record<string, string>) => new Headers(h);

describe('register-additional-member', () => {
  it('compara el email entero, sin comodines', () => {
    const f = fuente('register-additional-member');
    expect(f).toContain(".eq('email', email)");
    expect(f).not.toMatch(/\.i?like\(/);
  });
});

describe('register-additional-member · límites', () => {
  it('pregunta a la base si puede antes de mirar si el email tiene cuenta', () => {
    const f = fuente('register-additional-member');
    const permiso = f.indexOf("rpc('member_registration_check'");
    expect(permiso).toBeGreaterThan(0);
    expect(permiso).toBeLessThan(f.indexOf(".eq('email', email)"));
  });
});

describe('access-request', () => {
  it('cuenta e inserta en una sola llamada a la base', () => {
    const f = fuente('access-request');
    expect(f).toContain("rpc('submit_access_request'");
    expect(f).not.toMatch(/\.insert\(/);
  });

  it('el origen sale de la cabecera de la red y no de la que manda el cliente', () => {
    expect(sourceOf(cab({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }))).toBe('203.0.113.7');
    expect(sourceOf(cab({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1');
    expect(sourceOf(cab({}))).toBeNull();
    expect(sourceOf(cab({ 'cf-connecting-ip': 'cualquiera' }))).toBeNull();
  });

  it('una red IPv6 (/64) es un solo origen, se escriba como se escriba', () => {
    const red = '2001:db8:1:2::/64';
    for (const ip of ['2001:db8:1:2::1', '2001:DB8:1:2:ffff:1:2:3', '2001:0db8:0001:0002:0:0:0:9']) {
      expect(sourceOf(cab({ 'cf-connecting-ip': ip }))).toBe(red);
    }
    expect(sourceOf(cab({ 'cf-connecting-ip': '2001:db8:1:3::1' }))).not.toBe(red);
    expect(sourceOf(cab({ 'cf-connecting-ip': '::ffff:203.0.113.7' }))).toBe('203.0.113.7');
    for (const mala of ['1::2::3', '1:2:3', '12345::', ':::']) expect(sourceOf(cab({ 'cf-connecting-ip': mala }))).toBeNull();
  });

  it('la huella depende del secreto y no contiene la dirección', async () => {
    const a = await sourceHash('203.0.113.7', 's1');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await sourceHash('203.0.113.7', 's1')).toBe(a);
    expect(await sourceHash('203.0.113.7', 's2')).not.toBe(a);
  });
});
