// The sky (boards S2 + S3, plan 3.1-3.4): Life in the middle, four stars round it, a camera that rests on one star at a time.
// Press another star and a ship flies you there: a portal opens over the star you leave, the ship rises out of it, flies a route
// that bends round anything in the way (slow, fast, then easing off), dives into the next star, and a flat-colour title card
// slides away over that star's inside. Inside a star the orbits are ellipses with moons riding them; a moon is one item.
//
// One clock per warp (WARP_MS). Camera = the world scaled about a point; driven from requestAnimationFrame so the ship, the
// trail and the camera all read the same speed profile (js/stars/route.js flightEase).
import { esc } from '../ui.js';
import { sound, isMuted, setMuted, loaded as soundLoaded } from '../cabinet/sound.js';
import { agoLabel, glowOf, daysSince } from '../cabinet/orbit.js';
import { bridge } from '../cabinet/gsap.js';
import { route, at, flightEase, bankOf, LAYOUT, WORLD, PHASE } from './route.js';
import { onTaps, prompt as liesPrompt } from '../cabinet/lies.js';
import { mountPage } from './page.js';
import { youtubeView, simpleView } from './yt-view.js';
import { fmtDay } from './planner.js';

export const WARP_MS = 3400;
const up = (s) => String(s || '').toUpperCase();
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const easeIn = (x) => x * x * x;
const easeOut = (x) => 1 - (1 - x) ** 3;
const STAR_PATH = '<path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"></path>'
  + '<path d="M60 30 C61 55 65 59 90 60 C65 61 61 65 60 90 C59 65 55 61 30 60 C55 59 59 55 60 30 Z" transform="rotate(45 60 60)" opacity="0.6"></path>';
const SHIP = 160; // sprite frame, px on screen
const PORTAL = 240;
const A = './assets/stars/';
const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const FEED = { youtube: 'SKILL HOURS · AD INCOME', writing: 'WORDS · PIECES', business: 'PROFIT · COSTS', music: 'STUDIO HOURS · SONGS', hobbies: 'WORKOUTS · BLENDER' };
const CARD = {
  life: ['#f2f2f2', '#050505'], youtube: ['#e3102b', '#ffffff'], writing: ['#2437ff', '#ffffff'],
  business: ['#ffbe0b', '#050505'], music: ['#18c8ff', '#050505'], hobbies: ['#b46cff', '#050505'], school: ['#bdbdbd', '#050505'],
};
const RINGS = [[170, 56, -14], [255, 84, 10], [335, 110, -22], [405, 132, 8], [470, 150, -6]]; // a, b, tilt, per orbit in a star

/**
 * Mount the sky into `el`. opts: { start: 'life' | star id, mode: 'sky' | 'system', onOpenMoon(star, orbit, moon),
 *   onSearch(), onQuickNote(), onNewItem(), onNewOrbit(), onSync(), onUnlock(), onMode(mode, starId) }.
 * Resolves { update({ sky, recent }), setSync({ tone, text }), destroy() }.
 */
export async function mountSky(el, opts = {}) {
  el.innerHTML = `
  <div class="sk" aria-label="The sky">
    <div class="sk-far" aria-hidden="true"><i class="sk-l1"></i><i class="sk-l2"></i></div>
    <div class="sk-shake"><div class="sk-cam"><div class="sk-world">
      <svg class="sk-lines" width="${WORLD.w}" height="${WORLD.h}" aria-hidden="true"><g class="sk-feeds"></g><path class="sk-trail" fill="none"></path></svg>
      <div class="sk-stars"></div>
      <div class="sk-portal" aria-hidden="true"><i class="po"></i><i class="pl"></i><i class="pc"></i></div>
      <div class="sk-ship" aria-hidden="true"><div class="sr"></div><div class="sp"></div></div>
    </div></div></div>
    <div class="sk-edges" aria-label="Other stars"></div>
    <div class="sk-sys" hidden></div>
    <div class="sk-flash" aria-hidden="true"></div>
    <div class="sk-sl" aria-hidden="true"></div>
    <div class="sk-hud" aria-hidden="true"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><span class="h1"></span><span class="rec">● REC</span><span class="h3"></span><span class="h4">FOLLOW CAM</span></div>
    <div class="sk-impact" aria-hidden="true"><i class="sk-ring2"></i><span class="sk-sparks"></span></div>
    <div class="sk-card" aria-hidden="true">
      <div class="sk-strip" style="--i:0;--from:-105%;--to:105%;top:0"></div><div class="sk-strip" style="--i:1;--from:105%;--to:-105%;top:20%"></div>
      <div class="sk-strip" style="--i:2;--from:-105%;--to:105%;top:40%"></div><div class="sk-strip" style="--i:3;--from:105%;--to:-105%;top:60%"></div>
      <div class="sk-strip" style="--i:4;--from:-105%;--to:105%;top:80%"></div>
      <div class="sk-face"><div class="sk-ht"></div>
        <svg class="sk-glyph" viewBox="0 0 120 120"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"></path></svg>
        <div class="sk-vg"></div><div class="sk-stk"></div><div class="sk-ttl"></div><div class="sk-cap"></div></div>
      <div class="sk-bar t"></div><div class="sk-bar b"></div>
    </div>
    <div class="sk-tag" aria-hidden="true"></div>
    <header class="sk-top"><span class="sk-k sk-brand"></span><button class="sk-sync" type="button" data-act="sync"><i></i><span>SYNC</span></button></header>
    <nav class="sk-tools" aria-label="Tools">
      <button class="sk-btn" type="button" data-act="search" aria-label="Search all vaults"><i aria-hidden="true">⌕</i><span>SEARCH</span></button>
      <button class="sk-btn" type="button" data-act="note" aria-label="Quick note"><i aria-hidden="true">✎</i><span>NOTE</span></button>
      <button class="sk-btn" type="button" data-act="tasks" aria-label="Checklist: things away from the computer"><i aria-hidden="true">✓</i><span>TASKS</span></button>
      <button class="sk-btn" type="button" data-act="item" aria-label="New item"><i aria-hidden="true">+</i><span>ITEM</span></button>
      <button class="sk-btn sk-more" type="button" data-act="more" aria-label="More tools" aria-expanded="false"><i aria-hidden="true">⋯</i></button>
      <button class="sk-btn sk-sec" type="button" data-act="orbit" aria-label="New orbit"><i aria-hidden="true">◌</i><span>ORBIT</span></button>
      <button class="sk-btn sk-sec sk-sound" type="button" data-act="sound"><i aria-hidden="true">♪</i><span>SOUND</span></button>
    </nav>
    <div class="sk-recent" aria-label="Recent notes"></div>
  </div>`;
  const $ = (s) => el.querySelector(s);
  const E = {
    root: $('.sk'), shake: $('.sk-shake'), cam: $('.sk-cam'), world: $('.sk-world'), stars: $('.sk-stars'), feeds: $('.sk-feeds'), trail: $('.sk-trail'),
    portal: $('.sk-portal'), ship: $('.sk-ship'), sr: $('.sk-ship .sr'), sp: $('.sk-ship .sp'), edges: $('.sk-edges'), sys: $('.sk-sys'), flash: $('.sk-flash'),
    card: $('.sk-card'), hud: $('.sk-hud'), sl: $('.sk-sl'), impact: $('.sk-impact'), tag: $('.sk-tag'), brand: $('.sk-brand'), recent: $('.sk-recent'), sync: $('.sk-sync'), sound: $('.sk-sound'), far: $('.sk-far'),
  };
  E.portal.querySelector('.po').style.backgroundImage = `url(${A}portal-open.webp)`;
  E.portal.querySelector('.pl').style.backgroundImage = `url(${A}portal-loop.webp)`;
  E.portal.querySelector('.pc').style.backgroundImage = `url(${A}portal-close.webp)`;
  E.sr.style.backgroundImage = `url(${A}roll.webp)`;
  E.sp.style.backgroundImage = `url(${A}pitch.webp)`;

  let alive = true;
  let sky = [];
  let defs = []; // stars with their world position
  let cur = opts.start && LAYOUT[opts.start] ? opts.start : 'life';
  let mode = opts.mode === 'system' ? 'system' : 'sky';
  let sel = { o: 0, m: 0 }; // the picked orbit / moon in a system
  let pageData = null; // notes, events and saved cabinets for a star's own page (js/stars/page.js)
  let pg = null; // the mounted star page
  const pgMemo = {}; // per star: the cabinet and panel you were on, kept across redraws
  const isPage = () => E.sys.classList.contains('is-page');
  let warp = null; // the flight in progress
  let raf = 0;
  let size = { w: 1, h: 1 };
  let camT = { x: 0, y: 0, z: 1 };
  const ease = flightEase();

  const seeded = () => Math.random;
  const defOf = (id) => defs.find((d) => d.id === id);
  const skyOf = (id) => sky.find((s) => s.id === id);

  /* ---------- the camera ---------- */
  function setCam(x, y, z, blur = 0) {
    camT = { x, y, z };
    E.cam.style.transform = `translate(${size.w / 2}px, ${size.h / 2}px) scale(${z}) translate(${-x}px, ${-y}px)`;
    E.cam.style.filter = blur ? `blur(${blur.toFixed(1)}px)` : '';
    E.far.style.setProperty('--fx', `${(-x * 0.25).toFixed(1)}px`);
    E.far.style.setProperty('--fy', `${(-y * 0.25).toFixed(1)}px`);
    E.far.style.setProperty('--fx2', `${(-x * 0.55).toFixed(1)}px`);
    E.far.style.setProperty('--fy2', `${(-y * 0.55).toFixed(1)}px`);
    paintEdges();
  }
  const measure = () => { size = { w: E.root.clientWidth || 1000, h: E.root.clientHeight || 700 }; if (!warp && mode === 'sky') { const d = defOf(cur); if (d) setCam(d.cx, d.cy, 1); } if (mode === 'system' && !isPage()) layoutSystem(); };
  const ro = new ResizeObserver(measure);
  ro.observe(E.root);

  /* ---------- the sky ---------- */
  function buildWorld() {
    defs = sky.map((s) => ({ ...LAYOUT[s.id], id: s.id, name: up(s.name), card: CARD[s.id] || CARD.life, orbits: s.orbits.length, star: s }));
    E.stars.innerHTML = defs.map((d) => {
      const here = d.id === cur;
      const nMoons = d.star.orbits.reduce((n, o) => n + (o.kind === 'cabinet' ? o.moons.length : 0), 0);
      const sub = d.id === 'life' ? 'THE CORE · FED BY EVERY STAR' : `${d.orbits} ORBIT${d.orbits === 1 ? '' : 'S'}${nMoons ? ` · ${nMoons} CABINET${nMoons === 1 ? '' : 'S'}` : ''}`;
      const rings = d.star.orbits.slice(0, 4).map((o, i) => { const [a, b, t] = RINGS[i]; const k = d.size / 100; return `<i class="sk-orb" style="width:${(a * 0.55 * k * 2).toFixed(0)}px;height:${(b * 0.55 * k * 2).toFixed(0)}px;transform:translate(-50%,-50%) rotate(${t}deg)"></i>`; }).join('');
      return `<div class="sk-sx" data-id="${d.id}" style="left:${d.cx}px;top:${d.cy}px">${rings}
        <button class="sk-star" type="button" data-id="${d.id}" style="width:${d.size}px;height:${d.size}px;margin:${-d.size / 2}px 0 0 ${-d.size / 2}px" aria-label="${esc(d.name)}${here ? ', you are here' : ''}"><svg viewBox="0 0 120 120" aria-hidden="true">${STAR_PATH}</svg></button>
        ${here ? `<i class="sk-here" style="width:${d.size * 1.7}px;height:${d.size * 1.7}px"></i>` : ''}
        <div class="sk-name" style="top:${d.size / 2 + 22}px"><b>${esc(d.name)}</b><span>${esc(sub)}</span>${here ? '<em>YOU ARE HERE</em>' : ''}</div></div>`;
    }).join('');
    const life = defOf('life');
    E.feeds.innerHTML = life ? defs.filter((d) => d.id !== 'life' && FEED[d.id]).map((d) => {
      const dx = life.cx - d.cx, dy = life.cy - d.cy;
      return `<line x1="${d.cx}" y1="${d.cy}" x2="${life.cx}" y2="${life.cy}" stroke="#fff" stroke-opacity=".28" stroke-dasharray="5 9"></line>`
        + `<text x="${d.cx + dx * 0.5}" y="${d.cy + dy * 0.5 - 8}" fill="#9a9a9a" font-size="12" font-family="JetBrains Mono, monospace" letter-spacing="2.4" text-anchor="middle">${FEED[d.id]}</text>`;
    }).join('') : '';
    E.brand.textContent = `VAULTS · THE SKY · ${defs.length} STARS`;
  }

  function paintEdges() {
    if (mode !== 'sky' || !defs.length) { E.edges.innerHTML = ''; return; }
    const { x, y, z } = camT;
    const hw = size.w / 2 / z, hh = size.h / 2 / z;
    E.edges.innerHTML = defs.filter((d) => {
      const vx = Math.abs(d.cx - x), vy = Math.abs(d.cy - y);
      return !(vx < hw - 20 && vy < hh - 20);
    }).map((d) => {
      const dx = d.cx - x, dy = d.cy - y, len = Math.hypot(dx, dy) || 1;
      const k = Math.min((size.w / 2 - 70) / Math.abs(dx || 1e-6), (size.h / 2 - 90) / Math.abs(dy || 1e-6));
      const px = size.w / 2 + dx * k, py = size.h / 2 + dy * k;
      return `<button class="sk-edge" type="button" data-id="${d.id}" style="left:${px.toFixed(0)}px;top:${py.toFixed(0)}px" aria-label="Fly to ${esc(d.name)}, ${Math.round(len / 10)} light years away">${esc(d.name)}<span>${Math.round(len / 10).toLocaleString()} LY ${arrow(Math.atan2(dy, dx))}</span></button>`;
    }).join('');
  }
  const arrow = (a) => '→↘↓↙←↖↑↗'[Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];

  /* ---------- the warp ---------- */
  function setShip({ x, y, angle, scale, pitch, bank, alpha = 1 }) {
    E.ship.style.opacity = alpha;
    E.ship.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad) scale(${scale})`;
    if (Math.abs(pitch) > 7) { // nose up or down: the pitch sheet (+75 .. -60 in 15 steps)
      const k = clamp(Math.round((75 - pitch) / 15), 0, 9);
      E.sp.style.opacity = 1; E.sr.style.opacity = 0;
      E.sp.style.backgroundPosition = `${-k * SHIP}px 0`;
    } else {
      const k = clamp(Math.round((bank + 60) / 7.5), 0, 16);
      E.sp.style.opacity = 0; E.sr.style.opacity = 1;
      E.sr.style.backgroundPosition = `${-k * SHIP}px 0`;
    }
  }
  function setPortal(x, y, t) { // t in warp-clock fractions: open 0-.10, loop to .30, close to .385
    const open = t < 0.1, loop = t >= 0.1 && t < 0.3, close = t >= 0.3 && t < 0.385;
    E.portal.style.opacity = open || loop || close ? 1 : 0;
    E.portal.style.transform = `translate(${x}px, ${y}px)`;
    const sheet = (cls, frames, k) => { const n = E.portal.querySelector(cls); n.style.opacity = 1; n.style.backgroundPosition = `${-clamp(k, 0, frames - 1) * PORTAL}px 0`; };
    E.portal.querySelectorAll('i').forEach((n) => { n.style.opacity = 0; });
    if (open) sheet('.po', 12, Math.floor((t / 0.1) * 12));
    if (loop) sheet('.pl', 16, Math.floor(((t * WARP_MS) / 640) * 16) % 16);
    if (close) sheet('.pc', 10, Math.floor(((t - 0.3) / 0.085) * 10));
  }

  function fire(id, fromSystem = false) {
    if (warp) { skip(); return; } // a second press finishes the flight at once
    if (!alive || id === cur && mode === 'sky' && !fromSystem) return enter(id);
    const A_ = defOf(cur), B_ = defOf(id);
    if (!A_ || !B_) return;
    sound.whoosh?.();
    if (reduced() || !fromSystem && A_.id === B_.id) { cross(id); return; }
    const rt = route(A_, B_, defs, seeded());
    E.tag.textContent = '';
    mode = 'warp';
    if (fromSystem) { E.sys.hidden = true; E.sys.innerHTML = ''; }
    E.root.classList.add('is-warp');
    E.root.classList.remove('is-system');
    const bankCache = { v: 0 };
    const dive = (() => { const f0 = clamp(1 - 170 / rt.total, 0.6, 0.98); return ease.timeAt(f0); })();
    warp = { id, rt, t0: performance.now(), fromSystem, bank: bankCache, dive, shakeDone: false, ended: false };
    E.trail.setAttribute('d', '');
    E.card.style.cssText = `--c:${B_.card[0]};--i:${B_.card[1]}`;
    E.card.querySelector('.sk-ttl').textContent = B_.name;
    E.card.querySelector('.sk-cap').textContent = B_.id === 'life' ? 'THE CORE' : `${B_.orbits} ORBITS`;
    E.card.querySelector('.sk-stk').textContent = `ORBITS · ${String(B_.orbits).padStart(2, '0')}`;
    E.hud.querySelector('.h1').textContent = `ROUTE · ${A_.name} → ${B_.name}`;
    E.hud.querySelector('.h3').textContent = rt.style;
    { const e = rt.tans[Math.floor(rt.N * 0.85)]; E.sl.style.transform = `rotate(${(Math.atan2(e.y, e.x) * 180 / Math.PI).toFixed(2)}deg)`; } // speed lines lie along the route's end
    E.root.style.setProperty('--D', `${WARP_MS}ms`);
    // the start: the camera sits on the star you leave (from inside a star it zooms out to the sky first)
    setCam(A_.cx, A_.cy, 1);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    paintEdges();
  }
  const skip = () => { if (warp) warp.t0 = performance.now() - WARP_MS; };

  function frame(now) {
    if (!alive || !warp) return;
    const w = warp;
    const u = clamp((now - w.t0) / WARP_MS);
    const A_ = defOf(cur), B_ = defOf(w.id), rt = w.rt;
    let cx, cy, z = 1, blur = 0;
    // the recording frame (on while the beam flies) and the speed lines (peak in the cruise), as in the S3 board
    E.hud.style.opacity = u < 0.03 ? 0 : u < 0.1 ? (u - 0.03) / 0.07 : u < 0.7 ? 1 : u < 0.72 ? (0.72 - u) / 0.02 : 0;
    E.sl.style.opacity = u < 0.34 ? 0 : u < 0.48 ? ((u - 0.34) / 0.14) * 0.9 : u < 0.6 ? 0.9 : u < 0.7 ? ((0.7 - u) / 0.1) * 0.9 : 0;
    const zFar = clamp(2.4 - rt.total / 2600, 1.5, 2.4); // a long flight zooms out less (you still see the world pass)
    if (u < PHASE.charge) { // CHARGE: camera eases in on the star you leave; the portal opens; the ship rises out of it
      const k = ss(u / PHASE.charge);
      cx = A_.cx; cy = A_.cy; z = lerp(1, zFar, k);
      setPortal(A_.cx, A_.cy, u);
      const a0 = rt.tans[0], ang = Math.atan2(a0.y, a0.x);
      const r = clamp((u - 0.04) / (PHASE.charge - 0.04));
      const rise = easeOut(r);
      setShip({ x: A_.cx, y: A_.cy, angle: ang, scale: lerp(0.2, 1, rise) * (1 + 0.14 * Math.sin(Math.PI * rise)), pitch: lerp(75, 0, ss(r)), bank: 0, alpha: u < 0.04 ? 0 : 1 });
    } else if (u < PHASE.flightEnd) { // FLIGHT: one speed profile for the ship, the trail and the camera
      const tf = (u - PHASE.charge) / (PHASE.flightEnd - PHASE.charge);
      const f = ease.ease(tf), p = at(rt, f);
      cx = p.x; cy = p.y; z = lerp(zFar, 1.5, ss(tf));
      setPortal(A_.cx, A_.cy, u);
      const v = ease.speed(tf);
      const taper = 1 - ss((f - 0.78) / 0.13); // level out before the dive
      const target = bankOf(rt, f, v) * taper;
      w.bank.v += (target - w.bank.v) * 0.18;
      const diving = tf >= w.dive;
      const dk = diving ? ss((tf - w.dive) / (1 - w.dive)) : 0;
      setShip({ x: p.x, y: p.y, angle: p.angle, scale: lerp(1, 0.26, dk), pitch: lerp(0, -60, dk), bank: w.bank.v });
      // the trail behind the ship
      const n = Math.max(2, Math.round(f * rt.N));
      E.trail.setAttribute('d', `M${rt.pts.slice(0, n + 1).map((q) => `${q.x.toFixed(0)} ${q.y.toFixed(0)}`).join('L')}`);
      E.trail.style.opacity = 0.9;
      E.tag.textContent = `${rt.style} · ${Math.round(Math.hypot(B_.cx - p.x, B_.cy - p.y) / 10)} LY`;
      E.tag.style.transform = `translate(${size.w / 2 + 70}px, ${size.h / 2 - 90}px)`;
      E.tag.classList.add('on');
    } else { // LAND: the ship is inside the star; white frame, camera drives in; the card slams in over the star
      const k = (u - PHASE.flightEnd) / (1 - PHASE.flightEnd);
      if (!w.landed) { w.landed = true; E.root.classList.add('land'); } // the impact ring, sparks and the slit panels run from here (css, in step with --D)
      cx = B_.cx; cy = B_.cy; z = lerp(1.5, 7, easeIn(clamp(k * 1.25))); blur = 6 * ss(k * 1.1);
      E.ship.style.opacity = 0;
      E.trail.style.opacity = clamp(1 - k * 3) * 0.9;
      E.tag.classList.remove('on');
      E.flash.style.opacity = k < 0.12 ? ss(k / 0.12) : clamp(1 - (k - 0.12) / 0.3);
      if (!w.shakeDone && k > 0.02) { w.shakeDone = true; E.shake.classList.remove('hit'); void E.shake.offsetWidth; E.shake.classList.add('hit'); }
      if (k > 0.5 && !w.entered) { w.entered = true; cur = w.id; mode = 'system'; sel = { o: 0, m: 0 }; buildSystem(); E.root.classList.add('is-system'); }
    }
    setCam(cx, cy, z, blur);
    if (u >= 1 && !w.ended) { w.ended = true; finish(w); return; }
    raf = requestAnimationFrame(frame);
  }
  function finish(w) {
    warp = null;
    E.flash.style.opacity = 0; E.hud.style.opacity = 0; E.sl.style.opacity = 0; E.trail.setAttribute('d', '');
    if (w.landed) { // the same panels slide away over the star's own view
      E.card.classList.add('out');
      setTimeout(() => { E.card.classList.remove('out'); E.root.classList.remove('land'); }, 1000);
    } else E.root.classList.remove('land'); E.portal.style.opacity = 0; E.ship.style.opacity = 0;
    E.root.classList.remove('is-warp');
    E.shake.classList.remove('hit');
    cur = w.id;
    mode = 'system';
    E.root.classList.add('is-system');
    if (!E.sys.firstChild || E.sys.hidden) buildSystem();
    setCam(defOf(cur).cx, defOf(cur).cy, 1);
    buildWorld();
    opts.onMode?.('system', cur);
  }
  // reduced motion or a flight to the star you are on: a short crossfade, no ship
  function cross(id) {
    E.flash.style.transition = 'opacity .12s'; E.flash.style.opacity = 1;
    setTimeout(() => {
      cur = id; mode = 'system'; sel = { o: 0, m: 0 }; buildWorld(); E.root.classList.add('is-system'); buildSystem();
      setCam(defOf(cur).cx, defOf(cur).cy, 1);
      E.flash.style.opacity = 0; setTimeout(() => { E.flash.style.transition = ''; }, 160);
      opts.onMode?.('system', cur);
    }, 130);
  }

  /* ---------- inside a star ---------- */
  let sysT = 0;
  let diving = null; // { t0, dur } while a moon is being flown into
  const DIVE_MS = 1000;
  let ringEls = [];
  const ellLen = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); // Ramanujan
  let sysRaf = 0;
  function enter(id) { // already at this star: look inside it
    cur = id; mode = 'system'; sel = { o: 0, m: 0 };
    buildWorld(); E.root.classList.add('is-system'); buildSystem();
    opts.onMode?.('system', id);
  }
  function leave() { // back out to the sky, resting on this star
    mode = 'sky'; pg?.destroy(); pg = null; E.sys.classList.remove('is-page'); E.root.classList.remove('is-page'); E.sys.hidden = true; E.sys.innerHTML = ''; cancelAnimationFrame(sysRaf);
    E.root.classList.add('is-in'); // the sky is only visible with is-in / is-system / is-warp; a star opened by route never had is-in, so leaving it went black
    E.root.classList.remove('is-system');
    buildWorld(); const d = defOf(cur); setCam(d.cx, d.cy, 1);
    opts.onMode?.('sky', cur);
  }
  function ask(title, initial = '') { // a small name box (window.prompt is blocked in some browsers and freezes tests)
    return new Promise((resolve) => {
      const box = document.createElement('form');
      box.className = 'pg-ask';
      box.innerHTML = `<label><span class="sk-k">${esc(up(title))}</span><input maxlength="40" value="${esc(initial)}" autocomplete="off"></label><button class="sk-btn main" type="submit">OK</button><button class="sk-btn" type="button" data-x>CANCEL</button>`;
      const done = (v) => { box.remove(); resolve(v); };
      box.addEventListener('submit', (e) => { e.preventDefault(); done(box.querySelector('input').value.trim()); });
      box.querySelector('[data-x]').addEventListener('click', () => done(''));
      box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(''); } });
      E.root.appendChild(box); box.querySelector('input').focus(); // on the sky root, so a redraw of the page does not wipe it
    });
  }
  function buildPage(s) { // a star made of cabinets draws its own page instead of orbits and moons
    const d = pageData, today = fmtDay(new Date());
    if (!d) return false;
    const input = { notes: d.notes, events: d.events, stored: d.stored, customOrbits: d.custom[s.id] || [], today, thumbsOf: (n) => (n.meta?.thumbs || []).length };
    const view = s.id === 'youtube' ? youtubeView(input) : simpleView(s.id, input);
    pg?.destroy();
    E.sys.hidden = false; E.sys.classList.add('is-page'); E.root.classList.add('is-page'); E.sys.style.setProperty('--sc', (CARD[s.id] || CARD.life)[0]);
    pg = mountPage(E.sys, {
      star: s, view, today, starsList: defs.map((x) => ({ id: x.id, name: x.name })), sel: pgMemo[s.id]?.sel, mode: pgMemo[s.id]?.mode, msg: pgMemo[s.id]?.msg,
      handlers: {
        fly: (id) => fire(id, true), sky: () => leave(), ask,
        open: (href) => { sound.whoosh?.(); bridge('#ffffff', { hold: 60 }); setTimeout(() => { location.hash = href; }, 120); },
        remember: (m) => { pgMemo[s.id] = m; },
      },
    });
    pgMemo[s.id] = { sel: pg.sel, mode: pg.mode, msg: pg.msg };
    return true;
  }
  function buildSystem() {
    const s = skyOf(cur); if (!s) return;
    if (s.tag && pageData) { cancelAnimationFrame(sysRaf); if (buildPage(s)) return; }
    pg?.destroy(); pg = null; E.sys.classList.remove('is-page'); E.root.classList.remove('is-page');
    const color = (CARD[s.id] || CARD.life)[0];
    E.sys.hidden = false;
    E.sys.style.setProperty('--sc', color);
    const orbits = s.orbits;
    E.sys.innerHTML = `
      <div class="ss-scene"><svg class="ss-rings" aria-hidden="true"></svg><div class="ss-core"><svg viewBox="0 0 120 120" aria-hidden="true">${STAR_PATH}</svg></div><div class="ss-moons"></div><div class="sk-k ss-head">${up(s.name)} · STAR · ${orbits.length} ORBIT${orbits.length === 1 ? '' : 'S'}</div></div>
      <aside class="ss-panel">
        <div class="ss-top"><button class="sk-btn sm" type="button" data-act="sky" aria-label="Back to the sky">← SKY</button><span class="sk-k">${s.core ? 'THE CORE' : 'STAR Nº' + esc(s.num)}</span></div>
        <div class="sk-k ss-h">ORBITS</div>
        <div class="ss-orbits" role="list"></div>
        <div class="ss-title" aria-live="polite"></div><div class="sk-k ss-meta"></div>
        <div class="sk-k ss-h ss-ph"></div><div class="ss-parts"></div>
        <button class="sk-btn main ss-open" type="button" data-act="open">✦ OPEN</button>
        <div class="sk-k ss-h">FLY TO</div><div class="ss-fly"></div>
      </aside>`;
    E.sys.querySelector('.ss-fly').innerHTML = defs.filter((d) => d.id !== cur).map((d) => `<button class="sk-btn sm" type="button" data-fly="${d.id}">${esc(d.name)}</button>`).join('');
    E.sys.querySelector('.ss-orbits').innerHTML = orbits.map((o, i) => {
      return `<button class="ss-orb${i === sel.o ? ' on' : ''}" type="button" role="listitem" data-o="${i}"><b>${esc(up(o.name))}</b><i>${o.kind === 'cabinet' ? `${o.moons.length} CABINET${o.moons.length === 1 ? '' : 'S'}` : o.external ? 'LINK ↗' : agoLabel(o.last)}</i></button>`;
    }).join('') || '<p class="sk-k">NO ORBITS YET</p>';
    layoutSystem();
    pickMoon(sel.o, sel.m, true);
    cancelAnimationFrame(sysRaf);
    sysRaf = requestAnimationFrame(sysTick);
  }
  let rings = [];
  function layoutSystem() {
    const s = skyOf(cur); if (!s || mode === 'warp') return;
    const scene = E.sys.querySelector('.ss-scene'); if (!scene) return;
    const w = scene.clientWidth || size.w, h = scene.clientHeight || size.h, cx = w / 2, cy = h / 2;
    const fit = Math.min((w / 2 - 40) / 500, (h / 2 - 50) / 170, 1.15);
    const svg = E.sys.querySelector('.ss-rings');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    E.sys.querySelector('.ss-core').style.cssText = `left:${cx - 40}px;top:${cy - 40}px`;
    rings = s.orbits.map((o, i) => {
      const [a, b, t] = RINGS[Math.min(i, RINGS.length - 1)];
      return { o, a: a * fit, b: b * fit, t, th: i * 2.1 + 0.4, cx, cy };
    });
    // each ring has its name scrolling round it, as on the old orbits home: STAR · ORBIT · n MOONS · touched
    rings.forEach((r, i) => {
      const n = r.o.moons.length;
      const what = r.o.kind === 'cabinet' ? `${n} MOON${n === 1 ? '' : 'S'}` : 'A ROOM';
      r.label = ` ${up(s.name)} · ${up(r.o.name)} · ORBIT Nº${i + 1} · ${what} · ${agoLabel(r.o.last)} · `;
      r.L = ellLen(r.a, r.b); r.phase = r.phase || 0; r.key = '';
    });
    svg.innerHTML = rings.map((r, i) => `<g class="ss-g${i === sel.o ? ' on' : ''}" transform="rotate(${r.t} ${r.cx} ${r.cy})"><ellipse class="ss-e${i === sel.o ? ' on' : ''}" cx="${r.cx}" cy="${r.cy}" rx="${r.a}" ry="${r.b}" fill="none"></ellipse>`
      + `<path id="ss-p${i}" d="M${r.cx - r.a} ${r.cy} a${r.a} ${r.b} 0 1 1 ${2 * r.a} 0 a${r.a} ${r.b} 0 1 1 ${-2 * r.a} 0" fill="none" stroke="none"></path>`
      + `<text class="ss-txt" lengthAdjust="spacing"><textPath class="ss-tp" href="#ss-p${i}" startOffset="0"></textPath></text></g>`).join('');
    ringEls = [...svg.querySelectorAll('.ss-g')].map((g) => ({ g, txt: g.querySelector('.ss-txt'), tp: g.querySelector('.ss-tp') }));
    E.sys.querySelector('.ss-moons').innerHTML = rings.map((r, i) => r.o.moons.map((m, k) => {
      const g = glowOf(m.last);
      return `<button class="ss-moon${i === sel.o && k === sel.m ? ' sel' : ''}" type="button" data-o="${i}" data-m="${k}" aria-label="${esc(m.name)}, open it"><i style="--g:${g.toFixed(2)}"></i><span>${esc(up(m.name))}</span></button>`;
    }).join('')).join('');
  }
  function sysTick(now) {
    if (!alive || mode !== 'system') return;
    const dt = Math.min(50, now - (sysT || now)) / 1000; sysT = now;
    const p = diving ? Math.min(1, (performance.now() - diving.t0) / diving.dur) : 0;
    if (diving) {
      const k = Math.max(0.01, 1 - p * p * p); // power3.in: slow at first, then everything is pulled in
      rings.forEach((r) => { r.k = k; });
      const core = E.sys.querySelector('.ss-core');
      if (core) core.style.transform = `scale(${1 + 6 * p * p}) rotate(${135 * p}deg)`;
      E.flash.style.opacity = p < 0.8 ? 0 : Math.min(1, (p - 0.8) / 0.2);
    }
    rings.forEach((r, i) => {
      const w = (0.28 / (1 + daysSince(r.o.last) / 10) + 0.04) * dt;
      r.th += w;
      const e = ringEls[i];
      if (diving && e) e.g.setAttribute('transform', `rotate(${r.t} ${r.cx} ${r.cy}) translate(${r.cx} ${r.cy}) scale(${r.k}) translate(${-r.cx} ${-r.cy})`);
      if (e) { // the name scrolls round at the pace the moons travel
        r.phase = (r.phase + (w * r.L) / (Math.PI * 2)) % r.L;
        const reps = Math.max(1, Math.round(r.L / (r.label.length * 10.5)));
        const key = r.label + reps;
        if (key !== r.key) { r.key = key; e.tp.textContent = r.label.repeat(reps * 2); }
        e.txt.setAttribute('textLength', (2 * r.L).toFixed(1));
        e.tp.setAttribute('startOffset', (r.phase - r.L).toFixed(1));
      }
      const moons = E.sys.querySelectorAll(`.ss-moon[data-o="${i}"]`);
      const rad = (r.t * Math.PI) / 180;
      moons.forEach((m, k) => {
        const th = r.th + (k * Math.PI * 2) / Math.max(1, moons.length);
        const kk = r.k ?? 1;
        const px = r.a * kk * Math.cos(th), py = r.b * kk * Math.sin(th);
        m.style.transform = `translate(${(r.cx + px * Math.cos(rad) - py * Math.sin(rad)).toFixed(1)}px, ${(r.cy + px * Math.sin(rad) + py * Math.cos(rad)).toFixed(1)}px)`;
      });
    });
    sysRaf = requestAnimationFrame(sysTick);
  }
  function pickMoon(oi, mi, quiet) {
    if (isPage()) return;
    const s = skyOf(cur); const o = s?.orbits[oi]; if (!o) return;
    sel = { o: oi, m: Math.min(mi, Math.max(0, o.moons.length - 1)) };
    if (!quiet) sound.tick?.();
    const m = o.moons[sel.m];
    E.sys.querySelectorAll('.ss-orb').forEach((n, i) => n.classList.toggle('on', i === oi));
    E.sys.querySelectorAll('.ss-g').forEach((n, i) => { n.classList.toggle('on', i === oi); n.querySelector('.ss-e').classList.toggle('on', i === oi); });
    E.sys.querySelectorAll('.ss-moon').forEach((n) => n.classList.toggle('sel', +n.dataset.o === oi && +n.dataset.m === sel.m));
    E.sys.querySelector('.ss-title').textContent = up(m ? m.name : o.name);
    const d = m ? daysSince(m.last) : Infinity;
    E.sys.querySelector('.ss-meta').textContent = `${up(o.name)} · ${d === Infinity ? 'NOT OPENED YET' : d < 1 ? 'TOUCHED TODAY' : `TOUCHED ${Math.floor(d)} DAY${Math.floor(d) === 1 ? '' : 'S'} AGO`}`;
    const parts = o.kind === 'cabinet' && s.parts ? s.parts : [];
    E.sys.querySelector('.ss-ph').textContent = parts.length ? 'THE CABINET · FOUR PARTS' : (o.kind === 'room' ? 'A ROOM' : '');
    E.sys.querySelector('.ss-parts').innerHTML = parts.map((p) => `<div class="ss-part"><b>${esc(up(p))}</b></div>`).join('') || (m ? `<p class="sk-k">${o.external ? 'OPENS ITS OWN SITE' : 'OPENS THE ROOM'}</p>` : `<p class="sk-k">NOTHING HERE YET · + ITEM</p>`);
    const btn = E.sys.querySelector('.ss-open');
    btn.textContent = !m ? '+ NEW ITEM HERE' : o.kind === 'cabinet' ? '✦ OPEN CABINET' : '✦ OPEN';
  }
  function openSel() {
    if (isPage()) return;
    const s = skyOf(cur); const o = s?.orbits[sel.o]; if (!o) return;
    const m = o.moons[sel.m];
    if (!m) { opts.onNewItem?.(s.id, o.id); return; }
    sound.whoosh?.();
    if (reduced()) { E.root.classList.add('is-leaving'); setTimeout(() => opts.onOpenMoon?.(s, o, m), 320); return; }
    // the way in, as on the old orbits home: the panel falls away, every ring collapses into the star, the star flares and turns,
    // white, then the cabinet (a white veil carries across the page change)
    if (diving) return;
    diving = { t0: performance.now(), dur: DIVE_MS };
    E.root.classList.add('is-diving');
    setTimeout(() => { bridge('#ffffff', { hold: 60 }); opts.onOpenMoon?.(s, o, m); }, DIVE_MS + 80);
  }

  /* ---------- events ---------- */
  E.root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || !alive) return;
    if (t.classList.contains('sk-star') || t.classList.contains('sk-edge')) { if (mode === 'sky') fire(t.dataset.id); else if (warp) skip(); return; }
    if (t.dataset.fly) { fire(t.dataset.fly, true); return; }
    if (t.classList.contains('ss-orb')) { const i = +t.dataset.o; pickMoon(i, 0); if (sel.o === i && e.detail > 1) openSel(); return; }
    if (t.classList.contains('ss-moon')) { const same = +t.dataset.o === sel.o && +t.dataset.m === sel.m; pickMoon(+t.dataset.o, +t.dataset.m); if (same) openSel(); return; }
    const act = t.dataset.act;
    if (act === 'open') openSel();
    if (act === 'sky') leave();
    if (act === 'search') { e.stopPropagation(); opts.onSearch?.(); }
    if (act === 'note') opts.onQuickNote?.();
    if (act === 'tasks') opts.onTasks?.();
    if (act === 'more') { const n = E.root.querySelector('.sk-tools'); const on = n.classList.toggle('open'); t.setAttribute('aria-expanded', String(on)); }
    if (act === 'item') opts.onNewItem?.(mode === 'system' ? cur : null, mode === 'system' ? skyOf(cur)?.orbits[sel.o]?.id : null);
    if (act === 'orbit') opts.onNewOrbit?.(mode === 'system' ? cur : null);
    if (act === 'sync') opts.onSync?.();
    if (act === 'sound') { await setMuted(!isMuted()); paintSound(); if (!isMuted()) sound.tick?.(); }
  });
  E.root.addEventListener('pointerover', (e) => {
    const m = e.target.closest('.ss-moon'); if (m && mode === 'system' && !(+m.dataset.o === sel.o && +m.dataset.m === sel.m)) pickMoon(+m.dataset.o, +m.dataset.m);
  });
  const onKey = (e) => {
    if (!alive || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.d-page.is-searching, .ig')) return;
    if (e.key === 'Escape') { if (warp) skip(); else if (mode === 'system') leave(); return; }
    if (mode === 'system' && !warp && !isPage()) {
      const s = skyOf(cur); const o = s?.orbits[sel.o];
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); pickMoon(clamp(sel.o + (e.key === 'ArrowDown' ? 1 : -1), 0, s.orbits.length - 1), 0); }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && o?.moons.length) { e.preventDefault(); pickMoon(sel.o, (sel.m + (e.key === 'ArrowRight' ? 1 : -1) + o.moons.length) % o.moons.length); }
      if (e.key === 'Enter' && !e.target.closest?.('button')) openSel();
    }
  };
  document.addEventListener('keydown', onKey);
  // School (hidden): tap the title caption at the top left 5 times for the code prompt (js/cabinet/lies.js). A star can't take the
  // taps: tapping a star flies to it.
  const offTaps = onTaps(E.brand, 5, async () => { if (warp) return; if (await liesPrompt()) opts.onUnlock?.(); });

  const paintSound = () => { const off = isMuted(); E.sound.querySelector('span').textContent = off ? 'SOUND OFF' : 'SOUND ON'; E.sound.setAttribute('aria-pressed', String(!off)); };
  soundLoaded.then(paintSound);
  const paintRecent = (recent = []) => {
    E.recent.innerHTML = recent.length
      ? `<span class="sk-k">RECENT</span>${recent.slice(0, 4).map((r) => `<a href="${esc(r.href)}">${esc(up(r.vault))} / ${esc(r.title || 'untitled')}</a>`).join('')}`
      : '<span class="sk-k">NO NOTES YET · OPEN A STAR, OR + NOTE</span>';
  };

  // the impact sparks and the speed lines (random once per mount)
  E.impact.querySelector('.sk-sparks').innerHTML = Array.from({ length: 14 }, (_, i) => `<b style="transform:rotate(${(i * 360 / 14 + Math.random() * 14).toFixed(1)}deg)"><i style="width:${(50 + Math.random() * 80).toFixed(0)}px"></i></b>`).join('');
  E.sl.innerHTML = Array.from({ length: 20 }, () => { const side = Math.random() < 0.5 ? -1 : 1; return `<i style="top:${(side * (70 + Math.random() * 270)).toFixed(0)}px;width:${(180 + Math.random() * 520).toFixed(0)}px;opacity:${(0.35 + Math.random() * 0.6).toFixed(2)};animation-duration:${(0.14 + Math.random() * 0.14).toFixed(2)}s;animation-delay:-${(Math.random() * 0.2).toFixed(2)}s"></i>`; }).join('');
  measure();
  let first = true;
  E.root.__sk = { get cur() { return cur; }, get mode() { return mode; }, fire: (id) => fire(id), enter, leave, pick: pickMoon, get warping() { return !!warp; }, skip };
  return {
    update(data) {
      if (!alive) return;
      sky = data.sky;
      if (data.page) pageData = data.page;
      buildWorld();
      paintRecent(data.recent);
      if (first) E.root.classList.add('is-in');
      if (mode === 'sky') { const d = defOf(cur); if (d) setCam(d.cx, d.cy, 1); }
      if (mode === 'system' && !warp) { E.root.classList.add('is-system'); buildSystem(); const d = defOf(cur); if (d) setCam(d.cx, d.cy, 1); }
      first = false;
      opts.onSettled?.();
    },
    setSync({ tone, text }) {
      E.sync.className = `sk-sync sy-${tone}`;
      E.sync.setAttribute('aria-label', `${text}. Open sync`);
      E.sync.querySelector('span').textContent = up(text);
    },
    get cur() { return cur; },
    /** Fly to a star by id (used after the School code is typed). */
    fly(id) { if (alive && mode === 'sky') fire(id); },
    destroy() {
      alive = false; cancelAnimationFrame(raf); cancelAnimationFrame(sysRaf); ro.disconnect(); offTaps();
      document.removeEventListener('keydown', onKey);
    },
  };
}
