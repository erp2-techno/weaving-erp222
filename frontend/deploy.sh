#!/bin/bash
# Build React + reload Nginx
# Run: /srv/weaving-erp/frontend/deploy.sh

set -e
cd /srv/weaving-erp/frontend
echo "→ Building React..."
npm run build
echo "→ Reloading Nginx..."
sudo systemctl reload nginx
echo "✓ Live at https://10.5.20.2/  ($(date +%T))"
echo "  Press Ctrl+Shift+R in browser to see changes"
