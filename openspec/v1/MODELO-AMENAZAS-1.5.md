# Tarea 1.5 · Modelo de amenazas (STRIDE) de Ringworld

| | |
|---|---|
| **Estado** | **ACEPTADO por el PO el 1-dic-2026** (§8: A-1 con la opción 2; A-2..A-5 como se recomendaban). Toda amenaza alta tiene control asignado (§6). Fable 5.2 lo repite en la fase 6 |
| **Fecha** | 1-dic-2026 (`date -u`: Tue Dec 1 08:54 UTC 2026) |
| **Prepara** | Opus 5.5, agente independiente que no diseñó el sistema. **Fable 5.2 lo repite en la fase 6 (PO, 1-dic)** |
| **Ámbito** | Fundación v1 tal como está decidida: mercado heredado (`0001`–`0083`), círculos (ADR-004), clave por círculo y precio por círculo (ADR-005), pedidos con pedido directo y adjuntos cifrados (ADR-003 D-9, D-12, §13.1), outbox (VERIFICACION-1.4, P-2), VERA (Sonnet 5 por la Edge Function `vera`; las herramientas corren en el navegador con el JWT del usuario), ingestión por correo (`0057`), respaldo de clave (ADR-001) |
| **Fuera de alcance** | Principal técnico (ADR-003 D-4, pasado al bloque posterior por P-1), puente local, MCP remoto, API pública, webhooks y pgmq (P-2), mandatos (D-7), correo de aceptación (D-8) |
| **Tarea** | `PLAN-LANZAMIENTO-RINGWORLD.md:73`. Puerta de la fase 1 (`:75`): «el modelo de amenazas con cada amenaza alta asignada a un control» |

> **Cómo leerlo.** Cada puntero `fichero:línea` se comprobó el 1-dic-2026 contra el repositorio, no contra el
> catálogo de la base (`CLAUDE.md` §11.2.2; el catálogo no se pudo leer en 1.4). Lo que no se comprobó dice
> **sin comprobar**. ADR-004 y ADR-005 **no están construidos**: sus controles son «decidido» y sus pruebas son
> los identificadores de invariante (I-C*, I-K*), que todavía no existen como fichero. **FALTA** = no hay control
> o no hay prueba, ni construido ni decidido.

---

## 1 · Activos

| Activo | Dónde vive | Quién debe poder leerlo | Plano |
|---|---|---|---|
| Precio de inventario por círculo | `circle_prices`, por referencia y marca (ADR-005 D-4 y §14, enmienda del 2-dic; no existe aún). `inventory_lines.unit_price_ciphertext` no se usa (`0044:36`) | Miembros activos de empresas con derecho de precio en ese círculo (ADR-005 D-5) | Cifrado (AES-256-GCM, AAD, relleno a 64 bytes) |
| Precio, transporte y plazo de ofertas y pedidos | `thread_items.content_ciphertext` (`0003`); pedido: tabla propia (ADR-003 D-9; no existe) | Participantes, ADMIN de las dos empresas, y en el primer entrante toda la receptora (ADR-002 Q-1) | Cifrado (CEK por elemento) |
| Cantidad, referencia, marca | `thread_items` y pedido | Mismos que arriba **y el servidor y VERA** | **Claro** (ADR-002 D-3) |
| Nº de pedido, nº de envío, nº de devolución, estado | Pedido (ADR-003 D-9, P-1) | Las dos partes, el servidor, VERA | **Claro** (decidido, P-1) |
| CEK de elemento o de pedido | `thread_item_keys`, envuelta por destinatario (`0003:269`) | Destinatarios de `0023`/`0024` | Envuelta (X25519 + HKDF + AES-GCM, **sin AAD**, `crypto.ts:357`) |
| CK (clave de círculo) y sus envolturas | `circle_keys`, `circle_key_wraps` (ADR-005 D-1, D-2; no existen) | Personas activas con derecho de precio | Envuelta, con AAD y compromiso |
| Clave privada X25519 del miembro | IndexedDB, `CryptoKey` no extraíble (`device-key.ts:12`, `:61`) | Solo el miembro en su dispositivo | Nunca sale del navegador |
| Respaldo de la privada | `members.encrypted_key_blob` (`0048`; columna no concedida a `authenticated`, `0052:42`) | Solo el miembro con su frase | Cifrado con Argon2id + AES-GCM con AAD (`key-backup.ts:38`, `:216`) |
| Adjuntos (orden de compra, albarán, factura) | Storage (ADR-003 D-12; **no existe bucket**, 1.4) | Las dos partes del pedido | Cifrado en el navegador |
| Metadatos de pedido y de círculo | Quién está en qué círculo, qué líneas tienen precio, `updated_at`, estados | Partes; el servidor los ve | Claro (aceptado, ADR-005 §8) |
| Eventos de la outbox | Tabla de salida (P-2; no existe) | Consumidores internos | Debe ser solo metadatos (ADR-003 D-2, I-1) |
| Inventario sin precio (stock, referencias) | `inventory_lines` (`0002`) | Mercado o «solo socios» según la línea | Claro |
| Sesión (JWT y refresco) | `localStorage` del navegador (`supabase.ts:42`, `persistSession: true`) | El miembro | Claro en el navegador |
| Clave de Anthropic | Entorno de la función `vera` (`vera/index.ts:328`) | Solo la función | Secreto de servidor |

## 2 · Actores

| Actor | Qué puede, por hipótesis |
|---|---|
| **Socio** (empresa `ACTIVA` en un círculo) | Lee y escribe sus hilos de círculo, tiene la CK vigente, ve precios de su círculo. Puede filtrar lo que ve (ADR-005 §8) |
| **Ex-socio** (empresa en `SALIDA`) | Conserva lo que descifró y la CK de versiones que tuvo. RLS le niega todo desde la salida (ADR-004 D-3) |
| **Ex-empleado** (persona revocada de una empresa que sigue) | Conserva la CK vigente y su privada en IndexedDB; RLS le niega todo (ADR-005 D-8) |
| **Miembro con ámbito restringido** (EDITOR, `visibility_scope = OWN`) | Ve sus elementos y el primer entrante; no los de compañeros (ADR-002 D-8, V-1). Recibe la CK (ADR-005 Q-1) |
| **Admin de empresa** | Destinatario de toda CEK de su organización (ADR-002 Q-1, V-2 invertido); gestiona invitaciones, canal de correo, voto de admisión |
| **Admin de plataforma / operador** | `platform_operators` (`0028:66`): aprueba altas, suspende. En la práctica tiene acceso al panel de Supabase y `service_role`: **es el servidor** |
| **Servidor curioso pero honesto** | Ejecuta el código y las políticas tal cual; lee todo lo que guarda. Es la hipótesis aceptada en v1 (`DECISIONES-V1.md`, ADR-005 Q-4) |
| **Servidor comprometido** | Altera filas, respuestas de RPC y listas de destinatarios, sirve JS modificado. No tiene claves privadas ni CK. Se trata aparte: varios controles E2EE solo valen contra el anterior |
| **Atacante externo** | Sin cuenta, o con una cuenta de empresa aprobada en el mercado. XSS, robo de sesión, correo falso, SNS falso |
| **Contenido inyectado en VERA** | Texto que controla otra empresa y llega al modelo: descripciones de inventario, nombres de empresa, publicaciones del foro, etiquetas de mensaje |

## 3 · Fronteras de confianza

```
 Navegador (claves, descifrado, herramientas de VERA)
   │ JWT ──► PostgREST / RPC (RLS, SECURITY DEFINER)  ──┐
   │ JWT ──► Realtime (threads, thread_items; 0011)      ├─ Postgres (pg_cron: purga 0063)
   │ JWT ──► Storage (adjuntos cifrados; no existe)     ─┘
   │ JWT ──► Edge Function vera ──► api.anthropic.com (metadatos + texto del usuario)
   │ sin JWT ──► access-request, register-organization (token 0040)
 AWS SES ─► S3 (correo en claro, 30 días) ─► SNS firmado ─► Edge Function ingest-email (sin JWT) ─► Postgres (service_role)
```

| Frontera | Qué cruza | Qué la protege |
|---|---|---|
| Navegador ↔ PostgREST/RPC | Cifrados, metadatos, JWT | RLS + `is_active_member()` (`0069`), privilegios mínimos (`0071`) |
| Navegador ↔ Realtime | Cambios de `threads`, `thread_items` | RLS aplicada por Realtime; solo dos tablas publicadas (`0011`) |
| Navegador ↔ Edge Function `vera` | Historial, retornos de herramientas, contexto | `Authorization` obligatorio (`vera/index.ts:319`), cupo (`0068`), tamaño (`:281`–`:283`) |
| `vera` ↔ Anthropic | Todo lo que manda el cliente | Contrato con el proveedor; el servidor no filtra contenido |
| SES/SNS ↔ `ingest-email` | Notificación firmada; el fichero va por S3 | Firma SNS y `TopicArn` (`sns.ts:92`–`:113`), DMARC (`mail-rules.ts:117`) |
| Navegador ↔ Storage | Adjuntos cifrados | **Por diseñar** (1.4: sin bucket ni políticas) |
| pg_cron | Purga del historial de ingestión | Corre como dueño; no expone nada |

---

## 4 · Amenazas

Severidad: **alta** = rompe la confidencialidad del precio o la negociación, o permite fraude en un pedido;
**media** = filtra metadatos, degrada o exige otra condición; **baja** = molestia o coste acotado.

| # | S/T/R/I/D/E | Amenaza (actor → activo) | Sev. | Control | Test que lo demuestra |
|---|---|---|---|---|---|
| T-01 | S, I | Atacante externo con **XSS** usa la privada no extraíble mientras la pestaña está abierta y se lleva las CEK desenvueltas (extraíbles, `crypto.ts:290`, `:383`) y el token de refresco (`localStorage`, `supabase.ts:42`) | Alta: lee toda la negociación y suplanta | Privada no extraíble (`device-key.ts:12`–`15`). **FALTA CSP**: `app/vercel.json:8`–`14` solo pone `X-Robots-Tag`. CK no extraíble decidida (ADR-005 D-1), no construida | `device-key.test.ts:23` (no extraíble). **FALTA** test de cabeceras CSP |
| T-02 | S, I | **Servidor comprometido u operador** sustituye la pública de un destinatario en `org_public_keys`/`thread_public_keys` (`0055:118`) y el navegador envuelve la CEK para el atacante | Alta: E2EE anulado frente al servidor | **FALTA.** No hay huella ni verificación de públicas en `app/src` (solo huella de contraseña, `login-fingerprint.ts`) | **FALTA** |
| T-03 | S, E | **Servidor comprometido** añade una persona o empresa a un círculo (fila directa o voto falso) y los navegadores honrados le reparten la CK solos por D-3 | Alta: todos los precios del círculo | **FALTA.** ADR-005 D-3 confía en la lista que da el servidor | **FALTA** |
| T-04 | S, E | **Admin de empresa no-ADMIN** o empresa ajena emite un voto de admisión al círculo | Alta: la admisión da la CK | Decidido: unanimidad de ADMIN (Portal:85); no construido | **FALTA** (escenario de abuso previsto, `PLAN:86`) |
| T-05 | S | Ladrón de sesión **cambia la pública** del miembro para redirigir lo que otros cifran | Media: exige sesión | Bloqueado si hay respaldo (`0052:73`); sin respaldo se puede, y ningún CHECK obliga a tenerlo (1.4) | **sin comprobar** (no localicé el aserto de `0052:73` en `supabase/tests`) |
| T-06 | S | Ladrón de sesión **sustituye el respaldo** de la víctima | Media: la deja sin recuperación | Verificador de la frase (`0053`), intentos contados (`0066:32`) | `key-recovery.test.ts`; `01_schema_smoke.sql:5113`–`5126` |
| T-07 | S | Atacante externo envía un **SNS falso** a `ingest-email` (sin JWT, `config.toml:97`) | Media: escribe stock ajeno | Tema, versión, host del certificado y firma (`sns.ts:48`, `:92`–`:113`) | `ingest-email.sns.test.ts` |
| T-08 | S | **Remitente suplantado** en el correo de inventario | Media: stock falso, sin precio | DMARC o SPF/DKIM alineados (`mail-rules.ts:117`–`131`), lista de remitentes, 20 correos/h (`mail-rules.ts:56`) | `ingest-email.pipeline.test.ts` (veredicto DMARC, `:59`) |
| T-09 | S | **Adivinar el alias** de ingestión | Baja: 60 bits y además remitente autorizado | 12 caracteres de 32 (`0057:45`), CSPRNG (`0057:133`–`141`) | `01_schema_smoke.sql:6380` |
| T-10 | S | Token de alta o invitación **robado o reutilizado** | Media | Solo hash (`0040:42`), 7 días (`0040:48`), un uso (`0040:67`) | `01_schema_smoke.sql:4200`–`4341`; `invitation-link.test.ts` |
| T-11 | T | **Socio con cliente manipulado** hace un pedido directo con precio inventado o pendiente | Alta: fraude | Decidido: bytes idénticos a la fila vigente, sin rotación pendiente, y comprobación en el navegador del proveedor (ADR-005 D-9) | I-K8, I-K6, I-K11 |
| T-12 | T | **Socio + servidor comprometido** escriben un precio falso en la fila del proveedor | Alta | **Riesgo aceptado** (ADR-005 Q-4, §8) | — |
| T-13 | T | **Servidor comprometido, solo**, devuelve una fila de precio **anterior** de la misma versión (cifrado y `updated_at` viejos, ambos válidos). El pedido copia la fila vieja y el proveedor compara la copia consigo misma: no marca nada. ADR-005 §8 dice que un servidor solo «no puede» | Alta: fraude sin socio cómplice | **FALTA.** Propuesta: el navegador del proveedor guarda el último `updated_at` que escribió por línea y círculo y marca el pedido si la copia es anterior a ese valor y al pedido | **FALTA** |
| T-14 | T | Envoltura de CK con otra clave, de otro círculo o basura | Alta | Decidido: compromiso (D-1), AAD (D-2), `reject_circle_wrap` | I-K12 |
| T-15 | T | Emisor malicioso deposita una envoltura de CEK de hilo basura (sin AAD ni compromiso, `crypto.ts:357`) para un destinatario | Media: ese destinatario, o su ADMIN, no lee | Solo el emisor inserta (`0003:356`, `0051:64`–`65`); la base recalcula el conjunto (`0024`) | Conjunto: `01_schema_smoke.sql:1717`, `:1827`. Envoltura corrupta: **FALTA** |
| T-16 | T | Escribir o recifrar precios con la rotación pendiente o una versión vieja | Alta | Decidido (ADR-005 D-4, D-6) | I-K11, I-K3 |
| T-17 | T | Miembro de otra empresa del círculo escribe, recifra o borra el precio de otra | Alta | Decidido (ADR-005 D-4) | I-K5 |
| T-18 | T, E | Mover un hilo de ámbito cambiando `circle_id` u organizaciones | Alta | Decidido: trigger de inmutabilidad (ADR-004 D-1) | I-C3 |
| T-19 | T | Cualquier **EDITOR** borra el inventario (`0002:239`, `for all`) y con él, en cascada, los precios de círculo | Media: daño interno, sin rastro | Solo RLS de la propia empresa; sin rol ni autor | **FALTA** |
| T-20 | T | Carrera Cancelado/Entregado, o revertir un acuerdo con pedido | Media | Decidido: P-3 (1.4) y estados de ADR-003 D-9 | **FALTA** (escenario previsto, `PLAN:86`) |
| T-21 | E | Función **SECURITY DEFINER sin `search_path`** secuestrada por un objeto de `pg_temp`/`public` | Alta: salta RLS | Convención `set search_path` (p. ej. `0055:122`, `0028:71`). El banco comprueba el dueño de las DEFINER (`01_schema_smoke.sql:4975`), **no** su `search_path` | **FALTA**: aserto de catálogo `prosecdef and proconfig sin search_path` |
| T-22 | E | Función o tabla nueva **ejecutable o legible por `anon`** por los privilegios por defecto | Alta | `0022`, `0071`; concesiones por columna en `members` (`0052:42`–`47`) | `06_privilegios_asserts.sql` (reglas A–G) |
| T-23 | E | Miembro cambia su rol, estado, ámbito u organización | Alta | `guard_member_privileges` (`0018`, `0052`); solo `public_key` actualizable (`0052:47`) | `01_schema_smoke.sql:2500` (estado); `06_privilegios_asserts.sql` T-23 (3-dic): rol, ámbito y organización por privilegio y por disparador, y regla de catálogo sobre RPC |
| T-24 | E | Empresa no distribuidora abre hilos de mercado; invitada que se salta la aprobación | Media | Decidido (ADR-004 D-6, Portal); no construido | **FALTA** (escenario de `add-trade-circles`) |
| T-25 | R | Nadie puede probar **quién cambió un precio** de círculo: la fila no lleva autor (ADR-005 D-4) y no hay auditoría general (1.4) | Media: disputa comercial | **FALTA** | **FALTA** |
| T-26 | R | Quién **canceló, entregó o devolvió** un pedido (basta una parte, ADR-003 D-9) | Media: efectos fiscales | **FALTA**: auditoría solo por dominio (`0028:157`, `0034:129`, `0057:70`) | **FALTA** |
| T-27 | R | Quién **votó** una admisión | Media | Decidido: votos por ADMIN (Portal:85) | **FALTA** |
| T-28 | R | El cliente falsea su `usage` de VERA (`0068:18`) | Baja: solo contabilidad | El cupo cuenta turnos abiertos por el proxy (`0068:78`–`116`) | `08_vera_uso.sql:48` |
| T-29 | I | **Ex-socio** lee hilos y elementos de círculo por SELECT, RPC, vista o Realtime | Alta | Decidido: `app.circle_access()` en cuatro sitios (ADR-004 D-3, D-4) | I-C1 |
| T-30 | I | **Ex-socio** lee precios escritos o recifrados después de salir, o recibe versiones de cuando estaba fuera | Alta | Decidido: rotación, borrado de sus precios, regla de versiones viejas (ADR-005 D-3, D-6) | I-K3, I-K10 |
| T-31 | I | **Ex-empleado** sigue usando su sesión o sus claves | Alta | RLS en cada consulta (`0069`, `0037`). Se lleva la CK vigente: **aceptado** (ADR-005 D-8, Q-6: 90 días) | `01_schema_smoke.sql:2368`; `user-revocation.spec.ts` |
| T-32 | I | **EDITOR restringido** lee conversaciones de compañeros | Alta | V-1: guardia de destinatarios (`0055:139`), filtro de `org_public_keys` (`0055:130`–`135`) | `01_schema_smoke.sql:1717`; `visibility.spec.ts` |
| T-33 | I | **Operador** lee contenido E2EE desde la base | Alta | Cifrado en el navegador; el servidor solo guarda cifrado (`crypto.ts:406`). Ver T-02 y T-03 para la vía activa | I-K1 (previsto). Hilos: `hilos.t33-espia.e2ee.parciales.test.ts` (3-dic), espía de todo el cliente sobre las cinco RPC cifradas y las escrituras de estado, con regla de cobertura |
| T-34 | I | Empresa **suspendida** (global) sigue leyendo por API | Alta | `is_active_member()` exige `APPROVED` (`0069`) | `09_sin_prueba_sql.sql:184`; `session.suspension.escenarios.test.ts` |
| T-35 | I | Empresa **suspendida en un círculo** sigue viendo precios | Alta | Decidido (ADR-005 D-5); falta el estado en `circle_members` (1.4, consecuencia 1). Conserva la CK: aceptado (§8) | I-K7 |
| T-36 | I | **Enumeración** de miembros (ids y públicas) de cualquier empresa aprobada por `org_public_keys` (`0055:118`–`135`) | Media: plantilla y estructura | **No hay.** Restringirla choca con el primer contacto del mercado (1.4) | `01_schema_smoke.sql:1026` prueba que devuelve, no que restrinja |
| T-37 | I | Enumerar círculos ajenos por `circle_public_keys` / `circle_key_pending` | Media | Decidido: guarda de derecho de precio de quien llama (ADR-005 D-2, D-3) | I-K7 |
| T-38 | I | La **etiqueta de mensaje** como oráculo de líneas «solo socios» | Media | Decidido (ADR-004 D-7) | I-C4 |
| T-39 | I | **Realtime** entrega filas de hilos de círculo a quien salió | Alta | Realtime aplica RLS; precios y envolturas fuera de la publicación (ADR-005 D-12) | I-C1 por Realtime (previsto). Hoy `01_schema_smoke.sql:677` solo comprueba qué tablas se publican |
| T-40 | I | La **outbox** lleva precio, transporte, plazo o cifrados | Alta | Decidido: solo metadatos (ADR-003 D-2, I-1); la outbox no existe (1.4, P-2) | **FALTA**: I-1 extendido a la outbox |
| T-41 | I | **Adjunto** accesible por URL: bucket público, URL firmada larga o ruta adivinable | Alta: el cifrado lo protege, pero el control de acceso no existe | Cifrado en el navegador decidido (ADR-003 D-12, I-8). **FALTA** el control de acceso: bucket privado, políticas sobre `storage.objects` atadas al pedido, URL firmada corta | I-8 (cifrado). Acceso: **FALTA** |
| T-42 | I | **Magnitud del precio** por la longitud del cifrado | Media | Decidido: relleno a 64 bytes (ADR-005 D-4) | **FALTA** (no está en ADR-005 §7) |
| T-43 | I | **Metadatos en claro**: quién está en qué círculo, qué líneas tienen precio, cuándo cambia, cantidad, nº de pedido y de envío | Media | **Aceptado** (ADR-005 §8, ADR-002 D-3, ADR-003 D-9 P-1) | — |
| T-44 | I | Precio **en claro** en el Excel que llega por correo: queda 30 días en S3 (`inv04-politicas-aws.md:54`) y pasa por la función | Media: AWS y el operador lo ven | La importación ignora la columna precio (`import-core.ts:59`). ADR-003 D-5: el precio solo viaja por el canal del cliente. Al añadir precio a la importación (ADR-005) **no** debe entrar por correo | **FALTA**: aserto de que la ingestión por correo rechaza o descarta la columna precio |
| T-45 | I | VERA recibe precio, cifrados o adjuntos | Alta | Herramientas con columnas en claro; `preparar_oferta` no pone precio (`vera-tools.ts:76`–`77`); ADR-003 D-6, ADR-005 D-11. `leaksCiphertext` solo se usa en pruebas, no en tiempo de ejecución (`vera-tools.ts:202`) | `vera-tools.test.ts:325`; `vera-prompt.test.ts:432` |
| T-46 | I, T | **Inyección en VERA** desde inventario, nombres de empresa, foro (`resumir_hilo_foro`) o etiquetas: VERA miente al usuario o prepara un borrador de foro con datos suyos que el usuario publica sin leer | Media: no hay canal de salida automático | Los borradores no se envían solos (`vera/index.ts:182`); `navegar` solo a siete pantallas (`vera-tools.ts:71`); sin HTML ni markdown en la respuesta (no hay `innerHTML` en `app/src`). **FALTA** regla en el prompt de tratar el retorno de herramientas como dato | **FALTA**: caso de inyección en el ensayo |
| T-47 | I | **VERA inventa** un dato delante del socio (`CLAUDE.md` §7) | Alta | «REGLA PRIMERA» (`vera/index.ts:84`), recorte declarado (`vera-tools.ts:180`–`185`) | Débil: `vera-prompt.test.ts` comprueba el texto; `vera.ensayo.test.ts` es manual y apagado por defecto |
| T-48 | I | **Clave de Anthropic** en el navegador o en el repositorio | Alta | Solo en el entorno de la función (`vera/index.ts:328`) | `vera-proxy.test.ts:28`–`44` |
| T-49 | I | **Fuerza bruta de la frase** de respaldo. El límite de 5 cada 30 min (`0049:33`) frena las peticiones, pero cada petición entrega el blob y el ataque sigue fuera de línea | Media: el coste lo pone Argon2id | Argon2id m=64 MiB, t=3, p=4 (`key-backup.ts:38`); frase ≥ 12 y zxcvbn ≥ 3 (`passphrase.ts:22`–`25`); AAD (`key-backup.ts:216`). **Aceptado** (ADR-001 §11) | `01_schema_smoke.sql:5113`–`5126`; `passphrase.test.ts` |
| T-50 | D | **Tormenta de rotaciones**: salidas y readmisiones, o la de 90 días en muchos círculos, obligan a recifrar hasta 500.000 precios por empresa | Media | Una versión por rotación con bloqueo (ADR-005 D-6); readmisión por unanimidad. Navegador medido (ADR-005 §10); red y base **sin medir** | I-K9; medida de la fase 3 |
| T-51 | D | Importación de 500.000 líneas o correo con 20.000 filas | Media | `0002:144`; `import-core.ts:63`; cuerpo SNS ≤ 256 KiB (`ingest-email/index.ts:44`) | `inventory-import.test.ts`; `ingest-email.xlsx.test.ts` |
| T-52 | D | **VERA como relé gratuito de LLM** o para gastar cuota | Media | JWT obligatorio (`vera/index.ts:319`), cupo por usuario y hora (`0068:68`–`116`), tamaño y `max_tokens` (`:52`, `:281`–`:283`, `:350`), suspendida no abre turno (`0079`) | `08_vera_uso.sql:48`, `:169`–`181`; `vera-proxy.test.ts:61`–`71` |
| T-53 | D | Spam de hilos y foro; dentro del círculo no hay límite | Baja | 25 hilos/día solo en mercado (ADR-004 Q-4), foro (`0031`) | `01_schema_smoke.sql:520`, `:3187` |
| T-54 | D | Spam de solicitudes de alta por la función sin JWT | Baja | 20 solicitudes/h (`access-request/index.ts:49`) | `access-request.test.ts` |

## 5 · Recuento

| Severidad | Número |
|---|---|
| Alta | 27 |
| Media | 23 |
| Baja | 4 |
| **Total** | **54** |

## 6 · Amenazas altas sin control o sin test

**Sin control el 1-dic por la mañana; control asignado tras las respuestas del PO (§8), el mismo día:**

| # | Qué faltaba | Control asignado | Test que lo demuestra | Dónde se construye |
|---|---|---|---|---|
| T-01 | Content-Security-Policy | CSP en `app/vercel.json`: `script-src 'self'`, `connect-src` limitado a Supabase y la función, sin `unsafe-inline` (A-3) | `app/src/lib/csp.test.ts` y paso de CI contra producción | **Hecho el 1-dic** (tarea 1.6) |
| T-02 | Verificación de públicas frente al servidor | **Riesgo aceptado y declarado en v1** (A-1, opción 2): sin huellas, un servidor comprometido que cambie una pública lee lo que se cifre para ella. Fable 5.2 lo valora en la fase 6 | — | ADR-005 §8 |
| T-03 | El navegador reparte la CK porque lo dice el servidor | **Empresa nueva:** la CK solo se le envuelve desde el navegador de un ADMIN de una empresa miembro, como efecto de **su voto de admisión** de esa empresa (nombre a la vista). **Persona nueva en una empresa miembro:** aviso a los ADMIN de su empresa (A-1, opción 2) | Escenario: fila de miembro creada sin voto → nadie le envuelve la CK. Escenario: alta de persona → aviso a los ADMIN | ADR-005 D-3; `add-trade-circles` |
| T-13 | Retroceso de una fila de precio en el pedido directo | Comprobación de frescura en el navegador del proveedor: último `updated_at` que escribió por línea y círculo; si la copia del pedido es anterior, se marca (A-2) | Escenario: el servidor sirve la fila anterior → pedido marcado | ADR-005 D-9; `add-purchase-orders` |
| T-21 | `search_path` solo por convención | Aserto de catálogo en el banco: ninguna `SECURITY DEFINER` sin `search_path` en `proconfig` | El propio aserto en `01_schema_smoke.sql` | Primera migración de `add-trade-circles` |
| T-41 | Control de acceso a los adjuntos | Bucket privado, políticas sobre `storage.objects` atadas al pedido, URL firmada corta | Matriz de acceso de la fase 3 sobre `storage.objects` | `add-purchase-orders` |

T-25 y T-26 (medias) quedan cubiertas por A-4: `updated_by_member_id` en la fila de precio y eventos del pedido
con autor en la outbox (P-2). T-36 (media) queda aceptada en v1 por A-5.

**Con control decidido o construido, sin test:**

| # | Qué falta |
|---|---|
| T-04 | Escenario de voto de quien no es ADMIN (`PLAN:86`) |
| T-40 | I-1 extendido a la outbox |
| T-47 | Prueba automática de que VERA no inventa; hoy es un ensayo manual |

Las demás altas tienen control decidido y su invariante en ADR-004 §6 o ADR-005 §7. Esas pruebas no existen
todavía como fichero: se escriben en `add-trade-circles` (fase 2).

## 7 · Riesgos aceptados

| Riesgo | Dónde se aceptó |
|---|---|
| Lo que una empresa descifró antes de salir no se recupera | ADR-005 §8, D-6; ADR-004 D-5 |
| Un socio puede filtrar la CK o los precios | ADR-005 §8 |
| El ex-empleado se lleva la CK vigente hasta la siguiente rotación (máximo 90 días) | ADR-005 D-8, Q-2, Q-6 |
| La empresa suspendida conserva la CK; solo RLS protege lo escrito mientras tanto | ADR-005 §8, Q-3 |
| Socio + servidor comprometido falsifican un precio en un pedido directo | ADR-005 Q-4, §8 |
| Metadatos en claro: pertenencia a círculos, líneas con precio, `updated_at`, cantidad, números de pedido | ADR-005 §8; ADR-002 D-3; ADR-003 D-9 (P-1) |
| El ADMIN es destinatario de todo: concentra el riesgo | ADR-002 §10 Q-1 y §7.1 |
| Fuerza bruta fuera de línea del respaldo, acotada por Argon2id y la fortaleza de la frase | ADR-001 §11 |
| El ex-socio pierde el hilo; el que se queda lo conserva en solo lectura; readmitido, lo recupera | ADR-004 Q-1, Q-2, D-5 |
| El operador o un servidor comprometido que sustituya una pública lee lo que se cifre para ella (T-02); una persona inventada en una empresa miembro recibe la CK, con aviso a sus ADMIN (T-03) | §8 A-1 (1-dic); ADR-005 §8 |
| `org_public_keys` deja enumerar ids y públicas de cualquier empresa aprobada, hasta el permiso de mercado (T-36) | §8 A-5 (1-dic) |

## 8 · Preguntas para el PO

**Respondidas el 1-dic-2026** («A-1, opción 2. A-2 ok, A-3 ok, A-4 ok, A-5 ok»). La opción 2 de A-1 ajusta la
recomendación: la confirmación de la empresa nueva es su voto de admisión, sin paso aparte; cierra T-03 y deja
T-02 como riesgo declarado (las huellas, opción 3, quedaron descartadas para v1).

| # | Pregunta | Recomendación |
|---|---|---|
| A-1 | ADR-005 Q-4 aceptó en v1 el «servidor curioso pero honesto». T-02 y T-03 muestran que, con eso, **el operador o un servidor comprometido puede leer precios y negociaciones sin ningún socio cómplice**, solo cambiando públicas o añadiendo a alguien a un círculo. ¿Se acepta así para v1? | **Aceptarlo para v1, pero declararlo** en ADR-005 §8 con estas palabras, y añadir un control barato: el navegador avisa a los ADMIN de cada empresa del círculo cuando aparece una persona o empresa nueva que recibe la CK, y no reparte la CK a una empresa nueva hasta que un ADMIN de la propia empresa lo confirme. Fable 5.2 lo valora en la fase 6 |
| A-2 | T-13: un servidor comprometido, solo, puede hacer pasar un precio viejo en un pedido directo. ¿Se añade la comprobación de frescura en el navegador del proveedor? | **Sí.** Cambia D-9 de ADR-005 sin tocar el esquema: el proveedor guarda localmente el último `updated_at` que escribió y marca el pedido si la copia es anterior. Corrige además la frase de §8 «un servidor solo no puede» |
| A-3 | T-01: no hay Content-Security-Policy. ¿Se añade antes de la fase 2? | **Sí**, como tarea propia: `script-src 'self'`, `connect-src` limitado a Supabase y la función, sin `unsafe-inline`. Es lo que convierte un XSS en un incidente acotado |
| A-4 | T-25 y T-26: ni el precio de círculo ni el cambio de estado del pedido dicen quién lo hizo. ¿Se añade autor? | **Sí.** `updated_by_member_id` lo pone la base en la fila de precio y una tabla de eventos del pedido (que puede ser la outbox de P-2). Cuesta poco y resuelve disputas |
| A-5 | T-36: `org_public_keys` deja ver ids y públicas de la plantilla de cualquier empresa aprobada. ¿Se restringe? | **Aceptarlo en v1** y restringirlo con el permiso de mercado de `add-trade-circles`, como ya propone 1.4 |
