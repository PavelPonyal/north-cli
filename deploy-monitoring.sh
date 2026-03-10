#!/bin/bash
# Deploy monitoring dashboard to VPS
# Usage: ./deploy-monitoring.sh

set -e

VPS_HOST="144.31.48.208"
VPS_USER="root"
ARCHIVE="monitoring-dashboard.tar.gz"

echo "🚀 Deploying monitoring dashboard to VPS..."
echo ""

# Check if archive exists
if [ ! -f "$ARCHIVE" ]; then
    echo "❌ Error: $ARCHIVE not found"
    echo "Run: cd apps/monitoring && tar -czf ../../monitoring-dashboard.tar.gz dist/"
    exit 1
fi

echo "📦 Archive size: $(du -h $ARCHIVE | cut -f1)"
echo ""

# Copy archive to VPS
echo "📤 Copying archive to VPS..."
scp "$ARCHIVE" "$VPS_USER@$VPS_HOST:/tmp/"

# Deploy on VPS
echo "📥 Deploying on VPS..."
ssh "$VPS_USER@$VPS_HOST" << 'EOF'
set -e

echo "Creating directory..."
mkdir -p /opt/north/apps/monitoring

echo "Extracting archive..."
cd /opt/north/apps/monitoring
tar -xzf /tmp/monitoring-dashboard.tar.gz --strip-components=1
rm /tmp/monitoring-dashboard.tar.gz

echo "Setting permissions..."
chown -R www-data:www-data /opt/north/apps/monitoring 2>/dev/null || true

echo "Checking Caddyfile..."
if ! grep -q "monitoring.northai.ru" /etc/caddy/Caddyfile; then
    echo "Adding monitoring.northai.ru to Caddyfile..."
    cat >> /etc/caddy/Caddyfile << 'CADDY'

monitoring.northai.ru {
    root * /opt/north/apps/monitoring
    file_server
    try_files {path} /index.html
    
    # CORS headers for API calls
    header {
        Access-Control-Allow-Origin *
        Access-Control-Allow-Methods "GET, POST, OPTIONS"
        Access-Control-Allow-Headers "Content-Type, Authorization"
    }
}
CADDY
    
    echo "Reloading Caddy..."
    systemctl reload caddy
    
    echo "✅ Caddy configuration updated"
else
    echo "⚠️  monitoring.northai.ru already in Caddyfile, skipping..."
fi

echo ""
echo "✅ Deployment complete!"
echo ""
echo "Dashboard deployed to: /opt/north/apps/monitoring"
echo "Files:"
ls -lh /opt/north/apps/monitoring/
EOF

echo ""
echo "════════════════════════════════════════════════════════════════"
echo ""
echo "✅ Monitoring dashboard deployed successfully!"
echo ""
echo "Next steps:"
echo "1. Configure DNS: monitoring.northai.ru → 144.31.48.208"
echo "2. Wait for DNS propagation (5-30 minutes)"
echo "3. Visit: https://monitoring.northai.ru"
echo ""
echo "════════════════════════════════════════════════════════════════"
