import {
  ageLabel,
  ageLevel,
  freshnessNote,
  countryName,
  daysSince,
  leadTimeLabel,
  meetsMinQuantity,
  quantityLabel,
  type SearchResultRow,
  type Sort,
  type SortColumn,
} from '../../lib/search';
import { PartnersOnlyBadge } from './InquiryCircleChoice';
import { MemberPriceCell, OrderButton } from './DirectOrder';
import type { MemberPriceCell as MemberPriceCellData } from '../../lib/member-prices';
import { MEMBER_PRICE_TEXTS } from '../../lib/member-prices';
import styles from './ResultsTable.module.css';

interface Props {
  rows: SearchResultRow[];
  sort: Sort | null;
  selected: ReadonlySet<string>;
  minQuantity: number | null;
  now?: Date;
  onSort: (column: SortColumn) => void;
  onToggleRow: (lineId: string) => void;
  onToggleFavorite: (orgId: string) => void;
  onConsult: (lineId: string) => void;
  onContact: (orgId: string) => void;
  /** Contactar la empresa de la fila (abre el hilo, o el primer mensaje si no hay). Sin él el botón queda apagado con su motivo. */
  onContactOrganization?: ((orgId: string, reference?: { partNumber: string; brand: string }) => void) | undefined;
  /**
   * Las líneas «solo socios» de la página (`lib/inquiry-scopes.ts`, add-trade-circles 4.6): llevan la insignia
   * junto a la marca (SRCH-01-C). Montaje a mano de Claude Code.
   */
  partnersOnlyIds?: ReadonlySet<string> | undefined;
  /**
   * «Precio de socio» por línea (`lib/member-prices.ts`, add-purchase-orders 4.3, SRCH-01-C). Con él la tabla lleva
   * una columna más antes de Acciones; sin él, las diez de siempre. Montaje a mano de Claude Code.
   */
  memberPrices?: ReadonlyMap<string, MemberPriceCellData[]> | undefined;
  onOrder?: ((lineId: string) => void) | undefined;
}

/**
 * Las diez columnas de la spec §3, en el orden fijo e inamovible (§7).
 * Las ordenables son las seis de `SORTABLE_COLUMNS`; Checkbox, Referencia,
 * Empresa y Acciones no lo son.
 */
const COLUMNS: { key?: SortColumn; label: string; sortable: boolean; isControl?: boolean }[] = [
  { label: 'Seleccionar fila', sortable: false, isControl: true },
  { label: 'Referencia', sortable: false },
  { label: 'Marca', key: 'brand', sortable: true },
  { label: 'Cantidad', key: 'quantity', sortable: true },
  { label: 'Plazo', key: 'leadTime', sortable: true },
  { label: 'Empresa', sortable: false },
  { label: 'País', key: 'country', sortable: true },
  { label: 'Antigüedad', key: 'age', sortable: true },
  { label: 'Favoritos', key: 'favorites', sortable: true },
  { label: 'Acciones', sortable: false, isControl: true },
];

/**
 * Tabla de resultados de SRCH-01.
 *
 * Presentacional: pinta las filas en el orden que recibe y no carga datos.
 * El estado vacío vive aquí, dentro de la tabla, porque "no hay filas" es un
 * estado de la lista y no de la pantalla.
 */
export function ResultsTable({
  rows,
  sort,
  selected,
  minQuantity,
  now,
  onSort,
  onToggleRow,
  onToggleFavorite,
  onConsult,
  onContact,
  onContactOrganization,
  partnersOnlyIds,
  memberPrices,
  onOrder,
}: Props) {
  // «Precio de socio» (SRCH-01-C) va entre Favoritos y Acciones, solo cuando el montaje da los precios.
  const columnas = memberPrices
    ? [...COLUMNS.slice(0, -1), { label: MEMBER_PRICE_TEXTS.column, sortable: false }, ...COLUMNS.slice(-1)]
    : COLUMNS;
  const nowValue = now ?? new Date();

  return (
    <div className={styles.tableOuter}>
      <table className={styles.table}>
        <thead>
          <tr>
            {columnas.map((col, i) => {
              /**
               * Las dos cosas se calculan UNA vez y ya estrechadas, y esa es la
               * corrección: el artefacto comprobaba `col.sortable && col.key` en
               * la clase y en el `onClick`, pero no en `aria-sort`, y ahí
               * `sort?.column === col.key` con `sort` a null y `col.key`
               * `undefined` compara `undefined === undefined` — da **true** y
               * entra a leer `sort.direction` de un null. No era un aviso de
               * tipos: la tabla reventaba al primer render sin ordenación, que
               * es el estado inicial de la pantalla.
               */
              const sortKey = col.sortable ? col.key : undefined;
              const activeSort =
                sort !== null && sortKey !== undefined && sort.column === sortKey ? sort : null;

              const cls = [styles.th];
              if (i === 0) cls.push(styles.thChk);
              if (sortKey) {
                cls.push(styles.sortable);
                if (activeSort) {
                  cls.push(activeSort.direction === 'asc' ? styles.sortAsc : styles.sortDesc);
                }
              }
              const ariaSort = activeSort
                ? activeSort.direction === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined;
              return (
                <th key={col.label} className={cls.join(' ')} aria-sort={ariaSort} scope="col">
                  {/*
                   * La cabecera ordenable es un BOTÓN dentro del `<th>`, no un
                   * `onClick` sobre la celda. El artefacto ponía el manejador en
                   * el `<th>`: funciona con ratón y no existe con teclado — no
                   * recibe foco, no responde a Enter ni a Espacio y ningún lector
                   * de pantalla lo anuncia como accionable. La spec §3 pide
                   * ordenar «clic en cabecera», y el `aria-sort` que ya estaba
                   * puesto promete precisamente un control que aquí no lo era.
                   */}
                  {sortKey ? (
                    <button type="button" className={styles.sortButton} onClick={() => onSort(sortKey)}>
                      {col.label}
                    </button>
                  ) : col.isControl ? (
                    <span className={styles.srOnly}>{col.label}</span>
                  ) : (
                    col.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columnas.length} className={`${styles.td} ${styles.emptyCell}`}>
                No hemos encontrado stock con estos filtros.
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const days = daysSince(row.lastUploadAt, nowValue);
              return (
                <tr key={row.id} className={row.consulted ? `${styles.row} ${styles.consulted}` : styles.row}>
                  <td className={`${styles.td} ${styles.tdChk}`}>
                    <input
                      type="checkbox"
                      className={styles.checkbox}
                      checked={selected.has(row.id)}
                      onChange={() => onToggleRow(row.id)}
                      aria-label={`Seleccionar ${row.partNumber}`}
                    />
                  </td>
                  <td className={styles.td}>
                    <span className={styles.ref}>{row.partNumber}</span>
                  </td>
                  <td className={styles.td}>
                    <span className={styles.brandBadge}>{row.brand}</span>
                    {partnersOnlyIds?.has(row.id) && <> <PartnersOnlyBadge /></>}
                  </td>
                  <td className={styles.td}>
                    <span
                      className={`${styles.qty} ${meetsMinQuantity(row.quantity, minQuantity) ? styles.ok : styles.low}`}
                    >
                      {quantityLabel(row.quantity)}
                    </span>
                  </td>
                  <td className={styles.td}>
                    <span className={styles.leadTime}>{leadTimeLabel(row.leadTimeDays)}</span>
                  </td>
                  <td className={styles.td}>
                    <span className={styles.company}>{row.orgName}</span>
                  </td>
                  <td className={styles.td}>
                    <span className={styles.countryBadge}>{countryName(row.country)}</span>
                  </td>
                  <td className={styles.td}>
                    <span className={`${styles.age} ${days > 7 ? styles.stale : ''} ${ageLevel(days) === 'critical' ? styles.critical : ''}`}>{ageLabel(days)}</span>
                    {freshnessNote(days) && <span className={styles.ageNote}>{freshnessNote(days)}</span>}
                  </td>
                  <td className={styles.td}>
                    {/* F-038: el estado de favorito se distingue por aria-pressed,
                        no solo por color. El recuento agregado es texto visible. */}
                    <button
                      type="button"
                      className={styles.favButton}
                      aria-pressed={row.isFavorite}
                      aria-label={`${row.isFavorite ? 'Quitar' : 'Marcar'} favorito de ${row.orgName}`}
                      onClick={() => onToggleFavorite(row.orgId)}
                    >
                      <span className={styles.favStar} aria-hidden="true">
                        ★
                      </span>
                      <span>{row.favoriteCount}</span>
                    </button>
                  </td>
                  {memberPrices && (
                    <td className={styles.td}>
                      <MemberPriceCell cells={memberPrices.get(row.id)} />
                    </td>
                  )}
                  <td className={styles.td}>
                    {/* F-100: los dos van APAGADOS Y CON EL MOTIVO, como el de
                        watchers (F-023 e). Su wiring quedó fuera del día 10, pero
                        el botón se quedó vivo: clic y silencio. Delante de alguien
                        que no conoce la aplicación, un botón que no responde
                        parece una aplicación rota; uno apagado que explica por qué
                        parece una versión con alcance. `onConsult`/`onContact` se
                        conservan —un botón deshabilitado no los dispara— porque
                        son el contrato del componente para cuando exista FL-MSG-01. */}
                    <div className={styles.actions}>
                      {memberPrices && onOrder && (
                        <OrderButton cells={memberPrices.get(row.id)} onOrder={() => onOrder(row.id)} />
                      )}
                      <button
                        type="button"
                        className={styles.consult}
                        disabled={!selected.has(row.id) || row.consulted}
                        title={
                          row.consulted
                            ? 'Ya consultada anteriormente'
                            : selected.has(row.id)
                              ? 'Enviar la consulta de esta línea'
                              : 'Marca la fila para poder consultarla.'
                        }
                        onClick={() => onConsult(row.id)}
                      >
                        Consultar
                      </button>
                      <button
                        type="button"
                        className={styles.contact}
                        disabled={!onContactOrganization}
                        title={
                          onContactOrganization
                            ? 'Abre tu hilo con esta empresa'
                            : 'El hilo libre con el proveedor está fuera del alcance de esta versión'
                        }
                        onClick={() =>
                          onContactOrganization
                            ? // PO, 20-nov-2026: la referencia de la línea etiqueta el hilo que se abre (0083).
                              onContactOrganization(row.orgId, { partNumber: row.partNumber, brand: row.brand })
                            : onContact(row.orgId)
                        }
                      >
                        Contactar
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
