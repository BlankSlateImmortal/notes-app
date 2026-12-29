// ART: the story's pictures as they change on the laptop (js/art.js has the file rules, tools/art/ sends them). Read only.
// Small pictures load when they come near the screen; whatever was loaded once is kept on the phone and shows with no connection.
import { esc, titleCard } from './app.js';
import { getSetting, setSetting } from '../js/store.js';
import { client } from '../js/sync-gh.js';
import { readManifest, latest, sections, isNew, portion, needed } from '../js/art.js';

const LIST = 'art:list', SEEN = 'art:seen'; // { head, json } · { picture id: the change this phone has shown }
const PICS = 'story-art'; // Cache Storage; sw.js leaves it alone when the app updates
const LOOK_MS = 60000, MORE = 12, LANES = 4;
const whenOf = (iso) => { const d = new Date(iso); return `${d.toDateString() === new Date().toDateString() ? 'TODAY' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }).toUpperCase()} ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase()}`; };
const keyOf = (sha) => new URL(`../art-kept/${sha}`, import.meta.url).href; // never fetched, only a name in the cache

async function connect() {
  const cfg = (await getSetting('unf-sync', {})) || {};
  if (!cfg.repo || !cfg.token) return null;
  const gh = client(cfg), info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Story pictures only come from a private repo.');
  return gh;
}

export async function render(root) {
  let list = (await getSetting(LIST, null)) || { head: undefined, json: null };
  const seen = { ...(await getSetting(SEEN, {})) }, before = { ...seen }; // what was new when the screen opened stays marked until it closes
  let gh = null, busy = false, gone = false, problem = '', shown = MORE, view = null;
  const kept = await caches.open(PICS).catch(() => null);
  const urls = new Map(), coming = new Map(); // sha -> object URL · sha -> promise
  let lanes = 0; const line = [];

  document.body.classList.add('p-art');
  root.innerHTML = `${titleCard('art', 'STORY ART', 'FROM THE LAPTOP')}
    <section class="po-top pa-top" data-top hidden></section>
    <div class="po-err" data-err role="status" hidden></div>
    <div data-body class="pa-body"></div>`;
  const $ = (s) => root.querySelector(s);

  /* ---- pictures ---- */
  const turn = async (job) => { if (lanes >= LANES) await new Promise((r) => line.push(r)); lanes++; try { return await job(); } finally { lanes--; line.shift()?.(); } };
  /** An object URL for a picture: from the phone when it is there, else from the repo. */
  function load(sha) {
    if (urls.has(sha)) return Promise.resolve(urls.get(sha));
    if (!coming.has(sha)) coming.set(sha, turn(async () => {
      if (gone) throw new Error('closed');
      let blob = await (await kept?.match(keyOf(sha)))?.blob();
      if (!blob) {
        gh ||= await connect();
        if (!gh) throw new Error('not connected');
        blob = new Blob([await gh.blob(sha)], { type: 'image/webp' });
        await kept?.put(keyOf(sha), new Response(blob)).catch(() => {}); // a full phone still shows it
      }
      if (gone) throw new Error('closed');
      const url = URL.createObjectURL(blob); urls.set(sha, url); return url;
    }).finally(() => coming.delete(sha)));
    return coming.get(sha);
  }
  const fill = (img) => load(img.dataset.sha).then((u) => { img.src = u; img.parentElement.classList.remove('off'); }, () => { if (!gone) { img.parentElement.classList.add('off'); eye.observe(img); } });
  const eye = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { eye.unobserve(e.target); fill(e.target); } }, { root, rootMargin: '500px 0px' });
  /** A change counts as seen once its row was really on the screen. */
  const seer = new IntersectionObserver((es) => {
    let any = false;
    for (const e of es) if (e.isIntersecting && document.visibilityState === 'visible') { const p = find(e.target.dataset.id); seer.unobserve(e.target); if (p && isNew(p, seen)) { seen[p.id] = p.at; any = true; } }
    if (any) setSetting(SEEN, seen);
  }, { root, threshold: 0.6 });
  const find = (id) => list.json?.pics.find((p) => p.id === id);
  const watch = (el) => { el.querySelectorAll('img[data-sha]:not([src])').forEach((i) => eye.observe(i)); el.querySelectorAll('.pa-row').forEach((r) => seer.observe(r)); };

  /* ---- the page ---- */
  const img = (p) => `<img data-sha="${p.t}" alt="" decoding="async">`;
  const row = (p) => `<button type="button" class="pa-row" data-id="${esc(p.id)}"><span class="pa-th">${img(p)}</span><span class="pa-tx"><small><span>${whenOf(p.at)}</span>${isNew(p, before) ? '<b>NEW</b>' : ''}</small><strong>${esc(p.name)}</strong><em>${esc(p.note)}</em>${p.before ? '<i>BEFORE / AFTER</i>' : ''}</span></button>`;
  const cell = (p) => `<button type="button" class="pa-th" data-id="${esc(p.id)}" aria-label="${esc(p.name)}">${img(p)}</button>`;
  const grid = (secs, tag) => secs.map((s) => `<section class="pa-kind" id="${tag}-${esc(s.kind)}"><h3 class="pa-k"><span>${esc(s.kind)}</span><b>${s.count}</b></h3>${s.groups.map((g) => `${g.name ? `<h4>${esc(g.name)}</h4>` : ''}<div class="pa-grid">${g.pics.map(cell).join('')}</div>`).join('')}</section>`).join('');

  function top() {
    const p = list.json?.progress, el = $('[data-top]');
    el.hidden = !p; if (!p) return;
    const k = portion(p.text);
    el.innerHTML = `<div class="pa-prog">${esc(p.text)}</div>${k == null ? '' : `<div class="p-bar"><i style="width:${Math.round(k * 100)}%"></i></div>`}`;
  }
  function news(l) {
    const n = l.filter((p) => isNew(p, before)).length;
    return `<h2 class="pa-h"><span>LATEST</span>${n ? `<b>${n} NEW</b>` : ''}</h2><div class="p-sec">${l.slice(0, shown).map(row).join('') || '<div class="p-empty">No changes yet.</div>'}</div>${l.length > shown ? `<button type="button" class="p-btn dash" data-more>SHOW ${Math.min(MORE, l.length - shown)} MORE</button>` : ''}`;
  }
  function paint() {
    const m = list.json, body = $('[data-body]'), open = !!root.querySelector('[data-old]')?.open, y = root.scrollTop;
    top();
    if (!m) { body.innerHTML = problem ? '' : `<div class="p-empty">${list.head === undefined ? 'Looking for pictures…' : 'No pictures sent yet. They show up here after the laptop\'s first sync.'}</div>`; return; }
    const using = sections(m, true), old = sections(m, false), count = (s) => s.reduce((n, x) => n + x.count, 0);
    body.innerHTML = `<section class="p-sec" data-news>${news(latest(m))}</section>
      <section class="p-sec"><h2 class="pa-h"><span>USING</span><b>${count(using)}</b></h2>
        ${using.length > 1 ? `<div class="pa-jump">${using.map((s) => `<button type="button" class="pt-chip" data-jump="use-${esc(s.kind)}">${esc(s.kind.toUpperCase())}</button>`).join('')}</div>` : ''}${grid(using, 'use')}</section>
      ${old.length ? `<details class="pa-old" data-old${open ? ' open' : ''}><summary class="pa-h"><span>NOT USING</span><b>${count(old)}</b></summary><div data-oldin>${open ? grid(old, 'old') : ''}</div></details>` : ''}`;
    root.scrollTop = y; watch(body);
    root.querySelectorAll('img[data-sha]').forEach((i) => { const u = urls.get(i.dataset.sha); if (u) { i.src = u; eye.unobserve(i); } });
  }
  function err() { const e = $('[data-err]'); e.textContent = problem; e.hidden = !problem; }

  async function look() {
    if (busy || gone) return;
    if (navigator.onLine === false) { problem = list.json ? 'No connection. Showing what this phone has kept.' : 'No connection, and nothing kept on this phone yet.'; err(); if (!list.json) paint(); return; }
    busy = true;
    const had = problem;
    try {
      gh ||= await connect();
      if (!gh) { problem = 'Connect the private repo first: School, then Edit, then Sync.'; return; }
      const next = await readManifest({ gh, cache: list }), moved = next !== list;
      if (gone) return;
      problem = '';
      if (moved) { list = next; await setSetting(LIST, list); if (!gone) paint(); tidy(); }
      else if (had) root.querySelectorAll('.off img').forEach((i) => { eye.unobserve(i); eye.observe(i); });
    } catch (e) { problem = e instanceof TypeError ? 'Could not reach GitHub. Trying again shortly.' : e.message; }
    finally { busy = false; if (!gone) { err(); if (!list.json) paint(); } }
  }
  /** Forget pictures and marks nobody needs any more. */
  async function tidy() {
    if (!list.json) return;
    const n = needed(list.json), keep = new Set([...n.thumbs, ...n.fulls].map(keyOf)), ids = new Set(list.json.pics.map((p) => p.id));
    for (const k of (await kept?.keys()) || []) if (!keep.has(k.url)) await kept.delete(k);
    for (const id of Object.keys(seen)) if (!ids.has(id)) delete seen[id];
    setSetting(SEEN, seen);
  }

  /* ---- one picture, full size ---- */
  function openPic(p) {
    if (view) return;
    if (isNew(p, seen)) { seen[p.id] = p.at; setSetting(SEEN, seen); }
    const from = document.activeElement, el = document.createElement('div');
    el.className = 'pa-view'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', p.name);
    const tab = (k, t) => `<button type="button" data-show="${k}" aria-pressed="false">${t}</button>`;
    el.innerHTML = `<div class="pa-bar"><span>${esc([p.group || p.kind, p.using ? '' : 'not using'].filter(Boolean).join(' · '))}</span><button type="button" data-shut aria-label="Close">✕</button></div>
      <div class="pa-stage" data-stage></div>
      <div class="pa-cap">${p.before ? `<div class="p-pick">${tab('now', 'AFTER')}${tab('before', 'BEFORE')}${tab('both', 'BOTH')}</div>` : ''}<strong>${esc(p.name)}</strong><p>${esc(p.at ? p.note : '')}</p>${p.at ? `<small>${whenOf(p.at)}</small>` : ''}</div>`;
    const stage = el.querySelector('[data-stage]');
    const show = (k) => {
      el.querySelectorAll('[data-show]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.show === k)));
      stage.className = `pa-stage${k === 'both' ? ' both' : ''}`;
      stage.innerHTML = (k === 'both' ? [['BEFORE', p.before], ['AFTER', p]] : [['', k === 'before' ? p.before : p]]).map(([t, x]) => `<figure>${t ? `<figcaption>${t}</figcaption>` : ''}<img data-f="${x.f}" data-t="${x.t}" width="${Number(x.w) || 3}" height="${Number(x.h) || 2}" alt="${esc(x.name)}"><span class="pa-msg" role="status"></span></figure>`).join('');
      stage.querySelectorAll('img').forEach(async (i) => {
        const msg = i.nextElementSibling, live = () => i.isConnected && !i.dataset.full;
        load(i.dataset.t).then((u) => { if (live()) i.src = u; }, () => {});
        try { const u = await load(i.dataset.f); i.dataset.full = '1'; i.src = u; }
        catch { if (live()) msg.textContent = 'The full picture needs a connection.'; }
      });
    };
    const key = (e) => { if (e.key === 'Escape') history.back(); };
    const pop = () => view?.shut();
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-show]');
      if (b) show(b.dataset.show);
      else if (e.target.closest('[data-shut]')) history.back();
      else if (e.target.matches('.pa-stage img') && !stage.classList.contains('both')) { // tap: as tall as the screen, slide sideways
        const r = e.target.getBoundingClientRect(), at = (e.clientX - r.left) / r.width;
        stage.classList.toggle('big'); stage.scrollLeft = stage.scrollWidth * at - stage.clientWidth / 2;
      }
    });
    view = { shut() { view = null; el.remove(); document.removeEventListener('keydown', key); window.removeEventListener('popstate', pop); if (from?.isConnected) from.focus({ preventScroll: true }); } };
    document.body.append(el); show('now'); el.querySelector('[data-shut]').focus();
    history.pushState({ art: 1 }, ''); // the phone's back button closes the picture, not the screen
    window.addEventListener('popstate', pop); document.addEventListener('keydown', key);
  }

  const onClick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) { const p = find(b.dataset.id); if (p) openPic(p); }
    else if (b.dataset.jump) document.getElementById(b.dataset.jump)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    else if ('more' in b.dataset) { shown += MORE; paint(); }
  };
  const onToggle = (e) => { const box = e.target.matches?.('[data-old]') && e.target.open && e.target.querySelector('[data-oldin]'); if (box && !box.firstChild) { box.innerHTML = grid(sections(list.json, false), 'old'); watch(box); } };
  const onBack = () => { if (document.visibilityState === 'visible') look(); };
  root.addEventListener('click', onClick); root.addEventListener('toggle', onToggle, true);
  document.addEventListener('visibilitychange', onBack); window.addEventListener('online', look);
  const t = setInterval(onBack, LOOK_MS);
  paint(); look();
  return () => {
    gone = true; clearInterval(t); eye.disconnect(); seer.disconnect(); view?.shut(); line.splice(0).forEach((r) => r());
    document.body.classList.remove('p-art');
    root.removeEventListener('click', onClick); root.removeEventListener('toggle', onToggle, true);
    document.removeEventListener('visibilitychange', onBack); window.removeEventListener('online', look);
    for (const u of urls.values()) URL.revokeObjectURL(u);
  };
}
