/**
 * OperatorLoom.jsx
 * Operator mode — Loom Daily Log
 * Flow: Scan loom QR / type loom_no → resolves running plan → Shift + Metres + Operator → Save
 * Fields kept:  plan_id, log_date, shift, metres_produced, operator
 * Same save() payload as LoomDailyLogTab in Fabric.jsx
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
            try { const p = JSON.parse(text); onScan(p.code || p.loom_no || p.beam_code || text) }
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

// ─── Big scan input ───────────────────────────────────────────────────────────
function ScanInput({ value, onChange, onSubmit, placeholder, autoFocus, showAlert, onScan }) {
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
          flex: 1,
          fontSize: 22,
          padding: '16px 18px',
          borderRadius: 12,
          border: '2px solid var(--brd)',
          background: 'var(--surf2)',
          color: 'var(--txt)',
          outline: 'none',
        }}
      />
      <QrScanButton showAlert={showAlert} onScan={onScan} label="📷" />
      <button
        onClick={onSubmit}
        style={{
          padding: '0 24px',
          fontSize: 20,
          borderRadius: 12,
          background: 'var(--indigo2, #6366f1)',
          color: '#fff',
          border: 'none',
          cursor: 'pointer',
          fontWeight: 700,
          minWidth: 64,
        }}
      >→</button>
    </div>
  )
}

// ─── Success screen ───────────────────────────────────────────────────────────
function SuccessScreen({ loom_no, shift, metres, onNext }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: '60vh', gap: 24, padding: 32,
    }}>
      <div style={{ fontSize: 72 }}>✅</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green2)', textAlign: 'center' }}>
        Log Saved!
      </div>
      <div style={{
        background: 'var(--surf2)', border: '1px solid var(--brd)',
        borderRadius: 16, padding: '20px 32px', textAlign: 'center', width: '100%', maxWidth: 360,
      }}>
        <div style={{ fontSize: 14, color: 'var(--txt3)', marginBottom: 6 }}>Loom</div>
        <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--green2)', fontFamily: 'var(--mono)' }}>{loom_no}</div>
        <div style={{ display: 'flex', gap: 24, justifyContent: 'center', marginTop: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Shift</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{shift}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: 'var(--txt3)' }}>Metres</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--sky2)', fontFamily: 'var(--mono)' }}>{metres} m</div>
          </div>
        </div>
      </div>
      <button
        onClick={onNext}
        style={{
          width: '100%', maxWidth: 360, padding: '18px 0', fontSize: 20,
          fontWeight: 700, borderRadius: 14, background: 'var(--indigo2, #6366f1)',
          color: '#fff', border: 'none', cursor: 'pointer',
        }}
      >
        Log Another →
      </button>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OperatorLoom({ cu, showAlert }) {
  // step: 'scan' | 'entry' | 'success'
  const [step, setStep]         = useState('scan')
  const [scanCode, setScanCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [plan, setPlan]         = useState(null)
  const [loomInfo, setLoomInfo] = useState(null)

  const [shift, setShift]     = useState('A')
  const [metres, setMetres]   = useState('')
  const [operator, setOperator] = useState(cu?.full_name || '')
  const [saving, setSaving]   = useState(false)
  const [lastLog, setLastLog] = useState(null)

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

    // 1. Try loom_floor
    const floorData = await api('GET', '/fabric/loom_floor')
    if (floorData?.rows) {
      const loom = floorData.rows.find(r =>
        r.loom_no?.toLowerCase() === code.toLowerCase() ||
        String(r.loom_id) === code
      )
      if (loom && loom.plan_id) {
        setLoomInfo({ loom_no: loom.loom_no, loom_id: loom.loom_id })
        setPlan({
          plan_id:        loom.plan_id,
          plan_no:        loom.plan_no,
          po_no:          loom.po_no,
          spec_name:      loom.spec_name,
          planned_metres: loom.planned_metres,
          produced_m:     loom.produced_m,
          metres_today:   loom.metres_today,
          loom_no:        loom.loom_no,
          loom_id:        loom.loom_id,
        })
        setScanCode('')
        setScanning(false)
        setStep('entry')
        return
      } else if (loom && !loom.plan_id) {
        showAlert(`Loom ${code} found but no running plan`, 'e')
        setScanning(false)
        return
      }
    }

    // 2. Fallback: scan/beam
    const scanData = await api('GET', `/scan/beam?code=${encodeURIComponent(code)}`)
    if (scanData?.found && scanData.fabric_beam) {
      const fb = scanData.fabric_beam
      const plansData = await api('GET', '/fabric/weaving_plans')
      if (plansData?.rows) {
        const runningPlan = plansData.rows.find(p =>
          p.fabric_beam_lot === fb.fabric_beam_lot && p.status === 'Running'
        )
        if (runningPlan) {
          setLoomInfo({ loom_no: runningPlan.loom_no, loom_id: runningPlan.loom_id })
          setPlan(runningPlan)
          setScanCode('')
          setScanning(false)
          setStep('entry')
          return
        }
      }
      showAlert(`Fabric beam found but no running plan`, 'e')
      setScanning(false)
      return
    }

    showAlert(`Loom "${code}" not found or no running plan`, 'e')
    setScanCode('')
    setScanning(false)
  }

  // ── Save log ──
  async function save() {
    if (!metres || parseFloat(metres) <= 0) return showAlert('Enter metres produced', 'e')
    setSaving(true)
    const d = await api('POST', '/fabric/loom_log', {
      plan_id:         plan.plan_id,
      plan_no:         plan.plan_no,
      loom_id:         loomInfo.loom_id,
      log_date:        today(),
      shift,
      metres_produced: parseFloat(metres),
      weft_cones_used: null,
      weft_kg_used:    null,
      meter_start:     null,
      meter_end:       null,
      downtime_mins:   0,
      downtime_reason: null,
      operator:        operator || null,
      created_by:      cu?.user_id,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')
    setLastLog({ loom_no: loomInfo.loom_no, shift, metres })
    setStep('success')
  }

  // ── Reset ──
  function reset() {
    setStep('scan'); setScanCode(''); setPlan(null); setLoomInfo(null)
    setShift('A'); setMetres(''); setLastLog(null)
  }

  const pct = plan?.planned_metres > 0
    ? Math.min(100, Math.round(((plan.produced_m || 0) / plan.planned_metres) * 100))
    : 0

  if (step === 'success') {
    return <SuccessScreen {...lastLog} onNext={reset} />
  }

  return (
    <div style={S.page}>

      {/* Header */}
      <div style={S.header}>
        <div>
          <div style={{ fontSize:16, fontWeight:700, color:'var(--txt)' }}>🧵 Loom Daily Log</div>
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
            Scan the QR on the loom or type loom number (e.g. L-01). Running plan loads automatically.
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
                <div style={{ fontSize:12, color:'var(--txt3)', marginTop:2 }}>
                  {plan.plan_no} · {plan.po_no || '—'} · {plan.spec_name || '—'}
                </div>
              </div>
              <button onClick={reset} style={{ padding:'6px 12px', fontSize:11, fontWeight:600, borderRadius:8, border:'1px solid var(--indigo-brd)', background:'transparent', color:'var(--indigo2)', cursor:'pointer' }}>
                ✕ Change
              </button>
            </div>
            <div style={{ padding:'0 16px 14px' }}>
              <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, color:'var(--txt3)', marginBottom:4 }}>
                <span>{plan.produced_m || 0} m produced</span>
                <span>{plan.planned_metres || 0} m planned</span>
              </div>
              <div style={{ height:8, background:'var(--surf3, var(--brd))', borderRadius:99, overflow:'hidden' }}>
                <div style={{ height:'100%', width:`${pct}%`, background:'var(--green2)', borderRadius:99, transition:'width .4s' }} />
              </div>
              <div style={{ fontSize:11, color:'var(--txt3)', marginTop:4 }}>
                Today so far: <strong style={{ color:'var(--amber2)' }}>{plan.metres_today || 0} m</strong>
              </div>
            </div>
          </div>

          {/* Shift selector */}
          <div style={S.card}>
            <div style={S.cardHd}>Shift</div>
            <div style={S.cardBd}>
              <div style={{ display:'flex', gap:10 }}>
                {['A', 'B', 'C'].map(s => (
                  <button
                    key={s}
                    onClick={() => setShift(s)}
                    style={{
                      flex:1, padding:'16px 0', fontSize:22, fontWeight:800, borderRadius:10,
                      background: shift === s ? 'var(--indigo)' : 'var(--surf2)',
                      color: shift === s ? '#fff' : 'var(--txt)',
                      border: `2px solid ${shift === s ? 'var(--indigo)' : 'var(--brd2)'}`,
                      cursor:'pointer', transition:'all .15s',
                    }}
                  >{s}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Metres produced */}
          <div style={S.card}>
            <div style={S.cardHd}>Metres Produced *</div>
            <div style={S.cardBd}>
              <input
                type="number"
                inputMode="decimal"
                value={metres}
                onChange={e => setMetres(e.target.value)}
                placeholder="0"
                autoFocus
                style={S.input}
              />
            </div>
          </div>

          {/* Operator */}
          <div style={S.card}>
            <div style={S.cardHd}>Operator</div>
            <div style={S.cardBd}>
              <input
                value={operator}
                onChange={e => setOperator(e.target.value)}
                placeholder="Operator name"
                style={{ ...S.input, fontFamily:'inherit', fontWeight:400 }}
              />
            </div>
          </div>

          {/* Operator */}
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--txt3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: .8 }}>
              Operator
            </div>
            <input
              value={operator}
              onChange={e => setOperator(e.target.value)}
              placeholder="Operator name"
              style={{
                width: '100%', fontSize: 20, padding: '14px 18px',
                borderRadius: 14, border: '2px solid var(--brd)', background: 'var(--surf2)',
                color: 'var(--txt)', outline: 'none', boxSizing: 'border-box',
              }}
            />
          </div>

          <button
            style={{ ...S.btnPri, opacity:(saving || !metres) ? .6 : 1 }}
            onClick={save}
            disabled={saving || !metres}
          >
            {saving ? 'Saving...' : '✓ Save Log'}
          </button>
          <button style={S.btnSec} onClick={reset}>← Scan Different Loom</button>
        </>
      )}
      </div>
    </div>
  )
}