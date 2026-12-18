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

## Lo que queda

Escrituras reales por la API, un aviso de un pedido de verdad, revisión de Fable 5.2, agente de PI y endurecer el VPS (usuario con
`sudo`, parches, aviso si el enviador se para). Ver `ESTADO-V1.md` §3, §5 y §6.
