import type { ScopeFilterOption, ScopeOption, ThreadScopeTag, ThreadScopeView } from '../../lib/thread-scope';
import styles from './ThreadScope.module.css';

/**
 * MARCADOR. MSG-AMBITO · el ámbito de los hilos (`add-trade-circles` 4.2; complementos MSG-01-C y MSG-02-C).
 * Lo sustituye entero la corrida del arnés (`harness/tasks/MSG-AMBITO.json`).
 */

export interface ScopeTagProps {
  /** El ámbito del hilo: «Mercado» o el nombre del círculo. */
  scope: ThreadScopeTag;
  /** El hilo ya no se puede escribir: marca «Solo lectura». */
  readOnly?: boolean | undefined;
}

export interface ScopeFilterBarProps {
  /** Todos, Mercado y los círculos, en su orden. */
  filters: ScopeFilterOption[];
  /** El `value` de la opción activa. */
  value: string;
  onChange: (value: string) => void;
}

export interface ThreadScopeBarProps {
  view: ThreadScopeView;
  /** Mientras se cambia de ámbito o se envía, los botones del selector se deshabilitan. */
  busy: boolean;
  onSelect: (option: ScopeOption) => void;
}

export function ScopeTag(_props: ScopeTagProps) {
  return <span className={styles.root} />;
}

export function ScopeFilterBar(_props: ScopeFilterBarProps) {
  return <div className={styles.root} />;
}

export function ThreadScopeBar(_props: ThreadScopeBarProps) {
  return <div className={styles.root} />;
}
