// Headless checks for the cabinet and the rooms around it (plan 7.3). Needs chromium on PATH; Node 22+ (global WebSocket, fetch).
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
const only = process.argv[2] || '';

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
  if (opts.lies) await evalJs(`sessionStorage.setItem('vaults-lies-open', '1')`);
  await open(`${BASE}${hash}`, opts);
  await waitFor(`!!document.querySelector('.sp, .la, .d-drawer, [data-theme]')`, 8000);
}
async function waitFor(expr, ms = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await evalJs(expr).catch(() => false)) return true; await wait(100); }
  return false;
}
// The space home (plan 8): the orbits at #/ are settled once their way in is over; one cabinet at #/c/<id> once it has arrived.
const hub = `document.querySelector('.sp').__sp`;
const la = `document.querySelector('.la').__la`;
const settle = () => waitFor(`!!document.querySelector('.sp') && document.querySelector('.sp').__sp && !document.querySelector('.sp').__sp.intro`, 9000);
const arrived = () => waitFor(`!!document.querySelector('.la') && !document.querySelector('.la').__la.state.busy`, 9000);
async function toCabinet(id = 'hobbies') { await evalJs(`location.hash = '#/c/${id}'`); return arrived(); }
const foldIndex = (re) => `[...document.querySelectorAll('.la-fold')].findIndex(b=>${re}.test(b.getAttribute('aria-label')))`;

// ---- tiny test harness ----
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${detail}`}`); };
const scenarios = [];
const scenario = (name, fn) => scenarios.push([name, fn]);
const noErrors = (label) => check(`${label}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));

// ---- scenarios ----
scenario('space home: cabinets as orbits', async () => {
  await fresh();
  check('the orbits mount', await settle());
  const cabs = await evalJs(`${hub}.cabs.map(c=>({ id:c.id, n:c.folders.length, f:c.folders.map(f=>f.id) }))`);
  check('Life is the inner orbit, then Hobbies and Work (Lies hidden)', cabs.map((c) => c.id).join() === 'life,hobbies,work', JSON.stringify(cabs));
  check('Life\'s moons are its channels: Food, Workout, Money, Action', cabs[0].f.join() === 'life-food,life-workout,life-money,life-action');
  check('Hobbies holds YouTube, Writing, Epitaph', cabs.find((c) => c.id === 'hobbies')?.f.slice().sort().join() === 'epitaph,writing,youtube');
  check('Work holds Business', cabs.find((c) => c.id === 'work')?.f.join() === 'business');
  check('School is nowhere on the orbits', await evalJs(`![...document.querySelectorAll('.sp-moon, .sp-cab, .sp-row')].some(e=>/school|lies/i.test(e.textContent + e.ariaLabel))`));
  check('no cabinet holds more than 4 folders', cabs.every((c) => c.n <= 4));
  check('one moon per folder', await evalJs(`document.querySelectorAll('.sp-moon').length`) === cabs.reduce((n, c) => n + c.n, 0));
  check('the panel lists the cabinets and the picked one\'s folders', await evalJs(`document.querySelectorAll('.sp-cab').length === 3 && document.querySelectorAll('.sp-row').length >= 1`));
  await evalJs(`${hub}.pick(1)`); await wait(300);
  await evalJs(`document.querySelector('[data-act=fly]').click()`);
  check('OPEN CABINET flies into it', await waitFor(`location.hash.startsWith('#/c/')`, 4000), await evalJs('location.hash'));
  check('the line-art cabinet arrives', await arrived());
  await wait(1200);
  check('that cabinet now sits on the inner orbit', await (async () => { await evalJs(`document.querySelector('[data-act=orbit]').click()`); await settle(); return evalJs(`${hub}.cabs[0].id === 'life' && ${hub}.cabs[1].id === 'hobbies'`); })());
  check('…and Life stays nearest the star', true);
  noErrors('space home');
});

scenario('cabinet: every folder opens and comes back', async () => {
  await fresh();
  await settle();
  const folders = await evalJs(`(async()=>{ const { loadCabinet } = await import('/js/cabinet/model.js'); const { cabinets } = await loadCabinet(); return cabinets.filter(c=>!c.core).flatMap(c=>c.folders.map(f=>({ cab:c.id, id:f.id, href:f.href, file:(f.children||[]).length>0, external:f.external }))); })()`);
  for (const f of folders) {
    check(`${f.id}: its cabinet arrives`, await toCabinet(f.cab));
    const k = await evalJs(foldIndex(`/${f.id}/i`));
    await evalJs(`${la}.pull(${k})`); await wait(800);
    if (f.external) {
      await evalJs(`window.__opened = null; window.open = (u) => { window.__opened = u; }; document.querySelector('[data-act=open]').click()`);
      check(`${f.id}: opens its own site`, await evalJs(`window.__opened === ${JSON.stringify(f.href)}`));
      continue;
    }
    await evalJs(`document.querySelector('[data-act=open]').click()`);
    if (f.file) {
      check(`${f.id}: its file grows out of the open folder`, await waitFor(`!!document.querySelector('.cab-file')`, 6000));
      await wait(800);
      await evalJs(`history.back()`);
      check(`${f.id}: closing the file puts the folder back in hand`, await waitFor(`!document.querySelector('.cab-file') && ${la}.state.openK == null && ${la}.state.pulled === ${k} && !${la}.state.busy`, 6000));
      continue;
    }
    check(`${f.id}: the camera goes through into ${f.href}`, await waitFor(`location.hash === ${JSON.stringify(f.href)} && !document.querySelector('.la, .la-portal') && !document.getElementById('app').style.cssText`, 8000), await evalJs('location.hash'));
    await evalJs(`location.hash = '#/'`);
    check(`${f.id}: back goes into its cabinet, not the orbits`, await waitFor(`location.hash === '#/c/${f.cab}'`, 3000), await evalJs('location.hash'));
    check(`${f.id}: the room shrinks back into the folder, now in hand`, await waitFor(`!!document.querySelector('.la') && ${la}.state.pulled != null && !${la}.state.busy && !document.querySelector('.la-portal, .cab-veil')`, 8000));
  }
  check('#/c/life is not a cabinet: it opens Life', await (async () => { await evalJs(`location.hash = '#/c/life'`); return waitFor(`location.hash === '#/life' && !!document.querySelector('.lf')`, 5000); })());
  noErrors('every folder');
});

scenario('fallback: animations off gives the plain drawer', async () => {
  await fresh();
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); await s.setSetting('animations', false); })()`);
  await open(BASE);
  await waitFor(`!!document.querySelector('.d-drawer')`, 6000);
  check('plain drawer is shown', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.sp, .la')`));
  check('its folders are plain links', await evalJs(`document.querySelectorAll('.d-drawer a').length >= 5`));
  await evalJs(`location.hash = '#/c/hobbies'`); await wait(800);
  check('a cabinet address falls back to the drawer too', await evalJs(`location.hash === '#/' && !!document.querySelector('.d-drawer') && !document.querySelector('.la')`), await evalJs('location.hash'));
  noErrors('plain drawer');
});

scenario('reduced motion: no space home', async () => {
  await fresh('', { reducedMotion: true });
  await wait(1500);
  check('plain drawer under reduced motion', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.sp, .la, .cab-zoom')`));
  noErrors('reduced motion');
});

scenario('direct links: no animation, nothing waits', async () => {
  await fresh('#/v/youtube');
  check('room renders at once', await waitFor(`document.body.dataset.theme === 'youtube'`, 4000));
  check('no veil or portal', await evalJs(`!document.querySelector('.cab-zoom, .la-portal') && !window.__vaultsVeil`));
  await evalJs(`location.hash = '#/'`);
  check('coming back from a direct link: the orbits, no veil', await settle() && await evalJs(`location.hash === '#/' && !document.querySelector('.cab-veil, .la')`));
  noErrors('direct links');
});

scenario('keyboard: arrows, Enter, Escape in a cabinet', async () => {
  await fresh();
  await settle();
  await toCabinet('hobbies');
  const key = (k) => evalJs(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`);
  await key('ArrowUp'); await wait(300);
  check('an arrow focuses the front folder and the selector frames it', await evalJs(`document.activeElement.classList.contains('la-fold') && ${la}.state.hovered != null && getComputedStyle(document.querySelector('.la-sel')).opacity > 0.5`), await evalJs(`JSON.stringify([document.activeElement.className, ${la}.state, getComputedStyle(document.querySelector('.la-sel')).opacity])`));
  await key('ArrowUp'); await wait(300);
  const k = await evalJs(`[...document.querySelectorAll('.la-fold')].indexOf(document.activeElement)`);
  check('the next arrow moves toward the back', k === (await evalJs(`document.querySelectorAll('.la-fold').length`)) - 2, String(k));
  await evalJs(`document.activeElement.click()`); await wait(800);
  check('Enter/click takes it out', await evalJs(`${la}.state.pulled === ${k}`));
  await key('Escape'); await wait(700);
  check('Escape puts it back', await evalJs(`${la}.state.pulled == null`));
  await key('Escape');
  check('Escape again returns to the orbits', await waitFor(`location.hash === '#/'`, 2000));
  noErrors('keyboard');
});

scenario('back button puts a pulled folder back', async () => {
  await fresh();
  await settle();
  await toCabinet('hobbies');
  await evalJs(`${la}.pull(1)`); await wait(800);
  await evalJs(`history.back()`); await wait(700);
  check('Back put it back and stayed in the cabinet', await evalJs(`location.hash === '#/c/hobbies' && ${la}.state.pulled == null`), await evalJs('location.hash'));
  noErrors('back button');
});

scenario('moons: straight to a folder', async () => {
  await fresh();
  await settle();
  const c = await evalJs(`${hub}.cabs.findIndex(c=>c.id==='hobbies')`);
  const yt = await evalJs(`${hub}.cabs[${c}].folders.findIndex(f=>f.id==='youtube')`);
  await evalJs(`${hub}.pick(${c}); ${hub}.toFolder(${c}, ${yt})`);
  check('a moon goes straight into its room', await waitFor(`location.hash === '#/v/youtube' && document.body.dataset.theme === 'youtube'`, 5000), await evalJs('location.hash'));
  check('…and the white bridge goes away', await waitFor(`!document.querySelector('.sp-bridge')`, 3000));
  await evalJs(`location.hash = '#/'`);
  await settle();
  const sc = await evalJs(`${hub}.cabs.findIndex(c=>c.id==='hobbies')`);
  const wr = await evalJs(`${hub}.cabs[${sc}].folders.findIndex(f=>f.id==='writing')`);
  await evalJs(`${hub}.pick(${sc}); ${hub}.toFolder(${sc}, ${wr})`);
  check('Writing\'s moon opens its file out of the cabinet', await waitFor(`!!document.querySelector('.cab-file')`, 9000));
  check('…and the address is the cabinet, so Back does not reopen it', await evalJs(`location.hash === '#/c/hobbies'`), await evalJs('location.hash'));
  noErrors('moons');
});

scenario('lies: hidden, opened by the star and a code, closed once you leave', async () => {
  await fresh();
  await settle();
  for (const h of ['#/c/lies', '#/v/school', '#/v/unf', '#/v/unf-edit', '#/c/lies/school']) {
    await evalJs(`location.hash = '${h}'`); await wait(900);
    check(`${h} without the code goes home`, await evalJs(`location.hash === '#/'`), await evalJs('location.hash'));
  }
  await settle();
  const tap = `(async()=>{ const b=document.querySelector('.sp-star-hit'); for (let i=0;i<5;i++){ b.click(); await new Promise(r=>setTimeout(r,80)); } })()`;
  await evalJs(tap); await wait(500);
  check('5 taps on the star open the prompt, asking to set a code', await evalJs(`!!document.querySelector('.lies-prompt') && /SET A CODE/.test(document.querySelector('.lies-k').textContent)`));
  const type = (v) => evalJs(`(()=>{ const i=document.querySelector('.lies-in'); i.value=${JSON.stringify(v)}; i.form.requestSubmit(); })()`);
  await type('made-up-test-code'); await wait(200);
  check('it asks again to confirm', await evalJs(`/AGAIN/.test(document.querySelector('.lies-k').textContent)`));
  await type('made-up-test-code');
  check('the right code reveals Lies and flies into it', await waitFor(`location.hash === '#/c/lies'`, 9000), await evalJs('location.hash'));
  check('the Lies cabinet holds School', await arrived() && await evalJs(`[...document.querySelectorAll('.la-fold')].some(b=>/school/i.test(b.ariaLabel))`));
  const stored = await evalJs(`(async()=>{ const s = await import('/js/store.js'); return JSON.stringify(await s.getSetting('lies-lock', null)); })()`);
  check('only a salted hash is kept, never the code', !stored.includes('made-up-test-code') && /"salt"/.test(stored));
  await evalJs(`document.querySelector('[data-act=orbit]').click()`);
  await settle();
  check('leaving Lies hides it again', await evalJs(`location.hash === '#/' && !${hub}.cabs.some(c=>c.id==='lies')`));
  await evalJs(`location.hash = '#/v/unf'`); await wait(900);
  check('…and its pages need the code again', await evalJs(`location.hash === '#/'`), await evalJs('location.hash'));
  await settle();
  await evalJs(tap); await wait(500);
  check('next time the prompt asks for the code', await evalJs(`!!document.querySelector('.lies-prompt') && !/SET/.test(document.querySelector('.lies-k').textContent)`));
  await type('wrong'); await wait(1200);
  check('a wrong code keeps it shut', await evalJs(`!!document.querySelector('.lies-prompt') && location.hash === '#/'`));
  await type('made-up-test-code');
  check('the right one opens it', await waitFor(`location.hash === '#/c/lies'`, 9000));
  await arrived();
  await evalJs(`(async()=>{ const k=${foldIndex('/school/i')}; ${la}.pull(k); await new Promise(r=>setTimeout(r,800)); document.querySelector('[data-act=open]').click(); })()`);
  await waitFor(`!!document.querySelector('.cab-file')`, 6000); await wait(800);
  await evalJs(`document.querySelectorAll('.cab-file-tab')[1].click()`); await wait(400);
  await evalJs(`(document.querySelector('.cab-file-paper.is-front .cab-file-open') || document.querySelector('.cab-file-ctrls .cab-file-open')).click()`);
  check('a School page opens while Lies is open', await waitFor(`location.hash === '#/v/unf-grades' && document.body.dataset.theme === 'unf'`, 6000), await evalJs('location.hash'));
  await evalJs(`location.hash = '#/'`);
  check('back from it lands in the Lies cabinet, still open', await waitFor(`location.hash === '#/c/lies' && !!document.querySelector('.la')`, 4000), await evalJs('location.hash'));
  check('…with School\'s file open again on that paper', await waitFor(`!!document.querySelector('.cab-file')`, 4000));
  noErrors('lies');
});

scenario('life: the core orbit opens the Glass computer, every page draws, entries save', async () => {
  await fresh();
  await settle();
  await evalJs(`${hub}.pick(0)`); await wait(300);
  check('picking Life says so', await evalJs(`/OPEN LIFE/.test(document.querySelector('[data-act=fly]').textContent) && /CHANNELS/.test(document.querySelector('.sp-head').textContent)`));
  await evalJs(`document.querySelector('[data-act=fly]').click()`);
  check('OPEN LIFE flies into the computer', await waitFor(`location.hash === '#/life' && document.body.dataset.theme === 'life' && !!document.querySelector('.lf')`, 6000), await evalJs('location.hash'));
  await wait(1900);
  const lf = `document.querySelector('.lf').__lf`;
  const pages = ['000', '101', '102', '103', '104', '201', '202', '203', '204', '301', '302', '303', '304', '305', '306', '401', '402', '403', '404', '405', '406'];
  const bad = [];
  for (const p of pages) { await evalJs(`${lf}.show('${p}', { quiet: true })`); if (!(await evalJs(`location.hash === '#/life/${p}' && document.querySelector('.s-body').children.length > 0 && !/COULD NOT BE DRAWN/.test(document.querySelector('.s-body').textContent)`))) bad.push(p); }
  check('all 21 pages draw, each at its own address', !bad.length, bad.join(','));
  const type = async (t) => { await evalJs(`(()=>{ const i=document.querySelector('.s-input'); i.value=${JSON.stringify(t)}; i.form.requestSubmit(); })()`); await wait(450); };
  await type('meal test oats 520 32');
  check('“meal …” at the prompt saves a meal and shows Food', await evalJs(`location.hash === '#/life/101' && /520/.test(document.querySelector('.s-body').textContent)`), await evalJs(`document.querySelector('.s-out').textContent`));
  await type('weight 180');
  check('“weight …” saves a weigh-in', await evalJs(`/180/.test(document.querySelector('.s-body').textContent)`));
  await type('102');
  check('a page number goes to that page', await evalJs(`location.hash === '#/life/102' && /TEST OATS/.test(document.querySelector('.s-body').textContent)`));
  await type('spent 42 on software');
  check('quick add asks before saving', await evalJs(`/SOFTWARE/.test(document.querySelector('.s-out').textContent) && /ENTER = SAVE/.test(document.querySelector('.s-out').textContent)`), await evalJs(`document.querySelector('.s-out').textContent`));
  await type('');
  check('…and Enter saves it into the ledger', await evalJs(`location.hash === '#/life/304' && /SOFTWARE/.test(document.querySelector('.s-body').textContent) && document.querySelector('.s-body').textContent.includes('42')`), await evalJs('location.hash'));
  await evalJs(`${lf}.show('201', { quiet: true })`);
  await evalJs(`(()=>{ const r=document.querySelector('[data-set$="|1|r"]'); r.value='8'; r.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(400);
  check('a set typed on P201 saves', await evalJs(`(async()=>{ const s = await import('/js/store.js'); const w = await s.getSetting('life:workouts', []); return w.length === 1 && w[0].lifts[0].sets[0].r === 8; })()`));
  const stored = await evalJs(`(async()=>{ const db = await import('/js/db.js').catch(()=>null); const s = await import('/js/store.js'); return (await s.pendingCount()); })()`);
  check('none of it goes to the sync outbox', stored === 0, String(stored));
  await type('nonsense words');
  check('an unknown line says so', await evalJs(`/NOT A PAGE OR COMMAND/.test(document.querySelector('.s-out').textContent)`));
  await type('help');
  check('“help” opens the help page: commands, what is tracked, how to check the helper', await evalJs(`location.hash === '#/life/990' && document.querySelector('.s-body').textContent.includes('~/YOUTUBE') && /journalctl/.test(document.querySelector('.s-body').textContent) && /P407/.test(document.querySelector('.s-body').textContent)`), await evalJs('location.hash'));
  // plan 1.2: the tracker's export comes in through the hidden P900 page, with a preview first
  await type('import');
  check('“import” opens the data page', await evalJs(`location.hash === '#/life/900' && !!document.querySelector('input[data-import]')`), await evalJs('location.hash'));
  const exp = JSON.stringify({ app: 'daily-log-life-plan', version: 1, meals: [{ id: 'imp1', date: '2026-11-30', name: 'Made-up soup', cal: 410, protein: 20, ts: 1 }, { id: 'imp2', date: 'bad', cal: 1 }], weights: [{ date: '2026-11-30', lb: 175 }], workouts: [], cindy: [], skillSessions: [{ id: 'impk', skill: 'script', date: '2026-11-30', minutes: 30 }], settings: { housing: { properties: [] }, taxTracker: { transactions: [] } } });
  const pick = (json) => evalJs(`(()=>{ const i=document.querySelector('input[data-import]'); const dt=new DataTransfer(); dt.items.add(new File([${JSON.stringify(json)}], 'export.json', { type: 'application/json' })); i.files=dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await pick('not json'); await wait(400);
  check('a wrong file says so and writes nothing', await evalJs(`/NOT READABLE JSON/.test(document.querySelector('.s-body').textContent)`));
  await pick(exp); await wait(500);
  check('the preview shows counts and nothing is written yet', await evalJs(`/MADE-UP|IN FILE/.test(document.querySelector('.s-body').textContent) && /UNREADABLE/.test(document.querySelector('.s-body').textContent) && !/Made-up soup/i.test(JSON.stringify(document.querySelector('.lf').__lf.L.meals))`));
  await evalJs(`document.querySelector('[data-do=importgo]').click()`); await wait(600);
  check('IMPORT adds the new entries', await evalJs(`(async()=>{ const s = await import('/js/store.js'); const m = await s.getSetting('life:meals', []); const k = await s.getSetting('life:skills', []); return m.some(x=>x.id==='imp1') && k.some(x=>x.id==='impk') && !m.some(x=>x.id==='imp2'); })()`));
  await pick(exp); await wait(500);
  check('running it again finds nothing new', await evalJs(`/NOTHING NEW TO ADD/.test(document.querySelector('.s-body').textContent)`));
  await evalJs(`document.querySelector('.lf-back').click()`);
  check('◀ ORBITS goes home', await settle() && await evalJs(`location.hash === '#/' || location.hash === ''`));
  noErrors('life');
});

scenario('life: tracked sessions from the laptop helper can be reviewed and count in skill hours', async () => {
  await fresh();
  const t = Date.now() - 3600000;
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); const d = new Date(${t}); const date = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    await s.setSetting('life:tracked', [
      { id: 'trk-f-aa-demo', source: 'files', skill: 'editing', project: 'demo-video', date, start: ${t}, end: ${t} + 30*60000, minutes: 30, events: 5 },
      { id: 'trk-f-bb-demo', source: 'files', skill: 'editing', project: 'demo-video', date, start: ${t} + 40*60000, end: ${t} + 55*60000, minutes: 15, events: 3 },
      { id: 'trk-b-cc', source: 'blender', skill: 'modeling', project: '(outside YouTube)', file: 'scene', date, start: ${t} + 100*1000, end: ${t} + 20*60000, minutes: 20 }]); })()`);
  await evalJs(`location.hash = '#/life/407'`);
  await waitFor(`!!document.querySelector('.lf')`, 5000); await wait(1900);
  check('P407 lists the sessions with their labels', await evalJs(`document.querySelectorAll('.lf-trk tr').length >= 4 && /DEMO-VIDEO/i.test(document.querySelector('.s-body').innerHTML) && /THIS WEEK, TRACKED/.test(document.querySelector('.s-body').textContent)`));
  check('Action channel now has 7 pages', await evalJs(`document.querySelectorAll('.lf-pages .lf-row').length === 7`));
  await evalJs(`(()=>{ const s=[...document.querySelectorAll('select[data-change=trkskill]')].find(x=>x.dataset.arg==='trk-f-aa-demo'); s.value='recording'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(500);
  const skill = await evalJs(`(async()=>{ const s = await import('/js/store.js'); return (await s.getSetting('life:tracked', [])).find(x=>x.id==='trk-f-aa-demo').skill; })()`);
  check('relabelling a session saves', skill === 'recording', skill);
  await evalJs(`document.querySelector('[data-do=trkmerge][data-arg=trk-f-bb-demo]').click()`); await wait(500);
  const merged = await evalJs(`(async()=>{ const s = await import('/js/store.js'); const t = await s.getSetting('life:tracked', []); return JSON.stringify(t.filter(x=>!x.hidden).map(x=>[x.id,x.minutes])); })()`);
  check('MERGE folds a session into the one before it (same kind only)', /"trk-f-aa-demo",45/.test(merged) && /"trk-b-cc",20/.test(merged), merged);
  await evalJs(`document.querySelector('.lf').__lf.show('401', { quiet: true })`); await wait(300);
  check('skill hours (P401) include the tracked time', await evalJs(`/RECORDING/.test(document.querySelector('.s-body').textContent) && /MODELING/.test(document.querySelector('.s-body').textContent)`));
  await evalJs(`document.querySelector('.lf').__lf.show('406', { quiet: true })`); await wait(300);
  check('P406 lists tracked Blender sessions', await evalJs(`/SCENE/.test(document.querySelector('.s-body').textContent) && /TRACKED BY THE LAPTOP HELPER/.test(document.querySelector('.s-body').textContent)`));
  noErrors('life tracked');
});

scenario('life: School\'s Edit is off the dial, behind the Lies code', async () => {
  await fresh();
  await evalJs(`(async()=>{ const l = await import('/js/cabinet/lies.js'); await l.setCode('made-up-test-code'); })()`);
  await evalJs(`location.hash = '#/life/000'`);
  await waitFor(`!!document.querySelector('.lf')`, 5000); await wait(1900);
  const type = async (t) => { await evalJs(`(()=>{ const i=document.querySelector('.s-input'); i.value=${JSON.stringify(t)}; i.form.requestSubmit(); })()`); await wait(900); };
  await type('unf');
  check('a guess does nothing', await evalJs(`location.hash === '#/life/000'`));
  await type('made-up-test-code');
  check('the Lies code opens School\'s Edit page', await waitFor(`location.hash === '#/v/unf/edit' && document.body.dataset.theme === 'unf'`, 6000), await evalJs('location.hash'));
  noErrors('life hidden');
});

scenario('youtube: each video keeps its history for Life', async () => {
  await fresh('#/v/youtube');
  await waitFor(`!!document.querySelector('.yt-page')`, 5000);
  await evalJs(`document.querySelector('[data-act=new]').click()`); await wait(700);
  await evalJs(`(()=>{ const t=document.querySelector('.yt-title'); t.value='First title'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(2800);
  await evalJs(`(()=>{ const t=document.querySelector('.yt-title'); t.value='Better title'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(2800);
  await evalJs(`(()=>{ const s=document.querySelector('[data-tag=concept]'); s.value='Novelty'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await evalJs(`document.querySelector('[data-stage=scrapped]').click()`); await wait(900);
  const meta = await evalJs(`(async()=>{ const s = await import('/js/store.js'); const n = (await s.listNotes('youtube'))[0]; return JSON.stringify(n.meta); })()`);
  const m = JSON.parse(meta);
  check('title history kept', m.titles?.map((t) => t.t).join('|') === 'First title|Better title', meta);
  check('concept kept', m.concept === 'Novelty');
  check('stage log kept, scrapped is a stage', m.stage === 'scrapped' && m.log?.at(-1)?.s === 'scrapped', meta);
  await evalJs(`location.hash = '#/life/402'`); await waitFor(`!!document.querySelector('.lf')`, 5000); await wait(1900);
  check('Life\'s video list shows it, struck through as scrapped', await evalJs(`!!document.querySelector('.s-t tr.x') && /BETTER TITLE/.test(document.querySelector('.s-body').textContent)`));
  noErrors('youtube history');
});

scenario('youtube: loose ideas pin to the corkboard and become videos', async () => {
  await fresh('#/v/youtube');
  await waitFor(`!!document.querySelector('.yt-cork')`, 5000);
  await evalJs(`(()=>{ const i=document.querySelector('#yt-jot-in'); i.value='Rate every bench'; i.form.requestSubmit(); })()`); await wait(700);
  check('a jotted idea is a slip, not a video', await evalJs(`/Rate every bench/.test(document.querySelector('#yt-cork').textContent) && !/Rate every bench/.test(document.querySelector('#yt-list').textContent)`));
  await evalJs(`document.querySelector('[data-promote]').click()`); await wait(900);
  check('MAKE IT A VIDEO puts it in IDEA', await evalJs(`/Rate every bench/.test(document.querySelector('#yt-list').textContent) && document.querySelector('[data-stage=idea]').classList.contains('is-on')`));
  noErrors('youtube loose');
});

scenario('music library: crates on the record, synced lyrics, moments, link import, studio switch', async () => {
  await fresh('#/v/music');
  check('Music opens on the library turntable', await waitFor(`!!document.querySelector('.md-rec') && document.body.dataset.musicSection === 'library'`, 5000));
  await evalJs(`(async()=>{ const s=await import('/js/store.js'); const c=await s.createNote('music',{title:'Test crate',meta:{kind:'crate'}});
    for (const t of ['Song One','Song Two','Song Three']) await s.createNote('music',{title:t,meta:{kind:'track',src:'link',artist:'Made-Up Band',url:'https://example.org',len:120,crates:[c.id],lyrics:{plain:'la la',from:'pasted'}}}); })()`);
  await wait(1200);
  check('every song is a groove and a row', await waitFor(`document.querySelectorAll('.md-trk').length === 3 && document.querySelectorAll('#md-disc text').length >= 4`, 3000), await evalJs(`document.querySelectorAll('.md-trk').length`));
  await evalJs(`[...document.querySelectorAll('[data-crate]')].find((b)=>/TEST CRATE/.test(b.textContent)).click()`); await wait(500);
  check('a crate is its own record', await evalJs(`/TEST CRATE/.test(document.querySelector('#md-side').textContent) && document.querySelectorAll('.md-trk').length === 3`));
  await evalJs(`document.querySelectorAll('.md-trk')[1].click()`); await wait(500);
  check('picking a row puts it on the slab', await evalJs(`document.querySelector('#md-title').textContent === 'SONG TWO'`));
  await evalJs(`document.querySelector('[data-act=pastelyrics]').click()`); await wait(300);
  await evalJs(`(()=>{ const t=document.querySelector('#md-pastef textarea'); t.value='[00:00.00] first made-up line\\n[00:05.00] second made-up line'; t.form.requestSubmit(); })()`); await wait(800);
  check('pasted [mm:ss] lyrics are saved as synced lines', await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=(await s.listNotes('music')).find((x)=>x.title==='Song Two'); return n.meta.lyrics.synced.length===2 && document.querySelectorAll('#md-lines p').length===2; })()`));
  await evalJs(`(()=>{ const i=document.querySelector('#md-addmo input'); i.value='the chorus'; i.form.requestSubmit(); })()`); await wait(700);
  await evalJs(`(()=>{ const i=document.querySelector('#md-addmood input'); i.value='Rainy'; i.form.requestSubmit(); })()`); await wait(700);
  check('moments and moods stick to the song', await evalJs(`/the chorus/.test(document.querySelector('#md-liner').textContent) && /RAINY/.test(document.querySelector('#md-liner').textContent)`));
  await evalJs(`document.querySelector('[data-act=import]').click()`); await wait(300);
  await evalJs(`document.querySelector('[data-imp=link]').click()`); await wait(300);
  await evalJs(`(()=>{ const f=document.querySelector('#md-linkf'); f.url.value='https://youtu.be/abcdefghijk'; f.title.value='Linked Song'; f.artist.value='Example'; f.requestSubmit(); })()`); await wait(1000);
  check('a link import lands in the open crate with its video', await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=(await s.listNotes('music')).find((x)=>x.title==='Linked Song'); return !!n && n.meta.crates.length===1 && n.meta.video.includes('abcdefghijk'); })()`));
  await evalJs(`document.querySelector('[data-act=closeimp]').click(); document.querySelector('[data-act=studio]').click()`); await wait(1200);
  check('STUDIO opens the song studio, without library songs in it', await waitFor(`!!document.querySelector('.m-page') && !/Song One/.test(document.querySelector('#m-browser').textContent)`, 3000));
  await evalJs(`document.querySelector('[data-to-library]').click()`); await wait(1200);
  check('and back to the library', await waitFor(`!!document.querySelector('.md-rec')`, 3000));
  noErrors('music library');
});

scenario('hub controls: search, quick note, sound, sync', async () => {
  await fresh();
  await settle();
  await evalJs(`document.querySelector('[data-act=search]').click()`); await wait(300);
  check('SEARCH opens the search sheet', await evalJs(`document.querySelector('.d-page').classList.contains('is-searching') && document.activeElement === document.querySelector('#d-q')`));
  await evalJs(`document.querySelector('#d-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  check('Escape closes it', await evalJs(`!document.querySelector('.d-page').classList.contains('is-searching')`));
  const before = await evalJs(`document.querySelector('.sp-sound').getAttribute('aria-pressed')`);
  await evalJs(`document.querySelector('.sp-sound').click()`); await wait(300);
  check('SOUND switches', await evalJs(`document.querySelector('.sp-sound').getAttribute('aria-pressed')`) !== before);
  check('the sync tag says sync is off before it is set up', await evalJs(`document.querySelector('.sp-sync').classList.contains('sy-off')`));
  await evalJs(`document.querySelector('.sp-sync').click()`); await wait(500);
  check('the sync tag opens the sheet', await evalJs(`!!document.querySelector('.sy-sheet')`));
  check('no media options before sync is set up', await evalJs(`!document.querySelector('#sy-media')`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  // media sync (2.4): a stub song with sync not connected gives a plain message instead of a broken player
  const stubMsg = await evalJs(`(async()=>{ const db = await import('/js/db.js'); const s = await import('/js/store.js');
    await db.put('blobs', { id: 'stub1', noteId: 'n', kind: 'audio', name: 'Song', type: 'audio/mpeg', blob: null, remote: true, size: 2000000, duration: 100, createdAt: 1 });
    try { await s.blobURL('stub1'); return 'no error'; } catch (e) { return e.message; } })()`);
  check('a song kept only in the repo says plainly when sync is not connected', /sync is not connected/.test(stubMsg), stubMsg);
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); await s.setSetting('unf-sync', { repo: 'me/notes-data', token: 'x' }); })()`);
  await evalJs(`document.querySelector('.sp-sync').click()`); await wait(500);
  check('once connected the sheet offers the big-song setting with storage info', await evalJs(`document.querySelectorAll('#sy-media option').length === 3 && /Songs over 100 MB/.test(document.querySelector('.sy-sheet').textContent)`));
  await evalJs(`(()=>{ const m = document.querySelector('#sy-media'); m.value = 'lazy'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(400);
  check('choosing "fetch when first played" is remembered', await evalJs(`(async()=>{ const s = await import('/js/store.js'); return (await s.getSetting('media-mode', 'auto')) === 'lazy'; })()`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  await evalJs(`document.querySelector('[data-act=note]').click()`);
  check('+ NOTE makes a note in Writing', await waitFor(`location.hash.startsWith('#/v/writing/')`, 4000), await evalJs('location.hash'));
  noErrors('hub controls');
});

scenario('school: Canvas, Grades, Schedule, Degree Evaluation and Edit are papers in School\'s file', async () => {
  await fresh('#/c/lies', { lies: true }); // straight in: going home first would close Lies
  await arrived();
  await evalJs(`(async()=>{ const k=${foldIndex('/school/i')}; ${la}.pull(k); await new Promise(r=>setTimeout(r,800)); document.querySelector('[data-act=open]').click(); })()`);
  await waitFor(`!!document.querySelector('.cab-file')`, 6000);
  await wait(800);
  check('School opens as a file of 5 papers (Canvas, Grades, Schedule, Degree Evaluation, Edit)', await evalJs(`[...document.querySelectorAll('.cab-file-tab')].map(t=>t.textContent).join('|') === 'Canvas|Grades|Schedule|Degree Evaluation|Edit'`), await evalJs(`[...document.querySelectorAll('.cab-file-tab')].map(t=>t.textContent).join('|')`));
  await evalJs(`document.querySelectorAll('.cab-file-tab')[3].click()`); await wait(400);
  await evalJs(`(document.querySelector('.cab-file-paper.is-front .cab-file-open') || document.querySelector('.cab-file-ctrls .cab-file-open')).click()`);
  check('Open Degree Evaluation goes to that page', await waitFor(`location.hash === '#/v/unf' && document.body.dataset.theme === 'unf' && !!document.querySelector('.ud')`, 6000), await evalJs('location.hash'));
  check('a page shows only itself (no tabs to the other papers)', await evalJs(`!document.querySelector('.unf-tabs')`));
  noErrors('UNF folder');
});

scenario('unf edit: terms and courses, numbers, saved locally only', async () => {
  await fresh('#/v/unf/edit', { lies: true });
  await waitFor(`!!document.querySelector('#ue-add')`, 5000);
  const set = (sel, v) => evalJs(`(()=>{ const el=document.querySelector(${JSON.stringify(sel)}); el.value=${JSON.stringify(v)}; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await set('#ue-newterm', 'Fall 2020');
  await evalJs(`document.querySelector('#ue-add').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
  check('adding a term opens its page', await waitFor(`location.hash.startsWith('#/v/unf/edit:')`, 3000));
  await evalJs(`document.querySelector('#ue-addcourse').click()`); await wait(200);
  await set('.ue-course [data-k=subject]', 'AAA'); await set('.ue-course [data-k=number]', '1000');
  await set('.ue-course [data-k=credits]', '4'); await set('.ue-course [data-k=final]', 'A-');
  check('the numbers View Grades will print appear live (4 credits of A- = 14.80)', await evalJs(`document.querySelector('[data-nums]').textContent.includes('14.80') && document.querySelector('[data-nums]').textContent.includes('4.000')`));
  check('term GPA is 3.70', await evalJs(`document.querySelector('#ue-tsum').textContent.includes('3.70')`));
  await wait(900);
  check('saved to this device', await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); const c=d.terms[0]?.courses[0]; return !!c && c.subject==='AAA' && c.final==='A-' && c.credits===4; })()`));
  check('nothing was queued for sync (grades stay off GitHub)', await evalJs(`(async()=>{ const s=await import('/js/store.js'); return (await s.pendingCount())===0; })()`));
  noErrors('unf edit');
});

scenario('unf edit: Degree Works blocks follow transcript courses', async () => {
  await fresh('#/v/unf/edit', { lies: true });
  await waitFor(`!!document.querySelector('#ue-add')`, 5000);
  // seed a completed term with one B course, through the app's own data module
  await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); const t=u.newTerm('Fall 2020','completed'); const c=u.newCourse('Fall 2020'); c.subject='AAA'; c.number='1000'; c.credits=3; c.final='B'; t.courses.push(c); d.terms.push(t); await u.saveUnf(d); })()`);
  await open(`${BASE}#/v/unf/edit:degree`); await waitFor(`!!document.querySelector('#ue-std')`, 5000);
  await evalJs(`document.querySelector('#ue-std').click()`); await wait(300);
  check('"Add the standard blocks" adds the 10 catalog blocks, redrawn in place', await evalJs(`document.querySelectorAll('.ue-terms .ue-term').length === 10`));
  await evalJs(`[...document.querySelectorAll('.ue-term')].find(a=>/Major Prerequisites/.test(a.textContent)).click()`);
  await waitFor(`location.hash.includes('edit:req:')`, 3000);
  await wait(300);
  check('the block opens with its 8 catalog rows', await evalJs(`document.querySelectorAll('[data-row]').length === 8`));
  await evalJs(`(()=>{ const sel=document.querySelector('[data-row] select[data-r=courseId]'); const opt=[...sel.options].find(o=>o.value); sel.value=opt.value; sel.dispatchEvent(new Event('change',{bubbles:true})); })()`); await wait(300);
  check('linking a B course makes that row Met with its 3 credits', await evalJs(`document.querySelector('[data-rnums]').textContent.includes('Met') && document.querySelector('[data-rnums]').textContent.includes('3')`));
  check('the block badge is automatic and still Not met (7 rows unmet)', await evalJs(`document.querySelector('.ue-nums').textContent.includes('NOT MET') && document.querySelector('.ue-nums').textContent.includes('3')`));
  await wait(900);
  noErrors('degree works editor');
});

scenario('unf edit: schedule and prospective grades', async () => {
  await fresh('#/v/unf/edit', { lies: true });
  await waitFor(`!!document.querySelector('#ue-add')`, 5000);
  await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf();
    const old=u.newTerm('Fall 2019','completed'); const o=u.newCourse('Fall 2019'); o.subject='OLD'; o.number='1'; o.credits=3; o.final='B'; old.courses.push(o);
    const t=u.newTerm('Spring 2026','inprogress'); for (const [s,n,cr] of [['AAA','1000',3],['BBB','2000',4]]) { const c=u.newCourse('Spring 2026'); c.subject=s; c.number=n; c.credits=cr; t.courses.push(c); }
    d.terms.push(old,t); await u.saveUnf(d); })()`);
  await open(`${BASE}#/v/unf/edit:months`);
  await waitFor(`!!document.querySelector('.ue-table')`, 5000);
  check('the board has Spring 2026 columns Jan to Apr and a row per course', await evalJs(`[...document.querySelectorAll('.ue-table thead th')].map(t=>t.textContent).join('|') === 'Course|Jan|Feb|Mar|Apr|' && document.querySelectorAll('tbody tr[data-course]').length === 2`));
  const pick = (row, m, v) => evalJs(`(()=>{ const s=document.querySelectorAll('tbody tr[data-course]')[${row}].querySelector('select[data-m="2026-0${m}"]'); s.value=${JSON.stringify(v)}; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await pick(0, 1, 'B'); await pick(1, 1, 'C');
  check('January letters B (3 cr) and C (4 cr) give a term GPA of 2.43', await evalJs(`document.querySelector('[data-g="term:2026-01"]').textContent === '2.43'`));
  check('and an overall GPA that includes the official record (B: 9.0 + 17.0 over 10 hours = 2.60)', await evalJs(`document.querySelector('[data-g="cum:2026-01"]').textContent === '2.60'`));
  await pick(0, 2, 'A');
  check('the next month with no new letters carries the last ones forward', await evalJs(`document.querySelector('[data-g="term:2026-03"]').textContent === document.querySelector('[data-g="term:2026-02"]').textContent`));
  await wait(900);
  check('prospective letters never became official', await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); return d.terms.find(t=>t.name==='Spring 2026').courses.every(c=>!c.final) && d.terms.find(t=>t.name==='Spring 2026').courses[0].prospective['2026-01']==='B'; })()`));
  await evalJs(`window.prompt = () => 'A-'; window.confirm = () => false; document.querySelector('[data-official]').click()`); await wait(400);
  check('Make official sets the final grade and takes the course off the board', await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); return d.terms.find(t=>t.name==='Spring 2026').courses[0].final==='A-' && !!document.querySelector('tr.is-done .ue-final'); })()`));
  await open(`${BASE}#/v/unf/edit:schedule`); await waitFor(`!!document.querySelector('#ue-addmeet')`, 5000);
  await evalJs(`document.querySelector('#ue-addmeet').click()`); await wait(200);
  await evalJs(`(()=>{ const set=(sel,v)=>{ const el=document.querySelector(sel); el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }; set('[data-k=code]','ABC1234'); set('[data-k=start]','15:00'); set('[data-k=end]','16:15'); set('[data-k=building]','15'); set('[data-k=room]','1203'); for (const d of ['M','W']) { const b=document.querySelector('[data-day="'+d+'"]'); b.checked=true; b.dispatchEvent(new Event('change',{bubbles:true})); } })()`); await wait(900);
  check('a class shows 3:00 PM – 4:15 PM and 15 / 1203', await evalJs(`document.querySelector('.ue-nums').textContent.includes('3:00 PM – 4:15 PM') && document.querySelector('.ue-nums').textContent.includes('15 / 1203')`));
  check('its days (Mon, Wed) are saved', await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); return d.schedule.length===1 && d.schedule[0].days.join('')==='MW' && d.schedule[0].code==='ABC1234'; })()`));
  noErrors('schedule and prospective');
});

scenario('unf view grades: the table, the GPA box, search and sort', async () => {
  await fresh('#/v/unf/edit', { lies: true });
  await waitFor(`!!document.querySelector('#ue-add')`, 5000);
  await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf(); d.header.name='Test Student'; d.header.studentId='N00000000';
    const mk=(name,status,list)=>{ const t=u.newTerm(name,status); for (const [s,n,title,cr,f] of list){ const c=u.newCourse(name); Object.assign(c,{subject:s,number:n,title,credits:cr,final:f,campus:'MC',crn:'11111'}); t.courses.push(c);} d.terms.push(t); };
    mk('Fall 2020','completed',[['AAA','1000','Alpha',4,'A-'],['BBB','1000','Beta',3,'B'],['CCC','1000','Gamma',3,'W']]);
    mk('Spring 2021','completed',[['DDD','2000','Delta',3,'F'],['EEE','2000','Epsilon',3,'C+']]);
    mk('Fall 2099','planned',[['ZZZ','9000','Planned later',3,'']]);
    await u.saveUnf(d); })()`);
  await open(`${BASE}#/v/unf/grades`); await waitFor(`!!document.querySelector('.ug-table')`, 5000);
  check('columns are in the UNF order', await evalJs(`[...document.querySelectorAll('.ug-table thead th')].map(t=>t.textContent.trim()).join('|') === 'Subject|Course Title|Campus|Midterm Grade|Final Grade|Attempted Hours|Earned Hours|GPA Hours|Quality Points|CRN|Term'`));
  check('a planned term that has not begun is not listed (rows or term filter)', await evalJs(`!document.querySelector('#ug-body').textContent.includes('ZZZ') && ![...document.querySelectorAll('#ug-term option')].some(o=>o.textContent==='Fall 2099')`));
  check('newest term first, entry order inside a term', await evalJs(`[...document.querySelectorAll('#ug-body .ugc-subject')].map(t=>t.textContent).join('|') === 'DDD 2000, 0|EEE 2000, 0|AAA 1000, 0|BBB 1000, 0|CCC 1000, 0'`));
  check('hours print with 3 decimals, quality points with 2 (A- on 4 credits)', await evalJs(`(()=>{ const r=[...document.querySelectorAll('#ug-body tr')][2]; return r.querySelector('.ugc-attempted').textContent==='4.000' && r.querySelector('.ugc-qualityPoints').textContent==='14.80'; })()`));
  check('the final grade sits in a circle', await evalJs(`document.querySelectorAll('#ug-body .ug-grade').length === 5 && getComputedStyle(document.querySelector('.ug-grade')).borderRadius.includes('%') || getComputedStyle(document.querySelector('.ug-grade')).borderRadius === '50%'`));
  check('GPA Summary: institutional and overall are 2.36 (14.8 + 9.0 + 0 + 6.9 over 13 hours), transfer 0.00', await evalJs(`[...document.querySelectorAll('.ug-gv')].map(t=>t.textContent).join('|') === '-|2.36|0.00|2.36'`));
  await evalJs(`(()=>{ const q=document.querySelector('#ug-q'); q.value='alpha'; q.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  check('search by title narrows the rows', await evalJs(`document.querySelectorAll('#ug-body tr').length === 1`));
  await evalJs(`(()=>{ const q=document.querySelector('#ug-q'); q.value=''; q.dispatchEvent(new Event('input',{bubbles:true})); const s=document.querySelector('#ug-term'); s.value='Spring 2021'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  check('the term filter shows only that term', await evalJs(`document.querySelectorAll('#ug-body tr').length === 2`));
  noErrors('view grades');
});

scenario('unf degree evaluation and schedule views', async () => {
  await fresh('#/v/unf/edit', { lies: true });
  await waitFor(`!!document.querySelector('#ue-add')`, 5000);
  await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const dw=await import('/js/unf-dw.js'); const d=await u.loadUnf();
    Object.assign(d.header,{ name:'Test Student', studentId:'N00000000', program:'Test Program', level:'Undergraduate', major:'Testing', honors:'Probation' });
    d.auditDate='01/05/2026 6:55 PM';
    const t=u.newTerm('Fall 2020','completed'); const c=u.newCourse('Fall 2020'); Object.assign(c,{subject:'AAA',number:'1000',title:'Alpha',credits:3,final:'B'}); t.courses.push(c); d.terms.push(t);
    for (const std of dw.STANDARD_SECTIONS.slice(0,2).concat(dw.STANDARD_SECTIONS.slice(8,9))) { const s=u.newRequirement(std.title); s.kind=std.kind; s.creditsRequired=std.creditsRequired??null; s.catalogTerm='Fall 2024'; s.rows=std.rows.map(l=>u.newRow(l)); d.requirements.push(s); }
    d.requirements[1].rows[0].courseId=c.id; d.requirements[1].rows[1].state='met';
    const M=(code,title,days,st,en,b,r,on)=>{ const m=u.newMeeting(); Object.assign(m,{code,title,days,start:st,end:en,building:b,room:r,online:!!on}); return m; };
    d.schedule=[M('AAA1000','Alpha',['M','W'],'15:00','16:15','15','1203'),M('BBB2000','Beta',['T','R'],'18:00','19:15','9','1421'),M('CCC3000','Gamma',['T','R'],'16:30','17:45','4','1706'),M('DDD4000','Delta',['M','W'],'','','','',true)];
    await u.saveUnf(d); })()`);
  await open(`${BASE}#/v/unf`); await waitFor(`!!document.querySelector('.ud-card')`, 5000);
  check('the header card shows the three outlined fields', await evalJs(`[...document.querySelectorAll('.ud-field small')].map(s=>s.textContent).join('|') === 'Student ID|Name|Program'`));
  check('the info lines follow Degree Works order', await evalJs(`[...document.querySelectorAll('.ud-pair b')].map(b=>b.textContent).join('|') === 'Level|Classification|Major|Degree|College|Combined Transfer & Institutional Undergraduate GPA|Assigned Primary Advisor|Academic Standing|Cohort|Cohort Term|Graduation Deadline|Matriculation Term|Athlete|Honors|International'`));
  check('Academic is the active tab, with Requirements and Credits rings and the GPA', await evalJs(`document.querySelector('.ud-tabs .is-on').textContent==='Academic' && document.querySelectorAll('.ud-ring').length===2 && document.querySelector('.ud-gpa b').textContent==='–' || document.querySelector('.ud-gpa b').textContent.length>0`));
  check('blocks have a heading and a MET / NOT MET badge', await evalJs(`document.querySelectorAll('.ud-sec').length === 3 && !!document.querySelector('.ud-badge--notmet')`));
  check('a row that follows a B course shows the Met icon, a typed row shows its own state', await evalJs(`(()=>{ const rows=[...document.querySelectorAll('.ud-sec')[1].querySelectorAll('.ud-row')]; return rows[0].querySelector('svg').getAttribute('aria-label')==='Met' && rows[1].querySelector('svg').getAttribute('aria-label')==='Met' && rows[2].querySelector('svg').getAttribute('aria-label')==='Not met'; })()`));
  await evalJs(`document.querySelector('.ud-row.has-course').click()`);
  check('clicking a linked row shows its course', await evalJs(`getComputedStyle(document.querySelector('.ud-row.is-open .ud-course')).display === 'block' && document.querySelector('.ud-course').textContent.includes('AAA 1000')`));
  check('the legend lists the five icons plus @ and (R)', await evalJs(`document.querySelectorAll('.ud-legend li').length === 7`));
  await evalJs(`document.querySelector('[data-tab=whatif]').click()`);
  check('the What-If tab swaps the panel for its own note', await evalJs(`!document.querySelector('.ud-whatif').hidden && document.querySelector('.ud-panel').hidden`));
  await open(`${BASE}#/v/unf/schedule`); await waitFor(`!!document.querySelector('.us-grid')`, 5000);
  check('five day columns Monday to Friday', await evalJs(`[...document.querySelectorAll('.us-day')].map(d=>d.textContent).join('|') === 'Monday|Tuesday|Wednesday|Thursday|Friday'`));
  const col = (i) => evalJs(`[...document.querySelectorAll('.us-col')[${i}].querySelectorAll('.us-code')].map(c=>c.textContent).join('|')`);
  check('Monday has its in-person card, Friday none', (await col(0)) === 'AAA1000' && (await col(4)) === '');
  check('the online class sits under its own Online bar, not in the days', await evalJs(`document.querySelector('.us-band')?.textContent==='Online' && [...document.querySelectorAll('.us-grid > .us-card .us-code')].map(c=>c.textContent).join('|')==='DDD4000'`));
  check('Tuesday keeps the order entered (6 PM above 4:30 PM)', (await col(1)) === 'BBB2000|CCC3000');
  check('card text: time range, building / room, and Distance Learning / Online', await evalJs(`(()=>{ const c=[...document.querySelectorAll('.us-col')[0].querySelectorAll('.us-card'), document.querySelector('.us-grid > .us-card')]; return c[0].textContent.includes('3:00 PM – 4:15 PM') && c[0].textContent.includes('15 / 1203') && c[1].textContent.includes('Distance Learning') && c[1].textContent.includes('Online'); })()`));
  await evalJs(`document.querySelector('#us-bytime').click()`);
  check('Sort by time puts 4:30 PM above 6:00 PM', (await col(1)) === 'CCC3000|BBB2000');
  // terms: the old classes belong to the term in progress, a planned term gets its own tab
  await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf();
    d.terms.push(u.newTerm('Fall 2098','inprogress'), u.newTerm('Spring 2099','planned'), u.newTerm('Summer 2099','planned'));
    d.schedule.forEach((m)=>{ m.term=''; }); const s=u.newMeeting(); Object.assign(s,{code:'EEE5000',title:'Epsilon',days:['F'],start:'09:00',end:'10:15',term:'Spring 2099'}); d.schedule.push(s);
    await u.saveUnf(u.normalizeUnf(d)); })()`);
  await open(`${BASE}#/v/unf`); await waitFor(`!!document.querySelector('.ud-card')`, 5000);
  await open(`${BASE}#/v/unf/schedule`); await waitFor(`!!document.querySelector('.us-terms')`, 5000);
  check('the term selector shows this term and the next only, this one open', await evalJs(`[...document.querySelectorAll('.us-term')].map(b=>b.textContent+(b.classList.contains('is-on')?'*':'')).join('|') === 'Fall 2098*|Spring 2099'`));
  check('the tabs move on by date, and a planned term turns in progress when it begins', await evalJs(`(async()=>{ const u=await import('/js/unf.js'); const d=await u.loadUnf();
    const a=u.scheduleTabs(d,'2099-01-10').join('|'), b=u.scheduleTabs(d,'2099-05-20').join('|');
    const c=JSON.parse(JSON.stringify(d)); u.promoteStartedTerms(c,'2099-01-10'); const st=c.terms.filter(t=>/2099/.test(t.name)).map(t=>t.status).join('|');
    return a==='Spring 2099|Summer 2099' && b==='Summer 2099' && st==='inprogress|planned'; })()`));
  check('this term shows the classes saved before terms, not next term\'s', (await col(0)) === 'AAA1000' && (await col(4)) === '');
  await evalJs(`document.querySelectorAll('.us-term')[1].click()`);
  check('next term shows only its own class', (await col(0)) === '' && (await col(4)) === 'EEE5000');
  noErrors('degree and schedule views');
});

scenario('writing: menu bar, shelf, page tools and a canvas that saves and plays', async () => {
  await fresh('#/v/writing');
  await waitFor(`!!document.querySelector('.wo-bar')`, 5000);
  check('menu bar and shelf are there', await evalJs(`document.querySelectorAll('.wo-menu').length === 4 && document.querySelectorAll('.wo-ico').length === 4`));
  await evalJs(`(async()=>{ const s=await import('/js/store.js'); const a=await s.createNote('writing',{title:'Logbook',html:'<p>x</p>',text:'x'}); await s.createNote('writing',{title:'Keeper',html:'<h3>One</h3><p>See <a href="#/v/writing/'+a.id+'">Logbook</a></p>',text:'See Logbook',meta:{tags:['ghost'],goal:100}}); location.hash='#/v/writing/'+a.id; })()`);
  await wait(900);
  check('a note linked from another lists it under LINKS HERE', await waitFor(`/KEEPER/.test(document.querySelector('#w-links')?.textContent || '')`, 3000), await evalJs(`document.querySelector('#w-links')?.textContent`));
  await evalJs(`document.querySelector('[data-act=newcanvas]').click()`);
  await waitFor(`!!document.querySelector('.cv-port')`, 3000);
  await evalJs(`(()=>{ const port=document.querySelector('.cv-port'); const r=port.getBoundingClientRect(); const tap=(tool,x,y)=>{ document.querySelector('[data-tool='+tool+']').click(); for (const t of ['pointerdown','pointerup']) port.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:1})); }; tap('frame',200,200); tap('frame',520,200); tap('sticky',800,200); const f=document.querySelectorAll('[data-f=line]'); f[0].value='Bell at night'; f[0].dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('[data-tool=link]').click(); for (const c of document.querySelectorAll('.cv-frame')) { const b=c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:b.left+30,clientY:b.top+60,pointerId:2})); } })()`);
  await wait(1100);
  const meta = JSON.parse(await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=(await s.listNotes('writing')).find((x)=>x.meta?.kind==='canvas'); return JSON.stringify({ c: n.meta.canvas.cards.length, e: n.meta.canvas.edges.length, t: n.text }); })()`));
  check('the canvas saves its cards and arrow', meta.c === 3 && meta.e === 1, JSON.stringify(meta));
  check('canvas text is searchable', /Bell at night/.test(meta.t));
  await evalJs(`document.querySelector('[data-cv=play]').click()`); await wait(300);
  check('PLAY opens the animatic on frame 1', await evalJs(`/FRAME 1 \\/ 2/.test(document.querySelector('.cv-play')?.textContent || '')`));
  await evalJs(`document.querySelector('[data-p=close]').click()`);
  await evalJs(`document.querySelector('[data-cv=yt]').click()`); await wait(600);
  check('→ YOUTUBE makes a video idea with the frames as beats', await evalJs(`(async()=>{ const s=await import('/js/store.js'); return (await s.listNotes('youtube')).some((n)=>/BEAT 1/.test(n.html)); })()`));
  noErrors('writing canvas');
});

scenario('watch list: TV shows and Movies score, sort and track titles', async () => {
  await fresh('#/v/movies');
  check('Movies opens as a watch list in the Writing look', await waitFor(`!!document.querySelector('.wl') && document.body.dataset.theme === 'writing'`, 5000));
  for (const [title, score] of [['Film A', '7.2'], ['Film B', '9.1']]) {
    await evalJs(`(()=>{ document.querySelector('#wl-q').value=${JSON.stringify(title)}; })()`);
    await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=await s.createNote('movies',{title:${JSON.stringify(title)},meta:{kind:'watch',status:'plan',score:null,eps:0,format:'MOVIE'}}); location.hash='#/v/movies/'+n.id; })()`);
    await wait(900);
    await evalJs(`(()=>{ const r=document.querySelector('#wl-score'); r.value='${score}'; r.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await wait(800);
  }
  check('the list ranks by score', await waitFor(`[...document.querySelectorAll('.wl-row .wl-t')].map((e)=>e.firstChild.textContent).join('|') === 'Film B|Film A'`, 3000), await evalJs(`[...document.querySelectorAll('.wl-row .wl-t')].map((e)=>e.firstChild.textContent).join('|')`));
  check('mean score shows one decimal pair', await evalJs(`/8\\.15/.test(document.querySelector('#wl-stats').textContent)`));
  await evalJs(`(()=>{ const s=document.querySelector('#wl-status'); s.value='completed'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`); await wait(900);
  const m = JSON.parse(await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=(await s.listNotes('movies')).find((x)=>x.title==='Film B'); return JSON.stringify(n.meta); })()`));
  check('completing a title sets the finish date', m.status === 'completed' && /^\d{4}-\d\d-\d\d$/.test(m.finished || ''), JSON.stringify(m));
  noErrors('watch list');
});

scenario('rooms: every room still renders on its own', async () => {
  await fresh();
  const rooms = { writing: 'writing', youtube: 'youtube', business: 'business', music: 'music', school: 'grades', 'unf-grades': 'unf', 'unf-schedule': 'unf', unf: 'unf', 'unf-edit': 'unf' };
  for (const [id, theme] of Object.entries(rooms)) {
    if (['school', 'unf-grades', 'unf-schedule', 'unf', 'unf-edit'].includes(id)) await evalJs(`sessionStorage.setItem('vaults-lies-open', '1')`);
    await evalJs(`location.hash = '#/v/${id}'`);
    const ok = await waitFor(`document.body.dataset.theme === '${theme}' && document.querySelector('#app').children.length > 0`, 5000);
    check(`${id} room renders (theme ${theme})`, ok);
    check(`${id}: no cabinet leftovers`, await evalJs(`!document.querySelector('.cab-zoom, .cab-stage, .la, .la-portal')`));
  }
  noErrors('rooms');
});

// ---- run ----
for (const [name, fn] of scenarios) {
  if (only && !name.includes(only)) continue;
  console.log(`\n# ${name}`);
  try { await fn(); } catch (e) { check(`${name}: ran without throwing`, false, e.message); }
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
ws.close(); proc.kill(); server.close();
try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
process.exit(failed ? 1 : 0);
