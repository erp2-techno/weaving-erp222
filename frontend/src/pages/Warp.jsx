import { useState, useEffect, useRef, Component } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'
import { Tabs, Fw, Sel, LotChip, EmptyRow, StatusPill, EditBtn, DelBtn, EditModal, ConfirmModal } from '../components/UI.jsx'

import jsQR from 'jsqr'

function QrScanButton({ onScan, showAlert }) {
  const [open, setOpen]     = useState(false)
  const [status, setStatus] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const videoRef  = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef    = useRef(null)
  const aliveRef  = useRef(false)

  function stop() {
    aliveRef.current = false
    if (rafRef.current)    { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null }
    setOpen(false); setStatus(''); setErrMsg('')
  }

  async function start() {
    setOpen(true); setStatus('loading'); setErrMsg('')
    aliveRef.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
      })
      if (!aliveRef.current) { stream.getTracks().forEach(t => t.stop()); return }
      streamRef.current = stream
      await new Promise(r => setTimeout(r, 150))
      const video = videoRef.current
      if (!video) throw new Error('Camera view not ready')
      video.srcObject = stream
      await video.play()
      setStatus('scanning')
      const canvas = canvasRef.current
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      function tick() {
        if (!aliveRef.current) return
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth || 640; canvas.height = video.videoHeight || 480
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const img    = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (result?.data) {
            const text = result.data.trim(); stop()
            try { const p = JSON.parse(text); onScan(p.code || p.beam_code || p.lot_no || text) }
            catch { onScan(text) }
            return
          }
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch (e) {
      if (!aliveRef.current) return
      let msg = 'Camera failed — type code manually'
      if (e.name === 'NotAllowedError')  msg = 'Camera permission denied'
      else if (e.name === 'NotFoundError') msg = 'No camera found'
      setStatus('error'); setErrMsg(msg); showAlert(msg, 'e')
    }
  }

  useEffect(() => () => stop(), [])

  return (
    <div style={{ display:'inline-block', verticalAlign:'top' }}>
      <button
        className={`btn btn-sm ${open ? 'btnr' : 'btng'}`}
        onClick={() => open ? stop() : start()}
        title={open ? 'Close camera' : 'Scan QR with camera'}
        style={{ whiteSpace:'nowrap' }}
      >
        {open ? '⏹' : '📷'}
      </button>

      {open && (
        <div style={{
          position:'fixed', inset:0, background:'rgba(0,0,0,0.92)', zIndex:9999,
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:16,
        }}>
          <button onClick={stop} style={{
            position:'absolute', top:16, right:16, background:'rgba(255,255,255,0.15)',
            border:'none', color:'#fff', fontSize:22, width:44, height:44, borderRadius:'50%', cursor:'pointer',
          }}>✕</button>
          <div style={{ color:'#fff', fontSize:14, fontWeight:600 }}>
            {status === 'loading' && '⏳ Starting camera...'}
            {status === 'scanning' && '🎯 Point camera at QR code'}
            {status === 'error' && '⚠ Scanner error'}
          </div>
          <div style={{ position:'relative', width:300, height:300, borderRadius:14, overflow:'hidden', background:'#000' }}>
            <video ref={videoRef} style={{ width:'100%', height:'100%', objectFit:'cover' }} autoPlay muted playsInline />
            <canvas ref={canvasRef} style={{ display:'none' }} />
            {status === 'scanning' && (
              <div style={{ position:'absolute', inset:0, pointerEvents:'none' }}>
                {[
                  { top:16, left:16, borderTop:'3px solid #4ade80', borderLeft:'3px solid #4ade80' },
                  { top:16, right:16, borderTop:'3px solid #4ade80', borderRight:'3px solid #4ade80' },
                  { bottom:16, left:16, borderBottom:'3px solid #4ade80', borderLeft:'3px solid #4ade80' },
                  { bottom:16, right:16, borderBottom:'3px solid #4ade80', borderRight:'3px solid #4ade80' },
                ].map((s,i) => <div key={i} style={{ position:'absolute', width:28, height:28, ...s }} />)}
                <div style={{ position:'absolute', left:16, right:16, height:2,
                  background:'linear-gradient(90deg,transparent,#4ade80,transparent)',
                  animation:'qrscanline 1.8s ease-in-out infinite' }} />
              </div>
            )}
          </div>
          {status === 'error' && errMsg && (
            <div style={{ color:'#f87171', fontSize:13, textAlign:'center', maxWidth:280 }}>{errMsg}</div>
          )}
          <button onClick={stop} style={{
            padding:'10px 28px', borderRadius:8, background:'rgba(255,255,255,0.15)',
            border:'1px solid rgba(255,255,255,0.3)', color:'#fff', fontSize:13, cursor:'pointer',
          }}>Cancel</button>
          <style>{`@keyframes qrscanline{0%{top:16px}50%{top:calc(100% - 16px)}100%{top:16px}}`}</style>
        </div>
      )}
    </div>
  )
}

// ─── Error Boundary ───────────────────────────────────────────────────────────
class TabBoundary extends Component {
  state = { err: null }
  static getDerivedStateFromError(e) { return { err: e } }
  componentDidCatch(e, info) { console.error('Tab error:', e, info) }
  render() {
    if (this.state.err) return (
      <div style={{ padding:24, color:'var(--red2)', background:'var(--red-bg)', border:'1px solid var(--red-brd)', borderRadius:8, margin:12, fontSize:13 }}>
        ⚠ Tab failed — <strong>{this.state.err.message}</strong>
        <button style={{ marginLeft:12, padding:'4px 12px', borderRadius:6, border:'1px solid var(--red-brd)', background:'transparent', color:'var(--red2)', cursor:'pointer', fontSize:12 }}
          onClick={() => this.setState({ err:null })}>↺ Retry</button>
      </div>
    )
    return this.props.children
  }
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function Warp({ dd, perm, showAlert, initTab = 'warp_lots' }) {
  const [tab, setTab] = useState(initTab)
  useEffect(() => {
  if (initTab) setTab(initTab)
}, [initTab])

  const tabs = [
    ['warp_lots',    'Warp Lots'],
    ['warp_prod',    'Warp Production'],
    ['rebeam_lots',  'Weaver Beam Lots'],
    ['rebeam_entry', 'Weaver Beam Entry'],
    ['fabric_beam',  'Weaver Beams'],
  ]

  return (
  <div key={initTab}>
    <div className="pghd">
        <div>
          <div className="pgtitle">Warp Production</div>
          <div className="pgsub">Warp lots · Production entry · Weaver beam entry · Weaver beams</div>
        </div>
      </div>
      <Tabs items={tabs} active={tab} onChange={setTab} />
      {tab === 'warp_lots'    && <TabBoundary key="warp_lots">   <WarpLotsTab    showAlert={showAlert} perm={perm} /></TabBoundary>}
      {tab === 'warp_prod'    && <TabBoundary key="warp_prod">   <WarpProdTab    showAlert={showAlert} perm={perm} /></TabBoundary>}
      {tab === 'rebeam_lots'  && <TabBoundary key="rebeam_lots"> <RebeamLotsTab  showAlert={showAlert} perm={perm} /></TabBoundary>}
      {tab === 'rebeam_entry' && <TabBoundary key="rebeam_entry"><RebeamEntryTab showAlert={showAlert} perm={perm} /></TabBoundary>}
      {tab === 'fabric_beam'  && <TabBoundary key="fabric_beam"> <FabricBeamTab  showAlert={showAlert} perm={perm} /></TabBoundary>}
    </div>
  )
}

// ─── Warp Lots ────────────────────────────────────────────────────────────────
function WarpLotsTab({ showAlert, perm }) {
  const [rows, setRows]       = useState([])
  const [orders, setOrders]   = useState([])
  const [filtPo, setFiltPo]   = useState('')
  const [loading, setLoading] = useState(false)
  const [openBatches, setOpenBatches] = useState({})
  const [editLot, setEditLot] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [delLot, setDelLot]   = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const d = await api('GET', `/warp/lots${filtPo ? `?po_id=${filtPo}` : ''}`)
      setRows(d?.rows ?? [])
    } catch (e) { setRows([]) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    api('GET', '/planning/orders').then(d => setOrders(d?.rows ?? [])).catch(() => setOrders([]))
    load()
  }, [])
  useEffect(() => { load() }, [filtPo])

  const lossColor = pct => !pct ? 'var(--txt3)' : pct < 1.5 ? 'var(--green2)' : pct < 3 ? 'var(--amber2)' : 'var(--red2)'
  const toggleBatch = key => setOpenBatches(p => ({...p, [key]: !p[key]}))

  // Group by Sub FO — label uses actual Sub FO no
  const subfoKeys = [...new Set(rows.map(r => r.subfo_no || r.po_no || 'Direct'))]
  const grouped = subfoKeys.reduce((acc, key, idx) => {
    const lots = rows.filter(r => (r.subfo_no || r.po_no || 'Direct') === key)
    acc[key] = {
      label:    key,  // Sub FO no like PO-2026-0001-A
      subfo_no: key,
      po_no:    lots[0]?.po_no,
      lots,
    }
    return acc
  }, {})

  async function deleteLot() {
    if (!delLot) return
    const d = await api('DELETE', `/warp/lots/${delLot.lot_id}`)
    if (d?.error) { showAlert(d.error, 'e'); setDelLot(null); return }
    showAlert(`✓ ${delLot.lot_no} deleted — yarn stock restored`, 's')
    setDelLot(null); load()
  }

  function openEdit(lot) {
    if (lot.status === 'Consumed') {
      if (!window.confirm(`⚠ Warp lot ${lot.lot_no} is already CONSUMED in rebeam. Editing weights will NOT reverse yarn consumption or rebeam totals. Continue?`)) return
    }
    setEditLot(lot)
    setEditForm({
      beam_code:       lot.beam_code || '',
      tare_weight_kg:  lot.tare_weight_kg || '',
      gross_weight_kg: lot.gross_weight_kg || '',
      actual_ends:     lot.actual_ends || lot.planned_ends_this_beam || lot.planned_ends || '',
      actual_length_m: lot.actual_length_m || lot.planned_length_m || '',
      planned_kg:      lot.planned_kg || '',
      oil_pct_pickup:  lot.oil_pct_pickup || '',
      beam_hardness:   lot.beam_hardness || '',
      breakages:       lot.breakages || '',
      start_time:      lot.start_time ? String(lot.start_time).slice(0,16) : '',
      end_time:        lot.end_time ? String(lot.end_time).slice(0,16) : '',
      remarks:         lot.remarks || '',
    })
  }

  async function saveEdit() {
    if (!editLot) return
    const toISO = v => {
      if (!v || v.length < 10) return null
      const d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString()
    }
    const d = await api('PUT', `/warp/lots/${editLot.lot_id}/edit_production`, {
      ...editForm,
      gross_weight_kg: parseFloat(editForm.gross_weight_kg) || 0,
      tare_weight_kg:  parseFloat(editForm.tare_weight_kg) || 0,
      planned_kg:      parseFloat(editForm.planned_kg) || 0,
      actual_ends:     parseInt(editForm.actual_ends) || null,
      actual_length_m: parseFloat(editForm.actual_length_m) || null,
      oil_pct_pickup:  parseFloat(editForm.oil_pct_pickup) || null,
      beam_hardness:   parseFloat(editForm.beam_hardness) || null,
      breakages:       parseInt(editForm.breakages) || null,
      start_time:      toISO(editForm.start_time),
      end_time:        toISO(editForm.end_time),
    })
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`✓ ${editLot.lot_no} updated — Net ${d.net_weight_kg} kg`, 's')
    setEditLot(null); load()
  }

  return (
    <>
      <div className="stats s4" style={{ marginBottom:12 }}>
        <div className="stat"><div className="stat-lbl">Total</div>     <div className="stat-val">{rows.length}</div></div>
        <div className="stat"><div className="stat-lbl">Pending</div>   <div className="stat-val" style={{ color:'var(--amber2)' }}>{rows.filter(r=>r.status==='Pending').length}</div></div>
        <div className="stat"><div className="stat-lbl">Completed</div> <div className="stat-val" style={{ color:'var(--green2)' }}>{rows.filter(r=>r.status==='Completed').length}</div></div>
        <div className="stat"><div className="stat-lbl">Consumed</div>  <div className="stat-val" style={{ color:'var(--txt3)' }}>{rows.filter(r=>r.status==='Consumed').length}</div></div>
      </div>

      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-hd">
          <div className="card-title">Warp Lots — Batch Wise</div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <Sel value={filtPo} onChange={setFiltPo}
              options={orders.map(o => ({ id:o.po_id, label:o.po_no }))}
              ph="All orders" />
            <button className="btn btng btn-sm" onClick={load}>↺</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="card"><div className="card-body" style={{ padding:24, color:'var(--txt3)', fontSize:13 }}>Loading…</div></div>
      ) : Object.keys(grouped).length === 0 ? (
        <div className="card"><div className="card-body" style={{ textAlign:'center', padding:40, color:'var(--txt3)' }}>No warp lots</div></div>
      ) : Object.entries(grouped).map(([key, grp], batchIdx) => {
        const isOpen = openBatches[key] ?? (batchIdx === 0)
        const doneCount = grp.lots.filter(l => l.status === 'Completed').length
        const consumedCount = grp.lots.filter(l => l.status === 'Consumed').length
        const totalCount = grp.lots.length
        return (
          <div key={key} className="card" style={{ marginBottom:8 }}>
            <div onClick={() => toggleBatch(key)} style={{
              padding:'10px 14px', cursor:'pointer',
              display:'flex', justifyContent:'space-between', alignItems:'center',
              background:'var(--surf2)',
              borderRadius: isOpen ? '8px 8px 0 0' : 8,
              borderBottom: isOpen ? '1px solid var(--brd)' : 'none',
            }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <span style={{
                  width:26, height:26, borderRadius:'50%',
                  background:'var(--indigo2)', color:'#fff',
                  display:'inline-flex', alignItems:'center', justifyContent:'center',
                  fontSize:11, fontWeight:700,
                }}>{batchIdx + 1}</span>
                <div>
                  <div style={{ fontWeight:700, fontSize:13, color:'var(--indigo2)', fontFamily:'var(--mono)' }}>
                    {grp.label}
                  </div>
                  <div style={{ fontSize:11, color:'var(--txt3)' }}>{grp.po_no}</div>
                </div>
              </div>
              <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                <span style={{ fontSize:11, fontFamily:'var(--mono)', fontWeight:700,
                  color:'var(--txt2)', background:'var(--surf2)', border:'1px solid var(--brd)',
                  borderRadius:20, padding:'2px 10px' }}>
                  {doneCount} done · {consumedCount} consumed · {totalCount} total
                </span>
                <span style={{ fontSize:13, color:'var(--txt3)',
                  transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition:'transform .2s' }}>▾</span>
              </div>
            </div>

            {isOpen && (
              <div className="card-body table-wrap" style={{ padding:0 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Lot No</th><th>Beam Code</th><th>Ends</th><th>Length</th>
                      <th>Planned KG</th><th>Net KG</th><th>Loss%</th><th>Status</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {grp.lots.map((r,i) => (
                      <tr key={i}>
                        <td><LotChip code={r.lot_no} /></td>
                        <td style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--sky2)' }}>{r.beam_code||'—'}</td>
                        <td className="mono">{r.actual_ends || r.planned_ends_this_beam || r.planned_ends || '—'}</td>
                        <td className="mono" style={{ color:'var(--amber2)' }}>
                          {r.actual_length_m ? fmt(r.actual_length_m,0)+' m'
                            : r.planned_length_m ? fmt(r.planned_length_m,0)+' m' : '—'}
                        </td>
                        <td className="mono">{r.planned_kg ? fmt(r.planned_kg,2)+' kg' : '—'}</td>
                        <td className="mono" style={{ fontWeight:700 }}>{r.net_weight_kg ? fmt(r.net_weight_kg,2)+' kg' : '—'}</td>
                        <td style={{ color:lossColor(r.loss_pct), fontFamily:'var(--mono)', fontWeight:700 }}>
                          {r.loss_pct ? fmt(r.loss_pct,2)+'%' : '—'}
                        </td>
                        <td><StatusPill s={r.status} /></td>
                        <td style={{ display:'flex', gap:4 }}>
                          {(r.status === 'Completed' || r.status === 'Consumed') && (
                            <EditBtn onClick={() => openEdit(r)} />
                          )}
                          {r.status !== 'Consumed' && (
                            <DelBtn onClick={() => setDelLot(r)} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}

      <ConfirmModal open={!!delLot} title="Delete Warp Lot"
        msg={`Delete ${delLot?.lot_no}? Yarn stock will be restored (${fmt(delLot?.net_weight_kg||0,2)} kg) and consumption records removed. This cannot be undone.`}
        onConfirm={deleteLot} onClose={() => setDelLot(null)} />

      <EditModal open={!!editLot} title={`Edit Warp Lot — ${editLot?.lot_no}`}
        onSave={saveEdit} onClose={() => setEditLot(null)}>
        {editLot?.status === 'Consumed' && (
          <div style={{ gridColumn:'1/-1', background:'var(--amber-bg)', border:'1px solid var(--amber-brd)',
            borderRadius:6, padding:'8px 12px', marginBottom:10, fontSize:11, color:'var(--amber2)' }}>
            ⚠ This lot is CONSUMED. Editing weights here will NOT update rebeam totals or yarn consumption records.
          </div>
        )}
        <div className="form-grid fg2">
          <Fw label="Beam Code"><input value={editForm.beam_code||''} onChange={e => setEditForm(f => ({...f,beam_code:e.target.value}))} /></Fw>
          <Fw label="Tare KG"><input type="number" value={editForm.tare_weight_kg||''} onChange={e => setEditForm(f => ({...f,tare_weight_kg:e.target.value}))} /></Fw>
          <Fw label="Gross KG"><input type="number" value={editForm.gross_weight_kg||''} onChange={e => setEditForm(f => ({...f,gross_weight_kg:e.target.value}))} /></Fw>
          <Fw label="Planned KG"><input type="number" value={editForm.planned_kg||''} onChange={e => setEditForm(f => ({...f,planned_kg:e.target.value}))} /></Fw>
          <Fw label="Actual Ends"><input type="number" value={editForm.actual_ends||''} onChange={e => setEditForm(f => ({...f,actual_ends:e.target.value}))} /></Fw>
          <Fw label="Actual Length (m)"><input type="number" value={editForm.actual_length_m||''} onChange={e => setEditForm(f => ({...f,actual_length_m:e.target.value}))} /></Fw>
          <Fw label="Oil % Pickup"><input type="number" step="0.1" value={editForm.oil_pct_pickup||''} onChange={e => setEditForm(f => ({...f,oil_pct_pickup:e.target.value}))} /></Fw>
          <Fw label="Beam Hardness"><input type="number" step="0.1" value={editForm.beam_hardness||''} onChange={e => setEditForm(f => ({...f,beam_hardness:e.target.value}))} /></Fw>
          <Fw label="Breakages"><input type="number" value={editForm.breakages||''} onChange={e => setEditForm(f => ({...f,breakages:e.target.value}))} /></Fw>
          <Fw label="Start Time"><input type="datetime-local" value={editForm.start_time||''} onChange={e => setEditForm(f => ({...f,start_time:e.target.value}))} /></Fw>
          <Fw label="End Time"><input type="datetime-local" value={editForm.end_time||''} onChange={e => setEditForm(f => ({...f,end_time:e.target.value}))} /></Fw>
          <Fw label="Remarks"><input value={editForm.remarks||''} onChange={e => setEditForm(f => ({...f,remarks:e.target.value}))} /></Fw>
        </div>
      </EditModal>
    </>
  )
}

// ─── Warp Production ──────────────────────────────────────────────────────────
function WarpProdTab({ showAlert, perm }) {
  const [queue, setQueue]       = useState([])
  const [history, setHistory]   = useState([])
  const [beams, setBeams]       = useState([])
  const [selLot, setSelLot]     = useState(null)
  const [scanCode, setScanCode] = useState('')
  const [saving, setSaving]     = useState(false)
  const [viewTab, setViewTab]   = useState('queue')

  const EMPTY = { beam_code:'', gross_weight_kg:'', tare_weight_kg:'', actual_ends:'', actual_length_m:'', remarks:'', beam_hardness:'', breakages:'', start_time:'', end_time:'' }
  const [form, setForm] = useState(EMPTY)
  const [beamScan, setBeamScan] = useState('')
  const set = (k,v) => setForm(f => ({...f,[k]:v}))

  function applyBeamScan(code) {
    const trimmed = (code || '').trim()
    if (!trimmed) return
    const match = beams.find(b =>
      b.beam_code?.toLowerCase() === trimmed.toLowerCase()
    )
    if (match && usedBeamCodes.has(match.beam_code)) {
      showAlert(`Beam "${trimmed}" already consumed — select another beam`, 'e')
      setBeamScan(''); return
    }
    if (match) {
      set('beam_code', match.beam_code)
      set('tare_weight_kg', String(match.tare_weight_kg || ''))
      setBeamScan('')
      showAlert(`✓ Beam ${match.beam_code} · Tare ${match.tare_weight_kg} kg`, 's')
    } else {
      showAlert(`Beam "${trimmed}" not found — check beam code or select from dropdown`, 'e')
    }
  }

  const loadQueue   = () => api('GET', '/queue/warp').then(d => d?.rows && setQueue(d.rows))
  const loadHistory = () => api('GET', '/warp/production').then(d => d?.rows && setHistory(d.rows))

  useEffect(() => {
    loadQueue()
    loadHistory()
    // FIX: only Available warp beams in dropdown
    api('GET', '/master/beams?status=Available').then(d => {
  if (d?.rows) setBeams(d.rows.filter(b => b.beam_code?.toUpperCase().startsWith('B')))
})
  }, [])

  // Auto fill tare when beam selected from dropdown
  useEffect(() => {
    if (!form.beam_code) return
    const b = beams.find(b => b.beam_code === form.beam_code)
    if (b) set('tare_weight_kg', String(b.tare_weight_kg || ''))
  }, [form.beam_code])

  // ── Round 1: Batch machine settings ──
  const BATCH_EMPTY = { beam_brake:'', meas_brake:'', press_brake:'', roll_brake:'',
    nip_roll_press:'', ring:'', position:'', creel_tension:'', take_up_tension:'', rpm:'', oil_pct_pickup:'' }
  const [batchParams, setBatchParams]           = useState({})
  const [batchParamSaving, setBatchParamSaving] = useState({})
  const [batchParamOpen, setBatchParamOpen]     = useState({})

  const gross      = parseFloat(form.gross_weight_kg) || 0
  const tare       = parseFloat(form.tare_weight_kg)  || 0
  const bpKey      = selLot?.subfo_no || selLot?.po_no || 'Direct'
  const oilPct     = parseFloat(batchParams[bpKey]?.oil_pct_pickup) || 0
  const wetNet     = gross && tare ? +(gross - tare).toFixed(3) : null
  const net        = wetNet !== null ? +(wetNet * (1 - oilPct/100)).toFixed(3) : null
  const plannedKg  = parseFloat(selLot?.planned_kg)   || 0
  const loss       = net !== null && plannedKg ? +(plannedKg - net).toFixed(3) : null
  const lossPct    = loss !== null && plannedKg ? +(loss/plannedKg*100).toFixed(2) : null

  function selectLot(lot) {
    setSelLot(lot)
    const now = new Date()
    const localISO = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,16)
    setForm({
      ...EMPTY,
      actual_ends:     String(lot.planned_ends_this_beam || lot.planned_ends || ''),
      actual_length_m: String(lot.planned_length_m || ''),
      start_time:      localISO,
    })
    // Auto-load batch params for this lot's subfo
    const bpKey = lot.subfo_no || lot.po_no || 'Direct'
    loadBatchParams(bpKey, lot.subfo_id)
  }

  async function handleScan() {
    if (!scanCode.trim()) return
    const d = await api('GET', `/scan/beam?code=${encodeURIComponent(scanCode.trim())}`)
    if (d?.error || !d?.found) { showAlert(`Beam not found: ${scanCode}`, 'e'); setScanCode(''); return }
    // FIX: reject beams that are already In Use
    if (d.beam_master && d.beam_master.status !== 'Available') {
      showAlert(`${scanCode} is ${d.beam_master.status} — cannot assign`, 'e')
      setScanCode(''); return
    }
    if (d.warp_lot) {
      const q = queue.find(r => r.lot_id === d.warp_lot.lot_id)
      selectLot(q || d.warp_lot)
      showAlert(`Beam ${scanCode} → ${d.warp_lot.lot_no} loaded`, 's')
    } else { showAlert('Not a pending warp lot', 'e') }
    setScanCode('')
  }

  async function save() {
    if (!selLot)               return showAlert('Select a warp lot', 'e')
    if (!form.beam_code)       return showAlert('Enter beam code', 'e')
    if (!form.gross_weight_kg) return showAlert('Enter gross weight', 'e')
    if (!form.tare_weight_kg)  return showAlert('Enter tare weight', 'e')
    setSaving(true)
    const nowISO = new Date().toISOString()
    // datetime-local gives "YYYY-MM-DDTHH:MM" — convert to full ISO or null
    const toISO = (val) => {
      if (!val || val.length < 10) return null
      // already ISO-like: YYYY-MM-DD or YYYY-MM-DDTHH:MM
      if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
        const d = new Date(val)
        return isNaN(d.getTime()) ? null : d.toISOString()
      }
      return null
    }
    const d = await api('POST', '/warp/production', {
      warp_lot_id:     selLot.lot_id,
      beam_code:       form.beam_code,
      gross_weight_kg: gross,
      tare_weight_kg:  tare,
      actual_ends:     parseInt(form.actual_ends) || selLot.planned_ends_this_beam || selLot.planned_ends,
      actual_length_m: parseFloat(form.actual_length_m) || selLot.planned_length_m,
      planned_kg:      plannedKg,
      remarks:         form.remarks,
      beam_hardness:   parseFloat(form.beam_hardness) || null,
      breakages:       parseInt(form.breakages) || null,
      start_time:      toISO(form.start_time),
      end_time:        toISO(form.end_time) || nowISO,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`WL ${selLot.lot_no} completed — Net ${net} kg`, 's')
    setSelLot(null); setForm(EMPTY); loadQueue(); loadHistory()
  }

  

  function getBP(key) { return batchParams[key] || {...BATCH_EMPTY} }
  function setBP(key, k, v) { setBatchParams(p => ({...p, [key]: {...getBP(key), [k]: v}})) }

  async function saveBatchParams(key, grp) {
    setBatchParamSaving(p => ({...p, [key]: true}))
    const bp = getBP(key)
    const d = await api('POST', '/warp/batch_params', {
      subfo_id: grp.lots[0]?.subfo_id,
      subfo_no: grp.subfo_no,
      po_id:    grp.lots[0]?.po_id,
      ...bp,
    })
    setBatchParamSaving(p => ({...p, [key]: false}))
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`✓ ${grp.label} settings saved`, 's')
    setBatchParamOpen(p => ({...p, [key]: false}))
  }

  async function loadBatchParams(key, subfo_id) {
    if (!subfo_id) return
    try {
      const d = await api('GET', `/warp/batch_params?subfo_id=${subfo_id}`)
      if (d && Object.keys(d).length > 0) {
        setBatchParams(p => ({...p, [key]: {
          beam_brake:      String(d.beam_brake || ''),
          meas_brake:      String(d.meas_brake || ''),
          press_brake:     String(d.press_brake || ''),
          roll_brake:      String(d.roll_brake || ''),
          nip_roll_press:  String(d.nip_roll_press || ''),
          ring:            String(d.ring || ''),
          position:        String(d.position || ''),
          creel_tension:   String(d.creel_tension || ''),
          take_up_tension: String(d.take_up_tension || ''),
          rpm:             String(d.rpm || ''),
          oil_pct_pickup:  String(d.oil_pct_pickup || ''),
        }}))
      }
    } catch {}
  }

  // Group queue by Sub FO — show as Batch 1, Batch 2 etc.
  const [openBatches, setOpenBatches] = useState({})
  const toggleBatch = (key) => setOpenBatches(p => ({...p, [key]: !p[key]}))

  const subfoKeys = [...new Set(queue.map(r => r.subfo_no || r.po_no || 'Direct'))]
  const grouped = subfoKeys.reduce((acc, key, idx) => {
    const lots = queue.filter(r => (r.subfo_no || r.po_no || 'Direct') === key)
    acc[key] = {
      label:    key,
      subfo_no: key,
      po_no:    lots[0]?.po_no,
      delivery: lots[0]?.delivery_date,
      priority: lots[0]?.priority,
      lots,
    }
    return acc
  }, {})

  // Filter out beams already used in completed history
const usedBeamCodes = new Set(history.map(h => h.beam_code).filter(Boolean))
const availableBeams = beams.filter(b => !usedBeamCodes.has(b.beam_code))
const beamOpts = availableBeams.map(b => ({ id:b.beam_code, label:`${b.beam_code} (tare ${b.tare_weight_kg}kg)` }))

  return (
    <>
      <div style={{ display:'flex', gap:8, marginBottom:12 }}>
        <button className={`btn ${viewTab==='queue'?'btnp':'btng'}`} onClick={() => setViewTab('queue')}>📋 Queue</button>
        <button className={`btn ${viewTab==='history'?'btnp':'btng'}`} onClick={() => setViewTab('history')}>📜 History</button>
      </div>

      {viewTab === 'queue' && (
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
          {/* ── Left: Queue ── */}
          <div>
            <div className="card" style={{ marginBottom:10 }}>
              <div className="card-body" style={{ padding:'10px 14px' }}>
                <div style={{ fontSize:11, fontWeight:600, color:'var(--txt2)', marginBottom:6 }}>🔍 Scan Beam QR Code</div>
                <div style={{ display:'flex', gap:8 }}>
                  <input value={scanCode} onChange={e => setScanCode(e.target.value)}
                    onKeyDown={e => e.key==='Enter' && handleScan()}
                    placeholder="Scan or type beam code..." style={{ flex:1 }} />
                  <button className="btn btng" onClick={handleScan}>Lookup</button>
                </div>
              </div>
            </div>

            {Object.keys(grouped).length === 0 ? (
              <div className="card">
                <div className="card-body" style={{ textAlign:'center', padding:40, color:'var(--txt3)' }}>✓ No pending warp lots</div>
              </div>
            ) : Object.entries(grouped).map(([key, grp], batchIdx) => {
              const isOpen    = openBatches[key] ?? (batchIdx === 0)
              const doneCount = grp.lots.filter(l => l.status === 'Completed').length
              const totalCount = grp.lots.length
              const allDone   = doneCount === totalCount
              return (
                <div key={key} className="card" style={{ marginBottom:8 }}>
                  {/* ── Batch Header — clickable ── */}
                  <div onClick={() => toggleBatch(key)} style={{
                    padding:'10px 14px', cursor:'pointer',
                    display:'flex', justifyContent:'space-between', alignItems:'center',
                    background: allDone ? 'var(--green-bg)' : 'var(--surf2)',
                    borderRadius: isOpen ? '8px 8px 0 0' : 8,
                    borderBottom: isOpen ? '1px solid var(--brd)' : 'none',
                  }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <span style={{
                        width:26, height:26, borderRadius:'50%', flexShrink:0,
                        background: allDone ? 'var(--green2)' : 'var(--indigo2)',
                        color:'#fff', display:'inline-flex', alignItems:'center',
                        justifyContent:'center', fontSize:11, fontWeight:700,
                      }}>
                        {allDone ? '✓' : batchIdx + 1}
                      </span>
                      <div>
                        <div style={{ fontWeight:700, fontSize:13, color:'var(--indigo2)', fontFamily:'var(--mono)' }}>
                          {grp.label}
                        </div>
                        <div style={{ fontSize:11, color:'var(--txt3)' }}>{grp.po_no}</div>
                      </div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                      <span style={{
                        fontSize:11, fontFamily:'var(--mono)', fontWeight:700,
                        color: allDone ? 'var(--green2)' : doneCount > 0 ? 'var(--amber2)' : 'var(--txt3)',
                        background:'var(--surf2)', border:'1px solid var(--brd)',
                        borderRadius:20, padding:'2px 10px',
                      }}>
                        {doneCount}/{totalCount} done
                      </span>
                      {grp.priority && grp.priority !== 'Normal' && <StatusPill s={grp.priority} />}
                      {grp.delivery && <span style={{ fontSize:10, color:'var(--txt3)' }}>{grp.delivery?.slice(0,10)}</span>}
                      <span style={{
                        fontSize:13, color:'var(--txt3)',
                        display:'inline-block',
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition:'transform .2s',
                      }}>▾</span>
                    </div>
                  </div>

                  {/* ── Round 1: Batch Machine Settings ── */}
                  {isOpen && (
                    <div style={{ borderBottom:'1px solid var(--brd)', padding:'10px 14px', background:'var(--surf2)' }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom: batchParamOpen[key] ? 10 : 0 }}>
                        <span style={{ fontSize:11, fontWeight:600, color:'var(--txt2)' }}>Machine Settings</span>
                        <button className="btn btng btn-sm" onClick={(e) => {
                          e.stopPropagation()
                          const nowOpen = !batchParamOpen[key]
                          setBatchParamOpen(p => ({...p, [key]: nowOpen}))
                          if (nowOpen) loadBatchParams(key, grp.lots[0]?.subfo_id)
                        }}>
                          {batchParamOpen[key] ? '▲ Hide' : '▼ Set Params'}
                        </button>
                      </div>
                      {batchParamOpen[key] && (
                        <div>
                          <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:8, marginBottom:8 }}>
                            {[
                              ['Beam Brake',     'beam_brake'],
                              ['Meas. Brake',    'meas_brake'],
                              ['Press Brake',    'press_brake'],
                              ['Roll Brake',     'roll_brake'],
                              ['Nip Roll Press', 'nip_roll_press'],
                              ['Ring',           'ring'],
                              ['Position',       'position'],
                              ['Creel Tension',  'creel_tension'],
                              ['Take Up Tension','take_up_tension'],
                              ['RPM',            'rpm'],
                              ['Oil % Pickup',   'oil_pct_pickup'],
                            ].map(([label, field]) => (
                              <div key={field}>
                                <div style={{ fontSize:10, color:'var(--txt3)', marginBottom:3 }}>{label}</div>
                                <input
                                  type={['ring','position'].includes(field) ? 'text' : 'number'}
                                  value={getBP(key)[field] || ''}
                                  onChange={e => setBP(key, field, e.target.value)}
                                  style={{ width:'100%', fontSize:12, padding:'4px 8px' }}
                                  placeholder="—"
                                />
                              </div>
                            ))}
                          </div>
                          <button className="btn btnp btn-sm" onClick={() => saveBatchParams(key, grp)}
                            disabled={batchParamSaving[key]}>
                            {batchParamSaving[key] ? 'Saving...' : '✓ Save Batch Settings'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Warp Lots inside batch — collapsible ── */}
                  {isOpen && (
                    <div style={{ padding:'8px 14px' }}>
                      {grp.lots.map(lot => {
                        const isSel = selLot?.lot_id === lot.lot_id
                        return (
                          <div key={lot.lot_id} onClick={() => selectLot(lot)} style={{
                            display:'flex', justifyContent:'space-between', alignItems:'center',
                            padding:'8px 10px', marginBottom:4, borderRadius:6, cursor:'pointer',
                            opacity: lot.status === 'Completed' ? 0.5 : 1,
                            background: isSel ? 'var(--indigo-bg,var(--surf2))' : 'var(--surf2)',
                            border: `1px solid ${isSel ? 'var(--indigo-brd,var(--sky2))' : 'var(--brd)'}`,
                          }}>
                            <div>
                              <LotChip code={lot.lot_no} />
                              <span style={{ fontSize:11, color:'var(--indigo2)', marginLeft:8, fontWeight:700 }}>
                                {lot.planned_ends_this_beam || lot.planned_ends} ends
                              </span>
                              <span style={{ fontSize:11, color:'var(--amber2)', marginLeft:8 }}>
                                {fmt(lot.planned_length_m,0)} m
                              </span>
                            </div>
                            <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                              <span style={{ fontSize:11, color:'var(--sky2)', fontFamily:'var(--mono)' }}>
                                {fmt(lot.planned_kg,2)} kg
                              </span>
                              <StatusPill s={lot.status} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* ── Right: Form ── */}
          <div>
            {!selLot ? (
              <div className="card">
                <div className="card-body" style={{ textAlign:'center', padding:40, color:'var(--txt3)' }}>
                  ← Select a warp lot from queue or scan beam QR
                </div>
              </div>
            ) : (
              <div className="card">
                <div className="card-hd">
                  <div className="card-title">Warp Entry — <span style={{ color:'var(--sky2)' }}>{selLot.lot_no}</span></div>
                </div>
                <div className="card-body">
                  {/* Lot info */}
                  <div style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:8, padding:'10px 14px', marginBottom:14 }}>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:8 }}>
                      {[
                        ['Sub FO',      selLot.subfo_no||selLot.subfo_label||'—', 'var(--indigo2)'],
                        ['PO',          selLot.po_no,                             'var(--txt)'],
                        ['Warp Lot',    selLot.warp_lot_no||'—',                  'var(--teal2)'],
                        ['Ends (Beam)', selLot.planned_ends_this_beam||selLot.planned_ends, 'var(--sky2)'],
                        ['Beam Length', fmt(selLot.planned_length_m,0)+' m',      'var(--amber2)'],
                        ['Planned KG',  fmt(selLot.planned_kg,2)+' kg',           'var(--green2)'],
                      ].map(([l,v,c]) => (
                        <div key={l}>
                          <div style={{ fontSize:10, color:'var(--txt3)' }}>{l}</div>
                          <div style={{ fontSize:13, fontWeight:700, color:c, fontFamily:'var(--mono)' }}>{v}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Batch Machine Params Summary */}
                  {Object.keys(batchParams).length > 0 && (() => {
                    const bpKey = selLot?.subfo_no || selLot?.po_no || 'Direct'
                    const bp = batchParams[bpKey]
                    if (!bp) return null
                    const fields = [
                      ['Beam Brake', bp.beam_brake], ['Meas Brake', bp.meas_brake],
                      ['Press Brake', bp.press_brake], ['Roll Brake', bp.roll_brake],
                      ['Nip Roll', bp.nip_roll_press], ['Ring', bp.ring],
                      ['Position', bp.position], ['Creel Ten.', bp.creel_tension],
                      ['Take Up', bp.take_up_tension], ['RPM', bp.rpm],
                      ['Oil %', bp.oil_pct_pickup],
                    ].filter(([,v]) => v)
                    if (!fields.length) return null
                    return (
                      <div style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:8, padding:'8px 14px', marginBottom:14 }}>
                        <div style={{ fontSize:10, color:'var(--txt3)', textTransform:'uppercase', letterSpacing:.8, marginBottom:6 }}>Machine Settings</div>
                        <div style={{ display:'flex', flexWrap:'wrap', gap:'6px 16px' }}>
                          {fields.map(([l,v]) => (
                            <span key={l} style={{ fontSize:11 }}>
                              <span style={{ color:'var(--txt3)' }}>{l}: </span>
                              <strong style={{ color:'var(--amber2)', fontFamily:'var(--mono)' }}>{v}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    )
                  })()}

                  <div className="form-grid fg2">
                    <Fw label="Beam Code" req note="Scan QR, use camera, or select from list">
                      {/* Row 1: type/scan input + camera button + go button */}
                      <div style={{ display:'flex', gap:6, marginBottom:6 }}>
                        <input
                          value={beamScan}
                          onChange={e => setBeamScan(e.target.value)}
                          onKeyDown={e => e.key==='Enter' && applyBeamScan(beamScan)}
                          placeholder="📷 Scan beam QR or type code..."
                          style={{ flex:1 }}
                        />
                        <QrScanButton
                          showAlert={showAlert}
                          onScan={code => applyBeamScan(code)}
                        />
                        <button className="btn btng btn-sm"
                          onClick={() => applyBeamScan(beamScan)}>→</button>
                      </div>
                      {/* Row 2: dropdown fallback — only Available beams shown */}
                      <Sel value={form.beam_code} onChange={v => {
                        set('beam_code', v)
                        const match = beams.find(b => b.beam_code === v)
                        if (match) set('tare_weight_kg', String(match.tare_weight_kg || ''))
                      }} options={beamOpts} ph="— Or select from list —" />
                      {/* Confirmation */}
                      {form.beam_code && (
                        <div style={{ fontSize:11, color:'var(--green2)', marginTop:4 }}>
                          ✓ {form.beam_code} · Tare: {form.tare_weight_kg} kg
                        </div>
                      )}
                    </Fw>
                    <Fw label="Tare Weight (kg)" note="Auto from beam master">
                      <input type="number" value={form.tare_weight_kg}
                        onChange={e => set('tare_weight_kg',e.target.value)} placeholder="kg" />
                    </Fw>
                    <Fw label="Gross Weight (kg)" req>
                      <input type="number" value={form.gross_weight_kg}
                        onChange={e => set('gross_weight_kg',e.target.value)} placeholder="kg" />
                    </Fw>
                    <Fw label="Actual Ends">
                      <input type="number" value={form.actual_ends}
                        onChange={e => set('actual_ends',e.target.value)}
                        placeholder={String(selLot.planned_ends_this_beam || selLot.planned_ends || '')} />
                    </Fw>
                    <Fw label="Actual Length (m)">
                      <input type="number" value={form.actual_length_m}
                        onChange={e => set('actual_length_m',e.target.value)}
                        placeholder={String(selLot.planned_length_m || '')} />
                    </Fw>
                    <Fw label="Remarks">
                      <input value={form.remarks} onChange={e => set('remarks',e.target.value)} />
                    </Fw>
                  </div>

              

                  
                    <div style={{ 
                    background:'var(--surf2)', border:'1px solid var(--amber-brd,var(--brd))', 
                    borderRadius:8, padding:'12px 14px', margin:'12px 0' 
                  }}>
                    
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:10, marginBottom:10 }}>
                      <Fw label="Beam Hardness">
                        <input type="number" step="0.1" value={form.beam_hardness||''}
                          onChange={e => set('beam_hardness',e.target.value)} placeholder="e.g. 85" />
                      </Fw>
                      <Fw label="Breakages (count)">
                        <input type="number" value={form.breakages||''}
                          onChange={e => set('breakages',e.target.value)} placeholder="0" />
                      </Fw>
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                      <Fw label="Start Time" note="Auto-set when lot selected">
                        <input type="datetime-local" value={form.start_time||''}
                          onChange={e => set('start_time',e.target.value)} />
                      </Fw>
                      <Fw label="End Time" note="Auto-set on save">
                        <input type="datetime-local" value={form.end_time||''}
                          onChange={e => set('end_time',e.target.value)} />
                      </Fw>
                    </div>
                  </div>

                  {net !== null && (
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10, margin:'12px 0' }}>
                      {[
                        ['Wet (G−T)', `${wetNet} kg`,                                  'var(--txt2)'],
                        ['Dry Net',   `${net} kg`,  'var(--green2)'],
                        ['Planned',   `${fmt(plannedKg,2)} kg`,                        'var(--txt2)'],
                        ['Loss KG',   loss!==null ? `${loss} kg` : '—',                loss>0?'var(--amber2)':'var(--green2)'],
                        ['Loss %',    lossPct!==null ? `${lossPct}%` : '—',            lossPct>2?'var(--red2)':lossPct>1?'var(--amber2)':'var(--green2)'],
                      ].map(([l,v,c]) => (
                        <div key={l} style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:8, padding:'8px 12px', textAlign:'center' }}>
                          <div style={{ fontSize:10, color:'var(--txt3)' }}>{l}</div>
                          <div style={{ fontSize:16, fontWeight:700, color:c, fontFamily:'var(--mono)', marginTop:3 }}>{v}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {lossPct > 1.5 && (
                    <div style={{ background:'var(--amber-bg)', border:'1px solid var(--amber-brd)', borderRadius:8, padding:'8px 14px', marginBottom:10, color:'var(--amber2)', fontSize:12 }}>
                      ⚠ Loss {lossPct}% exceeds 1.5% threshold — add remarks
                    </div>
                  )}

                  <div style={{ display:'flex', gap:10 }}>
                    <button className="btn btnp" onClick={save} disabled={saving}>
                      {saving ? 'Saving...' : '✓ Complete Warp Beam'}
                    </button>
                    <button className="btn btng" onClick={() => { setSelLot(null); setForm(EMPTY) }}>Cancel</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {viewTab === 'history' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Completed Warp Beams</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Lot No</th><th>Sub FO</th><th>Beam Code</th>
                  <th>Ends</th><th>Length</th><th>Planned KG</th>
                  <th>Net KG</th><th>Loss KG</th><th>Loss%</th><th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {history.length ? history.map((r,i) => (
                  <tr key={i}>
                    <td><LotChip code={r.lot_no} /></td>
                    <td style={{ fontSize:11, color:'var(--indigo2)' }}>{r.subfo_no||r.subfo_label||'—'}</td>
                    <td style={{ fontFamily:'var(--mono)', color:'var(--sky2)' }}>{r.beam_code||'—'}</td>
                    <td className="mono">{r.actual_ends||r.planned_ends_this_beam||r.planned_ends||'—'}</td>
                    <td className="mono">{r.actual_length_m?fmt(r.actual_length_m,0)+' m':r.planned_length_m?fmt(r.planned_length_m,0)+' m (plan)':'—'}</td>
                    <td className="mono">{r.planned_kg?fmt(r.planned_kg,2)+' kg':'—'}</td>
                    <td className="mono" style={{ fontWeight:700 }}>{r.net_weight_kg?fmt(r.net_weight_kg,2)+' kg':'—'}</td>
                    <td className="mono" style={{ color:r.warping_loss_kg>0?'var(--amber2)':'var(--txt3)' }}>
                      {r.warping_loss_kg?fmt(r.warping_loss_kg,3)+' kg':'—'}
                    </td>
                    <td style={{ color:r.loss_pct>2?'var(--red2)':r.loss_pct>1?'var(--amber2)':'var(--green2)', fontWeight:700 }}>
                      {r.loss_pct?fmt(r.loss_pct,2)+'%':'—'}
                    </td>
                    <td style={{ fontSize:11, color:'var(--txt3)' }}>{r.completed_at?.slice(0,10)||'—'}</td>
                  </tr>
                )) : <EmptyRow cols={10} msg="No completed beams yet" />}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

// ─── Rebeam Lots ──────────────────────────────────────────────────────────────
function RebeamLotsTab({ showAlert, perm }) {
  const [rows, setRows]               = useState([])
  const [loading, setLoading]         = useState(true)
  const [statusFilter, setStatusFilter] = useState('')
  const [openBatches, setOpenBatches] = useState({})
  const [editRow, setEditRow]         = useState(null)
  const [editForm, setEditForm]       = useState({})
  const [delRow, setDelRow]           = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const url = statusFilter ? `/warp/rebeam_lots?status=${statusFilter}` : '/warp/rebeam_lots'
      const d = await api('GET', url)
      setRows(d?.rows ?? [])
    } catch (e) { setRows([]) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [statusFilter])

  const toggleBatch = key => setOpenBatches(p => ({...p, [key]: !p[key]}))

  // Group by Sub FO — label = Sub FO no
  const subfoKeys = [...new Set(rows.map(r => r.subfo_no || r.po_no || 'Direct'))]
  const grouped = subfoKeys.reduce((acc, key, idx) => {
    const lots = rows.filter(r => (r.subfo_no || r.po_no || 'Direct') === key)
    acc[key] = {
      label:    key,
      subfo_no: key,
      po_no:    lots[0]?.po_no,
      lots,
    }
    return acc
  }, {})

  async function deleteRow() {
    if (!delRow) return
    const d = await api('DELETE', `/warp/rebeam_lots/${delRow.rebeam_lot_id}`)
    if (d?.error) { showAlert(d.error, 'e'); setDelRow(null); return }
    showAlert(`✓ Session ${delRow.rebeam_lot_no} deleted — Sub FO balance restored`, 's')
    setDelRow(null); load()
  }

  function openEdit(r) {
    setEditRow(r)
    setEditForm({
      fabric_beam_code:  r.fabric_beam_code || '',
      tare_weight_kg:    r.fabric_beam_tare || '',
      gross_weight_kg:   r.gross_weight_kg || '',
      total_input_kg:    r.total_input_kg || '',
      actual_length_m:   r.actual_length_m || '',
      beamed_metres:     r.beamed_metres || '',
      dia_taper:         r.dia_taper || '',
      rpm:               r.rpm || '',
      bs_tension:        r.bs_tension || '',
      take_up_tension:   r.take_up_tension || '',
      traverse:          r.traverse || '',
      diameter:          r.diameter || '',
      hardness:          r.hardness || '',
      breakage:          r.breakage || '',
      start_time:        r.start_time ? String(r.start_time).slice(0,16) : '',
      end_time:          r.end_time ? String(r.end_time).slice(0,16) : '',
      operator:          r.operator || '',
    })
  }

  async function saveEdit() {
    if (!editRow) return
    const toISO = v => {
      if (!v || v.length < 10) return null
      const d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString()
    }
    const d = await api('PUT', `/warp/rebeam_lots/${editRow.rebeam_lot_id}/edit`, {
      ...editForm,
      gross_weight_kg: parseFloat(editForm.gross_weight_kg) || 0,
      tare_weight_kg:  parseFloat(editForm.tare_weight_kg) || 0,
      total_input_kg:  parseFloat(editForm.total_input_kg) || 0,
      actual_length_m: parseFloat(editForm.actual_length_m) || null,
      beamed_metres:   parseFloat(editForm.beamed_metres) || 0,
      rpm:             parseInt(editForm.rpm) || null,
      bs_tension:      parseFloat(editForm.bs_tension) || null,
      take_up_tension: parseFloat(editForm.take_up_tension) || null,
      diameter:        parseFloat(editForm.diameter) || null,
      hardness:        parseFloat(editForm.hardness) || null,
      breakage:        parseInt(editForm.breakage) || null,
      start_time:      toISO(editForm.start_time),
      end_time:        toISO(editForm.end_time),
    })
    if (d?.error) return showAlert(d.error, 'e')
    showAlert(`✓ ${editRow.rebeam_lot_no} updated — Sub FO balance recalculated`, 's')
    setEditRow(null); load()
  }

  return (
    <>
      <div className="stats s4" style={{ marginBottom:12 }}>
        <div className="stat"><div className="stat-lbl">Total</div>     <div className="stat-val">{rows.length}</div></div>
        <div className="stat"><div className="stat-lbl">Ready</div>     <div className="stat-val" style={{ color:'var(--green2)' }}>{rows.filter(r=>r.status==='Ready').length}</div></div>
        <div className="stat"><div className="stat-lbl">Completed</div> <div className="stat-val" style={{ color:'var(--sky2)' }}>{rows.filter(r=>r.status==='Completed').length}</div></div>
        <div className="stat"><div className="stat-lbl">In Rebeam</div> <div className="stat-val" style={{ color:'var(--amber2)' }}>{rows.filter(r=>r.status==='In Rebeam').length}</div></div>
      </div>

      <div className="card" style={{ marginBottom:12 }}>
        <div className="card-hd">
          <div className="card-title">Weaver Beam Lots — Batch Wise</div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              style={{ fontSize:12, padding:'4px 8px', borderRadius:6, border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt)' }}>
              <option value="">All Statuses</option>
              <option value="Ready">Ready</option>
              <option value="Completed">Completed</option>
            </select>
            <button className="btn btng btn-sm" onClick={load}>↺</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="card"><div className="card-body" style={{ padding:24, color:'var(--txt3)', fontSize:13 }}>Loading…</div></div>
      ) : Object.keys(grouped).length === 0 ? (
        <div className="card"><div className="card-body" style={{ textAlign:'center', padding:40, color:'var(--txt3)' }}>No rebeam lots yet</div></div>
      ) : Object.entries(grouped).map(([key, grp], batchIdx) => {
        const isOpen = openBatches[key] ?? (batchIdx === 0)
        const sessions = grp.lots.length
        const totalBeamed = grp.lots.reduce((s,l) => s + (parseFloat(l.beamed_metres)||0), 0)
        return (
          <div key={key} className="card" style={{ marginBottom:8 }}>
            <div onClick={() => toggleBatch(key)} style={{
              padding:'10px 14px', cursor:'pointer',
              display:'flex', justifyContent:'space-between', alignItems:'center',
              background:'var(--surf2)',
              borderRadius: isOpen ? '8px 8px 0 0' : 8,
              borderBottom: isOpen ? '1px solid var(--brd)' : 'none',
            }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <span style={{
                  width:26, height:26, borderRadius:'50%',
                  background:'var(--purple2)', color:'#fff',
                  display:'inline-flex', alignItems:'center', justifyContent:'center',
                  fontSize:11, fontWeight:700,
                }}>{batchIdx + 1}</span>
                <div>
                  <div style={{ fontWeight:700, fontSize:13, color:'var(--purple2)', fontFamily:'var(--mono)' }}>
                    {grp.label}
                  </div>
                  <div style={{ fontSize:11, color:'var(--txt3)' }}>{grp.po_no}</div>
                </div>
              </div>
              <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                <span style={{ fontSize:11, fontFamily:'var(--mono)', fontWeight:700,
                  color:'var(--txt2)', background:'var(--surf2)', border:'1px solid var(--brd)',
                  borderRadius:20, padding:'2px 10px' }}>
                  {sessions} session{sessions!==1?'s':''} · {fmt(totalBeamed,0)} m beamed
                </span>
                <span style={{ fontSize:13, color:'var(--txt3)',
                  transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition:'transform .2s' }}>▾</span>
              </div>
            </div>

            {isOpen && (
              <div className="card-body table-wrap" style={{ padding:0 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Weaver Beam Lot</th><th>Session</th>
                      <th>Beamed m</th><th>Input KG</th><th>Net KG</th><th>Loss%</th>
                      <th>Weaver Beam</th><th>Status</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {grp.lots.map((r,i) => (
                      <tr key={i}>
                        <td><LotChip code={r.rebeam_lot_no} /></td>
                        <td style={{ fontSize:11, color:'var(--amber2)', fontWeight:700 }}>#{r.session_no||1}</td>
                        <td className="mono">{r.beamed_metres?fmt(r.beamed_metres,0)+' m':'—'}</td>
                        <td className="mono">{r.total_input_kg?fmt(r.total_input_kg,2)+' kg':'—'}</td>
                        <td className="mono" style={{ fontWeight:700 }}>{r.net_weight_kg?fmt(r.net_weight_kg,2)+' kg':'—'}</td>
                        <td style={{ color:r.loss_pct>5?'var(--red2)':r.loss_pct>1?'var(--amber2)':'var(--green2)', fontFamily:'var(--mono)', fontWeight:700 }}>
                          {r.loss_pct?fmt(r.loss_pct,2)+'%':'—'}
                        </td>
                        <td style={{ fontFamily:'var(--mono)', color:'var(--purple2)', fontSize:11 }}>{r.fabric_beam_code||'—'}</td>
                        <td><StatusPill s={r.status} /></td>
                        <td style={{ display:'flex', gap:4 }}>
                          <EditBtn onClick={() => openEdit(r)} />
                          <DelBtn onClick={() => setDelRow(r)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}

      <ConfirmModal open={!!delRow} title="Delete Weaver Beam Session"
        msg={`Delete session ${delRow?.rebeam_lot_no} (${fmt(delRow?.beamed_metres||0,0)} m)? Sub FO balance will be restored, fabric beam released, and consumption reversed. Blocked if loom is assigned.`}
        onConfirm={deleteRow} onClose={() => setDelRow(null)} />

      <EditModal open={!!editRow} title={`Edit Weaver Beam Lot — ${editRow?.rebeam_lot_no}`}
        onSave={saveEdit} onClose={() => setEditRow(null)}>
        <div style={{ gridColumn:'1/-1', background:'var(--amber-bg)', border:'1px solid var(--amber-brd)',
          borderRadius:6, padding:'8px 12px', marginBottom:10, fontSize:11, color:'var(--amber2)' }}>
          ⚠ Editing beamed_metres will auto-recalculate Sub FO balance and may reopen status.
        </div>
        <div className="form-grid fg2">
          <Fw label="Weaver Beam Code"><input value={editForm.fabric_beam_code||''} onChange={e => setEditForm(f => ({...f,fabric_beam_code:e.target.value}))} /></Fw>
          <Fw label="Tare KG"><input type="number" value={editForm.tare_weight_kg||''} onChange={e => setEditForm(f => ({...f,tare_weight_kg:e.target.value}))} /></Fw>
          <Fw label="Gross KG"><input type="number" value={editForm.gross_weight_kg||''} onChange={e => setEditForm(f => ({...f,gross_weight_kg:e.target.value}))} /></Fw>
          <Fw label="Total Input KG"><input type="number" value={editForm.total_input_kg||''} onChange={e => setEditForm(f => ({...f,total_input_kg:e.target.value}))} /></Fw>
          <Fw label="Beamed Metres" req><input type="number" value={editForm.beamed_metres||''} onChange={e => setEditForm(f => ({...f,beamed_metres:e.target.value}))} /></Fw>
          <Fw label="Actual Length (m)"><input type="number" value={editForm.actual_length_m||''} onChange={e => setEditForm(f => ({...f,actual_length_m:e.target.value}))} /></Fw>
          <Fw label="Dia Taper"><input value={editForm.dia_taper||''} onChange={e => setEditForm(f => ({...f,dia_taper:e.target.value}))} /></Fw>
          <Fw label="RPM"><input type="number" value={editForm.rpm||''} onChange={e => setEditForm(f => ({...f,rpm:e.target.value}))} /></Fw>
          <Fw label="BS Tension"><input type="number" step="0.1" value={editForm.bs_tension||''} onChange={e => setEditForm(f => ({...f,bs_tension:e.target.value}))} /></Fw>
          <Fw label="Take Up Tension"><input type="number" step="0.1" value={editForm.take_up_tension||''} onChange={e => setEditForm(f => ({...f,take_up_tension:e.target.value}))} /></Fw>
          <Fw label="Traverse"><input value={editForm.traverse||''} onChange={e => setEditForm(f => ({...f,traverse:e.target.value}))} /></Fw>
          <Fw label="Diameter"><input type="number" step="0.1" value={editForm.diameter||''} onChange={e => setEditForm(f => ({...f,diameter:e.target.value}))} /></Fw>
          <Fw label="Hardness"><input type="number" step="0.1" value={editForm.hardness||''} onChange={e => setEditForm(f => ({...f,hardness:e.target.value}))} /></Fw>
          <Fw label="Breakage"><input type="number" value={editForm.breakage||''} onChange={e => setEditForm(f => ({...f,breakage:e.target.value}))} /></Fw>
          <Fw label="Start Time"><input type="datetime-local" value={editForm.start_time||''} onChange={e => setEditForm(f => ({...f,start_time:e.target.value}))} /></Fw>
          <Fw label="End Time"><input type="datetime-local" value={editForm.end_time||''} onChange={e => setEditForm(f => ({...f,end_time:e.target.value}))} /></Fw>
          <Fw label="Operator"><input value={editForm.operator||''} onChange={e => setEditForm(f => ({...f,operator:e.target.value}))} /></Fw>
        </div>
      </EditModal>
    </>
  )
}

// ─── Rebeam Entry ─────────────────────────────────────────────────────────────
function RebeamEntryTab({ showAlert, perm }) {
  const [queue, setQueue]             = useState([])
  const [selSubFO, setSelSubFO]       = useState(null)
  const [warpBeams, setWarpBeams]     = useState([])   // expected beams from DB
  const [scannedBeams, setScannedBeams] = useState([]) // beam_codes scanned
  const [fabBeams, setFabBeams]       = useState([])
  const [warpScanInput, setWarpScanInput] = useState('')
  const [fabBeamScan, setFabBeamScan] = useState('')
  const [saving, setSaving]           = useState(false)
  const [rebeamDate, setRebeamDate]   = useState(today())
  const [operator, setOperator]       = useState('')

  // Common batch params
  const [diaTaper, setDiaTaper]         = useState('')
  const [rpm, setRpm]                   = useState('')
  const [bsTension, setBsTension]       = useState('')
  const [takeUpTension, setTakeUpTension] = useState('')

  // Per weaver beam entry
  const [beamedMetres, setBeamedMetres] = useState('')
  const [fabBeamCode, setFabBeamCode]   = useState('')
  const [fabTare, setFabTare]           = useState('')
  const [fabGross, setFabGross]         = useState('')
  const [actualLen, setActualLen]       = useState('')
  const [traverse, setTraverse]         = useState('')
  const [diameter, setDiameter]         = useState('')
  const [hardness, setHardness]         = useState('')
  const [breakage, setBreakage]         = useState('')
  const [startTime, setStartTime]       = useState('')
  const [endTime, setEndTime]           = useState('')

  const loadQueue = () => api('GET', '/queue/rebeam').then(d => d?.rows && setQueue(d.rows))

  useEffect(() => {
    loadQueue()
    api('GET', '/master/beams?status=Available').then(d => {
  if (d?.rows) setFabBeams(d.rows.filter(b => b.beam_code?.toUpperCase().startsWith('W')))
})
  }, [])

  async function selectSubFO(sf) {
    setSelSubFO(sf)
    setWarpScanInput('')
    resetEntryForm()
    const d = await api('GET', `/warp/lots?po_id=${sf.po_id}`)
    if (d?.rows) {
      const beams = d.rows.filter(w => w.subfo_id === sf.subfo_id && (w.status === 'Completed' || w.status === 'Consumed'))
      setWarpBeams(beams)
      // Session 2+ (backorder): auto-mark all warp beams as scanned (no re-scan needed)
      if ((sf.session_count || 0) > 0) {
        setScannedBeams(beams.map(b => b.beam_code).filter(Boolean))
      } else {
        setScannedBeams([])
      }
    }
  }

  function resetEntryForm() {
    setBeamedMetres(''); setFabBeamCode(''); setFabTare(''); setFabGross('')
    setActualLen(''); setTraverse(''); setDiameter(''); setHardness('')
    setBreakage(''); setStartTime(''); setEndTime(''); setFabBeamScan('')
  }

  // ── Warp beam scan — chip confirmation ──
  function handleWarpScan(code) {
    const trimmed = (code || '').trim()
    if (!trimmed) return
    // Match against expected warp beams
    const match = warpBeams.find(wb =>
      wb.beam_code?.toLowerCase() === trimmed.toLowerCase() ||
      wb.lot_no?.toLowerCase() === trimmed.toLowerCase()
    )
    if (!match) {
      showAlert(`Beam "${trimmed}" not found in this Sub FO's warp set`, 'e')
      setWarpScanInput(''); return
    }
    if (scannedBeams.includes(match.beam_code)) {
      showAlert(`${match.beam_code} already scanned`, 'w')
      setWarpScanInput(''); return
    }
    const nowISO = new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)
    setScannedBeams(prev => [...prev, match.beam_code])
    // Auto-set start time on first beam scan
    if (scannedBeams.length === 0) setStartTime(nowISO)
    setWarpScanInput('')
    showAlert(`✓ ${match.beam_code} scanned — ${scannedBeams.length+1}/${warpBeams.length}`, 's')
  }

  const allBeamsScanned = warpBeams.length > 0 && scannedBeams.length === warpBeams.length

  // ── Fabric beam scan ──
  function applyFabBeamScan(code) {
    const trimmed = (code || '').trim()
    if (!trimmed) return
    const match = fabBeams.find(b => b.beam_code?.toLowerCase() === trimmed.toLowerCase())
    if (match) {
      if (match.status !== 'Available') { showAlert(`${match.beam_code} is ${match.status}`, 'e'); return }
      setFabBeamCode(match.beam_code)
      setFabTare(String(match.tare_weight_kg || ''))
      setFabBeamScan('')
      showAlert(`✓ Fabric beam ${match.beam_code} · Tare ${match.tare_weight_kg} kg`, 's')
    } else {
      showAlert(`Beam "${trimmed}" not found`, 'e')
    }
  }

  const totalInputKg   = warpBeams.reduce((s,b) => s+(parseFloat(b.net_weight_kg)||0), 0)
  const plannedMetres  = parseFloat(selSubFO?.planned_metres) || 0
  const balanceMetres  = parseFloat(selSubFO?.balance_metres ?? plannedMetres) || plannedMetres
  const beamedM        = parseFloat(beamedMetres) || 0
  const fabNet         = (parseFloat(fabGross)||0) && (parseFloat(fabTare)||0)
    ? +((parseFloat(fabGross)) - (parseFloat(fabTare))).toFixed(3) : null
  const remainingAfter = +(balanceMetres - beamedM).toFixed(2)
  const fabBeamOpts    = fabBeams.map(b => ({ id:b.beam_code, label:`${b.beam_code} (tare ${b.tare_weight_kg}kg)` }))

  async function save() {
    if (!selSubFO)       return showAlert('Select a Sub FO', 'e')
    if (!allBeamsScanned) return showAlert(`Scan all ${warpBeams.length} warp beams first`, 'e')
    if (!fabBeamCode)    return showAlert('Select fabric beam', 'e')
    if (!beamedM || beamedM <= 0) return showAlert('Enter beamed metres', 'e')
    if (beamedM > balanceMetres + 0.5) return showAlert(`Cannot beam more than balance ${balanceMetres} m`, 'e')
    if (!fabGross)       return showAlert('Enter gross weight', 'e')
    if (!fabTare)        return showAlert('Enter tare weight', 'e')

    const nowISO = new Date().toISOString()
    const toISO  = (val) => {
      if (!val) return null
      const d = new Date(val); return isNaN(d.getTime()) ? null : d.toISOString()
    }

    setSaving(true)
    const d = await api('POST', '/warp/rebeam_entry', {
      subfo_id:         selSubFO.subfo_id,
      po_id:            selSubFO.po_id,
      po_no:            selSubFO.po_no,
      subfo_no:         selSubFO.subfo_no,
      spec_id:          selSubFO.spec_id,
      total_input_kg:   +totalInputKg.toFixed(3),
      rebeam_date:      rebeamDate,
      operator:         operator,
      scanned_beams:    scannedBeams.join(','),
      // Common params
      dia_taper:        diaTaper || null,
      rpm:              parseFloat(rpm) || null,
      bs_tension:       parseFloat(bsTension) || null,
      take_up_tension:  parseFloat(takeUpTension) || null,
      // Entry
      fabric_beam_code: fabBeamCode,
      beamed_metres:    beamedM,
      tare_weight_kg:   parseFloat(fabTare),
      gross_weight_kg:  parseFloat(fabGross),
      actual_length_m:  parseFloat(actualLen) || beamedM,
      // Per beam params
      traverse:         traverse || null,
      diameter:         parseFloat(diameter) || null,
      hardness:         parseFloat(hardness) || null,
      breakage:         parseInt(breakage) || null,
      start_time:       toISO(startTime),
      end_time:         toISO(endTime) || nowISO,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')

    const msg = d.is_complete
      ? `✓ Session ${d.session_no} saved — Sub FO complete!`
      : `✓ Session ${d.session_no} saved — Balance: ${d.balance_metres} m`
    showAlert(msg, 's')

    resetEntryForm()
    setScannedBeams([])
    if (d.is_complete) { setSelSubFO(null); setWarpBeams([]) }
    loadQueue()
    // Refresh fabric beams list
    api('GET', '/master/beams?status=Available').then(dd => {
  if (dd?.rows) setFabBeams(dd.rows.filter(b => b.beam_code?.toUpperCase().startsWith('W')))
})
  }

  return (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 1.6fr', gap:16 }}>
      {/* ── Left: Queue ── */}
      <div>
        {queue.length === 0 ? (
          <div className="card">
            <div className="card-body" style={{ textAlign:'center', padding:32, color:'var(--txt3)', fontSize:12 }}>
              No Sub FOs ready for rebeam.<br />Complete all warp beams for a Sub FO first.
            </div>
          </div>
        ) : queue.map((sf,idx) => {
          const isSel     = selSubFO?.subfo_id === sf.subfo_id
          const balance   = parseFloat(sf.balance_metres ?? sf.planned_metres) || 0
          const planned   = parseFloat(sf.planned_metres) || 0
          const beamed    = parseFloat(sf.beamed_metres) || 0
          const sessions  = sf.session_count || 0
          const pct       = planned > 0 ? Math.round(beamed/planned*100) : 0
          return (
            <div key={sf.subfo_id||idx} onClick={() => selectSubFO(sf)} className="card" style={{
              marginBottom:8, cursor:'pointer',
              border:`1px solid ${isSel?'var(--purple2)':'var(--brd)'}`,
              borderLeft:`3px solid ${isSel?'var(--purple2)':sessions>0?'var(--amber2)':'var(--brd)'}`,
            }}>
              <div className="card-body" style={{ padding:'10px 14px' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <div>
                    <span style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--purple2)', fontSize:13 }}>
                      {sf.subfo_no||sf.po_no}
                    </span>
                    {sessions > 0 && (
                      <span style={{ fontSize:10, background:'var(--amber2)', color:'#fff', borderRadius:10, padding:'1px 7px', marginLeft:6 }}>
                        Session {sessions+1}
                      </span>
                    )}
                    <span style={{ fontSize:11, color:'var(--txt3)', marginLeft:8 }}>
                      {sf.customer_name} · {sf.spec_name}
                    </span>
                  </div>
                  {sf.priority && sf.priority!=='Normal' && <StatusPill s={sf.priority} />}
                </div>
                <div style={{ display:'flex', gap:14, marginTop:6, fontSize:11, flexWrap:'wrap' }}>
                  <span>📐 Planned: <strong style={{ color:'var(--txt2)' }}>{fmt(planned,0)} m</strong></span>
                  {sessions > 0 && <span>✅ Beamed: <strong style={{ color:'var(--green2)' }}>{fmt(beamed,0)} m</strong></span>}
                  <span>⏳ Balance: <strong style={{ color:'var(--amber2)' }}>{fmt(balance,0)} m</strong></span>
                  <span>📦 <strong style={{ color:'var(--sky2)' }}>{sf.done_beams}/{sf.total_beams}</strong> beams</span>
                </div>
                {sessions > 0 && (
                  <div style={{ marginTop:6, background:'var(--surf2)', borderRadius:6, height:6, overflow:'hidden' }}>
                    <div style={{ height:'100%', width:`${pct}%`, background:'var(--green2)', transition:'width .3s' }} />
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* ── Right: Entry ── */}
      <div>
        {!selSubFO ? (
          <div className="card">
            <div className="card-body" style={{ textAlign:'center', padding:40, color:'var(--txt3)' }}>
              ← Select a Sub FO from queue
            </div>
          </div>
        ) : (
          <div className="card">
            <div className="card-hd">
              <div className="card-title">
                Weaver Beam Entry — <span style={{ color:'var(--purple2)' }}>{selSubFO.subfo_no||selSubFO.po_no}</span>
                {(selSubFO.session_count||0) > 0 && (
                  <span style={{ fontSize:11, background:'var(--amber2)', color:'#fff', borderRadius:10, padding:'2px 8px', marginLeft:8 }}>
                    Session {(selSubFO.session_count||0)+1}
                  </span>
                )}
              </div>
            </div>
            <div className="card-body">

              {/* Sub FO summary */}
              <div style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:8, padding:'10px 14px', marginBottom:12 }}>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                  {[
                    ['Sub FO',    selSubFO.subfo_no||'Direct',           'var(--purple2)'],
                    ['Planned',   fmt(plannedMetres,0)+' m',             'var(--txt2)'],
                    ['Balance',   fmt(balanceMetres,0)+' m',             'var(--amber2)'],
                    ['Input KG',  fmt(totalInputKg,2)+' kg',             'var(--green2)'],
                  ].map(([l,v,c]) => (
                    <div key={l}>
                      <div style={{ fontSize:10, color:'var(--txt3)' }}>{l}</div>
                      <div style={{ fontSize:13, fontWeight:700, color:c, fontFamily:'var(--mono)' }}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* ══ STEP 1: Scan all warp beams (skipped for backorder sessions) ══ */}
              {(() => { const isBackorder = (selSubFO?.session_count||0) > 0; return (
              <div style={{
                background: allBeamsScanned ? (isBackorder ? 'var(--surf2)' : 'var(--green-bg)') : 'var(--surf2)',
                border:`1px solid ${allBeamsScanned?'var(--green-brd,var(--brd))':'var(--brd)'}`,
                borderRadius:8, padding:'12px 14px', marginBottom:12
              }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                  <div style={{ fontWeight:700, fontSize:12, color: allBeamsScanned ? 'var(--green2)' : 'var(--txt)' }}>
                    {isBackorder
                      ? `🔒 Backorder Session #${(selSubFO?.session_count||0)+1} — Warp beams already locked to this batch (scan not required)`
                      : allBeamsScanned ? '✅ Step 1: All Warp Beams Scanned' : `⚠ Step 1: Scan Warp Beams (${scannedBeams.length}/${warpBeams.length})`}
                  </div>
                  {scannedBeams.length > 0 && !allBeamsScanned && !isBackorder && (
                    <button className="btn btng btn-sm" onClick={() => setScannedBeams([])}>Reset</button>
                  )}
                </div>

                {/* Beam chips */}
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:8 }}>
                  {warpBeams.map(wb => {
                    const isScanned = scannedBeams.includes(wb.beam_code)
                    return (
                      <div key={wb.lot_id} style={{
                        background: isScanned ? 'var(--green2)' : 'var(--surf2)',
                        border:`1px solid ${isScanned?'var(--green2)':'var(--brd)'}`,
                        borderRadius:8, padding:'5px 10px', fontSize:11,
                        color: isScanned ? '#fff' : 'var(--txt)',
                        transition:'all .2s',
                      }}>
                        {isScanned ? '✓ ' : ''}<span style={{ fontFamily:'var(--mono)', fontWeight:700 }}>{wb.beam_code||wb.lot_no}</span>
                        <span style={{ marginLeft:6, opacity:.8 }}>
                          {wb.planned_ends_this_beam||wb.planned_ends} ends · {fmt(wb.net_weight_kg,2)} kg
                        </span>
                      </div>
                    )
                  })}
                </div>

                {/* Scan input — hidden for backorder sessions */}
                {!allBeamsScanned && !isBackorder && (
                  <div style={{ display:'flex', gap:8 }}>
                    <input
                      value={warpScanInput}
                      onChange={e => setWarpScanInput(e.target.value)}
                      onKeyDown={e => e.key==='Enter' && handleWarpScan(warpScanInput)}
                      placeholder={`Scan warp beam QR (${scannedBeams.length}/${warpBeams.length} done)...`}
                      style={{ flex:1 }}
                      autoFocus
                    />
                    <QrScanButton showAlert={showAlert} onScan={code => handleWarpScan(code)} />
                    <button className="btn btng" onClick={() => handleWarpScan(warpScanInput)}>→</button>
                  </div>
                )}
              </div>
              )})()}

              {/* ══ STEP 2 + 3: Common params + Entry — only shown after all beams scanned ══ */}
              {!allBeamsScanned ? (
                <div style={{ textAlign:'center', padding:'20px', color:'var(--txt3)', fontSize:12,
                  background:'var(--surf2)', borderRadius:8, border:'1px dashed var(--brd)' }}>
                  Scan all {warpBeams.length} warp beams above to unlock entry form
                </div>
              ) : (
                <>
                  {/* ══ STEP 2: Common Batch Params ══ */}
                  <div style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:8, padding:'12px 14px', marginBottom:12 }}>
                    <div style={{ fontSize:11, fontWeight:700, color:'var(--txt2)', marginBottom:10 }}>
                      Step 2 — Machine Parameters (Common for this session)
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10 }}>
                      <Fw label="Dia Taper">
                        <input value={diaTaper} onChange={e => setDiaTaper(e.target.value)} placeholder="e.g. 468" />
                      </Fw>
                      <Fw label="RPM">
                        <input type="number" value={rpm} onChange={e => setRpm(e.target.value)} placeholder="e.g. 600" />
                      </Fw>
                      <Fw label="BS Tension">
                        <input type="number" step="0.1" value={bsTension} onChange={e => setBsTension(e.target.value)} placeholder="e.g. 19" />
                      </Fw>
                      <Fw label="Take Up Tension">
                        <input type="number" step="0.1" value={takeUpTension} onChange={e => setTakeUpTension(e.target.value)} placeholder="e.g. 160" />
                      </Fw>
                    </div>
                  </div>

                  {/* ══ STEP 3: Weaver Beam Entry ══ */}
                  <div style={{ background:'var(--surf2)', border:'1px solid var(--indigo-brd,var(--brd))', borderRadius:8, padding:'12px 14px', marginBottom:12 }}>
                    <div style={{ fontSize:11, fontWeight:700, color:'var(--txt2)', marginBottom:10 }}>
                      Step 3 — Weaver Beam Entry
                    </div>

                    {/* Metres entry + balance preview */}
                    <div style={{ marginBottom:12 }}>
                      <Fw label="Beamed Metres (this session)" req
                        note={`Balance available: ${fmt(balanceMetres,0)} m`}>
                        <input type="number" value={beamedMetres}
                          onChange={e => setBeamedMetres(e.target.value)}
                          placeholder={`max ${fmt(balanceMetres,0)} m`}
                          style={{ fontSize:16, fontWeight:700, padding:'8px 12px' }} />
                      </Fw>
                      {beamedM > 0 && (
                        <div style={{ display:'flex', gap:16, marginTop:8, fontSize:11 }}>
                          <span style={{ color:'var(--green2)', fontWeight:700 }}>
                            This session: {fmt(beamedM,1)} m
                          </span>
                          <span style={{ color: remainingAfter > 0 ? 'var(--amber2)' : 'var(--green2)', fontWeight:700 }}>
                            Remaining after: {fmt(Math.max(0,remainingAfter),1)} m
                            {remainingAfter <= 0 ? ' ✓ Complete!' : ' → Backorder'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Fabric beam */}
                    <Fw label="Fabric Beam" req note="Scan QR, camera, or select — start time auto-sets on scan">
                      <div style={{ display:'flex', gap:6, marginBottom:6 }}>
                        <input value={fabBeamScan} onChange={e => setFabBeamScan(e.target.value)}
                          onKeyDown={e => e.key==='Enter' && applyFabBeamScan(fabBeamScan)}
                          placeholder="Scan empty fabric beam QR..." style={{ flex:1 }} />
                        <QrScanButton showAlert={showAlert} onScan={code => applyFabBeamScan(code)} />
                        <button className="btn btng btn-sm" onClick={() => applyFabBeamScan(fabBeamScan)}>→</button>
                      </div>
                      <Sel value={fabBeamCode} onChange={v => {
                        setFabBeamCode(v)
                        const m = fabBeams.find(b => b.beam_code===v)
                        if (m) setFabTare(String(m.tare_weight_kg||''))
                      }} options={fabBeamOpts} ph="— Or select from list —" />
                      {fabBeamCode && (
                        <div style={{ fontSize:11, color:'var(--green2)', marginTop:4 }}>
                          ✓ {fabBeamCode} · Tare: {fabTare} kg
                        </div>
                      )}
                    </Fw>

                    <div className="form-grid fg2" style={{ marginTop:10 }}>
                      <Fw label="Tare KG">
                        <input type="number" value={fabTare} onChange={e => setFabTare(e.target.value)} placeholder="kg" />
                      </Fw>
                      <Fw label="Gross KG" req>
                        <input type="number" value={fabGross} onChange={e => setFabGross(e.target.value)} placeholder="kg" />
                      </Fw>
                      <Fw label="Actual Length (m)">
                        <input type="number" value={actualLen} onChange={e => setActualLen(e.target.value)}
                          placeholder={beamedMetres||'same as beamed'} />
                      </Fw>
                    </div>

                    {fabNet !== null && (
                      <div style={{ display:'flex', gap:12, marginTop:8, fontSize:12, padding:'6px 10px',
                        background:'var(--surf2)', borderRadius:6, border:'1px solid var(--brd)' }}>
                        <span>Net KG: <strong style={{ color:'var(--green2)', fontFamily:'var(--mono)' }}>{fabNet} kg</strong></span>
                      </div>
                    )}

                    {/* Per beam params */}
                    <div style={{ marginTop:12, paddingTop:10, borderTop:'1px solid var(--brd)' }}>
                      <div style={{ fontSize:11, color:'var(--txt3)', marginBottom:8, fontWeight:600 }}>Per Beam Data</div>
                      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10, marginBottom:10 }}>
                        <Fw label="Traverse">
                          <input value={traverse} onChange={e => setTraverse(e.target.value)} placeholder="e.g. I or II" />
                        </Fw>
                        <Fw label="Diameter">
                          <input type="number" step="0.1" value={diameter} onChange={e => setDiameter(e.target.value)} placeholder="e.g. 468" />
                        </Fw>
                        <Fw label="Hardness">
                          <input type="number" step="0.1" value={hardness} onChange={e => setHardness(e.target.value)} placeholder="e.g. 75" />
                        </Fw>
                        <Fw label="Breakage">
                          <input type="number" value={breakage} onChange={e => setBreakage(e.target.value)} placeholder="0" />
                        </Fw>
                        <Fw label="Start Time" note="Auto on beam scan">
                          <input type="datetime-local" value={startTime} onChange={e => setStartTime(e.target.value)} />
                        </Fw>
                        <Fw label="End Time" note="Auto on save">
                          <input type="datetime-local" value={endTime} onChange={e => setEndTime(e.target.value)} />
                        </Fw>
                      </div>
                    </div>

                    {/* Date + Operator */}
                    <div className="form-grid fg2" style={{ marginTop:8 }}>
                      <Fw label="Rebeam Date">
                        <input type="date" value={rebeamDate} onChange={e => setRebeamDate(e.target.value)} />
                      </Fw>
                      <Fw label="Operator">
                        <input value={operator} onChange={e => setOperator(e.target.value)} placeholder="Operator name" />
                      </Fw>
                    </div>
                  </div>

                  <div style={{ display:'flex', gap:10 }}>
                    <button className="btn btnp" onClick={save} disabled={saving}>
                      {saving ? 'Saving...' : remainingAfter > 0
                        ? `✓ Save & Create Backorder (${fmt(remainingAfter,0)} m)`
                        : '✓ Save — Complete Sub FO'}
                    </button>
                    <button className="btn btng" onClick={() => { setSelSubFO(null); setWarpBeams([]); setScannedBeams([]); resetEntryForm() }}>
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Fabric Beams ─────────────────────────────────────────────────────────────
function FabricBeamTab({ showAlert, perm }) {
  const [rows, setRows]       = useState([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const d = await api('GET', '/warp/fabric_beams')
      setRows(d?.rows ?? [])
    } catch { setRows([]) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="card">
      <div className="card-hd">
        <div className="card-title">Weaver Beams</div>
        <button className="btn btng btn-sm" onClick={load}>↺ Refresh</button>
      </div>
      <div className="card-body table-wrap">
        {loading
          ? <div style={{ padding:24, color:'var(--txt3)', fontSize:13 }}>Loading…</div>
          : (
            <table>
              <thead>
                <tr>
                  <th>Fabric Beam Lot</th><th>Beam Code</th><th>PO</th><th>Sub FO</th>
                  <th>Net KG</th><th>Length</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? rows.map((r,i) => (
                  <tr key={i}>
                    <td><LotChip code={r.fabric_beam_lot} /></td>
                    <td style={{ fontFamily:'var(--mono)', fontWeight:700, color:'var(--sky2)' }}>{r.beam_code||'—'}</td>
                    <td style={{ fontSize:11, color:'var(--txt2)' }}>{r.po_no||r.order_no||'—'}</td>
                    <td style={{ fontSize:11, color:'var(--indigo2)' }}>{r.subfo_no||'—'}</td>
                    <td className="mono">{r.net_weight_kg?fmt(r.net_weight_kg,2)+' kg':'—'}</td>
                    <td className="mono">{r.actual_length_m?fmt(r.actual_length_m,0)+' m':'—'}</td>
                    <td><StatusPill s={r.status} /></td>
                  </tr>
                )) : <EmptyRow cols={7} msg="No fabric beams yet" />}
              </tbody>
            </table>
          )}
      </div>
    </div>
  )
}