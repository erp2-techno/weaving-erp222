/**
 * OperatorLoomAssign.jsx
 * Operator mode — Loom Assign (Weaving Plans)
 * Flow: Scan Fabric Beam QR → beam info shown → dropdown of free looms → select → Save
 * Same save() payload as WeavingPlansTab in Fabric.jsx
 * No wet weight, no dates — all auto-set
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
            try { const p = JSON.parse(text); onScan(p.code || p.fabric_beam_lot || p.beam_code || text) }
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
function SuccessScreen({ beam_lot, loom_no, plan_no, onNext }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: '60vh', gap: 24, padding: 32,
    }}>
      <div style={{ fontSize: 72 }}>🏭</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green2)', textAlign: 'center' }}>
        Loom Assigned!
      </div>
      <div style={{
        background: 'var(--surf2)', border: '1px solid var(--brd)',
        borderRadius: 16, padding: '20px 32px', textAlign: 'center', width: '100%', maxWidth: 360,
      }}>
        <div style={{ fontSize: 13, color: 'var(--txt3)', marginBottom: 4 }}>Fabric Beam</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--amber2)', fontFamily: 'var(--mono)' }}>
          {beam_lot}
        </div>
        <div style={{ marginTop: 16, fontSize: 16, color: 'var(--txt3)' }}>assigned to</div>
        <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--green2)', marginTop: 8 }}>
          {loom_no}
        </div>
        {plan_no && (
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--txt3)', fontFamily: 'var(--mono)' }}>
            Plan: {plan_no}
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
      >Assign Next Beam →</button>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OperatorLoomAssign({ cu, showAlert }) {
  const [step, setStep]         = useState('scan')
  const [scanCode, setScanCode] = useState('')
  const [scanning, setScanning] = useState(false)

  // Beam + looms data
  const [beamInfo, setBeamInfo]   = useState(null)   // fabric beam record
  const [freeLooms, setFreeLooms] = useState([])
  const [selectedLoom, setSelectedLoom] = useState('')
  const [saving, setSaving]       = useState(false)
  const [lastResult, setLastResult] = useState(null)

  // ── Scan fabric beam ──
  async function handleScan(codeOverride) {
    const code = (codeOverride || scanCode).trim()
    if (!code) return
    setScanning(true)

    // Try scan/beam API
    const scanData = await api('GET', `/scan/beam?code=${encodeURIComponent(code)}`)

    if (scanData?.found && scanData.fabric_beam) {
      const fb = scanData.fabric_beam
      if (fb.status && fb.status !== 'Ready for Loom') {
        showAlert(`Beam ${fb.fabric_beam_lot || code} is "${fb.status}" — not available`, 'e')
        setScanCode(''); setScanning(false); return
      }
      setBeamInfo(fb)
      // Load free looms
      await loadFreeLooms()
      setScanCode('')
      setScanning(false)
      setStep('assign')
      return
    }

    // Try direct fabric beams list
    const fbData = await api('GET', '/warp/fabric_beams')
    if (fbData?.rows) {
      const fb = fbData.rows.find(b =>
        b.fabric_beam_lot === code ||
        b.beam_code === code
      )
      if (fb) {
        if (fb.status !== 'Ready for Loom') {
          showAlert(`Beam ${fb.fabric_beam_lot} is "${fb.status}" — not available`, 'e')
          setScanCode(''); setScanning(false); return
        }
        setBeamInfo(fb)
        await loadFreeLooms()
        setScanCode('')
        setScanning(false)
        setStep('assign')
        return
      }
    }

    showAlert(`Fabric beam "${code}" not found or not Ready for Loom`, 'e')
    setScanCode('')
    setScanning(false)
  }

  async function loadFreeLooms() {
    const d = await api('GET', '/queue/loom')
    if (d?.free_looms) setFreeLooms(d.free_looms)
    else {
      // Fallback: get all active looms not currently running
      const ld = await api('GET', '/master/looms')
      const plansData = await api('GET', '/fabric/weaving_plans')
      const runningLoomIds = new Set(
        (plansData?.rows || [])
          .filter(p => p.status === 'Running')
          .map(p => p.loom_id)
      )
      setFreeLooms(
        (ld?.rows || []).filter(l => l.status === 'Active' && !runningLoomIds.has(l.loom_id))
      )
    }
  }

  // ── Save (assign loom) ──
  async function save() {
    if (!selectedLoom) return showAlert('Select a loom', 'e')
    const loom = freeLooms.find(l => String(l.loom_id) === String(selectedLoom))
    if (!loom) return showAlert('Invalid loom selection', 'e')

    setSaving(true)
    const d = await api('POST', '/fabric/weaving_plans', {
      fabric_beam_lot:  beamInfo.fabric_beam_lot,
      fabric_beam_id:   beamInfo.fabric_beam_id || beamInfo.beam_id || null,
      po_id:            beamInfo.po_id || null,
      po_no:            beamInfo.po_no || beamInfo.order_no || null,
      subfo_id:         beamInfo.subfo_id || null,
      subfo_no:         beamInfo.subfo_label || beamInfo.subfo_no || null,
      spec_id:          beamInfo.spec_id || null,
      loom_id:          loom.loom_id,
      loom_no:          loom.loom_no,
      planned_metres:   beamInfo.actual_length_m || beamInfo.net_weight_kg || null,
      start_date:       today(),
      created_by:       cu?.user_id,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')

    setLastResult({
      beam_lot: beamInfo.fabric_beam_lot,
      loom_no:  loom.loom_no,
      plan_no:  d.plan_no,
    })
    setStep('success')
  }

  function reset() {
    setStep('scan'); setScanCode(''); setBeamInfo(null)
    setFreeLooms([]); setSelectedLoom(''); setLastResult(null)
  }

  // ─────────────────────────────────────────────────────────────────────────
  if (step === 'success') {
    return <SuccessScreen {...lastResult} onNext={reset} />
  }

  return (
    <div style={{ maxWidth: 520, margin: '0 auto', padding: '20px 16px' }}>

      {/* ── STEP 1: Scan ── */}
      {step === 'scan' && (
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--txt3)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>
            Loom Assign
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--txt)', marginBottom: 24 }}>
            Scan Fabric Beam
          </div>
          <ScanInput
            value={scanCode}
            onChange={setScanCode}
            onSubmit={() => handleScan()}
            onScan={code => { setScanCode(code); handleScan(code) }}
            showAlert={showAlert}
            placeholder="Scan fabric beam QR (FB-XXXX)..."
            autoFocus
          />
          {scanning && (
            <div style={{ textAlign: 'center', marginTop: 24, color: 'var(--txt3)', fontSize: 14 }}>
              Looking up beam...
            </div>
          )}
          <div style={{ marginTop: 20, fontSize: 12, color: 'var(--txt3)', lineHeight: 1.6 }}>
            Scan the QR code on the fabric beam (FB-XXXX). Only beams with status "Ready for Loom" can be assigned.
          </div>
        </div>
      )}

      {/* ── STEP 2: Assign ── */}
      {step === 'assign' && beamInfo && (
        <div>
          {/* Beam info card */}
          <div style={{
            background: 'var(--surf2)', border: '2px solid var(--amber2)',
            borderRadius: 14, padding: '14px 18px', marginBottom: 24,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 13, color: 'var(--txt3)', marginBottom: 2 }}>Fabric Beam</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--amber2)', fontFamily: 'var(--mono)' }}>
                  {beamInfo.fabric_beam_lot}
                </div>
                <div style={{ fontSize: 12, color: 'var(--txt3)', marginTop: 4 }}>
                  {beamInfo.po_no || beamInfo.order_no || '—'}
                  {beamInfo.subfo_label || beamInfo.subfo_no ? ` · ${beamInfo.subfo_label || beamInfo.subfo_no}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11, color: 'var(--txt3)' }}>Length</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--sky2)', fontFamily: 'var(--mono)' }}>
                  {beamInfo.actual_length_m ? `${beamInfo.actual_length_m} m` : '—'}
                </div>
              </div>
            </div>
            <button
              onClick={reset}
              style={{ marginTop: 8, fontSize: 12, color: 'var(--txt3)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
            >← Scan different beam</button>
          </div>

          {/* Loom select */}
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--txt3)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: .8 }}>
              Select Loom ({freeLooms.length} available)
            </div>

            {freeLooms.length === 0 ? (
              <div style={{
                padding: '20px', borderRadius: 12, background: 'var(--amber-bg, var(--surf2))',
                border: '1px solid var(--amber2)', color: 'var(--amber2)', textAlign: 'center', fontSize: 14,
              }}>
                ⚠ No free looms available right now
              </div>
            ) : (
              <select
                value={selectedLoom}
                onChange={e => setSelectedLoom(e.target.value)}
                style={{
                  width: '100%', fontSize: 22, padding: '16px 14px',
                  borderRadius: 14, border: `2px solid ${selectedLoom ? 'var(--green2)' : 'var(--brd)'}`,
                  background: 'var(--surf2)', color: 'var(--txt)',
                  fontWeight: selectedLoom ? 700 : 400,
                  transition: 'border-color .2s',
                }}
              >
                <option value="">— Select a loom —</option>
                {freeLooms.map(l => (
                  <option key={l.loom_id} value={l.loom_id}>
                    Loom {l.loom_no}
                  </option>
                ))}
              </select>
            )}

            {selectedLoom && (() => {
              const loom = freeLooms.find(l => String(l.loom_id) === String(selectedLoom))
              return loom ? (
                <div style={{
                  marginTop: 12, padding: '12px 16px', borderRadius: 10,
                  background: 'var(--green2)', color: '#fff',
                  fontSize: 16, fontWeight: 700, textAlign: 'center',
                }}>
                  ✓ Loom {loom.loom_no} selected
                </div>
              ) : null
            })()}
          </div>

          {/* Save */}
          <button
            onClick={save}
            disabled={saving || !selectedLoom}
            style={{
              width: '100%', padding: '20px 0', fontSize: 22, fontWeight: 800,
              borderRadius: 16, border: 'none',
              cursor: (saving || !selectedLoom) ? 'not-allowed' : 'pointer',
              background: (saving || !selectedLoom) ? 'var(--surf3, #888)' : 'var(--indigo2, #6366f1)',
              color: '#fff', transition: 'background .2s',
            }}
          >
            {saving ? 'Assigning...' : '🏭 Assign to Loom'}
          </button>
        </div>
      )}
    </div>
  )
}
