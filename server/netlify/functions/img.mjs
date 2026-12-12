// 美術館に飾った作品の画像を預かる（持ち主の端末だけが書きこめる）
import { json, CORS, store, owns } from '../lib/pass-lib.mjs';
const MAX = 900 * 1024;
const okKey = k => /^[a-z0-9]{12,40}\/[A-Za-z0-9_-]{1,40}$/.test(k || '');
const handler = async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const k = new URL(req.url).searchParams.get('k'); if (!okKey(k)) return json({ error: 'bad key' }, 400);
  const st = store('works');
  if (req.method === 'PUT'){
    if (!(await owns(k.split('/')[0], req.headers.get('x-artoro-sec')))) return json({ error: 'forbidden' }, 403);
    const type = req.headers.get('content-type') || '';
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'bad type' }, 415);
    const buf = await req.arrayBuffer(); if (!buf.byteLength || buf.byteLength > MAX) return json({ error: 'too large' }, 413);
    await st.set(k, buf, { metadata: { type } }); await store('gacha').delete(`chk/${k}`);   // 画像が変わったら、AIのチェックをやり直す
    return json({ ok: true });
  }
  const r = await st.getWithMetadata(k, { type: 'arrayBuffer' });
  if (!r) return new Response('not found', { status: 404, headers: CORS });
  return new Response(r.data, { headers: { ...CORS, 'content-type': r.metadata?.type || 'image/jpeg', 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noai, noimageai, noindex', 'x-artoro-v': '2' } });
};
export default async req => { try { return await handler(req); } catch (e) { return json({ error: 'server', detail: String(e && e.message || e).slice(0, 300) }, 500); } };
export const config = { path: '/api/img' };
