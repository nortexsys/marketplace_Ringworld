# Ringworld · diario 16 · 16-dic-2026 (sesión de la mañana, tras el cierre de las 08:19 UTC)

- **La CI vuelve a ir por `git-ops`** (PO). Commit y push ya iban por Haiku; la CI la esperaba y la leía el hilo
  principal. El agente tiene ahora el procedimiento de CI, el hook bloquea `gh run` y `gh workflow` fuera de
  subagentes y `CLAUDE.md` §1.4 lo recoge (`ff08e77`). Por la tarde de la sesión, `gh run watch` con su intervalo por
  defecto disparó el límite secundario de la API de GitHub; con `--interval 60` no.
- **VERA, probada por el PO en producción** con pedidos y círculos, sobre un guion de ocho preguntas (pedidos,
  importes, ámbito de hilos, precio de socio, navegación, «pídele 50 unidades»): «todo ha ido bien». En la última
  pidió la referencia y preparó la tarjeta de consulta, sin hacer ningún pedido. No se había probado antes con el
  modelo real: VERA solo está desplegada en producción y la puerta de la fase 4 fue en e2e.
- **`F-308` cerrado** (`0109`, `7ee9b1a`): el pedido que nace de una oferta guarda la línea de la consulta a la que
  responde y cuenta en el aviso de stock. Banco 33.
- **`F-310` encontrado y cerrado** (`0110`, `6691196`): si la cliente contraofertaba y la proveedora aceptaba, el
  pedido nacía con las partes invertidas. La spec lo pedía así, escrita sin pensar en la contraoferta; el PO aprobó el
  cambio. Banco 34. No había en producción ningún pedido de origen OFERTA.
- **Archivados los cinco changes posteriores a la fase 4** (`8357af8`), con el OK del PO («Archívalos»).

## Segunda sesión del día (hasta las 12 UTC): la integración pasa delante del piloto

- **Encargo:** segunda valoración de Opus 5.5 sobre el replanteamiento del PO y la propuesta de otra sesión (Sonnet 5.5).
  Se contrastó con el código, las migraciones y el catálogo de producción, en solo lectura.
- **El plan era circular:** Fable esperaba al puente (9-dic), el puente iba después del piloto (ADR-003 §9) y el piloto,
  después de Fable (fase 6). El PO lo deshace aprobando la fase 4B.
- **Lo que no se había visto:** una consulta no se puede lanzar sin cifrar; aceptar una oferta no exige haber leído el
  precio; las tablas de claves solo admiten personas; el paquete criptográfico compartido no está hecho.
- **Las tarifas de los socios costaron tres vueltas.** Claude Code recomendó primero que el puente solo leyera la propia. El
  PO preguntó si entonces la IA de un comprador no sabría nunca el precio, y era cierto: se cambió a que decida cada
  proveedor, desde la primera versión.
- **Corregido sobre la marcha:** Claude Code dio por pendientes la marca y el dominio, que estaban decididos desde el 4-dic.
- **La marca de MGM cubre películas y televisión, no software** (`MARCA-Y-DOMINIOS.md`).
- **`F-311`:** el cuestionario del piloto prometía que el servidor no ve la cantidad. No se había enviado a nadie.
- Sin código, sin migraciones y sin pruebas ejecutadas.

## Tercera sesión del día (tarde): 4B.1, diseño y prototipo del puente

- **Encargo:** «vamos a por 4b.1». Escritos `docs/ADR-006_Puente_y_principal_tecnico.md` y `MODELO-AMENAZAS-4B.md` (28 amenazas).
- **Tabla propia y no un miembro técnico.** Lo decidió el catálogo: `authenticated` ejecuta 131 funciones `SECURITY DEFINER`. Con un
  miembro técnico habría que quitarle permisos en todas; con una tabla propia, el olvido deja al puente sin una función.
- **Lo que no se había visto:** las guardias de ofertas devuelven `new` cuando no hay persona, así que una función de la API
  podría aceptar una oferta aunque nadie hubiera escrito esa operación. De ahí el disparador sin excepción de rol.
- **Fable 5.2 no pudo revisar:** HTTP 429, sin créditos de uso. No se sustituyó por otro modelo.
- **Prototipo** en `prototipos/puente/`: 14 pruebas sobre las migraciones reales en local. La primera prueba de la carrera entre
  retirar y ofertar pasaba también sin el bloqueo; se rehízo con la retirada sin confirmar, y ya falla sin él.
- **Corregido al repasar:** el ADR decía que la función de Supabase no llevaría la clave de servicio. La lleva siempre, por defecto.
  La propuesta pasa a Vercel (D-13, Q-7).
- El banco SQL completo, con el disparador como `0111` en una copia temporal, se para en `01_schema_smoke.sql:352`: acepta como
  `postgres`. Queda anotado para la 4B.2.
- Sin migraciones, sin despliegues y sin tocar producción ni e2e, salvo una lectura del catálogo de producción.
- **Revisión con otro agente Opus 5.5** (PO: «Revisa con Opus 5.5»): 22 hallazgos, 7 altos, «no aprobar todavía». Los altos que se
  podían ejecutar se reprodujeron antes de aceptarlos. El peor: el disparador de aceptar se fiaba de `auth.uid()`, que cualquier rol
  puede escribir, y el rol de la API creó un pedido a nombre de otra persona. La prueba que lo «demostraba» no lo intentaba.
- La revisión cambia tres cosas de fondo: una máquina que compra solo deja borradores (Q-8), las claves de tarifa las entrega su dueña y
  no cualquiera con la CK (Q-9), y un agente no escribe nada que lea otra empresa.
- **El PO decide las nueve preguntas de ADR-006** («Sí a las nueve»). El ADR sigue PROPUESTO: no ha dicho que lo aprueba.
- **CI de seguridad (P-a)**, en un workflow aparte que no frena el despliegue y corre también los lunes: gitleaks sobre todo el
  historial, `npm audit`, `pip-audit`, Semgrep (CodeQL pide licencia en un repositorio privado) e inventario de lo que va a
  producción. Acciones fijadas por SHA y token de solo lectura. Con un secreto inventado y una acción sin fijar, fallan.
- `npm audit fix` a secas elegía una versión de Rolldown publicada un minuto antes, cuyo paquete aún daba 404. Se subió con
  `--before=2026-12-01`, y Dependabot espera 14 días antes de proponer una versión.
- La CI de `e45e905` salió roja en Playwright (REG-06 y dos del recorrido de la fase 4), con un cambio que no toca la app.
- **El PO probó el prototipo del puente** («LAS PRUEBAS ESTAN HECHAS Y FUNCIONAN»). No es la aprobación del ADR-006.
- La CI estuvo parada por facturación de GitHub. El PO hizo público el repositorio un rato; antes de cerrar se borraron los informes de Playwright, a petición suya.
- **Segunda revisión de ADR-006, con Opus 5.5** (PO: «haz la revisión de momento con Opus 5.5»): 16 hallazgos, 2 altos, «aprobable con condiciones», incorporados (ADR-006 §9.2). El commit esperó sin subir a que el repositorio volviera a ser privado.
- **El PO aprueba ADR-006** («Apruebo el ADR-006»), sin esperar a Fable 5.2. 4B.1 cerrada; la 4B se reestima en seis o siete semanas.
