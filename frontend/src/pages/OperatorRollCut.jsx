/**
 * OperatorRollCut.jsx
 * Operator mode — Roll Cut
 * Flow: Scan Loom QR → resolves running plan → Roll Metres + Weft Lot → Save
 * Fields kept:  plan_id, cut_date, roll_metres, weft_lot_no, loom_id, loom_no
 * Fields removed: wet_weight_kg (per user requirement)
 * Same save() payload structure as RollCutTab in Fabric.jsx
 */
import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'

const today = () => new Date().toISOString().slice(0, 10)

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

// ─── QR Scanner Button ────────────────────────────────────────────────────────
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
            try { const p = JSON.parse(text); onScan(p.code || p.loom_no || p.lot_no || text) }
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
    <div style={{ display: 'inline-block', verticalAlign: 'top' }}>
      <button onClick={() => open ? stop() : start()} style={{
        padding: '12px 16px', fontSize: 18, borderRadius: 10, border: 'none',
        background: open ? '#ef4444' : 'rgba(255,255,255,0.15)',
        color: '#fff', cursor: 'pointer',
      }}>
        {open ? '⏹' : label}
      </button>
      {open && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)', zIndex: 9999,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
        }}>
          <button onClick={stop} style={{
            position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,0.15)',
            border: 'none', color: '#fff', fontSize: 22, width: 44, height: 44, borderRadius: '50%', cursor: 'pointer',
          }}>✕</button>
          <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>
            {status === 'loading'  && '⏳ Starting camera...'}
            {status === 'scanning' && '🎯 Point camera at QR code'}
            {status === 'error'    && '⚠ Scanner error'}
          </div>
          <div style={{ position: 'relative', width: 300, height: 300, borderRadius: 14, overflow: 'hidden', background: '#000' }}>
            <video ref={videoRef} style={{ width: '100%', height: '100%', objectFit: 'cover' }} autoPlay muted playsInline />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
            {status === 'scanning' && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                {[
                  { top: 16, left: 16, borderTop: '3px solid #4ade80', borderLeft: '3px solid #4ade80' },
                  { top: 16, right: 16, borderTop: '3px solid #4ade80', borderRight: '3px solid #4ade80' },
                  { bottom: 16, left: 16, borderBottom: '3px solid #4ade80', borderLeft: '3px solid #4ade80' },
                  { bottom: 16, right: 16, borderBottom: '3px solid #4ade80', borderRight: '3px solid #4ade80' },
                ].map((s, i) => <div key={i} style={{ position: 'absolute', width: 28, height: 28, ...s }} />)}
                <div style={{
                  position: 'absolute', left: 16, right: 16, height: 2,
                  background: 'linear-gradient(90deg,transparent,#4ade80,transparent)',
                  animation: 'qrscanline 1.8s ease-in-out infinite',
                }} />
              </div>
            )}
          </div>
          {status === 'error' && errMsg && (
            <div style={{ color: '#f87171', fontSize: 13, textAlign: 'center', maxWidth: 280 }}>{errMsg}</div>
          )}
          <button onClick={stop} style={{
            padding: '12px 32px', borderRadius: 10, background: 'rgba(255,255,255,0.12)',
            border: '1px solid rgba(255,255,255,0.25)', color: '#fff', fontSize: 14, cursor: 'pointer',
          }}>Cancel</button>
          <style>{`@keyframes qrscanline{0%{top:16px}50%{top:calc(100% - 16px)}100%{top:16px}}`}</style>
        </div>
      )}
    </div>
  )
}

// ─── Scan input ───

// ─── Scan input ───────────────────────────────────────────────────────────────
function ScanInput({ value, onChange, onSubmit, onScan, showAlert, placeholder, autoFocus }) {
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && onSubmit()}
        placeholder={placeholder}
        autoFocus={autoFocus}
        inputMode="text"
        style={{
          flex: 1, fontSize: 22, padding: '16px 18px',
          borderRadius: 12, border: '2px solid var(--brd)',
          background: 'var(--surf2)', color: 'var(--txt)', outline: 'none',
        }}
      />
      <QrScanButton showAlert={showAlert} onScan={onScan} label="📷" />
      <button
        onClick={onSubmit}
        style={{
          padding: '0 24px', fontSize: 20, borderRadius: 12,
          background: 'var(--indigo2, #6366f1)', color: '#fff',
          border: 'none', cursor: 'pointer', fontWeight: 700, minWidth: 64,
        }}
      >→</button>
    </div>
  )
}

// ─── Success screen ───────────────────────────────────────────────────────────
function SuccessScreen({ roll_no, loom_no, metres, fabric_lot_id, plan_auto_closed, onNext }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: '60vh', gap: 24, padding: 32,
    }}>
      <div style={{ fontSize: 72 }}>🎉</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green2)', textAlign: 'center' }}>
        Roll Saved!
      </div>
      <div style={{
        background: 'var(--surf2)', border: '1px solid var(--brd)',
        borderRadius: 16, padding: '20px 32px', textAlign: 'center', width: '100%', maxWidth: 360,
      }}>
        <div style={{ fontSize: 13, color: 'var(--txt3)', marginBottom: 4 }}>Roll Number</div>
        <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--teal2)', fontFamily: 'var(--mono)' }}>
          {roll_no || 'Auto-assigned'}
        </div>
        <div style={{ display: 'flex', gap: 24, justifyContent: 'center', marginTop: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Loom</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--green2)' }}>{loom_no}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Metres</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--sky2)', fontFamily: 'var(--mono)' }}>{metres} m</div>
          </div>
        </div>
        {fabric_lot_id && (
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--teal2)' }}>
            ✓ Fabric lot updated
          </div>
        )}
        {plan_auto_closed && (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--amber2)', fontWeight: 700 }}>
            ✓ Plan complete — Loom released
          </div>
        )}
      </div>
      <button
        onClick={onNext}
        style={{
          width: '100%', maxWidth: 360, padding: '18px 0', fontSize: 20,
          fontWeight: 700, borderRadius: 14,
          background: 'var(--indigo2, #6366f1)',
          color: '#fff', border: 'none', cursor: 'pointer',
        }}
      >Next Roll →</button>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OperatorRollCut({ cu, showAlert }) {
  const [step, setStep]         = useState('scan')
  const [scanCode, setScanCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [plan, setPlan]         = useState(null)
  const [loomInfo, setLoomInfo] = useState(null)

  // Weft lot state
  const [weftLots, setWeftLots]     = useState([])
  const [weftScan, setWeftScan]     = useState('')
  const [weftLotNo, setWeftLotNo]   = useState('')
  const [weftLoading, setWeftLoading] = useState(false)

  // Form
  const [rollMetres, setRollMetres] = useState('')
  const [saving, setSaving]         = useState(false)
  const [lastResult, setLastResult] = useState(null)

  const S = {
    page:   { minHeight:'100vh', background:'var(--bg)', padding:'0 0 40px' },
    header: { background:'var(--surf)', borderBottom:'1px solid var(--brd)', padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between' },
    body:   { padding:'16px 14px' },
    card:   { background:'var(--surf)', border:'1px solid var(--brd)', borderRadius:12, marginBottom:12, overflow:'hidden' },
    cardHd: { padding:'12px 16px', borderBottom:'1px solid var(--brd)', fontSize:13, fontWeight:600, color:'var(--txt)', display:'flex', alignItems:'center', justifyContent:'space-between' },
    cardBd: { padding:'14px 16px' },
    label:  { fontSize:11, fontWeight:600, color:'var(--txt2)', marginBottom:5, display:'block' },
    input:  { width:'100%', fontSize:20, fontWeight:700, padding:'14px 16px', borderRadius:10, border:'2px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', fontFamily:'var(--mono)', outline:'none', boxSizing:'border-box' },
    btnPri: { width:'100%', padding:'18px', fontSize:18, fontWeight:700, borderRadius:12, border:'none', background:'var(--indigo)', color:'#fff', cursor:'pointer', marginTop:8 },
    btnSec: { width:'100%', padding:'14px', fontSize:15, fontWeight:600, borderRadius:12, border:'1px solid var(--brd2)', background:'var(--surf2)', color:'var(--txt)', cursor:'pointer', marginTop:8 },
    mono:   { fontFamily:'var(--mono)', fontWeight:700 },
    badge:  (c) => ({ display:'inline-block', padding:'3px 10px', borderRadius:99, fontSize:11, fontWeight:700, background:c+'22', color:c, border:`1px solid ${c}44` }),
  }

  // ── Scan loom → find running plan ──
  async function handleScan(codeOverride) {
    const code = (codeOverride || scanCode).trim()
    if (!code) return
    setScanning(true)

    // Check loom floor first
    const floorData = await api('GET', '/fabric/loom_floor')
    if (floorData?.rows) {
      const loom = floorData.rows.find(r =>
        r.loom_no?.toLowerCase() === code.toLowerCase() ||
        String(r.loom_id) === code
      )
      if (loom && loom.plan_id) {
        await loadPlanAndWeft(loom)
        setScanCode('')
        setScanning(false)
        return
      } else if (loom && !loom.plan_id) {
        showAlert(`Loom ${code} has no running plan`, 'e')
        setScanning(false)
        return
      }
    }

    // Fallback: fabric beam scan
    const scanData = await api('GET', `/scan/beam?code=${encodeURIComponent(code)}`)
    if (scanData?.found && scanData.fabric_beam) {
      const plansData = await api('GET', '/fabric/weaving_plans')
      if (plansData?.rows) {
        const runningPlan = plansData.rows.find(p =>
          p.fabric_beam_lot === scanData.fabric_beam.fabric_beam_lot && p.status === 'Running'
        )
        if (runningPlan) {
          const loomRow = {
            plan_id: runningPlan.plan_id, plan_no: runningPlan.plan_no,
            po_no: runningPlan.po_no, spec_name: null,
            planned_metres: runningPlan.planned_metres,
            produced_m: runningPlan.produced_m,
            metres_today: 0,
            loom_no: runningPlan.loom_no,
            loom_id: runningPlan.loom_id,
            fabric_width_inch: runningPlan.fabric_width_inch,
            spec_id: runningPlan.spec_id,
          }
          await loadPlanAndWeft(loomRow)
          setScanCode('')
          setScanning(false)
          return
        }
      }
    }

    showAlert(`No running plan found for "${code}"`, 'e')
    setScanCode('')
    setScanning(false)
  }

  async function loadPlanAndWeft(loom) {
    setLoomInfo({ loom_no: loom.loom_no, loom_id: loom.loom_id })
    setPlan(loom)
    setStep('entry')

    // Load weft lots from spec — 3 fallback paths to resolve spec_id
    setWeftLoading(true)
    let specId = loom.spec_id

    // Fallback 1: get spec_id from weaving plan
    if (!specId && loom.plan_id) {
      const plansData = await api('GET', '/fabric/weaving_plans')
      const p = plansData?.rows?.find(r => String(r.plan_id) === String(loom.plan_id))
      specId = p?.spec_id
      // Fallback 2: get spec_id from fabric beam if plan didn't have it
      if (!specId && p?.fabric_beam_lot) {
        const fbData = await api('GET', '/warp/fabric_beams')
        const fb = fbData?.rows?.find(b => b.fabric_beam_lot === p.fabric_beam_lot)
        specId = fb?.spec_id
      }
      // Fallback 3: get spec_id from production order
      if (!specId && p?.po_id) {
        const poData = await api('GET', `/planning/orders/${p.po_id}`)
        specId = poData?.spec_id
      }
    }

    console.log('OperatorRollCut — resolved specId:', specId, 'for loom:', loom.loom_no)

    if (specId) {
      const specData = await api('GET', '/master/fabric_specs')
      const spec = specData?.rows?.find(s => String(s.spec_id) === String(specId))
      console.log('OperatorRollCut — spec:', spec?.spec_name, 'weft_yarn_id:', spec?.weft_yarn_id)
      if (spec?.weft_yarn_id) {
        const yd = await api('GET', `/yarn/lots?yarn_id=${spec.weft_yarn_id}`)
        const lots = yd?.rows?.filter(l => (parseFloat(l.balance_kg) || 0) > 0) ?? []
        console.log('OperatorRollCut — weft lots found:', lots.length)
        setWeftLots(lots)
      } else {
        console.warn('OperatorRollCut — spec has no weft_yarn_id')
        setWeftLots([])
      }
    } else {
      console.warn('OperatorRollCut — could not resolve spec_id from loom/plan/beam/po')
      setWeftLots([])
    }
    setWeftLoading(false)
  }

  // ── Weft lot scan ──
  function handleWeftScan(codeOverride) {
    const code = (codeOverride || weftScan).trim()
    if (!code) return
    const match = weftLots.find(l =>
      l.lot_no?.toLowerCase() === code.toLowerCase()
    )
    if (match) {
      setWeftLotNo(match.lot_no)
      setWeftScan('')
      showAlert(`✓ Weft lot ${match.lot_no} selected`, 's')
    } else {
      // Accept as-typed even if not in list
      setWeftLotNo(code)
      setWeftScan('')
      showAlert(`Weft lot set to ${code}`, 's')
    }
  }

  // ── Save ──
  async function save() {
    if (!rollMetres || parseFloat(rollMetres) <= 0)
      return showAlert('Enter roll metres', 'e')
    if (!weftLotNo)
      return showAlert('Select weft lot', 'e')

    setSaving(true)
    const d = await api('POST', '/fabric/roll_cut', {
      plan_id:        plan.plan_id,
      plan_no:        plan.plan_no,
      loom_id:        loomInfo.loom_id,
      loom_no:        loomInfo.loom_no,
      cut_date:       today(),
      roll_metres:    parseFloat(rollMetres),
      wet_weight_kg:  null,   // removed in operator mode
      weft_lot_no:    weftLotNo,
      remarks:        null,
      created_by:     cu?.user_id,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')

    setLastResult({
      roll_no:         d.roll_no,
      loom_no:         loomInfo.loom_no,
      metres:          rollMetres,
      fabric_lot_id:   d.fabric_lot_id,
      plan_auto_closed: d.plan_auto_closed,
    })
    setStep('success')
  }

  function reset() {
    setStep('scan'); setScanCode(''); setPlan(null); setLoomInfo(null)
    setWeftLots([]); setWeftScan(''); setWeftLotNo('')
    setRollMetres(''); setLastResult(null)
  }

  const pct = plan?.planned_metres > 0
    ? Math.min(100, Math.round(((plan.produced_m || 0) / plan.planned_metres) * 100))
    : 0

  // ─────────────────────────────────────────────────────────────────────────
  if (step === 'success') {
    return <SuccessScreen {...lastResult} onNext={reset} />
  }

  return (
    <div style={S.page}>

      {/* Header */}
      <div style={S.header}>
        <div>
          <div style={{ fontSize:16, fontWeight:700, color:'var(--txt)' }}>🎉 Roll Cut</div>
          <div style={{ fontSize:11, color:'var(--txt3)', marginTop:2 }}>
            {cu?.full_name || cu?.username} · {new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short'})}
          </div>
        </div>
      </div>

      <div style={S.body}>

      {/* ── STEP 1: Scan ── */}
      {step === 'scan' && (
        <>
          <div style={S.card}>
            <div style={S.cardBd}>
              <label style={S.label}>Scan Loom QR Code</label>
              <ScanInput
                value={scanCode}
                onChange={setScanCode}
                onSubmit={() => handleScan()}
                onScan={code => handleScan(code)}
                showAlert={showAlert}
                placeholder="Scan loom QR or type loom no..."
                autoFocus
              />
              {scanning && (
                <div style={{ textAlign:'center', marginTop:12, color:'var(--txt3)', fontSize:13 }}>
                  Looking up loom...
                </div>
              )}
            </div>
          </div>
          <div style={{ fontSize:12, color:'var(--txt3)', lineHeight:1.6, padding:'0 4px' }}>
            System finds the running plan and loads weft lots automatically.
          </div>
        </>
      )}

      {/* ── STEP 2: Entry ── */}
      {step === 'entry' && plan && (
        <>
          {/* Plan banner */}
          <div style={{ ...S.card, border:'2px solid var(--indigo-brd)', background:'var(--indigo-bg)' }}>
            <div style={{ ...S.cardBd, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <div>
                <div style={{ fontSize:11, color:'var(--indigo2)', fontWeight:700, marginBottom:2 }}>LOOM ACTIVE</div>
                <div style={{ ...S.mono, fontSize:24, color:'var(--indigo2)' }}>{loomInfo.loom_no}</div>
                <div style={{ fontSize:12, color:'var(--txt3)', marginTop:2 }}>{plan.plan_no} · {plan.po_no || '—'}</div>
              </div>
              <button onClick={reset} style={{ padding:'6px 12px', fontSize:11, fontWeight:600, borderRadius:8, border:'1px solid var(--indigo-brd)', background:'transparent', color:'var(--indigo2)', cursor:'pointer' }}>
                ✕ Change
              </button>
            </div>
            <div style={{ padding:'0 16px 14px' }}>
              <div style={{ height:6, background:'var(--surf3, var(--brd))', borderRadius:99, overflow:'hidden' }}>
                <div style={{ height:'100%', width:`${pct}%`, background:'var(--green2)', borderRadius:99 }} />
              </div>
              <div style={{ fontSize:11, color:'var(--txt3)', marginTop:4 }}>
                {plan.produced_m || 0} / {plan.planned_metres || 0} m ({pct}%)
              </div>
            </div>
          </div>

          {/* Roll metres */}
          <div style={S.card}>
            <div style={S.cardHd}>Roll Metres *</div>
            <div style={S.cardBd}>
              <input
                type="number"
                inputMode="decimal"
                value={rollMetres}
                onChange={e => setRollMetres(e.target.value)}
                placeholder="0"
                autoFocus
                style={S.input}
              />
            </div>
          </div>

          {/* Weft lot */}
          <div style={S.card}>
            <div style={S.cardHd}>
              Weft Lot *
              {weftLotNo && <span style={{ fontSize:11, color:'var(--green2)', fontWeight:400 }}>✓ {weftLotNo}</span>}
            </div>
            <div style={S.cardBd}>
              {weftLoading ? (
                <div style={{ fontSize:13, color:'var(--txt3)' }}>Loading weft lots...</div>
              ) : weftLots.length > 0 ? (
                <select
                  value={weftLotNo}
                  onChange={e => { if (e.target.value) setWeftLotNo(e.target.value) }}
                  style={{ ...S.input, fontSize:16, fontWeight: weftLotNo ? 700 : 400 }}
                >
                  <option value="">— Select weft lot —</option>
                  {weftLots.map(l => (
                    <option key={l.lot_no} value={l.lot_no}>
                      {l.lot_no} — {parseFloat(l.balance_kg || 0).toFixed(1)} kg free
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <div style={{ fontSize:12, color:'var(--amber2)', marginBottom:8 }}>No weft lots loaded — type lot number below</div>
                  <input
                    value={weftLotNo}
                    onChange={e => setWeftLotNo(e.target.value)}
                    placeholder="Type weft lot no..."
                    style={S.input}
                  />
                </>
              )}
              {weftLotNo && (
                <div style={{ fontSize:13, color:'var(--green2)', marginTop:8, fontWeight:600 }}>✓ {weftLotNo} selected</div>
              )}
            </div>
          </div>

          <button
            style={{ ...S.btnPri, opacity:(saving || !rollMetres || !weftLotNo) ? .6 : 1 }}
            onClick={save}
            disabled={saving || !rollMetres || !weftLotNo}
          >
            {saving ? 'Saving...' : '✓ Save Roll'}
          </button>
          <button style={S.btnSec} onClick={reset}>← Scan Different Loom</button>
        </>
      )}
      </div>
    </div>
  )
}