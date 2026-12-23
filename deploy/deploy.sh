#!/usr/bin/env bash
# Baut das Spiel und rollt es als Docker-Container auf den Server aus. Spielwelt, Zertifikate und .env bleiben unberührt.
#   npm run deploy                                          ausrollen
#   SSH_PORT=22 GAME_PASSWORD=… npm run deploy -- --einrichten    frischen Server vorher einrichten (SSH-Port, Firewall, Docker, Updates)
set -euo pipefail

HOST="${DEPLOY_HOST:-janker@maisacher-leben.de}"
KEY="${SSH_KEY:-$HOME/.ssh/id_omp}"
ZIEL=/opt/maisacher-leben
verbindung() { SSH=(ssh -p "$1" -i "$KEY" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new "$HOST"); }
verbindung "${SSH_PORT:-2228}"

cd "$(dirname "$0")/.."
npm run build
npm run build:server

paket="$(mktemp -d)"
trap 'rm -rf "$paket"' EXIT
cp -r dist build/server public/map deploy/Dockerfile deploy/compose.yaml deploy/traefik deploy/crowdsec deploy/host "$paket"

tar -C "$paket" --owner=0 --group=0 -czf - . | "${SSH[@]}" "sudo sh -c '
  mkdir -p $ZIEL && cd $ZIEL && rm -rf dist server map && tar -xzf - --no-same-permissions'"

if [ "${1:-}" = --einrichten ]; then
  # Das Passwort geht über die Standardeingabe, damit es in keiner Prozessliste steht
  printf '%s\n' "${GAME_PASSWORD:-}" | "${SSH[@]}" "sudo sh -c 'read -r GAME_PASSWORD; export GAME_PASSWORD; exec $ZIEL/host/einrichten.sh'"
  verbindung 2228 # das Einrichten hat SSH dorthin verlegt
fi

"${SSH[@]}" "sudo sh -c '
  cd $ZIEL
  neu=\$(cat traefik/traefik.yaml crowdsec/acquis.yaml | sha256sum)
  docker compose up -d --build --wait --quiet-pull --remove-orphans
  # Diese beiden Dateien lesen Traefik und CrowdSec nur beim Start
  if [ -e .konfig ] && [ \"\$neu\" != \"\$(cat .konfig)\" ]; then docker compose restart traefik crowdsec; fi
  echo \"\$neu\" > .konfig
  docker image prune -f >/dev/null
  docker compose ps'"
# Traefik braucht nach einem Neustart ein paar Sekunden
curl -fsS -o /dev/null --retry 15 --retry-delay 2 --retry-all-errors "https://${HOST#*@}/" 2>/dev/null || { echo "https://${HOST#*@}/ antwortet nicht" >&2; exit 1; }
echo "Ausgerollt: https://${HOST#*@}/"
