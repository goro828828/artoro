// netlify-cli がこの環境のプロキシを通れないので、Netlify の API で直接デプロイする
// 使い方: NODE_USE_ENV_PROXY=1 node deploy.mjs <zip-it-and-ship-it のパス>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
const SITE = '784b284e-2175-4af0-857e-8587f11530e4', API = 'https://api.netlify.com/api/v1';
const zisi = await import(process.argv[2]);
const out = fs.mkdtempSync('/tmp/claude-0/zisi-');
const fns = await zisi.zipFunctions(['netlify/functions'], out, { basePath: process.cwd(), config: { '*': { nodeBundler: 'esbuild' } }, manifest: path.join(out, 'manifest.json') });
const H = { Authorization: 'Bearer proxy-replaces', 'content-type': 'application/json' };
const sha = (b, a) => crypto.createHash(a).update(b).digest('hex');
const files = {}, fileBufs = {};
for (const f of fs.readdirSync('public')){ const b = fs.readFileSync('public/' + f); files['/' + f] = sha(b, 'sha1'); fileBufs[files['/' + f]] = ['/' + f, b]; }
const functions = {}, fnBufs = {}, functions_config = {};
for (const fn of fns){ const b = fs.readFileSync(fn.path); const h = sha(b, 'sha256'); functions[fn.name] = h; fnBufs[h] = [fn.name, b, fn.runtimeVersion ?? fn.runtime, fn.invocationMode];
  functions_config[fn.name] = { routes: fn.routes, build_data: fn.buildData, generator: fn.generator, display_name: fn.displayName };
  console.log('fn', fn.name, fn.runtimeVersion ?? fn.runtime, fn.invocationMode, JSON.stringify(fn.buildData), JSON.stringify(fn.routes)); }
let r = await fetch(`${API}/sites/${SITE}/deploys`, { method: 'POST', headers: H, body: JSON.stringify({ files, functions, functions_config, title: 'artoro pass server' }) });
let d = await r.json(); if (!r.ok) throw new Error(JSON.stringify(d));
console.log('deploy', d.id, 'required', d.required?.length, 'fns', d.required_functions?.length);
for (const h of d.required || []){ const [p, b] = fileBufs[h]; const x = await fetch(`${API}/deploys/${d.id}/files${encodeURI(p)}`, { method: 'PUT', headers: { ...H, 'content-type': 'application/octet-stream' }, body: b }); console.log('file', p, x.status); }
for (const h of d.required_functions || []){ const [n, b, rt, im] = fnBufs[h]; const x = await fetch(`${API}/deploys/${d.id}/functions/${n}?runtime=${rt}${im ? '&invocation_mode=' + im : ''}`, { method: 'PUT', headers: { ...H, 'content-type': 'application/octet-stream' }, body: b }); console.log('fn up', n, x.status); }
for (let i = 0; i < 40; i++){ d = await (await fetch(`${API}/deploys/${d.id}`, { headers: H })).json(); if (['ready', 'error'].includes(d.state)) break; await new Promise(s => setTimeout(s, 3000)); }
console.log('state', d.state, d.ssl_url || d.deploy_ssl_url, d.error_message || '');
