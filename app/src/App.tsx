import { useCallback, useEffect, useRef, useState } from 'react';
import { hasForum, useSession } from './lib/session';
import { supabase } from './lib/supabase';
import { createProxyCall } from './lib/vera';
import { describeCriteria, describeManualChanges, removedFilters, type DirectoryView, type DraftRequest, type ForumDraft, type ForumThreadText, type InventoryView, type Screen, type VeraDraft } from './lib/vera-tools';
import { fetchThread, fetchThreadPosts } from './lib/forum';
import { veraScreenName } from './lib/vera-screen';
import type { PartSearchCriteria } from './lib/part-search';
import type { VeraAgent } from './shell/VeraPanel';
import { AppShell, NAV_ITEMS, navIndexOf } from './shell/AppShell';
import { OPERATOR_NAV_ITEMS, OperatorShell, operatorNavIndexOf } from './shell/OperatorShell';
import { Login } from './screens/Login';
import { Panel } from './screens/panel/Panel';
import { AdminRequests } from './screens/admin/AdminRequests';
import { AdminBilling } from './screens/admin/AdminBilling';
import { Directory } from './screens/directory/Directory';
import { Partners } from './screens/partners/Partners';
import { PanelOrdersBlock } from './screens/panel/PanelOrdersBlock';
import { OrdersPage } from './screens/orders/OrdersPage';
import { OrderDetailPage } from './screens/orders/OrderDetailPage';
import { fetchOrdersUnseen } from './lib/orders';
import { onOrdersChanged } from './lib/realtime';
import { OrganizationProfile } from './screens/directory/OrganizationProfile';
import { NotAvailable } from './screens/NotAvailable';
import { Suspended } from './screens/Suspended';
import { Integrations } from './screens/integrations/Integrations';
import { ConnectAI } from './screens/integrations/ConnectAI';
import { KeyResetNotice } from './screens/onboarding/KeyResetNotice';
import { ExpiryNotice } from './screens/integrations/ExpiryNotice';
import { consentRequestFrom } from './lib/ai-agents';
import { Invitations } from './screens/onboarding/Invitations';
import { Welcome } from './screens/onboarding/Welcome';
import { KeysIntro } from './screens/onboarding/KeysIntro';
import { BackupPassphrase } from './screens/onboarding/BackupPassphrase';
import { KeyGeneration } from './screens/onboarding/KeyGeneration';
import { KeyRecovery } from './screens/onboarding/KeyRecovery';
import { ChangePassphrase } from './screens/settings/ChangePassphrase';
import { ensureKeyring, keyringHasBackup } from './lib/keys';
import { discardKeyBackup } from './lib/key-recovery';
import { hasLoginFingerprint } from './lib/login-fingerprint';
import { AdditionalUser } from './screens/onboarding/AdditionalUser';
import { AccessRequest } from './screens/onboarding/AccessRequest';
import { AccessRequestWait } from './screens/onboarding/AccessRequestWait';
import { OrgRegistration } from './screens/onboarding/OrgRegistration';
import { InvitationAcceptance } from './screens/onboarding/InvitationAcceptance';
import { ActivateAccount } from './screens/onboarding/ActivateAccount';
import { clearWaitingRequest, loadWaitingRequest, saveWaitingRequest } from './lib/access-request';
import type { SubmittedAccessRequest } from './lib/access-request';
import { registrationTokenFromHash } from './lib/register-org';
import { invitationTokenFromHash } from './lib/invitation-link';
import { activateOwnMembership } from './lib/onboarding';
import { Forum } from './screens/forum/Forum';
import { ForumCategory } from './screens/forum/ForumCategory';
import { ForumNewThread } from './screens/forum/ForumNewThread';
import { ForumThread } from './screens/forum/ForumThread';
import { Inventory } from './screens/inventory/Inventory';
import { PartnerPrices } from './screens/inventory/PartnerPrices';
import { circleInvitationFrom, dropCircleInvitationFromUrl } from './lib/operator-circles';
import { hasActiveCircle } from './lib/partner-prices';
import { Visibility } from './screens/inventory/Visibility';
import { IngestChannel } from './screens/inventory/IngestChannel';
import { ImportResult } from './screens/inventory/ImportResult';
import { ImportMapping } from './screens/inventory/ImportMapping';
import {
  applyProfileMapping,
  columnsOf,
  fetchProfile,
  headerSignature,
  noValidLinesMessage,
  proposeMapping,
  priceColumnsOf,
  readImportFile,
  runImport,
  unreadableReason,
  unreadableSummary,
  type ColumnProposal,
  type ImportChoice,
  type ParsedFile,
  type PlatformField,
} from './lib/inventory-import';
import { errorMessage } from './lib/session';
import { fetchThreadWithOrg } from './lib/organization';
import { importExampleFromHash } from './lib/import-result';
import type { ImportSummary } from './lib/import-result';
import { Messages } from './screens/messages/Messages';
import { Thread } from './screens/messages/Thread';
import { PartSearch } from './screens/search/PartSearch';
import { Watchers } from './screens/search/Watchers';
import { BatchSearch } from './screens/search/BatchSearch';
import { MyFavorites } from './screens/search/MyFavorites';
import { SentOffers } from './screens/selling/SentOffers';

/**
 * Qué pantalla va con qué ítem de nav.
 *
 * **`INV-01` cuelga de `Inventario`, aunque su spec §2 diga "Vendiendo".** Es la
 * única vez en el proyecto que se contradice un spec cerrado a propósito, así que
 * aquí queda la evidencia que lo justifica (F-025):
 *
 *   VND-01            spec "Vendiendo"  · HTML "Vendiendo"   -> coherente
 *   INV-03/04/07      spec "Inventario" · HTML "Inventario"  -> coherente
 *   INV-01, INV-02    spec "Vendiendo"  · HTML "Inventario"  -> las dos únicas que discrepan
 *
 * Los **cinco** HTML de INV marcan `Inventario` sin excepción, y **tres de las
 * cinco** specs de INV dicen lo mismo. "Vendiendo" es de VND-01 y se colaron en las
 * dos specs de INV más antiguas por copia de plantilla. No es una intención de
 * diseño: es una errata, y el PO la resolvió el 7-ago.
 *
 * Los otros cinco ítems no tienen pantalla en el MVP (Plan §9, 8 pantallas).
 */
const INVENTORY_NAV = navIndexOf('Inventario');
const MESSAGES_NAV = navIndexOf('Hilos');
/** SRCH-01 §2: "Ítem activo en nav: **Comprando**". Aquí spec y HTML aprobado
 *  coinciden, así que no hay nada que resolver como en F-025. */
const SEARCH_NAV = navIndexOf('Comprando');
/** VND-01 §2: "Ítem activo en nav: **Vendiendo**". Aquí spec y HTML aprobado
 *  coinciden — es INV-01/INV-02 quien discrepa, ver el comentario de arriba. */
const SELLING_NAV = navIndexOf('Vendiendo');
const HOME_NAV = navIndexOf('Panel');
/** DIR-01 §2: "Ítem activo en nav: **Empresas**". Spec y HTML aprobado coinciden. */
const EMPRESAS_NAV = navIndexOf('Empresas');
const SOCIOS_NAV = navIndexOf('Socios');
/** PED-01 · Pedidos (`add-purchase-orders` 4.1): detrás de Hilos, como en el aprobado. */
const ORDERS_NAV = navIndexOf('Pedidos');
/** FORO-01 §2: "Ítem activo en nav: **Foros**". Spec y HTML aprobado coinciden. */
const FOROS_NAV = navIndexOf('Foros');
/** El ítem `Contacto` del menú aprobado no tiene pantalla: dice que no está disponible. */
const CONTACTO_NAV = navIndexOf('Contacto');

/** INV-01 §5: "Subtítulo del panel: `Agente de inventario`". Ver F-025. */
const INVENTORY_VERA_SUBTITLE = 'Agente de inventario';

/** MSG-01 §5: "**Subtítulo del panel:** `Agente de mensajería`". Aquí spec y HTML
 *  aprobado no discrepan, así que no hay nada que resolver como en F-025.
 *
 *  **MSG-02 §5 dice exactamente lo mismo**, así que el subtítulo no cambia al
 *  entrar en un hilo — y su ítem de nav también es `Hilos` (MSG-02 §2). Las dos
 *  pantallas son el mismo sitio del shell; lo que cambia es qué se pinta dentro. */
const MESSAGES_VERA_SUBTITLE = 'Agente de mensajería';

/** SRCH-01 §5: "**Subtítulo del panel:** `Agente de búsqueda`".
 *
 *  **VND-01 §6 dice exactamente lo mismo** —`Agente de búsqueda`— aunque la
 *  pantalla no tenga nada que ver con SRCH-01. Está comprobado en la spec, no
 *  supuesto: no es un copiar y pegar de aquí. */
const SEARCH_VERA_SUBTITLE = 'Agente de búsqueda';

/** DIR-01 §5: "**Subtítulo del panel:** `Agente del directorio`". */
const DIRECTORY_VERA_SUBTITLE = 'Agente del directorio';

/** ADMIN-01 §5: "**Subtítulo del panel:** `Asistente del operador`". */
const ADMIN_VERA_SUBTITLE = 'Asistente del operador';

/** ADMIN-02 §2: se abre desde el nav propio del Operador; ítem `Cobros` (HTML aprobado). */
const COBROS_NAV = operatorNavIndexOf('Cobros');
/** ADMIN-01: la cola de solicitudes. */
const SOLICITUDES_NAV = operatorNavIndexOf('Solicitudes');

/** REG-09 y FRU §5: "**Subtítulo del panel:** `Asistente de registro`" (HTML aprobado). */
const ONBOARDING_VERA_SUBTITLE = 'Asistente de registro';
const SECURITY_VERA_SUBTITLE = 'Asistente de seguridad';

/**
 * REG-06 sin huella de la contraseña de acceso (una recarga a mitad de la Fase B): se
 * cierra la sesión y la pantalla de login dice esto. No lo pinta ningún HTML aprobado.
 */
const REAUTH_FOR_PASSPHRASE = 'Por seguridad, vuelve a iniciar sesión para crear tu frase de seguridad.';

/** FORO-01 §5: "**Subtítulo del panel:** `Agente del foro`". */
const FORUM_VERA_SUBTITLE = 'Agente del foro';

export function App() {
  const { state, error, signIn, signOut, refresh } = useSession();
  const [nav, setNav] = useState(HOME_NAV);
  /** PED-02: la ficha abierta dentro de Pedidos, o `null` en la lista. Se limpia al cambiar de ítem. */
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  /** El aviso del menú (§10 Q-4): pedidos con cambios de la otra empresa desde la última visita. */
  const [ordersUnseen, setOrdersUnseen] = useState(0);
  const autenticado = state.status === 'authenticated';
  useEffect(() => {
    if (!autenticado) return;
    const cuenta = () => {
      fetchOrdersUnseen().then(setOrdersUnseen, () => setOrdersUnseen(0));
    };
    cuenta();
    // Sin Realtime (cliente sin canales) el aviso se queda en lo leído al entrar: no tumba la app.
    try {
      return onOrdersChanged(cuenta);
    } catch {
      return undefined;
    }
  }, [autenticado]);
  const onOrdersSeen = useCallback(() => setOrdersUnseen(0), []);

  /**
   * El hilo abierto, o `null` si estamos en la lista. MSG-01 y MSG-02 comparten
   * ítem de nav, así que el shell necesita este segundo dato para saber cuál de
   * las dos pintar.
   *
   * **Se limpia al cambiar de ítem de nav, y no es cosmético:** sin limpiarlo,
   * salir a `Inventario` y volver a `Hilos` devolvería al hilo que estaba abierto
   * hace media hora en vez de a la lista, con el estado del hilo ya rancio.
   */
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  /** Con quién es el hilo abierto, para VERA (F-285). Lo dice `Thread` al cargarlo. */
  const [openThreadCounterparty, setOpenThreadCounterparty] = useState<string | null>(null);
  /**
   * Referencia con la que abrir el hilo ya filtrado (PO, 20-nov-2026: «Ver hilo» y «Ver acuerdo» de
   * Vendiendo). `Thread` la lee solo al montarse, así que se vacía en cuanto cambia el hilo abierto.
   */
  const [openThreadReference, setOpenThreadReference] = useState<{ partNumber: string; brand: string } | null>(null);
  // Un borrador de VERA es de UN hilo: al cambiar o cerrar el hilo no puede quedar esperando en el siguiente.
  // Y el nombre del hilo anterior tampoco: hasta que el nuevo cargue, VERA no sabe con quién es.
  useEffect(() => {
    setVeraDraft(null);
    setOpenThreadCounterparty(null);
    setOpenThreadReference(null);
  }, [openThreadId]);

  /**
   * La categoría del foro abierta en FORO-02, o `null` en FORO-01. Mismo criterio
   * que `openThreadId`: se limpia al cambiar de ítem de nav, para que volver a
   * `Foros` lleve a las categorías y no a la lista que estaba abierta.
   */
  const [forumCategorySlug, setForumCategorySlug] = useState<string | null>(null);

  /**
   * El hilo abierto en FORO-03, o `null` en FORO-02. Mismo criterio que
   * `forumCategorySlug`: se limpia al cambiar de ítem de nav (junto con la
   * categoría), para que volver a `Foros` lleve a las categorías, no al hilo
   * que estaba abierto.
   */
  const [forumThreadId, setForumThreadId] = useState<string | null>(null);

  /**
   * FORO-03 en modo creación (FL-FORO-01): se abre desde `Crear hilo` de FORO-02, sobre
   * `forumCategorySlug`. Se limpia con la categoría, con el hilo y al cambiar de ítem de nav.
   */
  const [forumCreating, setForumCreating] = useState(false);
  /** Borrador de hilo nuevo que VERA deja en el formulario (`preparar_hilo_foro`). Con `nonce`, la misma petición reabre el formulario. */
  const [forumDraft, setForumDraft] = useState<(ForumDraft & { nonce: number }) | null>(null);
  const forumDraftSeq = useRef(0);

  /**
   * Lo último que VERA ha escrito como criterios de búsqueda, o `null` si aún no
   * ha escrito nada. Vive aquí y no en SRCH-01 porque VERA puede escribirlo
   * estando el usuario en otra pantalla — y entonces hay que llevarle a ella.
   */
  const [veraCriteria, setVeraCriteria] = useState<PartSearchCriteria | null>(null);

  /**
   * Los criterios que SRCH-01 tiene puestos de verdad, incluidos los que el usuario cambió a mano
   * (`F-101`). Van a VERA en cada pregunta hecha desde Resultados de búsqueda: si quitó un chip, lo que
   * el modelo recuerda de la conversación ya no es lo que hay en pantalla, y manda la pantalla.
   */
  const [liveCriteria, setLiveCriteria] = useState<PartSearchCriteria | null>(null);

  /**
   * Lo que VERA deja puesto en INV-01 cuando contesta con una lista de líneas (decisión del PO,
   * 14-oct-2026). Mismo criterio que `veraCriteria`: un empujón que la pantalla adopta y que sigue
   * siendo suya. Se limpia al navegar, para que volver a Inventario no reponga un filtro de hace rato.
   */
  const [veraInventoryView, setVeraInventoryView] = useState<InventoryView | null>(null);

  /** El país que VERA ha dejado puesto en el Directorio (`directory-access-from-vera`). Se limpia al navegar, como el de Inventario. */
  const [veraDirectoryView, setVeraDirectoryView] = useState<DirectoryView | null>(null);
  /** El texto que VERA ha dejado en el buscador de Pedidos (`vera-orders#3`). Se limpia al navegar, como los demás. */
  const [veraOrdersQuery, setVeraOrdersQuery] = useState<string | null>(null);

  /**
   * Lo que VERA ha pedido preparar en el hilo abierto (MSG-03 §5, F-249): un formulario de consulta o de
   * oferta relleno, que el pie del hilo abre y consume. Es un empujón, no un dato: la pantalla sigue
   * siendo la dueña del formulario y el envío es siempre del usuario.
   */
  const [veraDraft, setVeraDraft] = useState<VeraDraft | null>(null);
  const veraDraftSeq = useRef(0);

  /**
   * SRCH-03 (`Mis watchers`) abierta. Comparte ítem de nav con SRCH-01 --las dos
   * son `Comprando` (SRCH-03 §2)--, así que el shell necesita este segundo dato
   * para saber cuál de las dos pintar, igual que `openThreadId` con MSG-01/02. Se
   * limpia al cambiar de ítem de nav, por la misma razón: volver a `Comprando`
   * lleva a la búsqueda, no a la lista que estaba abierta hace media hora.
   */
  const [watchersOpen, setWatchersOpen] = useState(false);

  /**
   * SRCH-02 (`Búsqueda por lotes`) abierta. Comparte ítem de nav con SRCH-01 y
   * SRCH-03 (`Comprando`, SRCH-02 §2), con el mismo criterio que `watchersOpen`.
   * Se limpia al cambiar de ítem de nav.
   */
  const [batchOpen, setBatchOpen] = useState(false);

  /**
   * `Mis favoritos` (F-280) abierta. Comparte ítem de nav con SRCH-01/02/03 (`Comprando`), con el mismo
   * criterio que `watchersOpen`. Se limpia al cambiar de ítem de nav.
   */
  const [favoritesOpen, setFavoritesOpen] = useState(false);

  /**
   * INV-07 (`Visibilidad`) abierta. Comparte ítem de nav con INV-01 (`Inventario`,
   * INV-07 §2), así que necesita este segundo dato, igual que `watchersOpen` con
   * SRCH-01/03. Se limpia al cambiar de ítem de nav.
   */
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  /** INV-08 (`Precios para socios`, `add-trade-circles` 4.3) abierta, desde INV-01. Mismo ítem de nav. */
  const [partnerPricesOpen, setPartnerPricesOpen] = useState(false);
  /** INV-01-C: el botón de INV-08 solo sale si la empresa está ACTIVA en algún círculo ACTIVO. */
  const [inActiveCircle, setInActiveCircle] = useState(false);

  /** INV-04 (`Canal de ingestión por email`) abierta. Mismo ítem de nav que INV-01, igual que `visibilityOpen`. */
  const [ingestOpen, setIngestOpen] = useState(false);

  /**
   * INV-03 (`Resultado de la Importación`) abierta, con el resumen que enseña. Comparte ítem de
   * nav con INV-01 (`Inventario`, INV-03 §2), igual que `visibilityOpen`, y se limpia al
   * cambiar de ítem de nav.
   *
   * **Nadie lo pone todavía en producción**: lo pondría INV-02 (la importación), que no
   * existe. En desarrollo se abre con `#importacion-ejemplo=warn|ok|fail` (los tres estados
   * de la spec, con sus cifras de ejemplo); `import.meta.env.DEV` es `false` en el build, así
   * que un ejemplo nunca se ve en la web desplegada.
   */
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);

  /**
   * INV-02 (`Confirma el mapeo de columnas`) abierta, con el archivo ya leído y la
   * propuesta de mapeo. Comparte ítem de nav con INV-01 y se limpia igual. Al
   * confirmar, `runImport` escribe (0044) y abre INV-03 con el resumen real; un
   * archivo que no se puede leer (XLSX/XLS, vacío) salta directo a INV-03 en fallo.
   */
  const [importDraft, setImportDraft] = useState<{
    file: ParsedFile;
    proposal: ColumnProposal[];
    initialMapping: PlatformField[];
    appliedProfile: string | null;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const openImport = async (picked: File) => {
    setImportError(null);
    const read = await readImportFile(picked);
    if (read.kind !== 'ok') {
      setImportSummary(unreadableSummary(unreadableReason(read) ?? undefined));
      return;
    }
    const columns = columnsOf(read.file);
    const proposal = proposeMapping(columns);
    const profile = await fetchProfile(headerSignature(read.file.headers));
    const fromProfile = profile ? applyProfileMapping(columns, profile.mapping) : null;
    setImportDraft({
      file: read.file,
      proposal,
      initialMapping: fromProfile ?? proposal.map((p) => p.field),
      appliedProfile: fromProfile ? profile!.name : null,
    });
  };

  const confirmImport = async (choice: ImportChoice) => {
    if (!importDraft || importBusy) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const summary = await runImport(importDraft.file, choice);
      const none = noValidLinesMessage(summary);
      if (none !== null) {
        setImportError(none);
        return;
      }
      setImportDraft(null);
      setImportSummary({ ...summary, discardedPriceColumns: priceColumnsOf(importDraft.file.headers) });
    } catch (e) {
      setImportError(errorMessage(e));
    } finally {
      setImportBusy(false);
    }
  };

  const closeImport = () => {
    setImportDraft(null);
    setImportError(null);
  };
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const openExample = () => {
      const example = importExampleFromHash(window.location.hash);
      if (!example) return;
      setNav(INVENTORY_NAV);
      setVisibilityOpen(false);
      setImportSummary(example);
    };
    openExample();
    window.addEventListener('hashchange', openExample);
    return () => window.removeEventListener('hashchange', openExample);
  }, []);

  /**
   * DIR-02 (la ficha de una organización) abierta, con su id. Comparte ítem de nav
   * con DIR-01 (`Empresas`, DIR-02 §2), igual que `visibilityOpen` con INV-01. Se
   * limpia al cambiar de ítem de nav.
   */
  const [orgProfileId, setOrgProfileId] = useState<string | null>(null);

  /**
   * INVT-01 (`Gestión de invitaciones`) abierta desde `Configuración` (pie del menú
   * lateral). No es un ítem del nav sino una pantalla de ajustes, así que ocupa el
   * panel entero en vez de compartir ítem con otra, y se limpia al pulsar cualquier
   * ítem del nav. Solo la ven los ADMIN (INVT-01 §2).
   */
  const [settingsOpen, setSettingsOpen] = useState(false);

  /**
   * SET-SEC-01 (`Cambiar backup passphrase`) abierta desde `Seguridad`, el otro botón del pie
   * del menú lateral. Mismo criterio que `settingsOpen`: ocupa el panel y se limpia con el nav.
   * Solo existe para quien tiene backup de clave (`hasBackup`).
   */
  const [securityOpen, setSecurityOpen] = useState(false);

  /** Integraciones (4B.2), el tercer botón del pie del menú lateral. Mismo criterio que los otros dos. */
  const [integrationsOpen, setIntegrationsOpen] = useState(false);

  /**
   * CONECT-01 (`/conectar-ia?request=<id>`, 4B.3): la IA trae aquí a la persona para que la apruebe. Se lee de la
   * dirección al cargar, como `?invitacion=`: sin sesión, la rama anónima pinta el inicio de sesión de siempre (sin
   * nada de la petición) y la dirección sigue ahí, así que al entrar se pinta el consentimiento. No se guarda en el
   * navegador. Al salir de la pantalla se limpia la dirección.
   */
  const [consentRequest, setConsentRequest] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : consentRequestFrom(window.location),
  );
  const leaveConsent = () => {
    if (consentRequest === null) return;
    window.history.replaceState(null, '', '/');
    setConsentRequest(null);
  };

  /**
   * REC-01 (recuperar la clave). El miembro tiene backup (ADR-001) pero ESTE navegador no tiene
   * su privada: otro dispositivo, o los datos del sitio borrados. Se averigua una vez por
   * sesión con el llavero (`ensureKeyring` es idempotente). No bloquea: `recoveryDismissed`
   * deja seguir sin la clave, y volverá a aparecer en la próxima sesión.
   */
  const [recoveryNeeded, setRecoveryNeeded] = useState(false);
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);
  const [hasBackup, setHasBackup] = useState(false);
  const keyedProfileId = state.status === 'authenticated' ? state.profile.id : null;
  const keyedProfileState = state.status === 'authenticated' ? state.profile.state : null;
  /** INV-01-C: al entrar en Inventario se mira si la empresa está en algún círculo activo (un círculo se activa sin avisar). */
  const circleOrgId = state.status === 'authenticated' ? state.profile.orgId : null;
  useEffect(() => {
    if (!circleOrgId || nav !== INVENTORY_NAV) return;
    let vivo = true;
    hasActiveCircle(supabase, circleOrgId).then(
      (si) => {
        if (vivo) setInActiveCircle(si);
      },
      () => {
        if (vivo) setInActiveCircle(false);
      },
    );
    return () => {
      vivo = false;
    };
  }, [circleOrgId, nav]);
  useEffect(() => {
    if (keyedProfileId === null || keyedProfileState === null) {
      setRecoveryNeeded(false);
      setRecoveryDismissed(false);
      setHasBackup(false);
      return;
    }
    if (keyedProfileState !== 'ACTIVE' && keyedProfileState !== 'KEY_ACTIVE') return;
    let alive = true;
    ensureKeyring(keyedProfileId, keyedProfileState)
      .then((pair) => {
        if (!alive) return;
        const backup = keyringHasBackup();
        setHasBackup(backup);
        setRecoveryNeeded(pair === null && backup);
      })
      .catch(() => {
        // `useSession` ya dice por qué no se pudo montar el llavero.
      });
    return () => {
      alive = false;
    };
  }, [keyedProfileId, keyedProfileState]);

  /**
   * FRU abierta desde REG-09 (el formulario de usuario adicional). Solo existe
   * dentro del onboarding del ADMIN en `KEY_ACTIVE`, así que no se mezcla con el
   * `nav`: mientras dura, el panel es REG-09 o FRU y nada más.
   */
  const [addingUser, setAddingUser] = useState(false);

  /**
   * Fase B del onboarding del ADMIN (REG-05 → REG-06 → REG-07): en qué paso está un
   * ADMIN `REGISTERED`. No se guarda en ningún sitio a propósito: REG-05 es una
   * pantalla explicativa, y al recargar se vuelve a ella (la que escribe es REG-07).
   */
  const [keyStep, setKeyStep] = useState<'intro' | 'passphrase' | 'keys'>('intro');

  /**
   * La frase de seguridad que REG-06 entrega y REG-07 consumirá para derivar la clave
   * de envoltura (ADR-001). SOLO EN MEMORIA: ni estado de React que se vuelque en las
   * herramientas de desarrollo, ni almacenamiento, ni red. Se tira al salir de la sesión.
   */
  const backupPassphrase = useRef<string | null>(null);

  /**
   * ACT-02: un EDITOR `REGISTERED` ve primero «Activa tu cuenta» y solo al pulsar
   * `Empezar la activación` entra en REG-05. El ADMIN no pasa por aquí: su Fase B arranca en REG-05.
   */
  const [activationStarted, setActivationStarted] = useState(false);

  useEffect(() => {
    if (state.status !== 'authenticated') {
      backupPassphrase.current = null;
      setKeyStep('intro');
      setActivationStarted(false);
    }
  }, [state.status]);

  /**
   * Un EDITOR no tiene REG-09: con su clave publicada (`KEY_ACTIVE`) la cuenta pasa a `ACTIVE` sola
   * (`activate_own_membership`, 0050). Va en un efecto y no en el `onContinue` de REG-07 para que
   * también valga si recarga entre los dos pasos. Si falla se dice, con reintento: no se pinta un shell vacío.
   */
  const autoActivate =
    state.status === 'authenticated' && state.profile.role === 'EDITOR' && state.profile.state === 'KEY_ACTIVE';
  const [activationError, setActivationError] = useState<string | null>(null);
  const [activationTry, setActivationTry] = useState(0);
  useEffect(() => {
    if (!autoActivate) return;
    let cancelled = false;
    setActivationError(null);
    activateOwnMembership().then(
      () => {
        if (!cancelled) refresh();
      },
      (e: unknown) => {
        if (!cancelled) setActivationError(errorMessage(e));
      },
    );
    return () => {
      cancelled = true;
    };
    // `refresh` es estable (useCallback en useSession).
  }, [autoActivate, activationTry]);

  /**
   * El ítem activo del nav del OPERADOR -- distinto del `nav` de arriba, que
   * es el de un miembro distribuidor (ocho ítems, no cinco). Los dos hooks
   * viven aquí, incondicionales, porque los `return` de `anonymous`/`operator`/
   * `orphan` vienen DESPUÉS: las reglas de los hooks no dejan declararlo abajo
   * solo para la rama que lo usa.
   */
  const [operatorNav, setOperatorNav] = useState(() => operatorNavIndexOf('Solicitudes'));

  /**
   * Ruta 00.2 (REG-00 → REG-00-WAIT): quien no tiene sesión pide acceso. Se entra
   * desde el botón `Solicitud de Registro` del login o con `#solicitud-de-registro`
   * en la URL (el enlace que pondría la web pública). La solicitud en espera vive
   * en `sessionStorage` (`lib/access-request.ts`): sobrevive a una recarga y muere
   * con la pestaña, que es lo que promete la pantalla de un solo uso.
   */
  /**
   * `add-trade-circles` 4.4: el enlace de invitación de un círculo (`/?invitacion=<token>`, Socios) abre la solicitud
   * de acceso con el token, que la función `access-request` canjea al enviar.
   */
  const [circleInvitation, setCircleInvitation] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : circleInvitationFrom(window.location.search),
  );
  const [requestingAccess, setRequestingAccess] = useState(
    () =>
      typeof window !== 'undefined' &&
      (window.location.hash === '#solicitud-de-registro' || circleInvitationFrom(window.location.search) !== null),
  );
  const [waitingRequest, setWaitingRequest] = useState<SubmittedAccessRequest | null>(loadWaitingRequest);

  /**
   * Ruta 00.2, segunda mitad (REG-01): el solicitante aprobado llega con el enlace
   * `#registro?token=…` que el Operador le envió (`0040`). El token se lee del `hash` al
   * cargar y cada vez que cambia (pegar el enlace en una pestaña ya abierta no recarga).
   * Tiene prioridad sobre el resto de la rama sin sesión: quien trae un enlace no quiere
   * el login ni la espera de una solicitud vieja. Al terminar (o al abandonar un enlace
   * que no vale) se borra el `hash`: el token ya no sirve y no debe volver a aparecer
   * cuando esta pestaña cierre sesión.
   */
  const [registrationToken, setRegistrationToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : registrationTokenFromHash(window.location.hash),
  );
  useEffect(() => {
    const onHashChange = () => setRegistrationToken(registrationTokenFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const leaveRegistration = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setRegistrationToken(null);
  };

  /**
   * INVT-02: el invitado llega con `#invitacion?token=…` (el ADMIN se lo pasa a mano: no hay proveedor de
   * correo, F-212). Misma mecánica que el enlace de REG-01: el token se lee del `hash` al cargar y cuando
   * cambia, tiene prioridad sobre el resto de la rama sin sesión, y al terminar (o al abandonar un enlace
   * que no vale) se borra el `hash` para que el token no vuelva a aparecer al cerrar sesión.
   */
  const [invitationToken, setInvitationToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : invitationTokenFromHash(window.location.hash),
  );
  useEffect(() => {
    const onHashChange = () => setInvitationToken(invitationTokenFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const leaveInvitation = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setInvitationToken(null);
  };

  /**
   * La empresa cuya ficha (DIR-02) debe abrirse con el cuadro «Primer mensaje» ya desplegado: la deja
   * `Contactar` de una fila de búsqueda cuando todavía no hay hilo. Solo vale para esa empresa.
   */
  const [composeOrgId, setComposeOrgId] = useState<string | null>(null);
  /** La línea de Comprando con la que se contactó sin hilo: etiqueta el primer mensaje (PO, 20-nov-2026, `0083`). */
  const [composeReference, setComposeReference] = useState<{ partNumber: string; brand: string } | null>(null);

  /**
   * `Contactar` de una fila de búsqueda (SRCH-01 §6 y §7, `conversational-search`): abre el hilo con esa
   * empresa. Si ya existe, va directo a MSG-02. Si no, crear un hilo exige un primer mensaje cifrado
   * (`open_thread`, F-211), así que va a su ficha con el cuadro abierto. Si no se puede saber si hay hilo,
   * se trata como que no: `open_thread` busca-o-crea, y contactar de más es seguro.
   */
  /*
   * Con la referencia de la línea (PO, 20-nov-2026, `0083`): con hilo, se abre en Mensajes filtrado y
   * etiquetado con ella; sin hilo, el primer mensaje sale etiquetado con ella.
   */
  const contactFromSearch = (
    ownOrgId: string,
    orgId: string,
    reference?: { partNumber: string; brand: string },
  ) => {
    void fetchThreadWithOrg(ownOrgId, orgId)
      .catch(() => null)
      .then((threadId) => {
        setWatchersOpen(false);
        setBatchOpen(false);
        setFavoritesOpen(false);
        if (threadId) {
          setNav(MESSAGES_NAV);
          setOpenThreadId(threadId);
          setOpenThreadReference(reference ?? null);
        } else {
          setNav(EMPRESAS_NAV);
          setComposeOrgId(orgId);
          setComposeReference(reference ?? null);
          setOrgProfileId(orgId);
        }
      });
  };

  const navigate = (index: number) => {
    // Sin permiso de mercado no hay foro (PO 9-dic-2026, `0097`): ni desde la navegación ni desde VERA.
    if (index === FOROS_NAV && state.status === 'authenticated' && !hasForum(state.profile)) return;
    setNav(index);
    setOpenOrderId(null);
    setOpenThreadId(null);
    setForumCategorySlug(null);
    setForumThreadId(null);
    setForumCreating(false);
    setWatchersOpen(false);
    setBatchOpen(false);
    setFavoritesOpen(false);
    setVisibilityOpen(false);
    setPartnerPricesOpen(false);
    setIngestOpen(false);
    setImportSummary(null);
    setImportDraft(null);
    setImportError(null);
    setOrgProfileId(null);
    setComposeOrgId(null);
    setSettingsOpen(false);
    setSecurityOpen(false);
    setIntegrationsOpen(false);
    leaveConsent();
    setVeraInventoryView(null);
    setVeraDirectoryView(null);
    setVeraOrdersQuery(null);
  };

  if (state.status === 'loading') {
    return <div style={{ height: '100%', background: '#1B2537' }} aria-busy="true" />;
  }

  if (state.status === 'anonymous') {
    if (invitationToken !== null) {
      return (
        <InvitationAcceptance
          token={invitationToken}
          onAccepted={leaveInvitation}
          onBackToLogin={leaveInvitation}
        />
      );
    }
    if (registrationToken !== null) {
      return (
        <OrgRegistration
          token={registrationToken}
          onRegistered={leaveRegistration}
          onBackToLogin={leaveRegistration}
        />
      );
    }
    if (waitingRequest) {
      return (
        <AccessRequestWait
          request={waitingRequest}
          onClose={() => {
            clearWaitingRequest();
            setWaitingRequest(null);
            setRequestingAccess(false);
          }}
        />
      );
    }
    if (requestingAccess) {
      return (
        <AccessRequest
          circleInvitation={circleInvitation}
          onSubmitted={(request) => {
            dropCircleInvitationFromUrl();
            setCircleInvitation(null);
            saveWaitingRequest(request);
            setWaitingRequest(request);
          }}
          onHaveInvitation={() => setRequestingAccess(false)}
        />
      );
    }
    return <Login onSubmit={signIn} error={error} onRequestAccess={() => setRequestingAccess(true)} />;
  }

  // Operador de Plataforma: entra, y desde hoy con SU PROPIO shell.
  //
  // ⚠ ADMIN-01 --la cola de solicitudes-- es una de las tres pantallas del H1,
  // y la construye el generador, no esta mano; lo de aqui es solo el wiring
  // (mismo criterio que 'Empresas'/`Directory` para DIR-01). `OperatorShell`
  // es NUEVO (no una edicion de `AppShell`, que sigue intacto): un
  // `OperatorProfile` no tiene organizacion ni encaja en el shell de un
  // miembro, y ADMIN-01 §2 pide su propia navegacion de cinco items y acento
  // brass, no los ocho items azules del shell estandar. `AdminRequests` es el
  // hueco con nombre -- lo que se sustituye es ESE fichero entero cuando corra
  // la tarea, no esta rama ni `OperatorShell`. El `data-testid="operator-home"`
  // vive ahora en `OperatorShell`, no aqui: sigue siendo el ancla del e2e.
  if (state.status === 'operator') {
    return (
      <OperatorShell
        operator={state.profile}
        onSignOut={signOut}
        activeNav={operatorNav}
        onNavigate={setOperatorNav}
        veraSubtitle={ADMIN_VERA_SUBTITLE}
      >
        {operatorNav === COBROS_NAV ? (
          <AdminBilling operator={state.profile} />
        ) : operatorNav === SOLICITUDES_NAV ? (
          <AdminRequests operator={state.profile} />
        ) : (
          /* Panel, Organizaciones, Log de auditoría y Sistema no tienen pantalla: antes
           * pintaban la cola de solicitudes con otro ítem marcado. */
          <NotAvailable section={OPERATOR_NAV_ITEMS[operatorNav]?.label ?? 'Sección'} />
        )}
      </OperatorShell>
    );
  }

  // Autenticado en Auth pero sin fila en `members` NI en `platform_operators`.
  // Pasa si alguien crea el usuario sin provisionar el miembro; se dice en claro
  // en vez de mostrar un shell vacío con "—" por todas partes.
  if (state.status === 'orphan') {
    return (
      <Login
        onSubmit={signIn}
        error={`La cuenta ${state.email} existe pero no está asignada a ninguna organización. Habla con el operador.`}
      />
    );
  }

  // Organización SUSPENDED (billing-subscription/automatic-suspension#2): la pantalla de
  // suspensión EN LUGAR del shell, y con él del foro (community-forum/active-account-access#2).
  if (state.status === 'suspended') {
    return <Suspended orgName={state.profile.orgName} onSignOut={() => void signOut()} />;
  }

  const onInventory = nav === INVENTORY_NAV;
  const onMessages = nav === MESSAGES_NAV;
  const onSearch = nav === SEARCH_NAV;
  const onSelling = nav === SELLING_NAV;
  const onEmpresas = nav === EMPRESAS_NAV;
  const onSocios = nav === SOCIOS_NAV;
  const onPedidos = nav === ORDERS_NAV;
  const onForos = nav === FOROS_NAV && !(state.status === 'authenticated' && !hasForum(state.profile));

  /* PANEL-01 §5 dice `Agente de busqueda` para el Panel, igual que SRCH-01 y
   * VND-01. Comprobado en la spec, no supuesto. */
  const veraSubtitle = onInventory
    ? INVENTORY_VERA_SUBTITLE
    : onMessages
      ? MESSAGES_VERA_SUBTITLE
      : onEmpresas
        ? DIRECTORY_VERA_SUBTITLE
        : onForos
          ? FORUM_VERA_SUBTITLE
          : SEARCH_VERA_SUBTITLE;

  /*
   * El agente se construye aquí, después de saber que hay perfil, y no en un
   * `useMemo`: los hooks no pueden ir detrás de los retornos tempranos de
   * arriba, y memorizarlo no compraría nada — nada depende de su identidad.
   */
  const vera: VeraAgent = {
    profile: state.profile,

    navigate: (pantalla: Screen) => navigate(navIndexOf(pantalla)),

    threadOpen: openThreadId !== null,
    threadCounterparty: openThreadId !== null ? openThreadCounterparty : null,

    // F-258 (B2): lo que el usuario quitó a mano en Resultados de búsqueda; fuera de ella, al volver se reponen los de VERA.
    removedFilters: onSearch && !watchersOpen && !batchOpen && !favoritesOpen ? removedFilters(veraCriteria, liveCriteria) : [],

    /*
     * Primero navegar —que limpia `veraInventoryView` con todo lo demás— y después escribir la vista: las dos
     * actualizaciones van en el mismo lote de React y gana la última.
     */
    showInventory: (view: InventoryView) => {
      navigate(INVENTORY_NAV);
      setVeraInventoryView(view);
    },

    // Igual que arriba: primero navegar (limpia las vistas de VERA) y después escribir la del Directorio.
    showDirectory: (view: DirectoryView) => {
      navigate(navIndexOf('Empresas'));
      setVeraDirectoryView(view);
    },

    // Igual: primero navegar (limpia la búsqueda anterior) y después poner la de VERA en Pedidos.
    showOrders: (view: { query: string }) => {
      navigate(navIndexOf('Pedidos'));
      setVeraOrdersQuery(view.query);
    },

    /*
     * La memoria de VERA caduca a las 24 h del inicio de sesión (`session-context-layer`). `last_sign_in_at`
     * es la hora del último inicio de sesión de verdad: renovar el token no la mueve.
     */
    sessionStartedAt: async () => {
      const { data } = await supabase.auth.getSession();
      const t = Date.parse(data.session?.user?.last_sign_in_at ?? '');
      return Number.isFinite(t) ? t : null;
    },

    prepareDraft: (draft: DraftRequest) => {
      veraDraftSeq.current += 1;
      setVeraDraft({ ...draft, nonce: veraDraftSeq.current });
    },

    // VERA solo redacta dentro de una categoría: el formulario de hilo nuevo vive ahí. No publica.
    forumCategorySlug,
    forumThreadId,
    prepareForumDraft: (draft: ForumDraft) => {
      forumDraftSeq.current += 1;
      setForumDraft({ ...draft, nonce: forumDraftSeq.current });
      setForumCreating(true);
    },
    readForumThread: async (threadId: string): Promise<ForumThreadText> => {
      const cabecera = await fetchThread(threadId);
      const publicaciones = await fetchThreadPosts(threadId);
      return {
        title: cabecera?.title ?? '',
        posts: publicaciones.map((p) => ({ author: p.authorOrgName, date: p.createdAt, body: p.body })),
      };
    },

    /*
     * Escribir criterios LLEVA a Comprando, además de escribirlos.
     *
     * No es redundante con la herramienta `navegar`: si el modelo se olvidara de
     * llamarla después de buscar —y a veces se olvidará— el usuario habría
     * pedido una búsqueda y no vería pasar nada, con los resultados cargados en
     * una pantalla que no está mirando. Pedir una búsqueda es pedir verla.
     */
    setCriteria: (criteria: PartSearchCriteria) => {
      setVeraCriteria(criteria);
      navigate(SEARCH_NAV);
    },

    /*
     * El token se pide en cada llamada, no al montar: el de acceso caduca y se
     * renueva solo, y uno congelado empezaría a dar 401 a mitad de sesión.
     */
    /*
     * El contexto lleva la PANTALLA además del perfil (F-090).
     *
     * Se construye en cada render y no se memoriza a propósito: si se congelara
     * al montar, VERA seguiría creyendo que el usuario está en el Panel media
     * hora después, y la regla que distingue "qué me han ofrecido en este hilo"
     * de una búsqueda de catálogo dejaría de tener con qué decidir. `VeraPanel`
     * usa `agent.call` del render vivo, así que esto llega fresco.
     */
    call: createProxyCall(
      async () => {
        const { data } = await supabase.auth.getSession();
        return data.session?.access_token ?? null;
      },
      {
        orgName: state.profile.orgName,
        fullName: state.profile.fullName,
        rol: state.profile.role,
        pantalla: veraScreenName({
          nav: NAV_ITEMS[nav]?.label ?? 'Panel',
          securityOpen: securityOpen && hasBackup,
          settingsOpen: settingsOpen && state.profile.role === 'ADMIN',
          threadOpen: openThreadId !== null,
          orderOpen: openOrderId !== null,
          watchersOpen,
          batchOpen,
          favoritesOpen,
          importSummary: importSummary !== null,
          importDraft: importDraft !== null,
          visibilityOpen,
          ingestOpen,
          orgProfileOpen: orgProfileId !== null,
          forumCategoryOpen: forumCategorySlug !== null,
          forumThreadOpen: forumThreadId !== null,
        }),
        hiloAbierto: openThreadId !== null,
        // F-285: con quién es el hilo abierto; sin él, VERA nombraba el hilo del que se habló antes.
        ...(openThreadId !== null && openThreadCounterparty ? { hiloCon: openThreadCounterparty } : {}),
        // Solo desde Resultados de búsqueda: fuera de ella, `liveCriteria` es lo último que se vio, no lo que hay.
        ...(onSearch && !watchersOpen && !batchOpen && liveCriteria ? { filtros: describeCriteria(liveCriteria) } : {}),
        // F-258 (B2): lo que el usuario tocó a mano desde la última búsqueda de VERA, dicho como hecho.
        ...(() => {
          const cambios = onSearch && !watchersOpen && !batchOpen ? describeManualChanges(veraCriteria, liveCriteria) : null;
          return cambios ? { cambiosAMano: cambios } : {};
        })(),
      },
    ),
  };

  /*
   * FASE B del onboarding del ADMIN (REG-05 → REG-06 → REG-07). Un ADMIN recién
   * dado de alta por REG-01 nace `REGISTERED` (F-226) y aún no tiene claves: hasta
   * que REG-07 le lleve a `KEY_ACTIVE`, el panel es esta fase y nada más. Mismo
   * criterio que REG-09: dentro del shell estándar, con VERA `Asistente de
   * registro`. Solo el ADMIN: un usuario de FRU también nace `REGISTERED`, pero los
   * pasos que pinta REG-05 (Solicitud, Organización) no son los suyos (F-217).
   *
   * REG-06 compara la frase con la huella en memoria de la contraseña de acceso
   * (ADR-001: deben ser distintas, y la frase no puede ir al servidor). Sin huella
   * —una recarga a mitad del flujo la pierde— se cierra la sesión y se pide entrar
   * de nuevo antes de dejar crear la frase (decisión del PO, 6-oct). REG-07 genera
   * el par, sube su backup cifrado y deja la cuenta en `KEY_ACTIVE` (0048); su
   * «Continuar» relee el perfil, y el perfil `KEY_ACTIVE` cae en REG-09, aquí debajo.
   * La frase se suelta en cuanto REG-07 la ha usado.
   */
  if (state.profile.state === 'REGISTERED') {
    const profile = state.profile;
    const member = profile.role !== 'ADMIN';
    const toPassphrase = () => {
      if (!hasLoginFingerprint(profile.email)) {
        void signOut(REAUTH_FOR_PASSPHRASE);
        return;
      }
      setKeyStep('passphrase');
    };
    const toKeys = (passphrase: string) => {
      backupPassphrase.current = passphrase;
      setKeyStep('keys');
    };
    return (
      <AppShell
        profile={state.profile}
        onSignOut={signOut}
        activeNav={nav}
        onNavigate={navigate}
        vera={vera}
        veraSubtitle={ONBOARDING_VERA_SUBTITLE}
        notice={<KeyResetNotice memberId={profile.id} />}
      >
        {member && !activationStarted ? (
          <ActivateAccount
            profile={profile}
            onStart={() => setActivationStarted(true)}
            onSignOut={() => void signOut()}
          />
        ) : keyStep === 'intro' ? (
          <KeysIntro onContinue={toPassphrase} member={member} />
        ) : keyStep === 'passphrase' ? (
          <BackupPassphrase profile={profile} onContinue={toKeys} />
        ) : (
          <KeyGeneration
            profile={profile}
            passphrase={backupPassphrase.current}
            onPassphraseConsumed={() => {
              backupPassphrase.current = null;
            }}
            onPassphraseMissing={() => setKeyStep('passphrase')}
            onContinue={refresh}
          />
        )}
      </AppShell>
    );
  }

  /*
   * REC-01. Un miembro con backup, en un navegador sin su privada: lo primero que ve. Va
   * ANTES del onboarding de `KEY_ACTIVE` y del shell normal porque en los dos hace falta la
   * clave. «He perdido mi frase» borra el backup y devuelve la cuenta a `REGISTERED`: el ADMIN
   * vuelve a REG-05 y el EDITOR a ACT-02 (desde 0050 los dos tienen camino de vuelta, F-217).
   */
  if (
    recoveryNeeded &&
    !recoveryDismissed &&
    (state.profile.state === 'ACTIVE' || state.profile.state === 'KEY_ACTIVE')
  ) {
    const profile = state.profile;
    const generateNew = async (password: string) => {
      await discardKeyBackup(profile.email, password);
      setKeyStep('intro');
      setActivationStarted(false);
      setRecoveryNeeded(false);
      setHasBackup(false);
      refresh();
    };
    return (
      <AppShell
        profile={state.profile}
        onSignOut={signOut}
        activeNav={nav}
        onNavigate={navigate}
        vera={vera}
        veraSubtitle={SECURITY_VERA_SUBTITLE}
      >
        <KeyRecovery
          profile={profile}
          onRecovered={() => {
            setRecoveryNeeded(false);
            refresh();
          }}
          onSkip={() => setRecoveryDismissed(true)}
          onGenerateNew={generateNew}
        />
      </AppShell>
    );
  }

  /*
   * Un EDITOR `KEY_ACTIVE` está a un paso de `ACTIVE`: lo da el efecto de arriba. Hasta entonces la RLS no
   * le deja leer nada, así que se le dice qué pasa y no se le pinta un shell vacío.
   */
  if (autoActivate) {
    return (
      <AppShell
        profile={state.profile}
        onSignOut={signOut}
        activeNav={nav}
        onNavigate={navigate}
        vera={vera}
        veraSubtitle={ONBOARDING_VERA_SUBTITLE}
      >
        <div style={{ padding: 48 }} role="status" aria-busy={activationError === null}>
          {activationError === null ? (
            'Activando tu cuenta…'
          ) : (
            <>
              <p role="alert">{activationError}</p>
              <button type="button" onClick={() => setActivationTry((n) => n + 1)}>
                Reintentar
              </button>
            </>
          )}
        </div>
      </AppShell>
    );
  }

  /*
   * ONBOARDING del ADMIN (REG-09 → FRU). Un miembro `KEY_ACTIVE` aún no es ACTIVE:
   * la RLS no le deja leer nada, así que el resto del shell estaría vacío. Hasta
   * `Ir al panel` (`activate_own_membership`, 0038) el panel es REG-09 o FRU.
   * Se llega desde REG-07 (Fase B: REG-05 → REG-06 → REG-07).
   */
  if (state.profile.role === 'ADMIN' && state.profile.state === 'KEY_ACTIVE') {
    const goToPanel = async () => {
      await activateOwnMembership();
      setAddingUser(false);
      refresh();
    };
    return (
      <AppShell
        profile={state.profile}
        onSignOut={signOut}
        activeNav={nav}
        onNavigate={navigate}
        vera={vera}
        veraSubtitle={ONBOARDING_VERA_SUBTITLE}
      >
        {addingUser ? (
          <AdditionalUser profile={state.profile} onGoToPanel={goToPanel} />
        ) : (
          <Welcome profile={state.profile} onAddUser={() => setAddingUser(true)} onGoToPanel={goToPanel} />
        )}
      </AppShell>
    );
  }

  const openIntegrations = () => {
    leaveConsent();
    setSettingsOpen(false);
    setSecurityOpen(false);
    setIntegrationsOpen(true);
  };

  return (
    <AppShell
      profile={state.profile}
      onSignOut={signOut}
      /* En CONECT-01 no se marca ningún ítem: no es ninguno de ellos. */
      activeNav={consentRequest !== null ? -1 : nav}
      onNavigate={navigate}
      vera={vera}
      navCounts={{ Pedidos: ordersUnseen }}
      /* AVISO-CAD (4B.3): por encima del contenido, en todas las pantallas del cascarón. */
      notice={
        <>
          <KeyResetNotice memberId={state.profile.id} />
          <ExpiryNotice profile={state.profile} />
        </>
      }
      {...(state.profile.role === 'ADMIN'
        ? {
            onOpenSettings: () => {
              leaveConsent();
              setSecurityOpen(false);
              setIntegrationsOpen(false);
              setSettingsOpen(true);
            },
          }
        : {})}
      {...(hasBackup
        ? {
            onOpenSecurity: () => {
              leaveConsent();
              setSettingsOpen(false);
              setIntegrationsOpen(false);
              setSecurityOpen(true);
            },
          }
        : {})}
      onOpenIntegrations={openIntegrations}
      {...(securityOpen ? { veraSubtitle: SECURITY_VERA_SUBTITLE } : veraSubtitle ? { veraSubtitle } : {})}
    >
      {consentRequest !== null ? (
        <ConnectAI
          profile={state.profile}
          requestId={consentRequest}
          onGoToPanel={() => navigate(HOME_NAV)}
          onGoToIntegrations={openIntegrations}
        />
      ) : integrationsOpen ? (
        <Integrations profile={state.profile} />
      ) : securityOpen && hasBackup ? (
        /* SET-SEC-01. Sin `now`: nada de su pantalla es relativo al reloj. */
        <ChangePassphrase profile={state.profile} />
      ) : settingsOpen && state.profile.role === 'ADMIN' ? (
        /* INVT-01. Sin `now`: las fechas de sus tablas son absolutas y `Expira en`
         * lo calcula la base. */
        <Invitations profile={state.profile} />
      ) : onMessages ? (
        /*
         * `now` va explícito, y no por omisión como en INV-01, a propósito. El
         * contrato de aceptación lo pasa siempre (`Messages.test.tsx` monta
         * `<Messages profile={…} now={NOW} />`) pero no fija si es opcional. Si el
         * Coder lo declara obligatorio, un `<Messages profile={…} />` a secas
         * rompería `npm run typecheck` desde este fichero — que la tarea le prohíbe
         * tocar y que además no ve. Sería C1 en rojo por el wiring, no por el
         * artefacto, y con tope de tres intentos ese falso rojo se lleva por
         * delante la medición del día. Al revés no puede pasar: si no aceptara
         * `now`, su propio contrato no compilaría.
         *
         * Se construye en el render y no se congela al montar: con un `now` fijo,
         * una sesión abierta un par de horas acabaría diciendo "en 1 h" de un
         * elemento del pasado. Es el mismo comportamiento que el `new Date()` por
         * defecto de `relativeTime`.
         */
        openThreadId ? (
          /* MSG-02. `now` explícito y construido en el render, mismo criterio que
           * las otras tres: los timestamps del historial son relativos. */
          <Thread
            profile={state.profile}
            threadId={openThreadId}
            now={new Date()}
            onBack={() => setOpenThreadId(null)}
            veraDraft={veraDraft}
            onVeraDraftHandled={() => setVeraDraft(null)}
            onCounterpartyKnown={setOpenThreadCounterparty}
            initialReference={openThreadReference}
            onOpenThread={(id) => {
              /* Selector de ámbito (add-trade-circles 4.2): otro hilo con la misma empresa, sin filtro heredado. */
              setOpenThreadReference(null);
              setOpenThreadId(id);
            }}
            onOpenCounterparty={(orgId) => {
              /* DIR-02 vive en `Empresas`: cambia el ítem de nav además de la pantalla. */
              setOpenThreadId(null);
              setNav(EMPRESAS_NAV);
              setOrgProfileId(orgId);
            }}
          />
        ) : (
          <Messages
            profile={state.profile}
            now={new Date()}
            onOpenThread={setOpenThreadId}
            onOpenDirectory={() => {
              setOrgProfileId(null);
              setNav(EMPRESAS_NAV);
            }}
          />
        )
      ) : onSearch ? (
        /* Mismo criterio que arriba con `now`, y por la misma razón: explícito
         * desde aquí y construido en el render. La columna Antigüedad de SRCH-01
         * es tan sensible al reloj como el timestamp relativo de MSG-01 — con un
         * `now` congelado al montar, una sesión larga acabaría pintando en naranja
         * lo que ya debería estar en rojo. */
        watchersOpen ? (
          /* SRCH-03. `now` explícito y construido en el render (`Hace 3 días`
           * es relativo al reloj). «Ver resultados» hace lo mismo que cuando
           * VERA escribe criterios: los deja en `veraCriteria` y vuelve a la
           * búsqueda, que es la dueña de los criterios. */
          <Watchers
            profile={state.profile}
            now={new Date()}
            onViewResults={(criteria) => {
              setVeraCriteria(criteria);
              setWatchersOpen(false);
            }}
          />
        ) : favoritesOpen ? (
          /* F-280. Sin `now`: nada de su lista es relativo al reloj. Abrir una ficha lleva a Empresas, como
           * `Contactar` sin hilo previo, pero sin abrir el cuadro de mensaje. */
          <MyFavorites
            profile={state.profile}
            onOpenOrganization={(orgId) => {
              setFavoritesOpen(false);
              setNav(EMPRESAS_NAV);
              setOrgProfileId(orgId);
            }}
          />
        ) : batchOpen ? (
          /* SRCH-02. `now` explícito y construido en el render, mismo criterio
           * que SRCH-01: la columna Antigüedad de sus tablas es relativa al reloj. */
          <BatchSearch profile={state.profile} now={new Date()} onContactOrganization={(orgId, reference) => contactFromSearch(state.profile.orgId, orgId, reference)} />
        ) : (
          /* SRCH-01 en dos fases (`amend-srch01-busqueda-en-dos-fases`, 25-oct-2026). Sustituyó a `SearchResults`,
           * la pantalla de una sola tabla, que se retiró entera cuando VERA, los lotes y los watchers dejaron de usarla. */
          <PartSearch
            profile={state.profile}
            now={new Date()}
            veraCriteria={veraCriteria}
            onCriteriaChange={setLiveCriteria}
            onOpenWatchers={() => setWatchersOpen(true)}
            onOpenBatch={() => setBatchOpen(true)}
            onOpenFavorites={() => setFavoritesOpen(true)}
            onContactOrganization={(orgId, reference) => contactFromSearch(state.profile.orgId, orgId, reference)}
          />
        )
      ) : onSelling ? (
        /*
         * VND-01. Sin `now`: es la única de las cuatro que no tiene ni un
         * timestamp relativo — su columna Fecha es absoluta (`DD Mmm YYYY`, §5.1)
         * y la calcula `sentAtLabel`. Inyectar un reloj que nadie usa sería una
         * prop que hay que mantener sin nada detrás.
         *
         * `onOpenThread` sí se cablea: `Ver hilo` y `Ver acuerdo` llevan a MSG-02,
         * que es CA-VND-05. Y **cambia el ítem de nav además del hilo**, porque
         * MSG-02 vive en `Hilos` (MSG-02 §2): sin eso, la pantalla del hilo se
         * pintaría con `Vendiendo` marcado en el nav y el shell mentiría sobre
         * dónde está el usuario.
         */
        <SentOffers
          profile={state.profile}
          onOpenThread={(threadId, reference) => {
            setNav(MESSAGES_NAV);
            setOpenThreadId(threadId);
            setOpenThreadReference(reference);
          }}
        />
      ) : onInventory ? (
        importSummary ? (
          /* INV-03. `Subir correcciones` y `Volver al panel de inventario` llevan las dos a INV-01,
           * que es donde está la subida manual (la zona destacada que pide la spec no existe). */
          <ImportResult
            summary={importSummary}
            onBackToInventory={() => setImportSummary(null)}
            onUploadCorrections={() => setImportSummary(null)}
          />
        ) : importDraft ? (
          /* INV-02. Solo se llega desde la subida manual de INV-01 (spec §2). */
          <ImportMapping
            file={importDraft.file}
            proposal={importDraft.proposal}
            initialMapping={importDraft.initialMapping}
            appliedProfile={importDraft.appliedProfile}
            busy={importBusy}
            error={importError}
            onConfirm={(choice) => void confirmImport(choice)}
            onCancel={closeImport}
            defaultCountry={state.profile.orgCountry}
          />
        ) : partnerPricesOpen ? (
          /* INV-08 · Precios para socios (`add-trade-circles` 4.3): montaje a mano en `PartnerPrices.tsx`. */
          <PartnerPrices profile={state.profile} onBack={() => setPartnerPricesOpen(false)} />
        ) : visibilityOpen ? (
          /* INV-07. Sin `now`: nada de su pantalla es relativo al reloj. */
          <Visibility profile={state.profile} />
        ) : ingestOpen ? (
          /* INV-04. Solo el ADMIN gestiona el canal; un EDITOR ve el aviso. */
          <IngestChannel profile={state.profile} />
        ) : (
          <Inventory
            profile={state.profile}
            onOpenVisibility={() => setVisibilityOpen(true)}
            onOpenIngest={() => setIngestOpen(true)}
            onPickFile={(f) => void openImport(f)}
            veraView={veraInventoryView}
            onOpenPartnerPrices={inActiveCircle ? () => setPartnerPricesOpen(true) : undefined}
          />
        )
      ) : onPedidos ? (
        /* PED-01 y PED-02 (`add-purchase-orders` 4.1 y 4.2): montaje a mano en `OrdersPage` y `OrderDetailPage`. */
        openOrderId ? (
          <OrderDetailPage profile={state.profile} orderId={openOrderId} onBack={() => setOpenOrderId(null)} />
        ) : (
          <OrdersPage
            profile={state.profile}
            onOpen={setOpenOrderId}
            onSeen={onOrdersSeen}
            initialQuery={veraOrdersQuery}
          />
        )
      ) : onSocios ? (
        /* SOC-01 · Socios (`add-trade-circles` 4.1): montaje a mano en `Partners.tsx`. */
        <Partners profile={state.profile} />
      ) : onEmpresas ? (
        /*
         * DIR-01. Sin `now`: ninguna de sus cinco columnas es relativa al reloj
         * (Nombre, País, Teléfono, Email, Favoritos) — al contrario que
         * INV-01/SRCH-01/MSG-01, aquí no hay nada que envejezca en pantalla.
         */
        orgProfileId ? (
          /* DIR-02. Sin `now`: nada de la ficha es relativo al reloj (`Miembro
           * desde` es mes y año). `Contactar` con hilo previo abre MSG-02 y, como
           * en VND-01, cambia también el ítem de nav: MSG-02 vive en `Hilos`. */
          <OrganizationProfile
            profile={state.profile}
            organizationId={orgProfileId}
            autoCompose={composeOrgId === orgProfileId}
            composeReference={composeOrgId === orgProfileId ? composeReference : null}
            onBack={() => {
              setComposeOrgId(null);
              setOrgProfileId(null);
            }}
            onOpenThread={(threadId) => {
              setComposeOrgId(null);
              setOrgProfileId(null);
              setNav(MESSAGES_NAV);
              setOpenThreadId(threadId);
            }}
          />
        ) : (
          <Directory profile={state.profile} onOpenOrganization={setOrgProfileId} veraView={veraDirectoryView} />
        )
      ) : onForos ? (
        /* FORO-01. `now` explícito y construido EN EL RENDER, mismo criterio
         * que INV-01/SRCH-01/MSG-01: las tarjetas de categoría y la actividad
         * reciente son tiempo relativo ("hace N horas"), y un `now` congelado
         * al montar dejaría una sesión larga con esas cifras rancias. */
        forumCategorySlug ? (
          forumThreadId ? (
            /* FORO-03. Se abre desde el título de un hilo en FORO-02. El
             * breadcrumb tiene DOS enlaces de vuelta (spec §3): "Foros" lleva
             * a FORO-01 -limpia categoría e hilo-, "[Categoría]" lleva a
             * FORO-02 -limpia solo el hilo, la categoría es la misma-. */
            <ForumThread
              profile={state.profile}
              threadId={forumThreadId}
              onBackToForum={() => {
                setForumCategorySlug(null);
                setForumThreadId(null);
              }}
              onBackToCategory={() => setForumThreadId(null)}
              now={new Date()}
            />
          ) : forumCreating ? (
            /* FORO-03 en modo creación (FL-FORO-01). `Cancelar` y el enlace de
             * la categoría vuelven a FORO-02; al publicar, abre el hilo nuevo. */
            <ForumNewThread
              profile={state.profile}
              slug={forumCategorySlug}
              draft={forumDraft}
              onCancel={() => setForumCreating(false)}
              onBackToForum={() => {
                setForumCreating(false);
                setForumCategorySlug(null);
              }}
              onCreated={(threadId) => {
                setForumCreating(false);
                setForumThreadId(threadId);
              }}
            />
          ) : (
            /* FORO-02. Se abre desde una tarjeta de FORO-01 y vuelve con el
             * enlace "Foros" del breadcrumb. */
            <ForumCategory
              profile={state.profile}
              slug={forumCategorySlug}
              onBack={() => setForumCategorySlug(null)}
              onOpenThread={setForumThreadId}
              onCreateThread={() => setForumCreating(true)}
              now={new Date()}
            />
          )
        ) : (
          <Forum profile={state.profile} now={new Date()} onOpenCategory={setForumCategorySlug} />
        )
      ) : nav === CONTACTO_NAV ? (
        <NotAvailable section="Contacto" />
      ) : (
        /*
         * PANEL-01, el punto de entrada tras el login. Sustituye al andamiaje
         * `Welcome` del dia 2.
         *
         * `now` explicito y construido EN EL RENDER, mismo criterio que las
         * otras cuatro. El propio Panel se encarga de que eso no dispare una
         * consulta por render: depende del DIA, no del objeto (F-079).
         *
         * `onNavigate` recibe el NOMBRE de la pantalla y no un indice: el Coder
         * no conoce el orden de `NAV_ITEMS` -ni tiene por que-, y traducirlo
         * aqui deja el componente independiente del shell.
         */
        <Panel
          profile={state.profile}
          now={new Date()}
          onNavigate={(pantalla) => navigate(navIndexOf(pantalla))}
          ordersBlock={<PanelOrdersBlock profile={state.profile} onOpen={() => navigate(navIndexOf('Pedidos'))} />}
        />
      )}
    </AppShell>
  );
}
