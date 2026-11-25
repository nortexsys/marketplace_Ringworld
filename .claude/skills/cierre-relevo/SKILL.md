---
name: cierre-relevo
description: Ritual obligatorio de cierre de sesión de Ringworld (ESTADO-V1.md, diario, decisiones, hallazgos, métricas, commit y push) y cómo poner al día un worktree viejo. Úsala al terminar un bloque de trabajo o al cerrar la sesión.
---

# Cierre del relevo (antes CLAUDE.md §11.3 y parte de §11.1)

Las cinco reglas del relevo siguen en `CLAUDE.md` §11.2 y mandan sobre esto.

## Ritual de cierre

1. `date -u` para la cabecera.
2. **Sobrescribir** `ESTADO-V1.md` entero, sin añadir debajo de lo de ayer: §1 lo comprobado
   hoy, cada fila con su «verificado contra»; §2 revisado contra el código; §3 lo que toca;
   §5 solo lo abierto (lo resuelto se borra, ya está en su hallazgo); §6 nunca vacía.
   **Máximo 150 líneas**: el hook `.githooks/pre-commit` rechaza el commit si pasa.
3. La historia del día, a `openspec/v1/diario/dia-NN.md`. Las decisiones nuevas, a
   `DECISIONES-V1.md`. Los hallazgos, fila en `findings-register.md` + `findings/F-NNN.md`.
   Las métricas, a `harness-metrics.csv`.
4. Commit y push. Si se tocó código, desplegar **y comprobarlo en su URL por contenido**, no
   por `HTTP 200` (`F-168`).
5. `git status --short` limpio. El relevo vive en `openspec/v1/`, nunca en la raíz.

## Worktree viejo

**Si la sesión arranca en un worktree en `43bb222`, sin `harness/` ni `app/`** (pasa al reabrir
una sesión vieja): no te pares. En el worktree, `git merge --ff-only origin/mvp/bootstrap`,
trabaja ahí, `git push origin HEAD:mvp/bootstrap` y adelanta la raíz con
`git -C <raíz> merge --ff-only origin/mvp/bootstrap`. Al worktree le faltan `app/.env`
(cópialo de la raíz) y `node_modules` (junction con `mklink /J`; se quita con `rmdir`,
**nunca con `rm -rf`, que seguiría el enlace**). Un fichero con regex o barras invertidas
se crea con el editor, nunca con un heredoc del shell (`F-199`).
