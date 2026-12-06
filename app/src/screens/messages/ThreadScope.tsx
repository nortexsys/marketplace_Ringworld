/* MSG-01-C · MSG-02-C — Ámbito de un hilo: etiqueta de la lista, filtro y selector.
 *
 * Tres piezas presentacionales, sin estado y sin red: si hay que filtrar, abrir otro
 * ámbito o crear su hilo, lo decide el montaje (`Messages.tsx`, `Thread.tsx`) al recibir
 * el callback. Los datos y todos los literales visibles vienen de `lib/thread-scope.ts`
 * (F-048): aquí no se escribe ni un texto a mano.
 *
 * Los botones de los dos grupos son conmutadores (`aria-pressed`), NO pestañas: las del
 * hilo van justo debajo y dos listas de pestañas seguidas se leen mal.
 *
 * No hay fuente de iconos: los dos iconos que hacen falta (dos círculos enlazados y el
 * candado) van como SVG en línea escritos a mano, siempre ocultos a lectores.
 */

import {
  THREAD_SCOPE_TEXTS,
  type ScopeFilterOption,
  type ScopeOption,
  type ThreadScopeTag,
  type ThreadScopeView,
} from '../../lib/thread-scope';
import styles from './ThreadScope.module.css';

/**
 * Las clases de un módulo CSS son `string | undefined` (F-143): se juntan aquí, en un
 * único sitio, para que el `?? ''` no se repita ni se cuele un «undefined» en el atributo.
 */
function cx(...parts: (string | undefined)[]): string {
  let out = '';
  for (const p of parts) {
    if (typeof p === 'string' && p.length > 0) out = out === '' ? p : out + ' ' + p;
  }
  return out;
}

/** Dos círculos enlazados: el icono del ámbito de círculo. */
function CirclesIcon() {
  return (
    <svg
      aria-hidden="true"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
    </svg>
  );
}

interface LockIconProps {
  size?: number | undefined;
  className?: string | undefined;
}

/** Candado: la marca de «Solo lectura» y el aviso del hilo. */
function LockIcon({ size = 12, className }: LockIconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export interface ScopeTagProps {
  scope: ThreadScopeTag;
  readOnly?: boolean | undefined;
}

/**
 * El ámbito de una fila de la lista, con la marca «Solo lectura» si el hilo ya no se
 * puede escribir. Va DENTRO del botón de la fila: solo spans y svg, nunca un bloque.
 */
export function ScopeTag({ scope, readOnly }: ScopeTagProps) {
  const isMarket = scope.circleId === null;
  return (
    <>
      <span
        className={cx(styles.scope, isMarket ? styles.mkt : styles.cir)}
        data-testid="thread-scope"
        data-scope={isMarket ? 'mercado' : 'circulo'}
      >
        {!isMarket && <CirclesIcon />}
        {scope.label}
      </span>
      {readOnly === true && (
        <span className={styles.ro} data-testid="thread-readonly-mark">
          <LockIcon size={10} />
          {THREAD_SCOPE_TEXTS.readOnlyMark}
        </span>
      )}
    </>
  );
}

export interface ScopeFilterBarProps {
  filters: ScopeFilterOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * El filtro por ámbito de encima de la lista. No filtra aquí: avisa con el valor pulsado,
 * también si ya estaba puesto (el montaje decide si eso recarga o no).
 */
export function ScopeFilterBar({ filters, value, onChange }: ScopeFilterBarProps) {
  if (filters.length === 0) return null;
  return (
    <div className={styles.filterBar} data-testid="scope-filter">
      <span className={styles.filterLabel}>{THREAD_SCOPE_TEXTS.scopeLabel}</span>
      <div className={styles.chips} role="group" aria-label={THREAD_SCOPE_TEXTS.filterGroupLabel}>
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            className={styles.chip}
            aria-pressed={f.value === value ? 'true' : 'false'}
            onClick={() => onChange(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface ThreadScopeBarProps {
  view: ThreadScopeView;
  busy: boolean;
  onSelect: (option: ScopeOption) => void;
}

/**
 * El selector de ámbito de la cabecera del hilo: un botón por ámbito con esa empresa, con
 * punto si tiene algo sin leer, y el aviso de solo lectura cuando lo hay.
 *
 * No pinta el campo de escribir ni el nombre de la otra empresa: eso es del montaje, que
 * además quita el campo cuando `view.readOnlyNotice` no es null.
 */
export function ThreadScopeBar({ view, busy, onSelect }: ThreadScopeBarProps) {
  const notice = view.readOnlyNotice;
  return (
    <div className={styles.bar} data-testid="thread-scope-bar">
      <div className={styles.segRow}>
        <span className={styles.segLabel}>{THREAD_SCOPE_TEXTS.scopeLabel}</span>
        <div className={styles.seg} role="group" aria-label={THREAD_SCOPE_TEXTS.selectorGroupLabel}>
          {view.options.map((o) => (
            <button
              key={o.key}
              type="button"
              className={styles.segBtn}
              data-testid="scope-option"
              aria-pressed={o.key === view.current.key ? 'true' : 'false'}
              disabled={busy}
              onClick={() => onSelect(o)}
            >
              {o.circleId !== null && <CirclesIcon />}
              {o.label}
              {o.unread === true && (
                <span
                  className={styles.dot}
                  data-testid="scope-unread-dot"
                  role="img"
                  aria-label={THREAD_SCOPE_TEXTS.unreadDot}
                />
              )}
            </button>
          ))}
        </div>
      </div>
      {notice !== null && (
        <div className={styles.notice} role="status" data-testid="thread-readonly-notice">
          <LockIcon size={14} className={styles.noticeIcon} />
          <span className={styles.noticeText}>{notice}</span>
        </div>
      )}
    </div>
  );
}
