// ARTORO 実機すれ違い用の共通処理
import { getStore } from '@netlify/blobs';
import { webcrypto as crypto } from 'node:crypto';
export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', 'access-control-allow-headers': 'content-type,x-artoro-sec' };
export const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const store = name => getStore({ name, consistency: 'strong' });
export const okId = s => typeof s === 'string' && /^[a-z0-9]{12,40}$/i.test(s);
async function sha(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
// 端末ごとの合言葉：最初に来た合言葉を覚えて、ほかの人が同じIDで書きかえられないようにする
export async function owns(pid, sec){
  if (!okId(pid) || typeof sec !== 'string' || sec.length < 16 || sec.length > 80) return false;
  const st = store('owners'), h = await sha(sec), cur = await st.get(pid);
  if (!cur){ await st.set(pid, h); return true; }
  return cur === h;
}
