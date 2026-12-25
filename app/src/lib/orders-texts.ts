/**
 * Textos y formatos de las pantallas de pedidos (`add-purchase-orders` §4), literales del HTML aprobado
 * (`openspec/design-gui/ringworld-v1/PED-01 · Pedidos v1.0.html`). La pantalla los pinta TAL CUAL (F-048).
 *
 * Escrito por Claude Code (Opus 5.5) a mano: es precondición de las pantallas que genera el arnés.
 */

import type { OrderStatus } from './orders';

export const ORDERS_TEXTS = {
  eyebrow: 'Compras y ventas',
  title: 'Pedidos',
  subtitle:
    'Cada pedido nace al aceptar una oferta o al pedir directamente a una socia de un círculo. Precio, transporte y plazo van cifrados: se ordenan y se suman en tu navegador.',
  e2ee: 'Precios y adjuntos cifrados de extremo a extremo',
  tabCustomer: 'Soy cliente',
  tabSupplier: 'Soy proveedor',
  /** `· 2 nuevos` junto a la pestaña; nada si no hay. */
  newInTab: (n: number) => (n <= 0 ? '' : n === 1 ? '· 1 nuevo' : `· ${n} nuevos`),
  chipAll: 'Todos',
  searchPlaceholder: 'Empresa, referencia o número',
  searchLabel: 'Buscar pedidos',
  clearSearch: 'Borrar búsqueda',
  colNumbers: 'Nº de pedido y envío',
  colCompany: 'Empresa y ámbito',
  colReference: 'Referencia + Marca',
  colQuantity: 'Cantidad',
  colPrice: 'Precio',
  colAmount: 'Importe',
  colStatus: 'Estado',
  colDate: 'Fecha',
  /** Ámbito de un pedido sin círculo. */
  scopeMarket: 'Mercado',
  /** Ámbito de un pedido de un círculo cuyo nombre ya no se ve (se salió de él, Q-1). */
  scopeCircleUnknown: 'Círculo',
  attachmentsTitle: 'Adjuntos',
  shipmentPrefix: 'Envío',
  noNumber: '—',
  /** Precio o importe que no se puede descifrar en esta sesión. */
  unknownValue: '—',
  unknownValueTitle: 'Cifrado: no hay clave en esta sesión',
  flaggedTitle: 'Pedido que tu navegador ha marcado: ábrelo para ver el motivo.',
  legendFlagged: 'Pedido que tu navegador ha marcado: ábrelo para ver el motivo.',
  legendNew:
    'Barra azul a la izquierda de una fila: pedido nuevo, o cambiado por la otra empresa, desde la última vez que abriste Pedidos.',
  loading: 'Cargando pedidos…',
  emptyCustomer: 'Todavía no tienes pedidos como cliente.',
  emptySupplier: 'Todavía no tienes pedidos como proveedor.',
  emptyFiltered: 'Ningún pedido coincide con el filtro.',
  sortBy: (col: string) => `Ordenar por ${col}`,
  /** Aviso al proveedor (`supplier-over-stock`, PO 15-dic-2026). Solo lo ve el proveedor. */
  overStockBanner: (n: number) =>
    n === 1
      ? 'Tienes 1 pedido en curso que supera el stock que publicas en la plataforma.'
      : `Tienes ${n} pedidos en curso que superan el stock que publicas en la plataforma.`,
  overStockHint: 'Se suma lo pedido desde tu última carga de stock. Revísalos antes de expedir.',
  overStockShow: 'Ver en Soy proveedor',
  overStockBadge: 'Supera stock',
  overStockTitle: (ordered: number, stock: number) =>
    `Desde tu última carga te han pedido ${ordered} y publicas ${stock}.`,
} as const;

/** El tono de la insignia de estado (`.badge.info`, `.ok`, `.neu`, `.warn` del aprobado). */
export const ORDER_STATUS_TONE: Record<OrderStatus, 'info' | 'ok' | 'neu' | 'warn'> = {
  EN_CURSO: 'info',
  ENTREGADO: 'ok',
  CANCELADO: 'neu',
  DEVUELTO: 'warn',
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `1-dic` (fecha corta del aprobado), en hora de Madrid. */
export function formatOrderDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const partes = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric' })
    .formatToParts(d);
  const dia = partes.find((p) => p.type === 'day')?.value ?? '';
  const mes = Number(partes.find((p) => p.type === 'month')?.value ?? '0');
  return `${dia}-${MESES[mes - 1] ?? ''}`;
}

/** `4,85 EUR`: dos decimales como mínimo, hasta cuatro si los lleva. `—` sin valor. */
export function formatOrderMoney(value: number | null, currency: string | null): string {
  if (value === null || !currency) return ORDERS_TEXTS.unknownValue;
  const n = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: true })
    .format(value);
  return `${n} ${currency}`;
}

/** Textos de la ficha del pedido (PED-02 · Ficha del pedido v1.0), literales del aprobado. */
export const ORDER_DETAIL_TEXTS = {
  back: 'Pedidos',
  breadcrumbCustomer: 'Soy cliente',
  breadcrumbSupplier: 'Soy proveedor',
  title: (numero: string | null) => (numero ? `Pedido ${numero}` : 'Pedido sin número'),
  originDirect: 'Pedido directo',
  originOffer: 'Oferta aceptada',
  customer: (n: string) => `Cliente: ${n}`,
  supplier: (n: string) => `Proveedor: ${n}`,
  createdAt: (fecha: string, hora: string) => `· creado el ${fecha} a las ${hora}`,
  flagMismatch: 'El precio no coincide con tu inventario.',
  flagMismatchBody: (circulo: string) =>
    `El precio de este pedido no es el que guardaba la copia de tu fila de precio en «${circulo}». Revísalo antes de servirlo; puedes cancelarlo.`,
  flagStale: 'El pedido usa un precio anterior al vigente.',
  overStock: 'Supera tu stock publicado.',
  overStockBody: (ordered: number, stock: number) =>
    `Desde tu última carga de stock te han pedido ${ordered} de esta referencia, con este pedido incluido, y publicas ${stock}. La empresa que pide no ve este aviso.`,
  flagStaleBody:
    'La copia de tu fila de precio que lleva este pedido es anterior al último precio que escribiste desde este dispositivo. Revísalo antes de servirlo; puedes cancelarlo.',
  freshnessUnknown:
    'No se puede confirmar que este sea tu último precio: este navegador no guarda cuándo lo cargaste (pasa si lo cargaste en otro navegador o en una ventana privada).',
  checkUnavailable: 'El precio de este pedido no se pudo comprobar en esta sesión.',
  unreadable: 'El contenido de este pedido no se puede abrir con tu clave.',
  unreadableBody:
    'Es normal si cambiaste tu clave de seguridad después de recibirlo. Si no la has cambiado, confirma el precio con el cliente antes de servirlo.',
  sectionOrder: 'Pedido',
  reference: 'Referencia',
  quantity: 'Cantidad',
  unitPrice: 'Precio unitario',
  amount: 'Importe',
  shipping: 'Transporte',
  leadTime: 'Plazo',
  leadTimeDays: (d: number) => (d === 1 ? '1 día' : `${d} días`),
  notes: 'Nota',
  none: '—',
  sectionNumbers: 'Números',
  customerOrderNumber: 'Nº de pedido',
  shipmentNumber: 'Envío número',
  returnNumber: 'Nº de devolución',
  notSet: 'Sin poner',
  customerNumberPlaceholder: 'PO-2026-0412',
  shipmentNumberPlaceholder: 'ALB-88231',
  returnNumberPlaceholder: 'DEV-2026-031',
  download: (nombre: string) => `Descargar ${nombre}`,
  save: 'Guardar',
  numbersHint: 'Cada parte pone y cambia solo su número. Los números van en claro.',
  sectionActions: 'Acciones',
  markDelivered: 'Marcar entregado',
  cancelOrder: 'Cancelar pedido',
  registerReturn: 'Registrar devolución',
  deliverNeedsShipment: 'Para marcarlo entregado hace falta el Envío número.',
  readOnly: 'Solo lectura',
  sectionAttachments: 'Adjuntos',
  attachSupplier: 'Adjuntar albarán o factura',
  attachCustomer: 'Adjuntar orden de compra',
  attachmentsHint:
    'PDF, PNG o JPG, hasta 10 MB. Se cifra en tu navegador. Un adjunto no se borra: si te equivocas, anúlalo y sube otro.',
  attachConfirmTitle: 'Adjuntar documento',
  attachConfirmBody: (nombre: string) =>
    `Vas a adjuntar «${nombre}». Un adjunto no se borra: si te equivocas, podrás anularlo, pero seguirá en la ficha, tachado, como registro.`,
  attachConfirm: 'Adjuntar',
  voidAction: 'Anular',
  voidAria: (nombre: string) => `Anular ${nombre}`,
  voidTitle: 'Anular adjunto',
  voidBody: (nombre: string) =>
    `«${nombre}» quedará tachado como anulado, con tu nombre, y lo verá la otra empresa. El fichero no se borra: sigue en el pedido como registro. No se puede deshacer.`,
  voidedBy: (quien: string, cuando: string) => `Anulado por ${quien} · ${cuando}`,
  voided: 'Anulado',
  attachmentLine: (tipo: string, empresa: string, cuando: string) => `${tipo} · ${empresa} · ${cuando}`,
  attachmentLocked: 'Documento cifrado: no hay clave en esta sesión',
  noAttachments: 'Sin adjuntos todavía.',
  sectionHistory: 'Historial',
  cancelTitle: 'Cancelar pedido',
  cancelBody:
    'El pedido pasará a Cancelado sin que la otra empresa tenga que confirmarlo. No se puede deshacer. Quedará en el historial con tu nombre.',
  dialogBack: 'Volver',
  returnTitle: 'Registrar devolución',
  returnBody: 'Cuando hayas recibido la mercancía devuelta. La devolución es del pedido entero.',
  returnNumberLabel: 'Número de devolución',
  returnFileLabel: 'Albarán de devolución o factura rectificativa',
  chooseFile: 'Elegir fichero',
  returnFileHint: 'Obligatorio. PDF, PNG o JPG, hasta 10 MB.',
  loading: 'Cargando el pedido…',
  working: 'Guardando…',
} as const;

/** `1-dic 09:20` (historial y adjuntos), en hora de Madrid. */
export function formatOrderDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(d);
  return `${formatOrderDate(iso)} ${hora}`;
}

/** `1-dic-2026` y `09:14` por separado, para la cabecera de la ficha. */
export function formatOrderCreated(iso: string): { fecha: string; hora: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { fecha: '—', hora: '—' };
  const anio = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(d);
  const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(d);
  return { fecha: `${formatOrderDate(iso)}-${anio}`, hora };
}
