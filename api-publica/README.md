# API pública y avisos (fase 4B.2)

Deja que el sistema de una empresa hable con Bearingworld.io: consultar inventario, enviar consultas, publicar su
inventario, seguir sus pedidos y recibir avisos de lo que cambia. Diseño: `docs/ADR-006_Puente_y_principal_tecnico.md`.
Contrato: [`openapi.json`](openapi.json).

## Qué hay aquí

| | |
|---|---|
| `src/manejador.mjs` | Traduce HTTP a una llamada a `api.call`. No decide nada: eso lo hace la base (migraciones 0111 a 0115) |
| `api/index.mjs` | La función de Vercel (D-13) |
| `enviador/` | El programa que manda los avisos, firmados. Aparte de la API, para que la clave de firma no viva donde llegan las peticiones |
| `puerta/` | La puerta de la fase, de punta a punta contra un Postgres desechable |
| `test/` | Pruebas sin base ni red. Lo que decide la base se prueba en `supabase/tests/35`, `36` y `37` |

## Probarlo

```powershell
npm ci
```

```powershell
npm test
```

```powershell
npm run puerta
```

`npm run puerta` necesita Docker y no toca ninguna base de Supabase.

## Variables

| Variable | Quién la usa | Qué es |
|---|---|---|
| `RINGWORLD_API_DATABASE_URL` | API | Conexión como `ringworld_api`. **Es el único secreto de la API** |
| `RINGWORLD_API_DATABASE_CA` | API y enviador | Certificado de la base, en PEM, si no lo firma una autoridad pública |
| `RINGWORLD_WEBHOOK_PUBLIC_KEY` | API | `whpk_…`, la que se publica en `/v1/webhook-key` |
| `RINGWORLD_WEBHOOKS_DATABASE_URL` | enviador | Conexión como `ringworld_webhooks` |
| `RINGWORLD_WEBHOOK_SIGNING_KEY` | enviador | `whsk_…`, la clave privada. Se crea con `node enviador/nueva-clave.mjs <fichero>` |

La clave de servicio de Supabase **no entra nunca** ni en la API ni en el enviador.

## Publicarla

Todavía no está publicada, y publicarla lo decide el PO (dominio y respuesta del agente de propiedad industrial). Cuando toque:

1. Un proyecto de Vercel **distinto del de la web**, con esta carpeta como raíz, en la región de la base.
2. Contraseña a `ringworld_api` y `LOGIN` (nace `NOLOGIN` en 0113), por el pooler en modo transacción. Solo esa variable y la clave pública.
3. Contraseña a `ringworld_webhooks` y `LOGIN` (nace `NOLOGIN` en 0114). El enviador se pone donde pueda correr cada minuto
   (`npm run avisos -- --una-vez`) o quedarse en marcha (`npm run avisos`).
4. Medir la latencia de la función a la base antes de darla a nadie (ADR-006 D-13, «sin medir»).
5. Comprobar contra el catálogo de esa base que `ringworld_api` solo alcanza `api.call` (la consulta está en `supabase/tests/36_api.sql`, «I-P2»).
