# Día 27 · 21 de diciembre de 2026 · Los permisos contra el catálogo

Continuación de `rw-dia-20.md`.

## Qué se hizo

- **Revisión de permisos (P-b)** sobre las dos bases, solo lectura: `REVISION-PERMISOS-2026-12-21.md`. Sin accesos abiertos a `anon` ni escrituras sin política.
- **`F-315`:** el nombre de la persona administradora salía de empresas fuera del directorio. La prueba 41 lo confirmó y la `0119` lo cierra, en las dos bases.
- **`F-316`:** nueve funciones están sin comentarios en producción; la paridad solo compara nombres.
- Sin métricas de arnés: no hubo tarea del Coder.

## Qué decidió el PO

Citas en `DECISIONES-V1.md`: sin revisiones de seguridad hasta la auditoría del 24-dic; el agente de PI no detiene el trabajo; la protección de
contraseñas de Supabase y los dos choques del MCP con la spec se quedan como están.

## Lo que queda suelto

Los entornos de GitHub (lo hace el PO con otro agente) y dos ficheros modificados que no son de esta sesión (`base.mjs`, `MARCA-Y-DOMINIOS.md`).

## Segunda sesión · deuda pequeña y umbrales

El PO pidió avanzar sin él. Etiqueta `agent.connected` en «Integraciones»; plazo de 20 s en cuatro ficheros de Vitest (`F-313`); change
`amend-msg-cantidad-en-claro` (`F-311`), sin archivar; `F-312` sin tocar porque su arreglo es una migración y esta tanda iba sin ellas; propuesta
de umbrales de estrés en `UMBRAL-ESTRES-RINGWORLD.md`. Sin métricas de arnés: no hubo tarea del Coder.
