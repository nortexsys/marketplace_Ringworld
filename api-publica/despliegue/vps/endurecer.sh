#!/usr/bin/env bash
# Endurece el servidor, por partes y en este orden. Cada parte se puede repetir sin romper nada. Como root.
#
#   bash endurecer.sh usuario  <nombre> "<clave pública ssh>"   crea un usuario con sudo que entra con clave
#   bash endurecer.sh ssh --ya-he-entrado-con-clave             cierra root y las contraseñas por SSH
#   bash endurecer.sh parches                                    parches de seguridad automáticos y fail2ban
#   bash endurecer.sh vigilancia                                 comprobación cada 5 minutos con aviso externo opcional
#
# `ssh` es la única que puede dejarte fuera del servidor: no se ejecuta sin la bandera, y la bandera es una promesa
# tuya, no algo que el script pueda comprobar. Entra antes con el usuario nuevo, desde otra ventana, y haz `sudo -v`.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ "$(id -u)" -eq 0 ] || { echo "Se ejecuta como root." >&2; exit 1; }

cmd_usuario() {
  local u="${1:-}" clave="${2:-}"
  [[ "$u" =~ ^[a-z][a-z0-9_-]{2,30}$ ]] || { echo "Nombre de usuario no válido (minúsculas, 3 a 31 caracteres)." >&2; exit 1; }
  [ "$u" != root ] || { echo "Tiene que ser otro usuario que root." >&2; exit 1; }
  [[ "$clave" =~ ^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521))\ [A-Za-z0-9+/=]+(\ [^[:cntrl:]]*)?$ ]] \
    || { echo "La clave tiene que ser la PÚBLICA entera (empieza por ssh-ed25519, ssh-rsa o ecdsa-sha2-…)." >&2; exit 1; }

  if id "$u" >/dev/null 2>&1; then usermod -aG sudo "$u"; else useradd --create-home --shell /bin/bash --groups sudo "$u"; fi
  local casa; casa="$(getent passwd "$u" | cut -d: -f6)"
  install -d -m 0700 -o "$u" -g "$u" "$casa/.ssh"
  touch "$casa/.ssh/authorized_keys"
  grep -qxF "$clave" "$casa/.ssh/authorized_keys" || printf '%s\n' "$clave" >> "$casa/.ssh/authorized_keys"
  chown "$u:$u" "$casa/.ssh/authorized_keys"
  chmod 0600 "$casa/.ssh/authorized_keys"

  echo "Usuario $u listo, con sudo y esa clave."
  echo "Ahora, para que sudo funcione, ponle contraseña:   passwd $u"
  echo "Después, desde OTRA ventana, entra con la clave y comprueba el sudo:   ssh $u@<ip>   y dentro:   sudo -v"
}

cmd_ssh() {
  [ "${1:-}" = "--ya-he-entrado-con-clave" ] || { echo "Falta --ya-he-entrado-con-clave. Lee la cabecera del script." >&2; exit 1; }
  local hay=0 u casa
  for u in $(getent group sudo | cut -d: -f4 | tr ',' ' '); do
    [ "$u" = root ] && continue
    casa="$(getent passwd "$u" | cut -d: -f6)"
    [ -s "$casa/.ssh/authorized_keys" ] && hay=1
  done
  [ "$hay" -eq 1 ] || { echo "Ningún usuario con sudo tiene clave guardada: te quedarías fuera. Haz primero «usuario»." >&2; exit 1; }

  local f=/etc/ssh/sshd_config.d/01-ringworld.conf
  install -d -m 0755 /etc/ssh/sshd_config.d
  [ -f "$f" ] && cp "$f" "$f.anterior"
  cat > "$f" <<'EOF'
# Ringworld. El primer valor que se lee gana: por eso este fichero empieza por 01.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 4
X11Forwarding no
EOF
  if ! sshd -t; then
    echo "sshd rechaza la configuración: la deshago." >&2
    if [ -f "$f.anterior" ]; then mv "$f.anterior" "$f"; else rm -f "$f"; fi
    exit 1
  fi
  if command -v systemctl >/dev/null && systemctl is-system-running >/dev/null 2>&1; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd
  else
    echo "Sin systemd en marcha: recarga sshd a mano."
  fi

  local efectivo; efectivo="$(sshd -T | grep -E '^(permitrootlogin|passwordauthentication) ')"
  echo "$efectivo"
  if ! grep -qx 'permitrootlogin no' <<<"$efectivo" || ! grep -qx 'passwordauthentication no' <<<"$efectivo"; then
    echo "OJO: otro fichero de /etc/ssh/sshd_config.d se lee antes y deja root o las contraseñas abiertas." >&2
    exit 1
  fi
  echo "Hecho. NO cierres esta sesión hasta abrir otra con tu usuario y la clave."
}

cmd_parches() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq unattended-upgrades fail2ban >/dev/null

  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
  # Solo las actualizaciones de seguridad que trae Ubuntu por defecto. Si un parche pide reinicio, se hace a las 4:30.
  # Los servicios arrancan solos al volver; la API tarda en volver lo que tarda el servidor, y los avisos se reintentan.
  cat > /etc/apt/apt.conf.d/52ringworld-reinicio <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF

  install -d -m 0755 /etc/fail2ban/jail.d
  cat > /etc/fail2ban/jail.d/ringworld.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
  if command -v systemctl >/dev/null && systemctl is-system-running >/dev/null 2>&1; then
    systemctl enable --now fail2ban >/dev/null 2>&1
    systemctl restart fail2ban
  fi
  apt-config dump | grep -E 'Automatic-Reboot(-Time)?' || true
  echo
  echo "Node no lo actualiza apt (está en /opt/ringworld/node): se cambia con   NODE_VERSION=… bash instalar.sh"
  echo "Si el servidor dice «System restart required», reinícialo una vez a mano:   apt-get -y upgrade && reboot"
}

cmd_vigilancia() {
  install -d -m 0755 /usr/local/lib/ringworld
  install -m 0755 "$AQUI/vigilar.sh" /usr/local/lib/ringworld/vigilar.sh
  install -m 0644 "$AQUI/ringworld-vigilar.service" /etc/systemd/system/ringworld-vigilar.service
  install -m 0644 "$AQUI/ringworld-vigilar.timer" /etc/systemd/system/ringworld-vigilar.timer
  if [ ! -f /etc/ringworld/vigilancia.env ]; then
    install -m 0600 -o root -g root "$AQUI/vigilancia.env.ejemplo" /etc/ringworld/vigilancia.env
  fi
  systemctl daemon-reload
  systemctl enable --now ringworld-vigilar.timer >/dev/null 2>&1
  /usr/local/lib/ringworld/vigilar.sh || true
  echo
  if grep -qE '^HEALTHCHECK_URL=https://' /etc/ringworld/vigilancia.env; then
    echo "Vigilancia activa, con aviso externo."
  else
    echo "Vigilancia activa SIN aviso externo: solo deja el resultado en el registro (journalctl -t ringworld-vigilar)."
    echo "Para que te avise a ti, pon HEALTHCHECK_URL en /etc/ringworld/vigilancia.env (ver el fichero)."
  fi
}

case "${1:-}" in
  usuario) shift; cmd_usuario "$@" ;;
  ssh) shift; cmd_ssh "$@" ;;
  parches) cmd_parches ;;
  vigilancia) cmd_vigilancia ;;
  *) sed -n '2,12p' "${BASH_SOURCE[0]}" >&2; exit 2 ;;
esac
