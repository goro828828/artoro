// ほかのユーザーの作品をガチャに出す
// GET：ガチャに出てもいい人を最大8人ランダムに返す
// POST：join（自分の作品をガチャに出す）／leave（出すのをやめる）／report（通報。3人から通報されたらガチャに出さない）
import { json, CORS, store, owns, okId, cleanUser, moderateBuf, apiKey } from '../lib/pass-lib.mjs';
const HIDE_AT = 3, REASONS = ['inappropriate', 'copyright', 'spam', 'other'];
async function moderate(k){
  const r = await store('works').getWithMetadata(k, { type: 'arrayBuffer' }); if (!r) return { ok: false, reason: '画像がありません', keep: false };
  return moderateBuf(r.data, r.metadata?.type);
}
async function checked(pool, k){
  const c = await pool.get(`chk/${k}`, { type: 'json' }); if (c) return c;
  const v = await moderate(k).catch(() => null); if (v?.keep) await pool.setJSON(`chk/${k}`, { ok: v.ok, reason: v.reason, at: Date.now() });
  return v;
}
const handler = async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const pool = store('gacha');
  if (req.method === 'GET'){
    const { blobs } = await pool.list({ prefix: 'u/' }); const keys = blobs.map(b => b.key);
    for (let i = keys.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
    const users = [];
    for (const k of keys){ if (users.length >= 8) break; const v = await pool.get(k, { type: 'json' });
      if (!v || Date.now() - (v.at || 0) > 7 * 864e5){ await pool.delete(k); continue; }   // 7日以上アプリを開いていない人は外す（開いている人は1日1回送りなおす）
      if (v.works?.length) users.push(v); }
    return json({ users, total: keys.length });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const pid = b.pid; if (!okId(pid)) return json({ error: 'bad request' }, 400);
  if (!(await owns(pid, b.sec))) return json({ error: 'forbidden' }, 403);
  if (b.action === 'leave'){ await pool.delete(`u/${pid}`); return json({ ok: true }); }
  if (b.action === 'join'){
    if (await pool.get(`hide/${pid}`)) return json({ ok: false, hidden: true });
    const u = cleanUser(b.user, pid); if (!u) { await pool.delete(`u/${pid}`); return json({ ok: false }); }
    const res = await Promise.all(u.works.map(w => checked(pool, w.k))), ng = [];
    u.works = u.works.filter((w, i) => { const v = res[i]; if (v && !v.ok) ng.push({ id: w.id, title: w.title, reason: v.reason }); return v?.ok; });
    if (u.av){ const v = await checked(pool, u.av); if (!v?.ok) u.av = null; }
    if (!u.works.length){ await pool.delete(`u/${pid}`); return json({ ok: false, ng, checked: !!apiKey() }); }
    await pool.setJSON(`u/${pid}`, { ...u, at: Date.now() }); return json({ ok: true, n: u.works.length, ng, checked: !!apiKey() });
  }
  if (b.action === 'report'){
    const target = b.target; if (!okId(target) || target === pid) return json({ error: 'bad target' }, 400);
    const reason = REASONS.includes(b.reason) ? b.reason : 'other', wid = typeof b.wid === 'string' ? b.wid.slice(0, 40) : '';
    const reps = store('reports'); await reps.setJSON(`${target}/${pid}`, { reason, wid, at: Date.now() });
    const { blobs } = await reps.list({ prefix: `${target}/` });
    if (blobs.length >= HIDE_AT){ await pool.set(`hide/${target}`, String(Date.now())); await pool.delete(`u/${target}`); }
    return json({ ok: true });
  }
  return json({ error: 'bad action' }, 400);
};
export default async req => { try { return await handler(req); } catch (e) { return json({ error: 'server', detail: String(e && e.message || e).slice(0, 300) }, 500); } };
export const config = { path: '/api/gacha' };
