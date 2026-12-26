#!/usr/bin/env bash
# Enciende el MCP remoto (change add-remote-mcp, tarea 4.4) en un servidor ya instalado y con HTTPS de certbot.
# Se puede repetir. No toca contraseñas ni el fichero de entorno con secretos (api.env). Si nginx no acepta la
# configuración nueva, deja todo como estaba.
#
#   sudo bash activar-mcp.sh <dominio> [origen-de-la-web]
#   sudo bash activar-mcp.sh api.ringworld.es https://ringworld.vercel.app
#
# Antes: la versión del código con el MCP ya publicada (`publicar-version.sh`), porque el servicio la arranca al final.
set -euo pipefail

DOMINIO="${1:?Falta el dominio, p. ej. api.ringworld.es}"
WEB="${2:-https://ringworld.vercel.app}"
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITIO=/etc/nginx/sites-available/ringworld-api
LIMITES=/etc/nginx/conf.d/ringworld-limites.conf
TROZO=/etc/nginx/snippets/ringworld-mcp.conf
UNIDAD=/etc/systemd/system/ringworld-api.service
ENTORNO=/etc/ringworld/mcp.env

[ "$(id -u)" -eq 0 ] || { echo "Se ejecuta como root." >&2; exit 1; }
[[ "$DOMINIO" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || { echo "Dominio no válido: $DOMINIO" >&2; exit 1; }
[[ "$WEB" =~ ^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$ ]] || { echo "La web es un origen https sin camino: $WEB" >&2; exit 1; }
[ -f "$SITIO" ] || { echo "No existe $SITIO: primero instalar.sh y certbot." >&2; exit 1; }
id rwapi >/dev/null 2>&1 || { echo "No existe el usuario rwapi: primero instalar.sh." >&2; exit 1; }

COPIA="$(mktemp -d /root/ringworld-antes-del-mcp.XXXXXX)"
for f in "$SITIO" "$LIMITES" "$TROZO" "$UNIDAD" "$ENTORNO"; do [ -f "$f" ] && cp -a "$f" "$COPIA/"; done
echo "Copia de lo que había en $COPIA"

deshacer() {
  echo "nginx no acepta la configuración: se deja como estaba." >&2
  cp -a "$COPIA/ringworld-api" "$SITIO"
  if [ -f "$COPIA/ringworld-limites.conf" ]; then cp -a "$COPIA/ringworld-limites.conf" "$LIMITES"; fi
  if [ -f "$COPIA/ringworld-mcp.conf" ]; then cp -a "$COPIA/ringworld-mcp.conf" "$TROZO"; else rm -f "$TROZO"; fi
  nginx -t >/dev/null 2>&1 && systemctl reload nginx
  exit 1
}

echo "== nginx"
install -d -m 0755 /etc/nginx/snippets
install -m 0644 "$AQUI/nginx-mcp.conf" "$TROZO"
install -m 0644 "$AQUI/nginx-limites.conf" "$LIMITES"
if ! grep -q 'snippets/ringworld-mcp.conf' "$SITIO"; then
  # Dentro del bloque que sirve /v1/ (tras certbot, el de 443), justo antes de esa location.
  n="$(grep -c 'location /v1/ {' "$SITIO" || true)"
  [ "$n" = 1 ] || { echo "El sitio tiene $n bloques «location /v1/ {»: añade a mano «include $TROZO;» en el de 443." >&2; deshacer; }
  sed -i "s|^\([[:space:]]*\)location /v1/ {|\1include $TROZO;\n\1location /v1/ {|" "$SITIO"
fi
nginx -t || deshacer

echo "== Entorno del MCP ($ENTORNO, sin secretos)"
umask 0027
cat > "$ENTORNO" <<EOF
RINGWORLD_PUBLIC_URL=https://${DOMINIO}
RINGWORLD_WEB_URL=${WEB}
RINGWORLD_MCP_ALLOWED_ORIGINS=
EOF
chown root:rwapi "$ENTORNO"
chmod 0640 "$ENTORNO"

echo "== Servicio"
install -m 0644 "$AQUI/ringworld-api.service" "$UNIDAD"
systemctl daemon-reload
# Reinicio, no recarga: si cambia la clave de una zona de límites, nginx rechaza la recarga, sigue con la configuración
# anterior y ni `nginx -t` ni `systemctl reload` lo dicen.
systemctl restart nginx
systemctl restart ringworld-api
sleep 3
systemctl is-active --quiet ringworld-api || { echo "ringworld-api no arranca: journalctl -u ringworld-api -n 50" >&2; exit 1; }
if journalctl -u ringworld-api -n 20 --no-pager | grep -q "MCP remoto en https://${DOMINIO}/mcp"; then
  echo "MCP remoto en https://${DOMINIO}/mcp"
else
  echo "El servicio arrancó pero no dice que el MCP esté encendido: journalctl -u ringworld-api -n 50" >&2
  exit 1
fi

cat <<EOF

Listo. Ahora:
  sudo bash comprobar.sh ${DOMINIO}
URL del conector para Claude:  https://${DOMINIO}/mcp
EOF
