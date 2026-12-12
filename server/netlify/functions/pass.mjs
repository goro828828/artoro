// 近くにいる人どうしで、美術館の情報を交換する
// 位置は「約280m四方のマス目の番号」と「約20m単位に丸めた場所」だけを受け取り、10分たったら使わない（細かい座標は受け取らない）
// すれ違うのは、おたがいの場所が270m以内のとき
import { json, CORS, store, owns, okId } from '../lib/pass-lib.mjs';
const TTL = 10 * 60e3, RANGE = 270;
const rough = p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(+v)) && Math.abs(+p[0]) <= 90 && Math.abs(+p[1]) <= 180 ? p.map(v => Math.round(+v / 0.0002) * 0.0002) : null;
function dist(a, b){ const R = 6371000, r = x => x * Math.PI / 180, dla = r(b[0] - a[0]), dlo = r(b[1] - a[1]);
  const h = Math.sin(dla / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dlo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
function cleanUser(u, pid){
  if (!u || typeof u !== 'object' || !Array.isArray(u.works) || !u.works.length) return null;
  const works = u.works.slice(0, 12).map(w => ({
    id: str(w.id, 40), title: str(w.title, 40), desc: str(w.desc, 200),
    tags: Array.isArray(w.tags) ? w.tags.slice(0, 6).map(t => str(t, 20)).filter(Boolean) : [],
    aspect: Array.isArray(w.aspect) && w.aspect.length === 2 ? w.aspect.map(n => Math.max(1, Math.min(5000, Math.round(+n) || 1))) : [4, 5],
    k: str(w.k, 90),
  })).filter(w => w.k.startsWith(pid + '/'));
  if (!works.length) return null;
  const link = str(u.link, 200);
  return { pid, name: str(u.name, 24) || '名前なし', bio: str(u.bio, 150), link: /^https?:\/\/[^\s<>"']+$/i.test(link) ? link : '', handle: str(u.handle, 24).replace(/[^A-Za-z0-9._]/g, '') || 'artoro_user', avatarSeed: Math.round(+u.avatarSeed) || 0, av: /^[a-z0-9]{12,40}\/av[A-Za-z0-9]{1,30}$/.test(u.av || '') && u.av.startsWith(pid + '/') ? u.av : null, works };
}
const handler = async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: true, service: 'artoro-pass', v: 7, range: RANGE });
  let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const pid = b.pid, m = /^(-?\d{1,7})_(-?\d{1,7})$/.exec(String(b.cell || ''));
  if (!okId(pid) || !m) return json({ error: 'bad request' }, 400);
  if (!(await owns(pid, b.sec))) return json({ error: 'forbidden' }, 403);
  const cx = +m[1], cy = +m[2], cell = `${cx}_${cy}`, now = Date.now(), st = store('presence'), pos = rough(b.pos);
  const prev = await st.get(`dev/${pid}`);
  if (prev && prev !== cell) await st.delete(`${prev}/${pid}`);
  await st.setJSON(`${cell}/${pid}`, { at: now, pos, user: cleanUser(b.user, pid) });
  await st.set(`dev/${pid}`, cell);
  const near = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
    const { blobs } = await st.list({ prefix: `${cx + dx}_${cy + dy}/` });
    for (const { key } of blobs){
      if (key.endsWith('/' + pid)) continue;
      const v = await st.get(key, { type: 'json' });
      if (!v || now - v.at > TTL){ await st.delete(key); continue; }
      if (pos && v.pos && dist(pos, v.pos) > RANGE) continue;   // 270mより遠い人とはすれ違わない
      if (v.user) near.push(v.user);
    }
  }
  return json({ now, near });
};
export default async req => { try { return await handler(req); } catch (e) { return json({ error: 'server', detail: String(e && e.message || e).slice(0, 300) }, 500); } };
export const config = { path: '/api/pass' };
