/* =============================================================================
   INV-08 · Precios para socios — diálogos «Editar» e «Importar tarifa».
   Transcritos del HTML aprobado `INV-08 · INV v1.0.html`.
   =============================================================================
   Presentacionales: no leen el fichero, no cifran y no escriben nada. Avisan por
   callback (`onSave`, `onImport`) y cierran con `onClose`. Cada formulario es un
   subcomponente con `key`, de modo que su estado arranca siempre de la prop al
   abrirse. El único efecto es el que escucha Escape.
   ========================================================================== */

import { useEffect, useState } from 'react';
import {
  CURRENCIES,
  PARTNER_PRICES_TEXTS,
  type ImportLayout,
  type ImportMode,
  type PartnerPricesView,
  type PriceDraft,
  type PriceEditor,
} from '../../lib/partner-prices';
import styles from './PartnerPricesDialogs.module.css';

export type PartnerPricesDialog =
  | { kind: 'edit'; editor: PriceEditor }
  | { kind: 'import' };

export interface PartnerPricesDialogsProps {
  dialog: PartnerPricesDialog | null;
  view: PartnerPricesView;
  busy: boolean;
  error: string | null;
  importResult: string | null;
  onClose: () => void;
  onSave: (drafts: PriceDraft[]) => void;
  onImport: (file: File, layout: ImportLayout, mode: ImportMode) => void;
}

/** Une clases del módulo sin arrastrar los `undefined` de F-143. */
function cls(...names: (string | undefined)[]): string {
  return names.filter((n): n is string => !!n).join(' ');
}

/** El único efecto permitido: Escape cierra el diálogo abierto. */
function useEscape(onClose: () => void): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
    };
  }, [onClose]);
}

export function PartnerPricesDialogs(props: PartnerPricesDialogsProps) {
  const { dialog, view, busy, error, importResult, onClose, onSave, onImport } = props;

  if (dialog === null) return null;

  return (
    <div className={styles.overlay}>
      {dialog.kind === 'edit' ? (
        <EditDialog
          key={`edit|${dialog.editor.partKey}|${dialog.editor.brandKey}`}
          editor={dialog.editor}
          busy={busy}
          error={error}
          onClose={onClose}
          onSave={onSave}
        />
      ) : (
        <ImportDialog
          key="import"
          view={view}
          busy={busy}
          error={error}
          importResult={importResult}
          onClose={onClose}
          onImport={onImport}
        />
      )}
    </div>
  );
}

/* ── Editar: un precio por círculo de una referencia y marca ─────────────── */

interface EditDialogProps {
  editor: PriceEditor;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (drafts: PriceDraft[]) => void;
}

function EditDialog({ editor, busy, error, onClose, onSave }: EditDialogProps) {
  const [drafts, setDrafts] = useState<PriceDraft[]>(() =>
    editor.circles.map((c) => ({ circleId: c.circleId, amount: c.amount, currency: c.currency })),
  );

  useEscape(onClose);

  const update = (circleId: string, patch: Partial<PriceDraft>): void => {
    setDrafts((prev) => prev.map((d) => (d.circleId === circleId ? { ...d, ...patch } : d)));
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="price-editor-title" className={styles.modal}>
      <h2 id="price-editor-title" className={styles.modalTitle}>
        {editor.title}
      </h2>
      <p className={styles.modalIntro}>{PARTNER_PRICES_TEXTS.editorIntro}</p>

      {editor.circles.map((c, index) => {
        const draft = drafts[index];
        const locked = c.disabled || busy;
        return (
          <div key={c.circleId} className={styles.editRow} data-testid="price-editor-row" data-circle-id={c.circleId}>
            <div className={styles.editCircle}>
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none">
                <circle cx="9.5" cy="12" r="6" stroke="currentColor" strokeWidth="1.6" />
                <circle cx="14.5" cy="12" r="6" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <span>{c.label}</span>
              {c.badge !== null && <span className={cls(styles.badge, styles.warn)}>{c.badge}</span>}
            </div>
            <input
              type="text"
              inputMode="decimal"
              className={styles.inp}
              aria-label={PARTNER_PRICES_TEXTS.editorAmountLabel(c.label)}
              placeholder={PARTNER_PRICES_TEXTS.editorAmountPlaceholder}
              value={draft?.amount ?? ''}
              disabled={locked}
              onChange={(e) => update(c.circleId, { amount: e.target.value })}
            />
            <select
              className={styles.inp}
              aria-label={PARTNER_PRICES_TEXTS.editorCurrencyLabel(c.label)}
              value={draft?.currency ?? c.currency}
              disabled={locked}
              onChange={(e) => update(c.circleId, { currency: e.target.value })}
            >
              {CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </div>
        );
      })}

      <p className={styles.hint}>{PARTNER_PRICES_TEXTS.editorEmptyHint}</p>

      {error !== null && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.btnSec} onClick={onClose}>
          {PARTNER_PRICES_TEXTS.cancel}
        </button>
        <button
          type="button"
          className={styles.btnPri}
          data-testid="price-editor-save"
          disabled={busy}
          onClick={() => onSave(drafts)}
        >
          {PARTNER_PRICES_TEXTS.save}
        </button>
      </div>
    </div>
  );
}

/* ── Importar tarifa ────────────────────────────────────────────────────── */

interface ImportDialogProps {
  view: PartnerPricesView;
  busy: boolean;
  error: string | null;
  importResult: string | null;
  onClose: () => void;
  onImport: (file: File, layout: ImportLayout, mode: ImportMode) => void;
}

function ImportDialog({ view, busy, error, importResult, onClose, onImport }: ImportDialogProps) {
  const writable = view.circles.filter((c) => c.canWrite);
  const [single, setSingle] = useState(false);
  const [circleId, setCircleId] = useState(writable[0]?.id ?? '');
  const [mode, setMode] = useState<ImportMode>('MERGE');
  const [file, setFile] = useState<File | null>(null);

  useEscape(onClose);

  const apply = (): void => {
    if (file === null) return;
    const layout: ImportLayout = single ? { kind: 'single', circleId } : { kind: 'columns' };
    onImport(file, layout, mode);
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="tariff-import-title" className={styles.modal}>
      <h2 id="tariff-import-title" className={styles.modalTitle}>
        {PARTNER_PRICES_TEXTS.importTitle}
      </h2>
      <p className={styles.modalIntro}>{PARTNER_PRICES_TEXTS.importIntro}</p>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{PARTNER_PRICES_TEXTS.importLayoutGroup}</legend>
        <label className={styles.radioOpt}>
          <input
            type="radio"
            name="tariff-import-layout"
            value="columns"
            checked={!single}
            onChange={() => setSingle(false)}
          />
          <span>{PARTNER_PRICES_TEXTS.importLayoutColumns}</span>
        </label>
        <label className={styles.radioOpt}>
          <input
            type="radio"
            name="tariff-import-layout"
            value="single"
            checked={single}
            onChange={() => setSingle(true)}
          />
          <span>{PARTNER_PRICES_TEXTS.importLayoutSingle}</span>
        </label>
        <select
          className={styles.inp}
          aria-label={PARTNER_PRICES_TEXTS.importSingleCircleLabel}
          value={circleId}
          disabled={!single}
          onChange={(e) => setCircleId(e.target.value)}
        >
          {writable.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{PARTNER_PRICES_TEXTS.importModeGroup}</legend>
        <label className={styles.radioOpt}>
          <input
            type="radio"
            name="tariff-import-mode"
            value="MERGE"
            checked={mode === 'MERGE'}
            onChange={() => setMode('MERGE')}
          />
          <span>{PARTNER_PRICES_TEXTS.importModeMerge}</span>
        </label>
        <label className={styles.radioOpt}>
          <input
            type="radio"
            name="tariff-import-mode"
            value="REPLACE"
            checked={mode === 'REPLACE'}
            onChange={() => setMode('REPLACE')}
          />
          <span>{PARTNER_PRICES_TEXTS.importModeReplace}</span>
        </label>
      </fieldset>

      <p className={styles.hint}>{PARTNER_PRICES_TEXTS.importNoMarketColumn}</p>

      <label className={styles.fileLabel} htmlFor="tariff-import-file">
        {PARTNER_PRICES_TEXTS.importChoose}
      </label>
      <input
        id="tariff-import-file"
        type="file"
        className={styles.file}
        data-testid="tariff-file"
        accept=".csv,.tsv,.txt,.xlsx"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />

      {busy && (
        <p role="status" className={styles.hint}>
          {PARTNER_PRICES_TEXTS.importReading}
        </p>
      )}

      {importResult !== null && (
        <p role="status" data-testid="tariff-import-result" className={styles.hint}>
          {importResult}
        </p>
      )}

      {error !== null && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.btnSec} onClick={onClose}>
          {PARTNER_PRICES_TEXTS.cancel}
        </button>
        <button
          type="button"
          className={styles.btnPri}
          data-testid="tariff-import-apply"
          disabled={file === null || busy}
          onClick={apply}
        >
          {PARTNER_PRICES_TEXTS.importApply}
        </button>
      </div>
    </div>
  );
}
