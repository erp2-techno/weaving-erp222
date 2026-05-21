import { useState, useEffect } from 'react'
import { api } from '../api.js'
import { ALL_PAGES } from '../pages.js'
import { Fw, Tabs, StatusPill, EmptyRow, EditModal } from '../components/UI.jsx'

const SECTIONS     = [...new Set(ALL_PAGES.map(p=>p.section))]
const PERM_KEYS    = ['can_view','can_create','can_edit','can_delete']
const PERM_LABELS  = { can_view:'View', can_create:'Create', can_edit:'Edit', can_delete:'Delete' }

const FULL_ACCESS = () => {
  const acc = {}
  ALL_PAGES.forEach(p => { acc[p.key] = { can_view:true, can_create:true, can_edit:true, can_delete:true } })
  return acc
}

const OPERATOR_ACCESS = () => {
  const acc = {}
  ALL_PAGES.forEach(p => {
    acc[p.key] = {
      can_view: true,
      can_create: !['admin','reports'].includes(p.section.toLowerCase()),
      can_edit: !['admin','reports'].includes(p.section.toLowerCase()),
      can_delete: false,
    }
  })
  return acc
}

const VIEWER_ACCESS = () => {
  const acc = {}
  ALL_PAGES.forEach(p => { acc[p.key] = { can_view:true, can_create:false, can_edit:false, can_delete:false } })
  return acc
}

const NO_ACCESS = () => {
  const acc = {}
  ALL_PAGES.forEach(p => { acc[p.key] = { can_view:false, can_create:false, can_edit:false, can_delete:false } })
  return acc
}

export default function Admin({ cu, showAlert, pages, setPages }) {
  const [tab, setTab]         = useState('users')
  const [users, setUsers]     = useState([])
  const [roles, setRoles]     = useState([])
  const [newUser, setNewUser] = useState({ username:'', password:'', role_id:'', full_name:'' })
  const [editUser, setEditUser] = useState(null)
  const [accessUser, setAccessUser] = useState(null)
  const [access, setAccess]   = useState({})
  const [saving, setSaving]   = useState(false)

  useEffect(() => {
    api('GET','/admin/users').then(d=>d?.rows&&setUsers(d.rows))
    api('GET','/admin/roles').then(d=>d?.rows&&setRoles(d.rows))
  }, [])

  async function createUser() {
    if (!newUser.username || !newUser.password) return showAlert('Username and password required','e')
    const d = await api('POST','/admin/users',newUser)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('User created','s')
    setNewUser({ username:'', password:'', role_id:'', full_name:'' })
    api('GET','/admin/users').then(d=>d?.rows&&setUsers(d.rows))
  }

  async function toggle(id) {
    await api('POST',`/admin/users/${id}/toggle`)
    api('GET','/admin/users').then(d=>d?.rows&&setUsers(d.rows))
  }

  async function changePwd(user_id, pwd) {
    if (!pwd) return showAlert('Enter new password','e')
    const d = await api('POST',`/admin/users/${user_id}/password`,{ password:pwd })
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Password changed','s')
  }

  async function saveUserEdit() {
    if (!editUser) return
    const d = await api('PUT',`/admin/users/${editUser.user_id}`,{ full_name:editUser.full_name, role_id:editUser.role_id })
    if (d?.error) return showAlert(d.error,'e')
    showAlert('User updated','s')
    setEditUser(null)
    api('GET','/admin/users').then(d=>d?.rows&&setUsers(d.rows))
  }

  async function openAccess(user) {
    const d = await api('GET',`/admin/users/${user.user_id}/access`)
    const acc = {}
    ALL_PAGES.forEach(p => { acc[p.key] = { can_view:false, can_create:false, can_edit:false, can_delete:false } })
    if (d?.rows) {
      d.rows.forEach(r => { if (acc[r.page_key]) acc[r.page_key] = { can_view:r.can_view, can_create:r.can_create, can_edit:r.can_edit, can_delete:r.can_delete } })
    }
    setAccess(acc)
    setAccessUser(user)
  }

  function applyPreset(preset) {
    if (preset==='full')     setAccess(FULL_ACCESS())
    if (preset==='operator') setAccess(OPERATOR_ACCESS())
    if (preset==='viewer')   setAccess(VIEWER_ACCESS())
    if (preset==='none')     setAccess(NO_ACCESS())
  }

  function togglePerm(pageKey, permKey) {
    setAccess(prev => ({
      ...prev,
      [pageKey]: { ...prev[pageKey], [permKey]: !prev[pageKey]?.[permKey] }
    }))
  }

  function toggleSection(section, on) {
    const updated = { ...access }
    ALL_PAGES.filter(p=>p.section===section).forEach(p => {
      updated[p.key] = { can_view:on, can_create:on, can_edit:on, can_delete:on }
    })
    setAccess(updated)
  }

  function togglePageAll(pageKey, on) {
    setAccess(prev => ({
      ...prev,
      [pageKey]: { can_view:on, can_create:on, can_edit:on, can_delete:on }
    }))
  }

  async function saveAccess() {
    setSaving(true)
    const rows = Object.entries(access).map(([page_key, perms]) => ({ page_key, ...perms }))
    const d = await api('POST',`/admin/users/${accessUser.user_id}/access`,{ access: rows })
    setSaving(false)
    if (d?.error) return showAlert(d.error,'e')
    showAlert('Access saved','s')
    setAccessUser(null)
  }

  return (
    <div>
      <div className="pghd">
        <div>
          <div className="pgtitle">Admin</div>
          <div className="pgsub">Users · Roles · Permissions</div>
        </div>
      </div>

      <Tabs items={[['users','Users'],['roles','Roles']]} active={tab} onChange={setTab}/>

      {tab==='users' && (
        <>
          {/* Create user */}
          <div className="card" style={{marginBottom:12}}>
            <div className="card-hd"><div className="card-title">Create New User</div></div>
            <div className="card-body">
              <div className="form-grid fg4">
                <Fw label="Username" req><input value={newUser.username} onChange={e=>setNewUser(u=>({...u,username:e.target.value}))}/></Fw>
                <Fw label="Full Name"><input value={newUser.full_name} onChange={e=>setNewUser(u=>({...u,full_name:e.target.value}))}/></Fw>
                <Fw label="Password" req><input type="password" value={newUser.password} onChange={e=>setNewUser(u=>({...u,password:e.target.value}))}/></Fw>
                <Fw label="Role">
                  <select value={newUser.role_id} onChange={e=>setNewUser(u=>({...u,role_id:e.target.value}))}>
                    <option value="">-- Select Role --</option>
                    {roles.map(r=><option key={r.role_id} value={r.role_id}>{r.role_name}</option>)}
                  </select>
                </Fw>
              </div>
              <button className="btn btnp" onClick={createUser}>Create User</button>
            </div>
          </div>

          {/* Users list */}
          <div className="card">
            <div className="card-hd"><div className="card-title">Users</div><div style={{fontSize:11,color:'var(--txt2)'}}>{users.length} users</div></div>
            <div className="card-body table-wrap">
              <table>
                <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th>Last Login</th><th></th></tr></thead>
                <tbody>
                  {users.length ? users.map((r,i)=>(
                    <tr key={i}>
                      <td style={{fontFamily:'var(--mono)',fontWeight:700}}>{r.username}</td>
                      <td>{r.full_name||'---'}</td>
                      <td><span className="pill pb">{r.role_name||'---'}</span></td>
                      <td><StatusPill s={r.is_active?'Active':'Inactive'}/></td>
                      <td style={{fontSize:10,color:'var(--txt3)'}}>{r.last_login?.slice(0,16)||'Never'}</td>
                      <td style={{display:'flex',gap:4,flexWrap:'wrap'}}>
                        {cu?.user_id!==r.user_id && (
                          <button className="btn btn-sm btng" onClick={()=>toggle(r.user_id)}>{r.is_active?'Disable':'Enable'}</button>
                        )}
                        <button className="btn btn-sm" style={{background:'rgba(79,142,247,.12)',color:'var(--blue)',border:'1px solid rgba(79,142,247,.3)'}} onClick={()=>openAccess(r)}>Access</button>
                        <button className="btn btn-sm btng" onClick={()=>setEditUser({...r,_pwd:''})}>Edit</button>
                      </td>
                    </tr>
                  )) : <EmptyRow cols={6}/>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab==='roles' && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Roles</div></div>
          <div className="card-body table-wrap">
            <table>
              <thead><tr><th>Role Name</th><th>Description</th><th>Users</th></tr></thead>
              <tbody>
                {roles.length ? roles.map((r,i)=>(
                  <tr key={i}>
                    <td style={{fontWeight:600}}>{r.role_name}</td>
                    <td style={{color:'var(--txt2)',fontSize:12}}>{r.description||'---'}</td>
                    <td style={{fontFamily:'var(--mono)'}}>{r.user_count||0}</td>
                  </tr>
                )) : <EmptyRow cols={3}/>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit user modal */}
      {editUser && (
        <EditModal title="Edit User" onClose={()=>setEditUser(null)}>
          <div className="form-grid fg2">
            <Fw label="Full Name"><input value={editUser.full_name||''} onChange={e=>setEditUser(u=>({...u,full_name:e.target.value}))}/></Fw>
            <Fw label="Role">
              <select value={editUser.role_id||''} onChange={e=>setEditUser(u=>({...u,role_id:e.target.value}))}>
                <option value="">-- No Role --</option>
                {roles.map(r=><option key={r.role_id} value={r.role_id}>{r.role_name}</option>)}
              </select>
            </Fw>
            <Fw label="New Password (leave blank to keep)"><input type="password" value={editUser._pwd||''} onChange={e=>setEditUser(u=>({...u,_pwd:e.target.value}))}/></Fw>
          </div>
          <div style={{display:'flex',gap:8,marginTop:12}}>
            <button className="btn btnp" onClick={saveUserEdit}>Save</button>
            {editUser._pwd && <button className="btn btng" onClick={()=>changePwd(editUser.user_id,editUser._pwd)}>Change Password</button>}
            <button className="btn btng" onClick={()=>setEditUser(null)}>Cancel</button>
          </div>
        </EditModal>
      )}

      {/* Access modal */}
      {accessUser && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.7)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000}}
          onClick={e=>e.target===e.currentTarget&&setAccessUser(null)}>
          <div style={{background:'var(--surf)',border:'1px solid var(--brd)',borderRadius:14,padding:'24px',width:'95%',maxWidth:900,maxHeight:'90vh',overflowY:'auto'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
              <div>
                <div style={{fontWeight:700,fontSize:15}}>Page Access — {accessUser.username}</div>
                <div style={{fontSize:11,color:'var(--txt3)',marginTop:2}}>Configure which pages and actions this user can access</div>
              </div>
              <button onClick={()=>setAccessUser(null)} style={{background:'none',border:'none',color:'var(--txt3)',fontSize:20,cursor:'pointer'}}>✕</button>
            </div>

            {/* Presets */}
            <div style={{display:'flex',gap:6,marginBottom:16,flexWrap:'wrap'}}>
              <span style={{fontSize:11,color:'var(--txt3)',alignSelf:'center'}}>Presets:</span>
              {[['full','Full Access'],['operator','Operator'],['viewer','View Only'],['none','No Access']].map(([k,l])=>(
                <button key={k} className="btn btn-sm btng" onClick={()=>applyPreset(k)}>{l}</button>
              ))}
            </div>

            {/* Section-wise permissions */}
            {SECTIONS.map(section => (
              <div key={section} style={{marginBottom:16}}>
                <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:6}}>
                  <span style={{fontSize:11,fontWeight:700,color:'var(--txt2)',textTransform:'uppercase',letterSpacing:.8}}>{section}</span>
                  <button className="btn btn-sm" style={{padding:'2px 7px',fontSize:10,background:'rgba(52,211,153,.1)',color:'var(--green2)',border:'1px solid rgba(52,211,153,.25)'}} onClick={()=>toggleSection(section,true)}>All On</button>
                  <button className="btn btn-sm" style={{padding:'2px 7px',fontSize:10,background:'rgba(248,113,113,.1)',color:'var(--red2)',border:'1px solid rgba(248,113,113,.25)'}} onClick={()=>toggleSection(section,false)}>All Off</button>
                </div>
                {ALL_PAGES.filter(p=>p.section===section).map(page => (
                  <div key={page.key} style={{display:'flex',alignItems:'center',gap:8,padding:'5px 8px',borderRadius:6,background:'rgba(255,255,255,.02)',marginBottom:3}}>
                    <span style={{flex:1,fontSize:12}}>{page.label}</span>
                    {PERM_KEYS.map(pk=>{
                      const on = access[page.key]?.[pk]
                      return (
                        <button key={pk}
                          className="btn btn-sm"
                          style={{
                            padding:'3px 10px',fontSize:10,
                            background: on ? 'rgba(79,142,247,.15)' : 'rgba(255,255,255,.04)',
                            color: on ? 'var(--blue)' : 'var(--txt3)',
                            border: on ? '1px solid rgba(79,142,247,.35)' : '1px solid var(--brd)',
                          }}
                          onClick={()=>togglePerm(page.key,pk)}
                        >
                          {PERM_LABELS[pk]}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            ))}

            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:16,borderTop:'1px solid var(--brd)',paddingTop:16}}>
              <button className="btn btng" onClick={()=>setAccessUser(null)}>Cancel</button>
              <button className="btn btnp" onClick={saveAccess} disabled={saving}>{saving?'Saving...':'Save Access'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
