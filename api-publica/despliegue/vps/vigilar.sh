#!/usr/bin/env bash
# Comprueba que el servidor sirve y avisa si no. Lo lanza ringworld-vigilar.timer cada 5 minutos, y se puede ejecutar a mano.
#
# Aviso externo (opcional): con HEALTHCHECK_URL en /etc/ringworld/vigilancia.env se manda un «todo bien» a ese servicio cada
# vez que sale bien, y un «fallo» con el motivo cuando no. Si DEJAN de llegar pings, el servicio también avisa: es lo único
# que se entera de que el servidor entero se ha caído. La URL es un secreto y el ping no lleva ningún dato más que el motivo.
set -u

[ -r /etc/ringworld/vigilancia.env ] && { set -a; . /etc/ringworld/vigilancia.env; set +a; }
DOMINIO="${RW_DOMINIO:-api.ringworld.es}"
CERT="${RW_CERT:-/etc/letsencrypt/live/$DOMINIO/fullchain.pem}"
fallos=()

for s in ringworld-api ringworld-avisos nginx; do
  systemctl is-active --quiet "$s" || fallos+=("$s parado")
done

curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:8787/v1/openapi.json 2>/dev/null || fallos+=("la API no responde en local")

# El enviador deja «enviador: fallo …» cada vez que no puede hablar con la base.
errores="$(journalctl -u ringworld-avisos --since "10 min ago" --no-pager -q 2>/dev/null | grep -c 'enviador: fallo' || true)"
[ "${errores:-0}" -ge 5 ] && fallos+=("el enviador lleva ${errores} fallos en 10 minutos")

uso="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
[ "${uso:-0}" -ge 85 ] && fallos+=("el disco está al ${uso}%")

if [ -r "$CERT" ]; then
  caduca="$(openssl x509 -enddate -noout -in "$CERT" | cut -d= -f2)"
  dias=$(( ( $(date -d "$caduca" +%s) - $(date +%s) ) / 86400 ))
  [ "$dias" -lt 14 ] && fallos+=("el certificado caduca en ${dias} días")
else
  fallos+=("no se puede leer el certificado")
fi

if [ "${#fallos[@]}" -gt 0 ]; then
  motivo="$(printf '%s; ' "${fallos[@]}")"
  motivo="${motivo%; }"
  logger -t ringworld-vigilar -p user.err "FALLO: $motivo"
  echo "FALLO: $motivo" >&2
  [ -n "${HEALTHCHECK_URL:-}" ] && curl -fsS -m 10 --retry 3 --data-raw "$motivo" "${HEALTHCHECK_URL%/}/fail" >/dev/null 2>&1 \
    || { [ -z "${HEALTHCHECK_URL:-}" ] || logger -t ringworld-vigilar -p user.warning "no pude avisar al servicio externo"; }
  exit 1
fi

logger -t ringworld-vigilar "todo bien"
[ -n "${HEALTHCHECK_URL:-}" ] && { curl -fsS -m 10 --retry 3 "$HEALTHCHECK_URL" >/dev/null 2>&1 || logger -t ringworld-vigilar -p user.warning "no pude avisar al servicio externo"; }
exit 0
