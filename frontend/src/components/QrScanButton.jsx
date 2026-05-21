import { useState, useRef, useEffect } from 'react'

// Loads jsQR once and caches it
let jsQRPromise = null
function loadJsQR() {
  if (jsQRPromise) return jsQRPromise
  jsQRPromise = new Promise((resolve, reject) => {
    if (window.jsQR) { resolve(window.jsQR); return }
    const s = document.createElement('script')
    s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'
    s.onload = () => {
      if (window.jsQR) resolve(window.jsQR)
      else reject(new Error('jsQR failed to load'))
    }
    s.onerror = () => {
      jsQRPromise = null // allow retry
      reject(new Error('Network error loading jsQR'))
    }
    document.head.appendChild(s)
  })
  return jsQRPromise
}

export default function QrScanButton({ onScan, showAlert, label = '📷' }) {
  const [open, setOpen]       = useState(false)
  const [status, setStatus]   = useState('') // 'loading' | 'scanning' | 'error'
  const [errorMsg, setErrorMsg] = useState('')
  const videoRef  = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef    = useRef(null)
  const activeRef = useRef(false)

  function stop() {
    activeRef.current = false
    if (rafRef.current)    { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null }
    setOpen(false)
    setStatus('')
    setErrorMsg('')
  }

  async function start() {
    setOpen(true)
    setStatus('loading')
    setErrorMsg('')
    activeRef.current = true

    try {
      // 1. Load jsQR library
      const jsQR = await loadJsQR()

      // 2. Get camera stream
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
      })

      if (!activeRef.current) { stream.getTracks().forEach(t => t.stop()); return }

      streamRef.current = stream

      // 3. Attach to video element (wait for it to mount)
      await new Promise(r => setTimeout(r, 100))
      const video = videoRef.current
      if (!video) throw new Error('Camera view not ready')

      video.srcObject = stream
      await video.play()
      setStatus('scanning')

      // 4. Scan loop using canvas
      const canvas = canvasRef.current
      const ctx = canvas.getContext('2d', { willReadFrequently: true })

      function tick() {
        if (!activeRef.current) return
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width  = video.videoWidth  || 640
          canvas.height = video.videoHeight || 480
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert'
          })
          if (result && result.data) {
            stop()
            const text = result.data.trim()
            // Parse JSON QR codes (e.g. { code: 'W001' })
            try {
              const parsed = JSON.parse(text)
              onScan(parsed.code || parsed.beam_code || parsed.lot_no || text)
            } catch {
              onScan(text)
            }
            return
          }
        }
        rafRef.current = requestAnimationFrame(tick)
      }

      rafRef.current = requestAnimationFrame(tick)

    } catch (e) {
      if (!activeRef.current) return
      let msg = 'Camera failed — type code manually'
      if (e.name === 'NotAllowedError' || e.message?.includes('Permission')) {
        msg = 'Camera permission denied — please allow camera access'
      } else if (e.name === 'NotFoundError') {
        msg = 'No camera found on this device'
      } else if (e.message?.includes('jsQR')) {
        msg = 'Scanner failed to load — check internet connection'
      }
      setStatus('error')
      setErrorMsg(msg)
      showAlert(msg, 'e')
    }
  }

  useEffect(() => () => stop(), [])

  return (
    <>
      <button
        onClick={() => open ? stop() : start()}
        style={{
          padding: '12px 16px', fontSize: 18, borderRadius: 10, border: 'none',
          background: open ? '#ef4444' : 'rgba(255,255,255,0.15)',
          color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap',
          minWidth: 48,
        }}
      >
        {open ? '⏹' : label}
      </button>

      {open && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)',
          zIndex: 9999, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 16,
        }}>
          {/* Close button */}
          <button onClick={stop} style={{
            position: 'absolute', top: 16, right: 16,
            background: 'rgba(255,255,255,0.15)', border: 'none',
            color: '#fff', fontSize: 22, width: 44, height: 44,
            borderRadius: '50%', cursor: 'pointer',
          }}>✕</button>

          {/* Status text */}
          <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>
            {status === 'loading'  && '⏳ Starting camera...'}
            {status === 'scanning' && '🎯 Point camera at QR code'}
            {status === 'error'    && '⚠ Scanner error'}
          </div>

          {/* Camera view */}
          <div style={{
            position: 'relative', width: 300, height: 300,
            borderRadius: 14, overflow: 'hidden', background: '#111',
            border: '2px solid rgba(255,255,255,0.15)',
          }}>
            <video
              ref={videoRef}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              autoPlay muted playsInline
            />
            <canvas ref={canvasRef} style={{ display: 'none' }} />

            {/* Corner guides */}
            {status === 'scanning' && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                {[
                  { top: 16, left: 16,   borderTop: '3px solid #4ade80', borderLeft: '3px solid #4ade80' },
                  { top: 16, right: 16,  borderTop: '3px solid #4ade80', borderRight: '3px solid #4ade80' },
                  { bottom: 16, left: 16,  borderBottom: '3px solid #4ade80', borderLeft: '3px solid #4ade80' },
                  { bottom: 16, right: 16, borderBottom: '3px solid #4ade80', borderRight: '3px solid #4ade80' },
                ].map((s, i) => (
                  <div key={i} style={{ position: 'absolute', width: 28, height: 28, ...s }} />
                ))}
                {/* Scan line */}
                <div style={{
                  position: 'absolute', left: 16, right: 16, height: 2,
                  background: 'linear-gradient(90deg,transparent,#4ade80,transparent)',
                  animation: 'qrscanline 1.8s ease-in-out infinite',
                }} />
              </div>
            )}

            {status === 'loading' && (
              <div style={{
                position: 'absolute', inset: 0, display: 'flex',
                alignItems: 'center', justifyContent: 'center', color: '#aaa', fontSize: 13,
              }}>
                Loading...
              </div>
            )}
          </div>

          {/* Error message */}
          {status === 'error' && errorMsg && (
            <div style={{
              color: '#f87171', fontSize: 13, textAlign: 'center',
              maxWidth: 280, lineHeight: 1.5,
            }}>
              {errorMsg}
            </div>
          )}

          <button onClick={stop} style={{
            padding: '12px 32px', borderRadius: 10,
            background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)',
            color: '#fff', fontSize: 14, cursor: 'pointer',
          }}>
            Cancel
          </button>

          <style>{`
            @keyframes qrscanline {
              0%   { top: 16px }
              50%  { top: calc(100% - 16px) }
              100% { top: 16px }
            }
          `}</style>
        </div>
      )}
    </>
  )
}
