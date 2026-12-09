import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

/**
 * El foro solo existe en el MERCADO (PO 9-dic-2026, «los foros se apagan para todos menos para MERCADO»; `0097`).
 * La base lo impide (`supabase/tests/24_foro_solo_mercado.sql`); aquí, que el cliente no lo ofrece: el perfil trae
 * `market_access` en la misma consulta, y sin él «Foros» no sale en ninguna de las dos navegaciones.
 * Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
 */

let selects: string[] = [];
let fila: Record<string, unknown> | null = null;

vi.mock('./supabase', () => ({
  supabase: {
    from: () => {
      const api: Record<string, unknown> = {
        select: (cols: string) => {
          selects.push(cols);
          return api;
        },
        eq: () => api,
        maybeSingle: () => Promise.resolve({ data: fila, error: null }),
      };
      return api;
    },
    auth: { signOut: vi.fn(), getSession: vi.fn(), onAuthStateChange: vi.fn() },
  },
}));

const { loadProfile, hasForum } = await import('./session');
const { AppShell, showsNavItem, NAV_ITEMS } = await import('../shell/AppShell');

function miembro(marketAccess: boolean | undefined) {
  return {
    id: 'm1',
    email: 'ana@otra.test',
    full_name: 'Ana',
    role: 'ADMIN',
    state: 'ACTIVE',
    org_id: 'o1',
    organizations: {
      name: 'Otra SL',
      country: 'ES',
      status: 'APPROVED',
      ...(marketAccess === undefined ? {} : { market_access: marketAccess }),
    },
  };
}

beforeEach(() => {
  selects = [];
  fila = null;
});

describe('el foro solo para el mercado', () => {
  it('el perfil pide market_access en la misma consulta y lo trae a false cuando no hay mercado', async () => {
    fila = miembro(false);
    const estado = await loadProfile('m1', 'ana@otra.test');
    if (estado.status !== 'authenticated') throw new Error('no autenticado');
    expect(estado.profile.marketAccess).toBe(false);
    expect(hasForum(estado.profile)).toBe(false);
    expect(selects.join(' ')).toMatch(/organizations!members_org_id_fkey\([^)]*\bmarket_access\b/);
  });

  it('con mercado, o sin el dato, hay foro', async () => {
    fila = miembro(true);
    const con = await loadProfile('m1', 'ana@otra.test');
    if (con.status !== 'authenticated') throw new Error('no autenticado');
    expect(hasForum(con.profile)).toBe(true);
    fila = miembro(undefined);
    const sin = await loadProfile('m1', 'ana@otra.test');
    if (sin.status !== 'authenticated') throw new Error('no autenticado');
    expect(hasForum(sin.profile)).toBe(true);
  });

  it('solo «Foros» depende del permiso de mercado', () => {
    for (const { label } of NAV_ITEMS) {
      expect(showsNavItem(label, { marketAccess: false })).toBe(label !== 'Foros');
      expect(showsNavItem(label, {})).toBe(true);
    }
  });

  it('sin mercado, ninguna de las dos navegaciones ofrece «Foros»; con mercado, las dos', () => {
    const perfil = {
      id: 'm1',
      email: 'ana@otra.test',
      fullName: 'Ana',
      role: 'ADMIN' as const,
      state: 'ACTIVE',
      orgId: 'o1',
      orgName: 'Otra SL',
      orgCountry: 'ES',
    };
    const { unmount } = render(
      <AppShell profile={{ ...perfil, marketAccess: false }} onSignOut={() => {}} activeNav={0} onNavigate={() => {}}>
        <div />
      </AppShell>,
    );
    for (const nombre of ['Navegación principal', 'Navegación lateral']) {
      const nav = screen.getByRole('navigation', { name: nombre });
      expect(within(nav).queryByRole('button', { name: /Foros/ })).toBeNull();
      expect(within(nav).getByRole('button', { name: /Empresas/ })).toBeTruthy();
    }
    unmount();
    render(
      <AppShell profile={perfil} onSignOut={() => {}} activeNav={0} onNavigate={() => {}}>
        <div />
      </AppShell>,
    );
    for (const nombre of ['Navegación principal', 'Navegación lateral']) {
      const nav = screen.getByRole('navigation', { name: nombre });
      expect(within(nav).getByRole('button', { name: /Foros/ })).toBeTruthy();
    }
  });
});
