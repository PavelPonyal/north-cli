#!/usr/bin/env bash
set -euo pipefail

echo "🚀 North AI Deployment Script for northai.ru"
echo "============================================"

# Проверка root доступа
if [[ "$(id -u)" -ne 0 ]]; then
  echo "❌ Запусти скрипт через sudo: sudo ./deploy-northai.sh"
  exit 1
fi

# Создание директорий
echo "📁 Создание директорий..."
mkdir -p /opt/north /var/lib/north

# Установка зависимостей
echo "📦 Установка зависимостей..."
apt-get update
apt-get install -y curl ca-certificates gnupg git sqlite3 unzip

# Node.js 22
if ! command -v node >/dev/null 2>&1; then
  echo "🟢 Установка Node.js 22..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
else
  echo "✅ Node.js уже установлен: $(node --version)"
fi

# Caddy с автоматическим SSL
if ! command -v caddy >/dev/null 2>&1; then
  echo "🟢 Установка Caddy..."
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
else
  echo "✅ Caddy уже установлен"
fi

echo ""
echo "🎯 Теперь клонируй репозиторий и запусти сборку:"
echo ""
echo "# Если у тебя есть доступ к репозиторию:"
echo "git clone <твой-repo-url> /opt/north"
echo "cd /opt/north"
echo ""
echo "# Или скопируй файлы вручную:"
echo "# scp -r ./north-monorepo/* root@твой-vps:/opt/north/"
echo ""
echo "# Затем выполни:"
echo "cd /opt/north"
echo "npm install"
echo "npm run build"
echo ""
echo "⚙️  Настройка .env.production:"
echo "cp .env.production.example .env.production"
echo "# Открой .env.production и проверь домен northai.ru"
echo ""
echo "🚀 Запуск сервисов:"
echo "systemctl enable north-cloud-backend"
echo "systemctl start north-cloud-backend"
echo "systemctl reload caddy"
echo ""
echo "🔍 Проверка статуса:"
echo "systemctl status north-cloud-backend"
echo "systemctl status caddy"
echo "curl http://localhost:8787/health"
echo ""
echo "✨ Готово! Твой сайт будет доступен на https://northai.ru"
