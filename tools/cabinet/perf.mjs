// Frame-timing check for the space home's animations (plans 7.2, 8.7), desktop and a 4x-slowed CPU (a stand-in for a phone).
// Same server/CDP setup as test.mjs. Needs chromium on PATH; Node 22+ (global WebSocket, fetch).
//   node tools/cabinet/test.mjs            run everything
//   node tools/cabinet/test.mjs keyboard   only scenarios whose name contains "keyboard"
// Serves the repo from a temp port, drives a real headless Chromium over CDP, and prints PASS/FAIL per check. Exit code 1 on any failure.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.webm': 'video/webm', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// ---- static server ----
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = resolve(ROOT, `.${path === '/' ? '/index.html' : path}`);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { const b = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(b); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---- chromium over CDP ----
const dir = mkdtempSync(join(tmpdir(), 'cabtest-'));
const proc = spawn('chromium', ['--headless=new', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((resolveUrl, reject) => {
  let buf = '';
  proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) resolveUrl(m[0]); });
  setTimeout(() => reject(new Error('chromium did not start')), 15000);
});
const port = new URL(wsUrl).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let nextId = 0; const pending = new Map(); let errors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++nextId; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function open(url, { width = 1280, height = 900, reducedMotion = false } = {}) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] });
  await send('Page.navigate', { url });
  await wait(1200);
}
// A clean browser state: no IndexedDB, no session or local storage, then load `hash` from scratch.
async function fresh(hash = '', opts = {}) {
  await open(BASE, opts);
  await evalJs(`(async()=>{ sessionStorage.clear(); localStorage.clear(); for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name); })()`);
  errors = [];
  await open(`${BASE}${hash}`, opts);
  await waitFor(`!!document.querySelector('.sp, .la, .d-drawer, [data-theme]')`, 8000);
}
async function waitFor(expr, ms = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await evalJs(expr).catch(() => false)) return true; await wait(100); }
  return false;
}
const settle = () => waitFor(`!!document.querySelector('.sp') && document.querySelector('.sp').__sp && !document.querySelector('.sp').__sp.intro`, 9000);
const arrived = () => waitFor(`!!document.querySelector('.la') && !document.querySelector('.la').__la.state.busy`, 9000);

// Sample frame intervals with rAF while `action` runs for `ms`, in the page.
async function frames(action, ms) {
  return evalJs(`(async()=>{ const d=[], L=[]; const t0=performance.now(); let last=t0, on=true; const tick=(t)=>{ d.push(t-last); if(t-last>34) L.push({at:Math.round(last-t0), dt:Math.round(t-last)}); last=t; if(on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    ${action}; await new Promise(r=>setTimeout(r, ${ms})); on=false; d.sort((a,b)=>a-b);
    const p=(q)=>d[Math.min(d.length-1, Math.floor(q*d.length))]; return { n:d.length, p50:+p(.5).toFixed(1), p95:+p(.95).toFixed(1), max:+d[d.length-1].toFixed(1), over20:d.filter(x=>x>20).length, over34:d.filter(x=>x>34).length, long:L.map(x=>x.at+'ms:'+x.dt).join(' ') }; })()`);
}
const out = [];
for (const [label, rate, w, h] of [['desktop', 1, 1280, 900], ['phone (4x slower CPU)', 4, 390, 844]]) {
  await fresh('', { width: w, height: h });
  await settle();
  await wait(Number(process.env.IDLE || 0));
  if (process.env.PRELOAD) { await evalJs(`Promise.all(["400 21px 'Pixelify Sans'","700 18px 'Silkscreen'","500 21px 'Barlow'","700 22px 'Barlow Condensed'","400 19px 'IBM Plex Mono'","700 16px 'Space Mono'","800 22px 'Inter Tight'","500 19px 'Geist'","700 18px 'Geist'"].map(f=>document.fonts.load(f))).then(()=>1)`); await wait(1500); }
  await send('Emulation.setCPUThrottlingRate', { rate });
  await wait(300);
  const la = `document.querySelector('.la').__la`;
  const r = {};
  r.hubIdle = await frames('0', 1500);
  r.flyIn = await frames(`document.querySelector('[data-act=fly]').click()`, 4200);
  await arrived();
  r.sweep = await frames(`(async()=>{ for (let k=0;k<3;k++) for (let i=0;i<4;i++){ ${la}.hover(i); await new Promise(r=>setTimeout(r,90)); } ${la}.hover(null); })()`, 1400);
  const yt = await evalJs(`[...document.querySelectorAll('.la-fold')].findIndex(b=>/youtube/i.test(b.getAttribute('aria-label')))`);
  r.pull = await frames(`${la}.pull(${yt})`, 900);
  r.putBack = await frames(`${la}.putBack()`, 900);
  await evalJs(`${la}.pull(${yt})`); await wait(800);
  r.openRoom = await frames(`${la}.open()`, 5600);
  r.wayBack = await frames(`location.hash='#/'`, 4200);
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  out.push([label, r]);
}
for (const [label, r] of out) { console.log(`\n# ${label}`); for (const [k, v] of Object.entries(r)) console.log(k.padEnd(8), JSON.stringify(v)); }
ws.close(); proc.kill(); server.close();
try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
