"""Cliente del Reviewer (D-B, 25-nov-2026): Claude Opus 5.5 por la API de Anthropic.

Aparte de `llm.py` a proposito. `llm.py` es el cliente del Coder, stdlib pura y
compatible con el formato de DeepSeek; este habla con otro proveedor, con otra
tarifa y con otra forma de contar la cache. Mezclarlos en un modulo seria la
forma mas rapida de que el coste de uno acabe calculado con la tabla del otro
(F-010 con otro traje).

Lo que se registra es lo mismo que en el Coder (`harness/CLAUDE.md`):

  · el coste REAL de la llamada, con la cache tal como la facturo la API
    (escritura a 1,25x, lectura a 0,05x en Opus 5.5) — F-010;
  · el cache hit DECLARADO, y el equivalente en frio al lado — F-011.

La clave vive en `ANTHROPIC_API_KEY`, en el entorno del usuario (`CLAUDE.md`
§1.1). No se lee de ningun fichero, no se imprime y no se pasa por argumento.

El SDK (`anthropic`) se importa DENTRO de `complete()` y no arriba: los tests
unitarios sustituyen al cliente entero (`CLAUDE.md` §5) y la corrida en seco
no tiene por que tener el paquete instalado para recorrer el grafo.
"""
import datetime
import os
import time

MODEL = os.environ.get("HARNESS_REVIEWER_MODEL", "claude-opus-5-5")
KEY_ENV = "ANTHROPIC_API_KEY"

#: `high` y no el `medium` por defecto de Opus 5.5: `CLAUDE.md` §3 asigna esfuerzo
#: `high` a la revision, y el Reviewer solo corre cuando tres intentos ya fallaron.
EFFORT = os.environ.get("HARNESS_REVIEWER_EFFORT", "high")

#: Salida corta (una lista de causas), pero con el pensamiento adaptativo dentro
#: del mismo presupuesto. 16k mantiene la llamada sin streaming por debajo de los
#: plazos del SDK.
MAX_TOKENS = int(os.environ.get("HARNESS_REVIEWER_MAX_TOKENS", "16000"))

#: Plazo por llamada del SDK, en segundos. El plazo de pared del grafo (F-122)
#: sigue mandando por encima de este.
TIMEOUT = float(os.environ.get("HARNESS_REVIEWER_TIMEOUT", "900"))

# Tarifa por millon de tokens (USD), Claude API de primera parte. Fuente: tabla
# de modelos de la skill `claude-api`, cacheada el 2026-11-03. Escritura de
# cache con TTL de 5 min = 1,25x la entrada; lectura = 0,20 (0,05x).
PRICE_IN = float(os.environ.get("RV_PRICE_IN", "4.00"))
PRICE_CACHE_WRITE = float(os.environ.get("RV_PRICE_CACHE_WRITE", "5.00"))
PRICE_CACHE_READ = float(os.environ.get("RV_PRICE_CACHE_READ", "0.20"))
PRICE_OUT = float(os.environ.get("RV_PRICE_OUT", "20.00"))
PRICE_TABLE_DATE = os.environ.get("RV_PRICE_TABLE_DATE", "2026-11-03")
STALE_AFTER_DAYS = 90


class ReviewerError(RuntimeError):
    """La llamada del Reviewer no dio una revision utilizable."""


class ReviewerConfigError(RuntimeError):
    """Falta la clave o la tarifa no es valida. Se comprueba ANTES de gastar."""


def check_ready() -> str | None:
    """Clave presente y tarifa positiva. Devuelve un aviso si la tabla esta vieja.

    La clave se comprueba por presencia y longitud, nunca imprimiendola (F-038)."""
    if len(os.environ.get(KEY_ENV, "").strip()) < 20:
        raise ReviewerConfigError(
            f"El Reviewer (D-B) esta encendido y falta `{KEY_ENV}` en el entorno "
            f"del usuario. Ninguna clave en un fichero versionado (CLAUDE.md §1.1).")
    precios = {"RV_PRICE_IN": PRICE_IN, "RV_PRICE_CACHE_WRITE": PRICE_CACHE_WRITE,
               "RV_PRICE_CACHE_READ": PRICE_CACHE_READ, "RV_PRICE_OUT": PRICE_OUT}
    ceros = [k for k, v in precios.items() if v <= 0]
    if ceros:
        raise ReviewerConfigError(
            f"Tarifa del Reviewer a cero o negativa: {ceros}. Un coste 0.0 no se "
            f"distingue de una llamada gratis (F-010).")
    fecha = datetime.date.fromisoformat(PRICE_TABLE_DATE)
    edad = (datetime.date.today() - fecha).days
    if edad > STALE_AFTER_DAYS:
        return (f"⚠ la tarifa del Reviewer es del {PRICE_TABLE_DATE} ({edad} dias). "
                f"Revisala antes de fiarte del coste (F-010).")
    return None


def table() -> dict:
    return {"model": MODEL, "date": PRICE_TABLE_DATE, "in": PRICE_IN,
            "cache_write": PRICE_CACHE_WRITE, "cache_read": PRICE_CACHE_READ,
            "out": PRICE_OUT, "note": ""}


def cost_usd(uncached: int, cache_write: int, cache_read: int, out: int) -> float:
    """El coste real, con la cache tal como la factura la API."""
    return (uncached * PRICE_IN + cache_write * PRICE_CACHE_WRITE
            + cache_read * PRICE_CACHE_READ + out * PRICE_OUT) / 1_000_000


def cost_usd_cold(tokens_in: int, tokens_out: int) -> float:
    """F-011 · lo mismo sin cache. Es la cifra que se puede extrapolar."""
    return (tokens_in * PRICE_IN + tokens_out * PRICE_OUT) / 1_000_000


def acc_from_usage(usage) -> dict:
    """La contabilidad de una respuesta. `input_tokens` de Anthropic es SOLO la
    parte no cacheada; la entrada total es la suma de las tres."""
    def n(campo):
        return int(getattr(usage, campo, 0) or 0)
    uncached = n("input_tokens")
    write = n("cache_creation_input_tokens")
    read = n("cache_read_input_tokens")
    return {"uncached": uncached, "cache_write": write, "cache_read": read,
            "tokens_in": uncached + write + read, "tokens_out": n("output_tokens"),
            "calls": 1}


def _cliente():
    import anthropic                      # noqa: PLC0415 — ver docstring del modulo
    return anthropic.Anthropic(timeout=TIMEOUT, max_retries=2)


def complete(system: list, user: str, schema: dict, client=None) -> dict:
    """Una llamada. `system` son los bloques ya marcados con `cache_control`.

    Sin `fallbacks` a otro modelo a proposito: el fallback re-factura a la tarifa
    de otro modelo dentro de la misma llamada, y el coste registrado dejaria de
    ser el de `MODEL`. Una negativa (`refusal`) se trata como cualquier otro
    fallo del Reviewer: se escala al humano como hoy, sin reintento extra."""
    client = client or _cliente()
    t0 = time.time()
    resp = client.messages.create(
        model=MODEL,
        max_tokens=MAX_TOKENS,
        system=system,
        messages=[{"role": "user", "content": user}],
        thinking={"type": "adaptive"},
        output_config={"effort": EFFORT,
                       "format": {"type": "json_schema", "schema": schema}},
    )
    seconds = round(time.time() - t0, 1)
    acc = acc_from_usage(resp.usage)
    texto = "".join(getattr(b, "text", "") for b in resp.content
                    if getattr(b, "type", "") == "text")
    return {"content": texto, "acc": acc, "seconds": seconds,
            "stop_reason": resp.stop_reason, "model": getattr(resp, "model", MODEL)}
