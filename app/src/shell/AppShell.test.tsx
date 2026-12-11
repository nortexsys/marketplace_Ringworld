import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell, navIndexOf } from './AppShell';
import type { MemberProfile } from '../lib/session';

const profile: MemberProfile = {
  id: 'a1000000-0000-4000-8000-00000000000a',
  email: 'alpha@bearingworld.test',
  fullName: 'Alvaro Alpha',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'a1000000-0000-4000-8000-000000000001',
  orgName: 'Rodamientos Ibéricos',
  orgCountry: 'ES',
};

/**
 * El shell pasó a ser controlado en el día 3: quien decide el ítem activo es
 * `App`, porque es el mismo dato que la pantalla que se pinta. Aquí ese estado lo
 * sostiene este envoltorio, para que los tests sigan probando el comportamiento
 * del shell y no el de `App`.
 */
function Harness({ onSignOut }: { onSignOut: () => void }) {
  const [nav, setNav] = useState(0);
  return (
    <AppShell profile={profile} onSignOut={onSignOut} activeNav={nav} onNavigate={setNav}>
      <div>contenido</div>
    </AppShell>
  );
}

function renderShell() {
  const onSignOut = vi.fn();
  render(<Harness onSignOut={onSignOut} />);
  // El shell tiene DOS navegaciones con los mismos diez ítems (barra superior y
  // menú lateral). Toda consulta de ítem se acota a una de las dos, o no es
  // unívoca.
  return {
    onSignOut,
    topNav: screen.getByRole('navigation', { name: 'Navegación principal' }),
    sideNav: screen.getByRole('navigation', { name: 'Navegación lateral' }),
  };
}

describe('AppShell', () => {
  it('pinta la organización y el usuario de la sesión, no datos de ejemplo', () => {
    renderShell();
    expect(screen.getByTestId('nav-org')).toHaveTextContent('Rodamientos Ibéricos');
    expect(screen.getByTestId('nav-user')).toHaveTextContent('Alvaro Alpha');
    // El shell aprobado traía estos dos literales; no deben sobrevivir.
    expect(screen.queryByText('Rodamientos del Sur SL')).not.toBeInTheDocument();
    expect(screen.queryByText('Juan Martínez')).not.toBeInTheDocument();
  });

  it('tiene los diez ítems de nav en el orden del shell aprobado', () => {
    const { topNav } = renderShell();
    const labels = within(topNav)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels).toEqual([
      'Panel',
      'Vendiendo',
      'Comprando',
      'Hilos',
      'Pedidos', // PED-01 (add-purchase-orders 4.1; ringworld-v1/PED-01 · Pedidos v1.0.html): detrás de Hilos
      'Inventario',
      'Socios', // SOC-01 (add-trade-circles 4.1; ringworld-v1/README, PO 3-dic)
      'Empresas',
      'Foros',
      'Contacto',
    ]);
  });

  it('el menú lateral repite los mismos diez ítems', () => {
    const { sideNav } = renderShell();
    expect(within(sideNav).getAllByRole('button')).toHaveLength(10);
  });

  it('arranca con Panel activo', () => {
    const { topNav } = renderShell();
    expect(
      within(topNav).getByRole('button', { name: 'Panel', current: 'page' }),
    ).toBeInTheDocument();
  });

  it('mueve el activo al pulsar otro ítem, y arrastra el del menú lateral', async () => {
    const { topNav, sideNav } = renderShell();
    await userEvent.click(within(topNav).getByRole('button', { name: 'Inventario' }));

    expect(
      within(topNav).getByRole('button', { name: 'Inventario', current: 'page' }),
    ).toBeInTheDocument();
    expect(
      within(topNav).queryByRole('button', { name: 'Panel', current: 'page' }),
    ).not.toBeInTheDocument();
    // Las dos navegaciones son la misma selección: el shell aprobado las
    // sincroniza en setAct().
    expect(
      within(sideNav).getByRole('button', { name: 'Inventario', current: 'page' }),
    ).toBeInTheDocument();
  });

  it('pulsar en el menú lateral también mueve la barra superior', async () => {
    const { topNav, sideNav } = renderShell();
    await userEvent.click(within(sideNav).getByRole('button', { name: 'Hilos' }));
    expect(
      within(topNav).getByRole('button', { name: 'Hilos', current: 'page' }),
    ).toBeInTheDocument();
  });

  it('los tres textos de la brand bar son los literales aprobados', () => {
    renderShell();
    expect(
      screen.getByText('ZERO KNOWLEDGE ARCHITECTURE · CRYPTOGRAPHIC SECURITY'),
    ).toBeInTheDocument();
    expect(screen.getByText('CONNECT · TRADE · SECURE')).toBeInTheDocument();
    expect(screen.getByText('INDUSTRIAL INTELLIGENCE NETWORK')).toBeInTheDocument();
  });

  it('muestra las iniciales del miembro en el avatar', () => {
    renderShell();
    expect(screen.getByText('AA')).toBeInTheDocument();
  });

  it('llama a onSignOut al cerrar sesión', async () => {
    const { onSignOut } = renderShell();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('renderiza el contenido que recibe', () => {
    renderShell();
    expect(screen.getByText('contenido')).toBeInTheDocument();
  });

  /**
   * `App` enruta por estos índices, así que si alguien reordena los diez ítems el
   * mapeo se rompe en silencio. INV-01 va en `Inventario` (índice 4); su spec §2
   * dice "Vendiendo" y es una errata — ver el comentario largo de `App.tsx` y F-025.
   */
  it('navIndexOf resuelve los ítems por nombre y cae en Panel si no existe', () => {
    expect(navIndexOf('Panel')).toBe(0);
    expect(navIndexOf('Vendiendo')).toBe(1);
    expect(navIndexOf('Pedidos')).toBe(4);
    expect(navIndexOf('Inventario')).toBe(5);
    expect(navIndexOf('Pantalla que no existe')).toBe(0);
  });

  it('navCounts pinta un contador junto a «Pedidos» solo si es mayor que cero', () => {
    const base = { profile, onSignOut: vi.fn(), activeNav: 0, onNavigate: vi.fn() };
    const { rerender } = render(
      <AppShell {...base}>
        <div>contenido</div>
      </AppShell>,
    );
    expect(screen.queryByTestId('nav-count-Pedidos')).toBeNull();

    rerender(
      <AppShell {...base} navCounts={{ Pedidos: 0 }}>
        <div>contenido</div>
      </AppShell>,
    );
    expect(screen.queryByTestId('nav-count-Pedidos')).toBeNull();

    rerender(
      <AppShell {...base} navCounts={{ Pedidos: 3 }}>
        <div>contenido</div>
      </AppShell>,
    );
    const contador = screen.getByTestId('nav-count-Pedidos');
    expect(contador).toHaveTextContent('3');
    // Va dentro del ítem «Pedidos» de la barra superior, y solo ahí.
    const topNav = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(topNav).getByRole('button', { name: /^Pedidos/ })).toContainElement(contador);
    expect(screen.queryByTestId('nav-count-Hilos')).toBeNull();

    rerender(
      <AppShell {...base} navCounts={{ Pedidos: 0 }}>
        <div>contenido</div>
      </AppShell>,
    );
    expect(screen.queryByTestId('nav-count-Pedidos')).toBeNull();
  });

  it('navCounts de un ítem no pinta contador en los demás', () => {
    render(
      <AppShell profile={profile} onSignOut={vi.fn()} activeNav={0} onNavigate={vi.fn()} navCounts={{ Pedidos: 2 }}>
        <div>contenido</div>
      </AppShell>,
    );
    expect(screen.getAllByTestId(/^nav-count-/)).toHaveLength(1);
  });

  it('«Configuración» es texto sin acción salvo que quien monta el shell le dé una: entonces es un botón que la dispara', async () => {
    const user = userEvent.setup();
    const onOpenSettings = vi.fn();
    const { rerender } = render(
      <AppShell profile={profile} onSignOut={vi.fn()} activeNav={0} onNavigate={vi.fn()}>
        <div>contenido</div>
      </AppShell>,
    );
    expect(screen.queryByRole('button', { name: 'Configuración' })).toBeNull();

    rerender(
      <AppShell profile={profile} onSignOut={vi.fn()} activeNav={0} onNavigate={vi.fn()} onOpenSettings={onOpenSettings}>
        <div>contenido</div>
      </AppShell>,
    );
    await user.click(screen.getByRole('button', { name: 'Configuración' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });
});
