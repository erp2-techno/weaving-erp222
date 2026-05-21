import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'
import { StatusPill, LotChip } from '../components/UI.jsx'

/* ── helpers ─────────────────────────────────── */
function addDays(dateStr, n) {
  if (!dateStr) return null
  const d = new Date(dateStr)
  d.setDate(d.getDate() + n)
  return d.toISOString().split('T')[0]
}
function daysBetween(a, b) {
  if (!a || !b) return 0
  return Math.round((new Date(b) - new Date(a)) / 86400000)
}
function fmtDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}
function isOverdue(end) {
  if (!end) return false
  return new Date(end) < new Date(today())
}
function progressPct(start, end) {
  if (!start || !end) return 0
  const total = daysBetween(start, end)
  const done  = daysBetween(start, today())
  return total <= 0 ? 0 : Math.min(100, Math.max(0, Math.round(done / total * 100)))
}

/* ── build mock data ─────────────────────────── */
function buildMock(looms, plans) {
  if (looms?.length && plans?.length) {
    return looms.map(l => {
      const activePlans = plans.filter(p =>
        p.loom_id === l.loom_id &&
        ['Loom Assigned','Running','Completed'].includes(p.status)
      )
      return {
        loom_id:  l.loom_id,
        loom_no:  l.loom_no,
        loom_name: l.loom_name || '',
        status:   l.status === 'Under Maintenance' ? 'maint' : activePlans.length ? 'run' : 'free',
        plans:    activePlans.map(p => ({
          plan_id:    p.plan_id,
          plan_no:    p.plan_no,
          po_no:      p.po_no,
          spec_name:  p.spec_name,
          planned_metres: p.planned_metres,
          produced_m: p.produced_m || 0,
          start_date: p.start_date,
          end_date:   p.end_date,
          status:     p.status,
        })).filter(p => p.start_date)
      }
    })
  }
  /* pure mock fallback */
  const specs = ['150D Plain','200D Twill','300D Satin','250D Plain']
  const pos   = ['PO-2025-0041','PO-2025-0042','PO-2025-0043','PO-2025-0044','PO-2025-0045','PO-2025-0046','PO-2025-0047']
  return Array.from({length:48}, (_,i) => {
    const n = i + 1
    const isFree  = [3,9,15,20,26,31,37,42,48].includes(n)
    const isMaint = [6,13,23,34,45].includes(n)
    const s = isMaint ? 'maint' : isFree ? 'free' : 'run'
    if (s !== 'run') return { loom_id:n, loom_no:`L-${String(n).padStart(2,'0')}`, loom_name:'', status:s, plans:[] }
    const base = new Date('2025-03-01')
    const startOff = (n * 3) % 28
    const dur = 12 + (n * 7) % 25
    const sd = new Date(base); sd.setDate(sd.getDate() + startOff)
    const ed = new Date(sd);   ed.setDate(ed.getDate() + dur)
    const sd2 = new Date(ed);  sd2.setDate(sd2.getDate() + 2)
    const ed2 = new Date(sd2); ed2.setDate(ed2.getDate() + 10 + n%15)
    return {
      loom_id: n,
      loom_no: `L-${String(n).padStart(2,'0')}`,
      loom_name: '',
      status: 'run',
      plans: [
        {
          plan_id: n*10, plan_no:`WP-2025-${String(n*10).padStart(4,'0')}`,
          po_no: pos[n%pos.length], spec_name: specs[n%specs.length],
          planned_metres: 300+n*10, produced_m: Math.floor((300+n*10)*(0.3+n%5*.1)),
          start_date: sd.toISOString().split('T')[0],
          end_date:   ed.toISOString().split('T')[0],
          status: ed < new Date() ? 'Completed' : 'Loom Assigned',
        },
        n%3===0 ? {
          plan_id: n*10+1, plan_no:`WP-2025-${String(n*10+1).padStart(4,'0')}`,
          po_no: pos[(n+1)%pos.length], spec_name: specs[(n+1)%specs.length],
          planned_metres: 250+n*8, produced_m: 0,
          start_date: sd2.toISOString().split('T')[0],
          end_date:   ed2.toISOString().split('T')[0],
          status: 'Pending Loom Assignment',
        } : null,
      ].filter(Boolean),
    }
  })
}

/* ── Gantt bar component ─────────────────────── */
function GanttBar({ plan, rangeStart, totalDays, rowH=36, barH=22, idx=0 }) {
  const s  = daysBetween(rangeStart, plan.start_date)
  const d  = daysBetween(plan.start_date, plan.end_date) || 1
  const left = Math.max(0, (s / totalDays) * 100)
  const width = Math.max(0.5, (d / totalDays) * 100)
  const pct  = plan.planned_metres > 0 ? Math.min(100,Math.round(plan.produced_m/plan.planned_metres*100)) : 0
  const over = isOverdue(plan.end_date) && plan.status !== 'Completed'
  const done = plan.status === 'Completed'

  const barColor = done ? '#22d3a0' : over ? '#f87171' : idx===0 ? '#6366f1' : '#38bdf8'
  const fillColor = done ? 'rgba(34,211,160,.2)' : over ? 'rgba(248,113,113,.18)' : idx===0 ? 'rgba(99,102,241,.18)' : 'rgba(56,189,248,.15)'
  const borderColor = done ? '#22d3a0' : over ? '#f87171' : idx===0 ? '#6366f1' : '#38bdf8'

  if (s + d < 0 || s > totalDays) return null

  return (
    <div
      title={`${plan.plan_no} · ${plan.po_no} · ${fmtDate(plan.start_date)} → ${fmtDate(plan.end_date)} · ${pct}%`}
      style={{
        position:'absolute',
        left:`${left}%`, width:`${Math.min(width, 100-left)}%`,
        top:`${idx*(barH+3)+2}px`, height:`${barH}px`,
        background: fillColor,
        border:`1px solid ${borderColor}`,
        borderRadius:5, overflow:'hidden', cursor:'default',
        display:'flex', alignItems:'center',
      }}
    >
      {/* progress fill */}
      <div style={{
        position:'absolute', left:0, top:0, bottom:0,
        width:`${pct}%`, background:barColor, opacity:.25, borderRadius:5,
      }}/>
      {/* label */}
      <span style={{
        position:'relative', zIndex:1,
        fontSize:9, fontWeight:600, color:barColor,
        paddingLeft:5, whiteSpace:'nowrap', overflow:'hidden',
        textOverflow:'ellipsis', lineHeight:'1',
      }}>
        {plan.po_no} · {plan.spec_name?.split(' ')[0]}
        {over && ' ⚠'}
        {done && ' ✓'}
      </span>
    </div>
  )
}

/* ── main component ──────────────────────────── */
export default function LoomTimeline({ perm, showAlert }) {
  const [data, setData]       = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter]   = useState('all')   // all | run | free | maint
  const [view, setView]       = useState('gantt')  // gantt | list
  const [rangeOffset, setRangeOffset] = useState(0) // scroll left/right in weeks
  const DAYS = 60  // visible window

  useEffect(() => {
    async function load() {
      const [lm, wp] = await Promise.all([
        api('GET','/master/looms'),
        api('GET','/fabric/weaving_plans'),
      ])
      setData(buildMock(lm?.rows||[], wp?.rows||[]))
      setLoading(false)
    }
    load()
  }, [])

  const rangeStartDate = addDays(today(), rangeOffset * 7 - 7)
  const rangeEndDate   = addDays(rangeStartDate, DAYS)

  const visible = data.filter(l =>
    filter === 'all' || l.status === filter ||
    (filter === 'run' && l.status === 'run') ||
    (filter === 'free' && l.status === 'free') ||
    (filter === 'maint' && l.status === 'maint')
  )

  /* build day headers for gantt */
  const dayHeaders = []
  for (let i = 0; i < DAYS; i += 7) {
    const d = new Date(rangeStartDate); d.setDate(d.getDate() + i)
    dayHeaders.push({
      label: d.toLocaleDateString('en-IN',{day:'numeric',month:'short'}),
      offset: i,
    })
  }

  const todayOffset = daysBetween(rangeStartDate, today())
  const todayPct    = Math.max(0, Math.min(100, (todayOffset / DAYS) * 100))

  /* stats */
  const nRun   = data.filter(l=>l.status==='run').length
  const nFree  = data.filter(l=>l.status==='free').length
  const nMaint = data.filter(l=>l.status==='maint').length
  const nOver  = data.flatMap(l=>l.plans).filter(p=>isOverdue(p.end_date)&&p.status!=='Completed').length
  const nDone  = data.flatMap(l=>l.plans).filter(p=>p.status==='Completed').length

  if (loading) return <div style={{padding:40,textAlign:'center',color:'var(--txt3)'}}>Loading timeline...</div>

  return (
    <div>
      {/* Header */}
      <div className="pghd">
        <div>
          <div className="pgtitle">Loom planning timeline</div>
          <div className="pgsub">Start & end dates per machine · Gantt view · {data.length} looms</div>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
          <button
            className={`btn btn-sm ${view==='gantt'?'btnp':'btng'}`}
            onClick={()=>setView('gantt')}
          >Gantt</button>
          <button
            className={`btn btn-sm ${view==='list'?'btnp':'btng'}`}
            onClick={()=>setView('list')}
          >List</button>
        </div>
      </div>

      {/* KPI row */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',gap:10,marginBottom:16}}>
        {[
          {lbl:'Running',val:nRun,c:'var(--green2)',acc:'var(--green2)'},
          {lbl:'Free',val:nFree,c:'var(--indigo2)',acc:'var(--indigo)'},
          {lbl:'Maintenance',val:nMaint,c:'var(--amber2)',acc:'var(--amber2)'},
          {lbl:'Overdue plans',val:nOver,c:nOver>0?'var(--red2)':'var(--green2)',acc:nOver>0?'var(--red2)':'var(--green2)'},
          {lbl:'Completed',val:nDone,c:'var(--green2)',acc:'var(--green2)'},
        ].map((k,i)=>(
          <div key={i} className="stat" style={{position:'relative',overflow:'hidden'}}>
            <div style={{position:'absolute',left:0,top:0,bottom:0,width:3,background:k.acc,borderRadius:'2px 0 0 2px'}}/>
            <div className="stat-lbl">{k.lbl}</div>
            <div className="stat-val" style={{color:k.c,fontSize:22}}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* Filters + navigation */}
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:14}}>
        <span style={{fontSize:11,color:'var(--txt3)'}}>Filter:</span>
        {[['all','All'],['run','Running'],['free','Free'],['maint','Maintenance']].map(([f,l])=>{
          const on = filter===f
          const c  = {all:'var(--txt)',run:'var(--green2)',free:'var(--indigo2)',maint:'var(--amber2)'}[f]
          return (
            <button key={f} onClick={()=>setFilter(f)} style={{
              padding:'4px 12px',borderRadius:99,fontSize:12,fontWeight:500,cursor:'pointer',fontFamily:'inherit',
              border:`1px solid ${on?c:'var(--brd2)'}`,
              background:on?`${c}1a`:'var(--surf2)',
              color:on?c:'var(--txt2)',transition:'all .15s',
            }}>{l}</button>
          )
        })}

        {view==='gantt' && (
          <div style={{marginLeft:'auto',display:'flex',gap:6,alignItems:'center'}}>
            <button className="btn btng btn-sm" onClick={()=>setRangeOffset(o=>o-1)}>← Prev</button>
            <span style={{fontSize:11,color:'var(--txt3)',whiteSpace:'nowrap'}}>
              {fmtDate(rangeStartDate)} – {fmtDate(rangeEndDate)}
            </span>
            <button className="btn btng btn-sm" onClick={()=>setRangeOffset(o=>o+1)}>Next →</button>
            <button className="btn btng btn-sm" onClick={()=>setRangeOffset(0)}>Today</button>
          </div>
        )}
      </div>

      {/* ── GANTT VIEW ── */}
      {view==='gantt' && (
        <div className="card" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <div style={{minWidth:900}}>
              {/* Gantt header */}
              <div style={{
                display:'grid',
                gridTemplateColumns:'100px 1fr',
                borderBottom:'1px solid var(--brd)',
                background:'rgba(255,255,255,.01)',
                position:'sticky',top:0,zIndex:5,
              }}>
                <div style={{padding:'8px 12px',fontSize:10,fontWeight:700,color:'var(--txt3)',textTransform:'uppercase',letterSpacing:.9,borderRight:'1px solid var(--brd)'}}>
                  Loom
                </div>
                <div style={{position:'relative',height:36}}>
                  {dayHeaders.map((dh,i)=>(
                    <div key={i} style={{
                      position:'absolute',
                      left:`${(dh.offset/DAYS)*100}%`,
                      top:0,bottom:0,
                      display:'flex',alignItems:'center',
                      paddingLeft:6,
                    }}>
                      <span style={{fontSize:10,color:'var(--txt3)',whiteSpace:'nowrap'}}>{dh.label}</span>
                      <div style={{position:'absolute',left:0,top:0,bottom:0,width:'0.5px',background:'var(--brd)'}}/>
                    </div>
                  ))}
                  {/* Today line */}
                  {todayPct>=0 && todayPct<=100 && (
                    <div style={{position:'absolute',left:`${todayPct}%`,top:0,bottom:0,width:1.5,background:'var(--indigo)',opacity:.7,zIndex:2}}>
                      <span style={{position:'absolute',top:2,left:3,fontSize:9,color:'var(--indigo2)',fontWeight:700,whiteSpace:'nowrap'}}>Today</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Gantt rows */}
              {visible.map(l => {
                const rowPlans = l.plans.filter(p => p.start_date && p.end_date)
                const rowH = Math.max(40, rowPlans.length * 28 + 10)
                const statusDot = l.status==='run'?'var(--green2)':l.status==='free'?'var(--indigo2)':'var(--amber2)'
                return (
                  <div key={l.loom_id} style={{
                    display:'grid',
                    gridTemplateColumns:'100px 1fr',
                    borderBottom:'1px solid var(--brd)',
                    minHeight:rowH,
                  }}>
                    {/* Loom label */}
                    <div style={{
                      padding:'8px 12px',borderRight:'1px solid var(--brd)',
                      display:'flex',alignItems:'center',gap:6,
                      background:'rgba(255,255,255,.01)',
                    }}>
                      <span style={{width:7,height:7,borderRadius:'50%',background:statusDot,flexShrink:0,
                        ...(l.status==='run'?{animation:'lcpulse 1.8s ease-in-out infinite'}:{})
                      }}/>
                      <span style={{fontSize:12,fontWeight:600,color:statusDot}}>{l.loom_no}</span>
                    </div>

                    {/* Bar area */}
                    <div style={{position:'relative',padding:'4px 0'}}>
                      {/* grid lines */}
                      {dayHeaders.map((dh,i)=>(
                        <div key={i} style={{
                          position:'absolute',left:`${(dh.offset/DAYS)*100}%`,
                          top:0,bottom:0,width:'0.5px',background:'var(--brd)',opacity:.5,
                        }}/>
                      ))}
                      {/* Today line */}
                      {todayPct>=0 && todayPct<=100 && (
                        <div style={{position:'absolute',left:`${todayPct}%`,top:0,bottom:0,width:1.5,background:'var(--indigo)',opacity:.4,zIndex:3}}/>
                      )}

                      {l.status==='free' && (
                        <div style={{position:'absolute',inset:'6px 8px',border:'1px dashed var(--brd2)',borderRadius:5,display:'flex',alignItems:'center',justifyContent:'center'}}>
                          <span style={{fontSize:10,color:'var(--txt3)'}}>No plan assigned</span>
                        </div>
                      )}
                      {l.status==='maint' && (
                        <div style={{position:'absolute',inset:'6px 8px',background:'var(--amber-bg)',border:'1px solid var(--amber-brd)',borderRadius:5,display:'flex',alignItems:'center',justifyContent:'center'}}>
                          <span style={{fontSize:10,color:'var(--amber2)'}}>Maintenance</span>
                        </div>
                      )}

                      {rowPlans.map((p,idx)=>(
                        <GanttBar
                          key={p.plan_id}
                          plan={p}
                          rangeStart={rangeStartDate}
                          totalDays={DAYS}
                          idx={idx}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}

              {visible.length === 0 && (
                <div style={{padding:30,textAlign:'center',color:'var(--txt3)',fontSize:12}}>
                  No looms match the current filter
                </div>
              )}
            </div>
          </div>

          {/* Legend */}
          <div style={{padding:'10px 16px',borderTop:'1px solid var(--brd)',display:'flex',gap:16,flexWrap:'wrap',alignItems:'center'}}>
            {[
              ['var(--indigo)','Active plan'],
              ['var(--sky2)','Queued plan'],
              ['var(--green2)','Completed'],
              ['var(--red2)','Overdue ⚠'],
            ].map(([c,l])=>(
              <span key={l} style={{fontSize:11,color:'var(--txt2)',display:'flex',alignItems:'center',gap:5}}>
                <span style={{width:22,height:10,borderRadius:3,background:`${c}25`,border:`1px solid ${c}`,display:'inline-block'}}/>
                {l}
              </span>
            ))}
            <span style={{marginLeft:'auto',fontSize:11,color:'var(--txt3)'}}>
              Scroll left/right to navigate weeks
            </span>
          </div>
        </div>
      )}

      {/* ── LIST VIEW ── */}
      {view==='list' && (
        <div className="card">
          <div className="card-body table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Loom</th>
                  <th>Plan No</th>
                  <th>PO No</th>
                  <th>Fabric Spec</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Duration</th>
                  <th>Progress</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.flatMap(l =>
                  l.plans.length > 0
                    ? l.plans.map((p,pi) => {
                        const dur = daysBetween(p.start_date, p.end_date)
                        const pct = p.planned_metres>0 ? Math.min(100,Math.round(p.produced_m/p.planned_metres*100)) : 0
                        const over = isOverdue(p.end_date) && p.status!=='Completed'
                        return (
                          <tr key={p.plan_id}>
                            {pi===0 && (
                              <td rowSpan={l.plans.length} style={{fontWeight:700,color:l.status==='run'?'var(--green2)':l.status==='free'?'var(--indigo2)':'var(--amber2)',verticalAlign:'middle'}}>
                                {l.loom_no}
                              </td>
                            )}
                            <td><LotChip v={p.plan_no}/></td>
                            <td><LotChip v={p.po_no}/></td>
                            <td style={{fontSize:11}}>{p.spec_name||'—'}</td>
                            <td style={{fontSize:11,fontFamily:'var(--mono)'}}>{fmtDate(p.start_date)}</td>
                            <td style={{fontSize:11,fontFamily:'var(--mono)',color:over?'var(--red2)':'var(--txt)'}}>
                              {fmtDate(p.end_date)}
                              {over && <span style={{fontSize:9,marginLeft:4,color:'var(--red2)'}}>overdue</span>}
                            </td>
                            <td style={{fontFamily:'var(--mono)',fontSize:11}}>{dur>0?`${dur}d`:'—'}</td>
                            <td>
                              <div style={{display:'flex',alignItems:'center',gap:6}}>
                                <div style={{width:60,height:5,background:'var(--surf2)',borderRadius:99,overflow:'hidden'}}>
                                  <div style={{width:`${pct}%`,height:'100%',background:pctColor(pct),borderRadius:99}}/>
                                </div>
                                <span style={{fontSize:10,fontFamily:'var(--mono)',color:'var(--txt3)'}}>{pct}%</span>
                              </div>
                            </td>
                            <td><StatusPill s={p.status}/></td>
                          </tr>
                        )
                      })
                    : [(
                        <tr key={l.loom_id}>
                          <td style={{fontWeight:700,color:l.status==='free'?'var(--indigo2)':'var(--amber2)'}}>{l.loom_no}</td>
                          <td colSpan={8} style={{color:'var(--txt3)',fontSize:11,fontStyle:'italic'}}>
                            {l.status==='free'?'No plan assigned':l.status==='maint'?'Under maintenance':'—'}
                          </td>
                        </tr>
                      )]
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
