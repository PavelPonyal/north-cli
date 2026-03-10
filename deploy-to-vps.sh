#!/bin/bash

# Deploy script for North AI to VPS
# Usage: bash deploy-to-vps.sh

VPS_HOST="144.31.48.208"
VPS_USER="root"
VPS_PATH="/opt/north"

echo "🚀 Deploying to VPS: $VPS_HOST"
echo ""

# Connect to VPS and deploy
ssh $VPS_USER@$VPS_HOST << 'ENDSSH'
cd /opt/north

echo "📦 Fetching latest changes..."
git fetch origin

echo "📝 Current commit:"
git rev-parse HEAD

echo ""
echo "🔄 Pulling changes..."
git pull origin main

echo ""
echo "📦 Installing dependencies..."
npm install

echo ""
echo "🔨 Building project..."
npm run build

echo ""
echo "🔄 Restarting backend..."
pm2 restart north-backend || pm2 start apps/cloud-backend/dist/index.js --name north-backend

echo ""
echo "⏳ Waiting for backend to start..."
sleep 3

echo ""
echo "🏥 Running health check..."
curl -f https://api.northai.ru/health || {
    echo "❌ Health check failed!"
    exit 1
}

echo ""
echo "✅ Deployment successful!"
echo ""
echo "📊 Monitoring dashboard: https://api.northai.ru/monitoring"
echo "🏥 Health endpoint: https://api.northai.ru/monitoring/health"
echo "📈 Metrics endpoint: https://api.northai.ru/monitoring/metrics"

ENDSSH

echo ""
echo "✅ Deploy complete!"
