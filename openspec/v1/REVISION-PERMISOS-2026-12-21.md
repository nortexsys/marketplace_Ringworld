# Revisión de permisos contra el catálogo · 21-dic-2026 (P-b del plan, 6.1)

**Autor:** Claude Code (Sonnet 5.5), a petición del PO. **Método:** solo consultas de lectura por `supabase-prod` (`troxminloxkjwihwfevs`) y
`supabase-e2e` (`ogdhyzgjjbbikjbkhxmu`) sobre `pg_class`, `pg_attribute`, `pg_proc`, `pg_policies`, `pg_trigger`, `pg_default_acl`, `pg_roles`,
`storage.buckets` y `cron.job`, más los avisos de seguridad de Supabase en producción. No se ha escrito nada en ninguna base.

**No es la revisión de Fable 5.2 ni la puerta de la fase 6.** La matriz de acceso entre inquilinos (6.1, segundo punto) no está hecha (§4).

## 1 · Resultado

No he encontrado ningún acceso abierto a `anon` ni escritura sin política. Un hallazgo menor de lectura entre empresas (`F-315`) y una
diferencia de comentarios entre las dos bases (`F-316`).

| Control | Resultado en producción |
|---|---|
| Tablas de `public` con RLS (60) | Todas |
| Privilegios de `anon` o `PUBLIC` en tablas, vistas, columnas y secuencias de `public`, `app`, `api`, `api_hooks` | Ninguno |
| Funciones que `anon` puede llamar (con `USAGE` del esquema) | Ninguna |
| `ringworld_api` y `ringworld_webhooks` | Sin privilegios de tabla. Ejecutan solo `api.call` y las cuatro `api.oauth_*`, y `api_hooks.claim` y `report`. Límite de 10 y 5 conexiones |
| `authenticated` con TRUNCATE, REFERENCES, TRIGGER, MAINTAIN o secuencias | Ninguno |
| `authenticated` con privilegio de tabla o columna sin política que lo use | Ninguno |
| Políticas con `true`, o para roles distintos de `authenticated` en `public` y `storage` | Ninguna |
| Funciones `SECURITY DEFINER` (236 de 298) sin `search_path` | Ninguna; todas fijan `public` o `pg_catalog` con `pg_temp` al final |
| Internas `VOLATILE` y `SECURITY DEFINER` de `app` ejecutables por `authenticated` | Solo `app.resolve_thread`, excepción ya escrita en `06_privilegios_asserts.sql` |
| Privilegios por defecto de `postgres` en `public` | No regalan nada a `anon` ni a `authenticated`. Los de `supabase_admin` sí: son de la plataforma y las migraciones las crea `postgres` |
| SQL dinámico (`search_offers`, `search_part_keys`, `add_order_attachment`) | La entrada va con `%L`, `using` o validada antes; las dos búsquedas son `SECURITY INVOKER` |
| Funciones de demo (`demo_state`, `demo_reanchor_freshness`) | Solo `service_role` |
| Almacenamiento | Un depósito privado (`order-attachments`), 10 MB, solo `application/octet-stream`; dos políticas por `app.order_object_access` |
| `pg_cron` | Tres trabajos internos, sin llamadas HTTP |

**Paridad de permisos entre las dos bases:** huellas idénticas de privilegios de función, de tabla y de columna, de políticas, triggers y
`USAGE` de esquemas. El cuerpo de 9 funciones difiere solo en comentarios (`F-316`).

**Después del informe (mismo día):** el PO aprobó la `0119`, aplicada a las dos bases; `F-315` queda cerrado.

## 2 · Avisos de Supabase (seguridad, producción)

| Aviso | Nº | Valoración |
|---|---|---|
| `rls_enabled_no_policy` (INFO) | 14 | Justificado: sin privilegio para `authenticated`, se usan solo por función |
| `authenticated_security_definer_function_executable` | 92 | Es el diseño (escrituras por RPC). Diez no nombran al llamante en su cuerpo: las diez comprueban por una función de `app` o por RLS |
| `function_search_path_mutable` | 18 | Ninguna es `SECURITY DEFINER`. Deuda de higiene: fijarlo en la próxima migración que las toque |
| `auth_leaked_password_protection` | 1 | Desactivada. Es un ajuste de Auth; lo activa el PO en el panel de Supabase (puede exigir plan de pago) |

## 3 · Observaciones que no son hallazgo

- `email_has_account` deja a cualquier ADMIN comprobar si un correo tiene cuenta en cualquier empresa. Es necesario para invitar; no tiene
  cupo. Para la revisión 6.3.
- `app` no sale en los avisos de PostgREST, así que lo doy por no expuesto. No he leído la lista de esquemas expuestos del proyecto.

## 4 · Lo que no he mirado

- La **matriz entre inquilinos ejecutada** (ex-socio, ámbito restringido, empresa sin permiso de mercado). Que una función compruebe algo no
  demuestra que compruebe lo correcto: solo he leído el cuerpo de una muestra.
- Las 92 funciones una a una, las Edge Functions, la configuración de Auth y Realtime, y los avisos de rendimiento.
