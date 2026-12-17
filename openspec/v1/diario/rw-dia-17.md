# Ringworld · 17-dic-2026 · 4B.2, API y webhooks

Encargo del PO: «4b.2 completa sin interrupcion». Todo a mano, por Claude Code (Sonnet 5.5); nada pasó por el arnés.

- **Base (`05d6428`, `0111`–`0115`).** La primera migración es la que cierra: antes de que exista ninguna función con la que una máquina
  escriba, la base ya se niega a que acepte una oferta o haga nacer un pedido. Después, los núcleos compartidos entre la web y la API,
  `api.call` con mandato, cupos, idempotencia y auditoría, la outbox de eventos con sus webhooks y las funciones de la pantalla.
  Bancos `35`, `36` y `37`.
- **API (`b0d8cfb`, `api-publica/`).** Función para Vercel en proyecto aparte, contrato OpenAPI 3.1 y un enviador que firma con Ed25519.
  `npm run puerta` levanta un Postgres desechable y recorre la puerta del plan; corre también en la CI.
- **Pantalla (`1eecc13`).** «Integraciones», en el pie del menú lateral: credenciales con su mandato, webhooks y actividad.
- **Lo que se cazó antes de subir.** Reescribir las exenciones de los disparadores dejaba fuera a `supabase_auth_admin`, y borrar un usuario
  desde Auth habría dejado de borrar en cascada: está en el banco `35`. Y la lista de eventos de la outbox no tenía `order.attachment_voided`,
  con lo que anular un adjunto habría fallado en cualquier empresa con un sistema conectado: el banco `37` compara ahora contra la
  restricción de `order_events`.
- **Aplicación.** e2e primero, la suite de Playwright en local contra esa base, y después producción. Dos `apply_migration` lanzados en el
  mismo segundo chocaron en la clave de `schema_migrations`; se deshicieron enteros y entraron de uno en uno.
- **En local.** Windows tenía reservado el 4173, así que la e2e corrió en otro puerto. A las 00:34 de Madrid falló el pago del operador en
  `recorrido-fase4`: fecha local contra `current_date` en UTC, anterior a este trabajo. Es `F-312`.
- **Cierre.** CI y Seguridad en verde a la primera sobre `d915921`, despliegues incluidos. Pantalla comprobada en el bundle de producción y,
  contra GoTrue de e2e, crear y retirar una credencial: `amr` trae `password`, que era lo que solo se había probado con tokens simulados.
