# Tareas: add-purchase-orders

Reparto según `CLAUDE.md` §3 y `PLAN-LANZAMIENTO-RINGWORLD.md` §0.4. **El Coder nunca escribe los tests que lo
evalúan.** Va después de `add-trade-circles`: el pedido directo necesita su esquema de círculos y de precio.

## 0. Especificación (fase 2)
- [x] 0.1 `proposal.md`, `design.md`, spec de `purchase-orders` y delta de `messaging-and-negotiation`
      (1-dic-2026, Opus 5.5).
- [x] 0.2 Escenarios de abuso del modelo 1.5 y del PLAN 2.3 que tocan este change: mapa en `design.md` §9.
- [x] 0.3 `trazabilidad.csv` del change: una fila por escenario, con la amenaza en `nota`. Se fusiona con
      `openspec/v1/trazabilidad.csv` al archivar.
- [x] 0.4 Respuestas del PO a `design.md` §10 (Q-1..Q-7) y fila en `DECISIONES-V1.md`: las siete aceptadas
      como se recomendaban (1-dic-2026).
- [x] 0.5 `openspec validate add-purchase-orders --strict` en verde (1-dic-2026).
- [x] 0.6 Diseño HTML de Pedidos, su ficha, el diálogo «Pedir» y el bloque del Panel, para el arnés (tarea 2.4).
      Hecho el 1-dic-2026 en `openspec/design-gui/ringworld-v1/` (Opus 5.5); aprobado por el PO el 3-dic-2026 («todos los html aprobados. Ahora si, indicalo en estado»; la del 2-dic se dio por error y se revocó: `DECISIONES-V1.md`).
      No toca los HTML aprobados (`CLAUDE.md` §1.3).

## 1. Base de datos (Opus 5.5, `xhigh` en RLS; a mano)
Cada bloque: banco en rojo, migración, verde, paridad en e2e y producción (`CLAUDE.md` cabecera), catálogo.
- [x] 1.1 `0099`: `orders`, `order_keys`, `order_events`, origen oferta por trigger, `set_order_status`,
      `set_order_number`, guardia de reversión en `0007`, `order_counts`, `orders_seen_at`. Banco: `26_pedidos.sql`
      (I-4, I-6, estados, carrera T-20, números, eventos T-26 e I-1, visibilidad P-3).
- [x] 1.2 `0100`: `create_direct_order` con guardia de destinatarios. Banco: `27_pedido_directo.sql` (T-11,
      I-K6, I-K11, T-35).
- [x] 1.3 `0101`: bucket privado, políticas de `storage.objects`, `order_attachments` y sus claves. Banco:
      `28_adjuntos_pedido.sql` (T-41).
- [x] 1.4 Privilegios de todo lo nuevo en `06_privilegios_asserts.sql` (T-22) y `search_path` (T-21).
      Hecho el 11-dic-2026: 0099-0101 en verde local (bancos 26, 27 y 28, batería entera exit 0), aplicadas a
      e2e y producción por el MCP; catálogo comprobado en las dos (bucket privado de 10 MB + 1 KB, solo políticas de
      SELECT e INSERT en `storage.objects`, ningún privilegio de escritura de `authenticated`, definer con
      `search_path`, `orders` en Realtime) y paridad cuadrada. La regla M pasa de 13 a 18 tablas.

## 2. Criptografía en el cliente (Opus 5.5, `xhigh`; a mano)
- [x] 2.1 Vectores y unitarios primero (Sonnet 5.5): I-K8, frescura (T-13), cifrado de ficheros.
- [x] 2.2 `crypto.ts`: cifrar y descifrar un fichero; contenido del pedido directo; comprobación del proveedor con
      su registro local de `updated_at`.

## 3. Contrato en rojo (Sonnet 5.5, antes del Coder)
- [x] 3.1 Playwright con dos empresas: aceptar → pedido, pedido directo, entregar, cancelar, devolver, adjuntos,
      aviso, Realtime, reversión bloqueada.
- [x] 3.2 Vitest de Pedidos, su ficha, «Pedir» y el Panel.
- [x] 3.3 Rojo comprobado contra e2e; commit del contrato con `[skip ci]` y el motivo (`CLAUDE.md` §1.6).

## 4. Pantallas (Coder DeepSeek-V4.1-Flash por el arnés; revisión a mano en commit aparte)
- [x] 4.1 Pedidos (lista, buscador, filtros) y entrada del menú con el aviso. Hecho el 11-dic (`PED-01`; `dce7d58`, `813de73`).
- [x] 4.2 Ficha del pedido: números, estados, adjuntos, historial, marcas del proveedor. Hecho el 11-dic (`PED-02`;
      `0104`, `58bbb62`, `1babf58`).
- [x] 4.3 «Pedir» desde la línea de una socia. Hecho el 11-dic (`SRCH-PEDIR`; `64a77e1`, `e780063`). La e2e del pedido
      directo queda en `test.skip`: la demo no tiene un círculo con tarifa (las CK nacen en el navegador).
- [x] 4.4 Bloque de pedidos del Panel. Hecho el 11-dic (`PANEL-PEDIDOS`, verde en el intento 3).
- [x] 4.5 Métricas del arnés en `harness-metrics.csv` por pantalla. Hecho el 11-dic: las cuatro tareas tienen su fila
      por intento; resumen en `metricas-por-pantalla.md` (12 intentos, 0,25 USD, 1 de 4 sin escalar). Falta la C5 del PO.

## 5. VERA (Opus 5.5)
- [x] 5.1 `listar_mis_pedidos` y `navegar` a Pedidos. Hecho el 11-dic: la herramienta sobre `orderMetadataRows`
      (solo metadatos), `Pedidos` en `SCREENS`, `tools.json` y el prompt (ocho pantallas; precio de un pedido → «no tengo ese dato»).
- [x] 5.2 `vera-tools.test.ts` y `vera-prompt.test.ts`: ningún retorno con campo comercial, cifrado, clave ni
      adjunto (T-45); VERA dice «no tengo ese dato» ante un precio.

## 6. Cierre del change
- [x] 6.1 E4 del PLAN (k6 y banco): carrera Cancelado/Entregado y pedido directo masivo. Hecho el 11-dic sin k6
      (no está instalado): `e2e/pedidos-carreras.spec.ts` contra bearingworld-e2e, aceptación en ráfaga, cinco rondas
      Cancelado/Entregado y números en ráfaga, en verde. El pedido directo masivo (idempotencia por `client_request_id`)
      lo cubre el banco `27` (T-11); en ráfaga real falta una tarifa de círculo sembrada.
- [x] 6.2 Filas del change en `trazabilidad.csv` con su prueba real; archivar con visto bueno del PO, después de
      `add-trade-circles`. Archivado el 14-dic, después de `add-trade-circles`, con el visto bueno del PO («Sí, archiva
      los dos changes»). Trazabilidad: ningún NO_IMPLEMENTADO.
- [ ] 6.3 Fable 5.2 revisa adjuntos y pedido directo en la fase 6. **Aplazada, no cerrada**: Fable entra cuando existan
      la API, el MCP y el puente (PO, 9-dic, `DECISIONES-V1.md`). Se archiva con ella abierta; incluye la anulación de
      adjuntos (`0105`).
