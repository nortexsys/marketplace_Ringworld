# Modelo de amenazas · fase 4B (API, MCP, puente)

| | |
|---|---|
| **Estado** | **PROPUESTO**, 16-dic-2026. Amplía `MODELO-AMENAZAS-1.5.md`, que dejó esto fuera de alcance |
| **Prepara** | Opus 5.5. Revisado por otro agente Opus 5.5 el 16-dic; falta Fable 5.2. Va junto con `docs/ADR-006_Puente_y_principal_tecnico.md` |
| **Ámbito** | Diseño de ADR-006. **Nada está construido**: los controles son «decidido» y sus pruebas, los invariantes I-P* de ese ADR |

Severidad, igual que en 1.5: **alta** rompe la confidencialidad del precio o permite fraude en un pedido; **media** filtra
metadatos o exige otra condición; **baja** es molestia o coste acotado.

## 1 · Actores y fronteras nuevos

| Actor | Qué puede, por hipótesis |
|---|---|
| **Puente robado** | Tiene el disco de la máquina: claves privadas, claves de tarifa y lo exportado |
| **Usuario de la máquina del puente** | Sesión en el mismo equipo, sin ser quien lo administra |
| **Agente engañado** | Una IA con credencial válida que obedece a un texto de otra empresa |
| **Credencial filtrada** | Un secreto de API en un repositorio, un registro o un correo |
| **Función `api` comprometida** | Ejecuta lo que quiera con el rol `ringworld_api` |

| Frontera | Qué cruza | Qué la protege |
|---|---|---|
| Puente → API | Cifrados, metadatos, firma | TLS y firma por petición (D-2) |
| ERP → API | Metadatos y secreto | TLS, secreto, mandato |
| API → Postgres | Llamadas a `api.*` | Rol sin tablas (D-3) |
| Adaptador → puente | **Precios en claro** en la red del cliente | TLS con certificado fijado (D-12) |
| Puente → carpeta del ERP | **Precios en claro** en disco | Permisos del sistema del cliente |
| API → webhook del cliente | Metadatos firmados | Solo HTTPS a direcciones públicas (4B.2) |
| Nosotros → puente | **Código que se ejecuta en casa del cliente** | Actualización firmada (4B.4) |

## 2 · Amenazas

| # | STRIDE | Amenaza | Sev. | Control | Prueba |
|---|---|---|---|---|---|
| B-01 | E | Una credencial o un agente **acepta** una oferta o hace un pedido directo | Alta | Sin operación, y disparadores que miran quién abrió la conexión y no eximen a ningún rol (D-4) | I-P1 |
| B-02 | E | Una función de la API corre como dueña y **se salta las guardias** (`0055:387`) | Alta | Disparador propio, núcleo compartido con actor explícito (D-3, D-4) | I-P1 y banco de la 4B.2 |
| B-03 | S, E | Ladrón de una sesión de ADMIN **da de alta su puente**, una credencial o un agente y sigue después | Alta | Contraseña reciente en toda ampliación, aviso a la empresa, caducidad, máximo dos puentes (D-2, D-5) | Escenario de la 4B.4 |
| B-04 | S | El servidor **cambia las públicas** del puente durante el alta | Alta | Huella solo de las públicas, escrita por el ADMIN, y públicas devueltas al aprobar (D-5) | I-P8 |
| B-05 | I | El servidor da **otra pública del puente a la empresa de enfrente** | Alta | **Riesgo aceptado** (A-1, PO 1-dic); ADR-006 §4 | — |
| B-06 | S | Quien intercepta o adivina el **código de alta** registra su puente | Media | Un uso, 10 minutos, y la huella no coincide | I-P8 |
| B-07 | S | **Repetir o alterar** una petición del puente | Alta | Firma de servidor, ruta con consulta, cuerpo, hora y número único (D-2) | I-P7 |
| B-08 | I | **Fuga de la base**: credenciales utilizables | Alta | Públicas y resúmenes, ningún secreto (D-2) | Aserto de columnas |
| B-09 | I | **Credencial filtrada** | Media | Sin precios, mandato mínimo, revocación inmediata, prefijo reconocible por los buscadores de secretos | I-P3 |
| B-10 | E | **Función `api` comprometida**: se hace pasar por cualquier principal | Alta | Rol sin tablas, en un programa que no tiene más secretos (D-3, D-13); no descifra y no acepta. Puede leer cifrados y metadatos y escribir por otros, contenido incluido, porque cifrar solo pide públicas: por eso lo que emite un puente va firmado y lo verifica quien acepta (N-2) | I-P2, I-P18 |
| B-11 | I | **Robo del equipo** del puente | Alta | Revocar, borrar envolturas, rotar (D-8); claves protegidas por el sistema (4B.4). **Lo ya leído se pierde** | I-P5 |
| B-12 | I | Otro usuario del equipo lee claves o ficheros exportados | Alta | Cuenta de servicio propia y permisos del directorio (4B.4) | Prueba de instalación |
| B-13 | I | Un **EDITOR restringido** lee por el agente lo de sus compañeros | Alta | El agente actúa por una persona (D-12) | I-P11 |
| B-14 | I | Un puente obtiene la **tarifa de quien no lo autorizó** | Alta | Claves por empresa y filtro del servidor (D-7) | I-P10 |
| B-15 | T, D | Un socio entrega al puente una **clave de tarifa falsa** | Media | Solo la entrega la empresa dueña (D-7) | I-P15 |
| B-16 | T | Alterar la **cantidad en claro** o intercambiar contenidos cifrados | Alta | Envoltura con contexto (D-6). Solo protege al puente, y no contra una oferta fabricada entera (§4 del ADR); las personas siguen con T-15 | I-P9 |
| B-17 | T | **Trampa en el texto** de otra empresa: el agente oferta mal | Alta | Mandato en el servidor, importe y precio mínimo en el puente, sin texto ajeno (D-9, D-11) | Ensayo de la 4B.5 |
| B-18 | I | La trampa hace que el agente **cuente a un socio el precio de otro** | Alta | Un agente no escribe nada que lea otra empresa: ni notas, ni números, ni stock (D-10, D-11) | I-P14 |
| B-19 | I | La IA saca precios por **otra herramienta** de la misma conversación | Alta | **Fuera de nuestro control**: activación expresa y aviso (D-11) | — |
| B-20 | I | **Descargar el catálogo** a base de búsquedas | Media | Por referencia, con tope y cupo por día | Prueba de cupo |
| B-21 | T | Un **reintento** crea dos ofertas o dos estados | Media | Idempotencia (D-9) | I-4 de ADR-003 |
| B-22 | E | Dos peticiones a la vez **superan un límite** | Media | Fila bloqueada (D-9) | I-P12 |
| B-23 | R | Nadie sabe **qué hizo una máquina** ni quién la autorizó | Media | Auditoría solo de añadir (D-9) | Aserto de permisos |
| B-24 | T, E | **Actualización maliciosa** del puente | Alta | Firma con clave fuera de los servidores. Se diseña en la 4B.4 | Puerta de la 4B.4 |
| B-25 | I | Un **webhook** apunta a la red interna | Media | Solo HTTPS a direcciones públicas, comprobadas al conectar. Se diseña en la 4B.2 | Puerta de la 4B.2 |
| B-26 | I | Un **diagnóstico** del puente lleva precios | Alta | Lista cerrada de campos (4B.4) | Puerta de la 4B.4 |
| B-27 | D | Una empresa registra una **pública inválida** y bloquea a quien le escribe | Media | El alta prueba la clave antes de guardarla (D-5) | Prototipo |
| B-28 | D | El puente de una empresa **satura** la API | Baja | Cupo por principal | Fase 5, E9 a E11 |
| B-29 | E | Una **máquina compradora** contraoferta, el proveedor acepta y nace un pedido que nadie de la compradora confirmó | Alta | Como cliente, solo borradores (D-4) | I-P13 |
| B-30 | I | El servidor **inventa un puente o un permiso** y los navegadores le entregan claves de tarifa | Alta | Entrega solo la dueña y un ADMIN confirma cada puente ajeno (D-7). Queda A-1: cambiar la pública de uno ya confirmado | I-P15 |
| B-31 | E | Firmar adjuntos **lleva la clave de servicio** a la API | Alta | Firmador aparte con permisos de un solo uso (D-13) | I-P16 |
| B-32 | D | Una empresa **fuerza rotaciones** y para los pedidos directos del círculo | Media | Solo si el puente tenía claves, rota quien retira, una al día, con aviso (D-8) | Banco de la 4B.4 |
| B-33 | D | Dos puentes que se ofertan a la vez **se bloquean entre ellos** | Media | Bloqueo compartido y en orden de id (D-3) | Banco de la 4B.2 |

## 3 · Riesgos que el PO acepta si aprueba ADR-006

1. B-05: el de siempre (A-1), extendido a los puentes.
2. B-11: lo que leyó un puente robado no se recupera.
3. B-19: la IA del cliente puede sacar precios por herramientas que no son nuestras.
4. Quien administra la máquina del puente ve lo que ve un ADMIN.

## 4 · Revisión

Opus 5.5, en un agente aparte, el 16-dic: 22 hallazgos, recogidos en ADR-006 §9.1. La de Fable 5.2 sigue pendiente por falta de
créditos de uso.
