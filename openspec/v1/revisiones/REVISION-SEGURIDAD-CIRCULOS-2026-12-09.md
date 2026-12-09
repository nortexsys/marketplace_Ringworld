> Revisión de seguridad de `add-trade-circles` (`0084`–`0095`, bancos 15–22, cliente de la clave del círculo), hecha el
> 9-dic-2026 por un agente Opus 5.5 aparte, que no escribió el código, a petición del PO («Sí, llámalo»). Solo lectura;
> catálogo consultado en e2e, no en producción. Claude Code comprobó H-1 a H-4 contra el `.sql` el mismo día:
> se registran como F-301 a F-304. Fable 5.2 la repetirá cuando entre (PO, 9-dic).

# Revisión de seguridad · círculos de comercio (`add-trade-circles`, 0084–0095)

Revisor independiente (Opus 5.5), solo lectura, 9-dic-2026. Catálogo consultado: **solo e2e**
(`ogdhyzgjjbbikjbkhxmu`): `pg_policies`, `role_table_grants`, `pg_proc` (prosecdef, proconfig, EXECUTE de
anon/authenticated/service_role, fragmentos de `prosrc`), `cron.job`. Producción no se ha tocado.

## Hallazgos confirmados

### H-1 · Media · Una empresa invitada por UNA fundadora recibe la clave v1 sin voto de nadie más
- `0087_invitacion_de_terceros.sql:274-278` (`circle_admit_invited`, rama FORMANDOSE → PROPUESTA/FUNDADORA),
  `0084:656-697` (`accept_circle`, sin plazo una vez ACTIVO si todas las ACTIVA son fundadoras),
  `0088:129-145` (`circle_org_legit`: fundadora + su propia aceptación = legítima),
  `0088:190-214` (`circle_may_deliver`: `p_first and legit`; rama FUNDADORA: basta que **mi** empresa aceptara),
  `app/src/lib/circle-keyring.ts:390-397` (en la versión 0 `fuera` queda vacío: se envuelve a todas las legítimas).
- Escenario: A crea «Norte» con B y C. Con el círculo FORMANDOSE, un ADMIN de A (aunque esté suspendida: la
  creadora nace suspendida) emite `issue_circle_invitation`, X se registra (el operador ve una solicitud normal) y
  acepta. Cuando el círculo se activa, el primer navegador que rota la v1 envuelve automáticamente a X: X lee todas
  las tarifas del círculo. B y C nunca vieron a X en la lista que aceptaron. Si X acepta después de la v1, queda
  `needs_vote`, pero cualquier ADMIN de B puede entregársela porque la rama FUNDADORA de `circle_may_deliver` mira
  que B aceptara la formación, no que aceptara **después** de que X fuera propuesta.
- La decisión 4 de la 0087 lo anota para Fable, pero afirma que «la clave no se reparte hasta la activación y a
  quien vote (ADR-005 D-3)»: es falso para la v1, que se reparte sin voto y sin clic humano. Contradice ADR-005 D-3
  («Empresa nueva: solo con voto») y T-03.
- Confirmado: `.sql`, cliente y catálogo e2e (`circle_may_deliver` contiene `p_first and app.circle_org_legit` y
  `fa.org_id = app.current_org_id()`).
- Arreglo: (a) una invitada durante la formación entra como PROPUESTA/FUNDADORA pero **no** es legítima hasta que
  cada fundadora ACTIVA tenga una aceptación con `accepted_at >= proposed_at` de la invitada (o tratarla como
  ADMISION con votación al activarse); (b) en `circle_may_deliver`, rama FUNDADORA, exigir
  `fa.accepted_at >= cm.proposed_at`; (c) poner plazo a `accept_circle` tras la activación (p. ej. los mismos 30
  días desde `created_at`). Banco: caso «invitada en formación no recibe v1» en `15b`/`17`.

### H-2 · Media · Con la 0092, una sola empresa al día expulsa a la otra al día
- `0092_suspendida_no_vota.sql:268-285` (`circle_close_motions`, rama de expulsión: unanimidad de las ACTIVA **al
  día** distintas de la afectada), `0092:191-225` (`propose_expulsion`).
- Escenario: «Norte» con A, B al día y C, D suspendidas (impago o renovación caducada: `paid_until` vence a la
  vez para muchas y la caducidad corre cada hora, `cron.job` confirmado). A propone expulsar a B y vota SI: no hay
  otra al día que votar; B queda `SALIDA`, sus precios se borran (trigger `circle_members_exit`) y pierde los
  hilos. C y D, que antes tenían veto, no cuentan. El círculo sigue (ACTIVA = 3) en SUSPENDIDO. Antes de la 0092
  esto solo pasaba con dos socias en total, y el círculo se disolvía.
- Además `circle_evaluate_expirations` (0092:316) cierra votaciones en cuanto alguien pasa a suspendida: una
  expulsión abierta puede aprobarse sola a la hora en punto porque la que iba a votar NO dejó de contar.
- Confirmado: `.sql` y catálogo e2e (`prosrc` contiene `suspended_since is null`).
- Arreglo (decisión del PO): exigir un quórum mínimo de al día para expulsar (p. ej. ≥2 votantes al día distintos
  de la afectada, o mayoría de las ACTIVA), o que una expulsión no se cierre por la caducidad horaria sino solo por
  un voto.

### H-3 · Baja · La candidata, una vez dentro, ve quién la vetó antes
- Política `circle_admission_votes_select` (`0084:1164-1167`, igual en catálogo e2e): `circle_id = any(my_active_circle_ids())`, sin excluir las votaciones cuya candidata es la propia empresa.
- Escenario: Delta es propuesta, Gamma vota NO (RECHAZADA). Meses después Delta es readmitida/admitida por otra
  votación; ya ACTIVA, un `select * from circle_admission_votes` le devuelve el NO de Gamma de la primera. La spec
  (`trade-circles` circle-admission, «Delta no ve quién votó qué») lo prohíbe; el banco (`15_circulos.sql:434,452`)
  solo lo comprueba mientras Delta es candidata. La de expulsiones sí excluye a la afectada.
- Arreglo: añadir `and admission_id in (select a.id from circle_admissions a where a.org_id <> current_org_id())`,
  como hace la de expulsiones.

### H-4 · Baja · Una suspendida sigue invitando (y su invitación lleva su SI)
- `0087:159-192` (`issue_circle_invitation`) y `0087:200-241` (`attach_circle_invitation`) exigen ACTIVA, no al
  día; la 0092 cerró `propose_admission`/`propose_expulsion` pero no estas. `circle_admit_invited` (0087:287-288)
  inserta un SI a nombre de la invitante (y de `invited_by_member_id`, sin comprobar que siga activo ni ADMIN).
- Impacto acotado: el SI de una suspendida no cuenta mientras lo esté, y las demás tienen que votar. Pero es
  proponer estando suspendida (0092 decisión 2) y, al pagar, su SI pasa a contar sin que lo haya emitido en ese
  momento. Confirmado en `.sql` y catálogo (`issue_circle_invitation` no mira `suspended_since`).
- Arreglo: misma guardia de la 0092 en las dos funciones y en `circle_admit_invited`.

## Lo comprobado y en orden (una línea cada cosa)
- F-293 (no es nuevo): `circle_admission_votes_select` / `circle_expulsion_votes_select` dan `vote` a toda ACTIVA,
  suspendida incluida. Impacto real menor de lo que dice F-293: un NO cierra la votación al instante (0092:73-75),
  así que en una votación **abierta** todos los votos visibles son SI. Lo que filtra es el NO de las cerradas
  (permitido por la spec) y, vía `circle_events` (VOTO seguido de VOTACION_CERRADA RECHAZADA), quién vetó.
- Tablas nuevas (13 + `circle_events`): RLS activa, `authenticated` solo SELECT, nada para `anon` (catálogo).
- Todas las `security definer` del alcance fijan `search_path=public, pg_temp`; internas sin EXECUTE para
  `authenticated`; ninguna RPC ejecutable por `anon` (catálogo). `app` no está expuesto por PostgREST (0022:84).
- `set_org_market_access`, `confirm_circle_payment`: exigen `is_platform_operator()`; `market_access_events` solo
  lo lee el operador.
- Token `CIRCLE_INVITE`: 244 bits, se guarda solo el sha256, canje atómico (`used_at is null` en el UPDATE),
  caducidad, revocación; `attach_circle_invitation` y `register_organization` solo `service_role`.
- Precio: lectura, escritura, borrado y recifrado exigen derecho de precio (ACTIVA, al día, círculo ACTIVO,
  miembro ACTIVE, empresa APPROVED); dueña = `current_org_id()`; recifrado con `from_version` y `< vigente`.
- Rotación: `FOR UPDATE` + `version = actual+1` + rotación pendiente; escrituras con `FOR SHARE` y rechazo si hay
  rotación pendiente; el trigger de salida borra precios y marca rotación; 90 días por `pg_cron` (activo en e2e).
- Envolturas: destinatario con derecho y pública vigente; versiones viejas solo a quien tiene precios en ellas;
  readmitida sin pasado (`joined_at`); reparación solo de la propia; compromiso comprobado en el cliente.
- `own_tariff_rows` (0095): solo la empresa propia, sin precios, exige búsqueda/filtro y página ≤ 200.
  `ingest_events.price_columns_discarded`: solo cabeceras, lectura ADMIN de la propia empresa.
- `thread_write_state(s)`: solo hilos que ya leo; lo que revela (suspensión de la otra) ya lo ve en `circle_members`.

## Sospechas sin confirmar / menores
- Empresa vetada por la plataforma (`organizations.status <> APPROVED`) sigue ACTIVA en sus círculos: cuenta para
  la unanimidad, no rota la CK y no borra sus precios. No he visto ningún flujo que la saque. Baja.
- `circles_select_member` usa `my_circle_ids()`, que incluye `SALIDA`: una ex-socia ve para siempre nombre, estado
  y `key_version` del círculo. Una fundadora PROPUESTA que no acepta ve la lista completa de miembros (con
  `suspended_since` e `inventory_scope`) sin plazo. Baja.
- Círculo DISUELTO: los precios cifrados no se borran nunca (decisión 6 de la 0088). Retención, no fuga.
- El token de invitación no se ata al email del invitado: quien tenga el enlace lo canjea; lo frena la revisión
  del operador. Baja.

## No revisado
- Catálogo de **producción** (no permitido): todo lo «confirmado» lo es contra e2e.
- Cuerpos completos de `create_circle_inquiry`, `open_circle_thread`, `validate_message_tag` (0086) y
  `search_where` (0089); `partner-prices.ts`, `operator-circles.ts` y `circle-prices.ts` solo por encima.
- No he ejecutado los bancos SQL; su cobertura la he leído por encabezados.
- Publicación Realtime de las tablas nuevas (el banco 17 §0 dice comprobarla; no lo he repetido).
