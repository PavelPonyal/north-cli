#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root." >&2
  exit 1
fi

apt-get update
apt-get install -y curl ca-certificates gnupg git sqlite3 unzip

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
fi

mkdir -p /opt/north /var/lib/north

echo "Bootstrap complete."
echo "Next:"
echo "1. Copy the repo to /opt/north"
echo "2. Copy .env.production.example to /opt/north/.env.production and fill values"
echo "3. npm install && npm run build"
echo "   This now builds both the backend and apps/site static assets"
echo "4. Install deploy/systemd/north-cloud-backend.service"
echo "5. Install deploy/caddy/Caddyfile"
