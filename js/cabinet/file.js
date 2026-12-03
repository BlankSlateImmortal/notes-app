// The open file: a folder that holds other vaults (School → Gradebook, Writing → Music, TV shows, Movies) opens flat in front
// of you, and you leaf through its papers like a real file. The front paper follows your finger (or mouse) sideways and snaps:
// drag left and it goes to the back of the stack, drag right and the previous paper comes back in from the left. The rows on
// the index card jump straight to a paper; only the "Open …" button opens one, so flipping can never open a page by accident.
// ←/→ flip, Enter opens, Escape closes. The file grows out of `from` (the pulled folder's on-screen box) and shrinks back into it.
import { esc } from '../ui.js';

// Layout follows the approved "A · Dossier" board (claude.ai/artifact/QPebECCHtbri53JkJVckVL, Main.dc.html): a 1060 x 640
// folder (410 cover + 650 desk) drawn at that size and scaled to fit the screen; phones get their own stacked layout.
const BODY = { w: 1060, h: 640 };
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const TAPE = ['#c9c9e8', '#2b2b33', '#e6b8a2', '#e9d27a', '#a8c8b0'];
// how the papers under the top one lie (from the board): offset and tilt by depth
const STACK = { dx: [0, 10, -8, 14, -4], dy: [0, -8, -14, -20, -24], rot: [0, 1.4, -1.8, 2.2, -1] };
const KIND = { writing: 'drafts + ideas', music: 'songs + demos', movies: 'scored /10', tv: 'scored /10', grades: 'courses · GPA', youtube: 'videos', business: 'ideas' };

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : /s$/.test(w) ? 'es' : 's'}`;
const ago = (t) => {
  if (!t) return '';
  const d = Math.round((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const kindOf = (p) => KIND[p.id] || (p.theme === 'unf' ? p.meta : KIND[p.theme]) || 'notes';
// a side tab holds about 10 letters: long names keep their first word (Degree Evaluation → Degree)
const flagName = (p) => (p.name.length > 10 ? p.name.split(' ')[0] : p.name);
const scored = (p) => p.id === 'movies' || p.id === 'tv';
/** The short count on the index card and the paper ("3 notes", "2 logged", "3.42 GPA"). */
function countOf(p) {
  if (p.holdsNotes) return scored(p) ? `${p.noteCount || 0} logged` : plural(p.noteCount || 0, 'note');
  const g = p.peek?.grades || {};
  if (p.page === 'schedule') return plural(g.classes || 0, 'class');
  if (p.page === 'edit') return plural(g.courses || 0, 'course');
  return g.gpa != null ? `${Number(g.gpa).toFixed(2)} GPA` : '–';
}
/** The lines written on the paper: its newest notes, or what the School pages hold. */
function linesOf(p) {
  if (p.holdsNotes) {
    const rec = p.peek?.recent || [];
    if (!rec.length) return [{ t: 'A blank page. Start one.', m: '' }];
    return rec.map((r) => ({ t: r.title || 'Untitled', m: r.meta?.score != null ? Number(r.meta.score).toFixed(1) : ago(r.at) }));
  }
  const g = p.peek?.grades || {};
  const gpa = g.gpa != null ? Number(g.gpa).toFixed(2) : '–';
  if (p.theme === 'grades') return [{ t: 'GPA', m: g.gpa != null ? `${gpa} · ${g.gpaLabel || ''}` : 'none yet' }, { t: 'Courses', m: String(g.courses || 0) }, { t: 'This term', m: plural(g.active || 0, 'course') }];
  return ({
    grades: [{ t: 'Institutional GPA', m: gpa }, { t: 'Courses', m: String(g.courses || 0) }, { t: 'Terms', m: String(g.terms || 0) }],
    schedule: [{ t: 'Classes this term', m: String(g.classes || 0) }, { t: 'Week by week', m: '' }],
    edit: [{ t: 'Courses typed in', m: String(g.courses || 0) }, { t: 'Terms, Degree Works, schedule, sync', m: '' }],
  }[p.page] || [{ t: 'Requirements', m: `${g.requirements ?? '–'}%` }, { t: 'Credits', m: `${g.credits ?? '–'}%` }, { t: 'Institutional GPA', m: gpa }]);
}

// ---- School: UNF look x C Editorial (board MGiZd9wsb7PKGGm6XhaXUC, DossierSchoolUNF) ----
const UNF_BODY = { w: 1200, h: 668 };
const STACK_UNF = { dx: [0, 10, 22, 34, 44], dy: [0, -3, -6, -10, -12], rot: [0, 1.2, 2.6, 4, 5] };
const UNF_KIND = { grades: 'VIEW GRADES', schedule: 'THIS TERM', edit: 'TYPED IN' };
const unfKind = (p) => (p.theme === 'grades' ? 'DASHBOARD' : UNF_KIND[p.page] || 'DEGREE WORKS');
function unfHTML(folder, papers) {
  const g = papers.find((p) => p.theme === 'unf')?.peek?.grades || papers[0]?.peek?.grades || {};
  const gpa = g.gpa != null ? Number(g.gpa).toFixed(2) : '–';
  return `
    <div class="cab-file-scrim"></div>
    <header class="cab-file-ubar">
      <button class="cab-file-back" type="button">&lt; Cabinet</button>
      <span><b>UNF</b><small>DRAWER 1 — FILE ${esc(folder.num || '')} · ${plural(papers.length, 'paper').toUpperCase()}</small></span>
      <button class="cab-file-x" type="button" aria-label="Put the file back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </header>
    <i class="cab-file-crop" style="left:16px;top:68px;border-width:1.5px 0 0 1.5px"></i><i class="cab-file-crop" style="right:16px;top:68px;border-width:1.5px 1.5px 0 0"></i>
    <i class="cab-file-crop" style="left:16px;bottom:16px;border-width:0 0 1.5px 1.5px"></i><i class="cab-file-crop" style="right:16px;bottom:16px;border-width:0 1.5px 1.5px 0"></i>
    <div class="cab-file-fit">
      <div class="cab-file-body">
        <div class="cab-file-vt" aria-hidden="true">${esc(folder.name)}</div>
        <div class="cab-file-index">
          <div class="cab-file-index-top"><span>INDEX · FILE ${esc(folder.num || '')}</span><span>${plural(papers.length, 'paper').toUpperCase()}</span></div>
          <nav class="cab-file-tabs" aria-label="Papers in this file">${papers.map((p, j) => `<button class="cab-file-tab" type="button" data-k="${j}" data-num="${esc(p.num || '')}">${esc(p.name)}</button>`).join('')}</nav>
          <p class="cab-file-hint">Drag the paper sideways or use the arrows to leaf through. Esc puts the file back.</p>
          <div class="cab-file-gpa"><span>Institutional GPA</span><b>${esc(gpa)}</b></div>
        </div>
        <div class="cab-file-desk">
          <div class="cab-file-stack">${papers.map((p, j) => `
            <div class="cab-file-paper" data-k="${j}">
              <div class="cab-file-sheet">
                <div class="cab-file-ptop"><span>PAPER</span><span>${esc(unfKind(p))}</span></div>
                <div class="cab-file-num">${esc(p.num || '')}</div>
                <div class="cab-file-pname">${esc(p.name)}</div>
                <ul class="cab-file-lines"><li class="cab-file-th"><span>AT A GLANCE</span><small></small></li>${linesOf(p).map((l) => `<li><span>${esc(l.t)}</span><small>${esc(l.m)}</small></li>`).join('')}</ul>
                <div class="cab-file-pf">${esc(kindOf(p))}</div>
                <i class="cab-file-vbar" aria-hidden="true"></i>
              </div>
            </div>`).join('')}</div>
        </div>
        <div class="cab-file-ctrls">
          <div class="cab-file-nav">
            <button class="cab-file-prev" type="button" aria-label="Previous paper"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
            <span class="cab-file-pos" aria-live="polite"></span>
            <button class="cab-file-next" type="button" aria-label="Next paper"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
          </div>
          <button class="cab-file-open" type="button"></button>
        </div>
      </div>
    </div>`;
}

/** The card a folder holding other vaults shows when pulled up: a small copy of the file it opens (user, 2026-12-02:
 *  the pulled card and the opened file must look alike). School = the UNF x Editorial file, every other = the A dossier. */
export function fileCardHTML(folder, papers) {
  const first = papers[0] || folder;
  const rows = (cls) => papers.slice(0, 5).map((p, j) => `<li class="${j === 0 ? 'is-on' : ''}"><small>${esc(p.num || '')}</small><span>${esc(p.name)}</span>${cls ? `<em>${esc(countOf(p))}</em>` : ''}</li>`).join('');
  const lines = linesOf(first).slice(0, 3).map((l) => `<li><span>${esc(l.t)}</span><small>${esc(l.m)}</small></li>`).join('');
  if (folder.id === 'school') {
    return `
    <div class="sn fc fc--unf">
      <div class="fc-bar"><b>UNF</b><span>FILE ${esc(folder.num || '')} · ${plural(papers.length, 'paper').toUpperCase()}</span></div>
      <div class="fc-in">
        <div class="fc-vt" aria-hidden="true">${esc(folder.name)}</div>
        <ul class="fc-idx">${rows(false)}</ul>
        <div class="fc-paper">
          <div class="fc-num">${esc(first.num || '')}</div>
          <div class="fc-name">${esc(first.name)}</div>
          <ul class="fc-lines">${lines.split('</li>').slice(0, 2).join('</li>')}</li></ul>
          <i class="fc-vbar"></i>
        </div>
      </div>
      <span class="fc-go">Open file →</span>
    </div>`;
  }
  return `
    <div class="sn fc fc--a">
      <div class="fc-card">
        <div class="fc-top"><b>INDEX</b><span>${plural(papers.length, 'paper').toUpperCase()}</span></div>
        <ul class="fc-idx">${rows(true)}</ul>
      </div>
      <div class="fc-paper">
        <i class="fc-tape"></i>
        <div class="fc-ph"><span>PAPER ${esc(first.num || '')}</span><b>${esc(first.name)}</b></div>
        <ul class="fc-lines">${lines}</ul>
        <span class="fc-go">Open file →</span>
      </div>
    </div>`;
}

/**
 * opts: { folder, papers, index, from: DOMRect-like, sync: short text for the SYNC line, onOpen(paper, rect), onClose(), onFlip() }
 * Returns { close(), flip(dir), get index }.
 */
export function openFileView({ folder, papers, index = 0, from, sync = 'this device', onOpen, onClose, onFlip, instant = false }) {
  const n = papers.length;
  let idx = index;
  let busy = false;
  let closed = false;
  // School's file wears the UNF look crossed with the C Editorial board (user, 2026-12-02); every other file is board A.
  const unf = folder.id === 'school';
  const stackOf = unf ? STACK_UNF : STACK;
  const latest = Math.max(0, ...papers.flatMap((p) => (p.peek?.recent || []).map((r) => r.at || 0)));
  const el = document.createElement('div');
  el.className = 'cab-file';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `${folder.name} file, ${n} papers`);
  el.innerHTML = unf ? unfHTML(folder, papers) : `
    <div class="cab-file-scrim"></div>
    <div class="cab-file-crumb"><b>VAULTS / CABINET / DRAWER 1</b><span>file pulled · ${plural(n, 'paper')}</span></div>
    <button class="cab-file-x" type="button" aria-label="Put the file back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <div class="cab-file-fit">
      <div class="cab-file-body">
        <div class="cab-file-head"><span>${esc(folder.num || '')}</span><b>${esc(folder.name)}</b></div>
        <div class="cab-file-cover">
          <div class="cab-file-index">
            <div class="cab-file-index-top"><b>INDEX</b><span>FILE NO. ${esc(folder.num || '')}</span></div>
            <nav class="cab-file-tabs" aria-label="Papers in this file">${papers.map((p, j) => `<button class="cab-file-tab" type="button" data-k="${j}" data-num="${esc(p.num || '')}" data-count="${esc(countOf(p))}">${esc(p.name)}</button>`).join('')}</nav>
            <div class="cab-file-meta"><span>EDITED</span><span>${latest ? esc(ago(latest)) : '–'}</span><span>SYNC</span><span>${esc(sync)}</span></div>
          </div>
          <div class="cab-file-stamp" aria-hidden="true"><span>VAULTS</span><b>FILED</b><span>DRAWER 1</span></div>
          <div class="cab-file-keys" aria-hidden="true"><div>← → leaf through</div><div>Esc puts it back</div></div>
        </div>
        <div class="cab-file-desk">
          <div class="cab-file-stack">${papers.map((p, j) => `
            <div class="cab-file-paper" data-k="${j}">
              <button class="cab-file-flag" type="button" data-k="${j}" style="--flag:${j}" aria-label="Show ${esc(p.name)}"><span style="font-size:${flagName(p).length > 7 ? 12 : 14}px;letter-spacing:${flagName(p).length > 7 ? '.06em' : '.14em'}">${esc(flagName(p))}</span></button>
              <div class="cab-file-sheet">
                <i class="cab-file-tape" aria-hidden="true" style="--tape:${TAPE[j % TAPE.length]}"></i>
                <svg class="cab-file-clip" viewBox="0 0 26 70" aria-hidden="true"><path d="M7 20V52a6 6 0 0 0 12 0V12a9 9 0 0 0-18 0v44a12 12 0 0 0 24 0V22"/></svg>
                <div class="cab-file-ph">
                  <div><span>PAPER ${esc(p.num || '')}</span><b>${esc(p.name)}</b></div>
                  <span>${esc(countOf(p))}<br>${esc(kindOf(p))}</span>
                </div>
                <ul class="cab-file-lines">${linesOf(p).map((l) => `<li><span>${esc(l.t)}</span><small>${esc(l.m)}</small></li>`).join('')}</ul>
                <div class="cab-file-pf">
                  <span>${p.holdsNotes ? 'newest first' : 'at a glance'}</span>
                  <button class="cab-file-open" type="button">Open ${esc(p.name)} →</button>
                </div>
              </div>
            </div>`).join('')}</div>
        </div>
      </div>
    </div>
    <div class="cab-file-nav">
      <button class="cab-file-prev" type="button" aria-label="Previous paper"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
      <span class="cab-file-pos" aria-live="polite"></span>
      <button class="cab-file-next" type="button" aria-label="Next paper"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>`;
  if (unf) el.classList.add('cab-file--unf');
  document.body.appendChild(el);
  const fitEl = el.querySelector('.cab-file-fit');
  const body = el.querySelector('.cab-file-body');
  const stack = el.querySelector('.cab-file-stack');
  const paperEls = [...el.querySelectorAll('.cab-file-paper')];
  const tabs = [...el.querySelectorAll('.cab-file-tab')];
  const opens = [...el.querySelectorAll('.cab-file-open')];

  // Desktop: the board's 1060 x 640 folder, scaled down (never up) to fit under the crumb and above the nav.
  // Phones: no scaling, the stacked layout in CSS. K is the scale, so pointer pixels / K = folder pixels.
  let K = 1;
  const narrow = () => innerWidth < 760;
  function fit() {
    K = narrow() ? 1 : unf ? Math.min(1, (innerWidth - 32) / UNF_BODY.w, (innerHeight - 72) / UNF_BODY.h)
      : Math.min(1, (innerWidth - 40) / BODY.w, (innerHeight - 150) / (BODY.h + 26));
    fitEl.style.setProperty('--k', K);
  }
  fit();
  addEventListener('resize', fit);

  const front = () => paperEls[idx];
  function paint() {
    paperEls.forEach((pe, j) => {
      const d = (j - idx + n) % n; // 0 = on top, then the papers under it
      const s = d % stackOf.dx.length;
      pe.style.translate = `${stackOf.dx[s]}px ${stackOf.dy[s]}px`;
      pe.style.rotate = `${stackOf.rot[s]}deg`;
      pe.style.zIndex = String(n - d);
      pe.classList.toggle('is-front', d === 0);
      pe.querySelector('.cab-file-sheet').inert = d !== 0;
      pe.querySelector('.cab-file-sheet').setAttribute('aria-hidden', String(d !== 0));
    });
    tabs.forEach((t, j) => { t.classList.toggle('is-on', j === idx); t.setAttribute('aria-pressed', String(j === idx)); });
    const two = (x) => String(x).padStart(2, '0');
    el.querySelector('.cab-file-pos').textContent = unf ? `${two(idx + 1)} / ${two(n)}` : `${idx + 1} of ${n}`;
    if (unf) el.querySelector('.cab-file-open').textContent = `Open ${papers[idx].name} →`;
  }
  paint();

  // ---- leafing: the top paper follows the pointer, then snaps ----
  const W = () => stack.offsetWidth * K; // the paper's on-screen width
  const OFF = () => W() * 1.15;
  const tilt = (x) => x / 38; // degrees per pixel of travel
  const place = (pe, x, animate) => {
    pe.style.transition = animate ? `transform .3s ${EASE}` : 'none';
    pe.style.transform = x == null ? '' : `translateX(${x / K}px) rotate(${tilt(x)}deg)`;
  };
  async function settle(pe) { await new Promise((r) => setTimeout(r, 310)); pe.style.transition = ''; pe.style.transform = ''; }
  async function next() { // the top paper slides away to the left and tucks under the stack
    if (busy) return;
    busy = true;
    const pe = front();
    place(pe, -OFF(), true);
    await new Promise((r) => setTimeout(r, 300));
    pe.style.transition = 'none';
    idx = (idx + 1) % n;
    paint();
    pe.style.transform = '';
    pe.getBoundingClientRect();
    pe.style.transition = '';
    onFlip?.();
    busy = false;
  }
  async function prev(fromX = -OFF()) { // the previous paper comes back in from the left, on top
    if (busy) return;
    busy = true;
    const j = (idx - 1 + n) % n;
    const pe = paperEls[j];
    pe.style.zIndex = String(n + 1);
    place(pe, fromX, false);
    pe.getBoundingClientRect();
    place(pe, 0, true);
    idx = j;
    await settle(pe);
    paint();
    onFlip?.();
    busy = false;
  }
  // ---- every file (Writing, School, any folder with papers): the same leafing, driven by GSAP (user, 2026-12-03) ----
  // The throw keeps the swipe's speed, the paper that leaves slides back in under the stack instead of jumping there, and a
  // new flip finishes the one in flight at once, so quick flips chain instead of being dropped. School's look is unchanged;
  // only the motion is (user's OK, 2026-12-03). The CSS code above is the fallback (no GSAP, or reduced motion).
  const G = window.gsap && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? window.gsap : null;
  let inFlight = null;
  const finish = () => { if (inFlight) { inFlight.progress(1); inFlight = null; } };
  // seconds to cover `dist` px: from the release speed (px/ms) when there is one, kept between quick and calm
  const dur = (dist, v = 0) => Math.max(0.16, Math.min(0.42, v ? Math.abs(dist) / (Math.abs(v) * 1000) * 2 : 0.34));
  const gPlace = (pe, x) => G.set(pe, { x: x / K, rotation: tilt(x) });
  function gNext(v = 0) {
    finish();
    const pe = front();
    const from = (G.getProperty(pe, 'x') || 0) * K;
    const tl = G.timeline({ onComplete: () => { G.set(pe, { clearProps: 'transform' }); if (inFlight === tl) inFlight = null; } });
    inFlight = tl;
    tl.to(pe, { x: -OFF() / K, rotation: tilt(-OFF()), duration: dur(OFF() + from, v), ease: 'power2.out' })
      // tucked under: it goes to the back of the stack and slides in under the others
      .add(() => { idx = (idx + 1) % n; paint(); onFlip?.(); })
      .to(pe, { x: 0, rotation: 0, duration: 0.42, ease: 'power3.out' });
  }
  function gPrev(fromX = -OFF(), v = 0) {
    finish();
    const j = (idx - 1 + n) % n;
    const pe = paperEls[j];
    idx = j;
    paint(); // on top now, so it comes in over the stack
    onFlip?.();
    const tl = G.timeline({ onComplete: () => { G.set(pe, { clearProps: 'transform' }); if (inFlight === tl) inFlight = null; } });
    inFlight = tl;
    tl.fromTo(pe, { x: fromX / K, rotation: tilt(fromX) }, { x: 0, rotation: 0, duration: dur(fromX, v), ease: 'power3.out' });
  }
  function gSnap(pe, x = 0) { // let go too early: it settles back where it was
    inFlight = G.to(pe, { x: x / K, rotation: tilt(x), duration: 0.38, ease: 'back.out(1.6)', onComplete: () => { if (!x) G.set(pe, { clearProps: 'transform' }); inFlight = null; } });
    return inFlight;
  }
  const flip = (dir) => (G ? (dir > 0 ? gNext() : gPrev()) : dir > 0 ? next() : prev());

  let drag = null;
  stack.addEventListener('pointerdown', (e) => {
    if (busy || e.button > 0 || e.target.closest('button')) return;
    if (G) finish();
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, horiz: null, id: e.pointerId, back: null };
    try { stack.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  });
  stack.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    if (drag.horiz == null && Math.hypot(dx, dy) > 6) drag.horiz = Math.abs(dx) > Math.abs(dy);
    if (!drag.horiz) return;
    drag.dx = dx;
    const put = G ? (pe, x) => (x == null ? G.set(pe, { clearProps: 'transform' }) : gPlace(pe, x)) : (pe, x) => place(pe, x, false);
    if (dx <= 0) {
      if (drag.back) { put(drag.back, null); drag.back.style.zIndex = ''; paint(); drag.back = null; }
      put(front(), dx);
    } else {
      // dragging right pulls the previous paper in from the left, under the finger
      put(front(), null);
      if (!drag.back) { drag.back = paperEls[(idx - 1 + n) % n]; drag.back.style.zIndex = String(n + 1); }
      put(drag.back, -OFF() + dx);
    }
  });
  const endDrag = async (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const { dx, t, back, horiz } = drag;
    drag = null;
    if (!horiz) return;
    const v = dx / Math.max(1, performance.now() - t); // px per ms
    const go = Math.abs(dx) > W() * 0.28 || Math.abs(v) > 0.45;
    if (G) {
      if (dx < 0) { if (go) gNext(v); else gSnap(front()); } else if (back) {
        if (go) gPrev(-OFF() + dx, v); else gSnap(back, -OFF()).eventCallback('onComplete', () => { G.set(back, { clearProps: 'transform' }); back.style.zIndex = ''; paint(); inFlight = null; });
      }
      return;
    }
    if (dx < 0) {
      if (go) next(); else { place(front(), 0, true); settle(front()); }
    } else if (back) {
      if (go) { await prev(-OFF() + dx); } else { place(back, -OFF(), true); await settle(back); back.style.zIndex = ''; paint(); }
    }
  };
  stack.addEventListener('pointerup', endDrag);
  stack.addEventListener('pointercancel', endDrag);

  const pick = (k) => { if (G) finish(); if (busy || k === idx) return; idx = k; paint(); onFlip?.(); };
  tabs.forEach((t) => t.addEventListener('click', () => pick(Number(t.dataset.k))));
  el.querySelectorAll('.cab-file-flag').forEach((t) => t.addEventListener('click', () => pick(Number(t.dataset.k))));
  el.querySelector('.cab-file-prev').addEventListener('click', () => flip(-1));
  el.querySelector('.cab-file-next').addEventListener('click', () => flip(1));
  opens.forEach((b) => b.addEventListener('click', () => { if (G) finish(); if (!busy) onOpen?.(papers[idx], front().getBoundingClientRect()); }));
  el.querySelector('.cab-file-x').addEventListener('click', () => close());
  el.querySelector('.cab-file-back')?.addEventListener('click', () => close());
  el.querySelector('.cab-file-scrim').addEventListener('click', () => close());
  const onKey = (e) => {
    if (closed) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); flip(e.key === 'ArrowRight' ? 1 : -1); }
    else if (e.key === 'Enter' && !e.target.closest?.('button')) { e.preventDefault(); e.stopImmediatePropagation(); (front().querySelector('.cab-file-open') || opens[0]).click(); }
  };
  document.addEventListener('keydown', onKey, true);

  // ---- grow out of the folder, shrink back into it ----
  const fromTransform = () => {
    const r = body.getBoundingClientRect();
    if (!from || !r.width) return 'none';
    return `translate(${(from.left - r.left) / K}px, ${(from.top - r.top) / K}px) scale(${from.width / r.width}, ${from.height / r.height})`;
  };
  body.style.transformOrigin = '0 0';
  // School's file is a full page (light, opaque): it opens out of the folder's box instead of fading a light screen in
  const boxClip = () => (from ? `inset(${from.top}px ${innerWidth - from.right}px ${innerHeight - from.bottom}px ${from.left}px round 8px)` : 'inset(50% 50% 50% 50%)');
  // instant: coming back from a page (rendered.js returnFrom), the file is already open; unfade() brings it in instead
  const anim = instant ? null : unf
    ? el.animate?.([{ clipPath: boxClip() }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 480, easing: EASE })
    : body.animate?.([{ transform: fromTransform(), opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE });
  if (instant) { /* unfade() animates the way in */ }
  else if (unf) body.animate?.([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 120, easing: EASE, fill: 'backwards' });
  else el.querySelector('.cab-file-scrim').animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  anim?.finished.then(() => (front().querySelector('.cab-file-open') || opens[0]).focus({ preventScroll: true })).catch(() => {});

  async function close({ animate = true } = {}) {
    if (closed) return;
    closed = true;
    if (G) finish();
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', fit);
    if (animate && unf && el.animate) {
      await el.animate([{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { clipPath: boxClip() }], { duration: 340, easing: 'cubic-bezier(.4, 0, .8, .4)', fill: 'forwards' }).finished.catch(() => {});
    } else if (animate && body.animate) {
      el.querySelector('.cab-file-scrim').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
      await body.animate([{ transform: 'none', opacity: 1 }, { transform: fromTransform(), opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4, 0, .8, .4)', fill: 'forwards' }).finished.catch(() => {});
    }
    el.remove();
    onClose?.();
  }
  /** Fall away behind a page growing out of the front paper (rendered.js openFromFile). */
  function fade(ms, delay = 0) {
    const pe = front();
    setTimeout(() => { pe.style.visibility = 'hidden'; }, 90 + 80); // the page takes the paper's place as it fades in
    el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.96)' }], { duration: ms, delay, easing: 'ease-in', fill: 'forwards' });
  }
  /** The way back from a page: the file comes up from behind (fade() reversed) while the page shrinks into the front paper,
   *  which stays hidden until the page lands on it. Returns when the file is in place. */
  async function unfade(ms, { paperAt = ms } = {}) {
    const pe = front();
    pe.style.visibility = 'hidden';
    setTimeout(() => { pe.style.visibility = ''; }, paperAt);
    await el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'scale(1)' }], { duration: ms, easing: 'cubic-bezier(.2, .8, .2, 1)' }).finished.catch(() => {});
    (pe.querySelector('.cab-file-open') || opens[0]).focus({ preventScroll: true });
  }
  return { close, flip, fade, unfade, frontRect: () => front().getBoundingClientRect(), get index() { return idx; } };
}
