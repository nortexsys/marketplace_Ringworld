# Diseño: add-trade-circles

Redactado el 1-dic-2026 (Opus 5.5, `CLAUDE.md` §3: changes y escenarios). **Cita, no parafrasea**: lo que viene de
un ADR lleva su puntero y no se redecide aquí. Lo que este documento **decide por primera vez** va marcado
**[nuevo]**; lo que necesita al PO está en §10 con su recomendación. Nada de esto se ha comprobado contra el
catálogo de la base (herramientas de Supabase desactivadas, `F-146`): los punteros son a `supabase/migrations/`.

---

## 1 · Objetos nuevos

| Objeto | Qué guarda | Fuente |
|---|---|---|
| `circles` | `id`, `name`, `status` (`FORMANDOSE`, `ACTIVO`, `SUSPENDIDO`, `DISUELTO`), `created_by_org_id`, `created_at`, `status_changed_at`; `key_version`, `key_rotation_pending` | Portal «Modelo de Círculos»; ADR-005 §6 |
| `circle_members` | `(circle_id, org_id)`, `status` (`PROPUESTA`, `ACTIVA`, `SALIDA`), `suspended_since` (null = al día), `joined_at`, `left_at`, `exit_reason` (`SALIDA`, `EXPULSION`, `DISOLUCION`) | Portal; ADR-004 D-3; VERIFICACION 1.4, consecuencia 1 |
| `circle_admissions` | Propuesta de entrada de una empresa en un círculo ya `ACTIVO`: `proposed_by_org_id`, `proposed_by_member_id`, `status` (`ABIERTA`, `APROBADA`, `RECHAZADA`, `RETIRADA`), fechas | Portal |
| `circle_admission_votes` | `(admission_id, voter_org_id)`, `voter_member_id`, `vote` (`SI`, `NO`), `cast_at`. Un voto por empresa; lo emite un ADMIN | Portal; T-04, T-27 |
| `circle_expulsions` y sus votos | Igual que la admisión, sobre una empresa `ACTIVA` | **[nuevo]**, §10 Q-3 |
| `circle_subscriptions` | `(circle_id, org_id)`, `paid_until`, `last_payment_at`, `confirmed_by` (operador) | VERIFICACION 1.4, consecuencia 1; `billing_accounts` no se toca |
| `organizations.org_kind` | `DISTRIBUIDOR` u `OTRA` | Portal, «Qué implican las decisiones» |
| `organizations.market_access` | Permiso de mercado: `true` para distribuidoras; para `OTRA`, solo si lo concede el operador | Portal; ADR-003 §13.1 |
| `inventory_lines.partners_only` | Interruptor «solo socios», `false` por defecto | ADR-003 §13.3 |
| `organizations.market_inventory_hidden` | «El mercado no ve mi inventario», `false` por defecto; lo cambia el ADMIN. Equivale a marcar «solo socios» todas las líneas | **[nuevo, 2-dic]**, §5 |
| `circle_members.inventory_scope` | Qué ve ese círculo de mi inventario: `TODO` (por defecto) o `TARIFA` (solo las referencias con precio en su tarifa); lo cambia el ADMIN de mi empresa | **[nuevo, 2-dic]**, §5 |
| `registration_requests.origin_circle_id`, `invited_by_org_id`; propósito nuevo `CIRCLE_INVITE` en `access_tokens` | Invitación de terceros | VERIFICACION 1.4 (`0028:87`, `0040:54`, `0041:95`) |
| `threads.circle_id` | Ámbito del hilo, inmutable | ADR-004 D-1, D-2 |
| `circle_keys`, `circle_key_wraps`, `circle_prices` | Clave y tarifa por círculo; el precio va por referencia y marca, no por línea | ADR-005 D-1, D-2, D-4, §14 |

Funciones: `app.circle_access()` con tres listas (lectura, escritura, precio; ADR-004 D-4, ADR-005 D-5),
`app.partner_org_ids()`, `app.market_visible_org_ids()` **[nuevo]**, y las RPC de §3 y de ADR-005 §6. Todas las
`security definer` con `set search_path` y el aserto de catálogo de T-21 (§8).

## 2 · Máquinas de estado

### 2.1 · Círculo

```
FORMANDOSE ──(≥2 empresas ACTIVA y al día)──► ACTIVO ◄──(vuelve a haber ≥2 al día)── SUSPENDIDO
     │                                          │  └──(quedan <2 ACTIVA al día)──────────►┘
     └──(la creadora lo retira, o 30 días)──► DISUELTO ◄──(quedan <2 ACTIVA)── ACTIVO / SUSPENDIDO
```

- **ACTIVO**: al menos dos empresas `ACTIVA` y **al día** (sin `suspended_since`). Al entrar por primera vez en
  `ACTIVO`, la base deja `key_version = 0` y `key_rotation_pending = true` (ADR-005 D-1).
- **SUSPENDIDO** **[nuevo, reconcilia el Portal]**: el Portal dice a la vez «sin contrato vigente, el círculo queda
  SUSPENDIDO» y «el miembro que no paga queda suspendido en ese círculo, no el círculo entero» (decisión del 23-nov,
  posterior). Se reconcilian así: la suspensión es **por empresa**; el círculo solo pasa a `SUSPENDIDO` cuando quedan
  menos de dos empresas al día, porque ya no hay con quién comerciar.
- **DISUELTO**: cuando quedan menos de dos empresas `ACTIVA` (contando suspendidas), o la creadora retira un círculo
  que sigue `FORMANDOSE`, o `FORMANDOSE` caduca a los 30 días **[nuevo]**. Es final. No borra filas (ADR-004 §8).

### 2.2 · Empresa en un círculo

| De | A | Quién | Efecto |
|---|---|---|---|
| — | `PROPUESTA` | ADMIN de una fundadora al crear, o admisión abierta | Ninguno: no ve nada del círculo |
| `PROPUESTA` | `ACTIVA` | Formación: el ADMIN de la propia empresa acepta. Admisión: el último `SI` que completa la unanimidad | Derecho de lectura, escritura y precio si está al día; recibe la CK solo por voto (ADR-005 D-3) |
| `PROPUESTA` | (fila cerrada) | Un `NO`, o la empresa rechaza | Ninguno |
| `ACTIVA` | `SALIDA` | ADMIN de la propia empresa (salida) o expulsión aprobada | Pierde los hilos (ADR-004 D-3); rota la CK y se borran sus precios (ADR-005 D-6) |
| `SALIDA` | `PROPUESTA` | Nueva admisión | Readmitida, recupera sus hilos (ADR-004 Q-1) y ninguna versión de CK del tiempo fuera (ADR-005 D-3, I-K10) |
| `ACTIVA` al día | `ACTIVA` con `suspended_since` | La base, al vencer `paid_until` | Lee hilos; no escribe ni ve precios (ADR-004 D-3, ADR-005 D-5); no rota |

La suspensión es una columna, no un estado: `ACTIVA` + suspendida es exactamente la fila de ADR-004 D-3.

## 3 · Formación, admisión, salida

- **Crear** (`create_circle(name, org_ids[])`): solo un ADMIN, de una empresa con al menos una suscripción posible
  (cualquiera aprobada). Su empresa entra `ACTIVA` y las demás `PROPUESTA`. Proponer a una empresa del mercado exige
  que sea visible para la creadora (§5); a una que no lo es se la invita como tercero (§3.4).
- **Aceptar la formación** (`accept_circle(circle_id)`): solo un ADMIN de la empresa propuesta, con la lista de
  fundadoras a la vista. **Aceptar equivale a votar `SI` a cada fundadora ya `ACTIVA` y a cada una que acepte
  después** **[nuevo]**: es lo que deja a la formación dentro de la regla de T-03 (la CK solo llega a una empresa
  por el voto de otra).
- **Admisión** (`propose_admission`, `cast_admission_vote`): cualquier ADMIN de una empresa `ACTIVA` (al día o no)
  propone; vota un ADMIN por empresa `ACTIVA`; **un `NO` la rechaza**; el `SI` que completa la unanimidad la
  aprueba en la misma transacción. Votos de quien no es ADMIN, de una empresa no miembro, de una `PROPUESTA` o
  `SALIDA`, o un segundo voto de la misma empresa: rechazados (T-04). Cada voto guarda persona y hora (T-27).
- **Quién cuenta para la unanimidad**: las empresas `ACTIVA` **en el momento de cerrar** la votación **[nuevo]**.
  Si una empresa entra o sale con la votación abierta, cambia el conjunto; la votación no se reinicia, pero solo se
  aprueba con el `SI` de todas las de ese momento.
- **Salida** (`leave_circle`): un ADMIN de la propia empresa, sin voto. La pantalla dice lo que se pierde y que lo
  ya descifrado no se recupera (ADR-004 D-5).
- **Expulsión** **[nuevo, §10 Q-3]**: la propone un ADMIN de una empresa `ACTIVA` y la aprueban por unanimidad las
  demás `ACTIVA`, sin contar la afectada. Efecto idéntico a la salida.

### 3.4 · Invitación de terceros

Reutiliza el alta heredada (`0028`, `0040`, `0041`). El ADMIN de una empresa del círculo genera una invitación
`CIRCLE_INVITE` (hash, 7 días, un uso, como `0040`) con el círculo de origen. El tercero rellena el registro
unificado; la solicitud lleva `origin_circle_id` e `invited_by_org_id`; **la aprueba el operador, como hoy**, y al
aprobarla la empresa queda `PROPUESTA` en el círculo: si el círculo está `FORMANDOSE`, como fundadora que tiene que
aceptar; si está `ACTIVO`, con una admisión abierta a nombre de la empresa que invitó, que cuenta como su `SI`.
**Enmienda del 9-dic-2026 (`F-301`, PO «Solo invitar con el círculo activo»; `0096`):** solo se invita desde un
círculo `ACTIVO` y por una empresa ACTIVA y al día (`F-304`); la rama de fundadora por invitación desaparece.
El tipo de empresa lo declara el formulario y lo confirma el operador; una `OTRA` nace sin permiso de mercado.

## 4 · Tipo de empresa y permiso de mercado

- `org_kind` lo declara el formulario de registro y lo fija el operador al aprobar. `market_access` es `true` para
  `DISTRIBUIDOR` y `false` para `OTRA`; solo el operador lo cambia (`platform_operators`, `0028:66`), con registro.
- **Empresas heredadas**: todas `DISTRIBUIDOR` con `market_access = true`. Es lo que hace que I-C6 («un hilo de
  mercado se comporta exactamente como antes») valga también para la visibilidad.
- **Sin permiso de mercado** **[nuevo, §10 Q-1]**: la empresa no aparece en el Directorio, la búsqueda, VERA,
  favoritos ni watchers de quien no es su socio; no abre hilos de mercado (T-24); **y tampoco ve el mercado**: su
  búsqueda y su Directorio solo muestran a sus socios.

## 5 · Visibilidad: un embudo

- `app.partner_org_ids()`: empresas con las que **comparto un círculo `ACTIVO` en el que las dos estamos `ACTIVA` y
  al día**, es decir, las dos con derecho de precio (ADR-005 D-5). `stable`, `security definer`, llamado como
  `(select …)`, una vez por consulta (patrón de `0064`, `F-253`).
- `app.market_visible_org_ids()` **[nuevo]**: si mi empresa tiene permiso de mercado, las empresas aprobadas con
  permiso de mercado; si no, ninguna.
- **Inventario** (`app.visible_inventory_owner_ids()`, `0064`, `0069`, y `can_view_inventory_of`, que el banco
  compara con ella, VERIFICACION 1.4): una línea se ve si es mía; o si su dueña está en mi mercado visible, la línea
  no es `partners_only`, la dueña no tiene `market_inventory_hidden` y no me excluye INV-07; o si comparto con su
  dueña un círculo en el que las dos somos socias y, en ese círculo, la dueña tiene `inventory_scope = TODO` o hay
  fila de tarifa `(dueña, círculo, part_key, brand_key)` de esa línea, pendiente incluida **[nuevo, 2-dic]**. Para eso
  `app.partner_org_ids()` tiene una hermana por círculo, `app.partner_circle_scopes()` → `(org_id, circle_id,
  inventory_scope)`, también una vez por consulta. Su coste sobre 500.000 líneas se mide con la tarea 1.8. **INV-07 no se aplica entre socias**
  (PO, 1-dic-2026, §10 Q-2): la lista negra es del mercado.
- **Directorio** (`organizations_select_approved`): mi empresa, mi mercado visible, mis socias y las contrapartes de
  hilos que ya puedo leer (si no, la lista de hilos pierde nombres; Portal, punto 2).
- **Públicas** (`org_public_keys`, `thread_public_keys`, `0055:118`): solo de empresas de mi mercado visible, mis
  socias o contrapartes de hilos que puedo escribir. Restringe T-36 con el permiso de mercado (A-5).
- **Foro, favoritos y watchers** (punto 5 del Portal): favoritos y watchers solo sobre empresas visibles por la
  misma regla. Foro: §10 Q-1.

## 6 · Hilos por círculo

ADR-004 entero, sin redecidir: D-1 (ámbito inmutable), D-2 (unicidad por pareja y ámbito, `nulls not distinct`),
D-3 (tabla de lectura y escritura), D-4 (cuatro sitios), D-5 (salir no borra; solo lectura calculada «Cerrado por
salida del círculo»), D-6 (`p_circle_id default null` en las seis entradas; hilo de mercado solo entre empresas con
permiso; 25 al día solo en mercado), D-7 (etiqueta por ámbito), D-8 (VERA), D-9 (pantalla). Un hilo de círculo
también se muestra en solo lectura con los textos «Círculo suspendido», «Tu empresa está suspendida en este
círculo» o «Círculo disuelto», según la fila de D-3 que aplique **[nuevo, solo texto]**.

## 7 · Precio por círculo: un stock y una tarifa por círculo

ADR-005 entero, con su enmienda del 2-dic (§14). Lo que este change añade es la **entrada** del precio, que ADR-003
§13.2 dejó «para el design del change». **[nuevo, 2-dic, PO]**: el stock y el precio se cargan por separado,
porque cambian a ritmos distintos y viajan por canales distintos.

| | Qué es | Cada cuánto | Por dónde |
|---|---|---|---|
| **Stock** | Referencia, marca, cantidad, almacén. **Sin precio** | A diario | Web, Excel (`0044`), correo (`0057`), puente |
| **Tarifa de un círculo** | Referencia, marca y precio, cifrado para ese círculo | Cuando cambian los precios | Solo navegador (o el puente, cuando exista) |
| **Audiencia** | Qué ve el mercado y qué ve cada círculo (§5) | Casi nunca | Ajustes del ADMIN |

- **Los tres casos del PO, con el mismo flujo.** Solo mercado: el stock, como hoy. Solo círculos: el stock y una
  tarifa por círculo, si quiere precio. Mercado y círculos: lo mismo; el mercado ve la línea sin precio y cada
  círculo con el de su tarifa. **Nunca un inventario por audiencia**: el stock es uno y una unidad no se vende dos
  veces.
- **Tarifas en INV-08** (pantalla propia). Se cargan con un fichero con una columna por círculo («Precio · Norte»,
  «Precio · Sur») o con un fichero por círculo, en modo «añadir y actualizar» o «reemplazar la tarifa de este
  círculo»; y se descargan con el mismo formato, descifradas en el navegador, para corregirlas en Excel (ADR-005
  §14, E-4). Una columna de precio sin círculo se rechaza: no hay precio de mercado (ADR-005 D-4). La ficha de una
  línea en Inventario muestra el precio de cada círculo y deja editarlo, y lo que escribe va a la tarifa de esa
  referencia y marca. «Copiar de otro círculo con un ajuste» se retiró el 2-dic (ADR-005 §14, E-4).
- **INV-08 abre sin filas** (PO, 2-dic): con inventarios de miles de referencias, enseñar las primeras no sirve y
  obliga a descifrar precios que nadie ha pedido. Abre con un **resumen por círculo** (con precio, pendientes, en
  tarifa sin stock, última carga y quién la hizo), que es un recuento de metadatos que hace la base sin descifrar
  nada (RPC `circle_price_summary()`, solo de la propia empresa), y con la **tabla vacía**. Las filas aparecen al
  buscar por referencia o marca, o al pulsar un filtro de trabajo («Sin precio en algún círculo», «Pendientes»,
  «En tarifa, sin stock», «Solo socios»), paginadas; solo entonces se descifran. «Sin precio» no sale en el resumen:
  exige cruzar todo el stock con la tarifa, y se ve con su filtro.
- **La tarifa sobrevive al stock.** Se ata a `(part_key, brand_key)`, no a la línea: una referencia que se queda un
  día sin existencias, o que está en dos almacenes, conserva y comparte su precio (ADR-005 §14, E-1). INV-08 muestra
  también las referencias de una tarifa sin stock, marcadas «Sin stock».
- **Importación de stock** (`0044`) y **correo** (`0057`): descartan cualquier columna de precio y lo dicen en el
  resumen, indicando que el precio se carga en «Precios para socios» (T-44; ADR-003 D-5).
- **Quien comparte varios círculos con el proveedor ve un precio por círculo**, cada uno con el nombre de su
  círculo, y el pedido directo aplica el del círculo en el que se hace (ADR-005 §14, E-6; PO, 2-dic, opción a).
- **Rotación y recifrado en segundo plano**: un *worker*, reanudable por `key_version`, con el aviso «Actualizando
  los precios del círculo X: n de m». Ahora recifra filas de tarifa, no de línea. Umbral de ADR-005 §10, ya medido en
  navegador (MEDIDA-1.3).

## 8 · Lo que exige el método

- **T-21**: la **primera migración** del change añade a `01_schema_smoke.sql` el aserto de catálogo «ninguna función
  `prosecdef` del esquema `app` o `public` sin `search_path` en `proconfig`», y lo deja en verde antes de crear
  ninguna función nueva.
- **Privilegios**: cada tabla y función nueva entra en `06_privilegios_asserts.sql` (reglas A–G, T-22). Ninguna RPC
  ejecutable por `anon`.
- **Escrituras solo por RPC** en `circles`, `circle_members`, admisiones, votos, suscripciones, `circle_key_wraps`
  y `circle_prices`: sin políticas de INSERT/UPDATE/DELETE para `authenticated`.
- **Banco SQL nuevo** `supabase/tests/15_circulos.sql`, `16_hilos_por_circulo.sql`, `17_precio_por_circulo.sql`,
  con las invariantes I-C1..I-C6 y I-K2, I-K3 (parte SQL), I-K5, I-K7, I-K9, I-K10, I-K11.
- **Vitest**: I-K1, I-K3 (parte de cliente), I-K4, I-K8 (con `add-purchase-orders`), I-K12, el relleno (T-42).
- **Realtime**: I-C1 también por suscripción (T-39), en Playwright con dos cuentas.

## 9 · Amenazas y escenarios

Cada amenaza del modelo 1.5 que toca este change tiene al menos un escenario (puerta de la fase 2). El mapa
completo, escenario a escenario, está en `trazabilidad.csv` de este change (columna `nota`).

| Amenaza | Sev. | Escenario |
|---|---|---|
| T-03 | Alta | `circle-pricing/circle-key-pending#1` (aviso por persona nueva), `#2`, `#3`; `trade-circles/circle-formation#2`; `partners-screen#3` |
| T-04, T-27 | Alta, media | `trade-circles/circle-admission#3`, `#4`, `#5`; `circle-formation#3` |
| T-14 | Alta | `circle-pricing/circle-key-repair#1`, `#2` |
| T-16, T-30 | Alta | `circle-pricing/circle-key-rotation#1`, `#2`; `circle-price-storage#4` |
| T-17, T-25 | Alta, media | `circle-pricing/circle-price-storage#3`, `#5` |
| T-18 | Alta | `trade-circles/circle-thread-scope#2` |
| T-21 | Alta | `trade-circles/security-definer-hygiene#1` |
| T-24 | Media | `trade-circles/market-access#2`, `#3`; `third-party-invitation#2` |
| T-29, T-39 | Alta | `trade-circles/circle-thread-access#2`, `#3`; `circle-pricing/circle-price-rights#4` |
| T-35, T-37 | Alta, media | `circle-pricing/circle-price-rights#2`, `#3`; `circle-key-distribution#3`; `trade-circles/circle-subscription#1` |
| T-36 | Media | `trade-circles/partner-visibility#4` |
| T-38 | Media | `messaging-and-negotiation/message-reference-tag#6`; `trade-circles/partners-only-lines#1` |
| T-42 | Media | `circle-pricing/circle-price-storage#2` |
| T-44 | Media | `circle-pricing/circle-price-entry#3` |
| T-45 | Alta | `trade-circles/vera-circles#2`; `circle-pricing/circle-price-vera#1` |
| T-50 | Media | `circle-pricing/circle-key-rotation#3` |
| T-11, T-13 | Alta | **`add-purchase-orders`** (tarea 2.2) |

## 10 · Preguntas para el PO

Ninguna cambia un ADR aceptado. Cada una decide un escenario. **1-dic-2026: el PO acepta Q-1, Q-3, Q-4, Q-5 y Q-6
como se recomendaban** («a todas ok menos la Q2»; `DECISIONES-V1.md`). **Q-2, también aceptada el mismo día** («Opción A»):
INV-07 no se aplica entre socias. Las seis quedan cerradas. **Q-7**, planteada y cerrada por el PO el 2-dic, enmienda ADR-005 (§14).

| # | Pregunta | Recomendación |
|---|---|---|
| Q-1 | Una empresa **sin permiso de mercado** (no distribuidora): ¿ve el mercado aunque el mercado no la vea a ella? ¿Entra en el **foro**? | **No ve el mercado ni entra en el foro.** «Solo en círculos» (23-nov) leído entero. El foro nombra a la empresa autora: dejarla escribir la haría visible a todo el mercado. **Construido el 9-dic-2026 en la `0097`**, con la decisión del PO de que el foro solo existe en el MERCADO |
| Q-2 | Entre **socias**, ¿se aplica la lista de exclusión de INV-07? | **No.** INV-07 es del mercado; dentro del círculo la unanimidad ya decidió quién ve a quién. Si una empresa quiere ocultar una línea a un socio, la deja sin precio o fuera del círculo saliendo de él |
| Q-3 | ¿Puede el círculo **expulsar** a una empresa? | **Sí, por unanimidad de las demás**, con el mismo mecanismo que la admisión. Sin ella, un socio desleal obliga al resto a disolver y volver a formar el círculo |
| Q-4 | **Varios precios en la importación**: ¿una columna por círculo, o un precio base más excepciones? Y el interruptor «solo socios», ¿vale para todos los círculos del proveedor o para círculos concretos? | **Una columna por círculo** (lo que la pantalla ya muestra) y **«solo socios» para todos sus círculos** en v1. Por círculo concreto se puede añadir después sin cambiar el esquema de precios. **Ampliada por Q-7 (2-dic)**: la columna por círculo va en el fichero de tarifa, no en el de stock, y lo que ve cada círculo se elige con `inventory_scope` |
| Q-5 | **Cobro del complemento**: ¿el operador confirma el pago a mano, como hoy en el mercado (`manual-payment-confirmation`), con un año de vigencia por empresa y círculo? | **Sí**, el mismo flujo manual del panel de cobros, sobre la tabla nueva. El importe es política de pricing, fuera de este change |
| Q-6 | Un círculo que no llega a formarse, ¿**caduca**? | **Sí, a los 30 días** en `FORMANDOSE`, para no dejar invitaciones vivas sin fin |
| Q-7 | **(2-dic.)** Una empresa en el mercado y en varios círculos, ¿carga un inventario por audiencia? Y quien comparte varios círculos con el proveedor, ¿qué precio ve? | **Cerrada, 2-dic, PO** («en todo de acuerdo pues, la opcion a) es la mejor»): un stock y una tarifa por círculo atada a referencia y marca (§7, ADR-005 §14); audiencia por círculo (`TODO` o `TARIFA`) y del mercado (§5); quien comparte varios círculos ve un precio por círculo y pide dentro de uno (opción a) |

## 11 · Avisos de círculo (enmienda del 5-dic-2026)

Cinco decisiones del PO del 5-dic (`DECISIONES-V1.md`), una sola requirement (`circle-notifications`).

- **Un registro de hechos, no de mensajes.** Tabla nueva `circle_events` (`circle_id`, `kind`, `org_id` de la
  empresa a la que se refiere, `motion_id` si es de una votación, `created_at`), solo de inserción: ni `update` ni
  `delete` por ninguna vía de la API. La escriben las mismas RPC SECURITY DEFINER que producen el hecho
  (`decline_circle`, `cast_admission_vote`, `cast_expulsion_vote`, el cierre de votaciones, `circle_recompute_status`,
  `circle_dissolve`), en su transacción. Así el rechazo queda aunque `decline_circle` borre la fila del miembro.
  **Como se construyó (0091, 6-dic):** los escriben disparadores sobre las tablas que cambian con cada hecho
  (votos, votaciones, estado del círculo, fundadora que acepta), en la misma transacción, para que ningún camino se
  olvide de avisar. Solo el rechazo lo escribe la RPC, `decline_circle`, porque borra la fila y un disparador de
  borrado no distingue un rechazo de otra limpieza. Quién lee queda fijado al insertar (`audience`): votos y cierres,
  las `ACTIVA` (sin la afectada); constitución y disolución, también las fundadoras propuestas.
- **Tipos:** `RECHAZO`, `VOTO`, `VOTACION_CERRADA` (con resultado `APROBADA` o `RECHAZADA`), `ADMITIDA`,
  `CONSTITUIDO_PARCIAL`, `CONSTITUIDO_TOTAL` y `DISUELTO`. El `VOTO` guarda la empresa que vota y la votación, **nunca
  el sentido**: ni columna ni JSON con él. El sentido sigue solo en las tablas de votos (y su lectura, en `F-293`).
- **Parcial y total.** `CONSTITUIDO_PARCIAL` lo inserta `circle_recompute_status` cuando el círculo pasa de
  `FORMANDOSE` a `ACTIVO` con alguna fundadora aún `PROPUESTA`; si no queda ninguna, `CONSTITUIDO_TOTAL` en su lugar.
  También es total el `accept_circle` de la última fundadora propuesta, o su rechazo si ya no queda otra. Una vez
  total, no se vuelve a avisar.
- **Quién lee.** Los ADMIN de las empresas que tienen o tuvieron fila en el círculo cuando ocurrió el hecho
  (`ACTIVA`, `PROPUESTA` o que acaban de salir), y en `ADMITIDA` también los de la empresa admitida. Política de
  `select` sobre una función que lo calcula una vez (lección de `F-292`: nada por fila que no se pueda descartar).
  Un EDITOR no lee avisos: los avisos de clave de la `0090` ya son solo de ADMIN.
- **La pantalla.** `lib/partners.ts` lee los de los últimos 30 días, como los avisos de clave, y los da hechos texto
  desde `PARTNERS_TEXTS`. SOC-01 los pinta en la zona de avisos: es un cambio de su contrato y va con su contrato en
  rojo, no a mano sobre el artefacto del Coder.
- **El correo, después.** Sin proveedor (F-223), nada se envía y ningún texto lo dice (el principio de `ADMIN-01`).
  Con proveedor, un envío que lea `circle_events` pendientes de enviar; la tabla no cambia.
