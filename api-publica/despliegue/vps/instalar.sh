#!/usr/bin/env bash
# Prepara el servidor (Debian o Ubuntu) UNA vez, como root: usuarios, carpetas, Node, nginx y los dos servicios.
# Se puede repetir sin romper nada. No toca contraseñas ni arranca los servicios: eso es `configurar-roles.mjs`.
#
#   sudo bash instalar.sh [dominio]          (por defecto api.ringworld.es)
set -euo pipefail

NODE_VERSION="${NODE_VERSION:-24.16.0}"
DOMINIO="${1:-api.ringworld.es}"
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

[ "$(id -u)" -eq 0 ] || { echo "Se ejecuta como root." >&2; exit 1; }
[[ "$DOMINIO" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || { echo "Dominio no válido: $DOMINIO" >&2; exit 1; }

echo "== Paquetes"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nginx certbot python3-certbot-nginx curl xz-utils ca-certificates >/dev/null

echo "== Usuarios y carpetas"
for u in rwapi rwavisos; do
  id "$u" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$u"
done
install -d -m 0755 /opt/ringworld /opt/ringworld/api /opt/ringworld/api/releases
# 0755: los servicios leen el certificado de la base desde aquí con su propio usuario. Lo que es secreto (los .env) se protege
# por fichero: 640, de root y del grupo de su servicio.
install -d -m 0755 -o root -g root /etc/ringworld

echo "== Node ${NODE_VERSION}"
if [ ! -x /opt/ringworld/node/bin/node ] || [ "$(/opt/ringworld/node/bin/node -v)" != "v${NODE_VERSION}" ]; then
  case "$(uname -m)" in x86_64) arq=x64 ;; aarch64) arq=arm64 ;; *) echo "Arquitectura no soportada: $(uname -m)" >&2; exit 1 ;; esac
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  fichero="node-v${NODE_VERSION}-linux-${arq}.tar.xz"
  base="https://nodejs.org/dist/v${NODE_VERSION}"
  curl -fsSL -o "$tmp/$fichero" "$base/$fichero"
  curl -fsSL -o "$tmp/SHASUMS256.txt" "$base/SHASUMS256.txt"
  # La suma sale de nodejs.org por HTTPS: comprueba la integridad de la descarga, no sustituye a la firma de la versión.
  (cd "$tmp" && grep " $fichero\$" SHASUMS256.txt | sha256sum -c -)
  rm -rf /opt/ringworld/node.nuevo && mkdir /opt/ringworld/node.nuevo
  tar -xJf "$tmp/$fichero" -C /opt/ringworld/node.nuevo --strip-components=1
  rm -rf /opt/ringworld/node && mv /opt/ringworld/node.nuevo /opt/ringworld/node
fi
/opt/ringworld/node/bin/node -v

echo "== Servicios"
install -m 0644 "$AQUI/ringworld-api.service" /etc/systemd/system/ringworld-api.service
install -m 0644 "$AQUI/ringworld-avisos.service" /etc/systemd/system/ringworld-avisos.service
systemctl daemon-reload
systemctl enable ringworld-api ringworld-avisos >/dev/null 2>&1

echo "== nginx"
install -m 0644 "$AQUI/nginx-limites.conf" /etc/nginx/conf.d/ringworld-limites.conf
install -d -m 0755 /etc/nginx/snippets
install -m 0644 "$AQUI/nginx-mcp.conf" /etc/nginx/snippets/ringworld-mcp.conf
# Ojo: en un servidor ya pasado por certbot esto pisa el sitio con la versión solo-80. Para actualizar uno en marcha,
# activar-mcp.sh, que no lo reescribe.
sed "s/api\.ringworld\.es/${DOMINIO}/" "$AQUI/nginx-sitio.conf" > /etc/nginx/sites-available/ringworld-api
ln -sf /etc/nginx/sites-available/ringworld-api /etc/nginx/sites-enabled/ringworld-api
nginx -t
systemctl reload nginx

cat <<EOF

Listo. Siguientes pasos, en este orden:
  1. Que ${DOMINIO} apunte a la IP de este servidor (registro A en el DNS) y que los puertos 80 y 443 estén abiertos.
  2. Certificado:      sudo certbot --nginx -d ${DOMINIO}
  3. Código:          sudo bash publicar-version.sh /ruta/api-publica.tgz
  4. Roles y claves:  sudo /opt/ringworld/node/bin/node /opt/ringworld/api/actual/despliegue/configurar-roles.mjs --host … --ref …
  5. Aplicar en la base el SQL que saca el paso 4, y entonces:  sudo systemctl start ringworld-api ringworld-avisos
  6. Comprobar:       sudo bash comprobar.sh ${DOMINIO}
EOF
