# Día 24 · 17 y 18 de diciembre de 2026 · La API y el enviador, en el VPS

Continuación de `rw-dia-17.md` (4B.2 construida). Esta jornada pasó de «en el repositorio» a «corriendo en un servidor».

## Qué se decidió

- **La API y el enviador no van a Vercel: van al VPS de Arsys del PO** (PO, 17-dic: «Sí, usar el VPS»). Motivo: una cuenta de
  Vercel nueva obligaba a decidir plan, y el enviador necesita correr cada minuto, que en el plan gratuito de Vercel no se
  puede. Está en `DECISIONES-V1.md` y como enmienda en ADR-006 D-13. Se pierde: la separación pasa de dos proyectos a dos usuarios
  de una misma máquina, y el parcheo del servidor es del PO.
- **Contra producción** (`troxminloxkjwihwfevs`), no contra e2e. El PO había abierto el panel de e2e por error.

## Qué se construyó (`api-publica/despliegue/`)

Servicios de systemd con un usuario cada uno, nginx con límite por IP, scripts de instalación, de publicación con vuelta atrás y de
comprobación, el verificador SCRAM con que se da contraseña a los roles sin que viaje (contrastado contra un Postgres 16), el
generador de contraseñas y claves, la medida de latencia y un receptor de prueba para avisos.

## Lo que falló por el camino, y quedó corregido

- `local.mjs` y `configurar-roles.mjs` solo arrancaban si se llamaban por su ruta real, y los servicios los lanzan por el enlace
  `actual`. El segundo se descubrió en el servidor: no imprimía nada. Los dos comparan ahora con `realpath`.
- `/etc/ringworld` nacía en `0750` de `root` y el servicio, que corre como `rwapi`, no habría podido leer el certificado de la base.
  Ahora `0755`; los `.env` se protegen por fichero.

## Cómo se averiguó lo que la documentación no daba

- **Host del pooler de producción**: `aws-1-eu-west-1.pooler.supabase.com`. Una conexión con contraseña falsa: `aws-0` dijo «tenant not found»
  y `aws-1` «user not found in the database». Con el login aún cerrado, la segunda respuesta demuestra que el proyecto está ahí.
- **Certificado**: la cadena que presenta el pooler termina en «Supabase Root 2021 CA». El PO bajó `prod-ca-2021.crt` al servidor y su
  huella SHA-256 coincidió con la leída en el pooler (`807025AD…CAFA`).

## Pruebas

- `comprobar.sh` del servidor: `TODO EN VERDE`.
- Latencia al pooler, medida desde el VPS: p50 40 ms, p95 40,5 ms de una en una; p95 46 ms con tres a la vez, máximo 341 ms.
- Credencial real: `/v1/me`, `/v1/search`, `/v1/events` en 200; un intento de escribir, 403 `action_not_allowed`; todo en `integration_audit`.
- Aviso: se creó una dirección de prueba en la web, un receptor temporal en el servidor y un evento `order.delivered` con
  identificador inventado, emitido a mano. Entregado a la primera con 200, dos veces (17-dic y 18-dic). Después se borró el
  evento, se retiró el aviso y se deshizo la ruta temporal de nginx.

## Por la tarde: la escritura real y la pantalla

- **Escritura real.** Sobre el pedido `35d108b5` de producción (el PO es el cliente: no podía entregarlo, solo escribir su Nº de pedido).
  `probar-escritura.sh`, en el VPS: ruta temporal en nginx con copia del fichero que se restaura al salir, receptor con comprobación
  de firma, secreto leído sin eco. `ped-2-api` y vuelta a `ped-2`, los dos en 200. El aviso `order.number_set` llegó con firma válida.
  El segundo evento dio 404 (receptor ya cerrado): esperado.
- **Orden que importa**: el aviso se da de alta **antes** de escribir, porque `emit_integration_event` solo emite a quien ya lo espera.
- **Pantalla «Integraciones».** Verificada en navegador contra e2e por un subagente. Sin trampa de foco en los diálogos: arreglada con
  una prueba que falló antes. Ningún `font-size` literal, campo y etiquetas según §3 del sistema de diseño, y en móvil el botón y la
  URL del aviso ya no se recortan. No se tocó lo que viene de los colores del sistema (contrastes), ni radios, casillas ni el botón
  desactivado. El diálogo del secreto no se cierra con Esc, a propósito.
- **Un tropiezo repetido**: el PO ejecutó dos veces el script en su PowerShell local, y una vez sin haber copiado el fichero. Ahora
  el README separa «en tu PC» de «dentro del SSH».

## Lo que queda

Revisión de Fable 5.2 y agente de PI (el PO los arrastra), consulta, inventario y entrega con datos reales, y endurecer el VPS (usuario
con `sudo`, parches, aviso si el enviador se para; los scripts ya están, falta que el PO los ejecute). Ver `ESTADO-V1.md` §3, §5 y §6.
