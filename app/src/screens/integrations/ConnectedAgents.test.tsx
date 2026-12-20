/**
 * INTEG-IA · la tarjeta «IA conectadas» de «Integraciones» (4B.3, `add-remote-mcp` 5.2). Lo que decide la pantalla:
 * dónde va la tarjeta, qué ve un administrador frente a un editor, cómo pinta las caducadas y las lápidas, que
 * desconectar no pide contraseña y renovar sí, y que los dos diálogos atrapan el foco, se cierran con Esc y lo
 * devuelven. Quién ve qué lo decide `integration_agents()` (supabase/tests/38 y 39).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MemberProfile } from '../../lib/session';

const mainRpc = vi.fn();
const reauthRpc = vi.fn();
const signIn = vi.fn();
const signOut = vi.fn();
const createClientMock = vi.fn(() => ({ rpc: reauthRpc, auth: { signInWithPassword: signIn, signOut } }));

function table(rows: unknown[]) {
  const q = { select: () => q, eq: () => q, neq: () => q, order: () => Promise.resolve({ data: rows, error: null }) };
  return q;
}

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mainRpc, from: () => table([]) } }));

const { Integrations } = await import('./Integrations');
const { shortDate } = await import('../../lib/ai-agents');

const DAY = 86_400_000;
/** Una fecha a `n` días: `days_left` = n, sin bordes. */
const inDays = (n: number) => new Date(Date.now() + (n - 0.5) * DAY).toISOString();

const admin: MemberProfile = {
  id: 'm1',
  email: 'juan@alpha.test',
  fullName: 'Juan Martínez',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'o1',
  orgName: 'Alpha',
  orgCountry: 'ES',
} as MemberProfile;
const editor = { ...admin, role: 'EDITOR' } as MemberProfile;

const anaActive = {
  id: 'a1', name: 'Claude', state: 'ACTIVO', person: { id: 'm2', name: 'Ana Ruiz' }, mine: false,
  approved_at: '2026-12-02T10:00:00Z', expires_at: inDays(73), revoked_at: null,
};
const mineExpiring = {
  id: 'a2', name: 'Claude', state: 'ACTIVO', person: { id: 'm1', name: 'Juan Martínez' }, mine: true,
  approved_at: '2026-09-26T10:00:00Z', expires_at: inDays(6), revoked_at: null,
};
// Lápida (0117): `integration_agents` construye `person` con el id nulo.
const tombstone = {
  id: 'a3', name: 'Claude', state: 'REVOCADO', person: { id: null, name: null }, mine: null,
  approved_at: '2026-11-03T10:00:00Z', expires_at: '2027-02-01T10:00:00Z', revoked_at: '2026-12-14T10:00:00Z',
};
const expired = {
  id: 'a4', name: 'Asistente de compras', state: 'ACTIVO', person: { id: 'm3', name: 'Luis Peña' }, mine: false,
  approved_at: '2026-07-10T10:00:00Z', expires_at: '2026-10-08T10:00:00Z', revoked_at: null,
};

let agents: unknown[];
const overview = {
  credentials: [],
  webhooks: [],
  activity: [
    { id: 9, occurred_at: '2026-12-02T10:00:00Z', action: 'agent.approved', status: 200, code: 'ok', credential: 'Claude', member: 'Ana Ruiz' },
    { id: 8, occurred_at: '2026-12-02T09:59:50Z', action: 'agent.consent_rebound', status: 200, code: 'ok', credential: null, member: 'Ana Ruiz' },
  ],
};
const notices = [
  { occurred_at: '2026-12-02T10:00:00Z', action: 'agent.approved', credential: 'Claude', member: 'Ana Ruiz' },
  { occurred_at: '2026-11-28T10:00:00Z', action: 'agent.renewed', credential: 'Claude', member: 'Juan Martínez' },
];

beforeEach(() => {
  agents = [anaActive, mineExpiring, tombstone, expired];
  mainRpc.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'integration_agents'
        ? { data: agents, error: null }
        : fn === 'integration_overview'
          ? { data: overview, error: null }
          : fn === 'integration_notices'
            ? { data: notices, error: null }
            : { data: null, error: null },
    ),
  );
  reauthRpc.mockResolvedValue({ data: inDays(90), error: null });
  signIn.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rows = () => screen.getAllByTestId('agent-row');

describe('INTEG-IA · lo que ve cada uno', () => {
  it('el administrador ve todas, también la caducada y la de una persona eliminada, entre «Credenciales» y «Avisos a tu sistema»', async () => {
    render(<Integrations profile={admin} />);
    await waitFor(() => expect(rows()).toHaveLength(4));

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Credenciales de la API',
      'IA conectadas',
      'Avisos a tu sistema',
      'Registro de actividad',
      'Autorizado en los últimos 30 días',
    ]);
    expect(
      screen.getByText(
        'Conecta el sistema de tu empresa y las IA con Bearingworld.io. Cada acceso hace solo lo que le permitas aquí, y nunca ve precios ni mensajes: van cifrados de extremo a extremo.',
      ),
    ).toBeTruthy();

    const [ana, mine, gone, old] = rows() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(within(ana).getByText('Actúa por Ana Ruiz · conectada el 2 dic 2026')).toBeTruthy();
    expect(within(ana).getByText(`Vale hasta el ${shortDate(anaActive.expires_at)} · quedan 73 días`)).toBeTruthy();
    expect(within(ana).getByText('Activa')).toBeTruthy();
    expect(within(ana).getByRole('button', { name: 'Renovar 90 días' })).toBeTruthy();
    expect(within(ana).getByRole('button', { name: 'Desconectar' })).toBeTruthy();

    expect(within(mine).getByText('Actúa por ti · conectada el 26 sep 2026')).toBeTruthy();
    expect(within(mine).getByText(`Vale hasta el ${shortDate(mineExpiring.expires_at)} · quedan 6 días`)).toBeTruthy();
    expect(within(mine).getByText('Caduca en 6 días')).toBeTruthy();

    expect(within(gone).getByText('Actuaba por una persona que ya no está en Bearingworld.io')).toBeTruthy();
    expect(within(gone).getByText('Conectada el 3 nov 2026 · desconectada el 14 dic 2026')).toBeTruthy();
    expect(within(gone).getByText('Persona eliminada')).toBeTruthy();
    expect(within(gone).queryByRole('button')).toBeNull();

    expect(within(old).getByText('Asistente de compras')).toBeTruthy();
    expect(within(old).getByText('Actuaba por Luis Peña · conectada el 10 jul 2026')).toBeTruthy();
    expect(within(old).getByText('Caducó el 8 oct 2026')).toBeTruthy();
    expect(within(old).getByText('Caducada')).toBeTruthy();
    expect(within(old).queryByRole('button')).toBeNull();

    // El nombre lo escribe la propia IA: siempre con su etiqueta.
    expect(screen.getAllByText('Nombre de la IA · sin verificar')).toHaveLength(4);
  });

  it('la dirección del conector, con «Copiar», y los textos de la maqueta', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<Integrations profile={admin} />);
    expect(await screen.findByText('https://api.ringworld.es/mcp')).toBeTruthy();
    expect(
      screen.getByText(
        'Asistentes de IA (Claude y otros) que actúan por una persona de tu empresa. Solo buscan, leen el estado de lo que esa persona ve y envían consultas sin comentario. Nunca aceptan, compran ni ven precios.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Para conectar una IA, añade esta dirección como conector (por ejemplo, en Claude: Ajustes › Conectores › Añadir conector personalizado). La IA te traerá aquí para que lo apruebes.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://api.ringworld.es/mcp'));
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeTruthy();
  });

  it('un editor ve «Mis IA conectadas», solo las suyas, y ninguna gestión de credenciales', async () => {
    agents = [mineExpiring];
    render(<Integrations profile={editor} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Mis IA conectadas' })).toBeTruthy();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'IA conectadas' })).toBeNull();
    expect(screen.queryByText('Credenciales de la API')).toBeNull();
    expect(screen.queryByText('Avisos a tu sistema')).toBeNull();
    expect(
      screen.getByText('Aquí ves qué sistemas se han autorizado a actuar en nombre de tu empresa. Los gestiona un administrador.'),
    ).toBeTruthy();
    expect(within(rows()[0]!).getByText('Actúa por ti · conectada el 26 sep 2026')).toBeTruthy();
    expect(within(rows()[0]!).getByRole('button', { name: 'Renovar 90 días' })).toBeTruthy();
    // No se filtra en el cliente: lo que devuelve la base es lo que se pinta.
    expect(mainRpc).toHaveBeenCalledWith('integration_agents', undefined);
  });

  it('sin IA conectadas', async () => {
    agents = [];
    render(<Integrations profile={admin} />);
    expect(
      await screen.findByText(
        'Ninguna IA actúa por nadie de tu empresa. Con la dirección de arriba, cualquier persona puede conectar la suya.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('https://api.ringworld.es/mcp')).toBeTruthy();
  });

  it('«Autorizado en los últimos 30 días» y el registro cuentan quién conectó o renovó una IA', async () => {
    render(<Integrations profile={admin} />);
    expect(await screen.findByText('Ana Ruiz conectó la IA «Claude»')).toBeTruthy();
    expect(screen.getByText('Juan Martínez renovó la IA «Claude»')).toBeTruthy();
    expect(screen.getByText('Conectó la IA «Claude»')).toBeTruthy();
    // 0118: el paso de la petición a la sesión recién autenticada tiene su texto; aún no hay IA que nombrar.
    expect(screen.getByText('Confirmó con su contraseña la conexión de una IA')).toBeTruthy();
  });
});

describe('INTEG-IA · diálogos', () => {
  it('desconectar: sin contraseña, foco atrapado, Esc cierra y el foco vuelve al botón', async () => {
    const user = userEvent.setup();
    render(<Integrations profile={admin} />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    const opener = within(rows()[0]!).getByRole('button', { name: 'Desconectar' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: '¿Desconectar «Claude»?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(
      within(dialog).getByText(
        'La IA que actúa por Ana Ruiz deja de funcionar ahora mismo y no se puede reactivar: habría que conectarla otra vez desde la IA.',
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByText('Lo que envió se queda donde está (las consultas siguen en sus hilos, firmadas como de esa IA).'),
    ).toBeTruthy();
    expect(within(dialog).queryByLabelText(/contraseña/)).toBeNull();
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(mainRpc.mock.calls.some((c) => c[0] === 'integration_revoke_agent')).toBe(false);

    await user.click(opener);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desconectar' }));
    await waitFor(() => expect(mainRpc).toHaveBeenCalledWith('integration_revoke_agent', { p_principal: 'a1' }));
    expect(signIn).not.toHaveBeenCalled();
    // Al cambiar, se vuelve a leer la lista (y el aviso del cascarón, por el mismo evento).
    await waitFor(() => expect(mainRpc.mock.calls.filter((c) => c[0] === 'integration_agents').length).toBeGreaterThan(1));
  }, 30_000);

  it('renovar 90 días: pide la contraseña en un cliente aparte, foco en ella, Esc cierra y el foco vuelve', async () => {
    const user = userEvent.setup();
    render(<Integrations profile={admin} />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    const opener = within(rows()[1]!).getByRole('button', { name: 'Renovar 90 días' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Renovar «Claude» otros 90 días' });
    const until = shortDate(new Date(Date.now() + 90 * DAY));
    expect(
      within(dialog).getByText(
        `Seguirá actuando por Juan Martínez con los mismos permisos, hasta el ${until}. No hace falta volver a conectarla desde la IA.`,
      ),
    ).toBeTruthy();
    const field = within(dialog).getByLabelText(/^Tu contraseña/) as HTMLInputElement;
    expect(field.type).toBe('password');
    expect(field.autocomplete).toBe('current-password');
    expect(field.placeholder).toBe('La de tu cuenta de Bearingworld.io');
    expect(within(dialog).getByText('Ampliar un acceso pide tu contraseña. Vale durante 10 minutos.')).toBeTruthy();
    expect(document.activeElement).toBe(field);
    for (let i = 0; i < 6; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);

    await user.click(opener);
    fireEvent.change(screen.getByLabelText(/^Tu contraseña/), { target: { value: 'una-contraseña-de-prueba' } });
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renovar' }));
    await waitFor(() => expect(reauthRpc).toHaveBeenCalledWith('integration_reapprove_agent', { p_principal: 'a2' }));
    expect(signIn).toHaveBeenCalledWith({ email: 'juan@alpha.test', password: 'una-contraseña-de-prueba' });
    expect(mainRpc.mock.calls.some((c) => c[0] === 'integration_reapprove_agent')).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }, 30_000);

  it('renovar con la contraseña mal no renueva nada', async () => {
    signIn.mockResolvedValue({ error: { status: 400, message: 'Invalid login credentials' } });
    render(<Integrations profile={admin} />);
    await waitFor(() => expect(rows()).toHaveLength(4));
    fireEvent.click(within(rows()[1]!).getByRole('button', { name: 'Renovar 90 días' }));
    fireEvent.change(screen.getByLabelText(/^Tu contraseña/), { target: { value: 'otra' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renovar' }));
    expect(await screen.findByText('La contraseña no es correcta.')).toBeTruthy();
    expect(reauthRpc).not.toHaveBeenCalled();
  });
});
