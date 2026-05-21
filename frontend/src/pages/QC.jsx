import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'
import { Fw, Sel, Tabs, LotChip, StatusPill, EmptyRow, EditModal, EditBtn } from '../components/UI.jsx'

export default function QC({ perm, cu, offline, showAlert, initTab = 'qc' }) {
  const [tab, setTab] = useState(initTab)
  useEffect(() => { if (initTab) setTab(initTab) }, [initTab])

  return (
    <div key={initTab}>
      <div className="pghd">
        <div>
          <div className="pgtitle">Quality Control</div>
          <div className="pgsub">Roll inspection · Fabric store · Dispatch</div>
        </div>
      </div>
      <Tabs items={[['qc','QC Inspection'],['fabric_store','Fabric Store'],['packages','Packages'],['dispatch','Dispatch']]} active={tab} onChange={setTab}/>
      {tab==='qc'       && <QCInspection perm={perm} cu={cu} offline={offline} showAlert={showAlert}/>}
      {tab==='fabric_store' && <FabricStore  perm={perm} cu={cu} offline={offline} showAlert={showAlert}/>}
      {tab==='packages' && <PackagesTab  perm={perm} cu={cu} offline={offline} showAlert={showAlert}/>}
      {tab==='dispatch' && <DispatchTab  perm={perm} cu={cu} offline={offline} showAlert={showAlert}/>}
    </div>
  )
}

function QCInspection({ perm, cu, offline, showAlert }) {
  const [rows, setRows]   = useState([])
  const [rolls, setRolls] = useState([])
  const [specs, setSpecs] = useState([])
  const [filtSpec, setFiltSpec] = useState('')
  const [filtResult, setFiltResult] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm]   = useState({ roll_id:'', qc_date:today(), result:'Accept', defect_type:'', defect_metres:0, remarks:'', inspector:'' })
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)

  useEffect(() => {
    api('GET','/qc/inspections').then(d=>d?.rows&&setRows(d.rows))
    api('GET','/fabric/roll_cut').then(d=>d?.rows&&setRolls(d.rows.filter(r=>r.qc_status==='Pending QC'||!r.qc_status)))
    api('GET','/master/fabric_specs').then(d=>d?.rows&&setSpecs(d.rows))
  }, [])

  // Filter rows by spec / result / search
  const filtered = rows.filter(r => {
    if (filtSpec && String(r.spec_id) !== String(filtSpec)) return false
    if (filtResult && r.result !== filtResult) return false
    if (search) {
      const q = search.toLowerCase()
      const hay = `${r.roll_no||''} ${r.po_no||''} ${r.inspector||''} ${r.defect_type||''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  // Stats from filtered
  const stat = {
    total:  filtered.length,
    accept: filtered.filter(r=>r.result==='Accept').length,
    second: filtered.filter(r=>r.result==='Second quality').length,
    reject: filtered.filter(r=>r.result==='Reject').length,
  }

  function set(k,v){ setForm(f=>({...f,[k]:v})) }

  async function save() {
    if (!form.roll_id) return showAlert('Select roll','e')
    const body = { ...form, created_by: cu?.user_id }
    const d = editId
      ? await api('PUT',`/qc/inspections/${editId}`,body)
      : await api('POST','/qc/inspections',body)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('QC saved','s')
    setShowForm(false)
    api('GET','/qc/inspections').then(d=>d?.rows&&setRows(d.rows))
  }

  return (
    <>
      {/* ── Stats row ── */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginBottom:12 }}>
        {[
          ['Total Inspections', stat.total,  'var(--sky2)'],
          ['✅ Accepted',       stat.accept, 'var(--green2)'],
          ['⚠ Second Qty',      stat.second, 'var(--amber2)'],
          ['❌ Rejected',       stat.reject, 'var(--red2)'],
        ].map(([l,v,c]) => (
          <div key={l} style={{ background:'var(--surf)', border:'1px solid var(--brd)', borderRadius:10, padding:'10px 14px' }}>
            <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:4 }}>{l}</div>
            <div style={{ fontSize:20, fontWeight:700, color:c, fontFamily:'var(--mono)' }}>{v}</div>
          </div>
        ))}
      </div>

      {/* ── Filter bar ── */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-body" style={{ padding:'10px 14px', display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Filter:</span>

          <div style={{ minWidth:240 }}>
            <Sel value={filtSpec} onChange={setFiltSpec}
              options={specs.map(s => ({
                id: s.spec_id,
                label: `${s.spec_name||s.spec_code||'Spec'} ${s.gsm?'· '+s.gsm+' GSM':''} ${s.fabric_width_inch?'· '+s.fabric_width_inch+'"':''}`
              }))}
              ph="— All Fabric Specs —" />
          </div>

          <select value={filtResult} onChange={e => setFiltResult(e.target.value)}
            style={{ fontSize:12, padding:'5px 10px', borderRadius:6, border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt)' }}>
            <option value="">All Results</option>
            <option value="Accept">Accept</option>
            <option value="Second quality">Second quality</option>
            <option value="Reject">Reject</option>
          </select>

          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search roll, PO, inspector, defect..."
            style={{ flex:1, minWidth:200, fontSize:12, padding:'5px 10px' }} />

          {(filtSpec || filtResult || search) && (
            <button className="btn btng btn-sm"
              onClick={() => { setFiltSpec(''); setFiltResult(''); setSearch('') }}>
              ✕ Clear
            </button>
          )}

          <div style={{ flex:1 }} />

          {perm?.can_create && (
            <button className="btn btnp" disabled={offline}
              onClick={() => { setForm({roll_id:'',qc_date:today(),result:'Accept',defect_type:'',defect_metres:0,remarks:'',inspector:''}); setEditId(null); setShowForm(true) }}>
              + New Inspection
            </button>
          )}
        </div>
      </div>

      {/* ── Active filter summary ── */}
      {(filtSpec || filtResult) && (
        <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:8, display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
          Showing <strong style={{ color:'var(--sky2)' }}>{filtered.length}</strong> of {rows.length} inspections
          {filtSpec && (() => {
            const s = specs.find(x => String(x.spec_id) === String(filtSpec))
            return s && <span style={{ background:'var(--indigo-bg,var(--surf2))', padding:'2px 8px', borderRadius:10, color:'var(--indigo2)', fontWeight:600 }}>
              Spec: {s.spec_name||s.spec_code} {s.gsm?`· ${s.gsm} GSM`:''} {s.fabric_width_inch?`· ${s.fabric_width_inch}"`:''}
            </span>
          })()}
          {filtResult && <span style={{ background:'var(--surf2)', padding:'2px 8px', borderRadius:10 }}>Result: {filtResult}</span>}
        </div>
      )}

      <div className="card">
        <div className="card-hd">
          <div className="card-title">QC Inspections</div>
          <div style={{ fontSize:11, color:'var(--txt2)' }}>{filtered.length} record{filtered.length!==1?'s':''}</div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Roll No</th><th>Fabric Spec</th><th>PO</th>
                <th>Result</th><th>Defect Type</th><th>Defect (m)</th>
                <th>Inspector</th><th>Remarks</th><th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? filtered.map((r,i) => (
                <tr key={i}>
                  <td style={{ fontSize:11 }}>{r.qc_date?.slice(0,10)}</td>
                  <td><LotChip v={r.roll_no} code={r.roll_no}/></td>
                  <td style={{ fontSize:11 }}>
                    {r.spec_name || r.spec_code ? (
                      <div>
                        <div style={{ fontWeight:700, color:'var(--indigo2)' }}>{r.spec_name||r.spec_code}</div>
                        <div style={{ fontSize:10, color:'var(--txt3)', fontFamily:'var(--mono)' }}>
                          {r.gsm ? `${r.gsm} GSM` : ''}
                          {r.fabric_width_inch ? ` · ${r.fabric_width_inch}"` : ''}
                          {r.construction ? ` · ${r.construction}` : ''}
                        </div>
                      </div>
                    ) : <span style={{ color:'var(--txt3)' }}>—</span>}
                  </td>
                  <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.po_no||'—'}</td>
                  <td><StatusPill s={r.result}/></td>
                  <td style={{ fontSize:11, color: r.defect_type ? 'var(--amber2)' : 'var(--txt3)' }}>{r.defect_type||'—'}</td>
                  <td style={{ fontFamily:'var(--mono)', color: r.defect_metres>0?'var(--red2)':'var(--txt3)' }}>{r.defect_metres||0}</td>
                  <td style={{ fontSize:11 }}>{r.inspector||'—'}</td>
                  <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.remarks||'—'}</td>
                  <td>{perm?.can_edit && <EditBtn onClick={() => {
                    setEditId(r.qc_id)
                    setForm({
                      roll_id:r.roll_id,
                      qc_date:r.qc_date?.slice(0,10)||today(),
                      result:r.result||'Accept',
                      defect_type:r.defect_type||'',
                      defect_metres:r.defect_metres||0,
                      remarks:r.remarks||'',
                      inspector:r.inspector||''
                    })
                    setShowForm(true)
                  }}/>}</td>
                </tr>
              )) : <EmptyRow cols={10} msg={rows.length ? 'No records match filter — try clearing filters' : 'No QC records yet'}/>}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <EditModal title={editId?'Edit QC':'New QC Inspection'} onClose={()=>setShowForm(false)}>
          {/* Selected roll's fabric spec preview */}
          {form.roll_id && (() => {
            const r = rolls.find(x => String(x.cut_id) === String(form.roll_id))
            if (!r) return null
            const sp = specs.find(s => String(s.spec_id) === String(r.spec_id))
            if (!sp) return null
            return (
              <div style={{
                background:'var(--surf2)', border:'1px solid var(--brd)',
                borderRadius:8, padding:'10px 14px', marginBottom:12
              }}>
                <div style={{ fontSize:10, color:'var(--txt3)', textTransform:'uppercase',
                  letterSpacing:.8, marginBottom:6, fontWeight:700 }}>
                  📋 Fabric Spec — {sp.spec_name || sp.spec_code}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                  {[
                    ['Construction',  sp.construction],
                    ['Width',         sp.fabric_width_inch ? sp.fabric_width_inch+' "' : null],
                    ['GSM',           sp.gsm],
                    ['Weave',         sp.weave_type],
                    ['EPI',           sp.epi],
                    ['PPI',           sp.ppi],
                    ['Reed',          sp.reed_count],
                    ['Total Ends',    sp.total_ends],
                  ].filter(([,v]) => v).map(([l,v]) => (
                    <div key={l}>
                      <div style={{ fontSize:10, color:'var(--txt3)' }}>{l}</div>
                      <div style={{ fontSize:12, fontWeight:700, color:'var(--indigo2)', fontFamily:'var(--mono)' }}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}

          <div className="form-grid fg2">
            <Fw label="Roll" req>
              <Sel value={form.roll_id} onChange={v=>set('roll_id',v)}
                options={rolls.map(r=>({
                  id:r.cut_id,
                  label:`${r.roll_no} — ${r.plan_no||''} ${r.spec_name?'· '+r.spec_name:''}`
                }))}
                ph="-- Select Roll --"/>
            </Fw>
            <Fw label="QC Date" req><input type="date" value={form.qc_date} onChange={e=>set('qc_date',e.target.value)}/></Fw>
            <Fw label="Result" req>
              <select value={form.result} onChange={e=>set('result',e.target.value)}>
                <option>Accept</option>
                <option>Second quality</option>
                <option>Reject</option>
              </select>
            </Fw>
            <Fw label="Inspector"><input value={form.inspector} onChange={e=>set('inspector',e.target.value)}/></Fw>
            <Fw label="Defect Type"><input value={form.defect_type} onChange={e=>set('defect_type',e.target.value)} placeholder="e.g. Broken end"/></Fw>
            <Fw label="Defect Metres"><input type="number" value={form.defect_metres} onChange={e=>set('defect_metres',e.target.value)}/></Fw>
            <Fw label="Remarks"><input value={form.remarks} onChange={e=>set('remarks',e.target.value)}/></Fw>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}>
            <button className="btn btng" onClick={()=>setShowForm(false)}>Cancel</button>
            <button className="btn btnp" onClick={save}>{editId?'Update':'Save QC'}</button>
          </div>
        </EditModal>
      )}
    </>
  )
}

function FabricStore({ perm, cu, offline, showAlert }) {
  const [rows, setRows] = useState([])
  const [specs, setSpecs] = useState([])
  const [filtSpec, setFiltSpec] = useState('')
  const [filtPo, setFiltPo] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    api('GET','/qc/fabric_store').then(d=>d?.rows&&setRows(d.rows))
    api('GET','/master/fabric_specs').then(d=>d?.rows&&setSpecs(d.rows))
  }, [])

  // Filter rows
  const filteredRows = rows.filter(r => {
    if (filtSpec && String(r.spec_id) !== String(filtSpec)) return false
    if (filtPo && r.po_no !== filtPo) return false
    if (search) {
      const q = search.toLowerCase()
      const hay = `${r.roll_no||''} ${r.po_no||''} ${r.dyeing_lot_no||''} ${r.weft_lot_no||''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const uniquePos = [...new Set(rows.map(r=>r.po_no).filter(Boolean))]

  const accepted   = filteredRows.filter(r => r.qc_result==='Accept' || r.status==='In-store')
  const rejected   = filteredRows.filter(r => r.qc_result==='Reject' || r.qc_result==='Second quality')
  const totalM     = accepted.reduce((s,r) => s+(+r.roll_metres||0), 0)
  const totalKg    = accepted.reduce((s,r) => s+(+r.roll_weight_kg||+r.wet_weight_kg||0), 0)
  const rejM       = rejected.reduce((s,r) => s+(+r.roll_metres||0), 0)
  const rejRolls   = rejected.length
  const secondQty  = filteredRows.filter(r=>r.qc_result==='Second quality')
  const secondM    = secondQty.reduce((s,r)=>s+(+r.roll_metres||0),0)

  // Group by dyeing lot
  const dyeingGroups = filteredRows.reduce((acc, r) => {
    const key = r.dyeing_lot_no || r.weft_lot_no || r.lot_no || 'No Lot'
    if (!acc[key]) acc[key] = { lot: key, rolls:[], totalM:0, acceptM:0, rejectM:0, secondM:0 }
    acc[key].rolls.push(r)
    acc[key].totalM  += +r.roll_metres||0
    if (r.qc_result==='Accept'||r.status==='In-store') acc[key].acceptM += +r.roll_metres||0
    else if (r.qc_result==='Second quality')            acc[key].secondM += +r.roll_metres||0
    else if (r.qc_result==='Reject')                    acc[key].rejectM += +r.roll_metres||0
    return acc
  }, {})

 return (
    <>
      {/* ── Filter bar ── */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-body" style={{ padding:'10px 14px', display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Filter:</span>

          <div style={{ minWidth:240 }}>
            <Sel value={filtSpec} onChange={setFiltSpec}
              options={specs.map(s => ({
                id: s.spec_id,
                label: `${s.spec_name||s.spec_code||'Spec'} ${s.gsm?'· '+s.gsm+' GSM':''} ${s.fabric_width_inch?'· '+s.fabric_width_inch+'"':''}`
              }))}
              ph="— All Fabric Specs —" />
          </div>

          <div style={{ minWidth:180 }}>
            <Sel value={filtPo} onChange={setFiltPo}
              options={uniquePos.map(po => ({ id:po, label:po }))}
              ph="— All POs —" />
          </div>

          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search roll, lot, PO..."
            style={{ flex:1, minWidth:200, fontSize:12, padding:'5px 10px' }} />

          {(filtSpec || filtPo || search) && (
            <button className="btn btng btn-sm"
              onClick={() => { setFiltSpec(''); setFiltPo(''); setSearch('') }}>
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      {/* Active filter summary */}
      {(filtSpec || filtPo) && (
        <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:10, display:'flex', gap:6, flexWrap:'wrap' }}>
          Showing <strong style={{ color:'var(--sky2)' }}>{filteredRows.length}</strong> of {rows.length} rolls
          {filtSpec && (() => {
            const s = specs.find(x => String(x.spec_id) === String(filtSpec))
            return s && <span style={{ background:'var(--surf2)', padding:'2px 8px', borderRadius:10, color:'var(--indigo2)', fontWeight:600 }}>
              Spec: {s.spec_name||s.spec_code}
            </span>
          })()}
          {filtPo && <span style={{ background:'var(--surf2)', padding:'2px 8px', borderRadius:10 }}>PO: {filtPo}</span>}
        </div>
      )}

      {/* Stats */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginBottom:14 }}>
        {[
          ['✅ Accepted', `${accepted.length} rolls`, fmt(totalM,1)+' m', 'var(--green2)'],
          ['⚠ Second Qty', `${secondQty.length} rolls`, fmt(secondM,1)+' m', 'var(--amber2)'],
          ['❌ Rejected', `${rejRolls} rolls`, fmt(rejM,1)+' m', 'var(--red2)'],
          ['📦 Total Weight', `${accepted.length} rolls`, fmt(totalKg,1)+' kg', 'var(--sky2)'],
        ].map(([label, sub, val, color]) => (
          <div key={label} style={{ background:'var(--surf)', border:`1px solid var(--brd)`, borderRadius:10, padding:'12px 14px' }}>
            <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:4 }}>{label}</div>
            <div style={{ fontSize:18, fontWeight:700, color, fontFamily:'var(--mono)' }}>{val}</div>
            <div style={{ fontSize:11, color:'var(--txt3)', marginTop:2 }}>{sub}</div>
          </div>
        ))}
      </div>
      {rejM > 0 && (
        <div style={{ background:'var(--red-bg)', border:'1px solid var(--red-brd)', borderRadius:8, padding:'8px 14px', marginBottom:12, fontSize:12, color:'var(--red2)', fontWeight:600 }}>
          ⚠ Shortage: <span style={{ fontFamily:'var(--mono)', fontSize:14 }}>{fmt(rejM,1)} m</span> rejected — needs replacement or rework
        </div>
      )}
      {/* Grouped by Dyeing/Weft Lot — Package View */}
      {Object.values(dyeingGroups).map((grp, gi) => {
        const hasReject = grp.rejectM > 0
        const hasSecond = grp.secondM > 0
        const pct = grp.totalM > 0 ? Math.round(grp.acceptM / grp.totalM * 100) : 0
        return (
          <div key={gi} className="card" style={{ marginBottom:10, border:`1px solid ${hasReject ? 'var(--red-brd)' : 'var(--brd)'}` }}>
            {/* Lot Header */}
            <div style={{ padding:'10px 14px', background: hasReject ? 'var(--red-bg)' : 'var(--surf2)', borderBottom:'1px solid var(--brd)', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:8 }}>
              <div>
                <span style={{ fontFamily:'var(--mono)', fontWeight:700, fontSize:14, color: hasReject ? 'var(--red2)' : 'var(--teal2)' }}>
                  📦 {grp.lot}
                </span>
                <span style={{ fontSize:11, color:'var(--txt3)', marginLeft:10 }}>{grp.rolls.length} rolls</span>
              </div>
              <div style={{ display:'flex', gap:12, fontSize:12, flexWrap:'wrap' }}>
                <span style={{ color:'var(--green2)', fontFamily:'var(--mono)', fontWeight:700 }}>✅ {fmt(grp.acceptM,1)} m</span>
                {hasSecond && <span style={{ color:'var(--amber2)', fontFamily:'var(--mono)', fontWeight:700 }}>⚠ 2nd: {fmt(grp.secondM,1)} m</span>}
                {hasReject && <span style={{ color:'var(--red2)', fontFamily:'var(--mono)', fontWeight:700 }}>❌ Shortage: {fmt(grp.rejectM,1)} m</span>}
              </div>
            </div>
            {/* Progress bar */}
            <div style={{ height:4, background:'var(--surf2)' }}>
              <div style={{ height:'100%', width:`${pct}%`, background: pct===100 ? 'var(--green2)' : hasReject ? 'var(--amber2)' : 'var(--green2)', transition:'width .3s' }} />
            </div>
            {/* Rolls table */}
            <div className="card-body table-wrap" style={{ padding:0 }}>
              <table>
                <thead>
                  <tr>
                    <th>Roll No</th><th>Fabric Spec</th><th>PO No</th><th>QC Result</th>
                    <th>Metres</th><th>Weight</th><th>Defect</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {grp.rolls.map((r,i) => {
                    const isReject = r.qc_result==='Reject'
                    const isSecond = r.qc_result==='Second quality'
                    return (
                      <tr key={i} style={{ background: isReject ? 'var(--red-bg)' : isSecond ? 'var(--amber-bg)' : '' }}>
                        <td style={{ fontFamily:'var(--mono)', fontWeight:700, color: isReject ? 'var(--red2)' : isSecond ? 'var(--amber2)' : 'var(--teal2)' }}>
                          {r.roll_no||'—'}
                        </td>
                        <td style={{ fontSize:11 }}>
                          {r.spec_name || r.spec_code ? (
                            <div>
                              <div style={{ fontWeight:700, color:'var(--indigo2)' }}>{r.spec_name||r.spec_code}</div>
                              <div style={{ fontSize:10, color:'var(--txt3)', fontFamily:'var(--mono)' }}>
                                {r.gsm?`${r.gsm}GSM`:''}{r.fabric_width_inch?` · ${r.fabric_width_inch}"`:''}
                              </div>
                            </div>
                          ) : <span style={{ color:'var(--txt3)' }}>—</span>}
                        </td>
                        <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.po_no||'—'}</td>
                        <td><StatusPill s={r.qc_result||r.status}/></td>
                        <td style={{ fontFamily:'var(--mono)' }}>
                          {r.roll_metres ? fmt(r.roll_metres,1)+' m' : '—'}
                          {isReject && <span style={{ color:'var(--red2)', fontSize:10, marginLeft:4 }}>(-shortage)</span>}
                        </td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:12 }}>
                          {r.roll_weight_kg||r.wet_weight_kg ? fmt(r.roll_weight_kg||r.wet_weight_kg,2)+' kg' : '—'}
                        </td>
                        <td style={{ fontSize:11, color: isReject ? 'var(--red2)' : 'var(--txt3)' }}>
                          {r.defect_type||'—'}
                          {r.defect_metres > 0 && <span style={{ fontFamily:'var(--mono)', marginLeft:4 }}>({r.defect_metres} m)</span>}
                        </td>
                        <td><StatusPill s={r.status}/></td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background:'var(--surf2)', fontWeight:600 }}>
                    <td colSpan={4} style={{ fontSize:11, color:'var(--txt3)', padding:'6px 8px' }}>
                      Lot Total — {grp.rolls.length} rolls
                    </td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:12 }}>
                      <span style={{ color:'var(--green2)' }}>{fmt(grp.acceptM,1)} m ✅</span>
                      {hasReject && <span style={{ color:'var(--red2)', marginLeft:8 }}>{fmt(grp.rejectM,1)} m ❌</span>}
                    </td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:12 }}>
                      {fmt(grp.rolls.reduce((s,r)=>s+(+r.roll_weight_kg||+r.wet_weight_kg||0),0),2)} kg
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })}
      {filteredRows.length === 0 && (
        <div className="card">
          <div className="card-body" style={{ textAlign:'center', padding:32, color:'var(--txt3)' }}>
            {rows.length === 0 ? 'No fabric in store' : 'No rolls match filter — try clearing filters'}
          </div>
        </div>
      )}
    </>
  )
}  

function PackagesTab({ perm, cu, offline, showAlert }) {
  const [packages, setPackages] = useState([])
  const [availRolls, setAvailRolls] = useState([])   // rolls grouped by weft lot
  const [specs, setSpecs]         = useState([])
  const [filtSpec, setFiltSpec]   = useState('')
  const [search, setSearch]       = useState('')
  const [showForm, setShowForm]   = useState(false)
  const [printPkg, setPrintPkg]   = useState(null)
  const [selRolls, setSelRolls]   = useState([])     // selected cut_ids
  const [selLot, setSelLot]       = useState('')     // weft lot filter for form
  const [saving, setSaving]       = useState(false)

  const [customers, setCustomers] = useState([])
  const [orders, setOrders]       = useState([])
  const EMPTY = { customer_name:'', customer_id:'', po_no:'', po_id:'', dyeing_lot_no:'', package_date: today(), remarks:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f=>({...f,[k]:v}))

  useEffect(() => { loadAll() }, [])

  function loadAll() {
    api('GET','/packages').then(d => d?.rows && setPackages(d.rows))
    api('GET','/packages/available_rolls').then(d => d?.rows && setAvailRolls(d.rows))
    api('GET','/master/customers').then(d => d?.rows && setCustomers(d.rows))
    api('GET','/planning/orders').then(d => d?.rows && setOrders(d.rows.filter(o=>['Confirmed','Running','Active'].includes(o.status))))
    api('GET','/master/fabric_specs').then(d => d?.rows && setSpecs(d.rows))
  }

  // Filter available rolls by spec
  const filteredAvail = availRolls.filter(r => {
    if (filtSpec && String(r.spec_id) !== String(filtSpec)) return false
    if (search) {
      const q = search.toLowerCase()
      const hay = `${r.roll_no||''} ${r.po_no||''} ${r.weft_lot_no||''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  // Filter packages list by spec
  const filteredPackages = packages.filter(p => {
    if (filtSpec && String(p.spec_id) !== String(filtSpec)) return false
    if (search) {
      const q = search.toLowerCase()
      const hay = `${p.pkg_no||''} ${p.po_no||''} ${p.customer_name||''} ${p.dyeing_lot_no||''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  async function createDC(pkg) {
    const vehicle = window.prompt(`DC for Package ${pkg.pkg_no}\nEnter vehicle no (optional):`) 
    if (vehicle === null) return // cancelled
    const d = await api('POST', `/packages/${pkg.package_id}/create_dc`, {
      dispatch_date: today(),
      vehicle_no: vehicle || '',
      created_by: cu?.user_id,
    })
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`✓ DC ${d.dc_no} created from Package ${pkg.pkg_no}`, 's')
    loadAll()
  }

  // Group available rolls by weft lot
  const byLot = filteredAvail.reduce((acc, r) => {
    const key = r.weft_lot_no || r.fabric_weft_lot || r.po_no || 'Unassigned'
    if (!acc[key]) acc[key] = { lot: key, rolls:[], totalM:0, totalKg:0 }
    acc[key].rolls.push(r)
    acc[key].totalM  += parseFloat(r.roll_metres  || 0)
    acc[key].totalKg += parseFloat(r.wet_weight_kg || 0)
    return acc
  }, {})

  const filteredRolls = selLot ? (byLot[selLot]?.rolls || []) : []
  const selItems      = filteredRolls.filter(r => selRolls.includes(+r.cut_id))
  const selMetres     = selItems.reduce((s,r) => s+(+r.roll_metres||0), 0)
  const selKg         = selItems.reduce((s,r) => s+(+r.wet_weight_kg||0), 0)

  async function save() {
    if (!form.dyeing_lot_no)   return showAlert('Enter dyeing lot number','e')
    if (!selLot)               return showAlert('Select a weft lot','e')
    if (selRolls.length === 0) return showAlert('Select at least one roll','e')
    setSaving(true)
    const d = await api('POST','/packages',{
      ...form,
      weft_lot_no: selLot,
      dyeing_lot_no: form.dyeing_lot_no || selLot,
      roll_ids: selRolls,
      total_metres: +selMetres.toFixed(2),
      total_weight_kg: +selKg.toFixed(3),
      created_by: cu?.user_id,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(`✓ Package ${d.pkg_no} created — ${selRolls.length} rolls`,'s')
    setShowForm(false); setSelRolls([]); setSelLot(''); setForm(EMPTY)
    loadAll()
  }

  function printPackage(pkg) {
    api('GET',`/packages/${pkg.package_id}`).then(d => d && setPrintPkg(d))
  }

  function doPrint() {
    const area = document.getElementById('pkg-print-area')
    if (!area) return
    const w = window.open('','_blank','width=800,height=600')
    w.document.write(`<!DOCTYPE html><html><head><title>Package ${printPkg?.package?.pkg_no||''}</title>
      <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:12px;padding:20px}
      table{width:100%;border-collapse:collapse;margin-bottom:12px}th,td{border:1px solid #333;padding:6px 8px}
      thead tr{background:#1a1a2e;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .header{text-align:center;margin-bottom:16px;padding-bottom:12px;border-bottom:3px solid #1a1a2e}
      .grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
      .box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:10px 14px}
      .lbl{font-size:10px;color:#6b7280;font-weight:700;text-transform:uppercase;margin-bottom:4px}
      .val{font-size:14px;font-weight:700;color:#111}
      .summary{display:flex;gap:12px;margin-bottom:16px}
      .sbox{flex:1;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px;text-align:center}
      @page{size:A4 portrait;margin:10mm}</style></head><body>
      ${area.innerHTML}</body></html>`)
    w.document.close(); w.focus()
    setTimeout(() => { w.print(); w.close() }, 400)
  }

  const S = {
    badge: (c) => ({ display:'inline-block',padding:'3px 10px',borderRadius:99,fontSize:11,fontWeight:700,background:c+'22',color:c,border:`1px solid ${c}44` }),
  }

  return (
    <>
      {/* Print Modal */}
      {printPkg && (
        <div style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.85)',zIndex:9999,overflow:'auto' }}>
          <div style={{ maxWidth:720,margin:'30px auto 60px',background:'#fff',borderRadius:12,overflow:'hidden' }}>
            <div id="pkg-print-area" style={{ padding:'28px 36px',color:'#000',fontFamily:'Arial,sans-serif' }}>
              <div className="header">
                <div style={{ fontSize:22,fontWeight:800,letterSpacing:2,color:'#1a1a2e' }}>WATERJET WEAVING MILL</div>
                <div style={{ fontSize:11,color:'#666',marginTop:4,letterSpacing:1 }}>FABRIC PACKAGE SLIP</div>
                <div style={{ display:'flex',justifyContent:'space-between',marginTop:10,fontSize:12 }}>
                  <div style={{ background:'#f0f4ff',padding:'5px 12px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>Pkg No:</strong> <span style={{ color:'#3730a3',fontWeight:700 }}>{printPkg.package.pkg_no}</span>
                  </div>
                  <div style={{ background:'#f0f4ff',padding:'5px 12px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>Date:</strong> {printPkg.package.package_date?.slice(0,10)}
                  </div>
                  <div style={{ background:'#f0f4ff',padding:'5px 12px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>Weft Lot:</strong> {printPkg.package.weft_lot_no}
                  </div>
                </div>
              </div>

              <div className="grid2">
                <div className="box">
                  <div className="lbl">Customer</div>
                  <div className="val">{printPkg.package.customer_name||'—'}</div>
                  <div style={{ fontSize:11,color:'#555',marginTop:4 }}>PO: {printPkg.package.po_no||'—'}</div>
                </div>
                <div className="box">
                  <div className="lbl">Weft / Dyeing Lot</div>
                  <div className="val" style={{ color:'#7e22ce' }}>{printPkg.package.weft_lot_no}</div>
                  {printPkg.package.remarks && <div style={{ fontSize:11,color:'#555',marginTop:4 }}>{printPkg.package.remarks}</div>}
                </div>
              </div>

              <table>
                <thead>
                  <tr>
                    <th style={{ width:36,textAlign:'center' }}>Sr</th>
                    <th>Roll No</th>
                    <th style={{ textAlign:'right' }}>Metres</th>
                    <th style={{ textAlign:'right' }}>Weight (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {printPkg.rolls.map((r,i) => (
                    <tr key={i} style={{ background: i%2===0?'#fff':'#f8f9fa' }}>
                      <td style={{ textAlign:'center',color:'#666' }}>{i+1}</td>
                      <td style={{ fontWeight:700,fontFamily:'monospace',color:'#1a6b5a' }}>{r.roll_no}</td>
                      <td style={{ textAlign:'right',color:'#059669',fontWeight:700 }}>{r.roll_metres ? fmt(r.roll_metres,1)+' m' : '—'}</td>
                      <td style={{ textAlign:'right' }}>{r.wet_weight_kg ? fmt(r.wet_weight_kg,2)+' kg' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background:'#1a1a2e',color:'#fff',fontWeight:700 }}>
                    <td colSpan={2} style={{ textAlign:'right',letterSpacing:1 }}>TOTAL ({printPkg.rolls.length} rolls)</td>
                    <td style={{ textAlign:'right',color:'#86efac' }}>{fmt(printPkg.rolls.reduce((s,r)=>s+(+r.roll_metres||0),0),1)} m</td>
                    <td style={{ textAlign:'right',color:'#86efac' }}>{fmt(printPkg.rolls.reduce((s,r)=>s+(+r.wet_weight_kg||0),0),2)} kg</td>
                  </tr>
                </tfoot>
              </table>

              <div className="summary">
                {[
                  ['TOTAL ROLLS', printPkg.rolls.length, '#15803d','#f0fdf4','#bbf7d0'],
                  ['TOTAL METRES', fmt(printPkg.rolls.reduce((s,r)=>s+(+r.roll_metres||0),0),1)+' m', '#1d4ed8','#eff6ff','#bfdbfe'],
                  ['TOTAL WEIGHT', fmt(printPkg.rolls.reduce((s,r)=>s+(+r.wet_weight_kg||0),0),2)+' kg', '#7e22ce','#fdf4ff','#e9d5ff'],
                ].map(([l,v,tc,bg,bc]) => (
                  <div key={l} style={{ flex:1,background:bg,border:`1px solid ${bc}`,borderRadius:8,padding:'10px',textAlign:'center' }}>
                    <div style={{ fontSize:10,color:tc,fontWeight:600,marginBottom:4 }}>{l}</div>
                    <div style={{ fontSize:20,fontWeight:800,color:tc }}>{v}</div>
                  </div>
                ))}
              </div>

              <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:24,marginTop:12 }}>
                {['Prepared By','Receiver Signature'].map(l => (
                  <div key={l} style={{ textAlign:'center' }}>
                    <div style={{ height:44,borderBottom:'2px solid #333',marginBottom:6 }}></div>
                    <div style={{ fontSize:11,fontWeight:600,color:'#444' }}>{l}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ display:'flex',gap:10,padding:'14px 28px',borderTop:'1px solid #eee',background:'#f9f9f9' }}>
              <button className="btn btnp" onClick={doPrint}>🖨 Print</button>
              <button className="btn btng" onClick={() => setPrintPkg(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Filter bar ── */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-body" style={{ padding:'10px 14px', display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Filter:</span>
          <div style={{ minWidth:240 }}>
            <Sel value={filtSpec} onChange={setFiltSpec}
              options={specs.map(s => ({
                id: s.spec_id,
                label: `${s.spec_name||s.spec_code||'Spec'} ${s.gsm?'· '+s.gsm+' GSM':''} ${s.fabric_width_inch?'· '+s.fabric_width_inch+'"':''}`
              }))}
              ph="— All Fabric Specs —" />
          </div>
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search package, PO, customer, lot..."
            style={{ flex:1, minWidth:200, fontSize:12, padding:'5px 10px' }} />
          {(filtSpec || search) && (
            <button className="btn btng btn-sm" onClick={() => { setFiltSpec(''); setSearch('') }}>
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      {/* Header */}
      <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12 }}>
        <div style={{ fontSize:12,color:'var(--txt3)', display:'flex', gap:12, alignItems:'center' }}>
          <strong style={{ color:'var(--green2)' }}>{filteredAvail.length} rolls across {Object.keys(byLot).length} weft lots available</strong>
          <button className="btn btng btn-sm" onClick={loadAll}>↺ Refresh</button>
        </div>
        {perm?.can_create && (
          <button className="btn btnp" disabled={offline}
            onClick={() => { setForm(EMPTY); setSelRolls([]); setSelLot(''); setShowForm(true) }}>
            + New Package
          </button>
        )}
      </div>

      {/* Weft lot summary cards */}
      {filteredAvail.length === 0 && (
        <div style={{ background:'var(--surf2)', border:'1px dashed var(--brd)', borderRadius:10,
          padding:'24px', textAlign:'center', color:'var(--txt3)', fontSize:13, marginBottom:16 }}>
          {availRolls.length === 0
            ? <>No in-store rolls available for packaging.<br/><span style={{ fontSize:11 }}>Complete QC inspection and mark rolls as In-store first.</span></>
            : 'No rolls match filter — try clearing filters'}
        </div>
      )}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', gap:10, marginBottom:16 }}>
        {Object.values(byLot).map(grp => (
          <div key={grp.lot} style={{ background:'var(--surf)', border:'1px solid var(--brd)', borderRadius:10, padding:'12px 14px' }}>
            <div style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--purple2)', fontSize:13, marginBottom:6 }}>
              📦 {grp.lot}
            </div>
            <div style={{ fontSize:11, color:'var(--txt3)' }}>{grp.rolls.length} rolls</div>
            <div style={{ fontSize:13, fontWeight:700, color:'var(--green2)', fontFamily:'var(--mono)' }}>{fmt(grp.totalM,1)} m</div>
            <div style={{ fontSize:11, color:'var(--txt3)' }}>{fmt(grp.totalKg,2)} kg</div>
          </div>
        ))}
      </div>

      {/* Package list */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Packages</div>
          <div style={{ fontSize:11, color:'var(--txt2)' }}>{filteredPackages.length} package{filteredPackages.length!==1?'s':''}</div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr><th>Pkg No</th><th>Fabric Spec</th><th>Dyeing Lot</th><th>Weft Lot</th><th>Customer</th><th>PO No</th><th>Date</th><th>Rolls</th><th>Metres</th><th>Weight</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {filteredPackages.length ? filteredPackages.map((p,i) => (
                <tr key={i}>
                  <td style={{ fontFamily:'var(--mono)',fontWeight:700,color:'var(--indigo2)' }}>{p.pkg_no}</td>
                  <td style={{ fontSize:11 }}>
                    {p.spec_name || p.spec_code ? (
                      <div>
                        <div style={{ fontWeight:700, color:'var(--indigo2)' }}>{p.spec_name||p.spec_code}</div>
                        <div style={{ fontSize:10, color:'var(--txt3)', fontFamily:'var(--mono)' }}>
                          {p.gsm?`${p.gsm}GSM`:''}{p.fabric_width_inch?` · ${p.fabric_width_inch}"`:''}
                        </div>
                      </div>
                    ) : <span style={{ color:'var(--txt3)' }}>—</span>}
                  </td>
                  <td style={{ fontFamily:'var(--mono)',color:'var(--purple2)',fontWeight:700 }}>{p.dyeing_lot_no||p.weft_lot_no||'—'}</td>
                  <td style={{ fontFamily:'var(--mono)',color:'var(--sky2)',fontSize:11 }}>{p.weft_lot_no||'—'}</td>
                  <td style={{ fontSize:12 }}>{p.customer_name||'—'}</td>
                  <td style={{ fontSize:11,color:'var(--txt2)' }}>{p.po_no||'—'}</td>
                  <td style={{ fontSize:11 }}>{p.package_date?.slice(0,10)||'—'}</td>
                  <td style={{ fontFamily:'var(--mono)' }}>{p.roll_count||0}</td>
                  <td style={{ fontFamily:'var(--mono)',color:'var(--green2)',fontWeight:600 }}>{p.total_metres ? fmt(p.total_metres,1)+' m' : '—'}</td>
                  <td style={{ fontFamily:'var(--mono)' }}>{p.total_weight_kg ? fmt(p.total_weight_kg,2)+' kg' : '—'}</td>
                  <td>
                    <span style={S.badge(p.status==='Dispatched'?'var(--green2)':p.status==='DC Created'?'var(--sky2)':'var(--amber2)')}>
                      {p.status||'Ready'}
                    </span>
                    {p.dc_no && <div style={{ fontSize:10, color:'var(--indigo2)', fontFamily:'var(--mono)', marginTop:2 }}>{p.dc_no}</div>}
                  </td>
                  <td style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                    <button className="btn btng btn-sm" onClick={() => printPackage(p)}>🖨 Slip</button>
                    {!p.dc_no && (
                      <button className="btn btnp btn-sm" onClick={() => createDC(p)}>+ DC</button>
                    )}
                    {p.dc_no && (
                      <span style={{ fontSize:10, color:'var(--sky2)', fontFamily:'var(--mono)', padding:'4px 6px' }}>✓ {p.dc_no}</span>
                    )}
                  </td>
                </tr>
              )) : <EmptyRow cols={12} msg={packages.length ? 'No packages match filter' : 'No packages yet — create one from in-store rolls'}/>}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Package Form */}
      {showForm && (
        <EditModal title="New Package" onSave={save} onClose={() => { setShowForm(false); setSelRolls([]) }}>
          <div className="form-grid fg2" style={{ marginBottom:16 }}>
            <Fw label="Customer" req>
              <Sel value={form.customer_id} onChange={v => {
                const c = customers.find(x => String(x.customer_id)===String(v))
                set('customer_id', v); set('customer_name', c?.customer_name||'')
              }} options={customers.map(c=>({id:c.customer_id,label:c.customer_name}))} ph="— Select Customer —"/>
            </Fw>
            <Fw label="PO No">
              <Sel value={form.po_id} onChange={v => {
                const o = orders.find(x => String(x.po_id)===String(v))
                set('po_id', v); set('po_no', o?.po_no||'')
              }} options={orders.map(o=>({id:o.po_id,label:`${o.po_no} — ${o.customer_name||''}`}))} ph="— Select PO —"/>
            </Fw>
            <Fw label="Dyeing Lot No" req note="Weft/dyeing lot this package belongs to">
              <input value={form.dyeing_lot_no} onChange={e=>set('dyeing_lot_no',e.target.value)}
                placeholder="e.g. DL-2026-001 or weft lot no" />
            </Fw>
            <Fw label="Package Date">
              <input type="date" value={form.package_date} onChange={e=>set('package_date',e.target.value)} />
            </Fw>
            <Fw label="Remarks">
              <input value={form.remarks} onChange={e=>set('remarks',e.target.value)} placeholder="Optional notes" />
            </Fw>
          </div>

          {/* Weft lot selector */}
          <div style={{ marginBottom:12 }}>
            <div style={{ fontSize:12, fontWeight:600, color:'var(--txt2)', marginBottom:8 }}>Select Weft / Dyeing Lot</div>
            <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
              {Object.keys(byLot).map(lot => (
                <button key={lot} onClick={() => { setSelLot(lot); setSelRolls([]) }}
                  style={{
                    padding:'6px 14px', borderRadius:8, cursor:'pointer', fontSize:12, fontWeight:700,
                    background: selLot===lot ? 'var(--purple2)' : 'var(--surf2)',
                    color: selLot===lot ? '#fff' : 'var(--txt)',
                    border: `1px solid ${selLot===lot ? 'var(--purple2)' : 'var(--brd)'}`,
                  }}>
                  📦 {lot} <span style={{ fontSize:10, opacity:.8 }}>({byLot[lot].rolls.length} rolls)</span>
                </button>
              ))}
            </div>
          </div>

          {/* Roll selection for chosen lot */}
          {selLot && (
            <div>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                <div style={{ fontSize:12, fontWeight:600, color:'var(--txt)' }}>
                  Rolls in {selLot}
                </div>
                <div style={{ fontSize:12, color:'var(--green2)', fontFamily:'var(--mono)' }}>
                  {selRolls.length} selected · {fmt(selMetres,1)} m · {fmt(selKg,2)} kg
                </div>
              </div>
              <div style={{ border:'1px solid var(--brd)', borderRadius:8, overflow:'hidden', maxHeight:280, overflowY:'auto' }}>
                <table style={{ width:'100%' }}>
                  <thead>
                    <tr style={{ background:'var(--surf2)' }}>
                      <th style={{ padding:'7px 8px', fontSize:11 }}>
                        <input type="checkbox"
                          checked={selRolls.length === filteredRolls.length && filteredRolls.length > 0}
                          onChange={e => setSelRolls(e.target.checked ? filteredRolls.map(r=>+r.cut_id) : [])} />
                      </th>
                      <th style={{ padding:'7px 8px', fontSize:11, textAlign:'left' }}>Roll No</th>
                      <th style={{ padding:'7px 8px', fontSize:11, textAlign:'right' }}>Metres</th>
                      <th style={{ padding:'7px 8px', fontSize:11, textAlign:'right' }}>Weight</th>
                      <th style={{ padding:'7px 8px', fontSize:11, textAlign:'left' }}>QC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRolls.map((r,i) => (
                      <tr key={i} style={{ background: selRolls.includes(r.cut_id) ? 'var(--indigo-bg)' : '', cursor:'pointer' }}
                        onClick={() => setSelRolls(p => p.includes(+r.cut_id) ? p.filter(x=>x!==+r.cut_id) : [...p,+r.cut_id])}>
                        <td style={{ padding:'7px 8px', textAlign:'center' }}>
                          <input type="checkbox" checked={selRolls.includes(+r.cut_id)}
                            onChange={() => {}} onClick={e=>e.stopPropagation()} />
                        </td>
                        <td style={{ padding:'7px 8px', fontFamily:'var(--mono)', fontWeight:700, color:'var(--teal2)', fontSize:12 }}>{r.roll_no}</td>
                        <td style={{ padding:'7px 8px', textAlign:'right', fontFamily:'var(--mono)', color:'var(--green2)', fontWeight:600 }}>{fmt(r.roll_metres,1)} m</td>
                        <td style={{ padding:'7px 8px', textAlign:'right', fontFamily:'var(--mono)', fontSize:12 }}>{r.wet_weight_kg ? fmt(r.wet_weight_kg,2)+' kg' : '—'}</td>
                        <td style={{ padding:'7px 8px', fontSize:11 }}><StatusPill s={r.qc_result||r.qc_status}/></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {saving && <div style={{ marginTop:10, fontSize:12, color:'var(--txt3)' }}>Saving...</div>}
        </EditModal>
      )}
    </>
  )
}

function DispatchTab({ perm, cu, offline, showAlert }) {
  const [dispatches, setDispatches] = useState([])
  const [availRolls, setAvailRolls]   = useState([])
  const [customers, setCustomers]     = useState([])
  const [orders, setOrders]           = useState([])
  const [specs, setSpecs]             = useState([])
  const [filtSpec, setFiltSpec]       = useState('')
  const [search, setSearch]           = useState('')
  const [showForm, setShowForm]       = useState(false)
  const [dcView, setDcView]           = useState(null) // for DC print
  const [selRolls, setSelRolls]       = useState([])   // selected roll cut_ids

  const EMPTY = {
    customer_id:'', po_id:'', po_no:'', dispatch_date:today(),
    vehicle_no:'', driver_name:'', transport:'', remarks:''
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f=>({...f,[k]:v}))

  useEffect(() => { loadAll() }, [])

  function loadAll() {
    api('GET','/dispatch/orders').then(d=>d?.rows&&setDispatches(d.rows))
    api('GET','/dispatch/available_rolls').then(d=>d?.rows&&setAvailRolls(d.rows))
    api('GET','/master/customers').then(d=>d?.rows&&setCustomers(d.rows))
    api('GET','/planning/orders').then(d=>d?.rows&&setOrders(d.rows.filter(o=>['Confirmed','Running','Active'].includes(o.status))))
    api('GET','/master/fabric_specs').then(d=>d?.rows&&setSpecs(d.rows))
  }

  // Filter dispatches list
  const filteredDispatches = dispatches.filter(d => {
    if (filtSpec && String(d.spec_id) !== String(filtSpec)) return false
    if (search) {
      const q = search.toLowerCase()
      const hay = `${d.dc_no||''} ${d.po_no||''} ${d.customer_name||''} ${d.vehicle_no||''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

// Filter lots by selected PO + spec filter
  const filteredLots = availRolls.filter(r =>
    (!form.po_id || String(r.po_id) === String(form.po_id)) &&
    (!filtSpec || String(r.spec_id) === String(filtSpec)) &&
    (r.avail_rolls > 0)
  )

  function toggleLot(fabric_lot_id) {
    setSelRolls(p => p.includes(fabric_lot_id) ? p.filter(x=>x!==fabric_lot_id) : [...p, fabric_lot_id])
  }

  async function save() {
    if (!form.customer_id) return showAlert('Select customer','e')
    if (selRolls.length === 0) return showAlert('Select at least one fabric lot','e')
    // Flatten all rolls from selected lots into items
    const items = []
    selRolls.forEach(lotId => {
      const lot = availRolls.find(x => x.fabric_lot_id === lotId)
      if (lot?.rolls) {
        lot.rolls.forEach(r => items.push({
          cut_id: r.cut_id,
          roll_no: r.roll_no,
          fabric_lot_no: lot.fabric_lot_no,
          fabric_lot_id: lot.fabric_lot_id,
          roll_metres: r.roll_metres,
          wet_weight_kg: r.wet_weight_kg,
        }))
      }
    })
    const d = await api('POST','/dispatch/orders',{ ...form, items, created_by: cu?.user_id })
    if (d?.error) return showAlert(d.error,'e')
    showAlert(`DC ${d.dc_no} created`,'s')
    setShowForm(false); setSelRolls([]); setForm(EMPTY); loadAll()
  }

  async function confirmDispatch(dispatch_id, dc_no) {
    if (!window.confirm(`Confirm dispatch ${dc_no}? This will mark rolls as Dispatched.`)) return
    const d = await api('POST',`/dispatch/orders/${dispatch_id}/confirm`,{})
    if (d?.error) return showAlert(d.error,'e')
    showAlert(`${dc_no} dispatched ✓`,'s'); loadAll()
  }

  async function viewDC(dispatch_id) {
    const d = await api('GET',`/dispatch/orders/${dispatch_id}`)
    if (d?.order) setDcView(d)
  }

  function printDC() {
    const printArea = document.getElementById('dc-print-area')
    if (!printArea) return
    const printWindow = window.open('', '_blank', 'width=900,height=700')
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Delivery Challan - ${dcView?.order?.dc_no||''}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: Arial, sans-serif; font-size: 12px; color: #000; padding: 20px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
            th, td { border: 1px solid #333; padding: 7px 8px; }
            thead tr { background: #1a1a2e; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            tfoot tr { background: #1a1a2e; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .summary-box { display: flex; gap: 12px; margin-bottom: 24px; }
            .summary-item { flex: 1; border: 1px solid #ddd; border-radius: 8px; padding: 10px 16px; text-align: center; }
            @page { size: A4 portrait; margin: 10mm; }
          </style>
        </head>
        <body>
          ${printArea.innerHTML}
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    setTimeout(() => {
      printWindow.print()
      printWindow.close()
    }, 400)
  }

  const totalAvail = availRolls.reduce((s,r)=>s+(+r.total_metres||0),0)
  const selItems  = selRolls.map(id=>availRolls.find(r=>r.fabric_lot_id===id)).filter(Boolean)
  const selMetres = selItems.reduce((s,l)=>s+(+l.total_metres||0),0)
  const S = {
    badge: (c) => ({ display:'inline-block',padding:'3px 10px',borderRadius:99,fontSize:11,fontWeight:700,background:c+'22',color:c,border:`1px solid ${c}44` }),
  }

  return (
    <>
      {/* DC Print Modal */}
      {dcView && (
        <div id="dc-print-root" style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.85)',zIndex:9999,overflow:'auto' }}>
          <div style={{ maxWidth:780,margin:'30px auto 60px',background:'#fff',borderRadius:12,overflow:'hidden',boxShadow:'0 20px 60px rgba(0,0,0,0.5)' }}>
            <div id="dc-print-area" style={{ padding:'32px 40px',color:'#000',fontFamily:'Arial,sans-serif' }}>

              {/* Company Header */}
              <div style={{ textAlign:'center',marginBottom:20,paddingBottom:16,borderBottom:'3px solid #1a1a2e' }}>
                <div style={{ fontSize:24,fontWeight:800,letterSpacing:2,color:'#1a1a2e' }}>WATERJET WEAVING MILL</div>
                <div style={{ fontSize:11,color:'#666',marginTop:4,letterSpacing:1 }}>DELIVERY CHALLAN</div>
                <div style={{ display:'flex',justifyContent:'space-between',marginTop:12,fontSize:12 }}>
                  <div style={{ background:'#f0f4ff',padding:'6px 14px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>DC No:</strong> <span style={{ color:'#3730a3',fontWeight:700 }}>{dcView.order.dc_no}</span>
                  </div>
                  <div style={{ background:'#f0f4ff',padding:'6px 14px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>Date:</strong> {dcView.order.dispatch_date?.slice(0,10)}
                  </div>
                  <div style={{ background:'#f0f4ff',padding:'6px 14px',borderRadius:6,border:'1px solid #c0caf5' }}>
                    <strong>PO No:</strong> {dcView.order.po_no||'—'}
                  </div>
                </div>
              </div>

              {/* Customer + Transport in 2 columns */}
              <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginBottom:20 }}>
                {/* Customer */}
                <div style={{ background:'#f9fafb',border:'1px solid #e5e7eb',borderRadius:8,padding:'12px 16px' }}>
                  <div style={{ fontSize:10,fontWeight:700,color:'#6b7280',letterSpacing:1,marginBottom:8,textTransform:'uppercase' }}>Bill To</div>
                  <div style={{ fontSize:14,fontWeight:700,color:'#111' }}>{dcView.order.customer_name||'—'}</div>
                  <div style={{ fontSize:11,color:'#555',marginTop:4 }}>{dcView.order.customer_address||'—'}</div>
                  <div style={{ fontSize:11,color:'#555',marginTop:2 }}>📞 {dcView.order.customer_phone||'—'}</div>
                </div>
                {/* Transport */}
                <div style={{ background:'#f9fafb',border:'1px solid #e5e7eb',borderRadius:8,padding:'12px 16px' }}>
                  <div style={{ fontSize:10,fontWeight:700,color:'#6b7280',letterSpacing:1,marginBottom:8,textTransform:'uppercase' }}>Transport Details</div>
                  <div style={{ fontSize:12,marginBottom:4 }}>🚛 <strong>Vehicle:</strong> {dcView.order.vehicle_no||'—'}</div>
                  <div style={{ fontSize:12,marginBottom:4 }}>👤 <strong>Driver:</strong> {dcView.order.driver_name||'—'}</div>
                  <div style={{ fontSize:12 }}>🏢 <strong>Transport:</strong> {dcView.order.transport||'—'}</div>
                </div>
              </div>

              {/* Items Table */}
              <table style={{ width:'100%',borderCollapse:'collapse',fontSize:12,marginBottom:16 }}>
                <thead>
                  <tr style={{ background:'#1a1a2e',color:'#fff' }}>
                    <th style={{ padding:'10px 8px',textAlign:'center',border:'1px solid #334',width:40 }}>Sr</th>
                    <th style={{ padding:'10px 8px',textAlign:'left',border:'1px solid #334' }}>Roll No</th>
                    <th style={{ padding:'10px 8px',textAlign:'left',border:'1px solid #334' }}>Fabric Lot</th>
                    <th style={{ padding:'10px 8px',textAlign:'left',border:'1px solid #334' }}>Warp Lot</th>
                    <th style={{ padding:'10px 8px',textAlign:'left',border:'1px solid #334' }}>Weft Lot</th>
                    <th style={{ padding:'10px 8px',textAlign:'right',border:'1px solid #334' }}>Metres</th>
                    <th style={{ padding:'10px 8px',textAlign:'right',border:'1px solid #334' }}>Weight (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {dcView.items.map((item,i) => (
                    <tr key={i} style={{ background: i%2===0?'#fff':'#f8f9fa' }}>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',textAlign:'center',color:'#666' }}>{i+1}</td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',fontWeight:700,fontFamily:'monospace',color:'#1a6b5a' }}>
                        {item.roll_no||'—'}
                      </td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',fontFamily:'monospace',fontSize:11,color:'#3730a3' }}>
                        {item.fabric_lot_no||'—'}
                      </td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',fontFamily:'monospace',fontSize:11,color:'#92400e' }}>
                        {item.warp_lot_no||'—'}
                      </td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',fontFamily:'monospace',fontSize:11,color:'#6b21a8' }}>
                        {item.weft_lot_no||'—'}
                      </td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',textAlign:'right',fontWeight:700,color:'#059669' }}>
                        {item.roll_metres ? fmt(item.roll_metres,1)+' m' : '—'}
                      </td>
                      <td style={{ padding:'9px 8px',border:'1px solid #e5e7eb',textAlign:'right' }}>
                        {item.wet_weight_kg ? fmt(item.wet_weight_kg,2)+' kg' : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background:'#1a1a2e',color:'#fff',fontWeight:700 }}>
                    <td colSpan={5} style={{ padding:'10px 8px',border:'1px solid #334',textAlign:'right',letterSpacing:1 }}>
                      TOTAL ({dcView.items.length} rolls)
                    </td>
                    <td style={{ padding:'10px 8px',border:'1px solid #334',textAlign:'right',color:'#86efac' }}>
                      {fmt(dcView.items.reduce((s,i)=>s+(+i.roll_metres||0),0),1)} m
                    </td>
                    <td style={{ padding:'10px 8px',border:'1px solid #334',textAlign:'right',color:'#86efac' }}>
                      {fmt(dcView.items.reduce((s,i)=>s+(+i.wet_weight_kg||0),0),2)} kg
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Remarks */}
              {dcView.order.remarks && (
                <div style={{ fontSize:12,marginBottom:16,padding:'8px 12px',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:6 }}>
                  <strong>Remarks:</strong> {dcView.order.remarks}
                </div>
              )}

              {/* Summary Box */}
              <div style={{ display:'flex',gap:12,marginBottom:24 }}>
                <div style={{ flex:1,background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8,padding:'10px 16px',textAlign:'center' }}>
                  <div style={{ fontSize:10,color:'#166534',fontWeight:600,marginBottom:4 }}>TOTAL ROLLS</div>
                  <div style={{ fontSize:22,fontWeight:800,color:'#15803d' }}>{dcView.items.length}</div>
                </div>
                <div style={{ flex:1,background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,padding:'10px 16px',textAlign:'center' }}>
                  <div style={{ fontSize:10,color:'#1e40af',fontWeight:600,marginBottom:4 }}>TOTAL METRES</div>
                  <div style={{ fontSize:22,fontWeight:800,color:'#1d4ed8' }}>
                    {fmt(dcView.items.reduce((s,i)=>s+(+i.roll_metres||0),0),1)} m
                  </div>
                </div>
                <div style={{ flex:1,background:'#fdf4ff',border:'1px solid #e9d5ff',borderRadius:8,padding:'10px 16px',textAlign:'center' }}>
                  <div style={{ fontSize:10,color:'#6b21a8',fontWeight:600,marginBottom:4 }}>TOTAL WEIGHT</div>
                  <div style={{ fontSize:22,fontWeight:800,color:'#7e22ce' }}>
                    {fmt(dcView.items.reduce((s,i)=>s+(+i.wet_weight_kg||0),0),2)} kg
                  </div>
                </div>
              </div>

              {/* Signatures */}
              <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:24,marginTop:16 }}>
                {['Prepared By','Authorized By','Receiver Signature'].map(label=>(
                  <div key={label} style={{ textAlign:'center' }}>
                    <div style={{ height:50,borderBottom:'2px solid #333',marginBottom:6 }}></div>
                    <div style={{ fontSize:11,fontWeight:600,color:'#444' }}>{label}</div>
                    <div style={{ fontSize:10,color:'#888',marginTop:2 }}>Date: ___________</div>
                  </div>
                ))}
              </div>

              {/* Footer */}
              <div style={{ marginTop:20,paddingTop:12,borderTop:'1px solid #e5e7eb',textAlign:'center',fontSize:10,color:'#9ca3af' }}>
                This is a computer generated Delivery Challan — WATERJET WEAVING MILL
              </div>
            </div>

            {/* Action Buttons */}
            <div className="no-print" style={{ display:'flex',gap:10,padding:'16px 32px',borderTop:'1px solid #eee',background:'#f9f9f9' }}>
              <button className="btn btnp" onClick={printDC}>🖨 Print DC</button>
              <button className="btn btng" onClick={()=>setDcView(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Filter bar ── */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-body" style={{ padding:'10px 14px', display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>🔍 Filter:</span>
          <div style={{ minWidth:240 }}>
            <Sel value={filtSpec} onChange={setFiltSpec}
              options={specs.map(s => ({
                id: s.spec_id,
                label: `${s.spec_name||s.spec_code||'Spec'} ${s.gsm?'· '+s.gsm+' GSM':''} ${s.fabric_width_inch?'· '+s.fabric_width_inch+'"':''}`
              }))}
              ph="— All Fabric Specs —" />
          </div>
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search DC, PO, customer, vehicle..."
            style={{ flex:1, minWidth:200, fontSize:12, padding:'5px 10px' }} />
          {(filtSpec || search) && (
            <button className="btn btng btn-sm" onClick={() => { setFiltSpec(''); setSearch('') }}>
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      {/* Main Header */}
      <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12 }}>
        <div style={{ fontSize:12,color:'var(--txt3)' }}>
          Available: <strong style={{ color:'var(--green2)',fontFamily:'var(--mono)' }}>{filteredLots.length} fabric lots · {fmt(filteredLots.reduce((s,l)=>s+(+l.total_metres||0),0),0)} m</strong>
        </div>
        <button className="btn btnp" disabled={offline}
          onClick={() => { setForm(EMPTY); setSelRolls([]); setSelLot(''); setShowForm(true) }}>
          + New Package
        </button>
      </div>

      {/* Dispatch List */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Dispatch Orders</div>
          <div style={{ fontSize:11, color:'var(--txt2)' }}>{filteredDispatches.length} order{filteredDispatches.length!==1?'s':''}</div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>DC No</th><th>Fabric Spec</th><th>Customer</th><th>PO No</th><th>Date</th>
                <th>Rolls</th><th>Total Metres</th><th>Vehicle</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {filteredDispatches.length ? filteredDispatches.map((d,i)=>(
                <tr key={i}>
                  <td style={{ fontFamily:'var(--mono)',fontWeight:700,color:'var(--indigo2)' }}>{d.dc_no}</td>
                  <td style={{ fontSize:11 }}>
                    {d.spec_name || d.spec_code ? (
                      <div>
                        <div style={{ fontWeight:700, color:'var(--indigo2)' }}>{d.spec_name||d.spec_code}</div>
                        <div style={{ fontSize:10, color:'var(--txt3)', fontFamily:'var(--mono)' }}>
                          {d.gsm?`${d.gsm}GSM`:''}{d.fabric_width_inch?` · ${d.fabric_width_inch}"`:''}
                        </div>
                      </div>
                    ) : <span style={{ color:'var(--txt3)' }}>—</span>}
                  </td>
                  <td style={{ fontSize:12 }}>{d.customer_name||'—'}</td>
                  <td style={{ fontSize:11,color:'var(--txt2)' }}>{d.po_no||'—'}</td>
                  <td style={{ fontSize:11 }}>{d.dispatch_date?.slice(0,10)||'—'}</td>
                  <td style={{ fontFamily:'var(--mono)' }}>{d.item_count||0}</td>
                  <td style={{ fontFamily:'var(--mono)',color:'var(--green2)',fontWeight:600 }}>
                    {d.total_metres ? fmt(d.total_metres,1)+' m' : '—'}
                  </td>
                  <td style={{ fontSize:11 }}>{d.vehicle_no||'—'}</td>
                  <td>
                    <span style={S.badge(d.status==='Dispatched'?'var(--green2)':'var(--amber2)')}>
                      {d.status}
                    </span>
                  </td>
                  <td style={{ display:'flex',gap:4 }}>
                    <button className="btn btng btn-sm" onClick={()=>viewDC(d.dispatch_id)}>🖨 DC</button>
                    {d.status==='Draft' && (
                      <button className="btn btnp btn-sm"
                        onClick={()=>confirmDispatch(d.dispatch_id,d.dc_no)}>
                        ✓ Dispatch
                      </button>
                    )}
                  </td>
                </tr>
              )) : <EmptyRow cols={10} msg={dispatches.length ? 'No dispatch orders match filter' : 'No dispatch orders yet'}/>}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Dispatch Form */}
      {showForm && (
        <EditModal title="New Dispatch Order"
          onSave={save}
          onClose={()=>{ setShowForm(false); setSelRolls([]) }}>

          <div className="form-grid fg2">
            <Fw label="Customer" req>
              <Sel value={form.customer_id} onChange={v=>set('customer_id',v)}
                options={customers.map(c=>({id:c.customer_id,label:c.customer_name}))}
                ph="— Select Customer —"/>
            </Fw>
            <Fw label="Filter by PO">
              <Sel value={form.po_id} onChange={v=>{
                const po=orders.find(o=>String(o.po_id)===String(v))
                setForm(f=>({...f,po_id:v,po_no:po?.po_no||''}))
              }}
                options={orders.map(o=>({id:o.po_id,label:`${o.po_no} — ${o.customer_name||''}`}))}
                ph="— All POs —"/>
            </Fw>
            <Fw label="Dispatch Date" req>
              <input type="date" value={form.dispatch_date} onChange={e=>set('dispatch_date',e.target.value)}/>
            </Fw>
            <Fw label="Vehicle No">
              <input value={form.vehicle_no} onChange={e=>set('vehicle_no',e.target.value)} placeholder="e.g. TN39 AB1234"/>
            </Fw>
            <Fw label="Driver Name">
              <input value={form.driver_name} onChange={e=>set('driver_name',e.target.value)}/>
            </Fw>
            <Fw label="Transport">
              <input value={form.transport} onChange={e=>set('transport',e.target.value)} placeholder="Transport company"/>
            </Fw>
            <Fw label="Remarks">
              <input value={form.remarks} onChange={e=>set('remarks',e.target.value)}/>
            </Fw>
          </div>

          {/* Roll Selection */}
          <div style={{ marginTop:16 }}>
            <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8 }}>
              <div style={{ fontSize:13,fontWeight:600,color:'var(--txt)' }}>
                Select Rolls to Dispatch
              </div>
              <div style={{ fontSize:12,color:'var(--green2)',fontFamily:'var(--mono)' }}>
                {selRolls.length} lots · {fmt(selMetres,1)} m
              </div>
            </div>

            {filteredLots.length === 0 ? (
              <div style={{ padding:'20px',textAlign:'center',color:'var(--txt3)',fontSize:13,
                background:'var(--surf2)',borderRadius:8 }}>
                No fabric lots available{form.po_id ? ' for this PO' : ''} — ensure rolls are QC accepted
              </div>
            ) : (
              <div style={{ maxHeight:320,overflowY:'auto',border:'1px solid var(--brd)',borderRadius:8 }}>
                <table style={{ width:'100%' }}>
                  <thead>
                    <tr style={{ background:'var(--surf2)' }}>
                      <th style={{ padding:'8px',fontSize:11 }}>
                        <input type="checkbox"
                          checked={selRolls.length===filteredLots.length && filteredLots.length>0}
                          onChange={e => setSelRolls(e.target.checked ? filteredLots.map(l=>l.fabric_lot_id) : [])}/>
                      </th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'left' }}>Fabric Lot</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'left' }}>Spec</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'left' }}>PO</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'left' }}>Warp Lot</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'left' }}>Weft Lot</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'right' }}>Rolls</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'right' }}>Metres</th>
                      <th style={{ padding:'8px',fontSize:11,textAlign:'right' }}>Wt (kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLots.map((lot,i)=>(
                      <>
                        <tr key={i} style={{ background:selRolls.includes(lot.fabric_lot_id)?'var(--indigo-bg)':'',
                          cursor:'pointer' }}
                          onClick={()=>toggleLot(lot.fabric_lot_id)}>
                          <td style={{ padding:'8px',textAlign:'center' }}>
                            <input type="checkbox" checked={selRolls.includes(lot.fabric_lot_id)}
                              onChange={()=>toggleLot(lot.fabric_lot_id)} onClick={e=>e.stopPropagation()}/>
                          </td>
                          <td style={{ padding:'8px',fontFamily:'var(--mono)',fontWeight:700,fontSize:12,color:'var(--teal2)' }}>
                            {lot.fabric_lot_no}
                          </td>
                          <td style={{ padding:'8px',fontSize:11 }}>
                            {lot.spec_name || lot.spec_code ? (
                              <span style={{ fontWeight:700, color:'var(--indigo2)' }}>
                                {lot.spec_name||lot.spec_code}
                                {lot.gsm && <span style={{ color:'var(--txt3)', fontWeight:400 }}> · {lot.gsm}GSM</span>}
                              </span>
                            ) : '—'}
                          </td>
                          <td style={{ padding:'8px',fontSize:11,color:'var(--txt2)' }}>{lot.po_no||'—'}</td>
                          <td style={{ padding:'8px',fontSize:11,color:'var(--amber2)',fontFamily:'var(--mono)' }}>{lot.warp_lot_no||'—'}</td>
                          <td style={{ padding:'8px',fontSize:11,color:'var(--purple2)',fontFamily:'var(--mono)' }}>{lot.weft_lot_no||'—'}</td>
                          <td style={{ padding:'8px',fontFamily:'var(--mono)',textAlign:'right',fontSize:12 }}>{lot.avail_rolls}</td>
                          <td style={{ padding:'8px',fontFamily:'var(--mono)',textAlign:'right',color:'var(--green2)',fontWeight:600 }}>
                            {fmt(lot.total_metres,1)} m
                          </td>
                          <td style={{ padding:'8px',fontFamily:'var(--mono)',textAlign:'right',fontSize:12 }}>
                            {lot.total_weight_kg ? fmt(lot.total_weight_kg,2) : '—'}
                          </td>
                        </tr>
                        {/* Show individual rolls under selected lot */}
                        {selRolls.includes(lot.fabric_lot_id) && lot.rolls?.map((r,j)=>(
                          <tr key={`r-${j}`} style={{ background:'var(--surf2)' }}>
                            <td></td>
                            <td colSpan={3} style={{ padding:'4px 8px 4px 24px',fontSize:11,color:'var(--txt3)' }}>
                              ↳ <span style={{ fontFamily:'var(--mono)',color:'var(--teal2)' }}>{r.roll_no}</span>
                            </td>
                            <td colSpan={2} style={{ padding:'4px 8px',fontSize:11,color:'var(--txt3)' }}></td>
                            <td style={{ padding:'4px 8px',fontSize:11,textAlign:'right',color:'var(--txt3)' }}>1</td>
                            <td style={{ padding:'4px 8px',fontSize:11,textAlign:'right',fontFamily:'var(--mono)',color:'var(--green2)' }}>
                              {fmt(r.roll_metres,1)} m
                            </td>
                            <td style={{ padding:'4px 8px',fontSize:11,textAlign:'right',fontFamily:'var(--mono)' }}>
                              {r.wet_weight_kg ? fmt(r.wet_weight_kg,2) : '—'}
                            </td>
                          </tr>
                        ))}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </EditModal>
      )}

      {/* Print CSS */}
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body > * { display: none !important; }
          body { margin: 0 !important; }
          #dc-print-root { display: block !important; }
          #dc-print-root * { visibility: visible !important; }
          #dc-print-area {
            width: 100% !important;
            padding: 0 !important;
            background: #fff !important;
            font-family: Arial, sans-serif !important;
            font-size: 12px !important;
            color: #000 !important;
          }
          .no-print { display: none !important; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border: 1px solid #333 !important; padding: 6px 8px !important; }
          thead tr {
            background: #1a1a2e !important;
            color: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          tfoot tr {
            background: #1a1a2e !important;
            color: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </>
  )
}
