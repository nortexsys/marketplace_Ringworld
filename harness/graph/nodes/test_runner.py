"""Nodo Test-runner. **No lleva LLM, y eso es la decision, no un atajo.**

`Plan §6` sobre por que fallo `generate_screen.py`: *"un LLM revisaba la salida de
otro LLM sin verdad de referencia"*. Aqui se ejecutan procesos y se leen codigos de
salida. El modelo que `CLAUDE.md` §3 asigna al nodo Test-runner queda sin usar en el
MVP; si algun dia hace falta juicio, se decidira con datos de fallo delante.

La rubrica es la de SP-1 (`findings-register.md`, notas de la puerta). Cuatro
criterios automaticos; **C5 ("¿lo mantendrias?") es del PO y no lo da una maquina**.

  C1  compila            npm run typecheck (el proyecto entero) + los unitarios
                         de la tarea, `acceptance.unit` (F-298, PO 9-dic-2026)
  C2  renderiza          los tests de aceptacion, escritos ANTES por Claude Code
  C3  tokens             checks.check_palette
  C4  React idiomatico   checks.check_idiomatic

Cuatro reglas que vienen de sangre derramada:

  F-015 · **un check que no se puede ejecutar es ROJO, nunca ausente.** Un `skip`
          condicional reporto "2 passed" habiendo ejecutado cero tests de la puerta,
          y paso dos veces. Se lee el numero de checks ejecutados, no el de verdes.
  F-025 · **C2 se evalua sobre el PANEL DE CONTENIDO, no sobre el shell.** El HTML de
          cada pantalla lleva un shell que ha derivado del shell base aprobado — en
          INV-01 hay cinco diferencias, y una es que el HTML contradice a su propio
          spec. Juzgar el shell en cada pantalla solo produce falsos rojos. Por eso
          C2 son los tests de aceptacion de la tarea, no una comparacion con el mock.
  F-024 · los checks de formato comparan contra la **funcion de formato**, nunca
          contra la cifra del mock. Vive en los tests de aceptacion, que los escribe
          Claude Code sabiendo esto.
  F-003 · C3 contra §1.1 + §1.4 + §1.5, nunca §1.1 a secas. Ver `checks.py`.

**El feedback que vuelve al Coder es el `detail` de los checks rojos, y solo eso.**
Nada redactado por un humano ni por otro modelo: si se redacta, se inyecta la
solucion y el intento 2 deja de medir al Coder.
"""
import contextlib
import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import tempfile
import time

from ..checks import check_idiomatic, check_palette, read_tokens
from ..state import MAX_ATTEMPTS, HarnessState

ROOT = pathlib.Path(__file__).resolve().parents[3]
APP = ROOT / "app"

# ⚠ EL BYTE ESC ES OPCIONAL EN ESTE PATRON, Y ESA ES LA GRACIA (F-068).
#
# La salida de vitest llegaba aqui con el ESC (0x1B) ya perdido por el camino y
# el resto de la secuencia intacto: `[36m`, `[39m`, `[1m`, `[0m`... Un
# `re.sub(r'\x1b\[[0-9;]*m', ...)` de manual NO limpia eso, porque lo que queda
# no es una secuencia de escape: es texto. Medido el 12-ago sobre la corrida de
# VND-01: **72 secuencias en el feedback del intento 1 y 70 en el del 2**, todas
# sin ESC.
#
# Y no es cosmetico. En el intento 3 el Coder recibio ese texto, se lo creyo, y
# escribio literalmente:
#
#   import type { SentOffer, SortColumn, SortDirection, [1m, [0m } from '...';
#
# El fichero dejo de parsear. **El intento 3 salio PEOR que el 1** —que solo
# tenia tres errores de tipo— y la corrida escalo con un error de sintaxis que no
# habia escrito nadie. Es el segundo mecanismo que invalidaba las medidas, junto
# con F-064.
_ANSI = re.compile(r"\x1b?\[[0-9;]*m")


def strip_ansi(text: str) -> str:
    """Quita los codigos de color, con o sin su ESC delante."""
    return _ANSI.sub("", text or "")


def resolve(program: str) -> str:
    """La ruta real del ejecutable, o el nombre tal cual si no aparece.

    **En Windows `npm` es `npm.CMD`, y `subprocess` con `shell=False` no aplica
    PATHEXT**: la llamada muere con `WinError 2` antes de arrancar nada. El dia 5
    eso reporto C1 y C2 en ROJO en los tres intentos de MSG-01 sin haber ejecutado
    ni un test, y el feedback que volvio al Coder fue *"no se pudo ejecutar npm"* —
    ruido puro, tres veces pagado. La regla de F-015 (un check que no se puede
    ejecutar es rojo) hizo justo lo que debia; el fallo era que no se podia
    ejecutar. `shell=True` lo arreglaria tambien, y no se usa: mete la linea por
    un interprete de comandos y las rutas con espacios -`C:\\Program Files`- dejan
    de ser un argumento."""
    return shutil.which(program) or program


def check_toolchain_or_exit() -> None:
    """Antes de llamar al Coder: que las herramientas de C1 y C2 existan.

    Sin `npm` y `npx` los cuatro checks son inejecutables, asi que la corrida solo
    puede acabar escalando — pero **despues** de pagar los tres intentos. Es lo
    que paso el dia 5 con MSG-01: $0.0345 y tres artefactos evaluados a ciegas.
    Misma idea que `pricing.check_prices_or_exit()`: lo que hace inutil la corrida
    entera se comprueba antes de gastar, no al llegar al primer check."""
    faltan = [p for p in ("npm", "npx") if not shutil.which(p)]
    if faltan:
        raise SystemExit(
            "No estan en el PATH: " + ", ".join(faltan) + ".\n"
            "C1 y C2 no se podrian ejecutar y la corrida acabaria escalando sin "
            "haber probado nada. Se para antes de llamar al Coder.")


# -----------------------------------------------------------------------------
# F-184 · el feedback del reintento del e2e iba lleno de avisos de Node.
#
# Playwright pone `FORCE_COLOR=1` a CADA worker y al webServer por su cuenta
# (`runner/index.js`, `DEFAULT_ENVIRONMENT_VARIABLES` y `WorkerHost`), pisando el
# `FORCE_COLOR=0` de aqui. Con `NO_COLOR=1` heredado, cada uno de esos procesos
# arranca con las DOS variables y Node avisa: «The 'NO_COLOR' env is ignored due
# to the 'FORCE_COLOR' env being set», mas la linea de `--trace-warnings`. Y
# Playwright reinicia el worker tras cada test fallido: **dos lineas de ruido por
# fallo**. En ADMIN-02 fueron 36 de las 49 lineas del feedback, y el recorte de
# `_tail` se quedaba con el ruido y tiraba la razon del fallo. Sale igual en las
# corridas de agosto: no es del experimento.
#
# En Playwright `NO_COLOR` no apaga nada —los workers reciben `FORCE_COLOR=1`
# igualmente— y solo produce los avisos, asi que ahi no se pone. El resto de
# herramientas (vitest, tsc) sigue con las dos: son las que la necesitan.
# F-230 · el e2e del arnes ya no corre contra produccion. Este script traduce las
# `SUPABASE_E2E_*` de `app/.env` a las `VITE_*` que lee el build y lanza `npm run e2e`
# contra `bearingworld-e2e`: las altas de prueba y las cuentas del PO que viven en
# produccion dejan de romper la suite.
E2E_SCRIPT = "scripts/run-e2e-against-e2e-project.mjs"


def _es_playwright(cmd: list) -> bool:
    return "playwright" in cmd or E2E_SCRIPT in cmd


def _entorno_sin_color(cmd: list) -> dict:
    env = {**os.environ, "NO_COLOR": "1", "FORCE_COLOR": "0"}
    if _es_playwright(cmd):
        env.pop("NO_COLOR")
    return env


# F-297 · la suite e2e completa ya tarda 15-17 min y 900 s la cortaba sin que
# fallara ninguna prueba. 1.800 s por comando desde el 6-dic-2026 (PO, opcion 1 del
# hallazgo). `HARNESS_PLAZO_COMANDO` (segundos) lo cambia para una corrida.
PLAZO_POR_COMANDO = int(os.environ.get("HARNESS_PLAZO_COMANDO") or 1800)


def run_cmd(cmd: list, cwd: pathlib.Path) -> tuple:
    """(codigo, salida). Se inyecta en `test_runner_node` para poder correr el
    grafo en seco sin arrancar npm."""
    try:
        # `text=True` a secas decodifica con la codificacion de la consola —
        # cp1252 en este Windows— y la salida de vitest lleva UTF-8 (los ticks,
        # las cajas, los nombres con diacriticos de la siembra). El hilo lector de
        # `subprocess` revienta con UnicodeDecodeError, la salida se pierde entera
        # y el check queda ROJO **sin detalle**: el feedback que vuelve al Coder es
        # una cabecera vacia. Tercera variante del mismo fallo en un dia — el
        # veredicto sobrevive y la razon no.
        # `NO_COLOR` y `FORCE_COLOR=0` apagan el color EN ORIGEN, que es donde hay
        # que apagarlo: limpiar despues es un parche que depende de acertar con el
        # patron, y ya se fallo una vez (F-068). Los dos porque no hay uno solo
        # que respeten todos: `NO_COLOR` es la convencion (no-color.org) y vitest
        # y tsc miran `FORCE_COLOR`. `strip_ansi` de abajo se queda igualmente
        # como red: `npx` no propaga el entorno a todo lo que arranca.
        env = _entorno_sin_color(cmd)
        p = subprocess.Popen([resolve(cmd[0]), *cmd[1:]], cwd=cwd,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                             encoding="utf-8", errors="replace", shell=False, env=env)
    except FileNotFoundError as e:
        return 127, f"no se pudo ejecutar {' '.join(cmd)}: {e}"
    # ⚠ F-300 · `subprocess.run(..., timeout=)` mata SOLO al hijo directo y luego espera a
    # que se cierren las tuberias. En Windows los nietos (`cmd` → Playwright → workers ->
    # `vite preview`) las tienen abiertas, asi que el plazo vencia y el arnes esperaba
    # para siempre: OPER-CIRCULOS se quedo 9 h colgada el 7-dic con la suite en marcha.
    # Al vencer se mata el arbol entero y se recoge lo que haya.
    try:
        out, err = p.communicate(timeout=PLAZO_POR_COMANDO)
    except subprocess.TimeoutExpired:
        _matar_arbol(p)
        try:
            out, err = p.communicate(timeout=60)
        except subprocess.TimeoutExpired:
            out, err = "", ""
        return 124, f"timeout ejecutando {' '.join(cmd)}\n" + _tail(strip_ansi((out or "") + (err or "")))
    return p.returncode, strip_ansi((out or "") + (err or ""))


def _matar_arbol(p: subprocess.Popen) -> None:
    """Mata el proceso y todos sus descendientes (F-300)."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"],
                       capture_output=True, timeout=60)
    else:
        p.kill()


def _tail(text: str, lines: int = 40) -> str:
    """Salida cruda, recortada. Recortar por el final es lo correcto: el error de
    tsc y el resumen de vitest van abajo."""
    return "\n".join((text or "").strip().split("\n")[-lines:])


# -----------------------------------------------------------------------------
# F-114 · el recorte de 40 lineas decide CUAL de los fallos ve el Coder, y con
# mas de dos elige por posicion en el fichero, no por importancia.
#
# El docstring de `_tail` justifica recortar por el final diciendo que "el
# resumen de vitest va abajo". **Para tsc es cierto; para vitest es falso:**
# abajo va el ULTIMO fallo, no el resumen. En la remedicion del 28-ago eso costo
# dos tareas del corpus enteras —evidencia recuperada de las transcripciones,
# porque los JSON por intento se perdieron (F-115):
#
#   SRCH-01, intento 3 · **13 fallos**. El Coder vio el [12/13] y el [13/13], que
#   son los dos sintomas mas aguas abajo (`sendInquiries` llamado **0** veces, no
#   2). Los once que explican por que nunca llego a llamarse no salieron del
#   recorte en ninguno de los tres intentos.
#   MSG-01, intento 3 · **6 fallos**. Los tres que dominan el recorte —[4/6],
#   [5/6], [6/6]— son el bloque rotulado `Realtime — FUERA del contrato del
#   arnes`. Lo ultimo que se le pidio arreglar es lo unico que su tarea no le
#   manda construir (F-116).
#
# Y esto contesta la pregunta que abrio F-112. PANEL-01 y VND-01 fallaban por UN
# test, que cabe entero en 40 lineas, y con el bucle arreglado convergieron;
# SRCH-01 y MSG-01 fallaban por seis y por trece. **La discrepancia no estaba en
# el modelo: estaba en cuanto le contabamos.** Un feedback que depende del numero
# de fallos no mide al Coder, mide el tamaño de la salida.
#
# El inventario va DELANTE del recorte y no lo sustituye: el detalle del ultimo
# fallo sigue sirviendo; lo que faltaba era saber que no era el unico.
# -----------------------------------------------------------------------------
_FAIL = re.compile(r"^\s*FAIL\s+(\S.*)$", re.M)
_ERROR_TSC = re.compile(r"^\s*(\S+\(\d+,\d+\): error TS\d+: .*)$", re.M)
_CONTADOR = re.compile(r"\[(\d+)/(\d+)\]")


def _inventario(out: str, maximo: int = 30) -> str:
    """La lista COMPLETA de lo que fallo, para ir delante del recorte.

    Devuelve cadena vacia si no reconoce ningun fallo: entonces el recorte a
    secas es lo unico que hay y no se le añade una cabecera que mienta.
    """
    texto = out or ""
    fallos = []
    for patron in (_FAIL, _ERROR_TSC):
        for m in patron.finditer(texto):
            linea = m.group(1).strip()
            if linea not in fallos:
                fallos.append(linea)
    if not fallos:
        return ""

    # vitest numera cada fallo `[n/m]`, y `m` es el total: mejor fuente que
    # nuestras cabeceras, porque no depende de que sepamos reconocerlas todas.
    totales = [int(m.group(2)) for m in _CONTADOR.finditer(texto)]
    total = max(totales + [len(fallos)])

    cuerpo = "\n".join("  - " + f for f in fallos[:maximo])
    if len(fallos) > maximo:
        cuerpo += f"\n  - ...y {len(fallos) - maximo} mas"
    return (f"{total} fallo(s) en total, no solo el ultimo. Lista completa:\n"
            f"{cuerpo}\n\n--- ultimas lineas de la salida ---")


def _detalle(cabecera: str, out: str) -> str:
    """Cabecera, inventario completo y recorte, en ese orden: primero QUE fallo,
    despues el detalle de lo ultimo. F-114."""
    return "\n".join(p for p in (cabecera, _inventario(out), _tail(out)) if p)


def _dependencies() -> set:
    pkg = json.loads((APP / "package.json").read_text(encoding="utf-8"))
    return set(pkg.get("dependencies", {})) | set(pkg.get("devDependencies", {}))


# -----------------------------------------------------------------------------
# F-033 · el tercer estado de un check
#
# ⚠ `rojo` E `inejecutable` SE REGISTRABAN IGUAL, Y NO SON LO MISMO.
#
#   rojo         = el check MIRO el artefacto y dijo que no. Dato sobre el modelo.
#   inejecutable = el check NO LLEGO A MIRAR. No dice nada del modelo.
#
# F-015 zanjo que un check que no se puede ejecutar cuenta como ROJO, y **para
# decidir sigue siendo correcto**: una corrida asi no se da por buena. Para MEDIR
# son cosas distintas, y el objetivo 4 vive de esa medicion.
#
# La prueba de que hacia falta esta en el CSV: las tres filas de
# `MSG-01/corrida-01-checks-ciegos` dicen `FALLA 1/4 (rojo: C1;C2;C4)` con `npm`
# fuera del PATH — el arnes no evaluo nada y se pago la llamada igual—, y se leen
# exactamente igual que un fallo de tipos del artefacto.
#
# ⚠ Y NO SE PUEDE DEDUCIR DEL CODIGO DE SALIDA, que era la tentacion. Comprobado
# sobre las corridas guardadas: `corrida-01` sale con **127** (comando no
# encontrado) pero `corrida-02` sale con **1** — vitest arranco, dijo "No test
# files found" y devolvio 1, indistinguible de "los tests fallaron". Por eso cada
# check lo DECLARA en el sitio donde sabe que no miro, y el codigo de salida es
# solo la red de seguridad.
# -----------------------------------------------------------------------------
VERDE, ROJO, INEJECUTABLE = "verde", "rojo", "inejecutable"

# 127 = comando no encontrado · 124 = timeout. En los dos casos no hubo proceso
# que mirara nada.
_SIN_PROCESO = (127, 124)


def _no_miro(code: int, out: str) -> bool:
    """Si el proceso arranco pero no llego a evaluar el artefacto."""
    return code in _SIN_PROCESO or "No test files found" in (out or "")


def _rojo(check_id: str, detail: str, code: int = 0, out: str = "") -> dict:
    estado = INEJECUTABLE if _no_miro(code, out) else ROJO
    return {"id": check_id, "ok": False, "estado": estado, "detail": detail}


def _check_c1(task, runner) -> dict:
    code, out = runner(["npm", "run", "typecheck"], APP)
    if code != 0:
        return _rojo("C1", _detalle(f"npm run typecheck (exit {code})", out), code, out)
    # ⚠ F-298 · SOLO LOS UNITARIOS DE LA TAREA, no la suite entera (PO, 9-dic-2026:
    # «Solo unitarios tarea»).
    #
    # Hasta el 8-dic C1 corria `test:arnes` entero para que una pantalla nueva no
    # rompiera las de al lado (F-070). Pero el metodo deja en el arbol contratos en
    # ROJO contra esqueletos, y con dos a la vez ninguna tarea podia salir verde:
    # INV-08 escalo con 52 rojos que eran todos del contrato de OPER-CIRCULOS.
    #
    # Lo que F-070 protegia sigue cubierto por otro sitio: el typecheck de arriba es
    # del proyecto entero, C2 corre la suite e2e ENTERA (D-09-03 a) y la CI corre
    # todos los unitarios en cada commit que no sea `[skip ci]`.
    #
    # `test:arnes` y no `vitest` a secas: su config sigue sacando los
    # `*.fuera-de-contrato.*` (F-116 / B-011), aunque ninguna tarea los declare.
    unit = (task.get("acceptance") or {}).get("unit") or []
    if not unit:
        return {"id": "C1", "ok": True, "estado": VERDE,
                "detail": "typecheck limpio; la tarea no declara unitarios"}
    rel = [str(pathlib.Path(p).relative_to("app")) for p in unit]
    code, out = runner(["npm", "run", "test:arnes", "--", *rel], APP)
    if code != 0:
        return _rojo("C1", _detalle(f"npm run test:arnes de la tarea (exit {code})", out),
                     code, out)
    return {"id": "C1", "ok": True, "estado": VERDE,
            "detail": f"typecheck limpio y unitarios de la tarea en verde ({len(unit)} fichero(s))"}


# -----------------------------------------------------------------------------
# F-134 · A QUIEN SE LE APUNTA UN FALLO DEL E2E
#
# `D-09-03 (a)` (PO, 12-ago) dice que **C2 corre SIEMPRE la suite e2e ENTERA**, y
# su motivo sigue entero: `F-070`, `LOGIN-01` salio 4/4 verde colgando la suite
# completa. **Eso no se toca: se sigue corriendo entera y se sigue mirando.**
#
# Lo que se arregla es otra cosa: A QUIEN SE LE APUNTA el fallo. La tarea de
# `MSG-01` le ORDENA al Coder no cablear `onOpenThread` —«la recibes y la
# IGNORAS», congelado por `F-118` cuando `App.tsx` todavia no la pasaba—, y seis
# tests del bloque `MSG-02 · un hilo real` necesitan justo ese cable para abrir
# la pantalla. Resultado: `MSG-01` no podia sacar 4/4 **por construccion**, y
# tres corridas lo apuntaron como fallo del artefacto. C2 decia la verdad sobre
# la APLICACION y una mentira sobre el CODER, y solo habia una casilla para las
# dos.
#
# Es `F-116` llevado al e2e, y con la misma forma: **el recorte lo hace quien
# mide.** Alli fue `vitest.config.arnes.ts` sacando los `*.fuera-de-contrato.*`
# —tests obligatorios del producto, «Realtime, el cableado entre pantallas», que
# ninguna tarea del corpus encarga—. Aqui no vale un fichero aparte, porque esos
# seis tests **SI son del contrato de `MSG-02`**: solo estan fuera del de
# `MSG-01`. Asi que la exclusion es por TAREA, y va donde va todo en este
# proyecto desde hace nueve veces: **declarada en la tarea**, test por test y con
# su motivo escrito.
#
# ⚠ LAS CUATRO CERRADURAS, porque una exclusion mal hecha ES el hueco de F-070:
#   1. La suite corre ENTERA igual, y cada fallo excusado se imprime con su
#      nombre y su motivo. Nada se calla; lo que cambia es a quien se le cobra.
#   2. Se excusa por TEST, nunca por fichero ni por bloque. Un `MSG-02` entero
#      excusado de un plumazo seria el agujero otra vez, con permiso.
#   3. Si playwright dice «N failed» y no se saben leer N lineas, **no se reparte
#      nada**: rojo entero. La duda se resuelve siempre contra el Coder. Cobrar
#      de mas se descubre leyendo; cobrar de menos es F-070.
#   4. Una exclusion que ya no usa nadie —porque el test que excusaba pasa, o le
#      han cambiado el titulo— se CANTA. Una exclusion caducada es un hueco
#      abierto que nadie esta mirando, y es exactamente por donde esto se
#      pudriria dentro de tres semanas.
_E2E_FALLO = re.compile(r"^\s*\[[^\]\n]+\]\s*›\s*(\S.*?)\s*$", re.M)
_E2E_CUANTOS = re.compile(r"^\s*(\d+)\s+failed\s*$", re.M)

# F-166 · un e2e DECLARADO que se salta no ha mirado nada, y C2 lo daba por verde.
#
# `admin-requests.spec.ts` hace `test.skip(!haveOperatorCreds)` fuera de CI, y en
# la maquina del PO no habia `E2E_OPERATOR_PASSWORD`: la corrida de ADMIN-01 del
# 14-sep salio "suite e2e completa (cubre los 1 declarados)" con sus cuatro tests
# saltados. Es F-015 al pie de la letra -un `skip` condicional contado como
# verde- y paso igual, porque C2 miraba el codigo de salida y no QUE se ejecuto.
# Playwright sale con 0 aunque se salte todo.
#
# Se lee del reporter `list` (el de fuera de CI): cada test saltado es una linea
# `  -   12 [chromium] › e2e/x.spec.ts:63:3 › ...` (con `\` en Windows), y el
# resumen dice `N skipped`. Cerradura: si el resumen cuenta saltados y no se
# pueden leer uno por uno, no se puede saber si el contrato declarado corrio, y
# eso tampoco es verde.
_E2E_SALTADO = re.compile(
    r"^\s*-\s+\d+\s+\[[^\]\n]+\]\s*›\s*(\S+?):\d+:\d+\s*›\s*(.*?)\s*$", re.M)
_E2E_SALTADOS_CUANTOS = re.compile(r"^\s*(\d+)\s+skipped\s*$", re.M)


def _excusas_de_la_tarea(task: dict) -> list:
    """Los tests del e2e que la TAREA declara imposibles para el Coder."""
    acc = task.get("acceptance") or {}
    return [d for d in (acc.get("e2e_fuera_de_contrato") or [])
            if isinstance(d, dict) and d.get("test")]


def _repartir_culpas(out: str, excusas: list) -> tuple:
    """(imputables, excusados, exclusiones_muertas, se_pudo_repartir)."""
    fallos = _E2E_FALLO.findall(out or "")
    dice = [int(n) for n in _E2E_CUANTOS.findall(out or "")]
    # Cerradura 3.
    if not fallos or (dice and max(dice) != len(fallos)):
        return fallos, [], [], False
    imputables, excusados, usadas = [], [], set()
    for f in fallos:
        d = next((d for d in excusas if d["test"] in f), None)
        if d is None:
            imputables.append(f)
        else:
            excusados.append((f, d.get("motivo") or "sin motivo declarado"))
            usadas.add(d["test"])
    muertas = [d["test"] for d in excusas if d["test"] not in usadas]
    return imputables, excusados, muertas, True


def _e2e_sin_ejecutar(out: str, e2e: list) -> str:
    """F-166 · por que el e2e declarado NO ha mirado el artefacto, o "" si lo miro."""
    lineas = _E2E_SALTADO.findall(out or "")
    dice = sum(int(n) for n in _E2E_SALTADOS_CUANTOS.findall(out or ""))
    if dice and dice != len(lineas):
        return (f"playwright dice {dice} test(s) saltados y solo se leen {len(lineas)} "
                f"uno por uno: no se puede saber si el e2e declarado se ejecuto")
    declarados = {str(pathlib.PurePosixPath(p).relative_to("app")) for p in e2e}
    saltados = [f"{f} › {t}" for f, t in lineas if f.replace("\\", "/") in declarados]
    if not saltados:
        return ""
    return (f"{len(saltados)} test(s) del e2e DECLARADO se saltaron y no miraron nada:\n"
            + "\n".join(f"  · {t}" for t in saltados)
            + "\nCausa habitual: faltan credenciales en este entorno (p. ej. "
              "E2E_OPERATOR_PASSWORD para ADMIN-01)")


def _c2_sin_ejecutar(motivo: str) -> dict:
    return {"id": "C2", "ok": False, "estado": INEJECUTABLE,
            "detail": "F-166 · " + motivo + ".\nF-015: un check que no se puede "
                      "ejecutar no es verde"}


def _parte_de_excusas(excusados: list, muertas: list) -> str:
    """Lo excusado, siempre por escrito. Cerraduras 1 y 4."""
    trozos = []
    if excusados:
        trozos.append(
            f"{len(excusados)} fallo(s) de la suite e2e NO se le apuntan al Coder: la "
            f"tarea los declara fuera de su contrato (F-134). La suite se corrio "
            f"ENTERA y aqui estan, uno por uno:\n"
            + "\n".join(f"  · {t}\n      motivo: {m}" for t, m in excusados))
    if muertas:
        trozos.append(
            "⚠ EXCLUSIONES CADUCADAS: la tarea excusa test(s) que hoy no fallan, o a "
            "los que les han cambiado el titulo — " + "; ".join(repr(t) for t in muertas)
            + ". Una exclusion que no usa nadie es un hueco abierto sin vigilar: "
              "quitala de la tarea.")
    return "\n".join(trozos)


# -----------------------------------------------------------------------------
# DOS ARBOLES, UN SOLO PUERTO Y UNA SOLA BASE (experimento de dos brazos, 19-sep)
#
# El cerrojo de `run.py` (F-121) es POR ARBOL: vive en `ROOT/harness/`, asi que
# dos worktrees tienen dos cerrojos y los dos se dejan tomar. Para `app/src` es
# lo correcto —cada arbol escribe en el suyo—, pero la suite e2e usa dos cosas
# que no son de ningun arbol:
#
#   1. EL PUERTO 4173. `reuseExistingServer: !isCI` (app/playwright.config.ts):
#      en local, si algo ya responde ahi, Playwright lo REUTILIZA. La segunda
#      corrida probaria el build de la primera y firmaria su veredicto como
#      propio. Es F-121 otra vez, y otra vez sin un solo error.
#   2. LA BASE DE DEMO. `fixture.setup.ts` borra y repone los hilos al empezar y
#      `restore` los repone al acabar: dos suites a la vez se borran los datos la
#      una a la otra a media prueba, y el rojo cae sobre un Coder que no lo causo.
#
# Asi que la BATERIA DE CHECKS se serializa entre arboles, con un cerrojo en el
# directorio comun de git —el unico sitio que comparten todos los worktrees del
# repo—, y la espera se MIDE y se dice en el log: no es tiempo del Coder ni de
# los checks. El turno cubre C1 y C2 enteros y no solo el e2e: en una maquina
# con dos brazos midiendose, el `npm run build` de uno compite con el vitest del
# otro, y un test que tarda de mas no se distingue de un test roto.
# El cerrojo es del sistema operativo (`msvcrt.locking` / `flock`): si el
# proceso muere, o el plazo de pared sale por `os._exit`, se suelta solo. Un
# cerrojo que sobrevive a su dueño es F-124.
#
# Y una comprobacion que protege tambien a una corrida sola: con el turno ya
# tomado, si algo responde en el 4173 NO es de este arbol, y la corrida PARA en
# vez de probar un build ajeno. Parar y no puntuar: un rojo de infraestructura
# devuelto al Coder se paga como un intento y no mide nada (F-033).
# -----------------------------------------------------------------------------
E2E_PUERTO = 4173          # `webServer.url` de app/playwright.config.ts
E2E_GRACIA_PUERTO = 30     # s para que muera el `preview` del turno anterior


class E2EInfraError(RuntimeError):
    """El e2e no puede ejecutarse sin probar algo que no es este arbol."""


def _ruta_cerrojo_e2e() -> pathlib.Path:
    propia = os.environ.get("HARNESS_E2E_LOCK")
    if propia:
        return pathlib.Path(propia)
    try:
        comun = subprocess.run(["git", "rev-parse", "--git-common-dir"], cwd=ROOT,
                               capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        comun = ""
    # `--git-common-dir` es relativo en el checkout principal (`.git`) y absoluto
    # en un worktree; `ROOT / x` resuelve los dos. Sin git, el temporal del
    # usuario, que tambien es comun a los arboles de esta maquina.
    base = (ROOT / comun) if comun else pathlib.Path(tempfile.gettempdir())
    return base.resolve() / "bearingworld-e2e.lock"


def _bloquear(fh) -> None:
    """Sin espera: `OSError` si otro proceso lo tiene."""
    fh.seek(0)
    if os.name == "nt":
        import msvcrt
        msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        import fcntl
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)


def _desbloquear(fh) -> None:
    fh.seek(0)
    if os.name == "nt":
        import msvcrt
        msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
    else:
        import fcntl
        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)


@contextlib.contextmanager
def cerrojo_e2e(ruta: pathlib.Path = None, sondeo: float = 2.0, aviso=print):
    """Turno exclusivo de la suite e2e entre todos los arboles del repo. Devuelve
    los segundos que hubo que esperar. Sin tope propio a proposito: quien acota
    un turno colgado es el plazo de pared de `run.py` (F-122), no esto."""
    ruta = ruta or _ruta_cerrojo_e2e()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fh = open(ruta, "a+b")
    t0 = time.time()
    try:
        avisado = False
        while True:
            try:
                _bloquear(fh)
                break
            except OSError:
                if not avisado:
                    aviso(f"  e2e: otro arbol tiene la suite en marcha; espero turno "
                          f"({ruta})")
                    avisado = True
                time.sleep(sondeo)
        try:
            yield time.time() - t0
        finally:
            with contextlib.suppress(OSError):
                _desbloquear(fh)
    finally:
        fh.close()


def puerto_ocupado(puerto: int = E2E_PUERTO) -> bool:
    """Si algo acepta conexiones en `localhost:puerto` (IPv4 o IPv6)."""
    try:
        with socket.create_connection(("localhost", puerto), timeout=2):
            return True
    except OSError:
        return False


def _turno_de_checks(runner):
    """El turno exclusivo de la bateria de checks entre arboles.

    Un `runner` inyectado (el seco, las pruebas) no arranca procesos, no abre
    puertos y no toca la base: no hay nada que proteger y no se toma turno."""
    if runner is not run_cmd:
        return contextlib.nullcontext(0.0)
    return cerrojo_e2e()


def _correr_e2e(runner) -> tuple:
    """(codigo, salida) de la suite e2e entera.

    El turno ya lo tiene el nodo (`_turno_de_checks`); aqui solo se comprueba que
    el 4173 esta libre, que es lo ultimo que se puede mirar antes de arrancar."""
    cmd = ["npx", "playwright", "test"]
    if runner is not run_cmd:
        return runner(cmd, APP)
    # F-230: la suite real va contra `bearingworld-e2e`, no contra produccion.
    cmd = ["node", E2E_SCRIPT]
    limite = time.time() + E2E_GRACIA_PUERTO
    while puerto_ocupado() and time.time() < limite:
        time.sleep(1)
    if puerto_ocupado():
        raise E2EInfraError(
            f"algo responde en localhost:{E2E_PUERTO} y no es de este arbol: "
            f"Playwright lo reutilizaria (`reuseExistingServer`) y probaria un "
            f"build ajeno. Para ese proceso y relanza. La corrida se detiene "
            f"aqui para no puntuar al Coder por la infraestructura.")
    return runner(cmd, APP)


def _check_c2(task, runner) -> dict:
    """Los tests de aceptacion. F-015: si la tarea no declara ninguno, es ROJO —
    una pantalla sin contrato ejecutable no puede darse por buena."""
    acceptance = task.get("acceptance") or {}
    unit = acceptance.get("unit") or []
    e2e = acceptance.get("e2e") or []
    if not unit and not e2e:
        # INEJECUTABLE, no rojo: sin contrato declarado no hay nada que mirar. Se
        # sigue tratando como fallo para decidir (F-015); lo que cambia es que la
        # medicion ya no lo confunde con un artefacto malo.
        return {"id": "C2", "ok": False, "estado": INEJECUTABLE, "detail":
                "la tarea no declara tests de aceptacion. F-015: un check que no se "
                "puede ejecutar es rojo, no ausente"}

    faltan = [p for p in list(unit) + list(e2e) if not (ROOT / p).exists()]
    if faltan:
        return {"id": "C2", "ok": False, "estado": INEJECUTABLE, "detail":
                "tests de aceptacion declarados que no existen en el repo: "
                + "; ".join(faltan) + ". Los escribe Claude Code ANTES del Coder "
                "(Plan §6)"}

    # Las rutas de la tarea son del repo y los dos procesos arrancan en `app/`:
    # se rebajan igual para vitest que para Playwright. Sin esto vitest responde
    # "No test files found" y sale con 1, que se registra como C2 ROJO — otro
    # check inejecutable disfrazado de fallo del Coder, como el WinError 2 del
    # `npm`. La rama del e2e lo hacia bien desde el dia 4 y la de unidad no, asi
    # que C2 no se habia ejecutado nunca.
    rel = lambda rutas: [str(pathlib.Path(p).relative_to("app")) for p in rutas]

    partes = []
    if unit:
        code, out = runner(["npx", "vitest", "run", *rel(unit)], APP)
        if code != 0:
            return _rojo("C2", _detalle(f"vitest de aceptacion (exit {code})", out), code, out)
        partes.append(f"unidad {len(unit)} fichero(s)")
    # D-09-03 (a), decidido por el PO el 12-ago: **C2 corre SIEMPRE la suite e2e
    # ENTERA**, declare la tarea ficheros o no.
    #
    # F-070 nacio justo de lo contrario. LOGIN-01 salio 4/4 VERDE y estaba
    # colgando la suite completa: su tarea no declaraba ningun e2e, asi que esta
    # rama no corria y los cuatro checks daban por buena una pantalla que rompia
    # otras. Un "verde 4/4" que no mira lo de al lado no es verde: es un hueco
    # con forma de verde.
    #
    # Los ficheros que la tarea declare ya van DENTRO de la suite, asi que no se
    # corren aparte —seria pagar dos veces por lo mismo—. Lo que se pierde es
    # atribucion: el fallo dice "la suite" y no "tu fichero". Lo que se gana es
    # que deje de existir un modo de pasar sin haber mirado.
    #
    # El coste son minutos de CPU por intento. El del hueco fue una contrasena en
    # un artefacto descargable (F-038 + F-070).
    code, out = _correr_e2e(runner)
    excusas = _excusas_de_la_tarea(task)
    imputables, excusados, muertas, se_pudo = _repartir_culpas(out, excusas) \
        if code != 0 else ([], [], [d["test"] for d in excusas], True)
    parte = _parte_de_excusas(excusados, muertas)

    if code != 0:
        if not se_pudo or imputables:
            # F-114 · primero QUE se le apunta, y despues el detalle crudo. Si no
            # se pudo repartir (cerradura 3), va entero y se dice por que.
            cabecera = f"suite e2e COMPLETA (exit {code})"
            if not se_pudo and excusas:
                cabecera += (f" · ⚠ la tarea declara {len(excusas)} exclusion(es) y NO "
                             f"se han podido repartir las culpas: el recuento de "
                             f"playwright no cuadra con los fallos legibles, asi que "
                             f"se cobra ENTERO (F-134, cerradura 3)")
            elif imputables:
                cabecera += (f" · {len(imputables)} fallo(s) SI son de este artefacto:\n"
                             + "\n".join(f"  · {t}" for t in imputables))
            return _rojo("C2", _detalle(cabecera, out) + ("\n" + parte if parte else ""),
                         code, out)
        sin_ejecutar = _e2e_sin_ejecutar(out, e2e)
        if sin_ejecutar:
            return _c2_sin_ejecutar(sin_ejecutar)
        # Fallo la suite y NINGUNO de los fallos es imputable al Coder. Verde —
        # pero un verde que lleva escrito de que se le ha perdonado y por que, y
        # que queda contado en la fila del CSV (`excusados`), porque un verde con
        # asterisco que se agrega como un verde limpio es F-129 otra vez.
        return {"id": "C2", "ok": True, "estado": VERDE, "excusados": len(excusados),
                "detail": "aceptacion en verde CON EXCUSAS: "
                          + " + ".join(partes + ["suite e2e completa"]) + "\n" + parte}

    sin_ejecutar = _e2e_sin_ejecutar(out, e2e)
    if sin_ejecutar:
        return _c2_sin_ejecutar(sin_ejecutar)
    partes.append("suite e2e completa" + (f" (cubre los {len(e2e)} declarados)" if e2e else ""))
    salida = {"id": "C2", "ok": True, "estado": VERDE,
              "detail": "aceptacion en verde: " + " + ".join(partes)}
    if muertas:
        # La suite entera en verde con exclusiones declaradas: sobran TODAS.
        salida["detail"] += "\n" + parte
    return salida


def test_runner_node(state: HarnessState, runner=run_cmd) -> dict:
    task = state["task"]
    files = state.get("files") or {}

    if not files:
        # INEJECUTABLE: no hay artefacto que mirar, asi que ninguno de los cuatro
        # llego a evaluar nada. Que la causa sea del modelo o del arnes -F-005, el
        # truncado por `max_tokens`- es otra pregunta, y este campo no la responde:
        # `estado` dice si el check MIRO, no de quien fue la culpa.
        checks = [{"id": "C0", "ok": False, "estado": INEJECUTABLE, "detail":
                   "el Coder no devolvio ningun fichero parseable. Revisa el formato "
                   "===FILE: ruta=== / ===ENDFILE==="}]
        return _finish(state, checks)

    tokens = read_tokens((APP / "src" / "styles" / "tokens.css").read_text(encoding="utf-8"))

    # El turno cubre la BATERIA ENTERA, no solo el e2e. Con dos brazos midiendose
    # a la vez en la misma maquina (14 CPU logicos), el `npm run build` y el
    # vitest de un arbol compiten con el e2e del otro, y un test lento no falla
    # distinto de un test roto: seria un rojo del Coder que en realidad es de la
    # maquina. Lo que se solapa entre brazos es la llamada al modelo —minutos—, y
    # ahi es donde esta el paralelismo que interesa medir.
    with _turno_de_checks(runner) as espera:
        if espera >= 1:
            print(f"  checks: turno tomado tras {espera:.0f}s de espera "
                  f"(no es tiempo del Coder ni de los checks)")
        checks = [
            _check_c1(task, runner),
            _check_c2(task, runner),
            check_palette(files, tokens),
            check_idiomatic(files, task["outputs"], _dependencies()),
        ]
    return _finish(state, checks)


def _finish(state: HarnessState, checks: list) -> dict:
    # `check_palette` y `check_idiomatic` son puros sobre los ficheros: si hay
    # artefacto, miran. Se les pone el estado aqui para no repetirlo en cada uno.
    for c in checks:
        c.setdefault("estado", VERDE if c["ok"] else ROJO)

    rojos = [c for c in checks if not c["ok"]]
    for c in checks:
        print(f"  {c['id']}: {c['estado'].upper() if not c['ok'] else 'verde'}")

    # El veredicto lo escribe este nodo, no la arista: una funcion de enrutado de
    # LangGraph decide por donde salir pero no toca el estado, y si el escalado
    # vive solo en la arista, el estado final dice "en_curso" y el CSV se queda
    # sin la marca. Es exactamente el dato que pide `Plan §11`.
    if not rojos:
        verdict = "verde"
    elif state.get("attempt", 0) >= MAX_ATTEMPTS:
        verdict = "escalado"
    else:
        verdict = "en_curso"

    # El feedback es el `detail` crudo de los rojos. Nada mas.
    #
    # `strip_ansi` otra vez aqui, y no es redundante: esto es LO QUE SALE HACIA EL
    # MODELO, asi que la garantia se cierra en la frontera, no en cada productor.
    # `run_cmd` ya limpia lo suyo, pero un check nuevo que traiga texto de otro
    # sitio no tendria que acordarse de nada (F-068).
    feedback = strip_ansi(
        "\n\n".join(f"### {c['id']} ROJO\n{c['detail']}" for c in rojos))

    # El registro del intento se devuelve explicitamente, no se muta en el estado:
    # confiar en que el grafo comparte el objeto es la clase de suposicion que se
    # rompe sola al cambiar de version de LangGraph.
    historico = list(state.get("metrics") or [])
    if historico:
        historico[-1] = {**historico[-1], "checks": checks}

    return {
        "checks": checks,
        "feedback": feedback,
        "metrics": historico,
        "verdict": verdict,
    }
