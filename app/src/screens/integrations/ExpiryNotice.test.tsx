/**
 * AVISO-CAD · el aviso de caducidad del cascarón (4B.3, `add-remote-mcp` 5.2, escenarios `agent-expiry-notice`). Lo que
 * decide la pantalla: a 7 días es un `status` ámbar con «Renovar» y «Más tarde»; a un día o menos, un `alert` rojo sin
 * «Más tarde» que dice «mañana» u «hoy» con la hora; la credencial de ERP abre el mismo «Renovar secreto» de
 * «Integraciones»; con varios, una lista por fecha. A quién se le enseña lo decide la base (supabase/tests/38).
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

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mainRpc } }));

const { ExpiryNotice } = await import('./ExpiryNotice');
const { sha256Hex } = await import('../../lib/integrations');

// 13:00 en Madrid del 19-dic-2026.
const NOW = new Date('2026-12-19T12:00:00Z');
const NEXT_DAY = new Date('2026-12-20T09:00:00Z');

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

const agentIn6 = { id: 'a1', kind: 'AGENTE', name: 'Claude', person: 'Ana Ruiz', expires_at: '2026-12-25T10:00:00Z', days_left: 6, urgent: false };
const agentTomorrow = { id: 'a1', kind: 'AGENTE', name: 'Claude', person: 'Ana Ruiz', expires_at: '2026-12-20T17:40:00Z', days_left: 2, urgent: true };
const agentToday = { ...agentTomorrow, expires_at: '2026-12-19T17:40:00Z', days_left: 1 };
const erpIn5 = { id: 'p1', kind: 'CREDENCIAL', name: 'ERP del almacén', person: null, expires_at: '2026-12-24T10:00:00Z', days_left: 5, urgent: false };
const mineIn6 = { id: 'a2', kind: 'AGENTE', name: 'Claude', person: 'Juan Martínez', expires_at: '2026-12-25T11:00:00Z', days_left: 6, urgent: false };

let expiring: unknown[];
let agents: unknown[];

beforeEach(() => {
  expiring = [];
  agents = [];
  mainRpc.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'integration_expiring_principals'
        ? { data: expiring, error: null }
        : fn === 'integration_agents'
          ? { data: agents, error: null }
          : { data: null, error: null },
    ),
  );
  reauthRpc.mockResolvedValue({ data: null, error: null });
  signIn.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe('AVISO-CAD · a 7 días', () => {
  it('a 7 días o menos: role="status", el nombre, los días, la fecha, «Renovar» y «Más tarde»', async () => {
    expiring = [agentIn6];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const notice = await screen.findByRole('status');
    expect(within(notice).getByText('La conexión de la IA «Claude» caduca en 6 días')).toBeTruthy();
    expect(notice.textContent).toContain('(el 25 dic 2026).');
    expect(within(notice).getByText('Actúa por Ana Ruiz. Si caduca, la IA deja de funcionar hasta que la conectes de nuevo.')).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Renovar' })).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Más tarde' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mainRpc).toHaveBeenCalledWith('integration_expiring_principals', undefined);
  });

  it('«Más tarde» lo oculta hasta el día siguiente, y se guarda por principal y por día sin nada más', async () => {
    expiring = [agentIn6];
    const { unmount } = render(<ExpiryNotice profile={admin} now={NOW} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Más tarde' }));
    expect(screen.queryByTestId('aviso-caducidad')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('bw-caducidad-mas-tarde') ?? '{}')).toEqual({ a1: '2026-12-19' });
    unmount();

    render(<ExpiryNotice profile={admin} now={NOW} />);
    await waitFor(() => expect(mainRpc.mock.calls.filter((c) => c[0] === 'integration_expiring_principals').length).toBe(2));
    expect(screen.queryByTestId('aviso-caducidad')).toBeNull();
    cleanup();

    render(<ExpiryNotice profile={admin} now={NEXT_DAY} />);
    expect(await screen.findByTestId('aviso-caducidad')).toBeTruthy();
  });

  it('a quien no es administrador le llega su propia IA (lo decide la base) y se le dice «ti»', async () => {
    expiring = [mineIn6];
    render(<ExpiryNotice profile={editor} now={NOW} />);
    expect(
      await screen.findByText('Actúa por ti. Si caduca, la IA deja de funcionar hasta que la conectes de nuevo.'),
    ).toBeTruthy();
    expect(mainRpc.mock.calls.some((c) => c[0] === 'integration_agents')).toBe(false);
  });

  it('sin nada que caduque, o si la base falla, no hay aviso', async () => {
    render(<ExpiryNotice profile={admin} now={NOW} />);
    await waitFor(() => expect(mainRpc).toHaveBeenCalled());
    expect(screen.queryByTestId('aviso-caducidad')).toBeNull();
    cleanup();
    mainRpc.mockResolvedValue({ data: null, error: { message: 'caída' } });
    render(<ExpiryNotice profile={admin} now={NOW} />);
    await waitFor(() => expect(mainRpc.mock.calls.length).toBeGreaterThan(1));
    expect(screen.queryByTestId('aviso-caducidad')).toBeNull();
  });
});

describe('AVISO-CAD · a 1 día o menos', () => {
  it('urgente: role="alert", rojo, «mañana a las 18:40», sin «Más tarde»', async () => {
    expiring = [agentTomorrow];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const notice = await screen.findByRole('alert');
    expect(within(notice).getByText('La IA «Claude» caduca mañana a las 18:40.')).toBeTruthy();
    expect(within(notice).getByText('Actúa por Ana Ruiz. A esa hora deja de funcionar.')).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Renovar' })).toBeTruthy();
    expect(within(notice).queryByRole('button', { name: 'Más tarde' })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('el mismo día dice «hoy a las 18:40»', async () => {
    expiring = [agentToday];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    expect(await screen.findByText('La IA «Claude» caduca hoy a las 18:40.')).toBeTruthy();
  });

  it('lo urgente no se oculta aunque se hubiera aplazado ese día', async () => {
    window.localStorage.setItem('bw-caducidad-mas-tarde', JSON.stringify({ a1: '2026-12-19' }));
    expiring = [agentTomorrow];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('AVISO-CAD · credencial de ERP', () => {
  it('«Renovar secreto» abre el diálogo de «Integraciones»: secreto nuevo, solo su SHA-256 a la base, y se enseña una vez', async () => {
    expiring = [erpIn5];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const notice = await screen.findByRole('status');
    expect(within(notice).getByText('La credencial «ERP del almacén» caduca en 5 días')).toBeTruthy();
    expect(notice.textContent).toContain('(el 24 dic 2026).');
    expect(
      within(notice).getByText(
        'Al renovarla se crea un secreto nuevo y el anterior deja de valer: el sistema de tu ERP tendrá que usar el nuevo.',
      ),
    ).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Más tarde' })).toBeTruthy();
    fireEvent.click(within(notice).getByRole('button', { name: 'Renovar secreto' }));
    const dialog = screen.getByRole('dialog', { name: 'Renovar el secreto de «ERP del almacén»' });
    fireEvent.change(within(dialog).getByLabelText('Tu contraseña'), { target: { value: 'una-contraseña-de-prueba' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Renovar' }));
    const secret = ((await screen.findByLabelText('Secreto')) as HTMLInputElement).value;
    expect(secret).toMatch(/^rw_cred_/);
    const [fn, args] = reauthRpc.mock.calls[0]!;
    expect(fn).toBe('integration_rotate_credential');
    expect(args).toEqual({ p_principal: 'p1', p_secret_hash: await sha256Hex(secret) });
    expect(JSON.stringify(mainRpc.mock.calls)).not.toContain(secret);
  });
});

describe('AVISO-CAD · varios a la vez', () => {
  it('un solo aviso con la lista por fecha, rojo si alguno es urgente, y «tú» para la IA propia', async () => {
    expiring = [mineIn6, erpIn5, agentTomorrow]; // desordenados a propósito
    agents = [{ id: 'a2', name: 'Claude', state: 'ACTIVO', person: { id: 'm1', name: 'Juan Martínez' }, mine: true, approved_at: null, expires_at: mineIn6.expires_at, revoked_at: null }];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const notice = await screen.findByRole('alert');
    expect(within(notice).getByText('3 accesos caducan pronto.')).toBeTruthy();
    expect(notice.textContent).toContain('El primero, mañana.');
    await waitFor(() => expect(within(notice).getByText('IA «Claude» · tú')).toBeTruthy());
    const items = within(notice).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([
      'Mañana 18:40IA «Claude» · Ana RuizRenovar',
      '5 díasCredencial «ERP del almacén»Renovar secreto',
      '6 díasIA «Claude» · túRenovar',
    ]);
    expect(within(notice).queryByRole('button', { name: 'Más tarde' })).toBeNull();
    expect(screen.getAllByTestId('aviso-caducidad')).toHaveLength(1);
  });

  it('varios sin ninguno urgente: ámbar y con «Más tarde»', async () => {
    expiring = [erpIn5, agentIn6];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const notice = await screen.findByRole('status');
    expect(within(notice).getByText('2 accesos caducan pronto.')).toBeTruthy();
    expect(notice.textContent).toContain('El primero, en 5 días.');
    expect(within(notice).getByRole('button', { name: 'Más tarde' })).toBeTruthy();
  });
});

describe('AVISO-CAD · diálogo: renovar IA', () => {
  it('pide la contraseña, foco en ella, Esc cierra y devuelve el foco; renovar vuelve a leer el aviso', async () => {
    const user = userEvent.setup();
    expiring = [agentIn6];
    render(<ExpiryNotice profile={admin} now={NOW} />);
    const opener = await screen.findByRole('button', { name: 'Renovar' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Renovar «Claude» otros 90 días' });
    expect(within(dialog).getByText(/^Seguirá actuando por Ana Ruiz con los mismos permisos, hasta el /)).toBeTruthy();
    const field = within(dialog).getByLabelText(/^Tu contraseña/);
    expect(document.activeElement).toBe(field);
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);

    await user.click(opener);
    fireEvent.change(screen.getByLabelText(/^Tu contraseña/), { target: { value: 'una-contraseña-de-prueba' } });
    expiring = []; // renovado: ya no caduca en 7 días
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renovar' }));
    await waitFor(() => expect(reauthRpc).toHaveBeenCalledWith('integration_reapprove_agent', { p_principal: 'a1' }));
    await waitFor(() => expect(screen.queryByTestId('aviso-caducidad')).toBeNull());
    expect(mainRpc.mock.calls.filter((c) => c[0] === 'integration_expiring_principals').length).toBe(2);
  }, 30_000);
});
