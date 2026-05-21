import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, fmtRs, today } from '../calc.js'
import { Tabs, LotChip, StatusPill, EmptyRow, EditModal, Fw, Sel, EditBtn, ConfirmModal } from '../components/UI.jsx'

export default function Costing({ perm, showAlert }) {
  const [tab, setTab] = useState('overhead')
  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Costing</div>
          <div className="pgsub">Overhead · Machine costs · Labour rates · Water costs · Order profitability</div>
        </div>
      </div>
      <Tabs items={[
        ['overhead','Overhead Master'],
        ['machine','Machine Costs'],
        ['labour','Labour Rates'],
        ['water','Water Costs'],
        ['profitability','Order Profitability'],
        ['loom_profit','Loom Profitability'],
      ]} active={tab} onChange={setTab}/>
      {tab==='overhead'    && <OverheadMaster    perm={perm} showAlert={showAlert}/>}
      {tab==='machine'     && <MachineCostMaster perm={perm} showAlert={showAlert}/>}
      {tab==='labour'      && <LabourRateMaster  perm={perm} showAlert={showAlert}/>}
      {tab==='water'       && <WaterCostMaster   perm={perm} showAlert={showAlert}/>}
      {tab==='profitability'&&<OrderProfitability perm={perm} showAlert={showAlert}/>}
      {tab==='loom_profit' && <LoomProfitability perm={perm} showAlert={showAlert}/>}
    </div>
  )
}

/* ── OVERHEAD MASTER ── */
function OverheadMaster({ perm, showAlert }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ month_year:'', rent:0, management_salary:0, qc_salary:0, maintenance_salary:0, general_power:0, general_water:0, other_fixed:0, actual_metres:0, remarks:'' })
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)
  const [del, setDel] = useState(null)

  useEffect(() => { load() }, [])
  async function load() { const d = await api('GET','/costing/overhead'); if(d?.rows) setRows(d.rows) }
  function set(k,v){ setForm(f=>({...f,[k]:v})) }

  const totalOverhead = (+form.rent||0)+(+form.management_salary||0)+(+form.qc_salary||0)+(+form.maintenance_salary||0)+(+form.general_power||0)+(+form.general_water||0)+(+form.other_fixed||0)
  const overheadRate = form.actual_metres>0 ? (totalOverhead/form.actual_metres).toFixed(2) : 0

  async function save() {
    if(!form.month_year) return showAlert('Enter month and year','e')
    const d = editId
      ? await api('PUT',`/costing/overhead/${editId}`,form)
      : await api('POST','/costing/overhead',form)
    if(d?.error) return showAlert(d.error,'e')
    showAlert('Saved','s'); setShowForm(false); load()
  }

  return (
    <>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
        <div className="info-box" style={{margin:0,flex:1,marginRight:12}}>
          <strong>Overhead rate</strong> is calculated monthly as total fixed costs divided by actual metres produced. Updated each month end and used for all costing in that month.
        </div>
        {perm?.can_create&&<button className="btn btnp" onClick={()=>{setForm({month_year:'',rent:0,management_salary:0,qc_salary:0,maintenance_salary:0,general_power:0,general_water:0,other_fixed:0,actual_metres:0,remarks:''});setEditId(null);setShowForm(true)}}>+ New Month</button>}
      </div>
      <div className="card">
        <div className="card-hd"><div className="card-title">Monthly overhead entries</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Month</th><th>Rent</th><th>Management</th><th>QC Team</th><th>Maintenance</th><th>Power</th><th>Water</th><th>Other</th><th>Total</th><th>Metres</th><th>Rate/m</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map((r,i)=>(
                <tr key={i}>
                  <td style={{fontWeight:700}}>{r.month_year}</td>
                  <td className="mono">{fmtRs(r.rent)}</td>
                  <td className="mono">{fmtRs(r.management_salary)}</td>
                  <td className="mono">{fmtRs(r.qc_salary)}</td>
                  <td className="mono">{fmtRs(r.maintenance_salary)}</td>
                  <td className="mono">{fmtRs(r.general_power)}</td>
                  <td className="mono">{fmtRs(r.general_water)}</td>
                  <td className="mono">{fmtRs(r.other_fixed)}</td>
                  <td className="mono" style={{fontWeight:700,color:'var(--indigo2)'}}>{fmtRs(r.total_overhead)}</td>
                  <td className="mono">{fmt(r.actual_metres,0)}</td>
                  <td className="mono" style={{color:'var(--green2)',fontWeight:700}}>₹{r.overhead_rate_per_metre}</td>
                  <td><StatusPill s={r.status||'Open'}/></td>
                  <td style={{display:'flex',gap:3}}>
                    {perm?.can_edit&&<EditBtn onClick={()=>{setEditId(r.overhead_id);setForm(r);setShowForm(true)}}/>}
                    {perm?.can_delete&&<button className="btn btn-sm btnr" onClick={()=>setDel(r)}>🗑</button>}
                  </td>
                </tr>
              )) : <EmptyRow cols={13}/>}
            </tbody>
          </table>
        </div>
      </div>
      {showForm&&(
        <EditModal title={editId?'Edit Overhead':'New Monthly Overhead'} onClose={()=>setShowForm(false)} wide>
          <div className="form-grid fg3">
            <Fw label="Month Year (e.g. 2025-03)" req><input value={form.month_year} onChange={e=>set('month_year',e.target.value)} placeholder="2025-03"/></Fw>
            <Fw label="Rent / Lease (₹)"><input type="number" value={form.rent} onChange={e=>set('rent',e.target.value)}/></Fw>
            <Fw label="Management Salaries (₹)"><input type="number" value={form.management_salary} onChange={e=>set('management_salary',e.target.value)}/></Fw>
            <Fw label="QC Team Salaries (₹)"><input type="number" value={form.qc_salary} onChange={e=>set('qc_salary',e.target.value)}/></Fw>
            <Fw label="Maintenance Team (₹)"><input type="number" value={form.maintenance_salary} onChange={e=>set('maintenance_salary',e.target.value)}/></Fw>
            <Fw label="General Power (₹)"><input type="number" value={form.general_power} onChange={e=>set('general_power',e.target.value)}/></Fw>
            <Fw label="General Water (₹)"><input type="number" value={form.general_water} onChange={e=>set('general_water',e.target.value)}/></Fw>
            <Fw label="Other Fixed Costs (₹)"><input type="number" value={form.other_fixed} onChange={e=>set('other_fixed',e.target.value)}/></Fw>
            <Fw label="Actual Metres Produced" req><input type="number" value={form.actual_metres} onChange={e=>set('actual_metres',e.target.value)}/></Fw>
          </div>
          <div className="summary-box" style={{marginBottom:12}}>
            <div className="s-row"><span className="s-lbl">Total overhead</span><span className="s-val">₹{totalOverhead.toLocaleString('en-IN')}</span></div>
            <div className="s-row s-total"><span className="s-lbl">Rate per metre</span><span className="s-val" style={{color:'var(--green2)'}}>₹{overheadRate}</span></div>
          </div>
          <Fw label="Remarks"><input value={form.remarks} onChange={e=>set('remarks',e.target.value)}/></Fw>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowForm(false)}>Cancel</button>
            <button className="btn btnp" onClick={save}>{editId?'Update':'Save'}</button>
          </div>
        </EditModal>
      )}
      {del&&<ConfirmModal msg={`Delete overhead for ${del.month_year}?`} onConfirm={async()=>{await api('DELETE',`/costing/overhead/${del.overhead_id}`);setDel(null);load()}} onClose={()=>setDel(null)}/>}
    </>
  )
}

/* ── MACHINE COST MASTER ── */
function MachineCostMaster({ perm, showAlert }) {
  const [rows, setRows] = useState([])
  const [looms, setLooms] = useState([])
  const [form, setForm] = useState({ machine_name:'', machine_type:'Loom', loom_id:'', motor_kw:0, pump_kw:0, electricity_rate:0, purchase_value:0, useful_life_hours:0, maintenance_per_hour:0, water_litres_per_metre:0, nozzle_cost_per_year:0, avg_metres_per_year:0 })
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)

  useEffect(()=>{
    load()
    api('GET','/master/looms').then(d=>d?.rows&&setLooms(d.rows))
  },[])
  async function load(){ const d=await api('GET','/costing/machine'); if(d?.rows) setRows(d.rows) }
  function set(k,v){ setForm(f=>({...f,[k]:v})) }

  const motorCost = form.electricity_rate>0 && form.motor_kw>0 ? ((+form.motor_kw*8*(+form.electricity_rate))/(+form.avg_metres_per_year/250||1)).toFixed(3) : 0
  const pumpCost  = form.pump_kw>0 ? ((+form.pump_kw*8*(+form.electricity_rate))/(+form.avg_metres_per_year/250||1)).toFixed(3) : 0
  const deprCost  = form.purchase_value>0&&form.useful_life_hours>0 ? ((+form.purchase_value/+form.useful_life_hours)/(+form.avg_metres_per_year/2000||1)).toFixed(3) : 0
  const nozzleCost= form.nozzle_cost_per_year>0&&form.avg_metres_per_year>0 ? (+form.nozzle_cost_per_year/+form.avg_metres_per_year).toFixed(4) : 0

  async function save() {
    if(!form.machine_name) return showAlert('Enter machine name','e')
    const d = editId ? await api('PUT',`/costing/machine/${editId}`,form) : await api('POST','/costing/machine',form)
    if(d?.error) return showAlert(d.error,'e')
    showAlert('Saved','s'); setShowForm(false); load()
  }

  return (
    <>
      <div style={{display:'flex',justifyContent:'flex-end',marginBottom:12}}>
        {perm?.can_create&&<button className="btn btnp" onClick={()=>{setForm({machine_name:'',machine_type:'Loom',loom_id:'',motor_kw:0,pump_kw:0,electricity_rate:0,purchase_value:0,useful_life_hours:0,maintenance_per_hour:0,water_litres_per_metre:0,nozzle_cost_per_year:0,avg_metres_per_year:0});setEditId(null);setShowForm(true)}}>+ Add Machine</button>}
      </div>
      <div className="card">
        <div className="card-hd"><div className="card-title">Machine cost master</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Machine</th><th>Type</th><th>Motor KW</th><th>Pump KW</th><th>Power ₹/m</th><th>Depreciation ₹/m</th><th>Water L/m</th><th>Nozzle ₹/m</th><th>Total ₹/m</th><th></th></tr></thead>
            <tbody>
              {rows.length?rows.map((r,i)=>(
                <tr key={i}>
                  <td style={{fontWeight:600}}>{r.machine_name}</td>
                  <td><span className="pill pb">{r.machine_type}</span></td>
                  <td className="mono">{r.motor_kw}</td>
                  <td className="mono">{r.pump_kw||'—'}</td>
                  <td className="mono" style={{color:'var(--amber2)'}}>{r.power_cost_per_metre}</td>
                  <td className="mono">{r.depreciation_per_metre}</td>
                  <td className="mono">{r.water_litres_per_metre||'—'}</td>
                  <td className="mono">{r.nozzle_cost_per_metre||'—'}</td>
                  <td className="mono" style={{fontWeight:700,color:'var(--green2)'}}>{r.total_cost_per_metre}</td>
                  <td>{perm?.can_edit&&<EditBtn onClick={()=>{setEditId(r.machine_id);setForm(r);setShowForm(true)}}/>}</td>
                </tr>
              )):<EmptyRow cols={10}/>}
            </tbody>
          </table>
        </div>
      </div>
      {showForm&&(
        <EditModal title={editId?'Edit Machine Cost':'Add Machine Cost'} onClose={()=>setShowForm(false)} wide>
          <div className="form-grid fg3">
            <Fw label="Machine name" req><input value={form.machine_name} onChange={e=>set('machine_name',e.target.value)}/></Fw>
            <Fw label="Type">
              <select value={form.machine_type} onChange={e=>set('machine_type',e.target.value)}>
                <option>Loom</option><option>Warping</option><option>Rebeaming</option>
              </select>
            </Fw>
            <Fw label="Loom (if applicable)">
              <Sel value={form.loom_id} onChange={v=>set('loom_id',v)} options={looms.map(l=>({id:l.loom_id,label:l.loom_no}))} ph="— Select loom —"/>
            </Fw>
            <Fw label="Motor KW"><input type="number" value={form.motor_kw} onChange={e=>set('motor_kw',e.target.value)}/></Fw>
            <Fw label="Pump KW (waterjet)"><input type="number" value={form.pump_kw} onChange={e=>set('pump_kw',e.target.value)}/></Fw>
            <Fw label="Electricity rate ₹/unit"><input type="number" value={form.electricity_rate} onChange={e=>set('electricity_rate',e.target.value)}/></Fw>
            <Fw label="Purchase value ₹"><input type="number" value={form.purchase_value} onChange={e=>set('purchase_value',e.target.value)}/></Fw>
            <Fw label="Useful life (hours)"><input type="number" value={form.useful_life_hours} onChange={e=>set('useful_life_hours',e.target.value)}/></Fw>
            <Fw label="Maintenance ₹/hour"><input type="number" value={form.maintenance_per_hour} onChange={e=>set('maintenance_per_hour',e.target.value)}/></Fw>
            <Fw label="Water litres/metre"><input type="number" value={form.water_litres_per_metre} onChange={e=>set('water_litres_per_metre',e.target.value)}/></Fw>
            <Fw label="Nozzle cost ₹/year"><input type="number" value={form.nozzle_cost_per_year} onChange={e=>set('nozzle_cost_per_year',e.target.value)}/></Fw>
            <Fw label="Avg metres/year"><input type="number" value={form.avg_metres_per_year} onChange={e=>set('avg_metres_per_year',e.target.value)}/></Fw>
          </div>
          <div className="summary-box">
            <div className="s-row"><span className="s-lbl">Motor power cost/metre</span><span className="s-val">₹{motorCost}</span></div>
            <div className="s-row"><span className="s-lbl">Pump power cost/metre</span><span className="s-val">₹{pumpCost}</span></div>
            <div className="s-row"><span className="s-lbl">Depreciation/metre</span><span className="s-val">₹{deprCost}</span></div>
            <div className="s-row"><span className="s-lbl">Nozzle cost/metre</span><span className="s-val">₹{nozzleCost}</span></div>
            <div className="s-row s-total"><span className="s-lbl">Estimated total/metre</span><span className="s-val" style={{color:'var(--green2)'}}>₹{(+motorCost+(+pumpCost)+(+deprCost)+(+nozzleCost)+(+form.maintenance_per_hour*8/(+form.avg_metres_per_year/250||1))).toFixed(3)}</span></div>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowForm(false)}>Cancel</button>
            <button className="btn btnp" onClick={save}>{editId?'Update':'Save'}</button>
          </div>
        </EditModal>
      )}
    </>
  )
}

/* ── LABOUR RATE MASTER ── */
function LabourRateMaster({ perm, showAlert }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ stage:'Weaving', operators_per_shift:1, wage_per_shift:0, std_metres_per_shift:0, effective_date:today() })
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)

  useEffect(()=>{ load() },[])
  async function load(){ const d=await api('GET','/costing/labour'); if(d?.rows) setRows(d.rows) }
  function set(k,v){ setForm(f=>({...f,[k]:v})) }
  const labourPerMetre = form.std_metres_per_shift>0 ? ((+form.operators_per_shift*(+form.wage_per_shift))/(+form.std_metres_per_shift)).toFixed(3) : 0

  async function save() {
    const d = editId ? await api('PUT',`/costing/labour/${editId}`,form) : await api('POST','/costing/labour',form)
    if(d?.error) return showAlert(d.error,'e')
    showAlert('Saved','s'); setShowForm(false); load()
  }

  return (
    <>
      <div style={{display:'flex',justifyContent:'flex-end',marginBottom:12}}>
        {perm?.can_create&&<button className="btn btnp" onClick={()=>{setForm({stage:'Weaving',operators_per_shift:1,wage_per_shift:0,std_metres_per_shift:0,effective_date:today()});setEditId(null);setShowForm(true)}}>+ Add Rate</button>}
      </div>
      <div className="card">
        <div className="card-hd"><div className="card-title">Labour rate master</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Stage</th><th>Operators/Shift</th><th>Wage/Shift ₹</th><th>Std Metres/Shift</th><th>Labour ₹/metre</th><th>Effective From</th><th></th></tr></thead>
            <tbody>
              {rows.length?rows.map((r,i)=>(
                <tr key={i}>
                  <td style={{fontWeight:600}}>{r.stage}</td>
                  <td className="mono">{r.operators_per_shift}</td>
                  <td className="mono">{fmtRs(r.wage_per_shift)}</td>
                  <td className="mono">{fmt(r.std_metres_per_shift,0)}</td>
                  <td className="mono" style={{color:'var(--green2)',fontWeight:700}}>₹{r.labour_per_metre}</td>
                  <td style={{fontSize:11}}>{r.effective_date?.slice(0,10)}</td>
                  <td>{perm?.can_edit&&<EditBtn onClick={()=>{setEditId(r.labour_id);setForm(r);setShowForm(true)}}/>}</td>
                </tr>
              )):<EmptyRow cols={7}/>}
            </tbody>
          </table>
        </div>
      </div>
      {showForm&&(
        <EditModal title={editId?'Edit Labour Rate':'Add Labour Rate'} onClose={()=>setShowForm(false)}>
          <div className="form-grid fg2">
            <Fw label="Stage">
              <select value={form.stage} onChange={e=>set('stage',e.target.value)}>
                {['Warping','Rebeaming','Weaving','QC','Dispatch'].map(s=><option key={s}>{s}</option>)}
              </select>
            </Fw>
            <Fw label="Effective date"><input type="date" value={form.effective_date} onChange={e=>set('effective_date',e.target.value)}/></Fw>
            <Fw label="Operators per shift"><input type="number" value={form.operators_per_shift} onChange={e=>set('operators_per_shift',e.target.value)}/></Fw>
            <Fw label="Wage per shift ₹"><input type="number" value={form.wage_per_shift} onChange={e=>set('wage_per_shift',e.target.value)}/></Fw>
            <Fw label="Standard metres per shift"><input type="number" value={form.std_metres_per_shift} onChange={e=>set('std_metres_per_shift',e.target.value)}/></Fw>
            <Fw label="Labour cost per metre (calculated)" note="Auto from fields above">
              <input value={`₹ ${labourPerMetre}`} readOnly/>
            </Fw>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowForm(false)}>Cancel</button>
            <button className="btn btnp" onClick={save}>{editId?'Update':'Save'}</button>
          </div>
        </EditModal>
      )}
    </>
  )
}

/* ── WATER COST MASTER ── */
function WaterCostMaster({ perm, showAlert }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ loom_group:'All looms', water_source:'Municipal', water_source_rate:35, treatment_method:'Softener', treatment_rate:18, pump_kw:2.2, electricity_rate:8, drainage_method:'Sewer', drainage_rate:5, nozzle_cost_per_loom_year:2400, avg_metres_per_loom_year:95000 })
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)

  useEffect(()=>{ load() },[])
  async function load(){ const d=await api('GET','/costing/water'); if(d?.rows) setRows(d.rows) }
  function set(k,v){ setForm(f=>({...f,[k]:v})) }

  const pumpPerM = form.pump_kw>0 ? ((+form.pump_kw*8*(+form.electricity_rate))/(+form.avg_metres_per_loom_year/250)).toFixed(4) : 0
  const nozzlePerM = form.nozzle_cost_per_loom_year>0 ? (+form.nozzle_cost_per_loom_year/+form.avg_metres_per_loom_year).toFixed(4) : 0

  async function save() {
    const d = editId ? await api('PUT',`/costing/water/${editId}`,form) : await api('POST','/costing/water',form)
    if(d?.error) return showAlert(d.error,'e')
    showAlert('Saved','s'); setShowForm(false); load()
  }

  return (
    <>
      <div className="info-box" style={{marginBottom:12}}>
        <strong>Water cost</strong> has 5 components: direct water + treatment + pump power + drainage/recovery + nozzle wear. All must be tracked for true cost per metre. Typical total: 3 to 5% of production cost.
      </div>
      <div style={{display:'flex',justifyContent:'flex-end',marginBottom:12}}>
        {perm?.can_create&&<button className="btn btnp" onClick={()=>{setEditId(null);setShowForm(true)}}>+ Add Water Cost</button>}
      </div>
      <div className="card">
        <div className="card-hd"><div className="card-title">Water cost master — all 5 components</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Group</th><th>Source</th><th>Source ₹/kL</th><th>Treatment</th><th>Treatment ₹/kL</th><th>Pump ₹/m</th><th>Drainage</th><th>Nozzle ₹/m</th><th>Total ₹/litre</th><th></th></tr></thead>
            <tbody>
              {rows.length?rows.map((r,i)=>(
                <tr key={i}>
                  <td style={{fontWeight:600}}>{r.loom_group}</td>
                  <td>{r.water_source}</td>
                  <td className="mono">₹{r.water_source_rate}</td>
                  <td>{r.treatment_method}</td>
                  <td className="mono">₹{r.treatment_rate}</td>
                  <td className="mono" style={{color:'var(--sky2)'}}>₹{r.pump_cost_per_metre}</td>
                  <td>{r.drainage_method}</td>
                  <td className="mono">₹{r.nozzle_cost_per_metre}</td>
                  <td className="mono" style={{fontWeight:700,color:'var(--green2)'}}>₹{r.total_water_rate_per_litre}</td>
                  <td>{perm?.can_edit&&<EditBtn onClick={()=>{setEditId(r.water_id);setForm(r);setShowForm(true)}}/>}</td>
                </tr>
              )):<EmptyRow cols={10}/>}
            </tbody>
          </table>
        </div>
      </div>
      {showForm&&(
        <EditModal title="Water Cost Master" onClose={()=>setShowForm(false)} wide>
          <div className="form-grid fg2">
            <Fw label="Loom group"><input value={form.loom_group} onChange={e=>set('loom_group',e.target.value)}/></Fw>
            <Fw label="Water source">
              <select value={form.water_source} onChange={e=>set('water_source',e.target.value)}>
                <option>Municipal</option><option>Borewell</option><option>Tanker</option>
              </select>
            </Fw>
            <Fw label="Water source rate ₹/1000L"><input type="number" value={form.water_source_rate} onChange={e=>set('water_source_rate',e.target.value)}/></Fw>
            <Fw label="Treatment method">
              <select value={form.treatment_method} onChange={e=>set('treatment_method',e.target.value)}>
                <option>Softener</option><option>RO Plant</option><option>None</option>
              </select>
            </Fw>
            <Fw label="Treatment cost ₹/1000L"><input type="number" value={form.treatment_rate} onChange={e=>set('treatment_rate',e.target.value)}/></Fw>
            <Fw label="Pump motor KW"><input type="number" value={form.pump_kw} onChange={e=>set('pump_kw',e.target.value)}/></Fw>
            <Fw label="Electricity rate ₹/unit"><input type="number" value={form.electricity_rate} onChange={e=>set('electricity_rate',e.target.value)}/></Fw>
            <Fw label="Drainage method">
              <select value={form.drainage_method} onChange={e=>set('drainage_method',e.target.value)}>
                <option>Sewer</option><option>Recycle</option><option>No cost</option>
              </select>
            </Fw>
            <Fw label="Drainage rate ₹/1000L"><input type="number" value={form.drainage_rate} onChange={e=>set('drainage_rate',e.target.value)}/></Fw>
            <Fw label="Nozzle cost ₹/loom/year"><input type="number" value={form.nozzle_cost_per_loom_year} onChange={e=>set('nozzle_cost_per_loom_year',e.target.value)}/></Fw>
            <Fw label="Avg metres/loom/year"><input type="number" value={form.avg_metres_per_loom_year} onChange={e=>set('avg_metres_per_loom_year',e.target.value)}/></Fw>
          </div>
          <div className="summary-box">
            <div className="s-row"><span className="s-lbl">A — Direct water ₹/1000L</span><span className="s-val">₹{form.water_source_rate}</span></div>
            <div className="s-row"><span className="s-lbl">B — Treatment ₹/1000L</span><span className="s-val">₹{form.treatment_rate}</span></div>
            <div className="s-row"><span className="s-lbl">C — Pump power ₹/metre</span><span className="s-val">₹{pumpPerM}</span></div>
            <div className="s-row"><span className="s-lbl">D — Drainage ₹/1000L</span><span className="s-val">₹{form.drainage_rate}</span></div>
            <div className="s-row"><span className="s-lbl">E — Nozzle wear ₹/metre</span><span className="s-val">₹{nozzlePerM}</span></div>
            <div className="s-row s-total"><span className="s-lbl">Total water rate ₹/litre</span><span className="s-val" style={{color:'var(--green2)'}}>₹{((+form.water_source_rate+(+form.treatment_rate)+(+form.drainage_rate))/1000).toFixed(4)}</span></div>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowForm(false)}>Cancel</button>
            <button className="btn btnp" onClick={save}>{editId?'Update':'Save'}</button>
          </div>
        </EditModal>
      )}
    </>
  )
}

/* ── ORDER PROFITABILITY ── */
function OrderProfitability({ perm, showAlert }) {
  const [orders, setOrders] = useState([])
  const [selected, setSelected] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(()=>{ api('GET','/planning/orders').then(d=>d?.rows&&setOrders(d.rows)) },[])

  async function loadReport(id) {
    if(!id) return
    setLoading(true)
    const d = await api('GET',`/costing/profitability/${id}`)
    setLoading(false)
    if(d?.error) return showAlert(d.error,'e')
    setReport(d)
  }

  const r = report
  if(loading) return <div style={{padding:40,textAlign:'center',color:'var(--txt3)'}}>Calculating profitability...</div>

  return (
    <>
      <div style={{display:'flex',gap:12,alignItems:'flex-end',marginBottom:20,flexWrap:'wrap'}}>
        <div style={{flex:'0 0 360px'}}>
          <div style={{fontSize:11,fontWeight:600,color:'var(--txt2)',marginBottom:5}}>Select Plan Order</div>
          <Sel value={selected} onChange={v=>{setSelected(v);loadReport(v)}}
            options={orders.map(o=>({id:o.po_id,label:`${o.po_no} — ${o.customer_name||'?'} — ${o.spec_name||'?'}`}))}
            ph="— Select order to see profitability —"/>
        </div>
        {selected&&<button className="btn btng btn-sm" onClick={()=>loadReport(selected)}>↻ Refresh</button>}
      </div>

      {!r&&<div style={{textAlign:'center',padding:60,color:'var(--txt3)',border:'1px dashed var(--brd)',borderRadius:'var(--radius-lg)'}}>Select an order above</div>}

      {r&&(
        <>
          {/* Header */}
          <div className="card" style={{borderLeft:'3px solid var(--indigo)'}}>
            <div className="card-body">
              <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:12,marginBottom:16}}>
                <div>
                  <div style={{fontSize:18,fontWeight:700,color:'var(--txt)',fontFamily:'var(--mono)'}}>{r.po_no}</div>
                  <div style={{fontSize:12,color:'var(--txt2)',marginTop:4}}>{r.customer_name} · {r.spec_name}</div>
                </div>
                <div style={{display:'flex',gap:14}}>
                  {[
                    ['Revenue',`₹${(r.revenue||0).toLocaleString('en-IN')}`, 'var(--green2)'],
                    ['Total cost',`₹${(r.total_cost||0).toLocaleString('en-IN')}`, 'var(--red2)'],
                    ['Profit',`₹${(r.profit||0).toLocaleString('en-IN')}`, r.profit>=0?'var(--green2)':'var(--red2)'],
                    ['Margin',`${r.margin_pct||0}%`, r.margin_pct>=10?'var(--green2)':r.margin_pct>=0?'var(--amber2)':'var(--red2)'],
                  ].map(([l,v,c])=>(
                    <div key={l} style={{textAlign:'center',background:'var(--surf2)',borderRadius:'var(--radius)',padding:'10px 16px',minWidth:90}}>
                      <div style={{fontSize:10,color:'var(--txt3)',marginBottom:4,textTransform:'uppercase',letterSpacing:.8}}>{l}</div>
                      <div style={{fontSize:18,fontWeight:700,color:c,fontFamily:'var(--mono)'}}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cost breakdown */}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:'var(--txt3)',textTransform:'uppercase',letterSpacing:.8,marginBottom:8}}>Cost breakdown per metre</div>
                  {[
                    ['Warp yarn',r.warp_yarn_per_m,'var(--indigo2)'],
                    ['Weft yarn',r.weft_yarn_per_m,'var(--purple2)'],
                    ['Warping',r.warping_per_m,'var(--txt)'],
                    ['Rebeaming',r.rebeaming_per_m,'var(--txt)'],
                    ['Weaving',r.weaving_per_m,'var(--txt)'],
                    ['Water (all components)',r.water_per_m,'var(--sky2)'],
                    ['Loss absorption',r.loss_per_m,'var(--red2)'],
                    ['Overhead',r.overhead_per_m,'var(--txt)'],
                  ].map(([l,v,c])=>(
                    <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'5px 0',borderBottom:'1px solid rgba(255,255,255,.04)',fontSize:12}}>
                      <span style={{color:'var(--txt2)'}}>{l}</span>
                      <span style={{fontFamily:'var(--mono)',fontWeight:600,color:c}}>₹{(v||0).toFixed(2)}</span>
                    </div>
                  ))}
                  <div style={{display:'flex',justifyContent:'space-between',padding:'8px 0',fontSize:13,fontWeight:700}}>
                    <span>Total cost per metre</span>
                    <span style={{fontFamily:'var(--mono)',color:'var(--green2)'}}>₹{(r.total_per_m||0).toFixed(2)}</span>
                  </div>
                </div>
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:'var(--txt3)',textTransform:'uppercase',letterSpacing:.8,marginBottom:8}}>Quantity summary</div>
                  {[
                    ['Order qty',fmt(r.order_qty,0)+' m'],
                    ['Produced',fmt(r.produced_m,0)+' m'],
                    ['Accepted',fmt(r.accepted_m,0)+' m'],
                    ['Warp yarn used',fmt(r.warp_kg,2)+' kg'],
                    ['Weft yarn used',fmt(r.weft_kg,2)+' kg'],
                    ['Water consumed',fmt(r.water_litres,0)+' L'],
                    ['Total loss',fmt(r.total_loss_kg,2)+' kg ('+r.loss_pct+'%)'],
                    ['Selling rate',`₹${r.selling_rate||0}/m`],
                  ].map(([l,v])=>(
                    <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'5px 0',borderBottom:'1px solid rgba(255,255,255,.04)',fontSize:12}}>
                      <span style={{color:'var(--txt2)'}}>{l}</span>
                      <span style={{fontFamily:'var(--mono)',fontWeight:500}}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}

/* ── LOOM PROFITABILITY ── */
function LoomProfitability({ perm, showAlert }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0,7))
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    const d = await api('GET',`/costing/loom_profitability?month=${month}`)
    setLoading(false)
    if(d?.rows) setRows(d.rows)
  }

  useEffect(()=>{ load() },[])

  return (
    <>
      <div style={{display:'flex',gap:10,alignItems:'flex-end',marginBottom:16,flexWrap:'wrap'}}>
        <Fw label="Month" style={{marginBottom:0,width:180}}>
          <input type="month" value={month} onChange={e=>setMonth(e.target.value)} style={{width:180}}/>
        </Fw>
        <button className="btn btnp" onClick={load} disabled={loading}>{loading?'Loading...':'Generate Report'}</button>
      </div>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Loom profitability — {month}</div>
          <div style={{fontSize:11,color:'var(--txt2)'}}>{rows.length} looms</div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr><th>Loom</th><th>Metres</th><th>Revenue ₹</th><th>Loom Power ₹</th><th>Pump Power ₹</th><th>Water ₹</th><th>Labour ₹</th><th>Downtime loss ₹</th><th>Net Contribution ₹</th><th>₹/metre</th></tr>
            </thead>
            <tbody>
              {rows.length?rows.map((r,i)=>(
                <tr key={i}>
                  <td style={{fontWeight:700,color:'var(--green2)'}}>{r.loom_no}</td>
                  <td className="mono">{fmt(r.metres,0)}</td>
                  <td className="mono">{fmtRs(r.revenue)}</td>
                  <td className="mono">{fmtRs(r.loom_power_cost)}</td>
                  <td className="mono">{fmtRs(r.pump_power_cost)}</td>
                  <td className="mono">{fmtRs(r.water_cost)}</td>
                  <td className="mono">{fmtRs(r.labour_cost)}</td>
                  <td className="mono" style={{color:'var(--red2)'}}>{fmtRs(r.downtime_loss)}</td>
                  <td className="mono" style={{fontWeight:700,color:r.net_contribution>=0?'var(--green2)':'var(--red2)'}}>{fmtRs(r.net_contribution)}</td>
                  <td className="mono" style={{fontWeight:700,color:'var(--indigo2)'}}>₹{r.contribution_per_metre}</td>
                </tr>
              )):<EmptyRow cols={10} msg="No data — run report for selected month"/>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
