/**
 * Las piezas puras de las IA conectadas (4B.3): a qué dirección se puede volver, cómo se lee `/conectar-ia`, las fechas
 * como las escriben las maquetas y qué estado de CONECT-01 corresponde a cada error de la base. Y el orden de la
 * aprobación (0118): contraseña en un cliente aparte, rebind y aprobar con ese cliente.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => {
  const mainRpc = vi.fn();
  const reauthRpc = vi.fn();
  const signIn = vi.fn();
  const signOut = vi.fn();
  return { mainRpc, reauthRpc, signIn, signOut };
});
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ rpc: m.reauthRpc, auth: { signInWithPassword: m.signIn, signOut: m.signOut } })),
}));
vi.mock('./supabase', () => ({ supabase: { rpc: m.mainRpc } }));

import {
  agentStatus,
  approveConsent,
  consentProblem,
  consentRequestFrom,
  InvalidReturnError,
  isAllowedReturn,
  postponeToday,
  postponedToday,
  returnUrl,
  shortDate,
  todayOrTomorrow,
  type Agent,
} from './ai-agents';
import { WrongPasswordError } from './integrations';

afterEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe('la vuelta a la IA', () => {
  it('solo https o el bucle local de RFC 8252, sin credenciales en la dirección', () => {
    for (const ok of [
      'https://claude.ai/api/mcp/auth_callback',
      'https://claude.com/api/mcp/auth_callback',
      'http://localhost:33418/callback',
      'http://127.0.0.1:53280/callback',
    ]) {
      expect(isAllowedReturn(ok), ok).toBe(true);
    }
    for (const bad of [
      'http://claude.ai/api/mcp/auth_callback',
      'http://localhost.evil.example/callback',
      'http://[::1]:8080/callback',
      'javascript:alert(1)',
      'data:text/html,hola',
      'https://user:pass@claude.ai/cb',
      '/conectar-ia',
      '',
    ]) {
      expect(isAllowedReturn(bad), bad).toBe(false);
    }
  });

  it('la dirección se construye con URL: los valores van codificados y un null no se manda', () => {
    expect(returnUrl('https://claude.ai/api/mcp/auth_callback', { code: 'rwc_a&b=c', state: null })).toBe(
      'https://claude.ai/api/mcp/auth_callback?code=rwc_a%26b%3Dc',
    );
    expect(() => returnUrl('http://otra.example/cb', { code: 'x' })).toThrow(InvalidReturnError);
  });

  it('de la dirección de la web solo cuenta `request`; una redirect_uri en ella se ignora', () => {
    expect(consentRequestFrom({ pathname: '/conectar-ia', search: '?request=abc&redirect_uri=https%3A%2F%2Fx.example' })).toBe('abc');
    expect(consentRequestFrom({ pathname: '/conectar-ia/', search: '' })).toBe('');
    expect(consentRequestFrom({ pathname: '/', search: '?request=abc' })).toBeNull();
  });
});

describe('fechas como en las maquetas, en hora de Madrid', () => {
  it('«26 sep 2026» y no «26 sept 2026»; «hoy» y «mañana» por el día de Madrid', () => {
    expect(shortDate('2026-09-26T10:00:00Z')).toBe('26 sep 2026');
    expect(shortDate('2027-03-19T10:00:00Z')).toBe('19 mar 2027');
    // 23:30 UTC del 19 es ya el 20 en Madrid.
    expect(shortDate('2026-12-19T23:30:00Z')).toBe('20 dic 2026');
    const now = new Date('2026-12-19T12:00:00Z');
    expect(todayOrTomorrow('2026-12-19T17:40:00Z', now)).toBe('hoy');
    expect(todayOrTomorrow('2026-12-20T17:40:00Z', now)).toBe('mañana');
  });
});

describe('los errores de la base, en estados de CONECT-01', () => {
  it('cada mensaje fijo de 0116 lleva a su estado; lo demás se enseña tal cual', () => {
    expect(consentProblem(new WrongPasswordError())).toBe('wrong_password');
    expect(consentProblem(new InvalidReturnError())).toBe('bad_return');
    expect(consentProblem({ message: 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.' })).toBe('gone');
    expect(
      consentProblem({ message: 'Este enlace de conexión lo abrió otra persona u otra sesión: vuelve a iniciar la conexión desde tu IA.' }),
    ).toBe('other_session');
    expect(consentProblem({ message: 'Como mucho diez IA conectadas por persona: desconecta alguna antes.' })).toBe('limit');
    expect(consentProblem({ message: 'Esta aprobación no viene de la pantalla de tu sesión: vuelve a iniciar la conexión desde tu IA.' })).toBeNull();
  });
});

describe('aprobar (0118): rebind y aprobación con la sesión recién autenticada', () => {
  const REQ = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
  const args = { p_request: REQ, p_state: 'estado-de-pantalla' };
  beforeEach(() => {
    m.signIn.mockResolvedValue({ error: null });
    m.signOut.mockResolvedValue({ error: null });
    m.mainRpc.mockResolvedValue({ data: null, error: { message: 'la sesión de la pantalla no aprueba', code: '42501' } });
    m.reauthRpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === 'oauth_consent_rebind'
          ? { data: { ok: true }, error: null }
          : { data: { redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code: 'rwc_c', state: 'e' }, error: null },
      ),
    );
  });

  it('entra con la contraseña, liga y aprueba con ese cliente, en ese orden, y cierra la sesión de paso', async () => {
    const url = await approveConsent('ana@alpha.test', 'clave', REQ, 'estado-de-pantalla');
    expect(url).toBe('https://claude.ai/api/mcp/auth_callback?code=rwc_c&state=e');
    expect(m.signIn).toHaveBeenCalledWith({ email: 'ana@alpha.test', password: 'clave' });
    expect(m.reauthRpc.mock.calls).toEqual([
      ['oauth_consent_rebind', args],
      ['oauth_consent_approve', args],
    ]);
    expect(m.mainRpc).not.toHaveBeenCalled();
    expect(m.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('si el rebind falla, no se aprueba y el error de la base sale tal cual', async () => {
    const rejected = { message: 'Esta aprobación no viene de la pantalla de tu sesión: vuelve a iniciar la conexión desde tu IA.', code: '42501' };
    m.reauthRpc.mockResolvedValueOnce({ data: null, error: rejected });
    await expect(approveConsent('ana@alpha.test', 'clave', REQ, 'estado-de-pantalla')).rejects.toBe(rejected);
    expect(m.reauthRpc.mock.calls.map((c) => c[0])).toEqual(['oauth_consent_rebind']);
    expect(m.mainRpc).not.toHaveBeenCalled();
    expect(m.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('con la contraseña mal: WrongPasswordError y ninguna llamada a la base', async () => {
    m.signIn.mockResolvedValue({ error: { status: 400, message: 'Invalid login credentials' } });
    await expect(approveConsent('ana@alpha.test', 'otra', REQ, 'estado-de-pantalla')).rejects.toBeInstanceOf(WrongPasswordError);
    expect(m.reauthRpc).not.toHaveBeenCalled();
    expect(m.mainRpc).not.toHaveBeenCalled();
  });
});

describe('estado de una IA en la tarjeta', () => {
  const base: Agent = {
    id: 'a', name: 'Claude', state: 'ACTIVO', person: { id: 'm', name: 'Ana' }, mine: false,
    approvedAt: '2026-12-01T00:00:00Z', expiresAt: '2027-03-01T00:00:00Z', revokedAt: null,
  };
  const now = new Date('2026-12-19T12:00:00Z');
  it('activa, a punto de caducar, caducada, desconectada y lápida', () => {
    expect(agentStatus(base, now)).toBe('active');
    expect(agentStatus({ ...base, expiresAt: '2026-12-25T12:00:00Z' }, now)).toBe('expiring');
    expect(agentStatus({ ...base, expiresAt: '2026-12-18T12:00:00Z' }, now)).toBe('expired');
    expect(agentStatus({ ...base, state: 'REVOCADO' }, now)).toBe('revoked');
    expect(agentStatus({ ...base, state: 'REVOCADO', person: null }, now)).toBe('person_deleted');
  });
});

describe('«Más tarde»', () => {
  it('vale para ese día de Madrid y se olvida al siguiente', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    postponeToday(['a1'], now);
    expect(postponedToday('a1', now)).toBe(true);
    expect(postponedToday('a2', now)).toBe(false);
    expect(postponedToday('a1', new Date('2026-12-20T09:00:00Z'))).toBe(false);
    postponeToday(['a2'], new Date('2026-12-20T09:00:00Z'));
    expect(JSON.parse(window.localStorage.getItem('bw-caducidad-mas-tarde')!)).toEqual({ a2: '2026-12-20' });
  });
});
