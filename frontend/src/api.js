import { API_BASE } from './constants.js'
export async function api(method, path, body=null, ms=60000) {
  const ctrl = new AbortController()
  const tid = setTimeout(()=>ctrl.abort(), ms)
  try {
    const opts = { method, signal:ctrl.signal, headers:{'Content-Type':'application/json'} }
    const stored = localStorage.getItem('erp_user')
    if (stored) { try { opts.headers['X-User-Id'] = JSON.parse(stored).user_id } catch{} }
    if (body) opts.body = JSON.stringify(body)
    const res = await fetch(API_BASE+path, opts)
    clearTimeout(tid)
    if (!res.ok) { const e = await res.json().catch(()=>({error:res.statusText})); return {error:e.error||res.statusText} }
    return res.json()
  } catch(e) { clearTimeout(tid); return {error: e.name==='AbortError'?'Request timed out':e.message} }
}
export async function checkHealth() {
  try { const r = await fetch(API_BASE+'/health',{signal:AbortSignal.timeout(3000)}); return r.ok } catch { return false }
}
