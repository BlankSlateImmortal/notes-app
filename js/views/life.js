// Life (board 9.2 "H3c", docs/plans/life-vault.md): the core orbit, opened as a Glass CRT. Channels are the tracker's tabs
// (Today, Food, Workout, Money, Action); each has teletext pages (#/life/<page>). Type a page number, a channel, or an entry
// at the prompt. One channel is off the dial: School's Edit page, which answers only to your Lies code typed here.
import { esc } from '../ui.js';
import { blobURL, bus } from '../store.js';
import { parseExport, normalize, previewImport } from '../life/import.js';
import { loadLife, save, videos, setSet, todayDay, program } from '../life/data.js';
import { PAGES, CHANNELS, channelOf, parseCommand, isPrivatePage } from '../life/pages.js';
import { countdown, dayStr } from '../life/defs.js';
import * as lies from '../cabinet/lies.js';

const PH = ['white', 'amber', 'green'];
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clock = () => new Date().toLocaleString('en-US', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).toUpperCase().replace(',', '');

export async function render(root, { page }) {
  if (page === 'stats') return (await import('./skills.js')).render(root); // board R3: skills + stats
  if (page === 'log') return (await import('./log.js')).render(root); // board DL1: the design log, locked with Life
  const L = await loadLife();
  const X = { vids: await videos() };
  let pg = PAGES[page] ? page : '000';
  let g = null; // GSAP, when it loads (the screen works without it)
  let alive = true;
  let pending = null; // a typed entry waiting for a yes

  root.innerHTML = `
  <div class="lf" data-ph="${PH.includes(L.prefs.phosphor) ? L.prefs.phosphor : 'white'}">
    <a class="lf-back" href="#/">◀ ORBITS</a>
    <div class="lf-k lf-brand">LIFE · CORE · ORBIT 0 · ALWAYS NEAREST THE STAR</div>
    <div class="lf-stage">
      <div class="lf-glass"><span class="c1"></span><span class="c2"></span><span class="c3"></span><span class="c4"></span>
        <div class="scr">
          <div class="scr-in" tabindex="-1"><div class="s-top"><span class="s-pg"></span><span class="s-name"></span><span class="s-clock"></span></div><div class="s-body"></div></div>
          <div class="s-out" role="status" aria-live="polite"></div>
          <form class="s-pr"><label class="pg" for="lf-in">P000</label><span aria-hidden="true">&gt;</span><input id="lf-in" class="s-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" aria-label="Command line: a page number, a channel, or an entry like meal, weight, spent"></form>
          <canvas class="scr-static" width="190" height="135" aria-hidden="true"></canvas>
          <div class="scr-lines" aria-hidden="true"></div>
          <div class="scr-off" aria-hidden="true"><div class="scr-beam"></div></div>
          <div class="scr-gl" aria-hidden="true"></div>
        </div>
      </div>
      <nav class="lf-rail" aria-label="Channels">
        <button type="button" class="lf-pgb" data-step="-1" aria-label="Previous page">◀ PAGE</button>
        ${CHANNELS.map((c, i) => `<button type="button" class="lf-tick" data-ch="${i}"><i></i>${c.no} ${c.name}</button>`).join('')}
        <button type="button" class="lf-pgb" data-step="1" aria-label="Next page">PAGE ▶</button>
      </nav>
    </div>
    <aside class="lf-panel">
      <div class="lf-k">LIFE · ORBIT 0</div>
      <h1 class="lf-title">LIFE</h1>
      <div class="lf-k lf-h">PAGES</div>
      <div class="lf-pages"></div>
      <div class="lf-k lf-h">FED BY</div>
      <div class="lf-fed"></div>
      <div class="lf-k lf-h">PHOSPHOR</div>
      <div class="lf-phs">${PH.map((p) => `<button type="button" class="lf-btn" data-ph="${p}">${p.toUpperCase()}</button>`).join('')}</div>
      <p class="lf-k lf-note">SAVED ON THIS DEVICE · SYNCS TO YOUR PRIVATE REPO WITH THE REST (SYNC TAG ON THE ORBITS HOME) · TYPE HELP FOR COMMANDS AND WHAT IS TRACKED · IMPORT TO BRING THE OLD TRACKER IN</p>
    </aside>
  </div>`;

  const $ = (s) => root.querySelector(s);
  const E = {
    lf: $('.lf'), scr: $('.scr'), inn: $('.scr-in'), body: $('.s-body'), pgLabel: $('.s-pg'), name: $('.s-name'), clk: $('.s-clock'),
    out: $('.s-out'), form: $('.s-pr'), input: $('.s-input'), pl: $('.s-pr .pg'), cv: $('.scr-static'), off: $('.scr-off'), beam: $('.scr-beam'),
    title: $('.lf-title'), pages: $('.lf-pages'), fed: $('.lf-fed'),
  };
  const cx = E.cv.getContext('2d');
  let noise = false;
  let raf = 0;
  const staticFrame = () => {
    if (!noise || !alive) return;
    const img = cx.createImageData(E.cv.width, E.cv.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    cx.putImageData(img, 0, 0);
    raf = requestAnimationFrame(staticFrame);
  };
  const say = (t) => { E.out.textContent = t || ''; };

  const api = {
    L, X,
    go: (p) => show(p),
    download(name, text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
  };

  function side() {
    const ci = channelOf(pg);
    const c = CHANNELS[ci];
    root.querySelectorAll('.lf-tick').forEach((b, i) => { b.classList.toggle('on', i === ci); b.setAttribute('aria-current', i === ci ? 'true' : 'false'); });
    E.pages.innerHTML = c ? c.pages.map((p) => `<a class="lf-row${p === pg ? ' on' : ''}" href="#/life/${p}"${p === pg ? ' aria-current="page"' : ''}><span>${p}</span><b>${esc(PAGES[p].title)}</b></a>`).join('') : '<p class="lf-k">OFF THE DIAL</p>';
    E.fed.innerHTML = c ? c.fed.map(([a, b]) => `<div><i>${esc(a)}</i><span>${esc(b)}</span></div>`).join('') : '';
    const name = `LIFE · ${c ? c.name : pg === '900' ? 'DATA' : pg === '990' ? 'HELP' : 'EDIT'}`;
    if (E.title.dataset.t !== name) {
      E.title.dataset.t = name;
      if (g && window.ScrambleTextPlugin && !reduced()) g.to(E.title, { overwrite: true, duration: 0.5, scrambleText: { text: name, chars: '✦·+*.', speed: 0.7 } });
      else E.title.textContent = name;
    }
  }

  function draw() {
    const P = PAGES[pg];
    E.pgLabel.textContent = `LIFE OS · P${pg}`;
    const cn = CHANNELS[channelOf(pg)]?.name || '';
    E.name.textContent = !cn || P.title.startsWith(cn) ? P.title : `${cn} · ${P.title}`;
    E.clk.textContent = clock();
    E.pl.textContent = `P${pg}`;
    X.locked = !lies.isOpen();
    if (X.locked && isPrivatePage(pg)) { // plan 9.1: food, workout and money open only with the code
      E.body.innerHTML = `<div class="s-h">▣ PRIVATE · P${pg}</div><p class="s-sub">THIS PAGE IS IN THE PRIVATE SPACE. TYPE YOUR CODE AT THE PROMPT BELOW, OR PRESS UNLOCK.</p><button type="button" class="lf-unlock" data-unlock>UNLOCK ▸</button>`;
      tickClock(); return;
    }
    try { E.body.innerHTML = P.html(L, X); } catch (err) { console.error(err); E.body.innerHTML = '<p class="s-sub">THIS PAGE COULD NOT BE DRAWN.</p>'; }
    paintThumbs();
    tickClock();
  }
  async function paintThumbs() {
    const ths = [...E.body.querySelectorAll('.lf-th[data-blob]')];
    for (const t of ths) {
      try { const u = await blobURL(t.dataset.blob); if (u && root.contains(t)) t.style.backgroundImage = `url("${u}")`; } catch { /* gone */ }
    }
  }
  function tickClock() {
    const cd = E.body.querySelector('.s-cd');
    if (cd) cd.textContent = countdown().clock;
  }

  /** Show a page. Changing channel: a burst of static; turning a page inside one: a quick roll. */
  function show(p, { quiet = false, push = true } = {}) {
    if (!PAGES[p]) return false;
    const big = channelOf(p) !== channelOf(pg);
    pg = p;
    if (push && location.hash !== `#/life/${p}`) history.replaceState(history.state, '', `#/life/${p}`);
    side();
    if (quiet || !g || reduced()) { draw(); E.inn.scrollTop = 0; return true; }
    if (big) {
      noise = true; staticFrame();
      g.timeline()
        .set(E.cv, { opacity: 0.9 }).to(E.inn, { opacity: 0, duration: 0.05 }, 0)
        .add(() => { draw(); E.inn.scrollTop = 0; }, 0.16)
        .to(E.cv, { opacity: 0, duration: 0.18 }, 0.2)
        .fromTo(E.inn, { opacity: 1, y: -16, skewX: 5 }, { y: 0, skewX: 0, duration: 0.32, ease: 'power3.out' }, 0.2)
        .add(() => { noise = false; cancelAnimationFrame(raf); }, 0.4);
    } else {
      g.timeline().to(E.inn, { opacity: 0, y: 8, duration: 0.09 }).add(() => { draw(); E.inn.scrollTop = 0; })
        .fromTo(E.inn, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.2, ease: 'power2.out' });
    }
    return true;
  }
  const refresh = async () => { X.vids = await videos(); draw(); };

  // Taps inside the screen: page links, actions (with a second tap to confirm deletes), and the workout's set boxes.
  E.body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-unlock]')) { if (await lies.prompt()) draw(); return; }
    const go = e.target.closest('[data-go]');
    if (go) { show(go.dataset.go); return; }
    const b = e.target.closest('[data-do]');
    if (!b || b.matches('input')) return;
    const fn = PAGES[pg].acts?.[b.dataset.do];
    if (!fn) return;
    if (b.classList.contains('lf-x') && !b.classList.contains('armed')) { // delete asks twice
      b.classList.add('armed'); b.textContent = 'SURE?';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = '×'; } }, 4000);
      return;
    }
    const msg = await fn(b.dataset.arg, api);
    if (msg) say(msg);
    if (PAGES[pg] && b.dataset.do !== 'video') draw();
  });
  E.body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-do]')) e.target.click(); });
  E.body.addEventListener('change', async (e) => {
    const ch = e.target.dataset?.change; // a select or text box on a page that saves when changed (P407)
    if (ch) {
      const fn = PAGES[pg].acts?.[ch];
      if (fn) { const msg = await fn(e.target.dataset.arg, api, e.target.value); if (msg) say(msg); draw(); }
      return;
    }
    if (e.target.matches('input[data-import]')) { // the tracker's export file: read it, show counts, write nothing yet
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const norm = normalize(parseExport(await f.text()));
        X.imp = { name: f.name, norm, preview: previewImport(L, norm) };
      } catch (err) { X.imp = { error: err.message }; }
      draw();
      return;
    }
    if (e.target.matches('input[data-do="wdate"]')) { X.wdate = e.target.value || dayStr(); draw(); return; }
    const s = e.target.dataset.set;
    if (!s) return;
    const [key, n, which] = s.split('|');
    const row = e.target.closest('.lf-set');
    const w = row.querySelector('[data-set$="|w"]').value.trim(), r = row.querySelector('[data-set$="|r"]').value.trim();
    if (which === 'w' && r === '') return; // the reps box decides whether a set exists
    const day = X.day && program(L).days[X.day] ? X.day : todayDay(L);
    await setSet(L, { date: X.wdate || dayStr(), day, key, n: +n, w, r });
    say('SAVED');
  });
  E.body.addEventListener('submit', async (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const fn = PAGES[pg].forms?.[f.dataset.form];
    if (!fn) return;
    const msg = await fn(Object.fromEntries(new FormData(f)), api);
    say(msg);
    if (msg && !/^(ENTER|NUMBERS|WEIGHT|MINUTES|WHERE)/.test(msg)) draw();
  });

  // The prompt
  E.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = E.input.value;
    E.input.value = '';
    if (pending) {
      const p = pending; pending = null;
      if (/^(y|yes|ok|save)$/i.test(raw.trim()) || raw.trim() === '') { const r = await p.run(api); say(r.msg); if (r.go) show(r.go); else draw(); }
      else say('CANCELLED');
      return;
    }
    const cmd = parseCommand(raw, L);
    if (cmd?.go) { say(''); show(cmd.go); return; }
    if (cmd?.confirm) { pending = cmd; say(`${cmd.confirm}  ENTER = SAVE · ANYTHING ELSE = CANCEL`); return; }
    if (cmd?.run) { const r = await cmd.run(api); say(r.msg); if (r.go && r.go !== pg) show(r.go); else draw(); return; }
    if (cmd?.msg != null) { say(cmd.msg); return; }
    // Off the dial: School's Edit page answers only to the Lies code.
    if (raw.trim().length >= 4 && await lies.hasCode() && await lies.check(raw.trim())) {
      lies.open();
      say('');
      if (isPrivatePage(pg)) { draw(); return; } // on a locked Life page: it opens right here
      if (g && !reduced()) { noise = true; staticFrame(); await new Promise((r) => setTimeout(r, 380)); }
      location.hash = '#/v/unf/edit';
      return;
    }
    say(`?${raw.trim().toUpperCase().slice(0, 30)}: NOT A PAGE OR COMMAND · TYPE HELP`);
  });

  root.querySelector('.lf-rail').addEventListener('click', (e) => {
    const t = e.target.closest('.lf-tick');
    if (t) { show(CHANNELS[+t.dataset.ch].pages[0]); return; }
    const s = e.target.closest('[data-step]');
    if (s) {
      const c = CHANNELS[channelOf(pg)] || CHANNELS[0];
      const k = c.pages.indexOf(pg);
      show(c.pages[(k + +s.dataset.step + c.pages.length) % c.pages.length]);
    }
  });
  root.querySelector('.lf-phs').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ph]');
    if (!b) return;
    E.lf.dataset.ph = b.dataset.ph;
    root.querySelectorAll('.lf-phs [data-ph]').forEach((x) => x.classList.toggle('on', x === b));
    L.prefs.phosphor = b.dataset.ph;
    await save(L, 'prefs');
  });
  root.querySelectorAll('.lf-phs [data-ph]').forEach((x) => x.classList.toggle('on', x.dataset.ph === E.lf.dataset.ph));

  // Page links in the side panel and the address bar stay in this view (no full re-render)
  const onHash = (e) => {
    const m = location.hash.match(/^#\/life\/(\d{3})$/);
    if (m && PAGES[m[1]]) { e.stopImmediatePropagation(); if (m[1] !== pg) show(m[1], { push: false }); }
  };
  window.addEventListener('hashchange', onHash, true);
  // Keys: arrows turn pages and change channel when the prompt is empty; any letter or digit goes to the prompt.
  const onKey = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const inField = e.target.closest?.('input, textarea, select');
    if (inField && !(e.target === E.input && E.input.value === '')) return;
    const c = CHANNELS[channelOf(pg)] || CHANNELS[0];
    const ci = channelOf(pg);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const k = c.pages.indexOf(pg), d = e.key === 'ArrowRight' ? 1 : -1; show(c.pages[(k + d + c.pages.length) % c.pages.length]); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowDown' ? 1 : -1; show(CHANNELS[(Math.max(0, ci) + d + CHANNELS.length) % CHANNELS.length].pages[0]); return; }
    if (!inField && e.key.length === 1 && /[\w\d?+\-]/.test(e.key)) E.input.focus();
  };
  document.addEventListener('keydown', onKey);
  const clockT = setInterval(() => { E.clk.textContent = clock(); tickClock(); }, 1000);
  // A sync from another device changed Life's data: load it and redraw (the typed line and scroll stay where they are)
  const onLife = async () => { if (!alive) return; Object.assign(L, await loadLife()); draw(); };
  bus.addEventListener('life', onLife);
  const onVis = () => { if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange', onVis);

  // Power on: a dot, a line, the picture opens out of it, the boot line types itself.
  side();
  draw();
  try {
    const { loadGsap } = await import('../cabinet/gsap.js');
    g = await loadGsap();
  } catch { g = null; }
  if (alive && g && !reduced()) {
    const body = E.body.innerHTML;
    E.body.innerHTML = '<div class="s-boot"></div>';
    g.set(E.off, { autoAlpha: 1 }); g.set(E.beam, { scaleX: 0, scaleY: 1, opacity: 1 });
    g.timeline()
      .to(E.beam, { scaleX: 1, duration: 0.25, ease: 'power2.out' }, 0.15)
      .to(E.beam, { scaleY: 300, opacity: 0, duration: 0.35, ease: 'power3.in' }, 0.45)
      .to(E.off, { autoAlpha: 0, duration: 0.2 }, 0.6)
      .fromTo(E.inn, { filter: 'brightness(3)' }, { filter: 'brightness(1)', duration: 0.6 }, 0.6)
      .to(E.body.querySelector('.s-boot'), { duration: 0.8, scrambleText: { text: 'LIFE OS · CORE ONLINE', chars: '█▓▒░', speed: 0.5 } }, 0.65)
      .add(() => { if (alive) { E.body.innerHTML = body; paintThumbs(); side(); } }, 1.6);
  } else E.off.style.display = 'none';
  root.querySelector('.lf').__lf = { show, get pg() { return pg; }, L, X }; // headless checks

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    clearInterval(clockT);
    window.removeEventListener('hashchange', onHash, true);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    bus.removeEventListener('life', onLife);
    if (g) g.killTweensOf([E.inn, E.cv, E.title, E.beam, E.off]);
  };
}
