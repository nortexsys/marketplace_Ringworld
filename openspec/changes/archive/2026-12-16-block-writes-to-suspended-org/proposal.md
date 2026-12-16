# Change: block-writes-to-suspended-org

**Estado:** propuesto el 14-dic-2026, sin archivar. Decisión del PO del 14-dic («1. Sí», `DECISIONES-V1.md`).
`openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta.

## Por qué

Una empresa suspendida en la plataforma por impago (`organizations.status = 'SUSPENDED'`,
`billing_suspend_organization`, 0034) no lee ni escribe nada: `app.is_active_member()` lo exige (0069). Pero las
demás sí pueden escribirle:
- en el **mercado**, por `create_thread_item`, `create_offer`, `counter_offer` y las respuestas en hilos que ya
  existían. Abrir un hilo nuevo (`open_thread`) y consultar una línea (`create_inquiry`) ya se rechazaban, porque
  la suspendida deja de ser visible;
- en un **círculo**, también por `create_circle_inquiry` y `open_circle_thread`. La suspensión de plataforma no
  toca `circle_members.suspended_since`, que es la suspensión dentro del círculo.

La suspendida no lo lee hasta que la reactiven. Quien escribe cree que ha llegado, y una oferta aceptada sin que
la otra pueda verla crea un pedido (`order_from_offer`, 0099).

## Qué cambia

- **Base (`0106`)**:
  - `app.thread_scope_writable` exige además que la otra empresa esté `APPROVED`. Es el embudo único de escritura
    de hilos (ADR-004 D-4): lo usan las políticas INSERT y UPDATE de `threads` y `thread_items`, `resolve_thread`,
    `create_circle_inquiry` y, por RLS, `create_thread_item`, `create_offer` y `counter_offer`. Un solo cambio
    cubre todas las vías.
  - `public.thread_write_state` devuelve un motivo nuevo, `OTRA_NO_DISPONIBLE`, en el mercado y en el círculo.
- **Cliente**: `lib/thread-scope.ts` añade el estado y su aviso. El hilo se lee entero, sin campo de escribir ni
  acciones de negociación. El aviso no dice el motivo: el impago es un dato de cobro que la otra empresa no ve (0034).
- **Lista de hilos**: sin cambios. Un hilo de mercado sigue sin la marca «Solo lectura» (ADR-004 I-C6). Uno de
  círculo la lleva, como con los demás motivos.

## Qué no cambia

- **Los pedidos que ya existen** siguen su curso con la otra suspendida: cambios de estado, números y adjuntos
  (`order_access`, 0099). Son registro fiscal, y la decisión del PO habla de escribir, no de cerrar pedidos. El
  pedido directo a una proveedora suspendida ya se rechazaba (`create_direct_order`, 0100).
- **El foro** es de mercado y no tiene contraparte.
- **La lectura**: quien escribe sigue leyendo el hilo entero.

## Impacto

- Specs: `messaging-and-negotiation` (requisito añadido `suspended-counterparty`).
- Base: `supabase/migrations/0106_no_escribir_a_suspendida.sql`; banco `supabase/tests/30_no_escribir_a_suspendida.sql`.
- Cliente: `app/src/lib/thread-scope.ts` y su test.
