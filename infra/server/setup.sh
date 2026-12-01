#!/usr/bin/env bash
# Préparation d'un serveur Ubuntu 24.04 neuf pour le moteur NEXUS. À lancer UNE fois, en root.
#
#   sudo bash setup.sh
#
# Ce que ça fait : Docker, pare-feu (seul le SSH reste ouvert), fail2ban, mises à jour de
# sécurité automatiques, heure en UTC, rotation des journaux Docker, et un utilisateur
# « deploy » dédié au déploiement, avec sa propre clé SSH. Le moteur n'ouvre AUCUN port.
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "Lance ce script en root : sudo bash setup.sh" >&2; exit 1; }
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || echo "Attention : testé sur Ubuntu 24.04 seulement (système détecté : ${PRETTY_NAME:-inconnu})." >&2

export DEBIAN_FRONTEND=noninteractive
timedatectl set-timezone UTC || true

echo "== Paquets"
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 ufw fail2ban unattended-upgrades curl ca-certificates openssh-client
systemctl enable --now docker fail2ban

echo "== Journaux Docker limités (10 Mo x 5 fichiers)"
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" } }
JSON
systemctl restart docker

echo "== Mises à jour de sécurité automatiques"
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== Pare-feu : tout est fermé en entrée, sauf le SSH"
SSH_PORT="$(ss -tlnp 2>/dev/null | awk '/sshd/ {n=split($4,a,":"); print a[n]; exit}')"
SSH_PORT="${SSH_PORT:-22}"
ufw default deny incoming
ufw default allow outgoing
ufw limit "${SSH_PORT}/tcp"
ufw --force enable

echo "== Utilisateur de déploiement"
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
install -d -m 750 -o deploy -g deploy /opt/nexus

KEY=/root/nexus_deploy_key
if [[ ! -f "$KEY" ]]; then
  ssh-keygen -t ed25519 -N "" -C "nexus-deploy" -f "$KEY" -q
fi
# La clé ne peut servir qu'à se connecter : ni redirection de port, ni agent, ni terminal.
OPTIONS="no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty"
LINE="$OPTIONS $(cat "$KEY.pub")"
grep -qxF "$LINE" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$LINE" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

PUBLIC_IP="$(curl -fsS -m 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
HOST_KEY="$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"

cat <<REPORT

================================================================================
 SERVEUR PRÊT. Il reste à copier TROIS valeurs dans les secrets GitHub :
 https://github.com/Kollocaapp/Dolores-BOT-/settings/secrets/actions/new
================================================================================

1) NEXUS_DEPLOY_HOST   (adresse du serveur)
$PUBLIC_IP

2) NEXUS_DEPLOY_HOST_KEY   (empreinte du serveur, pour empêcher toute usurpation)
$HOST_KEY

3) NEXUS_DEPLOY_SSH_KEY   (clé de déploiement : tout le bloc, lignes BEGIN et END comprises)
$(cat "$KEY")

================================================================================
 Quand les trois secrets sont enregistrés dans GitHub, EFFACE la clé du serveur :
     shred -u /root/nexus_deploy_key
 (le serveur garde seulement la partie publique ; la clé privée ne doit vivre
 que dans GitHub.)
================================================================================
REPORT
