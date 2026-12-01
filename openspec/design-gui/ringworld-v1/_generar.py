"""Genera los HTML de diseño de Ringworld v1 (tareas 0.6 de add-trade-circles y add-purchase-orders).

Cada HTML es autocontenido porque el Coder del arnés solo lee el fichero de `approved_html`.
Uso, desde la raíz del repo:  python openspec/design-gui/ringworld-v1/_generar.py
"""
import pathlib
import sys

AQUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(AQUI))

import pantallas_circulos  # noqa: E402
import pantallas_pedidos  # noqa: E402

if __name__ == "__main__":
    for mod in (pantallas_circulos, pantallas_pedidos):
        for nombre, f in mod.PANTALLAS.items():
            (AQUI / nombre).write_text(f(), encoding="utf-8")
            print("escrito", nombre)
