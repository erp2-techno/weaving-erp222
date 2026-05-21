# Waterjet Weaving ERP — Linux Server Operations Guide

**Server IP:** 10.5.20.2
**OS:** Debian 13
**Last updated:** May 2026

---

## 1. SERVER OVERVIEW

### Folder structure

```
/srv/weaving-erp/         ← Flask backend (app.py)
/srv/weaving-erp-src/     ← React frontend source code (.jsx files)
/srv/weaving-erp-ui/      ← Built React files served by Nginx (AUTO-GENERATED)
/srv/NOTES.md             ← This document
/srv/check.sh             ← Health-check script
/var/backups/weaving/     ← Daily database backups
```

### Running services

| Service | Port | What it does |
|---|---|---|
| PostgreSQL | 5432 | Database (WeavingERP1) |
| Flask | 5001 | Backend API |
| Nginx | 80 | Serves React UI to users |
| Vite dev (optional) | 5173 | Live-reload dev server (developer only) |

### URLs

| URL | Who uses it | When it updates |
|---|---|---|
| `http://10.5.20.2/` | Production users (mill staff) | After `deploy.sh` runs |
| `http://10.5.20.2:5173/` | Developer only | Instantly on file save |
| `http://10.5.20.2:5001/health` | Test endpoint | Always live |

### Database credentials

- Database name: `WeavingERP1`
- App user: `weaving_app`
- App password: `Weaving@2026`
- Admin: `sudo -u postgres psql -d WeavingERP1`

### Default ERP login

- Username: `admin`
- Password: `Admin@123`
- (Reset anytime — see Section 9)

---

## 2. CONNECTING TO THE SERVER

### From Windows (VS Code Remote-SSH)

1. Open VS Code
2. Press `F1` → type `Remote-SSH: Connect to Host`
3. Select `10.5.20.2` (or add new: `ssh seenivasan.d@10.5.20.2`)
4. Enter Linux password
5. File → Open Folder → `/srv/`

You can now edit Linux files as if they were local.

### From Windows (terminal SSH)

```
ssh seenivasan.d@10.5.20.2
```

### VS Code terminal

Once connected via VS Code Remote-SSH, press `` Ctrl+` `` (backtick) to open a terminal. Already inside Linux — no separate SSH needed.

---

## 3. EDITING FLASK BACKEND (app.py)

### Workflow

1. In VS Code, open `/srv/weaving-erp/app.py`
2. Make your changes
3. Save with `Ctrl+S`
4. Open VS Code terminal (`` Ctrl+` ``)
5. Restart Flask:
   ```bash
   sudo systemctl restart weaving-erp
   ```
6. Verify it's running:
   ```bash
   curl http://10.5.20.2:5001/health
   ```
   Should return: `{"status":"ok","version":"4.0"}`
7. Refresh the ERP browser tab

**Total time: ~3 seconds.**

### If Flask doesn't restart

```bash
# Check what's wrong
sudo systemctl status weaving-erp

# See live logs
sudo journalctl -u weaving-erp -f
```
Press `Ctrl+C` to stop watching logs.

### If you see a syntax error

The systemd service will keep trying to restart Flask. Fix the syntax error in `app.py`, save, then:
```bash
sudo systemctl restart weaving-erp
```

---

## 4. EDITING REACT UI (.jsx files)

### Option A — Live reload (RECOMMENDED for development)

This works exactly like `npm run dev` on Windows. Every save updates the browser instantly.

**One-time setup:**
```bash
sudo ufw allow 5173/tcp
```

**Each time you start work:**
1. In VS Code, open a terminal (`` Ctrl+` ``)
2. Run:
   ```bash
   cd /srv/weaving-erp-src
   npm run dev -- --host 0.0.0.0
   ```
3. Wait for: `VITE ready in 350 ms`
4. Open browser: `http://10.5.20.2:5173/`
5. Edit any `.jsx` file → save → browser auto-updates

**To stop:** Press `Ctrl+C` in the terminal.

**Keep this terminal running while you work.** Open a second terminal (click `+` icon next to terminal name) for other commands.

### Option B — Deploy to production

When ready for mill staff to see changes, deploy:

```bash
/srv/weaving-erp-src/deploy.sh
```

Wait for: `✓ Live at http://10.5.20.2/`

Users at `http://10.5.20.2/` now see the new version. Tell them to press `Ctrl+Shift+R` to clear browser cache.

### Setting up the deploy script (one time)

If `/srv/weaving-erp-src/deploy.sh` doesn't exist yet:

```bash
nano /srv/weaving-erp-src/deploy.sh
```

Paste:
```bash
#!/bin/bash
set -e
cd /srv/weaving-erp-src
echo "→ Building React..."
npm run build
echo "→ Deploying..."
sudo rm -rf /srv/weaving-erp-ui/*
sudo cp -r dist/* /srv/weaving-erp-ui/
sudo systemctl reload nginx
echo "✓ Live at http://10.5.20.2/  ($(date +%T))"
```

Save: `Ctrl+O`, Enter, `Ctrl+X`.

Make executable:
```bash
chmod +x /srv/weaving-erp-src/deploy.sh
```

Now `/srv/weaving-erp-src/deploy.sh` works as a one-line command.

---

## 5. RECOMMENDED DAILY WORKFLOW

1. Open VS Code → Remote-SSH → connect to `10.5.20.2`
2. File → Open Folder → `/srv/`
3. Open Terminal 1 (`` Ctrl+` ``):
   ```bash
   cd /srv/weaving-erp-src
   npm run dev -- --host 0.0.0.0
   ```
4. Open Terminal 2 (click `+`): for restarts, git, queries
5. Open browser: `http://10.5.20.2:5173/`
6. Edit code → save → browser updates instantly
7. For Flask changes: save → in Terminal 2 run `sudo systemctl restart weaving-erp`
8. At end of session, in Terminal 2:
   ```bash
   /srv/weaving-erp-src/deploy.sh
   ```
   This publishes your changes to production at `http://10.5.20.2/` for mill staff.

---

## 6. RESTART COMMANDS

| What | Command |
|---|---|
| Restart Flask | `sudo systemctl restart weaving-erp` |
| Reload Nginx (after config change) | `sudo systemctl reload nginx` |
| Restart Nginx (full restart) | `sudo systemctl restart nginx` |
| Restart PostgreSQL | `sudo systemctl restart postgresql` |
| **Restart everything** | `sudo systemctl restart postgresql weaving-erp nginx` |

After any restart, verify:
```bash
/srv/check.sh
```

---

## 7. HEALTH CHECK SCRIPT

Create once:
```bash
nano /srv/check.sh
```

Paste:
```bash
#!/bin/bash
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
curl -s http://localhost:5001/health
echo
echo "=== React served ==="
curl -sI http://localhost/ | head -1
```

Save, then:
```bash
chmod +x /srv/check.sh
```

Run anytime:
```bash
/srv/check.sh
```

Healthy output:
```
active
active
active
{"status":"ok","version":"4.0"}
HTTP/1.1 200 OK
```

---

## 8. DATABASE OPERATIONS

### Open psql

```bash
sudo -u postgres psql -d WeavingERP1
```

Inside psql:
- `\dt` → list all tables
- `\d mst_users` → describe a table
- `\q` → quit

### Run a single SQL command from bash

```bash
sudo -u postgres psql -d WeavingERP1 -c "SELECT COUNT(*) FROM mst_users;"
```

### Run a SQL file

```bash
sudo -u postgres psql -d WeavingERP1 -f /path/to/file.sql
```

### Count rows in every table

```bash
sudo -u postgres psql -d WeavingERP1 -c "SELECT schemaname, tablename, n_live_tup AS rows FROM pg_stat_user_tables WHERE schemaname='public' ORDER BY n_live_tup DESC;"
```

### Reset auto-increment counters (after bulk import)

```bash
sudo -u postgres psql -d WeavingERP1 -c "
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
```

---

## 9. USER MANAGEMENT

### See all users

```bash
sudo -u postgres psql -d WeavingERP1 -c "SELECT user_id, username, full_name, is_active FROM mst_users;"
```

### Reset a user's password

Replace `username` and `NewPassword` below:
```bash
sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET password_hash = encode(sha256('NewPassword'::bytea), 'hex') WHERE username = 'username';"
```

### Create new admin user

```bash
sudo -u postgres psql -d WeavingERP1 -c "
INSERT INTO mst_users (username, password_hash, full_name, role_id, is_active)
VALUES ('admin2', encode(sha256('Admin@123'::bytea), 'hex'), 'Backup Admin',
        (SELECT role_id FROM mst_roles WHERE role_name='Admin' LIMIT 1), true);
"
```

### Disable a user

```bash
sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET is_active = false WHERE username = 'badguy';"
```

---

## 10. BULK MASTER DATA INSERTS

### Beams (132 beams: B-001 to B-036 Warp, W-001 to W-096 Weaver)

```bash
sudo -u postgres psql -d WeavingERP1 << 'EOF'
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
```

### Looms (48 looms: HJ-001 to HJ-048, Waterjet, 500 RPM)

```bash
sudo -u postgres psql -d WeavingERP1 << 'EOF'
TRUNCATE TABLE mst_looms RESTART IDENTITY CASCADE;
INSERT INTO mst_looms (loom_no, loom_name, loom_type, standard_rpm, status)
SELECT 'HJ-' || LPAD(n::text, 3, '0'), 'WATERJET', 'Waterjet', 500, 'Active'
FROM generate_series(1, 48) AS n;
EOF
```

---

## 11. LOGS AND DEBUGGING

### Watch Flask logs live

```bash
sudo journalctl -u weaving-erp -f
```
Press `Ctrl+C` to stop.

### Watch Nginx error logs

```bash
sudo tail -f /var/log/nginx/error.log
```

### Watch Nginx access logs (who is using the app)

```bash
sudo tail -f /var/log/nginx/access.log
```

### Last 100 lines of Flask logs

```bash
sudo journalctl -u weaving-erp -n 100
```

### Flask logs since today

```bash
sudo journalctl -u weaving-erp --since today
```

---

## 12. DATABASE BACKUPS

### Setup automatic nightly backup (one time)

```bash
sudo mkdir -p /var/backups/weaving
sudo nano /etc/cron.daily/weaving-backup
```

Paste:
```bash
#!/bin/bash
sudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/WeavingERP1-$(date +\%F).sql.gz
find /var/backups/weaving -name "*.sql.gz" -mtime +30 -delete
```

Make executable:
```bash
sudo chmod +x /etc/cron.daily/weaving-backup
```

Runs every night automatically. Keeps last 30 days.

### Manual backup right now

```bash
sudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/manual-$(date +%F-%H%M).sql.gz
ls -lh /var/backups/weaving/
```

### Restore from backup

```bash
# WARNING: this wipes current data and replaces with backup
sudo systemctl stop weaving-erp
sudo -u postgres psql -c "DROP DATABASE WeavingERP1;"
sudo -u postgres psql -c "CREATE DATABASE WeavingERP1 OWNER weaving_app;"
gunzip < /var/backups/weaving/WeavingERP1-2026-05-20.sql.gz | sudo -u postgres psql -d WeavingERP1
sudo systemctl start weaving-erp
```

---

## 13. NGINX CONFIGURATION

Config file: `/etc/nginx/sites-available/weaving-erp`

After editing, ALWAYS test before reloading:
```bash
sudo nginx -t
```

If "syntax is ok / test is successful":
```bash
sudo systemctl reload nginx
```

If error, fix the line shown and test again.

---

## 14. POSTGRESQL — ALLOW EXTERNAL CONNECTIONS

By default Postgres listens only on localhost. To allow external connections (e.g. for data migration from Windows):

```bash
sudo nano /etc/postgresql/17/main/postgresql.conf
```
Find: `listen_addresses = 'localhost'`
Change to: `listen_addresses = '*'`

```bash
sudo nano /etc/postgresql/17/main/pg_hba.conf
```
Add at end:
```
host    WeavingERP1    weaving_app    10.5.20.0/24    scram-sha-256
```

```bash
sudo systemctl restart postgresql
sudo ufw allow 5432/tcp
```

**IMPORTANT:** Once migration is done, revert these changes for security.

---

## 15. COMMON PROBLEMS AND FIXES

| Symptom | Likely cause | Fix |
|---|---|---|
| Browser shows old UI after deploy | Browser cache | `Ctrl+Shift+R` |
| 502 Bad Gateway | Flask not running | `sudo systemctl restart weaving-erp` |
| CORS error in console | Flask not restarted after code change | `sudo systemctl restart weaving-erp` |
| `npm run build` fails | Missing dependencies | `cd /srv/weaving-erp-src && npm install` |
| Blank white page | Files missing in /srv/weaving-erp-ui/ | Run `deploy.sh` again |
| Login fails | Wrong password OR is_active=false | Reset password (Section 9) |
| Port 5001 in use | Old Flask still running | `pkill -f "python3 app.py"` then restart service |
| psql shows locale warnings | Missing en_US.UTF-8 | `sudo locale-gen en_US.UTF-8 && sudo update-locale` |
| `sudo nginx -t` fails | Syntax error in config | Read error message, fix the exact line, retry |
| Disk full | Old backups/logs | `df -h` to check; clean `/var/backups/` and `/tmp/` |

---

## 16. FIREWALL

### Check status

```bash
sudo ufw status
```

### Open commonly needed ports

```bash
sudo ufw allow 22/tcp     # SSH (don't lose this!)
sudo ufw allow 80/tcp     # HTTP (production users)
sudo ufw allow 5001/tcp   # Flask (in case bypassing Nginx)
sudo ufw allow 5173/tcp   # Vite dev mode
```

### Close a port

```bash
sudo ufw deny 5432/tcp    # Block Postgres external access
```

---

## 17. TLDR — DAILY OPERATIONS CHEAT SHEET

| Action | Command |
|---|---|
| **Restart Flask after app.py change** | `sudo systemctl restart weaving-erp` |
| **Deploy React to production** | `/srv/weaving-erp-src/deploy.sh` |
| **Start dev server (live reload)** | `cd /srv/weaving-erp-src && npm run dev -- --host 0.0.0.0` |
| **Watch Flask logs** | `sudo journalctl -u weaving-erp -f` |
| **Health check** | `/srv/check.sh` |
| **Connect to database** | `sudo -u postgres psql -d WeavingERP1` |
| **Restart everything** | `sudo systemctl restart postgresql weaving-erp nginx` |
| **Manual backup** | `sudo -u postgres pg_dump WeavingERP1 \| gzip > /var/backups/weaving/manual-$(date +%F).sql.gz` |
| **Hard refresh browser** | `Ctrl+Shift+R` |
| **Check who is connected** | `who` |
| **Check disk space** | `df -h` |
| **Check memory** | `free -h` |

---

## 18. CONTACT / OWNERSHIP

- **Project:** Waterjet Weaving ERP
- **Frontend:** React 18 + Vite 5
- **Backend:** Python 3 / Flask 4.0 / psycopg2
- **Database:** PostgreSQL 17
- **Web Server:** Nginx
- **Process Manager:** systemd
- **Server location:** TAU1DEVMON (10.5.20.2)
- **Developer:** seenivasan.d

---

**END OF DOCUMENT**

To view this anytime:
```bash
cat /srv/NOTES.md
```

Or in VS Code: open `/srv/NOTES.md`.


truncate tables.............




sudo -u postgres psql -d WeavingERP1 << 'EOF'
DO $$
DECLARE
    r RECORD;
    table_list TEXT := '';
BEGIN
    -- Build comma-separated list of all trn_ tables
    FOR r IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename LIKE 'trn_%'
        ORDER BY tablename
    LOOP
        table_list := table_list || 'public.' || quote_ident(r.tablename) || ', ';
    END LOOP;

    -- Remove trailing comma and execute
    IF length(table_list) > 0 THEN
        table_list := rtrim(table_list, ', ');
        RAISE NOTICE 'Truncating tables: %', table_list;
        EXECUTE 'TRUNCATE TABLE ' || table_list || ' RESTART IDENTITY CASCADE';
        RAISE NOTICE '✓ All trn_ tables truncated successfully';
    ELSE
        RAISE NOTICE 'No trn_ tables found';
    END IF;
END $$;
EOF

sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_beams SET status = 'Available';"