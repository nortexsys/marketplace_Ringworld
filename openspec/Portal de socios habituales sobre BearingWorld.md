# Portal de socios habituales sobre BearingWorld

Nov 23, 2026 · @alvaro

## Resumen y recomendación

Recomiendo construir el portal como un **modo dentro de la misma app y la misma base**, no como fork ni como multi-tenant. La pieza que falta es una sola: una tabla de **relaciones comerciales entre empresas** (lista blanca) y una guardia que la consulte en los pocos puntos donde hoy se decide quién ve a quién.

Tres hechos del código lo hacen barato:

- **La visibilidad del inventario ya pasa por un único embudo**, `app.visible_inventory_owner_ids()` (migraciones 0064 y 0069). La búsqueda en dos fases (0076) y la política RLS de `inventory_lines` lo usan. Cambiar esa función cambia a la vez la búsqueda, el catálogo y lo que VERA encuentra.
- **El hilo ya es uno por par de empresas** (`threads`, índice único `org_low_id, org_high_id`, 0003). Es exactamente la forma de una relación bilateral.
- **VERA no lee datos**: el proxy `supabase/functions/vera` solo guarda la clave de Sonnet, y sus 8 herramientas se ejecutan en el navegador con el JWT del usuario. Lo que RLS restrinja, VERA deja de verlo sin tocar su código.

Lo leído: rama `mvp/bootstrap` de `aguillensp-sudo/RinWorld.io` (ESTADO-V1 del día 53, DECISIONES-V1, CLAUDE.md, ADR-002, migraciones 0001 a 0083, `app/src/lib`, `app/src/screens`). Solo lectura, sin cambios en el repo.

## Qué se reutiliza tal cual

Casi todo el producto sirve sin cambios; lo que toca adaptar es lo que hoy da por hecho que todas las empresas aprobadas se ven entre sí.

| Módulo | Qué hay hoy | Para el portal |
| --- | --- | --- |
| Empresas y usuarios | `organizations`, `members` con ADMIN/EDITOR y máquina de estados (0001), invitaciones con tope de 5 plazas (0037, 0050), registro y aprobación por operador (0028, 0040, 0041), suspensión (0069) | Tal cual. Falta un alta "invitado por mi socio" que no dependa del operador de plataforma |
| Cifrado E2EE | Claves X25519 por miembro, backup Argon2id (ADR-001 completo, 0048 a 0054), reparto de la CEK con Q-1 (0023, 0024) | Tal cual. Solo hay que acotar a quién se piden claves públicas (ver siguiente apartado) |
| Mensajería e hilos | Un hilo por par de empresas (0003), pestañas Mensajes, Soy cliente, Soy proveedor, etiqueta de referencia (0080 a 0083), sin leer por miembro (0082), ámbito por usuario con interruptor (0018, 0019) | Tal cual. Añadir guardia "la contraparte es socio activo" al crear hilo o elemento |
| Negociación | `create_inquiry`, `create_offer`, `counter_offer`, máquina de estados del hilo y de la oferta (0007 a 0013, 0055) | Tal cual, es el núcleo de valor para socios habituales |
| Inventario | `inventory_lines`, importación xlsx (0044 a 0046), ingesta por correo (0057, 0061), exclusiones INV-07 por empresa, país o continente (0002) | Reutilizable. La visibilidad pasa de lista negra a lista blanca |
| Búsqueda | `search_part_keys` y `search_offers` en dos fases (0076), filtradas por `visible_inventory_owner_ids()` | Sin tocar, si se cambia esa función |
| VERA | Proxy Edge Function sin acceso a datos; herramientas `buscar_en_catalogo`, `consultar_mi_inventario`, `listar_mis_hilos`, `navegar`, `preparar_consulta`, `preparar_oferta`, `preparar_hilo_foro`, `resumir_hilo_foro` | Reutilizable. Revisar la guía del prompt (`vera-prompt.test.ts` ata cada cita al código) y quizá añadir "listar mis socios" |
| Directorio | `organizations_select_approved`: cualquier miembro ve todas las empresas APPROVED | Hay que acotarlo a socios |
| Foro | Comunidad global (0029 a 0033, 0078) | Decidir: foro por red, o apagado en el portal |
| Favoritos y watchers | `favorite_distributors` (0005), `watchers` (0035) | Tal cual, filtrados por la visibilidad nueva |
| Facturación | `billing_accounts` por empresa, suspensión manual (0034, ADMIN-02) | Depende del modelo de negocio del portal |

## Qué falta para relaciones entre empresas y acceso restringido

Falta un objeto nuevo, la relación, y una guardia en seis puntos concretos. Hoy el único control entre empresas es INV-07, que es una **lista negra** sobre el inventario; nada impide abrir hilo o ver la ficha de cualquier empresa aprobada.

**1. Tabla de relaciones (nueva).** `org_relationships` con el mismo orden canónico que `threads` (`org_low_id < org_high_id`, índice único), estado (`PROPUESTA`, `ACTIVA`, `SUSPENDIDA`, `TERMINADA`), quién la propuso y fechas. Opcionalmente permisos por relación (ver stock, negociar). Nace cerrada, como exige la regla de 0071, y se consulta con una función `app.partner_org_ids()` calculada una vez por consulta, siguiendo el patrón de 0064 para no repetir el problema de rendimiento de F-253.

**2. Flujo de alta de la relación.** El ADMIN invita a un socio (por empresa ya registrada o por email) y el ADMIN de la otra acepta. Para arrancar con clientes existentes conviene una carga inicial desde la lista de clientes del ERP.

**3. Puntos donde aplicar la guardia:**

1. `app.visible_inventory_owner_ids()`: añadir "y es socio activo". Arrastra búsqueda, catálogo y VERA.
2. Política `organizations_select_approved`: propia empresa, socios y contrapartes de hilos ya existentes (si no, la lista de hilos pierde nombres).
3. `open_thread`, `create_inquiry`, `create_offer`, `create_thread_item`, `counter_offer` y la política `threads_insert_participant`: rechazar si la contraparte no es socio activo.
4. `org_public_keys` y `thread_public_keys`: no entregar claves de empresas que no son socias.
5. Foro, favoritos y watchers: filtrar por la misma lista.
6. VERA: `navegar` al Directorio y la guía del prompt; la base ya le restringe los datos.

**4. Decisiones de producto que el código no resuelve:**

- Qué pasa con un hilo cuando la relación termina: solo lectura, oculto o se mantiene.
- Si el precio de tarifa del inventario (`unit_price_ciphertext`, cifrado) debe verse por los socios. No he comprobado con qué clave se cifra hoy; si se quiere compartir, entra en el terreno de ADR-001 y se revisa con cuidado.
- Si la red es bilateral (cada empresa elige sus socios) o centrada en una empresa ancla que da de alta a sus clientes y proveedores.
- Quién aprueba el registro de una empresa invitada: el operador de plataforma, como hoy, o el socio que la invita.

**5. Trabajo de verificación.** Casos nuevos en el banco SQL (`supabase/tests`), un change de OpenSpec con su capability y filas en `trazabilidad.csv`, como pide el método del proyecto.

## Opciones de arquitectura comparadas

El modo dentro de la misma app gana porque el modelo de datos ya es bilateral y la seguridad ya vive en la base; las otras dos opciones duplican o reescriben justo lo que mejor funciona.

| Criterio | A. Fork (repo y Supabase nuevos) | B. Multi-tenant (`tenant_id` en todo) | C. Modo en la misma app (recomendada) |
| --- | --- | --- | --- |
| Qué es | Copia del repo con su propia base, CI y despliegue | Una base con cada red aislada por una columna en todas las tablas y políticas | Tabla de relaciones y un interruptor por empresa `solo socios`, apagado por defecto |
| Esfuerzo inicial | Bajo para arrancar; alto después | Alto: tocar las políticas y funciones de 83 migraciones | Medio: una tabla, una función y guardias en unos seis puntos |
| Mantenimiento | Cada arreglo dos veces; hoy ya hay paridad de dos bases que mantener (`paridad-migraciones.json`) | Una sola base, pero cada tabla nueva debe acordarse del tenant | Una sola base y un solo código |
| Aislamiento | Total | Fuerte, si no falla ninguna política | Lógico, por RLS, igual que hoy entre empresas |
| Encaje con el hilo único por par | Natural | Choca: dos empresas en dos redes tendrían dos hilos o compartirían uno | Natural |
| Riesgo para producción (JULSA) | Ninguno | Alto: migración amplia sobre datos reales | Bajo si el interruptor nace apagado, como hizo D-7 con 0019 |
| Empresas en ambos mundos | Cuentas duplicadas | Posible, con complejidad | La misma cuenta ve socios en modo cerrado y mercado en modo abierto |

Si el portal necesita marca o dominio propio, se puede desplegar un segundo frontend en Vercel sobre el mismo backend, con la configuración de marca por variable de entorno. Eso no cambia la recomendación de datos.

## Modelo de Círculos (actualizado el 23-nov)

Con lo decidido, la pieza nueva ya no es una relación entre dos empresas sino el **círculo**: un grupo de dos o más empresas que acuerdan trabajar en privado, sin titular. Son socias entre sí las empresas que comparten al menos un círculo activo, y `app.partner_org_ids()` sale de ahí. Las guardias del apartado anterior no cambian.

| Objeto | Qué guarda | Regla |
| --- | --- | --- |
| `circles` | Nombre, estado (`FORMANDOSE`, `ACTIVO`, `SUSPENDIDO`, `DISUELTO`), fecha | Pasa a `ACTIVO` cuando al menos dos empresas han aceptado y el círculo está contratado |
| `circle_members` | Círculo, empresa, estado (`PROPUESTA`, `ACTIVA`, `SALIDA`), fechas | Una empresa entra solo cuando han aprobado todos los miembros activos |
| `circle_admissions` y sus votos | Propuesta de entrada de una empresa y el voto de cada ADMIN miembro | Unanimidad. Un solo "no" la rechaza |
| Invitación a un tercero | Se reutiliza la solicitud de registro (`registration_requests`, 0028, y enlace de alta, 0040), marcada con el círculo de origen | La aprueba primero el administrador de la plataforma, como hoy, y después vota el círculo |
| Contratación | Complemento en `billing_accounts` (0034) por círculo | Sin contrato vigente, el círculo queda `SUSPENDIDO` y sus miembros vuelven a verse solo como mercado |

Cosas que encajan sin esfuerzo: el hilo único por par sirve también si dos empresas comparten varios círculos, y una empresa que solo contrata Círculos sigue siendo una organización normal del mercado.

El flujo de alta, de punta a punta:

1. Una empresa ya registrada crea el círculo y propone a una o más empresas, que pueden estar ya en World o ser terceros invitados.
2. Si es un tercero, el administrador de la plataforma aprueba su registro.
3. Todas las empresas propuestas aceptan y se contrata el complemento. El círculo queda activo.
4. Para que entre otra empresa, cualquier miembro la propone y deben aprobarla todos los miembros activos.

### Qué implican las decisiones del 23-nov

Dos de las cuatro respuestas chocan con piezas centrales de lo construido y conviene resolverlas en el diseño antes de escribir código.

| Decisión | Qué implica en el código | Esfuerzo |
| --- | --- | --- |
| Cada empresa paga su parte | Una suscripción por empresa y círculo (`circle_members` + `billing_accounts`). El miembro que no paga queda suspendido en ese círculo, no el círculo entero | Bajo |
| No distribuidores solo en círculos | Nueva columna de tipo de empresa y un permiso de mercado que concede el administrador. Sin él, la empresa no aparece en el Directorio ni en la búsqueda (`visible_inventory_owner_ids`), y no puede abrir hilos fuera de sus círculos | Medio |
| Quien sale pierde las conversaciones del círculo | **Choca con el hilo único por par** (0003): si dos empresas hablan en el mercado y en un círculo, hoy es el mismo hilo. Hay que marcar cada hilo o elemento con su círculo (o `null` para mercado) y que RLS lo oculte al salir. Afecta a `threads`, `thread_items`, el estado del hilo, sin leer y la etiqueta | Alto |
| Se ve el precio cargado en el inventario | **Choca con el cifrado E2EE del precio**: `unit_price_ciphertext` se cifra para que el servidor no lo lea (0002), y hoy ninguna pantalla lo descifra para otra empresa. Hace falta una clave por círculo envuelta para cada miembro (como la CEK del hilo, 0023) y volver a cifrar el precio al entrar o salir un miembro | Alto, y es criptografía: va con ADR propio |

Las dos piezas de esfuerzo alto son las que deberían llevar ADR antes del change de OpenSpec, siguiendo la práctica del proyecto con ADR-001 y ADR-002.

## Siguientes pasos y preguntas abiertas

Ya están tomadas las decisiones de producto; con ellas se pueden escribir los dos ADR y después el change de OpenSpec y la primera migración.

**Decisiones tomadas:**

- Decidido el 23-nov: el portal convive con el mercado abierto. Una empresa con el portal activado conserva todo BearingWorld y además tiene su zona privada con sus socios.
- Decidido el 23-nov: los Círculos son un complemento de pago de World, que se cobra por círculo según la política de pricing. Una empresa puede contratar solo Círculos y conservar acceso gratuito al mercado. No hay empresa ancla: el círculo nace por acuerdo de dos o más empresas y crece por unanimidad de sus miembros (ver "Modelo de Círculos").
- Aprobado el 23-nov: dentro del círculo habrá pedido directo. Dos socios con condiciones pactadas vigentes podrán emitir un pedido sin pasar por consulta ni oferta, lo que enmienda ADR-003 D-9. El detalle está en la propuesta `add-trade-circles`.
- Decidido el 23-nov: cada empresa paga su parte del círculo. Las empresas que no son distribuidoras solo pueden estar en círculos, salvo autorización del administrador. Quien sale de un círculo pierde las conversaciones de ese círculo. Dentro del círculo se ve el precio que cada empresa cargó en su inventario.

**Pasos propuestos (orden):**

1. Change de OpenSpec `add-trading-relationships` con la capability nueva y los escenarios.
2. Migración aditiva: `org_relationships`, `app.partner_org_ids()` y el interruptor por empresa, apagado.
3. Guardias en los seis puntos, con casos en el banco SQL.
4. Pantalla "Socios" (invitar, aceptar, terminar) y acotar el Directorio.
5. Guía de VERA y prueba del PO en producción con una empresa piloto.

Fuera de este análisis: el ADR-003 (capa de integración) no está en el repo y no lo he cruzado con esta propuesta.
