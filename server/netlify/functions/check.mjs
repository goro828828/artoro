// マイ美術館に作品を追加するときに、AIで不適切な画像かを確かめる（画像は保存しない）
import { json, CORS, owns, moderateBuf, apiKey } from '../lib/pass-lib.mjs';
const MAX = 900 * 1024;
const handler = async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: true, service: 'artoro-check', ai: !!apiKey() });
  if (!(await owns(req.headers.get('x-artoro-pid'), req.headers.get('x-artoro-sec')))) return json({ error: 'forbidden' }, 403);
  const type = req.headers.get('content-type') || ''; if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'bad type' }, 415);
  const buf = await req.arrayBuffer(); if (!buf.byteLength || buf.byteLength > MAX) return json({ error: 'too large' }, 413);
  const v = await moderateBuf(buf, type).catch(() => null);
  if (!v) return json({ ok: true, unchecked: true });   // AIにつながらなかったときは追加はできる（ガチャに出すときにもう一度確かめる）
  return json({ ok: v.ok, reason: v.reason || '', skipped: !!v.skipped });
};
export default async req => { try { return await handler(req); } catch (e) { return json({ error: 'server', detail: String(e && e.message || e).slice(0, 300) }, 500); } };
export const config = { path: '/api/check' };
