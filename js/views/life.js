// Life (board LF2, replacing 9.2 "H3c" Glass; docs/plans/life-vault.md): the core orbit in the shared look. The header card carries
// the same links on every Life page (TODAY · FOOD · WORKOUT · MONEY · SKILLS · SKILLS + STATS · THE LOG); each section's pages are
// the tabs under it (#/life/<page>). The typed line is still here, behind ⌕ (or start typing): a page number, a section, or an entry.
// One channel is off the dial: School's Edit page, which answers only to your Lies code typed there.
import { esc } from '../ui.js';
import { blobURL, bus } from '../store.js';
import { parseExport, normalize, previewImport } from '../life/import.js';
import { loadLife, videos, setSet, todayDay, program } from '../life/data.js';
import { PAGES, CHANNELS, channelOf, parseCommand, isPrivatePage } from '../life/pages.js';
import { SECTIONS, sectionOf, tabName, lifeLinks } from '../life/links.js';
import { countdown, dayStr } from '../life/defs.js';
import { setCard } from '../shell.js';
import * as lies from '../cabinet/lies.js';

export async function render(root, { page }) {
  if (page === 'stats') return (await import('./skills.js')).render(root); // board R3: skills + stats
  if (page === 'log') return (await import('./log.js')).render(root); // board DL1: the design log, locked with Life
  const L = await loadLife();
  const X = { vids: await videos() };
  let pg = PAGES[page] ? page : '000';
  let alive = true;
  let pending = null; // a typed entry waiting for a yes

  root.innerHTML = `
  <div class="lf">
    <div class="lf-head"><nav class="lf-pages" aria-label="Pages of this section"></nav>
      <button type="button" class="lf-find" data-find aria-expanded="false" aria-controls="lf-in" aria-label="Type a page or a command">⌕</button></div>
    <form class="s-pr" hidden><label class="pg" for="lf-in">P000</label><span aria-hidden="true">▸</span><input id="lf-in" class="s-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="A PAGE (304), A SECTION (FOOD) OR AN ENTRY (MEAL OATS 520 30 · WEIGHT 182.4) · HELP" aria-label="Command line: a page number, a section, or an entry like meal, weight, spent"></form>
    <div class="s-out" role="status" aria-live="polite"></div>
    <section class="lf-page"><div class="s-top"><span class="s-pg"></span><span class="s-name"></span><span class="s-clock"></span></div><div class="s-body"></div></section>
    <div class="lf-fed"></div>
  </div>`;

  const $ = (s) => root.querySelector(s);
  const E = { lf: $('.lf'), body: $('.s-body'), pgLabel: $('.s-pg'), name: $('.s-name'), clk: $('.s-clock'), out: $('.s-out'), form: $('.s-pr'), input: $('.s-input'), pl: $('.s-pr .pg'), find: $('[data-find]'), pages: $('.lf-pages'), fed: $('.lf-fed') };
  const say = (t) => { E.out.textContent = t || ''; if (t) openBar(false); };
  const openBar = (focus = true) => { E.form.hidden = false; E.find.setAttribute('aria-expanded', 'true'); if (focus) E.input.focus(); };
  const closeBar = () => { E.form.hidden = true; E.find.setAttribute('aria-expanded', 'false'); };
  const clock = () => new Date().toLocaleString('en-US', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).toUpperCase().replace(',', '');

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

  /** The header card and the tabs: the section's pages, the current one lit; ▣ on pages behind the code. */
  function side() {
    const s = SECTIONS[sectionOf(pg)];
    setCard({ star: 'life', title: 'Life', meta: `Life // P${pg} · ${PAGES[pg].title.toLowerCase()}`, actions: lifeLinks(s.id) });
    E.pages.innerHTML = s.pages.map((p) => `<a class="lf-row${p === pg ? ' on' : ''}" href="#/life/${p}"${p === pg ? ' aria-current="page"' : ''}><span>${p}</span><b>${esc(tabName(p))}${isPrivatePage(p) ? ' ▣' : ''}</b></a>`).join('');
    const c = CHANNELS[channelOf(pg)];
    E.fed.innerHTML = c ? `<span class="lf-k">FED BY</span>${c.fed.map(([a, b]) => `<span><i>${esc(a)}</i> ${esc(b)}</span>`).join('')}` : '';
  }

  function draw() {
    const P = PAGES[pg];
    E.pgLabel.textContent = `P${pg}`;
    E.name.textContent = P.title;
    E.clk.textContent = clock();
    E.pl.textContent = `P${pg}`;
    X.locked = !lies.isOpen();
    if (X.locked && isPrivatePage(pg)) { // plan 9.1: food, workout and money open only with the code
      E.body.innerHTML = `<div class="lf-lock"><div class="s-h">▣ PRIVATE · P${pg}</div><p class="s-sub">THIS PAGE IS IN THE PRIVATE SPACE. IT OPENS WITH YOUR CODE: PRESS UNLOCK, OR TYPE IT AFTER ⌕.</p><button type="button" class="lf-unlock" data-unlock>UNLOCK ▸</button></div>`;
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

  /** Show a page: header, tabs and body redraw in place; the page scrolls back to the top. */
  function show(p, { push = true } = {}) {
    if (!PAGES[p]) return false;
    pg = p;
    if (push && location.hash !== `#/life/${p}`) history.replaceState(history.state, '', `#/life/${p}`);
    side();
    draw();
    document.querySelector('#ui-shell')?.scrollIntoView?.({ block: 'start' });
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
      location.hash = '#/v/unf/edit';
      return;
    }
    say(`?${raw.trim().toUpperCase().slice(0, 30)}: NOT A PAGE OR COMMAND · TYPE HELP`);
  });

  E.find.addEventListener('click', () => { if (E.form.hidden) openBar(); else { closeBar(); E.find.focus(); } });
  E.input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !E.input.value) { e.stopPropagation(); closeBar(); E.find.focus(); } });

  // Tab and header links stay in this view (no full re-render)
  const onHash = (e) => {
    const m = location.hash.match(/^#\/life\/(\d{3})$/);
    if (m && PAGES[m[1]]) { e.stopImmediatePropagation(); if (m[1] !== pg) show(m[1], { push: false }); }
  };
  window.addEventListener('hashchange', onHash, true);
  // Keys: arrows turn pages and change section when the typed line is empty; any letter or digit opens the typed line.
  const onKey = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const inField = e.target.closest?.('input, textarea, select');
    if (inField && !(e.target === E.input && E.input.value === '')) return;
    const si = sectionOf(pg), s = SECTIONS[si];
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const k = s.pages.indexOf(pg), d = e.key === 'ArrowRight' ? 1 : -1; show(s.pages[(k + d + s.pages.length) % s.pages.length]); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowDown' ? 1 : -1; show(SECTIONS[(si + d + SECTIONS.length) % SECTIONS.length].pages[0]); return; }
    if (!inField && e.key.length === 1 && /[\w\d?+\-]/.test(e.key)) openBar();
  };
  document.addEventListener('keydown', onKey);
  const clockT = setInterval(() => { E.clk.textContent = clock(); tickClock(); }, 1000);
  // A sync from another device changed Life's data: load it and redraw (the typed line and scroll stay where they are)
  const onLife = async () => { if (!alive) return; Object.assign(L, await loadLife()); draw(); };
  bus.addEventListener('life', onLife);
  const onVis = () => { if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange', onVis);

  side();
  draw();
  E.lf.__lf = { show, get pg() { return pg; }, L, X }; // headless checks

  return () => {
    alive = false;
    clearInterval(clockT);
    window.removeEventListener('hashchange', onHash, true);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    bus.removeEventListener('life', onLife);
  };
}
