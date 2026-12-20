/**
 * CONECT-01 · Conectar una IA (4B.3, `add-remote-mcp` 5.2). Lo que decide la pantalla: los siete estados de la maqueta,
 * que solo se vuelve a la `redirect_uri` que devuelve la base y nunca a una que no sea https o bucle local, que el nombre
 * de la IA es texto, el foco y Esc, que se liga y se aprueba con la sesión recién autenticada (0118), y que ni el `state`
 * ni el código salen de donde tienen que estar. Que la base lo haga cumplir se prueba en supabase/tests/38_mcp_remoto.sql
 * y supabase/tests/40_oauth_rebind.sql.
 */
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MemberProfile } from '../../lib/session';

const mainRpc = vi.fn();
const reauthRpc = vi.fn();
const signIn = vi.fn();
const signOut = vi.fn();
const createClientMock = vi.fn(() => ({ rpc: reauthRpc, auth: { signInWithPassword: signIn, signOut } }));

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mainRpc } }));

const { ConnectAI } = await import('./ConnectAI');

const REQUEST = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const SCREEN_STATE = 'estado-de-pantalla-9f8e7d';
const CODE = 'rwc_codigo-de-un-solo-uso';
const CLIENT_STATE = 'estado-del-cliente-123';
const PASSWORD = 'una-contraseña-de-prueba';
const RETURN = 'https://claude.ai/api/mcp/auth_callback';

const profile: MemberProfile = {
  id: 'm1',
  email: 'ana@alpha.test',
  fullName: 'Ana Ruiz',
  role: 'EDITOR',
  state: 'ACTIVE',
  orgId: 'o1',
  orgName: 'Rodamientos Alpha',
  orgCountry: 'ES',
} as MemberProfile;

function opened(name = 'Claude', redirect = RETURN) {
  return {
    request_id: REQUEST,
    state: SCREEN_STATE,
    client: { id: 'c1', name },
    redirect_uri: redirect,
    scope: ['mcp:read', 'offline_access'],
    organization: { id: 'o1', name: 'Rodamientos Alpha' },
    actions: ['inquiry.create', 'read', 'search'],
    expires_at: '2027-03-19T10:00:00Z',
  };
}

let openAnswer: () => unknown;
let rebindAnswer: () => unknown;
let approveAnswer: () => unknown;
let denyAnswer: () => unknown;

const NOT_FROM_SCREEN = 'Esta aprobación no viene de la pantalla de tu sesión: vuelve a iniciar la conexión desde tu IA.';

beforeEach(() => {
  openAnswer = () => ({ data: opened(), error: null });
  rebindAnswer = () => ({ data: { ok: true }, error: null });
  approveAnswer = () => ({ data: { redirect_uri: RETURN, code: CODE, state: CLIENT_STATE }, error: null });
  denyAnswer = () => ({ data: { redirect_uri: RETURN, error: 'access_denied', state: CLIENT_STATE }, error: null });
  // La sesión de la pantalla abre y niega; si alguna vez aprobara, la base la rechazaría como hoy (0116, 0118).
  mainRpc.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'oauth_consent_open'
        ? openAnswer()
        : fn === 'oauth_consent_deny'
          ? denyAnswer()
          : { data: null, error: { message: NOT_FROM_SCREEN, code: '42501' } },
    ),
  );
  // La sesión recién autenticada con la contraseña: rebind y aprobar (0118).
  reauthRpc.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'oauth_consent_rebind'
        ? rebindAnswer()
        : fn === 'oauth_consent_approve'
          ? approveAnswer()
          : { data: null, error: { message: `inesperado: ${fn}`, code: 'P0001' } },
    ),
  );
  signIn.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

function mount(overrides: Partial<{ requestId: string }> = {}) {
  const leave = vi.fn<(url: string) => void>();
  const onGoToPanel = vi.fn();
  const onGoToIntegrations = vi.fn();
  render(
    <ConnectAI
      profile={profile}
      requestId={overrides.requestId ?? REQUEST}
      onGoToPanel={onGoToPanel}
      onGoToIntegrations={onGoToIntegrations}
      leave={leave}
    />,
  );
  return { leave, onGoToPanel, onGoToIntegrations };
}

async function typePasswordAndConnect(password = PASSWORD) {
  fireEvent.change(await screen.findByLabelText(/^Tu contraseña/), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
}

describe('CONECT-01 · pide el consentimiento', () => {
  it('pide el consentimiento con los datos de la base, el contrato Podrá / No podrá y el foco en la contraseña', async () => {
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Conectar una IA a Bearingworld.io' })).toBeTruthy();
    expect(mainRpc).toHaveBeenCalledWith('oauth_consent_open', { p_request: REQUEST });
    expect(screen.getByText('Configuración · Conectar una IA')).toBeTruthy();
    expect(screen.getByText(/Una aplicación de IA pide actuar por ti dentro de Rodamientos Alpha\. Tú decides si la conectas\./)).toBeTruthy();
    expect(screen.getByText('Nombre que da la propia aplicación · sin verificar')).toBeTruthy();
    expect(screen.getByText('claude.ai')).toBeTruthy();
    expect(screen.getByText(/90 días, hasta el 19 mar 2027/)).toBeTruthy();
    expect(screen.getByText('· después hay que volver a conectarla')).toBeTruthy();
    for (const t of [
      'Buscar por referencia el inventario que publican otras empresas.',
      'Leer el estado de las consultas, ofertas y pedidos que tú ves.',
      'Enviar consultas de stock sin comentario, firmadas como de esa IA.',
      'Aceptar una oferta ni comprar: eso solo lo decides tú, en la web.',
      'Ver ni escribir precios, plazos ni transporte.',
      'Cambiar tu inventario, escribir números de pedido ni marcar entregas.',
      'Ver nada que tú no puedas ver.',
    ]) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText('Una IA puede equivocarse o dejarse engañar por el texto que lee.')).toBeTruthy();
    const field = screen.getByLabelText(/^Tu contraseña/) as HTMLInputElement;
    expect(field.type).toBe('password');
    expect(field.autocomplete).toBe('current-password');
    expect(field.placeholder).toBe('La de tu cuenta de Bearingworld.io');
    expect(field.value).toBe('');
    expect(screen.getByText('Conectar una IA amplía lo que actúa por ti: hace falta tu contraseña. Vale durante 10 minutos.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(screen.getByRole('button', { name: 'Cancelar, no conectar' })).toBeTruthy();
  });

  it('el nombre de la IA es un dato ajeno: se pinta como texto, nunca como HTML, y con su etiqueta', async () => {
    const hostile = '<img src=x onerror="alert(1)"><b>Banco Santander</b>';
    openAnswer = () => ({ data: opened(hostile), error: null });
    mount();
    const name = await screen.findByTestId('nombre-ia');
    expect(name.textContent).toBe(hostile);
    expect(name.children.length).toBe(0);
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(document.querySelector('b')).toBeNull();
    expect(name.nextElementSibling?.textContent).toBe('Nombre que da la propia aplicación · sin verificar');
  });

  it('en StrictMode la petición se abre una sola vez: otra apertura cambiaría el state de la pantalla', async () => {
    render(
      <StrictMode>
        <ConnectAI profile={profile} requestId={REQUEST} onGoToPanel={vi.fn()} onGoToIntegrations={vi.fn()} leave={vi.fn()} />
      </StrictMode>,
    );
    await screen.findByLabelText(/^Tu contraseña/);
    expect(mainRpc.mock.calls.filter((c) => c[0] === 'oauth_consent_open')).toHaveLength(1);
  });
});

describe('CONECT-01 · conectar', () => {
  it('aprobar vuelve solo a la redirect_uri que devuelve la base, con code y state construidos con URL', async () => {
    const { leave } = mount();
    await typePasswordAndConnect();
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    const url = new URL(leave.mock.calls[0]![0] as string);
    expect(url.origin + url.pathname).toBe(RETURN);
    expect(url.searchParams.get('code')).toBe(CODE);
    expect(url.searchParams.get('state')).toBe(CLIENT_STATE);
    expect([...url.searchParams.keys()].sort()).toEqual(['code', 'state']);
    // La contraseña se comprueba en un cliente aparte, y con ese cliente se liga y se aprueba con el state de la pantalla.
    expect(signIn).toHaveBeenCalledWith({ email: 'ana@alpha.test', password: PASSWORD });
    expect(reauthRpc).toHaveBeenCalledWith('oauth_consent_approve', { p_request: REQUEST, p_state: SCREEN_STATE });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('IA conectada: la pantalla de respaldo mientras se vuelve a la IA', async () => {
    mount();
    await typePasswordAndConnect();
    expect(await screen.findByRole('heading', { level: 1, name: 'IA conectada' })).toBeTruthy();
    expect(screen.getByText(/Claude ya puede actuar por ti hasta el 19 mar 2027\./)).toBeTruthy();
    expect(
      screen.getByText(/Volviendo a Claude… Si no vuelves en unos segundos, regresa tú a la aplicación: la conexión ya está hecha\./),
    ).toBeTruthy();
    expect(screen.getByText('· te avisaremos 7 días antes y 1 día antes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver mis IA conectadas' })).toBeTruthy();
    expect((screen.queryByLabelText(/^Tu contraseña/) as HTMLInputElement | null)).toBeNull();
  });

  it('0118: con la sesión recién autenticada, primero rebind y después aprobar, y la sesión de la pantalla no aprueba', async () => {
    const { leave } = mount();
    await typePasswordAndConnect();
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    const args = { p_request: REQUEST, p_state: SCREEN_STATE };
    expect(reauthRpc.mock.calls).toEqual([
      ['oauth_consent_rebind', args],
      ['oauth_consent_approve', args],
    ]);
    // Las dos, después de entrar con la contraseña y antes de cerrar esa sesión de paso.
    expect(signIn.mock.invocationCallOrder[0]!).toBeLessThan(reauthRpc.mock.invocationCallOrder[0]!);
    expect(signOut.mock.invocationCallOrder[0]!).toBeGreaterThan(reauthRpc.mock.invocationCallOrder[1]!);
    expect(mainRpc.mock.calls.map((c) => c[0])).toEqual(['oauth_consent_open']);
  });

  it('0118: si la base rechaza el rebind, se dice con role="alert", no se aprueba ni se navega y se puede reintentar', async () => {
    rebindAnswer = () => ({ data: null, error: { message: NOT_FROM_SCREEN, code: '42501' } });
    const { leave } = mount();
    await typePasswordAndConnect();
    expect((await screen.findByRole('alert')).textContent).toContain(NOT_FROM_SCREEN);
    expect(screen.getByRole('heading', { level: 1, name: 'Conectar una IA a Bearingworld.io' })).toBeTruthy();
    expect((screen.getByLabelText(/^Tu contraseña/) as HTMLInputElement).value).toBe('');
    expect(reauthRpc.mock.calls.map((c) => c[0])).toEqual(['oauth_consent_rebind']);
    expect(mainRpc.mock.calls.some((c) => c[0] === 'oauth_consent_approve')).toBe(false);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(leave).not.toHaveBeenCalled();

    // Reintentar: otra contraseña, otro cliente de paso, y esta vez la base liga y aprueba.
    rebindAnswer = () => ({ data: { ok: true }, error: null });
    await typePasswordAndConnect();
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(reauthRpc.mock.calls.map((c) => c[0])).toEqual(['oauth_consent_rebind', 'oauth_consent_rebind', 'oauth_consent_approve']);
  });

  it('0118: si el enlace ha caducado al ligarlo, se dice que ya no vale y no se navega', async () => {
    rebindAnswer = () => ({
      data: null,
      error: { message: 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.', code: 'P0001' },
    });
    const { leave } = mount();
    await typePasswordAndConnect();
    expect(await screen.findByRole('heading', { level: 1, name: 'Este enlace de conexión ya no vale' })).toBeTruthy();
    expect(reauthRpc.mock.calls.map((c) => c[0])).toEqual(['oauth_consent_rebind']);
    expect(leave).not.toHaveBeenCalled();
  });

  it('si la base devuelve una redirect_uri que no es https ni bucle local, no se navega y se dice', async () => {
    for (const bad of ['http://claude.example/cb', 'javascript:alert(1)', 'https://usuario:clave@claude.ai/cb']) {
      approveAnswer = () => ({ data: { redirect_uri: bad, code: CODE, state: CLIENT_STATE }, error: null });
      const { leave } = mount();
      await typePasswordAndConnect();
      expect(
        await screen.findByText('La IA ha dado una dirección de vuelta que no es válida: no te llevamos a ella.'),
      ).toBeTruthy();
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(leave).not.toHaveBeenCalled();
      expect(document.body.innerHTML).not.toContain(CODE);
      cleanup();
    }
  });

  it('el bucle local de RFC 8252 sí vale', async () => {
    approveAnswer = () => ({ data: { redirect_uri: 'http://127.0.0.1:53280/callback', code: CODE, state: null }, error: null });
    const { leave } = mount();
    await typePasswordAndConnect();
    await waitFor(() => expect(leave).toHaveBeenCalledWith(`http://127.0.0.1:53280/callback?code=${CODE}`));
  });

  it('contraseña incorrecta: error con role="alert", el campo marcado y vacío, y no se aprueba nada', async () => {
    signIn.mockResolvedValue({ error: { status: 400, message: 'Invalid login credentials' } });
    const { leave } = mount();
    await typePasswordAndConnect('otra');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('La contraseña no es correcta. Inténtalo de nuevo.');
    const field = screen.getByLabelText(/^Tu contraseña/) as HTMLInputElement;
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe(alert.id);
    expect(field.value).toBe('');
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(mainRpc.mock.calls.some((c) => c[0] === 'oauth_consent_approve')).toBe(false);
    // Con la contraseña mal no hay sesión de paso: ni rebind ni aprobación.
    expect(reauthRpc).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it('ya hay diez: la base lo rechaza y se manda a Integraciones', async () => {
    approveAnswer = () => ({ data: null, error: { message: 'Como mucho diez IA conectadas por persona: desconecta alguna antes.', code: 'P0001' } });
    const { leave, onGoToIntegrations } = mount();
    await typePasswordAndConnect();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ya tienes diez IA conectadas' })).toBeTruthy();
    expect(screen.getByText('Como mucho diez por persona.')).toBeTruthy();
    expect(
      screen.getByText('Desconecta alguna que ya no uses en Configuración › Integraciones y vuelve a intentarlo.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Integraciones' }));
    expect(onGoToIntegrations).toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it('ni la contraseña, ni el state, ni el código se escriben en la consola ni se guardan en el navegador', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const { leave } = mount();
    await typePasswordAndConnect();
    await waitFor(() => expect(leave).toHaveBeenCalled());
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    for (const secret of [PASSWORD, SCREEN_STATE, CODE, CLIENT_STATE]) {
      expect(logged).not.toContain(secret);
    }
    const stored = JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage });
    for (const secret of [SCREEN_STATE, CODE, REQUEST]) {
      expect(stored).not.toContain(secret);
    }
  });
});

describe('CONECT-01 · cancelar', () => {
  it('Esc = cancelar: la IA recibe access_denied y su state, y se dice que no se ha conectado nada', async () => {
    const user = userEvent.setup();
    const { leave } = mount();
    await screen.findByLabelText(/^Tu contraseña/);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(mainRpc).toHaveBeenCalledWith('oauth_consent_deny', { p_request: REQUEST, p_state: SCREEN_STATE });
    const url = new URL(leave.mock.calls[0]![0] as string);
    expect(url.origin + url.pathname).toBe(RETURN);
    expect(url.searchParams.get('error')).toBe('access_denied');
    expect(url.searchParams.get('state')).toBe(CLIENT_STATE);
    expect(url.searchParams.get('code')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'No se ha conectado nada' })).toBeTruthy();
    expect(screen.getByText(/Has rechazado la conexión\. Avisamos a Claude de que dijiste que no; no recibe ningún acceso\./)).toBeTruthy();
    expect(screen.getByText(/Si fue un error, vuelve a iniciar la conexión desde la propia aplicación\./)).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('el botón «Cancelar, no conectar» hace lo mismo que Esc', async () => {
    const { leave, onGoToPanel } = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar, no conectar' }));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Ir al Panel' }));
    expect(onGoToPanel).toHaveBeenCalled();
  });
});

describe('CONECT-01 · enlaces que no valen', () => {
  it('enlace caducado o usado: sin redirección y con «Ir al Panel»', async () => {
    openAnswer = () => ({ data: null, error: { message: 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.', code: 'P0001' } });
    const { leave } = mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Este enlace de conexión ya no vale' })).toBeTruthy();
    expect(screen.getByText('Caducó (duran 10 minutos) o ya se usó.')).toBeTruthy();
    expect(screen.getByText('Vuelve a tu IA e inicia la conexión de nuevo: generará un enlace nuevo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ir al Panel' })).toBeTruthy();
    expect(screen.queryByLabelText(/^Tu contraseña/)).toBeNull();
    expect(leave).not.toHaveBeenCalled();
  });

  it('una petición que no es un identificador no llega a la base', async () => {
    mount({ requestId: 'no-es-un-uuid' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Este enlace de conexión ya no vale' })).toBeTruthy();
    expect(mainRpc).not.toHaveBeenCalled();
  });

  it('abierto desde otra sesión: la base lo rechaza y no se enseña nada de la petición', async () => {
    openAnswer = () => ({
      data: null,
      error: { message: 'Este enlace de conexión lo abrió otra persona u otra sesión: vuelve a iniciar la conexión desde tu IA.', code: '42501' },
    });
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Este enlace lo abrió otra persona' })).toBeTruthy();
    expect(screen.getByText('Por seguridad, la conexión solo la aprueba quien la abrió, desde su misma sesión.')).toBeTruthy();
    expect(screen.getByText('Vuelve a tu IA e inicia la conexión de nuevo desde este navegador.')).toBeTruthy();
    expect(screen.queryByText('Claude')).toBeNull();
  });
});
