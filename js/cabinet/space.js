// The space home (plan 8.3, board H1 "cabinets as orbits", in the G1 "written in the stars" look). A star in the middle;
// each cabinet is an orbit with its name scrolling round it; each folder in it is a moon riding that orbit. The cabinet
// opened last sits on the inner orbit; bright moons were opened lately, faint ones are dormant. The side panel is the
// same thing as a list (and the keyboard / screen-reader way in): pick a cabinet, fly into it, or go straight to a folder.
import { esc } from '../ui.js';
import { loadGsap, starsSVG, bridge } from './gsap.js';
import { agoLabel, glowOf, daysSince } from './orbit.js';
import { sound, isMuted, setMuted, loaded as soundLoaded } from './sound.js';
import { prompt as liesPrompt, onTaps } from './lies.js';

const RATIO = 0.3;
const TILTS = [-14, 12, -24, 8, -18, 16];
const SCRAMBLE = { chars: '✦·+*.', speed: 0.6 };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const today = () => { const d = new Date(); return `${d.getFullYear()} ${MON[d.getMonth()]} ${String(d.getDate()).padStart(2, '0')}`; };
const ellLen = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
const up = (s) => String(s || '').toUpperCase();
const STAR = '<path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"></path>'
  + '<path d="M60 30 C61 55 65 59 90 60 C65 61 61 65 60 90 C59 65 55 61 30 60 C55 59 59 55 60 30 Z" transform="rotate(45 60 60)" opacity="0.6"></path>';

/**
 * Mount the space hub into `el`. opts: onCabinet(cab), onFolder(cab, folder), onSearch(), onQuickNote(), onNewVault(), onSync().
 * Resolves { update({ cabinets, recent }), setSync({ tone, text }), destroy() }, or null if GSAP can't load.
 */
export async function mountSpace(el, opts = {}) {
  let g;
  try { g = await loadGsap(); } catch (err) { console.warn('Space home unavailable:', err.message); return null; }

  el.innerHTML = `
  <div class="sp" aria-label="Cabinets">
    <svg class="sp-sky" aria-hidden="true" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">${starsSVG(1600, 1000, 190)}</svg>
    <div class="sp-scene">
      <svg class="sp-rings" aria-hidden="true"><defs><radialGradient id="sp-glow"><stop offset="0" stop-color="#fff" stop-opacity="0.55"></stop><stop offset="0.35" stop-color="#fff" stop-opacity="0.12"></stop><stop offset="1" stop-color="#fff" stop-opacity="0"></stop></radialGradient></defs>
        <circle class="sp-halo" r="120" fill="url(#sp-glow)"></circle><g class="sp-orbs"></g></svg>
      <svg class="sp-star" aria-hidden="true" viewBox="0 0 120 120">${STAR}</svg>
      <button class="sp-star-hit" type="button" tabindex="-1" aria-hidden="true"></button>
      <div class="sp-moons"></div>
      <div class="sp-k sp-brand">VAULTS · CABINETS AS ORBITS</div>
      <div class="sp-recent" aria-label="Recent notes"></div>
    </div>
    <aside class="sp-panel">
      <div class="sp-k sp-top"><span>CABINETS · ${today()}</span><button class="sp-sync" type="button" data-act="sync"><i></i><span>SYNC</span></button></div>
      <div class="sp-cabs" role="list"></div>
      <div class="sp-title" aria-live="polite"></div>
      <div class="sp-k sp-meta"></div>
      <div class="sp-k sp-head">FOLDERS · MOONS</div>
      <div class="sp-rows"></div>
      <button class="sp-btn sp-btn--main" type="button" data-act="fly">✦ OPEN CABINET</button>
      <div class="sp-tools">
        <button class="sp-btn" type="button" data-act="search" aria-label="Search all vaults">⌕ SEARCH</button>
        <button class="sp-btn" type="button" data-act="note" aria-label="Quick note">+ NOTE</button>
        <button class="sp-btn" type="button" data-act="new" aria-label="New folder">+ FOLDER</button>
        <button class="sp-btn sp-sound" type="button" data-act="sound">SOUND</button>
      </div>
    </aside>
    <div class="sp-flash" aria-hidden="true"></div>
  </div>`;

  const $ = (s) => el.querySelector(s);
  const E = {
    root: $('.sp'), scene: $('.sp-scene'), rings: $('.sp-rings'), orbs: $('.sp-orbs'), halo: $('.sp-halo'), star: $('.sp-star'),
    moons: $('.sp-moons'), panel: $('.sp-panel'), cabs: $('.sp-cabs'), title: $('.sp-title'), meta: $('.sp-meta'), rows: $('.sp-rows'),
    fly: $('[data-act="fly"]'), head: $('.sp-head'), flash: $('.sp-flash'), recent: $('.sp-recent'), sky: $('.sp-sky'), sync: $('.sp-sync'), sound: $('.sp-sound'),
  };
  const starHit = el.querySelector('.sp-star-hit');
  // Lies: tap the star 5 times for the hidden prompt; the right code reveals its orbit and flies you in (js/cabinet/lies.js)
  const offTaps = onTaps(starHit, 5, async () => {
    if (flying || intro) return;
    g.fromTo(E.star, { scale: 1.25 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
    if (await liesPrompt()) opts.onUnlock?.();
  });
  starHit.addEventListener('click', () => g.fromTo(E.star, { scale: 1.08 }, { scale: 1, duration: 0.25, overwrite: 'auto' }));
  let alive = true;
  let cabs = []; // [{ ...cabinet, rx, tilt, theta, phase, key, label, pos(), el: {orb, path, txt, tp}, moons: [el] }]
  let target = null;
  let flying = false;
  let intro = true;
  let geo = { cx: 0, cy: 0, rmax: 1 };

  g.set(E.star, { transformOrigin: '50% 50%' });
  const loops = [
    g.to(E.star, { rotation: 360, duration: 60, ease: 'none', repeat: -1 }),
    g.to(E.halo, { attr: { r: 150 }, duration: 2.4, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
    g.to(E.sky.querySelectorAll('.tw'), { opacity: 0.12, duration: () => 0.8 + Math.random() * 2, yoyo: true, repeat: -1, stagger: { each: 0.15, from: 'random' }, ease: 'sine.inOut' }),
  ];

  // Scene geometry follows its box: the star in the middle, the outer ring as wide as fits.
  function size() {
    const w = E.scene.clientWidth || 600, h = E.scene.clientHeight || 500;
    geo = { cx: w / 2, cy: h / 2, rmax: Math.max(80, Math.min((w / 2) * 0.86, (h / 2) / 0.52)) };
    E.rings.setAttribute('width', w); E.rings.setAttribute('height', h);
    E.halo.setAttribute('cx', geo.cx); E.halo.setAttribute('cy', geo.cy);
    E.star.style.left = `${geo.cx - 60}px`; E.star.style.top = `${geo.cy - 60}px`;
    starHit.style.left = `${geo.cx - 36}px`; starHit.style.top = `${geo.cy - 36}px`;
    cabs.forEach((c) => { if (!flying) g.to(c, { rx: ringOf(c.rank), duration: 0.4, overwrite: 'auto' }); });
  }
  const ringOf = (rank) => {
    const n = Math.max(1, cabs.length);
    return geo.rmax * (n === 1 ? 0.62 : 0.44 + (0.56 * rank) / (n - 1));
  };
  const ro = new ResizeObserver(size);
  ro.observe(E.scene);

  function tick(t, dms) {
    if (!alive) return;
    const dt = Math.min(dms, 50) / 1000;
    const { cx, cy } = geo;
    cabs.forEach((c) => {
      const a = Math.max(0.01, c.rx), b = a * RATIO, L = ellLen(a, b);
      const w = 0.35 / (1 + daysSince(c.last) / 10) + 0.05; // recent cabinets turn faster
      c.theta += w * dt;
      c.phase = (c.phase + (w * dt * L) / (Math.PI * 2)) % L;
      c.el.orb.setAttribute('transform', `rotate(${c.tilt} ${cx} ${cy})`);
      c.el.path.setAttribute('d', `M${cx - a} ${cy} a${a} ${b} 0 1 1 ${2 * a} 0 a${a} ${b} 0 1 1 ${-2 * a} 0`);
      const reps = Math.max(1, Math.round(L / (c.label.length * 10.5)));
      const key = c.label + reps;
      if (key !== c.key) { c.key = key; c.el.tp.textContent = c.label.repeat(reps * 2); }
      c.el.txt.setAttribute('textLength', (2 * L).toFixed(1));
      c.el.tp.setAttribute('startOffset', (c.phase - L).toFixed(1));
      const r = (c.tilt * Math.PI) / 180;
      c.moons.forEach((m, i) => {
        const th = c.theta + (i * Math.PI * 2) / c.moons.length; // a cabinet's folders share its ring, evenly spaced
        const px = a * Math.cos(th), py = b * Math.sin(th);
        m.style.transform = `translate(${(cx + px * Math.cos(r) - py * Math.sin(r)).toFixed(1)}px, ${(cy + px * Math.sin(r) + py * Math.cos(r)).toFixed(1)}px)`;
        m.style.zIndex = Math.sin(th) > 0 ? 3 : 1;
      });
    });
  }
  g.ticker.add(tick);

  function build(list) {
    const prev = new Map(cabs.map((c) => [c.id, c]));
    E.orbs.innerHTML = list.map((c, k) => `<g class="sp-orb"><path class="sp-path" id="sp-p${k}" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="1"></path>`
      + `<text class="sp-txt" lengthAdjust="spacing"><textPath class="sp-tp" href="#sp-p${k}" startOffset="0"></textPath></text></g>`).join('');
    E.moons.innerHTML = list.map((c, k) => c.folders.map((f, i) => `<button class="sp-moon" type="button" tabindex="-1" data-c="${k}" data-f="${i}" aria-label="${esc(f.name)}: open it">`
      + `<i style="--g:${glowOf(f.last).toFixed(2)};--s:${(8 + 8 * glowOf(f.last)).toFixed(1)}px"${daysSince(f.last) < 7 ? ' class="hot"' : ''}></i><span>${esc(up(f.name))}</span></button>`).join('')).join('');
    E.cabs.innerHTML = list.map((c, k) => `<button class="sp-cab${c.core ? ' sp-cab--core' : ''}" type="button" role="listitem" data-c="${k}"><span>${c.core ? 'THE CORE' : `ORBIT ${c.rank}`}</span><b>${esc(up(c.name))}</b><i>${agoLabel(c.last)}</i></button>`).join('');
    const orbs = [...E.orbs.querySelectorAll('.sp-orb')];
    cabs = list.map((c, k) => {
      const p = prev.get(c.id);
      const n = c.folders.length;
      return {
        ...c, rx: p ? p.rx : 0.01, tilt: TILTS[k % TILTS.length], theta: p ? p.theta : k * 2.1, phase: p ? p.phase : 0, key: '',
        label: c.core ? ` ${up(c.name)} · THE CORE · ${n} CHANNELS · ${agoLabel(c.last)} · ` : ` ${up(c.name)} · CABINET Nº${c.num} · ${n} FOLDER${n === 1 ? '' : 'S'} · ${agoLabel(c.last)} · `,
        el: { orb: orbs[k], path: orbs[k].querySelector('.sp-path'), txt: orbs[k].querySelector('.sp-txt'), tp: orbs[k].querySelector('.sp-tp') },
        moons: [...E.moons.querySelectorAll(`.sp-moon[data-c="${k}"]`)],
      };
    });
    cabs.forEach((c) => g.to(c, { rx: ringOf(c.rank), duration: intro ? 0 : 1.4, ease: 'elastic.out(1, 0.7)', delay: intro ? 0 : c.rank * 0.06 }));
  }

  function pick(c, { focus = false } = {}) {
    if (!c || flying) return;
    if (target && target.id === c.id && !intro) return;
    if (target) sound.tick();
    target = c;
    cabs.forEach((x, k) => {
      const on = x.id === c.id;
      E.cabs.children[k]?.classList.toggle('on', on);
      E.cabs.children[k]?.setAttribute('aria-current', on ? 'true' : 'false');
      g.to(x.el.orb, { opacity: on ? 1 : 0.3, duration: 0.5 });
      x.el.path.setAttribute('stroke-opacity', on ? '0.7' : '0.22');
      x.moons.forEach((m) => g.to(m, { opacity: on ? 1 : 0.35, duration: 0.5 }));
    });
    g.to(E.title, { overwrite: true, duration: 0.7, scrambleText: { text: up(c.name), ...SCRAMBLE } });
    const d = daysSince(c.last);
    E.meta.textContent = `${c.core ? 'THE CORE · ALWAYS NEAREST THE STAR' : `CABINET Nº${c.num}`} · ${d === Infinity ? 'NOT OPENED YET' : d < 1 ? 'OPENED TODAY' : `OPENED ${Math.floor(d)} DAY${Math.floor(d) === 1 ? '' : 'S'} AGO`}`;
    E.head.textContent = c.core ? 'CHANNELS · MOONS' : 'FOLDERS · MOONS';
    E.fly.textContent = c.core ? '✦ OPEN LIFE' : '✦ OPEN CABINET';
    E.rows.innerHTML = c.folders.map((f, i) => `<button class="sp-row" type="button" data-f="${i}" aria-label="${esc(f.name)}, ${f.external ? 'opens its own site' : 'open it'}">`
      + `<span class="dot" style="opacity:${glowOf(f.last).toFixed(2)}"></span><b>${esc(up(f.name))}</b><i>${f.external ? 'LINK ↗' : agoLabel(f.last)}</i></button>`).join('')
      || '<p class="sp-k sp-empty">NO FOLDERS YET</p>';
    E.fly.setAttribute('aria-label', c.core ? 'Open Life' : `Open the ${c.name} cabinet`);
    g.fromTo(E.rows.children, { opacity: 0, x: 10 }, { opacity: 1, x: 0, duration: 0.35, stagger: 0.05, overwrite: true });
    if (focus) E.cabs.querySelector('.on')?.focus({ preventScroll: true });
  }

  // Fly into a cabinet: its ring collapses into the star, the star flares, white, then the cabinet (js/cabinet/lineart.js).
  function fly(c = target) {
    if (!c || flying || intro) return;
    flying = true;
    sound.whoosh();
    const others = cabs.filter((x) => x !== c);
    E.flash.style.background = c.core ? '#050505' : ''; // Life opens out of the dark, the cabinets out of white
    g.timeline({ onComplete: () => { bridge(c.core ? '#050505' : '#ffffff', { hold: 60 }); opts.onCabinet?.(c); } })
      .to([...others.map((x) => x.el.orb), ...others.flatMap((x) => x.moons), E.panel, E.recent], { autoAlpha: 0, duration: 0.4 }, 0)
      .to(c, { rx: 0.01, duration: 0.9, ease: 'power3.in' }, 0.1)
      .to(c.moons, { autoAlpha: 0, duration: 0.5 }, 0.5)
      .to(E.star, { scale: 7, rotation: '+=135', duration: 0.8, ease: 'power3.in' }, 0.5)
      .to(E.flash, { autoAlpha: 1, duration: 0.15 }, 1.15);
  }
  // Straight to a folder: its moon swells until it fills the screen, then the folder opens.
  function toFolder(c, i) {
    const f = c?.folders[i];
    if (!f || flying || intro) return;
    if (f.external) { window.open(f.href, '_blank', 'noopener'); return; } // Epitaph: its own site, at once (a popup must come from the tap)
    flying = true;
    sound.whoosh();
    const m = c.moons[i];
    g.timeline({ onComplete: () => { bridge(c.core ? '#050505' : '#f2f2f2'); opts.onFolder?.(c, f); } })
      .to([...cabs.map((x) => x.el.orb), ...cabs.flatMap((x) => x.moons).filter((x) => x !== m), E.panel, E.recent], { autoAlpha: 0, duration: 0.35 }, 0)
      .to(m, { opacity: 1, duration: 0.2 }, 0)
      .to(m.firstElementChild, { scale: 160, opacity: 1, duration: 1, ease: 'power3.in' }, 0.2);
  }

  E.root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t || !alive) return;
    if (t.classList.contains('sp-cab')) { const c = cabs[+t.dataset.c]; if (target === c) fly(c); else pick(c); return; }
    if (t.classList.contains('sp-moon')) { const c = cabs[+t.dataset.c]; if (target !== c) pick(c); toFolder(c, +t.dataset.f); return; }
    if (t.classList.contains('sp-row')) { toFolder(target, +t.dataset.f); return; }
    const act = t.dataset.act;
    if (act === 'fly') fly();
    if (act === 'search') { e.stopPropagation(); opts.onSearch?.(); } // the page closes search on any click outside it
    if (act === 'note') opts.onQuickNote?.();
    if (act === 'new') opts.onNewVault?.();
    if (act === 'sync') opts.onSync?.();
    if (act === 'sound') { await setMuted(!isMuted()); paintSound(); if (!isMuted()) sound.tick(); }
  });
  // Pointing at a moon shows its name and its cabinet in the panel.
  E.moons.addEventListener('pointerover', (e) => { const m = e.target.closest('.sp-moon'); if (m && !intro) pick(cabs[+m.dataset.c]); });
  const onKey = (e) => {
    if (!alive || flying || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!cabs.length || document.querySelector('.d-page.is-searching')) return;
    const k = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (k != null && (e.target === document.body || E.cabs.contains(e.target))) {
      e.preventDefault();
      const i = Math.max(0, Math.min(cabs.length - 1, cabs.indexOf(target) + k));
      pick(cabs[i], { focus: true });
    }
  };
  document.addEventListener('keydown', onKey);

  const paintSound = () => {
    const off = isMuted();
    E.sound.textContent = off ? 'SOUND OFF' : 'SOUND ON';
    E.sound.setAttribute('aria-pressed', String(!off));
  };
  soundLoaded.then(paintSound);

  function paintRecent(recent = []) {
    E.recent.innerHTML = recent.length
      ? `<span class="sp-k">RECENT</span>${recent.slice(0, 4).map((r) => `<a href="${esc(r.href)}">${esc(up(r.vault))} / ${esc(r.title || 'untitled')}</a>`).join('')}`
      : '<span class="sp-k">NO NOTES YET · OPEN A FOLDER, OR + NOTE</span>';
  }

  size();
  let first = true;
  E.root.__sp = { get cabs() { return cabs; }, pick: (i) => pick(cabs[i]), fly: () => fly(), toFolder: (c, i) => toFolder(cabs[c], i), get intro() { return intro; } }; // headless checks
  return {
    update({ cabinets, recent }) {
      if (!alive) return;
      build(cabinets);
      paintRecent(recent);
      if (first) {
        first = false;
        size();
        // the way in: the star blooms, the rings fade up one by one and swing out to their orbits, the moons pop on
        g.timeline({ onComplete: () => { intro = false; pick(cabs[0]); } })
          .from(E.star, { scale: 0, duration: 0.8, ease: 'back.out(2)' })
          .add(() => cabs.forEach((c) => g.fromTo(c, { rx: 0.01 }, { rx: ringOf(c.rank), duration: 1.4, ease: 'elastic.out(1, 0.7)', delay: c.rank * 0.06 })), 0.3)
          .from(cabs.map((c) => c.el.orb), { opacity: 0, duration: 0.8, stagger: 0.12 }, 0.3)
          // (the moon buttons are placed by transform every frame, so the pop scales the dot inside)
          .from(cabs.flatMap((c) => c.moons.map((m) => m.firstElementChild)), { scale: 0, duration: 0.4, stagger: 0.05, ease: 'back.out(2)' }, 0.7)
          .from([E.panel, E.recent], { autoAlpha: 0, x: 30, duration: 0.6, ease: 'power3.out' }, 0.5);
        opts.onSettled?.();
      } else if (target) {
        const t = cabs.find((c) => c.id === target.id) || cabs[0];
        target = null;
        pick(t);
      }
    },
    /** Reveal-and-go: a cabinet that just appeared (Lies) swings out onto its ring, then the camera flies into it. */
    flyTo(id, delay = 1.1) {
      const c = cabs.find((x) => x.id === id);
      if (!c || !alive) return;
      target = null;
      pick(c);
      g.delayedCall(delay, () => { if (alive) fly(c); });
    },
    setSync({ tone, text }) {
      E.sync.className = `sp-sync sy-${tone}`;
      E.sync.setAttribute('aria-label', `${text}. Open sync`);
      E.sync.querySelector('span').textContent = up(text);
    },
    destroy() {
      alive = false;
      g.ticker.remove(tick);
      loops.forEach((t) => t.kill());
      g.killTweensOf([E.star, E.halo, E.title, ...cabs]);
      ro.disconnect();
      offTaps();
      document.removeEventListener('keydown', onKey);
    },
  };
}
