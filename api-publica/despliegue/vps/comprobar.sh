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

echo "MCP remoto (activar-mcp.sh)"
if [ -f /etc/ringworld/mcp.env ]; then
  U="https://$DOMINIO"
  [ "$(stat -c '%a %U:%G' /etc/ringworld/mcp.env)" = "640 root:rwapi" ] && ok "/etc/ringworld/mcp.env (640, root:rwapi)" || ko "/etc/ringworld/mcp.env: permisos $(stat -c '%a %U:%G' /etc/ringworld/mcp.env), deben ser 640 root:rwapi"
  prueba "mcp.env apunta a $U" grep -qx "RINGWORLD_PUBLIC_URL=$U" /etc/ringworld/mcp.env
  prueba "mcp.env no lleva secretos" bash -c '! grep -Eq "DATABASE_URL|SIGNING_KEY|PASSWORD|SECRET" /etc/ringworld/mcp.env'
  prueba "metadatos del recurso con resource = $U/mcp" bash -c "curl -fsS --max-time 10 $U/.well-known/oauth-protected-resource/mcp | grep -q '\"resource\":\"$U/mcp\"'"
  prueba "metadatos del servidor: issuer, S256 y sin CIMD" bash -c "m=\$(curl -fsS --max-time 10 $U/.well-known/oauth-authorization-server) && echo \"\$m\" | grep -q '\"issuer\":\"$U\"' && echo \"\$m\" | grep -q '\"code_challenge_methods_supported\":\[\"S256\"\]' && ! echo \"\$m\" | grep -q client_id_metadata_document_supported"
  prueba "/mcp sin testigo: 401 con resource_metadata" bash -c "curl -s -o /dev/null -D - --max-time 10 -X POST -H 'Content-Type: application/json' -d '{}' $U/mcp | tr -d '\r' | grep -qi '^www-authenticate: Bearer .*resource_metadata=\"$U/.well-known/oauth-protected-resource/mcp\"'"
  prueba "GET /mcp contesta 405 (sin flujo SSE)" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 $U/mcp)\" = 405 ]"
  prueba "/mcp con un Origin ajeno contesta 403" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -X POST -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{}' $U/mcp)\" = 403 ]"
  prueba "/mcp con un secreto de credencial contesta 401" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -X POST -H 'Authorization: Bearer rw_cred_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' -H 'Content-Type: application/json' -d '{}' $U/mcp)\" = 401 ]"
  prueba "/v1 con un testigo de agente contesta 401 invalid_token" bash -c "curl -s --max-time 10 -H 'Authorization: Bearer rwat_0000000000000000000000000000000000000000000000000000000000000000' $U/v1/me | grep -q invalid_token"
  prueba "/authorize con un cliente desconocido no redirige" bash -c "h=\$(curl -s -o /dev/null -D - --max-time 10 '$U/authorize?client_id=00000000-0000-4000-8000-000000000000&redirect_uri=https%3A%2F%2Fevil.example%2Fcb&response_type=code') && echo \"\$h\" | head -1 | grep -q ' 400' && ! echo \"\$h\" | grep -qi '^location:'"
  prueba "/register rechaza una dirección de vuelta ajena" bash -c "curl -s --max-time 10 -X POST -H 'Content-Type: application/json' -d '{\"redirect_uris\":[\"https://evil.example/cb\"]}' $U/register | grep -q invalid_redirect_uri"
  prueba "nginx tiene cargada su configuración (una barra invertida en la dirección contesta 400)" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 $U/otra%5C)\" = 400 ]"
  prueba "GET /token contesta 405" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 $U/token)\" = 405 ]"
else
  echo "  --   apagado: no hay /etc/ringworld/mcp.env"
fi

echo "Puertos abiertos al exterior (deben ser solo 22, 80 y 443)"
otros="$(ss -ltn | awk 'NR>1 {print $4}' | grep -Ev '^(127\.|\[::1\]|::1)' | sed 's/.*://' | sort -un | grep -Ev '^(22|80|443)$' | tr '\n' ' ')"
[ -z "$otros" ] && ok "solo 22, 80 y 443" || ko "además escuchan: $otros"

echo
[ "$mal" -eq 0 ] && echo "TODO EN VERDE" || { echo "HAY FALLOS"; exit 1; }
