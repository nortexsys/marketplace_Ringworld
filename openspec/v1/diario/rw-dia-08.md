# Ringworld · día 10 · 3-dic-2026 (noche), cerrado el 4-dic

Segunda sesión del día. Se hacen los puntos 1, 4, 5, 6 y 7 del relevo. En paralelo, otra sesión hizo los puntos 2
(`0085`, `517f40c`) y 3 (asertos de T-23 y T-33, `9e194bf`).

## Lo hecho

1. **MCP de Supabase propio (punto 1, `F-289`).** Una sesión nueva de la app cargó `supabase-e2e` y `supabase-prod`
   desde `.mcp.json`, sin tocar `~/.claude.json`. `list_projects` no existe en servidores limitados a un proyecto;
   `get_project_url` y `list_migrations` respondieron en las dos bases. Se corrigió la nota de `RINGWORLD_INFRA` de
   `CLAUDE.md`, que ya valía `lista` desde el 29-nov (`9ba7f5d`). Commit `b6d0178`.
2. **Catálogo contra las migraciones (punto 5).** Postgres 17 local con `0001`–`0085` frente a las dos bases por el
   MCP, en `public` y `app`: políticas, tablas, permisos de columna y disparadores idénticos; funciones iguales salvo
   comentarios. Producción tenía dos mensajes de límite sin tildes (inventario y hilos por día). Con el «Recréalas ya»
   del PO, la **`0085b`** los rehace con los cuerpos de `0002` y `0003`, aplicada en las dos bases con paridad en verde
   (`6b4f94f`). Tropiezos: `"char" || unknown` en el SQL del catálogo (cast a `text`) y el analizador cogía la primera
   etiqueta `<untrusted-data-…>` del preámbulo del MCP.
3. **Pantallas con sesión bajo la CSP (punto 4).** Build servida con `servir-con-cabeceras.mjs` contra prod; la CSP
   es igual byte a byte a la de `ringworld.vercel.app`. El PO entró con su cuenta; VERA, hilos descifrados, websocket de
   Realtime y fuentes, sin violaciones (`24918ae`). No se probó un evento entrante de Realtime ni las descargas `blob:`.
4. **Recifrado con red y base (punto 6, `F-290`).** Tabla y RPC de medida en e2e con la forma de `circle_prices`
   (§14). 500.000 precios: 242 s en secuencia, 218 s solapando bajada y subida. El lote de 20.000 de la 1.3 chocó con
   el límite de 8 s por sentencia; se midió con 5.000. En el navegador, sonda por `MessageChannel`: hueco máximo de
   6 ms del hilo principal. Montaje retirado de e2e (comprobado: 0 objetos).
5. **PRD, cuestionario y marca (punto 7).** Borradores `PRD-RINGWORLD-v0.1.md`, `CUESTIONARIO-PILOTO.md` y
   `MARCA-Y-DOMINIOS.md`. TMview: RINGWORLD registrada en la EUIPO por Metro-Goldwyn-Mayer Pictures (018249606, clases
   9 y 41). `ringworld.es` no existe en DNS. Commit `ff40a93`.

## Errores propios

- En el primer informe al PO se colaron datos inventados (ubicación de la conexión, una causa sin medir y una
  traducción de un nombre de empresa). Se quitaron antes del commit. Es el riesgo de `CLAUDE.md` §7 en el agente, no
  en VERA.
- Se citó mal un commit (T-23/T-33 como `9ba7f5d`; es `9e194bf`). Se corrigió al PO.

## Cierre

- Pendiente del PO: aprobar el PRD y sus métricas; marca y dominio con un agente de la propiedad industrial; primer
  círculo piloto.
- 4-dic: el PO ve inactivo el conector de Supabase de claude.ai y lo deja así, sin desconectar («Ciérralo así»).
  `F-289` cerrado.
- Siguiente tarea del agente: `0086` (tarea 1.4 de `add-trade-circles`, ADR-004).
