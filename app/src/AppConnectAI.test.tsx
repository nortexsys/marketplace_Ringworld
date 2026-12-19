/**
 * Cableado de `/conectar-ia?request=<id>` (CONECT-01) y del aviso de caducidad (AVISO-CAD) en el cascarón (4B.3,
 * `add-remote-mcp` 5.2). Sin sesión, el inicio de sesión de siempre y nada de la petición; al entrar, el consentimiento
 * con la petición de la dirección (solo `request`: una `redirect_uri` en la dirección no cuenta); al salir, la dirección
 * se limpia. El aviso va por encima del contenido.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MemberProfile } from './lib/session';
import type { ConsentScreen, ExpiringItem } from './lib/ai-agents';

const REQUEST = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

const ADMIN: MemberProfile = {
  id: 'a-1', email: 'admin@sur.es', fullName: 'Juan Martínez', role: 'ADMIN', state: 'ACTIVE',
  orgId: 'org-1', orgName: 'Rodamientos del Sur SL', orgCountry: 'ES',
};

let session: { status: string; profile?: MemberProfile };
const openConsent = vi.fn<(id: string) => Promise<ConsentScreen>>();
const fetchExpiring = vi.fn<() => Promise<ExpiringItem[]>>();

vi.mock('./lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/session')>()),
  useSession: () => ({ state: session, error: null, signIn: vi.fn(), signOut: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('./lib/keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/keys')>()),
  ensureKeyring: async () => ({ publicKey: new Uint8Array(32) }),
  keyringHasBackup: () => false,
}));
vi.mock('./lib/ai-agents', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/ai-agents')>()),
  openConsent: (id: string) => openConsent(id),
  fetchExpiring: () => fetchExpiring(),
  fetchAgents: async () => [],
}));
vi.mock('./screens/panel/Panel', () => ({ Panel: () => <div>panel</div> }));

const { App } = await import('./App');

vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  window.history.replaceState(null, '', `/conectar-ia?request=${REQUEST}&redirect_uri=https%3A%2F%2Fotra.example%2Fcb`);
  openConsent.mockResolvedValue({
    requestId: REQUEST,
    state: 'estado-de-pantalla',
    clientName: 'Claude',
    redirectUri: 'https://claude.ai/api/mcp/auth_callback',
    organization: { id: 'org-1', name: 'Rodamientos del Sur SL' },
    actions: ['inquiry.create', 'read', 'search'],
    expiresAt: '2027-03-19T10:00:00Z',
  });
  fetchExpiring.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('App · /conectar-ia', () => {
  it('sin sesión pasa por el inicio de sesión sin enseñar nada de la petición, y al entrar vuelve al consentimiento', async () => {
    session = { status: 'anonymous' };
    const { rerender } = render(<App />);
    expect(await screen.findByRole('button', { name: /Iniciar sesión|Entrar/ })).toBeTruthy();
    expect(screen.queryByText(/Conectar una IA/)).toBeNull();
    expect(screen.queryByText('Claude')).toBeNull();
    expect(openConsent).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/conectar-ia');

    session = { status: 'authenticated', profile: ADMIN };
    rerender(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Conectar una IA a Bearingworld.io' })).toBeTruthy();
    // Solo `request` sale de la dirección; la vuelta la dice la base.
    expect(openConsent).toHaveBeenCalledWith(REQUEST);
    expect(screen.getByText('claude.ai')).toBeTruthy();
    expect(screen.queryByText(/otra\.example/)).toBeNull();
  });

  it('al salir del consentimiento por la navegación se limpia la dirección', async () => {
    session = { status: 'authenticated', profile: ADMIN };
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Conectar una IA a Bearingworld.io' });
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    await user.click(nav.querySelector('button')!);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Conectar una IA a Bearingworld.io' })).toBeNull());
    expect(window.location.pathname + window.location.search).toBe('/');
  });

  it('el aviso de caducidad va por encima del contenido de la pantalla', async () => {
    session = { status: 'authenticated', profile: ADMIN };
    fetchExpiring.mockResolvedValue([
      { id: 'a1', kind: 'AGENTE', name: 'Claude', person: 'Ana Ruiz', expiresAt: '2099-01-01T10:00:00Z', daysLeft: 6, urgent: false },
    ]);
    render(<App />);
    const notice = await screen.findByTestId('aviso-caducidad');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Conectar una IA a Bearingworld.io' });
    const main = notice.closest('main');
    expect(main).not.toBeNull();
    expect(main!.contains(heading)).toBe(true);
    expect(notice.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
