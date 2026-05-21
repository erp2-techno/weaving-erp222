import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'

// ─── jsQR loader (cached) ─────────────────────────────────────────────────────
let _jsQRPromise = null
function loadJsQR() {
  if (_jsQRPromise) return _jsQRPromise
  _jsQRPromise = new Promise((resolve, reject) => {
    if (window.jsQR) { resolve(window.jsQR); return }
    const s = document.createElement('script')
    s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'
    s.onload  = () => window.jsQR ? resolve(window.jsQR) : reject(new Error('jsQR not found'))
    s.onerror = () => { _jsQRPromise = null; reject(new Error('Failed to load scanner')) }
    document.head.appendChild(s)
  })
  return _jsQRPromise
}

// ─── QR Scanner ───────────────────────────────────────────────────────────────
function QrScanButton({ onScan, showAlert, label = '📷' }) {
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
      const jsQR   = await loadJsQR()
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
      <button onClick={() => open ? stop() : start()} style={{
        padding:'12px 16px', fontSize:18, borderRadius:10, border:'none',
        background: open ? '#ef4444' : 'rgba(255,255,255,0.15)',
        color:'#fff', cursor:'pointer',
      }}>
        {open ? '⏹' : label}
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
                {[{top:16,left:16,borderTop:'3px solid #4ade80',borderLeft:'3px solid #4ade80'},
                  {top:16,right:16,borderTop:'3px solid #4ade80',borderRight:'3px solid #4ade80'},
                  {bottom:16,left:16,borderBottom:'3px solid #4ade80',borderLeft:'3px solid #4ade80'},
                  {bottom:16,right:16,borderBottom:'3px solid #4ade80',borderRight:'3px solid #4ade80'},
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
            padding:'12px 32px', borderRadius:10, background:'rgba(255,255,255,0.12)',
            border:'1px solid rgba(255,255,255,0.25)', color:'#fff', fontSize:14, cursor:'pointer',
          }}>Cancel</button>
          <style>{`@keyframes qrscanline{0%{top:16px}50%{top:calc(100% - 16px)}100%{top:16px}}`}</style>
        </div>
      )}
    </div>
  )
}

// ─── OperatorWarp ─────────────────────────────────────────────────────────────
export default function OperatorWarp({ cu, showAlert }) {
  const [step, setStep]           = useState('queue')  // queue | info | entry | done
  const [queue, setQueue]         = useState([])
  const [beams, setBeams]         = useState([])
  const [selLot, setSelLot]       = useState(null)
  const [scanCode, setScanCode]   = useState('')
  const [beamScan, setBeamScan]   = useState('')
  const [saving, setSaving]       = useState(false)
  const [lastSaved, setLastSaved] = useState(null)

  const EMPTY = {
    beam_code:'', gross_weight_kg:'', tare_weight_kg:'',
    actual_ends:'', actual_length_m:'', remarks:'',
    oil_pct_pickup:'', beam_hardness:'', breakages:'',
    start_time:'', end_time:'',
    beam_brake:'', meas_brake:'', press_brake:'', roll_brake:'',
    nip_roll_press:'', ring:'', position:'',
    creel_tension:'', take_up_tension:'', rpm:'',
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => { loadQueue(); loadBeams() }, [])

  function loadQueue() {
    api('GET', '/queue/warp').then(d => setQueue(d?.rows ?? []))
  }
  function loadBeams() {
    api('GET', '/master/beams?type=Warp&status=Available').then(d => setBeams(d?.rows ?? []))
  }

  // auto-fill tare when beam selected from dropdown
  useEffect(() => {
    if (!form.beam_code) return
    const b = beams.find(b => b.beam_code === form.beam_code)
    if (b) set('tare_weight_kg', String(b.tare_weight_kg || ''))
  }, [form.beam_code])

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
    setStep('info')
  }

  async function handleLotScan(code) {
    const c = (code || scanCode).trim()
    if (!c) return
    const byLot = queue.find(r =>
      r.lot_no?.toLowerCase() === c.toLowerCase() || r.lot_id?.toString() === c
    )
    if (byLot) { selectLot(byLot); setScanCode(''); return }
    const d = await api('GET', `/scan/beam?code=${encodeURIComponent(c)}`)
    if (d?.found) {
      if (d.beam_master && d.beam_master.status !== 'Available') {
        showAlert(`${c} is ${d.beam_master.status} — not available`, 'e')
        setScanCode(''); return
      }
      if (d.warp_lot) {
        const q = queue.find(r => r.lot_id === d.warp_lot.lot_id)
        if (q) { selectLot(q); setScanCode(''); return }
        showAlert('Lot found but not in pending queue', 'e')
        setScanCode(''); return
      }
    }
    showAlert(`"${c}" not found in queue`, 'e')
    setScanCode('')
  }

  function applyBeamScan(code) {
    const trimmed = (code || beamScan).trim()
    if (!trimmed) return
    const match = beams.find(b => b.beam_code?.toLowerCase() === trimmed.toLowerCase())
    if (match) {
      set('beam_code', match.beam_code)
      set('tare_weight_kg', String(match.tare_weight_kg || ''))
      setBeamScan('')
      showAlert(`✓ Beam ${match.beam_code} · Tare ${match.tare_weight_kg} kg`, 's')
    } else {
      showAlert(`Beam "${trimmed}" not found`, 'e')
    }
  }

  // live calculations
  const gross     = parseFloat(form.gross_weight_kg) || 0
  const tare      = parseFloat(form.tare_weight_kg)  || 0
  const net       = gross && tare ? +(gross - tare).toFixed(3) : null
  const plannedKg = parseFloat(selLot?.planned_kg)   || 0
  const loss      = net !== null && plannedKg ? +(plannedKg - net).toFixed(3) : null
  const lossPct   = loss !== null && plannedKg ? +(loss / plannedKg * 100).toFixed(2) : null

  async function submit() {
    if (!form.beam_code)       return showAlert('Select a beam', 'e')
    if (!form.gross_weight_kg) return showAlert('Enter gross weight', 'e')
    if (!form.tare_weight_kg)  return showAlert('Enter tare weight', 'e')
    setSaving(true)
    const nowISO = new Date().toISOString()
    const toISO = (val) => {
      if (!val || val.length < 10) return null
      const d = new Date(val); return isNaN(d.getTime()) ? null : d.toISOString()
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
      oil_pct_pickup:  parseFloat(form.oil_pct_pickup) || null,
      beam_hardness:    parseFloat(form.beam_hardness)    || null,
      breakages:        parseInt(form.breakages)          || null,
      start_time:       toISO(form.start_time),
      end_time:         toISO(form.end_time) || nowISO,
      beam_brake:       parseFloat(form.beam_brake)       || null,
      meas_brake:       parseFloat(form.meas_brake)       || null,
      press_brake:      parseFloat(form.press_brake)      || null,
      roll_brake:       parseFloat(form.roll_brake)       || null,
      nip_roll_press:   parseFloat(form.nip_roll_press)   || null,
      ring:             form.ring                         || null,
      position:         form.position                     || null,
      creel_tension:    parseFloat(form.creel_tension)    || null,
      take_up_tension:  parseFloat(form.take_up_tension)  || null,
      rpm:              parseFloat(form.rpm)              || null,
      created_by:       cu?.user_id,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    setLastSaved({ lot_no: selLot.lot_no, net, lossPct })
    setSelLot(null); setForm(EMPTY); setStep('done')
    loadQueue(); loadBeams()
  }

  const S = {
    page:   { minHeight:'100vh', background:'var(--bg)', padding:'0 0 40px' },
    header: { background:'var(--surf)', borderBottom:'1px solid var(--brd)', padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between' },
    body:   { padding:'16px 14px' },
    card:   { background:'var(--surf)', border:'1px solid var(--brd)', borderRadius:12, marginBottom:12, overflow:'hidden' },
    cardHd: { padding:'12px 16px', borderBottom:'1px solid var(--brd)', fontSize:13, fontWeight:600, color:'var(--txt)', display:'flex', alignItems:'center', justifyContent:'space-between' },
    cardBd: { padding:'14px 16px' },
    label:  { fontSize:11, fontWeight:600, color:'var(--txt2)', marginBottom:5, display:'block' },
    input:  { width:'100%', fontSize:20, fontWeight:700, padding:'14px 16px', borderRadius:10, border:'2px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', fontFamily:'var(--mono)', outline:'none', boxSizing:'border-box' },
    inp2:   { width:'100%', fontSize:16, padding:'12px 14px', borderRadius:10, border:'2px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', fontFamily:'inherit', outline:'none', boxSizing:'border-box' },
    btnPri: { width:'100%', padding:'18px', fontSize:18, fontWeight:700, borderRadius:12, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer', marginTop:8 },
    btnSec: { width:'100%', padding:'14px', fontSize:15, fontWeight:600, borderRadius:12, border:'1px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', cursor:'pointer', marginTop:8 },
    mono:   { fontFamily:'var(--mono)', fontWeight:700 },
    badge:  (c) => ({ display:'inline-block', padding:'3px 10px', borderRadius:99, fontSize:11, fontWeight:700, background:c+'22', color:c, border:`1px solid ${c}44` }),
    infoRow: { display:'flex', justifyContent:'space-between', alignItems:'center', padding:'9px 0', borderBottom:'1px solid var(--brd)' },
    metricGrid: { display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:14 },
    metricBox:  (c) => ({ background:'var(--surf2)', borderRadius:10, padding:'12px 14px', borderLeft:`3px solid ${c}` }),
  }

  return (
    <div style={S.page}>

      {/* Header */}
      <div style={S.header}>
        <div>
          <div style={{ fontSize:16, fontWeight:700, color:'var(--txt)' }}>⚙ Warping</div>
          <div style={{ fontSize:11, color:'var(--txt3)', marginTop:2 }}>
            {cu?.full_name || cu?.username} · {new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short'})}
          </div>
        </div>
        <div style={{ ...S.badge('var(--amber2)'), fontSize:13 }}>{queue.length} pending</div>
      </div>

      <div style={S.body}>

        {/* ── STEP: Queue ── */}
        {step === 'queue' && (
          <>
            <div style={S.card}>
              <div style={S.cardBd}>
                <label style={S.label}>Scan Beam / Lot QR Code</label>
                <div style={{ display:'flex', gap:8 }}>
                  <input
                    style={{ ...S.input, fontSize:15, padding:'12px 14px', flex:1 }}
                    value={scanCode}
                    onChange={e => setScanCode(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleLotScan()}
                    placeholder="Scan or type beam code..."
                    autoFocus
                  />
                  <QrScanButton showAlert={showAlert} onScan={code => handleLotScan(code)} label="📷" />
                </div>
              </div>
            </div>

            <div style={{ ...S.card, textAlign:'center', padding:'28px 0' }}>
              <div style={{ fontSize:36, fontWeight:700, color:'var(--amber2)', ...S.mono }}>{queue.length}</div>
              <div style={{ fontSize:13, color:'var(--txt3)', marginTop:4 }}>
                {queue.length === 0 ? 'No pending warp lots' : `lot${queue.length > 1 ? 's' : ''} pending — scan QR to begin`}
              </div>
            </div>
          </>
        )}

        {/* ── STEP: Info (shown after scan, before entry) ── */}
        {step === 'info' && selLot && (
          <>
            {/* Lot identity banner */}
            <div style={{ ...S.card, border:'2px solid var(--indigo-brd)', background:'var(--indigo-bg)' }}>
              <div style={S.cardBd}>
                <div style={{ fontSize:11, color:'var(--indigo2)', fontWeight:700, marginBottom:4 }}>WARP LOT SCANNED</div>
                <div style={{ ...S.mono, fontSize:26, color:'var(--indigo2)', marginBottom:4 }}>{selLot.lot_no}</div>
                <div style={{ fontSize:12, color:'var(--txt2)' }}>
                  {selLot.warp_lot_no && <span style={{ color:'var(--teal2)', marginRight:10 }}>{selLot.warp_lot_no}</span>}
                  {selLot.subfo_no   && <span style={{ color:'var(--purple2)', marginRight:10 }}>{selLot.subfo_no}</span>}
                  <span>{selLot.po_no}</span>
                </div>
              </div>
            </div>

            {/* Key metrics */}
            <div style={S.metricGrid}>
              <div style={S.metricBox('var(--sky2)')}>
                <div style={S.label}>Planned ends</div>
                <div style={{ ...S.mono, fontSize:22, color:'var(--sky2)' }}>
                  {selLot.planned_ends_this_beam || selLot.planned_ends || '—'}
                </div>
                <div style={{ fontSize:11, color:'var(--txt3)' }}>this beam</div>
              </div>
              <div style={S.metricBox('var(--amber2)')}>
                <div style={S.label}>Beam length</div>
                <div style={{ ...S.mono, fontSize:22, color:'var(--amber2)' }}>
                  {fmt(selLot.planned_length_m, 0)} m
                </div>
              </div>
              <div style={S.metricBox('var(--green2)')}>
                <div style={S.label}>Planned KG</div>
                <div style={{ ...S.mono, fontSize:22, color:'var(--green2)' }}>
                  {fmt(selLot.planned_kg, 2)} kg
                </div>
              </div>
              <div style={S.metricBox('var(--txt3)')}>
                <div style={S.label}>Status</div>
                <div style={{ ...S.mono, fontSize:16, color:'var(--txt2)', marginTop:4 }}>
                  {selLot.status || 'Pending'}
                </div>
              </div>
            </div>

            {/* Full reference info */}
            <div style={S.card}>
              <div style={S.cardHd}>Reference</div>
              <div style={{ ...S.cardBd, paddingBottom:4 }}>
                {[
                  ['PO No',       selLot.po_no,                                      'var(--txt)'],
                  ['Sub FO',      selLot.subfo_no || '—',                            'var(--purple2)'],
                  ['Warp Lot',    selLot.warp_lot_no || '—',                         'var(--teal2)'],
                  ['Beam Code',   selLot.beam_code || '—',                           'var(--sky2)'],
                  ['Total Ends',  selLot.planned_ends || '—',                        'var(--indigo2)'],
                  ['Delivery',    selLot.delivery_date?.slice(0,10) || '—',          'var(--amber2)'],
                  ['Priority',    selLot.priority || 'Normal',                       selLot.priority === 'High' ? 'var(--red2)' : 'var(--txt2)'],
                ].map(([lbl, val, color]) => (
                  <div key={lbl} style={{ ...S.infoRow }}>
                    <span style={{ fontSize:13, color:'var(--txt3)' }}>{lbl}</span>
                    <span style={{ ...S.mono, fontSize:13, color }}>{val}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Progress (if partially done) */}
            {selLot.produced_m > 0 && (
              <div style={S.card}>
                <div style={S.cardHd}>Progress</div>
                <div style={S.cardBd}>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6, fontSize:13 }}>
                    <span style={{ color:'var(--txt3)' }}>Produced</span>
                    <span style={{ ...S.mono, color:'var(--green2)' }}>
                      {fmt(selLot.produced_m,0)} / {fmt(selLot.planned_length_m,0)} m
                    </span>
                  </div>
                  <div style={{ height:8, borderRadius:4, background:'var(--surf2)', overflow:'hidden' }}>
                    <div style={{
                      height:'100%', borderRadius:4, background:'var(--green2)',
                      width: `${Math.min(100, (selLot.produced_m / selLot.planned_length_m) * 100).toFixed(1)}%`
                    }} />
                  </div>
                </div>
              </div>
            )}

            {/* Actions */}
            <button style={S.btnPri} onClick={() => setStep('entry')}>
              Proceed to Entry →
            </button>
            <button style={S.btnSec} onClick={() => { setStep('queue'); setSelLot(null); setForm(EMPTY) }}>
              ← Back
            </button>
          </>
        )}

        {/* ── STEP: Entry ── */}
        {step === 'entry' && selLot && (
          <>
            {/* Compact lot banner with back-to-info button */}
            <div style={{ ...S.card, border:'2px solid var(--indigo-brd)', background:'var(--indigo-bg)' }}>
              <div style={{ ...S.cardBd, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <div>
                  <div style={{ ...S.mono, fontSize:20, color:'var(--indigo2)' }}>{selLot.lot_no}</div>
                  <div style={{ fontSize:12, color:'var(--txt3)', marginTop:2 }}>
                    {selLot.subfo_no || selLot.po_no} · {selLot.planned_ends_this_beam || selLot.planned_ends} ends · {fmt(selLot.planned_length_m,0)} m · {fmt(selLot.planned_kg,2)} kg
                  </div>
                </div>
                <button
                  onClick={() => setStep('info')}
                  style={{ padding:'6px 12px', fontSize:11, fontWeight:600, borderRadius:8, border:'1px solid var(--indigo-brd)', background:'transparent', color:'var(--indigo2)', cursor:'pointer' }}>
                  ℹ Info
                </button>
              </div>
            </div>

            {/* ── Beam selection ── */}
            <div style={S.card}>
              <div style={S.cardHd}>
                Select Warp Beam
                {form.beam_code && <span style={{ fontSize:11, color:'var(--green2)', fontWeight:400 }}>✓ {form.beam_code}</span>}
              </div>
              <div style={S.cardBd}>
                <label style={S.label}>Scan beam QR or select from list</label>
                <div style={{ display:'flex', gap:8, marginBottom:10 }}>
                  <input
                    style={{ ...S.input, fontSize:15, padding:'12px 14px', flex:1 }}
                    value={beamScan}
                    onChange={e => setBeamScan(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && applyBeamScan()}
                    placeholder="Scan or type beam code..."
                  />
                  <QrScanButton showAlert={showAlert} onScan={code => applyBeamScan(code)} label="📷" />
                  <button
                    style={{ padding:'12px 18px', fontSize:14, fontWeight:700, borderRadius:10, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer' }}
                    onClick={() => applyBeamScan()}>→</button>
                </div>
                <select
                  style={{ ...S.input, fontSize:16 }}
                  value={form.beam_code}
                  onChange={e => set('beam_code', e.target.value)}>
                  <option value="">— Or select from list —</option>
                  {beams.map(b => (
                    <option key={b.beam_code} value={b.beam_code}>
                      {b.beam_code} (tare {b.tare_weight_kg} kg)
                    </option>
                  ))}
                </select>
                {form.beam_code && (
                  <div style={{ fontSize:13, color:'var(--green2)', marginTop:8, fontWeight:600 }}>
                    ✓ {form.beam_code} · Tare: {form.tare_weight_kg} kg
                  </div>
                )}
              </div>
            </div>

            {/* ── Weights ── */}
            <div style={S.card}>
              <div style={S.cardHd}>Weights</div>
              <div style={S.cardBd}>
                <div style={{ marginBottom:14 }}>
                  <label style={S.label}>Gross Weight (kg) *</label>
                  <input style={S.input} type="number" inputMode="decimal"
                    value={form.gross_weight_kg}
                    onChange={e => set('gross_weight_kg', e.target.value)}
                    placeholder="0.000" />
                </div>
                <div>
                  <label style={S.label}>Tare Weight (kg) *</label>
                  <input
                    style={{ ...S.input, color: form.beam_code ? 'var(--txt3)' : 'var(--txt)' }}
                    type="number" inputMode="decimal"
                    value={form.tare_weight_kg}
                    onChange={e => set('tare_weight_kg', e.target.value)}
                    placeholder="auto from beam" />
                </div>
              </div>
            </div>

            {/* ── Live calculation ── */}
            {net !== null && (
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, marginBottom:12 }}>
                {[
                  ['Net KG',   `${net} kg`,                   'var(--green2)'],
                  ['Planned',  `${fmt(plannedKg,2)} kg`,      'var(--txt2)'],
                  ['Loss KG',  loss !== null ? `${loss} kg` : '—', loss > 0 ? 'var(--amber2)' : 'var(--green2)'],
                  ['Loss %',   lossPct !== null ? `${lossPct}%` : '—', lossPct > 2 ? 'var(--red2)' : lossPct > 1 ? 'var(--amber2)' : 'var(--green2)'],
                ].map(([lbl, val, color]) => (
                  <div key={lbl} style={{ background:'var(--surf2)', border:'1px solid var(--brd)', borderRadius:10, padding:'10px', textAlign:'center' }}>
                    <div style={{ fontSize:10, color:'var(--txt3)', marginBottom:3 }}>{lbl}</div>
                    <div style={{ ...S.mono, fontSize:15, color }}>{val}</div>
                  </div>
                ))}
              </div>
            )}

            {lossPct > 3 && (
              <div style={{ background:'var(--red-bg)', border:'1px solid var(--red-brd)', borderRadius:10, padding:'12px 16px', marginBottom:12, color:'var(--red2)', fontSize:13, fontWeight:600 }}>
                ⚠ High loss {lossPct}% — add remarks and inform supervisor
              </div>
            )}

            {/* ── Actuals ── */}
            <div style={S.card}>
              <div style={S.cardHd}>Actual Values</div>
              <div style={S.cardBd}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                  <div>
                    <label style={S.label}>Actual Ends</label>
                    <input style={{ ...S.input, fontSize:18 }} type="number" inputMode="numeric"
                      value={form.actual_ends}
                      onChange={e => set('actual_ends', e.target.value)}
                      placeholder={String(selLot.planned_ends_this_beam || selLot.planned_ends || '')} />
                  </div>
                  <div>
                    <label style={S.label}>Actual Length (m)</label>
                    <input style={{ ...S.input, fontSize:18 }} type="number" inputMode="numeric"
                      value={form.actual_length_m}
                      onChange={e => set('actual_length_m', e.target.value)}
                      placeholder={String(selLot.planned_length_m || '')} />
                  </div>
                </div>
              </div>
            </div>

            {/* ── Machine Settings ── */}
            <div style={S.card}>
              <div style={S.cardHd}>Machine Settings</div>
              <div style={S.cardBd}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:10 }}>
                  {[
                    ['Beam Brake',      'beam_brake'],
                    ['Meas. Brake',     'meas_brake'],
                    ['Press Brake',     'press_brake'],
                    ['Roll Brake',      'roll_brake'],
                    ['Nip Roll Press',  'nip_roll_press'],
                    ['Creel Tension',   'creel_tension'],
                    ['Take Up Tension', 'take_up_tension'],
                    ['RPM',             'rpm'],
                  ].map(([lbl, key]) => (
                    <div key={key}>
                      <label style={S.label}>{lbl}</label>
                      <input
                        style={{ ...S.input, fontSize:16 }}
                        type="number" step="0.1"
                        value={form[key]}
                        onChange={e => set(key, e.target.value)}
                        placeholder="—"
                      />
                    </div>
                  ))}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                  <div>
                    <label style={S.label}>Ring</label>
                    <input
                      style={{ ...S.input, fontSize:16 }}
                      type="text"
                      value={form.ring}
                      onChange={e => set('ring', e.target.value)}
                      placeholder="—"
                    />
                  </div>
                  <div>
                    <label style={S.label}>Position</label>
                    <input
                      style={{ ...S.input, fontSize:16 }}
                      type="text"
                      value={form.position}
                      onChange={e => set('position', e.target.value)}
                      placeholder="—"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ── Production Data ── */}
            <div style={S.card}>
              <div style={S.cardHd}>Production Data</div>
              <div style={S.cardBd}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10, marginBottom:12 }}>
                  <div>
                    <label style={S.label}>Oil % Pickup</label>
                    <input style={{ ...S.input, fontSize:16 }} type="number" step="0.1"
                      value={form.oil_pct_pickup}
                      onChange={e => set('oil_pct_pickup', e.target.value)}
                      placeholder="e.g. 12.5" />
                  </div>
                  <div>
                    <label style={S.label}>Beam Hardness</label>
                    <input style={{ ...S.input, fontSize:16 }} type="number" step="0.1"
                      value={form.beam_hardness}
                      onChange={e => set('beam_hardness', e.target.value)}
                      placeholder="e.g. 85" />
                  </div>
                  <div>
                    <label style={S.label}>Breakages</label>
                    <input style={{ ...S.input, fontSize:16 }} type="number"
                      value={form.breakages}
                      onChange={e => set('breakages', e.target.value)}
                      placeholder="0" />
                  </div>
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                  <div>
                    <label style={S.label}>Start Time</label>
                    <input style={{ ...S.input, fontSize:14, fontWeight:400, fontFamily:'inherit' }}
                      type="datetime-local" value={form.start_time}
                      onChange={e => set('start_time', e.target.value)} />
                  </div>
                  <div>
                    <label style={S.label}>End Time</label>
                    <input style={{ ...S.input, fontSize:14, fontWeight:400, fontFamily:'inherit' }}
                      type="datetime-local" value={form.end_time}
                      onChange={e => set('end_time', e.target.value)} />
                  </div>
                </div>
              </div>
            </div>

            {/* ── Remarks ── */}
            <div style={S.card}>
              <div style={S.cardBd}>
                <label style={S.label}>Remarks</label>
                <input style={S.inp2}
                  value={form.remarks}
                  onChange={e => set('remarks', e.target.value)}
                  placeholder="Optional — add note if loss is high..." />
              </div>
            </div>

            <button
              style={{ ...S.btnPri, opacity: saving ? .6 : 1 }}
              onClick={submit}
              disabled={saving}>
              {saving ? 'Saving...' : '✓ Complete Warp Beam'}
            </button>
            <button style={S.btnSec} onClick={() => setStep('info')}>
              ← Back to Info
            </button>
          </>
        )}

        {/* ── STEP: Done ── */}
        {step === 'done' && lastSaved && (
          <div style={{ textAlign:'center', padding:'40px 0' }}>
            <div style={{ fontSize:64, marginBottom:16 }}>✅</div>
            <div style={{ fontSize:22, fontWeight:700, color:'var(--green2)', marginBottom:8 }}>Warp Beam Done!</div>
            <div style={{ ...S.mono, fontSize:20, color:'var(--sky2)', marginBottom:6 }}>{lastSaved.lot_no}</div>
            <div style={{ fontSize:15, color:'var(--txt2)', marginBottom:4 }}>
              Net: <strong style={{ color:'var(--green2)' }}>{lastSaved.net} kg</strong>
            </div>
            {lastSaved.lossPct !== null && (
              <div style={{ fontSize:14, color:'var(--txt3)', marginBottom:24 }}>Loss: {lastSaved.lossPct}%</div>
            )}
            <button style={{ ...S.btnPri, maxWidth:300, margin:'0 auto' }} onClick={() => setStep('queue')}>
              Next Lot →
            </button>
          </div>
        )}

      </div>
    </div>
  )
}