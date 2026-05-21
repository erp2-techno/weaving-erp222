import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'
import { fmt, today } from '../calc.js'


// ─── jsQR loader (cached, no ZXing) ──────────────────────────────────────────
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

// ─── QR Scanner Component ─────────────────────────────────────────────────────
function QrScanButton({ onScan, showAlert, label = '📷' }) {
  const [open, setOpen]     = useState(false)
  const [status, setStatus] = useState('') // 'loading' | 'scanning' | 'error'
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
      const jsQR = await loadJsQR()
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
          canvas.width  = video.videoWidth  || 640
          canvas.height = video.videoHeight || 480
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (result?.data) {
            const text = result.data.trim()
            stop()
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
      if (e.name === 'NotAllowedError') msg = 'Camera permission denied — allow camera and retry'
      else if (e.name === 'NotFoundError') msg = 'No camera found on this device'
      else if (e.message?.includes('scanner')) msg = 'Scanner failed to load — check your connection'
      setStatus('error'); setErrMsg(msg); showAlert(msg, 'e')
    }
  }

  useEffect(() => () => stop(), [])

  return (
    <div style={{ display:'inline-block', verticalAlign:'top' }}>
      <button onClick={() => open ? stop() : start()} style={{
        padding:'12px 16px', fontSize:18, borderRadius:10, border:'none',
        background: open ? '#ef4444' : 'rgba(255,255,255,0.15)',
        color:'#fff', cursor:'pointer', whiteSpace:'nowrap'
      }}>
        {open ? '⏹' : label}
      </button>
      {open && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.92)', zIndex:9999, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:16 }}>
          <button onClick={stop} style={{ position:'absolute', top:16, right:16, background:'rgba(255,255,255,0.15)', border:'none', color:'#fff', fontSize:22, width:44, height:44, borderRadius:'50%', cursor:'pointer' }}>✕</button>
          <div style={{ color:'#fff', fontSize:14, fontWeight:600 }}>
            {status === 'loading'  && '⏳ Starting camera...'}
            {status === 'scanning' && '🎯 Point camera at QR code'}
            {status === 'error'    && '⚠ Scanner error'}
          </div>
          <div style={{ position:'relative', width:300, height:300, borderRadius:14, overflow:'hidden', background:'#000' }}>
            <video ref={videoRef} style={{ width:'100%', height:'100%', objectFit:'cover' }} autoPlay muted playsInline />
            <canvas ref={canvasRef} style={{ display:'none' }} />
          </div>
          {status === 'error' && errMsg && (
            <div style={{ color:'#f87171', fontSize:13, textAlign:'center', maxWidth:280 }}>{errMsg}</div>
          )}
          <button onClick={stop} style={{ padding:'12px 32px', borderRadius:10, background:'rgba(255,255,255,0.12)', border:'1px solid rgba(255,255,255,0.25)', color:'#fff', fontSize:14, cursor:'pointer' }}>Cancel</button>
        </div>
      )}
    </div>
  )
}

// ─── AlwaysOnScanner — camera stays open until done=true ────────────────────
function AlwaysOnScanner({ onScan, showAlert, placeholder, manualValue, onManualChange, onManualSubmit, done }) {
  const [status, setStatus] = useState('loading')
  const [errMsg, setErrMsg] = useState('')
  const videoRef   = useRef(null)
  const canvasRef  = useRef(null)
  const streamRef  = useRef(null)
  const rafRef     = useRef(null)
  const aliveRef   = useRef(false)
  const lastScanRef = useRef(0)

  async function start() {
    setStatus('loading'); setErrMsg('')
    aliveRef.current = true
    try {
      const jsQR = await loadJsQR()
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
          canvas.width  = video.videoWidth  || 640
          canvas.height = video.videoHeight || 480
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (result?.data) {
            const now = Date.now()
            if (now - lastScanRef.current > 1500) {
              lastScanRef.current = now
              const text = result.data.trim()
              let code = text
              try { const p = JSON.parse(text); code = p.code || p.beam_code || p.lot_no || text } catch {}
              onScan(code) // camera stays on — parent controls visibility via conditional render
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch (e) {
      if (!aliveRef.current) return
      let msg = 'Camera failed — type code manually'
      if (e.name === 'NotAllowedError') msg = 'Camera permission denied'
      else if (e.name === 'NotFoundError') msg = 'No camera found'
      setStatus('error'); setErrMsg(msg); showAlert(msg, 'e')
    }
  }

  function stop() {
    aliveRef.current = false
    if (rafRef.current)    { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null }
  }

  useEffect(() => { start(); return () => stop() }, [])

  // When parent signals all beams scanned — stop RAF + stream, show success
  useEffect(() => {
    if (done) stop()
  }, [done])

  if (done) return (
    <div style={{ display:'flex', alignItems:'center', gap:10, padding:'12px 14px', borderRadius:10,
      background:'var(--green-bg)', border:'1px solid var(--green-brd,#4ade80)' }}>
      <span style={{ fontSize:20 }}>✅</span>
      <span style={{ fontSize:13, fontWeight:700, color:'var(--green2)' }}>All beams scanned — camera closed</span>
    </div>
  )

  return (
    <div>
      <div style={{ position:'relative', width:'100%', maxWidth:340, height:220, borderRadius:12, overflow:'hidden', background:'#000', marginBottom:10 }}>
        <video ref={videoRef} style={{ width:'100%', height:'100%', objectFit:'cover' }} autoPlay muted playsInline />
        <canvas ref={canvasRef} style={{ display:'none' }} />
        {status === 'scanning' && (
          <div style={{ position:'absolute', inset:0, pointerEvents:'none' }}>
            {[
              { top:12, left:12, borderTop:'3px solid #4ade80', borderLeft:'3px solid #4ade80' },
              { top:12, right:12, borderTop:'3px solid #4ade80', borderRight:'3px solid #4ade80' },
              { bottom:12, left:12, borderBottom:'3px solid #4ade80', borderLeft:'3px solid #4ade80' },
              { bottom:12, right:12, borderBottom:'3px solid #4ade80', borderRight:'3px solid #4ade80' },
            ].map((s,i) => <div key={i} style={{ position:'absolute', width:24, height:24, ...s }} />)}
            <div style={{ position:'absolute', left:12, right:12, height:2,
              background:'linear-gradient(90deg,transparent,#4ade80,transparent)',
              animation:'qrscanline 1.8s ease-in-out infinite' }} />
          </div>
        )}
        {status === 'loading' && (
          <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', color:'#fff', fontSize:13 }}>
            ⏳ Starting camera...
          </div>
        )}
        {status === 'error' && (
          <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:8, padding:12 }}>
            <div style={{ color:'#f87171', fontSize:12, textAlign:'center' }}>{errMsg}</div>
            <button onClick={start} style={{ padding:'6px 14px', borderRadius:8, border:'1px solid #f87171', background:'transparent', color:'#f87171', cursor:'pointer', fontSize:12 }}>↺ Retry</button>
          </div>
        )}
      </div>
      <div style={{ display:'flex', gap:8 }}>
        <input
          style={{ flex:1, fontSize:15, padding:'10px 12px', borderRadius:8, border:'2px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', outline:'none' }}
          value={manualValue}
          onChange={onManualChange}
          onKeyDown={e => e.key==='Enter' && onManualSubmit()}
          placeholder={placeholder}
        />
        <button style={{ padding:'10px 16px', fontSize:14, fontWeight:700, borderRadius:8, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer' }}
          onClick={onManualSubmit}>→</button>
      </div>
      <style>{`@keyframes qrscanline{0%{top:12px}50%{top:calc(100% - 12px)}100%{top:12px}}`}</style>
    </div>
  )
}

// ─── OperatorRebeam ───────────────────────────────────────────────────────────
// ─── OperatorRebeam ───────────────────────────────────────────────────────────
// Floor operator page — Rebeam machine
// Flow: Scan/select Sub FO → see warp beams → add splits → enter weights → submit
export default function OperatorRebeam({ cu, showAlert }) {
  const [step, setStep]           = useState('queue')
  const [queue, setQueue]         = useState([])
  const [fabBeams, setFabBeams]   = useState([])
  const [selSubFO, setSelSubFO]   = useState(null)
  const [warpBeams, setWarpBeams] = useState([])
  const [splits, setSplits]       = useState([]) // kept for API compat
  const [scanCode, setScanCode]         = useState('')
  const [scannedBeams, setScannedBeams] = useState([])
  const [warpScanInput, setWarpScanInput] = useState('')
  const [rebeamDate, setRebeamDate]     = useState(today())
  const [operator, setOperator]   = useState(cu?.full_name || '')
  const [saving, setSaving]       = useState(false)
  const [lastSaved, setLastSaved] = useState(null)

  // Common machine params
  const [diaTaper, setDiaTaper]           = useState('')
  const [rpm, setRpm]                     = useState('')
  const [bsTension, setBsTension]         = useState('')
  const [takeUpTension, setTakeUpTension] = useState('')

  // Per beam params
  const [traverse, setTraverse]   = useState('')
  const [diameter, setDiameter]   = useState('')
  const [hardness, setHardness]   = useState('')
  const [breakage, setBreakage]   = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime]     = useState('')

  useEffect(() => { loadQueue(); loadFabBeams() }, [])

  function loadQueue() {
    api('GET', '/queue/rebeam').then(d => setQueue(d?.rows ?? []))
  }
  function loadFabBeams() {
    api('GET', '/master/beams?status=Available').then(d => {
      if (d?.rows) setFabBeams(d.rows.filter(b => b.beam_code?.toUpperCase().startsWith('W')))
    })
  }

  async function selectSubFO(sf) {
    setSelSubFO(sf); setSplits([])
    const d = await api('GET', `/warp/lots?po_id=${sf.po_id}`)
    if (d?.rows) setWarpBeams(d.rows.filter(w => w.subfo_id === sf.subfo_id && w.status === 'Completed'))
    setStep('entry')
  }

async function handleScan(code) {
    const c = (code || scanCode).trim()
    if (!c) return

    // 1. Direct subfo_no match from queue
    const bySubFO = queue.find(r =>
      r.subfo_no?.toLowerCase() === c.toLowerCase() ||
      r.po_no?.toLowerCase() === c.toLowerCase()
    )
    if (bySubFO) { await selectSubFO(bySubFO); setScanCode(''); return }

    // 2. Fabric beam scan → find its subfo
    const d = await api('GET', `/scan/beam?code=${encodeURIComponent(c)}`)
    if (d?.found) {
      if (d.fabric_beam) {
        const match = queue.find(q => q.subfo_id === d.fabric_beam.subfo_id)
        if (match) { await selectSubFO(match); setScanCode(''); return }
      }
      if (d.warp_lot) {
        const match = queue.find(q => q.subfo_id === d.warp_lot.subfo_id)
        if (match) { await selectSubFO(match); setScanCode(''); return }
      }
      showAlert('Beam found but Sub FO not ready for rebeam', 'e')
      setScanCode(''); return
    }

    showAlert(`"${c}" not found`, 'e')
    setScanCode('')
  }

  const allBeamsScanned = warpBeams.length > 0 && scannedBeams.length === warpBeams.length

  function handleWarpScan(code) {
    const trimmed = (code || '').trim()
    if (!trimmed) return
    const match = warpBeams.find(wb =>
      wb.beam_code?.toLowerCase() === trimmed.toLowerCase() ||
      wb.lot_no?.toLowerCase() === trimmed.toLowerCase()
    )
    if (!match) { showAlert(`Beam "${trimmed}" not found in this Sub FO's warp set`, 'e'); setWarpScanInput(''); return }
    if (scannedBeams.includes(match.beam_code)) { showAlert(`${match.beam_code} already scanned`, 'w'); setWarpScanInput(''); return }
    if (scannedBeams.length === 0) {
      const nowISO = new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)
      setStartTime(nowISO)
    }
    setScannedBeams(prev => [...prev, match.beam_code])
    setWarpScanInput('')
    showAlert(`✓ ${match.beam_code} scanned — ${scannedBeams.length+1}/${warpBeams.length}`, 's')
  }

  // ── Single fabric beam entry (no splits) ──
  const [fabBeamCode, setFabBeamCode] = useState('')
  const [fabBeamScan, setFabBeamScan] = useState('')
  const [fabTare, setFabTare]         = useState('')
  const [fabGross, setFabGross]       = useState('')
  const [beamedMetres, setBeamedMetres] = useState('')

  function applyFabBeamScan(code) {
    const trimmed = (code || '').trim()
    if (!trimmed) return
    const fb = fabBeams.find(b => b.beam_code?.toLowerCase() === trimmed.toLowerCase())
    if (!fb) { showAlert(`Beam "${trimmed}" not found`, 'e'); return }
    if (fb.status !== 'Available') { showAlert(`${fb.beam_code} is ${fb.status} — not available`, 'e'); return }
    setFabBeamCode(fb.beam_code)
    setFabTare(String(fb.tare_weight_kg || ''))
    setFabBeamScan('')
    showAlert(`✓ ${fb.beam_code} · Tare ${fb.tare_weight_kg} kg`, 's')
  }

  const totalInput    = warpBeams.reduce((s, b) => s + (parseFloat(b.net_weight_kg) || 0), 0)
  const plannedMetres = parseFloat(selSubFO?.planned_metres) || 0
  const beamedM       = parseFloat(beamedMetres) || 0
  const fabNet        = (parseFloat(fabGross)||0) && (parseFloat(fabTare)||0)
    ? +((parseFloat(fabGross)) - (parseFloat(fabTare))).toFixed(3) : null
  const entryValid    = allBeamsScanned && fabBeamCode && fabGross && fabTare && beamedM > 0

  async function submit() {
    if (!selSubFO)        return showAlert('Select Sub FO', 'e')
    if (!allBeamsScanned) return showAlert(`Scan all ${warpBeams.length} warp beams first`, 'e')
    if (!fabBeamCode)     return showAlert('Select fabric beam', 'e')
    if (!beamedM || beamedM <= 0) return showAlert('Enter beamed metres', 'e')
    if (!fabGross)        return showAlert('Enter gross weight', 'e')
    if (!fabTare)         return showAlert('Enter tare weight', 'e')
    setSaving(true)
    const nowISO = new Date().toISOString()
    const toISO = (val) => {
      if (!val) return null
      const d = new Date(val); return isNaN(d.getTime()) ? null : d.toISOString()
    }
    const d = await api('POST', '/warp/rebeam_entry', {
      subfo_id:         selSubFO.subfo_id,
      po_id:            selSubFO.po_id,
      po_no:            selSubFO.po_no,
      subfo_no:         selSubFO.subfo_no,
      spec_id:          selSubFO.spec_id,
      total_input_kg:   +totalInput.toFixed(3),
      rebeam_date:      rebeamDate,
      operator,
      scanned_beams:    scannedBeams.join(','),
      dia_taper:        diaTaper || null,
      rpm:              parseFloat(rpm) || null,
      bs_tension:       parseFloat(bsTension) || null,
      take_up_tension:  parseFloat(takeUpTension) || null,
      traverse:         traverse || null,
      diameter:         parseFloat(diameter) || null,
      hardness:         parseFloat(hardness) || null,
      breakage:         parseInt(breakage) || null,
      start_time:       toISO(startTime),
      end_time:         toISO(endTime) || nowISO,
      fabric_beam_code: fabBeamCode,
      beamed_metres:    beamedM,
      tare_weight_kg:   parseFloat(fabTare),
      gross_weight_kg:  parseFloat(fabGross),
      actual_length_m:  beamedM,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    const msg = d.is_complete
      ? `✓ Saved — Sub FO complete!`
      : `✓ Saved — Balance: ${d.balance_metres} m`
    showAlert(msg, 's')
    setLastSaved({ subfo_no: selSubFO.subfo_no || selSubFO.po_no, count: 1 })
    setSelSubFO(null); setWarpBeams([]); setStep('done')
    setFabBeamCode(''); setFabTare(''); setFabGross(''); setBeamedMetres(''); setFabBeamScan('')
    loadQueue(); loadFabBeams()
  }

  const S = {
    page:   { minHeight:'100vh', background:'var(--bg)', padding:'0 0 40px' },
    header: { background:'var(--surf)', borderBottom:'1px solid var(--brd)', padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between' },
    title:  { fontSize:16, fontWeight:700, color:'var(--txt)' },
    sub:    { fontSize:11, color:'var(--txt3)', marginTop:2 },
    body:   { padding:'16px 14px' },
    card:   { background:'var(--surf)', border:'1px solid var(--brd)', borderRadius:12, marginBottom:12, overflow:'hidden' },
    cardHd: { padding:'12px 16px', borderBottom:'1px solid var(--brd)', fontSize:13, fontWeight:600, color:'var(--txt)' },
    cardBd: { padding:'14px 16px' },
    label:  { fontSize:11, fontWeight:600, color:'var(--txt2)', marginBottom:5, display:'block' },
    input:  { width:'100%', fontSize:20, fontWeight:700, padding:'14px 16px', borderRadius:10, border:'2px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', fontFamily:'var(--mono)', outline:'none', boxSizing:'border-box' },
    btnPri: { width:'100%', padding:'18px', fontSize:18, fontWeight:700, borderRadius:12, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer', marginTop:8 },
    btnSec: { width:'100%', padding:'14px', fontSize:15, fontWeight:600, borderRadius:12, border:'1px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', cursor:'pointer', marginTop:8 },
    btnAdd: { width:'100%', padding:'14px', fontSize:15, fontWeight:700, borderRadius:12, border:'2px dashed var(--brd2)', background:'transparent', color:'var(--txt2)', cursor:'pointer', marginTop:4 },
    mono:   { fontFamily:'var(--mono)', fontWeight:700 },
    badge:  (color) => ({ display:'inline-block', padding:'3px 10px', borderRadius:99, fontSize:11, fontWeight:700, background:color+'22', color, border:`1px solid ${color}44` }),
    row:    { display:'flex', justifyContent:'space-between', alignItems:'center', padding:'14px 16px', borderBottom:'1px solid var(--brd)', cursor:'pointer' },
  }

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div>
          <div style={S.title}>🔄 Rebeam</div>
          <div style={S.sub}>{cu?.full_name || cu?.username} · {new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</div>
        </div>
        <div style={{ ...S.badge('var(--purple2)'), fontSize:13 }}>{queue.length} ready</div>
      </div>

      <div style={S.body}>

        {/* ── STEP: Queue ── */}
        {step === 'queue' && (
          <>
            <div style={S.card}>
              <div style={S.cardBd}>
                <label style={S.label}>Scan Warp Beam QR</label>
                <div style={{ display:'flex', gap:8 }}>
                  <input style={{ ...S.input, fontSize:15, padding:'12px 14px', flex:1 }}
                    value={scanCode} onChange={e => setScanCode(e.target.value)}
                    onKeyDown={e => e.key==='Enter' && handleScan()}
                    placeholder="Scan beam code..." />
                  <QrScanButton showAlert={showAlert} onScan={code => handleScan(code)} label="📷" />
                  <button style={{ ...S.btnPri, width:'auto', padding:'12px 18px', marginTop:0, fontSize:14, borderRadius:10 }}
                    onClick={handleScan}>GO</button>
                </div>
              </div>
            </div>

            {queue.length === 0 ? (
              <div style={{ textAlign:'center', padding:'40px 0', color:'var(--txt3)', fontSize:14 }}>
                ✓ No Sub FOs ready for rebeam
              </div>
            ) : (
              <div style={S.card}>
                <div style={S.cardHd}>Ready for Rebeam ({queue.length})</div>
                {queue.map(sf => (
                  <div key={sf.subfo_id} style={S.row} onClick={() => selectSubFO(sf)}>
                    <div>
                      <div style={{ ...S.mono, color:'var(--purple2)', fontSize:15 }}>{sf.subfo_no || sf.po_no}</div>
                      <div style={{ fontSize:12, color:'var(--txt3)', marginTop:3 }}>
                        {sf.customer_name} · {sf.spec_name} · {sf.done_beams}/{sf.total_beams} beams
                      </div>
                    </div>
                    <div style={{ textAlign:'right' }}>
                      <div style={{ ...S.mono, color:'var(--amber2)', fontSize:14 }}>{fmt(sf.planned_metres,0)} m</div>
                      <div style={{ fontSize:11, color:'var(--txt3)', marginTop:2 }}>tap →</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ── STEP: Entry ── */}
        {step === 'entry' && selSubFO && (
          <>
            {/* Banner */}
            <div style={{ ...S.card, border:'2px solid var(--purple-brd)', background:'var(--purple-bg)' }}>
              <div style={S.cardBd}>
                <div style={{ fontSize:11, color:'var(--purple2)', fontWeight:600, marginBottom:4 }}>REBEAMING</div>
                <div style={{ ...S.mono, fontSize:22, color:'var(--purple2)' }}>{selSubFO.subfo_no || selSubFO.po_no}</div>
                <div style={{ fontSize:13, color:'var(--txt2)', marginTop:4 }}>
                  {fmt(plannedMetres,0)} m · Input: {fmt(totalInput,2)} kg · {warpBeams.length} warp beams
                </div>
              </div>
            </div>

            {/* Warp beam scan confirmation */}
            {warpBeams.length > 0 && (
              <div style={{ ...S.card, border:`1px solid ${allBeamsScanned ? 'var(--green-brd,var(--brd))' : 'var(--brd)'}`, background: allBeamsScanned ? 'var(--green-bg)' : 'var(--surf)' }}>
                <div style={S.cardHd}>
                  <span>{allBeamsScanned ? '✅ All Warp Beams Scanned' : `Scan Warp Beams (${scannedBeams.length}/${warpBeams.length})`}</span>
                  {scannedBeams.length > 0 && !allBeamsScanned && (
                    <button onClick={() => setScannedBeams([])} style={{ fontSize:11, padding:'3px 10px', borderRadius:6, border:'1px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt3)', cursor:'pointer' }}>Reset</button>
                  )}
                </div>
                <div style={S.cardBd}>
                  <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:12 }}>
                    {warpBeams.map(wb => {
                      const isScanned = scannedBeams.includes(wb.beam_code)
                      return (
                        <div key={wb.lot_id} style={{ background: isScanned ? 'var(--green2)' : 'var(--surf2)', border:`1px solid ${isScanned ? 'var(--green2)' : 'var(--brd)'}`, borderRadius:8, padding:'6px 12px', fontSize:12, color: isScanned ? '#fff' : 'var(--txt)', transition:'all .2s' }}>
                          {isScanned ? '✓ ' : ''}<span style={{ ...S.mono, fontSize:13 }}>{wb.beam_code || wb.lot_no}</span>
                          <span style={{ marginLeft:6, opacity:.8 }}>{fmt(wb.net_weight_kg,2)} kg</span>
                        </div>
                      )
                    })}
                  </div>
                  <AlwaysOnScanner
                    done={allBeamsScanned}
                    onScan={code => handleWarpScan(code)}
                    showAlert={showAlert}
                    placeholder={`Scan warp beam QR (${scannedBeams.length}/${warpBeams.length} done)...`}
                    manualValue={warpScanInput}
                    onManualChange={e => setWarpScanInput(e.target.value)}
                    onManualSubmit={() => handleWarpScan(warpScanInput)}
                  />
                </div>
              </div>
            )}

            {/* Date + Operator */}
            <div style={S.card}>
              <div style={S.cardBd}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                  <div>
                    <label style={S.label}>Rebeam Date</label>
                    <input style={{ ...S.input, fontSize:15, fontWeight:400, fontFamily:'inherit' }}
                      type="date" value={rebeamDate} onChange={e => setRebeamDate(e.target.value)} />
                  </div>
                  <div>
                    <label style={S.label}>Operator</label>
                    <input style={{ ...S.input, fontSize:15, fontWeight:400, fontFamily:'inherit' }}
                      value={operator} onChange={e => setOperator(e.target.value)} placeholder="Name" />
                  </div>
                </div>
              </div>
            </div>

            {/* Machine Params */}
            <div style={S.card}>
              <div style={S.cardHd}>Machine Parameters</div>
              <div style={S.cardBd}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:10 }}>
                  <div>
                    <label style={S.label}>Dia Taper</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      value={diaTaper} onChange={e => setDiaTaper(e.target.value)} placeholder="e.g. 468" />
                  </div>
                  <div>
                    <label style={S.label}>RPM</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" value={rpm} onChange={e => setRpm(e.target.value)} placeholder="e.g. 600" />
                  </div>
                  <div>
                    <label style={S.label}>BS Tension</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" step="0.1" value={bsTension} onChange={e => setBsTension(e.target.value)} placeholder="e.g. 19" />
                  </div>
                  <div>
                    <label style={S.label}>Take Up Tension</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" step="0.1" value={takeUpTension} onChange={e => setTakeUpTension(e.target.value)} placeholder="e.g. 160" />
                  </div>
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10, marginBottom:10 }}>
                  <div>
                    <label style={S.label}>Traverse</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      value={traverse} onChange={e => setTraverse(e.target.value)} placeholder="e.g. I or II" />
                  </div>
                  <div>
                    <label style={S.label}>Diameter</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" step="0.1" value={diameter} onChange={e => setDiameter(e.target.value)} placeholder="e.g. 468" />
                  </div>
                  <div>
                    <label style={S.label}>Hardness</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" step="0.1" value={hardness} onChange={e => setHardness(e.target.value)} placeholder="e.g. 75" />
                  </div>
                  <div>
                    <label style={S.label}>Breakage</label>
                    <input style={{ ...S.input, fontSize:16, fontWeight:400, fontFamily:'inherit' }}
                      type="number" value={breakage} onChange={e => setBreakage(e.target.value)} placeholder="0" />
                  </div>
                  <div>
                    <label style={S.label}>Start Time</label>
                    <input style={{ ...S.input, fontSize:14, fontWeight:400, fontFamily:'inherit' }}
                      type="datetime-local" value={startTime} onChange={e => setStartTime(e.target.value)} />
                  </div>
                  <div>
                    <label style={S.label}>End Time</label>
                    <input style={{ ...S.input, fontSize:14, fontWeight:400, fontFamily:'inherit' }}
                      type="datetime-local" value={endTime} onChange={e => setEndTime(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>

            {/* Fabric Beam Entry */}
            <div style={S.card}>
              <div style={S.cardHd}>Fabric Beam Entry</div>
              <div style={S.cardBd}>

                <div style={{ marginBottom:14 }}>
                  <label style={S.label}>Beamed Metres *</label>
                  <input style={S.input} type="number" inputMode="decimal"
                    value={beamedMetres} onChange={e => setBeamedMetres(e.target.value)}
                    placeholder={`max ${fmt(plannedMetres,0)} m`} />
                </div>

                <div style={{ marginBottom:14 }}>
                  <label style={S.label}>Fabric Beam *</label>
                  <div style={{ display:'flex', gap:8, marginBottom:8 }}>
                    <input
                      style={{ ...S.input, fontSize:15, padding:'12px 14px', flex:1 }}
                      value={fabBeamScan}
                      onChange={e => setFabBeamScan(e.target.value)}
                      onKeyDown={e => e.key==='Enter' && applyFabBeamScan(fabBeamScan)}
                      placeholder="Scan or type fabric beam code..."
                    />
                    <QrScanButton showAlert={showAlert} onScan={code => applyFabBeamScan(code)} label="📷" />
                    <button style={{ padding:'12px 18px', fontSize:14, fontWeight:700, borderRadius:10, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer' }}
                      onClick={() => applyFabBeamScan(fabBeamScan)}>→</button>
                  </div>
                  <select style={{ ...S.input, fontSize:16, fontWeight: fabBeamCode ? 700 : 400, fontFamily: fabBeamCode ? 'var(--mono)' : 'inherit' }}
                    value={fabBeamCode} onChange={e => {
                      setFabBeamCode(e.target.value)
                      const m = fabBeams.find(b => b.beam_code === e.target.value)
                      if (m) setFabTare(String(m.tare_weight_kg || ''))
                    }}>
                    <option value="">— Or select from list —</option>
                    {fabBeams.map(b => (
                      <option key={b.beam_code} value={b.beam_code}>{b.beam_code} (tare {b.tare_weight_kg} kg)</option>
                    ))}
                  </select>
                  {fabBeamCode && (
                    <div style={{ fontSize:13, color:'var(--green2)', marginTop:6, fontWeight:600 }}>✓ {fabBeamCode} · Tare: {fabTare} kg</div>
                  )}
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:10 }}>
                  <div>
                    <label style={S.label}>Tare KG</label>
                    <input style={{ ...S.input, fontSize:18 }} type="number" inputMode="decimal"
                      value={fabTare} onChange={e => setFabTare(e.target.value)} placeholder="kg" />
                  </div>
                  <div>
                    <label style={S.label}>Gross KG *</label>
                    <input style={{ ...S.input, fontSize:18 }} type="number" inputMode="decimal"
                      value={fabGross} onChange={e => setFabGross(e.target.value)} placeholder="kg" />
                  </div>
                </div>

                {fabNet !== null && (
                  <div style={{ padding:'10px 14px', background:'var(--surf2)', borderRadius:8, fontSize:14, marginBottom:10 }}>
                    Net KG: <strong style={{ color:'var(--green2)', fontFamily:'var(--mono)' }}>{fabNet} kg</strong>
                  </div>
                )}
              </div>
            </div>

            <button style={{ ...S.btnPri, opacity: saving || !entryValid ? .5 : 1 }}
              onClick={submit} disabled={saving || !entryValid}>
              {saving ? 'Saving...' : '✓ Save Rebeam Entry'}
            </button>
            <button style={S.btnSec} onClick={() => {
      setStep('queue'); setSelSubFO(null); setWarpBeams([]); setSplits([]); setScannedBeams([]); setWarpScanInput('')
      setFabBeamCode(''); setFabTare(''); setFabGross(''); setBeamedMetres(''); setFabBeamScan('')
      setDiaTaper(''); setRpm(''); setBsTension(''); setTakeUpTension('')
      setTraverse(''); setDiameter(''); setHardness(''); setBreakage('')
      setStartTime(''); setEndTime('')
    }}>
      ← Back
    </button>
          </>
        )}

        {/* ── STEP: Done ── */}
        {step === 'done' && lastSaved && (
          <div style={{ textAlign:'center', padding:'40px 0' }}>
            <div style={{ fontSize:64, marginBottom:16 }}>✅</div>
            <div style={{ fontSize:22, fontWeight:700, color:'var(--green2)', marginBottom:8 }}>Rebeam Done!</div>
            <div style={{ ...S.mono, fontSize:18, color:'var(--purple2)', marginBottom:6 }}>{lastSaved.subfo_no}</div>
            <div style={{ fontSize:15, color:'var(--txt2)', marginBottom:24 }}>
              {lastSaved.count} fabric beam{lastSaved.count !== 1 ? 's' : ''} ready for loom
            </div>
            <button style={{ ...S.btnPri, maxWidth:300, margin:'0 auto' }} onClick={() => setStep('queue')}>
              Next Sub FO →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
