"""Pruebas de las piezas puras del Test-runner. Sin red y sin coste.

Sin npm tampoco, salvo `test_toolchain`, que arranca `npm --version` a proposito:
"sin npm" era justo el agujero por el que se colo el fallo del dia 5.

La mitad de estas pruebas no comprueban que el check **cace** un fallo: comprueban
que **no rechace output correcto**. Es la leccion de F-003, donde el criterio C3
tal como estaba redactado habria dado rojo a un `#ef4444` que era exactamente el
color que tocaba. Un check injusto es peor que no tener check: envenena la metrica
de intentos hasta verde, que es la que decide si el arnes es viable (`Plan §11`).

Uso:  python -m harness.tests.test_checks
"""
import datetime
import io
import json
import os
import pathlib
import re
import sys
import tempfile
import time
import urllib.error

from ..core import llm, metrics, orchestration_metrics, parse, pricing
from ..graph.checks import check_idiomatic, check_palette, read_tokens
from ..graph.nodes.coder import build_messages, build_system
from ..graph.nodes.test_runner import (
    _check_c1, _check_c2, _finish, resolve, run_cmd, strip_ansi,
)

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOKENS = read_tokens(
    (ROOT / "app" / "src" / "styles" / "tokens.css").read_text(encoding="utf-8"))
DEPS = {"react", "react-dom", "@supabase/supabase-js"}

fallos = []


def check(nombre, condicion, detalle=""):
    if condicion:
        print(f"  ok   {nombre}")
    else:
        print(f"  FALLA {nombre}  {detalle}")
        fallos.append(nombre)


# ---------------------------------------------------------------- C3 · paleta

def test_palette():
    print("\nC3 · paleta")

    bueno = {"a.module.css": ".x { color: var(--bw-steel-mist); }"}
    check("no rechaza CSS que solo usa tokens", check_palette(bueno, TOKENS)["ok"])

    # F-003 en una linea: el valor es correcto, la forma no. El detalle tiene que
    # decir QUE token usar, porque ese detalle es el feedback del reintento.
    r = check_palette({"a.module.css": ".x { color: #6B7A99; }"}, TOKENS)
    check("caza un hex aunque el valor sea el bueno", not r["ok"])
    check("y dice que token usar en su lugar", "--bw-steel-mist" in r["detail"],
          r["detail"])

    r = check_palette({"a.module.css": ".x { color: #123456; }"}, TOKENS)
    check("caza un hex inventado", not r["ok"])
    check("y dice que no esta en tokens.css", "no esta en tokens.css" in r["detail"])

    r = check_palette({"a.tsx": "const s = { color: 'rgba(1,2,3,.5)' };"}, TOKENS)
    check("caza rgba() en un .tsx", not r["ok"])

    # Un hex dentro de un comentario no es un color aplicado. Rechazarlo seria
    # exactamente el falso rojo que F-003 nos costo un dia entender.
    r = check_palette({"a.module.css": "/* antes era #6B7A99 */\n.x { color: var(--bw-ink); }"},
                      TOKENS)
    check("ignora un hex dentro de un comentario", r["ok"], r["detail"])

    r = check_palette({"README.md": "el azul es #2563EB"}, TOKENS)
    check("no mira ficheros que no son codigo", r["ok"])


# ------------------------------------------------------------ C4 · idiomatico

OUTPUTS = ["app/src/screens/messages/ThreadList.tsx"]


def test_idiomatic():
    print("\nC4 · React idiomatico")

    bueno = {OUTPUTS[0]: (
        "import { useState } from 'react';\n"
        "import styles from './ThreadList.module.css';\n"
        "export interface Props { threads: string[] }\n"
        "export function ThreadList({ threads }: Props) { return <ul/>; }\n"
    )}
    r = check_idiomatic(bueno, OUTPUTS, DEPS)
    check("no rechaza un componente bien escrito", r["ok"], r["detail"])

    r = check_idiomatic({OUTPUTS[0]: "export function X({a}: any) {}"}, OUTPUTS, DEPS)
    check("caza el tipo any", not r["ok"])

    r = check_idiomatic({OUTPUTS[0]: "const x = <div dangerouslySetInnerHTML={h}/>;"},
                        OUTPUTS, DEPS)
    check("caza dangerouslySetInnerHTML", not r["ok"])

    r = check_idiomatic({OUTPUTS[0]: "import dayjs from 'dayjs';"}, OUTPUTS, DEPS)
    check("caza una dependencia nueva", not r["ok"])
    check("y la nombra", "dayjs" in r["detail"], r["detail"])

    r = check_idiomatic({OUTPUTS[0]: "import { createClient } from '@supabase/supabase-js';"},
                        OUTPUTS, DEPS)
    check("no confunde un paquete con arroba ya instalado", r["ok"], r["detail"])

    # F-025: el shell tiene contrato propio desde el dia 2. Si el Coder lo toca,
    # es rojo aqui — no se descubre en la revision visual tres pantallas despues.
    r = check_idiomatic({"app/src/shell/AppShell.tsx": "x"}, OUTPUTS, DEPS)
    check("caza un fichero fuera de los declarados", not r["ok"])
    check("y explica que el shell no se toca", "no declarado" in r["detail"])

    r = check_idiomatic({OUTPUTS[0]: "export function Badge(props) { return null; }"},
                        OUTPUTS, DEPS)
    check("caza props sin tipar", not r["ok"], r["detail"])

    # El falso rojo del dia 5, y el que mas caro sale: un valor por defecto con
    # parentesis cortaba la captura de parametros antes de la anotacion de tipo.
    # `ThreadList` estaba tipado y C4 lo suspendio en los tres intentos.
    con_defecto = {OUTPUTS[0]: (
        "export interface Props { threads: string[]; now?: Date }\n"
        "export function ThreadList({\n"
        "  threads,\n"
        "  now = new Date(),\n"
        "}: Props) { return <ul/>; }\n"
    )}
    r = check_idiomatic(con_defecto, OUTPUTS, DEPS)
    check("no suspende un componente tipado con defecto entre parentesis",
          r["ok"], r["detail"])

    r = check_idiomatic({OUTPUTS[0]: "const Row = ({ id = f() }) => null;"}, OUTPUTS, DEPS)
    check("y sigue cazando el mismo caso sin tipar", not r["ok"], r["detail"])

    # `const X = (algo)` no es un componente: sin `=>` detras no se juzga.
    r = check_idiomatic({OUTPUTS[0]: "const Total = (a + b);"}, OUTPUTS, DEPS)
    check("no confunde un parentesis cualquiera con un componente", r["ok"], r["detail"])


# -------------------------------------------------------- coste y fila del CSV

def test_metrics():
    print("\nCoste y CSV")

    # La aritmetica de F-011 con los numeros reales de SP-1, que estan en el CSV:
    # 18688 hit + 79 miss + 12563 out -> 0.003581, y en frio 0.006145. SP-1 se
    # pago con la tabla vieja (deepseek-chat), asi que la prueba fija esa tabla a
    # proposito en vez de heredar los defectos del modulo — si no, cada vez que
    # se actualice la tarifa vigente esta prueba historica se rompe sin motivo.
    old = (pricing.PRICE_IN_HIT, pricing.PRICE_IN_MISS, pricing.PRICE_OUT)
    pricing.PRICE_IN_HIT, pricing.PRICE_IN_MISS, pricing.PRICE_OUT = 0.0028, 0.14, 0.28
    try:
        real = pricing.cost_usd(18688, 79, 12563)
        frio = pricing.cost_usd_cold(18767, 12563)
    finally:
        pricing.PRICE_IN_HIT, pricing.PRICE_IN_MISS, pricing.PRICE_OUT = old
    check("reproduce el coste real de SP-1 con la tabla de entonces",
          round(real, 6) == 0.003581, round(real, 6))
    check("reproduce el equivalente en frio de SP-1 con la tabla de entonces",
          round(frio, 6) == 0.006145, round(frio, 6))
    check("y el cache hit del 99.58%", pricing.cache_hit_pct(18688, 18767) == 99.58)

    acc = {"tokens_in": 100, "tokens_out": 50, "cache_hit": 0, "cache_miss": 100,
           "calls": 1}
    rec = metrics.build_record(
        task_id="T", screen="MSG-01", model="m", attempt=1, acc=acc, seconds=60.0,
        finish_reason="stop", truncated_at=[], files=["b.tsx", "a.tsx"])
    check("el JSON trae cache_hit_pct como campo propio", "cache_hit_pct" in rec)
    check("y el equivalente en frio", "cost_usd_cold_equivalent" in rec)
    check("los ficheros van ordenados", rec["files"] == ["a.tsx", "b.tsx"])

    fila = metrics.csv_row(rec, "PASA")
    check("la fila tiene tantas columnas como la cabecera",
          len(fila) == len(metrics.COLUMNS), f"{len(fila)} vs {len(metrics.COLUMNS)}")
    check("el coste de la fila sale del JSON, no se recalcula",
          fila[metrics.COLUMNS.index("coste_usd")] == f"{rec['cost_usd']:.6f}")
    check("los ficheros multiples van con ';'",
          fila[metrics.COLUMNS.index("ficheros")] == "a.tsx;b.tsx")

    # F-129 · la corrida sale del JSON como todo lo demas (F-010: la fila se
    # deriva del registro), y `-` cuando no se dijo cual. Hasta el 30-ago no
    # existia esta columna y a que medicion pertenecia una fila solo se sabia
    # reconstruyendo commits — que es lo que costo descubrir F-121.
    check("sin --corrida la columna dice `-` y no se la inventa",
          fila[metrics.COLUMNS.index("corrida")] == "-")
    con = metrics.csv_row(dict(rec, corrida="remedicion-08"), "PASA")
    check("⚠ y con ella, la que dijo la corrida",
          con[metrics.COLUMNS.index("corrida")] == "remedicion-08")
    check("y `resultado` sigue siendo la ultima: una columna libre en medio es "
          "una trampa", metrics.COLUMNS[-1] == "resultado")

    # CLAUDE.md §6: ningun valor lleva coma. Una coma colada rompe tambien las
    # tres filas historicas, asi que se peta al escribir, no al leer.
    rec_malo = dict(rec, task="tarea, con coma")
    try:
        metrics._assert_no_commas(metrics.csv_row(rec_malo, "PASA"))
        check("peta si un valor lleva coma", False, "no peto")
    except metrics.CsvContractError:
        check("peta si un valor lleva coma", True)


def test_pricing_guard():
    print("\nF-010 · guardia de la tabla de precios")
    original = pricing.PRICE_OUT
    pricing.PRICE_OUT = 0.0
    try:
        pricing.check_prices()
        check("peta si un precio esta a cero", False, "no peto")
    except pricing.PriceTableError as e:
        check("peta si un precio esta a cero", True)
        check("y nombra el hallazgo", "F-010" in str(e))
    finally:
        pricing.PRICE_OUT = original


def test_pricing_date_guard():
    print("\nF-010 (una vuelta mas arriba) · caducidad de la tabla de precios")
    original = pricing.PRICE_TABLE_DATE
    try:
        pricing.PRICE_TABLE_DATE = str(
            datetime.date.today() - datetime.timedelta(days=100))
        aviso = pricing.check_prices()
        check("avisa (no peta) con una tabla de 100 dias", aviso is not None)
        check("el aviso nombra el hallazgo", bool(aviso) and "F-010" in aviso)

        pricing.PRICE_TABLE_DATE = str(
            datetime.date.today() - datetime.timedelta(days=10))
        check("no avisa con una tabla de 10 dias",
              pricing.check_prices() is None)
    finally:
        pricing.PRICE_TABLE_DATE = original


def test_parse():
    print("\nParseo de la respuesta del modelo")
    texto = ("bla\n===FILE: a.tsx===\n```tsx\nconst a = 1;\n```\n===ENDFILE===\n"
             "===FILE: b.css===\n.x{}\n===ENDFILE===")
    files = parse.parse_files(texto)
    check("saca los dos ficheros", sorted(files) == ["a.tsx", "b.css"])
    check("y quita la valla de markdown", files["a.tsx"] == "const a = 1;",
          repr(files["a.tsx"]))
    check("sin bloques, diccionario vacio", parse.parse_files("nada") == {})


def test_toolchain():
    """La unica prueba de este fichero que arranca un proceso, y esta aqui porque
    su ausencia costo la corrida del dia 5: `npm` en Windows es `npm.CMD`,
    `subprocess` con `shell=False` no aplica PATHEXT y los tres intentos se
    pagaron con C1 y C2 en rojo sin haber ejecutado un solo test."""
    print("\nCadena de herramientas de C1 y C2")

    check("resuelve npm a un ejecutable real", resolve("npm") != "npm", resolve("npm"))
    check("y deja en paz lo que no encuentra",
          resolve("estonoexiste-bw") == "estonoexiste-bw")

    code, out = run_cmd(["npm", "--version"], ROOT)
    check("npm --version corre desde el Test-runner", code == 0, out.strip()[:80])

    code, _ = run_cmd(["npx", "--version"], ROOT)
    check("npx --version tambien", code == 0)

    # La salida de vitest lleva ticks y diacriticos. Decodificada con cp1252, el
    # hilo lector de subprocess revienta, la salida se pierde y C2 queda ROJO sin
    # detalle: el feedback que vuelve al Coder es una cabecera vacia.
    code, out = run_cmd(["node", "-e", "console.log('\\u2713 Nordw\\u00e4lz L\\u0142')"], ROOT)
    check("la salida en UTF-8 sobrevive", code == 0 and "Nordwälz" in out, repr(out))


def test_e2e_real_va_contra_el_proyecto_aislado():
    """F-230. La suite e2e real se lanza por el script que apunta a `bearingworld-e2e`,
    no con `npx playwright test` a secas (que usaba el `app/.env` de produccion)."""
    print("\nEl e2e del arnes va contra bearingworld-e2e (F-230)")
    from ..graph.nodes import test_runner as tr

    vistos = []

    def falso(cmd, cwd):
        vistos.append(cmd)
        return 0, ""

    tr._correr_e2e(falso)
    check("con un runner inyectado el comando logico no cambia", vistos == [["npx", "playwright", "test"]], repr(vistos))
    check("⚠ el comando real es el script del proyecto aislado", tr.E2E_SCRIPT.endswith("run-e2e-against-e2e-project.mjs"))
    check("y ese script existe en app/", (tr.APP / tr.E2E_SCRIPT).is_file())
    env = tr._entorno_sin_color(["node", tr.E2E_SCRIPT])
    check("⚠ el script tampoco hereda NO_COLOR (lanza Playwright)", "NO_COLOR" not in env)


def test_playwright_no_hereda_no_color():
    """F-184. Playwright pone `FORCE_COLOR=1` a sus workers; si el arnes les deja
    `NO_COLOR=1` heredado, Node avisa en cada uno (y reinicia uno por test
    fallido). Eran 36 de las 49 lineas del feedback del reintento en ADMIN-02."""
    print("\nEl e2e no hereda NO_COLOR (F-184)")
    from ..graph.nodes import test_runner as tr

    pw = tr._entorno_sin_color(["npx", "playwright", "test"])
    check("⚠ el comando de Playwright NO lleva NO_COLOR", "NO_COLOR" not in pw, repr(pw.get("NO_COLOR")))
    check("y sigue con el color apagado por FORCE_COLOR", pw.get("FORCE_COLOR") == "0")
    for cmd in (["npx", "vitest", "run"], ["npm", "run", "typecheck"]):
        env = tr._entorno_sin_color(cmd)
        check(f"{' '.join(cmd[:2])}: conserva las dos, que si las necesita",
              env.get("NO_COLOR") == "1" and env.get("FORCE_COLOR") == "0")

    # Aunque el shell del que lance el arnes ya traiga NO_COLOR: no se hereda.
    previa = os.environ.get("NO_COLOR")
    os.environ["NO_COLOR"] = "1"
    try:
        check("⚠ ni aunque el entorno del que lanza ya lo traiga",
              "NO_COLOR" not in tr._entorno_sin_color(["npx", "playwright", "test"]))
    finally:
        if previa is None:
            os.environ.pop("NO_COLOR", None)
        else:
            os.environ["NO_COLOR"] = previa


def test_c2_paths():
    """Las rutas que C2 le pasa a vitest y a Playwright existen desde `app/`.

    Segunda vez en el mismo dia que un check se reporta ROJO sin haberse
    ejecutado: la tarea declara los tests con ruta de repo (`app/src/...`) y los
    dos procesos arrancan con `cwd=app/`, asi que vitest respondia "No test files
    found" y salia con 1. La rama del e2e lo hacia bien desde el dia 4 y la de
    unidad no, de modo que C2 no se habia ejecutado nunca.

    ⚠ **Los dos procesos ya no quieren lo mismo, y esta prueba llevaba desde el
    12-ago exigiendoselo a los dos.** `D-09-03(a)`, decidido por el PO ese dia,
    manda que Playwright corra la suite e2e ENTERA y sin rutas: LOGIN-01 salio
    4/4 verde colgando la suite completa porque su tarea no declaraba e2e y esa
    rama no se ejecutaba (F-070). El bucle de aqui pedia rutas a los dos, asi que
    esta prueba fallaba **siempre** desde el mismo dia de la decision — no se
    actualizo con ella, y una suite con un rojo fijo no avisa del siguiente.
    Ahora cada proceso se comprueba contra lo que se decidio para el: vitest con
    las rutas declaradas, Playwright sin ninguna."""
    print("\nC2 · las rutas llegan bien a los dos procesos")

    task = json.loads((ROOT / "harness" / "tasks" / "MSG-01.json").read_text(encoding="utf-8"))
    vistos = []

    def espia(cmd, cwd):
        vistos.append((cmd, cwd))
        return 0, ""

    _check_c2(task, espia)
    check("C2 lanza los dos procesos", len(vistos) == 2, vistos)

    por_programa = {cmd[1]: (cmd, cwd) for cmd, cwd in vistos}

    cmd, cwd = por_programa["vitest"]
    rutas = [a for a in cmd if a.endswith((".ts", ".tsx"))]
    check("`vitest` recibe las rutas declaradas y no cero",
          len(rutas) == len(task["acceptance"]["unit"]), cmd)
    for r in rutas:
        check(f"{r} existe desde {cwd.name}", (cwd / r).exists(), str(cwd / r))

    # La otra mitad de F-070: que nadie devuelva el e2e a correr por rutas.
    cmd, _ = por_programa["playwright"]
    check("⚠ `playwright` NO recibe rutas: corre la suite entera (D-09-03(a))",
          not [a for a in cmd if a.endswith((".ts", ".tsx"))], cmd)


def test_c2_no_cuenta_un_e2e_saltado():
    """F-166 · un e2e declarado que se salta NO es verde.

    ADMIN-01 salio 4/4 el 14-sep con los cuatro tests de su e2e saltados: fuera de
    CI, sin `E2E_OPERATOR_PASSWORD`, el `describe` entero hace `test.skip`, y
    Playwright sale con 0. C2 miraba el codigo de salida. Es F-015 otra vez."""
    print("\nF-166 · un e2e declarado que se salta no mira nada")

    task = json.loads((ROOT / "harness" / "tasks" / "ADMIN-01.json")
                      .read_text(encoding="utf-8"))

    # Salida con la forma del reporter `list` en Windows: `-` es saltado.
    saltada = (
        "Running 66 tests using 4 workers\n"
        "  ok   1 [setup] › e2e\\auth.setup.ts:9:1 › alpha inicia sesion\n"
        "  -    7 [chromium] › e2e\\admin-requests.spec.ts:63:3 › ADMIN-01 · cola de "
        "solicitudes real › pinta las tres solicitudes reales\n"
        "  -    8 [chromium] › e2e\\admin-requests.spec.ts:71:3 › ADMIN-01 · cola de "
        "solicitudes real › los correos son los de la siembra real\n"
        "  ok   9 [chromium] › e2e\\directory.spec.ts:70:3 › DIR-01 · directorio real "
        "› pinta las organizaciones de la base\n"
        "\n  2 skipped\n  64 passed (2.1m)\n")

    def runner_con(out):
        return lambda cmd, cwd: (0, out if cmd[1] == "playwright" else "")

    r = _check_c2(task, runner_con(saltada))
    check("⚠ exit 0 con el e2e declarado saltado NO es verde",
          not r["ok"] and r["estado"] == "inejecutable", r)
    check("y dice cuales se saltaron",
          "pinta las tres solicitudes reales" in r["detail"] and "2 test(s)" in r["detail"],
          r["detail"])

    # Un saltado de OTRO fichero no le toca a esta tarea.
    ajena = saltada.replace("admin-requests.spec.ts", "session.spec.ts")
    r = _check_c2(task, runner_con(ajena))
    check("un saltado en un e2e NO declarado no cambia el verde de la tarea",
          r["ok"] and r["estado"] == "verde", r)

    # La salida de CI (sin saltados) sigue en verde.
    limpia = saltada.replace("  -    7", "  ok   7").replace("  -    8", "  ok   8") \
                    .replace("  2 skipped\n", "")
    r = _check_c2(task, runner_con(limpia))
    check("sin saltados, verde como siempre", r["ok"] and r["estado"] == "verde", r)

    # Cerradura: el resumen cuenta saltados que no se pueden leer uno por uno.
    ilegible = limpia.replace("  64 passed", "  2 skipped\n  64 passed")
    r = _check_c2(task, runner_con(ilegible))
    check("⚠ si playwright dice 2 saltados y no se lee ninguno, tampoco es verde",
          not r["ok"] and r["estado"] == "inejecutable", r)


def test_prompt_inputs():
    """Todo input declarado en la tarea tiene que llegar al prompt.

    El dia 5, `data_layer` estaba en el JSON de la tarea con una nota que decia
    *"el Coder los importa, no los reescribe"* — y `build_system` no lo leia. El
    Coder reinvento `ThreadSummary` entera porque nunca la vio. Un input declarado
    y no entregado es una adivinanza disfrazada de contrato, y ninguno de los
    cuatro checks lo puede detectar: castigan al Coder por no usar lo que no
    recibio."""
    print("\nEl prompt entrega todos los inputs declarados")

    task = json.loads((ROOT / "harness" / "tasks" / "MSG-01.json").read_text(encoding="utf-8"))
    system = build_system(task)

    for clave, valor in task["inputs"].items():
        if clave.startswith("_") or not isinstance(valor, str):
            continue
        firma = (ROOT / valor).read_text(encoding="utf-8").strip()[:200]
        check(f"el prompt lleva `{clave}`", firma in system, valor)

    # Y el API publico, que es la desviacion del dia 5 sobre el formato: si se
    # declara y no se entrega, el Coder vuelve a adivinar los nombres de prop.
    for ruta, firma in (task.get("component_api") or {}).items():
        if ruta.startswith("_"):
            continue
        check(f"el prompt lleva el API de {pathlib.PurePosixPath(ruta).name}",
              firma in system, ruta)


def test_ansi_no_llega_al_modelo():
    """F-068 · ni un codigo de color en lo que se le manda al Coder.

    ⚠ **El caso que importa es el de EN MEDIO: la secuencia SIN su ESC delante.**
    La salida de vitest llegaba con el byte 0x1B ya perdido y el resto intacto
    —`[36m`, `[1m`, `[0m`—, asi que un patron `\\x1b\\[[0-9;]*m` de manual la
    dejaba pasar entera. Medido: 72 secuencias en el feedback del intento 1 de
    VND-01 y 70 en el del 2.

    Y no era cosmetico. El intento 3 escribio `import type { SentOffer, [1m, [0m
    } from '...'` y el fichero dejo de parsear: **el intento 3 salio peor que el
    1**, que solo tenia errores de tipo.

    La tercera comprobacion es la que hace que esta prueba valga: **un texto
    normal no se toca**. Un limpiador que se coma corchetes legitimos romperia
    los mensajes de `tsc`, que van llenos de `Type '...'` y de indices."""
    print("\nF-068 · el feedback no lleva codigos de color")

    con_esc = "\x1b[36mFAIL\x1b[39m src/App.tsx"
    sin_esc = "[36mFAIL[39m src/App.tsx"          # el caso real, y el que se colaba
    limpio = "src/App.tsx(1,53): error TS1003: Identifier expected."

    check("limpia la secuencia con ESC", strip_ansi(con_esc) == "FAIL src/App.tsx",
          strip_ansi(con_esc))
    check("⚠ limpia la secuencia SIN ESC, que es la que llegaba de verdad",
          strip_ansi(sin_esc) == "FAIL src/App.tsx", strip_ansi(sin_esc))
    check("no toca un texto sin color", strip_ansi(limpio) == limpio, strip_ansi(limpio))

    # El caso exacto que rompio VND-01, de punta a punta.
    roto = "import type { SentOffer, SortColumn, [1m, [0m } from './x';"
    check("el import de VND-01 sale sin los codigos",
          "[1m" not in strip_ansi(roto) and "[0m" not in strip_ansi(roto))

    # Y la frontera: `_finish` es lo ultimo antes del modelo.
    salida = _finish({"attempt": 1},
                     [{"id": "C1", "ok": False, "detail": sin_esc}])
    check("y el feedback que sale del nodo tampoco los lleva",
          "[36m" not in salida["feedback"] and "[39m" not in salida["feedback"],
          salida["feedback"])


def test_reintento_ensena_el_artefacto():
    """F-064 · el reintento tiene que enseñarle al Coder el codigo que escribio.

    Hasta el 12-ago el reintento se armaba con DOS mensajes —la tarea, identica a
    la del intento 1, y la salida cruda de los checks— **sin un turno de asistente
    con el artefacto anterior**. Al modelo se le mandaba
    `ThreadHistory.tsx(136,61): error TS2375` sobre un fichero que no estaba
    viendo, y se le pedia regenerar los ocho desde cero.

    Tres conclusiones sobre el modelo se midieron asi: F-036, la corrida 2 de
    SRCH-01 y la mitad de F-059.

    Las dos comprobaciones van juntas a proposito: **en el intento 1 NO puede
    haber turno de asistente**. Si lo hubiera, el primer intento dejaria de ser
    una pagina en blanco y la corrida no mediria lo que dice medir."""
    print("\nF-064 · el reintento lleva el artefacto anterior")

    task = json.loads((ROOT / "harness" / "tasks" / "MSG-01.json").read_text(encoding="utf-8"))
    anterior = {"app/src/screens/messages/ThreadList.tsx": "export function X() { return null; }"}

    primero = build_messages(task, files={}, feedback="")
    check("el intento 1 va sin turno de asistente",
          [m["role"] for m in primero] == ["system", "user"],
          str([m["role"] for m in primero]))

    reintento = build_messages(task, files=anterior, feedback="### C1 ROJO\nerror TS2322")
    roles = [m["role"] for m in reintento]
    check("⚠ el reintento SI lo lleva", roles == ["system", "assistant", "user"], str(roles))

    asistente = next(m["content"] for m in reintento if m["role"] == "assistant")
    check("y lleva el contenido del fichero, no solo su ruta",
          "export function X()" in asistente)
    check("en el mismo formato ===FILE:=== que se le exige de salida",
          "===FILE: app/src/screens/messages/ThreadList.tsx===" in asistente
          and "===ENDFILE===" in asistente)

    usuario = next(m["content"] for m in reintento if m["role"] == "user")
    check("y el feedback sigue yendo crudo en el turno de usuario",
          "error TS2322" in usuario)


def test_metricas_guardan_el_artefacto():
    """B-010 · el JSON del intento guarda el CONTENIDO, no solo las rutas.

    Sin esto solo sobrevive en disco el artefacto del ultimo intento, que en una
    corrida escalada es el peor de los tres. El 12-ago costo no poder leer el
    intento 1 de VND-01 despues de haberlo pagado — y era el unico que el bucle
    roto no distorsionaba."""
    print("\nB-010 · el JSON del intento guarda el artefacto")

    acc = {"tokens_in": 100, "tokens_out": 50, "cache_hit": 0, "cache_miss": 100, "calls": 1}
    rec = metrics.build_record(
        task_id="T", screen="T", model="m", attempt=1, acc=acc, seconds=1.0,
        finish_reason="stop", truncated_at=None,
        files=["a.tsx"], sources={"a.tsx": "contenido real"})

    check("`files` sigue siendo la lista de rutas (es lo que va al CSV)",
          rec["files"] == ["a.tsx"], str(rec["files"]))
    check("⚠ y `sources` lleva el contenido",
          rec["sources"] == {"a.tsx": "contenido real"}, str(rec.get("sources")))


TAREA_C1 = {"acceptance": {"unit": ["app/src/screens/messages/ThreadList.test.tsx"]}}


def test_estado_de_check():
    """F-033 · `rojo` e `inejecutable` dejan de ser la misma casilla.

    Los dos casos de abajo son REALES y estan guardados en
    `harness/metrics/MSG-01/`. En el CSV del dia 5 se escribieron identicos:

      corrida-01 · `npm run typecheck (exit 127)` — npm fuera del PATH
      corrida-02 · `vitest (exit 1)` + "No test files found" — rutas sin rebajar

    En ninguno de los dos el arnes miro el artefacto, y los dos se leian como
    "el Coder fallo". El tercero es un fallo de verdad y tiene que seguir
    contando como tal.

    ⚠ El de en medio es el que justifica que esto no se deduzca del codigo de
    salida: sale con **1**, igual que un test que falla de verdad."""
    print("\nF-033 · rojo e inejecutable no son lo mismo")

    def runner_fijo(code, out):
        return lambda cmd, cwd: (code, out)

    c1 = _check_c1(TAREA_C1, runner_fijo(127, "'npm' no se reconoce como un comando"))
    check("npm fuera del PATH -> INEJECUTABLE", c1["estado"] == "inejecutable", c1["estado"])
    check("y sigue contando como fallo para decidir (F-015)", c1["ok"] is False)

    task = {"acceptance": {"unit": ["app/src/screens/messages/ThreadList.test.tsx"]}}
    c2 = _check_c2(task, runner_fijo(1, "No test files found, exiting with code 1"))
    check("⚠ 'No test files found' con exit 1 -> INEJECUTABLE",
          c2["estado"] == "inejecutable", c2["estado"])

    c2b = _check_c2(task, runner_fijo(1, "FAIL  Thread.test.tsx > expected 2 to be 3"))
    check("un test que falla de verdad -> ROJO", c2b["estado"] == "rojo", c2b["estado"])

    sin_contrato = _check_c2({"acceptance": {}}, runner_fijo(0, ""))
    check("una tarea sin tests declarados -> INEJECUTABLE",
          sin_contrato["estado"] == "inejecutable", sin_contrato["estado"])

    c1v = _check_c1(TAREA_C1, runner_fijo(0, "ok"))
    check("y lo verde sigue siendo verde", c1v["estado"] == "verde" and c1v["ok"])

    # La columna del CSV y el texto de `resultado`, que es lo que alguien lee.
    checks = [
        {"id": "C1", "ok": False, "estado": "inejecutable", "detail": "exit 127"},
        {"id": "C2", "ok": False, "estado": "rojo", "detail": "falla de verdad"},
        {"id": "C3", "ok": True, "estado": "verde", "detail": ""},
    ]
    check("la columna nueva lista los ciegos",
          metrics.inexecutables(checks) == ["C1"], str(metrics.inexecutables(checks)))

    texto = metrics.resultado_from_checks(checks, escalated=False)
    check("y `resultado` los nombra APARTE de los rojos",
          "INEJECUTABLE: C1" in texto and "rojo: C2" in texto, texto)
    check("un check ciego no se cuenta como rojo del modelo",
          "rojo: C1" not in texto, texto)

    check("`checks_inejecutables` es columna propia del CSV",
          "checks_inejecutables" in metrics.COLUMNS and
          metrics.COLUMNS.index("checks_inejecutables") < metrics.COLUMNS.index("resultado"))


def test_el_feedback_no_esconde_fallos():
    """F-114 · el Coder tiene que enterarse de CUANTOS fallos hay, no solo del ultimo.

    Es la respuesta a F-112, y hasta el 28-ago se leia como un limite del modelo:
    el bucle arreglado (B-008/B-009) sacaba adelante PANEL-01 y VND-01 y no
    SRCH-01 ni MSG-01. La diferencia no estaba en las pantallas — estaba en el
    numero de fallos:

      PANEL-01 · 1 test rojo  -> cabe entero en las 40 lineas -> converge
      VND-01   · 1 de 27      -> cabe entero                  -> converge
      MSG-01   · 6 rojos      -> el recorte solo enseña [4/6], [5/6] y [6/6]
      SRCH-01  · 13 rojos     -> el recorte solo enseña [12/13] y [13/13]

    En SRCH-01 los dos que se veian decian `sendInquiries` llamado **0** veces:
    sintomas de algo que reventaba once fallos mas arriba y que el Coder no vio
    en ninguno de los tres intentos. Un canal de feedback cuyo contenido depende
    del tamaño de la salida no mide al modelo.

    Los dos bloques de abajo son la salida REAL de esa corrida, recuperada de las
    transcripciones porque los JSON por intento se perdieron (F-115)."""
    print("\nF-114 · el feedback lleva el inventario, no solo el recorte")

    def runner_fijo(code, out):
        return lambda cmd, cwd: (code, out)

    # 13 fallos, y las cabeceras de los 11 primeros lejos del final.
    relleno = "\n".join(f"    linea de ruido {i}" for i in range(60))
    vitest = "\n".join([
        " FAIL  src/screens/search/SearchResults.test.tsx > SRCH-01 · carga de datos > busca con mi organizacion",
        relleno,
        " FAIL  src/screens/search/SearchResults.test.tsx > SRCH-01 · Consultar seleccionados > la seleccion se limpia despues de enviar",
        "⎯⎯⎯[12/13]⎯",
        " FAIL  src/screens/search/SearchResults.test.tsx > SRCH-01 · Consultar seleccionados > dos clics seguidos no mandan dos tandas",
        'AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times',
        "⎯⎯⎯[13/13]⎯",
    ])
    task = {"acceptance": {"unit": ["app/src/screens/messages/ThreadList.test.tsx"]}}
    c2 = _check_c2(task, runner_fijo(1, vitest))
    d = c2["detail"]

    check("dice cuantos fallos hay en total", "13 fallo(s) en total" in d, d[:120])
    check("⚠ y nombra el primero, que el recorte de 40 lineas se comia",
          "SRCH-01 · carga de datos" in d)
    check("sin perder el ultimo, que es el que trae el detalle",
          "dos clics seguidos no mandan dos tandas" in d)
    check("ni el detalle en si", "but got 0 times" in d)

    # tsc: el recorte SI funcionaba aqui, y el inventario no puede estropearlo.
    tsc = "\n".join([
        "src/screens/messages/ThreadList.tsx(7,3): error TS2322: Type 'string | undefined' is not assignable to type 'string'.",
        relleno,
        "src/screens/messages/ThreadList.tsx(11,3): error TS2322: Type 'string | undefined' is not assignable to type 'string'.",
    ])
    c1 = _check_c1(TAREA_C1, runner_fijo(2, tsc))
    check("con tsc lista los errores de los dos extremos",
          "ThreadList.tsx(7,3)" in c1["detail"] and "ThreadList.tsx(11,3)" in c1["detail"])

    # Y la salida que no reconoce: recorte a secas, sin cabecera que mienta.
    c1x = _check_c1(TAREA_C1, runner_fijo(2, "algo peto y no se parece a nada conocido"))
    check("una salida irreconocible no se adorna con un inventario vacio",
          "fallo(s) en total" not in c1x["detail"], c1x["detail"])
    check("y el recorte sigue estando", "algo peto" in c1x["detail"])


def test_fuera_de_contrato_no_puntua():
    """B-011 / F-116 · lo que la tarea no pide no puede puntuar contra el Coder.

    `Messages.test.tsx` tenía dentro dos `describe` rotulados *«FUERA del
    contrato del arnés»* —Realtime y el cableado a MSG-02, cinco tests— y C2
    corría el fichero entero. En la corrida del 28-ago **tres de los seis rojos
    de MSG-01 eran esos**, y encima los que dominaban el recorte del feedback
    (F-114): lo último que se le pedía arreglar era lo único que su tarea no le
    manda construir. `MSG-01.json` no menciona realtime en ninguna parte.

    Opción (b) del PO: la frontera pasa a ser un fichero, no una cadena de texto
    dentro de un nombre de test. Esta prueba la fija por los tres sitios por los
    que se puede deshacer sin querer.

    ⚠ La tercera es la que de verdad importa. `test_c2_paths` demostró que una
    decisión sin prueba que la fije dura hasta el primer despiste: se decidió el
    12-ago y el test se quedó dieciséis días en rojo sin que nadie lo notara."""
    print("\nB-011 · lo fuera de contrato no puntua en el arnes")

    # Un suelo, no un numero exacto: la lista crece cuando la medicion descubre
    # otro sitio donde el arnes cobraba lo que nadie encargo. Ya paso el mismo
    # dia -- `SearchResults.vera.*` se sumo tras la remedicion (F-118).
    fuera = sorted((ROOT / "app" / "src").rglob("*.fuera-de-contrato.test.tsx"))
    check("existen los ficheros fuera de contrato", len(fuera) >= 2,
          str([f.name for f in fuera]))

    # 1 · Ninguna tarea los declara como contrato de aceptación (C2).
    declarados = set()
    for t in (ROOT / "harness" / "tasks").glob("*.json"):
        tarea = json.loads(t.read_text(encoding="utf-8"))
        declarados |= set((tarea.get("acceptance") or {}).get("unit") or [])
    check("⚠ ninguna tarea declara un fichero fuera de contrato en acceptance.unit",
          not [d for d in declarados if "fuera-de-contrato" in d], str(declarados))

    # 2 · Y ya no queda ningún rótulo suelto en el NOMBRE de un bloque de un
    # fichero que sí se mide. Se mira `describe(`/`it(` y no el fichero entero a
    # propósito: la nota que explica por qué se partieron cita el rótulo, y una
    # prueba que prohíba nombrar el problema deja el fichero sin memoria.
    rotulo = re.compile(r"^\s*(?:describe|it)\(\s*['\"`].*FUERA del contrato", re.M)
    con_rotulo = [
        p.name for p in (ROOT / "app" / "src").rglob("*.test.tsx")
        if "fuera-de-contrato" not in p.name
        and rotulo.search(p.read_text(encoding="utf-8"))
    ]
    check("⚠ ningun fichero medido lleva ya un describe rotulado a mano",
          not con_rotulo, str(con_rotulo))

    # 3 · Y C1 mide con la config del arnés, no con la del producto.
    vistos = []
    _check_c1(TAREA_C1, lambda cmd, cwd: (vistos.append(cmd), (0, ""))[1])
    check("C1 lanza typecheck y una suite", len(vistos) == 2, str(vistos))
    check("⚠ y la suite es `test:arnes`, no `npm test`",
          vistos[-1][:3] == ["npm", "run", "test:arnes"], str(vistos[-1]))

    arnes = ROOT / "app" / "vitest.config.arnes.ts"
    check("`vitest.config.arnes.ts` existe y excluye el patron",
          arnes.exists() and "fuera-de-contrato" in arnes.read_text(encoding="utf-8"))

    # Y la otra mitad: el producto NO recorta. Si alguien mueve la exclusion al
    # config por defecto, la CI perderia esos tests en silencio.
    base = (ROOT / "app" / "vitest.config.ts").read_text(encoding="utf-8")
    en_exclude = base.split("exclude:")[1].split("]")[0] if "exclude:" in base else ""
    check("⚠ y `vitest.config.ts` NO los excluye: la CI mide el producto entero",
          "fuera-de-contrato" not in en_exclude, en_exclude.strip())


def test_c1_solo_corre_los_unitarios_de_la_tarea():
    """F-298 · C1 corre los unitarios de la tarea, no la suite entera (PO, 9-dic).

    INV-08 escalo con 52 rojos de C1 que eran todos del contrato en rojo de
    OPER-CIRCULOS, commiteado antes. Con la suite entera, dos contratos en rojo
    en el arbol hacen imposible un verde."""
    print("\nF-298 · C1 solo corre los unitarios de la tarea")
    vistos = []
    corre = lambda cmd, cwd: (vistos.append(cmd), (0, ""))[1]

    tarea = {"acceptance": {"unit": ["app/src/screens/a/A.test.tsx",
                                     "app/src/screens/b/B.test.tsx"]}}
    c1 = _check_c1(tarea, corre)
    check("primero el typecheck del proyecto entero",
          vistos[0] == ["npm", "run", "typecheck"], str(vistos[0]))
    check("⚠ despues SOLO los ficheros de la tarea, rebajados a app/",
          vistos[1] == ["npm", "run", "test:arnes", "--",
                        str(pathlib.Path("src/screens/a/A.test.tsx")),
                        str(pathlib.Path("src/screens/b/B.test.tsx"))], str(vistos[1]))
    check("y en verde", c1["ok"] and c1["estado"] == "verde", c1["detail"])

    vistos.clear()
    c1n = _check_c1({"acceptance": {"e2e": ["app/e2e/x.spec.ts"]}}, corre)
    check("sin unitarios declarados: solo typecheck, y nunca la suite entera",
          vistos == [["npm", "run", "typecheck"]], str(vistos))
    check("y lo dice", "no declara unitarios" in c1n["detail"], c1n["detail"])


def test_important_no_es_un_import():
    """F-117 · C4 leía `!important` como un `import` y cobraba la diferencia.

    El patrón de dependencias nuevas no tenía frontera de palabra y se aplicaba a
    todos los ficheros. `!important` contiene `import`, y `[^'"]*` cruza saltos de
    línea: así que un `!important` emparejaba con la primera cadena entrecomillada
    que hubiera después, aunque estuviera 160 líneas más abajo.

    Los dos CSS de abajo son los de la remedición de SRCH-01 del 28-ago, reducidos
    a lo que hacía falta para dispararlo. Costaron un `1/4` que debía ser `2/4`, y
    con un mensaje que suena a defecto real: *"Solo lo que ya está en
    package.json"*. Es F-033 por enésima vez — un rojo del arnés cobrado como rojo
    del Coder."""
    print("\nF-117 · `!important` no es un `import`")

    salidas = ["a.tsx", "a.module.css"]

    css = ("\n".join([
        ".th { padding: 10px 8px !important; }",
        *["  /* relleno */" for _ in range(40)],
        ".cellFav[aria-pressed='true'] .favStar { opacity: 1; }",
    ]))
    r = check_idiomatic({"a.module.css": css}, salidas, DEPS)
    check("⚠ un `!important` seguido de una cadena ya no inventa una dependencia",
          r["ok"], r["detail"])

    css2 = ".sortAsc::after { content: ' ↑' !important; }"
    r = check_idiomatic({"a.module.css": css2}, salidas, DEPS)
    check("ni un `content:` con comillas", r["ok"], r["detail"])

    # Y lo que SI tiene que seguir cazando, que es de lo que va el check.
    r = check_idiomatic({"a.tsx": "import { z } from 'zod';\n"}, salidas, DEPS)
    check("una dependencia nueva de verdad sigue en rojo", not r["ok"])
    check("y dice cual", "`zod`" in r["detail"], r["detail"])

    r = check_idiomatic({"a.tsx": "import { useState } from 'react';\n"}, salidas, DEPS)
    check("una que ya esta en package.json no", r["ok"], r["detail"])

    # La trampa del arreglo: `!important` dentro de un .tsx (un style inline) no
    # puede volver a colarse por el otro lado.
    tsx = "const s = { color: 'red' };\n// x !important\nconst t = 'hola';\n"
    r = check_idiomatic({"a.tsx": tsx}, salidas, DEPS)
    check("⚠ y `!important` dentro de un .tsx tampoco lo dispara", r["ok"], r["detail"])

    # F-236 · el mismo error en español: «importante» en el texto de un JSX,
    # seguido de un `{' '}`. Reducido de la corrida 01 de REG-05 (6-oct), que
    # salió con *"dependencia nueva ` `"* y el Coder lo esquivó escribiendo
    # `impo{'r'}tante`.
    tsx = ("export function A() {\n  return (<div><h1>una cosa importante</h1>\n"
           "    <p><strong>Anota.</strong>{' '}No podemos.</p></div>);\n}\n")
    r = check_idiomatic({"a.tsx": tsx}, salidas, DEPS)
    check("⚠ F-236 · «importante» en un JSX no es un `import`", r["ok"], r["detail"])

    # INV-08 (7-dic) · un data-testid acabado en «-import» tiene frontera a los dos
    # lados y emparejaba con la siguiente cadena: *"dependencia nueva `tariff-table`"*.
    tsx = ('export function A() {\n  return (<div><button data-testid="tariff-import">x</button>\n'
           '    <table data-testid="tariff-table" /></div>);\n}\n')
    r = check_idiomatic({"a.tsx": tsx}, salidas, DEPS)
    check("⚠ INV-08 · `data-testid=\"tariff-import\"` no es un `import`", r["ok"], r["detail"])

    tsx = "import {\n  a,\n  b,\n} from 'zod3';\nexport { c } from 'zod4';\n"
    r = check_idiomatic({"a.tsx": tsx}, salidas, DEPS)
    check("y un import de varias lineas y un re-export siguen cazando", not r["ok"]
          and "`zod3`" in r["detail"] and "`zod4`" in r["detail"], r["detail"])

    r = check_idiomatic({"a.tsx": "import 'zod';\nconst m = import('zod2');\n"}, salidas, DEPS)
    check("y `import 'x'` e `import('x')` siguen cazando", not r["ok"]
          and "`zod`" in r["detail"] and "`zod2`" in r["detail"], r["detail"])


def test_transporte_no_gasta_intento():
    """F-119 · lo que falla por debajo del modelo no gasta intento del modelo.

    El 28-ago la remedición perdió dos de cuatro tareas sin dejar una sola fila:
    `MSG-01` murió con `ConnectionResetError [WinError 10054]` en el intento 1 y
    se llevó la corrida entera; `VND-01` se quedó **tres horas** colgada en la
    primera llamada con el log a cero bytes, porque el timeout era de 1800 s por
    llamada y media hora de silencio era comportamiento nominal.

    Es el criterio de F-005 aplicado un piso más abajo: allí el truncado no
    gastaba intento porque era bug del arnés; aquí un corte de conexión tampoco,
    porque el modelo no llegó a contestar.

    ⚠ La segunda comprobación es la que evita el arreglo ingenuo: **un HTTP 4xx
    NO se reintenta.** Eso sí es una respuesta —una clave mala, un modelo que no
    existe— y reintentarla tres veces es gastar tiempo sin cambiar nada."""
    print("\nF-119 · un corte de conexion no es un intento del modelo")

    check("el timeout por llamada ya no es media hora",
          llm.TIMEOUT <= 300, f"{llm.TIMEOUT}s")

    reset = ConnectionResetError(10054, "forzada la interrupcion")
    check("⚠ un ConnectionResetError cuenta como transporte",
          llm._es_de_transporte(reset))
    check("y un timeout de socket tambien",
          llm._es_de_transporte(TimeoutError("agotado")))

    http = urllib.error.HTTPError("u", 401, "Unauthorized", {}, None)
    check("⚠ pero un HTTP 401 NO: es una respuesta, no un corte",
          not llm._es_de_transporte(http))

    # El bucle: dos cortes y a la tercera contesta. Una sola llamada al final.
    vueltas = []
    esperas = []

    class _Resp:
        def read(self): return b'{"ok": 1}'
        def __enter__(self): return io.BytesIO(b'{"ok": 1}')
        def __exit__(self, *a): return False

    def urlopen_falso(req, timeout=None):
        vueltas.append(timeout)
        if len(vueltas) < 3:
            raise ConnectionResetError(10054, "forzada la interrupcion")
        return _Resp()

    original_open, original_sleep = llm.urllib.request.urlopen, llm.time.sleep
    llm.urllib.request.urlopen = urlopen_falso
    llm.time.sleep = esperas.append
    os.environ.setdefault("DEEPSEEK_API_KEY", "de-mentira")
    try:
        data, _ = llm.call([{"role": "user", "content": "x"}], 10)
    finally:
        llm.urllib.request.urlopen, llm.time.sleep = original_open, original_sleep

    check("reintenta el corte y acaba contestando", data == {"ok": 1}, str(data))
    check("hicieron falta tres vueltas", len(vueltas) == 3, str(len(vueltas)))
    check("con espera creciente entre medias", esperas == [5, 20], str(esperas))
    check("y el timeout que se pasa es el nuevo",
          set(vueltas) == {llm.TIMEOUT}, str(vueltas))


def test_dos_corridas_no_caben_a_la_vez():
    """F-121 · dos corridas sobre el mismo `app/src` y ninguna se entera.

    El 29-ago se midieron tres tareas dos veces en paralelo sin querer: un script
    de tanda se quedó huérfano —matar el proceso que lanza la corrida no mata al
    `python` del grafo, y matar ese `python` deja al bucle de `bash` seguir con
    la tarea siguiente— y se lanzó otra tanda encima. Durante 17 minutos las dos
    hicieron `git checkout -- app/src` mientras la otra tenía al Coder
    escribiendo ahí.

    ⚠ **Ninguna de las dos dio error.** Salieron veredictos, filas de CSV y
    commits con toda la pinta de una medición, y se descubrió reconstruyendo la
    secuencia por las marcas de tiempo de los commits. Es la peor forma del fallo
    que persigue este arnés entero: no un rojo mal atribuido, sino un número que
    no mide lo que dice.

    La última comprobación es la que importa de verdad: **el cerrojo se suelta
    aunque la corrida reviente.** Un cerrojo que sobrevive a su dueño convierte
    un fallo de red en un bloqueo permanente, y eso lo arregla alguien borrando
    ficheros a mano — que es como se pierden las mediciones."""
    print("\nF-121 · dos corridas no caben en el mismo arbol")

    from ..graph import run as runner

    assert not runner.CERROJO.exists(), "hay una corrida de verdad en curso"
    try:
        runner.tomar_cerrojo()
        check("el cerrojo queda puesto", runner.CERROJO.exists())
        check("y dice quien lo tiene",
              str(os.getpid()) in runner.CERROJO.read_text(encoding="utf-8"))

        codigo = None
        try:
            runner.tomar_cerrojo()
        except SystemExit as e:
            codigo = e.code
        check("⚠ una segunda corrida NO arranca", codigo == 3, str(codigo))
    finally:
        runner.soltar_cerrojo()

    check("y al soltarlo la siguiente puede", not runner.CERROJO.exists())

    # Que se suelte aunque la corrida reviente: `soltar_cerrojo` va en `finally`.
    #
    # ⚠ Y por los DOS caminos que no son el feliz, no solo por uno. Desde F-122
    # hay dos formas de que esta corrida acabe sin llegar al final del grafo —una
    # excepcion, que si pasa por el `finally`, y el plazo de pared, que sale con
    # `os._exit` y NO pasa por el— y las dos tienen que soltar el cerrojo. Es
    # literalmente el fallo de F-124: dos arreglos correctos por separado que
    # juntos dejaban el cerrojo puesto para siempre.
    fuente = pathlib.Path(runner.__file__).read_text(encoding="utf-8")
    cuerpo = fuente.split("tomar_cerrojo()             #")[1]
    tras_finally = cuerpo.split("finally:")[1] if "finally:" in cuerpo else ""
    check("⚠ se suelta en un `finally`, no en el camino feliz",
          "soltar_cerrojo()" in tras_finally.split("for fila in record_metrics")[0])
    check("⚠ y tambien al vencer el plazo, que no pasa por el `finally` (F-122)",
          "soltar_cerrojo()" in
          cuerpo.split("def al_vencer")[1].split("reloj = RelojDePared")[0])

    check("y el cerrojo esta en .gitignore: es estado de corrida, no del repo",
          "harness/.corrida-en-curso" in
          (ROOT / ".gitignore").read_text(encoding="utf-8"))

    # ⚠ F-124 · y el caso que el `finally` NO cubre, que es el que paso de verdad:
    # el plazo de pared de F-122 mata con KILL, un KILL no se puede capturar, y el
    # cerrojo se queda puesto para siempre. Los dos arreglos se peleaban.
    check("un pid imposible se ve como muerto", not runner._pid_vivo(999_999_998))
    check("y el propio proceso se ve como vivo", runner._pid_vivo(os.getpid()))

    runner.CERROJO.write_text("pid 999999998 · 2026-08-29 10:30:35 · huerfano\n",
                              encoding="utf-8")
    try:
        runner.tomar_cerrojo()
        check("⚠ un cerrojo cuyo dueño ya no existe caduca solo y no bloquea",
              runner.CERROJO.exists() and
              str(os.getpid()) in runner.CERROJO.read_text(encoding="utf-8"))
    except SystemExit:
        check("⚠ un cerrojo cuyo dueño ya no existe caduca solo y no bloquea", False,
              "bloqueo con un dueño muerto")
    finally:
        runner.soltar_cerrojo()


def test_el_plazo_de_pared_no_tira_lo_pagado():
    """F-122 · el plazo vive DENTRO del proceso y lo medido sobrevive al corte.

    Dos plazos anteriores no valieron. El `urlopen(timeout=300)` de F-119 acota
    cada operacion de socket y no la llamada entera: el 29-ago `SRCH-01` estuvo
    **nueve horas** parada con ese codigo puesto —2,3 s de CPU en nueve horas— y
    el timeout no se disparo nunca. El `timeout --signal=KILL 25m` de fuera si
    corto, pero **tarde** —34m45s reales— y **se llevo por delante los intentos
    1 y 2, completos y pagados**, porque `record_metrics()` corria al final del
    grafo.

    Las dos mitades que se comprueban aqui son exactamente esas dos:

      1. **Que el reloj corra aunque el hilo principal este bloqueado.** Es lo
         unico que hacia falta y lo que ninguno de los dos anteriores daba: como
         el cuelgue es de E/S, Python suelta el GIL y el hilo del reloj sigue
         contando. Se comprueba en un subproceso de verdad —el reloj sale con
         `os._exit`, asi que no se puede probar dentro de este— con el principal
         durmiendo 30 s y un plazo de 0,3.
      2. **Que un intento terminado este en disco antes de que la corrida acabe.**
         Sin esto el plazo solo cambia un cuelgue por una perdida total de datos,
         que es mejor pero no es lo correcto."""
    print("\nF-122 · el plazo de pared, y que lo pagado no se tire")

    import subprocess
    import tempfile

    from ..graph import run as runner

    # -- 1. el reloj vence con el hilo principal bloqueado, y sale con su codigo
    guion = (
        "import sys, time\n"
        f"sys.path.insert(0, {str(ROOT)!r})\n"
        "from harness.graph.run import RelojDePared\n"
        "def al_vencer(paso, esperado):\n"
        "    print('VOLCADO:' + paso)\n"
        "r = RelojDePared(0.3, al_vencer)\n"
        "r.arrancar('intento 1 · llamada al modelo')\n"
        "time.sleep(30)\n"                 # el cuelgue: bloqueado, no trabajando
        "print('NO DEBERIA LLEGAR AQUI')\n"
    )
    t0 = time.time()
    p = subprocess.run([sys.executable, "-c", guion], capture_output=True,
                       text=True, timeout=60)
    tardo = time.time() - t0
    check("⚠ el reloj vence con el hilo principal bloqueado en un `sleep`",
          tardo < 20, f"tardo {tardo:.1f}s de los 30 del sleep")
    check("y mata el proceso con su propio codigo de salida",
          p.returncode == runner.SALIDA_POR_PLAZO,
          f"salio {p.returncode}, esperaba {runner.SALIDA_POR_PLAZO}")
    check("volcando antes de morir, y diciendo que paso se colgo",
          "VOLCADO:intento 1" in p.stdout, p.stdout.strip()[-120:])
    check("y no sigue por el camino feliz",
          "NO DEBERIA LLEGAR AQUI" not in p.stdout)

    # -- 2. lo pagado esta en disco antes de que la corrida termine
    def registro(n, con_checks):
        r = metrics.build_record(
            task_id="T-01", screen="T-01", model="m", attempt=n,
            acc={"tokens_in": 100, "tokens_out": 50, "cache_hit": 0,
                 "cache_miss": 100, "calls": 1},
            seconds=60.0, finish_reason="stop", truncated_at=[], files=["a.tsx"])
        if con_checks:
            r["checks"] = [{"id": "C1", "ok": False, "detail": "x"},
                           {"id": "C2", "ok": True, "detail": ""}]
        return r

    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        csv_tmp = tmp / "m.csv"
        csv_tmp.write_text(",".join(metrics.COLUMNS) + "\n", encoding="utf-8")
        volcado = runner.Volcado(tmp / "T-01", {"task_id": "T-01"}, csv_tmp)

        # El Coder del intento 1 ya volvio y el Test-runner aun no: pagado, sin medir.
        estado = {"metrics": [registro(1, con_checks=False)]}
        volcado.al_vuelo(estado)
        check("un intento a medias NO se da por terminado",
              not (tmp / "T-01" / "attempt_1.json").exists())

        # Y en cuanto el Test-runner le mete los checks, a disco. Sin esperar al grafo.
        estado = {"metrics": [registro(1, con_checks=True)]}
        volcado.al_vuelo(estado)
        check("⚠ en cuanto termina, a disco — sin esperar al final del grafo",
              (tmp / "T-01" / "attempt_1.json").exists())

        # El corte: el 1 terminado, el 2 pagado y en vuelo. Es el caso de SRCH-01.
        estado = {"metrics": [registro(1, True), registro(2, con_checks=False)]}
        volcado.cerrar_por_plazo(estado, "intento 2 · llamada al modelo", 1234.0)
        filas = csv_tmp.read_text(encoding="utf-8").splitlines()[1:]
        check("⚠ el intento completo conserva su fila de CSV al cortar",
              len(filas) == 1, f"{len(filas)} filas")
        check("y la fila dice que la corrida se corto, para no leerse como medida",
              filas and "CORTADA POR PLAZO DE PARED" in filas[0])
        check("y NO se marca como escalada: la corrida no llego a decidirlo",
              filas and ",si," not in filas[0])
        # F-010 · el fichero de maquina que miente es peor que el que falta.
        check("⚠ el intento en vuelo no lleva fila: se pago y no se supo cuanto",
              all("2" != f.split(",")[metrics.COLUMNS.index("intentos")]
                  for f in filas))
        aviso = (tmp / "T-01" / "ABORTADA-POR-PLAZO.txt")
        check("pero queda dicho aparte, con el paso y el motivo",
              aviso.exists() and "intento 2 · llamada al modelo" in
              aviso.read_text(encoding="utf-8"))

    # -- 3. y el grafo se recorre de forma que exista un momento donde volcar.
    #
    # Se mira el codigo de `main` y no el fichero entero a proposito: el fichero
    # nombra `app.invoke()` en la prosa que explica por que ya no se usa, y un
    # guardia que confunda un comentario con una llamada es un guardia que canta
    # cuando se documenta el arreglo.
    import inspect
    cuerpo_main = inspect.getsource(runner.main)
    check("⚠ el grafo se recorre con `stream`: `invoke` no devuelve hasta el final",
          "app.stream(" in cuerpo_main and "app.invoke(" not in cuerpo_main)
    check("y el reloj se rearma en cada paso, no solo al empezar",
          cuerpo_main.count("reloj.arrancar(") >= 2)

    # -- 4. y el mecanismo entero sobre un grafo de verdad, con nodos falsos.
    #
    # Las tres partes de arriba prueban las piezas por separado, y eso es
    # exactamente como se colaron F-121 y F-124: dos arreglos correctos que
    # juntos hacian un tercer fallo. Aqui se recorre el grafo entero y se
    # comprueba lo unico que importa de verdad — **que el intento 1 esta en disco
    # mientras el 2 todavia se esta pagando**—, que es el dato que `SRCH-01`
    # perdio el 29-ago por morir en el 3.
    from ..graph.state import MAX_ATTEMPTS
    from .dry_run import TAREA, coder_falso, test_runner_seco

    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        app = runner.build_graph(coder=coder_falso([False, False, True]),
                                 test_runner=test_runner_seco)
        volcado = runner.Volcado(tmp, TAREA, None)
        salvado_a_tiempo, pasos = None, 0
        for estado in app.stream({"task": TAREA, "attempt": 0, "metrics": []},
                                 {"recursion_limit": MAX_ATTEMPTS * 4},
                                 stream_mode="values"):
            pasos += 1
            volcado.al_vuelo(estado)
            if estado.get("attempt") == 2 and salvado_a_tiempo is None:
                salvado_a_tiempo = (tmp / "attempt_1.json").exists()

        check("`stream` emite paso a paso y no de una sola vez", pasos > 3, pasos)
        check("⚠ el intento 1 esta en disco mientras el 2 se esta pagando",
              salvado_a_tiempo is True, repr(salvado_a_tiempo))
        check("y al acabar estan los tres, sin que nadie llame a record_metrics",
              all((tmp / f"attempt_{n}.json").exists() for n in (1, 2, 3)))
        check("con su veredicto dentro, no solo el numero",
              json.loads((tmp / "attempt_1.json").read_text(encoding="utf-8"))
              ["checks"])


def test_el_guardia_cruza_tarea_y_contrato():
    """El guardia de `--seco`: lo que el contrato BUSCA contra lo que el Coder RECIBE.

    Cinco veces en tres días el contrato exigió algo que la tarea no decía
    —`F-116`, `F-118`, `F-123`, `F-125`, `F-126`—, y cada una costó una corrida
    entera en descubrirse. No es mala suerte: la tarea y el contrato se escriben
    una vez y el repo sigue andando, y nadie los vuelve a cruzar.

    ⚠ **Las dos comprobaciones que de verdad importan son las de los falsos
    positivos.** La primera versión de este guardia miraba solo el JSON de la
    tarea y cantaba seis problemas en `SRCH-01`, de los que **cuatro estaban en
    la spec**, que es un input que el Coder sí recibe. Un guardia que grita en
    falso más de lo que acierta se desactiva en una semana, y entonces no protege
    de nada.

    Y lo que no puede hacer, dicho aquí para que nadie confunda verde con
    completo: `F-123` era una **contradicción semántica** —la tarea decía «nunca
    con una» y el contrato exigía «con una»— y `F-126` era una **forma de tipo**.
    Ninguna regla de presencia caza esas dos."""
    print("\nEl guardia · tarea contra contrato")

    from .dry_run import _declarado, cruzar_con_el_contrato

    tareas = sorted((ROOT / "harness" / "tasks").glob("*.json"))
    sucias = {}
    for t in tareas:
        errores, _ = cruzar_con_el_contrato(json.loads(t.read_text(encoding="utf-8")))
        if errores:
            sucias[t.stem] = errores

    check("⚠ calla en las tareas que se han medido bien",
          not (set(sucias) & {"LOGIN-01", "PANEL-01", "VND-01", "SRCH-01", "MSG-01"}),
          str(sorted(sucias)))
    check("y habla en MSG-02, que es la del contrato rancio (D-08-02)",
          "MSG-02" in sucias, str(sorted(sucias)))

    # Los dos falsos positivos que costo calibrar.
    srch = json.loads((ROOT / "harness" / "tasks" / "SRCH-01.json").read_text(encoding="utf-8"))
    errores, _ = cruzar_con_el_contrato(srch)
    check("⚠ no canta un literal que vive en la spec, no en el JSON",
          not [e for e in errores if "Seleccionar todos" in e], str(errores))

    tarea = "el boton lleva `Quitar filtro <etiqueta>` y ya esta"
    check("⚠ ni un nombre generado de una plantilla declarada",
          _declarado("Quitar filtro Marca", tarea))
    check("pero uno que no sale de esa plantilla sigue cantando",
          not _declarado("Vaciar la tabla entera", tarea))

    # Y la deteccion de verdad: un espia ASERTADO que la tarea no nombra.
    falsa = {
        # F-249: los tests que asertan `sendInquiries` viven ahora fuera del contrato de SRCH-01, y es ahi donde se prueba el detector.
        # Desde el 26-oct-2026 en el fichero de PartSearch: SearchResults se retiro con la busqueda en dos fases.
        "acceptance": {"unit": ["app/src/screens/search/PartSearch.consultas.fuera-de-contrato.test.tsx"]},
        "inputs": {}, "component_api": {},
    }
    errores, _ = cruzar_con_el_contrato(falsa)
    check("⚠ caza `sendInquiries` cuando no se enseña por ningun lado (F-126)",
          any("sendInquiries" in e for e in errores), str(errores[:2]))

    # ⚠ F-130 · y lo que se busca con una REGEX y no con un literal, que era el
    # segundo agujero. `getByText(/fuera del MVP/i)` —la segunda mitad de F-128—
    # le pasaba por delante porque el patron de nombres exigia comillas.
    #
    # Se prueba contra MSG-01 **con la declaracion de F-128 quitada**, y no
    # contra el fichero de hoy: hoy ya esta declarada, asi que el guardia calla —
    # que es justo lo que se queria—. Un guardia solo se puede probar contra la
    # tarea rota que tenia que haber cazado, y dejar el repo roto para que la
    # prueba pase es la forma de que el arreglo no se pueda hacer nunca.
    msg01 = json.loads((ROOT / "harness" / "tasks" / "MSG-01.json")
                       .read_text(encoding="utf-8"))
    err_m, av_m = cruzar_con_el_contrato(msg01)
    check("⚠ con F-128 ya declarada, calla: eso es que la declaracion llego",
          not any("fuera del MVP" in x for x in av_m + err_m), str(av_m[:2]))

    # ⚠ F-144 · el mismo literal `fuera del MVP` vive en DOS component_api
    # distintos desde el 3-sep-2026 (ThreadList.tsx por F-128, Messages.tsx
    # por F-144 -otro nodo, `directorio-scope`, misma frase exigida por otro
    # test-). Reconstruir "antes de F-128" truncando solo ThreadList.tsx ya
    # no basta: la mencion de Messages.tsx sobrevive intacta y el guardia
    # sigue viendo el literal en algun sitio, así que la fila de abajo
    # dejaria de probar lo que dice probar. Se trunca TAMBIEN el segundo
    # sitio, por la misma razon que el primero.
    antes = json.loads(json.dumps(msg01))
    for ruta, firma in antes["component_api"].items():
        antes["component_api"][ruta] = (
            firma.split(" EL ESTADO VACIO")[0]
                 .split(" SU TEXTO TIENE QUE CONTENER EL LITERAL")[0]
        )
    _err_a, av_a = cruzar_con_el_contrato(antes)
    check("⚠ y sobre la tarea de ANTES lo habria visto (F-128 / F-130)",
          any("fuera del MVP" in a for a in av_a), str(av_a[:2]))
    # Y la medida que decide que sea aviso: SRCH-01 y VND-01 salen VERDES con
    # cuatro de estos sin declarar, asi que bloquear por ellos pararia tareas que
    # demostrablemente funcionan. Es la misma decision que F-127 tomo con los
    # roles, por la misma razon y medida igual.
    check("⚠ pero no BLOQUEA: es aviso, como los roles de F-127",
          not any("fuera del MVP" in e for e in err_m), str(err_m[:2]))
    for tarea in ("SRCH-01", "VND-01", "PANEL-01"):
        e, _ = cruzar_con_el_contrato(
            json.loads((ROOT / "harness" / "tasks" / f"{tarea}.json")
                       .read_text(encoding="utf-8")))
        check(f"y {tarea}, que se ha medido bien, sigue sin un solo error",
              not e, str(e[:1]))
    # Una regex con metacaracteres no da un nombre: de ahi no se saca nada que
    # comparar sin inventarselo, y un guardia que grita en falso se desactiva.
    from .dry_run import _TEXTO_LLANO
    check("⚠ y calla ante una regex que no es texto llano (F-003)",
          not _TEXTO_LLANO.match(r"^\d+ (resultados?)$")
          and bool(_TEXTO_LLANO.match("fuera del MVP")))

    # ⚠ F-131 · el tercer agujero, y el simetrico de F-127. Aquel preguntaba
    # «¿la tarea PIDE este rol?»; este pregunta «¿la tarea dice que este rol
    # tiene que SOBREVIVIR?». El guardia de ayer solo sabia lo primero y
    # descartaba `listitem` —«lo da el elemento gratis»— en la misma corrida en
    # la que el Coder lo borro escribiendo `<li role="button">` encima.
    #
    # Misma disciplina que arriba: se prueba contra la tarea ROTA —la de ayer,
    # sin la declaracion— y no dejando el repo roto para que la prueba pase.
    ruta_tl = "app/src/screens/messages/ThreadList.tsx"
    check("⚠ con `listitem` ya declarado, calla",
          not any("`listitem`" in x for x in av_m + err_m), str(av_m[:2]))

    sin_f131 = json.loads(json.dumps(msg01))
    sin_f131["component_api"][ruta_tl] = \
        sin_f131["component_api"][ruta_tl].split(" LA FILA CONSERVA")[0]
    err_s, av_s = cruzar_con_el_contrato(sin_f131)
    check("⚠ y sobre la tarea de AYER lo habria visto (F-131)",
          any("`listitem`" in a and "F-131" in a for a in av_s), str(av_s[:2]))
    check("⚠ pero tampoco BLOQUEA: SRCH-01 y VND-01 salen VERDES con cuatro sin "
          "declarar", not any("F-131" in e for e in err_s), str(err_s[:2]))

    # Y la calibracion, que es lo que separa esto de un aviso inutil: si entrara
    # CUALQUIER rol implicito, `button` cantaria en las seis tareas —17 avisos— y
    # el guardia se desactivaria en una semana (F-003). Entran solo los
    # ESTRUCTURALES: los que viven en un contenedor al que se le atornilla
    # interactividad encima.
    from .dry_run import _ROLES_ESTRUCTURALES, _ROLES_QUE_HAY_QUE_PONER
    check("⚠ `button`, `textbox` y `link` NO entran: nadie pisa un `<button>`",
          not ({"button", "textbox", "link", "checkbox", "heading", "option"}
               & _ROLES_ESTRUCTURALES))
    check("y las dos listas no se solapan: una es poner, la otra es no pisar",
          not (_ROLES_ESTRUCTURALES & _ROLES_QUE_HAY_QUE_PONER))


def test_c2_reparte_las_culpas_del_e2e():
    """F-134 · C2 corre la suite entera igual, pero deja de cobrarle al Coder lo
    que la tarea le prohibió hacer.

    ⚠ **Lo que de verdad se prueba aquí son las cerraduras**, no el caso feliz.
    Una exclusión mal puesta ES el hueco de `F-070` —`LOGIN-01` salió 4/4 verde
    colgando la suite entera—, así que lo que hay que demostrar es que el hueco
    sigue cerrado: que un fallo sin excusar tiñe la corrida de rojo aunque haya
    otros excusados, que si no se pueden repartir las culpas se cobra entero, y
    que una exclusión caducada se canta en vez de dormirse."""
    print("\nF-134 · a quién se le apunta un fallo del e2e")

    from ..graph.nodes.test_runner import (
        _excusas_de_la_tarea, _parte_de_excusas, _repartir_culpas)
    from .dry_run import validar_tarea

    msg01 = json.loads((ROOT / "harness" / "tasks" / "MSG-01.json")
                       .read_text(encoding="utf-8"))
    excusas = _excusas_de_la_tarea(msg01)
    check("MSG-01 declara sus ocho exclusiones y todas llevan motivo",
          len(excusas) == 8 and all(d.get("motivo") for d in excusas),
          str(len(excusas)))

    # ⚠ Contra la salida REAL de la corrida 09a, no contra una inventada. Es el
    # unico intento de la serie con C1 verde, o sea el unico donde C2 se pudo
    # leer solo, y es el caso que motivo todo esto.
    real = (ROOT / "harness" / "metrics" / "MSG-01" /
            "remedicion-09a-msg-con-F131" / "attempt_3.json")
    salida = [c["detail"] for c in
              json.loads(real.read_text(encoding="utf-8"))["checks"]
              if c["id"] == "C2"][0]
    imp, exs, muertas, se_pudo = _repartir_culpas(salida, excusas)
    check("⚠ sobre la corrida 09a: los 6 fallos son excusados, cero del Coder",
          se_pudo and not imp and len(exs) == 6, f"imputables={imp}")

    # ⚠ Y las DOS caducadas de aquí no son un descuido: son `F-135` visto desde
    # el otro lado. La corrida 09a se midió ANTES de anclar `abrirHilo()`, así
    # que en esa salida `la cabecera resuelve la contraparte` y `el breadcrumb
    # vuelve a la lista` **pasaban sin que MSG-02 se abriera** y por eso no
    # aparecen entre los fallos. Hoy la tarea los excusa —porque hoy fallan— y el
    # guardia lo dice contra aquella salida vieja. Es exactamente el trabajo de
    # la cerradura 4, hecho sobre datos reales y no sobre un caso inventado.
    check("⚠ y canta 2 caducadas contra la salida VIEJA: es F-135 por el reverso",
          sorted(muertas) == ["el breadcrumb vuelve a la lista",
                              "la cabecera resuelve la contraparte"], str(muertas))

    # Cerradura 1 · lo excusado se escribe SIEMPRE, con nombre y motivo.
    parte = _parte_de_excusas(exs, muertas)
    check("y queda por escrito, uno por uno y con su motivo",
          parte.count("motivo:") == 6 and "panel de vista-servidor" in parte)

    # Cerradura 2 · un fallo NO excusado tiñe la corrida, haya los que haya
    # excusados. Es el hueco de F-070 y es lo único que no puede fallar.
    con_uno_mio = salida.replace(
        "6 failed", "7 failed") + (
        "\n    [chromium] › e2e\\messages.spec.ts:64:3 › MSG-01 · hilos reales › "
        "pinta hilos de la base, no los datos de ejemplo del mock\n")
    imp2, exs2, _m2, ok2 = _repartir_culpas(con_uno_mio, excusas)
    check("⚠ un fallo de MSG-01 sin excusar SIGUE siendo imputable",
          ok2 and len(imp2) == 1 and "pinta hilos de la base" in imp2[0]
          and len(exs2) == 6, f"imputables={imp2}")

    # Cerradura 3 · si el recuento de playwright no cuadra con las líneas
    # legibles, no se reparte nada. La duda se resuelve contra el Coder.
    imp3, exs3, _m3, ok3 = _repartir_culpas(salida.replace("6 failed", "9 failed"),
                                            excusas)
    check("⚠ si playwright dice 9 y solo se leen 6, NO se reparte: se cobra entero",
          not ok3 and not exs3, f"se_pudo={ok3} excusados={len(exs3)}")

    # Cerradura 4 · una exclusión que ya no la usa nadie se canta.
    inventada = excusas + [{"test": "un test que hoy ya no falla", "motivo": "x"}]
    _i4, _e4, muertas4, _ok4 = _repartir_culpas(salida, inventada)
    check("⚠ y una exclusión CADUCADA se canta, no se duerme",
          "un test que hoy ya no falla" in muertas4
          and len(muertas4) == len(muertas) + 1, str(muertas4))
    check("y sale en el parte con su aviso",
          "CADUCADAS" in _parte_de_excusas([], muertas4))

    # Una exclusión sin motivo no entra en el repo: `--seco` la para antes de
    # gastar. Excusar sin decir por qué es abrir el hueco sin dejar firma.
    rota = json.loads(json.dumps(msg01))
    rota["acceptance"]["e2e_fuera_de_contrato"] = [{"test": "algo"}]
    check("⚠ `--seco` para una exclusión sin motivo",
          any("motivo" in p for p in validar_tarea(rota)),
          str(validar_tarea(rota)[:1]))
    check("y la tarea de verdad pasa `--seco` sin un problema",
          not validar_tarea(msg01), str(validar_tarea(msg01)[:1]))

    # Y la fila del CSV lo marca: un verde con excusas no se agrega como limpio.
    fila = metrics.resultado_from_checks(
        [{"id": "C1", "ok": True, "estado": "verde"},
         {"id": "C2", "ok": True, "estado": "verde", "excusados": 6},
         {"id": "C3", "ok": True, "estado": "verde"},
         {"id": "C4", "ok": True, "estado": "verde"}], escalated=False)
    check("⚠ la fila del CSV marca el verde con excusas (F-129 aplicado antes)",
          "PASA 4/4" in fila and "6 excusado(s)" in fila, fila)
    limpia = metrics.resultado_from_checks(
        [{"id": "C1", "ok": True, "estado": "verde"}], escalated=False)
    check("y una fila sin excusas no lleva la coletilla",
          "excusado" not in limpia, limpia)


def test_la_corrida_escribe_su_propio_log():
    """F-115 · el log lo escribe la corrida, no quien la lanza.

    ⚠ La cabecera de `run.py` decía que «una corrida del arnés SIEMPRE se lanza
    redirigida a un fichero», y el 30-ago se cayó: las tres corridas con las que
    se hizo la primera medida con `n>1` del proyecto se lanzaron con un
    `| tail -45` delante y no dejaron ni un log. Ese mismo día se había abierto
    el hueco de `.gitignore` para versionarlos, con el argumento de que eran la
    evidencia de esa medida. **Una evidencia que solo existe si el operador se
    acuerda de redirigir no es evidencia: es suerte.**"""
    print("\nF-115 · la corrida escribe su propio log")

    from ..graph.run import abrir_log, cerrar_log

    stdout, stderr = sys.stdout, sys.stderr
    with tempfile.TemporaryDirectory() as tmp:
        d = pathlib.Path(tmp) / "MSG-01" / "corrida-de-prueba"
        try:
            destino = abrir_log(d, "MSG-01", ["harness/tasks/MSG-01.json"])
            print("una linea de progreso cualquiera")
            print("y una por el otro flujo", file=sys.stderr)
        finally:
            cerrar_log()
            sys.stdout, sys.stderr = stdout, stderr

        check("crea el fichero en la carpeta de la corrida",
              destino is not None and destino.exists(), str(destino))
        texto = destino.read_text(encoding="utf-8")
        check("con la cabecera de arranque y la orden con la que se lanzó",
              "corrida arrancada" in texto and "MSG-01.json" in texto)
        check("⚠ y lo que se imprime DESPUÉS acaba dentro, por los dos flujos",
              "una linea de progreso cualquiera" in texto
              and "y una por el otro flujo" in texto)

        # ⚠ APPEND, y es lo único que no puede fallar: relanzar una corrida con
        # el mismo nombre borrando el log de la anterior es literalmente F-115.
        try:
            abrir_log(d, "MSG-01", ["otra vez"])
            print("segunda vuelta")
        finally:
            cerrar_log()
            sys.stdout, sys.stderr = stdout, stderr
        texto2 = destino.read_text(encoding="utf-8")
        check("⚠ y NO trunca: la evidencia de la corrida anterior sigue ahí",
              "una linea de progreso cualquiera" in texto2 and "segunda vuelta" in texto2)

    # Y si el log no se puede abrir, la corrida sigue: un log que falla no puede
    # tumbar una llamada pagada. Se avisa y se sigue.
    try:
        roto = abrir_log(pathlib.Path("\0 ruta imposible"), "MSG-01", [])
    except Exception as e:                                   # no debe llegar aquí
        roto, e = "excepcion", e
    finally:
        cerrar_log()
        sys.stdout, sys.stderr = stdout, stderr
    check("⚠ si el log no se puede abrir, avisa y NO revienta la corrida",
          roto is None, repr(roto))


def test_seco_construye_el_prompt_del_coder():
    """F-235. `--seco` construye el prompt del Coder con la tarea real: un campo
    obligatorio que falte (`inputs.spec`) se ve en seco, no con el modelo lanzado."""
    print("\nF-235 · --seco construye el prompt del Coder")
    from .dry_run import validar_tarea

    tarea = json.loads((pathlib.Path(__file__).resolve().parents[1] / "tasks" / "MSG-01.json")
                       .read_text(encoding="utf-8"))
    check("la tarea de verdad sigue pasando", not validar_tarea(tarea), str(validar_tarea(tarea)[:1]))
    sin_spec = json.loads(json.dumps(tarea))
    del sin_spec["inputs"]["spec"]
    problemas = validar_tarea(sin_spec)
    check("⚠ sin `inputs.spec` la tarea es INVALIDA en seco y dice cual falta",
          any("inputs.spec" in p and "prompt del Coder" in p for p in problemas), str(problemas[:1]))


def test_el_medidor_no_se_para_con_un_modelo_sin_tarifa():
    """F-227. Un modelo nuevo de Claude Code no tumba la medicion: se aparta del CSV y
    se DECLARA (sesiones y tokens sin valorar); el resto se mide como siempre."""
    print("\nF-227 · el medidor aparta y declara lo que no puede valorar")

    def linea(modelo, i):
        return json.dumps({"timestamp": "2026-10-09T10:00:0%dZ" % i, "message": {
            "model": modelo, "usage": {"input_tokens": 100, "output_tokens": 50}}})

    with tempfile.TemporaryDirectory() as tmp:
        tdir = pathlib.Path(tmp)
        (tdir / "sesion-conocida.jsonl").write_text(
            linea("claude-opus-5", 1) + "\n", encoding="utf-8")
        (tdir / "sesion-mixta.jsonl").write_text(
            linea("claude-opus-5", 2) + "\n" + linea("modelo-nuevo-9", 3) + "\n"
            + linea("modelo-nuevo-9", 4) + "\n", encoding="utf-8")
        original = orchestration_metrics.transcript_dirs
        orchestration_metrics.transcript_dirs = lambda repo: {tdir: "/tmp/wt"}
        try:
            sin = {}
            filas = orchestration_metrics.scan(pathlib.Path(tmp), sin)
        finally:
            orchestration_metrics.transcript_dirs = original

    check("⚠ no peta con un modelo sin tarifa", True)
    check("el modelo conocido se mide en las dos sesiones",
          sorted((f["sesion"], f["modelo"]) for f in filas)
          == [("sesion-conocida", "claude-opus-5"), ("sesion-mixta", "claude-opus-5")],
          str([(f["sesion"], f["modelo"]) for f in filas]))
    check("el desconocido NO entra al CSV con un coste inventado",
          all(f["modelo"] != "modelo-nuevo-9" for f in filas))
    d = sin.get("modelo-nuevo-9")
    check("queda anotado: 1 sesion, 2 turnos, 300 tokens",
          d is not None and len(d["sesiones"]) == 1 and d["turnos"] == 2 and d["tokens"] == 300,
          str(d))
    aviso = orchestration_metrics.declarar_sin_tarifa(sin) or ""
    check("⚠ y se declara en la salida, con el modelo y el hallazgo",
          "F-227" in aviso and "modelo-nuevo-9" in aviso and "1 sesiones" in aviso, aviso)
    check("sin nada que apartar no declara nada", orchestration_metrics.declarar_sin_tarifa({}) is None)


def test_el_medidor_cuenta_subagentes_y_tarifa_haiku_por_tramos():
    """F-261. Los subagentes viven en `<sesion>/subagents/*.jsonl` y su gasto es de
    la sesion que los lanzo; y Haiku 5.5 tiene dos tarifas segun el largo del prompt."""
    print("\nF-261 · subagentes dentro de su sesion; Haiku 5.5 por tramos")
    from ..core import orchestration_pricing as op

    def linea(modelo, usage):
        return json.dumps({"timestamp": "2026-10-17T10:00:00Z",
                           "message": {"model": modelo, "usage": usage}})

    corto = {"input_tokens": 1000, "output_tokens": 1000}
    largo = {"input_tokens": 1000, "output_tokens": 1000, "cache_read_input_tokens": 200000}
    with tempfile.TemporaryDirectory() as tmp:
        tdir = pathlib.Path(tmp)
        (tdir / "s1.jsonl").write_text(linea("claude-opus-5", corto) + "\n", encoding="utf-8")
        sub = tdir / "s1" / "subagents"
        sub.mkdir(parents=True)
        (sub / "agent-a.jsonl").write_text(
            linea("claude-haiku-5-5", corto) + "\n" + linea("claude-haiku-5-5", largo) + "\n",
            encoding="utf-8")
        original = orchestration_metrics.transcript_dirs
        orchestration_metrics.transcript_dirs = lambda repo: {tdir: "/tmp/wt"}
        try:
            filas = orchestration_metrics.scan(pathlib.Path(tmp), {})
        finally:
            orchestration_metrics.transcript_dirs = original

    por_modelo = {f["modelo"]: f for f in filas}
    check("⚠ el subagente entra en la sesion que lo lanzo (misma `sesion`)",
          sorted((f["sesion"], f["modelo"]) for f in filas)
          == [("s1", "claude-haiku-5-5"), ("s1", "claude-opus-5")],
          str(sorted((f["sesion"], f["modelo"]) for f in filas)))
    h = por_modelo.get("claude-haiku-5-5", {})
    check("sus dos turnos de Haiku se cuentan", h.get("turnos") == 2, str(h))
    esperado = (1000 / 1e6 * 0.10 + 1000 / 1e6 * 0.50) + (
        1000 / 1e6 * 0.50 + 1000 / 1e6 * 2.50 + 200000 / 1e6 * 0.05)
    check("⚠ el turno corto va a tarifa base y el largo (>100k) a la de tramo largo",
          abs(h.get("coste_usd_sombra", -1) - esperado) < 1e-6,
          f"{h.get('coste_usd_sombra')} vs {esperado}")
    check("un modelo sin tramo no cambia de tarifa por el largo",
          abs(op.cost_usd("claude-sonnet-5", largo)
              - (1000 / 1e6 * 2.0 + 1000 / 1e6 * 10.0 + 200000 / 1e6 * 0.20)) < 1e-9)


def test_la_matriz_de_trazabilidad_cubre_cada_escenario():
    """Corriente C, nivel 1. Cada escenario de `openspec/specs` tiene una fila en
    `openspec/v1/trazabilidad.csv`, y toda prueba citada existe de verdad."""
    print("\nC-1 · matriz de trazabilidad escenario -> prueba")
    from ..core import trazabilidad as tz

    esc = tz.extraer()
    filas = tz.leer_csv()
    pr = tz.problemas(esc, filas)
    check("⚠ la matriz real es consistente con las specs y con las pruebas que cita",
          not pr, "; ".join(pr[:3]))

    falsas = [{"id": e["id"], "capability": e["capability"], "estado": "SIN_PRUEBA"}
              for e in esc[:-1]]
    check("⚠ un escenario sin fila se detecta",
          any("sin fila" in x for x in tz.problemas(esc, falsas)))
    inventada = [dict(f, estado="CUBIERTO", nivel="unit", prueba="app/no/existe.test.ts::x")
                 if i == 0 else f for i, f in enumerate(filas)]
    check("⚠ una prueba citada que no existe se detecta (la evidencia no se inventa)",
          any("no existe" in x for x in tz.problemas(esc, inventada)))


def test_el_csv_de_orquestacion_no_pierde_historia():
    """F-157 · una pasada normal del medidor borraba la historia que ya no esta en disco.

    `scan()` solo ve las transcripciones que siguen EN DISCO, y Claude Code las
    poda. `write_csv` reescribia el fichero entero con lo escaneado, asi que el
    11-sep-2026 una ejecucion normal se llevo por delante ONCE filas de agosto:
    387 $ de coste de orquestacion ya medido, el de la primera mitad del
    proyecto. Salieron de git, pero el CSV ES la serie -- y la serie es la cifra
    7 del umbral del H1, la que decide si la partida de modelos del plan se
    sostiene. Un instrumento que borra sus propias medidas al usarlo no mide.

    El razonamiento del docstring viejo era correcto en su premisa y falso en su
    conclusion: si, cada pasada relee todas las transcripciones vivas y anadir
    duplicaria; lo que hacia falta no era anadir, era FUNDIR por (sesion, modelo).
    Esta prueba fija las tres cosas: se conserva lo que ya no se puede remedir, se
    pisa lo que si, y dos pasadas seguidas no duplican nada."""
    print("\nF-157 · el CSV de orquestacion no pierde historia")

    def fila(sesion, coste, fecha="2026-08-13", modelo="claude-opus-5"):
        return {"fecha": fecha, "sesion": sesion, "worktree": "/tmp/wt",
                "modelo": modelo, "tokens_in": 10, "tokens_out": 20,
                "cache_write_5m": 0, "cache_write_1h": 0, "cache_read": 0,
                "coste_usd_sombra": coste, "turnos": 3,
                "price_table_date": "2026-08-28"}

    with tempfile.TemporaryDirectory() as tmp:
        csv_path = pathlib.Path(tmp) / "orquestacion.csv"

        # Lo que el fichero ya sabia: dos sesiones de agosto.
        orchestration_metrics.write_csv(
            [fila("sesion-vieja", 22.99), fila("sesion-viva", 50.0)], csv_path)

        # Una pasada que solo ve UNA de las dos, con otro coste, y una nueva.
        escaneadas = [fila("sesion-viva", 55.5), fila("sesion-nueva", 1.25,
                                                      fecha="2026-09-11")]
        filas, conservadas = orchestration_metrics.fusionar(escaneadas, csv_path)
        por_sesion = {f["sesion"]: f for f in filas}

        check("la sesion que ya no esta en disco sobrevive a la pasada",
              "sesion-vieja" in por_sesion,
              f"sesiones tras fundir: {sorted(por_sesion)}")
        check("y con su coste intacto",
              por_sesion.get("sesion-vieja", {}).get("coste_usd_sombra") == "22.99",
              str(por_sesion.get("sesion-vieja")))
        check("conservadas cuenta exactamente esa", conservadas == 1,
              f"conservadas={conservadas}")
        check("la sesion remedida se pisa con el valor nuevo",
              por_sesion.get("sesion-viva", {}).get("coste_usd_sombra") == "55.5",
              str(por_sesion.get("sesion-viva")))
        check("y la sesion nueva entra", "sesion-nueva" in por_sesion,
              f"sesiones tras fundir: {sorted(por_sesion)}")
        check("tres filas, ni una mas", len(filas) == 3, f"filas={len(filas)}")

        # Y el miedo que justificaba reescribir: dos pasadas no duplican.
        orchestration_metrics.write_csv(filas, csv_path)
        otra, _ = orchestration_metrics.fusionar(escaneadas, csv_path)
        check("dos pasadas seguidas no duplican ninguna sesion",
              len(otra) == 3 and len({f["sesion"] for f in otra}) == 3,
              f"filas={len(otra)}")


def test_la_muerte_por_infraestructura_no_tira_lo_pagado():
    """Dos brazos (19-sep) · el guardia del 4173 no puede costar lo ya medido.

    El guardia nacio parando la corrida con una excepcion propia, y la revision
    adversarial de este cambio encontro lo que eso significaba de verdad:
    `E2EInfraError` no la capturaba nadie, asi que subia por `app.stream` hasta
    arriba y `record_metrics()` —que corre DESPUES del `try`— no llegaba a
    ejecutarse nunca. Una corrida con dos intentos pagados terminaba **sin una
    sola fila de CSV**, con una traza de Python por todo veredicto. Es
    exactamente el fallo que F-122 arreglo para el plazo de pared, reabierto por
    una puerta nueva.

    Se comprueba lo mismo que alli, porque es el mismo contrato: lo completo
    conserva su fila —marcada, para que nadie la agregue como medicion buena—,
    lo que estaba en vuelo no se inventa, y queda dicho por escrito.

    ⚠ Y la ultima comprobacion es la que evita el arreglo ingenuo: devolver el
    fallo como check ROJO habria mandado al grafo a por otro intento contra la
    misma infraestructura rota, hasta tres llamadas pagadas seguidas."""
    print("\nDos brazos · una muerte por infraestructura no tira lo pagado")

    import tempfile

    from ..graph import run as runner
    from ..graph.nodes import test_runner as tr

    def registro(n, con_checks):
        r = metrics.build_record(
            task_id="T-02", screen="T-02", model="m", attempt=n,
            acc={"tokens_in": 100, "tokens_out": 50, "cache_hit": 0,
                 "cache_miss": 100, "calls": 1},
            seconds=60.0, finish_reason="stop", truncated_at=[], files=["a.tsx"])
        if con_checks:
            r["checks"] = [{"id": "C1", "ok": True, "detail": ""}]
        return r

    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        csv_tmp = tmp / "m.csv"
        csv_tmp.write_text(",".join(metrics.COLUMNS) + "\n", encoding="utf-8")
        volcado = runner.Volcado(tmp / "T-02", {"task_id": "T-02"}, csv_tmp)

        # El intento 1 termino; el 2 esta pagado y en vuelo cuando salta el guardia.
        estado = {"metrics": [registro(1, True), registro(2, con_checks=False)]}
        volcado.cerrar_por_infra(estado, "algo responde en localhost:4173")
        filas = csv_tmp.read_text(encoding="utf-8").splitlines()[1:]
        check("⚠ el intento completo conserva su fila cuando corta el guardia",
              len(filas) == 1, f"{len(filas)} filas")
        check("y la fila dice por que se corto",
              filas and "CORTADA POR INFRAESTRUCTURA" in filas[0])
        check("⚠ el intento en vuelo no lleva fila: se pago y no se supo cuanto",
              all("2" != f.split(",")[metrics.COLUMNS.index("intentos")]
                  for f in filas))
        aviso = tmp / "T-02" / "ABORTADA-POR-INFRA.txt"
        check("y queda escrito aparte, con el motivo", aviso.exists())
        texto = aviso.read_text(encoding="utf-8") if aviso.exists() else ""
        check("diciendo cuantos se pagaron sin medir",
              "intentos pagados SIN MEDIR    1" in texto, texto[-200:])

    check("la corrida sale con un codigo propio, ni verde ni escalado ni plazo",
          runner.SALIDA_POR_INFRA not in (0, 2, 3, runner.SALIDA_POR_PLAZO),
          str(runner.SALIDA_POR_INFRA))
    # ⚠ Lo que NO tiene que pasar: que alguien lo "arregle" capturandolo en el
    # Test-runner y devolviendolo como check. Seria otro intento pagado contra la
    # misma infraestructura rota, y hasta tres seguidos. Se mira en el codigo
    # porque es una propiedad del codigo: quien captura esa excepcion, y donde.
    import inspect
    fuente_nodo = inspect.getsource(tr)
    fuente_run = inspect.getsource(runner)
    check("⚠ el Test-runner NO captura su propia excepcion de infraestructura",
          "except E2EInfraError" not in fuente_nodo)
    check("y quien la captura es la corrida, que ahi si puede volcar y salir",
          "except E2EInfraError" in fuente_run)


def test_segundo_proveedor_no_toca_el_primero():
    """Experimento de dos brazos (19-sep) · Atria entra por entorno, y DeepSeek
    no se entera.

    ADMIN-02 es la corrida de la remedición obligatoria (`UMBRAL-FABRICA-V1.md`
    §4), y el brazo de DeepSeek es el que cuenta para ella. Si abrir la puerta a
    un segundo proveedor cambiara una coma de la petición de DeepSeek, la
    remedición mediría el arreglo y no la fábrica. Por eso lo primero que se
    comprueba es que, **sin las variables nuevas, el cuerpo, la cabecera, la URL
    y el doblado de F-005 son los de siempre** — con los valores escritos a mano,
    no leídos del propio módulo.

    Después, lo que Atria necesita y DeepSeek no: un techo de `max_tokens`
    (Atria rechaza por encima de 65536 y F-005 dobla), y el cache hit en la
    forma estándar de OpenAI (`prompt_tokens_details.cached_tokens`)."""
    print("\nDos brazos · el segundo proveedor no toca el primero")

    check("sin entorno, la clave es la de siempre",
          llm.KEY_ENV == "DEEPSEEK_API_KEY", llm.KEY_ENV)
    check("sin entorno, no hay techo de max_tokens", llm.MAX_TOKENS_CAP == 0,
          str(llm.MAX_TOKENS_CAP))

    peticiones = []

    def respuesta(finish, usage=None):
        cuerpo = json.dumps({
            "choices": [{"message": {"content": "x"}, "finish_reason": finish}],
            "usage": usage or {"prompt_tokens": 10, "completion_tokens": 5,
                               "prompt_cache_hit_tokens": 0,
                               "prompt_cache_miss_tokens": 10}}).encode()

        class _Resp:
            def __enter__(self): return io.BytesIO(cuerpo)
            def __exit__(self, *a): return False
        return _Resp()

    def urlopen_trunca(req, timeout=None):
        peticiones.append(req)
        return respuesta("length")

    original_open = llm.urllib.request.urlopen
    original_cap, original_key = llm.MAX_TOKENS_CAP, llm.KEY_ENV
    previa = os.environ.get("DEEPSEEK_API_KEY")
    os.environ["DEEPSEEK_API_KEY"] = "clave-de-mentira"
    llm.urllib.request.urlopen = urlopen_trunca
    try:
        dobles = []
        out = llm.complete([{"role": "user", "content": "x"}],
                           on_truncation=dobles.append)
        cuerpos = [json.loads(r.data) for r in peticiones]
        check("⚠ DeepSeek: el cuerpo lleva las MISMAS cuatro claves de siempre",
              all(sorted(c) == ["max_tokens", "messages", "model", "temperature"]
                  for c in cuerpos), str([sorted(c) for c in cuerpos]))
        check("DeepSeek: modelo, temperatura y URL de siempre",
              all(c["model"] == "deepseek-flash" and c["temperature"] == 0
                  for c in cuerpos)
              and all(r.full_url == "https://api.deepseek.com/chat/completions"
                      for r in peticiones), peticiones[0].full_url)
        check("DeepSeek: la clave sale de DEEPSEEK_API_KEY",
              peticiones[0].get_header("Authorization") == "Bearer clave-de-mentira")
        check("⚠ DeepSeek: F-005 dobla igual que antes (65536 → 131072 → 262144)",
              [c["max_tokens"] for c in cuerpos] == [65536, 131072, 262144],
              str([c["max_tokens"] for c in cuerpos]))
        check("y registra y avisa exactamente lo mismo que antes",
              out["truncated_at"] == [65536, 131072, 262144]
              and dobles == [131072, 262144, 524288],
              f"{out['truncated_at']} / {dobles}")

        # Atria: techo en 65536. Truncar en el techo no se reintenta.
        peticiones.clear()
        llm.MAX_TOKENS_CAP = 65536
        dobles, avisos = [], []
        out = llm.complete([{"role": "user", "content": "x"}],
                           on_truncation=dobles.append, aviso=avisos.append)
        check("con techo, truncar EN el techo no repite la llamada",
              len(peticiones) == 1 and out["truncated_at"] == [65536],
              f"{len(peticiones)} llamadas, {out['truncated_at']}")
        check("y no anuncia un reintento que no va a hacer",
              dobles == [] and any("techo" in a for a in avisos), f"{dobles} {avisos}")
        check("el intento dice que quedo truncado", out["finish_reason"] == "length")

        # Techo por encima del presupuesto inicial: dobla hasta el techo y para.
        peticiones.clear()
        llm.MAX_TOKENS_CAP = 100000
        out = llm.complete([{"role": "user", "content": "x"}])
        check("con techo intermedio, dobla HASTA el techo y ahi para",
              [json.loads(r.data)["max_tokens"] for r in peticiones] == [65536, 100000],
              str([json.loads(r.data)["max_tokens"] for r in peticiones]))

        # Un presupuesto pedido por encima del techo se recorta desde la primera.
        peticiones.clear()
        llm.MAX_TOKENS_CAP = 65536
        llm.complete([{"role": "user", "content": "x"}], max_tokens=200000)
        check("un max_tokens por encima del techo se recorta desde la primera llamada",
              json.loads(peticiones[0].data)["max_tokens"] == 65536)

        # La clave: se nombra la variable, nunca se lee otra.
        llm.KEY_ENV = "ATRIA_KEY_DE_PRUEBA_NO_EXISTE"
        os.environ.pop("ATRIA_KEY_DE_PRUEBA_NO_EXISTE", None)
        try:
            llm.call([{"role": "user", "content": "x"}], 10)
            check("sin la clave del proveedor elegido, no llama", False)
        except llm.LLMError as e:
            check("sin la clave del proveedor elegido, no llama y NOMBRA la variable",
                  "ATRIA_KEY_DE_PRUEBA_NO_EXISTE" in str(e)
                  and "clave-de-mentira" not in str(e), str(e))
        os.environ["ATRIA_KEY_DE_PRUEBA_NO_EXISTE"] = "otra-clave"
        peticiones.clear()
        llm.call([{"role": "user", "content": "x"}], 10)
        check("⚠ y con ella, usa ESA y no la de DeepSeek",
              peticiones[0].get_header("Authorization") == "Bearer otra-clave")
    finally:
        llm.urllib.request.urlopen = original_open
        llm.MAX_TOKENS_CAP, llm.KEY_ENV = original_cap, original_key
        os.environ.pop("ATRIA_KEY_DE_PRUEBA_NO_EXISTE", None)
        if previa is None:
            os.environ.pop("DEEPSEEK_API_KEY", None)
        else:
            os.environ["DEEPSEEK_API_KEY"] = previa

    # -- El stream: la misma respuesta, reensamblada. Lo pidio un 502.
    original_stream = llm.STREAM
    try:
        llm.STREAM = True
        trozos = [
            b'data: {"model":"Atria-Dawn-Preview","choices":[{"delta":{"reasoning_content":"pien"}}]}\n',
            b'\n',
            b'data: {"choices":[{"delta":{"content":"===FILE"}}]}\n',
            b'data: {"choices":[{"delta":{"content":": a.tsx===\\n"},"finish_reason":null}]}\n',
            b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n',
            b'data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":3,'
            b'"prompt_tokens_details":{"cached_tokens":4}}}\n',
            b'data: [DONE]\n',
        ]
        datos = llm._reensamblar(iter(trozos))
        check("el stream se reensambla con la forma de una respuesta normal",
              datos["choices"][0]["message"]["content"] == "===FILE: a.tsx===\n"
              and datos["choices"][0]["finish_reason"] == "stop",
              json.dumps(datos)[:200])
        check("y trae el usage del ultimo trozo, que es de donde sale el coste",
              datos["usage"]["prompt_tokens"] == 11)
        acc = llm.accumulate(datos["usage"], llm.new_acc())
        check("con su cache hit en la forma de OpenAI",
              (acc["cache_hit"], acc["cache_miss"]) == (4, 7), str(acc))

        # ⚠ Sin `usage` no hay coste, y un coste inventado es F-010. Pero las dos
        # formas de quedarse sin el no son la misma averia y no se dicen igual.
        try:
            llm._reensamblar(iter([b'data: {"choices":[{"delta":{"content":"x"},'
                                   b'"finish_reason":"stop"}]}\n', b'data: [DONE]\n']))
            check("⚠ un stream sin usage tiene que FALLAR", False, "no fallo")
        except llm.LLMError as e:
            check("⚠ con [DONE] y sin usage: el proveedor ignora include_usage",
                  "include_usage" in str(e) and "F-010" in str(e), str(e)[:140])
        try:
            llm._reensamblar(iter([b'data: {"choices":[{"delta":{"content":"medio fich"}}]}\n']))
            check("⚠ un stream cortado tiene que FALLAR", False, "no fallo")
        except llm.LLMError as e:
            check("⚠ y sin [DONE]: se CORTO, que es otra averia y otro arreglo",
                  "CORTO" in str(e) and "10 caracteres" in str(e), str(e)[:140])
            # F-119 · un corte es un corte, venga del socket o del stream: se
            # reintenta y NO gasta intento del modelo. Un 502 no, porque eso el
            # servidor lo contesta.
            check("⚠ y cuenta como transporte: se reintenta sin gastar intento",
                  llm._es_de_transporte(e) and isinstance(e, llm.LLMError))
            check("mientras que un HTTP sigue sin reintentarse",
                  not llm._es_de_transporte(
                      urllib.error.HTTPError("u", 502, "Bad Gateway", {}, None)))

        # Un error a mitad del stream llega con el 200 ya enviado.
        try:
            llm._reensamblar(iter([b'data: {"error":{"message":"se cayo","code":"upstream"}}\n']))
            check("⚠ un error dentro del stream tiene que FALLAR", False, "no fallo")
        except llm.LLMError as e:
            check("⚠ y un error a mitad del stream no pasa por respuesta buena",
                  "se cayo" in str(e), str(e)[:120])

        # La peticion lo pide, y pide el usage explicitamente.
        peticiones = []
        original_open2 = llm.urllib.request.urlopen

        class _R:
            def __enter__(self): return iter([
                b'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n',
                b'data: {"choices":[],"usage":{"prompt_tokens":1,"completion_tokens":1}}\n'])
            def __exit__(self, *a): return False

        llm.urllib.request.urlopen = lambda req, timeout=None: (peticiones.append(req), _R())[1]
        os.environ.setdefault("DEEPSEEK_API_KEY", "de-mentira")
        try:
            llm.call([{"role": "user", "content": "x"}], 10)
        finally:
            llm.urllib.request.urlopen = original_open2
        cuerpo = json.loads(peticiones[0].data)
        check("la peticion con stream pide los trozos Y el usage",
              cuerpo.get("stream") is True
              and cuerpo.get("stream_options") == {"include_usage": True}, str(cuerpo)[:160])
        check("y no cambia nada de lo que se pide: modelo, mensajes, tope y temperatura",
              cuerpo["model"] == llm.MODEL and cuerpo["max_tokens"] == 10
              and cuerpo["temperature"] == 0)

        llm.STREAM = False
        peticiones.clear()
        llm.urllib.request.urlopen = lambda req, timeout=None: (peticiones.append(req),
                                                                respuesta("stop"))[1]
        try:
            llm.call([{"role": "user", "content": "x"}], 10)
        finally:
            llm.urllib.request.urlopen = original_open2
        check("⚠ y sin la variable, la peticion NO menciona el stream (DeepSeek intacto)",
              "stream" not in json.loads(peticiones[0].data), str(json.loads(peticiones[0].data))[:160])
    finally:
        llm.STREAM = original_stream

    # Las dos formas del cache hit.
    ds = llm.accumulate({"prompt_tokens": 1000, "completion_tokens": 7,
                         "prompt_cache_hit_tokens": 900,
                         "prompt_cache_miss_tokens": 100}, llm.new_acc())
    check("DeepSeek: el hit sale de la raiz, como siempre",
          (ds["cache_hit"], ds["cache_miss"]) == (900, 100), str(ds))
    oa = llm.accumulate({"prompt_tokens": 1000, "completion_tokens": 7,
                         "prompt_tokens_details": {"cached_tokens": 600}}, llm.new_acc())
    check("⚠ forma OpenAI: el hit sale de prompt_tokens_details, no se pierde",
          (oa["cache_hit"], oa["cache_miss"]) == (600, 400), str(oa))
    nada = llm.accumulate({"prompt_tokens": 1000, "completion_tokens": 7}, llm.new_acc())
    check("sin ningun dato de cache, todo es miss (la cifra conservadora)",
          (nada["cache_hit"], nada["cache_miss"]) == (0, 1000), str(nada))

    # La nota del precio-sombra viaja en el JSON; sin ella, la tabla de siempre.
    original_nota = pricing.PRICE_NOTE
    try:
        pricing.PRICE_NOTE = ""
        check("sin nota, la tabla tiene las cuatro claves de siempre",
              sorted(pricing.table()) == ["date", "in_hit", "in_miss", "out"],
              str(sorted(pricing.table())))
        pricing.PRICE_NOTE = "precio-sombra"
        check("con nota, la tabla la lleva",
              pricing.table().get("note") == "precio-sombra")

        # ⚠ Y la marca tiene que llegar A LA FILA. La nota dentro del JSON no la
        # ve quien agrega el CSV, y un `coste_usd` calculado con un precio que
        # nadie publica se lee igual que uno facturado (F-011).
        rec = metrics.build_record(
            task_id="T-03", screen="T-03", model="Atria-Dawn-Preview", attempt=1,
            acc={"tokens_in": 100, "tokens_out": 50, "cache_hit": 0,
                 "cache_miss": 100, "calls": 1},
            seconds=60.0, finish_reason="stop", truncated_at=[], files=["a.tsx"])
        fila = metrics.csv_row(rec, "PASA 4/4")
        check("⚠ y la FILA avisa de que ese coste no es una factura",
              "PRECIO-SOMBRA" in fila[-1], fila[-1])
        check("y sin coma, que es la convencion del fichero (CLAUDE.md §6)",
              "," not in fila[-1], fila[-1])
    finally:
        pricing.PRICE_NOTE = original_nota


def test_el_e2e_no_se_cruza_entre_arboles():
    """Experimento de dos brazos (19-sep) · dos worktrees, un 4173 y una base.

    El cerrojo de F-121 es por árbol, así que no evita que dos worktrees corran
    la suite e2e a la vez. Y la suite comparte dos cosas que no son de nadie: el
    puerto —`reuseExistingServer` haría que el segundo árbol probara el build del
    primero y firmara el veredicto como propio— y la base de demo, que
    `fixture.setup.ts` borra y repone.

    Lo que se prueba es lo que haría falso el experimento si fallara: que el
    turno EXCLUYE entre procesos, que se suelta solo si su dueño muere sin
    soltarlo (F-124), que la espera se mide, y que un 4173 ajeno PARA la corrida
    antes de ejecutar nada."""
    print("\nDos brazos · el e2e no se cruza entre arboles")
    import subprocess as sp
    import socket
    from ..graph.nodes import test_runner as tr

    base = pathlib.Path(tempfile.mkdtemp(prefix="cerrojo-e2e-"))
    ruta = base / "bearingworld-e2e.lock"
    sonda = ("import sys, pathlib; sys.path.insert(0, sys.argv[1]);"
             "from harness.graph.nodes.test_runner import _bloquear;"
             "fh = open(sys.argv[2], 'a+b')\n"
             "try:\n    _bloquear(fh); print('libre')\n"
             "except OSError:\n    print('ocupado')")

    def desde_fuera_de(r) -> str:
        """Si OTRO proceso puede tomar ese cerrojo ahora mismo."""
        return sp.run([sys.executable, "-c", sonda, str(ROOT), str(r)],
                      capture_output=True, text=True, timeout=60).stdout.strip()

    def desde_fuera() -> str:
        return desde_fuera_de(ruta)

    with tr.cerrojo_e2e(ruta=ruta) as espera:
        check("sin nadie delante, el turno no espera", espera < 1, f"{espera:.2f}s")
        check("⚠ con el turno tomado, OTRO PROCESO no puede tomarlo",
              desde_fuera() == "ocupado")
    check("al soltarlo, otro proceso ya puede", desde_fuera() == "libre")

    # F-124: el dueño muere sin soltar. El sistema lo suelta por el.
    muere = ("import sys, os, time; sys.path.insert(0, sys.argv[1]);"
             "from harness.graph.nodes.test_runner import _bloquear;"
             "fh = open(sys.argv[2], 'a+b'); _bloquear(fh); print('tomado', flush=True);"
             "time.sleep(float(sys.argv[3])); os._exit(3)")
    sp.run([sys.executable, "-c", muere, str(ROOT), str(ruta), "0"],
           capture_output=True, text=True, timeout=60)
    check("⚠ si el dueño muere por os._exit sin soltar, el turno queda libre",
          desde_fuera() == "libre")

    # La espera se mide: alguien lo tiene 3 s y luego muere.
    p = sp.Popen([sys.executable, "-c", muere, str(ROOT), str(ruta), "3"],
                 stdout=sp.PIPE, text=True)
    p.stdout.readline()                       # espera a que lo haya tomado
    avisos = []
    with tr.cerrojo_e2e(ruta=ruta, sondeo=0.2, aviso=avisos.append) as espera:
        pass
    p.wait(timeout=60)
    check("la espera se MIDE (el otro lo tuvo ~3 s)", 1.5 <= espera <= 30,
          f"{espera:.1f}s")
    check("y se dice en el log una sola vez", len(avisos) == 1, str(avisos))

    # El puerto: un servidor escuchando se ve; cerrado, no.
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)
    puerto = srv.getsockname()[1]
    check("un puerto con alguien escuchando se ve ocupado", tr.puerto_ocupado(puerto))
    srv.close()
    check("y cerrado, libre", not tr.puerto_ocupado(puerto))

    # Un runner inyectado no toma el turno ni mira el puerto.
    otra = base / "no-debe-existir.lock"
    previa = os.environ.get("HARNESS_E2E_LOCK")
    os.environ["HARNESS_E2E_LOCK"] = str(otra)
    try:
        with tr._turno_de_checks(lambda cmd, cwd: (0, "1 passed")) as espera:
            pass
        code, _ = tr._correr_e2e(lambda cmd, cwd: (0, "1 passed"))
        check("el seco y las pruebas no toman turno ni crean cerrojo",
              code == 0 and espera == 0.0 and not otra.exists())
        # El turno de verdad cubre la bateria entera (C1 incluido), no solo el e2e.
        with tr._turno_de_checks(tr.run_cmd) as espera:
            check("⚠ con el runner de verdad, la bateria ENTERA corre con turno",
                  otra.exists() and desde_fuera_de(otra) == "ocupado")
        check("y al acabar la bateria se suelta", desde_fuera_de(otra) == "libre")

        # ⚠ Un 4173 ajeno PARA antes de ejecutar nada. `subprocess.run` se
        # intercepta: si la guarda fallara, esta prueba NO debe lanzar Playwright.
        lanzados = []
        original_run, original_ocupado = tr.subprocess.run, tr.puerto_ocupado
        original_gracia = tr.E2E_GRACIA_PUERTO
        tr.subprocess.run = lambda *a, **k: lanzados.append(a) or sp.CompletedProcess(a, 0, "", "")
        tr.puerto_ocupado = lambda *a: True
        tr.E2E_GRACIA_PUERTO = 0
        try:
            tr._correr_e2e(tr.run_cmd)
            check("⚠ un 4173 ajeno para la corrida", False, "no lanzo E2EInfraError")
        except tr.E2EInfraError as e:
            check("⚠ un 4173 ajeno PARA la corrida, sin puntuar al Coder",
                  "4173" in str(e) and not lanzados, f"lanzados={lanzados}")
        finally:
            tr.subprocess.run, tr.puerto_ocupado = original_run, original_ocupado
            tr.E2E_GRACIA_PUERTO = original_gracia
    finally:
        if previa is None:
            os.environ.pop("HARNESS_E2E_LOCK", None)
        else:
            os.environ["HARNESS_E2E_LOCK"] = previa

    # Sin variable, el cerrojo vive en el directorio COMUN de git: el mismo para
    # todos los worktrees del repo, que es el alcance del recurso.
    comun = sp.run(["git", "rev-parse", "--git-common-dir"], cwd=ROOT,
                   capture_output=True, text=True).stdout.strip()
    esperado = ((ROOT / comun).resolve() / "bearingworld-e2e.lock") if comun else None
    check("sin variable, el cerrojo vive en el directorio comun de git",
          esperado is not None and tr._ruta_cerrojo_e2e() == esperado,
          f"{tr._ruta_cerrojo_e2e()} vs {esperado}")


def test_reviewer_d_b():
    """D-B (PO 25-nov-2026) · el nodo Reviewer, con la llamada a Opus 5.5
    simulada (`CLAUDE.md` §5). Ni red ni clave: este job de la CI no la tiene."""
    print("\nD-B · nodo Reviewer (Opus 5.5), con el cliente simulado")
    import types
    from ..core import reviewer_llm
    from ..graph import run as runner
    from ..graph.nodes import reviewer as rv
    from ..graph.state import MAX_ATTEMPTS
    from .dry_run import TAREA, coder_falso, reviewer_falso, test_runner_seco

    # -- 1. Con la bandera apagada, el grafo de dos nodos y ni una arista mas.
    sin = runner.build_graph(coder=coder_falso([True]), test_runner=test_runner_seco)
    con = runner.build_graph(coder=coder_falso([True]), test_runner=test_runner_seco,
                             reviewer=rv.make_reviewer_node(complete=reviewer_falso()))
    check("bandera apagada: el grafo no tiene nodo reviewer",
          "reviewer" not in sin.get_graph().nodes, list(sin.get_graph().nodes))
    check("y encendida, si", "reviewer" in con.get_graph().nodes)
    check("el Reviewer arranca apagado por defecto (main)",
          "default=os.environ.get(\"HARNESS_REVIEWER\", \"\") == \"1\""
          in inspect_source(runner.main))

    # -- 2. El prompt: bloque estatico primero, con cache; lo variable, al final.
    tarea_html = dict(TAREA, inputs={"approved_html": "x.html", "tokens": "t.css"})
    leer = {"x.html": '<img src="data:image/png;base64,' + "A" * 500 + '">',
            "t.css": ":root{--bw-deep-steel:#000}"}.get
    files = {"app/src/a.tsx": "export const a = 1;", "app/src/b.css": ".x{}"}
    checks_ = [{"id": "C1", "ok": True, "estado": "verde", "detail": ""},
               {"id": "C3", "ok": False, "estado": "rojo", "detail": "#6B7A99"}]
    base = {"app/src/a.tsx": "export const a = 0;\n"}.get
    system, user = rv.build_request(tarea_html, files, checks_, 3, base, leer)
    otro_system, _ = rv.build_request(dict(tarea_html, task_id="OTRA"), files,
                                      checks_, 1, base, leer)
    check("dos bloques de sistema, los dos con cache_control (CLAUDE.md §5)",
          len(system) == 2 and all(b.get("cache_control") for b in system))
    check("⚠ el primero es estatico: identico entre tareas e intentos",
          system[0]["text"] == otro_system[0]["text"] == rv.INSTRUCCIONES)
    check("el HTML aprobado va en el contexto de la tarea, sin el base64",
          "data:(imagen base64 omitida)" in system[1]["text"]
          and "A" * 300 not in system[1]["text"])
    check("los tokens de diseño tambien", "--bw-deep-steel" in system[1]["text"])
    check("el diff de un fichero cambiado sale como diff",
          "-export const a = 0;" in user and "+export const a = 1;" in user)
    check("y el de uno nuevo, contra /dev/null", "--- /dev/null" in user)
    check("la salida cruda de los checks, verdes incluidos",
          "### C3 ROJO\n#6B7A99" in user and "### C1 VERDE" in user)
    check("nada variable en el system: ni el diff ni los checks",
          "#6B7A99" not in system[0]["text"] + system[1]["text"])
    sin_html = rv.build_request(TAREA, files, checks_, 3, base, leer)[0][1]["text"]
    check("sin HTML aprobado se dice, no se busca otro (F-016)",
          "no tiene HTML aprobado" in sin_html)

    # -- 3. El esquema no tiene sitio para codigo.
    campos = set(rv.SCHEMA["properties"]["causas"]["items"]["properties"])
    check("el esquema solo admite causa, donde y evidencia",
          campos == {"causa", "donde", "evidencia"}, campos)
    check("parse: JSON roto no vale", rv.parse_causas("{no") is None)
    check("parse: lista vacia sin sin_datos no vale",
          rv.parse_causas('{"causas": [], "sin_datos": ""}') is None)
    check("parse: lista vacia CON sin_datos si vale (decir que no se sabe)",
          rv.parse_causas('{"causas": [], "sin_datos": "no basta"}') is not None)

    # -- 4. El nodo: exito, fallo de la llamada y negativa.
    estado = {"task": TAREA, "attempt": MAX_ATTEMPTS, "files": files,
              "checks": checks_, "feedback": "### C3 ROJO\n#6B7A99",
              "verdict": "escalado", "metrics": []}
    falso = reviewer_falso()
    ok = rv.make_reviewer_node(complete=falso, leer_base=base)(estado)
    check("con causas: reabre la corrida para un intento mas",
          ok["verdict"] == "en_curso" and ok["revisado"] is True)
    check("⚠ la salida cruda sigue delante; las causas van detras",
          ok["feedback"].startswith("### C3 ROJO\n#6B7A99")
          and "CAUSAS PROBABLES" in ok["feedback"])
    check("el nodo pasa el esquema al cliente", falso.llamadas[0]["schema"] is rv.SCHEMA)
    rec = ok["revisiones"][0]
    esperado = round((800 * reviewer_llm.PRICE_IN + 1200 * reviewer_llm.PRICE_CACHE_WRITE
                      + 300 * reviewer_llm.PRICE_OUT) / 1e6, 6)
    check("coste real con la cache como la factura Anthropic (F-010)",
          rec["cost_usd"] == esperado, (rec["cost_usd"], esperado))
    check("y el equivalente en frio al lado (F-011)",
          rec["cost_usd_cold_equivalent"] == round(
              (2000 * reviewer_llm.PRICE_IN + 300 * reviewer_llm.PRICE_OUT) / 1e6, 6))
    check("su JSON no pisa el del intento que reviso",
          metrics.record_filename(rec) == f"reviewer_tras_intento_{MAX_ATTEMPTS}.json")

    def revienta(*a):
        raise ConnectionError("simulado")
    caido = rv.make_reviewer_node(complete=revienta, leer_base=base)(estado)
    check("si la llamada falla, escalado como sin Reviewer y sin fila inventada",
          caido == {"revisado": True, "verdict": "escalado"}, caido)
    negado = rv.make_reviewer_node(complete=reviewer_falso("refusal"),
                                   leer_base=base)(estado)
    check("si se niega, escalado; la llamada pagada si consta",
          negado["verdict"] == "escalado" and len(negado["revisiones"]) == 1
          and "INUTILIZABLE" in negado["revisiones"][0]["resultado"])

    # -- 5. La fila del CSV: se distingue sin leer texto libre.
    rec = dict(rec, corrida="-", reviewer=runner.etiqueta_reviewer(rec, True))
    fila = metrics.csv_row(rec, rec["resultado"])
    col = metrics.COLUMNS.index
    check("la columna `reviewer` existe y va antes de `resultado`",
          metrics.COLUMNS[-2:] == ["reviewer", "resultado"])
    check("la fila del Reviewer dice `revision`", fila[col("reviewer")] == "revision")
    check("con su modelo y sin ficheros",
          fila[col("modelo")] == "mock-reviewer-sin-coste" and fila[col("ficheros")] == "-")
    check("y no cuenta como primer intento limpio", fila[col("primer_intento_limpio")] == "-")
    metrics._assert_no_commas(fila)
    check("las etiquetas del Coder: apagado / encendido / tras-revision",
          [runner.etiqueta_reviewer({"attempt": a}, act) for a, act in
           ((1, False), (MAX_ATTEMPTS, True), (MAX_ATTEMPTS + 1, True))]
          == ["apagado", "encendido", "tras-revision"])

    # -- 6. El grafo entero: tres rojos, revision, intento extra, escalado.
    app = runner.build_graph(coder=coder_falso([False]), test_runner=test_runner_seco,
                             reviewer=rv.make_reviewer_node(
                                 complete=reviewer_falso(), leer_base=lambda r: None))
    final = app.invoke({"task": TAREA, "attempt": 0, "metrics": []},
                       {"recursion_limit": runner.RECURSION_LIMIT})
    with tempfile.TemporaryDirectory() as tmp:
        csv_tmp = pathlib.Path(tmp) / "m.csv"
        csv_tmp.write_text(",".join(metrics.COLUMNS) + "\n", encoding="utf-8")
        filas = runner.record_metrics(final, TAREA, pathlib.Path(tmp), csv_tmp,
                                      reviewer_activo=True)
    import csv as _csv
    leidas = [next(_csv.reader([f])) for f in filas]
    check("⚠ un solo intento extra, ni uno mas",
          final["attempt"] == MAX_ATTEMPTS + 1, final["attempt"])
    check("filas en orden: intentos, revision, intento extra",
          [r[col("reviewer")] for r in leidas]
          == ["encendido"] * MAX_ATTEMPTS + ["revision", "tras-revision"])
    check("y escala solo el ultimo",
          [r[col("escalado_a_humano")] for r in leidas]
          == ["no"] * (MAX_ATTEMPTS + 1) + ["si"])

    # -- 7. El volcado al vuelo (F-122) tambien guarda la revision.
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        volcado = runner.Volcado(tmp, TAREA, None, reviewer_activo=True)
        volcado.al_vuelo(final)
        check("la revision se vuelca en cuanto existe, sin esperar al final",
              (tmp / f"reviewer_tras_intento_{MAX_ATTEMPTS}.json").exists())
    check("el reloj sabe decir que el paso colgado es el Reviewer",
          "Reviewer" in runner._proximo_paso(
              {"metrics": [{"attempt": 3, "checks": [1]}], "verdict": "escalado"}))

    # -- 8. El cliente: modelo, pensamiento, esfuerzo y cache, sin red.
    capturado = {}

    class _Mensajes:
        def create(self, **kw):
            capturado.update(kw)
            return types.SimpleNamespace(
                content=[types.SimpleNamespace(type="thinking", thinking=""),
                         types.SimpleNamespace(type="text", text='{"causas": []}')],
                usage=types.SimpleNamespace(input_tokens=10,
                                            cache_creation_input_tokens=0,
                                            cache_read_input_tokens=90,
                                            output_tokens=5),
                stop_reason="end_turn", model="claude-opus-5-5")
    out = reviewer_llm.complete(system, user, rv.SCHEMA,
                                client=types.SimpleNamespace(messages=_Mensajes()))
    check("modelo claude-opus-5-5 por defecto", capturado["model"] == "claude-opus-5-5")
    check("pensamiento adaptativo y esfuerzo high (CLAUDE.md §3)",
          capturado["thinking"] == {"type": "adaptive"}
          and capturado["output_config"]["effort"] == "high")
    check("salida con el esquema (structured outputs)",
          capturado["output_config"]["format"]["schema"] is rv.SCHEMA)
    check("el system se pasa tal cual, con sus cache_control",
          capturado["system"] is system)
    check("sin temperature: Opus 5.5 la rechaza", "temperature" not in capturado)
    check("solo el texto, no el pensamiento", out["content"] == '{"causas": []}')
    check("entrada total = no cacheada + escrita + leida",
          out["acc"]["tokens_in"] == 100 and out["acc"]["cache_read"] == 90)

    # -- 9. Sin clave, para antes de gastar; y la clave no se imprime.
    guardada = os.environ.pop("ANTHROPIC_API_KEY", None)
    try:
        try:
            reviewer_llm.check_ready()
            check("sin ANTHROPIC_API_KEY, peta antes de gastar", False, "no peto")
        except reviewer_llm.ReviewerConfigError as e:
            check("sin ANTHROPIC_API_KEY, peta antes de gastar", True)
            check("y nombra la variable, no un fichero", "ANTHROPIC_API_KEY" in str(e))
        os.environ["ANTHROPIC_API_KEY"] = "sk-prueba-" + "x" * 30
        try:
            aviso = reviewer_llm.check_ready()
            check("con clave, arranca", True)
            check("y el aviso, si lo hay, no lleva la clave",
                  not aviso or "sk-prueba" not in aviso)
        except reviewer_llm.ReviewerConfigError as e:
            check("con clave, arranca", False, str(e))
    finally:
        os.environ.pop("ANTHROPIC_API_KEY", None)
        if guardada is not None:
            os.environ["ANTHROPIC_API_KEY"] = guardada


def test_el_registro_dice_que_modelo_contesto():
    """F-286 · DeepSeek retiro `deepseek-v4-flash` y sigue aceptando el nombre:
    sus peticiones las sirve otro modelo. El registro guardaba el nombre PEDIDO
    y por eso el cambio no se veia. Ahora guarda tambien el que contesto."""
    print("\nF-286 · el modelo que contesta, no solo el que se pide")
    original = llm.call
    respuestas = []

    def call_falso(messages, max_tokens, aviso=None):
        return respuestas.pop(0), 0.1

    def resp(modelo, finish="stop"):
        r = {"choices": [{"message": {"content": "x"}, "finish_reason": finish}],
             "usage": {"prompt_tokens": 1, "completion_tokens": 1}}
        if modelo:
            r["model"] = modelo
        return r

    llm.call = call_falso
    try:
        respuestas[:] = [resp("DeepSeek-V4.1-Flash-1017")]
        check("guarda el modelo que contesto",
              llm.complete([], 10)["served_model"] == "DeepSeek-V4.1-Flash-1017")
        respuestas[:] = [resp(None)]
        check("⚠ si la API no lo dice, `-`: no se copia el pedido como si se hubiera "
              "comprobado", llm.complete([], 10)["served_model"] == "-")
        respuestas[:] = [resp("a", "length"), resp("b")]
        check("y si cambia entre reintentos por truncado, constan los dos",
              llm.complete([], 10)["served_model"] == "a;b")
    finally:
        llm.call = original

    check("la tarifa es la verificada el 25-nov (columna deepseek-flash, punta)",
          (pricing.PRICE_IN_HIT, pricing.PRICE_IN_MISS, pricing.PRICE_OUT,
           pricing.PRICE_TABLE_DATE) == (0.006, 0.30, 1.20, "2026-11-25")
          or bool(os.environ.get("DS_PRICE_IN_HIT")))


def inspect_source(fn) -> str:
    import inspect
    return inspect.getsource(fn)


def main() -> int:
    # ⚠ SIN ESTO, LA SUITE MUERE AL REDIRIGIR SU SALIDA EN WINDOWS, y muere en
    # mitad de una prueba: Python usa la codificacion de la consola —cp1252 aqui—
    # y el primer nombre de prueba con un caracter fuera de ese rango levanta
    # `UnicodeEncodeError`. Lo que se ve entonces es una suite que **se corta sin
    # decir por que**, con las pruebas anteriores en verde y ninguna señal de que
    # falten las siguientes. Es la tercera variante del mismo fallo del proyecto
    # (F-019 en la siembra, F-037 en la clave de Supabase): el veredicto sobrevive
    # y la razon no.
    #
    # En CI no pasaba —Linux va en UTF-8— asi que solo rompia en la maquina donde
    # se desarrolla, que es la peor forma de romper.
    for flujo in (sys.stdout, sys.stderr):
        if hasattr(flujo, "reconfigure"):
            flujo.reconfigure(encoding="utf-8", errors="replace")

    test_palette()
    test_idiomatic()
    test_metrics()
    test_pricing_guard()
    test_pricing_date_guard()
    test_parse()
    test_toolchain()
    test_e2e_real_va_contra_el_proyecto_aislado()
    test_playwright_no_hereda_no_color()
    test_c2_paths()
    test_c2_no_cuenta_un_e2e_saltado()
    test_prompt_inputs()
    test_ansi_no_llega_al_modelo()
    test_reintento_ensena_el_artefacto()
    test_metricas_guardan_el_artefacto()
    test_estado_de_check()
    test_el_feedback_no_esconde_fallos()
    test_fuera_de_contrato_no_puntua()
    test_c1_solo_corre_los_unitarios_de_la_tarea()
    test_important_no_es_un_import()
    test_transporte_no_gasta_intento()
    test_dos_corridas_no_caben_a_la_vez()
    test_el_plazo_de_pared_no_tira_lo_pagado()
    test_el_guardia_cruza_tarea_y_contrato()
    test_c2_reparte_las_culpas_del_e2e()
    test_la_corrida_escribe_su_propio_log()
    test_el_csv_de_orquestacion_no_pierde_historia()
    test_seco_construye_el_prompt_del_coder()
    test_el_medidor_no_se_para_con_un_modelo_sin_tarifa()
    test_el_medidor_cuenta_subagentes_y_tarifa_haiku_por_tramos()
    test_la_matriz_de_trazabilidad_cubre_cada_escenario()
    test_segundo_proveedor_no_toca_el_primero()
    test_el_e2e_no_se_cruza_entre_arboles()
    test_la_muerte_por_infraestructura_no_tira_lo_pagado()
    test_reviewer_d_b()
    test_el_registro_dice_que_modelo_contesto()
    print()
    if fallos:
        print(f"FALLAN {len(fallos)}: {', '.join(fallos)}")
        return 1
    print("Todas en verde.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
