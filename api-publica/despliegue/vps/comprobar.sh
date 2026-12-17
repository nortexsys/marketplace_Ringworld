#!/usr/bin/env bash
# Dice si el servidor quedó como debe. No cambia nada. Sale con 0 solo si todo está en verde.
#
#   sudo bash comprobar.sh [dominio]
DOMINIO="${1:-api.ringworld.es}"
mal=0
ok() { echo "  ok   $1"; }
ko() { echo "  FALLA $1"; mal=1; }
prueba() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else ko "$d"; fi; }

echo "Servicios"
prueba "ringworld-api activo" systemctl is-active --quiet ringworld-api
prueba "ringworld-avisos activo" systemctl is-active --quiet ringworld-avisos
prueba "nginx activo" systemctl is-active --quiet nginx

echo "Ficheros de entorno"
for par in "api.env:rwapi" "avisos.env:rwavisos"; do
  f="/etc/ringworld/${par%%:*}"; u="${par##*:}"
  if [ -f "$f" ]; then
    [ "$(stat -c '%a %U:%G' "$f")" = "640 root:$u" ] && ok "$f (640, root:$u)" || ko "$f: permisos $(stat -c '%a %U:%G' "$f"), deben ser 640 root:$u"
  else ko "falta $f"; fi
done
prueba "rwapi no lee el fichero del enviador" bash -c '! sudo -u rwapi test -r /etc/ringworld/avisos.env'
prueba "rwavisos no lee el fichero de la API" bash -c '! sudo -u rwavisos test -r /etc/ringworld/api.env'
prueba "la clave de firma no está en el entorno de la API" bash -c '! grep -q SIGNING_KEY /etc/ringworld/api.env'

echo "Red"
prueba "la API escucha solo en 127.0.0.1:8787" bash -c 'ss -ltn | grep -q "127.0.0.1:8787" && ! ss -ltn | grep -E "(0.0.0.0|\[::\]|\*):8787"'
prueba "responde por http en local" curl -fsS --max-time 5 http://127.0.0.1:8787/v1/openapi.json
prueba "HTTPS con certificado válido en $DOMINIO" curl -fsS --max-time 10 -o /dev/null "https://$DOMINIO/v1/openapi.json"
prueba "sin credencial contesta 401, no otra cosa" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://$DOMINIO/v1/me)\" = 401 ]"
prueba "una ruta que no existe contesta 404" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://$DOMINIO/otra)\" = 404 ]"
prueba "el cuerpo grande lo rechaza la API en JSON (413)" bash -c "head -c 4200000 /dev/zero | tr '\\0' 'a' > /tmp/rw-grande && [ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -X PUT -H 'Authorization: Bearer x' -H 'Content-Type: application/json' --data-binary @/tmp/rw-grande https://$DOMINIO/v1/inventory/lines)\" = 413 ]; r=\$?; rm -f /tmp/rw-grande; exit \$r"

echo "Puertos abiertos al exterior (deben ser solo 22, 80 y 443)"
otros="$(ss -ltn | awk 'NR>1 {print $4}' | grep -Ev '^(127\.|\[::1\]|::1)' | sed 's/.*://' | sort -un | grep -Ev '^(22|80|443)$' | tr '\n' ' ')"
[ -z "$otros" ] && ok "solo 22, 80 y 443" || ko "además escuchan: $otros"

echo
[ "$mal" -eq 0 ] && echo "TODO EN VERDE" || { echo "HAY FALLOS"; exit 1; }
