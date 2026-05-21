import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'
import { Tabs, Fw, Sel, EmptyRow, EditBtn, DelBtn, EditModal, ConfirmModal } from '../components/UI.jsx'

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function Yarn({ dd, perm, showAlert, initTab = 'yarn_stock' }) {
  const [tab, setTab] = useState(initTab)

  useEffect(() => { if (initTab) setTab(initTab) }, [initTab])

  const tabs = [
    ['yarn_stock', 'Yarn Stock'],
    ['odoo_wip',   'WIP Stock'],
    ['yarn_consumed', 'Consumption'],
    ['variance',   'Variance'],
    ['losses',     'Stage Losses'],
    ['tracking',   'Lot Tracking'],
  ]

  const [syncing,  setSyncing]  = useState(false)
  const [syncInfo, setSyncInfo] = useState(null)

  async function syncFromOdoo() {
    setSyncing(true); setSyncInfo(null)
    const d = await api('POST', '/odoo/stock_sync', {})
    setSyncing(false)
    if (d?.error) return showAlert(d.error, 'e')
    setSyncInfo(d)
    showAlert(
      `✓ Yarn: +${d.yarn_added} added, ${d.yarn_updated} updated | GF Stock: +${d.stock_added} added, ${d.stock_updated} updated | WIP: ${d.wip_synced} lots`,
      's'
    )
  }

  return (
    <div key={initTab}>
      <div className="pghd">
        <div>
          <div className="pgtitle">Yarn</div>
          <div className="pgsub">Stock · Consumption · BOM Variance · Lot Tracking</div>
        </div>
        <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:4 }}>
          <button className="btn btnp" onClick={syncFromOdoo} disabled={syncing}
            style={{ minWidth:160 }}>
            {syncing ? '⏳ Syncing Odoo…' : '🔄 Sync from Odoo'}
          </button>
          {syncInfo && (
            <span style={{ fontSize:10, color:'var(--green2)' }}>
              ✓ {syncInfo.synced_at?.slice(0,16)} · yarn +{syncInfo.yarn_added} · stock +{syncInfo.stock_added} · wip {syncInfo.wip_synced}
            </span>
          )}
        </div>
      </div>
      <Tabs items={tabs} active={tab} onChange={setTab} />
      {tab === 'yarn_stock' && <StockTab    dd={dd} perm={perm} showAlert={showAlert} />}
      {tab === 'odoo_wip' && <OdooWipTab showAlert={showAlert} syncInfo={syncInfo} onSync={syncFromOdoo} syncing={syncing} />}
      {tab === 'yarn_consumed' && <ConsumedTab              showAlert={showAlert} />}
      {tab === 'variance' && <VarianceTab              showAlert={showAlert} />}
      {tab === 'losses'   && <StageLossTab             showAlert={showAlert} />}
      {tab === 'tracking' && <TrackingTab              showAlert={showAlert} />}
      </div>
  )
}

// ─── Stock Tab ────────────────────────────────────────────────────────────────
function StockTab({ dd, perm, showAlert }) {
  const [rows, setRows]     = useState([])
  const [edit, setEdit]     = useState(null)
  const [del, setDel]       = useState(null)
  const [adding, setAdding] = useState(false)
  const [yarnFilter, setYarnFilter] = useState('')

  const EMPTY = {
    yarn_id:'', lot_no:'', supplier_id:'', receipt_date:today(),
    received_kg:'', purchase_rate:'', location:'WH/Stock', remarks:''
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const load = () => {
    const url = yarnFilter ? `/yarn/lots?yarn_id=${yarnFilter}` : '/yarn/lots'
    api('GET', url).then(d => d?.rows && setRows(d.rows))
  }
  useEffect(() => { load() }, [yarnFilter])

  async function save() {
    const d = await api('POST', '/yarn/lots', form)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert('Yarn lot added', 's')
    setAdding(false); setForm(EMPTY); load()
  }

  async function saveEdit() {
    const d = await api('PUT', `/yarn/lots/${edit.stock_id}`, form)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert('Lot updated', 's'); setEdit(null); load()
  }

  async function del2() {
    const d = await api('DELETE', `/yarn/lots/${del.stock_id}`)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert('Lot deleted', 's'); setDel(null); load()
  }

  // Summary stats
  const totalKg    = rows.reduce((s, r) => s + (parseFloat(r.balance_kg) || 0), 0)
  const reservedKg = rows.reduce((s, r) => s + (parseFloat(r.reserved_kg) || 0), 0)
  const consumedKg = rows.reduce((s, r) => s + (parseFloat(r.consumed_kg) || 0), 0)
  const freeKg     = totalKg - reservedKg

  const yarnOpts     = (dd?.yarn || []).map(y => ({ id: y.yarn_id, label: `${y.yarn_count} ${y.yarn_type}` }))
  const supplierOpts = (dd?.suppliers || []).map(s => ({ id: s.supplier_id, label: s.supplier_name }))

  return (
    <>
      {/* KPI row */}
      <div className="stats s4" style={{ marginBottom: 16 }}>
        {[
          ['Balance',   fmt(totalKg, 1)+' kg',    'var(--txt)'],
          ['Reserved',  fmt(reservedKg, 1)+' kg',  'var(--amber2)'],
          ['Free',      fmt(freeKg, 1)+' kg',      'var(--green2)'],
          ['Consumed',  fmt(consumedKg, 1)+' kg',  'var(--sky2)'],
        ].map(([lbl, val, color]) => (
          <div className="stat" key={lbl}>
            <div className="stat-lbl">{lbl}</div>
            <div className="stat-val" style={{ color, fontSize: 20 }}>{val}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-hd">
          <div className="card-title">Yarn Stock Lots</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              value={yarnFilter}
              onChange={e => setYarnFilter(e.target.value)}
              style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6,
                border: '1px solid var(--brd)', background: 'var(--surf2)', color: 'var(--txt1)' }}
            >
              <option value="">All Yarn Types</option>
              {(dd?.yarn || []).map(y => (
                <option key={y.yarn_id} value={y.yarn_id}>{y.yarn_count} {y.yarn_type}</option>
              ))}
            </select>
            {perm?.can_create !== false && (
              <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>
                + Add Lot
              </button>
            )}
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr>
              <th>Lot No</th><th>Yarn</th><th>Supplier</th><th>Received</th>
              <th>Balance kg</th><th>Reserved</th><th>Free</th>
              <th>Consumed</th><th>Utilised%</th>
              <th>Rate ₹/kg</th><th>Location</th><th></th>
            </tr></thead>
            <tbody>
              {rows.length ? rows.map(r => {
                const bal  = parseFloat(r.balance_kg)  || 0
                const rsv  = parseFloat(r.reserved_kg) || 0
                const cons = parseFloat(r.consumed_kg) || 0
                const rcv  = parseFloat(r.received_kg) || 0
                const free = Math.max(0, bal - rsv)
                const util = rcv > 0 ? Math.round(cons / rcv * 100) : 0
                const utilColor = util > 90 ? 'var(--green2)' : util > 60 ? 'var(--amber2)' : 'var(--txt3)'
                return (
                  <tr key={r.stock_id}>
                    <td style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--indigo2)', whiteSpace:'nowrap' }}>
                      {r.lot_no}
                    </td>
                    <td style={{ fontSize: 11 }}>{r.yarn_count} {r.yarn_type}</td>
                    <td style={{ fontSize: 11, color: 'var(--txt3)' }}>{r.supplier_name || '—'}</td>
                    <td style={{ fontSize: 11, color: 'var(--txt3)' }}>{r.receipt_date?.slice(0,10) || '—'}</td>
                    <td className="mono" style={{ fontWeight: 600 }}>{fmt(bal, 1)}</td>
                    <td className="mono" style={{ color: rsv > 0 ? 'var(--amber2)' : 'var(--txt3)' }}>{fmt(rsv, 1)}</td>
                    <td className="mono" style={{ color: 'var(--green2)', fontWeight: 600 }}>{fmt(free, 1)}</td>
                    <td className="mono" style={{ color: 'var(--sky2)' }}>{fmt(cons, 1)}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 80 }}>
                        <div style={{ flex: 1, height: 5, background: 'var(--surf3)', borderRadius: 99, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(util, 100)}%`, height: '100%',
                            background: utilColor, borderRadius: 99 }} />
                        </div>
                        <span style={{ fontSize: 10, color: utilColor, fontFamily:'var(--mono)', minWidth: 28 }}>
                          {util}%
                        </span>
                      </div>
                    </td>
                    <td className="mono">₹{fmt(r.purchase_rate, 2)}</td>
                    <td style={{ fontSize: 11, color: 'var(--txt3)' }}>{r.location || '—'}</td>
                    <td>
                      {perm?.can_edit !== false && (
                        <EditBtn onClick={() => { setEdit(r); setForm({ ...EMPTY, ...r }) }} />
                      )}
                      {perm?.can_delete !== false && (
                        <DelBtn onClick={() => setDel(r)} />
                      )}
                    </td>
                  </tr>
                )
              }) : <EmptyRow cols={12} msg="No yarn lots — add stock first" />}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add modal */}
      <EditModal open={adding} title="Add Yarn Lot" onSave={save}
        onClose={() => { setAdding(false); setForm(EMPTY) }}>
        <div className="form-grid fg2">
          <Fw label="Yarn" req>
            <Sel value={form.yarn_id} onChange={v => set('yarn_id', v)}
              options={yarnOpts} ph="Select yarn" />
          </Fw>
          <Fw label="Lot Number" req>
            <input value={form.lot_no} onChange={e => set('lot_no', e.target.value)}
              placeholder="e.g. LOT-75D-2026-A" />
          </Fw>
          <Fw label="Supplier">
            <Sel value={form.supplier_id} onChange={v => set('supplier_id', v)}
              options={supplierOpts} ph="Select supplier" />
          </Fw>
          <Fw label="Receipt Date">
            <input type="date" value={form.receipt_date} onChange={e => set('receipt_date', e.target.value)} />
          </Fw>
          <Fw label="Received (kg)" req>
            <input type="number" step="0.1" value={form.received_kg}
              onChange={e => set('received_kg', e.target.value)} placeholder="e.g. 500" />
          </Fw>
          <Fw label="Purchase Rate (₹/kg)" req>
            <input type="number" step="0.01" value={form.purchase_rate}
              onChange={e => set('purchase_rate', e.target.value)} placeholder="e.g. 185.50" />
          </Fw>
          <Fw label="Location">
            <input value={form.location} onChange={e => set('location', e.target.value)} />
          </Fw>
          <Fw label="Remarks">
            <input value={form.remarks} onChange={e => set('remarks', e.target.value)} />
          </Fw>
        </div>
      </EditModal>

      {/* Edit modal */}
      <EditModal open={!!edit} title="Edit Yarn Lot" onSave={saveEdit}
        onClose={() => setEdit(null)}>
        <Fw label="Receipt Date">
          <input type="date" value={form.receipt_date || ''} onChange={e => set('receipt_date', e.target.value)} />
        </Fw>
        <Fw label="Purchase Rate (₹/kg)">
          <input type="number" step="0.01" value={form.purchase_rate || ''}
            onChange={e => set('purchase_rate', e.target.value)} />
        </Fw>
        <Fw label="Location">
          <input value={form.location || ''} onChange={e => set('location', e.target.value)} />
        </Fw>
        <Fw label="Remarks">
          <input value={form.remarks || ''} onChange={e => set('remarks', e.target.value)} />
        </Fw>
      </EditModal>

      <ConfirmModal open={!!del} title="Delete Lot"
        msg={`Delete lot ${del?.lot_no}? Cannot delete if yarn is reserved.`}
        onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Consumed Tab ─────────────────────────────────────────────────────────────
function ConsumedTab({ showAlert }) {
  const [rows, setRows]   = useState([])
  const [del, setDel]     = useState(null)
  const [stageFilter, setStageFilter] = useState('')
  const [poFilter, setPoFilter]       = useState('')

  const load = () => api('GET', '/yarn/consumption').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])

  async function del2() {
    const d = await api('DELETE', `/yarn/consumption/${del.txn_id}`)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert('Record deleted', 's'); setDel(null); load()
  }

  // Filter rows
  const filtered = rows.filter(r => {
    if (stageFilter && r.stage !== stageFilter) return false
    if (poFilter && !(r.po_no || '').toLowerCase().includes(poFilter.toLowerCase())) return false
    return true
  })

  // Stage totals
  const stageTotals = {}
  rows.forEach(r => {
    const s = r.stage || 'Unknown'
    if (!stageTotals[s]) stageTotals[s] = 0
    stageTotals[s] += parseFloat(r.actual_kg) || 0
  })

  const STAGE_COLOR = {
    WARP:        'var(--sky2)',
    REBEAM:      'var(--purple2)',
    WEFT:        'var(--teal2)',
    WEFT_LOG:    'var(--teal2)',
    Unknown:     'var(--txt3)'
  }

  return (
    <>
      {/* Stage summary pills */}
      <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginBottom:16 }}>
        {Object.entries(stageTotals).map(([stage, kg]) => (
          <div key={stage} style={{
            padding:'8px 16px', borderRadius:8,
            background:'var(--surf)', border:'1px solid var(--brd)',
            cursor:'pointer',
            outline: stageFilter===stage ? `2px solid ${STAGE_COLOR[stage]||'var(--indigo2)'}` : 'none',
          }} onClick={() => setStageFilter(stageFilter===stage ? '' : stage)}>
            <div style={{ fontSize:10, color:'var(--txt3)', textTransform:'uppercase', letterSpacing:.8 }}>{stage}</div>
            <div style={{ fontSize:16, fontWeight:700, fontFamily:'var(--mono)',
              color: STAGE_COLOR[stage]||'var(--txt)' }}>{fmt(kg,1)} kg</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-hd">
          <div className="card-title">Yarn Consumption Records ({filtered.length})</div>
          <div style={{ display:'flex', gap:8 }}>
            <input value={poFilter} onChange={e=>setPoFilter(e.target.value)}
              placeholder="Filter by PO…" style={{ width:140, fontSize:12 }} />
            <select value={stageFilter} onChange={e=>setStageFilter(e.target.value)}
              style={{ fontSize:12, padding:'4px 8px', borderRadius:6,
                border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt)' }}>
              <option value="">All Stages</option>
              <option value="WARP">Warping</option>
              <option value="REBEAM">Rebeam</option>
              <option value="WEFT">Weaving (Weft)</option>
            </select>
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr>
              <th>Date</th><th>PO No</th><th>Stage</th><th>Yarn</th>
              <th>Lot No</th><th>Planned kg</th><th>Actual kg</th>
              <th>BOM kg</th><th>Variance kg</th><th>Var%</th><th></th>
            </tr></thead>
            <tbody>
              {filtered.length ? filtered.map(r => {
                const varKg  = parseFloat(r.variance_kg)  || null
                const varPct = parseFloat(r.variance_pct) || null
                const varColor = varKg === null ? 'var(--txt3)'
                  : varKg > 0 ? 'var(--red2)' : 'var(--green2)'
                return (
                  <tr key={r.txn_id}>
                    <td style={{ fontSize:11, color:'var(--txt3)', whiteSpace:'nowrap' }}>
                      {r.txn_date?.slice(0,10) || '—'}
                    </td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:11, color:'var(--indigo2)' }}>
                      {r.po_no || '—'}
                    </td>
                    <td>
                      <span style={{
                        fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:10,
                        background: r.stage==='WARP' ? '#e0f2fe'
                          : r.stage==='REBEAM' ? '#f3e8ff' : '#ccfbf1',
                        color: STAGE_COLOR[r.stage] || 'var(--txt3)'
                      }}>
                        {r.stage || r.consume_type || '—'}
                      </span>
                    </td>
                    <td style={{ fontSize:11 }}>{r.yarn_count} {r.yarn_type}</td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.lot_no || '—'}</td>
                    <td className="mono" style={{ color:'var(--txt3)' }}>
                      {r.planned_kg ? fmt(r.planned_kg,2) : '—'}
                    </td>
                    <td className="mono" style={{ fontWeight:600 }}>
                      {r.actual_kg ? fmt(r.actual_kg,2) : '—'}
                    </td>
                    <td className="mono" style={{ color:'var(--txt3)' }}>
                      {r.bom_kg ? fmt(r.bom_kg,2) : '—'}
                    </td>
                    <td className="mono" style={{ color:varColor, fontWeight: varKg!==null ? 600 : 400 }}>
                      {varKg !== null ? `${varKg > 0 ? '+' : ''}${fmt(varKg,2)}` : '—'}
                    </td>
                    <td className="mono" style={{ color:varColor }}>
                      {varPct !== null ? `${varPct > 0 ? '+' : ''}${varPct}%` : '—'}
                    </td>
                    <td><DelBtn onClick={() => setDel(r)} /></td>
                  </tr>
                )
              }) : <EmptyRow cols={11} msg="No consumption records yet" />}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal open={!!del} title="Delete Record"
        msg={`Delete consumption record for lot ${del?.lot_no}?`}
        onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Variance Tab ─────────────────────────────────────────────────────────────
function VarianceTab({ showAlert }) {
  const [rows, setRows]   = useState([])
  const [poInput, setPoInput] = useState('')
  const [poId, setPoId]   = useState('')
  const [orders, setOrders] = useState([])

  useEffect(() => {
    api('GET', '/planning/orders').then(d => d?.rows && setOrders(d.rows))
    loadVariance()
  }, [])

  function loadVariance(pid) {
    const url = pid ? `/reports/yarn_variance?po_id=${pid}` : '/reports/yarn_variance'
    api('GET', url).then(d => d?.rows && setRows(d.rows))
  }

  function handlePoChange(id) {
    setPoId(id)
    loadVariance(id || undefined)
  }

  const totalBom    = rows.reduce((s,r)=>s+(parseFloat(r.total_bom_kg)||0),0)
  const totalActual = rows.reduce((s,r)=>s+(parseFloat(r.total_actual_kg)||0),0)
  const totalVar    = totalActual - totalBom
  const totalVarPct = totalBom > 0 ? (totalVar/totalBom*100).toFixed(2) : null

  return (
    <>
      {/* Filter */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-hd">
          <div className="card-title">BOM vs Actual Variance</div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <select value={poId} onChange={e => handlePoChange(e.target.value)}
              style={{ fontSize:12, padding:'4px 8px', borderRadius:6, minWidth:200,
                border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt)' }}>
              <option value="">All Orders</option>
              {orders.map(o => (
                <option key={o.po_id} value={o.po_id}>{o.po_no} — {o.customer_name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary row */}
        {rows.length > 0 && (
          <div style={{ display:'flex', gap:20, padding:'12px 18px',
            background:'var(--surf2)', borderBottom:'1px solid var(--brd)' }}>
            {[
              ['BOM Expected', fmt(totalBom,2)+' kg', 'var(--txt2)'],
              ['Actual Used',  fmt(totalActual,2)+' kg', 'var(--txt)'],
              ['Variance',
                `${totalVar>0?'+':''}${fmt(totalVar,2)} kg`,
                totalVar > 0 ? 'var(--red2)' : 'var(--green2)'],
              ['Variance %',
                totalVarPct !== null ? `${totalVar>0?'+':''}${totalVarPct}%` : '—',
                totalVar > 0 ? 'var(--red2)' : 'var(--green2)'],
            ].map(([lbl,val,color]) => (
              <div key={lbl}>
                <div style={{fontSize:10,color:'var(--txt3)',textTransform:'uppercase',letterSpacing:.8}}>{lbl}</div>
                <div style={{fontSize:15,fontWeight:700,fontFamily:'var(--mono)',color}}>{val}</div>
              </div>
            ))}
          </div>
        )}

        <div className="card-body table-wrap">
          <table>
            <thead><tr>
              <th>PO No</th><th>Stage</th><th>Yarn</th><th>Lot No</th>
              <th>Planned kg</th><th>Actual kg</th><th>Variance kg</th><th>Var %</th><th>Rating</th>
            </tr></thead>
            <tbody>
              {rows.length ? rows.map((r, i) => {
                const varKg  = parseFloat(r.total_variance_kg) || 0
                const varPct = parseFloat(r.variance_pct)      || 0
                const good   = varKg <= 0
                const color  = good ? 'var(--green2)' : 'var(--red2)'
                const stageLabel = r.stage_label || r.stage || ''
                const isWarp = stageLabel.includes('Warp') || stageLabel==='WARP'
                const rating = varPct === 0 ? '✓ On target'
                  : good
                    ? isWarp
                      ? `✓ Loss saved ${fmt(Math.abs(varKg),2)} kg`
                      : `✓ Saved ${fmt(Math.abs(varKg),2)} kg`
                    : isWarp
                      ? `⚠ Warp loss ${fmt(varKg,2)} kg`
                      : `⚠ Over by ${fmt(varKg,2)} kg`
                return (
                  <tr key={i}>
                    <td style={{ fontFamily:'var(--mono)', fontSize:11, color:'var(--indigo2)' }}>
                      {r.po_no}
                    </td>
                    <td>
                      {(() => {
                        const s = r.stage_label || r.stage || r.consume_type || '—'
                        const bg = s==='Warping'||s==='WARP'   ? '#e0f2fe'
                                 : s==='Rebeam' ||s==='REBEAM' ? '#f3e8ff'
                                 : '#ccfbf1'
                        const cl = s==='Warping'||s==='WARP'   ? '#0284c7'
                                 : s==='Rebeam' ||s==='REBEAM' ? '#7c3aed'
                                 : '#0d9488'
                        return (
                          <span style={{ fontSize:10, fontWeight:600, padding:'2px 7px',
                            borderRadius:10, background:bg, color:cl }}>
                            {s}
                          </span>
                        )
                      })()}
                    </td>
                    <td style={{ fontSize:11 }}>{r.yarn_count} {r.yarn_name}</td>
                    <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.lot_no || '—'}</td>
                    <td className="mono" style={{ color:'var(--txt3)' }}>
                      {parseFloat(r.total_bom_kg) ? fmt(r.total_bom_kg,2) : '—'}
                    </td>
                    <td className="mono" style={{ fontWeight:600 }}>{fmt(r.total_actual_kg,2)}</td>
                    <td className="mono" style={{ color, fontWeight:600 }}>
                      {varKg !== 0 ? `${varKg>0?'+':''}${fmt(varKg,2)}` : '0.00'}
                    </td>
                    <td className="mono" style={{ color }}>
                      {varPct !== 0 ? `${varPct>0?'+':''}${varPct}%` : '—'}
                    </td>
                    <td style={{ fontSize:11, color, fontWeight:600 }}>{rating}</td>
                  </tr>
                )
              }) : <EmptyRow cols={9} msg="No variance data — consumption records needed" />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ─── Lot Tracking Tab ─────────────────────────────────────────────────────────
function TrackingTab({ showAlert }) {
  const [lotNo, setLotNo]   = useState('')
  const [data, setData]     = useState(null)
  const [loading, setLoading] = useState(false)

  async function search() {
    if (!lotNo.trim()) return showAlert('Enter a lot number', 'e')
    setLoading(true); setData(null)
    const d = await api('GET', `/yarn/tracking?lot_no=${encodeURIComponent(lotNo.trim())}`)
    setLoading(false)
    if (d?.error) return showAlert(d.error, 'e')
    setData(d)
  }

  const s = data?.summary

  return (
    <>
      {/* Search bar */}
      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-hd">
          <div className="card-title">Lot Traceability</div>
        </div>
        <div className="card-body">
          <div style={{ display:'flex', gap:8 }}>
            <input
              value={lotNo}
              onChange={e => setLotNo(e.target.value)}
              onKeyDown={e => e.key==='Enter' && search()}
              placeholder="Enter lot number e.g. LOT-75D-2026-A"
              style={{ flex:1 }}
            />
            <button className="btn btnp" onClick={search} disabled={loading}>
              {loading ? 'Searching…' : '🔍 Trace'}
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {data && (
        <>
          {/* Stock card */}
          {data.stock && (
            <div className="card" style={{ marginBottom:12 }}>
              <div className="card-hd" style={{ background:'var(--indigo-bg)' }}>
                <div className="card-title" style={{ color:'var(--indigo2)' }}>
                  📦 {data.lot_no}
                </div>
                <span style={{ fontSize:11, color:'var(--txt3)' }}>
                  {data.stock.yarn_count} {data.stock.yarn_type}
                </span>
              </div>
              <div className="card-body">
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:16 }}>
                  {[
                    ['Received',  fmt(s?.received_kg,1)+' kg',  'var(--txt)'],
                    ['Balance',   fmt(s?.balance_kg,1)+' kg',   'var(--txt)'],
                    ['Reserved',  fmt(s?.reserved_kg,1)+' kg',  'var(--amber2)'],
                    ['Consumed',  fmt(s?.consumed_kg,1)+' kg',  'var(--sky2)'],
                  ].map(([lbl,val,color]) => (
                    <div key={lbl}>
                      <div style={{fontSize:10,color:'var(--txt3)'}}>{lbl}</div>
                      <div style={{fontSize:16,fontWeight:700,fontFamily:'var(--mono)',color}}>{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!data.stock && (
            <div className="alert alert-w">Lot {data.lot_no} not found in stock records</div>
          )}

          {/* Orders using this lot */}
          {data.subfos?.length > 0 && (
            <div className="card" style={{ marginBottom:12 }}>
              <div className="card-hd">
                <div className="card-title">Orders Using This Lot ({s?.orders_count})</div>
              </div>
              <div className="card-body table-wrap">
                <table>
                  <thead><tr><th>Sub FO</th><th>PO No</th><th>Customer</th><th>Planned m</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.subfos.map((r, i) => (
                      <tr key={i}>
                        <td style={{ fontFamily:'var(--mono)', color:'var(--indigo2)' }}>{r.subfo_no}</td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.po_no}</td>
                        <td style={{ fontSize:11 }}>{r.customer_name || '—'}</td>
                        <td className="mono">{fmt(r.planned_metres,0)} m</td>
                        <td style={{ fontSize:11, color:'var(--green2)' }}>{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Warp lots */}
          {data.warp_lots?.length > 0 && (
            <div className="card" style={{ marginBottom:12 }}>
              <div className="card-hd">
                <div className="card-title">Warp Lots ({s?.warp_lots_count})</div>
              </div>
              <div className="card-body table-wrap">
                <table>
                  <thead><tr><th>Lot No</th><th>PO</th><th>Beam Code</th><th>Net kg</th><th>Loss kg</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.warp_lots.map((r, i) => (
                      <tr key={i}>
                        <td style={{ fontFamily:'var(--mono)', color:'var(--sky2)' }}>{r.lot_no}</td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.po_no}</td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.beam_code || '—'}</td>
                        <td className="mono">{r.net_weight_kg ? fmt(r.net_weight_kg,2) : '—'}</td>
                        <td className="mono" style={{ color:'var(--amber2)' }}>
                          {r.warping_loss_kg ? fmt(r.warping_loss_kg,2) : '—'}
                        </td>
                        <td style={{ fontSize:11 }}>{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Rolls using as weft */}
          {data.rolls_as_weft?.length > 0 && (
            <div className="card" style={{ marginBottom:12 }}>
              <div className="card-hd">
                <div className="card-title">Rolls (Used as Weft — {s?.rolls_as_weft_count})</div>
              </div>
              <div className="card-body table-wrap">
                <table>
                  <thead><tr><th>Roll No</th><th>PO</th><th>Loom</th><th>Metres</th><th>Weft kg</th><th>Date</th></tr></thead>
                  <tbody>
                    {data.rolls_as_weft.map((r, i) => (
                      <tr key={i}>
                        <td style={{ fontFamily:'var(--mono)', color:'var(--teal2)' }}>{r.roll_no}</td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.po_no}</td>
                        <td style={{ fontSize:11 }}>{r.loom_no || '—'}</td>
                        <td className="mono">{fmt(r.roll_metres,1)} m</td>
                        <td className="mono" style={{ color:'var(--sky2)' }}>
                          {r.weft_kg_used ? fmt(r.weft_kg_used,3) : '—'}
                        </td>
                        <td style={{ fontSize:11 }}>{r.cut_date?.slice(0,10) || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Consumption detail */}
          {data.consumption?.length > 0 && (
            <div className="card" style={{ marginBottom:12 }}>
              <div className="card-hd">
                <div className="card-title">Consumption History</div>
              </div>
              <div className="card-body table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Stage</th><th>PO</th><th>Planned kg</th><th>Actual kg</th><th>Variance</th></tr></thead>
                  <tbody>
                    {data.consumption.map((r, i) => {
                      const vk = parseFloat(r.variance_kg)
                      return (
                        <tr key={i}>
                          <td style={{ fontSize:11 }}>{r.txn_date?.slice(0,10)}</td>
                          <td style={{ fontSize:11 }}>{r.stage || r.consume_type}</td>
                          <td style={{ fontFamily:'var(--mono)', fontSize:11 }}>{r.po_no}</td>
                          <td className="mono">{r.planned_kg ? fmt(r.planned_kg,2) : '—'}</td>
                          <td className="mono" style={{ fontWeight:600 }}>{fmt(r.actual_kg,2)}</td>
                          <td className="mono" style={{ color: vk>0 ? 'var(--red2)' : 'var(--green2)' }}>
                            {r.variance_kg ? `${vk>0?'+':''}${fmt(r.variance_kg,2)}` : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!data.stock && !data.subfos?.length && !data.warp_lots?.length && (
            <div className="alert alert-w">No records found for lot {data.lot_no}</div>
          )}
        </>
      )}
    </>
  )
}

// ─── Odoo WIP Stock Tab ───────────────────────────────────────────────────────
function OdooWipTab({ showAlert, syncInfo, onSync, syncing }) {
  const [gfRows,   setGfRows]   = useState([])
  const [wipRows,  setWipRows]  = useState([])
  const [weavRows, setWeavRows] = useState([])
  const [activeTab, setActiveTab] = useState('warp_wip')

  const load = () => {
    api('GET', '/odoo/stock_upload?location=GF')
      .then(d => d?.rows && setGfRows(d.rows))
    api('GET', '/odoo/stock_upload?location=WARP_WIP')
      .then(d => d?.rows && setWipRows(d.rows))
    api('GET', '/odoo/stock_upload?location=WEAVE_WIP')
      .then(d => d?.rows && setWeavRows(d.rows))
  }

  useEffect(() => { load() }, [])
  useEffect(() => { if (syncInfo) load() }, [syncInfo])
  const locationTabs = [
    ['gf',       'GF Yarn Stock',  gfRows,   'var(--indigo2)'],
    ['warp_wip', 'Warping WIP',    wipRows,  'var(--sky2)'],
    ['weave_wip','Weaving WIP',    weavRows, 'var(--teal2)'],
  ]

  const activeRows = activeTab === 'gf' ? gfRows
    : activeTab === 'warp_wip' ? wipRows : weavRows

  const activeLocType = activeTab === 'gf' ? 'GF'
    : activeTab === 'warp_wip' ? 'WARP_WIP' : 'WEAVE_WIP'

  const activeColor = locationTabs.find(t => t[0] === activeTab)?.[3] || 'var(--txt)'

  const totalKg = activeRows.reduce((s,r) => s+(parseFloat(r.qty_kg)||0), 0)

  return (
    <>
      {/* Info banner */}
      <div style={{ padding:'8px 14px', marginBottom:12,
        background:'var(--surf2)', borderRadius:8, border:'1px solid var(--brd)',
        fontSize:11, color:'var(--txt3)' }}>
        WIP stock synced from Odoo · Use the <strong>Sync from Odoo</strong> button in the page header
        {syncInfo && (
          <span style={{ marginLeft:10, color:'var(--green2)', fontWeight:600 }}>
            ✓ Last sync: {syncInfo.synced_at?.slice(0,16)} · WIP lots: {syncInfo.wip_synced}
          </span>
        )}
      </div>

      {/* Location selector + upload */}
      <div style={{ display:'flex', gap:10, marginBottom:16, flexWrap:'wrap' }}>
        {locationTabs.map(([key, label, rows, color]) => (
          <div key={key} onClick={() => setActiveTab(key)} style={{
            padding:'10px 18px', borderRadius:8, cursor:'pointer',
            background:'var(--surf)', border:`2px solid ${activeTab===key ? color : 'var(--brd)'}`,
            minWidth:160,
          }}>
            <div style={{ fontSize:10, color:'var(--txt3)', textTransform:'uppercase', letterSpacing:.8 }}>
              {label}
            </div>
            <div style={{ fontSize:18, fontWeight:700, fontFamily:'var(--mono)', color, marginTop:2 }}>
              {fmt(rows.reduce((s,r)=>s+(parseFloat(r.qty_kg)||0),0), 1)} kg
            </div>
            <div style={{ fontSize:10, color:'var(--txt3)', marginTop:2 }}>
              {rows.length} lots
            </div>
          </div>
        ))}
      </div>

      {/* Active location card */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title" style={{ color: activeColor }}>
            {locationTabs.find(t=>t[0]===activeTab)?.[1]} — {activeRows.length} lots · {fmt(totalKg,1)} kg
          </div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <span style={{ fontSize:11, color:'var(--txt3)' }}>
              {syncInfo ? `Last sync: ${syncInfo.synced_at?.slice(0,16)}` : 'Not synced yet'}
            </span>
            <button className="btn btng btn-sm" onClick={load}>↺</button>
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr>
              <th>Lot No</th><th>Product</th><th>On Hand kg</th><th>Location</th><th>Synced At</th>
            </tr></thead>
            <tbody>
              {activeRows.length ? activeRows.map((r,i) => (
                <tr key={i}>
                  <td style={{ fontFamily:'var(--mono)', fontWeight:700,
                    color: activeColor, whiteSpace:'nowrap' }}>
                    {r.lot_no}
                  </td>
                  <td style={{ fontSize:11 }}>
                    {(r.product_name && r.product_name !== 'null' && r.product_name !== '')
                      ? r.product_name
                      : (r.yarn_count && r.yarn_count !== 'null')
                        ? `${r.yarn_count} ${r.yarn_type || ''}`.trim()
                        : <span style={{ color:'var(--txt3)' }}>—</span>}
                  </td>
                  <td className="mono" style={{ fontWeight:600 }}>
                    {fmt(r.qty_kg, 3)} kg
                  </td>
                  <td style={{ fontSize:11, color:'var(--txt3)' }}>
                    {r.location_type || '—'}
                  </td>
                  <td style={{ fontSize:11, color:'var(--txt3)' }}>
                    {r.uploaded_at?.slice(0,16) || '—'}
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign:'center', padding:32,
                  color:'var(--txt3)', fontSize:12 }}>
                  No data — click "Sync from Odoo" to fetch live stock
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}  

// ─── Stage Loss Tab ───────────────────────────────────────────────────────────
function StageLossTab({ showAlert }) {
  const [rows,    setRows]    = useState([])
  const [orders,  setOrders]  = useState([])
  const [poId,    setPoId]    = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api('GET', '/planning/orders').then(d => d?.rows && setOrders(d.rows))
    load()
  }, [])

  function load(pid) {
    setLoading(true)
    const url = pid ? `/reports/stage_losses?po_id=${pid}` : '/reports/stage_losses'
    api('GET', url)
      .then(d => setRows(d?.rows ?? []))
      .finally(() => setLoading(false))
  }

  function handlePoChange(id) {
    setPoId(id)
    load(id || undefined)
  }

  const lossColor = pct =>
    !pct      ? 'var(--txt3)'  :
    pct < 1   ? 'var(--green2)':
    pct < 2.5 ? 'var(--amber2)':
    'var(--red2)'

  const effColor = pct =>
    pct >= 97 ? 'var(--green2)':
    pct >= 94 ? 'var(--amber2)':
    'var(--red2)'

  // Summary totals across all shown orders
  const totals = rows.reduce((acc, r) => ({
    warp_planned:   acc.warp_planned   + (parseFloat(r.warp_planned_kg)  || 0),
    warp_loss:      acc.warp_loss      + (parseFloat(r.warp_loss_kg)     || 0),
    rebeam_input:   acc.rebeam_input   + (parseFloat(r.rebeam_input_kg)  || 0),
    rebeam_loss:    acc.rebeam_loss    + (parseFloat(r.rebeam_loss_kg)   || 0),
    weave_input:    acc.weave_input    + (parseFloat(r.weave_input_kg)   || 0),
    weave_loss:     acc.weave_loss     + (parseFloat(r.weave_loss_kg)    || 0),
    total_input:    acc.total_input    + (parseFloat(r.total_input_kg)   || 0),
    total_loss:     acc.total_loss     + (parseFloat(r.total_loss_kg)    || 0),
    total_output:   acc.total_output   + (parseFloat(r.total_output_kg)  || 0),
  }), {
    warp_planned:0, warp_loss:0, rebeam_input:0, rebeam_loss:0,
    weave_input:0, weave_loss:0, total_input:0, total_loss:0, total_output:0
  })

  return (
    <>
      {/* Filter */}
      <div style={{ display:'flex', gap:8, marginBottom:16, alignItems:'center' }}>
        <select value={poId} onChange={e => handlePoChange(e.target.value)}
          style={{ fontSize:12, padding:'4px 8px', borderRadius:6, minWidth:220,
            border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt)' }}>
          <option value="">All Orders</option>
          {orders.map(o => (
            <option key={o.po_id} value={o.po_id}>
              {o.po_no} — {o.customer_name}
            </option>
          ))}
        </select>
        <button className="btn btng btn-sm" onClick={() => load(poId||undefined)}>↺</button>
      </div>

      {/* Summary KPI strip */}
      {rows.length > 0 && (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginBottom:16 }}>
          {[
            ['Total Yarn Input',  fmt(totals.total_input,1)+' kg',  'var(--txt)'],
            ['Total Loss',        fmt(totals.total_loss,1)+' kg',   totals.total_input>0 ? lossColor(totals.total_loss/totals.total_input*100) : 'var(--txt3)'],
            ['Fabric Output',     fmt(totals.total_output,1)+' kg', 'var(--green2)'],
            ['Avg Efficiency',    totals.total_input>0 ? fmt(totals.total_output/totals.total_input*100,1)+'%' : '—',
              totals.total_input>0 ? effColor(totals.total_output/totals.total_input*100) : 'var(--txt3)'],
          ].map(([lbl,val,color]) => (
            <div key={lbl} style={{ background:'var(--surf2)', border:'1px solid var(--brd)',
              borderRadius:8, padding:'10px 14px' }}>
              <div style={{ fontSize:10, color:'var(--txt3)', textTransform:'uppercase', letterSpacing:.8 }}>{lbl}</div>
              <div style={{ fontSize:20, fontWeight:700, color, fontFamily:'var(--mono)', marginTop:4 }}>{val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Main table */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Stage-wise Loss Report ({rows.length} orders)</div>
        </div>
        <div className="card-body table-wrap">
          {loading
            ? <div style={{ padding:24, color:'var(--txt3)', fontSize:13 }}>Loading…</div>
            : (
              <table>
                <thead>
                  <tr>
                    <th rowSpan={2} style={{ verticalAlign:'bottom' }}>PO No</th>
                    <th rowSpan={2} style={{ verticalAlign:'bottom' }}>Customer</th>
                    <th rowSpan={2} style={{ verticalAlign:'bottom' }}>Spec</th>
                    <th rowSpan={2} style={{ verticalAlign:'bottom' }}>Qty (m)</th>
                    {/* Warping */}
                    <th colSpan={3} style={{ textAlign:'center', background:'#e0f2fe22',
                      color:'var(--sky2)', borderBottom:'2px solid var(--sky2)', fontSize:10 }}>
                      WARPING
                    </th>
                    {/* Rebeam */}
                    <th colSpan={3} style={{ textAlign:'center', background:'#f3e8ff22',
                      color:'var(--purple2)', borderBottom:'2px solid var(--purple2)', fontSize:10 }}>
                      REBEAM
                    </th>
                    {/* Weaving */}
                    <th colSpan={3} style={{ textAlign:'center', background:'#ccfbf122',
                      color:'var(--teal2)', borderBottom:'2px solid var(--teal2)', fontSize:10 }}>
                      WEAVING
                    </th>
                    {/* Total */}
                    <th colSpan={3} style={{ textAlign:'center', background:'var(--surf2)',
                      fontSize:10 }}>
                      TOTAL
                    </th>
                  </tr>
                  <tr>
                    <th style={{ fontSize:10, color:'var(--sky2)' }}>Planned</th>
                    <th style={{ fontSize:10, color:'var(--sky2)' }}>Loss kg</th>
                    <th style={{ fontSize:10, color:'var(--sky2)' }}>Loss%</th>
                    <th style={{ fontSize:10, color:'var(--purple2)' }}>Input</th>
                    <th style={{ fontSize:10, color:'var(--purple2)' }}>Loss kg</th>
                    <th style={{ fontSize:10, color:'var(--purple2)' }}>Loss%</th>
                    <th style={{ fontSize:10, color:'var(--teal2)' }}>Input</th>
                    <th style={{ fontSize:10, color:'var(--teal2)' }}>Loss kg</th>
                    <th style={{ fontSize:10, color:'var(--teal2)' }}>Loss%</th>
                    <th style={{ fontSize:10 }}>Loss kg</th>
                    <th style={{ fontSize:10 }}>Loss%</th>
                    <th style={{ fontSize:10, color:'var(--green2)' }}>Efficiency</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? rows.map((r,i) => (
                    <tr key={i}>
                      <td style={{ fontFamily:'var(--mono)', color:'var(--indigo2)', fontWeight:700 }}>
                        {r.po_no}
                      </td>
                      <td style={{ fontSize:11 }}>{r.customer_name||'—'}</td>
                      <td style={{ fontSize:11, color:'var(--txt3)' }}>{r.spec_name||'—'}</td>
                      <td className="mono">{fmt(r.order_qty,0)}</td>

                      {/* Warping */}
                      <td className="mono" style={{ color:'var(--txt3)' }}>
                        {r.warp_planned_kg ? fmt(r.warp_planned_kg,2) : '—'}
                      </td>
                      <td className="mono" style={{ color: lossColor(r.warp_loss_pct) }}>
                        {r.warp_loss_kg ? fmt(r.warp_loss_kg,3) : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(r.warp_loss_pct), fontWeight:700 }}>
                        {r.warp_loss_pct ? fmt(r.warp_loss_pct,2)+'%' : '—'}
                      </td>

                      {/* Rebeam */}
                      <td className="mono" style={{ color:'var(--txt3)' }}>
                        {r.rebeam_input_kg ? fmt(r.rebeam_input_kg,2) : '—'}
                      </td>
                      <td className="mono" style={{ color: lossColor(r.rebeam_loss_pct) }}>
                        {r.rebeam_loss_kg ? fmt(r.rebeam_loss_kg,3) : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(r.rebeam_loss_pct), fontWeight:700 }}>
                        {r.rebeam_loss_pct ? fmt(r.rebeam_loss_pct,2)+'%' : '—'}
                      </td>

                      {/* Weaving */}
                      <td className="mono" style={{ color:'var(--txt3)' }}>
                        {r.weave_input_kg ? fmt(r.weave_input_kg,2) : '—'}
                      </td>
                      <td className="mono" style={{ color: r.weaving_started ? lossColor(r.weave_loss_pct) : 'var(--txt3)' }}>
                        {r.weaving_started ? (r.weave_loss_kg ? fmt(r.weave_loss_kg,3) : '0.000') : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', fontWeight:700,
                        color: r.weaving_started ? lossColor(r.weave_loss_pct) : 'var(--amber2)' }}>
                        {r.weaving_started
                          ? (r.weave_loss_pct ? fmt(r.weave_loss_pct,2)+'%' : '0%')
                          : '⏳ Running'}
                      </td>

                      {/* Total */}
                      <td className="mono" style={{ color: lossColor(r.total_loss_pct), fontWeight:600 }}>
                        {r.total_loss_kg ? fmt(r.total_loss_kg,3) : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(r.total_loss_pct), fontWeight:700 }}>
                        {r.total_loss_pct ? fmt(r.total_loss_pct,2)+'%' : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', fontWeight:700,
                        color: r.efficiency_pct != null ? effColor(r.efficiency_pct) : 'var(--amber2)' }}>
                        {r.efficiency_pct != null
                          ? fmt(r.efficiency_pct,1)+'%'
                          : '⏳ Weaving'}
                      </td>
                      
                    </tr>
                  )) : (
                    <tr><td colSpan={16} style={{ textAlign:'center', padding:32,
                      color:'var(--txt3)', fontSize:12 }}>
                      No data yet — complete warp production and rebeam entries first
                    </td></tr>
                  )}
                </tbody>

                {/* Totals footer */}
                {rows.length > 1 && (
                  <tfoot>
                    <tr style={{ background:'var(--surf2)', fontWeight:700 }}>
                      <td colSpan={4} style={{ fontSize:11, color:'var(--txt2)', paddingRight:12, textAlign:'right' }}>
                        TOTAL ({rows.length} orders)
                      </td>
                      <td className="mono" style={{ color:'var(--txt3)', fontSize:11 }}>
                        {fmt(totals.warp_planned,1)}
                      </td>
                      <td className="mono" style={{ color: lossColor(totals.warp_planned>0?totals.warp_loss/totals.warp_planned*100:0) }}>
                        {fmt(totals.warp_loss,2)}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(totals.warp_planned>0?totals.warp_loss/totals.warp_planned*100:0) }}>
                        {totals.warp_planned>0 ? fmt(totals.warp_loss/totals.warp_planned*100,2)+'%' : '—'}
                      </td>
                      <td className="mono" style={{ color:'var(--txt3)', fontSize:11 }}>
                        {fmt(totals.rebeam_input,1)}
                      </td>
                      <td className="mono" style={{ color: lossColor(totals.rebeam_input>0?totals.rebeam_loss/totals.rebeam_input*100:0) }}>
                        {fmt(totals.rebeam_loss,2)}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(totals.rebeam_input>0?totals.rebeam_loss/totals.rebeam_input*100:0) }}>
                        {totals.rebeam_input>0 ? fmt(totals.rebeam_loss/totals.rebeam_input*100,2)+'%' : '—'}
                      </td>
                      <td className="mono" style={{ color:'var(--txt3)', fontSize:11 }}>
                        {fmt(totals.weave_input,1)}
                      </td>
                      <td className="mono" style={{ color: lossColor(totals.weave_input>0?totals.weave_loss/totals.weave_input*100:0) }}>
                        {fmt(totals.weave_loss,2)}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(totals.weave_input>0?totals.weave_loss/totals.weave_input*100:0) }}>
                        {totals.weave_input>0 ? fmt(totals.weave_loss/totals.weave_input*100,2)+'%' : '—'}
                      </td>
                      <td className="mono" style={{ color: lossColor(totals.total_input>0?totals.total_loss/totals.total_input*100:0), fontWeight:700 }}>
                        {fmt(totals.total_loss,2)}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: lossColor(totals.total_input>0?totals.total_loss/totals.total_input*100:0), fontWeight:700 }}>
                        {totals.total_input>0 ? fmt(totals.total_loss/totals.total_input*100,2)+'%' : '—'}
                      </td>
                      <td style={{ fontFamily:'var(--mono)', color: effColor(totals.total_input>0?totals.total_output/totals.total_input*100:0), fontWeight:700 }}>
                        {totals.total_input>0 ? fmt(totals.total_output/totals.total_input*100,1)+'%' : '—'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
        </div>
      </div>
    </>
  )
}  

