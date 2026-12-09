import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { errorMessage, type MemberProfile } from '../../lib/session';
import { markThreadRead } from '../../lib/thread-reads';
import {
  counterOffer,
  createOffer,
  markOutOfStock,
  fetchThreadDetail,
  fetchThreadItems,
  authorLabel,
  sendInquiries,
  sendMessage,
  contactOrganization,
  type OfferContent,
  type ThreadDetail,
  type ThreadItem,
} from '../../lib/thread-detail';
// ⚠ Las cuatro escrituras viven en `offers.ts`, no en `thread-detail.ts`. El
// artefacto importaba `closeThreadWithoutAgreement` y `revertAgreement` del
// segundo, y como el `catch` de cada handler se traga lo que sea, **cerrar y
// revertir no hacían nada y lo decían con un banner de error**: dos de las tres
// acciones del hilo, muertas en silencio.
import {
  acceptOffer,
  closeThreadWithoutAgreement,
  rejectOffer,
  revertAgreement,
} from '../../lib/offers';
import { onThreadChanged } from '../../lib/realtime';
import type { InquiryDraft } from '../../lib/inquiry-form';
import type { OrgLine } from '../../lib/search';
import type { VeraDraft } from '../../lib/vera-tools';
import {
  TAB_TEXTS,
  referenceLabel,
  messageTimeline,
  negotiationRows,
  threadReferences,
  type NegotiationAction,
  type NegotiationRow,
  type ThreadReference,
} from '../../lib/negotiation-rows';
import { ThreadHeader } from './ThreadHeader';
import { ThreadComposer } from './ThreadComposer';
import { OfferCounterForm } from './OfferCounterForm';
import { NegotiationTable } from './NegotiationTable';
import { MessagesTimeline } from './MessagesTimeline';
import { ThreadSearch } from './ThreadSearch';
import { ThreadScopeBar } from './ThreadScope';
import { supabase } from '../../lib/supabase';
import {
  loadThreadScope,
  withCurrent,
  withoutActions,
  type ScopeOption,
  type ThreadScopeView,
} from '../../lib/thread-scope';
import styles from './Thread.module.css';

/** Las tres pestañas del hilo de una empresa, de izquierda a derecha (spec `thread-role-tabs`). */
type Tab = 'mensajes' | 'cliente' | 'proveedor';
const TABS: { key: Tab; label: string }[] = [
  { key: 'mensajes', label: TAB_TEXTS.messages },
  { key: 'cliente', label: TAB_TEXTS.cliente },
  { key: 'proveedor', label: TAB_TEXTS.proveedor },
];

/**
 * MSG-02 · Vista de un Hilo, con las tres pestañas de `amend-msg-hilos-pestanas-y-etiqueta`:
 * Mensajes · Soy cliente · Soy proveedor. El buscador de referencias va arriba en Mensajes.
 *
 * Montaje escrito a mano: qué pestaña está abierta, qué filtro tiene Mensajes y qué
 * formulario se abre con cada acción. Lo que se ve lo calcula
 * `lib/negotiation-rows.ts` y lo pintan `NegotiationTable`, `MessagesTimeline` y
 * `ThreadSearch` (del arnés). La pestaña vive en el estado de la pantalla, no en la URL: la
 * app no tiene rutas y los accesos (Vendiendo, Comprando, Empresas) abren el hilo montándolo,
 * así que siempre arranca en Mensajes (`thread-access-routing`).
 *
 * La pantalla posee todo el estado: detalle, elementos, carga, error y el
 * diálogo de confirmación de «Cerrar sin acuerdo». Tras cada escritura se
 * vuelve a leer el hilo y sus elementos; el estado lo deriva la base (0007),
 * nunca el cliente (F-044).
 *
 * La navegación (`onBack`, `onOpenCounterparty`) es contrato del shell: aquí se
 * avisa por callback y nada más. DIR-02 queda fuera del alcance del MVP.
 */
export function Thread({
  profile,
  threadId,
  now,
  onBack,
  onOpenCounterparty,
  veraDraft,
  onVeraDraftHandled,
  onCounterpartyKnown,
  initialReference,
  onOpenThread,
}: {
  profile: MemberProfile;
  threadId: string;
  now?: Date;
  /** Vuelta a MSG-01 desde el breadcrumb. **Opcional**, por lo mismo que
   *  `Messages.onOpenThread`: el contrato de aceptación no lo pasa, y hacerlo
   *  obligatorio pondría C1 en rojo por el wiring y no por el artefacto. */
  onBack?: () => void;
  /** El nombre de la contraparte abre su ficha pública (DIR-02). **Opcional**: sin él el
   *  clic no hace nada, que es lo que ve el contrato de aceptación de MSG-02. */
  onOpenCounterparty?: (orgId: string) => void;
  /** Lo que VERA ha pedido preparar en este hilo (consulta u oferta); se lo pasa al pie y se consume una vez. Opcional. */
  veraDraft?: VeraDraft | null;
  onVeraDraftHandled?: () => void;
  /** Con quién es este hilo, en cuanto se carga (F-285): el shell se lo dice a VERA. Opcional. */
  onCounterpartyKnown?: (name: string) => void;
  /**
   * Referencia con la que abrir Mensajes ya filtrado (PO, 20-nov-2026): «Ver hilo» y «Ver acuerdo» de
   * Vendiendo llevan a lo de esa referencia, no al hilo entero. Se quita con la ✕ como cualquier búsqueda.
   */
  initialReference?: ThreadReference | null;
  /**
   * Abre otro hilo con la misma empresa: un botón del selector de ámbito (MSG-02-C, `add-trade-circles` 4.2) o
   * el hilo que acaba de crear el primer mensaje de un ámbito nuevo. **Opcional**: sin él, el selector no
   * navega.
   */
  onOpenThread?: (threadId: string) => void;
}) {
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('mensajes');
  /**
   * La búsqueda del hilo: Mensajes enseña solo esta referencia hasta que se quita, y lo que se
   * escribe va etiquetado con ella; sin búsqueda, conversación general. «Sobre:» se quitó porque
   * duplicaba el buscador (PO, 17-nov-2026).
   */
  const [refFilter, setRefFilter] = useState<ThreadReference | null>(initialReference ?? null);
  /** Los formularios de oferta que abren las acciones de las tablas. */
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [counteringId, setCounteringId] = useState<string | null>(null);
  const tabsId = useId();
  /**
   * Ámbito del hilo (MSG-02-C, `add-trade-circles` 4.2): el selector, el aviso de solo lectura y el texto de
   * ayuda del campo. Si no se pudo cargar, el hilo se pinta como antes de los círculos: sin selector ni aviso
   * (la base sigue rechazando lo que no toca). `draftKey` es un ámbito elegido que todavía no tiene hilo.
   */
  const [scopeView, setScopeView] = useState<ThreadScopeView | null>(null);
  const [draftKey, setDraftKey] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setDraftKey(null);
    loadThreadScope(supabase, threadId, profile.orgId).then(
      (v) => {
        if (vivo) setScopeView(v);
      },
      () => {
        if (vivo) setScopeView(null);
      },
    );
    return () => {
      vivo = false;
    };
  }, [threadId, profile.orgId]);

  /*
   * VERA prepara en Mensajes (PO, 18-nov-2026, DECISIONES-V1.md): es donde está el pie que abre el
   * formulario. Al abrir el hilo ya se está ahí; si el usuario estaba en Soy cliente o Soy proveedor, se
   * vuelve, y el pie, al montarse, consume el borrador. Sin prop de pestaña: lo decide el borrador.
   */
  useEffect(() => {
    if (veraDraft) setTab('mensajes');
  }, [veraDraft?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Cerrojo de reentrada. El artefacto tenía un `busy` de estado que **ponía y
   * no leía nadie** —`tsc` lo cazó como TS6133— así que no protegía de nada:
   * dos clics seguidos en `Aceptar oferta` lanzaban dos escrituras.
   *
   * Va en un `ref` y no en un `useState` a propósito: el estado se aplica de
   * forma asíncrona, y dos clics en el mismo tick leerían los dos `false`. Un
   * cerrojo que se puede saltar en el caso que viene a evitar no es un cerrojo.
   *
   * La carrera es real y llega hoy con Realtime: `setOfferState` lanza *"La
   * oferta ya no estaba pendiente, o es tuya"* precisamente cuando la segunda
   * escritura pierde.
   */
  const writing = useRef(false);

  /**
   * Número de la última relectura lanzada (F-250). Tras cada escritura hay una relectura propia y el
   * evento de Realtime que esa misma escritura provoca lanza otra: dos solapadas por diseño, y la más
   * lenta pisaba a la más nueva. Solo la última lanzada escribe detalle, elementos, error o fin de carga.
   */
  const lastReload = useRef(0);

  const reload = useCallback(async () => {
    const mia = ++lastReload.current;
    setLoading(true);
    setError(null);
    try {
      const [nextDetail, nextItems] = await Promise.all([
        fetchThreadDetail(threadId, profile.orgId),
        fetchThreadItems(threadId, profile.orgId),
      ]);
      if (mia !== lastReload.current) return;
      setDetail(nextDetail);
      setItems(nextItems);
      // F-027 a: lo que se acaba de cargar ya se ha visto. También tras cada evento de Realtime, que
      // vuelve a pasar por aquí: con el hilo abierto, lo que llega se está leyendo.
      void markThreadRead(threadId);
    } catch (err) {
      if (mia !== lastReload.current) return;
      setError(errorMessage(err));
    } finally {
      if (mia === lastReload.current) setLoading(false);
    }
  }, [threadId, profile.orgId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // F-285: VERA solo sabía que había un hilo abierto, no con quién, y nombraba el de la conversación.
  const counterpartyName = detail?.counterpartyName;
  useEffect(() => {
    if (counterpartyName) onCounterpartyKnown?.(counterpartyName);
  }, [counterpartyName]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Realtime (`Plan §3`, día 7). El evento es una **señal para releer**, no una
   * fuente de datos: no se mezcla ningún payload — ver la cabecera de
   * `lib/realtime.ts`.
   *
   * Se suscribe a los elementos del hilo **y a la fila del hilo**, porque el
   * badge de estado lo mueve el trigger de 0007 cuando la otra parte acepta una
   * oferta y esa fila no la toca nadie desde aquí.
   */
  useEffect(() => onThreadChanged(threadId, () => void reload()), [threadId, reload]);

  const handleClose = useCallback(() => {
    setConfirmOpen(true);
  }, []);

  /**
   * Una escritura, su relectura y su error. Nunca dos a la vez.
   *
   * Devuelve si salió bien. Lo necesita el pie de composición, que solo vacía el
   * campo cuando el mensaje llegó de verdad: borrar lo escrito porque la red
   * falló sería perder el texto del usuario para tapar un error.
   */
  const write = useCallback(
    async (accion: () => Promise<unknown>): Promise<boolean> => {
      if (writing.current) return false;
      writing.current = true;
      try {
        await accion();
        await reload();
        return true;
      } catch (err) {
        setError(errorMessage(err));
        return false;
      } finally {
        writing.current = false;
      }
    },
    [reload],
  );

  const confirmClose = useCallback(async () => {
    if (!detail) return;
    await write(() => closeThreadWithoutAgreement(detail.id));
    setConfirmOpen(false);
  }, [detail, write]);

  const handleRevert = useCallback(async () => {
    if (!detail) return;
    await write(() => revertAgreement(detail.id));
  }, [detail, write]);

  const handleAcceptOffer = useCallback(
    (itemId: string) => write(() => acceptOffer(itemId, profile.orgId)),
    [profile.orgId, write],
  );

  const handleRejectOffer = useCallback(
    (itemId: string) => write(() => rejectOffer(itemId, profile.orgId)),
    [profile.orgId, write],
  );

  /**
   * La contraoferta (`Plan §3`, día 10). Va por el mismo `write` que las otras
   * dos decisiones de oferta: hereda el cerrojo de reentrada, la relectura y el
   * banner de error de una sola pieza. La relectura es la que hace que la
   * tarjeta superada y la nueva Pendiente aparezcan juntas — las escribe la
   * base en la misma transacción (0013), pero este navegador no se entera hasta
   * que vuelve a leer.
   */
  const handleCounterOffer = useCallback(
    (itemId: string, threadId: string, content: OfferContent) =>
      write(() => counterOffer(itemId, threadId, content)),
    [write],
  );

  /** 0055 · responder a una consulta con oferta. */
  const handleRespondWithOffer = useCallback(
    (inquiryId: string, content: OfferContent) =>
      write(() => createOffer(threadId, inquiryId, null, content)),
    [threadId, write],
  );

  /** 0055 · oferta directa desde el pie del hilo. */
  const handleCreateOffer = useCallback(
    (reference: { partNumber: string; brand: string }, content: OfferContent) =>
      write(() => createOffer(threadId, null, reference, content)),
    [threadId, write],
  );

  /**
   * `Crear consulta` desde el pie del hilo (MSG-03 §3.2, F-249): una consulta nueva sobre una línea de la
   * contraparte, con la cantidad y las notas del formulario. Mismo cerrojo de reentrada que `write`, pero
   * devuelve el motivo del fallo en vez de pintarlo en el banner del hilo: el formulario está abierto
   * encima y es ahí donde el comprador tiene que verlo, conservando lo que escribió.
   */
  const handleCreateInquiry = useCallback(
    async (line: OrgLine, draft: InquiryDraft): Promise<string | null> => {
      if (!detail) return 'El hilo no está cargado.';
      if (writing.current) return 'Hay otra operación en curso. Inténtalo de nuevo.';
      writing.current = true;
      try {
        // En un hilo de círculo, la consulta va a ese círculo (circle-thread-scope#3, add-trade-circles 4.6):
        // `create_inquiry` es de mercado y la dejaría en otro hilo, o la rechazaría si la línea es «solo socios».
        const ambito = scopeView && draftKey ? withCurrent(scopeView, draftKey) : scopeView;
        const [resultado] = await sendInquiries(
          [
            {
              lineId: line.id,
              distributorOrgId: detail.counterpartyId,
              quantity: draft.quantity,
              notes: draft.notes,
              ...(ambito?.current.circleId ? { circleId: ambito.current.circleId } : {}),
            },
          ],
          profile.orgId,
        );
        if (!resultado?.ok) return resultado?.error ?? 'No se pudo enviar la consulta.';
        await reload();
        return null;
      } catch (err) {
        return errorMessage(err);
      } finally {
        writing.current = false;
      }
    },
    [detail, profile.orgId, reload, scopeView, draftKey],
  );

  const handleOutOfStock = useCallback(
    (inquiryId: string) => {
      void write(() => markOutOfStock(inquiryId, profile.orgId));
    },
    [profile.orgId, write],
  );

  /**
   * D-08-02 · el mensaje libre cifrado.
   *
   * Va por el mismo `write` que las tres acciones de oferta, y no por un camino
   * propio: hereda el cerrojo de reentrada, la relectura y el banner de error de
   * una sola pieza. Y la relectura importa más aquí que en ninguna otra acción,
   * porque **escribir en un hilo cerrado lo reabre** (D-07-01, `0009`): el badge
   * de la cabecera cambia por un trigger que este navegador no ejecuta, así que
   * sin volver a leer se quedaría diciendo `CERRADO SIN ACUERDO` encima de un
   * hilo que acaba de abrirse.
   */
  // `now` es inyectable para los tests; por defecto se construye en cada render
  // porque los timestamps relativos son tan sensibles al reloj como SRCH-01.
  const nowDate = now ?? new Date();

  const references = useMemo(() => threadReferences(items), [items]);
  const allTables = negotiationRows(items, { viewerOrgId: profile.orgId, now: nowDate });
  // Solo lectura (circle-thread-access#4): las filas se ven, sus acciones no. `scopeView` y no `shownScope`: el aviso
  // es del hilo abierto, no de un ámbito sin hilo elegido en el selector.
  const tables = scopeView?.readOnlyNotice
    ? { ...allTables, cliente: withoutActions(allTables.cliente), proveedor: withoutActions(allTables.proveedor) }
    : allTables;
  const timeline = useMemo(() => messageTimeline(items, refFilter), [items, refFilter]);

  const handleSend = useCallback(
    (text: string) => {
      return write(() => sendMessage(threadId, text, refFilter));
    },
    [threadId, write, refFilter],
  );

  /** La vista que se pinta: la del hilo abierto o, con un ámbito sin hilo elegido, la de ese ámbito. */
  const shownScope = scopeView && draftKey ? withCurrent(scopeView, draftKey) : scopeView;
  /** Con un solo ámbito de mercado no hay nada que elegir ni que decir: el hilo se ve como antes. */
  const showScopeBar = !!scopeView && (scopeView.options.length > 1 || scopeView.current.circleId !== null);
  const drafting = !!shownScope && draftKey !== null && shownScope.current.threadId === null;

  const handleSelectScope = useCallback(
    (option: ScopeOption) => {
      if (option.threadId) {
        setDraftKey(null);
        if (option.threadId !== threadId) onOpenThread?.(option.threadId);
        return;
      }
      setDraftKey(option.key);
    },
    [threadId, onOpenThread],
  );

  /** Primer mensaje de un ámbito sin hilo: lo crea (`open_thread` u `open_circle_thread`) y lo abre. */
  const handleDraftSend = useCallback(
    async (text: string): Promise<boolean> => {
      if (!shownScope || writing.current) return false;
      writing.current = true;
      try {
        const nuevo = await contactOrganization(
          shownScope.counterpartyId,
          profile.orgId,
          text,
          null,
          shownScope.current.circleId,
        );
        setDraftKey(null);
        onOpenThread?.(nuevo);
        return true;
      } catch (err) {
        setError(errorMessage(err));
        return false;
      } finally {
        writing.current = false;
      }
    },
    [shownScope, profile.orgId, onOpenThread],
  );

  const handleAction = useCallback(
    (row: NegotiationRow, action: NegotiationAction) => {
      switch (action) {
        case 'responder':
          setRespondingId(row.itemId);
          return;
        case 'sin-stock':
          handleOutOfStock(row.itemId);
          return;
        case 'aceptar':
        case 'aceptar-igualmente':
          void handleAcceptOffer(row.itemId);
          return;
        case 'contraofertar':
          setCounteringId(row.itemId);
          return;
        case 'rechazar':
          void handleRejectOffer(row.itemId);
          return;
      }
    },
    [handleOutOfStock, handleAcceptOffer, handleRejectOffer],
  );

  /** Pulsar la Referencia de una fila: a Mensajes, buscando esa referencia. */
  const handleWrite = useCallback((row: NegotiationRow) => {
    setRefFilter({ partNumber: row.partNumber, brand: row.brand });
    setTab('mensajes');
  }, []);

  /** Elegir una referencia en el buscador: Mensajes filtrado, sin pulsar nada más. */
  const handlePick = useCallback((reference: ThreadReference) => {
    setRefFilter(reference);
  }, []);

  const responding = respondingId ? items.find((i) => i.id === respondingId) : undefined;
  const countering = counteringId ? items.find((i) => i.id === counteringId) : undefined;
  const counterContent = countering?.content?.kind === 'OFERTA' ? countering.content : null;

  const tabId = (t: Tab) => `${tabsId}-tab-${t}`;
  const panelId = (t: Tab) => `${tabsId}-panel-${t}`;

  return (
    <div className={styles.screen}>
      {detail && (
        <ThreadHeader
          detail={detail}
          onBack={() => onBack?.()}
          onOpenCounterparty={(orgId) => onOpenCounterparty?.(orgId)}
          onClose={handleClose}
          onRevert={() => {
            void handleRevert();
          }}
        />
      )}

      <div className={styles.body} data-testid="thread-body" aria-busy={loading ? 'true' : 'false'}>
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        {loading && !detail && <div className={styles.loading}>Cargando hilo…</div>}

        {/* Selector de ámbito encima de las tres pestañas (ADR-004 D-9; MSG-02-C) y aviso de solo lectura. */}
        {detail && showScopeBar && shownScope && (
          <div className={styles.scopeBar}>
            <ThreadScopeBar view={shownScope} busy={loading} onSelect={handleSelectScope} />
          </div>
        )}

        {detail && drafting && shownScope && (
          // Un ámbito sin hilo todavía: no hay nada que leer; el primer mensaje crea el hilo y lo abre.
          <div className={styles.panel}>
            <ThreadComposer onSend={handleDraftSend} placeholder={shownScope.composerPlaceholder} />
          </div>
        )}

        {detail && !drafting && (
          <>
            <div className={styles.tablist} role="tablist" aria-label={TAB_TEXTS.tablistLabel}>
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={tabId(t.key)}
                  aria-selected={tab === t.key}
                  aria-controls={panelId(t.key)}
                  tabIndex={tab === t.key ? 0 : -1}
                  className={`${styles.tab} ${tab === t.key ? styles.tabActive : ''}`}
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className={styles.panel} role="tabpanel" id={panelId(tab)} aria-labelledby={tabId(tab)}>
              {tab === 'mensajes' ? (
                <>
                  {/* D-07-01: el campo de escribir se monta en los cinco estados del hilo, CERRADO
                      SIN ACUERDO incluido: escribir es lo que lo reabre (0009). Va ARRIBA, encima
                      de los mensajes (spec `thread-role-tabs`). */}
                  <ThreadSearch references={references} onPick={handlePick} />
                  {/* Solo lectura (circle-thread-access#4): se lee entero, sin campo de escribir. */}
                  {!shownScope?.readOnlyNotice && (
                  <ThreadComposer
                    onSend={handleSend}
                    placeholder={
                      refFilter
                        ? TAB_TEXTS.writeOnReference(referenceLabel(refFilter))
                        : showScopeBar && shownScope
                          ? shownScope.composerPlaceholder
                          : TAB_TEXTS.writeGeneral
                    }
                    onCreateOffer={handleCreateOffer}
                    {...(veraDraft !== undefined ? { veraDraft } : {})}
                    {...(onVeraDraftHandled ? { onVeraDraftHandled } : {})}
                    inquiry={{
                      counterpartyId: detail.counterpartyId,
                      counterpartyName: detail.counterpartyName,
                      ownOrgId: profile.orgId,
                      onSubmit: handleCreateInquiry,
                    }}
                  />
                  )}
                  <MessagesTimeline
                    entries={timeline}
                    allItems={items}
                    filter={refFilter}
                    onClearFilter={() => setRefFilter(null)}
                    authorOf={(item) =>
                      authorLabel(item, { ownOrgName: profile.orgName, counterpartyName: detail.counterpartyName })
                    }
                    now={nowDate}
                  />
                </>
              ) : (
                <NegotiationTable
                  key={tab}
                  role={tab}
                  rows={tab === 'cliente' ? tables.cliente : tables.proveedor}
                  onAction={handleAction}
                  onWrite={handleWrite}
                />
              )}
            </div>

            {responding && (
              <OfferCounterForm
                partNumber={responding.partNumber ?? ''}
                brand={responding.brand ?? ''}
                title="Responder con oferta"
                hint="Tu oferta responde a esta consulta y la marca como respondida."
                submitLabel="Enviar oferta"
                initialQuantity={responding.content?.kind === 'CONSULTA' ? responding.content.quantity : undefined}
                onCancel={() => setRespondingId(null)}
                onSubmit={async (content) => {
                  const ok = await handleRespondWithOffer(responding.id, content);
                  if (ok) setRespondingId(null);
                  return ok;
                }}
              />
            )}

            {countering && counterContent && (
              <OfferCounterForm
                partNumber={countering.partNumber ?? ''}
                brand={countering.brand ?? ''}
                original={counterContent}
                onCancel={() => setCounteringId(null)}
                onSubmit={async (content) => {
                  const ok = await handleCounterOffer(countering.id, threadId, content);
                  if (ok) setCounteringId(null);
                  return ok;
                }}
              />
            )}
          </>
        )}
      </div>

      {confirmOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="thread-close-title">
            <h2 className={styles.modalTitle} id="thread-close-title">
              ¿Cerrar sin acuerdo?
            </h2>
            <p className={styles.modalBody}>
              El hilo quedará cerrado. Si más adelante queréis retomarlo, cualquiera de las dos
              partes puede volver a escribir para reabrirlo.
            </p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.modalCancel} onClick={() => setConfirmOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className={styles.modalConfirm}
                onClick={() => {
                  void confirmClose();
                }}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
