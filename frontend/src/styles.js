export const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#111318;
  --surf:#181b24;
  --surf2:#1e2130;
  --surf3:#242840;
  --brd:#2a2e3f;
  --brd2:#333752;

  --txt:#eceef6;
  --txt2:#9199b5;
  --txt3:#555d7a;

  --indigo:#6366f1;--indigo2:#818cf8;--indigo3:#a5b4fc;
  --indigo-bg:rgba(99,102,241,.1);--indigo-brd:rgba(99,102,241,.28);

  --green:#10b981;--green2:#34d399;
  --green-bg:rgba(16,185,129,.1);--green-brd:rgba(16,185,129,.28);

  --amber:#f59e0b;--amber2:#fbbf24;
  --amber-bg:rgba(245,158,11,.1);--amber-brd:rgba(245,158,11,.28);

  --red:#ef4444;--red2:#f87171;
  --red-bg:rgba(239,68,68,.1);--red-brd:rgba(239,68,68,.28);

  --sky:#0ea5e9;--sky2:#38bdf8;
  --sky-bg:rgba(14,165,233,.1);--sky-brd:rgba(14,165,233,.28);

  --purple:#8b5cf6;--purple2:#a78bfa;
  --purple-bg:rgba(139,92,246,.1);--purple-brd:rgba(139,92,246,.28);

  --teal:#14b8a6;--teal2:#2dd4bf;
  --teal-bg:rgba(20,184,166,.1);--teal-brd:rgba(20,184,166,.28);

  --mono:'JetBrains Mono',monospace;
  --sidebar:228px;--radius:8px;--radius-lg:12px;--radius-xl:16px;
}

body{font-family:'Inter',sans-serif;background:var(--bg);color:var(--txt);font-size:13px;line-height:1.55;overflow-x:hidden}

/* ── LAYOUT — DESKTOP ── */
.layout{display:flex;min-height:100vh}
.sidebar{
  width:var(--sidebar);background:var(--surf);border-right:1px solid var(--brd);
  display:flex;flex-direction:column;position:fixed;top:0;left:0;height:100vh;
  overflow-y:auto;z-index:200;transition:transform .25s ease;
}
.main{margin-left:var(--sidebar);flex:1;min-height:100vh;display:flex;flex-direction:column}
.topbar{
  height:50px;background:var(--surf);border-bottom:1px solid var(--brd);
  display:flex;align-items:center;padding:0 22px;gap:12px;
  position:sticky;top:0;z-index:50;
}
.content{flex:1;padding:22px 26px;max-width:1440px;width:100%}

/* ── HAMBURGER ── */
.hamburger{
  display:none;flex-direction:column;justify-content:center;align-items:center;
  gap:5px;width:36px;height:36px;background:var(--surf2);border:1px solid var(--brd2);
  border-radius:var(--radius);cursor:pointer;flex-shrink:0;
}
.hamburger span{display:block;width:16px;height:2px;background:var(--txt2);border-radius:2px;transition:all .2s}

/* ── SIDEBAR OVERLAY (mobile) ── */
.sb-overlay{
  display:none;position:fixed;inset:0;background:rgba(0,0,0,.6);
  z-index:190;opacity:0;transition:opacity .25s;
}
.sb-overlay.open{opacity:1}

/* ── MOBILE ── */
@media(max-width:768px){
  .sidebar{transform:translateX(-100%)}
  .sidebar.open{transform:translateX(0)}
  .sb-overlay{display:block;pointer-events:none}
  .sb-overlay.open{pointer-events:auto}
  .main{margin-left:0}
  .hamburger{display:flex}
  .content{padding:14px 14px;overflow-x:hidden}
  .topbar{padding:0 14px;gap:8px}

  .pghd{flex-direction:column;gap:8px;margin-bottom:14px}
  .pgtitle{font-size:16px}

  .s3,.s4,.s5{grid-template-columns:repeat(2,1fr)}
  .stat{padding:12px 14px}
  .stat-val{font-size:20px}

  .card-body{padding:12px 14px}
  .card-hd{padding:10px 14px}

  .table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
  table{min-width:600px}
  th,td{padding:8px 10px;font-size:11px}

  .fg2,.fg3,.fg4{grid-template-columns:1fr}
  .form-grid{gap:0}

  .btn{padding:9px 14px;font-size:12px;min-height:36px}
  .btn-sm{padding:6px 10px;font-size:11px;min-height:30px}

  .tabs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px}
  .tab{white-space:nowrap;padding:6px 12px;font-size:11px}

  .login-box{width:calc(100vw - 32px);padding:28px 22px}
  .modal-box{width:calc(100vw - 20px);padding:18px 16px;max-height:92vh}

  [style*="grid-template-columns:1fr 1fr"]{grid-template-columns:1fr!important}
  [style*="gridTemplateColumns:'1fr 1fr'"]{grid-template-columns:1fr!important}
  [style*="gridTemplateColumns:'1fr 1.5fr'"]{grid-template-columns:1fr!important}
  [style*="gridTemplateColumns:'1fr 1.2fr'"]{grid-template-columns:1fr!important}
  [style*="gridTemplateColumns:'repeat(4,1fr)'"]{grid-template-columns:repeat(2,1fr)!important}
  [style*="gridTemplateColumns:'repeat(3,1fr)'"]{grid-template-columns:repeat(2,1fr)!important}
  [style*="gridTemplateColumns:'repeat(7,minmax(0,1fr))'"]{grid-template-columns:repeat(2,1fr)!important}

  .alert{font-size:11px;padding:6px 10px}
  .stats.s2{grid-template-columns:1fr 1fr}
}

/* ── VERY SMALL (< 400px) ── */
@media(max-width:400px){
  .s2,.s3,.s4,.s5{grid-template-columns:1fr}
  .content{padding:10px 10px}
}

/* ── SIDEBAR ── */
.sb-logo{padding:18px 16px 12px;border-bottom:1px solid var(--brd);margin-bottom:4px}
.sb-logo-mark{width:32px;height:32px;background:var(--indigo);border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:#fff;margin-bottom:9px;letter-spacing:-1px}
.sb-logo-title{font-size:13px;font-weight:600;color:var(--txt);letter-spacing:.2px}
.sb-logo-sub{font-size:10px;color:var(--txt3);margin-top:2px}
.sb-section{font-size:9px;font-weight:700;color:var(--txt3);letter-spacing:2px;text-transform:uppercase;padding:14px 16px 5px}
.sb-item{display:flex;align-items:center;gap:8px;padding:7px 14px;cursor:pointer;color:var(--txt2);font-size:12px;font-weight:500;transition:all .15s;border-left:2px solid transparent;margin:1px 6px;border-radius:0 var(--radius) var(--radius) 0;min-height:36px}
.sb-item:hover{background:rgba(255,255,255,.05);color:var(--txt);border-left-color:var(--brd2)}
.sb-item.active{background:var(--indigo-bg);color:var(--indigo2);border-left-color:var(--indigo);font-weight:600}
.sb-bottom{margin-top:auto;padding:12px;border-top:1px solid var(--brd)}
.sb-avatar{width:30px;height:30px;background:var(--indigo-bg);border:1px solid var(--indigo-brd);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:var(--indigo2);flex-shrink:0}

/* ── PAGE HEADER ── */
.pghd{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:22px;flex-wrap:wrap;gap:12px}
.pgtitle{font-size:18px;font-weight:600;color:var(--txt);letter-spacing:-.2px}
.pgsub{font-size:11px;color:var(--txt3);margin-top:3px}

/* ── STATS ── */
.stats{display:grid;gap:12px;margin-bottom:20px}
.s2{grid-template-columns:repeat(2,1fr)}.s3{grid-template-columns:repeat(3,1fr)}
.s4{grid-template-columns:repeat(4,1fr)}.s5{grid-template-columns:repeat(5,1fr)}
@media(max-width:960px){.s4,.s5{grid-template-columns:repeat(2,1fr)}}
@media(max-width:600px){.s2,.s3,.s4,.s5{grid-template-columns:1fr}}

.stat{background:var(--surf);border:1px solid var(--brd);border-radius:var(--radius-lg);padding:16px 18px;position:relative;overflow:hidden;transition:border-color .15s}
.stat:hover{border-color:var(--brd2)}
.stat::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--indigo);border-radius:0}
.stat.s-green::before{background:var(--green)}.stat.s-amber::before{background:var(--amber)}
.stat.s-red::before{background:var(--red)}.stat.s-sky::before{background:var(--sky)}
.stat.s-purple::before{background:var(--purple)}.stat.s-teal::before{background:var(--teal)}
.stat-lbl{font-size:10px;color:var(--txt3);font-weight:600;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px}
.stat-val{font-size:26px;font-weight:600;color:var(--txt);font-family:var(--mono);line-height:1}
.stat-sub{font-size:11px;color:var(--txt3);margin-top:5px}
.up{color:var(--green2)!important}.warn{color:var(--amber2)!important}.dn{color:var(--red2)!important}

/* ── CARD ── */
.card{background:var(--surf);border:1px solid var(--brd);border-radius:var(--radius-lg);margin-bottom:16px;overflow:hidden;transition:border-color .15s}
.card:hover{border-color:var(--brd2)}
.card-hd{display:flex;align-items:center;justify-content:space-between;padding:13px 18px;border-bottom:1px solid var(--brd);flex-wrap:wrap;gap:8px;background:rgba(255,255,255,.012)}
.card-title{font-size:13px;font-weight:600;color:var(--txt)}
.card-body{padding:16px 18px}.card-body.table-wrap{padding:0;overflow-x:auto}

/* ── TABLE ── */
table{width:100%;border-collapse:collapse}
th{font-size:10px;font-weight:700;color:var(--txt3);text-transform:uppercase;letter-spacing:1px;padding:10px 14px;text-align:left;background:rgba(255,255,255,.018);border-bottom:1px solid var(--brd)}
td{padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.05);font-size:12px;color:var(--txt);vertical-align:middle}
tr:last-child td{border-bottom:none}
tr:hover td{background:rgba(255,255,255,.025)}

/* ── FORM ── */
.fw{display:flex;flex-direction:column;gap:5px;margin-bottom:14px}
.fw label{font-size:11px;font-weight:600;color:var(--txt2)}
.req{color:var(--red2);margin-left:2px}.field-note{font-size:10px;color:var(--txt3)}
input,select,textarea{
  background:var(--surf2);border:1px solid var(--brd2);border-radius:var(--radius);
  color:var(--txt);font-size:13px;padding:8px 12px;width:100%;outline:none;
  font-family:inherit;transition:border .15s;
}
input:focus,select:focus,textarea:focus{border-color:var(--indigo);background:var(--surf3)}
input[readonly]{opacity:.55;cursor:default}
select option{background:var(--surf2)}
.form-grid{display:grid;gap:0 16px}
.fg2{grid-template-columns:1fr 1fr}.fg3{grid-template-columns:1fr 1fr 1fr}.fg4{grid-template-columns:1fr 1fr 1fr 1fr}
@media(max-width:700px){.fg2,.fg3,.fg4{grid-template-columns:1fr}}

/* ── BUTTONS ── */
.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 15px;border-radius:var(--radius);font-size:12px;font-weight:600;cursor:pointer;border:1px solid transparent;transition:all .15s;font-family:inherit;letter-spacing:.1px}
.btn:disabled{opacity:.38;cursor:not-allowed}
.btnp{background:var(--indigo);color:#fff;border-color:var(--indigo)}.btnp:hover:not(:disabled){background:#4f46e5}
.btng{background:var(--surf2);color:var(--txt);border-color:var(--brd2)}.btng:hover:not(:disabled){background:var(--surf3)}
.btnr{background:var(--red-bg);color:var(--red2);border-color:var(--red-brd)}.btn-sm{padding:4px 10px;font-size:11px;border-radius:6px}

/* ── TABS ── */
.tabs{display:flex;gap:2px;background:var(--surf2);border:1px solid var(--brd);border-radius:var(--radius);padding:3px;margin-bottom:18px;flex-wrap:wrap}
.tab-btn{padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:500;color:var(--txt2);transition:all .15s;white-space:nowrap;background:none;border:none;font-family:inherit}
.tab-btn.active{background:var(--surf);color:var(--txt);box-shadow:0 1px 4px rgba(0,0,0,.5)}
.tab-btn:hover:not(.active){color:var(--txt)}
.tab{padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:500;color:var(--txt2);transition:all .15s;white-space:nowrap}
.tab.active{background:var(--surf);color:var(--txt);box-shadow:0 1px 4px rgba(0,0,0,.5)}
.tab:hover:not(.active){color:var(--txt)}

/* ── PILLS ── */
.pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:10px;font-weight:700;letter-spacing:.3px;line-height:1.5}
.pg{background:var(--green-bg);color:var(--green2);border:1px solid var(--green-brd)}
.pb{background:var(--indigo-bg);color:var(--indigo2);border:1px solid var(--indigo-brd)}
.pa{background:var(--amber-bg);color:var(--amber2);border:1px solid var(--amber-brd)}
.pr{background:var(--red-bg);color:var(--red2);border:1px solid var(--red-brd)}
.pp{background:var(--purple-bg);color:var(--purple2);border:1px solid var(--purple-brd)}
.ps{background:var(--sky-bg);color:var(--sky2);border:1px solid var(--sky-brd)}
.pt{background:var(--teal-bg);color:var(--teal2);border:1px solid var(--teal-brd)}

.lotchip{font-family:var(--mono);font-size:11px;font-weight:600;background:var(--indigo-bg);color:var(--indigo2);padding:2px 8px;border-radius:5px;border:1px solid var(--indigo-brd)}
.autolot-live{font-family:var(--mono);font-size:12px;color:var(--green2);background:var(--green-bg);border:1px solid var(--green-brd);border-radius:var(--radius);padding:7px 12px;display:flex;align-items:center;gap:6px}

/* ── ALERT / TOAST ── */
.alert{padding:9px 15px;border-radius:var(--radius);font-size:12px;font-weight:500;margin-bottom:12px;border:1px solid}
.alert-s{background:var(--green-bg);color:var(--green2);border-color:var(--green-brd)}
.alert-e{background:var(--red-bg);color:var(--red2);border-color:var(--red-brd)}
.alert-w{background:var(--amber-bg);color:var(--amber2);border-color:var(--amber-brd)}

/* ── MISC ── */
.empty-row td{text-align:center!important;color:var(--txt3)!important;padding:32px!important;font-style:italic}
.info-box{background:var(--indigo-bg);border:1px solid var(--indigo-brd);border-radius:var(--radius);padding:11px 15px;margin-bottom:14px;font-size:12px;color:var(--txt2);line-height:1.6}
.info-box strong{color:var(--indigo2)}
.summary-box{background:var(--surf2);border:1px solid var(--brd);border-radius:var(--radius);padding:14px 16px;margin-bottom:14px}
.summary-box .s-row{display:flex;justify-content:space-between;align-items:center;padding:4px 0;font-size:12px}
.summary-box .s-row .s-lbl{color:var(--txt3)}.summary-box .s-row .s-val{font-family:var(--mono);font-weight:600;color:var(--txt)}
.summary-box .s-total{border-top:1px solid var(--brd);margin-top:8px;padding-top:8px;font-weight:700}

/* ── SECTION CARD ── */
.sec-card{background:var(--surf);border:1px solid var(--brd);border-radius:var(--radius-lg);margin-bottom:12px;overflow:hidden;transition:border-color .15s}
.sec-card:hover{border-color:var(--brd2)}
.sec-card-hdr{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:rgba(255,255,255,.012);cursor:pointer;user-select:none}
.sec-card-title{font-size:13px;font-weight:600;color:var(--txt)}
.sec-card-body{padding:0 16px 14px}

/* ── MINI PROGRESS ── */
.mini-prog{display:flex;align-items:center;gap:6px}
.mini-track{height:4px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.08)}
.mini-fill{height:100%;border-radius:99px;transition:width .4s}

/* ── LOGIN ── */
.login-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg)}
.login-box{background:var(--surf);border:1px solid var(--brd);border-radius:var(--radius-xl);padding:36px 40px;width:360px}
.login-logo{width:38px;height:38px;background:var(--indigo);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:700;color:#fff;margin-bottom:14px}
.login-title{font-size:20px;font-weight:700;color:var(--txt);margin-bottom:4px;letter-spacing:-.3px}
.login-sub{font-size:12px;color:var(--txt3);margin-bottom:24px}

/* ── OFFLINE ── */
.offline-badge{background:var(--red-bg);color:var(--red2);border:1px solid var(--red-brd);border-radius:99px;padding:3px 10px;font-size:10px;font-weight:700}

/* ── MODAL ── */
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:1000}
.modal-box{background:var(--surf);border:1px solid var(--brd2);border-radius:var(--radius-xl);width:90%;max-width:680px;max-height:88vh;overflow-y:auto;position:relative;display:flex;flex-direction:column}
.modal-hd{display:flex;align-items:center;justify-content:space-between;padding:18px 22px 14px;border-bottom:1px solid var(--brd);flex-shrink:0}
.modal-title{font-size:15px;font-weight:600;color:var(--txt)}
.modal-close{background:none;border:none;color:var(--txt3);font-size:18px;cursor:pointer;line-height:1;padding:2px 6px;border-radius:4px}
.modal-close:hover{color:var(--txt);background:var(--surf2)}
.modal-body{padding:18px 22px;flex:1;overflow-y:auto}
.modal-ft{display:flex;justify-content:flex-end;gap:8px;padding:14px 22px;border-top:1px solid var(--brd);flex-shrink:0;background:rgba(255,255,255,.012)}
.modal-close-btn{position:absolute;top:12px;right:16px;background:none;border:none;color:var(--txt3);font-size:20px;cursor:pointer;line-height:1;padding:4px}
.modal-close-btn:hover{color:var(--txt)}

/* ── CONFIRM MODAL ── */
.confirm-overlay{position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:1001}
.confirm-box{background:var(--surf);border:1px solid var(--brd2);border-radius:var(--radius-xl);padding:28px 32px;width:380px;text-align:center}

/* ── STEP LABEL ── */
.step-label{font-size:11px;font-weight:700;color:var(--txt3);text-transform:uppercase;letter-spacing:1.2px;margin-bottom:10px;margin-top:4px;padding-bottom:6px;border-bottom:1px solid var(--brd)}

/* ── MONO UTILITY ── */
.mono{font-family:var(--mono)}

/* ── SEL (styled select) ── */
.sel{background:var(--surf2);border:1px solid var(--brd2);border-radius:var(--radius);color:var(--txt);font-size:13px;padding:8px 12px;width:100%;outline:none;font-family:inherit;transition:border .15s;cursor:pointer}
.sel:focus{border-color:var(--indigo);background:var(--surf3)}

/* ────────────────────────────────────────────────────────────
   PRINT STYLES — QR Labels
   Used by Master.jsx QrLabelsTab via window.print()
   ──────────────────────────────────────────────────────────── */

/* Hide everything except the label grid when printing */
@media print {

  /* Page setup — 4mm margins all around, no browser headers/footers */
  @page {
    size: A4 portrait;
    margin: 4mm;
  }

  /* Hide all screen UI */
  .no-print,
  .layout,
  .sidebar,
  .topbar,
  .sb-overlay,
  .pghd,
  .tabs,
  .card-hd,
  .card,
  .stats,
  nav,
  button:not(.label-print-btn) {
    display: none !important;
  }

  /* Reset body for print */
  body {
    background: #fff !important;
    color: #000 !important;
    font-family: 'Inter', sans-serif !important;
    font-size: 10pt !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  /* The label grid — 4 columns × 5 rows = 20 per A4 */
  #print-area,
  .label-grid {
    display: grid !important;
    grid-template-columns: repeat(4, 2in) !important;
    gap: 2mm !important;
    padding: 0 !important;
    margin: 0 !important;
    background: #fff !important;
  }

  /* Each 2×2 inch label cell */
  .label-card {
    width: 2in !important;
    height: 2in !important;
    border: 1px solid #bbb !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 4px !important;
    box-sizing: border-box !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    background: #fff !important;
    overflow: hidden !important;
  }

  /* QR canvas inside label */
  .label-card canvas {
    display: block !important;
    width: 104px !important;
    height: 104px !important;
  }

  /* Code text */
  .label-card .label-code {
    font-family: monospace !important;
    font-weight: 700 !important;
    font-size: 11pt !important;
    margin-top: 3px !important;
    text-align: center !important;
    color: #000 !important;
  }

  /* Type caption */
  .label-card .label-type {
    font-size: 8pt !important;
    color: #444 !important;
    text-align: center !important;
    margin-top: 1px !important;
  }

  /* Force page break every 20 labels (after 5 rows of 4) */
  .label-card:nth-child(20n) {
    page-break-after: always;
    break-after: page;
  }

  /* Make content area full width for print */
  .content,
  .main {
    margin: 0 !important;
    padding: 0 !important;
    max-width: none !important;
  }
    
}
`
