import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt } from '../calc.js'
import { Fw, Sel, LotChip, EmptyRow, StatusPill } from '../components/UI.jsx'
import PlanTracker from './PlanTracker.jsx'

export default function Planning({ dd, showAlert }) {
  const [orders, setOrders]         = useState([])
  const [specs, setSpecs]           = useState([])
  const [customers, setCustomers]   = useState([])
  const [ms, setMs]                 = useState({ warping_capacity: 1650, rebeaming_max: 10 })
  const [showForm, setShowForm]     = useState(false)
  const [saving, setSaving]         = useState(false)
  const [trackingPoId, setTrackingPoId] = useState(null)

  const EMPTY = { customer_id:'', spec_id:'', order_qty:'', delivery_date:'', priority:'Normal', customer_po_ref:'', selling_rate:'' }
  const [form, setForm] = useState(EMPTY)
  const [calc, setCalc] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    api('GET', '/planning/orders').then(d => d?.rows && setOrders(d.rows))
    api('GET', '/master/fabric_specs').then(d => d?.rows && setSpecs(d.rows))
    api('GET', '/master/customers').then(d => d?.rows && setCustomers(d.rows))
    api('GET', '/settings/mill').then(d => d && setMs(d))
  }, [])

  // Auto-calc preview (no yarn check, no rebeam — those happen in Sub POs page)
  useEffect(() => {
    const spec = specs.find(s => String(s.spec_id) === String(form.spec_id))
    if (!spec || !form.order_qty || +form.order_qty <= 0) { setCalc(null); return }

    const widthInch = +spec.fabric_width_inch || 39
    const epi       = +spec.epi || 28
    const ppi       = +spec.picks_per_inch || 71
    const wastage   = +spec.wastage_pct || 3
    const wc        = +spec.warping_capacity || ms.warping_capacity || 1650
    const qty       = +form.order_qty

    const totalEnds = Math.round(widthInch * epi)
    const warpBeams = Math.ceil(totalEnds / wc)
    const beamEnds  = Math.ceil(totalEnds / warpBeams)

    const warpKpm = (spec.spec_warp_kg && spec.spec_metres)
      ? +spec.spec_warp_kg / +spec.spec_metres
      : (totalEnds * 75) / 9000000
    const weftKpm = (spec.spec_weft_kg && spec.spec_metres)
      ? +spec.spec_weft_kg / +spec.spec_metres
      : (ppi * widthInch * 75) / 9000000

    const totalWarpKg = +(warpKpm * qty * (1 + wastage / 100)).toFixed(1)
    const totalWeftKg = +(weftKpm * qty).toFixed(1)

    const maxBatchLen = +spec.max_beam_length_m || 0
    const batchCount = maxBatchLen > 0 ? Math.ceil(qty / maxBatchLen) : 1

    setCalc({ spec, widthInch, epi, ppi, totalEnds, warpBeams, beamEnds,
      totalWarpKg, totalWeftKg, wastage, maxBatchLen, batchCount })
  }, [form.spec_id, form.order_qty, specs, ms])

  async function confirmOrder() {
    if (!form.customer_id)                       return showAlert('Select customer', 'e')
    if (!form.spec_id)                           return showAlert('Select fabric spec', 'e')
    if (!form.order_qty || +form.order_qty <= 0) return showAlert('Enter order qty', 'e')
    if (!form.delivery_date)                     return showAlert('Select delivery date', 'e')
    if (!form.priority)                          return showAlert('Select priority', 'e')
    if (!form.customer_po_ref)                   return showAlert('Enter customer PO ref', 'e')

    setSaving(true)
    const d = await api('POST', '/planning/orders/create_simple', {
      ...form,
      order_qty: +form.order_qty,
      selling_rate: +form.selling_rate || 0,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')

    showAlert(
      `✓ Order ${d.po_no} created — ${d.batch_count} batch${d.batch_count > 1 ? 'es' : ''} expected. ` +
      `Go to Sub POs to plan warp batches when yarn is ready.`,
      's'
    )

    setShowForm(false)
    setForm(EMPTY)
    setCalc(null)
    api('GET', '/planning/orders').then(d => d?.rows && setOrders(d.rows))
  }

  async function deleteOrder(poId) {
    if (!window.confirm('Delete this order?')) return
    const d = await api('DELETE', `/planning/orders/${poId}`)
    if (d?.error) return showAlert(d.error, 'e')
    showAlert('Order deleted', 's')
    api('GET', '/planning/orders').then(d => d?.rows && setOrders(d.rows))
  }

  const specOpts     = specs.map(s => ({ id: s.spec_id, label: s.spec_name }))
  const custOpts     = customers.map(c => ({ id: c.customer_id, label: c.customer_name }))
  const selectedSpec = specs.find(s => String(s.spec_id) === String(form.spec_id))

  if (trackingPoId) {
    return <PlanTracker poId={trackingPoId} onClose={() => setTrackingPoId(null)} showAlert={showAlert} />
  }

  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Plan Orders</div>
          <div className="pgsub">Lightweight order creation — yarn lot allocation & warp batches happen in Sub POs page</div>
        </div>
        <button className="btn btnp" onClick={() => setShowForm(v => !v)}>{showForm ? '✕ Close' : '+ New Order'}</button>
      </div>

      {showForm && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-hd"><div className="card-title">New Production Order</div></div>
          <div className="card-body">

            <div className="step-label">Order Details</div>
            <div className="form-grid fg3">
              <Fw label="Customer" req>
                <Sel value={form.customer_id} onChange={v => set('customer_id', v)} options={custOpts} ph="— Select customer —" />
              </Fw>
              <Fw label="Fabric Spec" req note="Ends, EPI, width auto-fill from spec">
                <Sel value={form.spec_id} onChange={v => set('spec_id', v)} options={specOpts} ph="— Select fabric spec —" />
              </Fw>
              <Fw label="Order Qty (metres)" req>
                <input type="number" value={form.order_qty} onChange={e => set('order_qty', e.target.value)} placeholder="e.g. 2000" />
              </Fw>
              <Fw label="Delivery Date" req>
                <input type="date" value={form.delivery_date} onChange={e => set('delivery_date', e.target.value)} />
              </Fw>
              <Fw label="Priority" req>
                <select value={form.priority} onChange={e => set('priority', e.target.value)}>
                  <option>Normal</option><option>High</option><option>Urgent</option>
                </select>
              </Fw>
              <Fw label="Customer PO Ref" req>
                <input value={form.customer_po_ref} onChange={e => set('customer_po_ref', e.target.value)} />
              </Fw>
              <Fw label="Selling Rate ₹/m">
                <input type="number" value={form.selling_rate} onChange={e => set('selling_rate', e.target.value)} />
              </Fw>
            </div>

            {selectedSpec && (
              <div className="info-box" style={{ marginTop: 8 }}>
                <strong>Spec:</strong> {selectedSpec.spec_name} &nbsp;|&nbsp;
                Width: <strong>{selectedSpec.fabric_width_inch}"</strong> &nbsp;|&nbsp;
                EPI: <strong>{selectedSpec.epi}</strong> &nbsp;|&nbsp;
                PPI: <strong>{selectedSpec.picks_per_inch}</strong>
              </div>
            )}

            {calc && (
              <>
                <div className="step-label" style={{ marginTop: 14 }}>Auto Calculations (preview only)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 10 }}>
                  {[
                    ['Total Ends',    calc.totalEnds,                    'var(--indigo2)'],
                    ['Warp Beams',    `${calc.warpBeams} × ${calc.beamEnds} ends`, 'var(--sky2)'],
                    ['Total Warp KG', fmt(calc.totalWarpKg, 1) + ' kg', 'var(--amber2)'],
                    ['Total Weft KG', fmt(calc.totalWeftKg, 1) + ' kg', 'var(--purple2)'],
                  ].map(([l, v, c]) => (
                    <div key={l} style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '10px 14px' }}>
                      <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase' }}>{l}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: c, fontFamily: 'var(--mono)', marginTop: 4 }}>{v}</div>
                    </div>
                  ))}
                </div>

                {calc.maxBatchLen > 0 && (
                  <div className="info-box" style={{ marginBottom: 10 }}>
                    ℹ Order will be split into ~<strong>{calc.batchCount} batches</strong> (max {fmt(calc.maxBatchLen, 0)} m per batch) when planned in Sub POs.
                  </div>
                )}

                <div className="info-box" style={{ background: 'var(--green-bg)', borderColor: 'var(--green-brd)' }}>
                  ℹ <strong>Lightweight planning:</strong> This creates the PO only. No yarn is reserved yet.
                  Go to <strong>Sub POs</strong> page to pick yarn lot, decide batch metres, assign looms — system will create Sub FOs + warp lots there.
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                  <button className="btn btnp" onClick={confirmOrder} disabled={saving}>
                    {saving ? 'Creating...' : '✓ Confirm Order (PO only)'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Orders table */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Production Orders <span style={{ fontSize: 11, color: 'var(--txt3)', fontWeight: 400 }}>· {orders.length} orders</span></div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>PO No</th><th>Customer</th><th>Fabric Spec</th><th>Qty (m)</th>
                <th>Delivery</th><th>Priority</th><th>Warp KG</th><th>Weft KG</th>
                <th>Beams</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {orders.length ? orders.map((r, i) => (
                <tr key={i}>
                  <td><LotChip code={r.po_no} /></td>
                  <td style={{ fontWeight: 500 }}>{r.customer_name || '—'}</td>
                  <td style={{ fontSize: 11, color: 'var(--txt2)' }}>{r.spec_name || '—'}</td>
                  <td className="mono">{fmt(r.order_qty, 0)}</td>
                  <td style={{ fontSize: 11, color: 'var(--txt2)' }}>{r.delivery_date?.slice(0, 10) || '—'}</td>
                  <td><StatusPill s={r.priority} /></td>
                  <td className="mono">{r.planned_warp_kg ? fmt(r.planned_warp_kg, 1) : '—'}</td>
                  <td className="mono">{r.planned_weft_kg ? fmt(r.planned_weft_kg, 1) : '—'}</td>
                  <td className="mono">{r.warping_beams || '—'}</td>
                  <td><StatusPill s={r.status} /></td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btng" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => setTrackingPoId(r.po_id)}>📋 Track</button>
                    <button className="btn btnr" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => deleteOrder(r.po_id)}>🗑 Delete</button>
                  </td>
                </tr>
              )) : <EmptyRow cols={11} msg="No orders yet — create one above" />}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}