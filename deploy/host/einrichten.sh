#!/usr/bin/env bash
# Richtet einen frischen Debian-13-Server ein; läuft dort als root (deploy.sh --einrichten) und lässt sich wiederholen.
set -euo pipefail
cd "$(dirname "$0")"
IPV6="${IPV6:-2a03:4000:6:d6b5::1/64}"
export DEBIAN_FRONTEND=noninteractive

echo "== IPv6"
cat > /etc/network/interfaces.d/ens3-ipv6 <<EOF
iface ens3 inet6 static
    address $IPV6
    gateway fe80::1
    accept_ra 0
EOF
ip -6 addr replace "$IPV6" dev ens3
ip -6 route replace default via fe80::1 dev ens3
# Bis der Router die Adresse kennt, dauert es etwas; ohne IPv6 scheitert später die Zertifikatsprüfung
for _ in $(seq 60); do ping -6 -c1 -W1 2606:4700:4700::1111 >/dev/null 2>&1 && break; sleep 1; done
ping -6 -c1 -W2 2606:4700:4700::1111 >/dev/null || { echo "IPv6 kommt nicht durch" >&2; exit 1; }

# Vor der Firewall: Die lässt nur noch den neuen SSH-Port durch
echo "== SSH"
install -m 644 sshd.conf /etc/ssh/sshd_config.d/10-maisacher.conf
sshd -t
systemctl reload ssh

echo "== Firewall"
apt-get update -qq
apt-get install -y -qq ca-certificates curl nftables unattended-upgrades >/dev/null
install -d -m 755 /etc/maisacher
[ -e /etc/maisacher/laender.conf ] || echo 'LAENDER="de at ch"' > /etc/maisacher/laender.conf
install -m 644 firewall.nft /etc/maisacher/firewall.nft
install -m 755 maisacher-laender /usr/local/sbin/maisacher-laender
install -m 644 maisacher-*.service maisacher-*.timer /etc/systemd/system/
systemctl daemon-reload
/usr/local/sbin/maisacher-laender
systemctl enable --now maisacher-firewall.service maisacher-laender.timer

echo "== Docker"
install -d -m 755 /etc/apt/keyrings /etc/docker
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
curl -fsSL https://packagecloud.io/crowdsec/crowdsec/gpgkey -o /etc/apt/keyrings/crowdsec.asc
cat > /etc/apt/sources.list.d/maisacher.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: trixie
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc

Types: deb
URIs: https://packagecloud.io/crowdsec/crowdsec/any
Suites: any
Components: main
Signed-By: /etc/apt/keyrings/crowdsec.asc
EOF
install -m 644 daemon.json /etc/docker/daemon.json
apt-get update -qq
apt-get install -y -qq --no-install-recommends docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
systemctl enable --now docker

echo "== Spielordner"
cd /opt/maisacher-leben
install -d -o 10001 -g 10001 -m 700 data
install -d -m 700 acme
install -d -m 755 logs
if [ ! -e .env ]; then
  (umask 077; echo "GAME_PASSWORD=${GAME_PASSWORD:?Beim ersten Mal GAME_PASSWORD angeben}" > .env)
  echo "CROWDSEC_KEY=$(tr -dc A-Za-z0-9 < /dev/urandom | head -c 40 || true)" >> .env
fi
install -m 644 host/logrotate /etc/logrotate.d/maisacher

echo "== Sperren aus CrowdSec in die Firewall"
apt-get install -y -qq crowdsec-firewall-bouncer-nftables >/dev/null
. ./.env
cat > /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml.local <<EOF
api_url: http://127.0.0.1:8081/
api_key: $CROWDSEC_KEY
EOF
chmod 600 /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml.local

echo "== Automatische Updates"
install -m 644 host/apt-updates /etc/apt/apt.conf.d/52maisacher
systemctl enable --now maisacher-images.timer unattended-upgrades
echo "Eingerichtet"
