# Tareas: block-writes-to-suspended-org

Construcción a mano por Claude Code (Opus 5.5): es RLS y no pasa por el arnés (`CLAUDE.md` §3).

## 1. Especificación
- [x] 1.1 `proposal.md`, delta de `messaging-and-negotiation` y `trazabilidad.csv` del change (14-dic-2026).

## 2. Base
- [x] 2.1 `0106`: `app.thread_scope_writable` exige que la otra esté `APPROVED`; `thread_write_state` devuelve
      `OTRA_NO_DISPONIBLE`.
- [x] 2.2 Banco `30_no_escribir_a_suspendida.sql` en `run.sh`: cada vía rechazada con la otra suspendida, con un
      ancla que pasa al reactivarla, y el estado de escritura en el mercado y en el círculo.
- [x] 2.3 Aplicar en e2e y producción; paridad (14-dic-2026: 107 registradas en las dos, catálogo comprobado).

## 3. Cliente
- [x] 3.1 `lib/thread-scope.ts`: estado `OTRA_NO_DISPONIBLE` y su aviso; test.

## 4. Pendiente
- [ ] 4.1 Fable 5.2 sobre `0106`, con el resto de círculos y pedidos (aplazado por el PO el 9-dic).
