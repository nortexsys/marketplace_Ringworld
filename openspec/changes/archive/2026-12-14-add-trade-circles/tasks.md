# Tareas: add-trade-circles

Reparto según `CLAUDE.md` §3 y `PLAN-LANZAMIENTO-RINGWORLD.md` §0.4. **El Coder nunca escribe los tests que lo
evalúan.** Tallas del plan: S ≤ 2 días, M ≤ 1 semana, L > 1 semana. Estimación del bloque (VERIFICACION 1.4):
3–4 semanas los círculos más 2–3 semanas ADR-005.

## 0. Especificación (fase 2)
- [x] 0.1 `proposal.md`, `design.md`, specs de `trade-circles`, `circle-pricing` y deltas de
      `messaging-and-negotiation` y `organization-directory` (1-dic-2026, Opus 5.5).
- [x] 0.2 Escenarios de abuso del modelo 1.5 que tocan este change (tarea 2.3): mapa en `design.md` §9.
- [x] 0.3 `trazabilidad.csv` del change: una fila por escenario, con la amenaza en `nota`. Se fusiona con
      `openspec/v1/trazabilidad.csv` al archivar (antes, `harness/core/trazabilidad.py` la daría por fila huérfana).
- [x] 0.4 Respuestas del PO a `design.md` §10 y filas en `DECISIONES-V1.md`: las seis aceptadas como se
      recomendaban el 1-dic-2026 (Q-2 tras explicación, opción A).
- [x] 0.5 `openspec validate add-trade-circles --strict` en verde (1-dic-2026, openspec 1.4.1), también tras 0.4.
- [x] 0.6 Diseño HTML de Socios, selector de ámbito y precio por círculo en Inventario, para el arnés (tarea 2.4).
      Hecho el 1-dic-2026 en `openspec/design-gui/ringworld-v1/` (Opus 5.5); aprobado por el PO el 3-dic-2026 («todos los html aprobados. Ahora si, indicalo en estado»; la del 2-dic se dio por error y se revocó: `DECISIONES-V1.md`).
      No toca los HTML aprobados (`CLAUDE.md` §1.3).

## 1. Base de datos (Opus 5.5, `xhigh` en RLS; a mano)
Cada bloque: banco en rojo, migración, verde, paridad en e2e y producción (`CLAUDE.md` cabecera), catálogo.
- [x] 1.1 Aserto de `search_path` en `01_schema_smoke.sql` (T-21), en verde **antes** de la 0084.
- [x] 1.2 `0084`: `org_kind`, `market_access` (heredadas `DISTRIBUIDOR` + permiso), `circles`, `circle_members`,
      admisiones, votos, expulsiones, `circle_subscriptions`, `app.circle_access()`, `app.partner_org_ids()`,
      `app.partner_circle_scopes()`, `app.market_visible_org_ids()`, `circle_members.inventory_scope`,
      `organizations.market_inventory_hidden` (Q-7, 2-dic) y las RPC de §3 de `design.md`. Banco: `15_circulos.sql`.
      **3-dic-2026 (Opus 5.5):** `0084_circulos_de_comercio.sql` y `15_circulos.sql` escritos; banco en rojo sin la
      0084 y en verde con ella (`run.sh` entero, T-21, `0062` y `06_privilegios` incluidos). Las cinco decisiones
      de detalle, en la cabecera de la 0084. Aplicada el 3-dic en `ogdhyzgjjbbikjbkhxmu` y
      `troxminloxkjwihwfevs` por la Management API (`F-289`), con el catálogo leído en las dos (RLS, políticas solo de
      lectura, `search_path`, privilegios de `anon`, `pg_cron`) y la paridad en verde.
- [x] 1.3 `0085`: guardias de visibilidad (inventario y `can_view_inventory_of`, `partners_only`,
      `market_inventory_hidden`, `inventory_scope = TODO`; la rama `TARIFA` llega en la 1.6, con `circle_prices`; Directorio,
      `org_public_keys`, `thread_public_keys`, favoritos, watchers). Banco: `15_circulos.sql` y los heredados en
      verde sin cambios (I-C6).
      **3-dic-2026 (Opus 5.5):** `0085_guardias_de_visibilidad.sql` y `15_circulos.sql` §11-§20; banco en rojo sin la
      0085 (para en `partners_only`) y en verde con ella, `run.sh` entero y los heredados sin tocar. Siete decisiones
      de detalle en la cabecera de la 0085: TARIFA falla cerrada hasta la 0088; los watchers no se disparan desde la
      base (0035), así que no hay nada que guardar todavía; el Directorio no da nombres de las empresas del círculo
      que no son socias (la pantalla Socios, 4.1, necesitará una RPC); la etiqueta «solo socios» se limita a hilos de
      círculo en la 0086. Aplicada el 3-dic por el MCP en `ogdhyzgjjbbikjbkhxmu` y `troxminloxkjwihwfevs`, catálogo
      leído en las dos (políticas, `search_path`, privilegios de `anon`) y paridad en verde.
- [x] 1.4 `0086`: ADR-004 (`threads.circle_id`, unicidad, inmutabilidad, cuatro sitios, seis entradas,
      etiqueta, límite de 25). Banco: `16_hilos_por_circulo.sql` (I-C1..I-C5).
      **4-dic-2026 (Opus 5.5):** `0086_hilos_por_circulo.sql` y `16_hilos_por_circulo.sql`; banco en rojo sin la
      0086 y en verde con ella (`run.sh` entero, las tres fases). Seis decisiones de detalle en la cabecera de la
      0086; la que se aparta de la letra de D-6 es la 1: `open_thread` y `create_inquiry` conservan su firma (dos
      bancos heredados la comprueban) y el ámbito de círculo entra por `open_circle_thread` y `create_circle_inquiry`.
      `15_circulos.sql` §19 pasa a esperar el rechazo de la «solo socios» en un hilo de mercado (la 0085 lo dejó
      anunciado en su decisión 6). Aplicada el 4-dic en `ogdhyzgjjbbikjbkhxmu` y `troxminloxkjwihwfevs` por
      `database/migrations`; catálogo leído en las dos (índice, funciones, políticas, `search_path`) y paridad en verde.
- [x] 1.5 `0087`: invitación de terceros (`CIRCLE_INVITE`, `origin_circle_id`).
      **4-dic-2026 (Opus 5.5):** `0087_invitacion_de_terceros.sql` y `15b_invitacion_de_terceros.sql`; rojo sin la
      0087 y verde con ella (`run.sh` entero). Cinco decisiones en su cabecera; la 4 queda para Fable (fase 6): en
      un círculo FORMANDOSE la invitada entra como fundadora por la decisión de una sola empresa (design §3.4).
      `register_organization` conserva su firma. Falta el lado de la aplicación: `access-request` tiene que
      insertar `org_kind` y llamar a `attach_circle_invitation` (tarea 4.4). Aplicada el 4-dic en las dos bases por
      `database/migrations`; catálogo leído (restricción, columnas, privilegios, `search_path`) y paridad en verde.
- [x] 1.6 `0088`: ADR-005 con su enmienda §14 (claves, envolturas, tarifas `circle_prices` por referencia y marca,
      rotación, trigger de salida, 90 días en `pg_cron`) y la rama `TARIFA` de `inventory_scope` en la visibilidad.
      Banco: `17_precio_por_circulo.sql` (I-K2, I-K5, I-K7, I-K9, I-K10, I-K11) y `15_circulos.sql`.
      **4-dic-2026 (Opus 5.5):** `0088_clave_y_tarifa_por_circulo.sql` y `17_precio_por_circulo.sql`; rojo sin la
      0088 (para en el catálogo) y verde con ella (`run.sh` entero; `15_circulos.sql` §13 sigue valiendo sin tocarlo:
      TARIFA sin tarifa no ve nada). Siete decisiones en su cabecera, para Fable (fase 6): la marca de tiempo la da
      `circle_price_stamp()` y vale 15 minutos; lotes de 5.000; T-03 en la base (empresa «legítima» y entrega a una
      nueva solo por un ADMIN que la votó), que frena a un cliente manipulado y no a un servidor que actúa; TARIFA
      por existencia de la fila; longitudes fijas exigidas (80 y 48 bytes). I-K9 se prueba en serie: el `for update`
      serializa la carrera, que un banco de una sesión no pone en paralelo. Fuera: estado del precio para VERA (5.1)
      y pedido directo (`add-purchase-orders`). Aplicada el 4-dic en `ogdhyzgjjbbikjbkhxmu` y `troxminloxkjwihwfevs`
      por `database/migrations`; catálogo leído en las dos (RLS, políticas solo SELECT, fuera de Realtime,
      privilegios de `anon` y `authenticated`, `search_path`, disparador, `pg_cron`) y paridad en verde.
- [x] 1.7 Privilegios de todo lo nuevo en `06_privilegios_asserts.sql` (T-22).
      **4-dic-2026 (Opus 5.5):** A–G ya miden por regla y cubrían las tablas y RPC de `public` de 0084–0088 sin
      tocarlas; el hueco era `app`, donde vive casi todo lo interno. Tres reglas más, cada una con su cebo: K (`anon`
      sin USAGE en `app`; nadie crea objetos en `app` ni en `public`), L (ninguna función VOLATILE y SECURITY DEFINER
      de `app` ejecutable por `authenticated`, salvo `resolve_thread`, que llama una RPC invoker; 0086) y M (las
      trece tablas de design §8 sin INSERT, UPDATE ni DELETE para `authenticated` ni política que no sea de SELECT).
      Verde en `run.sh` y las tres comprobadas contra el catálogo de las dos bases. Visto de paso: PUBLIC conserva
      EXECUTE en 25 disparadores viejos de `app` y en `app.forum_rate_limit_status`; sin USAGE en `app`, `anon` no
      llega a ellas, y K es lo que lo vigila.
- [x] 1.8 Medida de ADR-004 §9 (p95 de la lista de hilos con 10 círculos) sobre `ogdhyzgjjbbikjbkhxmu`.
      **4-dic-2026 (Opus 5.5): medida, y no cumple entera.** `openspec/v1/medidas/MEDIDA-1.8-circulos.md`, con los
      umbrales escritos antes de medir. A (ADR-004 §9): la lectura del hilo de 1.000 cumple; la lista de hilos no
      (+1,4 ms, +38–43 % en p95, por el InitPlan de `circle_read_ids()`). B (design §5, 500.000 líneas): mercado y
      TODO cumplen (511 y 476 ms de p95); TARIFA no termina en 120 s (`tariff_line_visible` por fila), y la variante
      por conjunto la baja a unos 3 s, todavía fuera. El PO pidió la 0089 (`F-292`).
      **4-dic-2026, `0089_rendimiento_de_los_circulos.sql` (Opus 5.5):** la referencia por prefijo llega al índice
      con la RLS (`starts_with`, LEAKPROOF), la rama TARIFA es un EXISTS sobre `circle_prices` por su clave y
      `circle_read_ids()` pasa a plpgsql. Banco `18_rendimiento_circulos.sql`: rojo sin la 0089 y verde con ella
      (`run.sh` entero; el smoke cazó un `coalesce` que escondía los hilos de mercado). Medida antes de aplicar:
      A cumple (lista +5 % en p50); B, las tres por debajo de 70 ms de p95 (mercado 41, TODO 40, TARIFA 68), pero
      TARIFA queda a +67 % del mercado, y el PO lo acepta el 4-dic (`DECISIONES-V1.md`). Aplicada en las dos bases; catálogo leído y paridad en verde.

## 2. Criptografía en el cliente (Opus 5.5, `xhigh`; a mano)
- [x] 2.1 Vectores y unitarios primero (Sonnet 5.5): I-K1, I-K3, I-K4, I-K12, relleno a 64 bytes.
      **4-dic-2026:** contrato en rojo escrito por Sonnet 5.5 sobre la API que fijó Opus 5.5 (`circle-crypto.ts`, puro;
      `circle-prices.ts`, servicio): `circle-crypto.test.ts` y `circle-prices.test.ts`, 92 casos (ancla positiva,
      vectores de `node:crypto` reproducibles con `app/scripts/vectores-circle-crypto.mjs`, D-1, I-K1 por regla sobre
      todo el cliente, I-K3, I-K4 con los seis campos de la AAD, I-K12 con reparación, relleno, lotes de 5.000 por
      F-290, errores de la base). Rojo porque los dos módulos no existen; una referencia desechable del autor de los
      tests los pasó todos y se borró. Decisiones del contrato (Opus 5.5, para Fable en la fase 6): `info` de la
      envoltura es la etiqueta y la AAD el contexto entero; el compromiso usa sal vacía; importe con 6 decimales fijos,
      `importe|moneda|unidad` rellenado con 0x00; contexto que no casa con la CK lanza antes de cifrar; un error de la
      base lanza y corta los lotes; un fallo propio al abrir no anula la envoltura.
- [x] 2.2 `crypto.ts`: la envoltura acepta `info` y AAD; CK no extraíble; compromiso; subclave de empresa.
      **4-dic-2026 (Opus 5.5, a mano):** `crypto.ts` gana `wrapBytesFor`/`unwrapBytes` con `info` y AAD, y
      `WrapOpenError` solo para el fallo de GCM; `wrapCekFor` y `unwrapCek` dan los mismos bytes que antes (los hilos,
      0023, no cambian). `circle-crypto.ts` (CK, compromiso, envoltura, subclave, precio de 64 bytes, AAD v2 con un
      SHA-256 síncrono que comprueban los vectores de `node:crypto`) y `circle-prices.ts` (`uploadCirclePrices` por
      lotes de 5.000, `rotateCircleKey`, `openCircleKeyOrReject`). Los 92 casos de la 2.1 en verde sin tocarlos; la
      suite entera (3.116), `tsc` y el build, en verde. Sin pantalla todavía: la usan la 2.3 y la 4.3.
- [x] 2.3 Reparto pendiente con la regla de T-03, reparación, rotación y recifrado en *worker* reanudable.
      **4-dic-2026 (Opus 5.5, a mano):** `circle-keyring.ts` (`loadCircleKeyring` abre y repara con
      `reject_circle_wrap`, sin anular las envolturas a una pública anterior; `rotateIfPending` deja fuera a las
      empresas con `needs_vote` y toma la versión que quedó si pierde la carrera; `deliverPendingKeys` completa solo
      lo que no necesita voto; `deliverKeyToAdmittedOrg` para la pantalla del ADMIN que votó; `syncCircleKeys` al
      entrar). Para reenvolver, `withCircleKeyBytes` en `circle-crypto.ts` presta los bytes de la CK y los borra
      (D-1). `circle-reencrypt.ts` + `circle-reencrypt.worker.ts` + `circle-reencrypt-rows.ts`: recifrado por
      lotes de 5.000 (lectura en páginas de 1.000 por `max_rows`), reanudable por `key_version`, con progreso y
      parada; `priceReencryptor` deriva las dos subclaves una vez por lote. **`0090`**: `circle_key_receipts`, el
      aviso de D-3 a los ADMIN («<persona> recibe la clave»), derivado de `circle_key_wraps` sin tabla nueva; banco
      `17` §11. Vitest `circle-keyring.test.ts` (29 casos, base falsa con las guardias de la 0088 y criptografía
      real; quitar T-03 del cliente tumba 7); suite entera (3.145), `tsc`, build y banco SQL en verde; la `0090`
      aplicada en las dos bases, catálogo leído y paridad en verde. En navegador (Vite dev): la `CryptoKey` no
      extraíble viaja al worker por `postMessage`; 10.000 filas en 0,9 s sin tareas largas en el hilo. Los tests
      los escribió Opus junto al código, no Sonnet: no evalúan al Coder. Decisiones para Fable (fase 6): la
      rotación excluye a `needs_vote`; la envoltura «vieja» (otra pública) no se anula; el aviso devuelve la
      empresa que envolvió, no la persona.

## 3. Contrato en rojo (Sonnet 5.5, antes del Coder)
- [x] 3.1 Playwright con tres cuentas: Socios, selector de ámbito, salida, solo lectura, Realtime tras la salida
      (T-39), precio por círculo, pendientes.
- [x] 3.2 Vitest de las pantallas nuevas sobre la lógica de 2.x.
- [x] 3.3 Rojo comprobado contra e2e; commit del contrato con `[skip ci]` y el motivo (`CLAUDE.md` §1.6).
      **Hecho para Socios (SOC-01) el 4-dic-2026**, por orden del PO (las otras dos pantallas, si sale bien):
      `PartnersBoard.test.tsx` (56) y `PartnersDialogs.test.tsx` (74), en rojo 130 de 130 contra los marcadores y
      solo ahí; `e2e/partners.spec.ts` (8, en serie, ALPHA/BETA/GAMMA) en rojo contra los marcadores. Verdes contra
      una referencia desechable de Sonnet. El e2e no llega a un círculo ACTIVO: la suscripción del círculo solo la
      confirma el Operador sin pantalla, así que votaciones, propuestas, entrega de clave y avisos quedan en unidad.
      Tarea `harness/tasks/SOC-01.json`, `--seco` verde. Hueco de RLS del sentido del voto: `F-293`.

      **3.1 a 3.3 cerradas el 13-dic:** cada pantalla tuvo su contrato en rojo de Sonnet antes del Coder (SOC-01,
      MSG-AMBITO, INV-08, OPER-CIRCULOS, SRCH-CIRCULO); lo que ninguno cubría, Realtime tras la salida (T-39), lo cubre
      `e2e/circulo-tiempo-real-salida.spec.ts` (`6dd4663`).

## 4. Pantallas (Coder DeepSeek-V4.1-Flash por el arnés; revisión a mano en commit aparte)
- [x] 4.1 Socios. **Hecho y aprobado (C5) por el PO el 6-dic-2026:** `SOC-01` (`aff6004` + revisión `7fe2382`) y
      `SOC-01-AVISOS` (`36fa0d2`). Su contrato (3.x de Socios) está en `ace6985` y `c5946ef`.
- [x] 4.2 Lista de hilos con ámbito y selector de ámbito en el hilo. **Hecho y aprobado (C5) por el PO el 6-dic-2026:**
      migraciones `0093`/`0094` (si un hilo se escribe y por qué; banco `21`), capa de datos (`lib/thread-scope.ts`,
      ámbito y filtro en `threads.ts`, `contactOrganization` con círculo; `26e3bd6`), montaje (`d321783`), contrato
      de Sonnet 5.5 (`71d25de`), tarea `MSG-AMBITO` del Coder (`13151f1`, ESCALADA solo por el plazo de la e2e,
      `F-297`; repetida a mano, 216/216). Según los complementos aprobados `MSG-01-C` y `MSG-02-C`: etiqueta de
      ámbito y «Solo lectura» en la lista, filtro por ámbito, selector en el hilo (Mercado, círculos compartidos e
      hilos existentes, con punto de sin leer; un ámbito sin hilo lo crea con el primer mensaje), aviso de solo
      lectura sin campo de escribir y el ámbito en el texto de ayuda. **Para una segunda pasada del Coder (`F-296`):**
      la revisión a mano no tocó el artefacto; el margen lateral del selector (28 px, el de las pestañas) es del
      montaje. **Decisiones de Claude Code:** el aviso es el de la spec y no el del mock de MSG-02-C (la que sale no
      lee nada, D-3); textos propios para «la otra empresa está suspendida» y «solo lectura» genérico; el filtro solo
      se pinta si la empresa está en algún círculo. **Cerrado después, el mismo día:** en solo lectura
      tampoco se ofrecen las acciones de las tablas de negociación (`f845f86`); e2e de Sonnet 5.5 con un círculo ACTIVO
      (`thread-scope-circulo.spec.ts`, 4 de 4: selector, hilo nuevo del círculo, vista de la otra empresa y salida);
      las cuatro comprobaciones del arnés sobre el artefacto con plazo de 1.800 s (`F-297`). La consulta sobre una
      línea «solo socios» eligiendo círculo (`circle-thread-scope#3`) pasa a la 4.6.
- [x] 4.3 Tarifas en INV-08 (resumen por círculo y tabla vacía con buscador; importar por columna o fichero por
      círculo; descargar), precio por círculo en la
      ficha de la línea, interruptor «solo socios», audiencia de cada círculo y del mercado; la importación de stock
      y el correo descartan el precio (`design.md` §7).
      Hecho el 7-dic (`1754e7a`, `21d817b`, `1df5c3a`; F-298). El precio en la ficha de la línea se da por cubierto
      con el «Editar» de INV-08, que da un precio por círculo de cada referencia y marca; INV-01 queda sin cambios,
      como en el aprobado `INV-01-C`. Cerrada por el PO el 8-dic-2026 («el Editar de INV-08 lo cubre, 4.3 cerrada»).
- [x] 4.4 Registro: tipo de empresa e invitación de círculo; panel del operador: permiso de mercado y cobro de
      círculos.
      Hecho el 7-dic (`a7acde3` y la corrida de OPER-CIRCULOS; F-300). Sin HTML aprobado de v1: la referencia son los
      HTML del MVP de REG-00, ADMIN-01 y ADMIN-02. C5 aprobada por el PO el 9-dic-2026 («Approve C5»), a la
      pregunta de si aprobaba la C5 de la 4.4 con los HTML del MVP como referencia.
- [x] 4.5 Métricas del arnés en `harness-metrics.csv` por pantalla. Hecho el 11-dic: las seis tareas de pantalla
      tienen su fila por intento; resumen en `metricas-por-pantalla.md` (14 intentos, 0,36 USD, 2 de 6 sin escalar).
- [x] 4.6 Consulta sobre una línea «solo socios»: la pantalla pide elegir el círculo cuando hay más de uno y la
      consulta va al hilo de ese círculo (`circle-thread-scope#3`, ADR-004 D-6). Separada de la 4.2 el 6-dic-2026: su
      entrada está en la ficha de la línea y depende del interruptor «solo socios» de la 4.3; la base ya rechaza la
      consulta en un hilo de mercado (`16_hilos_por_circulo.sql`).
      Hecho el 9-dic (`b6b49ed`, `eb6141d` y la corrida de SRCH-CIRCULO). **Decisiones de Claude Code:** la base dice
      en qué ámbitos se consulta cada línea (`inquiry_scopes`, `0098`, banco `25`) en vez de que el cliente mire
      `partners_only`, que no basta; la entrada es SRCH-01 (insignia y diálogo del aprobado `SRCH-01-C`), con un
      círculo se va a él sin preguntar; y «Crear consulta» en un hilo de círculo pasa a ir a ese círculo (antes iba
      al mercado). La columna «Precio de socio» y «Pedir» del mismo aprobado son de `add-purchase-orders`. **C5 del
      PO, 11-dic**: insignia, consulta directa con un círculo, diálogo con dos y «Crear consulta» desde el hilo
      del círculo, aprobados («D correcta… y E también correcta»).

## 5. VERA (Opus 5.5)
- [x] 5.1 `listar_mis_hilos` con el ámbito; `navegar` a Socios; estado del precio sin importe. Hecho el 13-dic a mano:
      ámbito en cada fila, Socios en `SCREENS` (nueve) y `estado_precio_socio` sobre `member-prices.ts`, solo el estado.
- [x] 5.2 `vera-prompt.test.ts` y `vera-tools.test.ts`: ningún retorno lleva precio, cifrado ni envoltura (T-45). Hecho el
      13-dic por Sonnet 5.5 en `vera-tools.circulos.test.ts`, con centinelas de importe, divisa, cifrado y clave.

## 7. Avisos de círculo (enmienda del 5-dic-2026, PO; `circle-notifications`, `design.md` §11)
- [x] 7.1 Migración: `circle_events` solo de inserción, su RLS (ADMIN de las empresas del hecho) y la escritura desde
      las RPC que producen cada hecho, en su transacción. Banco SQL: cada hecho deja su fila, el `VOTO` no guarda el
      sentido, un EDITOR y un ajeno no leen, nada se modifica. Las dos bases y paridad. **Hecho 6-dic-2026:** `0091`, disparadores sobre votos, votaciones, estado y miembro, y `decline_circle` (el rechazo borra la fila); banco `19_avisos_de_circulo.sql`.
- [x] 7.2 Capa de datos: `loadPartners` lee los avisos de los últimos 30 días y los da como texto de
      `PARTNERS_TEXTS`; pruebas con la base falsa. **Hecho 6-dic-2026:** `PartnersView.circleNotices` (opcional hasta
      la 7.3, que amplía el contrato), `PARTNERS_TEXTS.circleNotice`, `circleNoticeText`; 7 pruebas en `partners.test.ts`.
- [x] 7.3 Contrato en rojo de SOC-01 ampliado (Sonnet 5.5) y corrida del Coder sobre los avisos. **Hecho 6-dic-2026:**
      tarea `SOC-01-AVISOS` (`6a180b6`), contrato `c5946ef`, Coder verde 4/4 a la primera (`36fa0d2`, 0,028 $); la
      revisión a mano no encontró nada que corregir. C5, del PO.
- [ ] 7.4 Correo de cada aviso **cuando exista el proveedor de correo** (F-223). Bloqueada hasta entonces. Se archiva
      con ella abierta (PO, 9-dic: el proveedor de correo queda pendiente).

## 6. Cierre del change
- [x] 6.1 Filas del change en `trazabilidad.csv` con su prueba real; archivar con visto bueno del PO. Filas hechas el
      13-dic por Sonnet 5.5: 119 CUBIERTO, 1 PARCIAL (`circle-price-reencryption#3`, el límite de 100 ms, medido a mano)
      y 0 NO_IMPLEMENTADO. Archivado el 14-dic con el visto bueno del PO («Sí, archiva los dos changes»).
- [ ] 6.2 Fable 5.2 revisa la implementación en la fase 6 (ADR-005 §13.4). **Aplazada, no cerrada**: Fable entra cuando
      existan la API, el MCP y el puente (PO, 9-dic, `DECISIONES-V1.md`). Se archiva con ella abierta.
