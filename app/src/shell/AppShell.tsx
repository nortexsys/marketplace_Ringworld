import { useState, type ReactNode } from 'react';
import { hasForum, initials, type MemberProfile } from '../lib/session';
import { VeraPanel, type VeraAgent } from './VeraPanel';
import styles from './AppShell.module.css';

/** Los ítems y sus iconos, en el orden del shell aprobado; «Socios» (SOC-01) entra tras Inventario (ringworld-v1/README). */
export const NAV_ITEMS = [
  { label: 'Panel', icon: 'ti-layout-dashboard' },
  { label: 'Vendiendo', icon: 'ti-tag' },
  { label: 'Comprando', icon: 'ti-shopping-cart' },
  { label: 'Hilos', icon: 'ti-messages' },
  { label: 'Pedidos', icon: 'ti-file-invoice' },
  { label: 'Inventario', icon: 'ti-package' },
  { label: 'Socios', icon: 'ti-users-group' },
  { label: 'Empresas', icon: 'ti-building' },
  { label: 'Foros', icon: 'ti-notes' },
  { label: 'Contacto', icon: 'ti-headset' },
] as const;

/** Los tres textos de la brand bar, literales del shell aprobado. */
const BRAND_TEXTS = [
  'ZERO KNOWLEDGE ARCHITECTURE · CRYPTOGRAPHIC SECURITY',
  'CONNECT · TRADE · SECURE',
  'INDUSTRIAL INTELLIGENCE NETWORK',
] as const;

/** Si el ítem sale en la navegación de ese perfil: «Foros» solo con permiso de mercado (PO 9-dic-2026, `0097`). */
export function showsNavItem(label: string, profile: Pick<MemberProfile, 'marketAccess'>): boolean {
  return label !== 'Foros' || hasForum(profile);
}

/** El índice del ítem con ese nombre, o 0 (Panel) si no existe. */
export function navIndexOf(label: string): number {
  const i = NAV_ITEMS.findIndex((n) => n.label === label);
  return i === -1 ? 0 : i;
}

interface Props {
  profile: MemberProfile;
  onSignOut: () => void;
  /**
   * Qué ítem está activo, por índice. Va **controlado desde fuera**, y eso es un
   * cambio del día 3: el ítem activo y la pantalla que se pinta son el mismo
   * dato. Con el estado dentro del shell habría dos verdades sobre dónde estás y
   * acabarían separándose. `App` decide qué pantalla va con qué ítem.
   */
  activeNav: number;
  onNavigate: (index: number) => void;
  /**
   * Subtítulo del panel de VERA. Es de la pantalla, no del shell: INV-01 §5 pide
   * "Agente de inventario" y el shell base dice "Agente de búsqueda". Ver F-025.
   */
  veraSubtitle?: string;
  /**
   * Lo que conecta a VERA. **Opcional**: sin esto el panel se monta igual y dice
   * que no está conectada, que es lo que tiene que decir si el cable se suelta.
   * El shell no sabe nada del agente — solo lo deja pasar.
   */
  vera?: VeraAgent;
  /**
   * `Configuración` (pie del menú lateral). **Opcional**: sin esto es el texto de
   * siempre, sin acción; con esto es un botón. El shell no sabe qué hay detrás
   * (hoy `Gestión de invitaciones`, INVT-01, y solo para el ADMIN): quien lo monta
   * decide si lo pasa.
   */
  onOpenSettings?: () => void;
  /**
   * `Seguridad` (pie del menú lateral, SET-SEC-01). **Opcional**: solo lo pasa quien tiene
   * backup de clave (ADR-001); sin esto no hay entrada. El shell no sabe qué hay detrás.
   */
  onOpenSecurity?: () => void;
  /** Integraciones (4B.2), en el pie del menú lateral. La ve toda la empresa; gestionarla es del ADMIN. */
  onOpenIntegrations?: () => void;
  /**
   * Contadores junto a un ítem del menú, por etiqueta (`add-purchase-orders`: el aviso de Pedidos, §10 Q-4). Solo
   * se pinta un número mayor que cero.
   */
  navCounts?: Readonly<Partial<Record<string, number>>>;
  /**
   * Una banda por encima del contenido, en cualquier pantalla (AVISO-CAD, 4B.3: el aviso de caducidad). **Opcional**:
   * el shell no sabe qué hay dentro ni de dónde sale; quien lo monta decide si lo pasa.
   */
  notice?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  profile,
  onSignOut,
  activeNav,
  onNavigate,
  veraSubtitle,
  vera,
  onOpenSettings,
  onOpenSecurity,
  onOpenIntegrations,
  navCounts,
  notice,
  children,
}: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const active = activeNav;
  const setActive = onNavigate;

  const toggleSidebar = () => setSidebarOpen((o) => !o);
  const userName = profile.fullName ?? profile.email;

  return (
    <div className={styles.bwshell}>
      <div className={styles.bwbrand}>
        {BRAND_TEXTS.map((t) => (
          <div key={t}>{t}</div>
        ))}
      </div>

      <div className={styles.bwnav}>
        <button className={styles.bwhbg} onClick={toggleSidebar} aria-label="Abrir menú">
          <span />
          <span />
          <span />
        </button>
        <img className={styles.bwnavlogo} src="/intentologo.png" alt="Bearingworld.io" />
        <div className={styles.bwnavdiv} />
        <nav className={styles.bwnavitems} aria-label="Navegación principal">
          {NAV_ITEMS.map((item, i) => !showsNavItem(item.label, profile) ? null : (
            <button
              key={item.label}
              className={`${styles.bwnavitem} ${i === active ? styles.act : ''}`}
              aria-current={i === active ? 'page' : undefined}
              onClick={() => setActive(i)}
            >
              {item.label}
              {(navCounts?.[item.label] ?? 0) > 0 && (
                <span className={styles.navcount} data-testid={`nav-count-${item.label}`}>
                  {navCounts?.[item.label]}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className={styles.bwnavright}>
          <div className={styles.bwnavuser}>
            <div className={styles.bwnavco} data-testid="nav-org">
              {profile.orgName}
            </div>
            <div className={styles.bwnavun} data-testid="nav-user">
              {userName}
            </div>
          </div>
          <button className={styles.bwnavsout} onClick={onSignOut}>
            Cerrar sesión
          </button>
        </div>
      </div>

      <div className={styles.bwmain}>
        <button
          className={`${styles.bwsbo} ${sidebarOpen ? styles.open : ''}`}
          onClick={toggleSidebar}
          aria-hidden={!sidebarOpen}
          tabIndex={-1}
        />

        <aside
          className={`${styles.bwsb} ${sidebarOpen ? styles.open : ''}`}
          aria-label="Menú lateral"
        >
          <div className={styles.bwsbh}>
            <button className={styles.bwsbx} onClick={toggleSidebar} aria-label="Cerrar menú">
              ×
            </button>
          </div>
          <nav className={styles.bwsbnav} aria-label="Navegación lateral">
            {NAV_ITEMS.map((item, i) => !showsNavItem(item.label, profile) ? null : (
              <button
                key={item.label}
                className={`${styles.bwsbitem} ${i === active ? styles.act : ''}`}
                aria-current={i === active ? 'page' : undefined}
                onClick={() => setActive(i)}
              >
                <i className={`ti ${item.icon}`} />
                {item.label}
                {(navCounts?.[item.label] ?? 0) > 0 && (
                  <span className={styles.navcount}>{navCounts?.[item.label]}</span>
                )}
              </button>
            ))}
          </nav>
          <div className={styles.bwsbft}>
            {onOpenSecurity ? (
              <button
                type="button"
                className={`${styles.bwsbset} ${styles.bwsbsetBtn}`}
                onClick={() => {
                  setSidebarOpen(false);
                  onOpenSecurity();
                }}
              >
                <i className="ti ti-shield-lock" aria-hidden="true" />
                Seguridad
              </button>
            ) : null}
            {onOpenIntegrations ? (
              <button
                type="button"
                className={`${styles.bwsbset} ${styles.bwsbsetBtn}`}
                onClick={() => {
                  setSidebarOpen(false);
                  onOpenIntegrations();
                }}
              >
                <i className="ti ti-plug" aria-hidden="true" />
                Integraciones
              </button>
            ) : null}
            {onOpenSettings ? (
              <button
                type="button"
                className={`${styles.bwsbset} ${styles.bwsbsetBtn}`}
                onClick={() => {
                  setSidebarOpen(false);
                  onOpenSettings();
                }}
              >
                <i className="ti ti-adjustments-horizontal" aria-hidden="true" />
                Configuración
              </button>
            ) : (
              <div className={styles.bwsbset}>
                <i className="ti ti-adjustments-horizontal" />
                Configuración
              </div>
            )}
            <div className={styles.bwsbusr}>
              <div className={styles.bwav}>{initials(profile.fullName, profile.email)}</div>
              <div>
                <div className={styles.bwsbusrn}>{userName}</div>
                <div className={styles.bwsbusro}>{profile.orgName}</div>
              </div>
            </div>
          </div>
        </aside>

        <main className={styles.bwcnt}>
          {notice}
          {children}
        </main>

        <VeraPanel
          {...(veraSubtitle ? { subtitle: veraSubtitle } : {})}
          {...(vera ? { agent: vera } : {})}
        />
      </div>
    </div>
  );
}
