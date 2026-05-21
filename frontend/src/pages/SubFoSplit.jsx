import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { fmt } from '../calc.js'
import { Fw, Sel, LotChip, StatusPill, EmptyRow } from '../components/UI.jsx'

export default function SubFoSplit({ showAlert }) {
  const [orders, setOrders]       = useState([])
  const [selPoId, setSelPoId]     = useState('')
  const [poDetail, setPoDetail]   = useState(null)
  const [yarnLots, setYarnLots]   = useState([])
  const [loading, setLoading]     = useState(false)
  const [saving, setSaving]       = useState(false)

  // Form
  const [warpLot, setWarpLot]     = useState('')
  const [batchM, setBatchM]       = useState('')
  const [loomCount, setLoomCount] = useState('')

  // Load all orders (only Confirmed / Running / Partial)
  useEffect(() => {
    api('GET', '/planning/orders').then(d => {
      if (d?.rows) setOrders(d.rows.filter(o => ['Confirmed','Running','Active'].includes(o.status)))
    })
  }, [])

  // Load PO detail + warp yarn stock when PO selected
  useEffect(() => {
    if (!selPoId) { setPoDetail(null); setYarnLots([]); return }
    setLoading(true)
    api('GET', `/planning/orders/${selPoId}/remaining`).then(d => {
      setLoading(false)
      if (d?.error) return showAlert(d.error, 'e')
      setPoDetail(d)
      // Load yarn lots for this PO's warp yarn
      const warpYarnId = d.po?.warp_yarn_id
      if (warpYarnId) {
        api('GET', `/yarn/lots?yarn_id=${warpYarnId}`).then(yd => {
          if (yd?.rows) setYarnLots(yd.rows.filter(r => (r.balance_kg - (r.reserved_kg || 0)) > 0.5))
        })
      }
    })
  }, [selPoId])

  // Reset form when PO changes
  useEffect(() => {
    setWarpLot(''); setBatchM(''); setLoomCount('')
  }, [selPoId])

  if (!poDetail) {
    return (
      <div>
        <div className="pghd">
          <div>
            <div className="pgtitle">Sub POs — Plan Warp Batch</div>
            <div className="pgsub">Pick a Confirmed PO and plan one warp batch at a time</div>
          </div>
        </div>

        <div style={{ maxWidth: 600, marginTop: 24 }}>
          <Fw label="Select Production Order" req>
            <Sel value={selPoId} onChange={setSelPoId}
              options={orders.map(o => ({
                id: o.po_id,
                label: `${o.po_no} — ${o.customer_name || '?'} — ${o.spec_name || '?'} — ${o.order_qty ? fmt(o.order_qty, 0) + ' m' : '?'} — ${o.status}`,
              }))}
              ph={loading ? 'Loading...' : '— Select PO to plan —'} />
          </Fw>
        </div>

        {!loading && orders.length === 0 && (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--txt3)', fontSize: 13, marginTop: 20 }}>
            No Confirmed orders. Create one in Plan Orders first.
          </div>
        )}
      </div>
    )
  }

  const { po, order_qty, planned_qty, remaining_qty, sub_fos, fully_planned } = poDetail
  const spec = po
  const widthInch = +spec.fabric_width_inch || 39
  const epi       = +spec.epi || 28
  const ppi       = +spec.picks_per_inch || 71
  const wastage   = +spec.wastage_pct || 3
  const wc        = +spec.warping_capacity || 1650
  const totalEnds = +spec.no_of_ends || Math.round(widthInch * epi)
  const warpBeams = Math.ceil(totalEnds / wc)
  const beamEnds  = Math.ceil(totalEnds / warpBeams)
  const maxBatchLen = +spec.max_beam_length_m || 0

  const warpKpm = (spec.spec_warp_kg && spec.spec_metres)
    ? +spec.spec_warp_kg / +spec.spec_metres
    : (totalEnds * 75) / 9000000
  const weftKpm = (spec.spec_weft_kg && spec.spec_metres)
    ? +spec.spec_weft_kg / +spec.spec_metres
    : (ppi * widthInch * 75) / 9000000

  // Selected yarn lot info
  const selLot = yarnLots.find(l => l.lot_no === warpLot)
  const freeKg = selLot ? (+selLot.balance_kg - (+selLot.reserved_kg || 0)) : 0
  const maxMetresFromYarn = warpKpm > 0 ? Math.floor(freeKg / (warpKpm * (1 + wastage / 100))) : 0
  const suggestedBatchM = Math.min(
    maxMetresFromYarn,
    maxBatchLen > 0 ? maxBatchLen : remaining_qty,
    remaining_qty
  )

  const batchMNum = +batchM || 0
  const batchWarpKg = +(warpKpm * batchMNum * (1 + wastage / 100)).toFixed(2)
  const batchWeftKg = +(weftKpm * batchMNum).toFixed(2)
  const batchBeamLen = batchMNum
  const fabPerLoom = loomCount > 0 ? Math.floor(batchMNum / +loomCount) : 0
  const fabPerLoomRem = loomCount > 0 ? batchMNum % +loomCount : 0

  // Validation
  const yarnOk = warpLot && batchWarpKg <= freeKg
  const batchMOk = batchMNum > 0 && batchMNum <= remaining_qty
  const loomCountOk = +loomCount >= 1
  const canSave = yarnOk && batchMOk && loomCountOk && !saving

  async function saveBatch() {
    if (!canSave) return
    setSaving(true)
    const d = await api('POST', '/planning/batches/create', {
      po_id: po.po_id,
      warp_lot_no: warpLot,
      batch_metres: batchMNum,
      loom_count: +loomCount,
    })
    setSaving(false)
    if (d?.error) return showAlert(d.error, 'e')

    showAlert(
      `✓ ${d.subfo_no} created — ${d.warp_lots_created} warp lots · ${d.batch_metres} m · ` +
      `${d.batch_warp_kg} kg warp reserved · Remaining: ${d.remaining_after} m`,
      's'
    )

    // Reload PO detail and reset form
    api('GET', `/planning/orders/${selPoId}/remaining`).then(dd => {
      if (dd && !dd.error) setPoDetail(dd)
    })
    api('GET', `/yarn/lots?yarn_id=${po.warp_yarn_id}`).then(yd => {
      if (yd?.rows) setYarnLots(yd.rows.filter(r => (r.balance_kg - (r.reserved_kg || 0)) > 0.5))
    })
    setWarpLot(''); setBatchM(''); setLoomCount('')
  }

  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Sub POs — {po.po_no}</div>
          <div className="pgsub">{po.customer_name} · {po.spec_name}</div>
        </div>
        <button className="btn btng" onClick={() => setSelPoId('')}>← Change PO</button>
      </div>

      {/* ── PO Summary Bar ── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>
            <div style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '12px 14px' }}>
              <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase' }}>Order Qty</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--teal2)', fontFamily: 'var(--mono)' }}>{fmt(order_qty, 0)} m</div>
            </div>
            <div style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '12px 14px' }}>
              <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase' }}>Planned So Far</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--green2)', fontFamily: 'var(--mono)' }}>{fmt(planned_qty, 0)} m</div>
              <div style={{ fontSize: 10, color: 'var(--txt3)', marginTop: 3 }}>{sub_fos.length} sub FO{sub_fos.length !== 1 ? 's' : ''}</div>
            </div>
            <div style={{
              background: fully_planned ? 'var(--green-bg)' : 'var(--amber-bg)',
              border: `1px solid ${fully_planned ? 'var(--green-brd)' : 'var(--amber-brd)'}`,
              borderRadius: 8, padding: '12px 14px'
            }}>
              <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase' }}>Remaining</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: fully_planned ? 'var(--green2)' : 'var(--amber2)', fontFamily: 'var(--mono)' }}>
                {fully_planned ? '✓ Done' : fmt(remaining_qty, 0) + ' m'}
              </div>
            </div>
            <div style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '12px 14px' }}>
              <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase' }}>Spec</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--indigo2)' }}>{totalEnds} ends · {warpBeams} beams</div>
              <div style={{ fontSize: 10, color: 'var(--txt3)', marginTop: 3 }}>{widthInch}" · EPI {epi} · PPI {ppi}</div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Existing Sub FOs ── */}
      {sub_fos.length > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-hd"><div className="card-title">Existing Batches ({sub_fos.length})</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sub FO</th><th>Warp Lot</th><th>Planned m</th>
                  <th>Warp KG</th><th>Weft KG</th><th>Warp Lots</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sub_fos.map(sf => (
                  <tr key={sf.subfo_id}>
                    <td><LotChip code={sf.subfo_no} /></td>
                    <td><LotChip code={sf.warp_lot_no} /></td>
                    <td className="mono">{fmt(sf.planned_metres, 0)} m</td>
                    <td className="mono">{fmt(sf.planned_warp_kg, 2)} kg</td>
                    <td className="mono">{fmt(sf.planned_weft_kg, 2)} kg</td>
                    <td className="mono">{sf.warp_lots_done || 0}/{sf.warp_lots_total || 0}</td>
                    <td><StatusPill s={sf.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── New Batch Form ── */}
      {!fully_planned && (
        <div className="card">
          <div className="card-hd">
            <div className="card-title">Plan New Warp Batch</div>
          </div>
          <div className="card-body">

            {/* Step 1: Pick yarn lot */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--txt2)', marginBottom: 8 }}>
                Step 1 — Pick Warp Yarn Lot
              </div>
              {yarnLots.length === 0 ? (
                <div className="info-box" style={{ background: 'var(--red-bg)', borderColor: 'var(--red-brd)', color: 'var(--red2)' }}>
                  ⚠ No warp yarn lots available with free stock. Check yarn inventory.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
                  {yarnLots.map(l => {
                    const free = +l.balance_kg - (+l.reserved_kg || 0)
                    const isSel = warpLot === l.lot_no
                    const maxM = warpKpm > 0 ? Math.floor(free / (warpKpm * (1 + wastage / 100))) : 0
                    return (
                      <div key={l.stock_id} onClick={() => setWarpLot(l.lot_no)} style={{
                        cursor: 'pointer',
                        background: isSel ? 'var(--indigo-bg)' : 'var(--surf2)',
                        border: `1px solid ${isSel ? 'var(--indigo2)' : 'var(--brd)'}`,
                        borderRadius: 8, padding: '10px 12px',
                      }}>
                        <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 12, color: isSel ? 'var(--indigo2)' : 'var(--txt)' }}>
                          {l.lot_no}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--txt3)', marginTop: 3 }}>
                          Free: <strong style={{ color: 'var(--green2)', fontFamily: 'var(--mono)' }}>{fmt(free, 1)} kg</strong>
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--txt3)' }}>≈ {fmt(maxM, 0)} m possible</div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Batch metres */}
            {warpLot && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--txt2)', marginBottom: 8 }}>
                  Step 2 — Batch Metres
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
                  <Fw label="Batch Metres" req
                    note={`Max ${fmt(Math.min(maxMetresFromYarn, maxBatchLen > 0 ? maxBatchLen : remaining_qty, remaining_qty), 0)} m`}>
                    <input type="number" value={batchM} onChange={e => setBatchM(e.target.value)}
                      placeholder={String(suggestedBatchM)}
                      style={{ width: '100%', fontSize: 16, fontWeight: 700 }} />
                  </Fw>
                  <div style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '8px 14px' }}>
                    <div style={{ fontSize: 10, color: 'var(--txt3)', textTransform: 'uppercase', marginBottom: 4 }}>Limits</div>
                    <div style={{ fontSize: 11, lineHeight: 1.8 }}>
                      <div>Order remaining: <strong style={{ color: 'var(--amber2)', fontFamily: 'var(--mono)' }}>{fmt(remaining_qty, 0)} m</strong></div>
                      <div>Yarn allows: <strong style={{ color: 'var(--green2)', fontFamily: 'var(--mono)' }}>{fmt(maxMetresFromYarn, 0)} m</strong></div>
                      {maxBatchLen > 0 && <div>Max per batch: <strong style={{ color: 'var(--sky2)', fontFamily: 'var(--mono)' }}>{fmt(maxBatchLen, 0)} m</strong></div>}
                    </div>
                  </div>
                </div>
                <button className="btn btng btn-sm" style={{ marginTop: 6 }}
                  onClick={() => setBatchM(String(suggestedBatchM))}>
                  ↻ Use suggested: {suggestedBatchM} m
                </button>
              </div>
            )}

            {/* Step 3: Loom count */}
            {warpLot && batchMNum > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--txt2)', marginBottom: 8 }}>
                  Step 3 — Number of Looms
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
                  <Fw label="Looms" req>
                    <input type="number" min="1" max="50" value={loomCount}
                      onChange={e => setLoomCount(e.target.value)}
                      placeholder="e.g. 2"
                      style={{ width: 120 }} />
                  </Fw>
                  {+loomCount > 0 && (
                    <div className="info-box" style={{ marginBottom: 2, padding: '6px 12px', flex: 1 }}>
                      {batchMNum} m ÷ {loomCount} looms = <strong>{fabPerLoom} m</strong> fabric per loom
                      {fabPerLoomRem > 0 && <span style={{ color: 'var(--txt3)' }}> (+{fabPerLoomRem} m to first loom)</span>}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Auto-calc preview */}
            {warpLot && batchMNum > 0 && +loomCount > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--txt2)', marginBottom: 8 }}>
                  Batch Preview
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 8 }}>
                  {[
                    ['Batch m', fmt(batchMNum, 0) + ' m', 'var(--green2)'],
                    ['Beam Length', batchBeamLen + ' m', 'var(--amber2)'],
                    ['Warp Beams', warpBeams, 'var(--sky2)'],
                    ['Ends/Beam', beamEnds, 'var(--indigo2)'],
                    ['Warp KG', fmt(batchWarpKg, 2) + ' kg', batchWarpKg > freeKg ? 'var(--red2)' : 'var(--amber2)'],
                    ['Weft KG', fmt(batchWeftKg, 2) + ' kg', 'var(--purple2)'],
                  ].map(([l, v, c]) => (
                    <div key={l} style={{ background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8, padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: 9, color: 'var(--txt3)', textTransform: 'uppercase' }}>{l}</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: c, fontFamily: 'var(--mono)', marginTop: 3 }}>{v}</div>
                    </div>
                  ))}
                </div>
                {batchWarpKg > freeKg && (
                  <div className="info-box" style={{ marginTop: 10, background: 'var(--red-bg)', borderColor: 'var(--red-brd)', color: 'var(--red2)' }}>
                    ⚠ This batch needs {fmt(batchWarpKg, 2)} kg but lot only has {fmt(freeKg, 2)} kg free. Reduce batch metres.
                  </div>
                )}
              </div>
            )}

            {/* Save button */}
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button className="btn btnp" onClick={saveBatch} disabled={!canSave}>
                {saving ? 'Creating...' : `✓ Create Warp Batch (${warpBeams} warp lots)`}
              </button>
              <button className="btn btng" onClick={() => { setWarpLot(''); setBatchM(''); setLoomCount('') }}>
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {fully_planned && (
        <div className="info-box" style={{ background: 'var(--green-bg)', borderColor: 'var(--green-brd)', textAlign: 'center', padding: 20 }}>
          ✓ <strong>Order fully planned.</strong> All {fmt(order_qty, 0)} m allocated across {sub_fos.length} batch{sub_fos.length !== 1 ? 'es' : ''}.
          Go to Warp Production to start warping.
        </div>
      )}
    </div>
  )
}
