"""Metricas por intento: el JSON de maquina y la fila del CSV que sale de el.

Extraido de `harness/dia-03-catalogo/run_coder.py` (lineas 300-325), y aqui se
cierra del todo lo que alli quedaba a medias:

  F-010 · el CSV se **genera desde** el JSON. En el dia 3 el JSON ya traia el
          campo `csv_row_sin_resultado`, pero la copia al CSV seguia siendo a
          mano. Desde hoy la escribe este modulo y la divergencia deja de ser
          posible. Es el hallazgo donde el fichero de maquina fue el que mintio
          (`cost_usd: 0.0`) y el corregido a mano el que acerto: la asimetria
          peligrosa, porque el JSON es lo que leera cualquier agregacion futura.
  F-011 · `cache_hit_pct` y `cost_usd_cold_equivalent` son campos propios del
          JSON **y columna propia del CSV**, no una nota al pie.

Convencion del CSV (`CLAUDE.md` §6): **ningun valor lleva coma** — los multiples
van con `;` — para que el fichero se parsee sin comillas. Se comprueba al
escribir, porque una coma colada rompe las tres filas historicas tambien.
"""
import csv
import io
import json
import pathlib
import time

from . import pricing

# Orden congelado. `resultado` va **ultima** a proposito: es la unica columna de
# texto libre y una columna libre en medio del fichero es una trampa para el
# siguiente que lo parsee. Las dos nuevas (F-011 y Plan §11) entran antes de ella.
#
# ⚠ Y `corrida`, que es la tercera y entra por la misma puerta (F-129, 30-ago,
# decision del PO). Hasta hoy **a que medicion pertenecia una fila solo se sabia
# reconstruyendo commits**, y eso es literalmente lo que costo descubrir F-121:
# doce filas de dos corridas que se pisaron, mezcladas con las buenas y sin nada
# que las distinguiera. `run.py` ya recibia `--corrida NOMBRE` y lo usaba para las
# subcarpetas de los JSON — no llegaba aqui. Y `harness-review.csv`, el fichero de
# al lado, tiene columna `corrida` desde el 9-ago: la solucion volvia a estar
# escrita en el directorio de al lado sin generalizar, igual que las subcarpetas
# en F-115.
#
# Las 85 filas historicas llevan `-`. No se reconstruyen: «el CSV historico no se
# recalcula» (25-ago), y `-` dice lo unico cierto, que es que no se sabe.
#
# ⚠ `primer_intento_limpio`, la cuarta en entrar por la misma puerta (F-152,
# 10-sep, Dia 12). La serie 18 del harness fue la primera vez que la diferencia
# importo para leer un resultado: `18b`-`18e` verdes al primer intento, `18a`
# verde recien en el intento 3 tras repetir el mismo error de sintaxis dos veces
# -- y el veredicto final («PASA») cuenta las dos corridas igual. El dato crudo
# ya estaba (`intentos` en la fila que pasa), pero repartido en varias filas por
# corrida, no resumido en una columna a nivel de fila. Las 143 filas historicas
# llevan `-`, mismo criterio que `corrida`: no se recalculan aunque el dato de
# `intentos` ya estuviera.
COLUMNS = [
    "fecha", "tarea", "pantalla", "modelo",
    "tokens_in", "tokens_out", "coste_usd",
    "intentos", "minutos", "ficheros",
    "cache_hit_pct", "escalado_a_humano", "checks_inejecutables",
    "corrida", "primer_intento_limpio", "reviewer", "resultado",
]

# ⚠ `reviewer`, la quinta por la misma puerta (D-B, PO 25-nov-2026). Dice que
# papel tuvo el nodo Reviewer en la fila, para que el efecto del Reviewer se
# pueda medir sin leer texto libre:
#
#   apagado        corrida con la bandera apagada: el grafo de dos nodos de siempre
#   encendido      intento del Coder en una corrida con el Reviewer encendido,
#                  ANTES de que el Reviewer actuara (intentos 1..MAX_ATTEMPTS)
#   revision       la llamada del propio Reviewer (Opus 5.5). No es un intento
#                  del Coder: `intentos` dice A QUE intento reviso
#   tras-revision  el intento extra del Coder con las causas del Reviewer como
#                  feedback. Mide Coder + Reviewer, no al Coder solo
#
# Las filas historicas llevan `-`, mismo criterio que `corrida` (F-129).
REVIEWER_ROLES = ("apagado", "encendido", "revision", "tras-revision")

# F-033 · los tres estados de un check. `rojo` e `inejecutable` se registraban
# igual y no son lo mismo: uno miro el artefacto y dijo que no, el otro no llego a
# mirar. Para DECIDIR los dos son fallo (F-015); para MEDIR, solo el primero dice
# algo del modelo — y el objetivo 4 vive de esa medicion.
VERDE, ROJO, INEJECUTABLE = "verde", "rojo", "inejecutable"


def inexecutables(checks: list) -> list:
    """Los ids de los checks que no llegaron a mirar el artefacto."""
    return [c["id"] for c in checks if c.get("estado") == INEJECUTABLE]


class CsvContractError(RuntimeError):
    """La cabecera del CSV no es la esperada, o un valor lleva coma."""


def build_record(*, task_id, screen, model, attempt, acc, seconds, finish_reason,
                 truncated_at, files, checks=None, escalated=False, extra=None,
                 sources=None) -> dict:
    """El JSON del intento. Es la fuente de verdad del coste; el CSV se deriva.

    `files` son las RUTAS —es lo que va al CSV, separadas por `;`— y `sources` el
    `{ruta: contenido}` entero.

    ⚠ **`sources` existe porque el artefacto de los intentos intermedios se
    perdia** (B-010). Solo el ultimo queda en disco, asi que al leer una corrida
    escalada no habia forma de mirar lo que produjo el intento 1 — que es
    justamente el unico que el bucle roto no distorsionaba (F-064) y el que habia
    que leer. El 12-ago costo no poder medir el intento 1 de VND-01 despues de
    haberlo pagado. Guardarlo es barato y hace la corrida reproducible sin
    volver a pagarla."""
    pricing.check_prices()  # F-010: antes de calcular nada, no despues

    tin, tout = acc["tokens_in"], acc["tokens_out"]
    hit, miss = acc["cache_hit"], acc["cache_miss"]

    rec = {
        "attempt": attempt,
        "task": task_id,
        "screen": screen,
        "model": model,
        "finish_reason": finish_reason,
        "api_calls": acc["calls"],
        "truncated_at": truncated_at,
        "tokens_in": tin,
        "tokens_out": tout,
        "cache_hit": hit,
        "cache_miss": miss,
        "cache_hit_pct": pricing.cache_hit_pct(hit, tin),      # F-011: campo propio
        "seconds": seconds,
        "cost_usd": round(pricing.cost_usd(hit, miss, tout), 6),
        "cost_usd_cold_equivalent": round(pricing.cost_usd_cold(tin, tout), 6),  # F-011
        "price_table": pricing.table(),
        "files": sorted(files),
        "sources": dict(sorted((sources or {}).items())),
        "checks": checks or [],
        "escalated_to_human": bool(escalated),
    }
    if extra:
        rec.update(extra)
    return rec


def build_review_record(*, task_id, screen, model, attempt, acc, seconds,
                        stop_reason, cost_usd, cost_usd_cold, price_table,
                        revision, resultado) -> dict:
    """El JSON de una llamada del Reviewer (D-B). Mismas claves que el de un
    intento del Coder alli donde el CSV las lee, para que la fila se derive
    igual (F-010), y las suyas propias aparte.

    `attempt` es el intento del Coder QUE SE REVISO, no un intento nuevo: el
    fichero se llama `reviewer_tras_intento_N.json` y no pisa `attempt_N.json`.
    El coste llega ya calculado con la tarifa de Anthropic: la de `pricing.py`
    es la de DeepSeek y aplicarla aqui seria F-010 otra vez."""
    tin, tout = acc["tokens_in"], acc["tokens_out"]
    return {
        "rol": "reviewer",
        "attempt": attempt,
        "task": task_id,
        "screen": screen,
        "model": model,
        "stop_reason": stop_reason,
        "api_calls": acc.get("calls", 1),
        "tokens_in": tin,
        "tokens_out": tout,
        # Mismos nombres que el Coder: `cache_hit` lo leido de cache y
        # `cache_miss` lo no cacheado. La escritura de cache va aparte porque
        # Anthropic la factura distinto (1,25x).
        "cache_hit": acc["cache_read"],
        "cache_miss": acc["uncached"],
        "cache_write": acc["cache_write"],
        "cache_hit_pct": pricing.cache_hit_pct(acc["cache_read"], tin),   # F-011
        "seconds": seconds,
        "cost_usd": round(cost_usd, 6),
        "cost_usd_cold_equivalent": round(cost_usd_cold, 6),               # F-011
        "price_table": price_table,
        "files": [],
        "sources": {},
        "checks": [],
        "escalated_to_human": False,
        "revision": revision,
        "resultado": resultado,
    }


def record_filename(rec: dict) -> str:
    if rec.get("rol") == "reviewer":
        return f"reviewer_tras_intento_{rec['attempt']}.json"
    return f"attempt_{rec['attempt']}.json"


def write_record(metrics_dir: pathlib.Path, rec: dict) -> pathlib.Path:
    metrics_dir.mkdir(parents=True, exist_ok=True)
    path = metrics_dir / record_filename(rec)
    path.write_text(json.dumps(rec, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def csv_row(rec: dict, resultado: str, fecha: str = None) -> list:
    """La fila, derivada del JSON. Ningun numero se vuelve a teclear."""
    # Un `coste_usd` calculado con un precio-SOMBRA se lee igual que uno
    # facturado, y esa confusion es F-011 con otro traje: el brazo de Atria paga
    # contra una cuota y su tarifa no esta publicada. La marca viaja en la
    # columna de texto libre —sin coma, convencion del fichero— porque la nota
    # entera vive en el JSON (`price_table.note`) y ahi no se pierde.
    if (rec.get("price_table") or {}).get("note"):
        resultado += " · COSTE A PRECIO-SOMBRA: no es una factura (F-011)"
    return [
        fecha or time.strftime("%Y-%m-%d"),
        rec["task"],
        rec["screen"],
        rec["model"],
        str(rec["tokens_in"]),
        str(rec["tokens_out"]),
        f"{rec['cost_usd']:.6f}",
        str(rec["attempt"]),
        f"{rec['seconds'] / 60:.1f}",
        ";".join(rec["files"]) or "-",
        f"{rec['cache_hit_pct']:.2f}",
        "si" if rec["escalated_to_human"] else "no",
        # F-033 · columna propia y no una nota dentro de `resultado`, para que una
        # agregacion pueda descartar estas filas sin leer texto libre. Ese es el
        # punto entero del hallazgo: el dato crudo estaba, lo que faltaba era poder
        # contarlo.
        ";".join(inexecutables(rec.get("checks") or [])) or "-",
        # F-129 · sale del JSON como todo lo demas, no de un parametro suelto:
        # F-010 dice que la fila se DERIVA del registro y que nada se vuelve a
        # teclear, y una columna que llegara por otra via seria la unica que
        # podria divergir del artefacto que la corrida dejo en disco.
        rec.get("corrida") or "-",
        _primer_intento_limpio(rec, resultado),
        rec.get("reviewer") or "-",
        resultado,
    ]


def _primer_intento_limpio(rec: dict, resultado: str) -> str:
    """F-152 · '-' si esta fila no es un veredicto verde (FALLA intermedio,
    ESCALADO): "limpio o rescatado" no aplica a una corrida que no llego a
    PASA. Si es PASA, 'si' cuando llego en el primer intento y 'no' cuando
    hizo falta reintentar -- la distincion que la serie 18 dejo abierta."""
    if not resultado.startswith("PASA"):
        return "-"
    return "si" if rec["attempt"] == 1 else "no"


def _assert_no_commas(row: list) -> None:
    for i, value in enumerate(row):
        if "," in str(value):
            raise CsvContractError(
                f"CLAUDE.md §6: ningun valor del CSV lleva coma, y `{COLUMNS[i]}` "
                f"lleva una: {value!r}. Usa ';' para valores multiples."
            )


def append_csv(csv_path: pathlib.Path, rec: dict, resultado: str,
               fecha: str = None) -> str:
    """Anade la fila del intento. Comprueba la cabecera antes de escribir: si el
    contrato del fichero ha cambiado, mejor petar que anadir una fila torcida."""
    existing = csv_path.read_text(encoding="utf-8").splitlines()
    if not existing:
        raise CsvContractError(f"{csv_path} esta vacio; deberia tener cabecera.")
    header = existing[0].split(",")
    if header != COLUMNS:
        raise CsvContractError(
            f"Cabecera inesperada en {csv_path}.\n  esperada: {COLUMNS}\n  "
            f"encontrada: {header}"
        )

    row = csv_row(rec, resultado, fecha)
    _assert_no_commas(row)

    buf = io.StringIO()
    csv.writer(buf, lineterminator="\n").writerow(row)
    line = buf.getvalue()

    with csv_path.open("a", encoding="utf-8", newline="") as fh:
        fh.write(line)
    return line.rstrip("\n")


def resultado_from_checks(checks: list, escalated: bool) -> str:
    """El texto de la columna `resultado`, construido desde los checks. Sin coma,
    por contrato del fichero."""
    verdes = [c["id"] for c in checks if c["ok"]]
    ciegos = inexecutables(checks)
    rojos = [c["id"] for c in checks if not c["ok"] and c["id"] not in ciegos]
    cabeza = "ESCALADO" if escalated else ("PASA" if not (rojos or ciegos) else "FALLA")

    detalle = f"verde: {';'.join(verdes) or '-'} / rojo: {';'.join(rojos) or '-'}"
    if ciegos:
        # F-033 · se nombra aparte. Un `FALLA 1/4 (rojo: C1;C2;C4)` con `npm` fuera
        # del PATH se leia como "el Coder fallo" cuando el arnes no evaluo nada.
        detalle += f" / INEJECUTABLE: {';'.join(ciegos)}"
    # F-134 · un verde CON EXCUSAS no se agrega como un verde limpio. La suite e2e
    # fallo de verdad; lo que cambia es a quien se le apunta. Quien sume esta
    # columna para decir "cuantas pantallas salen a la primera" tiene que verlo en
    # la FILA, no en el JSON de al lado. Es la leccion de F-129 aplicada antes de
    # que muerda: si una fila no se puede agregar como las demas, se MARCA.
    excusados = sum(c.get("excusados") or 0 for c in checks)
    if excusados:
        detalle += (f" / e2e con {excusados} excusado(s) por la tarea (F-134): "
                    f"verde a efectos del Coder; la suite NO estaba limpia")
    return f"{cabeza} {len(verdes)}/{len(checks)} ({detalle}). C5 lo da el PO"
