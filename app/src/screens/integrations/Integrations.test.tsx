/**
 * Integraciones (4B.2 · ADR-006 D-2, D-5). Lo que se prueba aquí es lo que decide la pantalla: que el secreto no
 * sale del navegador, que dar permisos pide la contraseña y quitarlos no, y qué ve quien no es administrador.
 * Que el servidor lo haga cumplir se prueba en supabase/tests/37.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MemberProfile } from '../../lib/session';

const mainRpc = vi.fn();
const reauthRpc = vi.fn();
const signIn = vi.fn();
const signOut = vi.fn();
const createClientMock = vi.fn(() => ({ rpc: reauthRpc, auth: { signInWithPassword: signIn, signOut } }));

function table(rows: unknown[]) {
  const q = {
    select: () => q,
    eq: () => q,
    neq: () => q,
    order: () => Promise.resolve({ data: rows, error: null }),
  };
  return q;
}

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }));
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: mainRpc,
    from: (name: string) => table(name === 'circles' ? [{ id: 'c1', name: 'Norte' }] : [{ id: 'o2', name: 'Beta' }]),
  },
}));

const { Integrations } = await import('./Integrations');
const { sha256Hex } = await import('../../lib/integrations');

const admin: MemberProfile = {
  id: 'm1',
  email: 'ana@alpha.test',
  fullName: 'Ana',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'o1',
  orgName: 'Alpha',
  orgCountry: 'ES',
} as MemberProfile;
const editor = { ...admin, role: 'EDITOR' } as MemberProfile;

const overview = {
  credentials: [
    {
      id: 'p1',
      name: 'ERP del almacén',
      kind: 'CREDENCIAL',
      state: 'ACTIVO',
      expires_at: '2099-01-01T00:00:00Z',
      mandate: { actions: ['read', 'order.deliver'], market: true, max_quantity: null },
    },
  ],
  webhooks: [],
  activity: [
    { id: 2, occurred_at: '2026-12-16T10:00:00Z', action: 'offers.accept', status: 403, code: 'person_required', credential: 'ERP del almacén', member: null },
  ],
};

function answer(fn: string) {
  if (fn === 'integration_overview') return { data: overview, error: null };
  if (fn === 'integration_notices') {
    return { data: [{ occurred_at: '2026-12-15T10:00:00Z', action: 'credential.created', credential: 'ERP del almacén', member: 'Ana' }], error: null };
  }
  return { data: null, error: null };
}

beforeEach(() => {
  mainRpc.mockImplementation((fn: string) => Promise.resolve(answer(fn)));
  reauthRpc.mockResolvedValue({ data: 'p2', error: null });
  signIn.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Integraciones', () => {
  it('quien no es administrador ve lo autorizado y ningún mando, y no pide el panel de gestión', async () => {
    render(<Integrations profile={editor} />);
    expect(await screen.findByText('Ana autorizó un sistema nuevo, «ERP del almacén».')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nueva credencial' })).toBeNull();
    expect(screen.queryByText('Registro de actividad')).toBeNull();
    // Desde 4B.3 también «Mis IA conectadas» (INTEG-IA, propuesta, decisión 4): sus propias IA, nada de gestión.
    expect(mainRpc.mock.calls.map((c) => c[0]).sort()).toEqual(['integration_agents', 'integration_notices']);
  });

  it('el administrador ve las credenciales con sus permisos y el intento de aceptar en el registro', async () => {
    render(<Integrations profile={admin} />);
    expect(await screen.findByTestId('credential-row')).toBeTruthy();
    expect(screen.getByText(/Marcar pedidos como entregados/)).toBeTruthy();
    expect(screen.getByText('Intentó aceptar una oferta')).toBeTruthy();
    expect(screen.getByText('Rechazada: lo decide una persona')).toBeTruthy();
  });

  it('crear: se entra con la contraseña en un cliente aparte, a la base va solo el SHA-256 y el secreto se enseña una vez', async () => {
    render(<Integrations profile={admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva credencial' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'ERP nuevo' } });
    fireEvent.change(screen.getByLabelText('Tu contraseña'), { target: { value: 'una-contraseña-de-prueba' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear credencial' }));

    const field = (await screen.findByLabelText('Secreto')) as HTMLInputElement;
    const secret = field.value;
    expect(secret).toMatch(/^rw_cred_[A-Za-z0-9_-]{43}$/);

    expect(signIn).toHaveBeenCalledWith({ email: 'ana@alpha.test', password: 'una-contraseña-de-prueba' });
    expect(reauthRpc).toHaveBeenCalledTimes(1);
    const [fn, args] = reauthRpc.mock.calls[0]!;
    expect(fn).toBe('integration_create_credential');
    expect(args.p_name).toBe('ERP nuevo');
    expect(args.p_secret_hash).toBe(await sha256Hex(secret));
    expect(args.p_mandate.actions).toEqual(['search', 'read']);
    const sent = JSON.stringify([...mainRpc.mock.calls, ...reauthRpc.mock.calls]);
    expect(sent).not.toContain(secret);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });

    fireEvent.click(screen.getByRole('button', { name: 'Ya lo he guardado' }));
    expect(screen.queryByLabelText('Secreto')).toBeNull();
    expect(document.body.innerHTML).not.toContain(secret);
  });

  it('el foco no sale del diálogo con Tab ni con Mayús+Tab, y al cerrarlo vuelve a quien lo abrió', async () => {
    const user = userEvent.setup();
    render(<Integrations profile={admin} />);
    const opener = await screen.findByRole('button', { name: 'Nueva credencial' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Nueva credencial' });

    // Más pulsaciones que elementos enfocables (unos 18): si el foco pudiera salir, saldría.
    for (let i = 0; i < 25; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 25; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  }, 30_000);

  it('con la contraseña mal no se crea nada', async () => {
    signIn.mockResolvedValue({ error: { status: 400, message: 'Invalid login credentials' } });
    render(<Integrations profile={admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva credencial' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'ERP nuevo' } });
    fireEvent.change(screen.getByLabelText('Tu contraseña'), { target: { value: 'otra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear credencial' }));
    expect(await screen.findByText('La contraseña no es correcta.')).toBeTruthy();
    expect(reauthRpc).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Secreto')).toBeNull();
  });

  it('reducir permisos no pide la contraseña', async () => {
    render(<Integrations profile={admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Permisos' }));
    fireEvent.click(screen.getByLabelText('Marcar pedidos como entregados'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const call = mainRpc.mock.calls.find((c) => c[0] === 'integration_set_mandate');
    expect(call?.[1].p_mandate.actions).toEqual(['read']);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('ampliarlos: la pide cuando el servidor dice que hace falta, y reintenta con ella', async () => {
    mainRpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === 'integration_set_mandate'
          ? { data: null, error: { message: 'Escribe tu contraseña para dar este permiso: vale durante 10 minutos.', hint: 'password_required' } }
          : answer(fn),
      ),
    );
    render(<Integrations profile={admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Permisos' }));
    expect(screen.queryByLabelText('Tu contraseña')).toBeNull();
    fireEvent.click(screen.getByLabelText('Publicar y actualizar nuestro inventario'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    fireEvent.change(await screen.findByLabelText('Tu contraseña'), { target: { value: 'una-contraseña-de-prueba' } });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(reauthRpc).toHaveBeenCalledWith('integration_set_mandate', expect.objectContaining({ p_principal: 'p1' })));
  });

  it('retirar una credencial pide confirmación antes de llamar a la base', async () => {
    render(<Integrations profile={admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirar' }));
    expect(mainRpc.mock.calls.some((c) => c[0] === 'integration_revoke_principal')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar credencial' }));
    await waitFor(() => expect(mainRpc).toHaveBeenCalledWith('integration_revoke_principal', { p_principal: 'p1' }));
  });
});
