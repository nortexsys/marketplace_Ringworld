# Prompt para la siguiente sesión · Ringworld · escrito el 25-nov-2026

> Copia todo lo que hay debajo de la línea en la primera petición del agente nuevo.
> Último commit cuando se escribió: `3a68da5` en `mvp/bootstrap`, más el commit que añade este fichero.

---

Trabajas en **Ringworld** (`C:\Users\admin\proyectos\06_01_MarketPlace_RingWorld`, rama `mvp/bootstrap`,
remoto `nortexsys/marketplace_Ringworld`). Es un proyecto independiente, nacido de Bearingworld.io en
`1752bc1`. Hereda todo el código, pero **no tiene nada que ver con Bearingworld a partir de ahí.**

## Antes de nada, lee esto y en este orden

1. `CLAUDE.md`: **el aviso de cabecera entero**. Las §1, §3, §4, §9 y §11 son las que mandan en esta tarea.
2. `openspec/v1/ESTADO-V1.md`: primero su §6 y después su §3. Es el relevo del 25-nov.
3. `openspec/Portal de socios habituales sobre BearingWorld.md`. **Es el documento rector y manda sobre
   todo lo demás**, ADR-003 incluido. Lo dijo el PO el 24-nov.
4. `docs/ADR-003_Capa_de_integracion.md` v2.4:
   - **§13 entero**: qué enmienda el Portal y la tabla «una línea, dos audiencias»;
   - D-9: pedidos;
   - D-12: adjuntos;
   - §10.2: P-1 a P-3, todas cerradas.
5. Las filas de `openspec/v1/DECISIONES-V1.md` del 24 y el 25-nov (las primeras de la tabla).
6. `openspec/v1/diario/rw-dia-02.md` y `rw-dia-03.md`, si necesitas el porqué de algo.

## Lo que ya está cerrado (no lo vuelvas a preguntar)

- **Arquitectura general.** Los Círculos se construyen en Ringworld, como modo dentro de su única app y su
  única base, junto al mercado heredado.
- **Una línea, dos audiencias** (ADR-003 §13.3):
  - precio cifrado **por círculo** desde la primera versión;
  - stock «solo socios», un interruptor por línea aplicado en RLS (`app.visible_inventory_owner_ids()`),
    no solo en la pantalla;
  - una línea sin precio no admite pedido directo;
  - cuando sale un socio, se rota la clave del círculo y el navegador del siguiente socio que entra
    recifra los precios; mientras tanto se ven como «pendientes».
- **Pedidos** (ADR-003 D-9 y §13.1):
  - De dónde nacen: de una oferta aceptada, o como pedido directo dentro de un círculo al precio del
    inventario.
  - Cuatro estados:
    - En curso.
    - Entregado.
    - **Cancelado**: solo desde En curso, y lo marca una sola de las dos partes, sin conformidad de la otra.
    - **Devuelto**: solo desde Entregado. Lo marca el proveedor. Solo devolución total, con número de
      devolución y adjunto cifrado.
  - Visibilidad: la de la oferta de la que nace (ADR-002).
  - Menú: Panel, Vendiendo, Comprando, Hilos, **Pedidos**, Inventario.

## Lo que tienes que hacer, en este orden

### Paso 1 · ADR-004: hilos y elementos marcados por círculo

- Rompe «un hilo por par de empresas» (`0003`).
- Cuando sale un socio, pierde las conversaciones de ese círculo (decisión del 23-nov).
- Tiene que encajar con lo construido en `0080`–`0083`: etiqueta de referencia, sin leer y pestañas de Hilos.
- Antes de escribirlo, lee entero **`docs/ADR-002` §10 (Q-1)**, como pide `CLAUDE.md` §9.
- Mide lo que puedas sobre las migraciones (ESTADO §6 dice que está sin medir).

### Paso 2 · ADR-005: clave por círculo

- Un precio cifrado por línea y por círculo. Cómo se reparte la clave del círculo entre sus miembros, cómo se
  rota y cómo se recifra cuando sale un socio.
- Antes de escribirlo, lee:
  - `docs/ADR-001` y `openspec/architecture/ADR-001_E2EE_Key_Backup_1.md`;
  - ADR-002 §10;
  - `0002`: el límite de 500.000 líneas por empresa, para estimar el coste del recifrado.
- Puede ir dentro del ADR del paquete criptográfico compartido (ADR-003 §11.3 y §12). Decide y justifícalo.
- **El zero-knowledge no se negocia.** El servidor nunca ve un precio; todo el cifrado ocurre en el navegador
  o en el puente del cliente.

**Cada ADR lo decide el PO** (Álvaro). Escríbelo como PROPUESTO, preséntaselo con las preguntas abiertas y
**no pases al siguiente paso sin su visto bueno**. Llévale también estas cuatro preguntas:

- **Precios de varios círculos:** cómo se teclean en la importación y en la pantalla de Inventario. Las dos
  opciones son una columna por círculo, o un precio base más excepciones por círculo.
- **«Solo socios»:** ¿vale para todos los círculos del proveedor, o puede limitarse a círculos concretos?
- **Pedido directo con el ámbito por usuario encendido:** a quién se envuelve la clave en el lado del
  proveedor. ADR-002 Q-1 lo resolvió para la consulta entrante; comprueba si sirve aquí.
- **El interruptor del ámbito por usuario** (`organizations.visibility_scope_enabled`, `0019`) no tiene
  pantalla. Pregunta si entra en Ringworld v1.

### Paso 3 · Verificar ADR-003 §6 y §13.1 contra la base hasta `0083`

- **Solo contra los ficheros `supabase/migrations/*.sql`. Ringworld todavía no tiene base**, así que no se
  consulta ninguna base.
- Anota en ADR-003 §11 cada choque que encuentres, y reestima la fundación.

### Paso 4 · Changes de OpenSpec, en el orden del Portal

1. **`add-trade-circles`**:
   - círculos, miembros y admisión por unanimidad;
   - cobro por empresa y por círculo;
   - permiso de mercado para los no distribuidores;
   - `app.partner_org_ids()`;
   - las guardias en los seis puntos que cita el Portal;
   - la pantalla de socios.
2. **`add-purchase-orders`**:
   - D-9 con el pedido directo y los cuatro estados;
   - la devolución;
   - los adjuntos de D-12;
   - la pantalla Pedidos y el bloque del Panel;
   - VERA solo con metadatos (D-6).

Cada change lleva proposal, design, tasks y escenarios GIVEN/WHEN/THEN, más sus filas en
`trazabilidad.csv`. Después de los dos changes viene el diseño HTML de las pantallas para el arnés; ese
diseño se pide al PO, no se inventa.

## Reglas que no puedes saltarte

- **No toques la infraestructura de Bearingworld:**
  - ni sus proyectos de Supabase (`troxminloxkjwihwfevs`, `ogdhyzgjjbbikjbkhxmu`);
  - ni el MCP de Supabase contra ellos;
  - ni Vercel `rin-world-io`;
  - ni `demo:reset`, ni el e2e;
  - ni la carpeta `C:\Users\admin\proyectos\Bearing.io\BearingWorld.io`.

  Si una operación apunta a una base o a un despliegue, para.
- **Commits, push y PRs, solo por el subagente `git-ops`.** Un hook bloquea los demás. El trailer lo pones
  tú: `Co-Authored-By` del modelo de Claude que escribió el contenido.
- **Solo lectura:**
  - `openspec/specs/`, que solo cambia al archivar y con visto bueno del PO;
  - los HTML de `openspec/design-gui/specs y html aprobados/`;
  - el texto del Portal.
- **Ninguna clave** en ficheros versionados.
- **Relevo:**
  - Cada día se cierra con el ritual de `CLAUDE.md` §11.3.
  - La fecha sale de `date -u`.
  - `ESTADO-V1.md` se sobrescribe entero, con un máximo de 150 líneas (lo impide un hook).
  - El diario va a `openspec/v1/diario/rw-dia-NN.md`. Los días se cuentan desde el arranque: día 0 el
    21-nov, día 3 el 25-nov.
  - Las decisiones van a `DECISIONES-V1.md`: una fila arriba, con la cita del PO. Una decisión revocada se
    tacha, no se borra.
- **Navegador:** texto antes que capturas. Ninguna captura repetida para esperar.
- **El PO escribe en español y decide.** Recomienda una opción, pero no decidas por él lo que es suyo.
  Cuando no siga tu recomendación, regístralo así.

## Al terminar cada paso

Haz commit y push por `git-ops`. Comprueba la CI con `gh run list --branch mvp/bootstrap`. Con la variable
`RINGWORLD_INFRA` sin poner, solo corren App, Esquema, Arnés y el filtro de documentación. Después actualiza
el relevo y borra este fichero cuando ya no haga falta.
