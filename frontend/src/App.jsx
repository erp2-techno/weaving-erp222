import { useState, useEffect } from 'react'
import { CSS } from './styles.js'
import { checkHealth, api } from './api.js'
import { ALL_PAGES } from './pages.js'
import { SvgIco } from './components/UI.jsx'

import Dashboard    from './pages/Dashboard.jsx'
import Planning     from './pages/Planning.jsx'
import Yarn         from './pages/Yarn.jsx'
import Warp         from './pages/Warp.jsx'
import Fabric       from './pages/Fabric.jsx'
import QC           from './pages/QC.jsx'
import Master       from './pages/Master.jsx'
import Reports      from './pages/Reports.jsx'
import Admin        from './pages/Admin.jsx'
import LoomFloor    from './pages/LoomFloor.jsx'
import LoomTimeline from './pages/LoomTimeline.jsx'
import PlanTracker  from './pages/PlanTracker.jsx'
import SubFoSplit   from './pages/SubFoSplit.jsx'
import Costing      from './pages/Costing.jsx'

import OperatorWarp     from './pages/OperatorWarp.jsx'
import OperatorRebeam   from './pages/OperatorRebeam.jsx'
import OperatorLoom     from './pages/OperatorLoom.jsx'
import OperatorRollCut  from './pages/OperatorRollCut.jsx'
import OperatorLoomAssign from './pages/OperatorLoomAssign.jsx'

// ─── Tab routing maps ─────────────────────────────────────────────────────────
const WARP_TAB   = { warp_lots:'warp_lots', warp_prod:'warp_prod', rebeam_lots:'rebeam_lots', rebeam_entry:'rebeam_entry', fabric_beam:'fabric_beam' }
const FABRIC_TAB = { weaving_plans:'weaving_plans', loom_log:'loom_log', roll_cut:'roll_cut' }
const YARN_TAB   = { yarn_stock:'yarn_stock', yarn_consumed:'yarn_consumed', yarn_wip:'odoo_wip', yarn_variance:'variance', yarn_losses:'losses', yarn_tracking:'tracking' }
const QC_TAB     = { qc:'qc', fabric_store:'fabric_store' }

// ─── Sidebar ──────────────────────────────────────────────────────────────────
const SIDEBAR = [
  { section:'Dashboard', items:[
    { key:'dashboard',     label:'Dashboard',       icon:'dashboard' },
  ]},
  { section:'Planning', items:[
    { key:'planning',      label:'Plan Orders',      icon:'planning' },
    { key:'sub_fo',        label:'WARP PLAN',          icon:'planning' },
    //{ key:'plan_tracker',  label:'Plan Tracker',     icon:'planning' },
  ]},
  { section:'Yarn', items:[
    { key:'yarn_stock',    label:'Yarn Stock',       icon:'yarn' },
    { key:'yarn_consumed', label:'Yarn Consumption', icon:'yarn' },
    { key:'yarn_wip',      label:'WIP Stock',        icon:'yarn' },
    { key:'yarn_variance', label:'Yarn Variance',    icon:'yarn' },
    { key:'yarn_losses',   label:'Stage Losses',     icon:'yarn' },
    { key:'yarn_tracking', label:'Lot Tracking',     icon:'yarn' },
  ]},
  { section:'Warp', items:[
    { key:'warp_lots',     label:'Warp Lots',        icon:'warp' },
    { key:'warp_prod',     label:'Warp Production',  icon:'warp' },
    { key:'rebeam_lots',   label:'Weaver Beam Lots',      icon:'warp' },
    { key:'rebeam_entry',  label:'Weaver Beam Entry',     icon:'warp' },
    { key:'fabric_beam',   label:'Weaver Beams',     icon:'warp' },
  ]},
  { section:'Fabric', items:[
    { key:'weaving_plans', label:'Weaving Plans',    icon:'fabric' },
    { key:'loom_floor',    label:'Loom Floor',       icon:'fabric' },
    { key:'loom_timeline', label:'Loom Timeline',    icon:'fabric' },
    { key:'loom_log',      label:'Loom Daily Log',   icon:'fabric' },
    { key:'roll_cut',      label:'Roll Cut',         icon:'fabric' },
  ]},
  { section:'QC', items:[
    { key:'qc',            label:'Quality Control',  icon:'qc' },
    { key:'fabric_store',  label:'Fabric Store',     icon:'qc' },
  ]},
  { section:'Operators', items:[
    { key:'op_warp',        label:'Warping',          icon:'warp' },
    { key:'op_rebeam',      label:'Rebeam',           icon:'warp' },
    { key:'op_loom_assign', label:'Loom Assign',      icon:'fabric' },
    { key:'op_loom',        label:'Loom Log',         icon:'fabric' },
    { key:'op_rollcut',     label:'Roll Cut',         icon:'fabric' },
  ]},
  { section:'Masters', items:[
    { key:'master',        label:'Masters & QR Labels', icon:'master' },
  ]},
  { section:'Costing', items:[
    { key:'costing',       label:'Costing',          icon:'reports' },
  ]},
  { section:'Reports', items:[
    { key:'reports',       label:'Reports',          icon:'reports' },
  ]},
  { section:'Admin', items:[
    { key:'admin',         label:'Admin',            icon:'admin' },
  ]},
]

// Operator pages — full screen, no sidebar/topbar chrome
const OPERATOR_PAGES = new Set(['op_warp', 'op_rebeam', 'op_loom', 'op_rollcut', 'op_loom_assign'])

const PAGE_LABELS = {}
SIDEBAR.forEach(s => s.items.forEach(i => { PAGE_LABELS[i.key] = i.label }))

function initials(name) {
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

// ─── Login ────────────────────────────────────────────────────────────────────
function Login({ onLogin }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err,  setErr]  = useState('')
  const [busy, setBusy] = useState(false)

  async function go() {
    if (!user || !pass) return setErr('Enter username and password')
    setBusy(true); setErr('')
    const d = await api('POST', '/auth/login', { username:user, password:pass })
    setBusy(false)
    if (d?.error) return setErr(d.error)
    if (d?.user)  onLogin(d.user)
  }

  return (
    <div className="login-wrap">
      <div className="login-box">
        <div className="login-logo">W</div>
        <div className="login-title">Weaving ERP</div>
        <div className="login-sub">Waterjet production management</div>
        {err && <div className="alert alert-e">{err}</div>}
        <div className="fw">
          <label>Username</label>
          <input value={user} onChange={e => setUser(e.target.value)}
            onKeyDown={e => e.key==='Enter' && go()} autoFocus />
        </div>
        <div className="fw">
          <label>Password</label>
          <input type="password" value={pass} onChange={e => setPass(e.target.value)}
            onKeyDown={e => e.key==='Enter' && go()} />
        </div>
        <button className="btn btnp"
          style={{ width:'100%', justifyContent:'center', marginTop:6 }}
          onClick={go} disabled={busy}>
          {busy ? 'Signing in...' : 'Sign In'}
        </button>
      </div>
    </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [cu, setCu]             = useState(null)
  const [page, setPage]         = useState('dashboard')
  const [offline, setOffline]   = useState(false)
  const [alert, setAlert]       = useState(null)
  const [dd, setDd]             = useState({})
  const [pages, setPages]       = useState(ALL_PAGES)
  const [millSettings, setMs]   = useState({})
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  useEffect(() => {
    if (isMobile) setSidebarOpen(false)
  }, [page, isMobile])

  useEffect(() => {
    const s = document.createElement('style')
    s.textContent = CSS
    document.head.appendChild(s)
    let meta = document.querySelector('meta[name="viewport"]')
    if (!meta) { meta = document.createElement('meta'); meta.name='viewport'; document.head.appendChild(meta) }
    meta.content = 'width=device-width, initial-scale=1, maximum-scale=1'
    return () => document.head.removeChild(s)
  }, [])

  useEffect(() => {
    const stored = localStorage.getItem('erp_user')
    if (stored) {
      try {
        const u = JSON.parse(stored)
        // Fetch fresh permissions every time page loads
        api('GET', '/auth/me').then(d => {
          if (d?.user) {
            localStorage.setItem('erp_user', JSON.stringify(d.user))
            boot(d.user)
          } else {
            localStorage.clear()
            setCu(null)
          }
        })
      } catch {
        localStorage.clear()
        setCu(null)
      }
    }
  }, [])

  function showAlert(msg, type='s') {
    setAlert({ msg, type })
    setTimeout(() => setAlert(null), 3500)
  }

  async function loadDropdowns() {
    const [customers, fabricSpecs, looms, yarn] = await Promise.all([
      api('GET', '/master/customers'),
      api('GET', '/master/fabric_specs'),
      api('GET', '/master/looms'),
      api('GET', '/master/yarn'),
    ])
    setDd({
      customers:    customers?.rows   || [],
      fabric_specs: fabricSpecs?.rows || [],
      looms:        looms?.rows       || [],
      yarn:         yarn?.rows        || [],
    })
  }

  async function loadMillSettings() {
    const d = await api('GET', '/settings/mill')
    if (d && !d.error) setMs(d)
  }

  async function boot(user) {
    setCu(user)
    const ok = await checkHealth()
    setOffline(!ok)
    loadDropdowns()
    loadMillSettings()
  }

  function login(user) {
    localStorage.clear()
    localStorage.setItem('erp_user', JSON.stringify(user))
    boot(user)
  }

  function logout() {
    localStorage.clear()
    setCu(null); setPage('dashboard'); setSidebarOpen(false); setDd({}); setMs({})
  }

  // ─── Permissions ───────────────────────────────────────────────────────────
  const hasAccessRecords = cu?.has_access_records === true ||
    (cu?.access && Object.keys(cu.access).length > 0)

  function perm(pageKey) {
    if (cu?.role_name === 'Admin') return { can_view:true, can_create:true, can_edit:true, can_delete:true }
    if (hasAccessRecords) return cu.access[pageKey] || { can_view:false, can_create:false, can_edit:false, can_delete:false }
    return { can_view:false, can_create:false, can_edit:false, can_delete:false }
  }

  function canView(pageKey) {
    if (cu?.role_name === 'Admin') return true
    if (hasAccessRecords) return cu?.access?.[pageKey]?.can_view === true
    return false
  }

  // ─── Page resolver ─────────────────────────────────────────────────────────
  function resolvePage() {
    const p = perm(page)
    if (!p.can_view && cu?.role_name !== 'Admin') {
      return (
        <div style={{ display:'flex', flexDirection:'column', alignItems:'center',
          justifyContent:'center', padding:80, textAlign:'center' }}>
          <div style={{ fontSize:40, marginBottom:16 }}>🔒</div>
          <div style={{ fontSize:16, fontWeight:600, color:'var(--txt)', marginBottom:8 }}>Access Denied</div>
          <div style={{ fontSize:13, color:'var(--txt3)' }}>You don't have permission to view this page.</div>
          <div style={{ fontSize:12, color:'var(--txt3)', marginTop:4 }}>Contact your administrator.</div>
        </div>
      )
    }

    // Tab-routed pages
    if (WARP_TAB[page])   return <Warp   dd={dd} perm={perm(page)} cu={cu} offline={offline} showAlert={showAlert} initTab={WARP_TAB[page]}/>
    if (FABRIC_TAB[page]) return <Fabric dd={dd} perm={perm(page)} cu={cu} offline={offline} showAlert={showAlert} initTab={FABRIC_TAB[page]}/>
    if (YARN_TAB[page])   return <Yarn   dd={dd} perm={perm(page)} cu={cu} offline={offline} showAlert={showAlert} initTab={YARN_TAB[page]}/>
    if (QC_TAB[page])     return <QC     perm={perm(page)} cu={cu} offline={offline} showAlert={showAlert} initTab={QC_TAB[page]}/>

    switch (page) {
      case 'dashboard':     return <Dashboard showAlert={showAlert}/>
      case 'planning':      return <Planning dd={dd} perm={perm('planning')} cu={cu} offline={offline} showAlert={showAlert} millSettings={millSettings}/>
      case 'sub_fo':        return <SubFoSplit showAlert={showAlert}/>
      case 'plan_tracker':  return <PlanTracker showAlert={showAlert}/>
      case 'loom_floor':    return <LoomFloor perm={perm('loom_floor')} showAlert={showAlert} millSettings={millSettings}/>
      case 'loom_timeline': return <LoomTimeline perm={perm('loom_timeline')} showAlert={showAlert}/>
      case 'costing':       return <Costing perm={perm('costing')} showAlert={showAlert}/>
      case 'master':        return <Master showAlert={showAlert}/>
      case 'reports':       return <Reports/>
      case 'admin':         return <Admin cu={cu} showAlert={showAlert} pages={pages} setPages={setPages}/>
      // Operator pages — full screen, rendered inside content area
      case 'op_warp':       return <OperatorWarp    cu={cu} showAlert={showAlert}/>
      case 'op_rebeam':     return <OperatorRebeam  cu={cu} showAlert={showAlert}/>
      case 'op_loom':       return <OperatorLoom    cu={cu} showAlert={showAlert}/>
      case 'op_rollcut':    return <OperatorRollCut cu={cu} showAlert={showAlert}/>
      case 'op_loom_assign': return <OperatorLoomAssign cu={cu} showAlert={showAlert}/>

      default:              return <Dashboard showAlert={showAlert}/>
    }
  }

  if (!cu) return <Login onLogin={login}/>

  // Operator pages — strip all chrome (sidebar, topbar, padding)
  if (OPERATOR_PAGES.has(page)) {
    return (
      <div style={{ minHeight:'100vh', background:'var(--bg)' }}>
        {/* Minimal top strip — just back button + user */}
        <div style={{
          position:'sticky', top:0, zIndex:100,
          background:'var(--surf)', borderBottom:'1px solid var(--brd)',
          display:'flex', alignItems:'center', gap:10, padding:'8px 14px',
        }}>
          <button
            onClick={() => setPage('dashboard')}
            style={{ background:'var(--surf2)', border:'1px solid var(--brd2)', borderRadius:8,
              padding:'6px 14px', fontSize:13, fontWeight:600, color:'var(--txt)', cursor:'pointer' }}>
            ← Exit
          </button>
          <div style={{ fontSize:13, fontWeight:600, color:'var(--txt)', flex:1 }}>
            {PAGE_LABELS[page]}
          </div>
          {offline && <span style={{ fontSize:10, color:'var(--red2)', fontWeight:700 }}>OFFLINE</span>}
          {alert && (
            <div className={`alert alert-${alert.type}`}
              style={{ margin:0, padding:'4px 12px', fontSize:12 }}>
              {alert.msg}
            </div>
          )}
        </div>
        {resolvePage()}
      </div>
    )
  }

  // Normal layout — sidebar + topbar
  return (
    <div className="layout">

      <div className={`sb-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)} />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sb-logo">
          <div className="sb-logo-mark">W</div>
          <div className="sb-logo-title">Weaving ERP</div>
          <div className="sb-logo-sub">Waterjet · {millSettings.total_looms || 48} looms</div>
        </div>

        {SIDEBAR.map(s => {
          const visibleItems = s.items.filter(item => canView(item.key))
          if (visibleItems.length === 0) return null
          return (
            <div key={s.section}>
              <div className="sb-section">{s.section}</div>
              {visibleItems.map(item => (
                <div key={item.key}
                  className={`sb-item ${page === item.key ? 'active' : ''}`}
                  onClick={() => { setPage(item.key); if (isMobile) setSidebarOpen(false) }}>
                  <SvgIco k={item.icon} />
                  {item.label}
                </div>
              ))}
            </div>
          )
        })}

        <div className="sb-bottom">
          <div style={{ display:'flex', alignItems:'center', gap:9, marginBottom:9 }}>
            <div className="sb-avatar">{initials(cu.full_name || cu.username)}</div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:12, fontWeight:600, color:'var(--txt)',
                overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                {cu.full_name || cu.username}
              </div>
              <div style={{ fontSize:10, color:'var(--txt3)', marginTop:1 }}>{cu.role_name || 'User'}</div>
            </div>
          </div>
          <button className="btn btng btn-sm"
            style={{ width:'100%', justifyContent:'center', gap:6 }}
            onClick={logout}>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M10 3h3a1 1 0 011 1v8a1 1 0 01-1 1h-3"/>
              <line x1="7" y1="8" x2="15" y2="8"/>
              <polyline points="12 5 15 8 12 11"/>
            </svg>
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <button className="hamburger"
            onClick={() => setSidebarOpen(v => !v)} aria-label="Toggle menu">
            <span style={sidebarOpen ? { transform:'rotate(45deg) translate(5px,5px)' } : {}}/>
            <span style={sidebarOpen ? { opacity:0 } : {}}/>
            <span style={sidebarOpen ? { transform:'rotate(-45deg) translate(5px,-5px)' } : {}}/>
          </button>

          {isMobile && (
            <div style={{ fontSize:13, fontWeight:600, color:'var(--txt)', flex:1 }}>
              {PAGE_LABELS[page] || 'Dashboard'}
            </div>
          )}

          {offline && <span className="offline-badge">⚡ Offline</span>}

          {alert && (
            <div className={`alert alert-${alert.type}`}
              style={{ margin:0, padding:'5px 14px', fontSize:12,
                maxWidth: isMobile ? '60vw' : 'none',
                overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
              {alert.msg}
            </div>
          )}

          <div style={{ marginLeft:'auto', fontSize:11, color:'var(--txt3)', whiteSpace:'nowrap' }}>
            {new Date().toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
          </div>
        </div>

        <div className="content">
          {resolvePage()}
        </div>
      </div>
    </div>
  )
}
