import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt } from '../calc.js'

function StatCard({ label, val, sub, color, accent, size=26 }) {
  return (
    <div className={`stat${accent?' '+accent:''}`}>
      <div className="stat-lbl">{label}</div>
      <div className="stat-val" style={{color, fontSize:size}}>{val}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

function SectionCard({ title, accent, children, action }) {
  return (
    <div className="card" style={{borderLeft:`3px solid ${accent}`}}>
      <div className="card-hd">
        <div className="card-title" style={{display:'flex',alignItems:'center',gap:8}}>
          <span style={{width:8,height:8,borderRadius:'50%',background:accent,display:'inline-block'}}/>
          {title}
        </div>
        {action}
      </div>
      <div className="card-body">{children}</div>
    </div>
  )
}

export default function Dashboard({ showAlert }) {
  const [data, setData] = useState({})

  useEffect(() => {
    api('GET','/reports/dashboard').then(d => d && !d.error && setData(d))
    const t = setInterval(() => api('GET','/reports/dashboard').then(d=>d&&!d.error&&setData(d)), 60000)
    return () => clearInterval(t)
  }, [])

  const lp     = data.total_looms ? Math.round((data.looms_running / data.total_looms) * 100) : 0
  const lpColor = lp > 60 ? 'var(--green2)' : lp > 30 ? 'var(--amber2)' : 'var(--red2)'
  const yarnOk  = data.yarn_stock_kg >= 500

  return (
    <div>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}`}</style>
      <div className="pghd">
        <div>
          <div className="pgtitle">Dashboard</div>
          <div className="pgsub">Live factory overview · {data.total_looms||48} waterjet looms</div>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:6,background:'var(--green-bg)',border:'1px solid var(--green-brd)',borderRadius:99,padding:'5px 13px',fontSize:11,color:'var(--green2)'}}>
          <span style={{width:6,height:6,borderRadius:'50%',background:'var(--green2)',display:'inline-block',animation:'pulse 1.6s ease-in-out infinite'}}/>
          Live · auto-refresh 60s
        </div>
      </div>

      {/* Production */}
      <SectionCard title="Production" accent="var(--indigo)">
        <div className="stats s3" style={{marginBottom:0}}>
          <StatCard label="Active orders"  val={data.active_orders||0}  sub="In production"       color="var(--indigo2)" />
          <StatCard label="Looms running"  val={data.looms_running||0}  sub={`of ${data.total_looms||48} · ${lp}%`} color={lpColor} accent={lp>60?'s-green':lp>30?'s-amber':'s-red'} />
          <StatCard label="Metres"   val={fmt(data.metres_today||0,0)+' m'} sub="All running looms" color="var(--green2)" accent="s-green" />
        </div>
      </SectionCard>

      {/* Quality & Dispatch */}
      <SectionCard title="Quality & Dispatch" accent="var(--teal)">
        <div className="stats s3" style={{marginBottom:0}}>
          <StatCard label="Pending QC"        val={data.rolls_pending_qc||0}  sub="Rolls awaiting check"    color={data.rolls_pending_qc>5?'var(--amber2)':'var(--txt)'} accent={data.rolls_pending_qc>5?'s-amber':''} />
          <StatCard label="Ready to dispatch" val={data.rolls_in_store||0}    sub="QC cleared"              color="var(--teal2)" accent="s-teal" />
          <StatCard label="Dispatched (month)"val={data.dispatched_month||0}  sub="This month"              color="var(--sky2)"  accent="s-sky" />
        </div>
      </SectionCard>

      {/* Warp pipeline */}
      <SectionCard title="Warp pipeline" accent="var(--purple)">
        <div className="stats s3" style={{marginBottom:0}}>
          <StatCard label="Warp lots active"   val={data.warp_lots_active||0}   sub="In progress"           color="var(--purple2)" />
          <StatCard label="Rebeam pending"      val={data.rebeam_pending||0}     sub="Awaiting rebeam"       color={data.rebeam_pending>3?'var(--amber2)':'var(--txt)'} accent={data.rebeam_pending>3?'s-amber':''} />
          <StatCard label="Fabric beams ready"  val={data.fabric_beams_ready||0} sub="Ready for loom"        color="var(--green2)" accent="s-green" />
        </div>
      </SectionCard>

      {/* Yarn */}
      <SectionCard title="Yarn (Odoo)" accent={yarnOk?'var(--sky)':'var(--red)'}>
        <div className="stats s2" style={{marginBottom:0}}>
          <StatCard label="Stock balance"       val={fmt(data.yarn_stock_kg||0,0)+' kg'}        sub="Total warp + weft"        color={yarnOk?'var(--sky2)':'var(--red2)'} accent={yarnOk?'s-sky':'s-red'} />
          <StatCard label="Consumed (month)"    val={fmt(data.yarn_consumed_month||0,0)+' kg'}  sub="This month"               color="var(--txt)" />
        </div>
      </SectionCard>
    </div>
  )
}
