import { useState, useEffect, useRef } from 'react'
import QRCode from 'qrcode'
import { api } from '../api.js'
import { fmt } from '../calc.js'
import { Tabs, Fw, Sel, EmptyRow, StatusPill, EditBtn, DelBtn, EditModal, ConfirmModal } from '../components/UI.jsx'

// ─── QR Label ─────────────────────────────────────────────────────────────────
function LabelCard({ src, code, type }) {
  return (
    <div style={{
      width:'2in', height:'2in', border:'1px solid #ccc',
      display:'flex', flexDirection:'column',
      alignItems:'center', justifyContent:'center',
      padding:'4px', boxSizing:'border-box',
      pageBreakInside:'avoid', background:'#fff',
    }}>
      {src
        ? <img src={src} width={100} height={100} alt={code} style={{ display:'block' }} />
        : <div style={{ width:100, height:100, background:'#f0f0f0', display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, color:'#999' }}>...</div>
      }
      <div style={{ fontFamily:'monospace', fontWeight:700, fontSize:11, marginTop:3, textAlign:'center', color:'#000' }}>{code}</div>
      <div style={{ fontSize:9, color:'#555', textAlign:'center' }}>{type}</div>
    </div>
  )
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function Master({ showAlert }) {
  const [tab, setTab] = useState('fabric_specs')
  const tabs = [
    ['yarn',           'Yarn'],
    ['fabric_specs',   'Fabric Specs'],
    ['beams',          'Beams'],
    ['looms',          'Looms'],
    ['customers',      'Customers'],
    ['suppliers',      'Suppliers'],
    ['overheads',      'Overheads'],
    ['warping_params', 'Warping Params'],
    ['rebeam_params',  'Rebeam Params'],
    ['qr_labels',      'QR Labels 🖨'],
  ]
  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Masters</div>
          <div className="pgsub">Yarn · Fabric Specs · BOM · Beams · Looms · QR Labels</div>
        </div>
      </div>
      <Tabs items={tabs} active={tab} onChange={setTab} />
      {tab === 'yarn'           && <YarnTab           showAlert={showAlert} />}
      {tab === 'fabric_specs'   && <FabricSpecsTab    showAlert={showAlert} />}
      {tab === 'beams'          && <BeamsTab          showAlert={showAlert} />}
      {tab === 'looms'          && <LoomsTab          showAlert={showAlert} />}
      {tab === 'customers'      && <CustomersTab      showAlert={showAlert} />}
      {tab === 'suppliers'      && <SuppliersTab      showAlert={showAlert} />}
      {tab === 'overheads'      && <OverheadsTab      showAlert={showAlert} />}
      {tab === 'warping_params' && <WarpingParamsTab  showAlert={showAlert} />}
      {tab === 'rebeam_params'  && <RebeamParamsTab   showAlert={showAlert} />}
      {tab === 'qr_labels'      && <QrLabelsTab       showAlert={showAlert} />}
    </div>
  )
}

// ─── Yarn ─────────────────────────────────────────────────────────────────────
function YarnTab({ showAlert }) {
  const [rows, setRows]       = useState([])
  const [edit, setEdit]       = useState(null)
  const [del, setDel]         = useState(null)
  const [adding, setAdding]   = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState(null)
  const EMPTY = { yarn_name:'', yarn_count:'', denier:'', yarn_type:'Polyester', count_system:'Denier', standard_price:'', gst_rate:'5' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/yarn').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])

  async function syncOdoo() {
    setSyncing(true); setSyncResult(null)
    const d = await api('POST', '/master/yarn/sync_odoo', {})
    setSyncing(false)
    if (d?.error) return showAlert(d.error, 'e')
    setSyncResult(d)
    load()
    showAlert(`Sync done — ${d.added} added, ${d.skipped} skipped`, 's')
  }

  async function save() {
    const d = adding ? await api('POST','/master/yarn', form) : await api('PUT',`/master/yarn/${edit.yarn_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Yarn added' : 'Yarn updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/yarn/${del.yarn_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Yarn deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Yarn Master</div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {syncResult && (
              <span style={{
                fontSize:11, padding:'3px 10px', borderRadius:20,
                background:'var(--green-bg,#dcfce7)', color:'var(--green2)',
                fontWeight:600, border:'1px solid var(--green-brd,#86efac)'
              }}>
                ✓ {syncResult.added} added · {syncResult.skipped} skipped
              </span>
            )}
            <button
              className="btn btn-sm"
              style={{
                background:'rgba(234,88,12,.12)', color:'#ea580c',
                border:'1px solid rgba(234,88,12,.3)', fontWeight:600
              }}
              onClick={syncOdoo}
              disabled={syncing}
            >
              {syncing ? '⏳ Syncing...' : '🔄 Sync from Odoo'}
            </button>
            <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Yarn</button>
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Name/Count</th><th>Type</th><th>Denier</th><th>System</th><th>Std Price</th><th>GST%</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.yarn_id}>
                  <td style={{fontWeight:600}}>{r.yarn_name||r.yarn_count}</td>
                  <td>{r.yarn_type}</td>
                  <td className="mono">{r.denier||'—'}</td>
                  <td>{r.count_system}</td>
                  <td className="mono">{r.standard_price ? `₹${fmt(r.standard_price,2)}` : '—'}</td>
                  <td className="mono">{r.gst_rate}%</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={7} msg="No yarn — add yarn first" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Yarn':'Edit Yarn'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Yarn Name"><input value={form.yarn_name||''} onChange={e=>set('yarn_name',e.target.value)} /></Fw>
        <Fw label="Count/Denier Label"><input value={form.yarn_count||''} onChange={e=>set('yarn_count',e.target.value)} /></Fw>
        <Fw label="Denier (numeric)"><input value={form.denier||''} onChange={e=>set('denier',e.target.value)} /></Fw>
        <Fw label="Type"><Sel value={form.yarn_type} onChange={v=>set('yarn_type',v)} options={['Polyester','Nylon','Cotton','Viscose','Other'].map(o=>({id:o,label:o}))} /></Fw>
        <Fw label="Count System"><Sel value={form.count_system} onChange={v=>set('count_system',v)} options={['Denier','Ne','Tex'].map(o=>({id:o,label:o}))} /></Fw>
        <Fw label="Std Price (₹/kg)"><input type="number" value={form.standard_price||''} onChange={e=>set('standard_price',e.target.value)} /></Fw>
        <Fw label="GST %"><input type="number" value={form.gst_rate||''} onChange={e=>set('gst_rate',e.target.value)} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Yarn" msg={`Delete ${del?.yarn_name||del?.yarn_count}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Fabric Specs + BOM ───────────────────────────────────────────────────────
// ─── Yarn Search Dropdown ─────────────────────────────────────────────────────
function YarnSearch({ value, onChange, options, ph }) {
  const [query, setQuery] = useState('')
  const [open, setOpen]   = useState(false)
  const ref               = useRef(null)

  const selected = options.find(y => String(y.yarn_id) === String(value))

  const filtered = query.length < 1
    ? options
    : options.filter(y =>
        (y.yarn_name || y.yarn_count || '').toLowerCase().includes(query.toLowerCase()) ||
        (y.yarn_type || '').toLowerCase().includes(query.toLowerCase())
      )

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <input
        type="text"
        placeholder={selected ? (selected.yarn_name || selected.yarn_count) : ph}
        value={open ? query : (selected ? `${selected.yarn_name || selected.yarn_count} ${selected.yarn_type}` : '')}
        onChange={e => { setQuery(e.target.value); setOpen(true) }}
        onFocus={() => { setQuery(''); setOpen(true) }}
        style={{
          width: '100%',
          background: selected && !open ? 'var(--indigo-bg,#eef2ff)' : undefined,
          borderColor: selected && !open ? 'var(--indigo2,#4f46e5)' : undefined,
        }}
      />
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 999,
          background: 'var(--surf1,#1e1e2e)', border: '1px solid var(--brd)',
          borderRadius: 8, maxHeight: 260, overflowY: 'auto',
          boxShadow: '0 8px 24px rgba(0,0,0,.4)', marginTop: 2,
        }}>
          <div
            onMouseDown={() => { onChange(''); setOpen(false); setQuery('') }}
            style={{
              padding: '8px 12px', fontSize: 11, color: 'var(--txt3)',
              borderBottom: '1px solid var(--brd)', cursor: 'pointer',
              fontStyle: 'italic'
            }}>
            — Clear selection —
          </div>
          {filtered.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--txt3)' }}>No results</div>
          ) : filtered.map(y => (
            <div
              key={y.yarn_id}
              onMouseDown={() => { onChange(String(y.yarn_id)); setOpen(false); setQuery('') }}
              style={{
                padding: '8px 12px', cursor: 'pointer', fontSize: 12,
                background: String(y.yarn_id) === String(value) ? 'var(--indigo-bg,#eef2ff)' : 'transparent',
                borderBottom: '1px solid var(--brd)',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--surf2)'}
              onMouseLeave={e => e.currentTarget.style.background = String(y.yarn_id) === String(value) ? 'var(--indigo-bg,#eef2ff)' : 'transparent'}
            >
              <span style={{ fontWeight: 600, color: 'var(--txt1)' }}>{y.yarn_name || y.yarn_count}</span>
              <span style={{
                fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 10,
                background: y.yarn_type === 'Polyester' ? '#e0f2fe' : y.yarn_type === 'Nylon' ? '#f3e8ff' : '#dcfce7',
                color: y.yarn_type === 'Polyester' ? '#0284c7' : y.yarn_type === 'Nylon' ? '#7c3aed' : '#059669',
              }}>{y.yarn_type}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Fabric Specs + BOM ───────────────────────────────────────────────────────
function FabricSpecsTab({ showAlert }) {
  const [rows, setRows]       = useState([])
  const [yarn, setYarn]       = useState([])
  const [edit, setEdit]       = useState(null)
  const [del, setDel]         = useState(null)
  const [adding, setAdding]   = useState(false)
  const [selSpec, setSelSpec] = useState(null)
  const EMPTY = {
    spec_name:'', weave_type:'Plain', fabric_width_inch:'', epi:'', picks_per_inch:'',
    warp_yarn_id:'', weft_yarn_id:'', wastage_pct:'3', crimp_factor:'2',
    standard_gsm:'', water_litres_per_m:'12', warping_capacity:'1650',
    beam_length_m:'', rebeaming_max:'10',
    max_beam_length_m:'', standard_rpm:'', production_per_24hr_m:'',
    warp_weight_gm_per_m:'', weft_weight_gm_per_m:'', weft_required_kg:'', no_of_ends:'',
    spec_metres:'', spec_warp_kg:'', spec_weft_kg:''
  }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/fabric_specs').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load(); api('GET','/master/yarn').then(d => d?.rows && setYarn(d.rows)) }, [])
  async function save() {
    const d = adding ? await api('POST','/master/fabric_specs', form) : await api('PUT',`/master/fabric_specs/${edit.spec_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Spec added' : 'Spec updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/fabric_specs/${del.spec_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Spec deleted','s'); setDel(null); load()
  }
  const yarnOpts = yarn.map(y => ({ id:y.yarn_id, label:`${y.yarn_count} ${y.yarn_type}` }))
  return (
    <>
      <div className="card" style={{ marginBottom: selSpec ? 12 : 0 }}>
        <div className="card-hd">
          <div className="card-title">Fabric Specs</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Spec</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr>
              <th>Spec Name</th><th>Weave</th><th>Width</th><th>EPI</th>
              <th>PPI</th><th>Warp Yarn</th><th>Weft Yarn</th><th>Wastage%</th><th></th>
            </tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.spec_id}
                  style={{ background: selSpec?.spec_id===r.spec_id ? 'var(--indigo-bg,#eef2ff)' : '' }}
                  onClick={() => setSelSpec(selSpec?.spec_id===r.spec_id ? null : r)}>
                  <td style={{fontWeight:600,cursor:'pointer',color:'var(--indigo2,#4f46e5)'}}>{r.spec_name}</td>
                  <td>{r.weave_type}</td>
                  <td className="mono">{r.fabric_width_inch}"</td>
                  <td className="mono">{r.epi}</td>
                  <td className="mono">{r.picks_per_inch}</td>
                  <td style={{fontSize:11,color:'var(--teal2)'}}>{r.warp_yarn_label||'—'}</td>
                  <td style={{fontSize:11,color:'var(--purple2)'}}>{r.weft_yarn_label||'—'}</td>
                  <td className="mono">{r.wastage_pct}%</td>
                  <td onClick={e=>e.stopPropagation()}>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={9} msg="No fabric specs" />}
            </tbody>
          </table>
        </div>
      </div>
      {selSpec && <BomPanel spec={selSpec} yarn={yarn} showAlert={showAlert} onClose={() => setSelSpec(null)} />}
      <EditModal open={adding||!!edit} title={adding?'Add Fabric Spec':'Edit Fabric Spec'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <div className="form-grid fg2">
          <Fw label="Spec Name" req><input value={form.spec_name||''} onChange={e=>set('spec_name',e.target.value)} /></Fw>
          <Fw label="Weave Type"><Sel value={form.weave_type} onChange={v=>set('weave_type',v)} options={['Plain','Twill','Satin','Dobby','Jacquard'].map(o=>({id:o,label:o}))} /></Fw>
          <Fw label="Width (inch)"><input type="number" value={form.fabric_width_inch||''} onChange={e=>set('fabric_width_inch',e.target.value)} /></Fw>
          <Fw label="EPI"><input type="number" value={form.epi||''} onChange={e=>set('epi',e.target.value)} /></Fw>
          <Fw label="Picks per Inch (PPI)"><input type="number" value={form.picks_per_inch||''} onChange={e=>set('picks_per_inch',e.target.value)} /></Fw>
          <Fw label="Warping Capacity (ends)"><input type="number" value={form.warping_capacity||''} onChange={e=>set('warping_capacity',e.target.value)} /></Fw>
          <Fw label="Warp Yarn"><YarnSearch value={form.warp_yarn_id} onChange={v=>set('warp_yarn_id',v)} options={yarn} ph="Search warp yarn..." /></Fw>
          <Fw label="Weft Yarn"><YarnSearch value={form.weft_yarn_id} onChange={v=>set('weft_yarn_id',v)} options={yarn} ph="Search weft yarn..." /></Fw>
          <Fw label="Wastage %"><input type="number" value={form.wastage_pct||''} onChange={e=>set('wastage_pct',e.target.value)} /></Fw>
          <Fw label="Crimp Factor %"><input type="number" value={form.crimp_factor||''} onChange={e=>set('crimp_factor',e.target.value)} /></Fw>
          <Fw label="Standard GSM"><input type="number" value={form.standard_gsm||''} onChange={e=>set('standard_gsm',e.target.value)} /></Fw>
          <Fw label="Water L/m"><input type="number" value={form.water_litres_per_m||''} onChange={e=>set('water_litres_per_m',e.target.value)} /></Fw>
          <Fw label="Beam Length (m)"><input type="number" value={form.beam_length_m||''} onChange={e=>set('beam_length_m',e.target.value)} /></Fw>
          <Fw label="Max Rebeaming Sets"><input type="number" value={form.rebeaming_max||''} onChange={e=>set('rebeaming_max',e.target.value)} /></Fw>
          <Fw label="Max Beam Length / Batch (m)" note="Order auto-splits into batches if order qty exceeds this"><input type="number" value={form.max_beam_length_m||''} onChange={e=>set('max_beam_length_m',e.target.value)} placeholder="e.g. 100000" /></Fw>
          <Fw label="Standard RPM"><input type="number" value={form.standard_rpm||''} onChange={e=>set('standard_rpm',e.target.value)} placeholder="e.g. 505" /></Fw>
          <Fw label="Production / 24hr (m)"><input type="number" value={form.production_per_24hr_m||''} onChange={e=>set('production_per_24hr_m',e.target.value)} placeholder="e.g. 153.92" /></Fw>
          <Fw label="Warp Weight (gm/m)"><input type="number" value={form.warp_weight_gm_per_m||''} onChange={e=>set('warp_weight_gm_per_m',e.target.value)} placeholder="e.g. 88" /></Fw>
          <Fw label="Weft Weight (gm/m)"><input type="number" value={form.weft_weight_gm_per_m||''} onChange={e=>set('weft_weight_gm_per_m',e.target.value)} placeholder="e.g. 95" /></Fw>
          <Fw label="Weft Required (kg/beam)"><input type="number" value={form.weft_required_kg||''} onChange={e=>set('weft_required_kg',e.target.value)} placeholder="e.g. 76" /></Fw>
          <Fw label="No. of Ends" note="Leave blank — auto from width × EPI"><input type="number" value={form.no_of_ends||''} onChange={e=>set('no_of_ends',e.target.value)} placeholder="Auto calculated" /></Fw>
          <div style={{gridColumn:'1/-1',borderTop:'1px solid var(--brd)',paddingTop:12,marginTop:4}}>
            <div style={{fontSize:11,fontWeight:700,color:'var(--txt2)',marginBottom:10}}>📦 Spec-based Yarn Consumption</div>
            <div className="form-grid fg3">
              <Fw label="Spec Metres (m)" note="Metres this warp/weft qty is for"><input type="number" value={form.spec_metres||''} onChange={e=>set('spec_metres',e.target.value)} placeholder="e.g. 1000" /></Fw>
              <Fw label="Warp KG" note="Total warp kg for above metres"><input type="number" value={form.spec_warp_kg||''} onChange={e=>set('spec_warp_kg',e.target.value)} placeholder="e.g. 450" /></Fw>
              <Fw label="Weft KG" note="Total weft kg for above metres"><input type="number" value={form.spec_weft_kg||''} onChange={e=>set('spec_weft_kg',e.target.value)} placeholder="e.g. 380" /></Fw>
            </div>
            {form.spec_metres && form.spec_warp_kg && form.spec_weft_kg && (
              <div style={{display:'flex',gap:20,marginTop:8,padding:'8px 14px',background:'var(--surf2)',borderRadius:8,border:'1px solid var(--brd)'}}>
                <div><div style={{fontSize:10,color:'var(--txt3)'}}>WARP kg/m</div><div style={{fontWeight:700,color:'var(--amber2)',fontFamily:'var(--mono)'}}>{(+form.spec_warp_kg/+form.spec_metres).toFixed(5)}</div></div>
                <div><div style={{fontSize:10,color:'var(--txt3)'}}>WEFT kg/m</div><div style={{fontWeight:700,color:'var(--purple2)',fontFamily:'var(--mono)'}}>{(+form.spec_weft_kg/+form.spec_metres).toFixed(5)}</div></div>
              </div>
            )}
          </div>
        </div>
        
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Spec" msg={`Delete ${del?.spec_name}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── BOM Panel ────────────────────────────────────────────────────────────────
function BomPanel({ spec, yarn, showAlert, onClose }) {
  const [boms, setBoms]       = useState([])
  const [selBom, setSelBom]   = useState(null)
  const [lines, setLines]     = useState([])
  const [addBom, setAddBom]   = useState(false)
  const [addLine, setAddLine] = useState(false)
  const [delBom, setDelBom]   = useState(null)
  const [delLine, setDelLine] = useState(null)
  const EMPTY_BOM  = { bom_name:'', is_default:false, effective_from:'', remarks:'' }
  const EMPTY_LINE = { yarn_id:'', yarn_role:'WARP', kg_per_metre:'', wastage_pct:'0', pick_ratio:'100', remarks:'' }
  const [bomForm, setBomForm]   = useState(EMPTY_BOM)
  const [lineForm, setLineForm] = useState(EMPTY_LINE)
  const loadBoms  = () => api('GET',`/master/bom?spec_id=${spec.spec_id}`).then(d => d?.rows && setBoms(d.rows))
  const loadLines = (bid) => api('GET',`/master/bom/${bid}/lines`).then(d => d?.rows && setLines(d.rows))
  useEffect(() => { loadBoms() }, [spec.spec_id])
  useEffect(() => { if (selBom) loadLines(selBom.bom_id) }, [selBom])
  async function saveBom() {
    const d = await api('POST','/master/bom', { ...bomForm, spec_id: spec.spec_id })
    if (d?.error) return showAlert(d.error,'e')
    showAlert('BOM created','s'); setAddBom(false); setBomForm(EMPTY_BOM); loadBoms()
  }
  async function deleteBom() {
    const d = await api('DELETE',`/master/bom/${delBom.bom_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('BOM deleted/archived','s'); setDelBom(null)
    if (selBom?.bom_id === delBom.bom_id) { setSelBom(null); setLines([]) }
    loadBoms()
  }
  async function setDefault(bom) {
    const d = await api('PUT',`/master/bom/${bom.bom_id}`, { ...bom, is_default: true })
    if (d?.error) return showAlert(d.error,'e')
    showAlert(`${bom.bom_name} set as default`,'s'); loadBoms()
  }
  async function saveLine() {
    const d = await api('POST',`/master/bom/${selBom.bom_id}/lines`, lineForm)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Line added','s'); setAddLine(false); setLineForm(EMPTY_LINE); loadLines(selBom.bom_id)
  }
  async function deleteLine() {
    const d = await api('DELETE',`/master/bom/lines/${delLine.line_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Line deleted','s'); setDelLine(null); loadLines(selBom.bom_id)
  }
  const yarnOpts = yarn.map(y => ({ id:y.yarn_id, label:`${y.yarn_count} ${y.yarn_type}` }))
  return (
    <div className="card" style={{ marginBottom:12, border:'2px solid var(--indigo2,#4f46e5)' }}>
      <div style={{ padding:'10px 16px', borderBottom:'1px solid var(--brd)', display:'flex', justifyContent:'space-between', alignItems:'center', background:'var(--indigo-bg,#eef2ff)' }}>
        <div>
          <span style={{ fontWeight:700, color:'var(--indigo2,#4f46e5)', fontSize:13 }}>📋 BOM — {spec.spec_name}</span>
          <span style={{ fontSize:11, color:'var(--txt3)', marginLeft:8 }}>Bill of Materials · Click spec row to close</span>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button className="btn btnp btn-sm" onClick={() => { setAddBom(true); setBomForm(EMPTY_BOM) }}>+ New BOM</button>
          <button className="btn btng btn-sm" onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="card-body" style={{ display:'grid', gridTemplateColumns:'260px 1fr', gap:16, padding:14 }}>
        <div>
          <div style={{ fontSize:10, fontWeight:600, color:'var(--txt3)', textTransform:'uppercase', letterSpacing:.8, marginBottom:8 }}>BOM Versions</div>
          {boms.length === 0 && !addBom ? (
            <div style={{ padding:'20px 12px', color:'var(--txt3)', fontSize:12, textAlign:'center', border:'1px dashed var(--brd)', borderRadius:8 }}>
              No BOMs yet<br/>Click "+ New BOM"
            </div>
          ) : boms.map(b => (
            <div key={b.bom_id} onClick={() => setSelBom(selBom?.bom_id===b.bom_id ? null : b)} style={{
              padding:'10px 12px', marginBottom:6, borderRadius:8, cursor:'pointer',
              border:`1px solid ${selBom?.bom_id===b.bom_id ? 'var(--indigo2,#4f46e5)' : 'var(--brd)'}`,
              background: selBom?.bom_id===b.bom_id ? 'var(--indigo-bg,#eef2ff)' : 'var(--surf2)',
            }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                <div>
                  <div style={{ fontWeight:700, fontSize:12, color:'var(--indigo2,#4f46e5)' }}>{b.bom_name}</div>
                  <div style={{ fontSize:10, color:'var(--txt3)', marginTop:2 }}>{b.bom_code} · {b.line_count} lines</div>
                </div>
                <div style={{ display:'flex', gap:4, flexDirection:'column', alignItems:'flex-end' }}>
                  {b.is_default ? (
                    <span style={{ fontSize:9, fontWeight:700, color:'var(--green2)', background:'var(--green-bg,#dcfce7)', padding:'2px 6px', borderRadius:10 }}>★ Default</span>
                  ) : (
                    <button className="btn btng btn-sm" style={{ fontSize:9, padding:'2px 6px' }}
                      onClick={e => { e.stopPropagation(); setDefault(b) }}>Set Default</button>
                  )}
                  <button className="btn btnr btn-sm" style={{ fontSize:9, padding:'2px 4px' }}
                    onClick={e => { e.stopPropagation(); setDelBom(b) }}>✕</button>
                </div>
              </div>
            </div>
          ))}
          {addBom && (
            <div style={{ border:'1px solid var(--brd)', borderRadius:8, padding:12, marginTop:8 }}>
              <div style={{ fontSize:11, fontWeight:600, marginBottom:8 }}>New BOM</div>
              <Fw label="BOM Name" req>
                <input value={bomForm.bom_name} onChange={e=>setBomForm(f=>({...f,bom_name:e.target.value}))} placeholder="e.g. Standard, Export" />
              </Fw>
              <Fw label="Effective From">
                <input type="date" value={bomForm.effective_from} onChange={e=>setBomForm(f=>({...f,effective_from:e.target.value}))} />
              </Fw>
              <div style={{ display:'flex', gap:8, marginTop:8 }}>
                <button className="btn btnp btn-sm" onClick={saveBom}>✓ Create</button>
                <button className="btn btng btn-sm" onClick={() => setAddBom(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
        <div>
          {!selBom ? (
            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%', color:'var(--txt3)', fontSize:12, minHeight:100 }}>
              ← Select a BOM version to view lines
            </div>
          ) : (
            <>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                <span style={{ fontWeight:700, color:'var(--indigo2,#4f46e5)' }}>{selBom.bom_name}</span>
                <button className="btn btnp btn-sm" onClick={() => { setAddLine(true); setLineForm(EMPTY_LINE) }}>+ Add Line</button>
              </div>
              <table>
                <thead><tr><th>Seq</th><th>Role</th><th>Yarn</th><th>kg/m</th><th>Wastage%</th><th>Gross kg/m</th><th></th></tr></thead>
                <tbody>
                  {lines.length ? lines.map(l => (
                    <tr key={l.line_id}>
                      <td className="mono" style={{color:'var(--txt3)'}}>{l.sequence}</td>
                      <td>
                        <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:10,
                          background: l.yarn_role==='WARP' ? '#e0f2fe' : '#f3e8ff',
                          color: l.yarn_role==='WARP' ? '#0284c7' : '#7c3aed' }}>
                          {l.yarn_role}
                        </span>
                      </td>
                      <td style={{fontSize:11}}>{l.yarn_count} {l.yarn_type}</td>
                      <td className="mono" style={{color:'var(--amber2)',fontWeight:700}}>{fmt(l.kg_per_metre,4)}</td>
                      <td className="mono">{l.wastage_pct}%</td>
                      <td className="mono" style={{color:'var(--green2)',fontWeight:700}}>{fmt(l.kg_per_metre*(1+l.wastage_pct/100),4)}</td>
                      <td><DelBtn onClick={() => setDelLine(l)} /></td>
                    </tr>
                  )) : <EmptyRow cols={7} msg="No lines — add yarn rates" />}
                </tbody>
              </table>
              {lines.length > 0 && (() => {
                const warp = lines.filter(l=>l.yarn_role==='WARP').reduce((s,l)=>s+l.kg_per_metre*(1+l.wastage_pct/100),0)
                const weft = lines.filter(l=>l.yarn_role==='WEFT').reduce((s,l)=>s+l.kg_per_metre*(1+l.wastage_pct/100),0)
                return (
                  <div style={{ display:'flex', gap:16, marginTop:12, padding:'10px 14px', background:'var(--surf2)', borderRadius:8, border:'1px solid var(--brd)' }}>
                    {[['Warp kg/m',warp,'var(--sky2)'],['Weft kg/m',weft,'var(--purple2)'],['Total kg/m',warp+weft,'var(--green2)']].map(([l,v,c])=>(
                      <div key={l}>
                        <div style={{fontSize:10,color:'var(--txt3)'}}>{l}</div>
                        <div style={{fontSize:14,fontWeight:700,color:c,fontFamily:'var(--mono)'}}>{fmt(v,4)}</div>
                      </div>
                    ))}
                  </div>
                )
              })()}
              {addLine && (
                <div style={{ border:'1px solid var(--brd)', borderRadius:8, padding:12, marginTop:12 }}>
                  <div style={{ fontSize:11, fontWeight:600, marginBottom:8 }}>Add BOM Line</div>
                  <div className="form-grid fg2">
                    <Fw label="Yarn" req>
                      <Sel value={lineForm.yarn_id} onChange={v=>setLineForm(f=>({...f,yarn_id:v}))} options={yarnOpts} ph="Select yarn" />
                    </Fw>
                    <Fw label="Role">
                      <Sel value={lineForm.yarn_role} onChange={v=>setLineForm(f=>({...f,yarn_role:v}))} options={['WARP','WEFT','SIZING'].map(o=>({id:o,label:o}))} />
                    </Fw>
                    <Fw label="kg per metre" req note="Without wastage">
                      <input type="number" step="0.0001" value={lineForm.kg_per_metre}
                        onChange={e=>setLineForm(f=>({...f,kg_per_metre:e.target.value}))} placeholder="0.0650" />
                    </Fw>
                    <Fw label="Wastage %">
                      <input type="number" value={lineForm.wastage_pct}
                        onChange={e=>setLineForm(f=>({...f,wastage_pct:e.target.value}))} />
                    </Fw>
                  </div>
                  <div style={{ display:'flex', gap:8, marginTop:8 }}>
                    <button className="btn btnp btn-sm" onClick={saveLine}>✓ Add</button>
                    <button className="btn btng btn-sm" onClick={() => setAddLine(false)}>Cancel</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <ConfirmModal open={!!delBom} title="Delete BOM"
        msg={`Delete "${delBom?.bom_name}"? If used in orders it will be archived.`}
        onConfirm={deleteBom} onClose={() => setDelBom(null)} />
      <ConfirmModal open={!!delLine} title="Delete Line" msg={`Delete ${delLine?.yarn_role} line?`}
        onConfirm={deleteLine} onClose={() => setDelLine(null)} />
    </div>
  )
}

// ─── Beams ────────────────────────────────────────────────────────────────────
function BeamsTab({ showAlert }) {
  const [rows, setRows]         = useState([])
  const [edit, setEdit]         = useState(null)
  const [del, setDel]           = useState(null)
  const [adding, setAdding]     = useState(false)
  const [typeFilter, setTypeFilter] = useState('')
  const EMPTY = { beam_code:'', beam_type:'Warp', tare_weight_kg:'', capacity_ends:'1650', status:'Available' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))

  const load = () => {
    const url = typeFilter ? `/master/beams?type=${typeFilter}` : '/master/beams'
    api('GET',url).then(d => d?.rows && setRows(d.rows))
  }
  useEffect(() => { load() }, [typeFilter])

  function printQR(beam) {
    const qrData = beam.beam_code
    const oldF = document.getElementById('beam-print-frame')
    if (oldF) oldF.remove()
    const iframe = document.createElement('iframe')
    iframe.id = 'beam-print-frame'
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;'
    document.body.appendChild(iframe)
    const doc = iframe.contentWindow.document
    doc.open()
    doc.write(`<!doctype html><html>
      <head><title>Beam QR - ${beam.beam_code}</title>
      <style>
        * { box-sizing:border-box; margin:0; padding:0; }
        @page { size:100mm 100mm; margin:0; }
        body {
          width:100mm; height:100mm;
          display:flex; align-items:center; justify-content:center;
          font-family:Arial,sans-serif; background:#fff;
        }
        .label {
          width:100mm; height:100mm;
          display:flex; flex-direction:column;
          align-items:center; justify-content:center;
          padding:3mm; text-align:center;
        }
        #qr { margin-bottom:2mm; }
        .code { font-size:15px; font-weight:bold; font-family:monospace; margin:2mm 0 1mm; letter-spacing:1px; }
        .type { font-size:11px; color:#333; margin:1mm 0; }
        .info { font-size:10px; color:#555; margin:0.5mm 0; }
        .divider { width:60%; border-top:1px solid #ddd; margin:2mm auto; }
      </style>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      </head>
      <body>
      <div class="label">
        <div id="qr"></div>
        <div class="code">${beam.beam_code}</div>
        
        
      </div>
      <script>
        new QRCode(document.getElementById("qr"),{
          text:'${qrData}',
          width:280, height:280,
          correctLevel:QRCode.CorrectLevel.M
        });
      <\/script>
      </body></html>`)
    doc.close()
    iframe.onload = function() {
      setTimeout(() => {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
        setTimeout(() => {
          const f = document.getElementById('beam-print-frame')
          if (f) f.remove()
        }, 2000)
      }, 800)
    }
  }

  function bulkPrintBeams(beamList) {
    if (!beamList.length) return
    const old = document.getElementById('bulk-beam-frame')
    if (old) old.remove()
    const iframe = document.createElement('iframe')
    iframe.id = 'bulk-beam-frame'
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;'
    document.body.appendChild(iframe)
    const doc = iframe.contentWindow.document
    const cards = beamList.map(b => `
      <div class="label">
        <div id="qr-${b.beam_id}"></div>
        <div class="code">${b.beam_code}</div>
        <div class="type">${b.beam_type}</div>
      </div>
    `).join('')
    const qrScripts = beamList.map(b => `
      new QRCode(document.getElementById("qr-${b.beam_id}"),{
        text:'${b.beam_code}',
        width:260, height:260,
        correctLevel:QRCode.CorrectLevel.M
      });
    `).join('\n')
    doc.open()
    doc.write(`<!doctype html><html>
      <head><title>Bulk Beam QR Labels</title>
      <style>
        * { box-sizing:border-box; margin:0; padding:0; }
        @page { size:100mm 100mm; margin:0; }
        body { background:#fff; font-family:Arial,sans-serif; }
        .label {
          width:100mm; height:100mm;
          display:flex; flex-direction:column;
          align-items:center; justify-content:center;
          padding:3mm; text-align:center;
          page-break-after:always; break-after:page;
        }
        .code { font-size:14px; font-weight:bold; font-family:monospace; margin-top:2mm; letter-spacing:1px; }
        .type { font-size:10px; color:#555; margin-top:1mm; }
      </style>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      </head>
      <body>${cards}
      <script>${qrScripts}<\/script>
      </body></html>`)
    doc.close()
    iframe.onload = function() {
      setTimeout(() => {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
        setTimeout(() => { const f = document.getElementById('bulk-beam-frame'); if (f) f.remove() }, 3000)
      }, 1500)
    }
  }

  async function save() {
    const payload = { ...form, qr_code: JSON.stringify({ code: form.beam_code, type: form.beam_type, tare: form.tare_weight_kg }) }
    const d = adding ? await api('POST','/master/beams', payload) : await api('PUT',`/master/beams/${edit.beam_id}`, payload)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Beam added' : 'Beam updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/beams/${del.beam_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Beam deleted','s'); setDel(null); load()
  }

  return (
    <>
      <div className="stats s3" style={{ marginBottom:12 }}>
        <div className="stat"><div className="stat-lbl">Total</div><div className="stat-val">{rows.length}</div></div>
        <div className="stat"><div className="stat-lbl">Available</div><div className="stat-val" style={{color:'var(--green2)'}}>{rows.filter(r=>r.status==='Available').length}</div></div>
        <div className="stat"><div className="stat-lbl">In Use</div><div className="stat-val" style={{color:'var(--amber2)'}}>{rows.filter(r=>r.status==='In Use').length}</div></div>
      </div>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Physical Beams</div>
          <div style={{ display:'flex', gap:8 }}>
            <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}
              style={{ fontSize:12, padding:'4px 8px', borderRadius:6, border:'1px solid var(--brd)', background:'var(--surf2)', color:'var(--txt1)' }}>
              <option value="">All Types</option>
              <option value="Warp">Warp</option>
              <option value="Weaver">Weaver</option>
            </select>
            <button className="btn btn-sm"
              style={{ background:'rgba(16,185,129,.12)', color:'#059669', border:'1px solid rgba(16,185,129,.3)', fontWeight:600 }}
              onClick={() => bulkPrintBeams(rows)}>
              🖨 Bulk Print All QR
            </button>
            <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Beam</button>
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Beam Code</th><th>Type</th><th>Tare (kg)</th><th>Capacity</th><th>Status</th><th>QR</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.beam_id}>
                  <td style={{fontFamily:'var(--mono)',fontWeight:700,color:'var(--sky2)'}}>{r.beam_code}</td>
                  <td><span style={{fontSize:10,fontWeight:600,color:r.beam_type==='Warp'?'var(--teal2)':'var(--purple2)'}}>{r.beam_type}</span></td>
                  <td className="mono">{fmt(r.tare_weight_kg,2)} kg</td>
                  <td className="mono">{r.capacity_ends} ends</td>
                  <td style={{color:r.status==='Available'?'var(--green2)':r.status==='In Use'?'var(--amber2)':'var(--txt3)',fontWeight:600,fontSize:12}}>{r.status}</td>
                  <td>
                    <button className="btn btn-sm" style={{background:'rgba(99,102,241,.15)',color:'var(--indigo2)',border:'1px solid var(--indigo-brd)'}} onClick={()=>printQR(r)}>🖨 QR</button>
                  </td>
                  <td style={{display:'flex',gap:4}}>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={7} msg="No beams — add physical beams" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Beam':'Edit Beam'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Beam Code" req><input value={form.beam_code||''} onChange={e=>set('beam_code',e.target.value)} placeholder="e.g. WB-M-001" /></Fw>
        <Fw label="Beam Type"><Sel value={form.beam_type} onChange={v=>set('beam_type',v)} options={['Warp','Weaver'].map(o=>({id:o,label:o}))} /></Fw>
        <Fw label="Tare Weight (kg)" req><input type="number" value={form.tare_weight_kg||''} onChange={e=>set('tare_weight_kg',e.target.value)} /></Fw>
        <Fw label="Capacity (ends)"><input type="number" value={form.capacity_ends||''} onChange={e=>set('capacity_ends',e.target.value)} /></Fw>
        <Fw label="Status"><Sel value={form.status} onChange={v=>set('status',v)} options={['Available','In Use','Maintenance'].map(o=>({id:o,label:o}))} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Beam" msg={`Delete beam ${del?.beam_code}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Looms ────────────────────────────────────────────────────────────────────
function LoomsTab({ showAlert }) {
  const [rows, setRows]     = useState([])
  const [edit, setEdit]     = useState(null)
  const [del, setDel]       = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { loom_no:'', loom_name:'', loom_type:'Waterjet', status:'Active', standard_rpm:'650' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/looms').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])

  function printQR(loom) {
    const qrData = loom.loom_no
    const old = document.getElementById('loom-print-frame')
    if (old) old.remove()
    const iframe = document.createElement('iframe')
    iframe.id = 'loom-print-frame'
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;'
    document.body.appendChild(iframe)
    const doc = iframe.contentWindow.document
    doc.open()
    doc.write(`<!doctype html><html>
      <head><title>Loom QR - ${loom.loom_no}</title>
      <style>
        * { box-sizing:border-box; margin:0; padding:0; }
        @page { size:100mm 100mm; margin:0; }
        body { width:100mm; height:100mm; display:flex; align-items:center; justify-content:center; font-family:Arial,sans-serif; background:#fff; }
        .label { width:96mm; height:96mm; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:3mm; text-align:center; }
        .code { font-size:15px; font-weight:bold; font-family:monospace; margin:2mm 0 1mm; letter-spacing:1px; }
        .type { font-size:11px; color:#333; margin:1mm 0; }
        .info { font-size:10px; color:#555; margin:0.5mm 0; }
        .divider { width:60%; border-top:1px solid #ddd; margin:2mm auto; }
      </style>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      </head>
      <body>
      <div class="label">
        <div id="qr"></div>
        <div class="code">${loom.loom_no}</div>
        
      </div>
      <script>
        new QRCode(document.getElementById("qr"),{
          text:'${qrData}',
          width:280, height:280,
          correctLevel:QRCode.CorrectLevel.M
        });
      <\/script>
      </body></html>`)
    doc.close()
    iframe.onload = function() {
      setTimeout(() => {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
        setTimeout(() => { const f = document.getElementById('loom-print-frame'); if (f) f.remove() }, 2000)
      }, 800)
    }
  }

  function bulkPrintLooms(loomList) {
    if (!loomList.length) return
    const old = document.getElementById('bulk-loom-frame')
    if (old) old.remove()
    const iframe = document.createElement('iframe')
    iframe.id = 'bulk-loom-frame'
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;'
    document.body.appendChild(iframe)
    const doc = iframe.contentWindow.document
    const cards = loomList.map(l => `
      <div class="label">
        <div id="qrl-${l.loom_id}"></div>
        <div class="code">${l.loom_no}</div>
        <div class="type">Loom · ${l.loom_type}</div>
      </div>
    `).join('')
    const qrScripts = loomList.map(l => `
      new QRCode(document.getElementById("qrl-${l.loom_id}"),{
        text:'${l.loom_no}',
        width:260, height:260,
        correctLevel:QRCode.CorrectLevel.M
      });
    `).join('\n')
    doc.open()
    doc.write(`<!doctype html><html>
      <head><title>Bulk Loom QR Labels</title>
      <style>
        * { box-sizing:border-box; margin:0; padding:0; }
        @page { size:100mm 100mm; margin:0; }
        body { background:#fff; font-family:Arial,sans-serif; }
        .label {
          width:100mm; height:100mm;
          display:flex; flex-direction:column;
          align-items:center; justify-content:center;
          padding:3mm; text-align:center;
          page-break-after:always; break-after:page;
        }
        .code { font-size:14px; font-weight:bold; font-family:monospace; margin-top:2mm; letter-spacing:1px; }
        .type { font-size:10px; color:#555; margin-top:1mm; }
      </style>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      </head>
      <body>${cards}
      <script>${qrScripts}<\/script>
      </body></html>`)
    doc.close()
    iframe.onload = function() {
      setTimeout(() => {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
        setTimeout(() => { const f = document.getElementById('bulk-loom-frame'); if (f) f.remove() }, 3000)
      }, 1500)
    }
  }

  async function save() {
    const d = adding ? await api('POST','/master/looms', form) : await api('PUT',`/master/looms/${edit.loom_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Loom added' : 'Loom updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/looms/${del.loom_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Loom deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Looms ({rows.filter(r=>r.status==='Active').length} Active)</div>
          <div style={{ display:'flex', gap:8 }}>
            <button className="btn btn-sm"
              style={{ background:'rgba(16,185,129,.12)', color:'#059669', border:'1px solid rgba(16,185,129,.3)', fontWeight:600 }}
              onClick={() => bulkPrintLooms(rows)}>
              🖨 Bulk Print All QR
            </button>
            <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Loom</button>
          </div>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Loom No</th><th>Name</th><th>Type</th><th>RPM</th><th>Status</th><th>QR</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.loom_id}>
                  <td style={{fontFamily:'var(--mono)',fontWeight:700,color:'var(--indigo2)'}}>{r.loom_no}</td>
                  <td>{r.loom_name||'—'}</td>
                  <td>{r.loom_type}</td>
                  <td className="mono">{r.standard_rpm}</td>
                  <td><StatusPill s={r.status} /></td>
                  <td>
                    <button className="btn btn-sm" style={{background:'rgba(99,102,241,.15)',color:'var(--indigo2)',border:'1px solid var(--indigo-brd)'}} onClick={() => printQR(r)}>🖨 QR</button>
                  </td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={6} msg="No looms" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Loom':'Edit Loom'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Loom No" req><input value={form.loom_no||''} onChange={e=>set('loom_no',e.target.value)} placeholder="L-01" /></Fw>
        <Fw label="Loom Name"><input value={form.loom_name||''} onChange={e=>set('loom_name',e.target.value)} /></Fw>
        <Fw label="Type"><Sel value={form.loom_type} onChange={v=>set('loom_type',v)} options={['Waterjet','Rapier','Air Jet'].map(o=>({id:o,label:o}))} /></Fw>
        <Fw label="Standard RPM"><input type="number" value={form.standard_rpm||''} onChange={e=>set('standard_rpm',e.target.value)} /></Fw>
        <Fw label="Status"><Sel value={form.status} onChange={v=>set('status',v)} options={['Active','Inactive','Maintenance'].map(o=>({id:o,label:o}))} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Loom" msg={`Delete loom ${del?.loom_no}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Customers ────────────────────────────────────────────────────────────────
function CustomersTab({ showAlert }) {
  const [rows, setRows]     = useState([])
  const [edit, setEdit]     = useState(null)
  const [del, setDel]       = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { customer_name:'', phone:'', email:'', address:'', payment_terms:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/customers').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])
  async function save() {
    const d = adding ? await api('POST','/master/customers', form) : await api('PUT',`/master/customers/${edit.customer_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Customer added' : 'Customer updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/customers/${del.customer_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Customer deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Customers</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Customer</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Payment Terms</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.customer_id}>
                  <td style={{fontWeight:600}}>{r.customer_name}</td>
                  <td>{r.phone||'—'}</td>
                  <td style={{fontSize:11}}>{r.email||'—'}</td>
                  <td>{r.payment_terms||'—'}</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={5} msg="No customers" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Customer':'Edit Customer'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Customer Name" req><input value={form.customer_name||''} onChange={e=>set('customer_name',e.target.value)} /></Fw>
        <Fw label="Phone"><input value={form.phone||''} onChange={e=>set('phone',e.target.value)} /></Fw>
        <Fw label="Email"><input value={form.email||''} onChange={e=>set('email',e.target.value)} /></Fw>
        <Fw label="Address"><input value={form.address||''} onChange={e=>set('address',e.target.value)} /></Fw>
        <Fw label="Payment Terms"><input value={form.payment_terms||''} onChange={e=>set('payment_terms',e.target.value)} placeholder="e.g. 30 days" /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Customer" msg={`Delete ${del?.customer_name}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Suppliers ────────────────────────────────────────────────────────────────
function SuppliersTab({ showAlert }) {
  const [rows, setRows]     = useState([])
  const [edit, setEdit]     = useState(null)
  const [del, setDel]       = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { supplier_name:'', phone:'', gstin:'', address:'', yarn_types:'', lead_time_days:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/suppliers').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])
  async function save() {
    const d = adding ? await api('POST','/master/suppliers', form) : await api('PUT',`/master/suppliers/${edit.supplier_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Supplier added' : 'Supplier updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/suppliers/${del.supplier_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Supplier deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Suppliers</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add Supplier</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Phone</th><th>GSTIN</th><th>Yarn Types</th><th>Lead Days</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.supplier_id}>
                  <td style={{fontWeight:600}}>{r.supplier_name}</td>
                  <td>{r.phone||'—'}</td>
                  <td style={{fontFamily:'var(--mono)',fontSize:11}}>{r.gstin||'—'}</td>
                  <td style={{fontSize:11}}>{r.yarn_types||'—'}</td>
                  <td className="mono">{r.lead_time_days||'—'}</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={6} msg="No suppliers" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Supplier':'Edit Supplier'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Supplier Name" req><input value={form.supplier_name||''} onChange={e=>set('supplier_name',e.target.value)} /></Fw>
        <Fw label="Phone"><input value={form.phone||''} onChange={e=>set('phone',e.target.value)} /></Fw>
        <Fw label="GSTIN"><input value={form.gstin||''} onChange={e=>set('gstin',e.target.value)} /></Fw>
        <Fw label="Address"><input value={form.address||''} onChange={e=>set('address',e.target.value)} /></Fw>
        <Fw label="Yarn Types"><input value={form.yarn_types||''} onChange={e=>set('yarn_types',e.target.value)} placeholder="e.g. Polyester, Nylon" /></Fw>
        <Fw label="Lead Time (days)"><input type="number" value={form.lead_time_days||''} onChange={e=>set('lead_time_days',e.target.value)} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Supplier" msg={`Delete ${del?.supplier_name}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Overheads ────────────────────────────────────────────────────────────────
function OverheadsTab({ showAlert }) {
  const [rows, setRows]     = useState([])
  const [edit, setEdit]     = useState(null)
  const [del, setDel]       = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { overhead_name:'', overhead_type:'Fixed', amount_per_day:'', amount_per_beam:'', remarks:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/overheads').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load() }, [])
  async function save() {
    const d = adding ? await api('POST','/master/overheads', form) : await api('PUT',`/master/overheads/${edit.overhead_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Overhead added' : 'Overhead updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/overheads/${del.overhead_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Overhead deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Overheads</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Type</th><th>Per Day</th><th>Per Beam</th><th>Remarks</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.overhead_id}>
                  <td style={{fontWeight:600}}>{r.overhead_name}</td>
                  <td>{r.overhead_type}</td>
                  <td className="mono">{r.amount_per_day ? `₹${fmt(r.amount_per_day,0)}` : '—'}</td>
                  <td className="mono">{r.amount_per_beam ? `₹${fmt(r.amount_per_beam,2)}` : '—'}</td>
                  <td style={{fontSize:11,color:'var(--txt3)'}}>{r.remarks||'—'}</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={6} msg="No overheads" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Overhead':'Edit Overhead'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Name" req><input value={form.overhead_name||''} onChange={e=>set('overhead_name',e.target.value)} /></Fw>
        <Fw label="Type"><Sel value={form.overhead_type} onChange={v=>set('overhead_type',v)} options={['Fixed','Variable'].map(o=>({id:o,label:o}))} /></Fw>
        <Fw label="Amount per Day"><input type="number" value={form.amount_per_day||''} onChange={e=>set('amount_per_day',e.target.value)} /></Fw>
        <Fw label="Amount per Beam"><input type="number" value={form.amount_per_beam||''} onChange={e=>set('amount_per_beam',e.target.value)} /></Fw>
        <Fw label="Remarks"><input value={form.remarks||''} onChange={e=>set('remarks',e.target.value)} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Overhead" msg={`Delete ${del?.overhead_name}?`} onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Warping Params ───────────────────────────────────────────────────────────
function WarpingParamsTab({ showAlert }) {
  const [rows, setRows]   = useState([])
  const [specs, setSpecs] = useState([])
  const [edit, setEdit]   = useState(null)
  const [del, setDel]     = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { spec_id:'', warping_capacity:'1650', rebeaming_max:'10', remarks:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/warping_params').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load(); api('GET','/master/fabric_specs').then(d => d?.rows && setSpecs(d.rows)) }, [])
  async function save() {
    const d = adding ? await api('POST','/master/warping_params', form) : await api('PUT',`/master/warping_params/${edit.param_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Param added' : 'Param updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/warping_params/${del.param_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Param deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Warping Parameters</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Spec</th><th>Warping Cap</th><th>Max Rebeam Sets</th><th>Remarks</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.param_id}>
                  <td>{r.spec_name||'Global Default'}</td>
                  <td className="mono">{r.warping_capacity} ends</td>
                  <td className="mono">{r.rebeaming_max}</td>
                  <td style={{fontSize:11,color:'var(--txt3)'}}>{r.remarks||'—'}</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={5} msg="No params — mill defaults used" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Warping Param':'Edit Warping Param'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Fabric Spec (blank = global)">
          <Sel value={form.spec_id} onChange={v=>set('spec_id',v)} options={specs.map(s=>({id:s.spec_id,label:s.spec_name}))} ph="Global Default" />
        </Fw>
        <Fw label="Warping Capacity (ends)"><input type="number" value={form.warping_capacity||''} onChange={e=>set('warping_capacity',e.target.value)} /></Fw>
        <Fw label="Max Rebeaming Sets"><input type="number" value={form.rebeaming_max||''} onChange={e=>set('rebeaming_max',e.target.value)} /></Fw>
        <Fw label="Remarks"><input value={form.remarks||''} onChange={e=>set('remarks',e.target.value)} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Param" msg="Delete this warping parameter?" onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── Rebeam Params ────────────────────────────────────────────────────────────
function RebeamParamsTab({ showAlert }) {
  const [rows, setRows]   = useState([])
  const [specs, setSpecs] = useState([])
  const [edit, setEdit]   = useState(null)
  const [del, setDel]     = useState(null)
  const [adding, setAdding] = useState(false)
  const EMPTY = { spec_id:'', rebeaming_max:'10', standard_width_inch:'', loom_width_inch:'', tension:'', remarks:'' }
  const [form, setForm] = useState(EMPTY)
  const set = (k,v) => setForm(f => ({...f,[k]:v}))
  const load = () => api('GET','/master/rebeam_params').then(d => d?.rows && setRows(d.rows))
  useEffect(() => { load(); api('GET','/master/fabric_specs').then(d => d?.rows && setSpecs(d.rows)) }, [])
  async function save() {
    const d = adding ? await api('POST','/master/rebeam_params', form) : await api('PUT',`/master/rebeam_params/${edit.param_id}`, form)
    if (d?.error) return showAlert(d.error,'e')
    showAlert(adding ? 'Param added' : 'Param updated','s')
    setAdding(false); setEdit(null); setForm(EMPTY); load()
  }
  async function del2() {
    const d = await api('DELETE',`/master/rebeam_params/${del.param_id}`)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Param deleted','s'); setDel(null); load()
  }
  return (
    <>
      <div className="card">
        <div className="card-hd">
          <div className="card-title">Rebeam Parameters</div>
          <button className="btn btnp btn-sm" onClick={() => { setAdding(true); setForm(EMPTY) }}>+ Add</button>
        </div>
        <div className="card-body table-wrap">
          <table>
            <thead><tr><th>Spec</th><th>Max Sets</th><th>Std Width"</th><th>Loom Width"</th><th>Tension</th><th></th></tr></thead>
            <tbody>
              {rows.length ? rows.map(r => (
                <tr key={r.param_id}>
                  <td>{r.spec_name||'Global'}</td>
                  <td className="mono">{r.rebeaming_max}</td>
                  <td className="mono">{r.standard_width_inch||'—'}"</td>
                  <td className="mono">{r.loom_width_inch||'—'}"</td>
                  <td>{r.tension||'—'}</td>
                  <td>
                    <EditBtn onClick={() => { setEdit(r); setForm({...EMPTY,...r}) }} />
                    <DelBtn onClick={() => setDel(r)} />
                  </td>
                </tr>
              )) : <EmptyRow cols={6} msg="No rebeam params" />}
            </tbody>
          </table>
        </div>
      </div>
      <EditModal open={adding||!!edit} title={adding?'Add Rebeam Param':'Edit Rebeam Param'} onSave={save} onClose={() => { setAdding(false); setEdit(null) }}>
        <Fw label="Fabric Spec"><Sel value={form.spec_id} onChange={v=>set('spec_id',v)} options={specs.map(s=>({id:s.spec_id,label:s.spec_name}))} ph="Global" /></Fw>
        <Fw label="Max Rebeaming Sets"><input type="number" value={form.rebeaming_max||''} onChange={e=>set('rebeaming_max',e.target.value)} /></Fw>
        <Fw label="Standard Width (inch)"><input type="number" value={form.standard_width_inch||''} onChange={e=>set('standard_width_inch',e.target.value)} /></Fw>
        <Fw label="Loom Width (inch)"><input type="number" value={form.loom_width_inch||''} onChange={e=>set('loom_width_inch',e.target.value)} /></Fw>
        <Fw label="Tension"><input value={form.tension||''} onChange={e=>set('tension',e.target.value)} /></Fw>
        <Fw label="Remarks"><input value={form.remarks||''} onChange={e=>set('remarks',e.target.value)} /></Fw>
      </EditModal>
      <ConfirmModal open={!!del} title="Delete Param" msg="Delete this rebeam parameter?" onConfirm={del2} onClose={() => setDel(null)} />
    </>
  )
}

// ─── QR Labels ────────────────────────────────────────────────────────────────
function QrLabelsTab({ showAlert }) {
  const [looms, setLooms]           = useState([])
  const [warpFrom, setWarpFrom]     = useState('1')
  const [warpTo, setWarpTo]         = useState('100')
  const [fabFrom, setFabFrom]       = useState('1')
  const [fabTo, setFabTo]           = useState('100')
  const [rollFrom, setRollFrom]     = useState('1')
  const [rollTo, setRollTo]         = useState('100')
  const [selLooms, setSelLooms]     = useState([])
  const [preview, setPreview]       = useState(null)
  const [loading, setLoading]       = useState(false)
  const [generating, setGenerating] = useState(false)
  const [reprintFrom, setReprintFrom] = useState('')
  const [reprintTo, setReprintTo]     = useState('')
  const [reprintSrcs, setReprintSrcs] = useState([])
  const [reprintReady, setReprintReady] = useState(false)

  useEffect(() => {
    api('GET', '/master/looms').then(d => d?.rows && setLooms(d.rows.filter(l => l.status === 'Active')))
  }, [])

  useEffect(() => {
    if (!preview?.labels?.length) return
    setGenerating(true)
    Promise.all(
      preview.labels.map(code =>
        QRCode.toDataURL(code, { width: 200, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
      )
    ).then(srcs => {
      setPreview(p => ({ ...p, srcs }))
      setGenerating(false)
    }).catch(() => setGenerating(false))
  }, [preview?.labels])

  useEffect(() => {
    if (!preview?.used?.length) return
    Promise.all(
      preview.used.map(code =>
        QRCode.toDataURL(code, { width: 60, margin: 1, color: { dark: '#666666', light: '#ffffff' } })
      )
    ).then(usedSrcs => setPreview(p => ({ ...p, usedSrcs })))
  }, [preview?.used])

  function toggleLoom(loom_no) {
    setSelLooms(prev => prev.includes(loom_no) ? prev.filter(l => l !== loom_no) : [...prev, loom_no])
  }

  async function loadWarpLabels() {
    setLoading(true)
    const [avail, used] = await Promise.all([
      api('GET', `/labels/warp/available?from=${warpFrom}&to=${warpTo}`),
      api('GET', `/labels/warp/used?from=${warpFrom}&to=${warpTo}`)
    ])
    setLoading(false)
    if (avail?.error) return showAlert(avail.error, 'e')
    setPreview({ type: 'Warp Lot', labels: avail.available || [], used: used?.used || [], srcs: [], usedSrcs: [] })
    setReprintFrom(''); setReprintTo(''); setReprintSrcs([]); setReprintReady(false)
  }

  async function loadFabricLabels() {
    setLoading(true)
    const [avail, used] = await Promise.all([
      api('GET', `/labels/fabric/available?from=${fabFrom}&to=${fabTo}`),
      api('GET', `/labels/fabric/used?from=${fabFrom}&to=${fabTo}`)
    ])
    setLoading(false)
    if (avail?.error) return showAlert(avail.error, 'e')
    setPreview({ type: 'Fabric Beam', labels: avail.available || [], used: used?.used || [], srcs: [], usedSrcs: [] })
    setReprintFrom(''); setReprintTo(''); setReprintSrcs([]); setReprintReady(false)
  }

  async function loadRollLabels() {
    if (selLooms.length === 0) return showAlert('Select at least one loom', 'e')
    setLoading(true)
    const [avail, used] = await Promise.all([
      api('GET', `/labels/rolls/available?looms=${selLooms.join(',')}&from=${rollFrom}&to=${rollTo}`),
      api('GET', `/labels/rolls/used?looms=${selLooms.join(',')}&from=${rollFrom}&to=${rollTo}`)
    ])
    setLoading(false)
    if (avail?.error) return showAlert(avail.error, 'e')
    const allAvail = [], allUsed = []
    Object.values(avail.looms || {}).forEach(v => allAvail.push(...(v.available || [])))
    Object.values(used?.looms  || {}).forEach(v => allUsed.push(...(v.used     || [])))
    setPreview({ type: 'Roll', labels: allAvail, used: allUsed, srcs: [], usedSrcs: [] })
    setReprintFrom(''); setReprintTo(''); setReprintSrcs([]); setReprintReady(false)
  }

  async function generateReprint() {
    if (!reprintFrom || !reprintTo) return showAlert('Enter From and To range', 'e')
    const from = parseInt(reprintFrom), to = parseInt(reprintTo)
    if (isNaN(from) || isNaN(to) || from > to) return showAlert('Invalid range', 'e')
    const inRange = (preview.used || []).filter(code => {
      const n = parseInt(code.split('-').pop())
      return n >= from && n <= to
    })
    if (!inRange.length) return showAlert('No used labels found in that range', 'e')
    setReprintReady(false)
    const srcs = await Promise.all(
      inRange.map(code =>
        QRCode.toDataURL(code, { width: 200, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
      )
    )
    setReprintSrcs(srcs)
    setReprintReady(true)
    setPreview(p => ({ ...p, _reprintCodes: inRange }))
  }

  function handlePrint() { openPrintWindow(preview.labels, preview.srcs, preview.type) }
  function handleReprint() { openPrintWindow(preview._reprintCodes || [], reprintSrcs, preview.type + ' (Reprint)') }

  function openPrintWindow(codes, srcs, title) {
    const cards = codes.map((code, i) => {
      const src = srcs?.[i] || ''
      return `
        <div class="label-page">
          ${src
            ? `<img src="${src}" alt="${code}"/>`
            : `<div class="qr-placeholder">...</div>`
          }
          <div class="label-code">${code}</div>
          <div class="label-type">${title}</div>
        </div>`
    })

    // Remove old iframe if exists
    const old = document.getElementById('qr-print-frame')
    if (old) old.remove()

    // Create hidden iframe
    const iframe = document.createElement('iframe')
    iframe.id = 'qr-print-frame'
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;'
    document.body.appendChild(iframe)

    const doc = iframe.contentWindow.document
    doc.open()
    doc.write(`
      <!doctype html><html>
      <head>
        <title>QR Labels — ${title}</title>
        <style>
          * { box-sizing:border-box; margin:0; padding:0; }
          @page { size:100mm 100mm; margin:0; }
          body { background:#fff; font-family:Arial,sans-serif; }
          .label-page {
            width:100mm;
            height:100mm;
            display:flex;
            flex-direction:column;
            align-items:center;
            justify-content:center;
            padding:4mm;
            page-break-after:always;
            break-after:page;
            background:#fff;
          }
          .label-page img {
            width:72mm;
            height:72mm;
            display:block;
          }
          .qr-placeholder {
            width:72mm; height:72mm;
            background:#f0f0f0;
            display:flex; align-items:center;
            justify-content:center;
            font-size:9px; color:#999;
          }
          .label-code {
            font-family:monospace;
            font-weight:700;
            font-size:15px;
            margin-top:3mm;
            text-align:center;
            color:#000;
            letter-spacing:1px;
          }
          .label-type {
            font-size:10px;
            color:#555;
            text-align:center;
            margin-top:1.5mm;
          }
        </style>
      </head>
      <body>${cards.join('')}</body>
      </html>
    `)
    doc.close()

    // Wait for images to load then print
    iframe.onload = function() {
      setTimeout(() => {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
        // Clean up after print
        setTimeout(() => {
          if (document.getElementById('qr-print-frame')) {
            document.getElementById('qr-print-frame').remove()
          }
        }, 2000)
      }, 500)
    }
  }

  const sheets = preview ? Math.ceil(preview.labels.length / 20) : 0
  const ready  = !generating && preview?.srcs?.length === preview?.labels?.length

  return (
    <div>
      {!preview ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          <div className="card">
            <div className="card-hd" style={{ background: '#e0f2fe' }}>
              <div className="card-title" style={{ color: '#0284c7' }}>🧵 Warp Lot Labels</div>
            </div>
            <div className="card-body">
              <div style={{ fontSize: 11, color: 'var(--txt3)', marginBottom: 12 }}>WL-XXXX · 2×2 inch · 20 per A4</div>
              <div className="form-grid fg2">
                <Fw label="From"><input type="number" value={warpFrom} onChange={e => setWarpFrom(e.target.value)} /></Fw>
                <Fw label="To"><input type="number" value={warpTo} onChange={e => setWarpTo(e.target.value)} /></Fw>
              </div>
              <button className="btn btnp" style={{ width: '100%', justifyContent: 'center' }} onClick={loadWarpLabels} disabled={loading}>
                {loading ? 'Loading...' : '👁 Preview & Print'}
              </button>
            </div>
          </div>
          <div className="card">
            <div className="card-hd" style={{ background: '#f3e8ff' }}>
              <div className="card-title" style={{ color: '#7c3aed' }}>⚙️ Weaver Beam Labels</div>
            </div>
            <div className="card-body">
              <div style={{ fontSize: 11, color: 'var(--txt3)', marginBottom: 12 }}>WB-XXXX · 2×2 inch · 20 per A4</div>
              <div className="form-grid fg2">
                <Fw label="From"><input type="number" value={fabFrom} onChange={e => setFabFrom(e.target.value)} /></Fw>
                <Fw label="To"><input type="number" value={fabTo} onChange={e => setFabTo(e.target.value)} /></Fw>
              </div>
              <button className="btn btnp" style={{ width: '100%', justifyContent: 'center' }} onClick={loadFabricLabels} disabled={loading}>
                {loading ? 'Loading...' : '👁 Preview & Print'}
              </button>
            </div>
          </div>
          <div className="card">
            <div className="card-hd" style={{ background: '#fffbeb' }}>
              <div className="card-title" style={{ color: '#d97706' }}>🎞️ Roll Labels</div>
            </div>
            <div className="card-body">
              <div style={{ fontSize: 11, color: 'var(--txt3)', marginBottom: 8 }}>L01-XXXX per loom · 2×2 inch · 20 per A4</div>
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 10, color: 'var(--txt3)', marginBottom: 6 }}>Select Looms:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {looms.map(l => (
                    <button key={l.loom_id}
                      className={`btn btn-sm ${selLooms.includes(l.loom_no) ? 'btnp' : 'btng'}`}
                      onClick={() => toggleLoom(l.loom_no)}
                      style={{ fontSize: 10, padding: '2px 6px' }}>
                      {l.loom_no}
                    </button>
                  ))}
                </div>
                {looms.length > 3 && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <button className="btn btng btn-sm" style={{ fontSize: 10 }} onClick={() => setSelLooms(looms.map(l => l.loom_no))}>All</button>
                    <button className="btn btng btn-sm" style={{ fontSize: 10 }} onClick={() => setSelLooms([])}>None</button>
                  </div>
                )}
              </div>
              <div className="form-grid fg2">
                <Fw label="From"><input type="number" value={rollFrom} onChange={e => setRollFrom(e.target.value)} /></Fw>
                <Fw label="To"><input type="number" value={rollTo} onChange={e => setRollTo(e.target.value)} /></Fw>
              </div>
              <button className="btn btnp" style={{ width: '100%', justifyContent: 'center' }} onClick={loadRollLabels} disabled={loading}>
                {loading ? 'Loading...' : '👁 Preview & Print'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
            <button className="btn btng" onClick={() => { setPreview(null); setReprintSrcs([]); setReprintReady(false) }}>← Back</button>
            <div style={{ fontSize: 13 }}>
              <strong>{preview.labels.length}</strong> available · <strong>{preview.used?.length || 0}</strong> consumed · {preview.type}
              &nbsp;·&nbsp;<strong>{sheets}</strong> A4 sheet{sheets !== 1 ? 's' : ''}
              {generating && <span style={{ color: 'var(--amber2)', marginLeft: 8 }}>⏳ Generating QR codes...</span>}
              {preview.labels.length === 0 && <span style={{ color: 'var(--amber2)', marginLeft: 8 }}>⚠ All labels in range are used</span>}
            </div>
            <button className="btn btnp" onClick={handlePrint} disabled={!ready || preview.labels.length === 0} style={{ opacity: ready ? 1 : 0.5 }}>
              {generating ? '⏳ Generating...' : `🖨 Print ${preview.labels.length} Labels`}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--green2)', marginBottom: 10, padding: '6px 12px', background: '#dcfce7', borderRadius: 8 }}>
                ✅ Available — {preview.labels.length} labels
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 2in)', gap: '2mm' }}>
                {preview.labels.length
                  ? preview.labels.map((code, i) => (
                      <LabelCard key={i} code={code} src={preview.srcs?.[i] || ''} type={preview.type} />
                    ))
                  : <div style={{ gridColumn: '1/-1', padding: 20, color: 'var(--txt3)', fontSize: 12, textAlign: 'center' }}>No available labels in this range</div>
                }
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber2)', marginBottom: 10, padding: '6px 12px', background: '#fef3c7', borderRadius: 8 }}>
                🔒 Consumed — {preview.used?.length || 0} labels
              </div>
              {(preview.used?.length || 0) > 0 && (
                <div style={{ marginBottom: 14, padding: '10px 12px', background: 'var(--surf2)', border: '1px solid var(--brd)', borderRadius: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 8, color: 'var(--txt1)' }}>🖨 Reprint missed label range</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <Fw label="From" style={{ flex: 1 }}>
                      <input type="number" value={reprintFrom} onChange={e => { setReprintFrom(e.target.value); setReprintReady(false) }} placeholder="e.g. 5" style={{ width: 70 }} />
                    </Fw>
                    <Fw label="To" style={{ flex: 1 }}>
                      <input type="number" value={reprintTo} onChange={e => { setReprintTo(e.target.value); setReprintReady(false) }} placeholder="e.g. 10" style={{ width: 70 }} />
                    </Fw>
                    <button className="btn btng btn-sm" onClick={generateReprint} style={{ marginBottom: 4 }}>Generate</button>
                    {reprintReady && (
                      <button className="btn btnp btn-sm" onClick={handleReprint} style={{ marginBottom: 4, background: '#d97706', borderColor: '#d97706' }}>🖨 Print Reprint</button>
                    )}
                  </div>
                  {reprintReady && (
                    <div style={{ fontSize: 10, color: 'var(--green2)', marginTop: 4 }}>✓ {preview._reprintCodes?.length} label(s) ready to reprint</div>
                  )}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                {(preview.used?.length || 0) > 0
                  ? preview.used.map((code, i) => (
                      <div key={i} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: '6px 4px', background: '#f9fafb', textAlign: 'center', opacity: 0.75 }}>
                        {preview.usedSrcs?.[i]
                          ? <img src={preview.usedSrcs[i]} width={60} height={60} alt={code} style={{ display: 'block', margin: '0 auto', filter: 'grayscale(60%)' }} />
                          : <div style={{ width: 60, height: 60, margin: '0 auto', background: '#e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#999' }}>...</div>
                        }
                        <div style={{ fontFamily: 'monospace', fontSize: 9, fontWeight: 600, color: '#6b7280', marginTop: 2, lineHeight: 1.2 }}>{code}</div>
                      </div>
                    ))
                  : <div style={{ gridColumn: '1/-1', padding: 20, color: 'var(--txt3)', fontSize: 12, textAlign: 'center' }}>No consumed labels in this range</div>
                }
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}