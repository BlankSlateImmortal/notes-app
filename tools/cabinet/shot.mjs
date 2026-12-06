// A screenshot of the app in headless Chromium, for looking at a screen while building it.
//   node tools/cabinet/shot.mjs <hash> <out.png> [seed.js] [WxH]
// seed.js (optional) is a module body run in the page before the screenshot; it can `await import('/js/store.js')` to make notes.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [hash = '', out = 'shot.png', seedFile, size = '1440x900'] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const file = resolve(ROOT, `.${decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html')}`);
  let b; try { b = await readFile(file); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(b);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const proc = spawn('chromium', ['--headless=new', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shot-'))}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok) => { let b = ''; proc.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/[^\s]+/); if (m) ok(m[0]); }); });
const page = (await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let n = 0; const pend = new Map(); const errs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result ?? m); pend.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { const i = ++n; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 600 });
await send('Page.navigate', { url: BASE }); await wait(1500);
if (seedFile) {
  const code = await readFile(seedFile, 'utf8');
  const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${code} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) console.log('seed error', r.exceptionDetails.exception?.description);
}
await send('Runtime.evaluate', { expression: `location.hash = ${JSON.stringify(hash)}`, returnByValue: true });
await send('Page.reload'); await wait(2500);
const shot = await send('Page.captureScreenshot', { format: 'png' });
await writeFile(out, Buffer.from(shot.data, 'base64'));
console.log('saved', out, errs.length ? `ERRORS: ${errs.slice(0, 3).join(' | ')}` : 'no page errors');
proc.kill(); server.close();
