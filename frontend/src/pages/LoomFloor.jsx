import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '../api.js'
import { EditModal } from '../components/UI.jsx'

/* ── Loom icon SVG ── */
function LoomIcon({ status, size = 22 }) {
  if (status === 'running') return (
    <svg width={size} height={14} viewBox="0 0 22 14" style={{display:'block',marginBottom:3}}>
      <rect x="0" y="4" width="22" height="6" rx="2" fill="none" stroke="#639922" strokeWidth="1"/>
      {[4,8,12,16,20].map((x,i) => (
        <line key={x} x1={x} y1="0" x2={x} y2="14" stroke="#639922" strokeWidth="0.8"
          strokeDasharray="2 2" style={{animation:`lweave 0.4s linear infinite ${i*0.13}s`}}/>
      ))}
    </svg>
  )
  if (status === 'free') return (
    <svg width={size} height={14} viewBox="0 0 22 14" style={{display:'block',marginBottom:3}}>
      <rect x="0" y="4" width="22" height="6" rx="2" fill="none" stroke="#378ADD" strokeWidth="1" strokeDasharray="3 2"/>
    </svg>
  )
  return (
    <svg width={size} height={14} viewBox="0 0 22 14" style={{display:'block',marginBottom:3}}>
      <rect x="0" y="4" width="22" height="6" rx="2" fill="none" stroke="#BA7517" strokeWidth="1"/>
      <line x1="6" y1="2" x2="16" y2="12" stroke="#BA7517" strokeWidth="1.2"/>
      <line x1="16" y1="2" x2="6" y2="12" stroke="#BA7517" strokeWidth="1.2"/>
    </svg>
  )
}

/* ── derive status from real entries ──
   running  → has active weaving plan with loom assigned + log entry today
   free     → loom active, no assigned plan
   maintenance → loom status = Under Maintenance
*/
function deriveStatus(loom, plans, todayLogs) {
  if (loom.status === 'Under Maintenance') return 'maintenance'
  const plan = plans.find(p => String(p.loom_id) === String(loom.loom_id) && ['Loom Assigned','Running'].includes(p.status))
  if (!plan) return 'free'
  const log = todayLogs.find(l => String(l.plan_id) === String(plan.plan_id))
  return { status:'running', plan, metres_today: log?.metres_today || 0, target_metres: plan.target_metres || 400, shift: log?.shift || 'A', last_log_time: log?.log_time || null }
}

function buildLoomData(looms, plans, todayLogs) {
  return looms.map(l => {
    const derived = deriveStatus(l, plans, todayLogs)
    if (typeof derived === 'object') {
      return { ...l, ...derived }
    }
    return { ...l, status: derived, metres_today: 0, target_metres: 0 }
  })
}

/* ── mock for offline/demo ── */
function mockData() {
  const specs   = ['150D Plain','200D Twill','300D Satin','250D Plain','180D Twill']
  const pos     = ['PO-2025-0041','PO-2025-0042','PO-2025-0043','PO-2025-0044','PO-2025-0045','PO-2025-0046','PO-2025-0047']
  const reasons = ['Warp change','Reed repair','Beam change','Lubrication','Nozzle check']
  return Array.from({length:48},(_,i)=>{
    const n = i+1
    const r = Math.random()
    const status = r < 0.71 ? 'running' : r < 0.87 ? 'free' : 'maintenance'
    const po_no = status==='running' ? pos[i%pos.length] : null
    const spec_name = status==='running' ? specs[i%specs.length] : status==='maintenance' ? reasons[i%reasons.length] : null
    const target_metres = status==='running' ? (spec_name?.includes('300D')?300:spec_name?.includes('200D')?380:400) : 0
    const metres_today = status==='running' ? Math.floor(Math.random()*target_metres*0.85+target_metres*0.1) : 0
    const shift = status==='running' ? ['A','B','C'][Math.floor(Math.random()*3)] : null
    const last_log_time = status==='running' ? new Date(Date.now()-Math.random()*3600000).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) : null
    return { loom_id:n, loom_no:`L-${String(n).padStart(2,'0')}`, status, po_no, spec_name, metres_today, target_metres, shift, last_log_time, plan_no:po_no }
  })
}

export default function LoomFloor({ perm, showAlert }) {
  const [looms, setLooms]       = useState([])
  const [loading, setLoading]   = useState(true)
  const [isDemo, setIsDemo]     = useState(false)
  const [lastUpdate, setLast]   = useState(null)
  const [filter, setFilter]     = useState('all')
  const [search, setSearch]     = useState('')
  const [selected, setSelected] = useState(null)
  const [plans, setPlans]       = useState([])
  const [assignPlan, setAssignPlan] = useState('')
  const [showAssign, setShowAssign] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [spinning, setSpinning] = useState(false)
  const isMounted = useRef(true)

  useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, [])

  const load = useCallback(async () => {
    setSpinning(true)
    try {
      /* fetch looms + active weaving plans + today's loom log totals in parallel */
      const [loomRes, planRes, logRes] = await Promise.all([
        api('GET', '/master/looms'),
        api('GET', '/fabric/weaving_plans'),
        api('GET', '/fabric/loom_log/today_summary'),
      ])

      if (!isMounted.current) return

      const loomRows = loomRes?.rows || []
      const planRows = planRes?.rows || []
      const logRows  = logRes?.rows  || []

      if (loomRows.length === 0) {
        setLooms(mockData()); setIsDemo(true)
      } else {
        const built = buildLoomData(loomRows, planRows, logRows)
        setLooms(built); setIsDemo(false)
      }
      setLast(new Date())
    } catch {
      if (!isMounted.current) return
      setLooms(mockData()); setIsDemo(true)
    }
    setSpinning(false)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  /* ── derived stats ── */
  const nRun   = looms.filter(l => l.status === 'running').length
  const nFree  = looms.filter(l => l.status === 'free').length
  const nMaint = looms.filter(l => l.status === 'maintenance').length
  const total  = looms.length || 48
  const util   = Math.round((nRun / total) * 100)
  const totM   = looms.reduce((s, l) => s + (+l.metres_today || 0), 0)

  /* ── filter ── */
  function isVisible(l) {
    const sMap = { run:'running', free:'free', maint:'maintenance' }
    const fOk = filter === 'all' || l.status === sMap[filter]
    const q   = search.toLowerCase()
    const sOk = !q || l.loom_no?.toLowerCase().includes(q) || (l.po_no||'').toLowerCase().includes(q) || (l.spec_name||'').toLowerCase().includes(q)
    return fOk && sOk
  }
  const visCount = looms.filter(isVisible).length

  /* ── open assign modal ── */
  async function openAssign(loom) {
    const d = await api('GET', '/fabric/weaving_plans')
    const pending = (d?.rows || []).filter(p => !p.loom_id && p.status === 'Pending Loom Assignment')
    setPlans(pending); setAssignPlan(''); setShowAssign(true)
  }

  async function doAssign() {
    if (!assignPlan) return showAlert('Select a plan', 'e')
    setSaving(true)
    const d = await api('PUT', `/fabric/weaving_plans/${assignPlan}`, { loom_id: selected.loom_id, status: 'Loom Assigned' })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`${selected.loom_no} assigned`, 's')
    setShowAssign(false); setSelected(null); load()
  }

  /* ── loom card ── */
  function LoomCard({ l }) {
    const vis = isVisible(l)
    if (!vis) return null
    const s   = l.status
    const pct = l.target_metres ? Math.min(100, Math.round((l.metres_today / l.target_metres) * 100)) : 0
    const barColor = pct >= 80 ? '#639922' : pct >= 50 ? '#BA7517' : '#E24B4A'

    const cardStyle = {
      borderRadius: 8, padding: '9px 9px 8px',
      border: `0.5px solid ${s==='running'?'#97C459':s==='free'?'#85B7EB':'#EF9F27'}`,
      background: s==='running'?'#EAF3DE':s==='free'?'#E6F1FB':'#FAEEDA',
      cursor: 'pointer', transition: 'transform .1s',
    }
    const numColor = s==='running'?'#27500A':s==='free'?'#0C447C':'#633806'
    const dotColor = s==='running'?'#639922':s==='free'?'#378ADD':'#BA7517'

    return (
      <div style={cardStyle} onClick={() => setSelected(l)}
        onMouseEnter={e=>e.currentTarget.style.transform='translateY(-2px)'}
        onMouseLeave={e=>e.currentTarget.style.transform=''}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:4}}>
          <span style={{fontSize:10,fontWeight:500,color:numColor}}>{l.loom_no}</span>
          <span style={{width:7,height:7,borderRadius:'50%',background:dotColor,display:'inline-block',
            animation:s==='running'?'lfpulse 1.8s ease-in-out infinite':undefined}}/>
        </div>
        <LoomIcon status={s}/>
        {s==='running' && <>
          <div style={{fontSize:9,color:'#3B6D11',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',marginBottom:2}}>{l.po_no}</div>
          <div style={{fontSize:12,fontWeight:500,color:'#27500A',lineHeight:1.1}}>{l.metres_today}<span style={{fontSize:8,fontWeight:400}}> m</span></div>
          <div style={{height:3,background:'rgba(99,153,34,.2)',borderRadius:99,marginTop:5,overflow:'hidden'}}>
            <div style={{height:'100%',width:`${pct}%`,background:barColor,borderRadius:99}}/>
          </div>
        </>}
        {s==='free'  && <div style={{fontSize:11,color:'#0C447C',fontWeight:500}}>Free</div>}
        {s==='maint' || s==='maintenance' ? <>
          <div style={{fontSize:9,color:'#854F0B',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',marginBottom:2}}>{l.spec_name}</div>
          <div style={{fontSize:10,color:'#633806',fontWeight:500}}>Offline</div>
        </> : null}
      </div>
    )
  }

  /* ── modal ── */
  function LoomModal() {
    if (!selected) return null
    const l = selected
    const s = l.status
    const bgCol  = s==='running'?'#EAF3DE':s==='free'?'#E6F1FB':'#FAEEDA'
    const txtCol = s==='running'?'#27500A':s==='free'?'#0C447C':'#633806'
    const brdCol = s==='running'?'#97C459':s==='free'?'#85B7EB':'#EF9F27'
    const sLabel = s==='running'?'Running':s==='free'?'Free':'Maintenance'
    const pct    = l.target_metres ? Math.min(100,Math.round(l.metres_today/l.target_metres*100)) : 0
    const barCol = pct>=80?'#639922':pct>=50?'#BA7517':'#E24B4A'

    return (
      <div style={{minHeight:380,background:'rgba(0,0,0,.5)',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:12,marginTop:14}}
        onClick={e=>e.target===e.currentTarget&&setSelected(null)}>
        <div style={{background:'var(--surf,#fff)',border:'0.5px solid rgba(0,0,0,.15)',borderRadius:12,padding:'20px 22px',width:320,position:'relative',animation:'lfadein .15s ease-out'}}>
          <button onClick={()=>setSelected(null)} style={{position:'absolute',top:10,right:12,background:'none',border:'none',fontSize:18,cursor:'pointer',color:'var(--txt3,#888)',lineHeight:1}}>×</button>

          <div style={{display:'flex',alignItems:'flex-start',gap:12,marginBottom:14}}>
            <div style={{width:40,height:40,borderRadius:8,background:bgCol,border:`0.5px solid ${brdCol}`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <LoomIcon status={s} size={24}/>
            </div>
            <div>
              <div style={{fontSize:16,fontWeight:500,marginBottom:4}}>{l.loom_no}</div>
              <span style={{display:'inline-flex',alignItems:'center',gap:4,padding:'2px 8px',borderRadius:99,fontSize:11,fontWeight:500,background:bgCol,color:txtCol,border:`0.5px solid ${brdCol}`}}>
                <span style={{width:6,height:6,borderRadius:'50%',background:txtCol,display:'inline-block'}}/>
                {sLabel}
              </span>
            </div>
          </div>

          {s==='running' && <>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:14}}>
              {[
                ['Plan order', l.plan_no||l.po_no||'—', '#185FA5'],
                ['Fabric spec', l.spec_name||'—', null],
                ['Metres today', `${l.metres_today} m`, '#3B6D11'],
                ['Target', `${l.target_metres||'—'} m`, null],
                ['Shift', l.shift||'A', null],
                ['Last entry', l.last_log_time||'—', null],
              ].map(([lbl,val,col])=>(
                <div key={lbl} style={{background:'var(--color-background-secondary,#f5f5f5)',borderRadius:8,padding:'9px 11px'}}>
                  <div style={{fontSize:9,color:'var(--color-text-tertiary,#999)',fontWeight:500,textTransform:'uppercase',letterSpacing:.5,marginBottom:3}}>{lbl}</div>
                  <div style={{fontSize:13,fontWeight:500,color:col||'var(--color-text-primary)'}}>{val}</div>
                </div>
              ))}
            </div>
            <div style={{marginBottom:14}}>
              <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'var(--color-text-secondary,#666)',marginBottom:5}}>
                <span>Progress to target</span>
                <span style={{fontWeight:500,color:barCol}}>{pct}%</span>
              </div>
              <div style={{height:6,background:'var(--color-background-secondary,#f0f0f0)',borderRadius:99,overflow:'hidden'}}>
                <div style={{height:'100%',width:`${pct}%`,background:barCol,borderRadius:99,transition:'width .4s'}}/>
              </div>
            </div>
          </>}

          {s==='free' && (
            <div style={{background:'#E6F1FB',border:'0.5px solid #85B7EB',borderRadius:8,padding:12,marginBottom:14,textAlign:'center',color:'#0C447C',fontSize:12,fontWeight:500}}>
              Available — no plan assigned
            </div>
          )}

          {(s==='maintenance'||s==='maint') && (
            <div style={{background:'#FAEEDA',border:'0.5px solid #EF9F27',borderRadius:8,padding:12,marginBottom:14}}>
              <div style={{fontSize:9,color:'#854F0B',fontWeight:500,textTransform:'uppercase',letterSpacing:.5,marginBottom:3}}>Maintenance reason</div>
              <div style={{fontSize:13,color:'#633806',fontWeight:500}}>{l.spec_name||'Scheduled maintenance'}</div>
            </div>
          )}

          {s==='free' && perm?.can_edit && (
            <button onClick={()=>{openAssign(l)}} style={{width:'100%',padding:9,borderRadius:8,fontSize:12,fontWeight:500,cursor:'pointer',border:'0.5px solid var(--color-border-info)',background:'var(--color-background-info)',color:'var(--color-text-info)',fontFamily:'inherit'}}>
              Assign plan order to {l.loom_no}
            </button>
          )}
          {s==='running' && (
            <button onClick={()=>setSelected(null)} style={{width:'100%',padding:9,borderRadius:8,fontSize:12,fontWeight:500,cursor:'pointer',border:'0.5px solid #97C459',background:'#EAF3DE',color:'#27500A',fontFamily:'inherit'}}>
              View loom log entries for {l.loom_no}
            </button>
          )}
          {(s==='maintenance'||s==='maint') && perm?.can_edit && (
            <button onClick={async()=>{
              await api('PUT',`/master/looms/${l.loom_id}`,{...l,status:'Active'})
              showAlert(`${l.loom_no} marked ready`,'s')
              setSelected(null); load()
            }} style={{width:'100%',padding:9,borderRadius:8,fontSize:12,fontWeight:500,cursor:'pointer',border:'0.5px solid #EF9F27',background:'#FAEEDA',color:'#633806',fontFamily:'inherit'}}>
              Mark {l.loom_no} as ready
            </button>
          )}
        </div>
      </div>
    )
  }

  const filterColors = {
    all:  { on:'var(--txt,#111)', bg:'var(--surf3,#eee)', brd:'var(--txt,#111)' },
    run:  { on:'#27500A', bg:'#EAF3DE', brd:'#3B6D11' },
    free: { on:'#0C447C', bg:'#E6F1FB', brd:'#185FA5' },
    maint:{ on:'#633806', bg:'#FAEEDA', brd:'#854F0B' },
  }

  return (
    <div style={{position:'relative'}}>
      <style>{`
        @keyframes lfpulse{0%,100%{opacity:1}50%{opacity:.25}}
        @keyframes lweave{0%{stroke-dashoffset:4}100%{stroke-dashoffset:0}}
        @keyframes lfadein{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
        @keyframes lfspin{to{transform:rotate(360deg)}}
      `}</style>

      {/* Header */}
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:20,flexWrap:'wrap',gap:10}}>
        <div>
          <div style={{fontSize:17,fontWeight:600,color:'var(--txt,#111)'}}>Loom floor monitor</div>
          <div style={{fontSize:11,color:'var(--txt3,#999)',marginTop:3}}>{total} waterjet looms · 6 rows of 8 · live from daily log entries</div>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          {isDemo
            ? <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'3px 10px',borderRadius:99,fontSize:11,fontWeight:500,background:'#FAEEDA',color:'#633806',border:'0.5px solid #EF9F27'}}>
                <span style={{width:6,height:6,borderRadius:'50%',background:'#BA7517',display:'inline-block'}}/>Demo data
              </span>
            : <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'3px 10px',borderRadius:99,fontSize:11,fontWeight:500,background:'var(--green-bg,#EAF3DE)',color:'var(--green,#3B6D11)',border:'0.5px solid var(--green-brd,#97C459)'}}>
                <span style={{width:6,height:6,borderRadius:'50%',background:'var(--green,#639922)',display:'inline-block',animation:'lfpulse 1.6s ease-in-out infinite'}}/>Live
              </span>
          }
          {lastUpdate && <span style={{fontSize:10,color:'var(--txt3,#999)'}}>Updated {lastUpdate.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</span>}
          <button onClick={load} style={{display:'flex',alignItems:'center',gap:5,padding:'5px 12px',fontSize:11,borderRadius:8,border:'0.5px solid var(--brd,#ccc)',background:'var(--surf2,#fafafa)',color:'var(--txt2,#555)',cursor:'pointer',fontFamily:'inherit'}}>
            <svg style={spinning?{animation:'lfspin .7s linear infinite'}:{}} width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M13.5 8A5.5 5.5 0 1 1 8 2.5c1.6 0 3 .68 4 1.76"/><polyline points="12 1 16 5 12 5 12 1"/></svg>
            Refresh
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:12,marginBottom:16}}>
        {[
          {lbl:'Running', val:nRun, sub:`${util}% utilisation`, accent:'#639922', valCol:'#3B6D11'},
          {lbl:'Free looms', val:nFree, sub:'Ready to assign', accent:'#378ADD', valCol:'#185FA5'},
          {lbl:'Maintenance', val:nMaint, sub:'Offline now', accent:'#BA7517', valCol:'#854F0B'},
          {lbl:'Metres today', val:totM.toLocaleString('en-IN'), sub:'All shifts combined', accent:'#534AB7', valCol:'#3C3489'},
        ].map((k,i)=>(
          <div key={i} style={{background:'var(--surf,#fff)',border:'0.5px solid var(--brd,#e5e7eb)',borderRadius:12,padding:'14px 16px',position:'relative',overflow:'hidden'}}>
            <div style={{position:'absolute',top:0,left:0,right:0,height:2,background:k.accent,borderRadius:'2px 2px 0 0'}}/>
            <div style={{fontSize:10,color:'var(--txt3,#999)',fontWeight:600,textTransform:'uppercase',letterSpacing:.9,marginBottom:7}}>{k.lbl}</div>
            <div style={{fontSize:24,fontWeight:600,color:k.valCol,fontFamily:'var(--mono,monospace)',lineHeight:1}}>{k.val}</div>
            <div style={{fontSize:10,color:'var(--txt3,#999)',marginTop:5}}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Utilisation bar */}
      <div style={{marginBottom:16}}>
        <div style={{height:5,background:'var(--surf2,#f3f4f6)',borderRadius:99,overflow:'hidden',display:'flex',gap:2,marginBottom:7}}>
          <div style={{width:`${Math.round(nRun/total*100)}%`,background:'#639922',height:'100%',borderRadius:99,transition:'width .5s'}}/>
          <div style={{width:`${Math.round(nFree/total*100)}%`,background:'#378ADD',height:'100%',borderRadius:99,transition:'width .5s'}}/>
          <div style={{width:`${Math.round(nMaint/total*100)}%`,background:'#BA7517',height:'100%',borderRadius:99,transition:'width .5s'}}/>
        </div>
        <div style={{display:'flex',gap:14,flexWrap:'wrap'}}>
          {[['#639922','Running',nRun],['#378ADD','Free',nFree],['#BA7517','Maintenance',nMaint]].map(([c,l,n])=>(
            <span key={l} style={{fontSize:11,color:'var(--txt2,#666)',display:'flex',alignItems:'center',gap:5}}>
              <span style={{width:8,height:8,borderRadius:'50%',background:c,display:'inline-block'}}/>
              {l} · {Math.round(n/total*100)}%
            </span>
          ))}
        </div>
      </div>

      {/* Filter + search */}
      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:16}}>
        {[['all','All '+total],['run','Running'],['free','Free'],['maint','Maintenance']].map(([f,lbl])=>{
          const on = filter===f; const c = filterColors[f]
          return (
            <button key={f} onClick={()=>setFilter(f)} style={{padding:'5px 14px',borderRadius:99,fontSize:12,fontWeight:500,cursor:'pointer',fontFamily:'inherit',
              border:`0.5px solid ${on?c.brd:'var(--brd,#d1d5db)'}`,
              background:on?c.bg:'var(--surf2,#f9fafb)',
              color:on?c.on:'var(--txt2,#666)',transition:'all .12s'}}>
              {lbl}
            </button>
          )
        })}
        <div style={{position:'relative',flexShrink:0}}>
          <svg style={{position:'absolute',left:9,top:'50%',transform:'translateY(-50%)',opacity:.4,pointerEvents:'none'}} width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="6.5" cy="6.5" r="4.5"/><line x1="10" y1="10" x2="14" y2="14"/></svg>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Loom / PO / spec..."
            style={{paddingLeft:28,paddingRight:10,paddingTop:5,paddingBottom:5,borderRadius:99,border:'0.5px solid var(--brd,#d1d5db)',background:'var(--surf2,#f9fafb)',color:'var(--txt,#111)',fontSize:12,width:165,fontFamily:'inherit',outline:'none'}}/>
        </div>
        <span style={{marginLeft:'auto',fontSize:11,color:'var(--txt3,#999)'}}>{visCount} looms shown</span>
      </div>

      {/* Floor */}
      {loading ? (
        <div style={{textAlign:'center',padding:48,color:'var(--txt3,#999)',fontSize:13}}>Loading loom data...</div>
      ) : (
        <div>
          {Array.from({length:6},(_,row)=>{
            const rowLooms = looms.slice(row*8, row*8+8)
            const rRun  = rowLooms.filter(l=>l.status==='running').length
            const rFree = rowLooms.filter(l=>l.status==='free').length
            const rS = String(row*8+1).padStart(2,'0'), rE = String(row*8+8).padStart(2,'0')
            return (
              <div key={row}>
                <div style={{display:'flex',alignItems:'center',gap:10,margin:'12px 0 7px',padding:'0 2px'}}>
                  <span style={{fontSize:10,fontWeight:700,color:'var(--txt3,#999)',letterSpacing:'1.2px',textTransform:'uppercase',whiteSpace:'nowrap'}}>Row {row+1}</span>
                  <span style={{fontSize:10,color:'#3B6D11',whiteSpace:'nowrap'}}>{rRun} running</span>
                  <span style={{fontSize:10,color:'#185FA5',whiteSpace:'nowrap'}}>· {rFree} free</span>
                  <div style={{flex:1,height:'0.5px',background:'var(--brd,#e5e7eb)'}}/>
                  <span style={{fontSize:10,color:'var(--txt3,#999)',whiteSpace:'nowrap'}}>L-{rS}–L-{rE}</span>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'repeat(8,minmax(0,1fr))',gap:6,marginBottom:4}}>
                  {rowLooms.map(l => <LoomCard key={l.loom_id} l={l}/>)}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Loom detail modal */}
      <LoomModal/>

      {/* Assign plan modal */}
      {showAssign && (
        <EditModal title={`Assign plan to ${selected?.loom_no}`} onClose={()=>setShowAssign(false)}>
          <div className="fw">
            <label>Weaving plan (pending loom assignment)</label>
            <select value={assignPlan} onChange={e=>setAssignPlan(e.target.value)}>
              <option value="">-- Select plan --</option>
              {plans.map(p=><option key={p.plan_id} value={p.plan_id}>{p.plan_no} — {p.fabric_beam_lot||''} — {p.po_no||''}</option>)}
            </select>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowAssign(false)}>Cancel</button>
            <button className="btn btnp" onClick={doAssign} disabled={saving}>{saving?'Saving...':'Assign'}</button>
          </div>
        </EditModal>
      )}
    </div>
  )
}
