// The line-art cabinet (plan 8.4 + 8.5, board H2): one cabinet of the space home, drawn as white lines in 3D CSS (black faces
// hide the lines behind them). It swings in and its drawer slides out; a game-style selector glides to the tab you point at
// and the folders push on each other; a click takes a folder half out, held by its tab; opening it lifts it clear, turns it
// on its side (the tab ends up on the right), opens it like a book, and the inside is a portal into what it opens: the room
// itself (the real page, live, clipped to the folder's page) or, for a folder with papers, the file you leaf through
// (js/cabinet/file.js, unchanged). The way back plays the same thing in reverse.
//
// The cabinet lives in a fixed layer on <body>, not in #app, so it outlives the route change while the camera goes through.
import { esc, THEME_COLOR, ZOOMED_KEY } from '../ui.js';
import { loadGsap, starsSVG } from './gsap.js';
import { agoLabel } from './orbit.js';
import { openFileView } from './file.js';
import { sound } from './sound.js';

const P = 1700; // perspective, px
const PULL = 330; // how far the drawer slides out
const LIFT = -300; // how high an opened folder rises
const SLOTS = 4;
const TABX = [0.06, 0.62, 0.34, 0.0];
const FW = 330, FH = 250; // a folder, px
const IW = FH - 32, IH = FW - 32; // its page after the quarter turn (inset 16)
const SCRAMBLE = { chars: '✦·+*.', speed: 0.7 };
const up = (s) => String(s || '').toUpperCase();
const T = (x, y, z, rot = '') => `translate3d(${x}px,${y}px,${z}px)${rot ? ` ${rot}` : ''}`;
const face = (w, h, tr, inner = '', cls = 'la-f') => `<div class="${cls}" style="width:${w}px;height:${h}px;transform:${tr}">${inner}</div>`;
const papersOf = (f) => [{ ...f, name: f.paperName || f.name }, ...(f.children || [])];
const hasPapers = (f) => (f.children || []).length > 0;

function cabinetHTML(cab, folders) {
  // the body: x -190..190, y -110..430, z -460..0
  const body = face(360, 250, T(-180, -100, -455))
    + face(380, 460, T(-190, -110, 0, 'rotateX(-90deg)'))
    + face(460, 540, T(190, -110, 0, 'rotateY(90deg)'), '<i class="la-seam"></i>')
    + face(380, 270, T(-190, -110, 0), '<i class="la-frame"></i>', 'la-f la-ghost')
    + face(380, 270, T(-190, 160, 0), '<i class="la-handle" style="left:135px;top:40px"></i><i class="la-card"></i>');
  const off = SLOTS - folders.length; // fewer than 4: they fill the front slots
  const slots = folders.map((f, k) => {
    const s = k + off;
    const tx = Math.round(TABX[s] * (FW - 104)) + (TABX[s] === 0 ? 8 : 0);
    return `<div class="la-slot" style="transform:${T(-165, -110, -310 + 80 * s)}">`
      + `<button class="la-fold" type="button" data-k="${k}" aria-label="${esc(f.name)} folder${f.external ? ', opens its own site' : ''}">`
      + `<span class="inside"></span><span class="tab" style="left:${tx}px"><span>${esc(up(f.name))}</span></span>`
      + `<span class="cover"><span class="no">Nº${esc(f.num || '')}</span></span></button></div>`;
  }).join('');
  // the drawer, slid out along z: x -180..180, front y -45..145, sides y -20..145, z -440..0
  const drawer = `<div class="la-drawer">${face(360, 440, T(-180, 145, 0, 'rotateX(-90deg)'))}${face(360, 165, T(-180, -20, -440))}`
    + `${face(440, 165, T(-180, -20, 0, 'rotateY(90deg)'))}${slots}${face(440, 165, T(180, -20, 0, 'rotateY(90deg)'))}`
    + `${face(372, 190, T(-186, -45, 0), `<i class="la-handle" style="left:131px;top:118px"></i><b class="la-label">${esc(up(cab.name))}</b>`)}</div>`;
  return body + drawer;
}

/**
 * Mount one cabinet. opts: { cabinet, rank, openFolder (id: open it at once), sync, onBack() }.
 * Resolves { setSync(d), destroy() } or null if GSAP can't load. Reads window.__vaultsVeil (the router's way back from a room).
 */
export async function mountLineart(el, opts = {}) {
  let g;
  try { g = await loadGsap(); } catch (err) { console.warn('Line-art cabinet unavailable:', err.message); return null; }
  const cab = opts.cabinet;
  // back to front: the folder opened last sits at the front of the drawer
  const folders = [...cab.folders].sort((a, b) => (a.last || 0) - (b.last || 0));
  const N = folders.length;

  const root = document.createElement('div');
  root.className = 'la';
  root.innerHTML = `
    <svg class="sp-sky la-sky" aria-hidden="true" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">${starsSVG(1600, 1000, 170, 11)}</svg>
    <div class="la-stage"><div class="la-world">${cabinetHTML(cab, folders)}</div></div>
    <div class="la-sel" aria-hidden="true"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><b class="chev"></b></div>
    <aside class="la-panel">
      <button class="la-back" type="button" data-act="orbit">◀ ORBIT</button>
      <div class="sp-k">CABINET Nº${esc(cab.num)} · ${esc(up(cab.name))} · ORBIT ${(opts.rank ?? 0) + 1}</div>
      <div class="la-rows">${folders.map((f, k) => ({ f, k })).reverse().map(({ f, k }) => `<button class="la-row" type="button" data-k="${k}"><span>${esc(f.num || '')}</span><b>${esc(up(f.name))}</b><i>${f.external ? 'LINK ↗' : f.status || agoLabel(f.last)}</i></button>`).join('')}</div>
      <div class="la-snip">
        <div class="sp-k la-sk">POINT AT A FOLDER</div>
        <div class="la-st"></div>
        <div class="sp-k la-sub"></div>
        <div class="sp-k la-ik">INSIDE</div>
        <div class="la-papers"></div>
      </div>
      <div class="la-acts">
        <button class="sp-btn" type="button" data-act="putback">PUT BACK</button>
        <button class="sp-btn sp-btn--main" type="button" data-act="open" disabled>OPEN FOLDER</button>
      </div>
    </aside>
    <div class="sp-k la-foot">POINT · CLICK TO TAKE ONE OUT · CLICK AGAIN TO OPEN · ESC PUTS IT BACK</div>`;
  document.body.appendChild(root);
  el.innerHTML = `<h1 class="sr-only">${esc(cab.name)} cabinet</h1>`;

  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const E = {
    stage: $('.la-stage'), world: $('.la-world'), drawer: $('.la-drawer'), faces: $$('.la-f'), folds: $$('.la-fold'), sel: $('.la-sel'),
    panel: $('.la-panel'), foot: $('.la-foot'), rows: $$('.la-row'), sk: $('.la-sk'), st: $('.la-st'), sub: $('.la-sub'), ik: $('.la-ik'),
    papers: $('.la-papers'), open: $('[data-act="open"]'),
  };
  E.covers = E.folds.map((f) => f.querySelector('.cover'));
  E.tabs = E.folds.map((f) => f.querySelector('.tab'));
  E.insides = E.folds.map((f) => f.querySelector('.inside'));

  let alive = true;
  let busy = true; // arrival, opening, closing
  let hovered = null;
  let pulled = null;
  let openK = null;
  let openTl = null;
  let track = null; // the folder whose tab the selector frames
  let fp = null; // the selector's current rect (it glides toward the tab's)
  let pad = 7;
  let portal = null; // { target, bg } while a room shows through the open folder
  let diving = false; // the camera is going through: destroy() waits for it
  let destroyWanted = false;
  let fileView = null;
  let syncLabel = opts.sync || 'this device';
  let lay = { ox: 0, oy: 0, k: 1 };

  /* ---------- layout ---------- */
  // The camera is the board's; a smaller screen scales the whole projected picture (a 2D scale on the stage), because GSAP's
  // scale on the world is 2D and would leave the cabinet's depth at full size.
  const baseCam = () => ({ rotationX: -34, rotationY: -30, scale: 0.8, x: 0, y: 0, z: 0 });
  function size() {
    const w = E.stage.clientWidth || 600, h = E.stage.clientHeight || 600;
    lay = { ox: w * 0.47, oy: h * 0.45, k: Math.max(0.4, Math.min(w / 640, h / 860, 1)) };
    E.stage.style.perspectiveOrigin = `${lay.ox}px ${lay.oy}px`;
    E.stage.style.transformOrigin = `${lay.ox}px ${lay.oy}px`;
    E.stage.style.transform = `scale(${lay.k.toFixed(4)})`;
    E.world.style.left = `${lay.ox}px`;
    E.world.style.top = `${lay.oy}px`;
    if (!busy && openK == null) g.set(E.world, baseCam());
  }
  const ro = new ResizeObserver(size);
  ro.observe(E.stage);
  size();

  /* ---------- every frame: the selector, the portal ---------- */
  function tick() {
    if (!alive) return;
    if (track != null) {
      const r = E.tabs[track].getBoundingClientRect();
      const ft = { l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad * 0.4 };
      if (!fp) fp = { ...ft };
      for (const k in fp) fp[k] += (ft[k] - fp[k]) * 0.3;
      const st = E.sel.style;
      st.left = `${fp.l.toFixed(1)}px`; st.top = `${fp.t.toFixed(1)}px`;
      st.width = `${(fp.r - fp.l).toFixed(1)}px`; st.height = `${(fp.b - fp.t).toFixed(1)}px`;
    }
    if (portal && openK != null) {
      // the room is clipped to the open folder's page, a miniature of the whole screen that grows to exactly full size
      const r = E.insides[openK].getBoundingClientRect();
      const W = innerWidth, H = innerHeight;
      const w = r.width, h = r.height;
      if (r.left <= 0 && r.top <= 0 && r.right >= W && r.bottom >= H) {
        portal.bg.style.clipPath = 'none';
        portal.target.style.transform = 'none';
      } else {
        portal.bg.style.clipPath = `inset(${r.top.toFixed(1)}px ${(W - r.right).toFixed(1)}px ${(H - r.bottom).toFixed(1)}px ${r.left.toFixed(1)}px)`;
        const sc = Math.min(1, w / W, h / H);
        portal.target.style.transform = `translate(${(r.left + (w - W * sc) / 2).toFixed(1)}px, ${(r.top + (h - H * sc) / 2).toFixed(1)}px) scale(${sc.toFixed(4)})`;
      }
    }
  }
  g.ticker.add(tick);
  const chev = g.to(E.sel.querySelector('.chev'), { y: -3, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });

  /* ---------- the panel ---------- */
  function setSnip(k, held) {
    const f = k == null ? null : folders[k];
    E.sk.textContent = !f ? 'POINT AT A FOLDER' : `${held ? 'IN HAND' : 'FOLDER'} · Nº${f.num || ''} · ${f.external ? 'LINK ↗' : f.status || agoLabel(f.last)}`;
    if (f) g.to(E.st, { overwrite: true, duration: 0.5, scrambleText: { text: up(f.name), ...SCRAMBLE } }); else { g.killTweensOf(E.st); E.st.textContent = ''; }
    E.sub.textContent = !f ? `${N} FOLDER${N === 1 ? '' : 'S'} · 4 MAX` : f.external ? 'OPENS ITS OWN SITE ↗' : hasPapers(f) ? `A FILE · ${papersOf(f).length} PAPERS` : up(f.meta);
    const list = !f ? [] : f.external ? [] : hasPapers(f) ? papersOf(f).map((p) => [p.num || '', p.name])
      : (f.peek?.recent || []).map((r) => [agoLabel(r.at), r.title || 'Untitled']);
    E.ik.hidden = !f || !list.length;
    E.papers.innerHTML = list.slice(0, 5).map(([a, b]) => `<div class="la-p"><small>${esc(up(a))}</small><span>${esc(b)}</span></div>`).join('');
    E.open.disabled = !held;
    E.open.textContent = f?.external ? 'OPEN SITE ↗' : hasPapers(f || {}) ? 'OPEN FILE' : 'OPEN FOLDER';
  }

  /* ---------- the arrival ---------- */
  function settle() {
    g.set(E.world, baseCam());
    g.set(E.drawer, { z: PULL });
    g.set([...E.faces, ...E.folds], { opacity: 1 });
    g.set([E.panel, E.foot], { autoAlpha: 1 });
  }
  let arrival = null;
  function arrive() {
    arrival = g.timeline({ onComplete: () => { busy = false; arrival = null; } })
      .fromTo(E.world, { x: 0, y: 0, z: 0, rotationX: -10, rotationY: -70, scale: 0.45 }, { ...baseCam(), duration: 1.6, ease: 'power3.inOut' })
      .from(E.faces, { opacity: 0, duration: 0.25, stagger: { each: 0.03, from: 'random' } }, 0.1)
      .fromTo(E.drawer, { z: 0 }, { z: PULL, duration: 1, ease: 'power3.out' }, 1.2)
      .add(() => sound.drawer(), 1.2)
      .from(E.folds, { y: 70, opacity: 0, duration: 0.6, ease: 'back.out(1.6)', stagger: 0.08 }, 1.5)
      .from([E.panel, E.foot], { autoAlpha: 0, x: 30, duration: 0.6, ease: 'power3.out' }, 1.3);
  }
  const skipArrival = () => { if (arrival) arrival.progress(1); };

  /* ---------- point, pull, put back ---------- */
  function showSel(k, p) {
    track = k; pad = p;
    g.to(E.sel, { opacity: 1, duration: 0.2, overwrite: 'auto' });
  }
  function hideSel() { track = null; fp = null; g.to(E.sel, { opacity: 0, duration: 0.2, overwrite: 'auto' }); }
  function hover(k) {
    if (busy || pulled != null || k === hovered) return;
    if (k != null) sound.tick();
    hovered = k;
    E.folds.forEach((f, i) => {
      // the pointed-at folder lifts; the ones in front lean forward and the ones behind lean back, as if pushed
      const v = k == null ? { y: 0, rotationX: 0 } : i === k ? { y: -46, rotationX: 0 } : i > k ? { y: 0, rotationX: -9 + (i - k) * 2 } : { y: 0, rotationX: 7 - (k - i) * 1.5 };
      g.to(f, { ...v, duration: 0.5, ease: 'power3.out', overwrite: 'auto' });
    });
    E.rows.forEach((r) => r.classList.toggle('on', +r.dataset.k === k));
    if (k == null) { hideSel(); setSnip(null); return; }
    showSel(k, 7);
    setSnip(k, false);
  }
  // 3.3 carried over: taking a folder out takes a history entry, so Back puts it back
  let entry = false;
  let fileEntry = false;
  let ignorePop = false;
  const leave = (which) => {
    if (which === 'file' ? !fileEntry : !entry) return Promise.resolve();
    if (which === 'file') fileEntry = false; else entry = false;
    ignorePop = true;
    return new Promise((res) => {
      const done = () => { removeEventListener('popstate', done); ignorePop = false; res(); };
      addEventListener('popstate', done);
      setTimeout(done, 400);
      history.back();
    });
  };
  function pull(k, { instant = false } = {}) {
    if (busy && !instant) return;
    if (pulled === k) { open(); return; }
    if (pulled != null) E.folds[pulled].classList.remove('on');
    pulled = k; hovered = k;
    const d = instant ? 0 : 1;
    // taken half out, held by its tab; the folders in front lean away to make room
    E.folds.forEach((f, i) => g.to(f, i === k ? { y: -120, rotationX: -3, duration: 0.7 * d, ease: 'power3.out', overwrite: 'auto' } : { y: 0, rotationX: i > k ? -13 : 5, duration: 0.6 * d, ease: 'power3.out', overwrite: 'auto' }));
    showSel(k, 3);
    if (!instant) { g.fromTo(E.sel, { scale: 1.35, opacity: 0.4 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(3)', transformOrigin: '50% 50%' }); sound.lift(); }
    E.folds[k].classList.add('on');
    E.rows.forEach((r) => r.classList.toggle('on', +r.dataset.k === k));
    setSnip(k, true);
    E.folds[k].focus({ preventScroll: true });
    if (!entry) { try { history.pushState({ cabinetPulled: true }, ''); entry = true; } catch { /* no history */ } }
  }
  function drop() {
    if (pulled == null) return null;
    const k = pulled;
    pulled = null; hovered = -1;
    E.folds[k].classList.remove('on');
    sound.drop();
    hover(null);
    return k;
  }
  function putBack() { if (busy) return; const k = drop(); leave('pulled'); if (k != null) E.folds[k].focus({ preventScroll: true }); }

  /* ---------- open: lift, quarter turn, open like a book ---------- */
  // Camera maths: after the lift and the quarter turn (about the folder's bottom centre) the folder's centre is at (CX, CY, ZL)
  // in the cabinet's space; at(F) puts the camera so that centre lands mid-screen, magnified F times by the perspective.
  function camFor(k) {
    const s = k + (SLOTS - N);
    const CX = FH / 2, CY = -110 + LIFT + FH, ZL = -310 + 80 * s + PULL;
    const zk = lay.k; // the stage's 2D scale: screen px = zk × stage px about the perspective origin (which it keeps in place)
    const dx = (innerWidth / 2 - (E.stage.offsetLeft + lay.ox)) / zk, dy = (innerHeight / 2 - (E.stage.offsetTop + lay.oy)) / zk;
    const at = (F) => ({ x: dx / F - CX, y: dy / F - CY, z: P * (1 - 1 / F) - ZL });
    return { at, F1: P / (P - ZL), F2: Math.max(innerWidth / (IW * zk), innerHeight / (IH * zk)) * 1.08 };
  }
  function openA(k, tl = g.timeline({ paused: true })) {
    const fold = E.folds[k];
    const others = E.folds.filter((x, i) => i !== k);
    const { at, F1 } = camFor(k);
    const a1 = at(F1);
    return tl
      .to(fold, { y: LIFT, rotationX: 0, duration: 0.8, ease: 'power2.inOut' }, 0)
      .to(others, { y: 0, rotationX: 0, opacity: 0.1, duration: 0.6 }, 0)
      .to(E.faces, { opacity: 0.1, duration: 0.8 }, 0.3)
      .to([E.panel, E.foot], { autoAlpha: 0, duration: 0.3 }, 0)
      .to(E.sel, { autoAlpha: 0, duration: 0.3 }, 0.6)
      .to(E.world, { rotationX: 0, rotationY: 0, scale: 1, x: a1.x, y: a1.y, z: a1.z, duration: 1.1, ease: 'power3.inOut' }, 0.25)
      .to(fold, { rotation: 90, duration: 0.7, ease: 'back.inOut(1.2)' }, 1.35)
      .to(E.covers[k], { rotationX: -172, duration: 0.9, ease: 'power2.inOut' }, 2.1);
  }
  // the camera goes through the open page and what is inside takes the screen
  function addDive(tl, k, t0, show) {
    const { at, F1, F2 } = camFor(k);
    const cam = { F: F1 };
    return tl
      .fromTo(show, { opacity: 0 }, { opacity: 1, duration: 0.35 }, t0)
      .to([E.covers[k], E.tabs[k]], { opacity: 0, duration: 0.5 }, t0 + 0.4)
      .to(cam, { F: F2, duration: 1.05, ease: 'power3.in', onUpdate: () => g.set(E.world, at(cam.F)) }, t0 + 0.2);
  }
  // The room's colour fills the page; the room itself (#app, or the router's still copy on the way back) is the miniature.
  function makePortal(target, color) {
    const bg = document.createElement('div');
    bg.className = 'la-portal';
    bg.style.background = color;
    document.body.appendChild(bg);
    target.style.cssText += ';position:fixed;inset:0;z-index:950;overflow:hidden;transform-origin:0 0;pointer-events:none;opacity:0';
    portal = { target, bg };
    return [bg, target];
  }
  function endPortal({ keepTarget = false } = {}) {
    if (!portal) return;
    portal.bg.remove();
    if (keepTarget) portal.target.style.cssText = ''; else portal.target.remove();
    portal = null;
  }
  const play = (tl, scale = 1) => new Promise((res) => { tl.eventCallback('onComplete', res); tl.timeScale(scale).play(); });

  async function open() {
    if (busy || pulled == null) return;
    const k = pulled;
    const f = folders[k];
    if (f.external) { window.open(f.href, '_blank', 'noopener'); putBack(); return; } // Epitaph: its own site, at once
    busy = true; openK = k; track = null;
    sound.whoosh();
    openTl = openA(k);
    await play(openTl);
    if (!alive) return;
    if (hasPapers(f)) { showFile(k, { index: 0 }); busy = false; return; }
    await intoRoom(k, f);
  }
  async function intoRoom(k, f) {
    diving = true;
    await leave('pulled');
    try { sessionStorage.setItem(ZOOMED_KEY, JSON.stringify({ id: f.id, at: Date.now(), from: 'lineart', cab: cab.id })); } catch { /* private mode */ }
    const app = document.getElementById('app');
    const show = makePortal(app, THEME_COLOR[f.theme] || '#e8eaf2');
    const routed = new Promise((res) => {
      const done = () => { window.removeEventListener('vaults:routed', done); res(); };
      window.addEventListener('vaults:routed', done);
      setTimeout(done, 1500);
    });
    location.hash = f.href.replace(/^#/, '');
    await routed;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const tl = addDive(g.timeline({ paused: true }), k, 0, show);
    await play(tl);
    endPortal({ keepTarget: true });
    diving = false;
    teardown();
  }
  // close: the open file goes back (or the way back from a room ends) and the folder turns back and drops into your hand
  function close() {
    if (!openTl) return;
    busy = true;
    const tl = openTl;
    tl.eventCallback('onComplete', null);
    tl.eventCallback('onReverseComplete', () => {
      openTl = null; openK = null; busy = false;
      if (pulled != null) { showSel(pulled, 3); g.to(E.sel, { autoAlpha: 1, duration: 0.3 }); E.folds[pulled].focus({ preventScroll: true }); }
    });
    sound.drop();
    tl.timeScale(1.4).reverse();
  }

  /* ---------- a folder with papers: the file (js/cabinet/file.js, as it is) grows out of the open page ---------- */
  function showFile(k, { index = 0, instant = false } = {}) {
    const f = folders[k];
    fileView = openFileView({
      folder: f, papers: papersOf(f), index, from: E.insides[k].getBoundingClientRect(), sync: syncLabel, instant,
      onFlip: () => sound.tick(),
      onOpen: (paper, rect) => openFromFile(paper, rect),
      onClose: () => { fileView = null; leave('file'); close(); },
    });
    if (!instant) sound.lift();
    try { history.pushState({ cabinetFile: true }, ''); fileEntry = true; } catch { /* no history */ }
  }
  // Opening a paper: the real page grows out of the paper while the file falls away (the rendered cabinet's 2026-12-02 way).
  async function openFromFile(f, rect) {
    const fv = fileView;
    if (!fv || !rect) return;
    fileView = null;
    diving = true;
    const app = document.getElementById('app');
    const W = innerWidth, H = innerHeight;
    const k = Math.max(rect.width / W, rect.height / H);
    const vw = rect.width / k, vh = rect.height / k;
    const ox = (W - vw) / 2;
    const start = { transform: `translate(${rect.left - ox * k}px, ${rect.top}px) scale(${k})`, clipPath: `inset(0px ${W - ox - vw}px ${H - vh}px ${ox}px round ${6 / k}px)` };
    const end = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    app.style.cssText = `position:fixed;inset:0;z-index:950;overflow:hidden;transform-origin:0 0;opacity:0;transform:${start.transform};clip-path:${start.clipPath}`;
    sound.whoosh();
    await leave('file');
    await leave('pulled');
    try { sessionStorage.setItem(ZOOMED_KEY, JSON.stringify({ id: f.id, at: Date.now(), from: 'file', cab: cab.id })); } catch { /* private mode */ }
    const routed = new Promise((res) => {
      const done = () => { window.removeEventListener('vaults:routed', done); res(); };
      window.addEventListener('vaults:routed', done);
      setTimeout(done, 1500);
    });
    location.hash = f.href.replace(/^#/, '');
    await routed;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    app.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
    const grow = app.animate([start, end], { duration: 560, delay: 90, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' });
    fv.fade?.(560, 90);
    await grow.finished.catch(() => {});
    fv.close({ animate: false });
    app.getAnimations().forEach((a) => a.cancel());
    app.style.cssText = '';
    diving = false;
    teardown();
  }

  /* ---------- the way back (the router leaves a veil: the room's colour and a still copy of the page) ---------- */
  function setOpenState(k) {
    settle();
    pull(k, { instant: true });
    openK = k; track = null;
    g.set(E.sel, { autoAlpha: 0 });
  }
  async function returnFrom(veil) {
    const id = veil.dataset.vault;
    const k = folders.findIndex((f) => f.id === id || (f.children || []).some((c) => c.id === id));
    if (k < 0) { veil.remove(); return false; }
    setOpenState(k);
    const f = folders[k];
    if (veil.dataset.from === 'file' && hasPapers(f)) {
      openTl = openA(k);
      openTl.progress(1);
      await backIntoFile(k, veil, Math.max(0, papersOf(f).findIndex((p) => p.id === id)));
      busy = false;
      return true;
    }
    // the whole open-and-dive, played from its end backwards: the room shrinks into the page, the folder closes and comes down
    const show = makePortal(veil, THEME_COLOR[f.theme] || '#e8eaf2');
    const tl = openA(k);
    addDive(tl, k, tl.duration(), show);
    tl.progress(1);
    tick();
    sound.whoosh(true);
    await new Promise((res) => { tl.eventCallback('onReverseComplete', res); tl.timeScale(1.4).reverse(); });
    endPortal();
    openTl = null; openK = null; busy = false;
    showSel(k, 3);
    g.to(E.sel, { autoAlpha: 1, duration: 0.3 });
    E.folds[k].focus({ preventScroll: true });
    return true;
  }
  async function backIntoFile(k, veil, index) {
    showFile(k, { index, instant: true });
    const fv = fileView;
    const rect = fv.frontRect();
    const W = innerWidth, H = innerHeight;
    const s = Math.max(rect.width / W, rect.height / H);
    const vw = rect.width / s, vh = rect.height / s;
    const ox = (W - vw) / 2;
    const full = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    const paper = { transform: `translate(${rect.left - ox * s}px, ${rect.top}px) scale(${s})`, clipPath: `inset(0px ${W - ox - vw}px ${H - vh}px ${ox}px round ${6 / s}px)` };
    const MS = 480;
    veil.style.cssText += ';z-index:960;transform-origin:0 0;overflow:hidden';
    sound.whoosh(true);
    const lands = veil.animate([full, paper], { duration: MS, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
    veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], { duration: MS, easing: 'linear', fill: 'forwards' });
    fv.unfade(MS, { paperAt: MS * 0.55 });
    await lands.finished.catch(() => {});
    veil.remove();
  }

  /* ---------- input ---------- */
  E.folds.forEach((b, k) => {
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hover(k); });
    b.addEventListener('focus', () => hover(k));
  });
  E.stage.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') hover(null); });
  E.rows.forEach((r) => {
    const k = +r.dataset.k;
    r.addEventListener('pointerenter', () => hover(k));
    r.addEventListener('focus', () => hover(k));
  });
  root.addEventListener('click', (e) => {
    if (arrival) { skipArrival(); return; }
    const t = e.target.closest('button');
    const act = t?.dataset.act;
    if (act === 'orbit') { opts.onBack?.(); return; }
    if (act === 'putback') { putBack(); return; }
    if (act === 'open') { open(); return; }
    if (t && t.dataset.k != null) { pull(+t.dataset.k); return; }
    if (pulled != null && !busy && E.stage.contains(e.target)) putBack(); // a click on empty space puts the folder back
  });
  const onPop = () => {
    if (ignorePop) return;
    if (fileEntry) { fileEntry = false; const fv = fileView; fileView = null; fv?.close(); return; } // Back closes the open file first
    if (entry) { entry = false; if (!busy) drop(); }
  };
  addEventListener('popstate', onPop);
  const onKey = (e) => {
    if (!alive || e.altKey || e.ctrlKey || e.metaKey || fileView) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.d-page.is-searching')) return;
    if (arrival && e.key !== 'Tab') { skipArrival(); return; }
    if (busy) return;
    if (e.key === 'Escape') { e.preventDefault(); if (pulled != null) putBack(); else opts.onBack?.(); return; }
    const d = { ArrowUp: -1, ArrowRight: -1, ArrowDown: 1, ArrowLeft: 1 }[e.key]; // up = toward the back
    if (d == null || pulled != null || !N) return;
    e.preventDefault();
    const cur = E.folds.indexOf(document.activeElement);
    const next = cur < 0 ? N - 1 : Math.max(0, Math.min(N - 1, cur + d));
    E.folds[next].focus({ preventScroll: true });
    hover(next); // focus events don't fire while the window itself isn't focused
  };
  document.addEventListener('keydown', onKey);

  /* ---------- start ---------- */
  setSnip(null);
  const veil = window.__vaultsVeil;
  if (veil && veil.dataset.cab === cab.id) {
    window.__vaultsVeil = null;
    returnFrom(veil).then((ok) => { if (!ok) { settle(); busy = false; } });
  } else if (opts.openFolder) {
    const k = folders.findIndex((f) => f.id === opts.openFolder);
    settle();
    busy = false;
    if (k >= 0) { pull(k, { instant: true }); setTimeout(() => { if (alive) open(); }, 350); }
  } else {
    arrive();
  }

  function teardown() {
    alive = false;
    g.ticker.remove(tick);
    chev.kill();
    g.killTweensOf([E.world, E.drawer, E.sel, E.st, ...E.folds, ...E.covers, ...E.tabs, ...E.faces, E.panel, E.foot]);
    openTl?.kill();
    arrival?.kill();
    ro.disconnect();
    removeEventListener('popstate', onPop);
    document.removeEventListener('keydown', onKey);
    root.remove();
  }
  const api = {
    setSync({ tone }) { syncLabel = tone === 'off' ? 'this device' : 'private repo'; },
    destroy() {
      destroyWanted = true;
      if (diving) return; // finishing the dive tears it down
      fileView?.close({ animate: false });
      endPortal({ keepTarget: true });
      teardown();
    },
    __debug: { hover, pull, putBack, open, close, get state() { return { busy, pulled, openK, hovered, diving, destroyWanted }; }, get file() { return fileView; } },
  };
  root.__la = api.__debug; // for the headless checks (tools/cabinet/test.mjs)
  return api;
}
