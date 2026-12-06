import { useCallback, useEffect, useRef, useState } from 'react';
import { reencryptOwnCirclePrices } from '../../lib/circle-reencrypt';
import { readImportFile } from '../../lib/inventory-import';
import { currentKeyPair } from '../../lib/keys';
import {
  type CircleScope,
  type ImportLayout,
  type ImportMode,
  PARTNER_PRICES_TEXTS,
  type PartnerPricesView,
  type PriceDraft,
  type TariffFilter,
  type TariffPage,
  type TariffRow,
  type TariffSession,
  applyTariffImport,
  downloadTariffCsv,
  loadPartnerPrices,
  planTariffImport,
  priceEditorFor,
  savePrices,
  searchTariff,
  setCircleScope,
  setMarketHidden,
  setPartnersOnly,
  tariffFileName,
} from '../../lib/partner-prices';
import type { MemberProfile } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import styles from './PartnerPrices.module.css';
import { PartnerPricesBoard } from './PartnerPricesBoard';
import { type PartnerPricesDialog, PartnerPricesDialogs } from './PartnerPricesDialogs';

/**
 * INV-08 · Precios para socios: el montaje, a mano (`add-trade-circles` 4.3). Carga la vista y los llaveros,
 * recifra en segundo plano lo propio que quedó en una versión vieja, busca y filtra, abre y cierra los diálogos,
 * llama a `lib/partner-prices.ts` y recarga. Lo que se pinta lo escriben `PartnerPricesBoard` y
 * `PartnerPricesDialogs` (el Coder, `harness/tasks/INV-08.json`).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export function PartnerPrices({ profile, onBack }: { profile: MemberProfile; onBack: () => void }) {
  const [view, setView] = useState<PartnerPricesView | null>(null);
  const [session, setSession] = useState<TariffSession | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState<{ text: string; filter: TariffFilter | null; page: number } | null>(null);
  const [page, setPage] = useState<TariffPage | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<PartnerPricesDialog | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const reencrypting = useRef(false);

  const carga = useCallback(async () => {
    const keyPair = currentKeyPair();
    if (!keyPair) throw new Error('Tu clave no está cargada en esta sesión: vuelve a entrar.');
    const r = await loadPartnerPrices(supabase, {
      me: { memberId: profile.id, orgId: profile.orgId, keyPair },
      role: profile.role,
    });
    setView(r.view);
    setSession(r.session);
    return r;
  }, [profile.id, profile.orgId, profile.role]);

  /** Recifra en segundo plano lo propio que quedó en una versión vieja (ADR-005 D-6, paso 3), círculo a círculo. */
  const recifra = useCallback(
    async (v: PartnerPricesView, s: TariffSession) => {
      if (reencrypting.current) return;
      reencrypting.current = true;
      try {
        for (const c of v.circles) {
          const keyring = s.keyrings.get(c.id);
          if (!c.canWrite || c.pending === 0 || !keyring) continue;
          try {
            await reencryptOwnCirclePrices(supabase, {
              keyring,
              ownerOrgId: profile.orgId,
              onProgress: (p) =>
                setProgress((prev) => ({ ...prev, [c.id]: PARTNER_PRICES_TEXTS.reencryptNotice(c.name, p.done, p.total) })),
            });
          } catch {
            // Se reanuda en la próxima entrada: el recifrado es idempotente por `key_version`.
          }
          setProgress((prev) => {
            const { [c.id]: _hecho, ...resto } = prev;
            return resto;
          });
        }
        await carga();
      } finally {
        reencrypting.current = false;
      }
    },
    [carga, profile.orgId],
  );

  useEffect(() => {
    let vivo = true;
    carga()
      .then((r) => {
        if (vivo) void recifra(r.view, r.session);
      })
      .catch((e: unknown) => {
        if (vivo) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      vivo = false;
    };
  }, [carga, recifra]);

  const busca = useCallback(
    async (q: { text: string; filter: TariffFilter | null; page: number }, v = view, s = session) => {
      if (!v || !s) return;
      setApplied(q);
      if (q.text.trim() === '' && q.filter === null) {
        setPage(null);
        return;
      }
      setSearching(true);
      setError(null);
      try {
        setPage(await searchTariff(supabase, s, v, q));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setSearching(false);
      }
    },
    [view, session],
  );

  /** Tras escribir: recarga el resumen y repite la búsqueda en curso, con la vista nueva. */
  const refresca = async () => {
    const r = await carga();
    if (applied) await busca(applied, r.view, r.session);
  };

  const ejecuta = async (accion: () => Promise<unknown>, okNotice: string | null = null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await accion();
      await refresca();
      setNotice(okNotice);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <div className={styles.screen}>
        <p role="alert">{loadError}</p>
      </div>
    );
  if (!view || !session)
    return (
      <div className={styles.screen}>
        <p role="status">{PARTNER_PRICES_TEXTS.loading}</p>
      </div>
    );

  return (
    <div className={styles.screen}>
      <PartnerPricesBoard
        view={view}
        progress={Object.values(progress)}
        search={search}
        filter={applied?.filter ?? null}
        page={page}
        searching={searching}
        busy={busy}
        error={error}
        notice={notice}
        onBack={onBack}
        onSearchChange={setSearch}
        onSearchSubmit={() => void busca({ text: search, filter: applied?.filter ?? null, page: 1 })}
        onSearchClear={() => {
          setSearch('');
          setApplied(null);
          setPage(null);
        }}
        onFilter={(filter) => void busca({ text: search, filter, page: 1 })}
        onPage={(n) => void busca({ text: applied?.text ?? search, filter: applied?.filter ?? null, page: n })}
        onEdit={(row: TariffRow) => {
          setDialogError(null);
          setDialog({ kind: 'edit', editor: priceEditorFor(row, view) });
        }}
        onPartnersOnly={(row, value) => {
          if (row.lineId) void ejecuta(() => setPartnersOnly(supabase, row.lineId as string, value));
        }}
        onMarketHidden={(hidden) => void ejecuta(() => setMarketHidden(supabase, hidden))}
        onCircleScope={(circleId: string, scope: CircleScope) => void ejecuta(() => setCircleScope(supabase, circleId, scope))}
        onDownload={() =>
          void ejecuta(async () => {
            const csv = await downloadTariffCsv(supabase, session, view);
            const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = tariffFileName();
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          })
        }
        onImport={() => {
          setDialogError(null);
          setImportResult(null);
          setDialog({ kind: 'import' });
        }}
      />
      <PartnerPricesDialogs
        dialog={dialog}
        view={view}
        busy={busy}
        error={dialogError}
        importResult={importResult}
        onClose={() => {
          setDialog(null);
          setImportResult(null);
        }}
        onSave={(drafts: PriceDraft[]) => {
          if (dialog?.kind !== 'edit') return;
          const { partKey, brandKey } = dialog.editor;
          setBusy(true);
          setDialogError(null);
          void savePrices(supabase, session, view, { partKey, brandKey, drafts })
            .then(async () => {
              setDialog(null);
              await refresca();
              setNotice(PARTNER_PRICES_TEXTS.savedNotice);
            })
            .catch((e: unknown) => setDialogError(e instanceof Error ? e.message : String(e)))
            .finally(() => setBusy(false));
        }}
        onImport={(file: File, layout: ImportLayout, mode: ImportMode) => {
          setBusy(true);
          setDialogError(null);
          setImportResult(null);
          void (async () => {
            try {
              const leido = await readImportFile(file);
              if (leido.kind !== 'ok') throw new Error(PARTNER_PRICES_TEXTS.importUnreadable(leido.name));
              const plan = planTariffImport(leido.file, layout, view);
              if (plan.error) throw new Error(plan.error);
              const n = await applyTariffImport(supabase, session, plan, mode);
              const partes = [PARTNER_PRICES_TEXTS.importDone(n)];
              if (plan.rejected.length > 0) partes.push(PARTNER_PRICES_TEXTS.importRejected(plan.rejected.length));
              setImportResult(partes.join(' '));
              await refresca();
            } catch (e) {
              setDialogError(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
    </div>
  );
}
