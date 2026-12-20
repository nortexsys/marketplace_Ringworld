# Propuesta de diseño — IA conectadas (4B.3, tareas 5.1 y 5.1b) · APROBADA

**Estado: aprobada por el PO el 19-dic-2026 («Aprobadas, construye») y construida** (`tasks.md` 5.2; probada con una conexión real el 20-dic-2026).
Antes de eso no se escribió ninguna pantalla en React (`CLAUDE.md` §1.3 y la regla de HTML antes de construir). Los HTML de esta carpeta son **maquetas de revisión**: llevan una barra «Propuesta · estados» que **no formaría
parte de la pantalla real**, y el panel de VERA y los textos del cascarón son los de `ACT-02`, arrastrados solo para que la maqueta tenga su marco.
Parten de la misma cáscara que `INVT-02` y `ACT-02`; lo único nuevo es el CSS del final de cada fichero, con tokens de `design-system.md` §1.1, §1.4
y §1.5 (ningún color ni tamaño inventado). Los iconos son SVG en línea, sin depender de ninguna fuente externa.

| Fichero | Pantalla | Ruta / dónde | Estados que muestra |
|---|---|---|---|
| `CONECT-01 · IA v1.0.html` | **Conectar una IA** (consentimiento) | `/conectar-ia?request=<id>` | pide el consentimiento · contraseña incorrecta · conectada · cancelada · enlace caducado o usado · abierto desde otra sesión · ya hay diez |
| `INTEG-IA · IA conectadas v1.0.html` | Tarjeta **IA conectadas** | dentro de «Integraciones», entre «Credenciales de la API» y «Avisos a tu sistema» | administrador (todas) · editor (solo las suyas) · vacía · diálogo desconectar · diálogo renovar |
| `AVISO-CAD · Caducidad v1.0.html` | **Aviso de caducidad** | banda por encima del contenido, en cualquier pantalla del cascarón | a 7 días · a 1 día o menos (urgente) · credencial de ERP · varios a la vez · diálogo renovar |

## De dónde sale cada dato (la base ya está: `0116` y `0117`, aplicadas)

| Pantalla | Función | Qué da |
|---|---|---|
| CONECT-01 | `public.oauth_consent_open(request)` | nombre del cliente (dato ajeno), dirección de vuelta, alcances, empresa, acciones del mandato, `expires_at` (ahora + 90 días) y un `state` ligado a la sesión |
| CONECT-01 | `public.oauth_consent_approve(request, state)` · `oauth_consent_deny(...)` | pide contraseña escrita en los últimos 10 min; devuelve `redirect_uri`, `code` (60 s, un solo uso) y `state` para devolver a la IA |
| INTEG-IA | `public.integration_agents()` | el administrador ve todas (también caducadas y las «persona eliminada»); cada persona, las suyas |
| INTEG-IA | `public.integration_revoke_agent(id)` · `integration_reapprove_agent(id)` | desconectar (sin contraseña) y renovar 90 días (con contraseña reciente, mismo mandato) |
| AVISO-CAD | `public.integration_expiring_principals()` | agentes y credenciales de ERP a 7 días o menos, con `days_left` y `urgent` (≤ 1 día); a los administradores y, si es un agente, a su persona |

## Decisiones que necesitan al PO

Cada una lleva mi propuesta; cambiarla es una línea de la maqueta.

1. **El aviso va por encima del contenido, en todas las pantallas**, no solo en «Integraciones» (que solo visita un administrador). *Propuesta: sí.*
2. **Se puede aplazar a 7 días, no a 1 día.** «Más tarde» lo oculta hasta el día siguiente; el urgente (≤ 1 día) no se oculta, solo se resuelve renovando o desconectando.
   *Propuesta: así, para que nadie descubra la caducidad cuando la IA ya ha dejado de funcionar.* El riesgo es la molestia de un aviso fijo un día entero.
3. **El nombre de la IA sale con la etiqueta «sin verificar».** Lo escribe la propia aplicación al registrarse, así que puede decir «Banco Santander» sin serlo.
   La etiqueta se queda siempre que se muestre. *Propuesta: sí.*
4. **Quién ve qué.** El administrador ve todas las IA de la empresa, incluidas las caducadas y las de personas que ya no están; cada persona ve y gestiona solo las suyas.
   Hoy un editor no tiene bloque en «Integraciones» más que los avisos de 30 días: pasaría a tener «Mis IA conectadas». *Propuesta: sí.*
5. **Renovar pide la contraseña; desconectar no.** Ampliar un acceso es ampliar un permiso (ADR-006 D-5); quitarlo nunca debe costar nada. *Propuesta: así.*
6. **El texto de «Podrá / No podrá»** (CONECT-01) es el contrato que ve la persona antes de aprobar. Está escrito para que sea verdad con lo que `0116` aplica:
   busca, lee lo que la persona ve y consulta sin comentario; no acepta, no ve precios, no toca inventario ni números de pedido. *Léelo con calma: es lo que firma la persona.*
7. **Tras «Conectar» se vuelve solo a la IA** (redirección con el código); la pantalla «IA conectada» es el respaldo por si la redirección tarda. Con «Cancelar» se avisa a la IA de que se rechazó.
8. **Sin sesión**, la dirección pasa por el inicio de sesión y vuelve a `/conectar-ia?request=…` sin mostrar nada de la petición antes. No hay maqueta aparte porque es el inicio de sesión de siempre.
9. **Un enlace de conexión solo lo aprueba quien lo abrió, en su misma sesión, y dura 10 minutos.** Si se reenvía a otra persona, sale el estado «Abierto desde otra sesión». Lo decide la base.
10. **Límite que se declara:** no hay proveedor de correo (`ESTADO-V1` §5), así que el aviso es solo dentro de la web. Quien no la abra en esos 7 días no lo ve. Cuando haya correo, la misma función alimenta el envío.

## Accesibilidad y tokens (para la construcción)

- Los diálogos (`role="dialog"`, `aria-modal`) atrapan el foco, se cierran con Esc y devuelven el foco al botón que los abrió, como los de «Integraciones».
- El aviso a 7 días es `role="status"`; el urgente, `role="alert"`. En CONECT-01 el foco inicial va a la contraseña y el error de contraseña es `role="alert"`.
- En React, todo sale de `tokens.css` como el resto de `Integrations.module.css`; ni un color ni un tamaño literal.
- **Lápida:** «Persona eliminada» sale solo al administrador (`integration_agents()` devuelve `person` nulo); la pantalla la pinta, no la esconde.
- **Sin cubrir en estas maquetas:** `agent.approved` y `agent.renewed` en «Autorizado en los últimos 30 días» y en el registro de actividad (solo un ejemplo en INTEG-IA).
