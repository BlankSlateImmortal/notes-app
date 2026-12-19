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
// --blink-settings: headless has no pointing device (hover: none); make it a laptop with a mouse (hover, fine pointer) like the real one
const proc = spawn('chromium', ['--headless=new', '--hide-scrollbars', '--no-first-run', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4', `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
  await send('Page.navigate', { url: 'about:blank' }); await wait(400); // closes the app's connections so the database deletes finish
  await open(BASE, opts); // the root first: a room's own address would be refused until the flags below are set
  if (opts.lies) await evalJs(`sessionStorage.setItem('vaults-lies-open', '1')`);
  if (hash) { await evalJs(`location.hash = ${JSON.stringify(hash.replace(/^#?/, ''))}`); }
  errors = [];
  await send('Page.reload'); await wait(1200); // a real load of the address, reading the flags
  await waitFor(`!!document.querySelector('.sk, .la, .d-drawer, [data-theme]')`, 8000);
}
async function waitFor(expr, ms = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await evalJs(expr).catch(() => false)) return true; await wait(100); }
  return false;
}
// The sky (stars plan): #/ is settled once no warp is under way.
const sk = `document.querySelector('.sk').__sk`;
const toSky = async () => { await waitFor(`!!document.querySelector('[data-act="sky"]')`, 6000); await evalJs(`document.querySelector('[data-act="sky"]').click()`); await wait(500); }; // #/ opens the last star's page; SKY is the way out to the sky
const settle = () => waitFor(`!!document.querySelector('.sk') && !!document.querySelector('.sk').__sk && !document.querySelector('.sk').__sk.warping`, 9000);

// ---- tiny test harness ----
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${detail}`}`); };
const scenarios = [];
const scenario = (name, fn) => scenarios.push([name, fn]);
const noErrors = (label) => check(`${label}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));

// ---- scenarios ----
scenario('fallback: animations off gives the plain drawer', async () => {
  await fresh();
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); await s.setSetting('animations', false); })()`);
  await open(BASE);
  await waitFor(`!!document.querySelector('.d-drawer')`, 6000);
  check('plain drawer is shown', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.sk, .la')`));
  check('its folders are plain links', await evalJs(`document.querySelectorAll('.d-drawer a').length >= 5`));
  await evalJs(`location.hash = '#/c/hobbies'`); await wait(800);
  check('a cabinet address falls back to the drawer too', await evalJs(`location.hash === '#/' && !!document.querySelector('.d-drawer') && !document.querySelector('.la')`), await evalJs('location.hash'));
  noErrors('plain drawer');
});

scenario('reduced motion: no space home', async () => {
  await fresh('', { reducedMotion: true });
  await wait(1500);
  check('plain drawer under reduced motion', await evalJs(`!!document.querySelector('.d-drawer') && !document.querySelector('.sk, .la, .cab-zoom')`));
  noErrors('reduced motion');
});

scenario('direct links: no animation, nothing waits', async () => {
  await fresh('#/v/youtube');
  check('room renders at once', await waitFor(`document.body.dataset.theme === 'youtube'`, 4000));
  check('no veil or portal', await evalJs(`!document.querySelector('.cab-zoom, .la-portal') && !window.__vaultsVeil`));
  await evalJs(`location.hash = '#/'`);
  check('coming back from a direct link: the sky, no veil', await settle() && await evalJs(`location.hash === '#/' && !document.querySelector('.cab-veil, .la')`));
  noErrors('direct links');
});

scenario('life: the core opens in the shared look (LF2), every page draws, entries save', async () => {
  await fresh('#/life', { lies: true }); // food, workout and money are in the private space (Section 4): open the lock first
  check('Life opens at once', await waitFor(`location.hash === '#/life' && document.body.dataset.theme === 'life' && !!document.querySelector('.lf')`, 6000), await evalJs('location.hash'));
  await wait(600);
  check('the header card carries the Life links, TODAY lit, ▣ on the private sections', await evalJs(`[...document.querySelectorAll('.ui-tc-act a')].map((a) => a.textContent).join('|') === '◂ SKY|TODAY|FOOD ▣|WORKOUT ▣|MONEY ▣|SKILLS|SKILLS + STATS|THE LOG' && document.querySelector('.ui-tc-act [aria-current]')?.textContent === 'TODAY'`));
  check('the typed line is hidden behind ⌕ until asked for', await evalJs(`document.querySelector('.s-pr').hidden && document.querySelector('[data-find]').getAttribute('aria-expanded') === 'false'`));
  await evalJs(`document.querySelector('[data-find]').click()`);
  check('⌕ opens it', await evalJs(`!document.querySelector('.s-pr').hidden && document.activeElement === document.querySelector('.s-input')`));
  await evalJs(`document.querySelector('.ui-tc-act a[href="#/life/301"]').click()`); await wait(400);
  check('a header link opens its section: MONEY lit, its six pages as tabs', await evalJs(`location.hash === '#/life/301' && document.querySelector('.ui-tc-act [aria-current]')?.textContent === 'MONEY ▣' && document.querySelectorAll('.lf-pages .lf-row').length === 6 && document.querySelector('.lf-pages .on span').textContent === '301'`));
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
  await evalJs(`${lf}.show('000', { quiet: true })`); await wait(200);
  check('Today shows the weight card with that weigh-in', await evalJs(`[...document.querySelectorAll('.lf-today button')].some((b) => /WEIGHT · P103/.test(b.textContent) && /180 LB · THIS MORNING/.test(b.textContent))`));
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
  await evalJs(`document.querySelector('.ui-tc-act a[href="#/"]').click()`);
  check('◀ goes back to the sky', await settle() && await evalJs(`location.hash === '#/' || location.hash === ''`));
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
  await fresh('#/v/youtube/desk');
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
  await fresh('#/v/youtube/desk');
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

scenario('sky controls: search, quick note, sound, sync', async () => {
  await fresh();
  await settle();
  await evalJs(`document.querySelector('[data-act=search]').click()`); await wait(300);
  check('SEARCH opens the search sheet', await evalJs(`document.querySelector('.d-page').classList.contains('is-searching') && document.activeElement === document.querySelector('#d-q')`));
  await evalJs(`document.querySelector('#d-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  check('Escape closes it', await evalJs(`!document.querySelector('.d-page').classList.contains('is-searching')`));
  const before = await evalJs(`document.querySelector('.sk-sound').getAttribute('aria-pressed')`);
  await evalJs(`document.querySelector('.sk-sound').click()`); await wait(300);
  check('SOUND switches', await evalJs(`document.querySelector('.sk-sound').getAttribute('aria-pressed')`) !== before);
  check('the sync tag says sync is off before it is set up', await evalJs(`document.querySelector('.sk-sync').classList.contains('sy-off')`));
  await evalJs(`document.querySelector('.sk-sync').click()`); await wait(500);
  check('the sync tag opens the sheet', await evalJs(`!!document.querySelector('.sy-sheet')`));
  check('no media options before sync is set up', await evalJs(`!document.querySelector('#sy-media')`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  // media sync (2.4): a stub song with sync not connected gives a plain message instead of a broken player
  const stubMsg = await evalJs(`(async()=>{ const db = await import('/js/db.js'); const s = await import('/js/store.js');
    await db.put('blobs', { id: 'stub1', noteId: 'n', kind: 'audio', name: 'Song', type: 'audio/mpeg', blob: null, remote: true, size: 2000000, duration: 100, createdAt: 1 });
    try { await s.blobURL('stub1'); return 'no error'; } catch (e) { return e.message; } })()`);
  check('a song kept only in the repo says plainly when sync is not connected', /sync is not connected/.test(stubMsg), stubMsg);
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); await s.setSetting('unf-sync', { repo: 'me/notes-data', token: 'x' }); })()`);
  await evalJs(`document.querySelector('.sk-sync').click()`); await wait(500);
  check('once connected the sheet offers the big-song setting with storage info', await evalJs(`document.querySelectorAll('#sy-media option').length === 3 && /Songs over 100 MB/.test(document.querySelector('.sy-sheet').textContent)`));
  await evalJs(`(()=>{ const m = document.querySelector('#sy-media'); m.value = 'lazy'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(400);
  check('choosing "fetch when first played" is remembered', await evalJs(`(async()=>{ const s = await import('/js/store.js'); return (await s.getSetting('media-mode', 'auto')) === 'lazy'; })()`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await wait(200);
  await evalJs(`document.querySelector('[data-act=note]').click()`);
  check('+ NOTE makes a note in Writing', await waitFor(`location.hash.startsWith('#/v/writing/')`, 4000), await evalJs('location.hash'));
  noErrors('sky controls');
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
  check('opens with nothing picked: no grades until a term and a level are chosen', await evalJs(`document.querySelector('#ug-out').hidden && document.querySelector('#ug-term').value === '' && document.querySelector('#ug-level').value === ''`));
  await evalJs(`(()=>{ const s=document.querySelector('#ug-term'); s.value='Spring 2021'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  check('a term alone is not enough', await evalJs(`document.querySelector('#ug-out').hidden`));
  await evalJs(`(()=>{ const s=document.querySelector('#ug-level'); s.value='Undergraduate'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  check('picking a term shows that term: its rows only, no Term column', await evalJs(`document.querySelector('#ug-term').value === 'Spring 2021' && [...document.querySelectorAll('#ug-body .ugc-subject')].map(t=>t.textContent).join('|') === 'DDD 2000, 0|EEE 2000, 0' && [...document.querySelectorAll('.ug-table thead th')].map(t=>t.textContent.trim()).join('|') === 'Subject|Course Title|Campus|Midterm Grade|Final Grade|Attempted Hours|Earned Hours|GPA Hours|Quality Points|CRN'`));
  check('the Primary Curriculum box sits beside the GPA Summary', await evalJs(`document.querySelectorAll('.ug-cur dt').length === 4`));
  await evalJs(`(()=>{ const s=document.querySelector('#ug-term'); s.value='*'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  check('All Terms: columns are in the UNF order, Term last', await evalJs(`[...document.querySelectorAll('.ug-table thead th')].map(t=>t.textContent.trim()).join('|') === 'Subject|Course Title|Campus|Midterm Grade|Final Grade|Attempted Hours|Earned Hours|GPA Hours|Quality Points|CRN|Term'`));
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
  check('a row that follows a B course shows the Met icon, a typed row shows its own state', await evalJs(`(()=>{ const rows=[...document.querySelectorAll('.ud-sec')[1].querySelectorAll('.ud-l')]; return rows[0].querySelector('svg').getAttribute('aria-label')==='Met' && rows[1].querySelector('svg').getAttribute('aria-label')==='Met' && rows[2].querySelector('svg').getAttribute('aria-label')==='Not met'; })()`));
  check('blocks start closed, under a Degree Works bar with PLANS', await evalJs(`!document.querySelector('.ud-sec.is-open') && getComputedStyle(document.querySelector('.ud-body')).display === 'none' && !!document.querySelector('.ud-nav a[href="#/v/unf/plans"]')`));
  await evalJs(`document.querySelectorAll('.ud-sh')[1].click()`);
  check('clicking a block heading opens its table with the linked course', await evalJs(`(()=>{ const b=document.querySelectorAll('.ud-sec')[1]; return b.classList.contains('is-open') && getComputedStyle(b.querySelector('.ud-body')).display === 'block' && b.querySelector('.ud-t').textContent.includes('AAA 1000'); })()`));
  await evalJs(`document.querySelector('[data-all]').click()`);
  check('with a block open the button reads Collapse all and closes them', await evalJs(`!document.querySelector('.ud-sec.is-open') && document.querySelector('[data-all]').textContent.trim() === 'Expand all'`));
  await evalJs(`document.querySelector('[data-all]').click()`);
  check('Expand all opens every block', await evalJs(`document.querySelectorAll('.ud-sec.is-open').length === document.querySelectorAll('.ud-sec').length`));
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
  check('menu bar and shelf are there', await evalJs(`document.querySelectorAll('.wo-menu').length === 4 && document.querySelectorAll('.wo-ico').length === 4`), await evalJs(`document.querySelectorAll('.wo-menu').length + ' ' + document.querySelectorAll('.wo-ico').length + ' ' + location.hash`));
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

scenario('watch list (W3): one list over TV + Movies; score, sort, filter, track, voice actors', async () => {
  await fresh('#/v/movies');
  check('Movies opens as the watch list, on the shared parts', await waitFor(`!!document.querySelector('.wd') && /WATCH LIST/.test(document.querySelector('#ui-shell .ui-tc-t')?.textContent || '')`, 5000));
  for (const [title, score] of [['Film A', '7.2'], ['Film B', '9.1']]) {
    await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=await s.createNote('movies',{title:${JSON.stringify(title)},meta:{kind:'watch',status:'plan',score:null,eps:0,format:'MOVIE'}}); location.hash='#/v/movies/'+n.id; })()`);
    await wait(900);
    await evalJs(`(()=>{ const r=document.querySelector('#wd-score'); r.value='${score}'; r.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await wait(800);
  }
  const order = `[...document.querySelectorAll('.wd-row .wd-t > b')].map((e)=>e.textContent).join('|')`;
  check('the list ranks by score', await waitFor(`${order} === 'Film B|Film A'`, 3000), await evalJs(order));
  check('mean score shows one decimal', await evalJs(`/8\\.[12]/.test(document.querySelector('#wd-stats').textContent) && /DAYS WATCHED/.test(document.querySelector('#wd-stats').textContent)`));
  await evalJs(`(()=>{ const s=document.querySelector('#wd-status'); s.value='completed'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`); await wait(900);
  const m = JSON.parse(await evalJs(`(async()=>{ const s=await import('/js/store.js'); const n=(await s.listNotes('movies')).find((x)=>x.title==='Film B'); return JSON.stringify(n.meta); })()`));
  check('completing a title sets the finish date', m.status === 'completed' && /^\d{4}-\d\d-\d\d$/.test(m.finished || ''), JSON.stringify(m));
  await evalJs(`(async()=>{ const s=await import('/js/store.js');
    await s.createNote('tv',{title:'Cowboy Bebop',meta:{kind:'watch',source:{site:'anime',id:1},status:'watching',score:9.4,eps:3,epsTotal:26,chars:[{name:'Spike Spiegel',role:'MAIN',ja:'Kōichi Yamadera',en:'Steve Blum'}]}});
    await s.createNote('tv',{title:'Frieren',meta:{kind:'watch',source:{site:'anime',id:2},status:'plan',score:null,eps:0,epsTotal:28,chars:[{name:'Lügner',role:'SUPPORTING',ja:'Kōichi Yamadera'}]}}); })()`);
  check('TV titles join the same list', await waitFor(`${order}.startsWith('Cowboy Bebop|Film B|Film A')`, 4000), await evalJs(order));
  await evalJs(`document.querySelector('[data-type="ANIME"]').click()`);
  check('ANIME shows only the anime', await waitFor(`${order} === 'Cowboy Bebop|Frieren'`, 3000), await evalJs(order));
  await evalJs(`document.querySelector('.wd-row').click()`); await wait(700);
  await evalJs(`document.querySelector('[data-ep="1"]').click()`); await wait(700);
  check('+1 adds an episode', await waitFor(`/4 \\/ 26/.test(document.querySelector('#wd-eps')?.textContent || '')`, 3000));
  await evalJs(`document.querySelector('[data-va-person="Kōichi Yamadera"]').click()`);
  check('tapping a voice actor lists their roles across the list', await waitFor(`/2 ROLES IN YOUR LIST/.test(document.querySelector('.wd-roles')?.textContent || '') && /LÜGNER/.test(document.querySelector('.wd-roles').textContent)`, 3000));
  noErrors('watch list');
});

scenario('school: hidden; 5 taps on the sky caption, a code, the private space, its room, hidden again once you leave', async () => {
  await fresh();
  await settle(); await toSky();
  check('School is not on the sky', await evalJs(`![...document.querySelectorAll('.sk-star')].some((b) => b.dataset.id === 'school')`));
  const type = (v) => evalJs(`(()=>{ const i=document.querySelector('.lies-in'); i.value=${JSON.stringify(v)}; i.form.requestSubmit(); })()`);
  await evalJs(`(async()=>{ const b=document.querySelector('.sk-brand'); for (let i=0;i<5;i++){ b.click(); await new Promise(r=>setTimeout(r,80)); } })()`); await wait(500);
  check('5 taps on the caption ask to set a code', await evalJs(`!!document.querySelector('.lies-prompt') && /SET A CODE/.test(document.querySelector('.lies-k').textContent)`));
  await type('made-up-test-code'); await wait(250);
  check('it asks again to confirm', await evalJs(`/AGAIN/.test(document.querySelector('.lies-k').textContent)`));
  await type('made-up-test-code');
  check('the code flies dark into the private space (no beam, no title card)', await waitFor(`!!document.querySelector('.stealth')`, 3000));
  check('it lands in the private space', await waitFor(`location.hash === '#/private' && !!document.querySelector('.pv-tc')`, 6000), await evalJs('location.hash'));
  const stored = await evalJs(`(async()=>{ const s = await import('/js/store.js'); return JSON.stringify(await s.getSetting('lies-lock', null)); })()`);
  check('only a salted hash is kept, never the code', !stored.includes('made-up-test-code') && /"salt"/.test(stored));
  check('the doorway links every School page', await evalJs(`['#/v/school','#/v/unf-grades','#/v/unf-schedule','#/v/unf','#/v/unf-edit'].every((h) => document.querySelector('.pv-row.link[href="' + h + '"]'))`));
  await evalJs(`document.querySelector('.pv-row.link[href="#/v/unf"]').click()`);
  check('Degree Works opens from the doorway, lock still open', await waitFor(`location.hash === '#/v/unf'`, 6000), await evalJs('location.hash'));
  await evalJs(`location.hash = '#/private'`);
  check('back to the doorway', await waitFor(`!!document.querySelector('.pv-wing[href="#/v/mywings"]')`, 6000), await evalJs('location.hash'));
  await evalJs(`document.querySelector('.pv-wing[href="#/v/mywings"]').click()`);
  check('the School wing opens the myWings home page', await waitFor(`location.hash === '#/v/mywings' && document.body.dataset.theme === 'mywings'`, 6000), await evalJs('location.hash'));
  await evalJs(`location.hash = '#/'`);
  await settle(); await wait(600);
  check('back on the sky, School is hidden again', await evalJs(`![...document.querySelectorAll('.sk-star')].some((b) => b.dataset.id === 'school')`));
  await evalJs(`location.hash = '#/v/school'`); await wait(900);
  check('…and its address needs the code again', await evalJs(`location.hash === '#/'`), await evalJs('location.hash'));
  noErrors('school');
});

scenario('school: myWings home page, details from the private file, tiles open the School pages', async () => {
  await fresh('#/v/mywings', { lies: true });
  check('myWings opens inside School (theme mywings)', await waitFor(`document.body.dataset.theme === 'mywings' && !!document.querySelector('#mw-stage')`, 6000), await evalJs('location.hash'));
  check('with no file yet it says where the details come from, pictures are blank boxes', await evalJs(`!!document.querySelector('.mw-need') && !document.querySelector('#mw img') && document.querySelectorAll('.mw-ph').length > 10 && document.querySelectorAll('#mw .mw-svg svg, #mw .mw-sic svg').length > 30`));
  await evalJs(`(async()=>{ const m = await import('/js/mywings.js'); await m.keepMyWings({ updatedAt: '2026-12-09T00:00:00Z', bill: { rows: [['Tuition:', '$1.00']], total: '$1.00', note: 'not including aid' }, advisor: { name: 'Test Advisor', title: 'Academic Advisor', ext: '0000' }, account: { name: 'Test Student' }, mail: [['Someone', 'Hello']], docs: ['a.docx'], calendar: { when: 'in a day', title: 'Test event', at: 'Tomorrow' }, img: { logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', bad: 'https://example.com/x.png' } }); })()`);
  await send('Page.reload'); await wait(1200);
  check('the details show, the note is gone', await waitFor(`!!document.querySelector('#mw-stage') && document.querySelector('#mw-stage').textContent.includes('Test Advisor') && document.querySelector('#mw-stage').textContent.includes('$1.00') && !document.querySelector('.mw-need')`, 6000));
  check('only data: pictures are kept', await evalJs(`document.querySelectorAll('#mw img').length === 1 && document.querySelector('#mw img').src.startsWith('data:')`));
  check('the page is scaled to the window', await evalJs(`/scale\\(/.test(document.querySelector('#mw-stage').style.transform)`));
  check('tiles link to the School pages', await evalJs(`['#/v/school', '#/v/unf', '#/v/unf-schedule', '#/v/mywings/student'].every((h) => document.querySelector('#mw a[href="' + h + '"]'))`));
  await evalJs(`document.querySelector('#mw a[href="#/v/mywings/student"]').click()`);
  check('Student in the side menu opens Student Resources, same side menu, no second header', await waitFor(`location.hash === '#/v/mywings/student' && !!document.querySelector('.st .st-head') && !!document.querySelector('#mw .mw-side') && document.querySelectorAll('.st-tile').length === 10 && document.querySelectorAll('.st-tab').length === 4`, 6000), await evalJs('location.hash'));
  check('the Advising tab lists the eight offices and FloridaShines', await evalJs(`document.querySelectorAll('.st-list > div').length === 8 && document.querySelector('.st-body').textContent.includes('FloridaShines')`));
  check('the page fills the width and scrolls instead of shrinking', await evalJs(`(() => { const mw = document.querySelector('#mw'), r = document.querySelector('#mw-stage').getBoundingClientRect(); return Math.abs(r.width - mw.clientWidth) < 2 && mw.scrollHeight >= r.height - 1; })()`));
  check('My Grades and My Degree Evaluation open the School pages', await evalJs(`['#/v/unf-grades', '#/v/unf'].every((h) => document.querySelector('.st a[href="' + h + '"]'))`));
  await evalJs(`document.querySelector('.st a[href="#/v/mywings/student/schedule"]').click()`);
  check('the Schedule tab shows the week inside the tab, same page around it', await waitFor(`location.hash === '#/v/mywings/student/schedule' && !!document.querySelector('.st-sch .mws .mws-week') && document.querySelectorAll('.st-sch .mws-h').length === 5 && document.querySelector('.st-tab.on')?.textContent.trim() === 'My Schedule' && !!document.querySelector('.st-head') && !document.querySelector('.st-list')`, 6000), await evalJs('location.hash'));
  check('the page grows to fit the schedule', await evalJs(`(() => { const b = document.querySelector('.st-sch'), st = document.querySelector('#mw-stage'); return parseFloat(st.style.height) >= b.offsetTop + b.offsetHeight; })()`));
  await evalJs(`document.querySelector('.st a[href="#/v/mywings/student"]').click()`);
  check('the Advising tab goes back to the advising list', await waitFor(`location.hash === '#/v/mywings/student' && !!document.querySelector('.st-list')`, 6000), await evalJs('location.hash'));
  await evalJs(`document.querySelector('.st-crumb a').click()`);
  check('Home in the breadcrumb goes back to the myWings home', await waitFor(`location.hash === '#/v/mywings' && !!document.querySelector('.mw-qlh')`, 6000), await evalJs('location.hash'));
  await evalJs(`document.querySelector('#mw-stage a.mw-billt[href="#/v/mywings/bill"]').click()`);
  check('the My Bill tile opens the billing Overview: its own menu, no myWings side menu, the balance from the file', await waitFor(`location.hash === '#/v/mywings/bill' && !!document.querySelector('.mb-ov') && !document.querySelector('.mw-side') && document.querySelectorAll('.mb-nav > *').length === 6 && document.querySelector('.mb-sumrow').textContent.includes('$1.00') && !!document.querySelector('.mb-note')`, 6000), await evalJs('location.hash'));
  await evalJs(`document.querySelector('.mb-nav a[href="#/v/mywings/bill/account"]').click()`);
  check('My Account shows the name and initials from the file, display only (no fields to type card or bank details)', await waitFor(`location.hash === '#/v/mywings/bill/account' && document.querySelector('.mb-apic')?.textContent === 'TS' && document.querySelector('.mb-name').textContent === 'Test Student' && document.querySelectorAll('.mb-box').length === 6 && !document.querySelector('.mb input, .mb form')`, 6000), await evalJs('location.hash'));
  check('My Account fills the width and scrolls; the menu stays on screen', await evalJs(`(() => { const mw = document.querySelector('#mw'), r = document.querySelector('#mb-stage').getBoundingClientRect(); mw.scrollTop = 99999; const nav = document.querySelector('#mb-side').getBoundingClientRect(); return Math.abs(r.width - mw.clientWidth) < 2 && mw.scrollTop > 0 && nav.top === 0; })()`));
  await evalJs(`document.querySelector('.mb-nav a[href="#/v/mywings"]').click()`);
  check('Sign Out goes back to the myWings home', await waitFor(`location.hash === '#/v/mywings' && !!document.querySelector('.mw-qlh')`, 6000), await evalJs('location.hash'));
  await evalJs(`document.querySelector('#mw-stage a[href="#/v/unf"]').click()`);
  check('Degree Works opens from the advisor tile, lock still open', await waitFor(`location.hash === '#/v/unf' && document.body.dataset.theme === 'unf'`, 6000), await evalJs('location.hash'));
  noErrors('mywings');
});

scenario('checklist: tasks away from the computer; add, tick, reword, delete, kept after a reload', async () => {
  await fresh();
  await settle();
  await evalJs(`document.querySelector('[data-act=tasks]').click()`);
  check('TASKS opens the checklist, even with a session that names nothing for it', await waitFor(`!!document.querySelector('.tk #tk-in')`, 3000));
  const add = (t) => evalJs(`(()=>{ const i=document.querySelector('#tk-in'); i.value=${JSON.stringify(t)}; i.form.requestSubmit(); })()`);
  await add('Clean the car'); await wait(250); await add('Rake the leaves'); await wait(250); await add('clean the CAR'); await wait(250);
  check('two tasks listed, the duplicate refused', await evalJs(`document.querySelectorAll('.tk-list:not(.tk-done) .tk-row').length === 2`));
  await evalJs(`document.querySelector('.tk-row [data-act=tick]').click()`); await wait(300);
  check('ticking moves it to done', await evalJs(`document.querySelectorAll('.tk-list:not(.tk-done) .tk-row').length === 1 && /1 OPEN · 1 DONE TODAY/.test(document.querySelector('.tk-foot').textContent)`));
  await evalJs(`document.querySelector('[data-act=toggle]').click()`); await wait(200);
  check('the done list shows when and can be cleared', await evalJs(`/TODAY/.test(document.querySelector('.tk-done').textContent)`));
  await evalJs(`document.querySelector('[data-act=clear]').click()`); await wait(300);
  check('clearing done leaves the open one', await evalJs(`document.querySelectorAll('.tk-row').length === 1 && /Rake the leaves/.test(document.querySelector('.tk-t').textContent)`));
  await send('Page.reload'); await wait(1500);
  await evalJs(`document.querySelector('[data-act=tasks]').click()`); await waitFor(`!!document.querySelector('.tk')`, 3000);
  check('it is still there after a reload', await evalJs(`document.querySelectorAll('.tk-row').length === 1 && /Rake the leaves/.test(document.querySelector('.tk-t').textContent)`));
  await evalJs(`document.querySelector('[data-act=del]').click()`); await wait(300);
  check('delete empties it', await evalJs(`!!document.querySelector('.tk-empty')`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  check('Escape closes it', await waitFor(`!document.querySelector('.tk')`, 2000));
  noErrors('checklist');
});

scenario('goals: the bar adds, ticks and drops today\'s goals, and keeps them after a reload', async () => {
  await fresh();
  check('the bar is there with a quiet prompt and nothing is sealed', await waitFor(`!!document.querySelector('.gb') && /SET TODAY/.test(document.querySelector('.gb').textContent) && document.querySelectorAll('.sk-star.sealed').length === 0`, 6000));
  await evalJs(`document.querySelector('.gb [data-open]').click()`);
  check('+ opens a field', await waitFor(`!!document.querySelector('.gb-in')`, 2000));
  const addLine = (t) => evalJs(`(()=>{ const i=document.querySelector('.gb-in'); i.value=${JSON.stringify(t)}; document.querySelector('.gb [data-add]').requestSubmit(); })()`);
  await addLine('Script the Anovelty video'); await wait(300);
  await addLine('Edit the door gag'); await wait(300);
  check('two goals are chips, with 0 OF 2', await evalJs(`document.querySelectorAll('.gb-chip').length === 2 && /0 OF 2/.test(document.querySelector('.gb').textContent)`));
  await evalJs(`document.querySelector('.gb-tick').click()`); await wait(300);
  check('ticking one makes it done (1 OF 2)', await evalJs(`document.querySelector('.gb-chip').classList.contains('done') && /1 OF 2/.test(document.querySelector('.gb').textContent)`));
  await evalJs(`document.querySelectorAll('.gb-x')[1].click()`); await wait(300);
  check('× drops a goal', await evalJs(`document.querySelectorAll('.gb-chip').length === 1`));
  await send('Page.reload'); await wait(1500);
  await waitFor(`!!document.querySelector('.gb-chip')`, 6000);
  check('the goal is still there after a reload, and still done', await evalJs(`document.querySelectorAll('.gb-chip').length === 1 && document.querySelector('.gb-chip').classList.contains('done')`));
  await evalJs(`location.hash = '#/v/youtube'`);
  check('the bar stays on a room, which opens (nothing is sealed)', await waitFor(`document.body.dataset.theme === 'youtube' && !!document.querySelector('.gb')`, 6000));
  noErrors('goals');
});

scenario('phone: the tools are icons with a more menu', async () => {
  await fresh('', { width: 390, height: 844 });
  await waitFor(`!!document.querySelector('.sk') && !!document.querySelector('.sk-tools')`, 6000);
  check('a star\'s own page keeps the tools on a phone', await evalJs(`[...document.querySelectorAll('.sk-tools > .sk-btn')].filter((b)=>b.getBoundingClientRect().width>0).length >= 4`));
  await toSky();
  check('on the sky the tools are icon-only squares with a ⋯ for the rest', await evalJs(`(()=>{ const vis=[...document.querySelectorAll('.sk-tools > .sk-btn')].filter((b)=>b.getBoundingClientRect().width>0); return vis.length === 5 && vis.every((b)=>b.getBoundingClientRect().width <= 60); })()`));
  await evalJs(`document.querySelector('[data-act=more]').click()`); await wait(200);
  check('⋯ shows ORBIT and SOUND', await evalJs(`[...document.querySelectorAll('.sk-sec')].filter((b)=>b.getBoundingClientRect().width>0).length === 2`));
  check('the goals bar fits the width', await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('.gb').getBoundingClientRect().width <= window.innerWidth + 1`));
  noErrors('phone');
});

scenario('goals bar + stopwatch: tucked away until the pointer nears the bottom', async () => {
  await fresh();
  await waitFor(`!!document.querySelector('.gb') && !!document.querySelector('.sw [data-open]')`, 6000);
  const mouse = await evalJs(`matchMedia('(hover: hover) and (pointer: fine)').matches`);
  check('this browser counts as a laptop with a mouse', mouse);
  const tucked = `(()=>{ const g=document.querySelector('.gb').getBoundingClientRect(), s=document.querySelector('.sw').getBoundingClientRect(); return g.top >= innerHeight - 1 && s.top >= innerHeight - 1; })()`;
  const shown = `(()=>{ const g=document.querySelector('.gb').getBoundingClientRect(), s=document.querySelector('.sw').getBoundingClientRect(); return g.bottom <= innerHeight + 1 && g.top < innerHeight - 40 && s.bottom <= innerHeight - 44; })()`;
  const move = (y) => evalJs(`document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 400, clientY: ${y} }))`);
  await move(200); await wait(700);
  check('with the pointer up the page, both are below the screen', await evalJs(tucked));
  await move(`innerHeight - 10`); await wait(500);
  check('pointer at the bottom edge: both slide up', await evalJs(shown));
  await evalJs(`document.querySelector('.sw [data-open]').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 400, clientY: 300 }))`); await wait(700);
  check('pointer over the stopwatch keeps them up', await evalJs(shown));
  await move(200); await wait(700);
  check('pointer back up the page: tucked away again', await evalJs(tucked));
  await evalJs(`document.querySelector('.gb [data-open]').click()`); await waitFor(`!!document.querySelector('.gb-in')`, 2000);
  await evalJs(`document.querySelector('.gb-in').focus()`); await move(200); await wait(700);
  check('typing a goal keeps the bar up', await evalJs(`document.querySelector('.gb').getBoundingClientRect().bottom <= innerHeight + 1 && document.querySelector('.gb').getBoundingClientRect().top < innerHeight - 40`));
  check('the page no longer reserves space for the bar', await evalJs(`getComputedStyle(document.getElementById('app')).paddingBottom === '0px'`));
  noErrors('peek');
});

scenario('sky: stars, warp, a star\'s system, items and their cabinets', async () => {
  await fresh();
  check('the sky mounts and settles', await settle());
  check('#/ opens a star\'s own page: YouTube, three cabinets', await waitFor(`document.querySelectorAll('.pg-cab').length === 3 && document.querySelector('.pg-s.on')?.textContent === 'YOUTUBE'`, 6000), await evalJs(`document.querySelector('.sk').className`));
  await toSky();
  check('six stars, School not among them', await evalJs(`[...document.querySelectorAll('.sk-star')].map((b) => b.dataset.id).sort().join()`) === 'business,hobbies,life,music,writing,youtube');
  await evalJs(`${sk}.fire('writing')`);
  check('a warp starts', await waitFor(`${sk}.warping`, 1500));
  await wait(900);
  check('a second press skips it and lands in the star\'s system', await evalJs(`(${sk}.skip(), true)`) && await waitFor(`${sk}.mode === 'system' && ${sk}.cur === 'writing'`, 4000), await evalJs(`${sk}.mode + ' ' + ${sk}.cur`));
  check('Writing lands on its own page with its cabinets', await waitFor(`document.querySelector('.pg-s.on')?.textContent === 'WRITING' && [...document.querySelectorAll('.pg-nm')].map((n) => n.textContent).join() .includes('STORIES')`, 4000));
  await evalJs(`document.querySelector('[data-fly="youtube"]').click()`);
  check('the star switcher flies to YouTube', await waitFor(`${sk}.warping || ${sk}.cur === 'youtube'`, 3000));
  await evalJs(`${sk}.skip()`);
  check('YouTube\'s page lists its cabinets', await waitFor(`${sk}.mode === 'system' && ${sk}.cur === 'youtube' && /SCRIBBLES/.test(document.querySelector('.pg-scene').textContent) && /ANOVELTY/.test(document.querySelector('.pg-scene').textContent)`, 8000), await evalJs(`${sk}.mode + ' ' + ${sk}.cur + ' | ' + (document.querySelector('.pg-scene')?.textContent || 'no scene').slice(0, 160)`));
  const id = await evalJs(`(async()=>{ const s = await import('/js/store.js'); const n = await s.createNote('youtube', { title: 'The door gag', meta: { stage: 'script', channel: 'Scribbles' } }); return n.id; })()`);
  await evalJs(`location.hash = '#/m/youtube/cab/Scribbles'`);
  check('a cabinet\'s drawer has four folders', await waitFor(`document.querySelectorAll('.la-fold').length === 4`, 6000), await evalJs(`document.querySelectorAll('.la-fold').length`));
  check('its folders are the videos in its slots, then + NEW VIDEO', await evalJs(`(() => { const names = [...document.querySelectorAll('.la-fold')].map((b) => b.getAttribute('aria-label')).join(' | '); return /door gag/i.test(names) && /NEW VIDEO/.test(names); })()`), await evalJs(`[...document.querySelectorAll('.la-fold')].map((b) => b.getAttribute('aria-label')).join(' | ')`));
  await evalJs(`location.hash = '#/m/youtube/${id}'`);
  check('an old one-video drawer address opens the video\'s own page', await waitFor(`location.hash === '#/v/youtube/${id}/video' && !!document.querySelector('.yv-rail')`, 6000), await evalJs('location.hash'));
  await evalJs(`location.hash = '#/v/youtube/${id}/canvas'`);
  check('the Canvas part starts a canvas for that video', await waitFor(`!!document.querySelector('[data-act=startcv]')`, 5000));
  await evalJs(`document.querySelector('[data-act=startcv]').click()`);
  check('…which mounts and counts its frames', await waitFor(`!!document.querySelector('#yv-cv .cv-port') && /NO FRAMES YET/.test(document.querySelector('#yv-cvprog').textContent)`, 5000));
  await evalJs(`location.hash = '#/'`);
  check('home is the sky again', await settle());
  // a star opened by its address (back from a moon, a reload, a link), then left for the sky, must not go black
  await evalJs(`location.hash = '#/s/youtube'`);
  check('a star opened by address shows its system', await waitFor(`${sk}.mode === 'system' && getComputedStyle(document.querySelector('.sk')).opacity === '1'`, 5000));
  await evalJs(`document.querySelector('[data-act="sky"]').click()`);
  await wait(500);
  check('leaving it for the sky keeps the sky visible (no black screen)', await evalJs(`${sk}.mode === 'sky' && getComputedStyle(document.querySelector('.sk')).opacity === '1'`), await evalJs(`getComputedStyle(document.querySelector('.sk')).opacity`));
  noErrors('sky');
});

scenario('youtube star: cabinets as rings, a plate, four slots, unfiled, the shelf, this week, the weekly numbers', async () => {
  await fresh('#/s/youtube');
  check('the star page draws three cabinets and the star switcher', await waitFor(`document.querySelectorAll('.pg-cab').length === 3 && document.querySelectorAll('.pg-s').length === 7`, 8000));
  const day = (n) => `(()=>{ const x = new Date(Date.now() + (${n}) * 864e5); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); })()`;
  const ids = await evalJs(`(async()=>{ const s = await import('/js/store.js'); const out = {};
    const w = (n) => Array.from({ length: n }, () => 'word').join(' ');
    for (const [k, t, meta, text] of [['a', 'Door gag', { channel: 'Scribbles', stage: 'script' }, w(500)], ['b', 'Chair bit', { channel: 'Scribbles', stage: 'idea' }, ''], ['c', 'Horror shorts', { channel: 'Scribbles', stage: 'edit' }, w(900)], ['d', 'Hallway', { channel: 'Scribbles', stage: 'idea' }, ''], ['p', 'Old one', { channel: 'Scribbles', stage: 'posted' }, w(300)], ['z', 'Loose thing', { cab: '' }, '']]) out[k] = (await s.createNote('youtube', { title: t, text, meta })).id;
    return out; })()`);
  check('Scribbles shows four of four slots', await waitFor(`/4 OF 4 IN PROGRESS/.test(document.querySelector('.pg-cab[data-cab="Scribbles"]').textContent)`, 5000), await evalJs(`document.querySelector('.pg-cab[data-cab="Scribbles"]')?.textContent`));
  await evalJs(`document.querySelector('.pg-cab[data-cab="Scribbles"]').click()`);
  check('the plate lists what is inside and says FULL (no new-title box)', await waitFor(`document.querySelectorAll('.pg-plate .pg-row').length === 4 && /FULL/.test(document.querySelector('.pg-plate').textContent) && !document.querySelector('.pg-plate .pg-new')`, 4000));
  check('the posted video is shelved, not in the ring', await evalJs(`!/Old one/.test(document.querySelector('.pg-plate .pg-list').textContent)`));
  check('four stage circles show', await evalJs(`document.querySelectorAll('.pg-plate .pg-circles .pg-c').length === 4`));
  check('Unfiled holds the loose one', await evalJs(`/1/.test(document.querySelector('.pg-unf').textContent)`));
  // circles: clicking one saves it on the video, and four done moves it to READY
  await evalJs(`document.querySelector('.pg-row[data-row="${ids.b}"]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`);
  await evalJs(`document.querySelectorAll('.pg-plate .pg-c')[2].click()`); await wait(700);
  const st = await evalJs(`(async()=>{ const s = await import('/js/store.js'); return (await s.getNote('${ids.b}')).meta.st; })()`);
  check('a circle click is saved on the video', !!st && st.c === 1, JSON.stringify(st));
  // a new cabinet
  await evalJs(`document.querySelector('[data-act="newcab"]').click()`);
  check('+ CABINET asks for a name in a small box', await waitFor(`!!document.querySelector('.pg-ask input')`, 2000));
  await evalJs(`(()=>{ const i = document.querySelector('.pg-ask input'); i.value = 'Reviews'; i.form.requestSubmit(); })()`);
  check('the new cabinet appears and is picked', await waitFor(`document.querySelectorAll('.pg-cab').length === 4 && document.querySelector('.pg-cab.on')?.dataset.cab === 'Reviews'`, 4000));
  check('it is empty with room for a video', await evalJs(`document.querySelector('.pg-new') && !document.querySelector('.pg-new').hidden`));
  await evalJs(`document.querySelector('[data-act="newcab"]').click()`);
  await evalJs(`(()=>{ const i = document.querySelector('.pg-ask input'); i.value = 'scribbles'; i.form.requestSubmit(); })()`);
  check('a name already used is refused in plain words', await waitFor(`/already a cabinet/.test(document.querySelector('.pg-plate').textContent)`, 3000), await evalJs(`document.querySelector('.pg-plate').textContent.slice(0, 120)`));
  // move one into Reviews, then delete Reviews: it goes to Unfiled and nothing is lost
  await evalJs(`document.querySelector('.pg-cab[data-cab="Scribbles"]').click()`);
  await waitFor(`document.querySelectorAll('.pg-plate .pg-row').length === 4`, 3000);
  await evalJs(`(()=>{ const s = document.querySelector('[data-mv="${ids.d}"]'); s.value = 'Reviews'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('MOVE files a video into another cabinet', await waitFor(`document.querySelectorAll('.pg-plate .pg-row').length === 3 && !document.querySelector('.pg-new').hidden`, 4000));
  await evalJs(`document.querySelector('.pg-cab[data-cab="Reviews"]').click()`); await wait(300);
  await evalJs(`document.querySelector('[data-act="delete"]').click()`);
  check('DELETE asks once more first', await evalJs(`/SURE/.test(document.querySelector('[data-act="delete"]').textContent)`));
  await evalJs(`document.querySelector('[data-act="delete"]').click()`);
  check('deleting a cabinet sends its videos to Unfiled', await waitFor(`document.querySelectorAll('.pg-cab').length === 3 && /2/.test(document.querySelector('.pg-unf').textContent)`, 4000), await evalJs(`document.querySelector('.pg-unf').textContent`));
  // the shelf and the weekly numbers
  await evalJs(`document.querySelector('[data-act="shelf"]').click()`);
  check('the centre star opens the shelf with the posted video', await waitFor(`/THE SHELF/.test(document.querySelector('.pg-plate').textContent) && /Old one/.test(document.querySelector('.pg-plate').textContent)`, 3000));
  check('the shelf shows monetisation progress for Anovelty', await evalJs(`/ANOVELTY/.test(document.querySelector('.pg-plate').textContent) && /WATCH HOURS/.test(document.querySelector('.pg-plate').textContent)`));
  await evalJs(`[...document.querySelectorAll('.pg-b')].find((b) => /NUMBERS/.test(b.textContent)).click()`);
  check('the numbers form lists the posted video and the channels', await waitFor(`document.querySelectorAll('.pg-stats fieldset').length >= 2 && /Old one/.test(document.querySelector('.pg-stats').textContent)`, 3000));
  await evalJs(`(()=>{ const f = document.querySelector('.pg-stats'); f.querySelector('input[name="0|views"]').value = '1234'; f.requestSubmit(); })()`);
  check('saving puts the numbers on the shelf row', await waitFor(`/1\\.2K VIEWS/.test(document.querySelector('.pg-plate').textContent)`, 4000), await evalJs(`document.querySelector('.pg-plate').textContent.slice(0, 200)`));
  const ev = await evalJs(`import('/js/event-store.js').then(async (m) => (await m.allEvents()).filter((e) => e.kind === 'stat').length)`);
  check('each number is one stat event', ev === 1, String(ev));
  // the planner: a post date puts the video on this week's board
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); const n = await s.getNote('${ids.a}'); n.meta = { ...n.meta, postDate: ${day(2)} }; await s.saveNote(n); })()`);
  check('a video with a post date shows on the week board', await waitFor(`[...document.querySelectorAll('.pg-week .pg-it')].some((b) => /door gag/i.test(b.textContent))`, 4000));
  check('it gets its own lane with LIVE on its post date', await waitFor(`[...document.querySelectorAll('.pg-week .pg-blk.k-post')].some((b) => b.textContent === 'LIVE')`, 4000), await evalJs(`document.querySelector('.pg-lanes')?.innerText.replace(/\\s+/g,' ')`));
  check('the capacity check and the priority line show', await evalJs(`/DAYS? OF WORK BOOKED/.test(document.querySelector('.pg-capc').textContent) && /DOOR GAG/.test(document.querySelector('.pg-prio').textContent)`), await evalJs(`document.querySelector('.pg-prio')?.textContent`));
  check('the cabinet says how many are in progress and posted', await evalJs(`[...document.querySelectorAll('.pg-cs')].some((x) => /IN PROGRESS · \\d+ POSTED/.test(x.textContent))`));
  check('a ROOM button leads to the YouTube room', await evalJs(`/ROOM · \\d+ POSTED/.test(document.querySelector('.pg-room')?.textContent || '')`));
  check('Sunday is a rest day on the board', await evalJs(`!!document.querySelector('.pg-week .pg-blk.k-rest')`));
  // opening a video from the plate goes to its cabinet
  await evalJs(`document.querySelector('.pg-cab[data-cab="Scribbles"]').click()`); await wait(300);
  await evalJs(`document.querySelector('[data-open="${ids.a}"]').click()`);
  check('a row opens that video\'s own page (board Y3)', await waitFor(`location.hash === '#/v/youtube/${ids.a}/video'`, 4000), await evalJs('location.hash'));
  check('the video page shows the side with cabinet, format and goes-live date', await waitFor(`!!document.querySelector('[data-f="cab"]') && !!document.querySelector('[data-f="postDate"]') && !!document.querySelector('[data-f="format"]')`, 6000));
  check('the deadlines are worked back from the post date', await evalJs(`/DEADLINES/.test(document.querySelector('#yv-side').textContent) && !/SET A GOES-LIVE DATE AND/.test(document.querySelector('#yv-side').textContent)`));
  await evalJs(`location.hash = '#/v/youtube/desk'`);
  check('the desk strip still has the new stages', await waitFor(`['READY', 'SCHEDULED', 'LIVE'].every((t) => [...document.querySelectorAll('.yt-stg-h span:first-child')].some((s) => s.textContent === t))`, 5000));
  noErrors('youtube star');
});

scenario('rooms: every room still renders on its own', async () => {
  await fresh();
  const rooms = { writing: 'writing', youtube: 'youtube', business: 'business', music: 'music', school: 'grades', 'unf-grades': 'unf', 'unf-schedule': 'unf', unf: 'unf', 'unf-edit': 'unf' };
  for (const [id, theme] of Object.entries(rooms)) {
    if (['school', 'unf-grades', 'unf-schedule', 'unf', 'unf-edit'].includes(id)) await evalJs(`sessionStorage.setItem('vaults-lies-open', '1')`);
    await evalJs(`location.hash = '#/v/${id}'`);
    const ok = await waitFor(`document.body.dataset.theme === '${theme}' && document.querySelector('#app').children.length > 0`, 5000);
    check(`${id} room renders (theme ${theme})`, ok, ok ? '' : `${await evalJs('location.hash')} theme=${await evalJs('document.body.dataset.theme')} ${await evalJs(`(document.querySelector('#app')||document.body).innerText.slice(0,80)`)}`);
    check(`${id}: no cabinet leftovers`, await evalJs(`!document.querySelector('.cab-zoom, .cab-stage, .la, .la-portal')`));
  }
  noErrors('rooms');
});

scenario('time: the stopwatch saves events; manual time; auto timing counts a room visit', async () => {
  await fresh('#/v/writing');
  check('the stopwatch card is on screen', await waitFor(`!!document.querySelector('.sw [data-open]')`, 6000));
  const events = () => evalJs(`import('/js/event-store.js').then((m) => m.allEvents())`);
  await evalJs(`document.querySelector('.sw [data-open]').click()`);
  await evalJs(`document.querySelector('.sw [data-g="edit"]').click()`);
  await evalJs(`(() => { const f = document.querySelector('.sw [data-start]'); f.querySelector('input').value = 'the door gag'; f.requestSubmit(); })()`);
  check('running: shows the goal and a clock', await waitFor(`!!document.querySelector('.sw .sw-time') && document.querySelector('.sw .sw-goal').textContent === 'Edit'`, 4000));
  await wait(1300);
  await evalJs(`document.querySelector('.sw [data-stop]').click()`);
  check('stop saves one stopwatch event', await waitFor(`!!document.querySelector('.sw [data-open]')`, 4000) && (await events()).filter((e) => e.kind === 'stopwatch' && e.goal === 'edit' && e.text === 'the door gag').length === 1);
  await evalJs(`document.querySelector('.sw [data-open]').click()`);
  await waitFor(`!!document.querySelector('.sw [data-mode="add"]')`, 3000); // the card redraws before the next press
  await evalJs(`document.querySelector('.sw [data-mode="add"]').click()`);
  await waitFor(`!!document.querySelector('.sw [data-add]')`, 3000);
  await evalJs(`(() => { const f = document.querySelector('.sw [data-add]'); f.querySelector('[name="m"]').value = '30'; f.requestSubmit(); })()`);
  check('+ TIME adds a manual 30 min session', await waitFor(`!document.querySelector('.sw [data-add]')`, 3000) && (await events()).some((e) => e.manual && Math.round((e.end - e.start) / 60000) === 30));
  // auto timing: work in the room for a while (key presses), then leave: a focus event for the room is written
  await evalJs(`(() => { window.__t = 0; })()`);
  for (let i = 0; i < 4; i++) { await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))`); await wait(1100); }
  await evalJs(`import('/js/timing.js').then(() => window.dispatchEvent(new Event('pagehide')))`);
  // the visit was only ~3 s, under the 20 s minimum: nothing is written for it (short visits are dropped)
  check('a 3 s visit is not an event', !(await events()).some((e) => e.kind === 'focus'));
  noErrors('time');
});

scenario('phone: tabs, a task, a side quest from a template, the timer, a note', async () => {
  await fresh();
  await open(`${BASE}m/index.html#today`, { width: 390, height: 844 });
  errors = [];
  check('the Today screen shows and its tab is current', await waitFor(`document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'today' && !!document.querySelector('.ptc')`, 6000));
  await evalJs(`(() => { const f = document.querySelector('[data-add]'); f.querySelector('input').value = 'Script the short'; f.requestSubmit(); })()`);
  check('an added task appears', await waitFor(`!!document.querySelector('[data-tick]') && document.querySelector('.p-chip span').textContent.includes('Script the short')`, 4000));
  await evalJs(`document.querySelector('.p-chip').click()`);
  check('ticking it marks it done', await waitFor(`document.querySelector('.p-chip').classList.contains('done')`, 4000));
  await evalJs(`document.querySelector('[data-quest]').click()`);
  check('the quest sheet lists the templates', await waitFor(`document.querySelectorAll('#sheet [data-use]').length >= 4`, 3000));
  await evalJs(`document.querySelector('#sheet [data-use="game-night"]').click()`);
  check('a template makes a side quest with its mini-goals', await waitFor(`document.querySelectorAll('.p-q [data-mini]').length === 3`, 4000));
  await evalJs(`document.querySelector('.p-q [data-mini]').click()`);
  check('a mini-goal can be ticked', await waitFor(`document.querySelector('.p-q [data-mini]').classList.contains('done')`, 3000));
  await evalJs(`location.hash = '#timer'`);
  check('the Timer tab opens', await waitFor(`document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'timer' && !!document.querySelector('[data-start]')`, 4000));
  await evalJs(`document.querySelector('[data-g="blender"]').click()`);
  await evalJs(`(() => { const f = document.querySelector('[data-start]'); f.querySelector('input').value = 'ship render'; f.requestSubmit(); })()`);
  check('the stopwatch runs with its goal', await waitFor(`!!document.querySelector('[data-stop]') && document.querySelector('.ptc-m').textContent.includes('RUNNING')`, 4000));
  await wait(1300);
  await evalJs(`document.querySelector('[data-stop]').click()`);
  check('stop saves the session', await waitFor(`!!document.querySelector('[data-start]')`, 4000) && await evalJs(`import('/js/event-store.js').then(async (m) => (await m.allEvents()).some((e) => e.kind === 'stopwatch' && e.goal === 'blender' && e.device.startsWith('ph-')))`));
  await evalJs(`location.hash = '#voice'`);
  check('the Voice tab opens with an empty inbox', await waitFor(`!!document.querySelector('[data-type]') && !!document.querySelector('.p-empty')`, 4000));
  await evalJs(`(() => { const f = document.querySelector('[data-type]'); f.querySelector('textarea').value = 'a line about the lighthouse'; f.requestSubmit(); })()`);
  check('a typed note lands in the inbox', await waitFor(`document.querySelector('.p-q b')?.textContent.startsWith('a line about the lighthouse')`, 4000));
  await evalJs(`location.hash = '#stats'`);
  check('the Stats tab shows today', await waitFor(`document.querySelector('.ptc-t')?.textContent === 'STATS' && document.body.textContent.includes('BLENDER')`, 4000));
  check('Stats is the weekly numbers entry: channel tabs, tracked channels first, Scribbles marked NONE', await waitFor(`[...document.querySelectorAll('.ps-tabs button')].map((b) => b.textContent).join('|') === 'ANOVELTY|LITMA|SCRIBBLES · NONE' && !!document.querySelector('.ps-card')`, 4000));
  check('the time worked is kept underneath, folded', await evalJs(`!!document.querySelector('details.ps-time') && /BLENDER/.test(document.querySelector('details.ps-time').textContent)`));
  await evalJs(`(() => { document.querySelector('.ps-card input').value = '2500'; document.querySelector('[data-save-nums]').click(); })()`); await wait(600);
  check('saving the weekly numbers writes a stat event', await evalJs(`import('/js/event-store.js').then(async (m) => (await m.allEvents()).some((e) => e.kind === 'stat' && e.value === 2500))`));
  // templates on their own screen (board PH_QUEST)
  await evalJs(`location.hash = '#templates'`);
  check('TEMPLATES lists the side-quest templates, Today\'s tab lit', await waitFor(`document.querySelector('.ptc-t')?.textContent === 'TEMPLATES' && document.querySelectorAll('[data-open]').length >= 4 && document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'today'`, 4000));
  await evalJs(`document.querySelector('[data-open="yard"]').click()`);
  await evalJs(`(() => { const f = document.querySelector('[data-mini]'); f.querySelector('input').value = 'Rake the front'; f.requestSubmit(); })()`);
  await evalJs(`document.querySelector('[data-block]').click()`);
  await evalJs(`document.querySelector('[data-save]').click()`);
  check('a mini-goal and BLOCKS THE DAY are saved on the template', await waitFor(`import('/js/store.js').then(async (m) => { const t = (await m.getSetting('quest:templates', [])).find((x) => x.id === 'yard'); return t && t.block === true && t.minis.includes('Rake the front'); })`, 3000));
  // the timer: a SIDE QUEST kind, and time linked to a real video
  await evalJs(`import('/js/store.js').then((m) => m.createNote('youtube', { title: 'The door gag', meta: { stage: 'edit' } }))`);
  await evalJs(`location.hash = '#timer'`);
  check('the timer has a SIDE QUEST kind and lists open videos to link', await waitFor(`!!document.querySelector('[data-g="side"]') && [...document.querySelectorAll('select[name="ref"] option')].some((o) => /THE DOOR GAG · EDIT/.test(o.textContent))`, 4000));
  await evalJs(`(() => { const f = document.querySelector('[data-start]'); const sel = f.querySelector('select[name="ref"]'); sel.value = [...sel.options].find((o) => /DOOR GAG/.test(o.textContent)).value; f.requestSubmit(); })()`);
  check('the running stopwatch shows it is linked to the folder', await waitFor(`/THE DOOR GAG · EDIT/.test(document.querySelector('.p-q b')?.textContent || '') && /LINKED TO THE FOLDER/.test(document.body.textContent)`, 4000));
  await evalJs(`document.querySelector('[data-discard]').click()`);
  noErrors('phone tabs');
});

// Section 3: made-up data for the review: a video behind its plan, yesterday's work, a side quest today, two goals yesterday.
const SEED_REVIEW = `(async () => {
  const db = await import('/js/db.js'); const { makeEvent } = await import('/js/events.js'); const store = await import('/js/store.js');
  const D = 864e5, now = Date.now(); const y = new Date(now - D); y.setHours(0, 0, 0, 0); const Y = y.getTime(), H = 36e5;
  const pad = (n) => String(n).padStart(2, '0'); const day = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const ev = (o) => makeEvent({ device: 'lap-test', ...o });
  for (const e of [
    ev({ at: Y + 10 * H, kind: 'stopwatch', goal: 'script', start: Y + 9 * H, end: Y + 9.5 * H }),
    ev({ at: Y + 13 * H, kind: 'focus', room: 'youtube', ref: 'rv-v1', start: Y + 11 * H, end: Y + 13 * H }),
    ev({ at: Math.max(Y + 24 * H + 6e4, now - 2 * H), kind: 'task', op: 'add', title: 'Game night', date: day(now), side: true, minis: ['3 ideas'] }),
  ]) await db.put('events', e);
  await db.put('notes', { id: 'rv-v1', vaultId: 'youtube', title: 'The Wrong Room', text: 'w', html: '', createdAt: Y - 9 * D, updatedAt: Y, meta: { channel: 'Anovelty', cab: 'Anovelty', postDate: day(now + 2 * D), stage: 'idea', log: [{ s: 'idea', at: Y - 9 * D }] } });
  await store.setSetting('goals:history', [{ day: day(Y), items: [{ id: 'g1', text: 'Write 500 words', done: true, doneAt: Y + 16 * H }, { id: 'g2', text: 'Edit 6 h', done: false, doneAt: null }] }]);
  await store.setSetting('review:seen', null);
  return true;
})()`;

scenario('review: opens on a new day; heads-up, lock in, goal-bar line, reopen, end the day', async () => {
  await fresh('#/v/writing');
  check('a fresh device opens no review (nothing to look back at)', !(await waitFor(`!!document.querySelector('.rv')`, 2500)));
  await evalJs(SEED_REVIEW);
  await send('Page.reload'); await wait(1200);
  check('the next open of a new day shows the review by itself', await waitFor(`!!document.querySelector('.rv .rv-win')`, 6000));
  check('it looks back at yesterday', await evalJs(`document.querySelector('.rv-m').textContent.includes('LOOKS BACK AT')`));
  check('the heads-up names the video that is behind', await evalJs(`/THE WRONG ROOM IS ABOUT \\d+ DAYS? BEHIND/.test(document.querySelector('.rv-head').textContent)`));
  check('today starts with that video, and lists the side quest', await evalJs(`document.querySelector('.rv-q.first').textContent.includes('THE WRONG ROOM') && !!document.querySelector('.rv-q.side')`));
  check('yesterday: time strip, two goals, the level', await evalJs(`document.querySelectorAll('.rv-strip i').length === 2 && document.querySelectorAll('.rv-gl').length === 2 && /LV \\d/.test(document.querySelector('.rv-lvn').textContent)`));
  check('the reasons are folded away until asked for', await evalJs(`document.querySelector('.rv-gains').hidden`));
  await evalJs(`document.querySelector('[data-gains]').click()`);
  check('pressing the level line shows the reasons', await evalJs(`!document.querySelector('.rv-gains').hidden && document.querySelector('.rv-gains').textContent.includes('FOCUSED WORK')`));
  await evalJs(`document.querySelector('[data-choice="lock"]').click()`);
  check('LOCK IN makes it the first goal of today', await waitFor(`import('/js/goals.js').then(async (m) => (await m.today()).items.some((g) => g.text.includes('The Wrong Room')))`, 4000));
  check('the goal bar keeps one quiet line', await waitFor(`document.querySelector('.gb-q')?.textContent.startsWith('LOCKED IN')`, 4000));
  await evalJs(`document.querySelector('.rv [data-why="tired"]').click()`);
  check('the optional "what got in the way" chip is kept', await waitFor(`document.querySelector('.rv [data-why="tired"]')?.classList.contains('on')`, 3000));
  await evalJs(`document.querySelector('.rv-btn.pri').click()`);
  check('BEGIN THE DAY closes it', await waitFor(`!document.querySelector('.rv')`, 2000));
  await send('Page.reload'); await wait(2600);
  check('it shows once a day', !(await evalJs(`!!document.querySelector('.rv')`)));
  await evalJs(`document.querySelector('.gb [data-review].gb-btn').click()`);
  check('REVIEW in the goal bar opens it again', await waitFor(`!!document.querySelector('.rv')`, 4000));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  check('Esc closes it', await waitFor(`!document.querySelector('.rv')`, 2000));
  await evalJs(`document.querySelector('.gb [data-end]').click()`);
  check('END DAY asks once', await evalJs(`document.querySelector('.gb [data-end]').textContent.startsWith('SURE')`));
  await evalJs(`document.querySelector('.gb [data-end]').click()`);
  check('a second press writes the end of the day', await waitFor(`import('/js/event-store.js').then(async (m) => (await m.allEvents()).some((e) => e.kind === 'day' && e.op === 'end'))`, 3000));
  noErrors('review');
});

scenario('phone: School behind the Lies code, all six papers, locks again on leaving', async () => {
  await fresh();
  await open(`${BASE}m/index.html#today`, { width: 390, height: 844 });
  errors = [];
  await waitFor(`!!document.querySelector('.ptc')`, 6000);
  await evalJs(`(async()=>{ const l = await import('/js/cabinet/lies.js'); await l.setCode('made-up-test-code'); })()`);
  await evalJs(`location.hash = '#/v/unf-grades'`);
  check('shut, a School address falls back to Today', await waitFor(`location.hash === '#today' && document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'today'`, 4000), await evalJs('location.hash'));
  await evalJs(`(() => { const t = document.querySelector('.ptc'); for (let i = 0; i < 5; i++) t.click(); })()`);
  check('5 taps on the title band open the code prompt', await waitFor(`!!document.querySelector('.lies-prompt .lies-in')`, 3000));
  await evalJs(`(() => { const i = document.querySelector('.lies-in'); i.value = 'made-up-test-code'; i.form.requestSubmit(); })()`);
  check('the code opens the School doorway with all six papers, no tab bar', await waitFor(`location.hash === '#school' && [...document.querySelectorAll('.psc-row b')].map((b) => b.textContent).join('|') === 'MYWINGS|CANVAS|GRADES|SCHEDULE|DEGREE EVALUATION|EDIT' && getComputedStyle(document.querySelector('.p-tabs')).display === 'none'`, 6000), await evalJs('location.hash'));
  const pages = [['school', 'grades', '.gr'], ['unf-grades', 'unf', '.unf'], ['unf-schedule', 'unf', '.unf'], ['unf', 'unf', '.unf'], ['unf-edit', 'unf', '.unf .ue']];
  for (const [id, theme, sel] of pages) {
    await evalJs(`location.hash = '#school'`); await waitFor(`!!document.querySelector('.psc-row')`, 3000);
    await evalJs(`document.querySelector('.psc-row[href="#/v/${id}"]').click()`);
    check(`the ${id} paper opens as the laptop's page`, await waitFor(`location.hash === '#/v/${id}' && document.body.dataset.theme === '${theme}' && !!document.querySelector('${sel}')`, 6000), await evalJs('location.hash + " " + document.body.dataset.theme'));
  }
  await evalJs(`location.hash = '#/v/unf/edit:schedule'`);
  check('the Edit page\'s own links work (edit:schedule)', await waitFor(`location.hash === '#/v/unf/edit:schedule' && !!document.querySelector('.unf .ue')`, 4000));
  check('no School bar (← Drawer · School · Synced) on the page', await evalJs(`!document.querySelector('.unf-bar') && !document.querySelector('.unf a[href="#/"]')`));
  await evalJs(`location.hash = '#/'`);
  check('going back returns to the doorway', await waitFor(`!!document.querySelector('.psc-row') && !document.body.dataset.theme`, 4000));
  await evalJs(`document.querySelector('.psc-leave').click()`);
  check('LEAVE QUIETLY goes to Today and locks School again', await waitFor(`location.hash === '#today' && sessionStorage.getItem('vaults-lies-open') !== '1' && getComputedStyle(document.querySelector('.p-tabs')).display !== 'none'`, 4000));
  await evalJs(`location.hash = '#/v/unf'`);
  check('after leaving, School is shut again', await waitFor(`location.hash === '#today'`, 4000));
  noErrors('phone school');
});

scenario('the log (DL1): locked with Life, imported on the laptop, read on the phone, search, bookmark', async () => {
  await fresh('#/life/log');
  check('the laptop reader is locked until the private code is given', await waitFor(`!!document.querySelector('.lg [data-unlock]')`, 6000));
  await evalJs(`import('/js/cabinet/lies.js').then((m) => { m.open(); location.hash = '#/life'; setTimeout(() => { location.hash = '#/life/log'; }, 200); })`);
  check('open, it shows the six parts and the import button', await waitFor(`document.querySelectorAll('.lg-doc').length === 6 && !!document.querySelector('[data-import]')`, 6000));
  check('the header card has the Life links with THE LOG lit', await evalJs(`!!document.querySelector('.ui-tc a[href="#/life/log"][aria-current]')`));
  await evalJs(`(() => { const dt = new DataTransfer();
    dt.items.add(new File(['# Q\\n\\n## Round 1 · 2026-12-04 · First\\nUser: one\\n\\n## Round 2 · 2026-12-05 · Second\\nUser: lighthouse question\\nBuilt (h1): rings\\nOpen: ranking rule'], 'qa-log.md'));
    dt.items.add(new File(['Intro.\\n\\n## Side door\\n' + 'A long line of the chapter. '.repeat(300)], 'story.md'));
    const i = document.querySelector('[data-import]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('importing the .md files fills the log and says what changed', await waitFor(`/IMPORTED · 4 NEW OR CHANGED/.test(document.querySelector('.lg-flash')?.textContent || '')`, 4000));
  check('the log is saved in Life\'s data, so it syncs privately', await evalJs(`import('/js/life/data.js').then(async (m) => (await m.loadLife()).log.length === 4)`));
  await open(`${BASE}m/index.html#log`, { width: 390, height: 844 });
  errors = [];
  await evalJs(`import('/js/cabinet/lies.js').then((m) => { m.open(); location.hash = '#today'; setTimeout(() => { location.hash = '#log'; }, 200); })`);
  check('the phone reads the same log: one open question waits for you, Today\'s tab lit', await waitFor(`/1 OPEN QUESTION/.test(document.querySelector('.lg-wait')?.textContent || '') && document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'today' && !document.querySelector('[data-import]')`, 6000));
  await evalJs(`document.querySelector('.lg-wait').click()`);
  check('it opens the newest round with its labelled parts', await waitFor(`/ROUND 2 — SECOND/.test(document.querySelector('.lg-h')?.textContent || '') && document.querySelector('.lg-blk.open') && /◂ 1/.test(document.querySelector('.lg-nav').textContent)`, 3000));
  await evalJs(`document.querySelector('[data-size="1"]').click()`);
  check('A+ makes the text bigger and keeps it', await waitFor(`import('/js/store.js').then(async (m) => (await m.getSetting('log:size')) === 17)`, 3000));
  await evalJs(`(() => { const f = document.querySelector('[data-back="search"]'); f.click(); })()`);
  await evalJs(`(() => { const f = document.querySelector('[data-find]'); f.querySelector('input').value = 'lighthouse'; f.requestSubmit(); })()`);
  check('search finds the line across the log', await waitFor(`document.querySelectorAll('.lg-item').length === 1 && /lighthouse question/.test(document.querySelector('.lg-hit').textContent)`, 3000));
  await evalJs(`(() => { document.querySelector('[data-back="home"]').click(); setTimeout(() => document.querySelector('[data-doc="story"]').click(), 100); setTimeout(() => document.querySelector('[data-open="story:1-side-door"]').click(), 300); })()`);
  await wait(900);
  await evalJs(`(() => { const ps = document.querySelectorAll('.lg-read p'); ps[ps.length - 1].scrollIntoView(); document.querySelector('[data-mark]').click(); })()`);
  check('MARK keeps the place in the chapter', await waitFor(`import('/js/store.js').then(async (m) => { const k = await m.getSetting('log:marks'); return k && k.last === 'story:1-side-door'; })`, 3000));
  noErrors('log');
});

scenario('review: the phone opens it first on a new day and moves the live date', async () => {
  await fresh();
  await evalJs(SEED_REVIEW);
  await open(`${BASE}m/index.html#today`, { width: 390, height: 844 });
  errors = [];
  check('the first open of the day goes to REVIEW, screen 1 of 3, no tab bar', await waitFor(`location.hash === '#review' && document.querySelector('.ptc-t')?.textContent === 'DAILY REVIEW' && /1 OF 3/.test(document.querySelector('.ptc-m').textContent) && document.body.classList.contains('p-full')`, 6000));
  check('screen 1 is the heads-up with its choices', await evalJs(`!!document.querySelector('.pr-warn') && document.querySelectorAll('[data-choice]').length >= 2`));
  await evalJs(`document.querySelector('[data-choice="move"]').click()`);
  check('MOVE sets a new post date on the video', await waitFor(`import('/js/store.js').then(async (m) => { const n = await m.getNote('rv-v1'); const d = new Date(Date.now() + 2 * 864e5); return n.meta.postDate > d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })`, 4000));
  await evalJs(`document.querySelector('[data-step="1"]').click()`);
  check('NEXT: screen 2 is what to do today, with the side quest and ADD YOUR OWN', await waitFor(`/2 OF 3/.test(document.querySelector('.ptc-m').textContent) && /WHAT TO DO TODAY/.test(document.body.textContent) && !!document.querySelector('.pr-side') && !!document.querySelector('[data-goal]')`, 3000));
  await evalJs(`document.querySelector('[data-step="1"]').click()`);
  check('NEXT: screen 3 is how yesterday went: the strip, the goals, the level', await waitFor(`/3 OF 3/.test(document.querySelector('.ptc-m').textContent) && document.querySelectorAll('.pr-strip i').length === 2 && document.querySelectorAll('.pr-gl').length === 2 && /LV \\d/.test(document.querySelector('.pr-lvn').textContent)`, 3000));
  await evalJs(`document.querySelector('.pr-go').click()`); await wait(800);
  check('BEGIN THE DAY goes to Today, which says the review is done', await waitFor(`location.hash === '#today' && /REVIEW DONE · /.test(document.querySelector('.p-review')?.textContent || '') && !document.body.classList.contains('p-full')`, 4000));
  await send('Page.reload'); await wait(1500);
  check('it shows once a day on the phone too', await evalJs(`location.hash !== '#review' && document.querySelector('.p-tabs a[aria-current="page"]')?.dataset.tab === 'today'`));
  noErrors('review phone');
});

scenario('private space: People log, Life locked until the code, full log, leave closes it', async () => {
  await fresh('#/life/301');
  check('a money page in Life is locked without the code', await waitFor(`!!document.querySelector('[data-unlock]') && /PRIVATE/.test(document.querySelector('.s-body').textContent)`, 6000));
  await evalJs(`location.hash = '#/life/000'`);
  check('Life today hides food, weight, workout and money', await waitFor(`(document.querySelector('.s-body')?.textContent.match(/PRIVATE/g) || []).length === 4`, 5000));
  check('the ledger and tax pages are off the money menu', await evalJs(`import('/js/life/pages.js').then((m) => { const c = m.CHANNELS.find((x) => x.id === 'money'); return !c.pages.includes('303') && !c.pages.includes('305') && !!m.PAGES['303']; })`));
  await evalJs(`location.hash = '#/private'`); await wait(900);
  check('the private space needs the code', await evalJs(`location.hash === '#/'`), await evalJs('location.hash'));
  await evalJs(`sessionStorage.setItem('vaults-lies-open', '1')`);
  await evalJs(`location.hash = '#/private'`);
  check('with the lock open it shows the doorway and the People log', await waitFor(`!!document.querySelector('.pv-people') && !!document.querySelector('.pv-wing')`, 5000));
  await evalJs(`(() => { const f = document.querySelector('[data-add-person]'); f.querySelector('[name=name]').value = 'Friend Test'; f.querySelector('[name=bday]').value = 'Jul 14'; f.requestSubmit(); })()`);
  check('a person is added and opened, birthday read', await waitFor(`document.querySelector('.pv-pp.on b')?.textContent === 'FRIEND TEST' && document.querySelector('[data-edit-person] [name=bday]').value === '07-14'`, 4000));
  await evalJs(`(() => { const f = document.querySelector('[data-note]'); f.querySelector('input').value = 'likes green tea'; f.requestSubmit(); })()`);
  check('a note is logged under them', await waitFor(`[...document.querySelectorAll('.pv-it')].some((x) => x.textContent.includes('likes green tea'))`, 4000));
  check('people are kept as a Life collection (synced, private)', await evalJs(`import('/js/store.js').then(async (m) => (await m.getSetting('life:people', [])).some((p) => p.name === 'Friend Test'))`));
  await evalJs(`document.querySelector('.pv-row.link[href="#/life/301"]').click()`);
  check('walking into Life keeps it open: money shows', await waitFor(`location.hash === '#/life/301' && !document.querySelector('[data-unlock]')`, 6000));
  await evalJs(`location.hash = '#/private/log'`);
  check('the full review log opens', await waitFor(`!!document.querySelector('.pv-logwrap')`, 5000));
  await evalJs(`location.hash = '#/private'`); await waitFor(`!!document.querySelector('[data-leave]')`, 4000);
  await evalJs(`document.querySelector('[data-leave]').click()`); await wait(900);
  check('LEAVE QUIETLY closes the lock', await evalJs(`sessionStorage.getItem('vaults-lies-open') === null`));
  noErrors('private');
});

scenario('cutscenes: the cargo box plays after a move, lands its line, and a tap skips it', async () => {
  await fresh('#/v/writing');
  await evalJs(`import('/js/cutscene/cargo.js').then((m) => { window.__cg = m.filed('Test idea', 'Horror Shorts', 'youtube'); return 1; })`);
  check('the cargo flight is on screen', await waitFor(`!!document.querySelector('.cargo .cg-ship') && !!document.querySelector('.cargo .cg-box')`, 2000));
  check('its line says where it went', await evalJs(`document.querySelector('.cg-line').textContent === 'FILED · HORROR SHORTS'`));
  await evalJs(`document.querySelector('.cargo').click()`);
  check('a tap skips it', await waitFor(`!document.querySelector('.cargo')`, 1500));
  await evalJs(`import('/js/cutscene/cargo.js').then((m) => { m.moved('Test idea', 'youtube'); return 1; })`);
  check('a move between stars says MOVED · TO YOUTUBE', await waitFor(`document.querySelector('.cg-line')?.textContent === 'MOVED · TO YOUTUBE'`, 2000));
  check('…and ends by itself', await waitFor(`!document.querySelector('.cargo')`, 4000));
  noErrors('cutscenes');
});

scenario('writing star: the board look, words written, filing a voice note from the inbox', async () => {
  await fresh('#/');
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); const { addEvent } = await import('/js/event-store.js');
    const n = await s.createNote('writing', { title: 'Lighthouse keeper', text: 'word '.repeat(400), meta: { orbit: 'Stories', cab: 'Stories', cabinet: true } });
    await addEvent({ kind: 'words', ref: n.id, n: 400 });
    await addEvent({ kind: 'note', op: 'add', text: 'a bus driver who narrates everything', via: 'voice' }); })()`);
  await evalJs(`location.hash = '#/s/writing'; location.reload()`); await wait(1500);
  check('the Writing page has the board scene: tilted orbits and the floating plate', await waitFor(`document.querySelectorAll('.ys-orb').length === 4 && !!document.querySelector('.pg-plate .ys-card')`, 6000));
  check('words written this week shows the 400 words', await waitFor(`/400 WORDS/.test(document.querySelector('.pg-week')?.textContent || '')`, 4000), await evalJs(`document.querySelector('.pg-week')?.innerText.slice(0, 300)`));
  check('Stories is ranked nearest the star by words', await evalJs(`/400 W/.test(document.querySelector('.pg-cab[data-cab="Stories"]').textContent)`));
  check('the inbox lists the voice note', await evalJs(`/BUS DRIVER/.test(document.querySelector('.wr-inbox').textContent)`));
  await evalJs(`(() => { const s = document.querySelector('[data-inbox]'); s.value = 'Scripting'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('FILE INTO makes a project in that cabinet and empties the inbox', await waitFor(`/0 UNFILED/.test(document.querySelector('.wr-inbox')?.textContent || '') && /1 OF 4 IN PROGRESS/.test(document.querySelector('.pg-cab[data-cab="Scripting"]').textContent)`, 6000), await evalJs(`document.querySelector('.wr-inbox')?.textContent.slice(0, 120)`));
  await evalJs(`document.querySelector('.cargo')?.click()`);
  noErrors('writing star');
});

scenario('music star: its own page, songs by stage, studio time', async () => {
  await fresh('#/');
  await evalJs(`(async()=>{ const s = await import('/js/store.js');
    await s.createNote('music', { title: 'Night bus', meta: { kind: 'song', orbit: 'EP 01', stage: 'idea', sections: [] } }); })()`);
  await evalJs(`location.hash = '#/s/music'; location.reload()`); await wait(1500);
  check('Music has its own board page with the studio column', await waitFor(`document.querySelector('.pg-s.on')?.textContent === 'MUSIC' && /STUDIO TIME/.test(document.querySelector('.pg-week')?.textContent || '')`, 6000));
  check('the song sits in EP 01 at the idea stage', await waitFor(`/1 OF 4 SONGS IN PROGRESS/.test(document.querySelector('.pg-cab[data-cab="EP 01"]')?.textContent || '')`, 4000));
  await evalJs(`document.querySelector('.pg-cab[data-cab="EP 01"]').click()`);
  await waitFor(`!!document.querySelector('.pg-plate .pg-c[data-circle="2"]')`, 3000);
  await evalJs(`document.querySelector('.pg-plate .pg-c[data-circle="2"]').click()`);
  check('pressing the third pip moves the song to DEMO', await waitFor(`/DEMO · STAGE 3 OF 4/.test(document.querySelector('.pg-plate')?.textContent || '')`, 4000), await evalJs(`document.querySelector('.pg-plate')?.textContent.slice(0, 160)`));
  check('Hobbies no longer lists Music', await evalJs(`(async()=>{ const m = await import('/js/stars/model.js'); return !m.starById('hobbies').orbits.some((o) => o.id === 'music'); })()`));
  noErrors('music star');
});

scenario('the one look (S12): header cards on star pages and rooms, none on School', async () => {
  await fresh('#/s/youtube');
  check('the YouTube star page has the red header card with the star buttons in it', await waitFor(`document.querySelector('.pg-top.ui-tc')?.dataset.star === 'youtube' && document.querySelectorAll('.ui-tc .pg-s').length === 7`, 6000));
  check('the current star is marked in the card', await evalJs(`document.querySelector('.ui-tc .pg-s[aria-current]')?.textContent === 'YOUTUBE'`));
  await evalJs(`location.hash = '#/v/tv'`); await wait(1200);
  check('TV shows gets the Hobbies card with ◂ STAR to Hobbies', await waitFor(`document.querySelector('#ui-shell .ui-tc')?.dataset.star === 'hobbies' && document.querySelector('#ui-shell a')?.getAttribute('href') === '#/s/hobbies'`, 4000));
  check('the vertical label shows the star\'s Japanese name', await evalJs(`document.querySelector('.ui-jp.is-shell')?.textContent === '趣味'`));
  await evalJs(`location.hash = '#/s/youtube'`); await wait(1500);
  check('leaving a room takes its card away', await evalJs(`!document.getElementById('ui-shell') && !document.querySelector('.ui-jp.is-shell')`));
  noErrors('one look');
});

scenario('youtube room (Y4): posted videos with numbers, channel filter, a row opens its file, the desk, stats', async () => {
  await fresh('#/');
  await evalJs(`(async()=>{ const s = await import('/js/store.js'); const { addEvent } = await import('/js/event-store.js'); const P = await import('/js/stars/planner.js');
    const today = P.fmtDay(new Date()); const mon = P.addDays(today, -((new Date().getDay() + 6) % 7));
    const a = await s.createNote('youtube', { title: 'The door gag', meta: { stage: 'posted', cab: 'Anovelty', channel: 'Anovelty', postedAt: P.addDays(today, -2) } });
    await addEvent({ kind: 'stat', video: a.id, metric: 'views', value: 1840, week: mon });
    await s.createNote('youtube', { title: 'Doodle week', meta: { stage: 'posted', cab: 'Scribbles', channel: 'Scribbles', postedAt: P.addDays(today, -5) } });
    await s.createNote('youtube', { title: 'Next one', meta: { stage: 'script', cab: 'Anovelty' } }); })()`);
  await evalJs(`location.hash = '#/v/youtube'; location.reload()`); await wait(1500);
  check('the room is the posted videos, newest first, with views', await waitFor(`document.querySelectorAll('.yr-row').length === 2 && /THE DOOR GAG/.test(document.querySelector('.yr-row').textContent) && /1,840/.test(document.querySelector('.yr-row').textContent)`, 6000), await evalJs(`document.querySelector('.yr')?.innerText.slice(0, 200)`));
  check('the card is THE ROOM with STAR · CABINET · VIDEO (a video page, not the desk) · ROOM lit, and the stats button', await evalJs(`/THE ROOM/.test(document.querySelector('#ui-shell .ui-tc-t').textContent) && /VIDEO · /.test(document.querySelector('#ui-shell').textContent) && [...document.querySelectorAll('#ui-shell a')].some((a) => /\\/video$/.test(a.getAttribute('href'))) && document.querySelector('#ui-shell [aria-current]')?.textContent === 'ROOM' && !document.querySelector('#ui-shell a[href="#/v/youtube/desk"]') && !!document.querySelector('#ui-shell [data-act="stats"]')`));
  check('the channel cards: Anovelty to monetise first, Scribbles has no metrics', await evalJs(`/MONETISE FIRST/.test(document.querySelector('.yr-side').textContent) && /1 POSTED · NO METRICS TRACKED/.test(document.querySelector('.yr-side').textContent)`));
  await evalJs(`document.querySelector('[data-chan="Scribbles"]').click()`);
  check('a channel chip filters the table', await waitFor(`document.querySelectorAll('.yr-row').length === 1 && /DOODLE WEEK/.test(document.querySelector('.yr-row').textContent)`, 2000));
  await evalJs(`document.querySelector('[data-tab="cab"]').click()`);
  check('BY CABINET groups the rows', await waitFor(`/SCRIBBLES · 1/.test(document.querySelector('.yr-rows').textContent)`, 2000));
  await evalJs(`document.querySelector('.yr-row').click()`);
  check('a row opens the video\'s own page (board Y3)', await waitFor(`location.hash.startsWith('#/v/youtube/') && location.hash.endsWith('/video') && !!document.querySelector('.yv-rail')`, 4000), await evalJs('location.hash'));
  await wait(2500); await evalJs(`location.hash = '#/v/youtube/desk'`);
  check('the desk still has the stage strip and loose ideas, with ◂ ROOM', await waitFor(`!!document.querySelector('.yt-cork') && document.querySelector('#ui-shell a')?.getAttribute('href') === '#/v/youtube'`, 5000), await evalJs(`location.hash + ' | ' + !!document.querySelector('.yt-cork') + ' | ' + document.querySelector('#ui-shell')?.innerText`));
  await evalJs(`location.hash = '#/v/youtube'`); await waitFor(`!!document.querySelector('.yr')`, 5000);
  await evalJs(`document.querySelector('#ui-shell [data-act="stats"]').click()`);
  check('ENTER THIS WEEK\'S STATS opens the star page on the numbers form', await waitFor(`location.hash === '#/s/youtube' && !!document.querySelector('.pg-stats')`, 8000), await evalJs('location.hash'));
  noErrors('youtube room');
});

scenario('writing cabinet and project pages (WR2, WR3): open, make, move by hand, finish, send', async () => {
  await fresh('#/');
  await evalJs(`(async()=>{ const A = await import('/js/stars/page-actions.js'); await A.makeCabinet('writing', 'Short fiction'); })()`);
  await evalJs(`location.hash = '#/s/writing'; location.reload()`); await wait(1500);
  await waitFor(`!!document.querySelector('.pg-cab[data-cab="Short fiction"]')`, 6000);
  await evalJs(`document.querySelector('.pg-cab[data-cab="Short fiction"]').click()`); await wait(400);
  await evalJs(`document.querySelector('[data-act="openfirst"]').click()`);
  check('OPEN CABINET on an empty Writing cabinet opens its own page', await waitFor(`location.hash === '#/v/writing/cabinet/Short%20fiction' && /0 OF 4 SLOTS USED/.test(document.querySelector('.wc')?.textContent || '')`, 6000), await evalJs('location.hash'));
  check('the cabinet card says the cabinet, with STAR · CABINET (lit) · PROJECT · ROOM', await evalJs(`/SHORT FICTION/.test(document.querySelector('#ui-shell .ui-tc-t').textContent) && /CABINET · SHORT FICTION/.test(document.querySelector('#ui-shell [aria-current]')?.textContent || '') && /PROJECT · /.test(document.querySelector('#ui-shell').textContent) && /ROOM/.test(document.querySelector('#ui-shell').textContent)`));
  await evalJs(`(()=>{ const f = document.querySelector('.wc-form'); f.t.value = 'The lighthouse keeper'; f.g.value = '2000'; f.c.value = '1'; f.requestSubmit(); })()`);
  check('MAKE PROJECT makes it and opens its page at IDEA', await waitFor(`location.hash.endsWith('/project') && document.querySelector('.wc-step[aria-current]')?.textContent.startsWith('IDEA')`, 6000), await evalJs(`[...document.querySelectorAll('.wp-rail .wc-step')].map((x) => x.className + ':' + x.textContent).join(' | ')`));
  check('the project has its own canvas linked', await waitFor(`/THE LIGHTHOUSE KEEPER · CANVAS/.test(document.querySelector('.wp-side').textContent)`, 3000));
  await evalJs(`(()=>{ const e = document.querySelector('.wp-ed'); e.innerHTML = '<h2>I. The ship</h2><p>one two three four</p>'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('a heading in the page shows in the outline with its words', await waitFor(`/I\\. THE SHIP/.test(document.querySelector('.wp-side').textContent) && /4 W/.test(document.querySelector('.wp-side').textContent)`, 3000));
  await evalJs(`document.querySelector('[data-move="1"]').click()`);
  check('MOVE TO DRAFT 1 moves it by hand', await waitFor(`document.querySelector('.wc-step[aria-current]')?.textContent.startsWith('DRAFT 1')`, 4000));
  await evalJs(`document.querySelector('[data-send="youtube"]').click()`);
  check('SEND TO · YOUTUBE IDEA puts a copy in the YouTube ideas tray with a link back', await waitFor(`(async()=>{ const s = await import('/js/store.js'); return (await s.listNotes('youtube')).some((n) => n.title === 'The lighthouse keeper' && n.meta?.from?.star === 'writing'); })()`, 4000));
  await evalJs(`document.querySelector('.cargo')?.click()`); await wait(300);
  for (const i of [2, 3, 4]) { await evalJs(`document.querySelector('[data-move="${i}"]')?.click()`); await wait(700); }
  check('MARK DONE puts it on the shelf', await waitFor(`document.querySelector('.wc-step[aria-current]')?.textContent.startsWith('DONE')`, 4000));
  await evalJs(`document.querySelector('#ui-shell a[href*="/cabinet/"]').click()`);
  check('back in the cabinet it is under FINISHED and the slot is free', await waitFor(`/FINISHED · 1/.test(document.querySelector('.wc')?.textContent || '') && /0 OF 4 SLOTS USED/.test(document.querySelector('.wc').textContent)`, 5000));
  noErrors('writing pages');
});

scenario('music cabinet, song and sound bank pages (MU2, MU3, MU4)', async () => {
  await fresh('#/');
  const cab = await evalJs(`(async()=>{ const M = await import('/js/stars/model.js'); return M.starById('music').orbits.find((o) => o.name === 'EP 01').id; })()`);
  await evalJs(`location.hash = '#/s/music'; location.reload()`); await wait(1500);
  await waitFor(`!!document.querySelector('.pg-cab[data-cab="${cab}"]')`, 6000);
  await evalJs(`document.querySelector('.pg-cab[data-cab="${cab}"]').click()`); await wait(400);
  await evalJs(`document.querySelector('[data-act="openfirst"]').click()`);
  check('OPEN CABINET on Music opens the cabinet page', await waitFor(`location.hash.startsWith('#/v/music/cabinet/') && /0 OF 4 SLOTS USED/.test(document.querySelector('.wc.mu')?.textContent || '')`, 6000), await evalJs('location.hash'));
  await evalJs(`(()=>{ const f = document.querySelector('.wc-form'); f.t.value = 'Night bus'; f.requestSubmit(); })()`);
  check('MAKE SONG opens the song page at IDEA', await waitFor(`location.hash.endsWith('/song') && document.querySelector('.wc-step[aria-current]')?.textContent.startsWith('IDEA')`, 6000), await evalJs('location.hash'));
  await evalJs(`(()=>{ const s = document.querySelector('#mu-add'); s.value = 'VERSE'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('+ SECTION adds VERSE, empty', await waitFor(`/VERSE\\s*EMPTY/.test(document.querySelector('.mu-struct')?.textContent || '')`, 4000));
  await evalJs(`(()=>{ const t = document.querySelector('.mu-ta'); t.value = 'Rain on the window'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('typing lyrics makes it WRITING', await waitFor(`/VERSE\\s*WRITING/.test(document.querySelector('.mu-struct').textContent)`, 4000));
  await evalJs(`document.querySelector('[data-act="written"]').click()`);
  check('MARK WRITTEN counts it: 1 OF 1', await waitFor(`/1 OF 1/.test(document.querySelector('.wp-side').textContent)`, 4000));
  check('the studio sees the same lyrics, labelled', await evalJs(`(async()=>{ const s = await import('/js/store.js'); const id = decodeURIComponent(location.hash.split('/')[3]); const n = await s.getNote(id); return n.html.includes('<p><b>[VERSE]</b></p><p>Rain on the window</p>') && n.meta.sections.join() === 'VERSE'; })()`));
  await evalJs(`document.querySelector('[data-move="1"]').click()`);
  check('MOVE TO LYRICS moves it by hand', await waitFor(`document.querySelector('.wc-step[aria-current]')?.textContent.startsWith('LYRICS')`, 4000));
  await evalJs(`document.querySelector('[data-move="2"]').click()`); await wait(800);
  check('MARK DONE waits for a take', await evalJs(`document.querySelector('[data-move="3"]').disabled === true`));
  await evalJs(`document.querySelector('#ui-shell a[href*="/cabinet/"]').click()`);
  check('back in the cabinet the folder shows its stage and line', await waitFor(`/NIGHT BUS/.test(document.querySelector('.wc-drawer')?.textContent || '') && /DEMO/.test(document.querySelector('.wc-drawer').textContent) && /1 OF 1 SECTIONS WRITTEN|NO BPM YET/.test(document.querySelector('.wc-drawer').textContent)`, 5000));
  await evalJs(`location.hash = '#/v/music/sounds'`);
  check('the sound bank opens empty', await waitFor(`/NO SOUNDS YET/.test(document.querySelector('.sb')?.textContent || '')`, 6000));
  await evalJs(`document.querySelector('[data-act="add"]').click()`); await wait(200);
  await evalJs(`(()=>{ const f = document.querySelector('.sb-add'); f.t.value = 'Anime OST'; f.f.value = 'link'; f.f.dispatchEvent(new Event('change', { bubbles: true })); f.r.value = 'claims'; f.url.value = 'https://example.com/ost'; f.requestSubmit(); })()`);
  check('a commercial track is added and shows amber CLAIMS', await waitFor(`/ANIME OST/i.test(document.querySelector('.sb-name')?.textContent || '') && document.querySelector('.sb-crt').classList.contains('warn') && /▲ CLAIMS/.test(document.querySelector('.sb-grid').textContent)`, 5000), await evalJs(`(document.querySelector('.sb-name')?.textContent || 'no name') + ' | ' + document.querySelector('.sb-crt')?.className + ' | ' + (document.querySelector('.wc-msg')?.textContent || '') + ' | ' + document.querySelector('.sb-grid')?.textContent.replace(/\\s+/g, ' ').slice(0, 120)`));
  await evalJs(`document.querySelector('[data-check="cleared"]').click()`);
  check('03 CLEARED takes the amber away', await waitFor(`!document.querySelector('.sb-crt').classList.contains('warn') && /▲ CLEARED/.test(document.querySelector('.sb-grid').textContent)`, 4000));
  await evalJs(`document.querySelector('[data-view="list"]').click()`);
  check('LIST shows it as a row', await waitFor(`/ANIME OST/.test(document.querySelector('.sb-list')?.textContent || '')`, 2000));
  check('the studio and the library do not list sounds', await evalJs(`(async()=>{ const s = await import('/js/store.js'); return (await s.listNotes('music')).filter((n) => n.meta?.kind === 'sound').length === 1; })()`));
  noErrors('music pages');
});

scenario('business room on the shared parts: entries, verdict, plan, links, map', async () => {
  await fresh('#/v/business');
  check('the room opens dark with the Business card', await waitFor(`!!document.querySelector('.b-header') && /BUSINESS/.test(document.querySelector('#ui-shell .ui-tc-t')?.textContent || '')`, 5000));
  await evalJs(`document.querySelector('#ui-shell [data-act="new"]').click()`);
  check('+ NEW ENTRY in the card opens a new entry, BUS-01', await waitFor(`!!document.querySelector('.b-title') && /BUS-01/.test(document.querySelector('#ui-shell').textContent)`, 4000));
  await evalJs(`(()=>{ const t = document.querySelector('.b-title'); t.value = 'Sticker shop'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  for (const k of ['money', 'want']) await evalJs(`document.querySelector('[data-vote="${k}"]').click()`);
  await evalJs(`document.querySelector('[data-vote="time"]').click()`); await evalJs(`document.querySelector('[data-vote="time"]').click()`);
  check('2 of 3 yes → GO', await waitFor(`/GO, START SMALL/.test(document.querySelector('#b-verdict').textContent) && document.querySelector('#b-status').textContent === 'GO'`, 3000));
  await evalJs(`(()=>{ document.querySelector('#b-step-in').value = 'Price 3 printers'; document.querySelector('#b-step-form').requestSubmit(); })()`);
  check('a plan step is added', await waitFor(`/0 \\/ 1 DONE/.test(document.querySelector('#b-plan-count').textContent)`, 3000));
  await evalJs(`(()=>{ const c = document.querySelector('[data-step="0"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('ticking it marks it done', await waitFor(`/1 \\/ 1 DONE/.test(document.querySelector('#b-plan-count').textContent)`, 3000));
  await evalJs(`document.querySelector('#ui-shell [data-act="home"]').click()`);
  check('◂ ALL ENTRIES: the card shows it with GO', await waitFor(`/STICKER SHOP/.test(document.querySelector('.b-grid')?.textContent || '') && !!document.querySelector('.b-grid .b-status--go')`, 4000));
  await evalJs(`document.querySelector('#ui-shell [data-act="map"]').click()`);
  check('MAP VIEW shows the map, and the card button turns into CARDS VIEW', await waitFor(`!!document.querySelector('.b-map') && /CARDS VIEW/.test(document.querySelector('#ui-shell').textContent)`, 3000));
  await evalJs(`document.querySelector('#ui-shell [data-act="map"]').click()`); await wait(300);
  await evalJs(`document.querySelector('.b-grid button.b-card').click()`); await wait(600);
  await evalJs(`document.querySelector('[data-act="del"]').click()`);
  check('DELETE asks with a second press', await evalJs(`/SURE/.test(document.querySelector('[data-act="del"]').textContent)`));
  await evalJs(`document.querySelector('[data-act="del"]').click()`);
  check('the second press deletes it', await waitFor(`!!document.querySelector('.b-header') && /0 ENTRIES/.test(document.querySelector('#ui-shell').textContent)`, 4000));
  noErrors('business room');
});

scenario('youtube Y3 + Y5: genre cabinets with a default channel, the cabinet page, the tray, one video\'s page', async () => {
  await fresh('#/s/youtube');
  await waitFor(`document.querySelectorAll('.pg-cab').length === 3`, 8000);
  await evalJs(`document.querySelector('[data-act="newcab"]').click()`);
  check('NEW CABINET on the star asks for a name, a default channel and the ranking', await waitFor(`!!document.querySelector('.yf-box select[name="channel"]') && !!document.querySelector('.yf-box select[name="rank"]')`, 3000));
  await evalJs(`(()=>{ const f = document.querySelector('.yf-box'); f.querySelector('input[name="name"]').value = 'Horror shorts'; f.querySelector('select[name="channel"]').value = 'Scribbles'; f.requestSubmit(); })()`);
  check('the new cabinet shows with its default channel', await waitFor(`/DEFAULT CHANNEL · SCRIBBLES/.test(document.querySelector('.pg-plate')?.textContent || '') && /HORROR SHORTS/i.test(document.querySelector('.pg-plate').textContent)`, 5000), await evalJs(`document.querySelector('.pg-plate')?.textContent.slice(0, 160)`));
  await evalJs(`document.querySelector('[data-act="cabpage"]').click()`);
  check('CABINET PAGE opens the cabinet + tray page (board Y5)', await waitFor(`location.hash === '#/v/youtube/cabinet/Horror%20shorts' && /CABINET \\+ TRAY/.test(document.querySelector('#ui-shell .ui-tc-t').textContent)`, 5000), await evalJs('location.hash'));
  check('four slots, the posted shelf and the tray', await evalJs(`document.querySelectorAll('.yc-slot').length === 4 && /POSTED · 0/.test(document.querySelector('.yc-posted').textContent) && /IDEAS TRAY/.test(document.querySelector('.yc-tray').textContent)`));
  await evalJs(`document.querySelector('[data-slot-new="1"]').click()`);
  await waitFor(`!!document.querySelector('[data-form="new"] input')`, 2000);
  await evalJs(`(()=>{ const f = document.querySelector('[data-form="new"]'); f.t.value = 'The mirror'; f.requestSubmit(); })()`);
  check('+ NEW VIDEO opens the new video\'s own page (board Y3)', await waitFor(`location.hash.endsWith('/video') && !!document.querySelector('.yv-rail') && document.querySelector('#yv-title').value === 'The mirror'`, 6000), await evalJs('location.hash'));
  check('it took the cabinet\'s channel: YouTube / SCRIBBLES · HORROR SHORTS', await waitFor(`/SCRIBBLES · HORROR SHORTS \\/ THE MIRROR/.test(document.querySelector('#ui-shell').textContent)`, 3000), await evalJs(`document.querySelector('#ui-shell .ui-tc-m')?.textContent`));
  check('the rail has six steps with IDEA now', await evalJs(`document.querySelectorAll('.yv-step').length === 6 && /IDEA · NOW/.test(document.querySelector('.yv-step.now').textContent)`));
  const vid = await evalJs(`location.hash.split('/')[3]`);
  await evalJs(`(()=>{ const s = document.querySelector('[data-f="channel"]'); s.value = 'Anovelty'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('changing the channel keeps it in its cabinet', await waitFor(`/ANOVELTY · HORROR SHORTS/.test(document.querySelector('#ui-shell').textContent)`, 3000) && await evalJs(`import('/js/store.js').then(async (s) => { const n = await s.getNote('${vid}'); return n.meta.cab === 'Horror shorts' && n.meta.channel === 'Anovelty'; })`));
  check('stats wait until it is live', await evalJs(`document.querySelector('[data-stat="views"]').disabled`));
  await evalJs(`document.querySelector('[data-mark="ready"]').click()`);
  check('MARK READY moves it to READY', await waitFor(`/READY · NOW/.test(document.querySelector('.yv-step.now')?.textContent || '')`, 3000));
  await evalJs(`document.querySelector('[data-mark="scheduled"]').click()`);
  await waitFor(`!!document.querySelector('[data-mark="posted"]')`, 3000);
  await evalJs(`document.querySelector('[data-mark="posted"]').click()`);
  check('MARK SCHEDULED then MARK LIVE: LIVE now, the numbers open', await waitFor(`/LIVE · NOW/.test(document.querySelector('.yv-step.now')?.textContent || '') && !document.querySelector('[data-stat="views"]').disabled`, 3000));
  await evalJs(`(()=>{ const i = document.querySelector('[data-stat="views"]'); i.value = '640'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('a number typed here is a stat event for this week', await waitFor(`import('/js/event-store.js').then(async (m) => (await m.allEvents()).some((e) => e.kind === 'stat' && e.video === '${vid}' && e.value === 640))`, 3000));
  await evalJs(`document.querySelector('[data-act="footage"]').click()`);
  await evalJs(`(()=>{ const t = document.querySelector('[data-f="footage"]'); t.value = 'Overgeared ep 12'; t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('FOOTAGE SOURCE is kept on the video', await waitFor(`import('/js/store.js').then(async (s) => (await s.getNote('${vid}')).meta.footage === 'Overgeared ep 12')`, 3000));
  await evalJs(`document.querySelector('[data-tab="thumbnails"]').click()`);
  check('the tabs switch: THUMBNAILS shows the versions and Pixlr', await waitFor(`!document.querySelector('[data-pane="thumbnails"]').hidden && !!document.querySelector('.yv-th-add') && location.hash.endsWith('/thumbnails')`, 2000));
  await evalJs(`document.querySelector('#ui-shell a[href^="#/v/youtube/cabinet/"]').click()`);
  check('◂ BACK TO THE CABINET; posted, it left the drawer for the shelf', await waitFor(`location.hash === '#/v/youtube/cabinet/Horror%20shorts' && /POSTED · 1/.test(document.querySelector('.yc-posted')?.textContent || '') && document.querySelectorAll('.yc-slot').length === 4`, 5000));
  await evalJs(`(()=>{ const f = document.querySelector('[data-form="jot"]'); f.t.value = 'Funny line from a show'; f.requestSubmit(); })()`);
  await waitFor(`[...document.querySelectorAll('.yc-it')].some((a) => /Funny line/.test(a.textContent))`, 3000);
  const idea = await evalJs(`import('/js/store.js').then(async (s) => (await s.listNotes('youtube')).find((n) => n.title === 'Funny line from a show').id)`);
  await evalJs(`document.querySelector('[data-into="${idea}"]').click()`);
  check('FILE INTO lists the cabinets with how full they are', await waitFor(`!!document.querySelector('.yc-into [data-file="Horror shorts"]') && /0 OF 4/.test(document.querySelector('.yc-into').textContent)`, 2000));
  await evalJs(`document.querySelector('.yc-into [data-file="Horror shorts"]').click()`);
  check('filing it puts it in the cabinet with the cabinet\'s channel', await waitFor(`import('/js/store.js').then(async (s) => { const n = await s.getNote('${idea}'); return n.meta.cab === 'Horror shorts' && n.meta.channel === 'Scribbles'; })`, 3000) && await waitFor(`document.querySelectorAll('.yc-folder').length === 1`, 3000));
  check('PLAN A VIDEO says whether it fits', await waitFor(`/FITS: (YES|NO)/.test(document.querySelector('.yc-fit')?.textContent || '')`, 2000));
  await evalJs(`document.querySelector('[data-form="plan"]').requestSubmit()`);
  check('PLACE IT IN THE WEEK gives it a goes-live date', await waitFor(`import('/js/store.js').then(async (s) => /^\\d{4}-\\d\\d-\\d\\d$/.test((await s.getNote('${idea}')).meta.postDate || ''))`, 3000));
  await evalJs(`location.hash = '#/s/youtube'`);
  await waitFor(`!!document.querySelector('.pg-cab[data-cab="Horror shorts"]')`, 6000);
  await evalJs(`document.querySelector('.pg-cab[data-cab="Horror shorts"]').click()`); await wait(300);
  await evalJs(`document.querySelector('[data-act="openfirst"]').click()`);
  check('OPEN CABINET opens the cabinet\'s line-art drawer, its folders the cabinet\'s videos', await waitFor(`location.hash === '#/m/youtube/cab/Horror%20shorts' && document.querySelectorAll('.la-fold').length === 4 && [...document.querySelectorAll('.la-fold')].some((b) => /Funny line from a show/i.test(b.getAttribute('aria-label')))`, 6000), await evalJs('location.hash'));
  // the header links stay the same on every page, and the last video is always one click away
  await evalJs(`location.hash = '#/v/youtube/${idea}/video'`);
  await waitFor(`!!document.querySelector('.yv-rail')`, 6000);
  const links = `[...document.querySelectorAll('#ui-shell .ui-tc-act > *')].map((a) => a.textContent.split(' · ')[0]).join('|')`;
  check('ONE VIDEO links STAR · CABINET · VIDEO (lit) · ROOM', await waitFor(`${links} === '◂ STAR|CABINET|VIDEO|ROOM' && /^VIDEO/.test(document.querySelector('#ui-shell [aria-current]')?.textContent || '')`, 3000), await evalJs(links));
  await evalJs(`[...document.querySelectorAll('#ui-shell a')].find((a) => /^CABINET/.test(a.textContent)).click()`);
  check('the cabinet page has the same links, the cabinet lit, the video still there', await waitFor(`location.hash === '#/v/youtube/cabinet/Horror%20shorts' && ${links} === '◂ STAR|CABINET|VIDEO|ROOM' && /^CABINET/.test(document.querySelector('#ui-shell [aria-current]')?.textContent || '')`, 5000), await evalJs(links));
  await evalJs(`[...document.querySelectorAll('#ui-shell a')].find((a) => a.textContent === 'ROOM').click()`);
  check('the room too, and VIDEO goes straight back to it', await waitFor(`location.hash === '#/v/youtube' && ${links}.startsWith('◂ STAR|CABINET|VIDEO|ROOM')`, 5000), await evalJs(links));
  await evalJs(`[...document.querySelectorAll('#ui-shell a')].find((a) => /^VIDEO/.test(a.textContent)).click()`);
  check('back on the same video', await waitFor(`location.hash === '#/v/youtube/${idea}/video'`, 5000), await evalJs('location.hash'));
  noErrors('youtube Y3 + Y5');
});

scenario('skills + stats (R3): rings, the plate, the last 30 days, Blasphemy cards kept once earned', async () => {
  await fresh('#/life/401');
  check('Life\'s skill hours page links to SKILLS + STATS', await waitFor(`!!document.querySelector('a.lf-go[href="#/life/stats"]')`, 6000));
  await evalJs(`(async () => {
    const s = await import('/js/store.js'); const ev = await import('/js/event-store.js');
    const at = (d, h) => new Date(d + 'T' + String(h).padStart(2, '0') + ':00:00').getTime();
    const today = new Date(); const d0 = (k) => { const x = new Date(today); x.setDate(x.getDate() - k); return x.toISOString().slice(0, 10); };
    const v = await s.createNote('youtube', { title: 'The door gag', meta: { stage: 'edit', log: [{ s: 'script', at: at(d0(6), 8) }, { s: 'edit', at: at(d0(4), 8) }] } });
    await ev.addEvent({ kind: 'focus', room: 'youtube', ref: v.id, start: at(d0(5), 9), end: at(d0(5), 9) + 90 * 60000, at: at(d0(5), 11) });
    await ev.addEvent({ kind: 'focus', room: 'youtube', ref: v.id, start: at(d0(3), 9), end: at(d0(3), 9) + 360 * 60000, at: at(d0(3), 16) });
    await s.createNote('music', { title: 'Night bus', meta: { kind: 'song', stage: 'done' } });
  })()`);
  await evalJs(`location.hash = '#/life/stats'`);
  check('the page shows OVERALL and five skill rings', await waitFor(`document.querySelectorAll('.sk3-a .gauge').length === 6 && document.querySelectorAll('.sk3 [data-skill]').length === 5`, 6000));
  check('the header card says SKILLS + STATS, with the Life links and SKILLS + STATS lit', await evalJs(`/SKILLS \\+ STATS/.test(document.querySelector('#ui-shell .ui-tc-t').textContent) && document.querySelector('#ui-shell [aria-current]')?.getAttribute('href') === '#/life/stats' && !!document.querySelector('#ui-shell a[href="#/life/000"]')`));
  check('editing time on the video counts toward EDITING (and a 6 H day is a long edit day)', await evalJs(`(() => { const g = document.querySelector('[data-skill="editing"]').getAttribute('aria-label'); return /level [2-9]/.test(g) && /LONG EDIT DAY/.test(document.querySelector('.sk3-b').textContent); })()`), await evalJs(`document.querySelector('[data-skill="editing"]').getAttribute('aria-label')`));
  await evalJs(`document.querySelector('[data-skill="scripting"]').click()`);
  check('picking SCRIPTING shows its plate, held by the video', await waitFor(`/SCRIPTING/.test(document.querySelector('.sk3-name').textContent) && document.querySelector('[data-skill="scripting"]').getAttribute('aria-pressed') === 'true'`, 2000));
  await evalJs(`document.querySelector('.sk3 .gain summary')?.click()`);
  check('a gain opens to say why', await waitFor(`/WHY \\+/.test(document.querySelector('.sk3 .gain[open] p')?.textContent || '')`, 2000));
  check('nine Blasphemy cards, FIRST SONG earned, the rest locked with their goals', await evalJs(`document.querySelectorAll('.sk3 .mk-card').length === 9 && /FIRST SONG, earned/.test([...document.querySelectorAll('.sk3 .mk-card:not(.lock)')].map((c) => c.getAttribute('aria-label')).join('|')) && document.querySelectorAll('.sk3 .mk-card.lock').length === 8`));
  check('an earned card is kept: its day is saved', await waitFor(`import('/js/store.js').then(async (s) => !!(await s.getSetting('stats:cards', {}))['mu-first-song'])`, 3000));
  noErrors('skills + stats');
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
