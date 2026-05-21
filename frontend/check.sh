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



Got it — you want a fully updated NOTES.md that reflects the new restructured setup (not the old paths). Here it is in the exact same format/sections as your original:

Waterjet Weaving ERP — Linux Server Operations Guide
Server IP: 10.5.20.2
OS: Debian 13
Last updated: May 19, 2026 (post-restructure)

1. SERVER OVERVIEW
Folder structure
/srv/weaving-erp/                    ← Project root
├── backend/
│   ├── app.py                       ← Flask backend code
│   ├── requirements.txt             ← Python packages
│   └── venv/                        ← Python virtualenv
├── frontend/
│   ├── src/                         ← React source code (.jsx files)
│   ├── dist/                        ← Built React files (Nginx serves this)
│   ├── package.json
│   ├── node_modules/
│   └── deploy.sh                    ← Build + reload Nginx
├── scripts/
│   └── check.sh                     ← Health-check script
├── NOTES.md                         ← This document
└── README.md                        ← Quick reference

/var/backups/weaving/                ← Daily database backups + restore points
Running services
ServicePortWhat it doesPostgreSQL5432Database (WeavingERP1)Flask (gunicorn)5002Backend APINginx80 (→443), 443Serves React UI to users over HTTPSVite dev (optional)3000Live-reload dev server (developer only)
URLs
URLWho uses itWhen it updateshttps://10.5.20.2/Production users (mill staff)After deploy.sh runshttps://10.5.20.2:3000/Developer onlyInstantly on file savehttp://10.5.20.2:5002/healthTest endpointAlways live
Note: HTTP (port 80) auto-redirects to HTTPS (port 443). Browser shows self-signed cert warning — click "Advanced → Proceed".
Database credentials

Database name: WeavingERP1
App user: weaving_app
App password: Weaving@2026
Admin: sudo -u postgres psql -d WeavingERP1

Default ERP login

Username: admin
Password: Admin@123
(Reset anytime — see Section 9)


2. CONNECTING TO THE SERVER
From Windows (VS Code Remote-SSH)

Open VS Code
Press F1 → type Remote-SSH: Connect to Host
Select 10.5.20.2 (or add new: ssh seenivasan.d@10.5.20.2)
Enter Linux password
File → Open Folder → /srv/weaving-erp/

You can now edit Linux files as if they were local.
From Windows (terminal SSH)
ssh seenivasan.d@10.5.20.2
VS Code terminal
Once connected via VS Code Remote-SSH, press Ctrl+` (backtick) to open a terminal. Already inside Linux — no separate SSH needed.

3. EDITING FLASK BACKEND (app.py)
Workflow

In VS Code, open /srv/weaving-erp/backend/app.py
Make your changes
Save with Ctrl+S
Open VS Code terminal (Ctrl+`)
Restart Flask:

bash   sudo systemctl restart weaving-erp

Verify it's running:

bash   curl http://localhost:5002/health
Should return: {"status":"ok","version":"4.0"}
7. Refresh the ERP browser tab
Total time: ~3 seconds.
If Flask doesn't restart
bash# Check what's wrong
sudo systemctl status weaving-erp

# See live logs
sudo journalctl -u weaving-erp -f
Press Ctrl+C to stop watching logs.
If you see a syntax error
The systemd service will keep trying to restart Flask. Fix the syntax error in app.py, save, then:
bashsudo systemctl restart weaving-erp
Installing a new Python package
bashsudo /srv/weaving-erp/backend/venv/bin/pip install <package>
sudo /srv/weaving-erp/backend/venv/bin/pip freeze | sudo tee /srv/weaving-erp/backend/requirements.txt
sudo systemctl restart weaving-erp

4. EDITING REACT UI (.jsx files)
Option A — Live reload (RECOMMENDED for development)
Every save updates the browser instantly.
One-time setup:
bashsudo ufw allow 3000/tcp
Each time you start work:

In VS Code, open a terminal (Ctrl+`)
Run:

bash   cd /srv/weaving-erp/frontend
   npm run dev -- --host 0.0.0.0

Wait for: VITE v5.x.x ready in 350 ms
Open browser: https://10.5.20.2:3000/
Edit any .jsx file → save → browser auto-updates

To stop: Press Ctrl+C in the terminal.
Keep this terminal running while you work. Open a second terminal (click + icon next to terminal name) for other commands.
Option B — Deploy to production
When ready for mill staff to see changes, deploy:
bash/srv/weaving-erp/frontend/deploy.sh
Wait for: ✓ Live at https://10.5.20.2/
Users at https://10.5.20.2/ now see the new version. Tell them to press Ctrl+Shift+R to clear browser cache.
What deploy.sh contains
bash#!/bin/bash
set -e
cd /srv/weaving-erp/frontend
echo "→ Building React..."
npm run build
echo "→ Reloading Nginx..."
sudo systemctl reload nginx
echo "✓ Live at https://10.5.20.2/  ($(date +%T))"
Already exists and is executable. If missing, recreate from above and chmod +x it.

5. RECOMMENDED DAILY WORKFLOW

Open VS Code → Remote-SSH → connect to 10.5.20.2
File → Open Folder → /srv/weaving-erp/
Open Terminal 1 (Ctrl+`):

bash   cd /srv/weaving-erp/frontend
   npm run dev -- --host 0.0.0.0

Open Terminal 2 (click +): for restarts, git, queries
Open browser: https://10.5.20.2:3000/
Edit code → save → browser updates instantly
For Flask changes: save → in Terminal 2 run sudo systemctl restart weaving-erp
At end of session, in Terminal 2:

bash   /srv/weaving-erp/frontend/deploy.sh
This publishes your changes to production at https://10.5.20.2/ for mill staff.

6. RESTART COMMANDS
WhatCommandRestart Flasksudo systemctl restart weaving-erpReload Nginx (after config change)sudo systemctl reload nginxRestart Nginx (full restart)sudo systemctl restart nginxRestart PostgreSQLsudo systemctl restart postgresqlRestart everythingsudo systemctl restart postgresql weaving-erp nginx
After any restart, verify:
bash/srv/weaving-erp/scripts/check.sh

7. HEALTH CHECK SCRIPT
Already exists at /srv/weaving-erp/scripts/check.sh. Contents:
bash#!/bin/bash
echo "=== PostgreSQL ==="
sudo systemctl is-active postgresql
echo
echo "=== Flask (weaving-erp) ==="
sudo systemctl is-active weaving-erp
echo
echo "=== Nginx ==="
sudo systemctl is-active nginx
echo
echo "=== Flask /health endpoint ==="
curl -s http://localhost:5002/health
echo
echo "=== React served (HTTPS) ==="
curl -kI https://localhost/ | head -1
Run anytime:
bash/srv/weaving-erp/scripts/check.sh
Healthy output:
active
active
active
{"status":"ok","version":"4.0"}
HTTP/1.1 200 OK

8. DATABASE OPERATIONS
Open psql
bashsudo -u postgres psql -d WeavingERP1
Inside psql:

\dt → list all tables
\d mst_users → describe a table
\q → quit

Run a single SQL command from bash
bashsudo -u postgres psql -d WeavingERP1 -c "SELECT COUNT(*) FROM mst_users;"
Run a SQL file
bashsudo -u postgres psql -d WeavingERP1 -f /path/to/file.sql
Count rows in every table
bashsudo -u postgres psql -d WeavingERP1 -c "SELECT schemaname, tablename, n_live_tup AS rows FROM pg_stat_user_tables WHERE schemaname='public' ORDER BY n_live_tup DESC;"
Truncate all transaction tables (trn_*) — clean slate
bashsudo -u postgres psql -d WeavingERP1 << 'EOF'
DO $$
DECLARE r RECORD; table_list TEXT := '';
BEGIN
  FOR r IN SELECT tablename FROM pg_tables
           WHERE schemaname='public' AND tablename LIKE 'trn_%' ORDER BY tablename
  LOOP table_list := table_list || 'public.' || quote_ident(r.tablename) || ', ';
  END LOOP;
  IF length(table_list) > 0 THEN
    EXECUTE 'TRUNCATE TABLE ' || rtrim(table_list, ', ') || ' RESTART IDENTITY CASCADE';
    RAISE NOTICE 'Truncated all trn_ tables';
  END IF;
END $$;
EOF
Reset all beams to Available
bashsudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_beams SET status = 'Available';"
Reset auto-increment counters (after bulk import)
bashsudo -u postgres psql -d WeavingERP1 -c "
DO \$\$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT table_name, column_name FROM information_schema.columns
           WHERE table_schema='public' AND column_default LIKE 'nextval%'
  LOOP
    EXECUTE format('SELECT setval(pg_get_serial_sequence(%L,%L), COALESCE((SELECT MAX(%I) FROM %I), 1))',
                   r.table_name, r.column_name, r.column_name, r.table_name);
  END LOOP;
END \$\$;
"

9. USER MANAGEMENT
See all users
bashsudo -u postgres psql -d WeavingERP1 -c "SELECT user_id, username, full_name, is_active FROM mst_users;"
Reset a user's password
Replace username and NewPassword below:
bashsudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET password_hash = encode(sha256('NewPassword'::bytea), 'hex') WHERE username = 'username';"
Create new admin user
bashsudo -u postgres psql -d WeavingERP1 -c "
INSERT INTO mst_users (username, password_hash, full_name, role_id, is_active)
VALUES ('admin2', encode(sha256('Admin@123'::bytea), 'hex'), 'Backup Admin',
        (SELECT role_id FROM mst_roles WHERE role_name='Admin' LIMIT 1), true);
"
Disable a user
bashsudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET is_active = false WHERE username = 'badguy';"

10. BULK MASTER DATA INSERTS
Beams (132 beams: B-001 to B-036 Warp, W-001 to W-096 Weaver)
bashsudo -u postgres psql -d WeavingERP1 << 'EOF'
TRUNCATE TABLE mst_beams RESTART IDENTITY CASCADE;
INSERT INTO mst_beams (beam_code, beam_type, tare_weight_kg, capacity_ends, status, qr_code)
SELECT 'B-' || LPAD(n::text, 3, '0'), 'Warp', 1, 1650, 'Available',
       json_build_object('code', 'B-' || LPAD(n::text, 3, '0'), 'type', 'Warp', 'tare', 1)::text
FROM generate_series(1, 36) AS n;
INSERT INTO mst_beams (beam_code, beam_type, tare_weight_kg, capacity_ends, status, qr_code)
SELECT 'W-' || LPAD(n::text, 3, '0'), 'Weaver', 1, NULL, 'Available',
       json_build_object('code', 'W-' || LPAD(n::text, 3, '0'), 'type', 'Weaver', 'tare', 1)::text
FROM generate_series(1, 96) AS n;
EOF
Looms (48 looms: HJ-001 to HJ-048, Waterjet, 500 RPM)
bashsudo -u postgres psql -d WeavingERP1 << 'EOF'
TRUNCATE TABLE mst_looms RESTART IDENTITY CASCADE;
INSERT INTO mst_looms (loom_no, loom_name, loom_type, standard_rpm, status)
SELECT 'HJ-' || LPAD(n::text, 3, '0'), 'WATERJET', 'Waterjet', 500, 'Active'
FROM generate_series(1, 48) AS n;
EOF

11. LOGS AND DEBUGGING
Watch Flask logs live
bashsudo journalctl -u weaving-erp -f
Press Ctrl+C to stop.
Watch Nginx error logs
bashsudo tail -f /var/log/nginx/error.log
Watch Nginx access logs (who is using the app)
bashsudo tail -f /var/log/nginx/access.log
Last 100 lines of Flask logs
bashsudo journalctl -u weaving-erp -n 100
Flask logs since today
bashsudo journalctl -u weaving-erp --since today

12. DATABASE BACKUPS
Setup automatic nightly backup (one time)
bashsudo mkdir -p /var/backups/weaving
sudo nano /etc/cron.daily/weaving-backup
Paste:
bash#!/bin/bash
sudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/WeavingERP1-$(date +\%F).sql.gz
find /var/backups/weaving -name "*.sql.gz" -mtime +30 -delete
Make executable:
bashsudo chmod +x /etc/cron.daily/weaving-backup
Runs every night automatically. Keeps last 30 days.
Manual backup right now
bashsudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/manual-$(date +%F-%H%M).sql.gz
ls -lh /var/backups/weaving/
Restore from backup
bash# WARNING: this wipes current data and replaces with backup
sudo systemctl stop weaving-erp
sudo -u postgres psql -c "DROP DATABASE WeavingERP1;"
sudo -u postgres psql -c "CREATE DATABASE WeavingERP1 OWNER weaving_app;"
gunzip < /var/backups/weaving/WeavingERP1-2026-05-20.sql.gz | sudo -u postgres psql -d WeavingERP1
sudo systemctl start weaving-erp
Pre-restructure full backup (already exists)
/var/backups/weaving/PRE-RESTRUCTURE-2026-05-19-1055.tar.gz
Contains the entire /srv/weaving-erp/ from before restructure. Keep for at least 1 month before deleting.

13. NGINX CONFIGURATION
Config file: /etc/nginx/sites-available/weaving-erp
Key paths in config:

root /srv/weaving-erp/frontend/dist; (where built React lives)
proxy_pass http://127.0.0.1:5002/; (where Flask runs)
SSL cert: /etc/ssl/certs/weaving-selfsigned.crt
SSL key: /etc/ssl/private/weaving-selfsigned.key

After editing, ALWAYS test before reloading:
bashsudo nginx -t
If "syntax is ok / test is successful":
bashsudo systemctl reload nginx
If error, fix the line shown and test again.

14. SYSTEMD SERVICE CONFIGURATION
Service file: /etc/systemd/system/weaving-erp.service
ini[Unit]
Description=Weaving ERP Flask Backend
After=network.target postgresql.service

[Service]
User=seenivasan.d@Technoactive.net
WorkingDirectory=/srv/weaving-erp/backend
Environment="PATH=/srv/weaving-erp/backend/venv/bin"
ExecStart=/srv/weaving-erp/backend/venv/bin/gunicorn \
    --workers 3 \
    --bind 0.0.0.0:5002 \
    --timeout 120 \
    app:app
Restart=on-failure

[Install]
WantedBy=multi-user.target
After editing the service file:
bashsudo systemctl daemon-reload
sudo systemctl restart weaving-erp

15. POSTGRESQL — ALLOW EXTERNAL CONNECTIONS
By default Postgres listens only on localhost. To allow external connections (e.g. for data migration from Windows):
bashsudo nano /etc/postgresql/17/main/postgresql.conf
Find: listen_addresses = 'localhost'
Change to: listen_addresses = '*'
bashsudo nano /etc/postgresql/17/main/pg_hba.conf
Add at end:
host    WeavingERP1    weaving_app    10.5.20.0/24    scram-sha-256
bashsudo systemctl restart postgresql
sudo ufw allow 5432/tcp
IMPORTANT: Once migration is done, revert these changes for security.

16. COMMON PROBLEMS AND FIXES
SymptomLikely causeFixBrowser shows old UI after deployBrowser cacheCtrl+Shift+R502 Bad GatewayFlask not runningsudo systemctl restart weaving-erpCORS error in consoleFlask not restarted after code changesudo systemctl restart weaving-erpnpm run build failsMissing dependenciescd /srv/weaving-erp/frontend && npm installBlank white pageFiles missing in /srv/weaving-erp/frontend/dist/Run deploy.sh againLogin failsWrong password OR is_active=falseReset password (Section 9)Port 5002 in useOld gunicorn still runningsudo pkill -f gunicorn then restart servicepsql shows locale warningsMissing en_US.UTF-8sudo locale-gen en_US.UTF-8 && sudo update-localesudo nginx -t failsSyntax error in configRead error message, fix the exact line, retryDisk fullOld backups/logsdf -h to check; clean /var/backups/ and /tmp/Browser SSL warningSelf-signed certClick Advanced → Proceed (or get internal CA cert)gunicorn: command not foundvenv brokenRecreate: cd /srv/weaving-erp/backend && sudo python3 -m venv venv && sudo ./venv/bin/pip install -r requirements.txt

17. FIREWALL
Check status
bashsudo ufw status
Open commonly needed ports
bashsudo ufw allow 22/tcp     # SSH (don't lose this!)
sudo ufw allow 80/tcp     # HTTP (redirects to HTTPS)
sudo ufw allow 443/tcp    # HTTPS (production users)
sudo ufw allow 3000/tcp   # Vite dev mode (developer only)
Close a port
bashsudo ufw deny 5432/tcp    # Block Postgres external access

18. TLDR — DAILY OPERATIONS CHEAT SHEET
ActionCommandRestart Flask after app.py changesudo systemctl restart weaving-erpDeploy React to production/srv/weaving-erp/frontend/deploy.shStart dev server (live reload)cd /srv/weaving-erp/frontend && npm run dev -- --host 0.0.0.0Watch Flask logssudo journalctl -u weaving-erp -fHealth check/srv/weaving-erp/scripts/check.shConnect to databasesudo -u postgres psql -d WeavingERP1Restart everythingsudo systemctl restart postgresql weaving-erp nginxManual backupsudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/manual-$(date +%F).sql.gzHard refresh browserCtrl+Shift+RCheck who is connectedwhoCheck disk spacedf -hCheck memoryfree -hTest Flask healthcurl http://localhost:5002/healthTest HTTPScurl -kI https://localhost/

19. CONTACT / OWNERSHIP

Project: Waterjet Weaving ERP
Frontend: React 18 + Vite 5
Backend: Python 3.13 / Flask 3.1.3 / gunicorn 26.0.0 / psycopg2-binary 2.9.12
Database: PostgreSQL 17
Web Server: Nginx (HTTPS with self-signed cert)
Process Manager: systemd
Server location: TAU1DEVMON (10.5.20.2)
Developer: seenivasan.d


20. RESTRUCTURE HISTORY
May 19, 2026 — Full restructure:

Old /srv/weaving-erp-src/ (duplicate React) → deleted
Old /srv/weaving-erp-ui/ (unused build folder) → deleted
Old /srv/weaving-erp/NEW/ (React source) → renamed to /srv/weaving-erp/frontend/
Old /srv/weaving-erp/app.py → moved to /srv/weaving-erp/backend/app.py
Old /srv/weaving-erp/venv/ → moved to /srv/weaving-erp/backend/venv/ (recreated)
Old /srv/check.sh → moved to /srv/weaving-erp/scripts/check.sh
Old /srv/NOTES.md → moved to /srv/weaving-erp/NOTES.md
Deleted: weaving_flask_backend.py (obsolete duplicate of app.py)
Pre-restructure backup: /var/backups/weaving/PRE-RESTRUCTURE-2026-05-19-1055.tar.gz


END OF DOCUMENT
To view this anytime:
bashcat /srv/weaving-erp/NOTES.md
Or in VS Code: open /srv/weaving-erp/NOTES.md.

💾 To save this on the server
Copy the entire content above, then on the server:
bashsudo nano /srv/weaving-erp/NOTES.md
Delete old content (Ctrl+K repeatedly), paste new content, save (Ctrl+O → Enter → Ctrl+X).
Or want me to give you a single command that writes the whole file in one shot? Just say "give me the write command" — I'll prepare a tee block you can paste directly.