import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'
import { StatusPill, LotChip, Sel, Fw } from '../components/UI.jsx'

function fmtDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })
}
function daysBetween(a, b) {
  if (!a || !b) return null
  return Math.round((new Date(b) - new Date(a)) / 86400000)
}
function isOverdue(d) { return d && new Date(d) < new Date() }
function pctColor(p) { return p >= 80 ? 'var(--green2)' : p >= 40 ? 'var(--amber2)' : 'var(--red2)' }

const STAGES = [
  { key:'order',    label:'Order',       icon:'📋', color:'var(--indigo2)', bg:'var(--indigo-bg)',  brd:'var(--indigo-brd)' },
  { key:'warp',     label:'Warping',     icon:'🧵', color:'var(--sky2)',    bg:'var(--sky-bg)',     brd:'var(--sky-brd)' },
  { key:'rebeam',   label:'Rebeaming',   icon:'🔄', color:'var(--purple2)', bg:'var(--purple-bg)', brd:'var(--purple-brd)' },
  { key:'beam',     label:'Fabric Beam', icon:'⚙️', color:'var(--amber2)',  bg:'var(--amber-bg)',  brd:'var(--amber-brd)' },
  { key:'weave',    label:'Weaving',     icon:'🪡', color:'var(--green2)',  bg:'var(--green-bg)',  brd:'var(--green-brd)' },
  { key:'qc',       label:'QC',          icon:'✅', color:'var(--teal2)',   bg:'var(--teal-bg)',   brd:'var(--teal-brd)' },
  { key:'dispatch', label:'Dispatch',    icon:'🚚', color:'var(--txt)',     bg:'rgba(255,255,255,.05)', brd:'var(--brd2)' },
]

const EMPTY_SUMMARY = {
  overall_pct: 0, total_m_produced: 0, total_m_planned: 0,
  covered_qty: 0, balance_qty: 0,
  warp_lots_total: 0, warp_lots_done: 0,
  rebeam_lots_total: 0, rebeam_lots_done: 0,
  fabric_beams: 0, total_rolls: 0, accepted: 0, rejected: 0, dispatched: 0,
  stage_pcts: [0,0,0,0,0,0,0],
}

function Pipeline({ stagePcts }) {
  return (
    <div style={{display:'flex',alignItems:'center',gap:0,marginBottom:22,overflowX:'auto',paddingBottom:4}}>
      {STAGES.map((s, i) => {
        const pct   = Math.round(stagePcts?.[i] ?? 0)
        const done  = pct >= 100
        const active= pct > 0 && pct < 100
        const bColor= done || active ? s.color : 'var(--brd2)'
        const bg    = done || active ? s.bg : 'var(--surf2)'
        const textC = done || active ? s.color : 'var(--txt3)'
        return (
          <div key={s.key} style={{display:'flex',alignItems:'center',flex:1,minWidth:80}}>
            <div style={{
              flex:1,padding:'10px 8px',border:`1px solid ${bColor}`,background:bg,
              borderRadius: i===0?'var(--radius) 0 0 var(--radius)':i===STAGES.length-1?'0 var(--radius) var(--radius) 0':'0',
              borderLeft: i===0?`1px solid ${bColor}`:'none',
              textAlign:'center',position:'relative',overflow:'hidden',
            }}>
              <div style={{position:'absolute',left:0,bottom:0,height:3,width:`${pct}%`,background:s.color,transition:'width .5s'}}/>
              <div style={{fontSize:14,marginBottom:3}}>{s.icon}</div>
              <div style={{fontSize:10,fontWeight:600,color:textC,lineHeight:1}}>{s.label}</div>
              <div style={{fontSize:11,fontWeight:700,color:done||active?s.color:'var(--txt3)',marginTop:3,fontFamily:'var(--mono)'}}>
                {pct}%
              </div>
            </div>
            {i < STAGES.length-1 && (
              <div style={{width:0,height:0,
                borderTop:'18px solid transparent',borderBottom:'18px solid transparent',
                borderLeft:`12px solid ${done?s.color:'var(--brd2)'}`,
                flexShrink:0,zIndex:1}}/>
            )}
          </div>
        )
      })}
    </div>
  )
}

function SectionCard({ title, subtitle, color, count, done, children, defaultOpen=false }) {
  const [open, setOpen] = useState(defaultOpen)
  const allDone = count > 0 && done === count
  return (
    <div style={{background:'var(--surf)',border:`1px solid var(--brd)`,borderRadius:'var(--radius-lg)',marginBottom:12,overflow:'hidden',borderLeft:`3px solid ${color}`}}>
      <div onClick={()=>setOpen(o=>!o)}
        style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',cursor:'pointer',background:'rgba(255,255,255,.01)'}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <span style={{fontSize:13,fontWeight:600,color:'var(--txt)'}}>{title}</span>
          {subtitle && <span style={{fontSize:11,color:'var(--txt3)'}}>{subtitle}</span>}
          {count > 0 && (
            <span style={{fontSize:10,padding:'2px 8px',borderRadius:99,fontWeight:700,
              background:allDone?'var(--green-bg)':'rgba(255,255,255,.06)',
              color:allDone?'var(--green2)':'var(--txt3)',
              border:`1px solid ${allDone?'var(--green-brd)':'var(--brd2)'}`}}>
              {done}/{count} done
            </span>
          )}
        </div>
        <span style={{fontSize:14,color:'var(--txt3)',transform:`rotate(${open?180:0}deg)`,transition:'transform .2s'}}>▾</span>
      </div>
      {open && <div style={{padding:'0 16px 14px'}}>{children}</div>}
    </div>
  )
}

function MiniBar({ pct, color }) {
  const c = color || pctColor(pct)
  return (
    <div style={{display:'flex',alignItems:'center',gap:6}}>
      <div style={{width:70,height:5,background:'var(--surf3)',borderRadius:99,overflow:'hidden'}}>
        <div style={{width:`${Math.min(100,pct||0)}%`,height:'100%',background:c,borderRadius:99,transition:'width .4s'}}/>
      </div>
      <span style={{fontSize:10,color:'var(--txt3)',fontFamily:'var(--mono)'}}>{pct||0}%</span>
    </div>
  )
}

function LossBadge({ pct, warn=1.5 }) {
  if (!pct) return <span style={{color:'var(--txt3)'}}>—</span>
  const c = pct > warn*2 ? 'var(--red2)' : pct > warn ? 'var(--amber2)' : 'var(--green2)'
  return <span style={{fontFamily:'var(--mono)',color:c,fontWeight:700}}>{fmt(pct,2)}%</span>
}

function Variance({ planned, actual }) {
  if (!planned || !actual) return <span style={{color:'var(--txt3)'}}>—</span>
  const v = (+actual - +planned).toFixed(2)
  const color = Math.abs(+v)<0.5?'var(--green2)':+v>0?'var(--amber2)':'var(--red2)'
  return <span style={{fontFamily:'var(--mono)',color,fontSize:11}}>{+v>0?'+':''}{v}</span>
}

const TH = ({children}) => (
  <th style={{fontSize:10,fontWeight:700,color:'var(--txt3)',textTransform:'uppercase',
    letterSpacing:.8,padding:'8px 10px',textAlign:'left',
    borderBottom:'1px solid var(--brd)',background:'rgba(255,255,255,.01)'}}>
    {children}
  </th>
)
const TD = ({children, style}) => (
  <td style={{padding:'9px 10px',...style}}>{children}</td>
)

// ── Balance Qty Panel ─────────────────────────────────────────
function BalancePanel({ order, balanceQty, onDone, showAlert }) {
  const [checking, setChecking]   = useState(false)
  const [saving, setSaving]       = useState(false)
  const [yarnCheck, setYarnCheck] = useState(null)
  const [specs, setSpecs]         = useState([])

  useEffect(() => {
    api('GET', '/master/fabric_specs').then(d => d?.rows && setSpecs(d.rows))
  }, [])

  const spec = specs.find(s => String(s.spec_id) === String(order?.spec_id))

  async function checkYarn() {
    if (!spec) return showAlert('Spec not loaded', 'e')
    const widthInch = +spec.fabric_width_inch || 39
    const epi       = +spec.epi || 28
    const ppi = +spec.picks_per_inch || 2800
    const totalEnds = Math.round(widthInch * epi)
    const warpKgPerM= (totalEnds * 75) / 9000000
    const weftKgPerM= (ppi * widthInch * 0.0254 * 75) / 9000000

    setChecking(true)
    const d = await api('POST', '/planning/yarn_check_direct', {
      spec_id: order.spec_id,
      order_qty: balanceQty,
      warp_kg_per_m: warpKgPerM,
      weft_kg_per_m: weftKgPerM,
    })
    setChecking(false)
    if (d?.error) return showAlert(d.error, 'e')
    setYarnCheck(d)
  }

  async function planBalance() {
    if (!yarnCheck) return showAlert('Run yarn check first', 'e')
    const readySplit = yarnCheck.suggested_split?.find(s => s.status === 'Ready')
    if (!readySplit) return showAlert('No yarn available for balance qty', 'e')

    setSaving(true)
    const d = await api('POST', `/planning/orders/${order.po_id}/plan_balance`, {
      balance_qty: readySplit.qty_metres,
      warp_lot:    readySplit.warp_lot,
      weft_lot:    readySplit.weft_lot,
      warp_kg:     readySplit.warp_kg,
      weft_kg:     readySplit.weft_kg,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`Sub FO ${d.subfo_no} created — ${d.warp_lots_created} warp lots`, 's')
    onDone()
  }

  const readySplit  = yarnCheck?.suggested_split?.find(s => s.status === 'Ready')
  const backorder   = yarnCheck?.suggested_split?.find(s => s.status === 'Backorder')
  const canProceed  = !!readySplit

  return (
    <div style={{background:'var(--amber-bg)',border:'1px solid var(--amber-brd)',borderRadius:'var(--radius-lg)',padding:'16px 20px',marginBottom:16}}>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12}}>
        <span style={{fontSize:14,fontWeight:700,color:'var(--amber2)'}}>⏳ Balance Qty Pending</span>
        <span style={{fontFamily:'var(--mono)',fontWeight:700,fontSize:16,color:'var(--amber2)'}}>{fmt(balanceQty,0)} m</span>
        <span style={{fontSize:11,color:'var(--txt3)'}}>— yarn not available at order creation time</span>
      </div>

      {!yarnCheck ? (
        <button className="btn btng" onClick={checkYarn} disabled={checking}>
          {checking ? 'Checking yarn...' : '🔍 Check Yarn for Balance Qty'}
        </button>
      ) : (
        <div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:10,marginBottom:12}}>
            <div style={{background:'var(--surf2)',border:'1px solid var(--brd)',borderRadius:8,padding:'10px 14px',textAlign:'center'}}>
              <div style={{fontSize:10,color:'var(--txt3)',marginBottom:3}}>Balance Qty</div>
              <div style={{fontSize:16,fontWeight:700,color:'var(--amber2)',fontFamily:'var(--mono)'}}>{fmt(balanceQty,0)} m</div>
            </div>
            <div style={{background:canProceed?'var(--green-bg)':'var(--amber-bg)',border:`1px solid ${canProceed?'var(--green-brd)':'var(--amber-brd)'}`,borderRadius:8,padding:'10px 14px',textAlign:'center'}}>
              <div style={{fontSize:10,color:'var(--txt3)',marginBottom:3}}>Now Available</div>
              <div style={{fontSize:16,fontWeight:700,color:canProceed?'var(--green2)':'var(--txt3)',fontFamily:'var(--mono)'}}>
                {readySplit ? fmt(readySplit.qty_metres,0)+' m' : '—'}
              </div>
            </div>
            <div style={{background:backorder?'var(--amber-bg)':'var(--surf2)',border:`1px solid ${backorder?'var(--amber-brd)':'var(--brd)'}`,borderRadius:8,padding:'10px 14px',textAlign:'center'}}>
              <div style={{fontSize:10,color:'var(--txt3)',marginBottom:3}}>Still Pending</div>
              <div style={{fontSize:16,fontWeight:700,color:backorder?'var(--amber2)':'var(--txt3)',fontFamily:'var(--mono)'}}>
                {backorder ? fmt(backorder.qty_metres,0)+' m' : '—'}
              </div>
            </div>
          </div>

          {readySplit && (
            <div className="info-box" style={{marginBottom:10,background:'var(--green-bg)',borderColor:'var(--green-brd)'}}>
              Warp: <strong>{readySplit.warp_lot}</strong> &nbsp;·&nbsp;
              Weft: <strong>{readySplit.weft_lot}</strong> &nbsp;·&nbsp;
              {fmt(readySplit.qty_metres,0)} m &nbsp;·&nbsp;
              Warp {fmt(readySplit.warp_kg,1)} kg · Weft {fmt(readySplit.weft_kg,1)} kg
            </div>
          )}

          {!canProceed && (
            <div className="info-box" style={{marginBottom:10,background:'var(--amber-bg)',borderColor:'var(--amber-brd)'}}>
              ⚠ Yarn still not available for balance qty. Check again when stock arrives.
            </div>
          )}

          <div style={{display:'flex',gap:10}}>
            {canProceed && (
              <button className="btn btnp" onClick={planBalance} disabled={saving}>
                {saving ? 'Creating...' : `✓ Plan ${fmt(readySplit?.qty_metres||0,0)} m — Create Sub FO + Warp Lots`}
              </button>
            )}
            <button className="btn btng" onClick={() => setYarnCheck(null)}>
              ↺ Re-check Yarn
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────
export default function PlanTracker({ showAlert, onClose, poId }) {
  const [orders, setOrders]     = useState([])
  const [selPO, setSelPO]       = useState('')
  const [tracker, setTracker]   = useState(null)
  const [loading, setLoading]   = useState(false)
  const [showBalance, setShowBalance] = useState(false)

  useEffect(() => {
    api('GET','/planning/orders').then(d => {
      if (d?.rows) {
        setOrders(d.rows)
        if (poId) { setSelPO(String(poId)); loadTracker(poId, d.rows) }
      }
    })
  }, [poId])

  async function loadTracker(po_id, orderList) {
    if (!po_id) { setTracker(null); return }
    setLoading(true); setShowBalance(false)
    const d = await api('GET', `/planning/orders/${po_id}/tracker`)
    setLoading(false)
    if (d?.error || !d?.order) {
      showAlert('Could not load tracker data','e')
    } else {
      setTracker({
        ...d,
        summary: { ...EMPTY_SUMMARY, ...(d.summary||{}) }
      })
    }
  }

  function onSelect(po_id) { setSelPO(po_id); loadTracker(po_id) }

  const o   = tracker?.order   || null
  const s   = tracker?.summary || EMPTY_SUMMARY
  const daysLeft    = o ? daysBetween(today(), o.delivery_date) : null
  const timeOverdue = daysLeft !== null && daysLeft < 0
  const qcAcceptRate= s.total_rolls > 0 ? Math.round((s.accepted / s.total_rolls) * 100) : 0
  const balanceQty  = s.balance_qty || 0

  return (
    <div>
      {/* Header */}
      <div className="pghd">
        <div>
          <div className="pgtitle">Plan Tracker</div>
          <div className="pgsub">End-to-end progress · Order → Warp → Rebeam → Weaving → QC → Dispatch</div>
        </div>
        {onClose && <button className="btn btng" onClick={onClose}>← Back to Orders</button>}
      </div>

      {/* Order selector */}
      <div style={{display:'flex',gap:12,alignItems:'flex-end',marginBottom:20,flexWrap:'wrap'}}>
        <div style={{flex:'0 0 400px'}}>
          <div style={{fontSize:11,fontWeight:600,color:'var(--txt2)',marginBottom:5}}>Select Plan Order</div>
          <Sel value={selPO} onChange={onSelect}
            options={orders.map(o=>({
              id: o.po_id,
              label:`${o.po_no} — ${o.customer_name||'?'} — ${o.spec_name||'?'} — ${o.order_qty?fmt(o.order_qty,0)+' m':'?'}`,
            }))}
            ph="— Select order to track —"/>
        </div>
        {selPO && (
          <button className="btn btng btn-sm" onClick={()=>loadTracker(selPO)} disabled={loading}>
            {loading?'Loading...':'↻ Refresh'}
          </button>
        )}
      </div>

      {!tracker && !loading && (
        <div style={{textAlign:'center',padding:'60px 20px',color:'var(--txt3)',fontSize:13,border:'1px dashed var(--brd)',borderRadius:'var(--radius-lg)'}}>
          Select a plan order above to see its end-to-end production progress
        </div>
      )}

      {loading && (
        <div style={{textAlign:'center',padding:40,color:'var(--txt3)'}}>Loading tracker...</div>
      )}

      {tracker && !loading && o && (
        <>
          {/* ── ORDER SUMMARY BAR ── */}
          <div style={{background:'var(--surf)',border:'1px solid var(--brd)',borderRadius:'var(--radius-lg)',padding:'16px 20px',marginBottom:16}}>
            <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:12,marginBottom:14}}>
              <div>
                <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                  <span style={{fontSize:18,fontWeight:700,color:'var(--txt)',fontFamily:'var(--mono)'}}>{o.po_no}</span>
                  <StatusPill s={o.status}/>
                  <span style={{fontSize:10,padding:'2px 9px',borderRadius:99,fontWeight:700,
                    background:s.overall_pct>=100?'var(--green-bg)':s.overall_pct>=50?'var(--indigo-bg)':'var(--amber-bg)',
                    color:s.overall_pct>=100?'var(--green2)':s.overall_pct>=50?'var(--indigo2)':'var(--amber2)',
                    border:`1px solid ${s.overall_pct>=100?'var(--green-brd)':s.overall_pct>=50?'var(--indigo-brd)':'var(--amber-brd)'}`}}>
                    {s.overall_pct}% complete
                  </span>
                  {o.priority && o.priority!=='Normal' && (
                    <span style={{fontSize:10,padding:'2px 9px',borderRadius:99,fontWeight:700,background:'var(--red-bg)',color:'var(--red2)',border:'1px solid var(--red-brd)'}}>
                      {o.priority}
                    </span>
                  )}
                </div>
                <div style={{fontSize:12,color:'var(--txt2)',marginTop:5}}>
                  {o.customer_name} &nbsp;·&nbsp; {o.spec_name} &nbsp;·&nbsp; {o.customer_po_ref||'No cust. ref'}
                </div>
              </div>
              <div style={{display:'flex',gap:20,flexWrap:'wrap'}}>
                {[
                  ['Order date',   fmtDate(o.order_date),   'var(--txt)'],
                  ['Delivery',     fmtDate(o.delivery_date), timeOverdue?'var(--red2)':'var(--txt)'],
                  ['Days left',    timeOverdue?`${Math.abs(daysLeft)}d overdue`:daysLeft===0?'Due today':`${daysLeft}d`,
                    timeOverdue?'var(--red2)':daysLeft<7?'var(--amber2)':'var(--green2)'],
                ].map(([l,v,c])=>(
                  <div key={l} style={{textAlign:'center'}}>
                    <div style={{fontSize:10,color:'var(--txt3)',marginBottom:2}}>{l}</div>
                    <div style={{fontSize:12,fontWeight:700,color:c,fontFamily:l==='Days left'?'var(--mono)':'inherit'}}>{v}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Overall metres progress */}
            <div style={{marginBottom:12}}>
              <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'var(--txt3)',marginBottom:5}}>
                <span>Metres produced</span>
                <span style={{fontFamily:'var(--mono)',fontWeight:600,color:'var(--green2)'}}>
                  {fmt(s.total_m_produced,0)} / {fmt(s.total_m_planned,0)} m
                </span>
              </div>
              <div style={{height:7,background:'var(--surf2)',borderRadius:99,overflow:'hidden'}}>
                <div style={{height:'100%',borderRadius:99,background:'var(--green2)',transition:'width .5s',
                  width:`${Math.min(100,s.total_m_planned>0?Math.round(s.total_m_produced/s.total_m_planned*100):0)}%`}}/>
              </div>
            </div>

            {/* Quick stat grid */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:8}}>
              {[
                ['Order Qty',      fmt(o.order_qty,0)+' m',           'var(--txt)'],
                ['Covered',        fmt(s.covered_qty||o.order_qty,0)+' m', 'var(--green2)'],
                ['Balance',        balanceQty > 0 ? fmt(balanceQty,0)+' m' : '—', balanceQty>0?'var(--amber2)':'var(--txt3)'],
                ['Total Ends',     o.total_ends||'—',                  'var(--sky2)'],
                ['Warp Beams',     o.warping_beams||'—',               'var(--purple2)'],
                ['Rolls (Passed)', `${s.accepted}/${s.total_rolls}`,   qcAcceptRate>=90?'var(--green2)':'var(--amber2)'],
                ['Dispatched',     s.dispatched||0,                    s.dispatched>0?'var(--green2)':'var(--txt3)'],
              ].map(([lbl,val,c])=>(
                <div key={lbl} style={{background:'var(--surf2)',border:'1px solid var(--brd)',borderRadius:'var(--radius)',padding:'8px 10px',textAlign:'center'}}>
                  <div style={{fontSize:9,color:'var(--txt3)',marginBottom:3,textTransform:'uppercase',letterSpacing:.7}}>{lbl}</div>
                  <div style={{fontSize:14,fontWeight:700,color:c,fontFamily:'var(--mono)'}}>{val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* ── BALANCE QTY INFO — guide user to Sub FO Split ── */}
          {balanceQty > 0 && (
            <div style={{background:'var(--amber-bg)',border:'1px solid var(--amber-brd)',borderRadius:'var(--radius-lg)',padding:'14px 20px',marginBottom:16,display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10}}>
              <div>
                <span style={{fontSize:13,fontWeight:700,color:'var(--amber2)'}}>⏳ Remaining to plan: {fmt(balanceQty,0)} m</span>
                <span style={{fontSize:11,color:'var(--txt3)',marginLeft:10}}>
                  Order {fmt(o.order_qty,0)} m · Planned so far {fmt(s.covered_qty||0,0)} m
                </span>
              </div>
              <div style={{fontSize:11,color:'var(--txt2)',fontWeight:600}}>
                → Go to <strong style={{color:'var(--indigo2)'}}>Sub FO Split</strong> page to plan next warp batch
              </div>
            </div>
          )}

          {/* Pipeline */}
          <Pipeline stagePcts={s.stage_pcts}/>

          {/* ── SUB FOs ── */}
          {tracker.subfos?.length > 0 && (
            <SectionCard title="Sub FOs" subtitle={`${tracker.subfos.length} production units`} color="var(--indigo2)"
              count={tracker.subfos.length} done={tracker.subfos.filter(sf=>sf.status==='Completed').length}>
              <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
                {tracker.subfos.map(sf=>(
                  <div key={sf.subfo_id} style={{background:'var(--surf2)',border:'1px solid var(--indigo-brd)',borderRadius:'var(--radius)',padding:'10px 14px',minWidth:200}}>
                    <div style={{fontFamily:'var(--mono)',fontWeight:700,color:'var(--indigo2)',marginBottom:4}}>{sf.subfo_no}</div>
                    <div style={{fontSize:11,color:'var(--txt2)',marginBottom:2}}>Warp: <LotChip code={sf.warp_lot_no}/></div>
                    <div style={{fontSize:11,color:'var(--txt2)',marginBottom:4}}>Weft: <LotChip code={sf.weft_lot_no}/></div>
                    <div style={{fontSize:11,color:'var(--txt3)',marginBottom:4}}>{fmt(sf.planned_metres,0)} m</div>
                    <StatusPill s={sf.status}/>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {/* ── WARP LOTS ── */}
          <SectionCard title="Warping" subtitle={`${s.warp_lots_total} beams`} color="var(--sky2)"
            count={s.warp_lots_total} done={s.warp_lots_done}>
            <table style={{width:'100%',borderCollapse:'collapse',marginTop:8}}>
              <thead><tr>
                <TH>Lot No</TH><TH>Sub FO</TH><TH>Beam Code</TH>
                <TH>Planned KG</TH><TH>Net KG</TH><TH>Loss KG</TH>
                <TH>Loss %</TH><TH>Ends</TH><TH>Length</TH><TH>Status</TH>
              </tr></thead>
              <tbody>
                {(tracker.warp_lots||[]).map(w=>(
                  <tr key={w.lot_id} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                    <TD><LotChip code={w.lot_no}/></TD>
                    <TD><span style={{fontSize:11,color:'var(--txt3)'}}>{w.subfo_no||'—'}</span></TD>
                    <TD><span style={{fontFamily:'var(--mono)',fontWeight:700,color:'var(--sky2)',fontSize:12}}>{w.beam_code||'—'}</span></TD>
                    <TD><span className="mono">{w.planned_kg?fmt(w.planned_kg,2)+' kg':'—'}</span></TD>
                    <TD><span className="mono" style={{fontWeight:700}}>{w.net_weight_kg?fmt(w.net_weight_kg,2)+' kg':'—'}</span></TD>
                    <TD><span className="mono" style={{color:w.warping_loss_kg>0?'var(--amber2)':'var(--txt3)'}}>{w.warping_loss_kg?fmt(w.warping_loss_kg,3)+' kg':'—'}</span></TD>
                    <TD><LossBadge pct={w.loss_pct} warn={1.5}/></TD>
                    <TD><span className="mono">{w.actual_ends||w.planned_ends||'—'}</span></TD>
                    <TD><span className="mono">{w.actual_length_m?fmt(w.actual_length_m,0)+' m':w.planned_length_m?fmt(w.planned_length_m,0)+' m (plan)':'—'}</span></TD>
                    <TD><StatusPill s={w.status}/></TD>
                  </tr>
                ))}
                {!(tracker.warp_lots||[]).length && (
                  <tr><td colSpan={10} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No warp lots yet</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>

          {/* ── REBEAM LOTS ── */}
          <SectionCard title="Rebeaming" subtitle={`${s.rebeam_lots_total} lots`} color="var(--purple2)"
            count={s.rebeam_lots_total} done={s.rebeam_lots_done}>
            <table style={{width:'100%',borderCollapse:'collapse',marginTop:8}}>
              <thead><tr>
                <TH>Rebeam Lot</TH><TH>Target Loom</TH><TH>Planned (m)</TH>
                <TH>Warp Beams</TH><TH>Input KG</TH><TH>Net KG</TH>
                <TH>Loss KG</TH><TH>Loss %</TH><TH>Fabric Beam</TH><TH>Status</TH>
              </tr></thead>
              <tbody>
                {(tracker.rebeam_lots||[]).map(r=>(
                  <tr key={r.rebeam_lot_id} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                    <TD><LotChip code={r.rebeam_lot_no}/></TD>
                    <TD><span style={{fontFamily:'var(--mono)',fontWeight:700,color:'var(--indigo2)'}}>{r.loom_no||r.loom_label||'—'}</span></TD>
                    <TD><span className="mono">{r.planned_length_m?fmt(r.planned_length_m,0)+' m':'—'}</span></TD>
                    <TD><span className="mono" style={{color:'var(--purple2)'}}>{r.warp_beams_count||'—'}</span></TD>
                    <TD><span className="mono">{r.total_input_kg?fmt(r.total_input_kg,2)+' kg':'—'}</span></TD>
                    <TD><span className="mono" style={{fontWeight:700}}>{r.net_weight_kg?fmt(r.net_weight_kg,2)+' kg':'—'}</span></TD>
                    <TD><span className="mono" style={{color:r.rebeam_loss_kg>0?'var(--amber2)':'var(--txt3)'}}>{r.rebeam_loss_kg?fmt(r.rebeam_loss_kg,3)+' kg':'—'}</span></TD>
                    <TD><LossBadge pct={r.loss_pct} warn={0.5}/></TD>
                    <TD><span style={{fontFamily:'var(--mono)',fontSize:11,color:'var(--purple2)'}}>{r.fabric_beam_code||'—'}</span></TD>
                    <TD><StatusPill s={r.status}/></TD>
                  </tr>
                ))}
                {!(tracker.rebeam_lots||[]).length && (
                  <tr><td colSpan={10} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No rebeam lots yet</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>

          {/* ── FABRIC BEAMS ── */}
          <SectionCard title="Fabric Beams" subtitle={`${s.fabric_beams} beams`} color="var(--amber2)"
            count={s.fabric_beams} done={s.fabric_beams} defaultOpen={false}>
            <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
              {(tracker.fabric_beams||[]).map(b=>(
                <div key={b.beam_id||b.fabric_beam_id} style={{background:'var(--surf2)',border:'1px solid var(--amber-brd)',borderRadius:'var(--radius)',padding:'10px 14px',minWidth:170}}>
                  <div style={{fontFamily:'var(--mono)',fontSize:12,fontWeight:700,color:'var(--amber2)',marginBottom:3}}>{b.fabric_beam_lot}</div>
                  <div style={{fontSize:11,color:'var(--txt3)',marginBottom:2}}>Beam: {b.beam_code||'—'}</div>
                  <div style={{fontSize:11,color:'var(--txt2)',marginBottom:2}}>Loom: <strong style={{color:'var(--indigo2)'}}>{b.loom_no||'—'}</strong></div>
                  <div style={{fontSize:11,color:'var(--txt2)',marginBottom:4}}>
                    Net: {b.net_weight_kg?fmt(b.net_weight_kg,2)+' kg':'—'} &nbsp;·&nbsp;
                    {b.actual_length_m?fmt(b.actual_length_m,0)+' m':'—'}
                  </div>
                  <StatusPill s={b.status}/>
                </div>
              ))}
              {!(tracker.fabric_beams||[]).length && <div style={{padding:'16px 0',color:'var(--txt3)',fontSize:12}}>No fabric beams yet</div>}
            </div>
          </SectionCard>

          {/* ── WEAVING PLANS ── */}
          <SectionCard title="Weaving" subtitle={`${(tracker.weaving_plans||[]).length} plans`} color="var(--green2)"
            count={(tracker.weaving_plans||[]).length}
            done={(tracker.weaving_plans||[]).filter(w=>w.status==='Completed').length}>
            <table style={{width:'100%',borderCollapse:'collapse',marginTop:8}}>
              <thead><tr>
                <TH>Plan No</TH><TH>Loom</TH><TH>Planned (m)</TH>
                <TH>Produced (m)</TH><TH>Progress</TH>
                <TH>Log Days</TH><TH>Downtime</TH>
                <TH>Start</TH><TH>End</TH><TH>Status</TH>
              </tr></thead>
              <tbody>
                {(tracker.weaving_plans||[]).map(w=>{
                  const produced = +w.actual_metres || +w.produced_m || 0
                  const pct = w.planned_metres>0 ? Math.min(100,Math.round(produced/+w.planned_metres*100)) : 0
                  const over= isOverdue(w.end_date) && w.status!=='Completed'
                  return (
                    <tr key={w.plan_id} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                      <TD><LotChip code={w.plan_no}/></TD>
                      <TD><span style={{fontWeight:700,color:'var(--green2)'}}>{w.loom_no||'—'}</span></TD>
                      <TD><span className="mono">{w.planned_metres?fmt(w.planned_metres,0)+' m':'—'}</span></TD>
                      <TD><span className="mono" style={{fontWeight:700,color:'var(--green2)'}}>{fmt(produced,1)} m</span></TD>
                      <TD><MiniBar pct={pct} color="var(--green2)"/></TD>
                      <TD><span className="mono">{w.log_count||0}</span></TD>
                      <TD><span className="mono" style={{color:(w.total_downtime||0)>60?'var(--amber2)':'var(--txt)'}}>{w.total_downtime||0} min</span></TD>
                      <TD style={{fontSize:11}}>{fmtDate(w.start_date)}</TD>
                      <TD style={{fontSize:11,color:over?'var(--red2)':'var(--txt)'}}>
                        {fmtDate(w.end_date)}{over&&<span style={{fontSize:9,color:'var(--red2)',marginLeft:3}}>⚠</span>}
                      </TD>
                      <TD><StatusPill s={w.status}/></TD>
                    </tr>
                  )
                })}
                {!(tracker.weaving_plans||[]).length && (
                  <tr><td colSpan={10} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No weaving plans yet</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>
          {/* ── LOOM LOG ── */}
          <SectionCard title="Loom Daily Log"
            subtitle={`${(tracker.loom_logs||[]).length} entries`}
            color="var(--green2)" defaultOpen={false}
            count={(tracker.loom_logs||[]).length}
            done={(tracker.loom_logs||[]).length}>
            <table style={{width:'100%',borderCollapse:'collapse',marginTop:8}}>
              <thead><tr>
                <TH>Date</TH><TH>Plan</TH><TH>Loom</TH><TH>Shift</TH>
                <TH>Metres</TH><TH>Weft Cones</TH><TH>Weft KG</TH>
                <TH>Water (L)</TH><TH>Downtime</TH><TH>Operator</TH>
              </tr></thead>
              <tbody>
                {(tracker.loom_logs||[]).length ? tracker.loom_logs.map((l,i)=>(
                  <tr key={i} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                    <TD style={{fontSize:11}}>{fmtDate(l.log_date)}</TD>
                    <TD><span style={{fontFamily:'var(--mono)',fontSize:11,color:'var(--txt3)'}}>{l.plan_no||'—'}</span></TD>
                    <TD><span style={{fontWeight:700,color:'var(--green2)'}}>{l.loom_no||'—'}</span></TD>
                    <TD><span style={{fontSize:11}}>{l.shift||'—'}</span></TD>
                    <TD><span className="mono" style={{color:'var(--green2)',fontWeight:600}}>{l.metres_produced?fmt(l.metres_produced,1)+' m':'—'}</span></TD>
                    <TD><span className="mono">{l.weft_cones_used||'—'}</span></TD>
                    <TD><span className="mono">{l.weft_kg_used?fmt(l.weft_kg_used,2)+' kg':'—'}</span></TD>
                    <TD><span className="mono">{l.water_litres_used?fmt(l.water_litres_used,0)+' L':'—'}</span></TD>
                    <TD><span className="mono" style={{color:(l.downtime_mins||0)>30?'var(--amber2)':'var(--txt)'}}>{l.downtime_mins||0} min</span></TD>
                    <TD style={{fontSize:11}}>{l.operator||'—'}</TD>
                  </tr>
                )) : (
                  <tr><td colSpan={10} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No loom log entries yet</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>

          {/* ── ROLLS & QC ── */}


          {/* ── ROLLS & QC ── */}
          <SectionCard title="Roll Cut & QC"
            subtitle={`${s.total_rolls} rolls · ${qcAcceptRate}% accept rate`}
            color="var(--teal2)" count={s.total_rolls} done={s.accepted}>
            <div style={{display:'flex',gap:10,margin:'8px 0 12px',flexWrap:'wrap'}}>
              {[
                ['Total rolls',    s.total_rolls,  'var(--txt)'],
                ['Accepted',       s.accepted,     'var(--green2)'],
                ['Rejected',       s.rejected||0,  'var(--red2)'],
                ['Dispatched',     s.dispatched||0,'var(--sky2)'],
              ].map(([l,v,c])=>(
                <div key={l} style={{background:'var(--surf2)',border:'1px solid var(--brd)',borderRadius:'var(--radius)',padding:'8px 12px',textAlign:'center',minWidth:80}}>
                  <div style={{fontSize:9,color:'var(--txt3)',marginBottom:3,textTransform:'uppercase',letterSpacing:.7}}>{l}</div>
                  <div style={{fontSize:16,fontWeight:700,color:c,fontFamily:'var(--mono)'}}>{v}</div>
                </div>
              ))}
            </div>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr>
                <TH>Roll No</TH><TH>Loom</TH><TH>Date</TH><TH>Metres</TH>
                <TH>Wet KG</TH><TH>Dry KG</TH><TH>GSM</TH>
                <TH>QC Result</TH><TH>Status</TH>
              </tr></thead>
              <tbody>
                {(tracker.rolls||[]).map(r=>{
                  const dry = r.dry_weight_kg||(r.wet_weight_kg?+(r.wet_weight_kg/1.004).toFixed(3):null)
                  const gsm = r.gsm||(dry&&r.roll_metres&&o.fabric_width_inch?
                    Math.round((dry*1000)/(r.roll_metres*+o.fabric_width_inch*0.0254)):null)
                  const qcC = r.qc_result==='Accept'?'var(--green2)':r.qc_result==='Reject'?'var(--red2)':'var(--amber2)'
                  return (
                    <tr key={r.cut_id} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                      <TD><LotChip code={r.roll_no}/></TD>
                      <TD><span style={{fontWeight:700,color:'var(--green2)'}}>{r.loom_no||'—'}</span></TD>
                      <TD style={{fontSize:11}}>{fmtDate(r.cut_date)}</TD>
                      <TD><span className="mono" style={{color:'var(--green2)',fontWeight:600}}>{r.roll_metres?fmt(r.roll_metres,1)+' m':'—'}</span></TD>
                      <TD><span className="mono">{r.wet_weight_kg?fmt(r.wet_weight_kg,2)+' kg':'—'}</span></TD>
                      <TD><span className="mono">{dry?fmt(dry,2)+' kg':'—'}</span></TD>
                      <TD><span className="mono" style={{color:gsm?pctColor(100):'var(--txt3)'}}>{gsm||'—'}</span></TD>
                      <TD>
                        <span style={{fontSize:10,padding:'2px 8px',borderRadius:99,fontWeight:700,
                          background:r.qc_result==='Accept'?'var(--green-bg)':r.qc_result==='Reject'?'var(--red-bg)':'var(--amber-bg)',
                          color:qcC}}>
                          {r.qc_result||'Pending'}
                        </span>
                      </TD>
                      <TD><StatusPill s={r.qc_status}/></TD>
                    </tr>
                  )
                })}
                {!(tracker.rolls||[]).length && (
                  <tr><td colSpan={9} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No rolls cut yet</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>

          {/* ── YARN CONSUMPTION ── */}
          <SectionCard title="Yarn Consumption" subtitle="All stages" color="var(--indigo2)" defaultOpen={false}>
            <table style={{width:'100%',borderCollapse:'collapse',marginTop:8}}>
              <thead><tr>
                <TH>Date</TH><TH>Type</TH><TH>Yarn</TH>
                <TH>Lot No</TH><TH>Planned KG</TH><TH>Actual KG</TH><TH>Variance</TH>
              </tr></thead>
              <tbody>
                {(tracker.yarn_consumption||[]).map((y,i)=>(
                  <tr key={i} style={{borderBottom:'1px solid rgba(255,255,255,.04)'}}>
                    <TD style={{fontSize:11}}>{fmtDate(y.txn_date)}</TD>
                    <TD>
                      <span style={{fontSize:10,padding:'2px 8px',borderRadius:99,fontWeight:700,
                        background:y.consume_type==='WARP'?'var(--indigo-bg)':'var(--purple-bg)',
                        color:y.consume_type==='WARP'?'var(--indigo2)':'var(--purple2)'}}>
                        {y.consume_type}
                      </span>
                    </TD>
                    <TD><span className="mono">{y.yarn_count} {y.yarn_type}</span></TD>
                    <TD><LotChip code={y.lot_no}/></TD>
                    <TD><span className="mono">{y.planned_kg?fmt(y.planned_kg,3):'—'}</span></TD>
                    <TD><span className="mono" style={{fontWeight:700}}>{fmt(y.actual_kg,3)}</span></TD>
                    <TD><Variance planned={y.planned_kg} actual={y.actual_kg}/></TD>
                  </tr>
                ))}
                {!(tracker.yarn_consumption||[]).length && (
                  <tr><td colSpan={7} style={{padding:20,textAlign:'center',color:'var(--txt3)',fontSize:12}}>No yarn consumption recorded</td></tr>
                )}
              </tbody>
            </table>
          </SectionCard>
        </>
      )}
    </div>
  )
}
