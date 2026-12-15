import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PartnersBoard, type PartnersBoardProps } from './PartnersBoard';
import {
  PARTNERS_TEXTS as T,
  shortDate,
  type CircleCard,
  type FormationInvite,
  type KeyDelivery,
  type OpenVote,
  type PartnerRow,
  type PartnersView,
} from '../../lib/partners';

/**
 * CONTRATO DE ACEPTACIÓN · `PartnersBoard` (SOC-01 · Socios, `harness/tasks/SOC-01.json`). Escrito por
 * Claude Sonnet 5.5 antes de la corrida; el Coder no lo ve. Aserta lo que `component_api` fija (roles,
 * `data-testid`, literales de `PARTNERS_TEXTS`, callbacks) y nada de CSS ni de estructura que no fije.
 * Los literales y los formateos se importan de `lib/partners`: no se copian a mano.
 * Ampliación del 6-dic-2026 de Claude Sonnet 5.5 para SOC-01-AVISOS (`harness/tasks/SOC-01-AVISOS.json`):
 * los avisos de círculo (5b) y los pendientes de «Han votado». Los textos de los avisos se copian a mano.
 */

const MI_ORG = 'org-alpha';

function miembro(over: Partial<PartnerRow> = {}): PartnerRow {
  return {
    orgId: 'org-nordwalz',
    name: 'Nordwälz Lager',
    country: 'DE',
    status: 'ACTIVA',
    paymentOk: true,
    since: '2026-03-05T10:00:00Z',
    isMine: false,
    canExpel: false,
    ...over,
  };
}

const YO = miembro({ orgId: MI_ORG, name: 'Rodamientos Ibéricos', country: 'ES', isMine: true });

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
    members: [YO, miembro()],
    canPropose: false,
    canLeave: false,
    ...over,
  };
}

function votacion(over: Partial<OpenVote> = {}): OpenVote {
  return {
    kind: 'ADMISION',
    id: 'v-1',
    circleId: 'c-norte',
    circleName: 'Norte',
    orgName: 'Cuscinetti Padana',
    proposedByOrgName: 'Nordwälz Lager',
    votedOrgNames: ['Rodamientos Ibéricos', 'Nordwälz Lager'],
    myOrgVoted: false,
    canVote: false,
    ...over,
  };
}

const FORMACION: FormationInvite = { circleId: 'c-sur', circleName: 'Sur', proposedByOrgName: 'Kullager Gamma AB' };
const ENTREGA: KeyDelivery = {
  circleId: 'c-norte',
  circleName: 'Norte',
  orgId: 'org-padana',
  orgName: 'Cuscinetti Padana',
  orgCountry: 'IT',
  admittedAt: '2026-11-01T10:00:00Z',
};

function vista(over: Partial<PartnersView> = {}): PartnersView {
  return {
    isAdmin: true,
    myOrgId: MI_ORG,
    keyNotices: [],
    formations: [],
    keyDeliveries: [],
    votes: [],
    circles: [],
    candidates: [],
    ...over,
  };
}

function montar(view: PartnersView, over: Partial<PartnersBoardProps> = {}) {
  const fns = {
    onCreate: vi.fn(),
    onInvite: vi.fn(),
    onAcceptFormation: vi.fn(),
    onDeclineFormation: vi.fn(),
    onDeliverKey: vi.fn(),
    onVote: vi.fn(),
    onPropose: vi.fn(),
    onLeave: vi.fn(),
    onExpel: vi.fn(),
  };
  const props: PartnersBoardProps = { view, myOrgName: 'Rodamientos Ibéricos', busy: false, ...fns, ...over };
  const r = render(<PartnersBoard {...props} />);
  return { ...fns, ...r };
}

/** Todo lo que un ADMIN puede tocar, con diez botones de acción en total. */
function vistaCompleta(): PartnersView {
  return vista({
    keyNotices: ['ana@nordwalz.test recibe la clave del círculo Norte'],
    formations: [FORMACION],
    keyDeliveries: [ENTREGA],
    votes: [votacion({ canVote: true }), votacion({ id: 'v-2', kind: 'EXPULSION', myOrgVoted: true })],
    circles: [
      circulo({
        canPropose: true,
        canLeave: true,
        members: [YO, miembro({ canExpel: true }), miembro({ orgId: 'org-x', name: 'Anadolu Rulman', country: 'TR' })],
      }),
    ],
  });
}

const ancla = () => screen.getByRole('heading', { level: 1, name: T.title });
const boton = (nombre: string) => screen.getByRole('button', { name: nombre });
const sinBoton = (nombre: string) => screen.queryByRole('button', { name: nombre });
const cabeceras = (el: HTMLElement) => within(el).getAllByRole('columnheader').map((h) => (h.textContent ?? '').trim());
const tarjeta = (i = 0) => {
  const t = screen.getAllByTestId('partners-circle')[i];
  if (!t) throw new Error(`no hay tarjeta de círculo ${i}`);
  return t;
};

// -----------------------------------------------------------------------------

describe('cabecera', () => {
  it('eyebrow, h1 y texto de introducción de PARTNERS_TEXTS, en ese orden', () => {
    montar(vista());
    const h1 = screen.getByRole('heading', { level: 1, name: T.title });
    const eyebrow = screen.getByText(T.eyebrow, { exact: true });
    const intro = screen.getByText(T.intro, { exact: true });
    expect(eyebrow.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(h1.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('las secciones salen en su orden: avisos, barra, pendiente, votaciones, círculos', () => {
    montar(vistaCompleta());
    const orden = [
      screen.getByRole('heading', { level: 1, name: T.title }),
      screen.getByTestId('partners-key-notice'),
      boton(T.createCircle),
      screen.getByRole('heading', { level: 2, name: T.pendingTitle }),
      screen.getByRole('heading', { level: 2, name: T.votesTitle }),
      screen.getByRole('heading', { level: 2, name: T.circlesTitle }),
    ];
    for (let i = 0; i < orden.length - 1; i++) {
      expect(orden[i]!.compareDocumentPosition(orden[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe('avisos de clave', () => {
  it('uno por texto, en su orden, con role=status y el testid', () => {
    montar(vista({ keyNotices: ['ana recibe la clave del círculo Norte', 'luis recibe la clave del círculo Sur'] }));
    const avisos = screen.getAllByTestId('partners-key-notice');
    expect(avisos.map((a) => a.textContent?.trim())).toEqual([
      'ana recibe la clave del círculo Norte',
      'luis recibe la clave del círculo Sur',
    ]);
    for (const a of avisos) expect(a).toHaveAttribute('role', 'status');
    expect(screen.getAllByRole('status')).toHaveLength(2);
  });

  it('con la lista vacía no hay ninguno', () => {
    montar(vista());
    expect(ancla()).toBeInTheDocument();
    expect(screen.queryByTestId('partners-key-notice')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('barra de ADMIN', () => {
  it('con isAdmin, «Crear círculo» e «Invitar a una empresa» avisan por callback', async () => {
    const user = userEvent.setup();
    const { onCreate, onInvite } = montar(vista({ circles: [circulo()] }));
    await user.click(boton(T.createCircle));
    expect(onCreate).toHaveBeenCalledTimes(1);
    await user.click(boton(T.inviteCompany));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it('sin isAdmin no existe ninguno de los dos', () => {
    montar(vista({ isAdmin: false, circles: [circulo()] }));
    expect(ancla()).toBeInTheDocument();
    expect(sinBoton(T.createCircle)).toBeNull();
    expect(sinBoton(T.inviteCompany)).toBeNull();
  });

  it('«Invitar» está deshabilitado si no hay círculos invitables, y «Crear» no', () => {
    montar(vista({ circles: [circulo({ status: 'SUSPENDIDO' }), circulo({ id: 'd', status: 'DISUELTO' })] }));
    expect(boton(T.inviteCompany)).toBeDisabled();
    expect(boton(T.createCircle)).toBeEnabled();
  });

  it('«Invitar» se habilita con un círculo ACTIVO en el que mi empresa está ACTIVA', () => {
    montar(vista({ circles: [circulo()] }));
    expect(boton(T.inviteCompany)).toBeEnabled();
  });
});

describe('pendiente de ti', () => {
  it('formación: texto de formationText con mi empresa y botones Aceptar y Rechazar con el id del círculo', async () => {
    const user = userEvent.setup();
    const { onAcceptFormation, onDeclineFormation } = montar(vista({ formations: [FORMACION] }), {
      myOrgName: 'Nordwälz Lager',
    });
    expect(screen.getByRole('region', { name: T.pendingTitle })).toBeInTheDocument();
    const f = screen.getByTestId('partners-formation');
    expect(f).toHaveTextContent(T.formationText('Kullager Gamma AB', 'Sur', 'Nordwälz Lager'));
    await user.click(within(f).getByRole('button', { name: T.accept }));
    expect(onAcceptFormation).toHaveBeenCalledWith('c-sur');
    await user.click(within(f).getByRole('button', { name: T.decline }));
    expect(onDeclineFormation).toHaveBeenCalledWith('c-sur');
  });

  it('sin isAdmin la formación se ve pero sin botones', () => {
    montar(vista({ isAdmin: false, formations: [FORMACION] }));
    expect(screen.getByTestId('partners-formation')).toHaveTextContent(T.formationText('Kullager Gamma AB', 'Sur', 'Rodamientos Ibéricos'));
    expect(sinBoton(T.accept)).toBeNull();
    expect(sinBoton(T.decline)).toBeNull();
  });

  it('entrega de clave: texto, botón con su nombre y callback con el objeto tal cual', async () => {
    const user = userEvent.setup();
    const { onDeliverKey } = montar(vista({ keyDeliveries: [ENTREGA] }));
    const d = screen.getByTestId('partners-key-delivery');
    expect(d).toHaveTextContent(T.keyDeliveryText('Cuscinetti Padana', 'Norte'));
    await user.click(within(d).getByRole('button', { name: T.keyDeliveryButton('Norte', 'Cuscinetti Padana') }));
    expect(onDeliverKey).toHaveBeenCalledTimes(1);
    expect(onDeliverKey.mock.calls[0]![0]).toBe(ENTREGA);
  });

  it('primero las formaciones y después las entregas, cada una en su orden', () => {
    const otra: FormationInvite = { circleId: 'c-este', circleName: 'Este', proposedByOrgName: 'Anadolu Rulman' };
    const entrega2: KeyDelivery = { ...ENTREGA, orgId: 'org-2', orgName: 'Łożyska Wschód' };
    montar(vista({ formations: [FORMACION, otra], keyDeliveries: [ENTREGA, entrega2] }));
    const orden = [...document.querySelectorAll('[data-testid="partners-formation"],[data-testid="partners-key-delivery"]')];
    expect(orden.map((e) => e.getAttribute('data-testid'))).toEqual([
      'partners-formation',
      'partners-formation',
      'partners-key-delivery',
      'partners-key-delivery',
    ]);
    expect(orden[0]).toHaveTextContent('Sur');
    expect(orden[1]).toHaveTextContent('Este');
    expect(orden[2]).toHaveTextContent('Cuscinetti Padana');
    expect(orden[3]).toHaveTextContent('Łożyska Wschód');
  });

  it('solo con entregas, la sección también existe', () => {
    montar(vista({ keyDeliveries: [ENTREGA] }));
    expect(screen.getByRole('heading', { level: 2, name: T.pendingTitle })).toBeInTheDocument();
    expect(screen.queryByTestId('partners-formation')).toBeNull();
  });

  it('sin formaciones ni entregas no hay sección', () => {
    montar(vista({ circles: [circulo()] }));
    expect(screen.getByRole('heading', { level: 2, name: T.circlesTitle })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: T.pendingTitle })).toBeNull();
    expect(screen.queryByTestId('partners-formation')).toBeNull();
    expect(screen.queryByTestId('partners-key-delivery')).toBeNull();
  });
});

describe('votaciones abiertas', () => {
  it('sin votaciones no hay sección ni tabla de votos', () => {
    montar(vista({ circles: [circulo()] }));
    expect(screen.getByRole('heading', { level: 2, name: T.circlesTitle })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: T.votesTitle })).toBeNull();
    expect(screen.queryByTestId('partners-vote-row')).toBeNull();
  });

  it('un ADMIN ve las seis columnas, un no ADMIN las cinco primeras (sin «Tu voto»)', () => {
    const { unmount } = montar(vista({ votes: [votacion()] }));
    expect(cabeceras(screen.getByRole('region', { name: T.votesTitle }))).toEqual([...T.votesColumns]);
    unmount();
    montar(vista({ isAdmin: false, votes: [votacion()] }));
    expect(cabeceras(screen.getByRole('region', { name: T.votesTitle }))).toEqual(T.votesColumns.slice(0, -1));
  });

  it('una fila por votación, en su orden, con tipo, empresa, círculo y quien propone', () => {
    montar(
      vista({
        votes: [votacion(), votacion({ id: 'v-2', kind: 'EXPULSION', orgName: 'Anadolu Rulman', circleName: 'Sur', proposedByOrgName: 'Kullager Gamma AB' })],
      }),
    );
    const filas = screen.getAllByTestId('partners-vote-row');
    expect(filas).toHaveLength(2);
    const celdas = (i: number) => within(filas[i]!).getAllByRole('cell').map((c) => (c.textContent ?? '').trim());
    expect(celdas(0).slice(0, 4)).toEqual([T.voteKind.ADMISION, 'Cuscinetti Padana', 'Norte', 'Nordwälz Lager']);
    expect(celdas(1).slice(0, 4)).toEqual([T.voteKind.EXPULSION, 'Anadolu Rulman', 'Sur', 'Kullager Gamma AB']);
  });

  it('«Han votado»: un chip por empresa, en su orden', () => {
    montar(vista({ votes: [votacion({ votedOrgNames: ['Rodamientos Ibéricos', 'Nordwälz Lager', 'Anadolu Rulman'] })] }));
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(within(celda).getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual([
      'Rodamientos Ibéricos',
      'Nordwälz Lager',
      'Anadolu Rulman',
    ]);
  });

  it('si nadie ha votado, «—» y ninguna lista', () => {
    montar(vista({ votes: [votacion({ votedOrgNames: [] })] }));
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(celda).toHaveTextContent(T.none);
    expect(within(celda).queryByRole('list')).toBeNull();
    expect(within(celda).queryByRole('listitem')).toBeNull();
  });

  it('«Han votado»: los que votaron y después los que faltan, en la misma lista y cada grupo en su orden', () => {
    montar(
      vista({
        votes: [
          votacion({
            votedOrgNames: ['Rodamientos Ibéricos', 'Nordwälz Lager'],
            pendingOrgNames: ['Anadolu Rulman', 'Kullager Gamma AB'],
          }),
        ],
      }),
    );
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(within(celda).getAllByRole('list')).toHaveLength(1);
    expect(within(celda).getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual([
      'Rodamientos Ibéricos',
      'Nordwälz Lager',
      'Anadolu Rulman',
      'Kullager Gamma AB',
    ]);
    expect(celda).not.toHaveTextContent(T.none);
  });

  it('«Han votado»: nadie ha votado pero faltan empresas → solo los pendientes, sin «—»', () => {
    montar(vista({ votes: [votacion({ votedOrgNames: [], pendingOrgNames: ['Anadolu Rulman'] })] }));
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(within(celda).getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual(['Anadolu Rulman']);
    expect(celda).not.toHaveTextContent(T.none);
  });

  it('«Han votado»: con votados y pendientes vacíos sale «—» y ninguna lista', () => {
    montar(vista({ votes: [votacion({ votedOrgNames: [], pendingOrgNames: [] })] }));
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(celda.textContent?.trim()).toBe(T.none);
    expect(within(celda).queryByRole('list')).toBeNull();
    expect(within(celda).queryByRole('listitem')).toBeNull();
  });

  it('«Han votado»: sin pendingOrgNames en la votación, solo los que votaron', () => {
    montar(vista({ votes: [votacion({ votedOrgNames: ['Nordwälz Lager'] })] }));
    const celda = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')[4]!;
    expect(within(celda).getAllByRole('listitem')).toHaveLength(1);
  });

  it('«Tu voto»: Votado si mi empresa ya votó, y sin botones', () => {
    montar(vista({ votes: [votacion({ myOrgVoted: true, canVote: true })] }));
    const celdas = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell');
    expect(celdas).toHaveLength(6);
    expect(celdas[5]!.textContent?.trim()).toBe(T.voted);
    expect(sinBoton(T.voteYes)).toBeNull();
    expect(sinBoton(T.voteNo)).toBeNull();
  });

  it('«Tu voto»: con canVote, «Votar sí» y «Votar no» avisan con la votación y el sentido', async () => {
    const user = userEvent.setup();
    const v = votacion({ canVote: true });
    const { onVote } = montar(vista({ votes: [v] }));
    await user.click(boton(T.voteYes));
    expect(onVote).toHaveBeenLastCalledWith(v, true);
    await user.click(boton(T.voteNo));
    expect(onVote).toHaveBeenLastCalledWith(v, false);
    expect(onVote).toHaveBeenCalledTimes(2);
    expect(onVote.mock.calls[0]![0]).toBe(v);
  });

  it('«Tu voto»: ni votó ni puede votar → «—»', () => {
    montar(vista({ votes: [votacion({ canVote: false, myOrgVoted: false })] }));
    const celdas = within(screen.getByTestId('partners-vote-row')).getAllByRole('cell');
    expect(celdas[5]!.textContent?.trim()).toBe(T.none);
    expect(sinBoton(T.voteYes)).toBeNull();
  });

  it('sin isAdmin la fila no tiene celda de «Tu voto» ni botones aunque canVote venga a true', () => {
    montar(vista({ isAdmin: false, votes: [votacion({ canVote: true })] }));
    expect(within(screen.getByTestId('partners-vote-row')).getAllByRole('cell')).toHaveLength(5);
    expect(sinBoton(T.voteYes)).toBeNull();
    expect(sinBoton(T.voteNo)).toBeNull();
    expect(screen.queryByText(T.voted)).toBeNull();
  });

  it('la nota va DESPUÉS de la tabla', () => {
    montar(vista({ votes: [votacion()] }));
    const region = screen.getByRole('region', { name: T.votesTitle });
    const nota = within(region).getByText(T.votesNote, { exact: true });
    const tabla = within(region).getByRole('table');
    expect(tabla.compareDocumentPosition(nota) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('NUNCA se pinta el sentido de un voto, ni aunque el objeto traiga un campo de más', () => {
    const conSentido = { ...votacion({ votedOrgNames: ['Nordwälz Lager'] }), vote: 'SI', votes: { 'Nordwälz Lager': 'NO' }, sentido: 'NO' };
    montar(vista({ votes: [conSentido as unknown as OpenVote] }));
    const fila = screen.getByTestId('partners-vote-row');
    expect(within(fila).getAllByRole('listitem')).toHaveLength(1);
    expect(fila.textContent).not.toMatch(/\b(SI|NO|sí|no)\b/);
    expect(fila.textContent).not.toMatch(/✓|✗|👍|👎/);
  });
});

describe('avisos de círculo', () => {
  const AVISOS = [
    '05/12/2026 · Anadolu Rulman ha rechazado entrar en «Norte».',
    '03/12/2026 · «Sur» se ha disuelto.',
    '01/12/2026 · Kullager Gamma AB ha rechazado entrar en «Este».',
  ];

  it('con avisos: sección con su h2 y un partners-circle-notice por texto, en su orden y tal cual', () => {
    montar(vista({ circleNotices: AVISOS }));
    expect(screen.getByRole('heading', { level: 2, name: 'Avisos de tus círculos' })).toBeInTheDocument();
    expect(T.circleNoticesTitle).toBe('Avisos de tus círculos');
    const region = screen.getByRole('region', { name: 'Avisos de tus círculos' });
    const items = within(region).getAllByTestId('partners-circle-notice');
    expect(items.map((i) => i.textContent?.trim())).toEqual(AVISOS);
    expect(screen.getAllByTestId('partners-circle-notice')).toHaveLength(3);
    for (const i of items) expect(i.tagName).toBe('LI');
    expect(within(region).getByRole('list')).toBeInTheDocument();
  });

  it('un único aviso también sale', () => {
    montar(vista({ circleNotices: [AVISOS[0]!] }));
    expect(screen.getAllByTestId('partners-circle-notice')).toHaveLength(1);
  });

  it('con la lista vacía la sección no existe', () => {
    montar(vista({ circleNotices: [] }));
    expect(ancla()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Avisos de tus círculos' })).toBeNull();
    expect(screen.queryByTestId('partners-circle-notice')).toBeNull();
  });

  it('con el campo ausente la sección no existe', () => {
    const v = vista();
    expect(v.circleNotices).toBeUndefined();
    montar(v);
    expect(ancla()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Avisos de tus círculos' })).toBeNull();
    expect(screen.queryByTestId('partners-circle-notice')).toBeNull();
  });

  it('son informativos: ni botones ni enlaces ni role=status', () => {
    montar(vista({ circleNotices: AVISOS }));
    const region = screen.getByRole('region', { name: 'Avisos de tus círculos' });
    expect(within(region).queryByRole('button')).toBeNull();
    expect(within(region).queryByRole('link')).toBeNull();
    expect(within(region).queryByRole('status')).toBeNull();
    for (const i of screen.getAllByTestId('partners-circle-notice')) {
      expect(i).not.toHaveAttribute('role', 'status');
      expect(i.querySelector('button, a, [role="status"]')).toBeNull();
    }
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('no se confunden con los avisos de clave: cada tipo en su testid', () => {
    montar(vista({ keyNotices: ['ana recibe la clave del círculo Norte'], circleNotices: AVISOS }));
    expect(screen.getAllByTestId('partners-key-notice')).toHaveLength(1);
    expect(screen.getAllByTestId('partners-circle-notice')).toHaveLength(3);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('el EDITOR también los ve si llegan en la vista: el componente no filtra por isAdmin', () => {
    montar(vista({ isAdmin: false, circleNotices: AVISOS }));
    expect(screen.getByRole('heading', { level: 2, name: 'Avisos de tus círculos' })).toBeInTheDocument();
    expect(screen.getAllByTestId('partners-circle-notice').map((i) => i.textContent?.trim())).toEqual(AVISOS);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('ocupado no los toca: siguen ahí y los botones del resto siguen deshabilitados', () => {
    montar({ ...vistaCompleta(), circleNotices: AVISOS }, { busy: true });
    expect(screen.getAllByTestId('partners-circle-notice')).toHaveLength(3);
    const botones = screen.getAllByRole('button');
    expect(botones).toHaveLength(10);
    for (const b of botones) expect(b).toBeDisabled();
  });

  it('van al final, después de «Tus círculos» (PO, 15-dic-2026)', () => {
    montar({ ...vistaCompleta(), circleNotices: AVISOS });
    const orden = [
      screen.getByRole('heading', { level: 2, name: T.votesTitle }),
      screen.getByRole('heading', { level: 2, name: T.circlesTitle }),
      screen.getByRole('heading', { level: 2, name: 'Avisos de tus círculos' }),
    ];
    for (let i = 0; i < orden.length - 1; i++) {
      expect(orden[i]!.compareDocumentPosition(orden[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    const ultimaTarjeta = screen.getAllByTestId('partners-circle').at(-1)!;
    const primerAviso = screen.getAllByTestId('partners-circle-notice')[0]!;
    expect(ultimaTarjeta.compareDocumentPosition(primerAviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('la marca de los avisos es Bearingworld.io, no Ringworld', () => {
    montar(vista({ circleNotices: AVISOS }));
    expect(document.body.textContent).not.toMatch(/\b(Ringworld|Rinworld)\b/i);
  });
});

describe('tus círculos', () => {
  it('siempre existe la sección; sin círculos, el texto de «no estás en ninguno»', () => {
    montar(vista());
    expect(screen.getByRole('region', { name: T.circlesTitle })).toBeInTheDocument();
    expect(screen.getByText(T.noCircles, { exact: true })).toBeInTheDocument();
    expect(screen.queryByTestId('partners-circle')).toBeNull();
  });

  it('con círculos no sale el texto de «ninguno»; una tarjeta por círculo, en su orden, con su nombre en un h3', () => {
    montar(vista({ circles: [circulo(), circulo({ id: 'c-sur', name: 'Sur', status: 'FORMANDOSE', expiresAt: '2026-12-30T00:00:00Z' })] }));
    expect(screen.queryByText(T.noCircles)).toBeNull();
    const t = screen.getAllByTestId('partners-circle');
    expect(t).toHaveLength(2);
    expect(within(t[0]!).getByRole('heading', { level: 3, name: 'Norte' })).toBeInTheDocument();
    expect(within(t[1]!).getByRole('heading', { level: 3, name: 'Sur' })).toBeInTheDocument();
    expect(t[0]).toHaveAccessibleName('Norte');
  });

  it.each([
    ['ACTIVO', () => T.circleSince(shortDate('2026-10-03T09:00:00Z'), 2)],
    ['SUSPENDIDO', () => T.circleSince(shortDate('2026-10-03T09:00:00Z'), 2)],
    ['FORMANDOSE', () => T.circleForming('Kullager Gamma AB', shortDate('2026-12-30T00:00:00Z'))],
    ['DISUELTO', () => T.circleDissolved(shortDate('2026-10-03T09:00:00Z'))],
  ] as const)('la línea meta de un círculo %s', (status, meta) => {
    montar(vista({ circles: [circulo({ status, expiresAt: '2026-12-30T00:00:00Z', proposedByOrgName: 'Kullager Gamma AB' })] }));
    expect(tarjeta()).toHaveTextContent(meta());
  });

  it('la meta de ACTIVO usa el singular con una sola empresa', () => {
    montar(vista({ circles: [circulo({ activeCount: 1 })] }));
    expect(tarjeta()).toHaveTextContent(T.circleSince(shortDate('2026-10-03T09:00:00Z'), 1));
  });

  it.each(['FORMANDOSE', 'ACTIVO', 'SUSPENDIDO', 'DISUELTO'] as const)('badge de estado de un círculo %s', (status) => {
    montar(vista({ circles: [circulo({ status, expiresAt: '2026-12-30T00:00:00Z' })] }));
    expect(within(tarjeta()).getByText(T.circleStatus[status], { exact: true })).toBeInTheDocument();
  });

  it('suscripción al día: ACTIVO, mi empresa ACTIVA, paid_until y pago al día', () => {
    montar(vista({ circles: [circulo()] }));
    expect(within(tarjeta()).getByText(T.myPaidUntil(shortDate('2027-05-20T00:00:00Z')), { exact: true })).toBeInTheDocument();
    expect(within(tarjeta()).queryByText(T.myUnpaid)).toBeNull();
  });

  it('suscripción no al día: sin paid_until', () => {
    montar(vista({ circles: [circulo({ myPaidUntil: null })] }));
    expect(within(tarjeta()).getByText(T.myUnpaid, { exact: true })).toBeInTheDocument();
    expect(within(tarjeta()).queryByText(/hasta/)).toBeNull();
  });

  it('suscripción no al día: con paid_until pero mi fila con paymentOk false (SUSPENDIDO)', () => {
    montar(vista({ circles: [circulo({ status: 'SUSPENDIDO', members: [{ ...YO, paymentOk: false }, miembro()] })] }));
    expect(within(tarjeta()).getByText(T.myUnpaid, { exact: true })).toBeInTheDocument();
    expect(within(tarjeta()).queryByText(T.myPaidUntil(shortDate('2027-05-20T00:00:00Z')))).toBeNull();
  });

  it('suscripción: ausente en FORMANDOSE, en DISUELTO y si mi empresa no está ACTIVA', () => {
    montar(
      vista({
        circles: [
          circulo({ id: 'a', name: 'Formándose', status: 'FORMANDOSE' }),
          circulo({ id: 'b', name: 'Disuelto', status: 'DISUELTO' }),
          circulo({ id: 'c', name: 'Propuesta', myStatus: 'PROPUESTA' }),
        ],
      }),
    );
    expect(screen.getAllByTestId('partners-circle')).toHaveLength(3);
    for (const t of screen.getAllByTestId('partners-circle')) {
      expect(within(t).queryByText(T.myUnpaid)).toBeNull();
      expect(within(t).queryByText(/Tu suscripción/)).toBeNull();
    }
  });

  it('«Proponer una empresa» y «Salir del círculo» salen solo con canPropose y canLeave, y avisan con el círculo', async () => {
    const user = userEvent.setup();
    const c = circulo({ canPropose: true, canLeave: true });
    const { onPropose, onLeave } = montar(vista({ circles: [c] }));
    await user.click(within(tarjeta()).getByRole('button', { name: T.proposeCompany }));
    expect(onPropose).toHaveBeenCalledTimes(1);
    expect(onPropose.mock.calls[0]![0]).toBe(c);
    await user.click(within(tarjeta()).getByRole('button', { name: T.leaveCircle }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0]![0]).toBe(c);
  });

  it('cada acción es independiente: solo canLeave → solo «Salir»; solo canPropose → solo «Proponer»', () => {
    const { unmount } = montar(vista({ circles: [circulo({ canLeave: true })] }));
    expect(within(tarjeta()).getByRole('button', { name: T.leaveCircle })).toBeInTheDocument();
    expect(within(tarjeta()).queryByRole('button', { name: T.proposeCompany })).toBeNull();
    unmount();
    montar(vista({ circles: [circulo({ canPropose: true })] }));
    expect(within(tarjeta()).getByRole('button', { name: T.proposeCompany })).toBeInTheDocument();
    expect(within(tarjeta()).queryByRole('button', { name: T.leaveCircle })).toBeNull();
  });

  it('con los dos can* a false, la tarjeta no tiene botones', () => {
    montar(vista({ circles: [circulo()] }));
    expect(within(tarjeta()).getByRole('heading', { level: 3, name: 'Norte' })).toBeInTheDocument();
    expect(within(tarjeta()).queryByRole('button')).toBeNull();
  });

  it('un círculo DISUELTO no tiene tabla de empresas', () => {
    montar(vista({ circles: [circulo({ status: 'DISUELTO' })] }));
    expect(tarjeta()).toHaveTextContent(T.circleDissolved(shortDate('2026-10-03T09:00:00Z')));
    expect(within(tarjeta()).queryByRole('table')).toBeNull();
    expect(within(tarjeta()).queryByTestId('partners-member-row')).toBeNull();
  });
});

describe('tabla de empresas de un círculo', () => {
  it('un ADMIN ve las seis columnas (la última vacía); un no ADMIN, las cinco primeras', () => {
    const { unmount } = montar(vista({ circles: [circulo()] }));
    expect(cabeceras(within(tarjeta()).getByRole('table'))).toEqual([...T.membersColumns]);
    unmount();
    montar(vista({ isAdmin: false, circles: [circulo()] }));
    expect(cabeceras(within(tarjeta()).getByRole('table'))).toEqual(T.membersColumns.slice(0, -1));
  });

  it('una fila por empresa, en su orden', () => {
    montar(vista({ circles: [circulo({ members: [YO, miembro(), miembro({ orgId: 'o3', name: 'Anadolu Rulman' })] })] }));
    const filas = within(tarjeta()).getAllByTestId('partners-member-row');
    expect(filas).toHaveLength(3);
    expect(filas[0]).toHaveTextContent('Rodamientos Ibéricos');
    expect(filas[1]).toHaveTextContent('Nordwälz Lager');
    expect(filas[2]).toHaveTextContent('Anadolu Rulman');
  });

  it('mi empresa lleva el sufijo «(tu empresa)»; las demás no', () => {
    montar(vista({ circles: [circulo()] }));
    const [mia, otra] = within(tarjeta()).getAllByTestId('partners-member-row');
    expect(within(mia!).getByText(T.myOrgSuffix.trim(), { exact: true })).toBeInTheDocument();
    expect(mia).toHaveTextContent('Rodamientos Ibéricos');
    expect(within(otra!).queryByText(T.myOrgSuffix.trim())).toBeNull();
    expect(otra).not.toHaveTextContent(T.myOrgSuffix.trim());
  });

  it('celdas: país, estado, pago y desde', () => {
    montar(vista({ circles: [circulo({ members: [YO, miembro({ since: '2026-03-05T10:00:00Z' })] })] }));
    const celdas = within(within(tarjeta()).getAllByTestId('partners-member-row')[1]!)
      .getAllByRole('cell')
      .map((c) => (c.textContent ?? '').trim());
    expect(celdas).toHaveLength(6);
    expect(celdas[0]).toContain('Nordwälz Lager');
    expect(celdas.slice(1, 5)).toEqual(['DE', T.memberStatus.ACTIVA, T.paymentOk, shortDate('2026-03-05T10:00:00Z')]);
  });

  it('pago: null → «—», true → «Al día», false → «Suspendida · pago pendiente»', () => {
    montar(
      vista({
        circles: [
          circulo({
            members: [
              YO,
              miembro({ orgId: 'p', name: 'Propuesta SL', status: 'PROPUESTA', paymentOk: null, since: null }),
              miembro({ orgId: 'q', name: 'Impagada SA', paymentOk: false }),
            ],
          }),
        ],
      }),
    );
    const pago = (i: number) => within(within(tarjeta()).getAllByTestId('partners-member-row')[i]!).getAllByRole('cell')[3]!.textContent?.trim();
    expect(pago(0)).toBe(T.paymentOk);
    expect(pago(1)).toBe(T.none);
    expect(pago(2)).toBe(T.paymentPending);
    const prop = within(within(tarjeta()).getAllByTestId('partners-member-row')[1]!).getAllByRole('cell');
    expect(prop[2]!.textContent?.trim()).toBe(T.memberStatus.PROPUESTA);
    expect(prop[4]!.textContent?.trim()).toBe(T.none);
  });

  it('la última columna de un ADMIN: «Proponer expulsión» solo si canExpel, y avisa con círculo y fila', async () => {
    const user = userEvent.setup();
    const expulsable = miembro({ canExpel: true });
    const c = circulo({ members: [YO, expulsable, miembro({ orgId: 'o3', name: 'Anadolu Rulman' })] });
    const { onExpel } = montar(vista({ circles: [c] }));
    const filas = within(tarjeta()).getAllByTestId('partners-member-row');
    expect(within(filas[0]!).queryByRole('button')).toBeNull();
    expect(within(filas[2]!).queryByRole('button')).toBeNull();
    expect(within(filas[0]!).getAllByRole('cell')[5]!.textContent?.trim()).toBe('');
    await user.click(within(filas[1]!).getByRole('button', { name: T.proposeExpulsion }));
    expect(onExpel).toHaveBeenCalledTimes(1);
    expect(onExpel.mock.calls[0]![0]).toBe(c);
    expect(onExpel.mock.calls[0]![1]).toBe(expulsable);
  });

  it('sin isAdmin no hay columna de expulsión ni botón aunque canExpel venga a true', () => {
    montar(vista({ isAdmin: false, circles: [circulo({ members: [YO, miembro({ canExpel: true })] })] }));
    const filas = within(tarjeta()).getAllByTestId('partners-member-row');
    expect(filas).toHaveLength(2);
    expect(within(filas[1]!).getAllByRole('cell')).toHaveLength(5);
    expect(sinBoton(T.proposeExpulsion)).toBeNull();
  });
});

describe('lo que ve cualquier miembro (EDITOR)', () => {
  it('ve círculos, estado, empresas y pago, y ningún botón', () => {
    const editor = vista({
      isAdmin: false,
      keyNotices: [],
      formations: [FORMACION],
      keyDeliveries: [],
      votes: [votacion({ canVote: true })],
      circles: [circulo({ members: [YO, miembro({ canExpel: true })] })],
    });
    montar(editor);
    expect(screen.getByRole('heading', { level: 3, name: 'Norte' })).toBeInTheDocument();
    expect(within(tarjeta()).getAllByTestId('partners-member-row')).toHaveLength(2);
    expect(within(tarjeta()).getByText(T.myPaidUntil(shortDate('2027-05-20T00:00:00Z')))).toBeInTheDocument();
    expect(screen.getByTestId('partners-formation')).toBeInTheDocument();
    expect(screen.getByTestId('partners-vote-row')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('ocupado', () => {
  it('sin busy hay diez botones de acción y todos habilitados', () => {
    montar(vistaCompleta());
    const botones = screen.getAllByRole('button');
    expect(botones).toHaveLength(10);
    for (const b of botones) expect(b).toBeEnabled();
  });

  it('con busy, TODOS los botones de acción están deshabilitados', () => {
    montar(vistaCompleta(), { busy: true });
    const botones = screen.getAllByRole('button');
    expect(botones).toHaveLength(10);
    for (const b of botones) expect(b).toBeDisabled();
  });

  it('con busy, un clic no avisa', async () => {
    const user = userEvent.setup();
    const { onCreate, onVote } = montar(vistaCompleta(), { busy: true });
    await user.click(boton(T.createCircle));
    await user.click(boton(T.voteYes));
    expect(onCreate).not.toHaveBeenCalled();
    expect(onVote).not.toHaveBeenCalled();
  });
});

describe('marca', () => {
  it('el texto visible no dice Ringworld ni Rinworld', () => {
    montar(vistaCompleta());
    expect(document.body.textContent).not.toMatch(/\b(Ringworld|Rinworld)\b/i);
    expect(screen.getByText(T.intro, { exact: true })).toHaveTextContent('Bearingworld.io');
  });
});
