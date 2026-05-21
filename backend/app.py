"""
WATERJET WEAVING ERP — Flask Backend v4.0
Key changes:
- Warp yarn ONLY decides Sub FO splits (weft ignored at planning)
- Per Sub FO beam length (not full order beam length)
- Ends per beam correctly distributed (beam1=capacity, beam2=remainder)
- trn_fabric_lots — customer facing warp+weft combination lots
- Roll cut assigns weft lot — auto creates/updates fabric lot
- Yarn consumption auto recorded at warp entry + rebeam + roll cut
- Queue APIs for warp, rebeam, loom stages
- Scan API for QR code lookup
"""

# Use the command above if your Flask app runs on port 5000 (default)
from flask import Flask, request, jsonify
from flask_cors import CORS
import psycopg2, hashlib, math
from datetime import datetime, date
print("1. Imports starting...")
import psycopg2
import flask
print("2. Imports complete...")

# Look for any code here that isn't inside a function
# Example: data = cur.fetchall()  <-- THIS COULD KILL IT


def _exec(cur, sql, *args):
    if not args:
        cur.execute(sql)
    elif len(args) == 1 and isinstance(args[0], (list, tuple)):
        cur.execute(sql, args[0])
    else:
        cur.execute(sql, args)

app = Flask(__name__)
CORS(app)

def get_connection():
    return psycopg2.connect(
        host="127.0.0.1",
        database="WeavingERP1",
        user="weaving_app",
        password="Weaving@2026"   # same password you use in psql
    )

def rows(cur):
    cols=[c[0] for c in cur.description]
    return [dict(zip(cols,r)) for r in cur.fetchall()]

def row1(cur):
    cols=[c[0] for c in cur.description]; r=cur.fetchone()
    return dict(zip(cols,r)) if r else None

def serialize(v):
    if isinstance(v,(date,datetime)): return str(v)
    return v

def clean(d): return {k:serialize(v) for k,v in d.items()}
def cleans(lst): return [clean(r) for r in lst]

def next_no(cur,pfx,tbl,col):
    yr=datetime.now().year
    _exec(cur, f"SELECT COALESCE(MAX(CAST(RIGHT({col},4) AS INT)),0)+1 FROM {tbl} WHERE {col} LIKE '{pfx}-{yr}-%%'")
    return f"{pfx}-{yr}-{cur.fetchone()[0]:04d}"

def get_mill_settings(cur):
    s={"warping_capacity":1650,"rebeaming_max":10,"total_looms":48}
    try:
        _exec(cur, "SELECT warping_capacity,rebeaming_max FROM mst_warping_params WHERE spec_id IS NULL ORDER BY param_id DESC")
        r=cur.fetchone()
        if r:
            if r[0]: s["warping_capacity"]=r[0]
            if r[1]: s["rebeaming_max"]=r[1]
    except: pass
    try:
        _exec(cur, "SELECT COUNT(*) FROM mst_looms WHERE status='Active'")
        r=cur.fetchone(); s["total_looms"]=r[0] if r else 48
    except: pass
    return s

def record_yarn_consumption(cur, conn, po_id, po_no, subfo_id, subfo_no,
                             yarn_id, lot_no, consume_type,
                             planned_kg, actual_kg,
                             rebeam_lot_id=None, plan_id=None, loom_id=None):
    """Auto record yarn consumption at any stage"""
    try:
        # First ensure all required columns exist
        missing_cols = [
            ("subfo_id",      "INT"),
            ("subfo_no",      "VARCHAR(30)"),
            ("rebeam_lot_id", "INT"),
            ("plan_id",       "INT"),
            ("loom_id",       "INT"),
            ("variance_kg",   "FLOAT"),
            ("variance_pct",  "FLOAT"),
        ]
        for col, dtype in missing_cols:
            try:
                _exec(cur, f"""
                    DO $x$ BEGIN
                    IF NOT EXISTS(SELECT 1 FROM information_schema.columns
                        WHERE table_name='trn_yarn_consumption' AND column_name='{col}')
                    THEN EXECUTE 'ALTER TABLE trn_yarn_consumption ADD COLUMN IF NOT EXISTS {col} {dtype}';
                    END IF; END $x$;
                """)
                conn.commit()
            except: pass

        # Calculate variance
        var_kg  = round(float(actual_kg or 0) - float(planned_kg or 0), 3) if planned_kg and actual_kg else None
        var_pct = round(var_kg / float(planned_kg) * 100, 2) if var_kg is not None and planned_kg else None

        _exec(cur, """
            INSERT INTO trn_yarn_consumption
            (po_id, po_no, subfo_id, subfo_no, yarn_id, lot_no,
             consume_type, planned_kg, actual_kg,
             variance_kg, variance_pct,
             rebeam_lot_id, plan_id, loom_id, txn_date)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,CURRENT_DATE)
        """, po_id, po_no, subfo_id, subfo_no, yarn_id, lot_no,
             consume_type, planned_kg, actual_kg,
             var_kg, var_pct,
             rebeam_lot_id, plan_id, loom_id)
        conn.commit()
        print(f"✓ Consumption: {consume_type} | {lot_no} | planned={planned_kg} | actual={actual_kg} | var={var_kg}")
    except Exception as e:
        print(f"✗ Consumption FAILED: {e} | type={consume_type} lot={lot_no}")

def auto_close_plan_if_complete(cur, conn, plan_id):
    """Auto-complete weaving plan + release loom if roll cut or loom log hits planned metres"""
    try:
        _exec(cur, """
            SELECT wp.plan_id, wp.planned_metres, wp.status,
                wp.fabric_beam_lot, wp.loom_id,
                COALESCE((SELECT SUM(r.roll_metres) FROM trn_roll_cut r
                    WHERE r.plan_id=wp.plan_id), 0) AS total_rolled,
                COALESCE(wp.produced_m, 0) AS produced_m
            FROM trn_weaving_plans wp
            WHERE wp.plan_id=%s AND wp.status='Running'
        """, plan_id)
        plan = row1(cur)
        if not plan:
            return False
        planned = float(plan.get('planned_metres') or 0)
        total_rolled = float(plan.get('total_rolled') or 0)
        produced = float(plan.get('produced_m') or 0)
        achieved = max(total_rolled, produced)
        if planned > 0 and achieved >= planned:
            _exec(cur, """
                UPDATE trn_weaving_plans
                SET status='Completed', end_datetime=NOW()
                WHERE plan_id=%s
            """, plan_id)
            if plan.get('fabric_beam_lot'):
                _exec(cur, """
                    UPDATE trn_fabric_beams
                    SET status='Completed'
                    WHERE fabric_beam_lot=%s
                """, plan.get('fabric_beam_lot'))
                # Release W-series beam back to Available
                _exec(cur, """
                    UPDATE mst_beams SET status='Available'
                    WHERE beam_code=(
                        SELECT beam_code FROM trn_fabric_beams
                        WHERE fabric_beam_lot=%s
                    )
                """, plan.get('fabric_beam_lot'))
            if plan.get('loom_id'):
                _exec(cur, """
                    UPDATE mst_looms SET status='Active'
                    WHERE loom_id=%s
                """, plan.get('loom_id'))
            conn.commit()
            return True
        return False
    except Exception as e:
        print(f"auto_close_plan error: {e}")
        return False
    
def verify_database():
    print("-"*60)
    print("Connecting — Waterjet Weaving ERP v4.0...")
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT current_database()"); print(f"✓ Connected: {cur.fetchone()[0]}")

        # ── Column patches ──────────────────────────────────────
        patches=[
            ("trn_warp_lots","beam_code","VARCHAR(30)"),
            ("trn_warp_lots","tare_weight_kg","FLOAT"),
            ("trn_warp_lots","gross_weight_kg","FLOAT"),
            ("trn_warp_lots","net_weight_kg","FLOAT"),
            ("trn_warp_lots","warping_loss_kg","FLOAT"),
            ("trn_warp_lots","loss_pct","FLOAT"),
            ("trn_warp_lots","planned_kg","FLOAT"),
            ("trn_warp_lots","planned_ends","INT"),
            ("trn_warp_lots","planned_ends_this_beam","INT"),   # ← NEW ends per this beam
            ("trn_warp_lots","subfo_id","INT"),
            ("trn_warp_lots","subfo_no","VARCHAR(30)"),
            ("trn_warp_lots","warp_lot_no","VARCHAR(50)"),
            ("trn_warp_lots","completed_at","TIMESTAMP"),
            ("trn_rebeam_lots","subfo_id","INT"),
            ("trn_rebeam_lots","subfo_no","VARCHAR(30)"),
            ("trn_rebeam_lots","loom_id","INT"),
            ("trn_rebeam_lots","loom_no","VARCHAR(20)"),
            ("trn_rebeam_lots","total_input_kg","FLOAT"),
            ("trn_rebeam_lots","fabric_beam_code","VARCHAR(30)"),
            ("trn_rebeam_lots","fabric_beam_tare","FLOAT"),
            ("trn_rebeam_lots","gross_weight_kg","FLOAT"),
            ("trn_rebeam_lots","net_weight_kg","FLOAT"),
            ("trn_rebeam_lots","rebeam_loss_kg","FLOAT"),
            ("trn_rebeam_lots","loss_pct","FLOAT"),
            ("trn_rebeam_lots","actual_length_m","FLOAT"),
            ("trn_rebeam_lots","rebeam_date","DATE"),
            ("trn_rebeam_lots","operator","VARCHAR(100)"),
            ("trn_rebeam_lots","completed_at","TIMESTAMP"),
            ("trn_production_orders","planned_warp_kg","FLOAT"),
            ("trn_production_orders","planned_weft_kg","FLOAT"),
            ("trn_production_orders","rebeaming_sets","INT"),
            ("trn_production_orders","fabric_width_inch","FLOAT"),
            ("trn_production_orders","epi","FLOAT"),
            ("trn_production_orders","selling_rate","DECIMAL(18,2)"),
            ("trn_production_orders","picks_per_inch","FLOAT"),
            ("trn_production_orders","batch_count","INT"),
            ("trn_production_orders","max_batch_length_m","FLOAT"),
            ("trn_fabric_beams","beam_code","VARCHAR(30)"),
            ("trn_fabric_beams","tare_weight_kg","FLOAT"),
            ("trn_fabric_beams","gross_weight_kg","FLOAT"),
            ("trn_fabric_beams","net_weight_kg","FLOAT"),
            ("trn_fabric_beams","weft_lot_no","VARCHAR(50)"),
            ("trn_fabric_beams","loom_id","INT"),
            ("trn_fabric_beams","loom_no","VARCHAR(20)"),
            ("trn_fabric_beams","subfo_id","INT"),
            ("mst_fabric_specs","fabric_width_inch","FLOAT"),
            ("mst_fabric_specs","picks_per_inch","FLOAT"),
            ("mst_fabric_specs","standard_gsm","FLOAT"),
            ("mst_fabric_specs","water_litres_per_m","FLOAT"),
            ("mst_fabric_specs","rebeam_width_inch","FLOAT"),
            ("mst_fabric_specs","warping_capacity","INT"),
            ("mst_fabric_specs","rebeaming_max","INT"),
            ("mst_fabric_specs","warp_yarn_id","INT"),
            ("mst_fabric_specs","weft_yarn_id","INT"),
            ("mst_fabric_specs","max_beam_length_m","FLOAT"),
            ("mst_fabric_specs","standard_rpm","INT"),
            ("mst_fabric_specs","production_per_24hr_m","FLOAT"),
            ("mst_fabric_specs","warp_weight_gm_per_m","FLOAT"),
            ("mst_fabric_specs","weft_weight_gm_per_m","FLOAT"),
            ("mst_fabric_specs","weft_required_kg","FLOAT"),
            ("mst_fabric_specs","no_of_ends","INT"),
            ("mst_fabric_specs","spec_warp_kg","FLOAT"),
            ("mst_fabric_specs","spec_weft_kg","FLOAT"),
            ("mst_fabric_specs","spec_metres","FLOAT"),
            ("mst_rebeam_params","standard_width_inch","FLOAT"),
            ("mst_rebeam_params","loom_width_inch","FLOAT"),
            ("trn_loom_daily_log","loom_id","INT"),
            ("trn_loom_daily_log","weft_cones_used","INT"),
            ("trn_loom_daily_log","weft_kg_used","FLOAT"),
            ("trn_loom_daily_log","meter_start","FLOAT"),
            ("trn_loom_daily_log","meter_end","FLOAT"),
            ("trn_loom_daily_log","water_litres_used","FLOAT"),
            ("trn_yarn_stock","remarks","VARCHAR(200)"),
            ("trn_yarn_stock","consumed_kg","FLOAT"),
            ("trn_yarn_stock","last_updated","TIMESTAMP"),
            # Odoo upload table created separately below
            # ── NEW columns ──
            ("trn_roll_cut","weft_lot_no","VARCHAR(50)"),
            ("trn_roll_cut","weft_kg_used","FLOAT"),
            ("trn_roll_cut","fabric_lot_id","INT"),
            ("trn_roll_cut","subfo_id","INT"),
            ("trn_fabric_lots","status","VARCHAR(30)"),
            ("trn_qc_inspections","defect_metres","FLOAT"),
            ("trn_qc_inspections","actual_gsm","FLOAT"),
            ("trn_qc_inspections","inspector","VARCHAR(100)"),
            ("trn_yarn_consumption","subfo_id","INT"),
            ("trn_yarn_consumption","subfo_no","VARCHAR(30)"),
            ("trn_yarn_consumption","consume_type","VARCHAR(20)"),
            ("trn_yarn_consumption","rebeam_lot_id","INT"),
            ("trn_yarn_consumption","plan_id","INT"),
            ("trn_yarn_consumption","lot_no","VARCHAR(50)"),
            ("trn_yarn_consumption","po_id","INT"),
            ("trn_yarn_consumption","planned_kg","FLOAT"),
            ("trn_yarn_consumption","actual_kg","FLOAT"),
            ("trn_yarn_consumption","bom_kg","FLOAT"),
            ("trn_yarn_consumption","variance_kg","FLOAT"),
            ("trn_yarn_consumption","variance_pct","FLOAT"),
            ("trn_odoo_stock_upload","product_name","VARCHAR(200)"),
            ("mst_beams","qr_code","VARCHAR(100)"),
            ("mst_yarn","odoo_product_id","INT"),
            ("mst_yarn","odoo_synced_at","TIMESTAMP"),
            ("trn_weaving_plans","end_datetime","TIMESTAMP"),
            ("trn_weaving_plans","subfo_no","VARCHAR(30)"),
            # ── Round 1 — Batch machine settings ──
            ("trn_warp_lots","beam_brake","FLOAT"),
            ("trn_warp_lots","meas_brake","FLOAT"),
            ("trn_warp_lots","press_brake","FLOAT"),
            ("trn_warp_lots","roll_brake","FLOAT"),
            ("trn_warp_lots","nip_roll_press","FLOAT"),
            ("trn_warp_lots","ring","VARCHAR(30)"),
            ("trn_warp_lots","position","VARCHAR(30)"),
            ("trn_warp_lots","creel_tension","FLOAT"),
            ("trn_warp_lots","take_up_tension","FLOAT"),
            ("trn_warp_lots","rpm","INT"),
            # ── Round 2 — Per beam production data ──
            ("trn_warp_lots","oil_pct_pickup","FLOAT"),
            ("trn_warp_batch_params","oil_pct_pickup","FLOAT"),
            ("trn_warp_lots","beam_hardness","FLOAT"),
            ("trn_warp_lots","breakages","INT"),
            ("trn_warp_lots","start_time","TIMESTAMP"),
            ("trn_warp_lots","end_time","TIMESTAMP"),
            # ── Rebeam session params ──
            ("trn_rebeam_lots","dia_taper","VARCHAR(30)"),
            ("trn_rebeam_lots","rpm","INT"),
            ("trn_rebeam_lots","bs_tension","FLOAT"),
            ("trn_rebeam_lots","take_up_tension","FLOAT"),
            ("trn_rebeam_lots","traverse","VARCHAR(30)"),
            ("trn_rebeam_lots","diameter","FLOAT"),
            ("trn_rebeam_lots","hardness","FLOAT"),
            ("trn_rebeam_lots","breakage","INT"),
            ("trn_rebeam_lots","start_time","TIMESTAMP"),
            ("trn_rebeam_lots","end_time","TIMESTAMP"),
            ("trn_rebeam_lots","beamed_metres","FLOAT"),
            ("trn_rebeam_lots","balance_metres","FLOAT"),
            ("trn_rebeam_lots","session_no","INT"),
            ("trn_sub_fos","beamed_metres","FLOAT"),
            ("trn_sub_fos","balance_metres","FLOAT"),
            ("trn_rebeam_lots","scanned_beams","VARCHAR(500)"),
        ]
        
        for tbl,col,dtype in patches:
            try:
                _exec(cur, f"""
                    DO $x$ BEGIN
                    IF EXISTS(SELECT 1 FROM information_schema.tables WHERE table_name='{tbl}')
                    AND NOT EXISTS(SELECT 1 FROM information_schema.columns
                        WHERE table_name='{tbl}' AND column_name='{col}')
                    THEN EXECUTE 'ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS {col} {dtype}';
                    END IF; END $x$;
                """)
                conn.commit()
            except: pass

        # ── trn_odoo_stock_upload ────────────────────────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_odoo_stock_upload(
                upload_id      SERIAL PRIMARY KEY,
                lot_no         VARCHAR(50) NOT NULL,
                yarn_id        INT NULL,
                location_type  VARCHAR(30) NOT NULL,
                qty_kg         FLOAT DEFAULT 0,
                uploaded_at    TIMESTAMP DEFAULT NOW(),
                uploaded_by    VARCHAR(100) NULL,
                source_file    VARCHAR(200) NULL
              )
        """); conn.commit()

        # ── mst_beams ───────────────────────────────────────────
        
        
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS mst_beams(
                beam_id SERIAL PRIMARY KEY,
                beam_code VARCHAR(30) NOT NULL UNIQUE,
                beam_type VARCHAR(20) NOT NULL DEFAULT 'Warp',
                tare_weight_kg FLOAT NOT NULL,
                capacity_ends INT NULL DEFAULT 1650,
                qr_code VARCHAR(100) NULL,
                status VARCHAR(30) DEFAULT 'Available',
                created_at TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        # ── trn_rebeam_beam_map ──────────────────────────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_rebeam_beam_map(
                map_id SERIAL PRIMARY KEY,
                rebeam_lot_id INT NOT NULL,
                warp_lot_id INT NOT NULL,
                beam_code VARCHAR(30) NULL,
                net_weight_kg FLOAT NULL,
                selected BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        # ── trn_loom_allocation ──────────────────────────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_loom_allocation(
                alloc_id SERIAL PRIMARY KEY,
                po_id INT NULL, subfo_id INT NULL, subfo_no VARCHAR(30) NULL,
                loom_id INT NULL, loom_no VARCHAR(20) NULL,
                planned_metres FLOAT NULL, status VARCHAR(30) DEFAULT 'Allocated',
                created_at TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        # ── trn_fabric_lots (NEW — customer facing) ──────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_fabric_lots(
                fabric_lot_id   SERIAL PRIMARY KEY,
                fabric_lot_no   VARCHAR(30) NOT NULL,
                po_id           INT NOT NULL,
                po_no           VARCHAR(30) NOT NULL,
                warp_lot_no     VARCHAR(50) NULL,
                weft_lot_no     VARCHAR(50) NULL,
                total_metres    FLOAT DEFAULT 0,
                total_rolls     INT DEFAULT 0,
                status          VARCHAR(30) DEFAULT 'In Store',
                created_at      TIMESTAMP DEFAULT NOW(),
                updated_at      TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        # ── trn_warp_batch_params (Round 1 — per batch machine settings) ──
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_warp_batch_params(
                param_id        SERIAL PRIMARY KEY,
                subfo_id        INT NOT NULL,
                subfo_no        VARCHAR(30) NULL,
                po_id           INT NULL,
                beam_brake      FLOAT NULL,
                meas_brake      FLOAT NULL,
                press_brake     FLOAT NULL,
                roll_brake      FLOAT NULL,
                nip_roll_press  FLOAT NULL,
                ring            VARCHAR(30) NULL,
                position        VARCHAR(30) NULL,
                creel_tension   FLOAT NULL,
                take_up_tension FLOAT NULL,
                rpm             INT NULL,
                oil_pct_pickup  FLOAT NULL,
                created_at      TIMESTAMP DEFAULT NOW(),
                updated_at      TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        # ── trn_packages ─────────────────────────────────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_packages(
                package_id      SERIAL PRIMARY KEY,
                pkg_no          VARCHAR(30)  NOT NULL,
                weft_lot_no     VARCHAR(50)  NULL,
                dyeing_lot_no   VARCHAR(50)  NULL,
                customer_name   VARCHAR(100) NULL,
                customer_id     INT           NULL,
                po_no           VARCHAR(30)  NULL,
                po_id           INT           NULL,
                package_date    DATE          NULL,
                total_metres    FLOAT         DEFAULT 0,
                total_weight_kg FLOAT         DEFAULT 0,
                roll_count      INT           DEFAULT 0,
                remarks         VARCHAR(200) NULL,
                status          VARCHAR(30)  DEFAULT 'Ready',
                dispatch_id     INT           NULL,
                dc_no           VARCHAR(30)  NULL,
                created_by      VARCHAR(100) NULL,
                created_at      TIMESTAMP      DEFAULT NOW()
              )
        """); conn.commit()

        # Patch existing trn_packages if already created
        for col, dtype in [
            ('dyeing_lot_no','VARCHAR(50)'),
            ('customer_id','INT'),
            ('po_id','INT'),
            ('dispatch_id','INT'),
            ('dc_no','VARCHAR(30)'),
        ]:
            try:
                _exec(cur, f"""
                    DO $x$ BEGIN
                    IF EXISTS(SELECT 1 FROM information_schema.tables WHERE table_name='trn_packages')
                    AND NOT EXISTS(SELECT 1 FROM information_schema.columns
                        WHERE table_name='trn_packages' AND column_name='{col}')
                    THEN EXECUTE 'ALTER TABLE trn_packages ADD COLUMN IF NOT EXISTS {col} {dtype}';
                    END IF; END $x$;
                """)
                conn.commit()
            except: pass

        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_package_rolls(
                pr_id       SERIAL PRIMARY KEY,
                package_id  INT  NOT NULL,
                cut_id      INT  NULL,
                roll_no     VARCHAR(30) NULL,
                roll_metres FLOAT NULL,
                wet_weight_kg FLOAT NULL
              )
        """); conn.commit()

        # ── trn_beam_scan_log (NEW) ──────────────────────────────
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_beam_scan_log(
                scan_id     SERIAL PRIMARY KEY,
                beam_code   VARCHAR(30) NULL,
                qr_code     VARCHAR(100) NULL,
                stage       VARCHAR(30) NULL,
                lot_id      INT NULL,
                subfo_id    INT NULL,
                po_id       INT NULL,
                scanned_by  VARCHAR(100) NULL,
                scanned_at  TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        print("  ✓ Schema v4.0 verified")
        conn.close(); return True
    except Exception as e:
        print(f"✗ FAILED: {e}"); return False

# ─────────────────────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────────────────────
@app.route('/health')
def health(): return jsonify({"status":"ok","version":"4.0"})

# ─────────────────────────────────────────────────────────────
# SETTINGS
# ─────────────────────────────────────────────────────────────
@app.route('/settings/mill')
def settings_mill():
    try:
        conn=get_connection(); cur=conn.cursor()
        ms=get_mill_settings(cur); conn.close(); return jsonify(ms)
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# SCAN — QR code lookup for any beam type
# ─────────────────────────────────────────────────────────────
@app.route('/scan/beam')
def scan_beam():
    """
    Scan any beam QR code — returns full context
    %scode=WB-101  or  %sqr=<qr_string>
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        code=request.args.get('code') or request.args.get('qr','')
        if not code: return jsonify({"error":"Code required"}),400

        result={"found":False,"beam_type":None,"data":{}}

        # 1. Check mst_beams (physical beam master)
        _exec(cur, "SELECT * FROM mst_beams WHERE beam_code=%s OR qr_code=%s",code,code)
        beam=row1(cur)
        if beam:
            result["found"]=True
            result["beam_type"]=beam.get("beam_type","Warp")
            result["beam_master"]=clean(beam)

        # 2. Check warp lots
        _exec(cur, """SELECT w.*,p.po_no AS order_no,p.delivery_date,
            f.spec_name,f.fabric_width_inch,f.epi,f.picks_per_inch,
            s.subfo_no AS subfo_label
            FROM trn_warp_lots w
            LEFT JOIN trn_production_orders p ON p.po_id=w.po_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=w.spec_id
            LEFT JOIN trn_sub_fos s ON s.subfo_id=w.subfo_id
            WHERE w.beam_code=%s""",code)
        wl=row1(cur)
        if wl:
            result["found"]=True
            result["beam_type"]="Warp"
            result["stage"]="warp"
            result["warp_lot"]=clean(wl)

        # 3. Check fabric beams (after rebeam)
        _exec(cur, """SELECT fb.*,p.po_no AS order_no,p.delivery_date,
            f.spec_name,s.subfo_no AS subfo_label
            FROM trn_fabric_beams fb
            LEFT JOIN trn_production_orders p ON p.po_id=fb.po_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=fb.spec_id
            LEFT JOIN trn_sub_fos s ON s.subfo_id=fb.subfo_id
            WHERE fb.beam_code=%s""",code)
        fb=row1(cur)
        if fb:
            result["found"]=True
            result["beam_type"]="Fabric"
            result["stage"]="weaving"
            result["fabric_beam"]=clean(fb)

        # Also check fabric beam by lot_no directly (for QR sticker scan)
        if not fb:
            _exec(cur, """SELECT fb.*,p.po_no AS order_no,p.delivery_date,
                f.spec_name,s.subfo_no AS subfo_label
                FROM trn_fabric_beams fb
                LEFT JOIN trn_production_orders p ON p.po_id=fb.po_id
                LEFT JOIN mst_fabric_specs f ON f.spec_id=fb.spec_id
                LEFT JOIN trn_sub_fos s ON s.subfo_id=fb.subfo_id
                WHERE fb.fabric_beam_lot=%s""",code)
            fb=row1(cur)
            if fb:
                result["found"]=True
                result["beam_type"]="Fabric"
                result["stage"]="weaving"
                result["fabric_beam"]=clean(fb)

        if not result["found"]:
            return jsonify({"found":False,"message":f"No beam found for code: {code}"}),404

        # Log the scan
        try:
            stage=result.get("stage","unknown")
            lot_id=wl.get("lot_id") if wl else (fb.get("fabric_beam_id") if fb else None)
            subfo_id=wl.get("subfo_id") if wl else (fb.get("subfo_id") if fb else None)
            po_id=wl.get("po_id") if wl else (fb.get("po_id") if fb else None)
            _exec(cur, "INSERT INTO trn_beam_scan_log(beam_code,stage,lot_id,subfo_id,po_id) VALUES(%s,%s,%s,%s,%s)",
                code,stage,lot_id,subfo_id,po_id)
            conn.commit()
        except: pass

        conn.close()
        return jsonify(result)
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# QUEUE APIs — operator work queues
# ─────────────────────────────────────────────────────────────
@app.route('/queue/warp')
def queue_warp():
    """Pending warp lots sorted by delivery date priority"""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """
            SELECT w.*,p.po_no,p.delivery_date,p.priority,
                c.customer_name,f.spec_name,
                s.subfo_no AS subfo_label,
                (p.delivery_date::date - CURRENT_DATE) AS days_left
            FROM trn_warp_lots w
            LEFT JOIN trn_production_orders p ON p.po_id=w.po_id
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=w.spec_id
            LEFT JOIN trn_sub_fos s ON s.subfo_id=w.subfo_id
            WHERE w.status='Pending'
            ORDER BY
                CASE p.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 ELSE 3 END,
                p.delivery_date ASC,
                w.created_at ASC
        """)
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/queue/rebeam')
def queue_rebeam():
    """
    v4.2: Shows Sub FOs that need rebeaming including partial (balance > 0)
    Remaining metres = planned_metres - beamed_metres
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        # Case 1: Sub FOs exist — show if balance_metres > 0 or never started
        _exec(cur, """
            SELECT s.*,p.po_no,p.delivery_date,p.priority,
                c.customer_name,f.spec_name,
                (p.delivery_date::date - CURRENT_DATE) AS days_left,
                (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id) AS total_beams,
                (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id AND w.status='Completed') AS done_beams,
                (SELECT COALESCE(SUM(w.net_weight_kg),0) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id AND w.status='Completed') AS total_input_kg,
                COALESCE(s.beamed_metres,0) AS beamed_metres,
                COALESCE(s.balance_metres, s.planned_metres) AS balance_metres,
                (SELECT COUNT(*) FROM trn_rebeam_lots r WHERE r.subfo_id=s.subfo_id) AS session_count
            FROM trn_sub_fos s
            LEFT JOIN trn_production_orders p ON p.po_id=s.po_id
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id
            WHERE s.status='Yarn Reserved'
            AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id AND w.status NOT IN ('Completed','Consumed')) = 0
            AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id AND w.status='Completed') > 0
            AND COALESCE(s.balance_metres, s.planned_metres) > 0
            ORDER BY
                CASE p.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 ELSE 3 END,
                p.delivery_date ASC
        """)
        with_subfos = cleans(rows(cur))

        # Case 2: POs with NO sub FOs
        _exec(cur, """
            SELECT
                NULL AS subfo_id, NULL AS subfo_no,
                p.po_id, p.po_no, p.order_qty AS planned_metres,
                'Yarn Reserved' AS status, p.spec_id,
                p.delivery_date, p.priority, p.customer_id,
                c.customer_name, f.spec_name,
                (p.delivery_date::date - CURRENT_DATE) AS days_left,
                (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.po_id=p.po_id AND w.subfo_id IS NULL) AS total_beams,
                (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.po_id=p.po_id AND w.subfo_id IS NULL AND w.status='Completed') AS done_beams,
                (SELECT COALESCE(SUM(w.net_weight_kg),0) FROM trn_warp_lots w WHERE w.po_id=p.po_id AND w.subfo_id IS NULL AND w.status='Completed') AS total_input_kg,
                0 AS beamed_metres,
                p.order_qty AS balance_metres,
                0 AS session_count
            FROM trn_production_orders p
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id
            WHERE p.status IN ('Confirmed','Running','Active')
            AND NOT EXISTS (SELECT 1 FROM trn_sub_fos s WHERE s.po_id=p.po_id)
            AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.po_id=p.po_id AND w.subfo_id IS NULL AND w.status NOT IN ('Completed','Consumed')) = 0
            AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.po_id=p.po_id AND w.subfo_id IS NULL AND w.status='Completed') > 0
            AND NOT EXISTS (SELECT 1 FROM trn_rebeam_lots r WHERE r.po_id=p.po_id)
            ORDER BY
                CASE p.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 ELSE 3 END,
                p.delivery_date ASC
        """)
        without_subfos = cleans(rows(cur))

        conn.close()
        return jsonify({"rows": with_subfos + without_subfos})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/queue/loom')
def queue_loom():
    """Fabric beams ready for loom assignment"""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """
            SELECT fb.*,p.po_no,p.delivery_date,p.priority,
                c.customer_name,f.spec_name,
                s.subfo_no AS subfo_label,
                (p.delivery_date::date - CURRENT_DATE) AS days_left
            FROM trn_fabric_beams fb
            LEFT JOIN trn_production_orders p ON p.po_id=fb.po_id
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=fb.spec_id
            LEFT JOIN trn_sub_fos s ON s.subfo_id=fb.subfo_id
            WHERE fb.status='Ready for Loom'
            ORDER BY
                CASE p.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 ELSE 3 END,
                p.delivery_date ASC
        """)
        fb_rows=cleans(rows(cur))
        # Also get free looms
        _exec(cur, """
            SELECT l.loom_id,l.loom_no,l.loom_type
            FROM mst_looms l
            WHERE l.status='Active'
            AND NOT EXISTS(
                SELECT 1 FROM trn_weaving_plans wp
                WHERE wp.loom_id=l.loom_id AND wp.status='Running'
            )
            ORDER BY l.loom_no
        """)
        free_looms=cleans(rows(cur))
        return jsonify({"fabric_beams":fb_rows,"free_looms":free_looms})
    except Exception as e: return jsonify({"fabric_beams":[],"free_looms":[],"error":str(e)})

# ─────────────────────────────────────────────────────────────
# AUTH
# ─────────────────────────────────────────────────────────────
@app.route('/auth/login',methods=['POST'])
def auth_login():
    b=request.json or {}
    if not b.get('username') or not b.get('password'): return jsonify({"error":"Credentials required"}),400
    try:
        conn=get_connection(); cur=conn.cursor()
        pwd=hashlib.sha256(b['password'].encode()).hexdigest()
        _exec(cur, "SELECT u.*,r.role_name FROM mst_users u LEFT JOIN mst_roles r ON r.role_id=u.role_id WHERE u.username=%s AND u.password_hash=%s",b['username'],pwd)
        u=row1(cur)
        if not u: return jsonify({"error":"Invalid credentials"}),401
        if not u['is_active']: return jsonify({"error":"Account disabled"}),403
        _exec(cur, "SELECT page_key,can_view,can_create,can_edit,can_delete FROM mst_page_access WHERE user_id=%s",u['user_id'])
        acc={r['page_key']:{k:bool(r[k]) for k in ['can_view','can_create','can_edit','can_delete']} for r in rows(cur)}
        u['access']=acc; u['has_access_records']=len(acc)>0
        _exec(cur, "UPDATE mst_users SET last_login=NOW() WHERE user_id=%s",u['user_id'])
        conn.commit(); conn.close(); return jsonify({"user":clean(u)})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/auth/me', methods=['GET'])
def auth_me():
    """Return fresh user permissions for currently logged in user"""
    user_id = request.headers.get('X-User-Id')
    if not user_id: return jsonify({"error":"Not authenticated"}),401
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT u.*,r.role_name FROM mst_users u LEFT JOIN mst_roles r ON r.role_id=u.role_id WHERE u.user_id=%s AND u.is_active=TRUE",int(user_id))
        u=row1(cur)
        if not u: return jsonify({"error":"User not found"}),404
        _exec(cur, "SELECT page_key,can_view,can_create,can_edit,can_delete FROM mst_page_access WHERE user_id=%s",u['user_id'])
        acc={r['page_key']:{k:bool(r[k]) for k in ['can_view','can_create','can_edit','can_delete']} for r in rows(cur)}
        u['access']=acc; u['has_access_records']=len(acc)>0
        conn.close(); return jsonify({"user":clean(u)})
    except Exception as e: return jsonify({"error":str(e)}),500    

# ─────────────────────────────────────────────────────────────
# MASTERS
# ─────────────────────────────────────────────────────────────
@app.route('/master/yarn',methods=['GET','POST'])
def master_yarn():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT * FROM mst_yarn ORDER BY COALESCE(yarn_name,yarn_count)")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_yarn(yarn_name,yarn_count,denier,yarn_type,count_system,standard_price,gst_rate) VALUES(%s,%s,%s,%s,%s,%s,%s)",
            b.get('yarn_name') or b.get('yarn_count'),b.get('yarn_count'),b.get('denier') or None,
            b.get('yarn_type','Polyester'),b.get('count_system','Denier'),
            float(b.get('standard_price') or 0) or None, float(b.get('gst_rate') or 5))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/yarn/sync_odoo', methods=['POST'])
def master_yarn_sync_odoo():
    """Sync yarn master from Odoo Products (categ_id=125)"""
    try:
        import urllib.request, json as _json

        ODOO_URL      = 'https://technosport.odoo.com/jsonrpc'
        ODOO_DB       = 'ganeshvana-technolive-main-11778391'
        ODOO_USER     = 'erp2@technoactive.in'
        ODOO_API_KEY  = 'c14a2191b49664ce4d89ddf7cafd3ce1e12cb077'
        YARN_CATEG_ID = 125

        def odoo_call(service, method, *args):
            payload = _json.dumps({
                "jsonrpc": "2.0", "method": "call", "id": 1,
                "params": {
                    "service": service, "method": method,
                    "args": list(args)
                }
            }).encode()
            req = urllib.request.Request(
                ODOO_URL,
                data=payload,
                headers={"Content-Type": "application/json"}
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                result = _json.loads(resp.read())
            if result.get('error'):
                raise Exception(result['error'].get('data',{}).get('message', str(result['error'])))
            return result.get('result')

        # ── Step 1: Authenticate ──
        uid = odoo_call('common', 'authenticate',
                        ODOO_DB, ODOO_USER, ODOO_API_KEY, {})
        if not uid:
            return jsonify({"error": "Odoo authentication failed"}), 401

        # ── Step 2: Fetch products ──
        products = odoo_call('object', 'execute_kw',
            ODOO_DB, uid, ODOO_API_KEY,
            'product.template', 'search_read',
            [[['categ_id', 'in', [YARN_CATEG_ID]], ['active', '=', True]]],
            {
                'fields': ['id', 'name', 'standard_price',
                           'product_tag_ids', 'uom_id'],
                'limit': 500
            }
        )

        if not products:
            return jsonify({"ok": True, "added": 0, "skipped": 0,
                            "message": "No yarn products found in Odoo"})

        # ── Step 3: Auto-detect yarn type ──
        def detect_yarn_type(name):
            n = (name or '').upper()
            if any(k in n for k in ['LYCRA','SPANDEX','ELASTANE']):
                return 'Nylon'
            if any(k in n for k in ['NYLON','PA6','PA66']):
                return 'Nylon'
            if any(k in n for k in ['COTTON','COTT']):
                return 'Cotton'
            if any(k in n for k in ['VISCOSE','RAYON','MODAL']):
                return 'Viscose'
            if any(k in n for k in ['LINEN','FLAX']):
                return 'Other'
            return 'Polyester'   # default for DTY/FDY/POY/SIM/SD etc.

        # ── Step 4: Insert into ERP ──
        conn = get_connection(); cur = conn.cursor()

        added = 0; skipped = 0; errors = []

        for p in products:
            name      = (p.get('name') or '').strip()
            odoo_id   = p.get('id')
            price     = float(p.get('standard_price') or 0) or None
            yarn_type = detect_yarn_type(name)

            if not name:
                skipped += 1
                continue

            # Check if already exists by name OR odoo_product_id
            _exec(cur, """
                SELECT yarn_id FROM mst_yarn
                WHERE yarn_name=%s OR odoo_product_id=%s
            """, name, odoo_id)
            existing = cur.fetchone()

            if existing:
                skipped += 1
                continue

            try:
                _exec(cur, """
                    INSERT INTO mst_yarn
                    (yarn_name, yarn_count, denier, yarn_type,
                     count_system, standard_price, gst_rate,
                     odoo_product_id, odoo_synced_at)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                """,
                    name, name, None, yarn_type,
                    'Denier', price, 5.0,
                    odoo_id
                )
                conn.commit()
                added += 1
            except Exception as ex:
                errors.append(f"{name}: {str(ex)}")
                conn.rollback()

        conn.close()

        return jsonify({
            "ok"      : True,
            "added"   : added,
            "skipped" : skipped,
            "total"   : len(products),
            "errors"  : errors[:5] if errors else []
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500




@app.route('/master/fabric_specs',methods=['GET','POST'])
def master_fabric_specs():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT f.*,wy.yarn_count||' '||wy.yarn_type AS warp_yarn_label,
                wty.yarn_count||' '||wty.yarn_type AS weft_yarn_label
                FROM mst_fabric_specs f
                LEFT JOIN mst_yarn wy ON wy.yarn_id=f.warp_yarn_id
                LEFT JOIN mst_yarn wty ON wty.yarn_id=f.weft_yarn_id ORDER BY spec_name""")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, """INSERT INTO mst_fabric_specs(spec_name,weave_type,fabric_width_inch,epi,picks_per_inch,
            warp_yarn_id,weft_yarn_id,wastage_pct,crimp_factor,standard_gsm,water_litres_per_m,
            warping_capacity,beam_length_m,rebeaming_max,
            max_beam_length_m,standard_rpm,production_per_24hr_m,
            warp_weight_gm_per_m,weft_weight_gm_per_m,weft_required_kg,no_of_ends,
            spec_metres,spec_warp_kg,spec_weft_kg)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            b.get('spec_name'),b.get('weave_type'),b.get('fabric_width_inch'),b.get('epi'),b.get('picks_per_inch'),
            b.get('warp_yarn_id') or None,b.get('weft_yarn_id') or None,
            b.get('wastage_pct',3),b.get('crimp_factor',2),b.get('standard_gsm') or None,
            b.get('water_litres_per_m',12),b.get('warping_capacity',1650),
            b.get('beam_length_m') or None,b.get('rebeaming_max',10),
            b.get('max_beam_length_m') or None,b.get('standard_rpm') or None,
            b.get('production_per_24hr_m') or None,
            b.get('warp_weight_gm_per_m') or None,b.get('weft_weight_gm_per_m') or None,
            b.get('weft_required_kg') or None,b.get('no_of_ends') or None,
            b.get('spec_metres') or None,b.get('spec_warp_kg') or None,b.get('spec_weft_kg') or None)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/fabric_specs/<int:id>',methods=['PUT','DELETE'])
def master_fabric_specs_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_fabric_specs WHERE spec_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, """UPDATE mst_fabric_specs SET spec_name=%s,weave_type=%s,fabric_width_inch=%s,epi=%s,
                picks_per_inch=%s,warp_yarn_id=%s,weft_yarn_id=%s,wastage_pct=%s,crimp_factor=%s,
                standard_gsm=%s,water_litres_per_m=%s,warping_capacity=%s,beam_length_m=%s,rebeaming_max=%s,
                max_beam_length_m=%s,standard_rpm=%s,production_per_24hr_m=%s,
                warp_weight_gm_per_m=%s,weft_weight_gm_per_m=%s,weft_required_kg=%s,no_of_ends=%s,
                spec_metres=%s,spec_warp_kg=%s,spec_weft_kg=%s
                WHERE spec_id=%s""",
                b.get('spec_name'),b.get('weave_type'),b.get('fabric_width_inch'),b.get('epi'),b.get('picks_per_inch'),
                b.get('warp_yarn_id') or None,b.get('weft_yarn_id') or None,
                b.get('wastage_pct',3),b.get('crimp_factor',2),b.get('standard_gsm') or None,
                b.get('water_litres_per_m',12),b.get('warping_capacity',1650),
                b.get('beam_length_m') or None,b.get('rebeaming_max',10),
                b.get('max_beam_length_m') or None,b.get('standard_rpm') or None,
                b.get('production_per_24hr_m') or None,
                b.get('warp_weight_gm_per_m') or None,b.get('weft_weight_gm_per_m') or None,
                b.get('weft_required_kg') or None,b.get('no_of_ends') or None,
                b.get('spec_metres') or None,b.get('spec_warp_kg') or None,b.get('spec_weft_kg') or None,id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/beams',methods=['GET','POST'])
def master_beams():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            bt = request.args.get('type','')
            st = request.args.get('status','')   # FIX v4.1: status filter
            q  = "SELECT * FROM mst_beams WHERE 1=1"
            params = []
            if bt: q += " AND beam_type=%s";  params.append(bt)
            if st: q += " AND status=%s";      params.append(st)
            q += " ORDER BY beam_type,beam_code"
            _exec(cur, q, params)
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_beams(beam_code,beam_type,tare_weight_kg,capacity_ends,qr_code,status) VALUES(%s,%s,%s,%s,%s,%s)",
            b.get('beam_code'),b.get('beam_type','Warp'),float(b.get('tare_weight_kg',0)),
            b.get('capacity_ends',1650),b.get('qr_code'),b.get('status','Available'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/beams/<int:id>',methods=['PUT','DELETE'])
def master_beams_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_beams WHERE beam_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_beams SET beam_code=%s,beam_type=%s,tare_weight_kg=%s,capacity_ends=%s,qr_code=%s,status=%s WHERE beam_id=%s",
                b.get('beam_code'),b.get('beam_type'),float(b.get('tare_weight_kg',0)),
                b.get('capacity_ends',1650),b.get('qr_code'),b.get('status'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/customers',methods=['GET','POST'])
def master_customers():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET': _exec(cur, "SELECT * FROM mst_customers ORDER BY customer_name"); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_customers(customer_name,phone,email,address,payment_terms) VALUES(%s,%s,%s,%s,%s)",
            b.get('customer_name'),b.get('phone'),b.get('email'),b.get('address'),b.get('payment_terms'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/customers/<int:id>',methods=['PUT','DELETE'])
def master_customers_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_customers WHERE customer_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_customers SET customer_name=%s,phone=%s,email=%s,address=%s,payment_terms=%s WHERE customer_id=%s",
                b.get('customer_name'),b.get('phone'),b.get('email'),b.get('address'),b.get('payment_terms'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/suppliers',methods=['GET','POST'])
def master_suppliers():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET': _exec(cur, "SELECT * FROM mst_suppliers ORDER BY supplier_name"); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_suppliers(supplier_name,phone,gstin,address,yarn_types,lead_time_days) VALUES(%s,%s,%s,%s,%s,%s)",
            b.get('supplier_name'),b.get('phone'),b.get('gstin'),b.get('address'),b.get('yarn_types'),b.get('lead_time_days') or None)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/suppliers/<int:id>',methods=['PUT','DELETE'])
def master_suppliers_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_suppliers WHERE supplier_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_suppliers SET supplier_name=%s,phone=%s,gstin=%s,address=%s,yarn_types=%s,lead_time_days=%s WHERE supplier_id=%s",
                b.get('supplier_name'),b.get('phone'),b.get('gstin'),b.get('address'),b.get('yarn_types'),b.get('lead_time_days') or None,id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/looms',methods=['GET','POST'])
def master_looms():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET': _exec(cur, "SELECT * FROM mst_looms ORDER BY loom_no"); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_looms(loom_no,loom_name,loom_type,status,standard_rpm) VALUES(%s,%s,%s,%s,%s)",
            b.get('loom_no'),b.get('loom_name'),b.get('loom_type','Waterjet'),b.get('status','Active'),b.get('standard_rpm',650))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/looms/<int:id>',methods=['PUT','DELETE'])
def master_looms_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_looms WHERE loom_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_looms SET loom_no=%s,loom_name=%s,loom_type=%s,status=%s,standard_rpm=%s WHERE loom_id=%s",
                b.get('loom_no'),b.get('loom_name'),b.get('loom_type'),b.get('status'),b.get('standard_rpm'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/overheads',methods=['GET','POST'])
def master_overheads():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET': _exec(cur, "SELECT * FROM mst_overheads ORDER BY overhead_name"); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_overheads(overhead_name,overhead_type,amount_per_day,amount_per_beam,remarks) VALUES(%s,%s,%s,%s,%s)",
            b.get('overhead_name'),b.get('overhead_type','Fixed'),b.get('amount_per_day'),b.get('amount_per_beam'),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/overheads/<int:id>',methods=['PUT','DELETE'])
def master_overheads_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_overheads WHERE overhead_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_overheads SET overhead_name=%s,overhead_type=%s,amount_per_day=%s,amount_per_beam=%s,remarks=%s WHERE overhead_id=%s",
                b.get('overhead_name'),b.get('overhead_type'),b.get('amount_per_day'),b.get('amount_per_beam'),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/warping_params',methods=['GET','POST'])
def master_warping_params():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT w.*,f.spec_name FROM mst_warping_params w LEFT JOIN mst_fabric_specs f ON f.spec_id=w.spec_id ORDER BY w.param_id")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_warping_params(spec_id,warping_capacity,max_ends_per_beam,beam_length_m,creel_capacity,rebeaming_max,remarks) VALUES(%s,%s,%s,%s,%s,%s,%s)",
            b.get('spec_id') or None,b.get('warping_capacity',1650),b.get('max_ends_per_beam'),b.get('beam_length_m'),b.get('creel_capacity',3300),b.get('rebeaming_max',10),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/warping_params/<int:id>',methods=['PUT','DELETE'])
def master_warping_params_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_warping_params WHERE param_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_warping_params SET spec_id=%s,warping_capacity=%s,rebeaming_max=%s,remarks=%s WHERE param_id=%s",
                b.get('spec_id') or None,b.get('warping_capacity',1650),b.get('rebeaming_max',10),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/rebeam_params',methods=['GET','POST'])
def master_rebeam_params():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT r.*,f.spec_name FROM mst_rebeam_params r LEFT JOIN mst_fabric_specs f ON f.spec_id=r.spec_id ORDER BY r.param_id")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "INSERT INTO mst_rebeam_params(spec_id,rebeaming_max,standard_width_inch,loom_width_inch,tension,remarks) VALUES(%s,%s,%s,%s,%s,%s)",
            b.get('spec_id') or None,b.get('rebeaming_max',10),b.get('standard_width_inch'),b.get('loom_width_inch'),b.get('tension'),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/rebeam_params/<int:id>',methods=['PUT','DELETE'])
def master_rebeam_params_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_rebeam_params WHERE param_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_rebeam_params SET spec_id=%s,rebeaming_max=%s,standard_width_inch=%s,loom_width_inch=%s,tension=%s,remarks=%s WHERE param_id=%s",
                b.get('spec_id') or None,b.get('rebeaming_max',10),b.get('standard_width_inch'),b.get('loom_width_inch'),b.get('tension'),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# YARN STOCK
# ─────────────────────────────────────────────────────────────
@app.route('/yarn/lots',methods=['GET','POST'])
def yarn_lots():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            yid=request.args.get('yarn_id')
            q="""SELECT s.*,
                COALESCE(y.yarn_count, s.remarks) AS yarn_count,
                COALESCE(y.yarn_type, '') AS yarn_type,
                y.yarn_name,
                sup.supplier_name
                FROM trn_yarn_stock s
                LEFT JOIN mst_yarn y ON y.yarn_id=s.yarn_id
                LEFT JOIN mst_suppliers sup ON sup.supplier_id=s.supplier_id WHERE 1=1"""
            p=[]
            if yid: q+=" AND s.yarn_id=%s"; p.append(int(yid))
            q+=" ORDER BY s.receipt_date DESC,s.created_at DESC"
            _exec(cur, q,*p); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        if not b.get('yarn_id'): return jsonify({"error":"Yarn required"}),400
        if not b.get('lot_no'): return jsonify({"error":"Lot number required"}),400
        rcv=float(b.get('received_kg',0) or 0)
        if rcv<=0: return jsonify({"error":"Received KG must be > 0"}),400
        rate=float(b.get('purchase_rate',0) or 0)
        if rate<=0: return jsonify({"error":"Purchase rate required"}),400
        _exec(cur, "SELECT COUNT(*) FROM trn_yarn_stock WHERE lot_no=%s AND yarn_id=%s",b['lot_no'],b['yarn_id'])
        if cur.fetchone()[0]>0: return jsonify({"error":f"Lot {b['lot_no']} already exists for this yarn"}),400
        _exec(cur, """INSERT INTO trn_yarn_stock(yarn_id,lot_no,supplier_id,receipt_date,received_kg,balance_kg,reserved_kg,purchase_rate,location,remarks)
            VALUES(%s,%s,%s,%s,%s,%s,0,%s,%s,%s)""",
            b.get('yarn_id'),b.get('lot_no'),b.get('supplier_id') or None,b.get('receipt_date'),rcv,rcv,rate,b.get('location','WH/Stock'),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/yarn/lots/<int:id>',methods=['PUT','DELETE'])
def yarn_lots_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE':
            _exec(cur, "SELECT reserved_kg FROM trn_yarn_stock WHERE stock_id=%s",id)
            r=cur.fetchone()
            if r and r[0]>0: return jsonify({"error":"Cannot delete — yarn is reserved for orders"}),400
            _exec(cur, "DELETE FROM trn_yarn_stock WHERE stock_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE trn_yarn_stock SET receipt_date=%s,purchase_rate=%s,location=%s,remarks=%s,last_updated=NOW() WHERE stock_id=%s",
                b.get('receipt_date'),b.get('purchase_rate'),b.get('location'),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/yarn/consumption')
def yarn_consumption():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """
            SELECT
                t.txn_id,
                t.txn_date,
                t.consume_type,
                t.consume_type  AS stage,
                t.ref_no,
                t.yarn_id,
                t.lot_no,
                t.planned_kg,
                t.actual_kg,
                t.po_id,
                t.po_no,
                t.created_by,
                t.created_at,
                COALESCE(t.subfo_id,    NULL) AS subfo_id,
                COALESCE(t.subfo_no,    NULL) AS subfo_no,
                COALESCE(t.rebeam_lot_id, NULL) AS rebeam_lot_id,
                COALESCE(t.plan_id,     NULL) AS plan_id,
                COALESCE(t.loom_id,     NULL) AS loom_id,
                COALESCE(t.variance_kg, 
                    CASE WHEN t.planned_kg > 0 AND t.actual_kg IS NOT NULL
                         THEN t.actual_kg - t.planned_kg
                         ELSE NULL END
                ) AS variance_kg,
                COALESCE(t.variance_pct,
                    CASE WHEN t.planned_kg > 0 AND t.actual_kg IS NOT NULL
                         THEN ROUND((t.actual_kg - t.planned_kg) / t.planned_kg * 100, 2)
                         ELSE NULL END
                ) AS variance_pct,
                y.yarn_count,
                y.yarn_type
            FROM trn_yarn_consumption t
            LEFT JOIN mst_yarn y ON y.yarn_id = t.yarn_id
            ORDER BY t.txn_date DESC, t.txn_id DESC
        """)
        return jsonify({"rows": cleans(rows(cur))})
    except Exception as e:
        print(f"yarn_consumption error: {e}")
        return jsonify({"rows": [], "error": str(e)})

@app.route('/odoo/stock_upload', methods=['GET'])
def odoo_stock_upload():
    try:
        conn=get_connection(); cur=conn.cursor()
        loc = request.args.get('location','GF')
        _exec(cur, """
            SELECT
                o.*,
                y.yarn_count,
                y.yarn_type,
                COALESCE(o.product_name, y.yarn_name) AS product_name
            FROM trn_odoo_stock_upload o
            LEFT JOIN mst_yarn y ON y.yarn_id = o.yarn_id
            WHERE o.location_type=%s
            AND o.upload_id IN (
                SELECT MAX(upload_id) FROM trn_odoo_stock_upload
                WHERE location_type=%s GROUP BY lot_no
            )
            ORDER BY o.lot_no
        """, loc, loc)
        return jsonify({"rows": cleans(rows(cur))})
    except Exception as e:
        return jsonify({"error":str(e)}),500

@app.route('/odoo/stock_sync', methods=['POST'])
def odoo_stock_sync():
    """
    UNIFIED SYNC — single call does ALL 3 steps:
    Step 1: Yarn master (product.template categ_id=125) → mst_yarn (add missing, update price)
    Step 2: GF stock (loc 10839) → trn_yarn_stock (upsert by lot_no)
    Step 3: WIP stock (loc 11193,11095) → trn_odoo_stock_upload (clear+insert)
    """
    try:
        import urllib.request, json as _json

        ODOO_URL      = 'https://technosport.odoo.com/jsonrpc'
        ODOO_DB       = 'ganeshvana-technolive-main-11778391'
        ODOO_USER     = 'erp2@technoactive.in'
        ODOO_API_KEY  = 'c14a2191b49664ce4d89ddf7cafd3ce1e12cb077'
        YARN_CATEG_ID = 125

        GF_LOC_ID     = 10839
        LOCATION_MAP  = {
            10839: 'GF',
            11193: 'WARP_WIP',
            11095: 'WEAVE_WIP',
        }

        def odoo_call(service, method, *args):
            payload = _json.dumps({
                "jsonrpc": "2.0", "method": "call", "id": 1,
                "params": {"service": service, "method": method, "args": list(args)}
            }).encode()
            req = urllib.request.Request(
                ODOO_URL, data=payload,
                headers={"Content-Type": "application/json"}
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                result = _json.loads(resp.read())
            if result.get('error'):
                raise Exception(result['error'].get('data',{}).get('message', str(result['error'])))
            return result.get('result')

        def detect_yarn_type(name):
            n = (name or '').upper()
            if any(k in n for k in ['LYCRA','SPANDEX','ELASTANE']): return 'Nylon'
            if any(k in n for k in ['NYLON','PA6','PA66']):          return 'Nylon'
            if any(k in n for k in ['COTTON','COTT']):               return 'Cotton'
            if any(k in n for k in ['VISCOSE','RAYON','MODAL']):     return 'Viscose'
            if any(k in n for k in ['LINEN','FLAX']):                return 'Other'
            return 'Polyester'

        # ── Authenticate once ──────────────────────────────────────
        uid = odoo_call('common', 'authenticate',
                        ODOO_DB, ODOO_USER, ODOO_API_KEY, {})
        if not uid:
            return jsonify({"error": "Odoo authentication failed"}), 401

        conn = get_connection(); cur = conn.cursor()

        # ══════════════════════════════════════════════════════════
        # STEP 1 — Yarn Master sync (product.template categ=125)
        # ══════════════════════════════════════════════════════════
        products = odoo_call('object', 'execute_kw',
            ODOO_DB, uid, ODOO_API_KEY,
            'product.template', 'search_read',
            [[['categ_id', 'in', [YARN_CATEG_ID]], ['active', '=', True]]],
            {'fields': ['id', 'name', 'standard_price'], 'limit': 500}
        ) or []

        yarn_added = 0; yarn_updated = 0; yarn_skipped = 0

        # Add product_name column to trn_odoo_stock_upload if missing
        # product_name column ensured by verify_database patches

        for p in products:
            name     = (p.get('name') or '').strip()
            odoo_id  = p.get('id')
            price    = float(p.get('standard_price') or 0) or None
            ytype    = detect_yarn_type(name)
            if not name: yarn_skipped += 1; continue

            _exec(cur, """
                SELECT yarn_id FROM mst_yarn
                WHERE yarn_name=%s OR odoo_product_id=%s
            """, name, odoo_id)
            existing = cur.fetchone()

            if existing:
                # Update price if changed
                _exec(cur, """
                    UPDATE mst_yarn SET standard_price=%s, odoo_synced_at=NOW()
                    WHERE yarn_id=%s
                """, price, existing[0])
                conn.commit()
                yarn_updated += 1
            else:
                try:
                    _exec(cur, """
                        INSERT INTO mst_yarn
                        (yarn_name, yarn_count, denier, yarn_type,
                         count_system, standard_price, gst_rate,
                         odoo_product_id, odoo_synced_at)
                        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                    """, name, name, None, ytype, 'Denier', price, 5.0, odoo_id)
                    conn.commit()
                    yarn_added += 1
                except:
                    conn.rollback()
                    yarn_skipped += 1

        # ══════════════════════════════════════════════════════════
        # ══════════════════════════════════════════════════════════
        # STEP 2 — Fetch ALL stock.quant for all 3 locations
        # No quantity filter — fetch everything including zero
        # ══════════════════════════════════════════════════════════
        quants = odoo_call('object', 'execute_kw',
            ODOO_DB, uid, ODOO_API_KEY,
            'stock.quant', 'search_read',
            [[
                ['location_id', 'in', list(LOCATION_MAP.keys())],
                ['lot_id', '!=', False],
            ]],
            {
                'fields': [
                    'lot_id', 'product_id', 'location_id',
                    'quantity', 'reserved_quantity'
                ],
                'limit': 10000,
                'order': 'location_id asc'
            }
        ) or []

        print(f"✓ Odoo quants fetched: {len(quants)} total")
        for loc_id_key, loc_name in LOCATION_MAP.items():
            loc_count = sum(1 for q in quants
                if (q.get('location_id') or [None])[0] == loc_id_key)
            print(f"  → {loc_name} (id={loc_id_key}): {loc_count} lots")

       # ══════════════════════════════════════════════════════════
        # STEP 3 — ALL 3 locations → trn_yarn_stock (upsert by lot_no)
        # Each lot tagged with its correct location name
        # ══════════════════════════════════════════════════════════
        LOCATION_LABEL = {
            10839: 'SIPCO/GF YARN 2',
            11193: 'Warping WIP',
            11095: 'Weaving WIP',
        }

        stock_added = 0; stock_updated = 0; stock_skipped = 0

        for q in quants:
            lot_info     = q.get('lot_id')
            product_info = q.get('product_id')
            loc_info     = q.get('location_id')

            lot_no       = lot_info[1]     if lot_info     else None
            product_name = product_info[1] if product_info else None
            odoo_prod_id = product_info[0] if product_info else None
            loc_id       = loc_info[0]     if loc_info     else None
            loc_info     = q.get('location_id')
            loc_id       = loc_info[0] if loc_info else None
            qty_kg       = float(q.get('quantity') or 0)
            rsv_kg       = float(q.get('reserved_quantity') or 0)

            if not lot_no:
                stock_skipped += 1
                continue

            location_label = LOCATION_LABEL.get(loc_id)
            if not location_label:
                stock_skipped += 1
                continue

            # Find yarn_id — try by odoo_product_id first, then by name

            location_label = LOCATION_LABEL.get(loc_id)
            if not location_label:
                stock_skipped += 1
                continue

            # Find yarn_id — try odoo_product_id first, then by name
            yarn_id = None
            if odoo_prod_id:
                _exec(cur, """
                    SELECT yarn_id FROM mst_yarn WHERE odoo_product_id=%s
                """, odoo_prod_id)
                yr = cur.fetchone()
                yarn_id = yr[0] if yr else None
            if not yarn_id and product_name:
                _exec(cur, """
                    SELECT yarn_id FROM mst_yarn WHERE yarn_name=%s
                """, product_name)
                yr = cur.fetchone()
                yarn_id = yr[0] if yr else None

            # Check if (lot_no, location) already exists in trn_yarn_stock
            # Same lot_no may exist at multiple locations — so match on BOTH
            _exec(cur, """
                SELECT stock_id FROM trn_yarn_stock
                WHERE lot_no=%s AND location=%s
            """, lot_no, location_label)
            existing = cur.fetchone()

            if existing:
                _exec(cur, """
                    UPDATE trn_yarn_stock
                    SET balance_kg   = %s,
                        reserved_kg  = %s,
                        yarn_id      = COALESCE(yarn_id, %s),
                        location     = %s,
                        last_updated = NOW()
                    WHERE stock_id=%s
                """, qty_kg, rsv_kg, yarn_id, location_label, existing[0])
                conn.commit()
                stock_updated += 1
            else:
                try:
                    _exec(cur, """
                        INSERT INTO trn_yarn_stock
                        (yarn_id, lot_no, receipt_date, received_kg,
                         balance_kg, reserved_kg, purchase_rate,
                         location, remarks)
                        VALUES(%s,%s,CURRENT_DATE,%s,%s,%s,0,%s,%s)
                    """, yarn_id, lot_no,
                         max(qty_kg, 0), qty_kg, rsv_kg,
                         location_label, 'Synced from Odoo')
                    conn.commit()
                    stock_added += 1
                except:
                    conn.rollback()
                    stock_skipped += 1
                else:
                    # No yarn match — still insert with yarn_id NULL
                    try:
                        _exec(cur, """
                            INSERT INTO trn_yarn_stock
                            (yarn_id, lot_no, receipt_date, received_kg,
                             balance_kg, reserved_kg, purchase_rate,
                             location, remarks)
                            VALUES(%s,%s,CURRENT_DATE,%s,%s,%s,0,%s,%s)
                        """, None, lot_no,
                             max(qty_kg, 0), qty_kg, rsv_kg,
                             'SIPCO/GF YARN 2', 'Synced from Odoo')
                        conn.commit()
                        stock_added += 1
                    except:
                        conn.rollback()
                        stock_skipped += 1

        # ══════════════════════════════════════════════════════════
        # ══════════════════════════════════════════════════════════
        # STEP 4 — ALL 3 locations → trn_odoo_stock_upload
        # GF goes here too so WIP tab GF card shows data
        # ══════════════════════════════════════════════════════════
        _exec(cur, """
            DELETE FROM trn_odoo_stock_upload
            WHERE location_type IN ('GF','WARP_WIP','WEAVE_WIP')
        """)
        conn.commit()

        wip_synced = 0; wip_skipped = 0

        for q in quants:
            lot_info     = q.get('lot_id')
            product_info = q.get('product_id')
            loc_info     = q.get('location_id')

            lot_no       = lot_info[1]     if lot_info     else None
            product_name = product_info[1] if product_info else None
            odoo_prod_id = product_info[0] if product_info else None
            loc_id       = loc_info[0]     if loc_info     else None
            qty_kg       = float(q.get('quantity') or 0)

            if not lot_no:
                wip_skipped += 1; continue

            location_type = LOCATION_MAP.get(loc_id)
            if not location_type:
                wip_skipped += 1; continue

            # Match yarn_id — try odoo_product_id first then lot_no
            yarn_id = None
            if odoo_prod_id:
                _exec(cur, """
                    SELECT yarn_id FROM mst_yarn WHERE odoo_product_id=%s
                """, odoo_prod_id)
                yr = cur.fetchone()
                yarn_id = yr[0] if yr else None
            if not yarn_id and product_name:
                _exec(cur, """
                    SELECT yarn_id FROM mst_yarn WHERE yarn_name=%s
                """, product_name)
                yr = cur.fetchone()
                yarn_id = yr[0] if yr else None
            if not yarn_id:
                _exec(cur, """
                    SELECT yarn_id FROM trn_yarn_stock WHERE lot_no=%s
                """, lot_no)
                r = cur.fetchone()
                yarn_id = r[0] if r else None

            try:
                _exec(cur, """
                    INSERT INTO trn_odoo_stock_upload
                    (lot_no, yarn_id, product_name, location_type, qty_kg, source_file)
                    VALUES(%s,%s,%s,%s,%s,%s)
                """, lot_no, yarn_id, product_name, location_type, qty_kg, 'odoo_sync')
                wip_synced += 1
            except:
                conn.rollback()
                wip_skipped += 1
                continue

        conn.commit()

        conn.commit(); conn.close()

        return jsonify({
            "ok"           : True,
            "yarn_added"   : yarn_added,
            "yarn_updated" : yarn_updated,
            "stock_added"  : stock_added,
            "stock_updated": stock_updated,
            "wip_synced"   : wip_synced,
            "total_quants" : len(quants),
            "synced_at"    : str(datetime.now())
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
@app.route('/yarn/consumption/<int:id>',methods=['DELETE'])
def yarn_consumption_del(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "DELETE FROM trn_yarn_consumption WHERE txn_id=%s",id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# PLANNING
# ─────────────────────────────────────────────────────────────
@app.route('/planning/orders',methods=['GET','POST'])
def planning_orders():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT p.*,c.customer_name,f.spec_name,f.fabric_width_inch,f.epi,f.picks_per_inch
                FROM trn_production_orders p
                LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
                LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id
                ORDER BY p.created_at DESC""")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        po_no=next_no(cur,'PO','trn_production_orders','po_no')
        _exec(cur, """INSERT INTO trn_production_orders
            (po_no,customer_id,customer_po_ref,priority,order_date,delivery_date,spec_id,
             total_ends,picks_per_inch,fabric_width_inch,epi,order_qty,wastage_pct,
             warp_yarn_id,weft_yarn_id,planned_warp_kg,planned_weft_kg,
             warping_beams,rebeaming_sets,beam_length_m,selling_rate,status,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            po_no,b.get('customer_id') or None,b.get('customer_po_ref'),b.get('priority','Normal'),
            b.get('order_date'),b.get('delivery_date'),b.get('spec_id') or None,
            b.get('total_ends'),b.get('picks_per_inch'),b.get('fabric_width_inch'),b.get('epi'),
            b.get('order_qty'),b.get('wastage_pct',3),
            b.get('warp_yarn_id') or None,b.get('weft_yarn_id') or None,
            b.get('planned_warp_kg'),b.get('planned_weft_kg'),
            b.get('warping_beams'),b.get('rebeaming_sets'),b.get('beam_length_m'),
            b.get('selling_rate') or None,'Draft',b.get('created_by'))
        conn.commit(); conn.close(); return jsonify({"ok":True,"po_no":po_no})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/planning/orders/<int:id>',methods=['GET','PUT','DELETE'])
def planning_orders_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT p.*,c.customer_name,f.spec_name FROM trn_production_orders p LEFT JOIN mst_customers c ON c.customer_id=p.customer_id LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id WHERE p.po_id=%s",id)
            r=row1(cur); conn.close(); return jsonify(clean(r) if r else {})
        if request.method=='DELETE':
            _exec(cur, "DELETE FROM trn_production_orders WHERE po_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE trn_production_orders SET status=%s,selling_rate=%s,delivery_date=%s,priority=%s WHERE po_id=%s",
                b.get('status'),b.get('selling_rate'),b.get('delivery_date'),b.get('priority'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/planning/yarn_check_direct',methods=['POST'])
def yarn_check_direct():
    """
    Yarn check — WARP yarn only decides splits.
    Weft yarn returned for INFO only — not used for splitting.
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        spec_id=b.get('spec_id')
        order_qty=float(b.get('order_qty',0))
        warp_kpm=float(b.get('warp_kg_per_m',0))
        weft_kpm=float(b.get('weft_kg_per_m',0))

        _exec(cur, "SELECT * FROM mst_fabric_specs WHERE spec_id=%s",spec_id)
        spec=row1(cur)
        if not spec: return jsonify({"error":"Fabric spec not found"}),404

        # PPI replaces PPM — formula: ppi * width_inch * denier / 9000000
        if not float(b.get('weft_kg_per_m') or 0):
            ppi  = float(spec.get('picks_per_inch') or 71)
            winch= float(spec.get('fabric_width_inch') or 39)
            b['weft_kg_per_m'] = round(ppi * winch * 75 / 9000000, 8)

        warp_yid=spec.get('warp_yarn_id')
        weft_yid=spec.get('weft_yarn_id')
        if not warp_yid: return jsonify({"error":"Fabric spec missing warp yarn"}),400

        # ── WARP lots — used for splitting ──
        _exec(cur, """SELECT lot_no,yarn_id,
            (balance_kg-COALESCE(reserved_kg,0)) AS free_kg, purchase_rate
            FROM trn_yarn_stock
            WHERE yarn_id=%s AND (balance_kg-COALESCE(reserved_kg,0))>0.5
            ORDER BY receipt_date""", warp_yid)
        warp_lots=cleans(rows(cur))
        if not warp_lots: return jsonify({"error":"No warp yarn stock available"}),400

        for l in warp_lots:
            l['metres_possible']=round(float(l['free_kg'])/warp_kpm,0) if warp_kpm else 0

        # ── WEFT lots — info only, NOT used for splitting ──
        weft_lots=[]
        weft_total_m=0
        if weft_yid:
            _exec(cur, """SELECT lot_no,yarn_id,
                (balance_kg-COALESCE(reserved_kg,0)) AS free_kg, purchase_rate
                FROM trn_yarn_stock
                WHERE yarn_id=%s AND (balance_kg-COALESCE(reserved_kg,0))>0.5
                ORDER BY receipt_date""", weft_yid)
            weft_lots=cleans(rows(cur))
            for l in weft_lots:
                l['metres_possible']=round(float(l['free_kg'])/weft_kpm,0) if weft_kpm else 0
            weft_total_m=sum(float(l['metres_possible']) for l in weft_lots)

        # ── Split by WARP ONLY ──
        split=[]; remaining=order_qty
        for wl in warp_lots:
            if remaining<=0: break
            warp_m=float(wl['metres_possible'])
            sub=min(warp_m, remaining)  # ← warp only, no weft constraint
            if sub>0:
                split.append({
                    'warp_lot': wl['lot_no'],
                    'qty_metres': round(sub,0),
                    'status': 'Ready',
                    'warp_kg': round(sub*warp_kpm,2),
                    'weft_kg': round(sub*weft_kpm,2),  # calculated for info
                })
                remaining-=sub

        if remaining>0:
            split.append({
                'warp_lot':'TBD',
                'qty_metres':round(remaining,0),
                'status':'Backorder',
                'warp_kg':round(remaining*warp_kpm,2),
                'weft_kg':round(remaining*weft_kpm,2),
            })

        covered_qty=sum(float(s['qty_metres']) for s in split if s['status']=='Ready')
        balance_qty=round(order_qty-covered_qty,0)

        conn.close()
        return jsonify({
            'suggested_split': split,
            'can_cover_full': remaining<=0,
            'covered_qty': covered_qty,
            'balance_qty': balance_qty,
            'warp_lots': warp_lots,
            'weft_lots': weft_lots,           # info only
            'weft_total_m': weft_total_m,     # info only
            'weft_can_cover': weft_total_m>=order_qty,  # info only
            'order_qty': order_qty,
        })
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/planning/orders/create_simple',methods=['POST'])
def planning_create_simple():
    """
    NEW v4.3 — Simple PO creation. No yarn check, no Sub FOs, no warp lots.
    Just creates the PO with status='Confirmed' so it appears in Sub FO Split for batch planning.
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}

        required_fields = {
            "customer_id": "Customer",
            "spec_id": "Fabric Spec",
            "order_qty": "Order Qty",
            "delivery_date": "Delivery Date",
            "priority": "Priority",
            "customer_po_ref": "Customer PO Ref"
        }
        for key, label in required_fields.items():
            if not b.get(key):
                return jsonify({"error": f"{label} is required"}), 400

        if float(b.get("order_qty", 0)) <= 0:
            return jsonify({"error": "Order quantity must be greater than 0"}), 400

        _exec(cur, "SELECT * FROM mst_fabric_specs WHERE spec_id=%s", b.get('spec_id'))
        spec = row1(cur)
        if not spec: return jsonify({"error":"Spec not found"}),404

        po_no = next_no(cur,'PO','trn_production_orders','po_no')
        order_qty = float(b.get('order_qty',0))
        wastage = float(spec.get('wastage_pct',3))
        wc = int(spec.get('warping_capacity') or 1650)
        width_inch = float(spec.get('fabric_width_inch') or 39)
        epi = float(spec.get('epi') or 28)
        ppi = float(spec.get('picks_per_inch') or 71)
        total_ends = round(width_inch*epi)
        warp_beams_per_set = (-(-total_ends//wc))

        warp_kpm = (spec.get('spec_warp_kg') and spec.get('spec_metres')
                    and float(spec['spec_warp_kg'])/float(spec['spec_metres'])) or (total_ends*75/9000000)
        weft_kpm = (spec.get('spec_weft_kg') and spec.get('spec_metres')
                    and float(spec['spec_weft_kg'])/float(spec['spec_metres'])) or (ppi*width_inch*75/9000000)
        total_warp = round(warp_kpm*order_qty*(1+wastage/100),1)
        total_weft = round(weft_kpm*order_qty,1)
        beam_length = round(order_qty*(1+wastage/100)+5,2)
        max_batch_len = float(spec.get('max_beam_length_m') or 0)
        batch_count = math.ceil(order_qty/max_batch_len) if max_batch_len > 0 else 1

        _exec(cur, """INSERT INTO trn_production_orders
            (po_no,customer_id,customer_po_ref,priority,order_date,delivery_date,spec_id,
             total_ends,picks_per_inch,fabric_width_inch,epi,order_qty,wastage_pct,
             warp_yarn_id,weft_yarn_id,planned_warp_kg,planned_weft_kg,
             warping_beams,beam_length_m,batch_count,max_batch_length_m,
             selling_rate,status,created_by)
            VALUES(%s,%s,%s,%s,CURRENT_DATE,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            po_no, b.get('customer_id'), b.get('customer_po_ref'), b.get('priority'),
            b.get('delivery_date'), b.get('spec_id'),
            total_ends, ppi, width_inch, epi, order_qty, wastage,
            spec.get('warp_yarn_id'), spec.get('weft_yarn_id'),
            total_warp, total_weft,
            warp_beams_per_set, beam_length, batch_count, max_batch_len or None,
            b.get('selling_rate') or None, 'Confirmed', b.get('created_by'))

        conn.commit()
        _exec(cur, "SELECT lastval()"); po_id = int(cur.fetchone()[0])
        conn.close()

        return jsonify({
            "ok": True,
            "po_no": po_no,
            "po_id": po_id,
            "order_qty": order_qty,
            "batch_count": batch_count,
            "message": f"Order {po_no} created. Go to Sub FO Split to plan warp batches."
        })
    except Exception as e:
        return jsonify({"error":str(e)}),500


@app.route('/planning/orders/<int:id>/remaining',methods=['GET'])
def planning_order_remaining(id):
    """NEW v4.3 — Returns order qty + planned qty + remaining qty for a PO."""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT p.*,c.customer_name,f.spec_name,
            f.fabric_width_inch,f.epi,f.picks_per_inch,f.wastage_pct,
            f.warping_capacity,f.max_beam_length_m,f.spec_warp_kg,f.spec_weft_kg,f.spec_metres,
            f.warp_yarn_id,f.weft_yarn_id
            FROM trn_production_orders p
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id
            WHERE p.po_id=%s""",id)
        po = row1(cur)
        if not po: return jsonify({"error":"PO not found"}),404

        _exec(cur, """SELECT COALESCE(SUM(planned_metres),0) AS planned_qty,
            COUNT(*) AS subfo_count
            FROM trn_sub_fos WHERE po_id=%s""",id)
        sf = row1(cur)

        order_qty = float(po.get('order_qty') or 0)
        planned_qty = float(sf.get('planned_qty') or 0)
        remaining_qty = max(0, round(order_qty - planned_qty, 2))

        _exec(cur, """SELECT s.*,
            (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id) AS warp_lots_total,
            (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=s.subfo_id AND w.status IN ('Completed','Consumed')) AS warp_lots_done
            FROM trn_sub_fos s WHERE s.po_id=%s ORDER BY s.subfo_no""",id)
        sub_fos = cleans(rows(cur))

        conn.close()
        return jsonify({
            "po": clean(po),
            "order_qty": order_qty,
            "planned_qty": planned_qty,
            "remaining_qty": remaining_qty,
            "subfo_count": int(sf.get('subfo_count') or 0),
            "sub_fos": sub_fos,
            "fully_planned": remaining_qty <= 0,
        })
    except Exception as e:
        return jsonify({"error":str(e)}),500


@app.route('/planning/batches/create',methods=['POST'])
def planning_batch_create():
    """
    NEW v4.3 — Operator-driven warp batch planning.
    Creates 1 Sub FO + N warp lots for ONE batch of a PO.
    Yarn reserved only at this point.
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}

        po_id = b.get('po_id')
        warp_lot_no = b.get('warp_lot_no')
        batch_metres = float(b.get('batch_metres') or 0)
        loom_count = int(b.get('loom_count') or 1)

        if not po_id: return jsonify({"error":"po_id required"}),400
        if not warp_lot_no: return jsonify({"error":"Warp yarn lot required"}),400
        if batch_metres <= 0: return jsonify({"error":"Batch metres must be > 0"}),400
        if loom_count < 1: return jsonify({"error":"Loom count must be >= 1"}),400

        _exec(cur, "SELECT * FROM trn_production_orders WHERE po_id=%s",po_id)
        po = row1(cur)
        if not po: return jsonify({"error":"PO not found"}),404

        _exec(cur, "SELECT * FROM mst_fabric_specs WHERE spec_id=%s",po.get('spec_id'))
        spec = row1(cur)
        if not spec: return jsonify({"error":"Spec not found"}),404

        _exec(cur, "SELECT COALESCE(SUM(planned_metres),0) FROM trn_sub_fos WHERE po_id=%s",po_id)
        planned_so_far = float(cur.fetchone()[0] or 0)
        order_qty = float(po.get('order_qty') or 0)
        remaining = max(0, order_qty - planned_so_far)

        if remaining <= 0:
            return jsonify({"error":"Order is fully planned. No remaining qty."}),400

        # Auto-cap batch metres to remaining
        if batch_metres > remaining:
            batch_metres = remaining

        wastage = float(spec.get('wastage_pct',3))
        wc = int(spec.get('warping_capacity') or 1650)
        width_inch = float(spec.get('fabric_width_inch') or 39)
        epi = float(spec.get('epi') or 28)
        total_ends = round(width_inch*epi)
        warp_beams_per_set = (-(-total_ends//wc))

        warp_kpm = (spec.get('spec_warp_kg') and spec.get('spec_metres')
                    and float(spec['spec_warp_kg'])/float(spec['spec_metres'])) or (total_ends*75/9000000)
        weft_kpm = (spec.get('spec_weft_kg') and spec.get('spec_metres')
                    and float(spec['spec_weft_kg'])/float(spec['spec_metres'])) or 0

        batch_warp_kg = round(warp_kpm * batch_metres * (1 + wastage/100), 2)
        batch_weft_kg = round(weft_kpm * batch_metres, 2)
        batch_beam_len = batch_metres

        # Check warp yarn lot has enough kg
        _exec(cur, """SELECT stock_id, (balance_kg - COALESCE(reserved_kg,0)) AS free_kg
            FROM trn_yarn_stock WHERE lot_no=%s AND yarn_id=%s""",
            warp_lot_no, spec.get('warp_yarn_id'))
        yarn_stock = row1(cur)
        if not yarn_stock:
            return jsonify({"error":f"Warp yarn lot {warp_lot_no} not found"}),400
        free_kg = float(yarn_stock.get('free_kg') or 0)
        if free_kg < batch_warp_kg:
            return jsonify({
                "error": f"Insufficient yarn: lot {warp_lot_no} has {free_kg:.2f} kg free, need {batch_warp_kg:.2f} kg"
            }),400

        # Determine Sub FO suffix (A, B, C ...)
        _exec(cur, "SELECT COUNT(*) FROM trn_sub_fos WHERE po_id=%s",po_id)
        existing_count = int(cur.fetchone()[0] or 0)
        subfo_no = f"{po['po_no']}-{chr(65+existing_count)}"

        # Create Sub FO
        _exec(cur, """INSERT INTO trn_sub_fos
            (subfo_no,po_id,po_no,warp_yarn_id,warp_lot_no,
             planned_metres,planned_warp_kg,planned_weft_kg,selling_rate,status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            subfo_no, po_id, po['po_no'],
            spec.get('warp_yarn_id'), warp_lot_no,
            batch_metres, batch_warp_kg, batch_weft_kg,
            po.get('selling_rate'), 'Yarn Reserved')
        conn.commit()
        _exec(cur, "SELECT lastval()"); subfo_id = int(cur.fetchone()[0])

        # Reserve warp yarn
        _exec(cur, """UPDATE trn_yarn_stock
            SET reserved_kg = COALESCE(reserved_kg,0) + %s, last_updated=NOW()
            WHERE lot_no=%s AND yarn_id=%s""",
            batch_warp_kg, warp_lot_no, spec.get('warp_yarn_id'))
        conn.commit()

        # Create warp lots — one per beam in the set
        beam_ends = math.ceil(total_ends / warp_beams_per_set)
        warp_lots_created = 0
        for bn in range(warp_beams_per_set):
            planned_kg = round((beam_ends * 75 * batch_beam_len) / 9000000, 2)
            wl_no = next_no(cur,'WL','trn_warp_lots','lot_no')
            _exec(cur, """INSERT INTO trn_warp_lots
                (lot_no,po_id,po_no,subfo_id,subfo_no,spec_id,warp_yarn_id,warp_lot_no,
                 planned_ends,planned_ends_this_beam,planned_length_m,planned_kg,status,created_by)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                wl_no, po_id, po['po_no'], subfo_id, subfo_no, po['spec_id'],
                spec.get('warp_yarn_id'), warp_lot_no,
                total_ends, beam_ends, batch_beam_len, planned_kg,
                'Pending', b.get('created_by'))
            conn.commit()
            warp_lots_created += 1

        # Update PO status to Running if it was Confirmed
        _exec(cur, """UPDATE trn_production_orders SET status='Running'
            WHERE po_id=%s AND status='Confirmed'""",po_id)
        conn.commit()
        conn.close()

        return jsonify({
            "ok": True,
            "subfo_no": subfo_no,
            "subfo_id": subfo_id,
            "warp_lots_created": warp_lots_created,
            "batch_metres": batch_metres,
            "batch_warp_kg": batch_warp_kg,
            "batch_weft_kg": batch_weft_kg,
            "loom_count": loom_count,
            "remaining_after": round(remaining - batch_metres, 2),
        })
    except Exception as e:
        return jsonify({"error":str(e)}),500


@app.route('/planning/orders/create_full',methods=['POST'])
def planning_create_full():
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}

        # ✅ ── REQUIRED FIELD VALIDATION ─────────────────────
        required_fields = {
            "customer_id": "Customer",
            "spec_id": "Fabric Spec",
            "order_qty": "Order Qty",
            "delivery_date": "Delivery Date",
            "priority": "Priority",
            "customer_po_ref": "Customer PO Ref"
        }

        for key, label in required_fields.items():
            if not b.get(key):
                return jsonify({"error": f"{label} is required"}), 400

        # ✅ numeric validation
        if float(b.get("order_qty", 0)) <= 0:
            return jsonify({"error": "Order quantity must be greater than 0"}), 400

        # ───────────────────────────────────────────────────

        calc=b.get('calc',{}); yc=b.get('yarn_check',{})
        split=yc.get('suggested_split',[])

        ready_splits=[s for s in split if s.get('status')!='Backorder']

        _exec(cur, "SELECT * FROM mst_fabric_specs WHERE spec_id=%s",b.get('spec_id'))
        spec=row1(cur)
        if not spec:
            return jsonify({"error":"Spec not found"}),404

        po_no=next_no(cur,'PO','trn_production_orders','po_no')
        order_qty=float(b.get('order_qty',0))
        covered_qty=sum(float(s.get('qty_metres',0)) for s in ready_splits)
        balance_qty=round(order_qty-covered_qty,2)

        wastage=float(spec.get('wastage_pct',3))
        wc=int(spec.get('warping_capacity') or 1650)
        width_inch=float(spec.get('fabric_width_inch') or 39)
        epi=float(spec.get('epi') or 28)
        ppi=float(spec.get('picks_per_inch') or 71)
        total_ends=round(width_inch*epi)
        warp_beams_per_set=(-(-total_ends//wc))

        warp_kpm=float(calc.get('warpKgPerM',0)) or (total_ends*75/9000000)
        weft_kpm=float(calc.get('weftKgPerM',0)) or (ppi*width_inch*75/9000000)
        total_warp=round(warp_kpm*order_qty*(1+wastage/100),1)
        total_weft=round(weft_kpm*order_qty,1)

        full_beam_len=round(order_qty*(1+wastage/100)+5,2)

       # ✅ INSERT PO
        _exec(cur, """INSERT INTO trn_production_orders
            (po_no,customer_id,customer_po_ref,priority,order_date,delivery_date,spec_id,
             total_ends,picks_per_inch,fabric_width_inch,epi,order_qty,wastage_pct,
             warp_yarn_id,weft_yarn_id,planned_warp_kg,planned_weft_kg,
             warping_beams,beam_length_m,selling_rate,status,created_by)
            VALUES(%s,%s,%s,%s,CURRENT_DATE,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            po_no,
            b.get('customer_id'),
            b.get('customer_po_ref'),
            b.get('priority'),
            b.get('delivery_date'),
            b.get('spec_id'),
            total_ends,ppi,width_inch,epi,order_qty,wastage,
            spec.get('warp_yarn_id'),spec.get('weft_yarn_id'),
            total_warp,total_weft,
            warp_beams_per_set*len(ready_splits),
            full_beam_len,
            b.get('selling_rate') or None,
            'Confirmed',
            b.get('created_by')
        )

        conn.commit()
        _exec(cur, "SELECT lastval()"); po_id=int(cur.fetchone()[0])

        warp_lots_created=0

        # ── Batch split logic ──────────────────────────────────
        # If max_beam_length_m set on spec, each yarn split is
        # further divided into batches. Each batch = one Sub FO.
        batches_from_ui = b.get('batches', [])
        max_batch_len   = float(b.get('max_beam_length_m', 0) or b.get('max_batch_length_m', 0) or 0)

        # Build final sub list: expand each yarn split by batches
        # If no batches (max_beam_length_m=0), each yarn split = 1 sub
        expanded_splits = []
        for s in ready_splits:
            s_qty   = float(s.get('qty_metres', 0))
            warp_lot = s.get('warp_lot')
            if max_batch_len > 0 and s_qty > max_batch_len:
                n_batches = math.ceil(s_qty / max_batch_len)
                for bn in range(n_batches):
                    b_qty = max_batch_len if bn < n_batches - 1 else round(s_qty - max_batch_len * (n_batches - 1), 2)
                    expanded_splits.append({
                        'warp_lot'   : warp_lot,
                        'qty_metres' : b_qty,
                        'warp_kg'    : round(b_qty * warp_kpm, 2),
                        'weft_kg'    : round(b_qty * weft_kpm, 2),
                        'status'     : 'Ready',
                    })
            else:
                expanded_splits.append(s)

        for i,s in enumerate(expanded_splits):
            sub_qty=float(s.get('qty_metres',0))
            warp_lot=s.get('warp_lot')

            sub_beam_len=round(sub_qty*(1+wastage/100)+5,2)

            subfo_no=f"{po_no}-{chr(65+i)}"
            subfo_id=None

            _exec(cur, """INSERT INTO trn_sub_fos
                (subfo_no,po_id,po_no,warp_yarn_id,warp_lot_no,
                 planned_metres,planned_warp_kg,planned_weft_kg,selling_rate,status)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                subfo_no,po_id,po_no,
                spec.get('warp_yarn_id'),warp_lot,
                sub_qty,float(s.get('warp_kg',0)),float(s.get('weft_kg',0)),
                b.get('selling_rate') or None,'Yarn Reserved'
            )
            conn.commit()
            _exec(cur, "SELECT lastval()"); subfo_id=int(cur.fetchone()[0])

            beam_ends = math.ceil(total_ends / warp_beams_per_set)

            subfo_total_planned_kg = 0

            for bn in range(warp_beams_per_set):
                pass  # beam_ends same for all beams

                planned_kg=round((beam_ends*75*sub_beam_len)/9000000,2)
                subfo_total_planned_kg+=planned_kg

                wl_no=next_no(cur,'WL','trn_warp_lots','lot_no')
                _exec(cur, """INSERT INTO trn_warp_lots
                    (lot_no,po_id,po_no,subfo_id,subfo_no,spec_id,warp_yarn_id,warp_lot_no,
                     planned_ends,planned_ends_this_beam,planned_length_m,planned_kg,status,created_by)
                    VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                    wl_no,po_id,po_no,subfo_id,subfo_no,b.get('spec_id'),
                    spec.get('warp_yarn_id'),warp_lot,
                    total_ends,beam_ends,sub_beam_len,planned_kg,
                    'Pending',b.get('created_by')
                )
                conn.commit()
                warp_lots_created+=1

            # ── Reserve warp yarn ONLY — guard by yarn_id to never touch weft lot
            if warp_lot and warp_lot!='TBD':
                _exec(cur, """
                    UPDATE trn_yarn_stock
                    SET reserved_kg = COALESCE(reserved_kg,0) + %s
                    WHERE lot_no = %s
                    AND yarn_id = %s
                """, round(subfo_total_planned_kg, 3), warp_lot,
                     spec.get('warp_yarn_id'))
                conn.commit()

        conn.close()

        return jsonify({
            "ok":True,
            "po_no":po_no,
            "po_id":po_id,
            "warp_lots_created":warp_lots_created,
            "covered_qty":covered_qty,
            "balance_qty":balance_qty,
            "sub_fos":len(ready_splits),
        })

    except Exception as e:
        return jsonify({"error":str(e)}),500
@app.route('/planning/subfos')
def planning_subfos():
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')
        q="""SELECT s.*,wy.yarn_count AS warp_yarn_count
            FROM trn_sub_fos s
            LEFT JOIN mst_yarn wy ON wy.yarn_id=s.warp_yarn_id"""
        if po_id: _exec(cur, q+" WHERE s.po_id=%s ORDER BY s.subfo_no",int(po_id))
        else: _exec(cur, q+" ORDER BY s.created_at DESC")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/planning/subfos/<int:id>/activate',methods=['PUT'])
def activate_subfo(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "UPDATE trn_sub_fos SET status='Yarn Reserved' WHERE subfo_id=%s AND status='Backorder'",id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/planning/orders/<int:po_id>/plan_balance',methods=['POST'])
def plan_balance(po_id):
    """Create Sub FO + warp lots for balance qty when yarn becomes available"""
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        _exec(cur, "SELECT * FROM trn_production_orders WHERE po_id=%s",po_id)
        po=row1(cur)
        if not po: return jsonify({"error":"PO not found"}),404
        _exec(cur, "SELECT * FROM mst_fabric_specs WHERE spec_id=%s",po['spec_id'])
        spec=row1(cur)
        if not spec: return jsonify({"error":"Spec not found"}),404

        balance_qty=float(b.get('balance_qty',0))
        if balance_qty<=0: return jsonify({"error":"Balance qty must be > 0"}),400
        warp_lot=b.get('warp_lot')
        warp_kg=float(b.get('warp_kg',0))
        if not warp_lot: return jsonify({"error":"Warp lot required"}),400

        _exec(cur, "SELECT COUNT(*) FROM trn_sub_fos WHERE po_id=%s",po_id)
        existing=cur.fetchone()[0]
        subfo_no=f"{po['po_no']}-{chr(65+existing)}"

        wastage=float(spec.get('wastage_pct',3))
        wc=int(spec.get('warping_capacity') or 1650)
        total_ends=round(float(spec.get('fabric_width_inch') or 39)*float(spec.get('epi') or 28))
        warp_beams_per_set=(-(-total_ends//wc))
        sub_beam_len=round(balance_qty*(1+wastage/100)+5,2)

        weft_kpm=float(b.get('weft_kpm',0))
        planned_weft=round(weft_kpm*balance_qty*1000,1) if weft_kpm else 0

        _exec(cur, """INSERT INTO trn_sub_fos
            (subfo_no,po_id,po_no,warp_yarn_id,warp_lot_no,
             planned_metres,planned_warp_kg,planned_weft_kg,selling_rate,status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            subfo_no,po_id,po['po_no'],
            spec.get('warp_yarn_id'),warp_lot,
            balance_qty,warp_kg,planned_weft,
            po.get('selling_rate'),'Yarn Reserved')
        conn.commit()
        _exec(cur, "SELECT lastval()"); subfo_id=int(cur.fetchone()[0])

        # ── Warp yarn ONLY — guard by yarn_id
        _exec(cur, """UPDATE trn_yarn_stock
            SET reserved_kg=COALESCE(reserved_kg,0)+%s
            WHERE lot_no=%s AND yarn_id=%s""",
            warp_kg, warp_lot, spec.get('warp_yarn_id'))
        conn.commit()

        beam_ends = math.ceil(total_ends / warp_beams_per_set)
        warp_lots_created=0
        for bn in range(warp_beams_per_set):
            planned_kg=round((beam_ends*75*sub_beam_len)/9000000,2)
            wl_no=next_no(cur,'WL','trn_warp_lots','lot_no')
            _exec(cur, """INSERT INTO trn_warp_lots
                (lot_no,po_id,po_no,subfo_id,subfo_no,spec_id,warp_yarn_id,warp_lot_no,
                 planned_ends,planned_ends_this_beam,planned_length_m,planned_kg,status,created_by)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                wl_no,po_id,po['po_no'],subfo_id,subfo_no,po['spec_id'],
                spec.get('warp_yarn_id'),warp_lot,
                total_ends,beam_ends,sub_beam_len,planned_kg,
                'Pending',b.get('created_by'))
            conn.commit(); warp_lots_created+=1

        conn.close()
        return jsonify({"ok":True,"subfo_no":subfo_no,"subfo_id":subfo_id,"warp_lots_created":warp_lots_created})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# TRACKER — FIXED
# ─────────────────────────────────────────────────────────────
@app.route('/planning/orders/<int:id>/tracker')
def plan_tracker(id):
    try:
        conn=get_connection(); cur=conn.cursor()

        # FIX: all params passed as (id,) tuple, not bare id
        _exec(cur, """SELECT p.*,c.customer_name,f.spec_name FROM trn_production_orders p
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id WHERE p.po_id=%s""",(id,))
        order=row1(cur)
        if not order: return jsonify({"error":"Not found"}),404

        _exec(cur, "SELECT * FROM trn_sub_fos WHERE po_id=%s ORDER BY subfo_no",(id,))
        subfos=rows(cur)

        _exec(cur, "SELECT * FROM trn_warp_lots WHERE po_id=%s ORDER BY subfo_no,created_at",(id,))
        warp_lots=rows(cur)

        # FIX: removed loom_id join — trn_rebeam_lots has no loom_id column
        _exec(cur, """SELECT * FROM trn_rebeam_lots WHERE po_id=%s ORDER BY created_at""",(id,))
        rebeam_lots=rows(cur)

        _exec(cur, "SELECT * FROM trn_fabric_beams WHERE po_id=%s ORDER BY created_at",(id,))
        fab_beams=rows(cur)

        _exec(cur, """SELECT wp.*,l.loom_no,
            COALESCE((SELECT SUM(ll.metres_produced) FROM trn_loom_daily_log ll WHERE ll.plan_id=wp.plan_id),0) AS actual_metres,
            COALESCE((SELECT COUNT(*) FROM trn_loom_daily_log ll WHERE ll.plan_id=wp.plan_id),0) AS log_count,
            COALESCE((SELECT SUM(ll.downtime_mins) FROM trn_loom_daily_log ll WHERE ll.plan_id=wp.plan_id),0) AS total_downtime
            FROM trn_weaving_plans wp
            LEFT JOIN mst_looms l ON l.loom_id=wp.loom_id WHERE wp.po_id=%s""",(id,))
        plans=rows(cur)

        # FIX: LEFT JOIN so rolls return even if plan data is partial
        _exec(cur, """SELECT rc.*,wp.loom_no FROM trn_roll_cut rc
            LEFT JOIN trn_weaving_plans wp ON wp.plan_id=rc.plan_id
            WHERE wp.po_id=%s ORDER BY rc.cut_date""",(id,))
        rolls=rows(cur)

        try:
            _exec(cur, "SELECT * FROM trn_fabric_lots WHERE po_id=%s ORDER BY fabric_lot_no",(id,))
            fabric_lots=rows(cur)
        except: fabric_lots=[]

        try:
            _exec(cur, """SELECT yc.*,y.yarn_count,y.yarn_type FROM trn_yarn_consumption yc
                LEFT JOIN mst_yarn y ON y.yarn_id=yc.yarn_id
                WHERE yc.po_id=%s ORDER BY yc.txn_date DESC""",(id,))
            yarn_cons=rows(cur)
        except: yarn_cons=[]

        try:
            _exec(cur, """SELECT ll.*,wp.plan_no,lm.loom_no
                FROM trn_loom_daily_log ll
                LEFT JOIN trn_weaving_plans wp ON wp.plan_id=ll.plan_id
                LEFT JOIN mst_looms lm ON lm.loom_id=ll.loom_id
                WHERE wp.po_id=%s
                ORDER BY ll.log_date DESC,ll.created_at DESC""",(id,))
            loom_logs=rows(cur)
        except: loom_logs=[]

        # Summary calculations
        order_qty=float(order.get('order_qty') or 0)
        covered_qty=sum(float(s.get('planned_metres',0) or 0) for s in subfos)
        if not covered_qty and not subfos: covered_qty=order_qty
        balance_qty=round(max(0,order_qty-covered_qty),2)

        warp_total=len(warp_lots)
        warp_done=sum(1 for w in warp_lots if w.get('status') in ('Completed','Consumed','In Rebeam'))
        warp_pct=round(warp_done/warp_total*100) if warp_total else 0

        rebeam_total=len(rebeam_lots)
        rebeam_done=sum(1 for r in rebeam_lots if r.get('status')=='Completed')
        rebeam_pct=round(rebeam_done/rebeam_total*100) if rebeam_total else 0

        fb_total=len(fab_beams)
        fb_pct=100 if fb_total>0 else 0

        produced=sum(float(p.get('actual_metres') or p.get('produced_m') or 0) for p in plans)
        weave_pct=min(100,round(produced/order_qty*100)) if order_qty else 0

        total_rolls=len(rolls)
        accepted=sum(1 for r in rolls if r.get('qc_status')=='In-store')
        rejected=sum(1 for r in rolls if r.get('qc_status')=='Rejected')
        dispatched=sum(1 for r in rolls if r.get('qc_status')=='Dispatched')
        qc_pct=round((accepted+dispatched)/total_rolls*100) if total_rolls else 0
        dispatch_pct=round(dispatched/total_rolls*100) if total_rolls else 0

        stage_pcts=[100,warp_pct,rebeam_pct,fb_pct,weave_pct,qc_pct,dispatch_pct]

        conn.close()
        return jsonify({
            "order":clean(order),"subfos":cleans(subfos),
            "warp_lots":cleans(warp_lots),"rebeam_lots":cleans(rebeam_lots),
            "fabric_beams":cleans(fab_beams),"weaving_plans":cleans(plans),
            "rolls":cleans(rolls),"fabric_lots":cleans(fabric_lots),
            "yarn_consumption":cleans(yarn_cons),
            "loom_logs":cleans(loom_logs),
            "summary":{
                "overall_pct":weave_pct,"total_m_produced":round(produced,2),
                "total_m_planned":order_qty,"covered_qty":covered_qty,"balance_qty":balance_qty,
                "warp_lots_total":warp_total,"warp_lots_done":warp_done,
                "rebeam_lots_total":rebeam_total,"rebeam_lots_done":rebeam_done,
                "fabric_beams":fb_total,"total_rolls":total_rolls,
                "accepted":accepted,"rejected":rejected,"dispatched":dispatched,
                "fabric_lots_count":len(fabric_lots),
                "stage_pcts":stage_pcts,
            }
        })
    except Exception as e: return jsonify({"error":str(e)}),500
# ─────────────────────────────────────────────────────────────
# WARP
# ─────────────────────────────────────────────────────────────
@app.route('/warp/lots',methods=['GET','POST'])
def warp_lots():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            po_id=request.args.get('po_id'); status=request.args.get('status')
            q="""SELECT w.*,p.po_no,p.delivery_date,p.priority,f.spec_name,
                s.subfo_no AS subfo_label
                FROM trn_warp_lots w
                LEFT JOIN trn_production_orders p ON p.po_id=w.po_id
                LEFT JOIN mst_fabric_specs f ON f.spec_id=w.spec_id
                LEFT JOIN trn_sub_fos s ON s.subfo_id=w.subfo_id
                WHERE 1=1"""
            params=[]
            if po_id: q+=" AND w.po_id=%s"; params.append(po_id)
            if status: q+=" AND w.status=%s"; params.append(status)
            q+=" ORDER BY w.subfo_no,w.created_at"
            _exec(cur, q,params); return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        lot_no=next_no(cur,'WL','trn_warp_lots','lot_no')
        _exec(cur, """INSERT INTO trn_warp_lots
            (lot_no,po_id,po_no,subfo_id,subfo_no,spec_id,warp_yarn_id,
             planned_ends,planned_ends_this_beam,planned_length_m,planned_kg,status,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            lot_no,b.get('po_id') or None,b.get('po_no'),
            b.get('subfo_id') or None,b.get('subfo_no'),
            b.get('spec_id') or None,b.get('warp_yarn_id') or None,
            b.get('planned_ends'),b.get('planned_ends_this_beam'),
            b.get('planned_length_m'),b.get('planned_kg'),
            'Pending',b.get('created_by'))
        conn.commit(); conn.close(); return jsonify({"ok":True,"lot_no":lot_no})
    except Exception as e: return jsonify({"error":str(e)}),500



@app.route('/warp/lots/<int:id>',methods=['PUT','DELETE'])
def warp_lots_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE':
            # Get full lot info for reversal
            _exec(cur, "SELECT * FROM trn_warp_lots WHERE lot_id=%s",id)
            wl = row1(cur)
            if not wl: return jsonify({"error":"Warp lot not found"}),404
            if wl.get('status') == 'Consumed':
                return jsonify({"error":"Cannot delete — already consumed in rebeam. Delete the rebeam session first."}),400

            net = float(wl.get('net_weight_kg') or 0)
            planned = float(wl.get('planned_kg') or 0)
            warp_lot_no = wl.get('warp_lot_no')
            yarn_id = wl.get('warp_yarn_id')

            # 1. Reverse yarn stock (restore balance, remove consumed, restore reserved)
            if warp_lot_no and yarn_id and net > 0:
                _exec(cur, """UPDATE trn_yarn_stock SET
                    balance_kg  = balance_kg + %s,
                    consumed_kg = GREATEST(COALESCE(consumed_kg,0) - %s, 0),
                    reserved_kg = COALESCE(reserved_kg,0) + %s,
                    last_updated = NOW()
                    WHERE lot_no=%s AND yarn_id=%s""",
                    net, net, planned, warp_lot_no, yarn_id)
                conn.commit()

            # 2. Delete consumption records
            _exec(cur, """DELETE FROM trn_yarn_consumption
                WHERE po_id=%s AND subfo_id=%s AND lot_no=%s AND consume_type='WARP'""",
                wl.get('po_id'), wl.get('subfo_id'), warp_lot_no)
            conn.commit()

            # 3. Release physical beam
            if wl.get('beam_code'):
                _exec(cur, "UPDATE mst_beams SET status='Available' WHERE beam_code=%s",wl.get('beam_code'))

            # 4. Delete the warp lot
            _exec(cur, "DELETE FROM trn_warp_lots WHERE lot_id=%s",id)
            conn.commit()
        else:
            b=request.json or {}
            _exec(cur, "UPDATE trn_warp_lots SET status=%s,beam_code=%s,remarks=%s WHERE lot_id=%s",
                b.get('status'),b.get('beam_code'),b.get('remarks'),id)
            conn.commit()
        conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/batch_params',methods=['GET','POST','PUT'])
def warp_batch_params():
    """Round 1 — batch machine settings per Sub FO"""
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            subfo_id=request.args.get('subfo_id')
            if not subfo_id: return jsonify({"error":"subfo_id required"}),400
            _exec(cur, "SELECT * FROM trn_warp_batch_params WHERE subfo_id=%s",int(subfo_id))
            r=row1(cur); conn.close()
            return jsonify(clean(r) if r else {})
        b=request.json or {}
        subfo_id=b.get('subfo_id')
        if not subfo_id: return jsonify({"error":"subfo_id required"}),400
        _exec(cur, "SELECT param_id FROM trn_warp_batch_params WHERE subfo_id=%s",subfo_id)
        existing=cur.fetchone()
        if existing:
            _exec(cur, """UPDATE trn_warp_batch_params SET
                beam_brake=%s,meas_brake=%s,press_brake=%s,roll_brake=%s,
                nip_roll_press=%s,ring=%s,position=%s,
                creel_tension=%s,take_up_tension=%s,rpm=%s,oil_pct_pickup=%s,updated_at=NOW()
                WHERE subfo_id=%s""",
                b.get('beam_brake'),b.get('meas_brake'),b.get('press_brake'),b.get('roll_brake'),
                b.get('nip_roll_press'),b.get('ring'),b.get('position'),
                b.get('creel_tension'),b.get('take_up_tension'),b.get('rpm'),b.get('oil_pct_pickup'),subfo_id)
        else:
            _exec(cur, """INSERT INTO trn_warp_batch_params
                (subfo_id,subfo_no,po_id,beam_brake,meas_brake,press_brake,roll_brake,
                 nip_roll_press,ring,position,creel_tension,take_up_tension,rpm,oil_pct_pickup)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                subfo_id,b.get('subfo_no'),b.get('po_id'),
                b.get('beam_brake'),b.get('meas_brake'),b.get('press_brake'),b.get('roll_brake'),
                b.get('nip_roll_press'),b.get('ring'),b.get('position'),
                b.get('creel_tension'),b.get('take_up_tension'),b.get('rpm'),b.get('oil_pct_pickup'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/production',methods=['GET','POST'])
def warp_production():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            lot_id=request.args.get('lot_id')
            if lot_id:
                _exec(cur, """SELECT w.*,b.tare_weight_kg AS beam_tare,b.qr_code AS beam_qr
                    FROM trn_warp_lots w
                    LEFT JOIN mst_beams b ON b.beam_code=w.beam_code
                    WHERE w.lot_id=%s""",lot_id)
            else:
                _exec(cur, """SELECT w.*,b.tare_weight_kg AS beam_tare,p.po_no,p.delivery_date
                    FROM trn_warp_lots w
                    LEFT JOIN mst_beams b ON b.beam_code=w.beam_code
                    LEFT JOIN trn_production_orders p ON p.po_id=w.po_id
                    WHERE w.gross_weight_kg IS NOT NULL ORDER BY w.completed_at DESC""")
            return jsonify({"rows":cleans(rows(cur))})

        b=request.json or {}
        wl_id=b.get('warp_lot_id')
        gross=float(b.get('gross_weight_kg',0))
        tare=float(b.get('tare_weight_kg',0))

        # Fetch oil % from batch params (set once per Sub FO)
        oil_pct = None
        _exec(cur, "SELECT subfo_id FROM trn_warp_lots WHERE lot_id=%s", wl_id)
        _r = cur.fetchone()
        if _r and _r[0]:
            _exec(cur, "SELECT oil_pct_pickup FROM trn_warp_batch_params WHERE subfo_id=%s", _r[0])
            _bp = cur.fetchone()
            if _bp and _bp[0] is not None:
                oil_pct = float(_bp[0])

        # Net = gross − tare − oil weight
        wet_net = round(gross - tare, 3) if gross and tare else None
        if wet_net is not None and oil_pct:
            net = round(wet_net * (1 - oil_pct/100), 3)
        else:
            net = wet_net
        planned=float(b.get('planned_kg',0))
        loss=round(planned-net,3) if net and planned else None
        loss_pct=round((loss/planned)*100,2) if loss and planned else None

        # Round 2 fields
        beam_hard   = b.get('beam_hardness') or None
        breakages   = b.get('breakages') or None
        start_time  = b.get('start_time') or None
        end_time    = b.get('end_time') or None

        _exec(cur, """UPDATE trn_warp_lots SET
            beam_code=%s,tare_weight_kg=%s,gross_weight_kg=%s,
            net_weight_kg=%s,warping_loss_kg=%s,loss_pct=%s,
            actual_ends=%s,actual_length_m=%s,remarks=%s,
            oil_pct_pickup=%s,beam_hardness=%s,breakages=%s,
            start_time=%s,end_time=%s,
            status='Completed',completed_at=NOW()
            WHERE lot_id=%s""",
            b.get('beam_code'),tare,gross,net,loss,loss_pct,
            b.get('actual_ends'),b.get('actual_length_m'),b.get('remarks'),
            oil_pct,beam_hard,breakages,start_time,end_time,wl_id)

        if b.get('beam_code'):
            _exec(cur, "UPDATE mst_beams SET status='In Use' WHERE beam_code=%s",b.get('beam_code'))

        conn.commit()

        # Auto record warp yarn consumption
        _exec(cur, "SELECT * FROM trn_warp_lots WHERE lot_id=%s",wl_id)
        wl=row1(cur)
        if wl and net:
            record_yarn_consumption(
                cur,conn,
                wl.get('po_id'),wl.get('po_no'),
                wl.get('subfo_id'),wl.get('subfo_no'),
                wl.get('warp_yarn_id'),wl.get('warp_lot_no'),
                'WARP',
                wl.get('planned_kg'),net
            )
            # ── FIX 1: Deduct warp yarn from stock balance ──
            if wl.get('warp_lot_no'):
                _exec(cur, """
                    UPDATE trn_yarn_stock
                    SET balance_kg  = balance_kg - %s,
                        consumed_kg = COALESCE(consumed_kg,0) + %s,
                        reserved_kg = CASE
                            WHEN COALESCE(reserved_kg,0) >= %s
                            THEN reserved_kg - %s
                            ELSE 0
                        END,
                        last_updated = NOW()
                    WHERE lot_no = %s
                    AND balance_kg >= %s
                """,
                net, net,
                float(wl.get('planned_kg') or 0),
                float(wl.get('planned_kg') or 0),
                wl.get('warp_lot_no'),
                net)
                conn.commit()

        conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500
# ─────────────────────────────────────────────────────────────
# REBEAM — split entry per Sub FO set
# ─────────────────────────────────────────────────────────────
@app.route('/warp/rebeam_lots',methods=['GET'])
def rebeam_lots():
    try:
        conn=get_connection(); cur=conn.cursor()
        status=request.args.get('status')
        po_id=request.args.get('po_id')
        q="""SELECT r.*,p.po_no,f.spec_name,l.loom_no AS loom_label
            FROM trn_rebeam_lots r
            LEFT JOIN trn_production_orders p ON p.po_id=r.po_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=r.spec_id
            LEFT JOIN mst_looms l ON l.loom_id=r.loom_id WHERE 1=1"""
        params=[]
        if status: q+=" AND r.status=%s"; params.append(status)
        if po_id: q+=" AND r.po_id=%s"; params.append(int(po_id))
        q+=" ORDER BY r.created_at DESC"
        _exec(cur, q,params)
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/rebeam_lots/<int:id>/beams')
def rebeam_lot_beams(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT r.*,l.loom_no FROM trn_rebeam_lots r LEFT JOIN mst_looms l ON l.loom_id=r.loom_id WHERE r.rebeam_lot_id=%s",id)
        lot=row1(cur)
        _exec(cur, """SELECT w.*,m.beam_code AS mapped_beam FROM trn_rebeam_beam_map m
            JOIN trn_warp_lots w ON w.lot_id=m.warp_lot_id WHERE m.rebeam_lot_id=%s ORDER BY m.map_id""",id)
        beams=rows(cur)
        conn.close()
        return jsonify({"lot":clean(lot) if lot else {},"beams":cleans(beams)})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/rebeam_entry',methods=['GET','POST'])
def rebeam_entry():
    """
    GET: returns completed rebeam lots
    POST: one weaver beam per session — balance auto becomes backorder
    Fields: common (dia_taper,rpm,bs_tension,take_up_tension)
            per beam (traverse,diameter,hardness,start_time,end_time,breakage)
    Warp beams must all be scanned before entry allowed (enforced in frontend)
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT r.*,l.loom_no FROM trn_rebeam_lots r
                LEFT JOIN mst_looms l ON l.loom_id=r.loom_id
                ORDER BY r.completed_at DESC""")
            return jsonify({"rows":cleans(rows(cur))})

        b=request.json or {}
        subfo_id   = b.get('subfo_id')
        po_id      = b.get('po_id')
        po_no      = b.get('po_no')
        subfo_no   = b.get('subfo_no')
        spec_id    = b.get('spec_id')
        total_input_kg = float(b.get('total_input_kg',0))
        rebeam_date    = b.get('rebeam_date')
        operator       = b.get('operator')
        scanned_beams  = b.get('scanned_beams','')  # comma-separated beam codes

        # ── Common batch params ──
        dia_taper      = b.get('dia_taper')
        rpm            = b.get('rpm') or None
        bs_tension     = b.get('bs_tension') or None
        take_up_tension= b.get('take_up_tension') or None

        # ── Single weaver beam entry ──
        fabric_beam_code = b.get('fabric_beam_code')
        beamed_metres    = float(b.get('beamed_metres') or 0)
        tare             = float(b.get('tare_weight_kg') or 0)
        gross            = float(b.get('gross_weight_kg') or 0)
        net              = round(gross-tare,3) if gross and tare else None
        actual_len       = float(b.get('actual_length_m') or beamed_metres)

        # ── Per beam params ──
        traverse   = b.get('traverse')
        diameter   = b.get('diameter') or None
        hardness   = b.get('hardness') or None
        breakage   = b.get('breakage') or None
        start_time = b.get('start_time') or None
        end_time   = b.get('end_time') or None

        if not fabric_beam_code: return jsonify({"error":"Fabric beam required"}),400
        if beamed_metres <= 0:   return jsonify({"error":"Beamed metres must be > 0"}),400

        # Get warp beams for this sub FO
        _exec(cur, """SELECT lot_id,lot_no,beam_code,net_weight_kg,warp_yarn_id,warp_lot_no
            FROM trn_warp_lots WHERE subfo_id=%s AND status='Completed'""",subfo_id)
        warp_beams_set=rows(cur)
        if not warp_beams_set:
            return jsonify({"error":"No completed warp beams found for this Sub FO"}),400

        # ── Get current balance from sub FO ──
        _exec(cur, "SELECT planned_metres,COALESCE(beamed_metres,0) AS beamed_metres,COALESCE(balance_metres,planned_metres) AS balance_metres FROM trn_sub_fos WHERE subfo_id=%s",subfo_id)
        sf = cur.fetchone()
        if not sf: return jsonify({"error":"Sub FO not found"}),404
        planned_metres   = float(sf[0] or 0)
        prev_beamed      = float(sf[1] or 0)
        current_balance  = float(sf[2] or planned_metres)

        if beamed_metres > current_balance + 0.5:
            return jsonify({"error":f"Beamed metres {beamed_metres} exceeds balance {current_balance} m"}),400

        # ── Session number ──
        _exec(cur, "SELECT COALESCE(MAX(session_no),0)+1 FROM trn_rebeam_lots WHERE subfo_id=%s",subfo_id)
        session_no = cur.fetchone()[0]

        loss      = round(total_input_kg - net, 3) if net and total_input_kg else None
        loss_pct  = round((loss/total_input_kg)*100,2) if loss and total_input_kg else None

        # ── Create rebeam lot ──
        rl_no=next_no(cur,'RL','trn_rebeam_lots','rebeam_lot_no')
        _exec(cur, """INSERT INTO trn_rebeam_lots
            (rebeam_lot_no,po_id,po_no,subfo_id,subfo_no,spec_id,
             planned_length_m,warp_beams_count,
             fabric_beam_code,fabric_beam_tare,gross_weight_kg,net_weight_kg,
             total_input_kg,rebeam_loss_kg,loss_pct,
             actual_length_m,rebeam_date,operator,
             dia_taper,rpm,bs_tension,take_up_tension,
             traverse,diameter,hardness,breakage,
             start_time,end_time,
             beamed_metres,balance_metres,session_no,scanned_beams,
             status,completed_at)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW())""",
            rl_no,po_id,po_no,subfo_id,subfo_no,spec_id,
            beamed_metres,len(warp_beams_set),
            fabric_beam_code,tare,gross,net,
            total_input_kg,loss,loss_pct,
            actual_len,rebeam_date,operator,
            dia_taper,rpm,bs_tension,take_up_tension,
            traverse,diameter,hardness,breakage,
            start_time,end_time,
            beamed_metres,
            round(current_balance - beamed_metres, 2),
            session_no,scanned_beams,
            'Completed')
        conn.commit()
        _exec(cur, "SELECT lastval()"); rl_id=int(cur.fetchone()[0])

        # Map all warp beams to this rebeam lot
        for wb in warp_beams_set:
            _exec(cur, """INSERT INTO trn_rebeam_beam_map
    (rebeam_lot_id,warp_lot_id,beam_code,net_weight_kg,selected)
    VALUES(%s,%s,%s,%s,%s)""",
    rl_id,wb['lot_id'],wb.get('beam_code'),wb.get('net_weight_kg'),True)

        # Create fabric beam record
        fb_no=next_no(cur,'WB','trn_fabric_beams','fabric_beam_lot')
        _exec(cur, """INSERT INTO trn_fabric_beams
            (fabric_beam_lot,rebeam_lot_id,po_id,po_no,subfo_id,spec_id,
             beam_code,tare_weight_kg,gross_weight_kg,net_weight_kg,
             actual_length_m,status,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            fb_no,rl_id,po_id,po_no,subfo_id,spec_id,
            fabric_beam_code,tare,gross,net,actual_len,
            'Ready for Loom',b.get('created_by'))
        _exec(cur, "UPDATE mst_beams SET status='In Use' WHERE beam_code=%s",fabric_beam_code)
        conn.commit()

        # ── Update sub FO beamed + balance metres ──
        new_beamed  = round(prev_beamed + beamed_metres, 2)
        new_balance = round(planned_metres - new_beamed, 2)
        _exec(cur, """UPDATE trn_sub_fos SET
            beamed_metres=%s,
            balance_metres=%s,
            status=CASE WHEN %s <= 0 THEN 'Completed' ELSE status END
            WHERE subfo_id=%s""",
            new_beamed, new_balance, new_balance, subfo_id)
        conn.commit()

        # ── Mark warp beams Consumed only when balance = 0 ──
        if new_balance <= 0:
            for wb in warp_beams_set:
                _exec(cur, "UPDATE trn_warp_lots SET status='Consumed' WHERE lot_id=%s",wb['lot_id'])
                _exec(cur, "UPDATE mst_beams SET status='Available' WHERE beam_code=%s",wb.get('beam_code'))
            conn.commit()

        # Record rebeam yarn consumption
        for wb in warp_beams_set:
            wb_net = float(wb.get('net_weight_kg') or 0)
            if wb_net > 0:
                # Proportional to beamed metres
                ratio = beamed_metres / planned_metres if planned_metres > 0 else 1
                record_yarn_consumption(
                    cur, conn, po_id, po_no, subfo_id, subfo_no,
                    wb.get('warp_yarn_id'),
                    wb.get('warp_lot_no'),
                    'REBEAM',
                    round(wb_net * ratio, 3),
                    round(wb_net * ratio, 3),
                    rebeam_lot_id=rl_id,
                )

        conn.close()
        return jsonify({
            "ok":True,
            "rebeam_lot_no":rl_no,
            "fabric_beam_lot":fb_no,
            "beamed_metres":beamed_metres,
            "balance_metres":new_balance,
            "session_no":session_no,
            "is_complete": new_balance <= 0,
        })
    except Exception as e: return jsonify({"error":str(e)}),5004

@app.route('/warp/rebeam_lots/<int:id>/edit',methods=['PUT'])
def rebeam_lot_edit(id):
    """Edit rebeam session — recalc Sub FO + reverse consumption proportionally"""
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        # Get full old record for reversal
        _exec(cur, "SELECT * FROM trn_rebeam_lots WHERE rebeam_lot_id=%s",id)
        old_full = row1(cur)
        if not old_full: return jsonify({"error":"Rebeam lot not found"}),404
        old_subfo_id = old_full.get('subfo_id')
        old_beamed   = float(old_full.get('beamed_metres') or 0)
        old_po_id    = old_full.get('po_id')

        new_beamed = float(b.get('beamed_metres') or 0)
        gross = float(b.get('gross_weight_kg',0) or 0)
        tare  = float(b.get('tare_weight_kg',0) or 0)
        net   = round(gross-tare,3) if gross and tare else None
        total_input = float(b.get('total_input_kg',0) or 0)
        loss = round(total_input-net,3) if net is not None and total_input else None
        loss_pct = round((loss/total_input)*100,2) if loss is not None and total_input else None

        _exec(cur, """UPDATE trn_rebeam_lots SET
            fabric_beam_code=%s,fabric_beam_tare=%s,gross_weight_kg=%s,net_weight_kg=%s,
            total_input_kg=%s,rebeam_loss_kg=%s,loss_pct=%s,
            actual_length_m=%s,beamed_metres=%s,
            dia_taper=%s,rpm=%s,bs_tension=%s,take_up_tension=%s,
            traverse=%s,diameter=%s,hardness=%s,breakage=%s,
            start_time=%s,end_time=%s,operator=%s
            WHERE rebeam_lot_id=%s""",
            b.get('fabric_beam_code'),tare,gross,net,
            total_input,loss,loss_pct,
            b.get('actual_length_m') or new_beamed,new_beamed,
            b.get('dia_taper'),b.get('rpm') or None,
            b.get('bs_tension') or None,b.get('take_up_tension') or None,
            b.get('traverse'),b.get('diameter') or None,
            b.get('hardness') or None,b.get('breakage') or None,
            b.get('start_time') or None,b.get('end_time') or None,
            b.get('operator'),id)
        conn.commit()

        # Recalculate Sub FO beamed + balance
        if old_subfo_id:
            _exec(cur, "SELECT COALESCE(SUM(beamed_metres),0) FROM trn_rebeam_lots WHERE subfo_id=%s",old_subfo_id)
            total_beamed = float(cur.fetchone()[0] or 0)
            _exec(cur, "SELECT planned_metres FROM trn_sub_fos WHERE subfo_id=%s",old_subfo_id)
            r = cur.fetchone()
            planned = float(r[0] or 0) if r else 0
            new_balance = round(planned - total_beamed,2)
            _exec(cur, """UPDATE trn_sub_fos SET
                beamed_metres=%s, balance_metres=%s,
                status=CASE WHEN %s<=0 THEN 'Completed' ELSE 'Yarn Reserved' END
                WHERE subfo_id=%s""",
                total_beamed,new_balance,new_balance,old_subfo_id)
            conn.commit()

        # Update linked fabric beam
        _exec(cur, """UPDATE trn_fabric_beams SET
            beam_code=%s,tare_weight_kg=%s,gross_weight_kg=%s,net_weight_kg=%s,
            actual_length_m=%s
            WHERE rebeam_lot_id=%s""",
            b.get('fabric_beam_code'),tare,gross,net,
            b.get('actual_length_m') or new_beamed,id)
        conn.commit()

        # ── Rebuild REBEAM consumption proportionally to new beamed_metres ──
        if old_subfo_id and old_po_id:
            # Delete old rebeam consumption rows for this rebeam_lot
            _exec(cur, "DELETE FROM trn_yarn_consumption WHERE rebeam_lot_id=%s AND consume_type='REBEAM'",id)
            conn.commit()
            # Recreate proportional consumption from warp beams in this Sub FO
            _exec(cur, """SELECT planned_metres FROM trn_sub_fos WHERE subfo_id=%s""",old_subfo_id)
            sf_r = cur.fetchone()
            planned_m = float(sf_r[0] or 0) if sf_r else 0
            _exec(cur, """SELECT lot_id,warp_lot_no,warp_yarn_id,net_weight_kg
                FROM trn_warp_lots WHERE subfo_id=%s AND status IN ('Completed','Consumed')""",old_subfo_id)
            for wb in rows(cur):
                wb_net = float(wb.get('net_weight_kg') or 0)
                if wb_net > 0 and planned_m > 0:
                    ratio = new_beamed / planned_m
                    record_yarn_consumption(
                        cur, conn, old_po_id, old_full.get('po_no'),
                        old_subfo_id, old_full.get('subfo_no'),
                        wb.get('warp_yarn_id'), wb.get('warp_lot_no'),
                        'REBEAM',
                        round(wb_net*ratio,3), round(wb_net*ratio,3),
                        rebeam_lot_id=id,
                    )

        conn.close()
        return jsonify({"ok":True,"net_weight_kg":net,"loss_pct":loss_pct})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/rebeam_lots/<int:id>',methods=['DELETE'])
def rebeam_lot_delete(id):
    """Hard delete rebeam session with full reversal:
       - Restore Sub FO beamed/balance
       - Revert warp beams from Consumed → Completed if last session
       - Delete linked fabric beam + release physical beam
       - Delete REBEAM consumption records
       - Block if fabric beam is On Loom"""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT * FROM trn_rebeam_lots WHERE rebeam_lot_id=%s",id)
        rl = row1(cur)
        if not rl: return jsonify({"error":"Rebeam lot not found"}),404

        # Block if linked fabric beam is on loom
        _exec(cur, "SELECT status FROM trn_fabric_beams WHERE rebeam_lot_id=%s",id)
        fb_r = cur.fetchone()
        if fb_r and fb_r[0] in ('On Loom','Completed'):
            return jsonify({"error":f"Cannot delete — weaver beam is {fb_r[0]}. Remove from loom first."}),400

        subfo_id = rl.get('subfo_id')
        beamed   = float(rl.get('beamed_metres') or 0)
        fab_beam_code = rl.get('fabric_beam_code')

        # 1. Delete fabric beam record + release physical beam
        if fab_beam_code:
            _exec(cur, "UPDATE mst_beams SET status='Available' WHERE beam_code=%s",fab_beam_code)
        _exec(cur, "DELETE FROM trn_fabric_beams WHERE rebeam_lot_id=%s",id)

        # 2. Delete warp-beam map
        _exec(cur, "DELETE FROM trn_rebeam_beam_map WHERE rebeam_lot_id=%s",id)

        # 3. Delete REBEAM consumption records
        _exec(cur, "DELETE FROM trn_yarn_consumption WHERE rebeam_lot_id=%s",id)

        # 4. Delete the rebeam lot itself
        _exec(cur, "DELETE FROM trn_rebeam_lots WHERE rebeam_lot_id=%s",id)
        conn.commit()

        # 5. Recalculate Sub FO beamed/balance
        if subfo_id:
            _exec(cur, "SELECT COALESCE(SUM(beamed_metres),0) FROM trn_rebeam_lots WHERE subfo_id=%s",subfo_id)
            total_beamed = float(cur.fetchone()[0] or 0)
            _exec(cur, "SELECT planned_metres FROM trn_sub_fos WHERE subfo_id=%s",subfo_id)
            sf_r = cur.fetchone()
            planned = float(sf_r[0] or 0) if sf_r else 0
            new_balance = round(planned - total_beamed,2)
            _exec(cur, """UPDATE trn_sub_fos SET
                beamed_metres=%s, balance_metres=%s,
                status=CASE WHEN %s<=0 THEN 'Completed' ELSE 'Yarn Reserved' END
                WHERE subfo_id=%s""",
                total_beamed,new_balance,new_balance,subfo_id)
            conn.commit()

            # 6. If no sessions remain, revert warp beams Consumed → Completed
            _exec(cur, "SELECT COUNT(*) FROM trn_rebeam_lots WHERE subfo_id=%s",subfo_id)
            remaining_sessions = int(cur.fetchone()[0] or 0)
            if remaining_sessions == 0:
                _exec(cur, """UPDATE trn_warp_lots SET status='Completed'
                    WHERE subfo_id=%s AND status='Consumed'""",subfo_id)
                conn.commit()

        conn.close()
        return jsonify({"ok":True,"subfo_balance_restored":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/warp/fabric_beams',methods=['GET'])
def fabric_beams():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT b.*,p.po_no AS order_no,p.delivery_date
            FROM trn_fabric_beams b
            LEFT JOIN trn_production_orders p ON p.po_id=b.po_id
            ORDER BY b.created_at DESC""")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# FABRIC / WEAVING — loom assigned here, no weft
# ─────────────────────────────────────────────────────────────
@app.route('/fabric/weaving_plans',methods=['GET','POST'])
def weaving_plans():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
         _exec(cur, """SELECT p.*,l.loom_no,
          COALESCE(p.spec_id, fb.spec_id) AS spec_id,
          fs.fabric_width_inch,
          fs.picks_per_inch
          FROM trn_weaving_plans p
          LEFT JOIN mst_looms l ON l.loom_id=p.loom_id
          LEFT JOIN trn_fabric_beams fb ON fb.fabric_beam_lot=p.fabric_beam_lot
          LEFT JOIN mst_fabric_specs fs ON fs.spec_id=COALESCE(p.spec_id, fb.spec_id)
          ORDER BY p.created_at DESC""")
         return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        plan_no=next_no(cur,'WP','trn_weaving_plans','plan_no')

        # Check if loom already has a running plan
        if b.get('loom_id'):
            _exec(cur, "SELECT plan_id,plan_no FROM trn_weaving_plans WHERE loom_id=%s AND status='Running'",b['loom_id'])
            running=row1(cur)
            if running:
                return jsonify({
                    "error":f"Loom has running plan {running['plan_no']} — close it first",
                    "running_plan":clean(running)
                }),400

        _exec(cur, """INSERT INTO trn_weaving_plans
            (plan_no,fabric_beam_id,fabric_beam_lot,po_id,po_no,subfo_id,subfo_no,
             spec_id,loom_id,loom_no,planned_metres,start_date,status,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            plan_no,b.get('fabric_beam_id') or None,b.get('fabric_beam_lot'),
            b.get('po_id') or None,b.get('po_no'),
            b.get('subfo_id') or None,b.get('subfo_no'),
            b.get('spec_id') or None,b.get('loom_id') or None,b.get('loom_no'),
            b.get('planned_metres'),b.get('start_date'),
            'Running' if b.get('loom_id') else 'Pending',b.get('created_by'))

        # Update fabric beam status
        if b.get('fabric_beam_lot'):
            _exec(cur, "UPDATE trn_fabric_beams SET status='On Loom' WHERE fabric_beam_lot=%s",b['fabric_beam_lot'])

        conn.commit(); conn.close(); return jsonify({"ok":True,"plan_no":plan_no})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/weaving_plans/<int:id>',methods=['PUT','DELETE'])
def weaving_plans_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM trn_weaving_plans WHERE plan_id=%s",id)
        else:
            b=request.json or {}
            if b.get('status')=='Completed':
                _exec(cur, """UPDATE trn_weaving_plans SET
                    loom_id=%s,planned_metres=%s,status=%s,remarks=%s,end_datetime=NOW()
                    WHERE plan_id=%s""",
                    b.get('loom_id') or None,b.get('planned_metres'),
                    b.get('status'),b.get('remarks'),id)
            else:
                _exec(cur, """UPDATE trn_weaving_plans SET
                    loom_id=%s,planned_metres=%s,status=%s,remarks=%s WHERE plan_id=%s""",
                    b.get('loom_id') or None,b.get('planned_metres'),
                    b.get('status'),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/loom_log',methods=['GET','POST'])
def loom_log():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT l.*,p.plan_no,lm.loom_no FROM trn_loom_daily_log l
                LEFT JOIN trn_weaving_plans p ON p.plan_id=l.plan_id
                LEFT JOIN mst_looms lm ON lm.loom_id=l.loom_id
                ORDER BY l.log_date DESC,l.created_at DESC""")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        water=None
        if b.get('meter_end') and b.get('meter_start'):
            water=round(float(b['meter_end'])-float(b['meter_start']),2)
        _exec(cur, """INSERT INTO trn_loom_daily_log
            (plan_id,plan_no,loom_id,log_date,shift,metres_produced,
             weft_cones_used,weft_kg_used,meter_start,meter_end,water_litres_used,
             downtime_mins,downtime_reason,operator,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            b.get('plan_id') or None,b.get('plan_no'),b.get('loom_id') or None,
            b.get('log_date'),b.get('shift','A'),b.get('metres_produced'),
            b.get('weft_cones_used'),b.get('weft_kg_used'),
            b.get('meter_start'),b.get('meter_end'),water or b.get('water_litres_used'),
            b.get('downtime_mins',0),b.get('downtime_reason'),b.get('operator'),b.get('created_by'))
        if b.get('plan_id') and b.get('metres_produced'):
            _exec(cur, "UPDATE trn_weaving_plans SET produced_m=COALESCE(produced_m,0)+%s WHERE plan_id=%s",
                float(b['metres_produced']),b['plan_id'])
        conn.commit()

        # Auto-close plan if cumulative loom log metres >= planned
        auto_closed = False
        if b.get('plan_id'):
            try:
                auto_closed = auto_close_plan_if_complete(cur, conn, int(b['plan_id']))
            except: pass

        conn.close()
        return jsonify({"ok":True,"plan_auto_closed":auto_closed})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/loom_log/<int:id>',methods=['PUT'])
def loom_log_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        _exec(cur, """UPDATE trn_loom_daily_log SET
            log_date=%s,shift=%s,metres_produced=%s,downtime_mins=%s,downtime_reason=%s,operator=%s
            WHERE log_id=%s""",
            b.get('log_date'),b.get('shift'),b.get('metres_produced'),
            b.get('downtime_mins',0),b.get('downtime_reason'),b.get('operator'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/roll_cut',methods=['GET','POST'])
def roll_cut():
    """
    Roll cut — weft lot assigned HERE.
    Auto creates/updates fabric lot (trn_fabric_lots) on save.
    Fabric lot = unique warp_lot + weft_lot combination per PO.
    """
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT r.*,p.plan_no,l.loom_no,
                wp.po_no,wp.subfo_id,
                fl.fabric_lot_no
                FROM trn_roll_cut r
                LEFT JOIN trn_weaving_plans wp ON wp.plan_id=r.plan_id
                LEFT JOIN mst_looms l ON l.loom_id=r.loom_id
                LEFT JOIN trn_weaving_plans p ON p.plan_id=r.plan_id
                LEFT JOIN trn_fabric_lots fl ON fl.fabric_lot_id=r.fabric_lot_id
                ORDER BY r.cut_date DESC""")
            return jsonify({"rows":cleans(rows(cur))})

        b=request.json or {}
        roll_no=b.get('roll_no') or next_no(cur,'RC','trn_roll_cut','roll_no')
        plan_id=b.get('plan_id')
        weft_lot_no=b.get('weft_lot_no')
        roll_metres=float(b.get('roll_metres',0) or 0)

        # Get plan + warp lot info for fabric lot creation
        warp_lot_no=None; po_id=None; po_no=None; subfo_id=None; weft_yarn_id=None
        weft_kg_used=None

        if plan_id:
            _exec(cur, """SELECT wp.*,fb.beam_code AS fabric_beam_code,
                wl.warp_lot_no,
                fs.picks_per_inch,
                fs.fabric_width_inch,
                fs.weft_yarn_id
                FROM trn_weaving_plans wp
                LEFT JOIN trn_fabric_beams fb ON fb.fabric_beam_lot=wp.fabric_beam_lot
                LEFT JOIN trn_rebeam_lots rl ON rl.rebeam_lot_id=fb.rebeam_lot_id
                LEFT JOIN trn_rebeam_beam_map rbm ON rbm.rebeam_lot_id=rl.rebeam_lot_id
                LEFT JOIN trn_warp_lots wl ON wl.lot_id=rbm.warp_lot_id
                LEFT JOIN mst_fabric_specs fs ON fs.spec_id=wp.spec_id
                WHERE wp.plan_id=%s""",plan_id)
            plan_detail=row1(cur)
            if plan_detail:
                po_id=plan_detail.get('po_id')
                po_no=plan_detail.get('po_no')
                subfo_id=plan_detail.get('subfo_id')
                warp_lot_no=plan_detail.get('warp_lot_no')
                weft_yarn_id=plan_detail.get('weft_yarn_id')
                # Calculate weft kg used — PPI formula
                ppi=float(plan_detail.get('picks_per_inch') or 0)
                width_inch=float(plan_detail.get('fabric_width_inch') or 0)
                if ppi and width_inch and roll_metres:
                    weft_kpm=(ppi*width_inch*75)/9000000
                    weft_kg_used=round(weft_kpm*roll_metres,3)

        # ── Auto create / update fabric lot ──
        fabric_lot_id=None
        if warp_lot_no and weft_lot_no and po_id:
            _exec(cur, """SELECT fabric_lot_id FROM trn_fabric_lots
                WHERE po_id=%s AND warp_lot_no=%s AND weft_lot_no=%s""",
                po_id,warp_lot_no,weft_lot_no)
            fl=cur.fetchone()
            if fl:
                fabric_lot_id=fl[0]
                _exec(cur, """UPDATE trn_fabric_lots SET
                    total_metres=total_metres+%s,
                    total_rolls=total_rolls+1,
                    updated_at=NOW()
                    WHERE fabric_lot_id=%s""",roll_metres,fabric_lot_id)
            else:
                fl_no=next_no(cur,'FL','trn_fabric_lots','fabric_lot_no')
                _exec(cur, """INSERT INTO trn_fabric_lots
                    (fabric_lot_no,po_id,po_no,warp_lot_no,weft_lot_no,
                     total_metres,total_rolls,status)
                    VALUES(%s,%s,%s,%s,%s,%s,1,'In Store')""",
                    fl_no,po_id,po_no,warp_lot_no,weft_lot_no,roll_metres)
                conn.commit()
                _exec(cur, "SELECT lastval()"); fabric_lot_id=int(cur.fetchone()[0])
            conn.commit()

        # Insert roll cut
        _exec(cur, """INSERT INTO trn_roll_cut
            (roll_no,plan_id,plan_no,loom_id,cut_date,roll_metres,wet_weight_kg,
             weft_lot_no,weft_kg_used,fabric_lot_id,subfo_id,remarks,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            roll_no,plan_id,b.get('plan_no'),b.get('loom_id') or None,
            b.get('cut_date'),roll_metres,b.get('wet_weight_kg'),
            weft_lot_no,weft_kg_used,fabric_lot_id,subfo_id,
            b.get('remarks'),b.get('created_by'))
        conn.commit()

        # Auto reduce weft stock + record weft consumption
        if weft_lot_no and weft_kg_used and weft_kg_used>0:
            _exec(cur, """UPDATE trn_yarn_stock SET
                balance_kg=balance_kg-%s,last_updated=NOW()
                WHERE lot_no=%s AND balance_kg>=%s""",
                weft_kg_used,weft_lot_no,weft_kg_used)

            # Get planned weft kg from BOM
            planned_weft_kg = None
            if plan_detail and plan_detail.get('picks_per_inch') and plan_detail.get('fabric_width_inch'):
                ppi   = float(plan_detail.get('picks_per_inch') or 0)
                width = float(plan_detail.get('fabric_width_inch') or 0)
                if ppi and width:
                    planned_weft_kg = round((ppi * width * 75) / 9000000 * roll_metres, 3)

            # Get subfo_no
            subfo_no_weft = None
            if subfo_id:
                _exec(cur, "SELECT subfo_no FROM trn_sub_fos WHERE subfo_id=%s", subfo_id)
                sfo = cur.fetchone()
                subfo_no_weft = sfo[0] if sfo else None

            record_yarn_consumption(
                cur, conn, po_id, po_no, subfo_id, subfo_no_weft,
                weft_yarn_id, weft_lot_no,
                'WEFT',
                planned_weft_kg,
                weft_kg_used,
                plan_id=plan_id
            )

        # Auto-close plan if total rolled metres >= planned
        auto_closed = False
        if plan_id:
            try:
                auto_closed = auto_close_plan_if_complete(cur, conn, int(plan_id))
            except: pass

        conn.close()
        return jsonify({"ok":True,"roll_no":roll_no,"fabric_lot_id":fabric_lot_id,"plan_auto_closed":auto_closed})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/roll_cut/<int:id>',methods=['PUT'])
def roll_cut_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        _exec(cur, """UPDATE trn_roll_cut SET
            roll_metres=%s,wet_weight_kg=%s,remarks=%s,qc_status=%s
            WHERE cut_id=%s""",
            b.get('roll_metres'),b.get('wet_weight_kg'),
            b.get('remarks'),b.get('qc_status','Pending QC'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/fabric/loom_floor')
def loom_floor():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT l.loom_id,l.loom_no,l.status AS loom_status,
            wp.plan_id,wp.plan_no,po.po_no,fs.spec_name,fs.spec_id,
            wp.fabric_beam_lot,
            sf.subfo_no,
            COALESCE((SELECT SUM(ll.metres_produced) FROM trn_loom_daily_log ll
                WHERE ll.plan_id=wp.plan_id AND ll.log_date=CURRENT_DATE),0) AS metres_today,
            wp.produced_m,wp.planned_metres,
            (po.delivery_date::date - CURRENT_DATE) AS days_left
            FROM mst_looms l
            LEFT JOIN trn_weaving_plans wp ON wp.loom_id=l.loom_id AND wp.status='Running'
            LEFT JOIN trn_production_orders po ON po.po_id=wp.po_id
            LEFT JOIN mst_fabric_specs fs ON fs.spec_id=wp.spec_id
            LEFT JOIN trn_sub_fos sf ON sf.subfo_id=wp.subfo_id
            ORDER BY l.loom_no""")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/fabric/loom_log/today_summary')
def loom_log_today():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT l.plan_id,p.plan_no,p.loom_id,SUM(l.metres_produced) AS metres_today
            FROM trn_loom_daily_log l JOIN trn_weaving_plans p ON p.plan_id=l.plan_id
            WHERE l.log_date=CURRENT_DATE
            GROUP BY l.plan_id,p.plan_no,p.loom_id""")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

# ─────────────────────────────────────────────────────────────
# FABRIC LOTS — customer facing
# ─────────────────────────────────────────────────────────────
@app.route('/fabric/lots')
def fabric_lots():
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')
        q="""SELECT fl.*,p.po_no AS order_no,c.customer_name
            FROM trn_fabric_lots fl
            LEFT JOIN trn_production_orders p ON p.po_id=fl.po_id
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            WHERE 1=1"""
        params=[]
        if po_id: q+=" AND fl.po_id=%s"; params.append(int(po_id))
        q+=" ORDER BY fl.fabric_lot_no"
        _exec(cur, q,params)
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/fabric/lots/<int:id>',methods=['PUT'])
def fabric_lots_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        _exec(cur, "UPDATE trn_fabric_lots SET status=%s,updated_at=NOW() WHERE fabric_lot_id=%s",
            b.get('status'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# QC
# ─────────────────────────────────────────────────────────────
@app.route('/qc/inspections',methods=['GET','POST'])
def qc_inspections():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """
                SELECT
                    q.*,
                    r.roll_no,
                    r.roll_metres,
                    r.wet_weight_kg,
                    r.qc_status      AS roll_qc_status,
                    r.cut_date,
                    wp.po_no,
                    wp.loom_no,
                    fl.fabric_lot_no,
                    fl.warp_lot_no,
                    fl.weft_lot_no
                FROM trn_qc_inspections q
                LEFT JOIN trn_roll_cut r       ON r.cut_id = q.roll_id
                LEFT JOIN trn_weaving_plans wp ON wp.plan_id = r.plan_id
                LEFT JOIN trn_fabric_lots fl   ON fl.fabric_lot_id = r.fabric_lot_id
                ORDER BY q.qc_date DESC, q.qc_id DESC
            """)
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        # Auto-fetch roll_no if roll_id provided but roll_no missing
        roll_no = b.get('roll_no')
        roll_id = b.get('roll_id') or None
        if roll_id and not roll_no:
            _exec(cur, "SELECT roll_no FROM trn_roll_cut WHERE cut_id=%s", roll_id)
            rr = cur.fetchone()
            if rr: roll_no = rr[0]

        _exec(cur, """INSERT INTO trn_qc_inspections
            (roll_id,roll_no,qc_date,result,actual_gsm,defect_type,defect_metres,inspector,remarks,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            roll_id, roll_no, b.get('qc_date'), b.get('result','Accept'),
            b.get('actual_gsm'),b.get('defect_type'),b.get('defect_metres',0),
            b.get('inspector'),b.get('remarks'),b.get('created_by'))
        if b.get('roll_id'):
            result = b.get('result','Accept')
            if result == 'Accept':
                roll_status = 'In-store'
            elif result == 'Reject':
                roll_status = 'Rejected'
            else:
                roll_status = 'Second quality'   # Second quality stays in store but flagged
            _exec(cur, "UPDATE trn_roll_cut SET qc_status=%s WHERE cut_id=%s", roll_status, b['roll_id'])
            # Update fabric lot — QC Passed only if Accept, shortage flag if any Reject
            if result == 'Accept':
                _exec(cur, """
                    UPDATE trn_fabric_lots SET status='QC Passed', updated_at=NOW()
                    WHERE fabric_lot_id=(SELECT fabric_lot_id FROM trn_roll_cut WHERE cut_id=%s)
                    AND NOT EXISTS(
                        SELECT 1 FROM trn_roll_cut rc2
                        JOIN trn_fabric_lots fl ON fl.fabric_lot_id=rc2.fabric_lot_id
                        WHERE rc2.fabric_lot_id=(SELECT fabric_lot_id FROM trn_roll_cut WHERE cut_id=%s)
                        AND rc2.qc_status NOT IN ('In-store','Dispatched')
                        AND rc2.cut_id != %s
                    )
                """, b['roll_id'], b['roll_id'], b['roll_id'])
            elif result == 'Reject':
                # Flag fabric lot as having shortage
                _exec(cur, """
                    UPDATE trn_fabric_lots SET status='Shortage', updated_at=NOW()
                    WHERE fabric_lot_id=(SELECT fabric_lot_id FROM trn_roll_cut WHERE cut_id=%s)
                """, b['roll_id'])
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/qc/fabric_store')
def fabric_store():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """
            SELECT
                r.cut_id,
                r.roll_no,
                r.roll_metres,
                r.wet_weight_kg                     AS roll_weight_kg,
                r.wet_weight_kg,
                r.cut_date,
                r.qc_status,
                r.weft_lot_no,
                r.fabric_lot_id,
                r.subfo_id,
                wp.po_no,
                wp.po_id,
                wp.loom_no,
                q.result                            AS qc_result,
                q.actual_gsm,
                q.defect_type,
                q.defect_metres,
                q.inspector,
                q.qc_date                           AS inspection_date,
                fl.fabric_lot_no,
                fl.warp_lot_no,
                fl.weft_lot_no                      AS fabric_weft_lot,
                fl.weft_lot_no                      AS dyeing_lot_no,
                s.subfo_no,
                c.customer_name,
                CASE
                    WHEN r.qc_status = 'Dispatched' THEN 'Dispatched'
                    WHEN q.result = 'Reject'         THEN 'Rejected'
                    WHEN q.result = 'Second quality' THEN 'Second quality'
                    WHEN q.result = 'Accept'         THEN 'In-store'
                    ELSE r.qc_status
                END                                 AS status
            FROM trn_roll_cut r
            LEFT JOIN trn_weaving_plans wp    ON wp.plan_id       = r.plan_id
            LEFT JOIN trn_qc_inspections q    ON q.roll_id        = r.cut_id
            LEFT JOIN trn_fabric_lots fl      ON fl.fabric_lot_id = r.fabric_lot_id
            LEFT JOIN trn_production_orders p ON p.po_id          = wp.po_id
            LEFT JOIN mst_customers c         ON c.customer_id    = p.customer_id
            LEFT JOIN trn_sub_fos s           ON s.subfo_id       = r.subfo_id
            WHERE r.qc_status IN ('In-store','Dispatched','Pending QC','Rejected')
               OR q.result IN ('Reject','Second quality')
            ORDER BY fl.weft_lot_no, r.cut_date DESC, r.cut_id DESC
        """)
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e:
        print(f"fabric_store error: {e}")
        return jsonify({"rows":[],"error":str(e)})

# ─────────────────────────────────────────────────────────────
# REPORTS / DASHBOARD
# ─────────────────────────────────────────────────────────────
@app.route('/reports/dashboard')
def reports_dashboard():
    try:
        conn=get_connection(); cur=conn.cursor()
        ms=get_mill_settings(cur)
        def safe(q,d=0):
            try: _exec(cur, q); r=cur.fetchone(); return r[0] if r else d
            except: return d
        ms['active_orders']=safe("SELECT COUNT(*) FROM trn_production_orders WHERE status IN ('Confirmed','Running','Active')")
        ms['looms_running']=safe("SELECT COUNT(*) FROM trn_weaving_plans WHERE status='Running'")
        ms['metres_today']=safe("SELECT COALESCE(SUM(metres_produced),0) FROM trn_loom_daily_log WHERE log_date=CURRENT_DATE")
        ms['rolls_pending_qc']=safe("SELECT COUNT(*) FROM trn_roll_cut WHERE qc_status='Pending QC'")
        ms['yarn_lots_count']=safe("SELECT COUNT(*) FROM trn_yarn_stock WHERE balance_kg>0")
        ms['warp_lots_pending']=safe("SELECT COUNT(*) FROM trn_warp_lots WHERE status='Pending'")
        ms['rebeam_pending']=safe("SELECT COUNT(*) FROM trn_sub_fos WHERE status='Yarn Reserved' AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=trn_sub_fos.subfo_id AND w.status!='Completed')=0 AND (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.subfo_id=trn_sub_fos.subfo_id)>0")
        ms['fabric_beams_ready']=safe("SELECT COUNT(*) FROM trn_fabric_beams WHERE status='Ready for Loom'")
        ms['fabric_lots_count']=safe("SELECT COUNT(*) FROM trn_fabric_lots")
        conn.close(); return jsonify(ms)
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/reports/production')
def reports_production():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT p.*,c.customer_name,f.spec_name,
            COALESCE((SELECT SUM(wp.produced_m) FROM trn_weaving_plans wp WHERE wp.po_id=p.po_id),0) AS produced_m,
            (SELECT COUNT(*) FROM trn_sub_fos s WHERE s.po_id=p.po_id) AS subfo_count,
            (SELECT COUNT(*) FROM trn_warp_lots w WHERE w.po_id=p.po_id) AS warp_lot_count,
            (SELECT COUNT(*) FROM trn_fabric_lots fl WHERE fl.po_id=p.po_id) AS fabric_lot_count
            FROM trn_production_orders p
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id
            ORDER BY p.created_at DESC""")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/reports/yarn_summary')
def reports_yarn():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT y.yarn_count,y.yarn_name,COUNT(s.stock_id) AS lots,
            COALESCE(SUM(s.balance_kg),0) AS total_kg,
            COALESCE(SUM(s.reserved_kg),0) AS reserved_kg,
            COALESCE(SUM(s.balance_kg)-SUM(s.reserved_kg),0) AS free_kg,
            COALESCE(SUM(s.balance_kg*s.purchase_rate),0) AS value_rs
            FROM mst_yarn y LEFT JOIN trn_yarn_stock s ON s.yarn_id=y.yarn_id
            GROUP BY y.yarn_id,y.yarn_count,y.yarn_name ORDER BY y.yarn_count""")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

# ─────────────────────────────────────────────────────────────
# ADMIN
# ─────────────────────────────────────────────────────────────
@app.route('/admin/users',methods=['GET','POST'])
def admin_users():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT u.*,r.role_name FROM mst_users u LEFT JOIN mst_roles r ON r.role_id=u.role_id ORDER BY u.username")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        if not b.get('password'): return jsonify({"error":"Password required"}),400
        pwd=hashlib.sha256(b['password'].encode()).hexdigest()
        _exec(cur, "INSERT INTO mst_users(username,password_hash,full_name,role_id) VALUES(%s,%s,%s,%s)",
            b.get('username'),pwd,b.get('full_name'),b.get('role_id') or None)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/admin/users/<int:id>',methods=['PUT'])
def admin_users_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        _exec(cur, "UPDATE mst_users SET full_name=%s,role_id=%s WHERE user_id=%s",b.get('full_name'),b.get('role_id') or None,id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/admin/users/<int:id>/toggle',methods=['POST'])
def admin_users_toggle(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "UPDATE mst_users SET is_active = NOT is_active WHERE user_id=%s",id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/admin/users/<int:id>/password',methods=['POST'])
def admin_users_pwd(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        b=request.json or {}
        pwd=hashlib.sha256(b['password'].encode()).hexdigest()
        _exec(cur, "UPDATE mst_users SET password_hash=%s WHERE user_id=%s",pwd,id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/admin/users/<int:id>/access',methods=['GET','POST'])
def admin_users_access(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT * FROM mst_page_access WHERE user_id=%s",id)
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        _exec(cur, "DELETE FROM mst_page_access WHERE user_id=%s",id)
        for item in b.get('access',[]):
            _exec(cur, "INSERT INTO mst_page_access(user_id,page_key,can_view,can_create,can_edit,can_delete) VALUES(%s,%s,%s,%s,%s,%s)",
                id,item['page_key'],item.get('can_view',False),item.get('can_create',False),item.get('can_edit',False),item.get('can_delete',False))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/admin/roles')
def admin_roles():
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT r.*,(SELECT COUNT(*) FROM mst_users u WHERE u.role_id=r.role_id) AS user_count FROM mst_roles r ORDER BY role_name")
        return jsonify({"rows":cleans(rows(cur))})
    except Exception as e: return jsonify({"error":str(e)}),500

# ─────────────────────────────────────────────────────────────
# COSTING
# ─────────────────────────────────────────────────────────────
@app.route('/costing/overhead',methods=['GET','POST'])
def costing_overhead():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, "SELECT * FROM mst_overhead ORDER BY month_year DESC")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        total=sum(float(b.get(k,0) or 0) for k in ['rent','management_salary','qc_salary','maintenance_salary','general_power','general_water','other_fixed'])
        rate=round(total/float(b.get('actual_metres',1) or 1),4)
        _exec(cur, """INSERT INTO mst_overhead(month_year,rent,management_salary,qc_salary,maintenance_salary,general_power,general_water,other_fixed,actual_metres,overhead_rate_per_metre,status,remarks)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            b.get('month_year'),float(b.get('rent',0) or 0),float(b.get('management_salary',0) or 0),
            float(b.get('qc_salary',0) or 0),float(b.get('maintenance_salary',0) or 0),
            float(b.get('general_power',0) or 0),float(b.get('general_water',0) or 0),
            float(b.get('other_fixed',0) or 0),float(b.get('actual_metres',0) or 0),
            rate,b.get('status','Open'),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/costing/overhead/<int:id>',methods=['PUT','DELETE'])
def costing_overhead_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE': _exec(cur, "DELETE FROM mst_overhead WHERE overhead_id=%s",id)
        else:
            b=request.json or {}
            _exec(cur, "UPDATE mst_overhead SET month_year=%s,status=%s,remarks=%s WHERE overhead_id=%s",
                b.get('month_year'),b.get('status'),b.get('remarks'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500



# scan/any alias already handled by /scan/beam but adding explicit route
@app.route('/scan/any')
def scan_any_alias():
    return scan_beam()

@app.route('/master/bom',methods=['GET','POST'])
def master_bom():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            spec_id=request.args.get('spec_id')
            if spec_id:
                _exec(cur, """SELECT h.*,f.spec_name,
                    (SELECT COUNT(*) FROM mst_bom_lines l WHERE l.bom_id=h.bom_id) AS line_count
                    FROM mst_bom_header h
                    LEFT JOIN mst_fabric_specs f ON f.spec_id=h.spec_id
                    WHERE h.spec_id=%s ORDER BY h.is_default DESC,h.bom_name""",int(spec_id))
            else:
                _exec(cur, """SELECT h.*,f.spec_name,
                    (SELECT COUNT(*) FROM mst_bom_lines l WHERE l.bom_id=h.bom_id) AS line_count
                    FROM mst_bom_header h
                    LEFT JOIN mst_fabric_specs f ON f.spec_id=h.spec_id
                    WHERE h.status='Active' ORDER BY f.spec_name,h.is_default DESC""")
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        if not b.get('spec_id'): return jsonify({"error":"spec_id required"}),400
        if not b.get('bom_name'): return jsonify({"error":"bom_name required"}),400
        _exec(cur, "SELECT COALESCE(MAX(CAST(RIGHT(bom_code,3) AS INT)),0)+1 FROM mst_bom_header WHERE spec_id=%s",b['spec_id'])
        seq=cur.fetchone()[0]; bom_code=f"BOM-{seq:03d}"
        _exec(cur, "SELECT COUNT(*) FROM mst_bom_header WHERE spec_id=%s AND status='Active'",b['spec_id'])
        is_default=1 if cur.fetchone()[0]==0 else (1 if b.get('is_default') else 0)
        if is_default: _exec(cur, "UPDATE mst_bom_header SET is_default=0 WHERE spec_id=%s",b['spec_id'])
        _exec(cur, """INSERT INTO mst_bom_header(spec_id,bom_code,bom_name,is_default,effective_from,status,remarks)
            VALUES(%s,%s,%s,%s,%s,%s,%s)""",
            b['spec_id'],bom_code,b['bom_name'],is_default,b.get('effective_from') or None,'Active',b.get('remarks'))
        conn.commit()
        _exec(cur, "SELECT lastval()"); bom_id=int(cur.fetchone()[0])
        conn.close(); return jsonify({"ok":True,"bom_id":bom_id,"bom_code":bom_code})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/bom/<int:id>',methods=['PUT','DELETE'])
def master_bom_id(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE':
            _exec(cur, "SELECT COUNT(*) FROM trn_production_orders WHERE bom_id=%s",id)
            if cur.fetchone()[0]>0:
                _exec(cur, "UPDATE mst_bom_header SET status='Archived' WHERE bom_id=%s",id)
            else:
                _exec(cur, "DELETE FROM mst_bom_lines WHERE bom_id=%s",id)
                _exec(cur, "DELETE FROM mst_bom_header WHERE bom_id=%s",id)
        else:
            b=request.json or {}
            if b.get('is_default'):
                _exec(cur, "SELECT spec_id FROM mst_bom_header WHERE bom_id=%s",id)
                r=cur.fetchone()
                if r: _exec(cur, "UPDATE mst_bom_header SET is_default=0 WHERE spec_id=%s",r[0])
            _exec(cur, """UPDATE mst_bom_header SET bom_name=%s,is_default=%s,
                effective_from=%s,remarks=%s,status=%s WHERE bom_id=%s""",
                b.get('bom_name'),1 if b.get('is_default') else 0,
                b.get('effective_from') or None,b.get('remarks'),b.get('status','Active'),id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/bom/<int:bom_id>/lines',methods=['GET','POST'])
def master_bom_lines(bom_id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """SELECT l.*,y.yarn_name,y.yarn_count,y.yarn_type,y.denier
                FROM mst_bom_lines l
                LEFT JOIN mst_yarn y ON y.yarn_id=l.yarn_id
                WHERE l.bom_id=%s ORDER BY l.sequence,l.yarn_role""",bom_id)
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        if not b.get('yarn_id'): return jsonify({"error":"yarn_id required"}),400
        kg_pm=float(b.get('kg_per_metre',0))
        if kg_pm<=0: return jsonify({"error":"kg_per_metre must be > 0"}),400
        _exec(cur, "SELECT COALESCE(MAX(sequence),0)+1 FROM mst_bom_lines WHERE bom_id=%s",bom_id)
        seq=cur.fetchone()[0]
        _exec(cur, """INSERT INTO mst_bom_lines(bom_id,yarn_id,yarn_role,kg_per_metre,wastage_pct,pick_ratio,sequence,remarks)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s)""",
            bom_id,b['yarn_id'],b.get('yarn_role','WARP'),
            kg_pm,float(b.get('wastage_pct',0)),float(b.get('pick_ratio',100)),
            b.get('sequence',seq),b.get('remarks'))
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/master/bom/lines/<int:line_id>',methods=['PUT','DELETE'])
def master_bom_line_id(line_id):
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='DELETE':
            _exec(cur, "DELETE FROM mst_bom_lines WHERE line_id=%s",line_id)
        else:
            b=request.json or {}
            _exec(cur, """UPDATE mst_bom_lines SET yarn_id=%s,yarn_role=%s,kg_per_metre=%s,
                wastage_pct=%s,pick_ratio=%s,sequence=%s,remarks=%s WHERE line_id=%s""",
                b.get('yarn_id'),b.get('yarn_role'),float(b.get('kg_per_metre',0)),
                float(b.get('wastage_pct',0)),float(b.get('pick_ratio',100)),
                b.get('sequence'),b.get('remarks'),line_id)
        conn.commit(); conn.close(); return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/yarn/tracking')
def yarn_tracking():
    try:
        conn=get_connection(); cur=conn.cursor()
        lot_no=request.args.get('lot_no','')
        if not lot_no: return jsonify({"error":"lot_no required"}),400
        _exec(cur, """SELECT s.*,y.yarn_name,y.yarn_count,y.yarn_type
            FROM trn_yarn_stock s LEFT JOIN mst_yarn y ON y.yarn_id=s.yarn_id WHERE s.lot_no=%s""",lot_no)
        stock=row1(cur)
        _exec(cur, """SELECT s.*,p.po_no,p.order_qty,p.delivery_date,c.customer_name
            FROM trn_sub_fos s LEFT JOIN trn_production_orders p ON p.po_id=s.po_id
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            WHERE s.warp_lot_no=%s ORDER BY s.subfo_no""",lot_no)
        subfos=cleans(rows(cur))
        _exec(cur, """SELECT w.*,p.po_no FROM trn_warp_lots w
            LEFT JOIN trn_production_orders p ON p.po_id=w.po_id
            WHERE w.warp_lot_no=%s ORDER BY w.created_at""",lot_no)
        warp_lots=cleans(rows(cur))
        _exec(cur, """SELECT c.*,y.yarn_count,y.yarn_type FROM trn_yarn_consumption c
            LEFT JOIN mst_yarn y ON y.yarn_id=c.yarn_id
            WHERE c.lot_no=%s ORDER BY c.txn_date DESC""",lot_no)
        consumption=cleans(rows(cur))
        _exec(cur, """SELECT r.*,wp.po_no,wp.loom_no FROM trn_roll_cut r
            LEFT JOIN trn_weaving_plans wp ON wp.plan_id=r.plan_id
            WHERE r.weft_lot_no=%s ORDER BY r.cut_date""",lot_no)
        rolls=cleans(rows(cur))
        total_consumed=sum(float(c.get('actual_kg',0) or 0) for c in consumption)
        conn.close()
        return jsonify({
            "lot_no":lot_no,"stock":clean(stock) if stock else None,
            "subfos":subfos,"warp_lots":warp_lots,"consumption":consumption,"rolls_as_weft":rolls,
            "summary":{
                "received_kg":float(stock.get('received_kg',0) or 0) if stock else 0,
                "balance_kg":float(stock.get('balance_kg',0) or 0) if stock else 0,
                "reserved_kg":float(stock.get('reserved_kg',0) or 0) if stock else 0,
                "consumed_kg":total_consumed,
                "orders_count":len(set(s.get('po_no') for s in subfos)),
                "warp_lots_count":len(warp_lots),"rolls_as_weft_count":len(rolls),
            }
        })
    except Exception as e: return jsonify({"error":str(e)}),500

# ─── Warp Lot — available labels in range ────────────────────────────────────
@app.route('/labels/warp/available')
def labels_warp_available():
    try:
        conn = get_connection(); cur = conn.cursor()
        from_no = int(request.args.get('from', 1))
        to_no   = int(request.args.get('to', 100))
        yr = datetime.now().year
        # Only treat non-Available statuses as "used"
        _exec(cur, """
            SELECT lot_no FROM trn_warp_lots
            WHERE lot_no LIKE %s
              AND CAST(RIGHT(lot_no, 4) AS INTEGER) BETWEEN %s AND %s
              AND status IN ('Pending', 'Completed', 'Consumed')
        """, f"WL-{yr}-%", from_no, to_no)
        used = {r[0] for r in cur.fetchall()}
        available = [f"WL-{yr}-{n:04d}" for n in range(from_no, to_no+1)
                     if f"WL-{yr}-{n:04d}" not in used]
        conn.close()
        return jsonify({"available": available, "total": len(available),
                        "used_count": (to_no - from_no + 1) - len(available)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Warp Lot — used/consumed labels in range ─────────────────────────────────
@app.route('/labels/warp/used')
def labels_warp_used():
    try:
        conn = get_connection(); cur = conn.cursor()
        from_no = int(request.args.get('from', 1))
        to_no   = int(request.args.get('to', 100))
        yr = datetime.now().year
        _exec(cur, """
            SELECT lot_no FROM trn_warp_lots
            WHERE lot_no LIKE %s
              AND CAST(RIGHT(lot_no, 4) AS INTEGER) BETWEEN %s AND %s
              AND status IN ('Pending', 'Completed', 'Consumed')
            ORDER BY lot_no
        """, f"WL-{yr}-%", from_no, to_no)
        used = [r[0] for r in cur.fetchall()]
        conn.close()
        return jsonify({"used": used, "total": len(used)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Fabric Beam — available labels in range ──────────────────────────────────
@app.route('/labels/fabric/available')
def labels_fabric_available():
    try:
        conn = get_connection(); cur = conn.cursor()
        from_no = int(request.args.get('from', 1))
        to_no   = int(request.args.get('to', 100))
        yr = datetime.now().year
        # Only treat non-Available statuses as "used"
        _exec(cur, """
            SELECT fabric_beam_lot FROM trn_fabric_beams
            WHERE fabric_beam_lot LIKE %s
              AND CAST(RIGHT(fabric_beam_lot, 4) AS INTEGER) BETWEEN %s AND %s
              AND status IN ('Ready for Loom', 'In Use', 'Maintenance', 'On Loom')
        """, f"WB-{yr}-%", from_no, to_no)
        used = {r[0] for r in cur.fetchall()}
        available = [f"WB-{yr}-{n:04d}" for n in range(from_no, to_no+1)
                     if f"WB-{yr}-{n:04d}" not in used]
        conn.close()
        return jsonify({"available": available, "total": len(available),
                        "used_count": (to_no - from_no + 1) - len(available)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Fabric Beam — used/consumed labels in range ──────────────────────────────
@app.route('/labels/fabric/used')
def labels_fabric_used():
    try:
        conn = get_connection(); cur = conn.cursor()
        from_no = int(request.args.get('from', 1))
        to_no   = int(request.args.get('to', 100))
        yr = datetime.now().year
        # FIX: was beam_no — correct column is fabric_beam_lot
        _exec(cur, """
            SELECT fabric_beam_lot FROM trn_fabric_beams
            WHERE fabric_beam_lot LIKE %s
              AND CAST(RIGHT(fabric_beam_lot, 4) AS INTEGER) BETWEEN %s AND %s
              AND status IN ('Ready for Loom', 'In Use', 'Maintenance', 'On Loom')
            ORDER BY fabric_beam_lot
        """, f"WB-{yr}-%", from_no, to_no)
        used = [r[0] for r in cur.fetchall()]
        conn.close()
        return jsonify({"used": used, "total": len(used)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Roll — available labels in range ─────────────────────────────────────────
@app.route('/labels/rolls/available')
def labels_rolls_available():
    try:
        conn = get_connection(); cur = conn.cursor()
        from_no     = int(request.args.get('from', 1))
        to_no       = int(request.args.get('to', 100))
        looms_param = request.args.get('looms', '')
        if not looms_param:
            return jsonify({"error": "looms required"}), 400
        loom_list = [l.strip() for l in looms_param.split(',')]
        result = {}
        for loom_no in loom_list:
            # Convert loom_no (e.g. "L-01") → loom_code (e.g. "L01")
            loom_clean = loom_no.replace('-', '').upper()
            prefix     = ''.join(filter(str.isalpha,  loom_clean))
            number     = ''.join(filter(str.isdigit, loom_clean))
            loom_code  = f"{prefix}{number.zfill(2)}"
            _exec(cur, """
                SELECT roll_no FROM trn_roll_cut
                WHERE roll_no LIKE %s
                  AND CAST(RIGHT(roll_no, 4) AS INTEGER) BETWEEN %s AND %s
            """, f"{loom_code}-%", from_no, to_no)
            used      = {r[0] for r in cur.fetchall()}
            available = [f"{loom_code}-{n:04d}" for n in range(from_no, to_no+1)
                         if f"{loom_code}-{n:04d}" not in used]
            result[loom_no] = {"available": available, "count": len(available)}
        conn.close()
        return jsonify({"looms": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Roll — used/consumed labels in range ─────────────────────────────────────
@app.route('/labels/rolls/used')
def labels_rolls_used():
    try:
        conn = get_connection(); cur = conn.cursor()
        looms_param = request.args.get('looms', '')
        from_no     = int(request.args.get('from', 1))
        to_no       = int(request.args.get('to', 100))
        loom_list   = [l.strip() for l in looms_param.split(',') if l.strip()]
        if not loom_list:
            return jsonify({"error": "No looms specified"}), 400
        result = {}
        for loom_no in loom_list:
            # FIX: same loom_code conversion as /available
            loom_clean = loom_no.replace('-', '').upper()
            prefix     = ''.join(filter(str.isalpha,  loom_clean))
            number     = ''.join(filter(str.isdigit, loom_clean))
            loom_code  = f"{prefix}{number.zfill(2)}"
            # FIX: use trn_roll_cut (same table as /available), no year in roll_no
            _exec(cur, """
                SELECT roll_no FROM trn_roll_cut
                WHERE roll_no LIKE %s
                  AND CAST(RIGHT(roll_no, 4) AS INTEGER) BETWEEN %s AND %s
            """, f"{loom_code}-%", from_no, to_no)
            used = [r[0] for r in cur.fetchall()]
            result[loom_no] = {"used": used, "total": len(used)}
        conn.close()
        return jsonify({"looms": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    

@app.route('/reports/loss_summary')
def reports_loss_summary():
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')
        if not po_id: return jsonify({"error":"po_id required"}),400
        _exec(cur, "SELECT * FROM trn_production_orders WHERE po_id=%s",int(po_id))
        po=row1(cur)
        if not po: return jsonify({"error":"PO not found"}),404
        _exec(cur, """SELECT COALESCE(SUM(planned_kg),0) AS planned,COALESCE(SUM(net_weight_kg),0) AS actual,COALESCE(SUM(warping_loss_kg),0) AS loss
            FROM trn_warp_lots WHERE po_id=%s AND status IN ('Completed','Consumed','In Rebeam')""",int(po_id))
        warp=row1(cur)
        _exec(cur, """SELECT COALESCE(SUM(total_input_kg),0) AS input,COALESCE(SUM(net_weight_kg),0) AS output,COALESCE(SUM(rebeam_loss_kg),0) AS loss
            FROM trn_rebeam_lots WHERE po_id=%s AND status='Completed'""",int(po_id))
        rebeam=row1(cur)
        _exec(cur, """SELECT COALESCE(SUM(fb.net_weight_kg),0) AS beam_input,
            COALESCE((SELECT SUM(r.wet_weight_kg) FROM trn_roll_cut r JOIN trn_weaving_plans wp ON wp.plan_id=r.plan_id WHERE wp.po_id=%s),0) AS roll_output
            FROM trn_fabric_beams fb WHERE fb.po_id=%s""",int(po_id),int(po_id))
        weave=row1(cur)
        _exec(cur, """SELECT COALESCE(SUM(r.roll_metres),0) AS total_metres,
            COALESCE(SUM(CASE WHEN r.qc_status='Rejected' THEN r.roll_metres ELSE 0 END),0) AS rejected_metres,
            COALESCE(SUM(CASE WHEN r.qc_status IN ('In-store','Dispatched') THEN r.roll_metres ELSE 0 END),0) AS accepted_metres
            FROM trn_roll_cut r JOIN trn_weaving_plans wp ON wp.plan_id=r.plan_id WHERE wp.po_id=%s""",int(po_id))
        qc=row1(cur)
        def pct(loss,inp): return round((loss/inp)*100,2) if inp and inp>0 else 0
        warp_planned=float(warp.get('planned',0) or 0); warp_actual=float(warp.get('actual',0) or 0); warp_loss=float(warp.get('loss',0) or 0)
        rebeam_input=float(rebeam.get('input',0) or 0); rebeam_output=float(rebeam.get('output',0) or 0); rebeam_loss=float(rebeam.get('loss',0) or 0)
        beam_input=float(weave.get('beam_input',0) or 0); roll_output=float(weave.get('roll_output',0) or 0); weave_loss=max(0,round(beam_input-roll_output,3))
        total_metres=float(qc.get('total_metres',0) or 0); rejected_metres=float(qc.get('rejected_metres',0) or 0); accepted_metres=float(qc.get('accepted_metres',0) or 0)
        conn.close()
        return jsonify({
            "po_id":int(po_id),"po_no":po.get('po_no'),"order_qty":float(po.get('order_qty',0) or 0),
            "stages":{
                "warping":{"input_kg":warp_planned,"output_kg":warp_actual,"loss_kg":warp_loss,"loss_pct":pct(warp_loss,warp_planned)},
                "rebeam":{"input_kg":rebeam_input,"output_kg":rebeam_output,"loss_kg":rebeam_loss,"loss_pct":pct(rebeam_loss,rebeam_input)},
                "weaving":{"input_kg":beam_input,"output_kg":roll_output,"loss_kg":weave_loss,"loss_pct":pct(weave_loss,beam_input)},
                "qc":{"total_metres":total_metres,"accepted_metres":accepted_metres,"rejected_metres":rejected_metres,"rejection_pct":pct(rejected_metres,total_metres)}
            },
            "total_yarn_input_kg":warp_planned,
            "total_loss_kg":round(warp_loss+rebeam_loss+weave_loss,3),
            "total_loss_pct":pct(warp_loss+rebeam_loss+weave_loss,warp_planned),
            "fabric_produced_m":accepted_metres,
        })
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/reports/yarn_variance')
def reports_yarn_variance():
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')
        q="""
            SELECT
                c.po_no,
                c.consume_type AS stage,
                y.yarn_count,
                y.yarn_name,
                c.lot_no,
                -- BOM = planned kg from sub FO / spec calculation
                COALESCE(SUM(c.planned_kg), 0)  AS total_bom_kg,
                COALESCE(SUM(c.actual_kg),  0)  AS total_actual_kg,
                -- Variance = actual - planned (positive = over, negative = saved)
                COALESCE(SUM(c.actual_kg) - SUM(c.planned_kg), 0) AS total_variance_kg,
                CASE
                    WHEN COALESCE(SUM(c.planned_kg),0) > 0
                    THEN ROUND(
                        (COALESCE(SUM(c.actual_kg),0) - COALESCE(SUM(c.planned_kg),0))
                        / SUM(c.planned_kg) * 100, 2)
                    ELSE NULL
                END AS variance_pct,
                -- Stage label for display
                CASE c.consume_type
                    WHEN 'WARP'     THEN 'Warping'
                    WHEN 'REBEAM'   THEN 'Rebeam'
                    WHEN 'WEFT'     THEN 'Weaving'
                    WHEN 'WEFT_LOG' THEN 'Weaving'
                    ELSE c.consume_type
                END AS stage_label
            FROM trn_yarn_consumption c
            LEFT JOIN mst_yarn y ON y.yarn_id = c.yarn_id
            WHERE c.actual_kg IS NOT NULL
        """
        params=[]
        if po_id:
            q += " AND c.po_id=%s"
            params.append(int(po_id))
        q += """
            GROUP BY
                c.po_no, c.consume_type,
                y.yarn_count, y.yarn_name, c.lot_no
            ORDER BY
                c.po_no,
                CASE c.consume_type
                    WHEN 'WARP'   THEN 1
                    WHEN 'REBEAM' THEN 2
                    WHEN 'WEFT'   THEN 3
                    ELSE 4
                END
        """
        _exec(cur, q, params)
        return jsonify({"rows": cleans(rows(cur))})
    except Exception as e:
        return jsonify({"rows": [], "error": str(e)})
# ─────────────────────────────────────────────────────────────
# DISPATCH
# ─────────────────────────────────────────────────────────────
@app.route('/dispatch/orders', methods=['GET','POST'])
def dispatch_orders():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """
                SELECT d.*,c.customer_name,
                    (SELECT COUNT(*) FROM trn_dispatch_items di WHERE di.dispatch_id=d.dispatch_id) AS item_count,
                    (SELECT COALESCE(SUM(di.roll_metres),0) FROM trn_dispatch_items di WHERE di.dispatch_id=d.dispatch_id) AS total_metres
                FROM trn_dispatch_orders d
                LEFT JOIN mst_customers c ON c.customer_id=d.customer_id
                ORDER BY d.created_at DESC
            """)
            return jsonify({"rows":cleans(rows(cur))})
        b=request.json or {}
        # Create dispatch tables if not exists
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_dispatch_orders(
                dispatch_id   SERIAL PRIMARY KEY,
                dc_no         VARCHAR(30) NOT NULL,
                customer_id   INT NULL,
                po_id         INT NULL,
                po_no         VARCHAR(30) NULL,
                dispatch_date DATE NULL,
                vehicle_no    VARCHAR(30) NULL,
                driver_name   VARCHAR(100) NULL,
                transport     VARCHAR(100) NULL,
                remarks       VARCHAR(200) NULL,
                status        VARCHAR(30) DEFAULT 'Draft',
                created_by    VARCHAR(100) NULL,
                created_at    TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_dispatch_items(
                item_id       SERIAL PRIMARY KEY,
                dispatch_id   INT NOT NULL,
                cut_id        INT NULL,
                roll_no       VARCHAR(30) NULL,
                fabric_lot_no VARCHAR(30) NULL,
                fabric_lot_id INT NULL,
                roll_metres   FLOAT NULL,
                wet_weight_kg FLOAT NULL,
                remarks       VARCHAR(100) NULL
              )
        """); conn.commit()
        # Add fabric_lot_id column if table already existed without it
        try:
            _exec(cur, """
                DO $x$ BEGIN
                IF NOT EXISTS(SELECT 1 FROM information_schema.columns
                    WHERE table_name='trn_dispatch_items' AND column_name='fabric_lot_id')
                THEN ALTER TABLE trn_dispatch_items ADD COLUMN IF NOT EXISTS fabric_lot_id INT;
                END IF; END $x$;
            """)
            conn.commit()
        except: pass
        dc_no=next_no(cur,'DC','trn_dispatch_orders','dc_no')
        _exec(cur, """INSERT INTO trn_dispatch_orders
            (dc_no,customer_id,po_id,po_no,dispatch_date,vehicle_no,driver_name,transport,remarks,status,created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,'Draft',%s)""",
            dc_no,b.get('customer_id') or None,b.get('po_id') or None,b.get('po_no'),
            b.get('dispatch_date'),b.get('vehicle_no'),b.get('driver_name'),
            b.get('transport'),b.get('remarks'),b.get('created_by'))
        conn.commit()
        _exec(cur, "SELECT lastval()"); dispatch_id=int(cur.fetchone()[0])
        # Insert items
        for item in b.get('items',[]):
            _exec(cur, """INSERT INTO trn_dispatch_items
                (dispatch_id,cut_id,roll_no,fabric_lot_no,fabric_lot_id,roll_metres,wet_weight_kg,remarks)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s)""",
                dispatch_id,item.get('cut_id') or None,item.get('roll_no'),
                item.get('fabric_lot_no'),item.get('fabric_lot_id') or None,
                item.get('roll_metres'),item.get('wet_weight_kg'),item.get('remarks'))
        conn.commit()
        conn.close()
        return jsonify({"ok":True,"dc_no":dc_no,"dispatch_id":dispatch_id})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/dispatch/orders/<int:id>/confirm', methods=['POST'])
def dispatch_confirm(id):
    """Confirm dispatch — mark rolls + fabric lots as Dispatched"""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT * FROM trn_dispatch_items WHERE dispatch_id=%s",id)
        items=rows(cur)
        fabric_lot_ids=set()
        for item in items:
            if item.get('cut_id'):
                _exec(cur, "UPDATE trn_roll_cut SET qc_status='Dispatched' WHERE cut_id=%s",item['cut_id'])
            if item.get('fabric_lot_id'):
                fabric_lot_ids.add(item['fabric_lot_id'])
        # Update fabric lot status if ALL rolls dispatched
        for fl_id in fabric_lot_ids:
            _exec(cur, """UPDATE trn_fabric_lots SET status='Dispatched',updated_at=NOW()
                WHERE fabric_lot_id=%s
                AND NOT EXISTS(
                    SELECT 1 FROM trn_roll_cut
                    WHERE fabric_lot_id=%s AND qc_status='In-store'
                )""",fl_id,fl_id)
        _exec(cur, """UPDATE trn_dispatch_orders SET status='Dispatched',
            dispatch_date=COALESCE(dispatch_date,CURRENT_DATE)
            WHERE dispatch_id=%s""",id)
        conn.commit(); conn.close()
        return jsonify({"ok":True})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/dispatch/orders/<int:id>', methods=['GET'])
def dispatch_order_detail(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """SELECT d.*,c.customer_name,c.address AS customer_address,c.phone AS customer_phone
            FROM trn_dispatch_orders d
            LEFT JOIN mst_customers c ON c.customer_id=d.customer_id
            WHERE d.dispatch_id=%s""",id)
        order=row1(cur)
        _exec(cur, """SELECT di.*,fl.warp_lot_no,fl.weft_lot_no
            FROM trn_dispatch_items di
            LEFT JOIN trn_fabric_lots fl ON fl.fabric_lot_id=di.fabric_lot_id
            WHERE di.dispatch_id=%s ORDER BY di.fabric_lot_no,di.roll_no""",id)
        items=rows(cur)
        conn.close()
        return jsonify({"order":clean(order) if order else {},"items":cleans(items)})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.route('/dispatch/available_rolls')
def dispatch_available_rolls():
    """Fabric lots with in-store rolls ready for dispatch"""
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')
        q="""SELECT
            fl.fabric_lot_id, fl.fabric_lot_no, fl.warp_lot_no, fl.weft_lot_no,
            fl.po_id, fl.po_no, fl.status AS lot_status,
            c.customer_name,
            COUNT(r.cut_id) AS roll_count,
            COALESCE(SUM(r.roll_metres),0) AS total_metres,
            COALESCE(SUM(r.wet_weight_kg),0) AS total_weight_kg,
            (SELECT COUNT(*) FROM trn_roll_cut rc2
             WHERE rc2.fabric_lot_id=fl.fabric_lot_id
             AND rc2.qc_status='In-store') AS avail_rolls
            FROM trn_fabric_lots fl
            LEFT JOIN trn_roll_cut r ON r.fabric_lot_id=fl.fabric_lot_id
                AND r.qc_status='In-store'
            LEFT JOIN trn_production_orders po ON po.po_id=fl.po_id
            LEFT JOIN mst_customers c ON c.customer_id=po.customer_id
            WHERE fl.status IN ('In Store','QC Passed')
            AND EXISTS(
                SELECT 1 FROM trn_roll_cut rc3
                WHERE rc3.fabric_lot_id=fl.fabric_lot_id
                AND rc3.qc_status='In-store'
            )"""
        params=[]
        if po_id: q+=" AND fl.po_id=%s"; params.append(int(po_id))
        q+=" GROUP BY fl.fabric_lot_id,fl.fabric_lot_no,fl.warp_lot_no,fl.weft_lot_no,fl.po_id,fl.po_no,fl.status,c.customer_name"
        q+=" ORDER BY fl.fabric_lot_no"
        _exec(cur, q,params)
        lots=cleans(rows(cur))
        # For each lot, get individual rolls
        for lot in lots:
            _exec(cur, """SELECT cut_id,roll_no,roll_metres,wet_weight_kg
                FROM trn_roll_cut
                WHERE fabric_lot_id=%s AND qc_status='In-store'
                ORDER BY cut_date""",lot['fabric_lot_id'])
            lot['rolls']=cleans(rows(cur))
        conn.close()
        return jsonify({"rows":lots})
    except Exception as e: return jsonify({"rows":[],"error":str(e)})

@app.route('/reports/stage_losses')
def reports_stage_losses():
    try:
        conn=get_connection(); cur=conn.cursor()
        po_id=request.args.get('po_id')

        # Build PO filter
        po_filter = "AND p.po_id=%s" if po_id else ""
        params = [int(po_id)] if po_id else []

        _exec(cur, f"""
            SELECT
                p.po_id, p.po_no, p.order_qty,
                c.customer_name,
                f.spec_name,

                -- WARPING
                COALESCE(w.planned_kg_total, 0)     AS warp_planned_kg,
                COALESCE(w.net_kg_total, 0)          AS warp_net_kg,
                COALESCE(w.loss_kg_total, 0)         AS warp_loss_kg,
                CASE WHEN COALESCE(w.planned_kg_total,0)>0
                     THEN ROUND(COALESCE(w.loss_kg_total,0)/w.planned_kg_total*100,2)
                     ELSE 0 END                    AS warp_loss_pct,

                -- REBEAM
                COALESCE(rl.input_kg_total, 0)       AS rebeam_input_kg,
                COALESCE(rl.output_kg_total, 0)      AS rebeam_output_kg,
                COALESCE(rl.loss_kg_total, 0)        AS rebeam_loss_kg,
                CASE WHEN COALESCE(rl.input_kg_total,0)>0
                     THEN ROUND(COALESCE(rl.loss_kg_total,0)/rl.input_kg_total*100,2)
                     ELSE 0 END                    AS rebeam_loss_pct,

                -- WEAVING (only calculate loss if rolls have been cut)
                COALESCE(fb.beam_kg_total, 0)        AS weave_input_kg,
                COALESCE(rc.roll_output_kg, 0)       AS weave_output_kg,
                CASE WHEN COALESCE(rc.roll_output_kg,0) > 0
                     THEN COALESCE(fb.beam_kg_total,0) - COALESCE(rc.roll_output_kg,0)
                     ELSE 0 END                    AS weave_loss_kg,
                CASE WHEN COALESCE(rc.roll_output_kg,0) > 0
                      AND COALESCE(fb.beam_kg_total,0) > 0
                     THEN ROUND((COALESCE(fb.beam_kg_total,0)-COALESCE(rc.roll_output_kg,0))
                          /fb.beam_kg_total*100,2)
                     ELSE 0 END                    AS weave_loss_pct,

                -- TOTALS
                COALESCE(w.planned_kg_total,0)       AS total_input_kg,
                COALESCE(rc.roll_output_kg,0)        AS total_output_kg

            FROM trn_production_orders p
            LEFT JOIN mst_customers c ON c.customer_id=p.customer_id
            LEFT JOIN mst_fabric_specs f ON f.spec_id=p.spec_id

            LEFT JOIN (
                SELECT po_id,
                    SUM(planned_kg)      AS planned_kg_total,
                    SUM(net_weight_kg)   AS net_kg_total,
                    SUM(warping_loss_kg) AS loss_kg_total
                FROM trn_warp_lots
                WHERE status IN ('Completed','Consumed','In Rebeam')
                GROUP BY po_id
            ) w ON w.po_id=p.po_id

            LEFT JOIN (
                SELECT po_id,
                    SUM(total_input_kg)  AS input_kg_total,
                    SUM(net_weight_kg)   AS output_kg_total,
                    SUM(rebeam_loss_kg)  AS loss_kg_total
                FROM trn_rebeam_lots
                WHERE status='Completed'
                GROUP BY po_id
            ) rl ON rl.po_id=p.po_id

            LEFT JOIN (
                SELECT po_id,
                    SUM(net_weight_kg) AS beam_kg_total
                FROM trn_fabric_beams
                GROUP BY po_id
            ) fb ON fb.po_id=p.po_id

            LEFT JOIN (
                SELECT wp.po_id,
                    SUM(r.wet_weight_kg) AS roll_output_kg
                FROM trn_roll_cut r
                JOIN trn_weaving_plans wp ON wp.plan_id=r.plan_id
                GROUP BY wp.po_id
            ) rc ON rc.po_id=p.po_id

            WHERE p.status IN ('Confirmed','Running','Active','Completed')
            {po_filter}
            ORDER BY p.created_at DESC
        """, *params)

        rows_data = cleans(rows(cur))

        # Add total loss and efficiency per row
        for r in rows_data:
            inp = float(r.get('total_input_kg') or 0)
            out = float(r.get('total_output_kg') or 0)
            weave_loss = float(r.get('weave_loss_kg') or 0)
            total_loss = round(
                float(r.get('warp_loss_kg') or 0) +
                float(r.get('rebeam_loss_kg') or 0) +
                weave_loss, 3
            )
            r['total_loss_kg']  = total_loss
            # Only show total loss% if weaving has started (rolls cut)
            # Otherwise total loss = warp + rebeam only
            r['total_loss_pct'] = round(total_loss/inp*100, 2) if inp > 0 else 0
            # Efficiency only meaningful when fabric is produced
            r['efficiency_pct'] = round(out/inp*100, 2) if (inp > 0 and out > 0) else None
            # Flag for frontend — is weaving complete/started%s
            r['weaving_started'] = (float(r.get('weave_output_kg') or 0) > 0)

        conn.close()
        return jsonify({"rows": rows_data})
    except Exception as e:
        return jsonify({"rows": [], "error": str(e)}), 500    

# ─────────────────────────────────────────────────────────────
# PACKAGES — fabric roll packages grouped by weft/dyeing lot
# ─────────────────────────────────────────────────────────────
@app.route('/packages/available_rolls', methods=['GET'])
def packages_available_rolls():
    """In-store rolls not yet packaged — weft_lot from roll or fabric_lot fallback"""
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, """
            SELECT
                r.cut_id,
                r.roll_no,
                r.roll_metres,
                r.wet_weight_kg,
                r.qc_status,
                COALESCE(r.weft_lot_no, fl.weft_lot_no)  AS weft_lot_no,
                fl.weft_lot_no                          AS fabric_weft_lot,
                fl.fabric_lot_no,
                COALESCE(q.result, r.qc_status)           AS qc_result,
                wp.po_no,
                wp.po_id
            FROM trn_roll_cut r
            LEFT JOIN trn_fabric_lots fl
                ON fl.fabric_lot_id = r.fabric_lot_id
            LEFT JOIN (
                SELECT roll_id, result
                FROM trn_qc_inspections
                WHERE qc_id IN (
                    SELECT MAX(qc_id) FROM trn_qc_inspections GROUP BY roll_id
                )
            ) q ON q.roll_id = r.cut_id
            LEFT JOIN trn_weaving_plans wp
                ON wp.plan_id = r.plan_id
            WHERE r.qc_status IN ('In-store', 'Pending QC')
            AND NOT EXISTS (
                SELECT 1 FROM trn_package_rolls pr
                WHERE pr.cut_id = r.cut_id
            )
            ORDER BY
                COALESCE(r.weft_lot_no, fl.weft_lot_no),
                r.cut_date
        """)
        roll_rows = cleans(rows(cur))
        conn.close()
        return jsonify({"rows": roll_rows})
    except Exception as e:
        print(f"packages_available_rolls error: {e}")
        return jsonify({"rows": [], "error": str(e)})


@app.route('/packages', methods=['GET','POST'])
def packages():
    try:
        conn=get_connection(); cur=conn.cursor()
        if request.method=='GET':
            _exec(cur, """
                SELECT p.*,
                    (SELECT COUNT(*) FROM trn_package_rolls pr WHERE pr.package_id=p.package_id) AS roll_count
                FROM trn_packages p
                ORDER BY p.created_at DESC
            """)
            return jsonify({"rows": cleans(rows(cur))})

        b = request.json or {}
        roll_ids = b.get('roll_ids', [])
        if not roll_ids:
            return jsonify({"error": "No rolls selected"}), 400

        pkg_no = next_no(cur, 'PKG', 'trn_packages', 'pkg_no')

        _exec(cur, """
            INSERT INTO trn_packages
            (pkg_no, weft_lot_no, dyeing_lot_no, customer_name, customer_id,
             po_no, po_id, package_date,
             total_metres, total_weight_kg, roll_count, remarks, status, created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'Ready',%s)
        """,
            pkg_no,
            b.get('weft_lot_no'),
            b.get('dyeing_lot_no') or b.get('weft_lot_no'),
            b.get('customer_name'),
            b.get('customer_id') or None,
            b.get('po_no'),
            b.get('po_id') or None,
            b.get('package_date'),
            float(b.get('total_metres') or 0),
            float(b.get('total_weight_kg') or 0),
            len(roll_ids),
            b.get('remarks'),
            b.get('created_by')
        )
        conn.commit()
        _exec(cur, "SELECT lastval()")
        package_id = int(cur.fetchone()[0])

        for cut_id in roll_ids:
            _exec(cur, """
                SELECT cut_id, roll_no, roll_metres, wet_weight_kg
                FROM trn_roll_cut WHERE cut_id=%s
            """, cut_id)
            r = row1(cur)
            if r:
                _exec(cur, """
                    INSERT INTO trn_package_rolls
                    (package_id, cut_id, roll_no, roll_metres, wet_weight_kg)
                    VALUES(%s,%s,%s,%s,%s)
                """, package_id, cut_id, r['roll_no'], r['roll_metres'], r['wet_weight_kg'])

        conn.commit()
        conn.close()
        return jsonify({"ok": True, "pkg_no": pkg_no, "package_id": package_id})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/packages/<int:id>', methods=['GET'])
def package_detail(id):
    try:
        conn=get_connection(); cur=conn.cursor()
        _exec(cur, "SELECT * FROM trn_packages WHERE package_id=%s", id)
        pkg = row1(cur)
        if not pkg:
            return jsonify({"error": "Package not found"}), 404
        _exec(cur, """
            SELECT pr.*, r.roll_no, r.roll_metres, r.wet_weight_kg, r.weft_lot_no
            FROM trn_package_rolls pr
            LEFT JOIN trn_roll_cut r ON r.cut_id = pr.cut_id
            WHERE pr.package_id=%s
            ORDER BY pr.pr_id
        """, id)
        roll_rows = cleans(rows(cur))
        conn.close()
        return jsonify({"package": clean(pkg), "rolls": roll_rows})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
@app.route('/packages/<int:id>/create_dc', methods=['POST'])
def package_create_dc(id):
    """Create a Delivery Challan directly from a package"""
    try:
        conn=get_connection(); cur=conn.cursor()
        b = request.json or {}

        # Get package
        _exec(cur, "SELECT * FROM trn_packages WHERE package_id=%s", id)
        pkg = row1(cur)
        if not pkg:
            return jsonify({"error": "Package not found"}), 404
        if pkg.get('dc_no'):
            return jsonify({"error": f"DC {pkg['dc_no']} already created for this package"}), 400

        # Get package rolls
        _exec(cur, """
            SELECT pr.*, r.roll_no, r.roll_metres, r.wet_weight_kg,
                   r.fabric_lot_id, fl.fabric_lot_no, fl.warp_lot_no, fl.weft_lot_no
            FROM trn_package_rolls pr
            LEFT JOIN trn_roll_cut r ON r.cut_id = pr.cut_id
            LEFT JOIN trn_fabric_lots fl ON fl.fabric_lot_id = r.fabric_lot_id
            WHERE pr.package_id=%s
        """, id)
        pkg_rolls = rows(cur)
        if not pkg_rolls:
            return jsonify({"error": "No rolls in this package"}), 400

        # Ensure dispatch tables exist
        _exec(cur, """
            CREATE TABLE IF NOT EXISTS trn_dispatch_orders(
                dispatch_id SERIAL PRIMARY KEY,
                dc_no VARCHAR(30) NOT NULL,
                customer_id INT NULL, po_id INT NULL, po_no VARCHAR(30) NULL,
                dispatch_date DATE NULL, vehicle_no VARCHAR(30) NULL,
                driver_name VARCHAR(100) NULL, transport VARCHAR(100) NULL,
                remarks VARCHAR(200) NULL, status VARCHAR(30) DEFAULT 'Draft',
                created_by VARCHAR(100) NULL, created_at TIMESTAMP DEFAULT NOW()
              )
        """); conn.commit()

        dc_no = next_no(cur, 'DC', 'trn_dispatch_orders', 'dc_no')

        _exec(cur, """
            INSERT INTO trn_dispatch_orders
            (dc_no, customer_id, po_id, po_no, dispatch_date,
             vehicle_no, driver_name, transport, remarks, status, created_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,'Draft',%s)
        """,
            dc_no,
            b.get('customer_id') or pkg.get('customer_id'),
            b.get('po_id') or pkg.get('po_id'),
            b.get('po_no') or pkg.get('po_no'),
            b.get('dispatch_date'),
            b.get('vehicle_no'),
            b.get('driver_name'),
            b.get('transport'),
            b.get('remarks') or f"Package {pkg['pkg_no']} — Dyeing Lot: {pkg.get('dyeing_lot_no') or pkg.get('weft_lot_no') or '—'}",
            b.get('created_by')
        )
        conn.commit()
        _exec(cur, "SELECT lastval()")
        dispatch_id = int(cur.fetchone()[0])

        # Insert roll items from package
        for pr in pkg_rolls:
            _exec(cur, """
                INSERT INTO trn_dispatch_items
                (dispatch_id, cut_id, roll_no, fabric_lot_no, fabric_lot_id, roll_metres, wet_weight_kg)
                VALUES(%s,%s,%s,%s,%s,%s,%s)
            """,
                dispatch_id,
                pr.get('cut_id'),
                pr.get('roll_no'),
                pr.get('fabric_lot_no'),
                pr.get('fabric_lot_id'),
                pr.get('roll_metres'),
                pr.get('wet_weight_kg')
            )

        # Link DC back to package
        _exec(cur, """
            UPDATE trn_packages SET
                dispatch_id = %s,
                dc_no = %s,
                status = 'DC Created'
            WHERE package_id = %s
        """, dispatch_id, dc_no, id)

        conn.commit()
        conn.close()
        return jsonify({
            "ok": True,
            "dc_no": dc_no,
            "dispatch_id": dispatch_id,
            "roll_count": len(pkg_rolls)
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    




if __name__=='__main__':
    ok=verify_database()
    if not ok: print("WARNING: DB failed — running degraded")
    app.run(host='0.0.0.0',port=5003,debug=True)    
