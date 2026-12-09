import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PartnersDialogs, type PartnersDialog, type PartnersDialogsProps } from './PartnersDialogs';
import {
  PARTNERS_TEXTS as T,
  invitationMailto,
  isValidEmail,
  shortDate,
  type CircleCard,
  type KeyDelivery,
  type PartnerRow,
  type PartnersView,
} from '../../lib/partners';

/**
 * CONTRATO DE ACEPTACIÓN · `PartnersDialogs` (SOC-01 · Socios, `harness/tasks/SOC-01.json`). Escrito por
 * Claude Sonnet 5.5 antes de la corrida; el Coder no lo ve. Los seis diálogos: reglas de habilitado del botón
 * de enviar y argumentos EXACTOS de cada callback. Los literales vienen de `PARTNERS_TEXTS`.
 */

function miembro(over: Partial<PartnerRow> = {}): PartnerRow {
  return {
    orgId: 'org-nordwalz',
    name: 'Nordwälz Lager',
    country: 'DE',
    status: 'ACTIVA',
    paymentOk: true,
    since: '2026-03-05T10:00:00Z',
    isMine: false,
    canExpel: true,
    ...over,
  };
}

function circulo(over: Partial<CircleCard> = {}): CircleCard {
  return {
    id: 'c-norte',
    name: 'Norte',
    status: 'ACTIVO',
    date: '2026-10-03T09:00:00Z',
    expiresAt: null,
    proposedByOrgName: 'Rodamientos Ibéricos',
    activeCount: 2,
    myPaidUntil: '2027-05-20T00:00:00Z',
    myStatus: 'ACTIVA',
    members: [miembro({ orgId: 'org-alpha', name: 'Rodamientos Ibéricos', isMine: true, canExpel: false }), miembro()],
    canPropose: true,
    canLeave: true,
    ...over,
  };
}

const NORTE = circulo();
const SUR = circulo({ id: 'c-sur', name: 'Sur' });
const FORMANDO = circulo({ id: 'c-form', name: 'Formándose', status: 'FORMANDOSE' });
const SUSPENDIDO = circulo({ id: 'c-susp', name: 'Suspendido', status: 'SUSPENDIDO' });

const CANDIDATAS = [
  { orgId: 'org-anadolu', name: 'Anadolu Rulman', country: 'TR' },
  { orgId: 'org-nordwalz', name: 'Nordwälz Lager', country: 'DE' },
  { orgId: 'org-padana', name: 'Cuscinetti Padana', country: 'IT' },
];

/** La etiqueta de cada casilla es el nombre de la candidata (dato de la vista, no literal de interfaz). */
const [ANADOLU, NORDWALZ, PADANA] = CANDIDATAS.map((c) => c.name) as [string, string, string];

function vista(over: Partial<PartnersView> = {}): PartnersView {
  return {
    isAdmin: true,
    myOrgId: 'org-alpha',
    keyNotices: [],
    formations: [],
    keyDeliveries: [],
    votes: [],
    circles: [NORTE, SUR],
    candidates: CANDIDATAS,
    ...over,
  };
}

const ENTREGA: KeyDelivery = {
  circleId: 'c-norte',
  circleName: 'Norte',
  orgId: 'org-padana',
  orgName: 'Cuscinetti Padana',
  orgCountry: 'IT',
  admittedAt: '2026-11-01T10:00:00Z',
};

function props(dialog: PartnersDialog | null, over: Partial<PartnersDialogsProps> = {}) {
  const fns = {
    onClose: vi.fn(),
    onCreate: vi.fn(),
    onInvite: vi.fn(),
    onPropose: vi.fn(),
    onExpel: vi.fn(),
    onLeave: vi.fn(),
    onDeliver: vi.fn(),
  };
  const p: PartnersDialogsProps = { dialog, view: vista(), busy: false, error: null, invitationLink: null, ...fns, ...over };
  return { p, fns };
}

function montar(dialog: PartnersDialog | null, over: Partial<PartnersDialogsProps> = {}) {
  const { p, fns } = props(dialog, over);
  const r = render(<PartnersDialogs {...p} />);
  return {
    ...fns,
    ...r,
    /** Vuelve a pintar con otro diálogo (o con otras props) sobre el mismo montaje. */
    cambia: (d: PartnersDialog | null, o: Partial<PartnersDialogsProps> = {}) => r.rerender(<PartnersDialogs {...p} {...fns} {...o} dialog={d} />),
  };
}

const dialogo = (nombre: string) => screen.getByRole('dialog', { name: nombre });
const boton = (nombre: string) => screen.getByRole('button', { name: nombre });

/** Los seis, con su título, su ayuda y el nombre de su botón de enviar. */
const SEIS: { clave: string; dialog: PartnersDialog; titulo: string; ayuda: string; enviar: string; rellena?: () => Promise<void> }[] = [
  { clave: 'create', dialog: { kind: 'create' }, titulo: T.dialogs.create.title, ayuda: T.dialogs.create.help, enviar: T.dialogs.create.submit },
  { clave: 'invite', dialog: { kind: 'invite' }, titulo: T.dialogs.invite.title, ayuda: T.dialogs.invite.help, enviar: T.dialogs.invite.submit },
  {
    clave: 'propose',
    dialog: { kind: 'propose', circle: NORTE },
    titulo: T.dialogs.propose.title('Norte'),
    ayuda: T.dialogs.propose.help,
    enviar: T.dialogs.propose.submit,
  },
  {
    clave: 'expel',
    dialog: { kind: 'expel', circle: NORTE, member: miembro() },
    titulo: T.dialogs.expel.title,
    ayuda: T.dialogs.expel.help,
    enviar: T.dialogs.expel.submit,
  },
  {
    clave: 'leave',
    dialog: { kind: 'leave', circle: NORTE },
    titulo: T.dialogs.leave.title('Norte'),
    ayuda: T.dialogs.leave.help,
    enviar: T.dialogs.leave.submit,
  },
  {
    clave: 'deliver',
    dialog: { kind: 'deliver', delivery: ENTREGA },
    titulo: T.dialogs.deliver.title('Norte', 'Cuscinetti Padana'),
    ayuda: T.dialogs.deliver.help,
    enviar: T.dialogs.deliver.submit,
  },
];

// -----------------------------------------------------------------------------

describe('sin diálogo', () => {
  it('con dialog null no hay nada en el DOM', () => {
    const { container } = montar(null);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe.each(SEIS)('lo común · $clave', ({ dialog, titulo, ayuda, enviar }) => {
  it('role=dialog, aria-modal y nombre accesible = título; el título es un h2 y la ayuda un párrafo', () => {
    montar(dialog);
    const d = dialogo(titulo);
    expect(d).toHaveAttribute('aria-modal', 'true');
    expect(within(d).getByRole('heading', { level: 2, name: titulo })).toBeInTheDocument();
    const texto = within(d).getByText(ayuda, { exact: true });
    expect(texto.tagName).toBe('P');
  });

  it('«Cancelar» avisa por onClose y existe además del botón de enviar', async () => {
    const user = userEvent.setup();
    const { onClose } = montar(dialog);
    expect(boton(enviar)).toBeInTheDocument();
    await user.click(boton(T.cancel));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('«Cancelar» nunca se deshabilita, ni con busy', async () => {
    const user = userEvent.setup();
    const { onClose } = montar(dialog, { busy: true });
    expect(boton(T.cancel)).toBeEnabled();
    await user.click(boton(T.cancel));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape dentro del diálogo avisa por onClose', async () => {
    const user = userEvent.setup();
    const { onClose } = montar(dialog);
    boton(T.cancel).focus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('el error sale en un p con role=alert; sin error no hay alert', () => {
    const { unmount } = montar(dialog, { error: 'La base ha rechazado la acción' });
    const a = screen.getByRole('alert');
    expect(a.tagName).toBe('P');
    expect(a).toHaveTextContent('La base ha rechazado la acción');
    expect(within(dialogo(titulo)).getByRole('alert')).toBe(a);
    unmount();
    montar(dialog);
    expect(dialogo(titulo)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('el diálogo no escribe «Ringworld» ni «Rinworld»', () => {
    montar(dialog);
    expect(dialogo(titulo).textContent).not.toMatch(/\b(Ringworld|Rinworld)\b/i);
  });
});

// -----------------------------------------------------------------------------

describe('crear círculo', () => {
  const abrir = () => montar({ kind: 'create' });
  const nombre = () => screen.getByLabelText(T.dialogs.create.nameLabel);

  it('campo de nombre de texto con maxLength 60', () => {
    abrir();
    expect(nombre()).toHaveAttribute('maxlength', '60');
    expect(nombre()).toHaveValue('');
    expect(['text', null]).toContain(nombre().getAttribute('type'));
  });

  it('un grupo con su leyenda y una casilla por candidata, en el orden de view.candidates, con su nombre; y la ayuda debajo', () => {
    abrir();
    const grupo = screen.getByRole('group', { name: T.dialogs.create.orgsLabel });
    const casillas = within(grupo).getAllByRole('checkbox');
    expect(casillas.map((c) => (c as HTMLInputElement).labels?.[0]?.textContent?.trim())).toEqual(CANDIDATAS.map((c) => c.name));
    for (const c of casillas) expect(c).not.toBeChecked();
    const ayuda = screen.getByText(T.dialogs.create.orgsHelp, { exact: true });
    expect(ayuda.tagName).toBe('P');
    expect(grupo.compareDocumentPosition(ayuda) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('enviar está deshabilitado hasta que hay nombre y al menos una empresa marcada', async () => {
    const user = userEvent.setup();
    abrir();
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
    await user.type(nombre(), 'Norte');
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
    await user.click(screen.getByLabelText(NORDWALZ));
    expect(boton(T.dialogs.create.submit)).toBeEnabled();
    await user.click(screen.getByLabelText(NORDWALZ));
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
  });

  it('un nombre solo de espacios no vale', async () => {
    const user = userEvent.setup();
    abrir();
    await user.type(nombre(), '    ');
    await user.click(screen.getByLabelText(ANADOLU));
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
  });

  it('onCreate recibe el nombre con trim y los orgId marcados EN EL ORDEN de view.candidates', async () => {
    const user = userEvent.setup();
    const { onCreate } = abrir();
    await user.type(nombre(), '  Círculo del Norte  ');
    await user.click(screen.getByLabelText(PADANA));
    await user.click(screen.getByLabelText(ANADOLU));
    await user.click(boton(T.dialogs.create.submit));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith('Círculo del Norte', ['org-anadolu', 'org-padana']);
  });

  it('busy deshabilita enviar aunque el formulario sea válido', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(nombre(), 'Norte');
    await user.click(screen.getByLabelText(NORDWALZ));
    expect(boton(T.dialogs.create.submit)).toBeEnabled();
    cambia({ kind: 'create' }, { busy: true });
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
  });

  it('el formulario empieza vacío cada vez que se abre', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(nombre(), 'Norte');
    await user.click(screen.getByLabelText(NORDWALZ));
    cambia({ kind: 'leave', circle: NORTE });
    expect(screen.queryByLabelText(T.dialogs.create.nameLabel)).toBeNull();
    cambia({ kind: 'create' });
    expect(nombre()).toHaveValue('');
    expect(screen.getByLabelText(NORDWALZ)).not.toBeChecked();
    expect(boton(T.dialogs.create.submit)).toBeDisabled();
  });

  it('también vacío tras pasar por dialog null', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(nombre(), 'Norte');
    cambia(null);
    cambia({ kind: 'create' });
    expect(nombre()).toHaveValue('');
  });
});

// -----------------------------------------------------------------------------

describe('invitar a una empresa', () => {
  const nombre = () => screen.getByLabelText(T.dialogs.invite.nameLabel);
  const correo = () => screen.getByLabelText(T.dialogs.invite.emailLabel);
  const circulos = () => screen.getByLabelText(T.dialogs.invite.circleLabel);
  const vistaInvitable = vista({ circles: [NORTE, SUR, FORMANDO, SUSPENDIDO, circulo({ id: 'c-d', name: 'Disuelto', status: 'DISUELTO' })] });
  const abrir = (over: Partial<PartnersDialogsProps> = {}) => montar({ kind: 'invite' }, { view: vistaInvitable, ...over });

  it('campos: nombre (maxLength 120), correo de tipo email y un select de círculos', () => {
    abrir();
    expect(nombre()).toHaveAttribute('maxlength', '120');
    expect(correo()).toHaveAttribute('type', 'email');
    expect(circulos().tagName).toBe('SELECT');
  });

  // 0096 · F-301 (PO, 9-dic-2026, «Solo invitar con el círculo activo»): un círculo que se está formando ya no es
  // invitable. Cambio a mano de Claude Code (Opus 5.5) sobre el contrato de SOC-01.
  it('el select ofrece solo los círculos invitables, en su orden, con el id como valor y el primero seleccionado', () => {
    abrir();
    const opciones = within(circulos()).getAllByRole('option');
    expect(opciones.map((o) => [o.textContent?.trim(), o.getAttribute('value')])).toEqual([
      ['Norte', 'c-norte'],
      ['Sur', 'c-sur'],
    ]);
    expect(circulos()).toHaveValue('c-norte');
  });

  it('enviar está deshabilitado hasta que hay nombre, un correo válido y círculo', async () => {
    expect(isValidEmail('ana@empresa.com')).toBe(true);
    expect(isValidEmail('no-es-un-correo')).toBe(false);
    const user = userEvent.setup();
    abrir();
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
    await user.type(nombre(), 'Empresa Nueva SL');
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
    await user.type(correo(), 'no-es-un-correo');
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
    await user.clear(correo());
    await user.type(correo(), 'ana@empresa.com');
    expect(boton(T.dialogs.invite.submit)).toBeEnabled();
    await user.clear(nombre());
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
  });

  it('un nombre solo de espacios no vale', async () => {
    const user = userEvent.setup();
    abrir();
    await user.type(nombre(), '   ');
    await user.type(correo(), 'ana@empresa.com');
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
  });

  it('sin círculos invitables enviar sigue deshabilitado', async () => {
    const user = userEvent.setup();
    abrir({ view: vista({ circles: [SUSPENDIDO] }) });
    await user.type(nombre(), 'Empresa Nueva SL');
    await user.type(correo(), 'ana@empresa.com');
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
  });

  it('onInvite recibe (círculo, nombre con trim, correo); con el primer círculo por defecto', async () => {
    const user = userEvent.setup();
    const { onInvite } = abrir();
    await user.type(nombre(), '  Empresa Nueva SL ');
    await user.type(correo(), 'ana@empresa.com');
    await user.click(boton(T.dialogs.invite.submit));
    expect(onInvite).toHaveBeenCalledTimes(1);
    expect(onInvite).toHaveBeenCalledWith('c-norte', 'Empresa Nueva SL', 'ana@empresa.com');
  });

  it('onInvite lleva el círculo elegido', async () => {
    const user = userEvent.setup();
    const { onInvite } = abrir();
    await user.type(nombre(), 'Empresa Nueva SL');
    await user.type(correo(), 'ana@empresa.com');
    await user.selectOptions(circulos(), 'c-sur');
    await user.click(boton(T.dialogs.invite.submit));
    expect(onInvite).toHaveBeenCalledWith('c-sur', 'Empresa Nueva SL', 'ana@empresa.com');
  });

  it('busy deshabilita enviar', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(nombre(), 'Empresa Nueva SL');
    await user.type(correo(), 'ana@empresa.com');
    cambia({ kind: 'invite' }, { view: vistaInvitable, busy: true });
    expect(boton(T.dialogs.invite.submit)).toBeDisabled();
  });

  it('con enlace: desaparece enviar, aparece el aviso, el enlace exacto y el correo con mailto', async () => {
    const user = userEvent.setup();
    const enlace = 'https://bearingworld.test/?invitacion=abc123';
    const { cambia } = abrir();
    await user.type(nombre(), 'EmpresaNueva');
    await user.type(correo(), 'ana@empresa.com');
    await user.selectOptions(circulos(), 'c-sur');
    cambia({ kind: 'invite' }, { view: vistaInvitable, invitationLink: enlace });
    expect(screen.queryByRole('button', { name: T.dialogs.invite.submit })).toBeNull();
    expect(screen.getByText(T.dialogs.invite.ready, { exact: true })).toBeInTheDocument();
    const p = screen.getByTestId('partners-invitation-link');
    expect(p.tagName).toBe('P');
    expect(p.textContent).toBe(enlace);
    const a = screen.getByRole('link', { name: T.dialogs.invite.openMail });
    expect(a).toHaveAttribute('href', invitationMailto('ana@empresa.com', 'EmpresaNueva', 'Sur', enlace));
    expect(boton(T.cancel)).toBeEnabled();
  });

  it('sin enlace no hay aviso ni enlace ni correo', () => {
    abrir();
    expect(screen.queryByTestId('partners-invitation-link')).toBeNull();
    expect(screen.queryByText(T.dialogs.invite.ready)).toBeNull();
    expect(screen.queryByRole('link', { name: T.dialogs.invite.openMail })).toBeNull();
    expect(boton(T.dialogs.invite.submit)).toBeInTheDocument();
  });

  it('el formulario empieza vacío al reabrirlo', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(nombre(), 'Empresa Nueva SL');
    await user.type(correo(), 'ana@empresa.com');
    await user.selectOptions(circulos(), 'c-sur');
    cambia({ kind: 'leave', circle: NORTE }, { view: vistaInvitable });
    cambia({ kind: 'invite' }, { view: vistaInvitable });
    expect(nombre()).toHaveValue('');
    expect(correo()).toHaveValue('');
    expect(circulos()).toHaveValue('c-norte');
  });
});

// -----------------------------------------------------------------------------

describe('proponer una empresa', () => {
  const orgs = () => screen.getByLabelText(T.dialogs.propose.orgLabel);
  // «Nordwälz Lager» ya está en NORTE: no se ofrece.
  const abrir = (circle: CircleCard = NORTE, over: Partial<PartnersDialogsProps> = {}) => montar({ kind: 'propose', circle }, over);

  it('el select ofrece las candidatas que no están ya en el círculo, en su orden, con el orgId como valor, la primera seleccionada', () => {
    abrir();
    expect(orgs().tagName).toBe('SELECT');
    expect(within(orgs()).getAllByRole('option').map((o) => [o.textContent?.trim(), o.getAttribute('value')])).toEqual([
      ['Anadolu Rulman', 'org-anadolu'],
      ['Cuscinetti Padana', 'org-padana'],
    ]);
    expect(orgs()).toHaveValue('org-anadolu');
  });

  it('onPropose recibe el id del círculo y la primera candidata por defecto', async () => {
    const user = userEvent.setup();
    const { onPropose } = abrir();
    await user.click(boton(T.dialogs.propose.submit));
    expect(onPropose).toHaveBeenCalledTimes(1);
    expect(onPropose).toHaveBeenCalledWith('c-norte', 'org-anadolu');
  });

  it('onPropose lleva la candidata elegida', async () => {
    const user = userEvent.setup();
    const { onPropose } = abrir();
    await user.selectOptions(orgs(), 'org-padana');
    await user.click(boton(T.dialogs.propose.submit));
    expect(onPropose).toHaveBeenCalledWith('c-norte', 'org-padana');
  });

  it('el título lleva el nombre del círculo', () => {
    abrir(SUR);
    expect(dialogo(T.dialogs.propose.title('Sur'))).toBeInTheDocument();
  });

  it('sin candidatas posibles enviar está deshabilitado', () => {
    const todas = circulo({
      members: CANDIDATAS.map((c) => miembro({ orgId: c.orgId, name: c.name })),
    });
    abrir(todas);
    expect(boton(T.dialogs.propose.submit)).toBeDisabled();
    expect(within(orgs()).queryAllByRole('option')).toHaveLength(0);
  });

  it('busy deshabilita enviar', () => {
    abrir(NORTE, { busy: true });
    expect(boton(T.dialogs.propose.submit)).toBeDisabled();
  });

  it('la selección empieza en la primera al reabrir con otro círculo', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.selectOptions(orgs(), 'org-padana');
    cambia({ kind: 'propose', circle: SUR });
    expect(orgs()).toHaveValue('org-anadolu');
  });
});

// -----------------------------------------------------------------------------

describe('proponer expulsión', () => {
  it('enseña el nombre de la empresa en partners-expel-org', () => {
    montar({ kind: 'expel', circle: NORTE, member: miembro() });
    const p = screen.getByTestId('partners-expel-org');
    expect(p.tagName).toBe('P');
    expect(p.textContent?.trim()).toBe('Nordwälz Lager');
  });

  it('onExpel recibe el id del círculo y el orgId de la empresa', async () => {
    const user = userEvent.setup();
    const { onExpel } = montar({ kind: 'expel', circle: NORTE, member: miembro() });
    expect(boton(T.dialogs.expel.submit)).toBeEnabled();
    await user.click(boton(T.dialogs.expel.submit));
    expect(onExpel).toHaveBeenCalledTimes(1);
    expect(onExpel).toHaveBeenCalledWith('c-norte', 'org-nordwalz');
  });

  it('busy deshabilita enviar', () => {
    montar({ kind: 'expel', circle: NORTE, member: miembro() }, { busy: true });
    expect(boton(T.dialogs.expel.submit)).toBeDisabled();
  });
});

describe('salir del círculo', () => {
  it('el título lleva el círculo y onLeave recibe su id', async () => {
    const user = userEvent.setup();
    const { onLeave } = montar({ kind: 'leave', circle: SUR });
    expect(dialogo(T.dialogs.leave.title('Sur'))).toBeInTheDocument();
    expect(boton(T.dialogs.leave.submit)).toBeEnabled();
    await user.click(boton(T.dialogs.leave.submit));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave).toHaveBeenCalledWith('c-sur');
  });

  it('busy deshabilita enviar', () => {
    montar({ kind: 'leave', circle: NORTE }, { busy: true });
    expect(boton(T.dialogs.leave.submit)).toBeDisabled();
  });
});

describe('entregar la clave', () => {
  const abrir = (over: Partial<PartnersDialogsProps> = {}) => montar({ kind: 'deliver', delivery: ENTREGA }, over);
  const campo = () => screen.getByLabelText(T.dialogs.deliver.confirmLabel);

  it('el detalle sale en partners-deliver-detail, con la fecha por shortDate', () => {
    abrir();
    const d = screen.getByTestId('partners-deliver-detail');
    expect(d.tagName).toBe('P');
    expect(d.textContent?.trim()).toBe(
      T.dialogs.deliver.detail('Cuscinetti Padana', 'IT', 'Norte', shortDate('2026-11-01T10:00:00Z')),
    );
  });

  it('el campo de confirmación tiene como placeholder el nombre de la empresa y empieza vacío', () => {
    abrir();
    expect(campo()).toHaveAttribute('placeholder', 'Cuscinetti Padana');
    expect(campo()).toHaveValue('');
  });

  it('enviar está deshabilitado hasta escribir el nombre, sin distinguir mayúsculas ni espacios de los bordes', async () => {
    const user = userEvent.setup();
    abrir();
    expect(boton(T.dialogs.deliver.submit)).toBeDisabled();
    await user.type(campo(), 'Cuscinetti');
    expect(boton(T.dialogs.deliver.submit)).toBeDisabled();
    await user.clear(campo());
    await user.type(campo(), '  cuscinetti PADANA ');
    expect(boton(T.dialogs.deliver.submit)).toBeEnabled();
    await user.clear(campo());
    await user.type(campo(), 'Otra Empresa');
    expect(boton(T.dialogs.deliver.submit)).toBeDisabled();
  });

  it('onDeliver recibe el círculo y la empresa de la entrega', async () => {
    const user = userEvent.setup();
    const { onDeliver } = abrir();
    await user.type(campo(), 'Cuscinetti Padana');
    await user.click(boton(T.dialogs.deliver.submit));
    expect(onDeliver).toHaveBeenCalledTimes(1);
    expect(onDeliver).toHaveBeenCalledWith('c-norte', 'org-padana');
  });

  it('busy deshabilita enviar aunque el nombre sea el correcto', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(campo(), 'Cuscinetti Padana');
    cambia({ kind: 'deliver', delivery: ENTREGA }, { busy: true });
    expect(boton(T.dialogs.deliver.submit)).toBeDisabled();
  });

  it('el campo empieza vacío al reabrir con otra empresa', async () => {
    const user = userEvent.setup();
    const { cambia } = abrir();
    await user.type(campo(), 'Cuscinetti Padana');
    cambia({ kind: 'deliver', delivery: { ...ENTREGA, orgId: 'org-2', orgName: 'Łożyska Wschód' } });
    expect(campo()).toHaveValue('');
    expect(boton(T.dialogs.deliver.submit)).toBeDisabled();
  });
});
