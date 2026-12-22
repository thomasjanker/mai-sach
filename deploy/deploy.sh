#!/usr/bin/env bash
# Baut das Spiel und rollt es auf die VM aus (Node, Programm, systemd-Dienst). Die Spielwelt bleibt unberührt.
set -euo pipefail

HOST="${DEPLOY_HOST:-root@192.168.11.10}"
KEY="${SSH_KEY:-$HOME/.ssh/id_omp}"
NODE_DIR="${NODE_DIR:-$HOME/.local/node}"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new)

cd "$(dirname "$0")/.."

npm run build

"${SSH[@]}" "$HOST" 'id maisach >/dev/null 2>&1 || useradd --system --home-dir /opt/maisacher-leben --shell /usr/sbin/nologin maisach; mkdir -p /opt/maisacher-leben /var/lib/maisacher-leben; chown maisach: /var/lib/maisacher-leben'

# Gleiche Node-Version wie lokal (apt hätte nur 20.x)
tar -C "$(dirname "$NODE_DIR")" -czf - "$(basename "$NODE_DIR")" \
  | "${SSH[@]}" "$HOST" 'rm -rf /opt/node /opt/node.tmp && mkdir /opt/node.tmp && tar -xzf - -C /opt/node.tmp && mv /opt/node.tmp/* /opt/node && rmdir /opt/node.tmp'

# Programm samt der Pakete, die der Server braucht (gleiche Plattform, kein npm auf der VM nötig); Werkzeuge für Bau und Tests bleiben hier
prod="$(mktemp -d)"
trap 'rm -rf "$prod"' EXIT
cp package.json package-lock.json "$prod"
(cd "$prod" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
tar -czf - package.json package-lock.json tsconfig.json dist server src public/map -C "$prod" node_modules \
  | "${SSH[@]}" "$HOST" 'cd /opt/maisacher-leben && rm -rf dist server src public node_modules && tar -xzf -'

"${SSH[@]}" "$HOST" 'install -m 644 /dev/stdin /etc/systemd/system/maisacher-leben.service' < deploy/maisacher-leben.service
"${SSH[@]}" "$HOST" 'systemctl daemon-reload && systemctl enable maisacher-leben && systemctl restart maisacher-leben'

sleep 3
if [ "$("${SSH[@]}" "$HOST" 'systemctl is-active maisacher-leben' || true)" != "active" ]; then
  "${SSH[@]}" "$HOST" 'journalctl -u maisacher-leben -n 50 --no-pager'
  exit 1
fi
echo "Ausgerollt: http://${HOST#*@}:8080/"
