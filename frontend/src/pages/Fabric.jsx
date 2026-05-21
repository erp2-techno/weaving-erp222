import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, today, calcDryWeight, calcGSM } from '../calc.js'
import { Fw, Sel, Tabs, LotChip, StatusPill, EmptyRow, EditModal, EditBtn, ConfirmModal } from '../components/UI.jsx'

export default function Fabric({ dd, perm, cu, offline, showAlert, initTab = 'weaving_plans' }) {
  const [tab, setTab] = useState(initTab)   // ← ADD THIS LINE
  useEffect(() => setTab(initTab), [initTab])

  const tabs = [
    ['weaving_plans', 'Weaving Plans'],
    ['loom_log',      'Loom Daily Log'],
    ['roll_cut',      'Roll Cut'],
    ['lots',          'Fabric Lots'],
  ]

  return (
    <div key={initTab}>
      <div className="pghd">
        <div>
          <div className="pgtitle">Fabric</div>
          <div className="pgsub">Weaving plans · Loom log · Roll cut · Fabric lots</div>
        </div>
      </div>
      <Tabs items={tabs} active={tab} onChange={setTab} />
      {tab === 'weaving_plans' && <WeavingPlansTab  dd={dd} perm={perm} cu={cu} offline={offline} showAlert={showAlert} />}
      {tab === 'loom_log' && <LoomDailyLogTab  dd={dd} perm={perm} cu={cu} offline={offline} showAlert={showAlert} />}
      {tab === 'roll_cut' && <RollCutTab       dd={dd} perm={perm} cu={cu} offline={offline} showAlert={showAlert} />}
      {tab === 'lots'     && <FabricLotsTab                                                   showAlert={showAlert} />}
    </div>
  )
}

// ─── Weaving Plans ────────────────────────────────────────────────────────────
function WeavingPlansTab({ dd, perm, cu, offline, showAlert }) {
  const [rows, setRows]         = useState([])
  const [fabBeams, setFabBeams] = useState([])
  const [looms, setLooms]       = useState([])
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId]     = useState(null)
  const [del, setDel]           = useState(null)
  const [scanCode, setScanCode] = useState('')

  const EMPTY = {
    fabric_beam_lot:'', fabric_beam_id:'', po_id:'', po_no:'',
    subfo_id:'', subfo_no:'', spec_id:'', loom_id:'',
    planned_metres:'', start_date:today()
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))

  useEffect(() => {
    load()
    api('GET', '/warp/fabric_beams').then(d => d?.rows && setFabBeams(d.rows.filter(b => b.status==='Ready for Loom')))
    api('GET', '/master/looms').then(d => d?.rows && setLooms(d.rows.filter(l => l.status==='Active')))
  }, [])

  async function load() {
    const d = await api('GET', '/fabric/weaving_plans')
    if (d?.rows) setRows(d.rows)
  }

  async function handleScan() {
    if (!scanCode.trim()) return
    const d = await api('GET', `/scan/beam?code=${encodeURIComponent(scanCode.trim())}`)
    if (!d?.found) { showAlert(`Beam not found: ${scanCode}`, 'e'); setScanCode(''); return }
    if (d.fabric_beam) {
      const fb = d.fabric_beam
      setForm({
        ...EMPTY,
        fabric_beam_lot: fb.fabric_beam_lot,
        fabric_beam_id:  fb.fabric_beam_id || '',
        po_id:           fb.po_id || '',
        po_no:           fb.po_no || fb.order_no || '',
        subfo_id:        fb.subfo_id || '',
        subfo_no:        fb.subfo_label || fb.subfo_no || '',
        spec_id:         fb.spec_id || '',
        planned_metres:  String(fb.actual_length_m || ''),
      })
      setEditId(null); setShowForm(true)
      showAlert(`Fabric beam ${scanCode} loaded`, 's')
    }
    setScanCode('')
  }

  function selectBeam(id) {
    const b = fabBeams.find(b => String(b.fabric_beam_id||b.beam_id)===String(id) || b.fabric_beam_lot===id)
    if (!b) return set('fabric_beam_lot', id)
    setForm(f => ({
      ...f,
      fabric_beam_lot: b.fabric_beam_lot,
      fabric_beam_id:  b.fabric_beam_id || b.beam_id || '',
      po_id:           b.po_id || '',
      po_no:           b.po_no || b.order_no || '',
      subfo_id:        b.subfo_id || '',
      spec_id:         b.spec_id || '',
      planned_metres:  String(b.actual_length_m || ''),
    }))
  }

  async function save() {
    if (!form.fabric_beam_lot) return showAlert('Select fabric beam', 'e')
    if (!form.loom_id)         return showAlert('Select loom', 'e')
    if (!form.planned_metres)  return showAlert('Enter planned metres', 'e')
    const loom = looms.find(l => String(l.loom_id)===String(form.loom_id))
    const body = { ...form, loom_no: loom?.loom_no || '', created_by: cu?.user_id }
    const d = editId
      ? await api('PUT', `/fabric/weaving_plans/${editId}`, body)
      : await api('POST', '/fabric/weaving_plans', body)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(editId ? 'Updated' : `Plan ${d.plan_no} created`, 's')
    setShowForm(false); setEditId(null); load()
    api('GET', '/warp/fabric_beams').then(d => d?.rows && setFabBeams(d.rows.filter(b => b.status==='Ready for Loom')))
  }

  async function closePlan(planId, planNo) {
    const m = window.prompt(`Close plan ${planNo} — enter actual metres:`)
    if (!m) return
    const d = await api('PUT', `/fabric/weaving_plans/${planId}`, { status:'Completed', planned_metres:parseFloat(m) })
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`Plan ${planNo} closed — fabric beam released`, 's'); load()
  }

  return (
    <>
      {/* Scan bar */}
      <div className="card" style={{ marginBottom:10 }}>
        <div className="card-body" style={{ padding:'10px 14px' }}>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Scan Fabric Beam QR:</span>
            <input value={scanCode} onChange={e => setScanCode(e.target.value)}
              onKeyDown={e => e.key==='Enter' && handleScan()}
              placeholder="Scan FB-XXXX or beam code..." style={{ width:260 }} />
            <button className="btn btng btn-sm" onClick={handleScan}>Lookup</button>
            <div style={{ flex:1 }} />
            {perm?.can_create && (
              <button className="btn btnp btn-sm" disabled={offline}
                onClick={() => { setForm(EMPTY); setEditId(null); setShowForm(true) }}>
                + New Plan
              </button>
            )}
          </div>
          <div style={{ fontSize:10, color:'var(--txt3)', marginTop:4 }}>
            ℹ Scan <strong>Fabric Beam QR</strong> (FB-XXXX) or <strong>Beam Code</strong> to auto-load order details · Loom assigned here · Weft lot at Roll Cut
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-hd">
          <div className="card-title">Weaving Plans</div>
          <div style={{ fontSize:11, color:'var(--txt2)' }}>{rows.length} plans</div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>Plan No</th><th>PO</th><th>Sub FO</th><th>Fabric Beam</th>
                <th>Loom</th><th>Planned m</th><th>Produced m</th>
                <th>Start</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r,i) => {
                const pct = r.planned_metres>0
                  ? Math.min(100, Math.round((r.produced_m||0)/r.planned_metres*100))
                  : 0
                return (
                  <tr key={i}>
                    <td><LotChip code={r.plan_no} /></td>
                    <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.po_no||'—'}</td>
                    <td style={{ fontSize:11, color:'var(--indigo2)' }}>{r.subfo_no||'—'}</td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:11, color:'var(--amber2)' }}>{r.fabric_beam_lot||'—'}</td>
                    <td style={{ fontWeight:700, color:'var(--green2)' }}>
                      {r.loom_no || <span style={{ color:'var(--amber2)' }}>Unassigned</span>}
                    </td>
                    <td className="mono">{r.planned_metres ? fmt(r.planned_metres,0)+' m' : '—'}</td>
                    <td>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span className="mono" style={{ color:'var(--green2)' }}>{fmt(r.produced_m||0,1)} m</span>
                        <div style={{ width:40, height:3, background:'var(--surf3)', borderRadius:99, overflow:'hidden' }}>
                          <div style={{ width:`${pct}%`, height:'100%', background:'var(--green2)', borderRadius:99 }} />
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.start_date?.slice(0,10)||'—'}</td>
                    <td><StatusPill s={r.status} /></td>
                    <td style={{ display:'flex', gap:4 }}>
                      {perm?.can_edit && (
                        <EditBtn onClick={() => {
                          setEditId(r.plan_id)
                          setForm({
                            fabric_beam_lot: r.fabric_beam_lot||'',
                            fabric_beam_id:  r.fabric_beam_id||'',
                            po_id:           r.po_id||'',
                            po_no:           r.po_no||'',
                            subfo_id:        r.subfo_id||'',
                            subfo_no:        r.subfo_no||'',
                            spec_id:         r.spec_id||'',
                            loom_id:         r.loom_id||'',
                            planned_metres:  r.planned_metres||'',
                            start_date:      r.start_date?.slice(0,10)||today(),
                          })
                          setShowForm(true)
                        }} />
                      )}
                      {r.status==='Running' && (
                        <button className="btn btng btn-sm"
                          onClick={() => closePlan(r.plan_id, r.plan_no)}
                          title="Close plan and release loom">
                          ✓ Close
                        </button>
                      )}
                      {r.status==='Completed' && (
                        <span style={{ fontSize:10, color:'var(--green2)', fontWeight:600 }}>
                          ✓ Done
                        </span>
                      )}
                      {perm?.can_delete && (
                        <button className="btn btnr btn-sm" onClick={() => setDel(r)}>🗑</button>
                      )}
                    </td>
                  </tr>
                )
              }) : <EmptyRow cols={10} msg="No weaving plans yet" />}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <EditModal title={editId ? 'Edit Weaving Plan' : 'New Weaving Plan'}
          onSave={save} onClose={() => { setShowForm(false); setEditId(null) }}>
          <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:12, padding:'8px 12px',
            background:'var(--surf2)', borderRadius:6 }}>
            ℹ <strong>No weft here</strong> — weft lot is assigned per roll at Roll Cut stage
          </div>
          <div className="form-grid fg2">
            <Fw label="Fabric Beam" req>
              <Sel value={form.fabric_beam_lot} onChange={v => selectBeam(v)}
                options={fabBeams.map(b => ({ id:b.fabric_beam_lot,
                  label:`${b.fabric_beam_lot} — ${b.po_no||b.order_no||''} ${b.subfo_no?'('+b.subfo_no+')':''}` }))}
                ph="— Select fabric beam —" />
            </Fw>
            <Fw label="Assign Loom" req>
              <Sel value={form.loom_id} onChange={v => set('loom_id',v)}
                options={looms.map(l => ({ id:l.loom_id, label:`Loom ${l.loom_no}` }))}
                ph="— Select loom —" />
            </Fw>
            <Fw label="Planned Metres" req>
              <input type="number" value={form.planned_metres}
                onChange={e => set('planned_metres',e.target.value)} />
            </Fw>
            <Fw label="Start Date">
              <input type="date" value={form.start_date}
                onChange={e => set('start_date',e.target.value)} />
            </Fw>
          </div>
          {form.po_no && (
            <div style={{ fontSize:11, color:'var(--txt3)', marginTop:8 }}>
              PO: <strong>{form.po_no}</strong> &nbsp;·&nbsp; Sub FO: <strong>{form.subfo_no||'—'}</strong>
            </div>
          )}
        </EditModal>
      )}

      {del && (
        <ConfirmModal title="Delete Plan" msg={`Delete plan ${del.plan_no}?`}
          onConfirm={async () => {
            await api('DELETE', `/fabric/weaving_plans/${del.plan_id}`)
            setDel(null); load()
          }}
          onClose={() => setDel(null)} />
      )}
    </>
  )
}

// ─── Loom Daily Log ───────────────────────────────────────────────────────────
function LoomDailyLogTab({ dd, perm, cu, offline, showAlert }) {
  const [rows, setRows]         = useState([])
  const [plans, setPlans]       = useState([])
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId]     = useState(null)

  const EMPTY = {
    plan_id:'', log_date:today(), shift:'A',
    metres_produced:'', weft_cones_used:'', weft_kg_used:'',
    meter_start:'', meter_end:'',
    downtime_mins:0, downtime_reason:'', operator:''
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))

  useEffect(() => {
    api('GET', '/fabric/loom_log').then(d => d?.rows && setRows(d.rows))
    api('GET', '/fabric/weaving_plans').then(d => d?.rows && setPlans(d.rows.filter(p => p.status==='Running')))
  }, [])

  async function save() {
    if (!form.plan_id)         return showAlert('Select weaving plan', 'e')
    if (!form.metres_produced) return showAlert('Enter metres produced', 'e')
    const body = { ...form, created_by: cu?.user_id }
    const d = editId
      ? await api('PUT', `/fabric/loom_log/${editId}`, body)
      : await api('POST', '/fabric/loom_log', body)
     if (d?.error) return showAlert(d.error, 'e')
    if (d.plan_auto_closed) {
      showAlert('Log saved · ✓ Plan completed — Loom released automatically', 's')
    } else {
      showAlert('Log saved', 's')
    }
    setShowForm(false); setEditId(null)
    api('GET', '/fabric/loom_log').then(d => d?.rows && setRows(d.rows))
    if (d.plan_auto_closed) {
      api('GET', '/fabric/weaving_plans').then(d => d?.rows && setPlans(d.rows.filter(p => p.status==='Running')))
    }
  }

  return (
    <>
      <div style={{ display:'flex', justifyContent:'flex-end', marginBottom:12 }}>
        {perm?.can_create && (
          <button className="btn btnp" disabled={offline}
            onClick={() => { setForm(EMPTY); setEditId(null); setShowForm(true) }}>
            + Add Log
          </button>
        )}
      </div>
      <div className="card">
        <div className="card-hd"><div className="card-title">Loom Daily Log</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Plan</th><th>Loom</th><th>Shift</th>
                <th>Metres</th><th>Weft Cones</th><th>Weft KG</th>
                <th>Water (L)</th><th>Downtime</th><th>Operator</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r,i) => (
                <tr key={i}>
                  <td style={{ fontSize:11 }}>{r.log_date?.slice(0,10)}</td>
                  <td><LotChip code={r.plan_no} /></td>
                  <td style={{ fontWeight:700, color:'var(--green2)' }}>{r.loom_no||'—'}</td>
                  <td><span className="pill pb">{r.shift||'A'}</span></td>
                  <td style={{ fontFamily:'var(--mono)', fontWeight:600, color:'var(--green2)' }}>
                    {r.metres_produced ? fmt(r.metres_produced,1)+' m' : '—'}
                  </td>
                  <td className="mono">{r.weft_cones_used||'—'}</td>
                  <td className="mono">{r.weft_kg_used ? fmt(r.weft_kg_used,2)+' kg' : '—'}</td>
                  <td className="mono">{r.water_litres_used ? fmt(r.water_litres_used,0)+' L' : '—'}</td>
                  <td style={{ color:r.downtime_mins>30?'var(--red2)':'var(--txt)', fontFamily:'var(--mono)' }}>
                    {r.downtime_mins||0} min
                  </td>
                  <td style={{ fontSize:11 }}>{r.operator||'—'}</td>
                  <td>
                    {perm?.can_edit && (
                      <EditBtn onClick={() => {
                        setEditId(r.log_id)
                        setForm({
                          plan_id:r.plan_id, log_date:r.log_date?.slice(0,10)||today(),
                          shift:r.shift||'A', metres_produced:r.metres_produced||'',
                          weft_cones_used:r.weft_cones_used||'', weft_kg_used:r.weft_kg_used||'',
                          meter_start:r.meter_start||'', meter_end:r.meter_end||'',
                          downtime_mins:r.downtime_mins||0, downtime_reason:r.downtime_reason||'',
                          operator:r.operator||''
                        })
                        setShowForm(true)
                      }} />
                    )}
                  </td>
                </tr>
              )) : <EmptyRow cols={11} msg="No log entries yet" />}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <EditModal title={editId ? 'Edit Log' : 'Add Loom Log'}
          onSave={save} onClose={() => { setShowForm(false); setEditId(null) }}>
          <div className="form-grid fg2">
            <Fw label="Weaving Plan" req>
              <Sel value={form.plan_id} onChange={v => set('plan_id',v)}
                options={plans.map(p => ({ id:p.plan_id, label:`${p.plan_no} — Loom ${p.loom_no||'?'}` }))}
                ph="— Select Running Plan —" />
            </Fw>
            <Fw label="Date" req>
              <input type="date" value={form.log_date} onChange={e => set('log_date',e.target.value)} />
            </Fw>
            <Fw label="Shift">
              <select value={form.shift} onChange={e => set('shift',e.target.value)}>
                <option value="A">A Shift</option>
                <option value="B">B Shift</option>
                <option value="C">C Shift</option>
              </select>
            </Fw>
            <Fw label="Metres Produced" req>
              <input type="number" value={form.metres_produced} onChange={e => set('metres_produced',e.target.value)} />
            </Fw>
            <Fw label="Weft Cones Used">
              <input type="number" value={form.weft_cones_used} onChange={e => set('weft_cones_used',e.target.value)} />
            </Fw>
            <Fw label="Weft KG Used">
              <input type="number" value={form.weft_kg_used} onChange={e => set('weft_kg_used',e.target.value)} />
            </Fw>
            <Fw label="Water Meter Start">
              <input type="number" value={form.meter_start} onChange={e => set('meter_start',e.target.value)} />
            </Fw>
            <Fw label="Water Meter End">
              <input type="number" value={form.meter_end} onChange={e => set('meter_end',e.target.value)} />
            </Fw>
            <Fw label="Downtime (mins)">
              <input type="number" value={form.downtime_mins} onChange={e => set('downtime_mins',e.target.value)} />
            </Fw>
            <Fw label="Downtime Reason">
              <input value={form.downtime_reason} onChange={e => set('downtime_reason',e.target.value)}
                placeholder="e.g. Warp break" />
            </Fw>
            <Fw label="Operator">
              <input value={form.operator} onChange={e => set('operator',e.target.value)} />
            </Fw>
          </div>
        </EditModal>
      )}
    </>
  )
}

// ─── Roll Cut ─────────────────────────────────────────────────────────────────
// Weft lot assigned HERE per roll — auto creates fabric lot (FL-XXXX)
// Roll number is per-loom format: L01-0001, L02-0001 etc (from backend)
function RollCutTab({ dd, perm, cu, offline, showAlert }) {
  const [rows, setRows]         = useState([])
  const [plans, setPlans]       = useState([])
  const [looms, setLooms]       = useState([])
  const [weftLots, setWeftLots] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId]     = useState(null)
  const [selPlan, setSelPlan]   = useState(null)
  const [scanCode, setScanCode] = useState('')

  const EMPTY = {
    loom_id:'', plan_id:'', cut_date:today(), roll_metres:'',
    wet_weight_kg:'', weft_lot_no:'', remarks:''
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))

  useEffect(() => { loadAll() }, [])

  function loadAll() {
    api('GET', '/fabric/roll_cut').then(d => d?.rows && setRows(d.rows))
    api('GET', '/fabric/weaving_plans').then(d => d?.rows && setPlans(d.rows.filter(p => p.status==='Running')))
    api('GET', '/master/looms').then(d => d?.rows && setLooms(d.rows.filter(l => l.status==='Active')))
  }

  async function onLoomChange(loomId) {
    set('loom_id', loomId)
    if (!loomId) {
      set('plan_id', '')
      setSelPlan(null)
      setWeftLots([])
      return
    }
    // Find running plan for this loom
    const plan = plans.find(p => String(p.loom_id) === String(loomId))
    if (!plan) {
      setSelPlan(null)
      set('plan_id', '')
      setWeftLots([])
      showAlert('No running plan on this loom', 'w')
      return
    }
    // Auto-resolve plan and load weft lots
    await onPlanChange(plan.plan_id, plan)
  }

  async function onPlanChange(planId, planObj) {
  set('plan_id', planId)
  const plan = planObj || plans.find(p => String(p.plan_id) === String(planId))
  setSelPlan(plan || null)
  setWeftLots([])

  if (!planId) return

  // Step 1: try spec_id directly from plan object
  let specId = plan?.spec_id || plan?.resolved_spec_id

  // Step 2: if missing, fetch fabric beam by fabric_beam_lot to get spec_id
  if (!specId && plan?.fabric_beam_lot) {
    const fbData = await api('GET', '/warp/fabric_beams')
    if (fbData?.rows) {
      const fb = fbData.rows.find(b => b.fabric_beam_lot === plan.fabric_beam_lot)
      specId = fb?.spec_id
    }
  }

  // Step 3: if still missing, fetch production order spec_id via po_id
  if (!specId && plan?.po_id) {
    const poData = await api('GET', `/planning/orders/${plan.po_id}`)
    specId = poData?.spec_id
  }

  console.log('onPlanChange — planId:', planId, 'resolved specId:', specId)

  if (!specId) {
    console.warn('Could not resolve spec_id for plan', planId)
    return
  }

  // Fetch weft yarn id from fabric spec
  // Fetch weft yarn id directly from this spec
  const specResp = await api('GET', `/master/fabric_specs`)
  if (!specResp?.rows) return
  const spec = specResp.rows.find(s => String(s.spec_id) === String(specId))
  if (!spec?.weft_yarn_id) return

  const yd = await api('GET', `/yarn/lots?yarn_id=${spec.weft_yarn_id}`)
  if (yd?.rows) {
    setWeftLots(yd.rows.filter(l => (parseFloat(l.balance_kg) || 0) > 0))
  }
}

  async function handleScan() {
    if (!scanCode.trim()) return
    const code = scanCode.trim()

    // Try direct fabric beam lot match first (FB-2026-XXXX format)
    let fb = fabBeams.find(b =>
      b.fabric_beam_lot === code ||
      b.beam_code === code
    )

    if (!fb) {
      // Try scan API — works for both beam_code and qr_code
      const d = await api('GET', `/scan/beam?code=${encodeURIComponent(code)}`)
      if (!d?.found) {
        showAlert(`Beam not found: ${code}`, 'e')
        setScanCode('')
        return
      }
      if (d.fabric_beam) {
        fb = d.fabric_beam
      } else if (d.warp_lot) {
        showAlert(`This is a Warp beam (${code}) — scan a Fabric beam for weaving plan`, 'w')
        setScanCode('')
        return
      }
    }

    if (!fb) {
      showAlert(`No fabric beam found for: ${code}`, 'e')
      setScanCode('')
      return
    }

    // Check if beam is Ready for Loom
    if (fb.status && fb.status !== 'Ready for Loom') {
      showAlert(`Beam ${fb.fabric_beam_lot || code} is "${fb.status}" — not available for new plan`, 'w')
      setScanCode('')
      return
    }

    // Auto-fill the form
    setForm({
      ...EMPTY,
      fabric_beam_lot: fb.fabric_beam_lot || fb.fabric_beam_lot || '',
      fabric_beam_id:  fb.fabric_beam_id  || '',
      po_id:           fb.po_id           || '',
      po_no:           fb.po_no           || fb.order_no || '',
      subfo_id:        fb.subfo_id        || '',
      subfo_no:        fb.subfo_label     || fb.subfo_no || '',
      spec_id:         fb.spec_id         || '',
      planned_metres:  String(fb.actual_length_m || fb.net_weight_kg && '' || ''),
    })
    setEditId(null)
    setShowForm(true)
    showAlert(`✓ Beam ${fb.fabric_beam_lot || code} loaded — select loom & save`, 's')
    setScanCode('')
  }

  // Live calcs
  const wet    = parseFloat(form.wet_weight_kg) || 0
  const metres = parseFloat(form.roll_metres)   || 0
  const dry    = wet ? calcDryWeight(wet) : null
  const gsm    = dry && metres && selPlan?.fabric_width_inch
    ? calcGSM({ dryWeightKg:dry, rollMetres:metres, widthInch:+selPlan.fabric_width_inch })
    : null

  async function save() {
    if (!form.plan_id)       return showAlert('Select weaving plan', 'e')
    if (!form.roll_metres)   return showAlert('Enter roll metres', 'e')
    if (!form.wet_weight_kg) return showAlert('Enter wet weight', 'e')
    if (!form.weft_lot_no && !editId) return showAlert('Select weft lot — required for fabric lot', 'e')

    // Pass loom info so backend can generate per-loom roll number (L01-XXXX)
    const body = { ...form, created_by: cu?.user_id, loom_id: selPlan?.loom_id, loom_no: selPlan?.loom_no }
    const d = editId
      ? await api('PUT', `/fabric/roll_cut/${editId}`, body)
      : await api('POST', '/fabric/roll_cut', body)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(
      editId
        ? 'Updated'
        : `Roll ${d.roll_no} saved${d.fabric_lot_id ? ' · Fabric lot updated' : ''}${d.plan_auto_closed ? ' · ✓ Loom released — plan completed' : ''}`,
      's'
    )
    setShowForm(false); setEditId(null); setSelPlan(null); setForm(EMPTY); loadAll()
    // Refresh weaving plans list so closed plan disappears from Running
    api('GET', '/fabric/weaving_plans').then(d => d?.rows && setPlans(d.rows.filter(p => p.status==='Running')))
  }

  const totalM = rows.reduce((s,r) => s+(+r.roll_metres||0), 0)

  return (
    <>
      {/* Scan + header */}
      <div className="card" style={{ marginBottom:10 }}>
        <div className="card-body" style={{ padding:'10px 14px' }}>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Scan Fabric Beam on Loom:</span>
            <input value={scanCode} onChange={e => setScanCode(e.target.value)}
              onKeyDown={e => e.key==='Enter' && handleScan()}
              placeholder="Scan FB-XXXX or beam code..." style={{ width:260 }} />
            <button className="btn btng btn-sm" onClick={handleScan}>Lookup</button>
            <div style={{ flex:1 }} />
            <div style={{ fontSize:11, color:'var(--txt3)' }}>
              Total: <strong style={{ color:'var(--green2)', fontFamily:'var(--mono)' }}>{fmt(totalM,0)} m</strong> in {rows.length} rolls
            </div>
            {perm?.can_create && (
              <button className="btn btnp btn-sm" disabled={offline}
                onClick={() => { setForm(EMPTY); setEditId(null); setSelPlan(null); setShowForm(true) }}>
                + New Roll Cut
              </button>
            )}
          </div>
          <div style={{ fontSize:10, color:'var(--txt3)', marginTop:4 }}>
            ℹ <strong>Weft lot assigned here</strong> per roll — auto creates/updates Fabric Lot (Warp+Weft combination)
            · Roll numbers auto-generated per loom (L01-0001 format)
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-hd"><div className="card-title">Roll Cuts</div></div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>Roll No</th><th>Plan</th><th>Loom</th><th>PO</th>
                <th>Date</th><th>Metres</th><th>Wet KG</th>
                <th>Weft Lot</th><th>Fabric Lot</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r,i) => (
                <tr key={i}>
                  {/* Roll number — per-loom format L01-XXXX from backend */}
                  <td style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--teal2)', whiteSpace:'nowrap' }}>
                    {r.roll_no||'—'}
                  </td>
                  <td style={{ fontSize:11, color:'var(--txt3)' }}>{r.plan_no||'—'}</td>
                  <td style={{ fontWeight:700, color:'var(--green2)' }}>{r.loom_no||'—'}</td>
                  <td style={{ fontSize:11, color:'var(--txt3)' }}>{r.po_no||'—'}</td>
                  <td style={{ fontSize:11 }}>{r.cut_date?.slice(0,10)||'—'}</td>
                  <td className="mono" style={{ color:'var(--green2)', fontWeight:600 }}>
                    {r.roll_metres ? fmt(r.roll_metres,1)+' m' : '—'}
                  </td>
                  <td className="mono">{r.wet_weight_kg ? fmt(r.wet_weight_kg,2)+' kg' : '—'}</td>
                  <td style={{ fontFamily:'var(--mono)', fontSize:11, color:'var(--purple2)' }}>{r.weft_lot_no||'—'}</td>
                  <td style={{ fontFamily:'var(--mono)', fontSize:11, color:'var(--teal2)' }}>{r.fabric_lot_no||'—'}</td>
                  <td><StatusPill s={r.qc_status||'Pending QC'} /></td>
                  <td>
                    {perm?.can_edit && (
                      <EditBtn onClick={() => {
                        setEditId(r.cut_id)
                        setForm({
                          loom_id:r.loom_id||'', plan_id:r.plan_id, cut_date:r.cut_date?.slice(0,10)||today(),
                          roll_metres:r.roll_metres||'', wet_weight_kg:r.wet_weight_kg||'',
                          weft_lot_no:r.weft_lot_no||'', remarks:r.remarks||''
                        })
                        const p = plans.find(pl => String(pl.plan_id) === String(r.plan_id))
                        if (p) { setSelPlan(p); onPlanChange(r.plan_id, p) }
                        setShowForm(true)
                      }} />
                    )}
                  </td>
                </tr>
              )) : <EmptyRow cols={11} msg="No rolls cut yet" />}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <EditModal title={editId ? 'Edit Roll Cut' : 'New Roll Cut'}
          onSave={save} onClose={() => { setShowForm(false); setEditId(null); setSelPlan(null) }}>
          <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:10, padding:'6px 10px',
            background:'var(--surf2)', borderRadius:6 }}>
            ℹ Weft lot assigned here → system auto-creates <strong>Fabric Lot (FL-XXXX)</strong> for Warp+Weft combination
            · Roll number generated automatically per loom
          </div>
          <div className="form-grid fg2">
            <Fw label="Loom" req>
              <Sel value={form.loom_id} onChange={onLoomChange}
                options={looms
                  .filter(l => plans.some(p => String(p.loom_id) === String(l.loom_id)))
                  .map(l => {
                    const p = plans.find(pl => String(pl.loom_id) === String(l.loom_id))
                    return { id:l.loom_id, label:`Loom ${l.loom_no} — ${p?.plan_no || ''} ${p?.po_no ? '('+p.po_no+')' : ''}` }
                  })}
                ph="— Select Loom —" />
            </Fw>
            <Fw label="Cut Date" req>
              <input type="date" value={form.cut_date} onChange={e => set('cut_date',e.target.value)} />
            </Fw>
            <Fw label="Roll Metres" req>
              <input type="number" value={form.roll_metres} onChange={e => set('roll_metres',e.target.value)} />
            </Fw>
            <Fw label="Wet Weight (kg)" req>
              <input type="number" value={form.wet_weight_kg} onChange={e => set('wet_weight_kg',e.target.value)} />
            </Fw>
            <Fw label="Weft Lot" req={!editId} note="Weft lot used for this roll">
              <Sel value={form.weft_lot_no} onChange={v => set('weft_lot_no',v)}
                options={weftLots.map(l => ({ id:l.lot_no, label:`${l.lot_no} — ${fmt(l.balance_kg-(l.reserved_kg||0),1)} kg free` }))}
                ph="— Select weft lot —" />
            </Fw>
            <Fw label="Remarks">
              <input value={form.remarks} onChange={e => set('remarks',e.target.value)} />
            </Fw>
          </div>

          {/* Live calcs */}
          {(dry || gsm) && (
            <div style={{ display:'flex', gap:16, fontSize:12, margin:'8px 0',
              padding:'8px 12px', background:'var(--surf2)', borderRadius:6 }}>
              {dry && <span>Dry KG: <strong style={{ color:'var(--sky2)', fontFamily:'var(--mono)' }}>{dry}</strong></span>}
              {gsm && <span>GSM: <strong style={{ color:'var(--green2)', fontFamily:'var(--mono)' }}>{gsm}</strong></span>}
              {selPlan?.loom_no && (
                <span style={{ color:'var(--txt3)' }}>
                  Roll will be: <strong style={{ fontFamily:'var(--mono)', color:'var(--teal2)' }}>
                    {selPlan.loom_no.replace('-','').toUpperCase()}-XXXX
                  </strong>
                </span>
              )}
            </div>
          )}

          {form.weft_lot_no && (
            <div style={{ fontSize:11, color:'var(--teal2)', marginBottom:8 }}>
              → Fabric Lot will be created/updated for this Warp+Weft combination
            </div>
          )}
        </EditModal>
      )}
    </>
  )
}

// ─── Fabric Lots ──────────────────────────────────────────────────────────────
function FabricLotsTab({ showAlert }) {
  const [rows, setRows]       = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    api('GET', '/fabric/lots')
      .then(d => setRows(d?.rows ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false))
  }, [])

  const totalMetres = rows.reduce((s,r) => s+(+r.total_metres||0), 0)

  function reload() {
    setLoading(true)
    api('GET', '/fabric/lots').then(d => setRows(d?.rows??[])).finally(() => setLoading(false))
  }

  return (
    <>
      <div style={{ display:'flex', gap:16, marginBottom:12, fontSize:12 }}>
        <span style={{ color:'var(--txt3)' }}>Total fabric lots: <strong>{rows.length}</strong></span>
        <span style={{ color:'var(--txt3)' }}>Total metres: <strong style={{ color:'var(--green2)', fontFamily:'var(--mono)' }}>{fmt(totalMetres,0)} m</strong></span>
      </div>
      <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:10, padding:'8px 12px',
        background:'var(--surf2)', borderRadius:6 }}>
        Each <strong>Fabric Lot</strong> = unique <strong>Warp Lot + Weft Lot</strong> combination per order — used for dyeing and dispatch
      </div>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Fabric Lots (Customer Facing)</div>
          <button className="btn btng btn-sm" onClick={reload}>↺</button>
        </div>
        <div className="card-body table-wrap">
          {loading
            ? <div style={{ padding:24, color:'var(--txt3)', fontSize:13 }}>Loading…</div>
            : (
              <table>
                <thead>
                  <tr>
                    <th>Fabric Lot</th><th>PO</th><th>Customer</th>
                    <th>Warp Lot</th><th>Weft Lot</th>
                    <th>Rolls</th><th>Total Metres</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? rows.map((r,i) => (
                    <tr key={i}>
                      <td style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--teal2)', fontSize:12 }}>
                        {r.fabric_lot_no}
                      </td>
                      <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.po_no||r.order_no}</td>
                      <td style={{ fontSize:11 }}>{r.customer_name||'—'}</td>
                      <td><LotChip code={r.warp_lot_no} /></td>
                      <td><LotChip code={r.weft_lot_no} /></td>
                      <td className="mono">{r.total_rolls||0}</td>
                      <td className="mono" style={{ fontWeight:700, color:'var(--green2)' }}>
                        {fmt(r.total_metres,1)} m
                      </td>
                      <td><StatusPill s={r.status} /></td>
                    </tr>
                  )) : <EmptyRow cols={8} msg="No fabric lots yet — cut rolls with weft lot assigned" />}
                </tbody>
              </table>
            )}
        </div>
      </div>
    </>
  )
}
