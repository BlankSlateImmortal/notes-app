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
  await open(`${BASE}${hash}`, opts);
  await waitFor(`!!document.querySelector('.cab-stage, .d-drawer, [data-theme]')`, 8000);
}
async function waitFor(expr, ms = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await evalJs(expr).catch(() => false)) return true; await wait(100); }
  return false;
}
// The cabinet is settled once the opening is over (the stage carries is-settled).
const settle = () => waitFor(`!!document.querySelector('.cab-stage.is-settled')`, 9000);
const cabinet = `document.querySelector('.cab-stage').__cabinet`;

// ---- tiny test harness ----
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${detail}`}`); };
const scenarios = [];
const scenario = (name, fn) => scenarios.push([name, fn]);
const noErrors = (label) => check(`${label}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));

// ---- scenarios ----
scenario('cabinet: every vault opens from its folder', async () => {
  await fresh();
  check('cabinet mounts', await settle());
  const vaults = await evalJs(`(async()=>{ const { loadCabinet } = await import('/js/cabinet/model.js'); const { folders } = await loadCabinet(); return folders.map((f)=>({ id:f.id, href:f.href, external:f.external })); })()`);
  for (let i = 0; i < vaults.length; i++) {
    const v = vaults[i];
    if (v.external) { check(`${v.id}: external link card pulls up`, await evalJs(`(async()=>{ ${cabinet}.pull(${i}); await new Promise(r=>setTimeout(r,700)); const ok = ${cabinet}.physics.pulled===${i}; ${cabinet}.putBack(); await new Promise(r=>setTimeout(r,500)); return ok; })()`)); continue; }
    await evalJs(`(async()=>{ ${cabinet}.pull(${i}); await new Promise(r=>setTimeout(r,700)); ${cabinet}.zoomInto(${i}); })()`);
    const ok = await waitFor(`location.hash === ${JSON.stringify(v.href)} && !document.querySelector('.cab-zoom')`, 6000);
    check(`${v.id}: zooms into ${v.href}`, ok, await evalJs('location.hash'));
    check(`${v.id}: its room rendered`, await evalJs(`!!document.querySelector('#app > *') && !document.querySelector('.cab-stage')`));
    await evalJs(`location.hash = '#/'`);
    await settle();
    await waitFor(`!document.querySelector('.cab-zoom')`, 4000);
    check(`${v.id}: the way back leaves the cabinet clean`, await evalJs(`!document.querySelector('.cab-zoom') && ${cabinet}.physics.pulled == null`));
  }
  noErrors('every vault');
});

scenario('fallback: animations off gives the plain drawer', async () => {
  await fresh();
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); await s.setSetting('animations', false); })()`);
  await open(BASE);
  await waitFor(`!!document.querySelector('.d-drawer')`, 6000);
  check('plain drawer is shown', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.cab-stage')`));
  check('its folders are plain links', await evalJs(`document.querySelectorAll('.d-drawer a').length >= 5`));
  noErrors('plain drawer');
});

scenario('reduced motion: no cabinet animation', async () => {
  await fresh('', { reducedMotion: true });
  await wait(1500);
  check('plain drawer under reduced motion', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.cab-stage') && !document.querySelector('.cab-zoom')`));
  noErrors('reduced motion');
});

scenario('fallback: missing images mount the CSS cabinet', async () => {
  await open(BASE);
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*front.desk*.webp', '*front.phone*.webp'] });
  await fresh();
  await wait(2500);
  check('CSS cabinet shown instead', await evalJs(`!!document.querySelector('.cab-stage') && !document.querySelector('.cabr')`));
  await send('Network.setBlockedURLs', { urls: [] });
});

scenario('direct links: no animation, nothing waits', async () => {
  await fresh('#/v/youtube');
  check('room renders at once', await waitFor(`document.body.dataset.theme === 'youtube'`, 4000));
  check('no zoom layer or veil', await evalJs(`!document.querySelector('.cab-zoom') && !window.__vaultsVeil`));
  await evalJs(`location.hash = '#/'`);
  await settle();
  check('coming back from a direct link: no veil, cabinet open', await evalJs(`!document.querySelector('.cab-zoom') && ${cabinet}.physics.pulled == null`));
  noErrors('direct links');
});

scenario('keyboard: arrows, Space, Escape, Enter', async () => {
  await fresh();
  await settle();
  const key = (k, sel = 'document.body') => evalJs(`${sel}.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }))`);
  const idx = `[...document.querySelectorAll('.cab-folder')].indexOf(document.activeElement)`;
  await key('ArrowUp'); await wait(200);
  const a = await evalJs(idx);
  check('ArrowUp from nothing focuses the front-most real folder area', a >= 0, `index ${a}`);
  await key('Home', 'document.activeElement'); await wait(150);
  check('Home goes to the back-most folder', (await evalJs(idx)) === 0);
  await key('End', 'document.activeElement'); await wait(150);
  const last = await evalJs(`document.querySelectorAll('.cab-folder').length - 1`);
  check('End goes to the last folder', (await evalJs(idx)) === last);
  await evalJs(`document.querySelectorAll('.cab-folder')[2].focus()`);
  await key(' ', 'document.activeElement'); await wait(700);
  check('Space pulls the folder', (await evalJs(`${cabinet}.physics.pulled`)) === 2);
  await key('Escape'); await wait(700);
  check('Escape puts it back and keeps focus on it', (await evalJs(`${cabinet}.physics.pulled == null && ${idx} === 2`)));
  await evalJs(`document.querySelectorAll('.cab-folder')[2].focus()`);
  await evalJs(`document.activeElement.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true, cancelable: true }))`); await wait(700);
  await evalJs(`document.activeElement.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true, cancelable: true }))`);
  check('Enter on a pulled folder opens its vault', await waitFor(`location.hash.startsWith('#/v/youtube')`, 5000), await evalJs('location.hash'));
  noErrors('keyboard');
});

scenario('back button puts a pulled folder back', async () => {
  await fresh();
  await settle();
  await evalJs(`(async()=>{ ${cabinet}.pull(3); await new Promise(r=>setTimeout(r,500)); history.back(); })()`);
  await wait(700);
  check('Back un-pulls and stays on the home', await evalJs(`${cabinet}.physics.pulled == null && location.hash === ''`));
  noErrors('back button');
});

scenario('touch: drag moves the pointer, tap pulls', async () => {
  await fresh('', { width: 390, height: 844 });
  await settle();
  const pt = (type, i) => evalJs(`(()=>{ const st=document.querySelector('.cab-stage'); const t=document.querySelectorAll('.cab-folder')[${i}].querySelector('.cab-tab').getBoundingClientRect(); st.dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { pointerType:'touch', clientX:t.left+t.width/2, clientY:t.top+t.height/2, bubbles:true, pointerId:3, isPrimary:true })); })()`);
  await pt('pointerdown', 4); await pt('pointermove', 3); await pt('pointermove', 2); await pt('pointerup', 2);
  await evalJs(`document.querySelectorAll('.cab-folder')[2].dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true,cancelable:true}))`);
  await wait(300);
  check('a drag points at the folder it ends on and does not pull', await evalJs(`${cabinet}.physics.hover === 2 && ${cabinet}.physics.pulled == null`));
  await wait(100);
  await pt('pointerdown', 2); await pt('pointerup', 2);
  await evalJs(`document.querySelectorAll('.cab-folder')[2].dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true,cancelable:true}))`);
  await wait(700);
  check('a tap pulls it', (await evalJs(`${cabinet}.physics.pulled`)) === 2);
  check('the phone camera is used', await evalJs(`document.querySelector('.cabr-back').src.includes('.phone.')`));
  noErrors('touch');
});

scenario('scene controls: sound plate, search label, notepad', async () => {
  await fresh();
  await settle();
  const snd = `document.querySelector('[data-hot="sound"]')`;
  check('sound starts on', await evalJs(`${snd}.getAttribute('aria-pressed') === 'true'`));
  await evalJs(`${snd}.click()`); await wait(300);
  check('the plate turns it off', await evalJs(`${snd}.getAttribute('aria-pressed') === 'false' && ${snd}.classList.contains('is-off')`));
  await open(BASE); await settle(); await wait(300);
  check('off stays off after a reload', await evalJs(`${snd}.getAttribute('aria-pressed') === 'false'`));
  check('no controls float around the cabinet', await evalJs(`getComputedStyle(document.querySelector('.d-actions')).display === 'none' && !document.querySelector('#d-inside, #d-mute')`));
  await evalJs(`document.querySelector('[data-hot="search"]').click()`); await wait(400);
  check('the drawer label opens the search sheet, focused', await evalJs(`document.querySelector('.d-page').classList.contains('is-searching') && document.activeElement === document.querySelector('#d-q')`));
  await evalJs(`document.querySelector('#d-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  check('Escape closes it', await evalJs(`!document.querySelector('.d-page').classList.contains('is-searching')`));
  await evalJs(`document.querySelector('[data-hot="note"]').click()`);
  check('the notepad makes a quick note', await waitFor(`location.hash.startsWith('#/v/writing/')`, 4000), await evalJs('location.hash'));
  noErrors('scene controls');
});

scenario('sync: the SYNC tag and the header line open the sheet', async () => {
  await fresh();
  await settle();
  check('the tag says sync is off before it is set up', await evalJs(`document.querySelector('[data-hot="sync"]').classList.contains('sy-off') && document.querySelector('#d-sync').textContent.includes('off')`));
  await evalJs(`document.querySelector('[data-hot="sync"]').click()`); await wait(500);
  check('the tag opens the sheet, focused on the repo field', await evalJs(`!!document.querySelector('.sy-sheet') && document.activeElement === document.querySelector('#sy-repo')`));
  await evalJs(`document.querySelector('#sy-repo').value = 'nonsense'; document.querySelector('[data-sy="save"]').click()`); await wait(300);
  check('a bad repo name is explained, nothing is saved', await evalJs(`document.querySelector('#sy-msg').textContent.includes('owner/name')`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  check('Escape closes it', await evalJs(`!document.querySelector('.sy-sheet')`));
  await evalJs(`document.querySelector('#d-sync').click()`); await wait(400);
  check('the header line opens it too, and only one sheet at a time', await evalJs(`document.querySelectorAll('.sy-sheet').length === 1`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  // a sync replaced a note: its earlier version waits in the backup, and the sheet can put it back
  await evalJs(`(async () => {
    const s = await import('./js/store.js'); const db = await import('./js/db.js');
    const n = await s.createNote('writing', { title: 'After sync', text: 'new' });
    await db.put('meta', { key: 'sync-backup', value: [{ runId: 'r', at: '2026-01-01T00:00:00Z', notes: [{ ...n, title: 'Before sync', text: 'old' }] }] });
    window.__noteId = n.id; window.confirm = () => true;
  })()`);
  await evalJs(`document.querySelector('#d-sync').click()`); await wait(500);
  check('the sheet offers to undo the last sync', await evalJs(`!!document.querySelector('[data-sy="undo"]')`));
  await evalJs(`document.querySelector('[data-sy="undo"]').click()`); await wait(600);
  check('undo puts the earlier version back as a fresh edit and clears the backup', await evalJs(`(async () => {
    const s = await import('./js/store.js'); const n = await s.getNote(window.__noteId);
    return n.title === 'Before sync' && !document.querySelector('[data-sy="undo"]') && (await s.getSetting('sync-backup', [])).length === 0;
  })()`));
  noErrors('sync sheet');
});

scenario('open file: leaf through a folder holding other vaults', async () => {
  await fresh();
  await settle();
  const folders = `document.querySelectorAll('.cab-folder')`;
  const click = (sel) => evalJs(`${sel}.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true }))`);
  await evalJs(`${cabinet}.pull(3)`); await wait(800);
  check('Writing shows a small copy of its file', await evalJs(`!!${folders}[3].querySelector('.fc--a')`));
  await click(`${folders}[3]`); await wait(700);
  check('tapping it opens the file with 4 papers', await evalJs(`document.querySelectorAll('.cab-file-paper').length === 4`));
  const drag = (from, to, step = 16) => evalJs(`(async()=>{ const st=document.querySelector('.cab-file-stack'); const r=st.getBoundingClientRect(); const pe=(t,x)=>st.dispatchEvent(new PointerEvent(t,{pointerType:'touch',clientX:r.left+r.width*x,clientY:r.top+r.height/2,bubbles:true,pointerId:4,isPrimary:true})); pe('pointerdown',${from}); for(let k=1;k<=6;k++){ pe('pointermove', ${from}+(${to}-${from})*k/6); await new Promise(r=>setTimeout(r,${step})); } pe('pointerup',${to}); })()`);
  const front = `document.querySelector('.cab-file-paper.is-front').dataset.k`;
  await drag(0.8, 0.2); await wait(500);
  check('drag left flips to the next paper', (await evalJs(front)) === '1');
  await drag(0.2, 0.8); await wait(600);
  check('drag right brings the previous back', (await evalJs(front)) === '0');
  await drag(0.5, 0.42, 90); await wait(500); // slow and short: not a flick
  check('a short drag snaps back', (await evalJs(front)) === '0');
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))`); await wait(500);
  check('ArrowRight flips', (await evalJs(front)) === '1');
  await click(`document.querySelector('.cab-file-paper.is-front')`); await wait(300);
  check('tapping the paper does not open it', await evalJs(`location.hash === '' && !!document.querySelector('.cab-file')`));
  await evalJs('history.back()'); await wait(700);
  check('Back closes the file, folder still up', await evalJs(`!document.querySelector('.cab-file') && ${cabinet}.physics.pulled === 3`));
  await click(`${folders}[3]`); await wait(700);
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))`); await wait(500);
  await evalJs(`(document.querySelector('.cab-file-paper.is-front .cab-file-open') || document.querySelector('.cab-file-ctrls .cab-file-open')).click()`);
  check('"Open Music" zooms into Music', await waitFor(`location.hash === '#/v/music' && !document.querySelector('.cab-zoom, .cab-file')`, 6000), await evalJs('location.hash'));
  await evalJs('history.back()');
  check('Back from the room lands in the open file, Music still on top', await waitFor(`location.hash === '' && !!document.querySelector('.cab-file') && document.querySelector('.cab-file-paper.is-front')?.dataset.k === '1' && !document.querySelector('.cab-zoom')`, 6000), await evalJs(`location.hash+' file:'+!!document.querySelector('.cab-file')+' front:'+document.querySelector('.cab-file-paper.is-front')?.dataset.k`));
  await wait(400);
  check('the front paper is visible again once the page has landed', await evalJs(`getComputedStyle(document.querySelector('.cab-file-paper.is-front')).visibility === 'visible' && getComputedStyle(document.querySelector('.cab-file')).opacity === '1'`));
  await evalJs('history.back()');
  check('then Back closes the file, folder still up', await waitFor(`!document.querySelector('.cab-file') && ${cabinet}.physics.pulled === 3`, 3000));
  noErrors('open file');
});

scenario('school: Canvas, Grades, Schedule, Degree Evaluation and Edit are papers in School\'s file', async () => {
  await fresh();
  await settle();
  await evalJs(`(async()=>{ const c=${cabinet}; const i=[...document.querySelectorAll('.cab-folder')].findIndex(e=>/School/.test(e.getAttribute('aria-label')||'')); c.pull(i); await new Promise(r=>setTimeout(r,800)); document.querySelectorAll('.cab-folder')[i].dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true,cancelable:true})); })()`);
  await wait(800);
  check('School opens as a file of 5 papers (Canvas, Grades, Schedule, Degree Evaluation, Edit)', await evalJs(`[...document.querySelectorAll('.cab-file-tab')].map(t=>t.textContent).join('|') === 'Canvas|Grades|Schedule|Degree Evaluation|Edit'`), await evalJs(`[...document.querySelectorAll('.cab-file-tab')].map(t=>t.textContent).join('|')`));
  await evalJs(`document.querySelectorAll('.cab-file-tab')[3].click()`); await wait(400);
  await evalJs(`(document.querySelector('.cab-file-paper.is-front .cab-file-open') || document.querySelector('.cab-file-ctrls .cab-file-open')).click()`);
  check('Open Degree Evaluation goes to that page', await waitFor(`location.hash === '#/v/unf' && document.body.dataset.theme === 'unf' && !!document.querySelector('.ud')`, 6000), await evalJs('location.hash'));
  check('a page shows only itself (no tabs to the other papers)', await evalJs(`!document.querySelector('.unf-tabs')`));
  noErrors('UNF folder');
});

scenario('unf edit: terms and courses, numbers, saved locally only', async () => {
  await fresh('#/v/unf/edit');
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
  await fresh('#/v/unf/edit');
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
  await fresh('#/v/unf/edit');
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
  await fresh('#/v/unf/edit');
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
  await fresh('#/v/unf/edit');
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

scenario('rooms: every room still renders on its own', async () => {
  await fresh();
  const rooms = { writing: 'writing', youtube: 'youtube', business: 'business', music: 'music', school: 'grades', 'unf-grades': 'unf', 'unf-schedule': 'unf', unf: 'unf', 'unf-edit': 'unf' };
  for (const [id, theme] of Object.entries(rooms)) {
    await evalJs(`location.hash = '#/v/${id}'`);
    const ok = await waitFor(`document.body.dataset.theme === '${theme}' && document.querySelector('#app').children.length > 0`, 5000);
    check(`${id} room renders (theme ${theme})`, ok);
    check(`${id}: no cabinet leftovers`, await evalJs(`!document.querySelector('.cab-zoom, .cab-stage')`));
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
