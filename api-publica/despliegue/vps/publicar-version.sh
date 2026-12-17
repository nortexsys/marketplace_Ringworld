#!/usr/bin/env bash
# Instala una versión del código (el .tgz que sale de `git archive`, ver el README) y la deja en marcha.
# Si la versión nueva no arranca, vuelve a la anterior. Conserva las tres últimas.
#
#   sudo bash publicar-version.sh /ruta/api-publica.tgz
set -euo pipefail

PAQUETE="${1:?Falta la ruta del .tgz}"
RAIZ=/opt/ringworld/api
NODE=/opt/ringworld/node/bin
[ "$(id -u)" -eq 0 ] || { echo "Se ejecuta como root." >&2; exit 1; }
[ -f "$PAQUETE" ] || { echo "No existe $PAQUETE" >&2; exit 1; }

NUEVA="$RAIZ/releases/$(date -u +%Y%m%dT%H%M%SZ)"
ANTERIOR="$(readlink -f "$RAIZ/actual" 2>/dev/null || true)"

mkdir "$NUEVA"
tar -xzf "$PAQUETE" -C "$NUEVA"
[ -f "$NUEVA/package.json" ] || { rm -rf "$NUEVA"; echo "El paquete no trae package.json en su raíz." >&2; exit 1; }

# Solo las dependencias de producción, y solo las del package-lock.json.
(cd "$NUEVA" && PATH="$NODE:$PATH" npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
chown -R root:root "$NUEVA"
chmod -R go-w "$NUEVA"

ln -sfn "$NUEVA" "$RAIZ/actual"
for s in ringworld-api ringworld-avisos; do
  # No se arrancan los servicios que aún no tienen su fichero de entorno (primera instalación).
  case "$s" in ringworld-api) f=/etc/ringworld/api.env ;; *) f=/etc/ringworld/avisos.env ;; esac
  if [ -f "$f" ]; then systemctl restart "$s"; else echo "Sin $f: $s se queda parado."; fi
done

sleep 3
fallo=0
for s in ringworld-api ringworld-avisos; do
  case "$s" in ringworld-api) f=/etc/ringworld/api.env ;; *) f=/etc/ringworld/avisos.env ;; esac
  [ -f "$f" ] || continue
  systemctl is-active --quiet "$s" || { echo "$s no arranca con la versión nueva." >&2; fallo=1; }
done
if [ "$fallo" -eq 1 ] && [ -n "$ANTERIOR" ] && [ -d "$ANTERIOR" ]; then
  echo "Vuelvo a $ANTERIOR" >&2
  ln -sfn "$ANTERIOR" "$RAIZ/actual"
  systemctl restart ringworld-api ringworld-avisos || true
  exit 1
fi

# Se conservan las tres últimas.
(cd "$RAIZ/releases" && ls -1 | sort | head -n -3 | xargs -r rm -rf)
echo "Versión en marcha: $(readlink -f "$RAIZ/actual")"
