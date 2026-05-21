/**
 * Waterjet Weaving ERP — Shared UI Components v5.0
 *
 * Exports (all named):
 *   Tabs, Fw, Sel, LotChip, LiveLot, EmptyRow
 *   Stat, Pill, StatusPill
 *   EditBtn, DelBtn
 *   EditModal, ConfirmModal
 *   SvgIco
 *   QrCodeCanvas, QrLabel          ← NEW in v5.0
 */

import { useState, useEffect, useRef } from 'react'

// ─── Tabs ─────────────────────────────────────────────────────────────────────
/**
 * Horizontal tab bar.
 * items: array of [key, label]  OR  [{key, label}]
 * active: current key
 * onChange(key)
 */
export function Tabs({ items = [], active, onChange }) {
  return (
    <div className="tabs">
      {items.map(item => {
        const [k, lbl] = Array.isArray(item) ? item : [item.key, item.label]
        return (
          <button
            key={k}
            className={`tab-btn ${active === k ? 'active' : ''}`}
            onClick={() => onChange(k)}
          >
            {lbl}
          </button>
        )
      })}
    </div>
  )
}

// ─── Fw (Form widget / label wrapper) ─────────────────────────────────────────
/**
 * Wraps a form field with a label and optional note.
 * req: show red asterisk
 * note: small hint text below
 */
export function Fw({ label, children, req, note }) {
  return (
    <div className="fw">
      <label>
        {label}
        {req && <span style={{ color: 'var(--red2)', marginLeft: 2 }}>*</span>}
      </label>
      {children}
      {note && <div style={{ fontSize: 10, color: 'var(--txt3)', marginTop: 2 }}>{note}</div>}
    </div>
  )
}

// ─── Sel (Select / dropdown) ──────────────────────────────────────────────────
/**
 * Styled <select>.
 * options: [{id, label}]
 * ph: placeholder text (shown when value is empty)
 * value / onChange(value)
 */
export function Sel({ value, onChange, options = [], ph = 'Select…' }) {
  return (
    <select
      value={value ?? ''}
      onChange={e => onChange(e.target.value === '' ? '' : e.target.value)}
      className="sel"
    >
      <option value="">{ph}</option>
      {options.map(o => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  )
}

// ─── LotChip ──────────────────────────────────────────────────────────────────
/** Small monospace chip for lot numbers / codes. */
export function LotChip({ code, color }) {
  if (!code) return null
  return (
    <span style={{
      display: 'inline-block',
      fontFamily: 'var(--mono)',
      fontSize: 11,
      fontWeight: 700,
      padding: '2px 7px',
      borderRadius: 6,
      background: 'var(--surf2)',
      border: '1px solid var(--brd)',
      color: color || 'var(--sky2)',
      whiteSpace: 'nowrap',
    }}>
      {code}
    </span>
  )
}

// ─── LiveLot ──────────────────────────────────────────────────────────────────
/**
 * Editable lot input + camera scan button combo.
 * Used for scan-or-type inputs in Warp / Rebeam.
 */
export function LiveLot({ value, onChange, onScan, showAlert, placeholder = 'Scan or type lot…' }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ flex: 1 }}
      />
    </div>
  )
}

// ─── EmptyRow ─────────────────────────────────────────────────────────────────
/** Full-width "no data" row for tables. */
export function EmptyRow({ cols = 4, msg = 'No data' }) {
  return (
    <tr>
      <td colSpan={cols} style={{
        textAlign: 'center',
        padding: '28px 16px',
        color: 'var(--txt3)',
        fontSize: 12,
        fontStyle: 'italic',
      }}>
        {msg}
      </td>
    </tr>
  )
}

// ─── Stat ─────────────────────────────────────────────────────────────────────
/**
 * Single KPI card.
 * val: main number / text
 * lbl: label below
 * color: accent color
 * sub: small sub-text
 */
export function Stat({ val, lbl, color, sub }) {
  return (
    <div className="stat">
      <div className="stat-val" style={color ? { color } : {}}>
        {val ?? '—'}
      </div>
      <div className="stat-lbl">{lbl}</div>
      {sub && <div style={{ fontSize: 10, color: 'var(--txt3)', marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

// ─── Pill ─────────────────────────────────────────────────────────────────────
/** Inline coloured badge. */
export function Pill({ label, color = 'var(--sky2)', bg }) {
  return (
    <span style={{
      display: 'inline-block',
      fontSize: 10,
      fontWeight: 700,
      padding: '2px 8px',
      borderRadius: 10,
      color,
      background: bg || 'var(--surf2)',
      border: `1px solid ${color}33`,
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

// ─── StatusPill ───────────────────────────────────────────────────────────────
/** Auto-coloured status badge based on status string. */
const STATUS_COLORS = {
  'Active':         ['#16a34a', '#dcfce7'],
  'Confirmed':      ['#2563eb', '#dbeafe'],
  'Running':        ['#d97706', '#fef3c7'],
  'On Loom':        ['#7c3aed', '#f3e8ff'],
  'Completed':      ['#0891b2', '#cffafe'],
  'Consumed':       ['#6b7280', '#f3f4f6'],
  'Pending':        ['#ca8a04', '#fef9c3'],
  'Pending QC':     ['#ea580c', '#fff7ed'],
  'In-store':       ['#16a34a', '#dcfce7'],
  'Ready for Loom': ['#0284c7', '#e0f2fe'],
  'In Use':         ['#d97706', '#fef3c7'],
  'Available':      ['#16a34a', '#dcfce7'],
  'Yarn Reserved':  ['#7c3aed', '#f3e8ff'],
  'Backorder':      ['#dc2626', '#fee2e2'],
  'Draft':          ['#6b7280', '#f3f4f6'],
  'Dispatched':     ['#0891b2', '#cffafe'],
  'Rejected':       ['#dc2626', '#fee2e2'],
  'Maintenance':    ['#ea580c', '#fff7ed'],
  'Inactive':       ['#6b7280', '#f3f4f6'],
  'Archived':       ['#9ca3af', '#f9fafb'],
}

export function StatusPill({ s }) {
  if (!s) return null
  const [color, bg] = STATUS_COLORS[s] || ['#6b7280', '#f3f4f6']
  return <Pill label={s} color={color} bg={bg} />
}

// ─── EditBtn ──────────────────────────────────────────────────────────────────
export function EditBtn({ onClick }) {
  return (
    <button
      className="btn btng btn-sm"
      onClick={onClick}
      title="Edit"
      style={{ padding: '3px 8px', marginRight: 4 }}
    >
      ✏
    </button>
  )
}

// ─── DelBtn ───────────────────────────────────────────────────────────────────
export function DelBtn({ onClick }) {
  return (
    <button
      className="btn btnr btn-sm"
      onClick={onClick}
      title="Delete"
      style={{ padding: '3px 8px' }}
    >
      ✕
    </button>
  )
}

// ─── EditModal ────────────────────────────────────────────────────────────────
/**
 * Slide-up / overlay modal for create/edit forms.
 * open: boolean
 * title: string
 * onSave(): called when Save clicked
 * onClose(): called to dismiss
 * saveLabel: custom button label (default 'Save')
 */
export function EditModal({ open, title, children, onSave, onClose, saveLabel = 'Save' }) {
  useEffect(() => {
    if (open) document.body.style.overflow = 'hidden'
    else document.body.style.overflow = ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  if (open === false) return null

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-hd">
          <div className="modal-title">{title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {children}
        </div>
        <div className="modal-ft">
          <button className="btn btng btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btnp btn-sm" onClick={onSave}>{saveLabel}</button>
        </div>
      </div>
    </div>
  )
}

// ─── ConfirmModal ─────────────────────────────────────────────────────────────
/**
 * Simple yes/no confirmation dialog.
 * open: boolean
 * title: string
 * msg: confirmation message
 * onConfirm(): proceed
 * onClose(): cancel
 * danger: use red confirm button (default true)
 */
export function ConfirmModal({ open, title, msg, onConfirm, onClose, danger = true }) {
  if (!open) return null

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" style={{ maxWidth: 400 }}>
        <div className="modal-hd">
          <div className="modal-title">{title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 13, color: 'var(--txt2)', lineHeight: 1.5 }}>{msg}</div>
        </div>
        <div className="modal-ft">
          <button className="btn btng btn-sm" onClick={onClose}>Cancel</button>
          <button
            className={`btn ${danger ? 'btnr' : 'btnp'} btn-sm`}
            onClick={() => { onConfirm(); onClose() }}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── SvgIco ───────────────────────────────────────────────────────────────────
/** Sidebar icon renderer — maps page key to SVG path. */
const ICO = {
  dashboard:    'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  planning:     'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
  yarn:         'M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4',
  warp:         'M4 6h16M4 10h16M4 14h16M4 18h16',
  fabric:       'M21 3l-6 6m0 0l-6-6m6 6V21',
  qc:           'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  master:       'M4 7v10c0 2 1 3 3 3h10c2 0 3-1 3-3V7c0-2-1-3-3-3H7C5 4 4 5 4 7zm4 0h8M8 12h8M8 16h4',
  reports:      'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  admin:        'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
  default:      'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
}

export function SvgIco({ k }) {
  const d = ICO[k] || ICO.default
  return (
    <svg
      width="15" height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d={d} />
    </svg>
  )
}

// ─── QrCodeCanvas ─────────────────────────────────────────────────────────────
/**
 * NEW v5.0 — Renders a QR code onto a <canvas> using qrcode.js CDN.
 * code: string to encode
 * size: canvas dimensions in px (default 128)
 *
 * Lazy-loads qrcode.js from CDN on first use.
 */
function loadQRLib() {
  return new Promise((resolve, reject) => {
    if (window.QRCode) { resolve(window.QRCode); return }
    const s = document.createElement('script')
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js'
    s.onload = () => window.QRCode ? resolve(window.QRCode) : reject(new Error('QRCode not available'))
    s.onerror = () => reject(new Error('Failed to load QR library'))
    document.head.appendChild(s)
  })
}

export function QrCodeCanvas({ code, size = 128 }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!code || !ref.current) return
    let cancelled = false
    loadQRLib()
      .then(QRCode => {
        if (cancelled || !ref.current) return
        QRCode.toCanvas(ref.current, code, {
          width: size,
          margin: 1,
          color: { dark: '#000000', light: '#ffffff' },
        }).catch(() => {})
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [code, size])

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      style={{ display: 'block' }}
    />
  )
}

// ─── QrLabel ──────────────────────────────────────────────────────────────────
/**
 * NEW v5.0 — 2×2 inch print label: QR image + code text + type caption.
 * code: e.g. "WL-0045"
 * type: e.g. "Warp Lot", "Fabric Beam", "Roll"
 *
 * Designed for @media print — fits 20 per A4 in a 4-column grid.
 * The .no-print class hides toolbar elements during window.print().
 */
export function QrLabel({ code, type }) {
  return (
    <div style={{
      width: '2in',
      height: '2in',
      border: '1px solid #ccc',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '4px',
      boxSizing: 'border-box',
      pageBreakInside: 'avoid',
      background: '#fff',
    }}>
      <QrCodeCanvas code={code} size={104} />
      <div style={{
        fontFamily: 'monospace',
        fontWeight: 700,
        fontSize: 11,
        marginTop: 3,
        textAlign: 'center',
        color: '#000',
      }}>
        {code}
      </div>
      <div style={{
        fontSize: 9,
        color: '#555',
        textAlign: 'center',
        marginTop: 1,
      }}>
        {type}
      </div>
    </div>
  )
}
