import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, fmtRs } from '../calc.js'
import { Tabs, StatusPill, EmptyRow, LotChip } from '../components/UI.jsx'

export default function Reports() {
  const [tab, setTab] = useState('production')
  const [prod, setProd]   = useState([])
  const [yarn, setYarn]   = useState([])
  const [qc, setQc]       = useState([])
  const [cost, setCost]   = useState([])

  useEffect(() => {
    api('GET','/reports/production').then(d=>d?.rows&&setProd(d.rows))
    api('GET','/reports/yarn_summary').then(d=>d?.rows&&setYarn(d.rows))
    api('GET','/reports/qc_summary').then(d=>d?.rows&&setQc(d.rows))
    api('GET','/reports/cost_summary').then(d=>d?.rows&&setCost(d.rows))
  }, [])

  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Reports</div>
          <div className="pgsub">Production · Yarn · QC · Cost summary</div>
        </div>
      </div>

      <Tabs
        items={[
          ['production', 'Production'],
          ['yarn',       'Yarn Summary'],
          ['qc',         'QC Summary'],
          ['cost',       'Cost Summary'],
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab==='production' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Production Report</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead><tr><th>PO No</th><th>Customer</th><th>Spec</th><th>Order Qty</th><th>Produced</th><th>% Complete</th><th>Status</th></tr></thead>
              <tbody>
                {prod.length ? prod.map((r,i)=>{
                  const pct = r.order_qty ? Math.round((r.produced_m/r.order_qty)*100) : 0
                  return (
                    <tr key={i}>
                      <td><LotChip v={r.po_no}/></td>
                      <td style={{fontWeight:600}}>{r.customer_name||'---'}</td>
                      <td style={{fontSize:11}}>{r.spec_name||'---'}</td>
                      <td style={{fontFamily:'var(--mono)'}}>{r.order_qty ? fmt(r.order_qty,0)+' m' : '---'}</td>
                      <td style={{fontFamily:'var(--mono)',color:'var(--green2)'}}>{r.produced_m ? fmt(r.produced_m,1)+' m' : '0 m'}</td>
                      <td>
                        <div style={{display:'flex',alignItems:'center',gap:6}}>
                          <div style={{width:60,height:6,background:'var(--brd)',borderRadius:3,overflow:'hidden'}}>
                            <div style={{width:`${Math.min(pct,100)}%`,height:'100%',background:pct>=100?'var(--green2)':pct>=50?'var(--amber2)':'var(--blue)',borderRadius:3}}/>
                          </div>
                          <span style={{fontFamily:'var(--mono)',fontSize:11}}>{pct}%</span>
                        </div>
                      </td>
                      <td><StatusPill s={r.status}/></td>
                    </tr>
                  )
                }) : <EmptyRow cols={7}/>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab==='yarn' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Yarn Consumption Summary</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead><tr><th>Yarn Count</th><th>Type</th><th>Warp Consumed (kg)</th><th>Weft Consumed (kg)</th><th>Total (kg)</th><th>Current Stock (kg)</th></tr></thead>
              <tbody>
                {yarn.length ? yarn.map((r,i)=>(
                  <tr key={i}>
                    <td style={{fontFamily:'var(--mono)',fontWeight:700}}>{r.yarn_count}</td>
                    <td>{r.yarn_type}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.warp_consumed ? fmt(r.warp_consumed,2) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.weft_consumed ? fmt(r.weft_consumed,2) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)',fontWeight:700}}>{fmt((+r.warp_consumed||0)+(+r.weft_consumed||0),2)}</td>
                    <td style={{fontFamily:'var(--mono)',color:r.balance_kg<100?'var(--red2)':'var(--green2)'}}>{r.balance_kg ? fmt(r.balance_kg,2) : '---'}</td>
                  </tr>
                )) : <EmptyRow cols={6}/>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab==='qc' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">QC Summary</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead><tr><th>PO No</th><th>Total Rolls</th><th>Accepted</th><th>Second Quality</th><th>Rejected</th><th>Accept Rate</th></tr></thead>
              <tbody>
                {qc.length ? qc.map((r,i)=>{
                  const rate = r.total_rolls ? Math.round((r.accepted/r.total_rolls)*100) : 0
                  return (
                    <tr key={i}>
                      <td><LotChip v={r.po_no}/></td>
                      <td style={{fontFamily:'var(--mono)',fontWeight:700}}>{r.total_rolls}</td>
                      <td style={{fontFamily:'var(--mono)',color:'var(--green2)'}}>{r.accepted||0}</td>
                      <td style={{fontFamily:'var(--mono)',color:'var(--amber2)'}}>{r.second_quality||0}</td>
                      <td style={{fontFamily:'var(--mono)',color:'var(--red2)'}}>{r.rejected||0}</td>
                      <td style={{fontFamily:'var(--mono)',fontWeight:700,color:rate>=95?'var(--green2)':rate>=80?'var(--amber2)':'var(--red2)'}}>{rate}%</td>
                    </tr>
                  )
                }) : <EmptyRow cols={6}/>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab==='cost' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Cost Summary</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead><tr><th>PO No</th><th>Customer</th><th>Order Qty</th><th>Warping Cost</th><th>Rebeaming Cost</th><th>Weaving Cost</th><th>Total Cost</th><th>Cost/Metre</th></tr></thead>
              <tbody>
                {cost.length ? cost.map((r,i)=>(
                  <tr key={i}>
                    <td><LotChip v={r.po_no}/></td>
                    <td style={{fontWeight:600}}>{r.customer_name||'---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.order_qty ? fmt(r.order_qty,0)+' m' : '---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.warping_cost ? fmtRs(r.warping_cost) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.rebeaming_cost ? fmtRs(r.rebeaming_cost) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.weaving_cost ? fmtRs(r.weaving_cost) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)',fontWeight:700}}>{r.total_cost ? fmtRs(r.total_cost) : '---'}</td>
                    <td style={{fontFamily:'var(--mono)',color:'var(--green2)'}}>{r.cost_per_meter ? fmtRs(r.cost_per_meter) : '---'}</td>
                  </tr>
                )) : <EmptyRow cols={8}/>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
