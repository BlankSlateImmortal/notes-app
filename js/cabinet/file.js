// The open file: a folder that holds other vaults (School → Gradebook, Writing → Music, TV shows, Movies) opens flat in front
// of you, and you leaf through its papers like a real file. The front paper follows your finger (or mouse) sideways and snaps:
// drag left and it goes to the back of the stack, drag right and the previous paper comes back in from the left. The rows on
// the index card jump straight to a paper; only the "Open …" button opens one, so flipping can never open a page by accident.
// ←/→ flip, Enter opens, Escape closes. The file grows out of `from` (the pulled folder's on-screen box) and shrinks back into it.
import { esc } from '../ui.js';

const SHEET = { w: 560, h: 350 }; // a snippet's own size (element pixels), scaled to fit the screen
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/**
 * opts: { folder, papers, index, from: DOMRect-like, snippetHTML, onOpen(paper, rect), onClose(), onFlip() }
 * Returns { close(), flip(dir), get index }.
 */
export function openFileView({ folder, papers, index = 0, from, snippetHTML, onOpen, onClose, onFlip }) {
  const n = papers.length;
  let idx = index;
  let busy = false;
  let closed = false;
  const el = document.createElement('div');
  el.className = 'cab-file';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `${folder.name} file, ${n} papers`);
  const TAPE = ['#c9c9e8', '#2b2b33', '#e6b8a2', '#e9d27a', '#a8c8b0'];
  el.innerHTML = `
    <div class="cab-file-scrim"></div>
    <button class="cab-file-x" type="button" aria-label="Close the file"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <div class="cab-file-body">
      <div class="cab-file-head"><span class="cab-file-num">${esc(folder.num || '')}</span><b>${esc(folder.name)}</b></div>
      <div class="cab-file-cover">
        <div class="cab-file-index">
          <div class="cab-file-index-top"><b>INDEX</b><span>FILE NO. ${esc(folder.num || '')}</span></div>
          <div class="cab-file-tabs" role="tablist" aria-label="Papers in this file">${papers.map((p, j) => `<button class="cab-file-tab" type="button" role="tab" data-k="${j}" data-num="${esc(p.num || '')}">${esc(p.name)}</button>`).join('')}</div>
          <div class="cab-file-index-foot"><span>PAPERS</span><span>${n}</span></div>
        </div>
        <div class="cab-file-big" aria-hidden="true"></div>
        <div class="cab-file-stamp" aria-hidden="true"><span>VAULTS</span><b>FILED</b><span>${esc(folder.name)}</span></div>
      </div>
      <div class="cab-file-desk">
        <div class="cab-file-stack">${papers.map((p, j) => `<div class="cab-file-paper" data-k="${j}" style="--tape:${TAPE[j % TAPE.length]};--flag:${j}"><span class="cab-file-flag" aria-hidden="true">${esc(p.name)}</span><div class="cab-file-sheet"><span class="cab-snip">${snippetHTML(p)}</span></div><i class="cab-file-tape" aria-hidden="true"></i><svg class="cab-file-clip" viewBox="0 0 26 70" aria-hidden="true"><path d="M7 20V52a6 6 0 0 0 12 0V12a9 9 0 0 0-18 0v44a12 12 0 0 0 24 0V22"/></svg></div>`).join('')}</div>
        <div class="cab-file-foot">
          <p class="cab-file-hint"></p>
          <button class="cab-file-open" type="button"></button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);
  const body = el.querySelector('.cab-file-body');
  const stack = el.querySelector('.cab-file-stack');
  const paperEls = [...el.querySelectorAll('.cab-file-paper')];
  const tabs = [...el.querySelectorAll('.cab-file-tab')];
  const openBtn = el.querySelector('.cab-file-open');

  // Fit the sheet to the screen: as wide as it can be, up to 640 px, leaving room for the head, tabs and button.
  let W = 0;
  const desk = el.querySelector('.cab-file-desk');
  function fit() {
    const narrow = innerWidth < 760;
    const maxW = Math.min((narrow ? innerWidth - 84 : desk.clientWidth - 70), 640); // 70: the side flags and the papers under it
    const maxH = innerHeight - (narrow ? 330 : 230);
    const k = Math.max(0.3, Math.min(maxW / SHEET.w, maxH / SHEET.h));
    W = SHEET.w * k;
    stack.style.setProperty('--k', k);
    stack.style.width = `${W}px`;
    stack.style.height = `${SHEET.h * k}px`;
  }
  fit();
  addEventListener('resize', fit);

  const front = () => paperEls[idx];
  function paint() {
    paperEls.forEach((pe, j) => {
      const d = (j - idx + n) % n; // 0 = on top, then the papers under it
      pe.style.setProperty('--d', d);
      pe.style.zIndex = String(n - d);
      pe.classList.toggle('is-front', d === 0);
      pe.setAttribute('aria-hidden', String(d !== 0));
    });
    tabs.forEach((t, j) => { t.classList.toggle('is-on', j === idx); t.setAttribute('aria-selected', String(j === idx)); });
    openBtn.textContent = `Open ${papers[idx].name} →`;
    el.querySelector('.cab-file-big').textContent = papers[idx].num || '';
    el.querySelector('.cab-file-hint').textContent = `${String(idx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')} · swipe the paper sideways to leaf through`;
  }
  paint();

  // ---- leafing: the top paper follows the pointer, then snaps ----
  const OFF = () => W * 1.15;
  const tilt = (x) => x / 38; // degrees per pixel of travel
  const place = (pe, x, animate) => {
    pe.style.transition = animate ? `transform .3s ${EASE}` : 'none';
    pe.style.transform = x == null ? '' : `translateX(${x}px) rotate(${tilt(x)}deg)`;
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
  const flip = (dir) => (dir > 0 ? next() : prev());

  let drag = null;
  stack.addEventListener('pointerdown', (e) => {
    if (busy || e.button > 0) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, horiz: null, id: e.pointerId, back: null };
    try { stack.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  });
  stack.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    if (drag.horiz == null && Math.hypot(dx, dy) > 6) drag.horiz = Math.abs(dx) > Math.abs(dy);
    if (!drag.horiz) return;
    drag.dx = dx;
    if (dx <= 0) {
      if (drag.back) { place(drag.back, null, false); drag.back.style.zIndex = ''; paint(); drag.back = null; }
      place(front(), dx, false);
    } else {
      // dragging right pulls the previous paper in from the left, under the finger
      place(front(), null, false);
      if (!drag.back) { drag.back = paperEls[(idx - 1 + n) % n]; drag.back.style.zIndex = String(n + 1); }
      place(drag.back, -OFF() + dx, false);
    }
  });
  const endDrag = async (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const { dx, t, back, horiz } = drag;
    drag = null;
    if (!horiz) return;
    const v = dx / Math.max(1, performance.now() - t); // px per ms
    const go = Math.abs(dx) > W * 0.28 || Math.abs(v) > 0.45;
    if (dx < 0) {
      if (go) next(); else { place(front(), 0, true); settle(front()); }
    } else if (back) {
      if (go) { await prev(-OFF() + dx); } else { place(back, -OFF(), true); await settle(back); back.style.zIndex = ''; paint(); }
    }
  };
  stack.addEventListener('pointerup', endDrag);
  stack.addEventListener('pointercancel', endDrag);

  tabs.forEach((t) => t.addEventListener('click', () => { if (busy) return; const k = Number(t.dataset.k); if (k !== idx) { idx = k; paint(); onFlip?.(); } }));
  openBtn.addEventListener('click', () => { if (!busy) onOpen?.(papers[idx], front().getBoundingClientRect()); });
  el.querySelector('.cab-file-x').addEventListener('click', () => close());
  el.querySelector('.cab-file-scrim').addEventListener('click', () => close());
  const onKey = (e) => {
    if (closed) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); flip(e.key === 'ArrowRight' ? 1 : -1); }
    else if (e.key === 'Enter' && !e.target.closest?.('.cab-file-tab, .cab-file-x')) { e.preventDefault(); e.stopImmediatePropagation(); openBtn.click(); }
  };
  document.addEventListener('keydown', onKey, true);

  // ---- grow out of the folder, shrink back into it ----
  const fromTransform = () => {
    const r = body.getBoundingClientRect();
    if (!from || !r.width) return 'none';
    return `translate(${from.left - r.left}px, ${from.top - r.top}px) scale(${from.width / r.width}, ${from.height / r.height})`;
  };
  body.style.transformOrigin = '0 0';
  const anim = body.animate?.([{ transform: fromTransform(), opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE });
  el.querySelector('.cab-file-scrim').animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  anim?.finished.then(() => openBtn.focus({ preventScroll: true })).catch(() => {});

  async function close({ animate = true } = {}) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', fit);
    if (animate && body.animate) {
      el.querySelector('.cab-file-scrim').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
      await body.animate([{ transform: 'none', opacity: 1 }, { transform: fromTransform(), opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4, 0, .8, .4)', fill: 'forwards' }).finished.catch(() => {});
    }
    el.remove();
    onClose?.();
  }
  return { close, flip, get index() { return idx; } };
}
