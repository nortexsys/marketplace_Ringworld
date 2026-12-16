# PRD de Ringworld · v0.1

**Borrador del 3-dic-2026, aprobado por el PO el 4-dic-2026 con las métricas de §8** (`DECISIONES-V1.md`, 4-dic). De §10 quedan
abiertas las preguntas 2 (precio), 3 (qué empresas forman el círculo) y 5 (foro); la 1 (marca) está decidida: «Ringworld», con el dominio `ringworld.es`. Tarea 7.1 de `PLAN-LANZAMIENTO-RINGWORLD.md`.

Este PRD no decide nada nuevo. Ordena, en lenguaje de producto, lo que ya está decidido en los documentos de
abajo, con un puntero a cada fuente. Si choca con alguno de ellos, manda la fuente: primero el **Portal de socios**
(`openspec/Portal de socios habituales sobre BearingWorld.md`), después `DECISIONES-V1.md`, los ADR y los changes.
Lo que es propuesta de este documento lo dice en el texto.

**Enmendado el 16-dic-2026** (`DECISIONES-V1.md`): la API, el MCP y el puente entran en v1 (§5), y se corrige que la
cantidad no es secreta para el servidor (`F-311`).

En el contenido visible, el producto sigue llamándose «Bearingworld.io» hasta que el PO decida la marca
(`CLAUDE.md` §1.2). La comprobación de la marca «Ringworld» está en §9.

---

## 1 · Qué es

Ringworld es una plataforma B2B para distribuidores de rodamientos industriales del **mercado español**. A los
socios habituales les da una zona privada, el **círculo**, donde comparten stock y tarifa, negocian y se hacen
pedidos. El precio, el plazo, el transporte y los textos van cifrados de extremo a extremo: el servidor no los ve. La
referencia, la marca y **la cantidad** sí las ve (ADR-002 D-3)
(`instrucciones_iniciales.md` §1; Portal, «Modelo de Círculos»).

Convive con el **mercado abierto** heredado de Bearingworld. Una empresa con Círculos conserva todo el mercado
(`DECISIONES-V1.md`, 23/24-nov).

## 2 · Problema y para quién

**Problema.** Dos o más distribuidoras que se compran y venden con frecuencia hoy se consultan stock y precio por
teléfono, correo y Excel. No pueden enseñarse su tarifa negociada sin enseñársela a todo el mercado. Y lo acordado
no queda registrado en ningún sitio que puedan cruzar con su ERP (`add-purchase-orders/proposal.md`, «Por qué»).

**Para quién:**

| Quién | Qué necesita |
|---|---|
| Distribuidora en un círculo | Ver el stock y la tarifa de sus socias, pedir sin negociar cuando hay precio y registrar el pedido con sus números |
| Empresa no distribuidora (taller, fabricante, cliente final) | Estar **solo** en círculos, sin mercado, salvo que el administrador lo autorice (Portal, decisión del 23-nov; `add-trade-circles` Q-1) |
| ADMIN de empresa | Crear y votar círculos, invitar personas, cargar inventario y tarifa |
| EDITOR | Comprar y vender; no hay perfiles por usuario (`instrucciones_iniciales.md` §3.4) |
| Operador de la plataforma | Aprobar registros, confirmar el pago del complemento (`add-trade-circles` Q-5) |

## 3 · Principios que no se negocian

1. **Zero-knowledge para los campos comerciales.** Precio, plazo y transporte van cifrados; la cantidad, los estados y
   las fechas son metadatos en claro (`CLAUDE.md` §4; `DECISIONES-V1.md` D-12). En v1 el cifrado protege frente a un
   servidor que mira, **no** frente a uno que actúa (A-1, opción 2, 1-dic). Se declara así al cliente.
2. **VERA responde solo con lo que devuelven sus herramientas** y dice «no tengo ese dato» fuera de ahí
   (`CLAUDE.md` §7). Nunca ve un precio (`add-purchase-orders/design.md` §7).
3. **La seguridad vive en la base**, con RLS, no solo en la pantalla. Las máquinas de estado de hilos y pedidos se
   validan en la base (`PLAN` 3.4).
4. **La clave de VERA no llega al navegador**: la usa un proxy en una Edge Function (`CLAUDE.md` §4).

## 4 · Alcance de v1

### 4.1 · Círculos (`add-trade-circles`)

- El círculo nace del acuerdo de dos o más empresas, **sin empresa titular**. Caduca si no se forma en 30 días (Q-6).
- **Admisión por unanimidad** de los ADMIN de las empresas activas. Un «no» la rechaza. La expulsión, igual (Q-3).
- **Invitación de terceros** sobre el alta heredada: primero aprueba el operador y después vota el círculo.
- **Contratación por empresa y círculo**, un año, que el operador confirma a mano (Q-5). La empresa que no paga
  queda suspendida **en ese círculo**, no en el resto.
- **Quien sale** pierde las conversaciones del círculo y **conserva sus pedidos** (ADR-004; `add-purchase-orders`
  Q-1).
- **INV-07 no se aplica entre socias** (Q-2, opción A, 1-dic).
- Pantalla **Socios** (SOC-01). El directorio deja de listar todas las empresas.

### 4.2 · Stock y tarifa por círculo (ADR-005 §14)

- **Un stock y una tarifa por círculo** (PO, 2-dic). El stock no lleva precio por ningún canal. La tarifa va por
  referencia y marca, y la carga cada empresa en INV-08, con una columna o un fichero por círculo.
- Cada círculo ve «todo mi inventario» o «solo lo de su tarifa». El mercado ve «todo menos lo que es solo para
  socios», o nada.
- Quien comparte varios círculos con un proveedor ve **un precio por círculo** y pide en uno (opción a).
- Una línea sin precio en un círculo se negocia por consulta y oferta.
- **Recifrado al salir un socio** y rotación de la clave cada 90 días. Mientras se recifra, los precios están
  «pendientes» y no admiten pedido directo (ADR-005 D-6, Q-6).
- **Descargar tarifa**, descifrada en el navegador con el mismo formato que se importa (PO, 2-dic).

### 4.3 · Hilos y negociación (heredado, más ámbito de círculo)

Un hilo por pareja de empresas **y ámbito** (mercado o círculo) (ADR-004). Pestañas Mensajes, Soy cliente y Soy
proveedor, etiqueta de referencia y consulta, oferta y contraoferta, todo heredado. Los hilos de círculo no cuentan
para el límite de 25 hilos al día (ADR-004 Q-4).

### 4.4 · Pedidos (`add-purchase-orders`)

- **Origen:** al aceptar una oferta, o como **pedido directo** dentro de un círculo, al precio de la tarifa.
- **Un objeto con dos vistas**: Compra (cliente) y Venta (proveedor). El Nº de pedido del cliente, el Envío número
  y el número de devolución van en claro (P-1).
- **Estados:** En curso → Entregado → Devuelto (total, solo desde Entregado); En curso → Cancelado, a instancias de
  cualquiera de las dos partes (P-2b, P-2c, 25-nov). Marcar Entregado exige el Envío número (Q-2).
- **Adjuntos cifrados**: PDF, PNG o JPG, de 10 MB como máximo, que no se borran; la orden de compra se adjunta en la
  ficha del pedido (PED-02).
- Aviso con un contador en el menú Pedidos (Q-4). Un pedido directo por encima del stock avisa y deja confirmar (Q-5).
- Menú: Panel, Vendiendo, Comprando, Hilos, **Pedidos**, Inventario (25-nov).

### 4.5 · Panel y VERA

- **Panel:** bloque de pedidos de compra y venta y resumen del mes (`instrucciones_iniciales.md` §3.3; PANEL-01-C).
- **VERA:** asiste en círculos y pedidos **solo con metadatos** (`listar_mis_pedidos`, navegar). En v1 **ninguna
  herramienta escribe**. Antes de la primera que escriba debe existir el registro de auditoría (`PLAN` 3.6, `F-257`).

### 4.6 · Heredado sin cambios

Registro y aprobación de empresas, miembros ADMIN y EDITOR, invitaciones, claves E2EE con copia de seguridad
(ADR-001), importación de inventario por xlsx y por correo (INV-04), búsqueda en dos fases, foro, favoritos y
watchers (con la visibilidad nueva).

## 5 · Fuera de v1

| Qué | Por qué | Fuente |
|---|---|---|
| ~~API pública, MCP, puente local con el ERP, webhooks~~ **Entran en v1 (PO, 16-dic)** | Se construyen antes del piloto | `PLAN` fase 4B; ADR-003 §14 |
| Conectores de ERP | Dependen del ERP de cada cliente; el puente trabaja con ficheros | PO, 16-dic |
| Que una máquina acepte un pedido sin una persona | Primera versión | PO, 16-dic; ADR-003 §14.2 |
| Huellas de claves públicas | Fuera de v1; se declara el riesgo | A-1, opción 2; ADR-005 §8 |
| Pantalla del ámbito por usuario | El interruptor existe en la base, sin pantalla | 2.6, 1-dic |
| Devolución parcial, avisos por correo | Primera versión | `add-purchase-orders`, «Fuera» |
| Emitir facturas o albaranes | Ringworld guarda el documento del proveedor, no lo emite | ADR-003 D-9 |
| VERA que escribe | Requiere antes el registro de auditoría | `PLAN` 3.6 |
| Copiar la tarifa de otro círculo con ajuste | Retirada; se reconsidera si la pide el piloto | PO, 2-dic |

## 6 · Requisitos no funcionales

| Área | Requisito | Fuente |
|---|---|---|
| Recifrado | 500.000 precios en menos de 10 min, en segundo plano, sin bloquear la pantalla más de 100 ms y reanudable | ADR-005 §10; medidas 1.3 y de red (3-dic) |
| Carga | Umbrales de la fase 5, que se escriben y se aprueban antes de medir. Punto de partida: p95 de lectura < 500 ms, de escritura < 1 s, error < 0,5 % | `PLAN` 5.1 |
| Web | CSP sin `unsafe-inline`, `connect-src` limitado a Supabase | `PLAN` 1.6 |
| Cuentas | MFA en las cuentas ADMIN y `VITE_DEMO_KEY_SEED` fuera de producción antes del go | `PLAN` 7.6 |
| Datos | Copia de seguridad con restauración ensayada (PITR en producción) y documentación RGPD firmada con el piloto | `PLAN` 0.1 y 7.6 |
| Seguridad | Revisión interna (Fable 5.2) y pentest externo de caja gris, sin hallazgos críticos ni altos abiertos | `PLAN` fase 6 |
| Idioma | Pantallas heredadas revisadas para el mercado español | `PLAN` 7.4 |

## 7 · Modelo de negocio

Círculos es un **complemento de pago** del mercado: se cobra por círculo y cada empresa paga su parte. Una empresa
puede contratar solo Círculos y conservar gratis el acceso al mercado (Portal, 23-nov). En v1 el operador confirma
el pago a mano, por un año (Q-5).

**Sin decidir:** el precio del complemento, la moneda, la facturación y si el piloto paga (§10).

## 8 · Éxito del piloto (propuesta de este documento, para que el PO la apruebe o la cambie)

Un círculo real de 2 a 4 empresas, durante dos semanas con monitorización reforzada (`PLAN` 7.5). Se propone medir:

| Métrica | Propuesta de objetivo |
|---|---|
| Empresas del círculo con stock y tarifa cargados | Todas, en la primera semana |
| Pedidos registrados en Ringworld (directos y desde oferta) | Al menos 10 entre las socias |
| Pedidos que la otra parte puede cruzar con su ERP por el Nº de pedido o el Envío número | Todos |
| Respuestas de VERA con un dato que no viene de sus herramientas | Ninguna |
| Incidentes de seguridad o pérdida de acceso a precios | Ninguno |
| Intención de seguir tras el piloto, y de pagar | Sí, al menos en la mitad de las empresas |

## 9 · Riesgos

| Riesgo | Qué se sabe | Siguiente paso |
|---|---|---|
| **Marca «Ringworld»** | La EUIPO tiene **RINGWORLD registrada** (018249606, clases 9 y 41, Metro-Goldwyn-Mayer Pictures, solicitada el 4-jun-2020), válida en España. La clase 9 incluye el software. En la OEPM no hay ninguna RINGWORLD. `ringworld.com`, `.net`, `.org` y `.ai` son de terceros; `.es`, `.eu`, `.io` y `.app` no existen en DNS (3-dic, `MARCA-Y-DOMINIOS.md`) | Consultar a un agente de la propiedad industrial antes de solicitar la marca o de usarla en el contenido |
| VERA afirma un dato falso | Riesgo n.º 1 del proyecto | Solo herramientas; pruebas de `vera-prompt.test.ts` |
| Recifrado lento en red | Medido el 3-dic contra e2e (`medidas/recifrado-red/`) | Lote de la RPC real ≤ 5.000 filas por el `statement_timeout` de 8 s |
| Revisión de seguridad sin Fable 5.2 | Sin créditos (`F-288`) | PO |
| Un socio y un servidor comprometido se ponen de acuerdo para falsificar un precio en un pedido directo | Aceptado en v1, sin firmas (ADR-005 Q-4) | Fable lo valora en la fase 6 |

## 10 · Preguntas abiertas para el PO

1. **Marca:** ¿se mantiene «Ringworld» pese a la marca de la EUIPO, o se busca otra? ¿Qué dominio?
2. **Precio** del complemento de Círculos y si el piloto lo paga.
3. **Primer círculo piloto**: qué empresas y qué ERP usan (`ESTADO-V1` §6). Lo recoge el cuestionario
   (`CUESTIONARIO-PILOTO.md`).
4. **Métricas del piloto** de §8: aprobarlas o cambiarlas antes de empezar.
5. **Foro en los círculos**: el Portal lo deja abierto («foro por red, o apagado en el portal»).

## 11 · Fuentes

`openspec/Portal de socios habituales sobre BearingWorld.md` · `instrucciones_iniciales.md` ·
`openspec/v1/DECISIONES-V1.md` · `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md` · `docs/ADR-003`, `ADR-004`,
`ADR-005` · `openspec/changes/add-trade-circles/` · `openspec/changes/add-purchase-orders/` ·
`openspec/v1/MODELO-AMENAZAS-1.5.md` · `openspec/v1/MARCA-Y-DOMINIOS.md` · `openspec/v1/CUESTIONARIO-PILOTO.md`
