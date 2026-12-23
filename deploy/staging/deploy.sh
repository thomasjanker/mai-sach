#!/usr/bin/env bash
# Rollt den aktuellen Stand zum Testen auf die Staging-VM im Heimnetz aus (ohne Docker). Deren Spielwelt bleibt unberührt.
set -euo pipefail

HOST="${STAGING_HOST:-root@192.168.11.10}"
KEY="${SSH_KEY:-$HOME/.ssh/id_omp}"
NODE_DIR="${NODE_DIR:-$HOME/.local/node}"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new "$HOST")

cd "$(dirname "$0")/../.."
npm run build
npm run build:server

# Node nur übertragen, wenn sich die Version geändert hat
if [ "$("${SSH[@]}" '/opt/node/bin/node -v' || true)" != "$("$NODE_DIR/bin/node" -v)" ]; then
  tar -C "$(dirname "$NODE_DIR")" -czf - "$(basename "$NODE_DIR")" \
    | "${SSH[@]}" 'rm -rf /opt/node /opt/node.tmp && mkdir /opt/node.tmp && tar -xzf - -C /opt/node.tmp && mv /opt/node.tmp/* /opt/node && rmdir /opt/node.tmp'
fi

paket="$(mktemp -d)"
trap 'rm -rf "$paket"' EXIT
mkdir "$paket/public"
cp -r dist build/server "$paket"
cp -r public/map "$paket/public"
tar -C "$paket" --owner=0 --group=0 -czf - dist server public \
  | "${SSH[@]}" 'mkdir -p /opt/maisacher-leben && cd /opt/maisacher-leben && rm -rf ./* && tar -xzf -'
"${SSH[@]}" 'install -m 644 /dev/stdin /etc/systemd/system/maisacher-leben.service' < deploy/staging/maisacher-leben.service
"${SSH[@]}" 'install -m 755 /dev/stdin /usr/local/bin/einladung' < deploy/host/einladung
printf 'ORDNER=/var/lib/maisacher-leben\nADRESSE=http://%s:8080\n' "${HOST#*@}" \
  | "${SSH[@]}" 'install -D -m 644 /dev/stdin /etc/maisacher/einladung.conf'
"${SSH[@]}" 'systemctl daemon-reload && systemctl enable maisacher-leben && systemctl restart maisacher-leben'

sleep 3
if [ "$("${SSH[@]}" 'systemctl is-active maisacher-leben' || true)" != "active" ]; then
  "${SSH[@]}" 'journalctl -u maisacher-leben -n 50 --no-pager'
  exit 1
fi
echo "Staging: http://${HOST#*@}:8080/"
