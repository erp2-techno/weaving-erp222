# Waterjet Weaving ERP — Operations Guide

**Server:** TAU1DEVMON (10.5.20.2)
**OS:** Debian 13
**Live URL:** https://10.5.20.2/
**Last updated:** May 19, 2026 (post-restructure)

---

## 1. FOLDER STRUCTURE
---

## 2. RUNNING SERVICES

| Service | Port | Purpose |
|---|---|---|
| PostgreSQL | 5432 | Database (WeavingERP1) |
| Flask (gunicorn) | 5002 | Backend API |
| Nginx | 80, 443 | Reverse proxy + serves frontend (HTTPS) |
| Vite dev (optional) | 3000 | Live-reload (developer only) |

---

## 3. URLS

| URL | Audience | Updates When |
|---|---|---|
| `https://10.5.20.2/` | Production users | After `deploy.sh` runs |
| `https://10.5.20.2:3000/` | Developer only | Instantly on file save |
| `http://10.5.20.2:5002/health` | Test endpoint | Always live |

**Note:** HTTP (port 80) redirects to HTTPS (port 443).

---

## 4. DATABASE CREDENTIALS

- **Database:** `WeavingERP1`
- **App user:** `weaving_app`
- **App password:** `Weaving@2026`
- **Admin shell:** `sudo -u postgres psql -d WeavingERP1`

## 5. DEFAULT ERP LOGIN

- Username: `admin`
- Password: `Admin@123`
- Reset: see Section 11

---

## 6. CONNECTING FROM WINDOWS (VS Code Remote-SSH)

1. Open VS Code
2. `F1` → `Remote-SSH: Connect to Host`
3. Add: `ssh seenivasan.d@10.5.20.2`
4. Enter Linux password
5. File → Open Folder → `/srv/weaving-erp/`

**Plain SSH:**
---

## 7. EDITING FLASK BACKEND

1. Open `/srv/weaving-erp/backend/app.py` in VS Code
2. Make changes, save (`Ctrl+S`)
3. In VS Code terminal:
```bash
   sudo systemctl restart weaving-erp
```
4. Verify:
```bash
   curl http://localhost:5002/health
```
   Expected: `{"status":"ok","version":"4.0"}`

**If syntax error or service won't start:**
```bash
sudo journalctl -u weaving-erp -f
```
(Press `Ctrl+C` to stop watching)

---

## 8. EDITING REACT FRONTEND

### Option A — Live reload (development)

```bash
cd /srv/weaving-erp/frontend
npm run dev -- --host 0.0.0.0
```
Then open `https://10.5.20.2:3000/`. Saved file → browser auto-updates.

Stop with `Ctrl+C`.

**One-time firewall:** `sudo ufw allow 3000/tcp`

### Option B — Deploy to production

```bash
/srv/weaving-erp/frontend/deploy.sh
```

Users at `https://10.5.20.2/` see new version after hard refresh (`Ctrl+Shift+R`).

---

## 9. RESTART COMMANDS

| Action | Command |
|---|---|
| Restart Flask | `sudo systemctl restart weaving-erp` |
| Reload Nginx (after config edit) | `sudo systemctl reload nginx` |
| Restart Nginx (full) | `sudo systemctl restart nginx` |
| Restart PostgreSQL | `sudo systemctl restart postgresql` |
| **Restart everything** | `sudo systemctl restart postgresql weaving-erp nginx` |

After any restart:
```bash
/srv/weaving-erp/scripts/check.sh
```

---

## 10. HEALTH CHECK

Run anytime:
```bash
/srv/weaving-erp/scripts/check.sh
```

Healthy output:
---

## 11. USER MANAGEMENT

### List users
```bash
sudo -u postgres psql -d WeavingERP1 -c "SELECT user_id, username, full_name, is_active FROM mst_users;"
```

### Reset password
```bash
sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET password_hash = encode(sha256('NewPassword'::bytea), 'hex') WHERE username = 'username';"
```

### Create admin user
```bash
sudo -u postgres psql -d WeavingERP1 -c "
INSERT INTO mst_users (username, password_hash, full_name, role_id, is_active)
VALUES ('admin2', encode(sha256('Admin@123'::bytea), 'hex'), 'Backup Admin',
        (SELECT role_id FROM mst_roles WHERE role_name='Admin' LIMIT 1), true);
"
```

### Disable user
```bash
sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_users SET is_active = false WHERE username = 'badguy';"
```

---

## 12. DATABASE OPERATIONS

### Open psql shell
```bash
sudo -u postgres psql -d WeavingERP1
```

Inside: `\dt` (list tables), `\d tablename` (describe), `\q` (quit).

### Run single SQL
```bash
sudo -u postgres psql -d WeavingERP1 -c "SELECT COUNT(*) FROM mst_users;"
```

### Run SQL file
```bash
sudo -u postgres psql -d WeavingERP1 -f /path/to/file.sql
```

### Truncate all transaction tables
```bash
sudo -u postgres psql -d WeavingERP1 << 'EOF'
DO $$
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
END $$;
EOF
```

### Reset all beams to Available
```bash
sudo -u postgres psql -d WeavingERP1 -c "UPDATE mst_beams SET status = 'Available';"
```

---

## 13. DATABASE BACKUPS

### Manual backup
```bash
sudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/manual-$(date +%F-%H%M).sql.gz
```

### Automatic nightly (one-time setup)
```bash
sudo tee /etc/cron.daily/weaving-backup > /dev/null << 'BAK'
#!/bin/bash
sudo -u postgres pg_dump WeavingERP1 | gzip > /var/backups/weaving/WeavingERP1-$(date +\%F).sql.gz
find /var/backups/weaving -name "WeavingERP1-*.sql.gz" -mtime +30 -delete
BAK
sudo chmod +x /etc/cron.daily/weaving-backup
```

### Restore from backup
```bash
sudo systemctl stop weaving-erp
sudo -u postgres psql -c "DROP DATABASE WeavingERP1;"
sudo -u postgres psql -c "CREATE DATABASE WeavingERP1 OWNER weaving_app;"
gunzip < /var/backups/weaving/WeavingERP1-YYYY-MM-DD.sql.gz | sudo -u postgres psql -d WeavingERP1
sudo systemctl start weaving-erp
```

---

## 14. LOGS

| What | Command |
|---|---|
| Watch Flask live | `sudo journalctl -u weaving-erp -f` |
| Last 100 Flask lines | `sudo journalctl -u weaving-erp -n 100` |
| Flask logs today | `sudo journalctl -u weaving-erp --since today` |
| Nginx errors | `sudo tail -f /var/log/nginx/error.log` |
| Nginx access | `sudo tail -f /var/log/nginx/access.log` |

---

## 15. CONFIG FILE LOCATIONS

| What | Path |
|---|---|
| Nginx config | `/etc/nginx/sites-available/weaving-erp` |
| Systemd service | `/etc/systemd/system/weaving-erp.service` |
| SSL cert | `/etc/ssl/certs/weaving-selfsigned.crt` |
| SSL key | `/etc/ssl/private/weaving-selfsigned.key` |
| PostgreSQL config | `/etc/postgresql/17/main/postgresql.conf` |
| pg_hba (auth) | `/etc/postgresql/17/main/pg_hba.conf` |

After editing Nginx, ALWAYS test:
```bash
sudo nginx -t
sudo systemctl reload nginx
```

---

## 16. COMMON PROBLEMS

| Symptom | Fix |
|---|---|
| Browser shows old UI | `Ctrl+Shift+R` to clear cache |
| 502 Bad Gateway | `sudo systemctl restart weaving-erp` |
| CORS error in console | Restart Flask after backend change |
| `npm run build` fails | `cd /srv/weaving-erp/frontend && npm install` |
| Blank white page | Run `deploy.sh` again |
| Login fails | Reset password (Section 11) or check `is_active` |
| Port 5002 in use | `sudo pkill -f gunicorn` then restart service |
| `nginx -t` fails | Read error, fix the line, retry |
| Disk full | `df -h`; clean `/var/backups/` and `/tmp/` |

---

## 17. FIREWALL

```bash
sudo ufw status
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP (redirects to HTTPS)
sudo ufw allow 443/tcp   # HTTPS
sudo ufw allow 3000/tcp  # Vite dev (developer only)
```

---

## 18. DAILY OPERATIONS CHEAT SHEET

| Action | Command |
|---|---|
| Restart Flask | `sudo systemctl restart weaving-erp` |
| Deploy frontend | `/srv/weaving-erp/frontend/deploy.sh` |
| Start dev server | `cd /srv/weaving-erp/frontend && npm run dev -- --host 0.0.0.0` |
| Watch Flask logs | `sudo journalctl -u weaving-erp -f` |
| Health check | `/srv/weaving-erp/scripts/check.sh` |
| Connect to DB | `sudo -u postgres psql -d WeavingERP1` |
| Restart everything | `sudo systemctl restart postgresql weaving-erp nginx` |
| Manual backup | `sudo -u postgres pg_dump WeavingERP1 \| gzip > /var/backups/weaving/manual-$(date +%F).sql.gz` |
| Hard refresh browser | `Ctrl+Shift+R` |
| Check disk space | `df -h` |
| Check memory | `free -h` |

---

## 19. PROJECT OWNERSHIP

- **Project:** Waterjet Weaving ERP
- **Frontend:** React 18 + Vite 5
- **Backend:** Python 3.13 / Flask 3.1.3 / gunicorn 26.0.0 / psycopg2
- **Database:** PostgreSQL 17
- **Web Server:** Nginx with SSL (self-signed)
- **Process Manager:** systemd
- **Server:** TAU1DEVMON (10.5.20.2)
- **Developer:** seenivasan.d

---

## 20. RESTRUCTURE HISTORY

**May 19, 2026 — Full restructure:**
- Renamed `NEW/` → `frontend/`
- Moved `app.py` → `backend/app.py`
- Recreated venv at `backend/venv/`
- Moved `check.sh` and `NOTES.md` into project folder
- Deleted dead `weaving_flask_backend.py` and `__pycache__`
- Deleted dead `/srv/weaving-erp-src/` and `/srv/weaving-erp-ui/`
- Backup: `/var/backups/weaving/PRE-RESTRUCTURE-2026-05-19-1055.tar.gz`

---

**View this anytime:**
```bash
cat /srv/weaving-erp/NOTES.md
```

**END OF DOCUMENT**


TRUNCATE TRN

sudo -u postgres psql -d WeavingERP1 << 'EOF'F'
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT conname FROM pg_constraint
    WHERE conrelid='trn_yarn_stock'::regclass AND contype='u'
  LOOP EXECUTE 'ALTER TABLE trn_yarn_stock DROP CONSTRAINT IF EXISTS ' || r.conname;
  END LOOP;
END $$;
ALTER TABLE trn_yarn_stock
ADD CONSTRAINT trn_yarn_stock_lot_location_uq UNIQUE (lot_no, location);
EOF



cd /srv/weaving-erp/frontend && npm run build && sudo systemctl restart weaving-erp nginx && sudo systemctl restart postgresql