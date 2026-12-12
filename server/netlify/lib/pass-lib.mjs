// ARTORO 実機すれ違い用の共通処理
import { getStore } from '@netlify/blobs';
import { webcrypto as crypto } from 'node:crypto';
export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', 'access-control-allow-headers': 'content-type,x-artoro-sec,x-artoro-pid' };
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

// 端末から届いたユーザー情報を、決まった形・長さにそろえる（作品はその人が預けた画像だけ）
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
export function cleanUser(u, pid){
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

// AIで不適切な画像かを確かめる（Netlifyの環境変数 ANTHROPIC_API_KEY があるときだけ。結果は画像ごとに覚えておく）
const MODEL = 'claude-haiku-5-5';
const PROMPT = `あなたは、全年齢向けのイラスト・アート共有アプリの画像チェック係です。この画像を、知らない人のガチャに出してよいか判定してください。
出してはいけないもの：露骨な性的表現・性器や乳首の露出、未成年を性的に描いたもの、グロテスクな流血・残酷な表現、差別やヘイトの表現、違法行為の助長、実在の人の写真や個人情報（住所・電話番号・身分証など）、作品ではない広告やスパム。
芸術的なヌードでも露出があるものは出さないでください。普通のイラスト・絵画・写真作品・キャラクター・軽い戦闘描写は出して大丈夫です。
JSONだけで答えてください：{"ok": true または false, "reason": "出せない理由（日本語で短く。okならから文字）"}`;
export const apiKey = () => (globalThis.Netlify?.env?.get?.('ANTHROPIC_API_KEY')) || process.env.ANTHROPIC_API_KEY || '';
export async function moderateBuf(buf, type){
  const key = apiKey(); if (!key) return { ok: true, skipped: true };
  const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, thinking: { type: 'disabled' }, messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: /^image\/(jpeg|png|webp)$/.test(type || '') ? type : 'image/jpeg', data: Buffer.from(buf).toString('base64') } },
      { type: 'text', text: PROMPT } ] }] }) });
  if (!res.ok) return null;   // うまく確かめられなかったときは null（呼んだ側で決める）
  const j = await res.json(), t = (j.content || []).map(c => c.text || '').join(''), m = /\{[\s\S]*\}/.exec(t);
  try { const v = JSON.parse(m[0]); return { ok: v.ok === true, reason: String(v.reason || '').slice(0, 60), keep: true }; } catch { return null; }
}
