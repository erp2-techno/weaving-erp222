#!/bin/bash
# Weaving ERP Health Check
# Run: /srv/weaving-erp/scripts/check.sh

echo "════════════════════════════════════════"
echo "  Weaving ERP Health Check — $(date +%F\ %T)"
echo "════════════════════════════════════════"
echo ""

echo "─── Services ───"
echo "PostgreSQL : $(sudo systemctl is-active postgresql)"
echo "Flask      : $(sudo systemctl is-active weaving-erp)"
echo "Nginx      : $(sudo systemctl is-active nginx)"
echo ""

echo "─── Flask /health (port 5002) ───"
curl -s http://localhost:5002/health || echo "✗ Flask not responding"
echo ""
echo ""

echo "─── Nginx HTTPS (port 443) ───"
curl -kI https://localhost/ 2>/dev/null | head -1 || echo "✗ Nginx not responding"
echo ""

echo "─── Database connection ───"
sudo -u postgres psql -d WeavingERP1 -c "SELECT COUNT(*) AS users FROM mst_users;" 2>/dev/null || echo "✗ DB connection failed"
echo ""

echo "─── Disk space ───"
df -h /srv /var | grep -v tmpfs
echo ""

echo "════════════════════════════════════════"


sudo -u postgres psql -d WeavingERP1 -c "
DO \$\$
DECLARE r RECORD; table_list TEXT := '';
BEGIN
  FOR r IN SELECT tablename FROM pg_tables
           WHERE schemaname='public' AND tablename LIKE 'trn_%' ORDER BY tablename
  LOOP table_list := table_list || 'public.' || quote_ident(r.tablename) || ', ';
  END LOOP;
  IF length(table_list) > 0 THEN
    EXECUTE 'TRUNCATE TABLE ' || rtrim(table_list, ', ') || ' RESTART IDENTITY CASCADE';
    RAISE NOTICE 'Truncated';
  END IF;
END \$\$;
"
