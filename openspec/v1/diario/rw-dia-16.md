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
