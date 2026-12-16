# ADR-003 · Capa de integración de Ringworld: API primero, puente local y agentes de IA

| | |
|---|---|
| **Estado** | **ACEPTADA** — 17-nov-2026, decisiones del §10 firmadas por el PO. Alcance reducido a Ringworld el 20-nov-2026 (§12). v2.1, 21-nov-2026: D-9 reescrita con la especificación de pedidos del PO y D-12 nueva (adjuntos). **v2.2, 21-nov-2026: P-1 cerrada (números en claro) y estados del pedido En curso, Entregado y Devuelto (§10.2)**. **v2.3, 24-nov-2026: subordinado al «Portal de socios habituales» (PO). Lo que choca con él está enmendado en el §13, que manda sobre el resto de este documento**. **v2.4, 25-nov-2026: P-2b y P-3 cerradas, estado Cancelado y Pedidos entre Hilos e Inventario (D-9, §10.2); P-2c cerrada: Cancelado lo marca una parte sola**. **v2.5, 16-dic-2026: la integración va antes del piloto y el PO fija sus límites (§14, que manda sobre §3, §9, §10 y §13.4)** |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica |
| **Ámbito** | **Ringworld.** Bearingworld no lo aplica (PO, 20-nov-2026: «de momento no lo voy a aplicar») |
| **Base de partida** | Bearingworld a 20-nov-2026: rama `mvp/bootstrap`, commit `1752bc1`, día 53 de V1, última migración `0083` |
| **Encargo del PO** | `instrucciones_iniciales.md` (20-nov-2026), en la raíz del repositorio |
| **Relación con ADR-001** | No lo modifica. El puente local y los adjuntos usan su jerarquía de claves |
| **Relación con ADR-002** | No lo modifica. El puente es un destinatario más del reparto de claves por elemento (D-4); los pedidos heredan el ámbito de la oferta de la que nacen (D-9) |

> **Precedencia (PO, 24-nov-2026).** El documento `openspec/Portal de socios habituales
> sobre BearingWorld.md` es imperativo y manda sobre este ADR. **Lee el §13 antes que
> cualquier decisión de este fichero**: dice qué queda enmendado y qué sigue abierto.
>
> **Regla de este fichero.** Las **decisiones** están aceptadas. El **§6 no está
> verificado contra las migraciones de la base**. Desde que se escribió entraron
> `0080`–`0083`, que tocan los elementos del hilo (etiqueta de referencia, hilos sin
> leer). La verificación contra la base hasta `0083` es **bloqueante antes de la
> primera migración de Ringworld**.

---

## 1 · Por qué existe este documento

El sector está saturado de herramientas y los distribuidores no instalan cosas nuevas.
La tesis del PO, que esta dirección comparte:

> **El producto que gana es el que no obliga a entrar en él.** El inventario se sube
> solo desde el ERP, las consultas se responden desde el correo o desde el agente de
> IA de la empresa, y los pedidos aceptados aparecen en el ERP sin teclearlos.

Nació al diseñar Ringworld: círculos privados de dos o más empresas con relación
diaria, para el **mercado español**, con venta directa. Se pensó también para
Bearingworld; el 20-nov-2026 el PO decidió no aplicarlo allí de momento. **Es el ADR
fundacional de Ringworld.**

Hay un conflicto que gobierna todo el documento y que se declara al principio:

> **La integración quiere que los datos fluyan; el zero-knowledge quiere que nuestro
> servidor no los vea.** Un servidor MCP alojado por nosotros que responda «¿qué precio
> me han dado?» tiene que leer el precio. Un correo enviado por nuestro servidor con
> la oferta lleva el precio en claro. Un límite de importe que comprueba nuestro
> servidor necesita ver el importe.
>
> La regla de este ADR: **todo lo que toca un campo comercial ocurre en la
> infraestructura del cliente**, en su navegador o en el puente local. Nuestro
> servidor integra solo con el plano de metadatos de ADR-002 D-2.

---

## 2 · Lo que la base ya trae, y no hay que reinventar

| Hecho | Dónde |
|---|---|
| API OpenAPI/REST **para ERP y webhooks de distribuidores**, junto a tRPC para el cliente propio | Stack v1.2, Capa 2 |
| Claves de firma de webhook gestionadas con KMS, «lo que el servidor sí posee legítimamente» | Stack v1.2, Capa 8 |
| Bus de eventos sobre pgmq, con `stock.updated`, `message.sent`, `ingestion.completed` | Stack v1.2, Capa 4 |
| Clave de contenido **envuelta una vez por destinatario** | ADR-002 §2 (`thread_item_keys`) |
| Plano de metadatos en claro: tipo, referencia, marca, estados, **cantidad** | ADR-002 D-2 y D-3 |
| Mapeo asistido de columnas y perfiles reutilizables | Plan V1, módulo 02 |
| ADR-001 completo en producción, con un primer miembro `ACTIVE` | ESTADO-V1 de la base, 20-nov-2026 |
| Etiqueta de referencia en los mensajes y hilos sin leer por miembro | Migraciones `0080`–`0083` |
| Hilos con pestañas Mensajes · Soy cliente · Soy proveedor, con tablas filtrables | Change archivado el 20-nov-2026 |

**Consecuencia:** la capa de integración no es un desvío del diseño heredado. Es
completar lo que la Capa 2 ya anunciaba, con las reglas que ADR-002 ya fijó.

---

## 3 · Decisión

### D-1 · API primero: la web es un cliente más

Toda capacidad de Ringworld existe **primero** como operación de la API pública
versionada (OpenAPI). La web, VERA, el servidor MCP y el puente local son clientes de
esa misma API. Ninguna funcionalidad nueva se construye solo en pantalla, y las
heredadas de la base se exponen como operaciones de API antes de añadirles nada.

**Toda operación de escritura exige clave de idempotencia.** Un agente o un ERP
reintenta; un reintento no puede crear dos pedidos.

---

### D-2 · Eventos y webhooks, solo con metadatos

Los eventos del bus (Capa 4) se exponen como webhooks firmados: consulta recibida,
oferta recibida, acuerdo, pedido creado, pedido entregado, pedido devuelto, ingesta
completada o fallida.

**El cuerpo del webhook contiene únicamente el plano de metadatos de ADR-002 D-2** y
el identificador del elemento. Nunca precio, transporte, divisa ni texto. Quien
quiera el contenido lo descarga cifrado y lo descifra con su clave.

---

### D-3 · Dos planos MCP

| Plano | Dónde corre | Qué expone |
|---|---|---|
| **MCP remoto** | Nuestra infraestructura | Lo que el servidor ya ve: buscar referencia, directorio, estado de mis consultas, ofertas y pedidos, buscar por número de pedido, lanzar una consulta, subir inventario, marcar un pedido como entregado o devuelto |
| **MCP local** | Puente del cliente (D-4) | Lo confidencial: leer el precio de una oferta o de un pedido, ofertar, contraofertar, aceptar, adjuntar y descargar documentos |

**La definición de herramientas es única.** VERA, el MCP remoto y el MCP local usan
el mismo catálogo; cambia dónde se ejecuta cada una. Se construye sobre la revisión
vigente del protocolo (2026-07-28: núcleo sin estado, autorización endurecida),
que encaja con un servicio multiempresa detrás de un balanceador.

---

### D-4 · El puente es un miembro técnico, no una copia de la clave de nadie

**Ringworld Bridge** se instala en la infraestructura del cliente (contenedor o
servicio de Windows). Es un **principal no humano** de la organización:

- Genera **su propio par X25519 en la máquina del cliente**. Su clave privada no sale
  de ahí.
- Es **destinatario criptográfico** en el sentido de ADR-002: las claves de contenido
  se envuelven para él igual que para un miembro, según el ámbito que le asigne el
  ADMIN.
- Su respaldo sigue ADR-001: frase de respaldo custodiada por el ADMIN de la
  organización, nunca por nosotros.
- Es **revocable**: revocar el puente detiene el envoltorio de claves futuras para él.
- **Nunca** se le carga la clave privada de una persona. Si se hiciera, el puente
  heredaría el ámbito de esa persona y rompería D-8 de ADR-002.

Además de custodiar claves, el puente es el conector con el ERP: lee carpetas, SFTP,
correo y bases de datos en solo lectura, y habla con el ERP por su API nativa o por
su servidor MCP (D-10).

---

### D-5 · El correo tiene dos niveles, y el precio solo viaja por el del cliente

| Nivel | Lo emite | Puede contener |
|---|---|---|
| **Aviso** | Nuestro servidor | Solo metadatos (referencia, marca, cantidad, estado) y un enlace |
| **Operativo** | El puente, con el correo **del propio cliente** | Precio, plazo, condiciones; y lee las respuestas |

**Un cliente sin puente recibe avisos, no ofertas por correo.** Para ver el precio
entra en la web o instala el puente. No hay atajo, porque cualquier atajo es nuestro
servidor enviando un precio en claro.

> ⚠ **Se declara el límite de la garantía.** Cuando el cliente opera por correo, el
> precio vive en su propio buzón (su servidor de correo, su proveedor). Eso queda
> fuera de nuestra plataforma y fuera de la promesa «ni siquiera nosotros podemos
> leerlo», que sigue siendo cierta. Debe decirse así en la documentación comercial,
> no descubrirse después.

---

### D-6 · Sin IA sobre contenido comercial por defecto

El puente interpreta las respuestas por correo con una **plantilla de lectura
determinista** (precio, plazo, cantidad). No usa IA.

Extraer datos de texto libre con un modelo de IA supone enviar el precio a un
proveedor de modelos. **Nunca a través de nuestro proxy de VERA**, que convertiría
el contenido cifrado en contenido visto por nosotros y por nuestro proveedor. Solo se
permite si el cliente configura en el puente **su propia credencial de modelo**, bajo
su propio contrato y su propio acuerdo de tratamiento, y aun así toda extracción por
IA exige confirmación humana antes de enviarse (principio 2).

**Aplicado a VERA y los pedidos** (encargo del PO, §4.5): VERA asiste en compras y
ventas **con el plano de metadatos**: estado, contraparte, referencia, cantidad y los
números de pedido y de envío (P-1). **Nunca con precio, transporte,
plazo ni adjuntos**, igual que hoy en consultas y ofertas (ADR-002 D-6). VERA puede
decir «tienes tres pedidos en curso con Rodamientos García»; no puede decir cuánto
suman.

---

### D-7 · Los mandatos se comprueban en dos sitios, porque el servidor no ve el importe

Cada agente (o el puente) actúa con un **mandato** que configura un humano: qué
acciones puede hacer solo, con qué contrapartes, qué cantidades y qué importes.

| Límite | Dónde se aplica | Por qué ahí |
|---|---|---|
| Tipo de acción, contrapartes, frecuencia | **Servidor** | Son metadatos |
| Cantidad máxima | **Servidor** | Es metadato desde ADR-002 D-3 |
| **Importe máximo** | **Puente o navegador** | El precio es cifrado: el servidor no puede compararlo |

Esta asimetría es una consecuencia directa del zero-knowledge y se acepta (§7). Lo
que el servidor puede comprobar, lo comprueba él, igual que el límite de intentos de
recuperación de ADR-001 vive en el servidor y no en el navegador.

---

### D-8 · Una aceptación por correo no es una respuesta cualquiera

Aceptar una oferta **crea el pedido automáticamente** (D-9): la aceptación es el
compromiso. Responder «sí» a un correo no basta, porque el correo se falsifica con
facilidad. Una aceptación por correo solo se acepta si:

- llega al buzón configurado y la procesa el puente,
- supera la verificación de remitente (SPF y DKIM),
- y contiene el **código de un solo uso** ligado a esa oferta concreta.

La alternativa siempre disponible es aceptar en la web.

---

### D-9 · Pedidos: de la aceptación a la entrega (especificación del PO, 20 y 21-nov-2026)

**Origen.** Cuando el cliente acepta la oferta del proveedor, el sistema crea
**automáticamente** la transacción. La oferta queda como **Aceptada** y se le vincula
el registro nuevo. Decide quien recibe la oferta, como ya fijaba la base.

**Un objeto, dos vistas.** Funcionalmente hay una **Compra** (lado del cliente) y una
**Venta** (lado del proveedor). Técnicamente es **un único pedido** con dos
perspectivas, no dos registros: dos copias del mismo hecho acaban divergiendo.

**Campos.**

| Campo | Lo rellena | Visible para | Plano |
|---|---|---|---|
| Referencia, marca, cantidad | El sistema, desde la oferta aceptada | Ambos | En claro (como hoy) |
| Precio, transporte, plazo | El sistema, desde la oferta aceptada | Ambos | **Cifrado** |
| **Nº de pedido** del cliente | El cliente; se notifica al proveedor | Ambos | **En claro** (P-1, PO 21-nov-2026) |
| **Envío número** (pedido de venta, albarán o factura) | El proveedor | Ambos | **En claro** (P-1, PO 21-nov-2026) |
| Adjunto del cliente (orden de compra) | El cliente | Ambos | **Cifrado** (D-12) |
| Adjunto del proveedor (albarán o factura) | El proveedor | Ambos | **Cifrado** (D-12) |
| Estado | El sistema y el proveedor | Ambos | En claro |

El código valida, antes de crear el pedido, que referencia, cantidad y precio
coinciden con la oferta aceptada. Nadie los teclea.

> ⚠ **Se declara lo que esto ensancha (P-1).** Los dos números pasan a metadato en
> claro: los ve **nuestro servidor y los ve VERA**, como ya ocurre con la referencia y
> la cantidad (ADR-002 D-3). Son identificadores, no importes, y hacen falta para
> buscar por número, avisar al proveedor y cruzar el pedido con el ERP de cada parte.
> Es una ampliación consciente de la superficie en claro, no un efecto colateral.

**Estados** (PO, 21-nov-2026; **Cancelado** añadido el 25-nov-2026, P-2b). Cuatro, y
ninguno más:

| Estado | Cuándo | Quién |
|---|---|---|
| **En curso** | Al crearse el pedido | El sistema |
| **Entregado** | Cuando el proveedor indica que ha emitido el albarán o la factura de la entrega | El proveedor, desde la app o desde su sistema (API o puente) |
| **Cancelado** | **Solo desde En curso**, antes de la entrega (rotura de stock, error, acuerdo entre las partes) | **A instancias del cliente o del proveedor** (PO, 25-nov). **Basta con que lo marque una de las dos partes**, sin conformidad de la otra (P-2c, PO 25-nov) |
| **Devuelto** | Cuando el proveedor **recibe la mercancía devuelta**. **Solo desde Entregado.** Devolución **total**: la parcial no entra en la primera versión. Lleva **número de devolución** (en claro, como los de P-1) y **adjunto cifrado** (albarán de devolución o factura rectificativa, D-12) | **El proveedor** (P-2b, PO 25-nov) |

**Para la plataforma, el flujo termina en Entregado, Cancelado o Devuelto.** No hay
más estados. Sustituye al «Enviado» de la especificación del 20-nov. Un pedido
Entregado no se cancela: se devuelve. Un pedido directo (§13.1) sigue las mismas reglas.

**Pantalla Pedidos.** Entrada nueva del menú **entre Hilos e Inventario** (PO,
25-nov-2026): Panel, Vendiendo, Comprando, Hilos, **Pedidos**, Inventario. Con las
pestañas **Soy cliente** y **Soy proveedor**. Buscador estándar arriba (empresa,
referencia o número de pedido) y tabla abajo con filtros y ordenación al estilo de las
de Hilos, y acceso al adjunto para descargarlo.

> ⚠ **Consecuencia técnica que se declara.** Precio, transporte y plazo son cifrados:
> filtrar u ordenar por ellos se hace **en el navegador**, sobre lo ya descifrado. Con
> los volúmenes de un círculo de pocas empresas es inmediato; si un círculo llegara a
> miles de pedidos activos, habría que paginar con criterio en claro. Disparador
> escrito, no se resuelve por adelantado.

**Panel.** Un bloque nuevo con la situación de compras y ventas, y las compras y ventas
del mes en el resumen. **Los recuentos por estado los da el servidor** (son
metadatos); **los importes del mes se suman en el navegador** a partir de lo
descifrado, por el mismo motivo.

**Usuarios.** Cualquier usuario puede comprar y vender, sin perfiles nuevos. Quién ve
cada pedido: P-3, cerrada el 25-nov-2026
sobre qué pedidos ve cada uno.

**Lo que Ringworld no hace.** No emite facturas ni albaranes: guarda, cifrado, el
documento que el proveedor adjunta. Mantener esa frontera evita que la plataforma
asuma obligaciones de facturación electrónica. Que esa frontera basta lo confirma el
asesor legal, no esta dirección.

---

### D-10 · Conectores de ERP por catálogo, y el canal más estable para cada uno

- Un conector se construye **una vez por modelo de ERP**, no una vez por cliente. El
  primer cliente con ese ERP lo paga como consultoría; los siguientes lo encuentran
  en el catálogo.
- Cuando quien llama al ERP es el puente (código determinista), se usa **el canal más
  estable de ese ERP**: su API nativa o su servidor MCP. MCP no es obligatorio entre
  máquinas.
- MCP es insustituible cuando hay un **agente de IA** en medio (D-3).
- La lectura del ERP es fácil casi siempre; **la escritura es el cuello de botella**
  (§5). Donde el ERP no permite escribir, el pedido entra por importación de fichero.
- El orden del catálogo lo decide el cuestionario de alta del piloto, no una
  suposición sobre el mercado.

---

### D-11 · La escalera de integración

Cada cliente entra por el escalón que su infraestructura permite y sube cuando
quiera. Ningún escalón es obligatorio.

| Escalón | Qué necesita el cliente | Qué obtiene |
|---|---|---|
| 0 · Web | Navegador | Todo el producto |
| 1 · Avisos por correo | Nada | Sabe qué pasa sin entrar; entra para ver precios |
| 2 · Puente con ficheros y correo | Un equipo siempre encendido y exportación programada del ERP | Stock automático, responde y pide por correo, pedidos como fichero en su ERP |
| 3 · Puente con API o MCP del ERP | ERP con API o servidor MCP | Stock casi en tiempo real, pedidos creados en el ERP |
| 4 · Agente de IA | Un agente con MCP (Copilot, Claude u otro) | Opera por conversación; confirma lo que supera su mandato |

---

### D-12 · Adjuntos cifrados en el navegador (nueva, 21-nov-2026)

La orden de compra, el albarán y la factura llevan precios: son **contenido
comercial**, y se tratan igual que una oferta.

- El fichero se cifra **en el navegador** (o en el puente) con su propia clave de
  contenido, envuelta para cada destinatario con el mecanismo de ADR-002.
- Al almacenamiento solo llega texto cifrado. El servidor no puede abrirlo, ni
  previsualizarlo, ni indexarlo.
- Descargar es descargar el cifrado y descifrarlo en local.
- Tamaño máximo por adjunto y formatos admitidos: se fijan en el PRD v0.1.

**Es superficie criptográfica nueva**: entra en el paquete compartido como mecanismo
(cifrar y descifrar un fichero) y en el alcance de la auditoría.

---

## 4 · Invariantes

Del mismo rango que los de ADR-001 §8 y ADR-002 §4. **Cada uno con una prueba
automática que falla si se rompe.**

| # | Invariante | Cómo se prueba |
|---|---|---|
| **I-1** | Ninguna respuesta del MCP remoto, de la API pública ni ningún webhook contiene un campo comercial | Extensión de V-3: volcado de todos los esquemas de respuesta y cuerpos de evento; ningún campo es precio, transporte, divisa ni texto |
| **I-2** | Ningún correo emitido por nuestro servidor contiene un campo comercial | Captura de todo correo saliente en staging; aserto sobre su contenido |
| **I-3** | La clave privada del puente nunca llega al servidor | Inspección de toda petición del puente, como el invariante de la frase de respaldo de ADR-001 |
| **I-4** | Una escritura repetida con la misma clave de idempotencia no crea un segundo objeto | Se reenvía la misma aceptación N veces; se afirma un solo pedido |
| **I-5** | Un agente fuera de su mandato es rechazado **por el servidor** en todo lo que el servidor puede ver | Agente con mandato restringido intenta otra acción, otra contraparte u otra cantidad; rechazo en servidor |
| **I-6** | Ningún pedido existe sin una oferta aceptada que coincida en referencia, cantidad y precio | Se intenta crear un pedido sin oferta, con oferta no aceptada y con datos que no coinciden |
| **I-7** | El puente no envía contenido descifrado a ningún modelo de IA salvo con credencial del cliente configurada expresamente | Puente sin credencial configurada; se inspecciona todo tráfico saliente durante el procesado de una oferta |
| **I-8** | Ningún adjunto se almacena ni se transmite en claro | Se descarga el objeto crudo del almacenamiento y se afirma que no es un documento legible; se inspecciona toda subida |

---

## 5 · El cuestionario de alta y la matriz de variantes

No se puede conocer por adelantado qué ERP, agentes y servidores MCP hay en el
mercado, y no hace falta. El alta técnica pregunta:

1. ¿Qué ERP usa, y quién lo gestiona (la propia empresa o un *partner*)?
2. ¿Tiene API? ¿Tiene servidor MCP? ¿Permite **escritura**?
3. ¿Puede instalar el puente en un equipo siempre encendido o en su propia nube?
4. ¿Tiene un agente de IA con MCP?

Con eso se le asigna su escalón (D-11). El estado del mercado al redactar este ADR,
que confirma por qué la escritura es el cuello de botella:

| ERP | Servidor MCP | Escritura |
|---|---|---|
| Business Central | Oficial | Solo lectura por defecto; la escritura la habilita el administrador |
| Odoo | Varios, de comunidad y terceros | Según el servidor |
| Sage Intacct | Oficial | Solo lectura, por diseño del fabricante |
| Sage 200 | Solo de terceros | La versión gratuita es de solo lectura |
| Sage 100 / X3 | No existe | Vía sus servicios web |
| ERP de gama media sin API | No | Importación de ficheros |

En el mercado español abundan los ERP de gama media gestionados por un *partner*: el
cuestionario del piloto dirá cuáles, y eso ordena el catálogo.

**Cuatro casos que la matriz debe contemplar expresamente:**

- **Sin ERP** (stock en Excel). Escalones 0 a 2. Probablemente el más numeroso al
  principio.
- **No puede instalar nada.** Escalones 0 y 1. Sin integración con su ERP hasta que
  alguien autorice el puente.
- **ERP gestionado por un *partner*.** Es un obstáculo y es un canal: un *partner*
  convencido abre todos sus clientes.
- **Ya trabaja con EDI** (openTRANS, EDIFACT). Se cubre cuando el primero lo pida.

---

## 6 · Impacto en el esquema (conceptual, sin verificar contra la base)

> **Verificado contra las migraciones hasta `0083` el 1-dic-2026** (tarea 1.4,
> `openspec/v1/VERIFICACION-ADR003-1.4.md`). Corrige §2: **no existen** el bus sobre pgmq, los eventos ni los
> webhooks. El principal técnico choca con `members`, y el cobro por círculo, con `billing_accounts`. Falta
> comprobarlo contra el catálogo.

> ⚠ **Bloqueante antes de la primera migración de Ringworld.** Se verifica contra la
> base hasta `0083`, con especial atención a `0080`–`0083` (etiqueta de referencia y
> hilos sin leer), que tocan los mismos elementos del hilo que este ADR.

| Objeto | Cambio |
|---|---|
| Principales | Nuevo tipo de miembro **técnico** (puente o agente), con su clave pública y su ámbito (D-4) |
| Mandatos | Tabla de mandatos por principal: acciones, contrapartes, cantidad máxima, y una marca de que el límite de importe se aplica fuera del servidor (D-7) |
| Credenciales de API | Credenciales por principal, con alcance y revocación |
| Idempotencia | Registro de claves de idempotencia por principal y operación (D-1) |
| Webhooks | Suscripciones por organización y cola de salida sobre pgmq (D-2) |
| **Pedidos** | Un objeto por oferta aceptada, con contenido cifrado (precio, transporte, plazo) y metadatos en claro (referencia, marca, cantidad, estado y los dos números, P-1). Estados En curso, Entregado, Cancelado y Devuelto (D-9) |
| **Adjuntos** | Objeto cifrado en almacenamiento, con su clave envuelta por destinatario, vinculado al pedido y a quién lo subió (D-12) |
| Registro de auditoría | Toda acción de un principal técnico, con el mandato que la autorizó |
| Hilos sin leer (`0082`) | Decidir si un principal técnico «lee»: un puente que procesa un elemento no debería marcarlo como leído para las personas. Y si un pedido nuevo o un cambio a Entregado, Cancelado o Devuelto cuenta como «sin leer» |

**No cambia:** la jerarquía de claves, las primitivas de ADR-001, el hilo por pareja
de organizaciones ni ningún invariante de ADR-001 o ADR-002.

---

## 7 · Consecuencias aceptadas

1. **El cliente sin puente no ve precios fuera de la web.** Es el precio de no enviar
   nunca un precio en claro desde nuestro servidor (D-5).
2. **El límite de importe de un mandato no lo garantiza nuestro servidor.** Lo
   garantiza el puente o el navegador del cliente (D-7). El servidor garantiza todo
   lo demás.
3. **Soporte en infraestructura ajena.** El puente vive en equipos que no
   controlamos. Debe ser un único binario que se actualice solo y funcione con la
   configuración por defecto, o el coste de soporte crecerá con cada cliente.
4. **La superficie de auditoría criptográfica crece.** El puente y los adjuntos
   custodian o mueven contenido cifrado; la auditoría de Ringworld tiene que cubrirlos.
5. **El correo operativo expone el precio en el buzón del cliente**, fuera de
   nuestra garantía, y se declara (D-5).
6. **Duplicación temporal del núcleo criptográfico** hasta que Bearingworld adopte el
   paquete compartido (§12).
7. **Filtros, orden e importes sobre campos cifrados se calculan en el navegador**
   (D-9), con el disparador escrito para cuando dejen de caber.

---

## 8 · Lo que NO se hace, y por qué

| Descartado | Motivo |
|---|---|
| Un único servidor MCP alojado por nosotros para todo | Tendría que leer precios. Rompe el diferenciador |
| Enviar ofertas por correo desde nuestro servidor | Mismo motivo. I-2 lo prohíbe |
| Cargar en el puente la clave de una persona | Hereda su ámbito y rompe ADR-002 D-8. El puente tiene su propia identidad |
| Extraer ofertas con IA a través del proxy de VERA | Convertiría contenido cifrado en contenido visto por nosotros y por nuestro proveedor |
| Dos registros separados de Compra y de Venta | Dos copias del mismo hecho divergen. Un objeto, dos vistas (D-9) |
| Emitir facturas o albaranes desde la plataforma | Se guardan los que adjunta el proveedor (D-9) |
| Construir conectores para todos los ERP por adelantado | Complejidad sin disparador. El catálogo crece con la demanda real |
| Negociación agente contra agente | El producto media la negociación; no hace falta un protocolo entre agentes |
| Formatos EDI en la primera versión | Sin disparador. Entran cuando el primer cliente los pida |

---

## 9 · Impacto en el plan de Ringworld

Ringworld todavía no tiene plan. El orden acordado:

| Primero (fundación de Ringworld) | Después (tras el primer círculo piloto) |
|---|---|
| Infraestructura propia, separada de la de Bearingworld | Puente local (D-4, D-5, D-6, D-8) |
| D-1: las operaciones como contrato de API, con idempotencia | MCP remoto y local (D-3) |
| D-2: el contrato de eventos (el bus ya existe) | Mandatos completos (D-7) |
| ~~Tipo de principal técnico en el esquema (D-4)~~ → pasa a «Después» (PO, 1-dic, P-1 de la tarea 1.4) | Registro del pedido en el ERP de cada parte |
| **Pedidos y su pantalla, Panel y VERA (D-9) y adjuntos (D-12)** | Catálogo de conectores para los ERP del piloto (D-10) |
| El paquete criptográfico compartido (§12) | |

**Coste.** La versión del 17-nov estimaba la fundación en una semana. **Esa cifra se
retira:** se calculó como diseño desde cero, y la base de Ringworld ya tiene treinta
pantallas, 83 migraciones y 210 escenarios. Ahora es adaptar lo construido, más los
pedidos y los adjuntos del encargo del PO. La reestima el agente de Ringworld tras
verificar el §6.

El bloque posterior se mantiene como orden de magnitud, sin medir:

| Bloque | Estimación |
|---|---|
| API pública documentada y webhooks | 2 – 3 semanas |
| MCP remoto | 1 – 2 semanas |
| Puente: claves, carpetas, correo, actualización automática | 4 – 6 semanas |
| Mandatos y aceptación fuerte | 1 – 2 semanas |
| Cada conector de ERP del catálogo | ≈ 1 semana |
| **Total del bloque** | **≈ 9 – 14 semanas** |

**Backend propio.** La API pública con webhooks, puente y MCP es el tipo de componente
que justifica un backend con ciclo de vida propio. En Ringworld se activa con el
bloque posterior, no en la fundación.

**Auditoría criptográfica.** Ringworld necesita la suya, sobre el paquete compartido,
los adjuntos y la custodia de claves del puente. Para el puente, por analogía con el
bloque de implementación del §8.2 del plan de Bearingworld, del orden de 4 a 7
jornadas. Estimación sin cotizar.

**Modelos.** El código del puente que toca claves, mandatos o aceptación, el cifrado de
adjuntos y todo el paquete compartido los escribe el modelo de orquestación bajo
revisión humana. El generador barato no los toca.

---

## 10 · Decisiones del PO

### 10.1 · Cerradas el 17-nov-2026, aplicables a Ringworld desde el 20-nov

| # | Decisión | Resolución |
|---|---|---|
| **1** | Orden de construcción | ~~**Fundación primero, el resto tras el primer círculo piloto** (§9)~~ **Revocada el 16-dic-2026: la integración se construye antes del piloto (§14.1)** |
| **2** | ¿Ringworld gestiona pedidos (D-9)? | **Sí**, con la especificación del 20-nov-2026 |
| **3** | ¿Se permite IA sobre contenido comercial en el puente (D-6)? | **No por defecto.** Solo con credencial de modelo del propio cliente y confirmación humana |
| **4** | Backend propio | **Se activa con el bloque posterior**, no en la fundación |
| **5** | Auditoría que cubra el puente | **Sí**, presupuestada |

### 10.2 · Planteadas el 21-nov-2026

| # | Cuestión | Estado |
|---|---|---|
| **P-1** | ¿El **Nº de pedido** del cliente y el **Envío número** del proveedor van en claro o cifrados? | **CERRADA, 21-nov-2026, PO: en claro.** Se declara en D-9 lo que ensancha |
| **P-2** | ¿Qué estados tiene el pedido? | **CERRADA, 21-nov-2026, PO: En curso, Entregado y, si hay devolución, Devuelto.** No hay estado Anulado: la recomendación de añadirlo no se adopta. **Enmendada el 25-nov-2026 por P-2b: se añade Cancelado** |
| **P-2b** | Detalle de **Devuelto**: quién lo marca; si cabe la devolución parcial; y qué pasa con un pedido que **nunca llega a entregarse** (rotura de stock, anulación de mutuo acuerdo), que sin estado propio se queda En curso | **CERRADA, 25-nov-2026, PO.** Devuelto lo marca el proveedor al recibir la mercancía, solo desde Entregado, con número de devolución y adjunto cifrado; solo devolución total en la primera versión. **El pedido que no llega a entregarse pasa a Cancelado**, a instancias del cliente o del proveedor, solo desde En curso (D-9) |
| **P-2c** | ¿**Cancelado** lo marca una sola parte, o una lo pide y la otra tiene que dar su conformidad? | **CERRADA, 25-nov-2026, PO: basta una parte.** No se adopta la recomendación de pedir conformidad. Consecuencia aceptada: el cliente puede cancelar un pedido que el proveedor ya ha enviado y aún no ha marcado como Entregado |
| **P-3** | «Cualquier usuario puede comprar y vender». ¿Cada usuario ve **todos** los pedidos de su empresa o solo los suyos? | **CERRADA, 25-nov-2026, PO.** El pedido **hereda el ámbito de la oferta de la que nace** (ADR-002): por defecto lo ve toda la empresa; si la organización activó el ámbito por usuario, cada editor ve los suyos y el administrador, los metadatos. Pedido directo (§13.1) con el ámbito encendido: en el lado del cliente, quien lo hace y el administrador; en el lado del proveedor, lo que diga ADR-002 Q-1 para lo que entra en una organización. ⚠ **El interruptor existe en la base** (`organizations.visibility_scope_enabled`, `0019`, apagado por defecto, lo enciende el administrador y es irreversible hacia atrás, ADR-002 D-7 y D-9), **pero ninguna pantalla lo ofrece**: hoy ninguna empresa puede activarlo sin SQL |

---

## 11 · Propagación pendiente (en Ringworld)

| # | Qué | Dónde | Estado |
|---|---|---|---|
| 1 | Este ADR al repositorio de Ringworld | `docs/ADR-003_Capa_de_integracion.md` | **Hecho el 21-nov-2026**, en el commit de arranque |
| 2 | **Verificar el §6 contra la base hasta `0083`** | Esquema real | Bloqueante antes de la primera migración de Ringworld |
| 3 | ADR del paquete criptográfico compartido | Repositorio de Ringworld | Primer ADR propio (§12) |
| 4 | PRD de Ringworld v0.1 | Repositorio de Ringworld | Diferencia sobre el PRD de Bearingworld v1.1, con pedidos (D-9), adjuntos (D-12) e integración |
| 5 | Plan de Ringworld | Repositorio de Ringworld | Con la fundación reestimada (§9) |
| 6 | Escenarios nuevos | Capabilities OpenSpec de Ringworld | Los invariantes I-1 a I-8 van al nivel 2 de verificación, con los criptográficos, no con los funcionales |

---

## 12 · Enmiendas del 20-nov-2026

**Decididas por el PO el 20-nov-2026.**

### 12.1 · Ringworld es un proyecto independiente

- Repositorio (`nortexsys/marketplace_Ringworld`), plan, backlog, decisiones y
  calendario propios.
- **Nace de la base** de Bearingworld a 20-nov-2026 (commit `1752bc1`, migración
  `0083`), que se considera válida por completo, con su historia de 942 commits.
- **La metodología de pruebas y desarrollo es la misma** que en Bearingworld (encargo
  del PO, §3.4).

### 12.2 · Bearingworld no aplica este ADR

El PO, el 20-nov-2026: *«de momento no lo voy a aplicar»*. El ADR queda fuera del
repositorio de Bearingworld, y sus decisiones (pedidos, API primero, puente, MCP) son
solo de Ringworld. Si algún día Bearingworld las adopta, lo decidirá con su propio ADR.

### 12.3 · Núcleo criptográfico compartido

- La implementación de ADR-001 y ADR-002 se extrae como un **paquete versionado**.
- **Regla de diseño:** el paquete contiene el **mecanismo** (derivación, cifrado de
  elementos y de ficheros, envoltorio por destinatario, respaldo y recuperación, y sus
  vectores e invariantes de prueba). Cada producto conserva su **política** (quién es
  destinatario: miembros, círculos, puentes).
- **Motivo de no copiar sin más:** dos implementaciones del cifrado que divergen
  exigen dos auditorías y duplican cada corrección de seguridad.

**Cómo se hace sin depender del calendario de Bearingworld.** Ringworld extrae el
paquete **de su propia copia de la base**, que en el commit `1752bc1` es idéntica a la
de Bearingworld. La extracción es **mecánica**: el paquete tiene que pasar los mismos
vectores e invariantes que el código del que sale. Bearingworld lo adopta cuando su
PO lo decida.

> ⚠ **Riesgo que se declara.** Hasta que Bearingworld adopte el paquete, existen dos
> copias del núcleo criptográfico. **Regla mientras dure:** toda corrección de
> seguridad en el cifrado de cualquiera de los dos productos se comunica al PO, que
> decide si se lleva al otro. Una corrección que se queda en un solo lado es una
> vulnerabilidad conocida en el otro.

### 12.4 · La infraestructura de Bearingworld queda desconectada (21-nov-2026)

El commit de arranque sustituye los identificadores de Bearingworld (proyectos de
Supabase, proyecto de Vercel, URL de producción) por marcadores en todo lo que se
ejecuta, y bloquea en la CI la paridad de migraciones, el e2e y los despliegues con la
variable de repositorio `RINGWORLD_INFRA`, que debe valer `lista` para activarlos.
`CLAUDE.md` lleva un aviso de cabecera para que ningún agente use la infraestructura de
Bearingworld desde aquí.

**Para no confundir:** la infraestructura de Bearingworld ya se llama «RinWorld»
(repositorio `RinWorld.io`, proyecto de Vercel `rin-world-io`, proyecto de Supabase
`MVP_RinWorld.io`). La de Ringworld debe llevar nombres que no se presten a confusión,
por ejemplo `ringworld-prod` y `ringworld-e2e`, nunca «rin-world».

**Pendiente legal.** Si la spin-off se constituye como sociedad distinta, el uso del
paquete y de la base exige una cesión o licencia escrita entre sociedades.

---

## 13 · Enmienda del 24-nov-2026: el «Portal de socios» manda

**Decidida por el PO el 24-nov-2026:** *«El documento Portal de socios habituales es
imperativo y manda sobre el resto».* El documento
(`openspec/Portal de socios habituales sobre BearingWorld.md`, 23-nov-2026) se
escribió sobre el repositorio de Bearingworld y **declara que no cruzó este ADR**.
Este apartado hace ese cruce. Donde choquen, gana el Portal; lo que no toca, sigue en
vigor. Decisiones del 23-nov que recoge: `DECISIONES-V1.md`, fila del 24-nov.

### 13.1 · Lo que queda enmendado

| Punto de este ADR | Qué decía | Qué manda ahora (Portal) |
|---|---|---|
| D-9, **Origen** | El pedido nace solo al aceptar una oferta | Además, **pedido directo** dentro de un círculo: un socio pide una línea **al precio que el proveedor cargó en su inventario** (las «condiciones pactadas», PO 24-nov, opción a), sin consulta ni oferta. El pedido guarda su propia copia cifrada del precio en el momento de pedir: si el inventario cambia después, el pedido no. El resto de D-9 (un objeto con dos vistas, campos, estados, números en claro, pantalla, Panel) no cambia |
| **I-6** | Ningún pedido existe sin una oferta aceptada que coincida | Ningún pedido existe sin **una oferta aceptada que coincida, o unas condiciones pactadas vigentes en un círculo activo** entre las dos empresas. La prueba cubre los dos orígenes |
| §6, **«No cambia: el hilo por pareja de organizaciones»** | El hilo único por par (`0003`) se mantiene | Quien sale de un círculo pierde las conversaciones de ese círculo: cada hilo o elemento se marca con su círculo (o sin círculo, mercado) y RLS lo oculta al salir. Afecta a `threads`, `thread_items`, el estado del hilo, sin leer y la etiqueta |
| §6, **objetos nuevos** | Principales técnicos, mandatos, credenciales, idempotencia, webhooks, pedidos, adjuntos, auditoría | Se añaden `circles`, `circle_members`, `circle_admissions` con sus votos (unanimidad), la invitación de terceros sobre `registration_requests` (`0028`, `0040`) con el círculo de origen, la suscripción por empresa y círculo (`billing_accounts`, `0034`), el tipo de empresa con permiso de mercado, y `app.partner_org_ids()` como embudo de visibilidad junto a `app.visible_inventory_owner_ids()` |
| §1, **precio del inventario** | No lo trataba; en la base, ninguna pantalla descifra el precio del inventario para otra empresa (`unit_price_ciphertext`, `0002`) | Dentro del círculo se ve el precio que cada empresa cargó. Requiere una **clave por círculo** envuelta para cada miembro, que se rota y se recifra al salir uno; al entrar no se rota (ADR-005 D-6 y D-7; corregido el 9-dic-2026). Es política del paquete compartido (§12.3 ya nombra «círculos» como destinatarios) y **lleva ADR propio** antes de cualquier migración. El servidor sigue sin ver el precio: el zero-knowledge no se enmienda. **Una línea, dos audiencias** (PO, 24-nov): la misma línea de inventario se ve con precio para los socios de los círculos del proveedor y sin precio para el resto de la comunidad. Es una sola línea, no dos copias; quien no tiene la clave del círculo simplemente no puede descifrar el precio. La importación y la pantalla de Inventario pasan a aceptar precio, que se cifra en el navegador para cada círculo |
| §1, **qué es Ringworld** | «Círculos privados de dos o más empresas», sin decir qué pasa con el mercado abierto | El círculo **convive con el mercado abierto**: la empresa con Círculos conserva el mercado entero. Los no distribuidores, solo en círculos salvo autorización del administrador |
| §5 y §9, **alta y cobro** | Alta por cuestionario técnico; no fijaba cómo nace un círculo ni cómo se cobra | Círculo sin empresa ancla, nace del acuerdo de dos o más y crece por unanimidad; complemento de pago por círculo; cada empresa paga su parte y la que no paga queda suspendida en ese círculo |

### 13.2 · Lo que sigue abierto

- ~~**Dónde se construye.**~~ **CERRADA, 24-nov-2026, PO: en Ringworld**, proyecto
  independiente que hereda todo de la base; Bearingworld deja de ser asunto de este
  proyecto. La opción C del Portal (Círculos como modo dentro de la misma app y la
  misma base que el mercado) se aplica **dentro de Ringworld**: una sola app y una sola
  base con el mercado heredado y los Círculos.
- **`add-trade-circles`**, la propuesta que según el Portal detalla el pedido directo,
  **no existe** (ni aquí ni en ninguna sesión). Se escribe de nuevo como change de
  OpenSpec de Ringworld. Las «condiciones pactadas» quedan definidas (PO, 24-nov): el
  precio del inventario.
- ~~**Casos de «una línea, dos audiencias»**~~ **CERRADOS, 24-nov-2026, PO** (§13.3).
  Quedan para el design del change dos detalles de forma, no de fondo: cómo se
  teclean varios precios (una columna por círculo en la importación, o precio base
  más excepciones por círculo) y si «solo socios» puede apuntar a círculos concretos
  o vale para todos los del proveedor.
- **Pedido directo y zero-knowledge.** Si las condiciones pactadas llevan precio, son
  contenido comercial cifrado, y la comprobación de I-6 que hace el servidor solo
  puede cubrir los metadatos (D-7, mismo límite que los mandatos).
- **Qué pasa con un hilo cuando la relación termina** en el mercado, y quién aprueba a
  la empresa invitada: el Portal fija la aprobación del operador más el voto del
  círculo; el resto de su apartado «Decisiones de producto que el código no resuelve»
  queda contestado por las decisiones del 23-nov.

### 13.3 · Una línea, dos audiencias (PO, 24-nov-2026)

| Caso | Decisión |
|---|---|
| Empresa en varios círculos | **Un precio por círculo desde la primera versión.** Cada línea guarda un cifrado por círculo, con la clave de ese círculo; cada socio solo descifra el de los círculos que comparte con el proveedor |
| Stock solo para socios | **Sí.** Interruptor por línea: la línea no sale en el mercado (ni en la búsqueda, ni en VERA para quien no es socio) y sí en los círculos del proveedor. Se aplica en `app.visible_inventory_owner_ids()` / RLS de `inventory_lines`, no solo en pantalla |
| Línea sin precio en un círculo | Se ve sin precio y **no admite pedido directo**: se negocia por consulta y oferta |
| Sale un socio | Se cambia la clave del círculo y **cada empresa recifra solo sus propios precios** desde el navegador de alguien de esa empresa (hoy, al abrir «Precios para socios», INV-08) (ADR-005 D-6 y Q-5, aceptada el 30-nov-2026). Mientras tanto, esos precios se ven como «pendientes» y no admiten pedido directo. *Corregido el 9-dic-2026: decía que los recifraba «el siguiente socio que entre»; manda ADR-005* |

### 13.4 · Lo que no cambia

D-1 a D-8 salvo lo dicho, D-10 a D-12, los invariantes I-1 a I-5, I-7 e I-8, la
jerarquía de claves de ADR-001, ADR-002 y el orden de §9 (fundación primero), con el
modelo de Círculos dentro de la fundación.

---

## 14 · Enmienda del 16-dic-2026: la integración va antes del piloto

> **`docs/ADR-006_Puente_y_principal_tecnico.md` (PROPUESTO, 16-dic) desarrolla esta enmienda** y, si el PO lo aprueba, modifica D-3
> y D-4: el puente no es un miembro y no lleva respaldo de claves.

**Decidida por el PO el 16-dic-2026** (`DECISIONES-V1.md`). Donde choque con los §3, §9, §10 o §13.4, manda esta. El
Portal sigue mandando sobre todo.

### 14.1 · Orden

La columna «Después (tras el primer círculo piloto)» del §9 se construye **ahora**, antes de la carga final, la revisión
de seguridad y el piloto: `PLAN-LANZAMIENTO-RINGWORLD.md`, fase 4B. **Los conectores de ERP (D-10) quedan fuera de este
horizonte.** El puente se entiende con cualquier ERP por ficheros. Las estimaciones del §9 no valen; se reestima al
cerrar 4B.1.

### 14.2 · Lo que decide el PO

| Punto | Qué decía | Qué manda ahora |
|---|---|---|
| D-7, D-8 | Un agente actúa solo dentro de su mandato, aceptación incluida | **En la primera versión ninguna máquina cierra un pedido.** Prepara y oferta dentro de límites; la aceptación la confirma una persona |
| D-6, I-7 | Sin IA sobre contenido comercial por defecto | **El precio puede pasar por la IA del cliente** por el MCP local si cada empresa lo activa y los socios del círculo lo saben |
| D-4 | No decía si el puente recibe la clave del círculo | **Decide el proveedor, círculo a círculo, apagado por defecto y preguntado al cargar la tarifa.** El puente recibe las claves por empresa (ADR-005 D-4, subclave) de la suya y de quien lo autorice, nunca la del círculo. El servidor tampoco le sirve las filas no autorizadas |
| D-1, D-3 | No ponía tope a la búsqueda | **La API no deja descargar el catálogo entero**: por referencia y con tope |

### 14.3 · Lo que este ADR daba por posible y no lo es

Comprobado contra el código y la base de producción el 16-dic-2026. Lo resuelve el ADR de 4B.1.

- **D-3, «lanzar una consulta» desde el MCP remoto.** `create_inquiry` (`0086`) exige contenido cifrado y claves envueltas.
- **D-3, marcar «devuelto» desde el MCP remoto.** `set_order_status` exige un adjunto de devolución, que va cifrado.
- **D-4, el puente como miembro.** Las cuatro tablas de claves apuntan a `members`, que es una persona (§6).
- **D-7, límites.** Aceptar una oferta es un `update` de `estado_oferta` que cualquier sesión `authenticated` puede hacer
  sin haber leído el precio. Una credencial de API no puede ser una sesión normal.
- **D-2.** La outbox (`order_events`) solo cubre pedidos: faltan los eventos de consulta y de oferta.

### 14.4 · Estado de la fundación (§9, primera columna)

| Pieza | Estado el 16-dic |
|---|---|
| D-1, contrato de API con idempotencia | **A medias.** El pedido directo lleva `client_request_id` y una oferta solo crea un pedido. Sin contrato ni idempotencia general |
| D-2, contrato de eventos | **Solo pedidos** (`0099`): 18 eventos en producción, ninguno entregado |
| Pedidos, Panel, VERA y adjuntos (D-9, D-12) | Hecho |
| Paquete criptográfico compartido (§12.3) | **No hecho.** El cifrado vive en `app/src/lib` |

---

## Fuentes del estado del mercado (§3 D-3 y §5)

- MCP, revisión 2026-07-28: <https://blog.modelcontextprotocol.io/posts/2026-07-28/>
- MCP para Business Central: <https://learn.microsoft.com/en-us/dynamics365/release-plan/2025wave2/smb/dynamics365-business-central/connect-ai-agents-business-central-through-mcp-server>
- Sage Intacct MCP Server: <https://www.bakertilly.com/insights/sage-intacct-mcp-server-finance-leaders>
- Sage 200 (CData): <https://mcpservers.org/servers/CDataSoftware/sage-200-mcp-server-by-cdata>
- Sage 100 / X3: <https://innfactory.ai/en/services/companygpt/integrations/sage/>
- Panorama de servidores MCP de ERP: <https://dev.to/grove_chatforest/erp-business-management-mcp-servers-odoo-dynamics-365-netsuite-sap-and-more-5f41>

*ADR-003 · v2.5 (16-dic-2026, §14) ACEPTADA, 17-nov-2026 · alcance reducido a Ringworld el 20-nov-2026 ·
D-9 con la especificación de pedidos del PO y D-12 nueva el 21-nov-2026 · P-1 y P-2
cerradas por el PO el 21-nov-2026 · v2.3 el 24-nov-2026 (§13) · v2.4 el 25-nov-2026: P-2b, P-2c y P-3
cerradas, Cancelado (D-9) · base:
Bearingworld `1752bc1` / `0083` · §6 no verificado contra la base, bloqueante antes de
la primera migración · Dirección Técnica, Nortex Systems*
