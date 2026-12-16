# Guion del recorrido de la fase 4 · para el PO

**Puerta de la fase 4** (`PLAN-LANZAMIENTO-RINGWORLD.md`): el PO recorre el flujo sin intervención de agentes.
Este guion es ese recorrido, paso a paso. Lo ensaya entero, por la interfaz y con las mismas cuentas,
`app/e2e/recorrido-fase4.spec.ts`. Pasó contra e2e el 15-dic-2026, con 9 de 9 pasos en 3 minutos, y corre en
cada CI.

## Dónde

En la base de **e2e** (`bearingworld-e2e`, `ogdhyzgjjbbikjbkhxmu`), no en producción. En producción un pedido es
registro fiscal y no se borra (PO, 13-dic), y un círculo con votos tampoco se borra (T-27).

```
cd app
npm run dev:e2e-project
```

Abre **http://localhost:5180**. Es la app de siempre contra la base de e2e, y no toca tu `app/.env`: tu localhost
de siempre (5173) sigue apuntando a producción.

- **No lo hagas mientras corre una CI** (pestaña Actions de GitHub). La CI usa la misma base, y las dos cosas se
  pisan (`F-291`).
- Cada empresa necesita su propia ventana: una normal, otra de incógnito y otro navegador o perfil. Una sesión
  sustituye a la anterior en la misma ventana.

## Las cuentas

Las contraseñas están en `app/.env`, en la variable que se indica. No se copian aquí (`CLAUDE.md` §1.1).

| Papel | Empresa | Correo | Contraseña |
|---|---|---|---|
| Proveedora | ALPHA | `E2E_ALPHA_EMAIL` | `E2E_ALPHA_PASSWORD` |
| Cliente | Nordwälz Lager (BETA) | `E2E_BETA_EMAIL` | `E2E_BETA_PASSWORD` |
| Tercera | Kullager Gamma AB (GAMMA) | `gamma@bearingworld.test` | `E2E_GAMMA_PASSWORD` |
| Operador de plataforma | — | `operador@bearingworld.test` | `SUPABASE_E2E_OPERATOR_PASSWORD` (no la de producción) |

## El recorrido

Lo que sale en pantalla, entre comillas, es literal.

### 1 · Crear el círculo (ALPHA y BETA)

1. **ALPHA** → Socios → «Crear círculo». Pon un nombre (por ejemplo «Demo PO»), marca Nordwälz Lager y pulsa
   «Crear y proponer». La tarjeta sale con el estado «Formándose».
2. **BETA** → Socios. En «Pendiente de ti» aparece la propuesta de ALPHA. Pulsa «Aceptar». BETA pasa a «Activa»,
   pero el círculo sigue «Formándose», porque falta el cobro.

### 2 · Cobrar el círculo (operador)

3. **Operador** → Cobros → ALPHA. En «Círculos y su cobro», en la fila del círculo, abre el formulario de pago.
   La fecha viene puesta con la de hoy. Pulsa «Registrar pago».
4. Lo mismo para Nordwälz Lager. En Socios de ALPHA el círculo pasa a «Activo», con las dos empresas «Al día».

### 3 · Poner precio de socio (ALPHA)

5. **ALPHA** → Inventario → «Precios para socios». Busca una referencia tuya, pulsa editar, pon un precio en la
   columna del círculo (por ejemplo 4,82) y guarda. Sale «Precios guardados.». El precio se cifra en tu navegador:
   en la base no está en claro.

### 4 · Admitir a una tercera (ALPHA, operador, ALPHA y BETA)

6. **ALPHA** → Socios → en la tarjeta del círculo, «Proponer una empresa» → Empresa: Kullager Gamma AB →
   «Proponer». GAMMA aparece como «Propuesta».
7. **Operador** → Cobros → Kullager Gamma AB → registra su pago en el círculo. Si no lo pagas antes de cerrar la
   votación, GAMMA entra suspendida y no puede recibir la clave.
8. **ALPHA** y **BETA**, cada una en su Socios → «Votaciones abiertas» → en la fila de Admisión de GAMMA, «Votar
   sí». Con los dos síes GAMMA entra, porque hace falta unanimidad de las socias activas y al día.

### 5 · Entregar la clave del círculo (BETA o ALPHA)

9. **BETA** → Socios → «Pendiente de ti» muestra: «Kullager Gamma AB ha sido admitida en «Demo PO»…». Pulsa
   «Entregar la clave de Demo PO a Kullager Gamma AB», escribe el nombre de la empresa para confirmar y pulsa
   «Entregar la clave». Sin este paso GAMMA está dentro, pero no ve los precios del círculo.

### 6 · Pedido directo y cancelación (BETA)

10. **BETA** → Comprando → busca la referencia del paso 5 → «Ver ofertas de todas». La fila de ALPHA trae el
    «Precio de socio» del círculo y el botón «Pedir». Pide 25, con un Nº de pedido tuyo. Sale «Pedido hecho. Lo
    tienes en Pedidos.».
11. **BETA** → Pedidos → abre ese pedido («En curso») → «Cancelar pedido» → confirma. Pasa a «Cancelado» y ya no
    se puede tocar.

### 7 · Pedido, entrega y devolución (GAMMA y ALPHA)

12. **GAMMA** → Comprando → la misma referencia. Ve el precio de socio de ALPHA, lo que prueba que la clave del
    paso 9 le llegó. Pide 10.
13. **ALPHA** → Pedidos → pestaña de proveedor → abre el pedido de GAMMA → pon el «Envío número» → «Guardar» →
    «Marcar entregado». Pasa a «Entregado».
14. **ALPHA** → en el mismo pedido, «Registrar devolución» → escribe el número de devolución y elige un PDF o una
    imagen → «Registrar devolución». Pasa a «Devuelto». El documento queda cifrado en el pedido y no se puede
    anular.

### 8 · Salir del círculo y perder el acceso (GAMMA)

15. **GAMMA** → Socios → en la tarjeta, «Salir del círculo» → confirma. El círculo desaparece de su pantalla.
16. **GAMMA** → Comprando → la misma referencia. Ya no ve el precio de socio del círculo.
17. **GAMMA** → Pedidos. Su pedido sigue ahí, «Devuelto»: salir de un círculo no se lleva los pedidos.

## Al acabar

Que **ALPHA y BETA salgan también del círculo** (Socios → «Salir del círculo»). Con menos de dos socias activas el
círculo pasa a «Disuelto» y nadie lo ve. Mientras ALPHA esté en un círculo activo de e2e, un contrato de la CI que
da por hecho que ALPHA no tiene ninguno («sin círculo activo, Inventario no ofrece «Precios para socios»») sale en
rojo.

Los pedidos de la demo se quedan en e2e y **ponen la CI en rojo** si ALPHA vende la 6205-2RS: `pedidos.spec` da por
hecho que no es proveedora de ninguno (pasó el 15-dic, run `49632515787`). Al terminar, avisa a un agente para que los
borre con la service key, como hace el `afterAll` del recorrido.

## Si algo falla

Anota el paso, la empresa y el texto que salió. Haz una captura si es visual. Ese es el hallazgo. No hace falta
seguir: el ensayo automático cubre el resto, y lo que importa es dónde se rompe para ti.
