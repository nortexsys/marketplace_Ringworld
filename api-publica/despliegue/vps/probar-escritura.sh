#!/usr/bin/env bash
# Prueba REAL de una escritura por la API y del aviso que genera. Se ejecuta EN EL VPS, como root.
#
#   bash probar-escritura.sh <id-del-pedido> <valor-nuevo> <valor-original>
#
# Qué hace, en este orden:
#   1. Monta una ruta temporal /hook-prueba en nginx (con copia del fichero, y se restaura SIEMPRE al salir) y arranca el
#      receptor de recibir-aviso.mjs, que comprueba la firma Ed25519 del aviso.
#   2. Pide el secreto de la credencial SIN eco: no se imprime ni se guarda en ningún fichero ni en el historial.
#   3. PUT del Nº de pedido del cliente al valor nuevo y espera el aviso `order.number_set`.
#   4. PUT otra vez, con otra Idempotency-Key, al valor original.
#
# Antes: la credencial con permisos de leer y escribir el Nº de pedido, y el aviso a https://<dominio>/hook-prueba dado de
# alta en «Integraciones». El aviso hay que darlo de alta ANTES de escribir: solo se emiten eventos a quien ya los espera.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Ejecútalo como root." >&2; exit 1; }
[ "$#" -eq 3 ] || { echo "Uso: bash probar-escritura.sh <id-del-pedido> <valor-nuevo> <valor-original>" >&2; exit 1; }
PEDIDO=$1
NUEVO=$2
ORIGINAL=$3
[[ $PEDIDO =~ ^[0-9a-f-]{36}$ ]] || { echo "El id del pedido no tiene forma de uuid." >&2; exit 1; }
[[ $NUEVO =~ ^[A-Za-z0-9._-]{1,64}$ && $ORIGINAL =~ ^[A-Za-z0-9._-]{1,64}$ ]] || { echo "Los valores: letras, cifras, . _ - (1 a 64)." >&2; exit 1; }

AQUI=$(cd "$(dirname "$0")" && pwd)
API=${RW_API:-https://api.ringworld.es}
SITIO=/etc/nginx/sites-available/ringworld-api
COPIA=$(mktemp /root/ringworld-api.nginx.XXXXXX)
REG=$(mktemp /root/aviso.XXXXXX.log)
RECEPTOR=""

restaurar() {
  [ -n "$RECEPTOR" ] && kill "$RECEPTOR" 2>/dev/null || true
  cp "$COPIA" "$SITIO"
  nginx -t >/dev/null 2>&1 && systemctl reload nginx
  rm -f "$COPIA"
  echo "nginx restaurado."
}
trap restaurar EXIT

cp "$SITIO" "$COPIA"
# Una ruta temporal justo debajo de cada `server_name` (certbot deja un bloque en el 80 y otro en el 443).
sed -i '/server_name api\.ringworld\.es;/a\    location = /hook-prueba { proxy_pass http://127.0.0.1:9099; }' "$SITIO"
nginx -t
systemctl reload nginx

node "$AQUI/recibir-aviso.mjs" >"$REG" 2>&1 &
RECEPTOR=$!
sleep 2
kill -0 "$RECEPTOR" 2>/dev/null || { echo "El receptor no arrancó:"; cat "$REG"; exit 1; }

echo "Receptor esperando. Comprueba en «Integraciones» que el aviso a $API/hook-prueba está dado de alta."
read -rsp "Secreto de la credencial (no se ve al pegarlo): " SECRETO
echo

escribir() { # $1 valor, $2 clave de idempotencia
  curl -sS -o /tmp/rw-respuesta.json -w '%{http_code}' -X PUT \
    -H "Authorization: Bearer $SECRETO" -H 'Content-Type: application/json' -H "Idempotency-Key: $2" \
    -d "{\"value\":\"$1\"}" "$API/v1/orders/$PEDIDO/customer-order-number"
}

CLAVE=$(date -u +%Y%m%d%H%M%S)
echo "== 1. Escribir «$NUEVO»"
echo "HTTP $(escribir "$NUEVO" "probar-$CLAVE-a")"; cat /tmp/rw-respuesta.json; echo

echo "== 2. Esperando el aviso (hasta 90 s)"
for _ in $(seq 1 45); do
  kill -0 "$RECEPTOR" 2>/dev/null || break
  sleep 2
done
cat "$REG"

echo "== 3. Devolver «$ORIGINAL»"
echo "HTTP $(escribir "$ORIGINAL" "probar-$CLAVE-b")"; cat /tmp/rw-respuesta.json; echo
rm -f /tmp/rw-respuesta.json "$REG"
unset SECRETO
