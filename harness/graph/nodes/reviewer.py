"""Nodo Reviewer (D-B, PO 25-nov-2026). Opus 5.5, **apagado por defecto**.

    coder -> test_runner -> rojo en el intento MAX_ATTEMPTS
                                 |
                                 +-- bandera apagada -> ESCALADO (como siempre)
                                 +-- bandera encendida -> reviewer -> coder (UN intento mas)
                                                                       -> test_runner -> verde | ESCALADO

Lo que hace: lee el diff del ultimo intento del Coder contra `HEAD`, el HTML
aprobado de la tarea y la salida cruda de C1-C4, y devuelve una lista de causas
probables. Esa lista viaja como feedback de UN ultimo intento, **detras** de la
salida cruda de los checks, no en su lugar.

Lo que no hace, y no puede hacer:

  · **No escribe codigo ni tests.** El esquema de salida solo tiene sitio para
    causa, evidencia y donde. Escribir el arreglo seria medir al Reviewer y no
    al Coder; escribir tests romperia la regla de `CLAUDE.md` §3.
  · **No decide el veredicto.** Lo sigue escribiendo el Test-runner. El Reviewer
    solo reabre la corrida una vez (`revisado`), y si su llamada falla la deja
    escalada exactamente como la habria dejado el grafo de dos nodos.

Excepcion declarada a la regla del README («el feedback al Coder es salida
cruda»): esa regla existe para que el intento 2 mida al Coder. El intento que
sigue al Reviewer mide **Coder + Reviewer**, y por eso su fila de CSV lleva
`reviewer = tras-revision` y no se agrega con las otras.
"""
import difflib
import json
import pathlib
import re
import subprocess

from ...core import metrics, reviewer_llm
from ..state import HarnessState
from .test_runner import strip_ansi

ROOT = pathlib.Path(__file__).resolve().parents[3]

#: El esquema de la respuesta. Sin campo para codigo, a proposito.
SCHEMA = {
    "type": "object",
    "properties": {
        "causas": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "causa": {"type": "string"},
                    "donde": {"type": "string"},
                    "evidencia": {"type": "string"},
                },
                "required": ["causa", "donde", "evidencia"],
                "additionalProperties": False,
            },
        },
        "sin_datos": {"type": "string"},
    },
    "required": ["causas", "sin_datos"],
    "additionalProperties": False,
}

#: Bloque ESTATICO: identico en todas las tareas y todas las corridas. Va primero
#: y con `cache_control` (`CLAUDE.md` §5: el bloque estatico se separa desde el
#: primer commit, no como optimizacion posterior). No lleva fechas, ids ni nada
#: que cambie entre llamadas: un byte distinto invalida la cache de todo lo que
#: venga detras.
INSTRUCCIONES = """Eres el Reviewer del arnés de generación de pantallas de Ringworld.

Un Coder (otro modelo) ha intentado varias veces generar una pantalla React + TypeScript y la batería de checks sigue en rojo. Tu trabajo es diagnosticar POR QUÉ, para que el Coder lo corrija en un último intento.

Los checks:
- C1: build y tipos (tsc, vite build).
- C2: tests de aceptación (vitest, playwright). Los escribió otra persona antes que el Coder, y el Coder no los ve.
- C3: paleta. Solo tokens del sistema de diseño (var(--bw-…)); ningún color literal.
- C4: idiomático. Tipos explícitos, sin `any`, solo los ficheros declarados en los outputs de la tarea, solo dependencias que ya existen.
Un check en estado «inejecutable» no llegó a mirar el artefacto.

Reglas:
1. No escribes código ni tests: ni fragmentos, ni parches, ni la línea corregida. Describes la causa y dónde está; el arreglo lo escribe el Coder.
2. Solo afirmas lo que se ve en el material que recibes: el diff, el HTML aprobado, los tokens y la salida de los checks. Cada causa lleva su evidencia literal, copiada de la salida de un check o del diff. Si el material no basta para saber la causa, dilo en `sin_datos` en lugar de suponerla.
3. Ordena las causas de más a menos probable, ocho como mucho. Una causa raíz que explica varios rojos vale más que una causa por cada rojo.
4. Separa el fallo del Coder del fallo del entorno. Si un check es inejecutable o la salida apunta a la infraestructura (puerto ocupado, npm, red), dilo así: no es algo que el Coder pueda arreglar.
5. El HTML aprobado es el contrato visual. Si el artefacto se aparta de él, di en qué elemento.
6. `donde` es un fichero y, si se sabe, la línea o el componente. Si la causa no está en un fichero concreto, escribe «-».

Responde en español, en el JSON del esquema."""


# ----------------------------------------------------------------- material

def _leer_de_git(ruta: str) -> str | None:
    """La version comiteada de un fichero, o None si en HEAD no existe."""
    r = subprocess.run(["git", "show", f"HEAD:{ruta}"], cwd=ROOT,
                       capture_output=True)
    if r.returncode != 0:
        return None
    return r.stdout.decode("utf-8", errors="replace")


def diff_del_coder(files: dict, leer_base=_leer_de_git) -> str:
    """Diff unificado de lo que escribio el ultimo intento contra `HEAD`.
    Un fichero nuevo sale entero, contra /dev/null."""
    trozos = []
    for ruta, nuevo in sorted(files.items()):
        base = leer_base(ruta)
        trozos.extend(difflib.unified_diff(
            (base or "").splitlines(keepends=True),
            (nuevo.rstrip("\n") + "\n").splitlines(keepends=True),
            fromfile=f"a/{ruta}" if base is not None else "/dev/null",
            tofile=f"b/{ruta}"))
    return "".join(trozos) or "(el Coder no cambio nada respecto de HEAD)"


_DATA_URI = re.compile(r"data:[a-zA-Z0-9.+/-]+;base64,[A-Za-z0-9+/=]{200,}")


def html_aprobado(task: dict, leer=None) -> str:
    """El HTML aprobado de la tarea. Opcional desde LOGIN-01 (F-016): si la tarea
    no lo tiene, se dice, no se busca uno de otra pantalla. Las imagenes en
    base64 se quitan: son bytes que no dicen nada al diagnostico."""
    ruta = (task.get("inputs") or {}).get("approved_html")
    if not ruta:
        return "(esta tarea no tiene HTML aprobado: no hay contrato visual que comparar)"
    leer = leer or (lambda r: (ROOT / r).read_text(encoding="utf-8"))
    return _DATA_URI.sub("data:(imagen base64 omitida)", leer(ruta))


def salida_de_checks(checks: list) -> str:
    """Los cuatro checks, verdes incluidos, con su estado. Salida cruda."""
    return strip_ansi("\n\n".join(
        f"### {c['id']} {(c.get('estado') or ('verde' if c['ok'] else 'rojo')).upper()}"
        f"\n{c.get('detail') or ''}".rstrip()
        for c in checks)) or "(sin checks)"


def build_request(task: dict, files: dict, checks: list, attempt: int,
                  leer_base=_leer_de_git, leer=None) -> tuple:
    """`(system, user)` de la llamada. **Puro y aparte del nodo**, como
    `build_messages` del Coder: lo que se prueba sin gastar es que se arma.

    Dos puntos de cache, de lo mas estable a lo menos: las instrucciones
    (iguales en todas las tareas) y el contexto de la tarea (HTML aprobado y
    tokens, iguales en cada corrida de esa tarea). Lo que cambia en cada
    llamada —el diff y los checks— va en el turno de usuario, detras de los dos."""
    inputs = task.get("inputs") or {}
    leer_fichero = leer or (lambda r: (ROOT / r).read_text(encoding="utf-8"))
    ruta_tokens = inputs.get("tokens")
    tokens = leer_fichero(ruta_tokens) if ruta_tokens else "(la tarea no declara tokens)"

    contexto = (
        f"## Tarea {task['task_id']} · pantalla {task.get('screen', '-')}\n"
        f"Objetivo: {task.get('goal', '-')}\n"
        f"Ficheros que el Coder debe escribir (y solo esos):\n"
        + "\n".join(f"- {o}" for o in task.get("outputs") or [])
        + f"\n\n## HTML aprobado ({inputs.get('approved_html') or 'ninguno'})\n"
        f"```html\n{html_aprobado(task, leer)}\n```\n\n"
        f"## Tokens de diseño ({ruta_tokens or '-'})\n```css\n{tokens}\n```")

    system = [
        {"type": "text", "text": INSTRUCCIONES,
         "cache_control": {"type": "ephemeral"}},
        {"type": "text", "text": contexto,
         "cache_control": {"type": "ephemeral"}},
    ]
    user = (f"## Diff del intento {attempt} del Coder contra HEAD\n"
            f"```diff\n{diff_del_coder(files, leer_base)}\n```\n\n"
            f"## Salida cruda de los checks del intento {attempt}\n\n"
            f"{salida_de_checks(checks)}\n\n"
            f"Devuelve las causas probables de los rojos.")
    return system, user


def parse_causas(texto: str) -> dict | None:
    """El JSON de la respuesta, o None si no sirve. Una lista vacia sin
    `sin_datos` tampoco sirve: no da al Coder nada que no tuviera."""
    try:
        data = json.loads(texto)
    except (TypeError, ValueError):
        return None
    if not isinstance(data, dict) or not isinstance(data.get("causas"), list):
        return None
    causas = [c for c in data["causas"]
              if isinstance(c, dict) and str(c.get("causa", "")).strip()]
    if not causas and not str(data.get("sin_datos", "")).strip():
        return None
    return {"causas": causas, "sin_datos": str(data.get("sin_datos", "")).strip()}


def feedback_con_causas(feedback_crudo: str, revision: dict) -> str:
    """La salida cruda de los checks, intacta, y DETRAS las causas."""
    lineas = ["## CAUSAS PROBABLES SEGUN EL REVIEWER (ultimo intento)",
              "Un revisor ha leido tu diff, el HTML aprobado y la salida de arriba. "
              "No es codigo: es donde mirar. La salida cruda sigue mandando."]
    for i, c in enumerate(revision["causas"], 1):
        lineas.append(f"{i}. {c['causa'].strip()}")
        lineas.append(f"   donde: {c.get('donde', '-').strip() or '-'}")
        lineas.append(f"   evidencia: {c.get('evidencia', '').strip()}")
    if revision["sin_datos"]:
        lineas.append(f"Lo que el revisor no pudo saber: {revision['sin_datos']}")
    return (feedback_crudo or "").rstrip() + "\n\n" + "\n".join(lineas)


# ----------------------------------------------------------------- el nodo

def make_reviewer_node(complete=reviewer_llm.complete, leer_base=_leer_de_git,
                       leer=None):
    """El nodo, con sus dos fronteras caras inyectables: la llamada al modelo y
    la lectura de git. Los tests sustituyen las dos (`CLAUDE.md` §5)."""

    def reviewer_node(state: HarnessState) -> dict:
        task = state["task"]
        attempt = state.get("attempt", 0)
        system, user = build_request(task, state.get("files") or {},
                                     state.get("checks") or [], attempt,
                                     leer_base, leer)

        print(f"[revision tras el intento {attempt}] llamando a "
              f"{reviewer_llm.MODEL} (D-B) ...")
        try:
            out = complete(system, user, SCHEMA)
        except Exception as e:                           # noqa: BLE001
            # Puede haberse pagado sin que sepamos cuanto: no hay fila, porque
            # rellenarla con ceros seria mentir en el fichero de maquina (F-010).
            print(f"  ⚠ el Reviewer fallo ({type(e).__name__}: {e}). La corrida "
                  f"queda ESCALADA como sin Reviewer. Si la llamada llego a "
                  f"cobrarse, no consta en el CSV (F-010).")
            return {"revisado": True, "verdict": "escalado"}

        revision = (parse_causas(out["content"])
                    if out["stop_reason"] == "end_turn" else None)
        if revision:
            resultado = (f"REVISION D-B · {len(revision['causas'])} causas"
                         + (" · con sin_datos" if revision["sin_datos"] else ""))
        else:
            resultado = (f"REVISION D-B INUTILIZABLE · stop_reason="
                         f"{out['stop_reason']} · se escala sin reintento")

        rec = metrics.build_review_record(
            task_id=task["task_id"], screen=task.get("screen", "-"),
            model=out.get("model") or reviewer_llm.MODEL, attempt=attempt,
            acc=out["acc"], seconds=out["seconds"], stop_reason=out["stop_reason"],
            cost_usd=reviewer_llm.cost_usd(out["acc"]["uncached"],
                                           out["acc"]["cache_write"],
                                           out["acc"]["cache_read"],
                                           out["acc"]["tokens_out"]),
            cost_usd_cold=reviewer_llm.cost_usd_cold(out["acc"]["tokens_in"],
                                                     out["acc"]["tokens_out"]),
            price_table=reviewer_llm.table(), revision=revision,
            resultado=resultado)
        print(f"  tokens in/out: {rec['tokens_in']}/{rec['tokens_out']}   "
              f"cache: {rec['cache_hit_pct']}% hit")
        print(f"  coste real: ${rec['cost_usd']:.6f}   en frio: "
              f"${rec['cost_usd_cold_equivalent']:.6f}")
        print(f"  {resultado}")

        cambios = {"revisado": True,
                   "revisiones": list(state.get("revisiones") or []) + [rec]}
        if not revision:
            cambios["verdict"] = "escalado"
            return cambios
        cambios["feedback"] = feedback_con_causas(state.get("feedback") or "", revision)
        cambios["verdict"] = "en_curso"
        return cambios

    return reviewer_node
