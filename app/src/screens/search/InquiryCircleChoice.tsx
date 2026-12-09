import type { InquiryCircle } from '../../lib/inquiry-scopes';

/**
 * MARCADOR de la tarea `SRCH-CIRCULO` del arnés (add-trade-circles 4.6). Lo sustituye entero el Coder: la insignia
 * «Solo socios» de la fila de SRCH-01 y el diálogo «¿En qué círculo consultas?» del HTML aprobado `SRCH-01-C`.
 * El montaje (`PartSearch.tsx`, `ResultsTable.tsx`) es de Claude Code, a mano.
 */
export function PartnersOnlyBadge() {
  return null;
}

export interface InquiryCircleModalProps {
  orgName: string;
  circles: InquiryCircle[];
  onChoose: (circleId: string) => void;
  onCancel: () => void;
}

export function InquiryCircleModal(_props: InquiryCircleModalProps) {
  return null;
}
