// The 3D cabinet (plan steps 1.2 + 1.3). Plain CSS 3D: a steel cabinet drawn with ink outlines,
// floating in space; its top drawer pulls out and the vault folders stand inside it.
// Data comes from model.js; the page around it (search, quick note, recent) is drawer.js.
import { esc } from '../ui.js';

// Folder colours per vault theme, from the approved board (steel + illustrated look).
const SKIN = {
  external: { face: '#1b1712', ink: '#ffb238' },
  business: { face: '#dddddb', ink: '#111111' },
  youtube: { face: '#f6c9b8', ink: '#3a1d14' },
  writing: { face: '#d9dcf0', ink: '#1b1b3a' },
  music: { face: '#2a2c2e', ink: '#f0eee8' },
  grades: { face: '#0b2545', ink: '#ffffff' },
  gradebook: { face: '#fbfaf5', ink: '#1d2433' },
};
const skinOf = (f) => SKIN[f.external ? 'external' : f.theme] || SKIN.writing;
const TAB_X = [0.04, 0.36, 0.62, 0.18, 0.5, 0.08, 0.42, 0.66, 0.26];

const SESSION_KEY = 'vaults-cabinet-opened';
const T = { zoomAt: 300, zoom: 1000, drawer: 850, rise: 480, stagger: 55 };

function folderHTML(f, i, n) {
  const s = skinOf(f);
  const kids = f.children.length ? ` · ${f.children.length} inside` : '';
  const ext = f.external ? ' target="_blank" rel="noopener"' : '';
  const label = `Vault ${f.num}, ${f.name}${f.external ? ', opens your Epitaph site' : ''}${f.children.length ? `, with ${f.children.map((c) => c.name).join(', ')} inside` : ''}`;
  return `<a class="cab-folder" href="${esc(f.href)}"${ext} aria-label="${esc(label)}"
      style="--i:${i};--k:${n - 1 - i};--face:${s.face};--fink:${s.ink};--tabx:${TAB_X[i % TAB_X.length]}">
      <span class="cab-tab"><b>${esc(f.name)}</b><span>${esc(f.num)}</span></span>
      <span class="cab-face"><span class="cab-meta">${esc(f.meta)}${esc(kids)}</span></span>
      <span class="cab-edge" aria-hidden="true"></span>
    </a>`;
}

/**
 * Mount the cabinet into `el`. Returns { update(data), destroy() }.
 * opts.onNewVault: called by the "+ New vault" folder. opts.onSettled: called once the opening is done.
 */
export function mountCabinet(el, opts = {}) {
  const first = !sessionStorage.getItem(SESSION_KEY);
  el.innerHTML = `
  <div class="cab-stage${first ? ' is-far is-closed' : ''}" aria-label="Vaults cabinet">
    <div class="cab-sky cab-sky--a" aria-hidden="true"></div>
    <div class="cab-sky cab-sky--b" aria-hidden="true"></div>
    <div class="cab-view">
      <div class="cab-cam">
        <div class="cab-float">
          <div class="cab-body">
            <div class="cab-f cab-front" aria-hidden="true">
              <span class="cab-recess"></span>
              <span class="cab-recess cab-recess--low"></span>
              <span class="cab-plinth"></span>
            </div>
            <div class="cab-f cab-back" aria-hidden="true"></div>
            <div class="cab-f cab-side cab-left" aria-hidden="true"></div>
            <div class="cab-f cab-side cab-right" aria-hidden="true"></div>
            <div class="cab-f cab-top" aria-hidden="true"></div>
            <div class="cab-f cab-lip" aria-hidden="true"></div>
            <div class="cab-lowdrawer" aria-hidden="true">
              <div class="cab-dface"><span class="cab-holder"><span>ARCHIVE</span></span><span class="cab-pull"><i></i><i></i></span></div>
              <div class="cab-dlip cab-dlip--top"></div>
              <div class="cab-dlip cab-dlip--right"></div>
            </div>
            <div class="cab-f cab-bottom" aria-hidden="true"></div>
            <div class="cab-drawer">
              <div class="cab-d cab-d-back" aria-hidden="true"></div>
              <div class="cab-d cab-d-bottom" aria-hidden="true"></div>
              <div class="cab-d cab-d-side cab-d-left" aria-hidden="true"><span class="cab-rail"></span></div>
              <div class="cab-d cab-d-side cab-d-right" aria-hidden="true"><span class="cab-rail"></span></div>
              <nav class="cab-folders" aria-label="Vaults"></nav>
              <div class="cab-dlip cab-dlip--top" aria-hidden="true"></div>
              <div class="cab-dlip cab-dlip--right" aria-hidden="true"></div>
              <div class="cab-d cab-d-front cab-dface" aria-hidden="true">
                <span class="cab-holder"><span>VAULTS</span></span><span class="cab-pull"><i></i><i></i></span>
              </div>
            </div>
          </div>
          <div class="cab-glow" aria-hidden="true"></div>
        </div>
      </div>
    </div>
    <div class="cab-loupe" aria-hidden="true">
      <span class="cab-loupe-handle"></span>
      <span class="cab-loupe-glass"><span class="cab-loupe-text"><b></b><span></span></span></span>
    </div>
    <button class="cab-skip" type="button">Skip</button>
  </div>`;

  const stage = el.querySelector('.cab-stage');
  const list = el.querySelector('.cab-folders');
  const timers = [];
  let settled = !first;

  // Sizes in px from the space we have, so the box stays a box on any screen.
  function size() {
    const w = stage.clientWidth || 600;
    const cw = Math.round(Math.max(200, Math.min(w * (w < 560 ? 0.56 : 0.5), 400)));
    const v = {
      // Proportions from the user's reference photos: a deep steel filing cabinet, 2 drawers tall.
      cw, cd: cw * 1.2, m: cw * 0.055, dh: cw * 0.5, dd: cw * 1.1, g: cw * 0.035, p: cw * 0.065,
    };
    // The drawer sits low enough that folder tabs stay below the cabinet's top panel
    // (Chrome mis-sorts them behind it at steep phone angles otherwise).
    const tab = Math.min(30, Math.max(24, cw * 0.068));
    v.dt = v.dh * 0.08 + tab + 8;
    v.ch = v.dt + v.dh * 2 + v.g * 1.8 + v.p;
    v.dw = cw - 2 * v.m;
    v.pull = v.dd * 0.8;
    Object.entries(v).forEach(([k, val]) => stage.style.setProperty(`--${k}`, `${val.toFixed(1)}px`));
  }
  const ro = new ResizeObserver(size);
  ro.observe(stage);
  size();

  function settle(instant) {
    if (settled && !instant) return;
    settled = true;
    timers.forEach(clearTimeout);
    if (instant) stage.classList.add('no-anim');
    stage.classList.remove('is-far', 'is-closed');
    stage.classList.add('is-settled');
    sessionStorage.setItem(SESSION_KEY, '1');
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('no-anim')));
    opts.onSettled?.();
    setTimeout(showLoupe, instant ? 50 : 200);
  }

  const skip = () => { if (!settled) settle(true); };
  stage.addEventListener('pointerdown', skip);
  const onKey = (e) => { if (!settled && e.key !== 'Tab') skip(); };
  document.addEventListener('keydown', onKey);

  if (first) {
    timers.push(setTimeout(() => stage.classList.remove('is-far'), T.zoomAt));
    timers.push(setTimeout(() => stage.classList.remove('is-closed'), T.zoomAt + T.zoom));
    timers.push(setTimeout(() => settle(false), T.zoomAt + T.zoom + T.rise + 9 * T.stagger + 500));
  } else {
    stage.classList.add('is-settled');
    queueMicrotask(() => opts.onSettled?.());
    setTimeout(() => showLoupe(), 120);
  }

  // ---- 2.1 the loupe: rests on a folder tab and glides to the one you point at, magnifying it ----
  const loupe = el.querySelector('.cab-loupe');
  const lText = loupe.querySelector('.cab-loupe-text');
  let target = null;
  let pos = null;
  let raf = 0;
  let still = 0;
  function aimAt(folder) {
    if (!folder || target === folder) return;
    target = folder;
    const st = folder.style;
    lText.querySelector('b').textContent = folder.querySelector('.cab-tab b')?.textContent || '';
    loupe.style.setProperty('--len', Math.max(4, lText.querySelector('b').textContent.length));
    lText.querySelector('span').textContent = folder.querySelector('.cab-tab > span')?.textContent || '';
    loupe.style.setProperty('--lface', st.getPropertyValue('--face') || '#1b2030');
    loupe.style.setProperty('--link', st.getPropertyValue('--fink') || '#e9edf2');
    still = 0;
    if (!raf) raf = requestAnimationFrame(follow);
  }
  // Follow the tab every frame while it moves (it lifts on hover), easing toward it.
  function follow() {
    raf = 0;
    if (!target || !target.isConnected) return;
    const s0 = stage.getBoundingClientRect();
    const r = target.querySelector('.cab-tab').getBoundingClientRect();
    const goal = { x: r.left + r.width / 2 - s0.left, y: r.top + r.height / 2 - s0.top };
    if (!pos || reduce) pos = { ...goal };
    else { pos.x += (goal.x - pos.x) * 0.2; pos.y += (goal.y - pos.y) * 0.2; }
    loupe.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px)`;
    const d = Math.abs(goal.x - pos.x) + Math.abs(goal.y - pos.y);
    still = d < 0.3 ? still + 1 : 0;
    if (still < 30) raf = requestAnimationFrame(follow);
  }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pick = (e) => { const f = e.target.closest?.('.cab-folder'); if (f && settled) aimAt(f); };
  list.addEventListener('pointerover', pick);
  list.addEventListener('focusin', pick);
  const restOnFront = () => {
    const all = list.querySelectorAll('.cab-folder:not(.cab-folder--new)');
    if (all.length) { target = null; aimAt(all[all.length - 1]); }
  };
  const onResize = () => { if (target) { pos = null; still = 0; if (!raf) raf = requestAnimationFrame(follow); } };
  window.addEventListener('resize', onResize);
  const showLoupe = () => { stage.classList.add('has-loupe'); restOnFront(); };

  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="newvault"]')) { e.preventDefault(); opts.onNewVault?.(); }
  });

  return {
    update({ folders }) {
      const n = folders.length + 1;
      list.innerHTML = folders.map((f, i) => folderHTML(f, i, n)).join('') + `
        <button class="cab-folder cab-folder--new" type="button" data-act="newvault" style="--i:${n - 1};--k:0;--tabx:0.04">
          <span class="cab-tab"><b>+ New vault</b></span>
          <span class="cab-face"></span>
        </button>`;
      // Space folders evenly through the front of the drawer, back to front.
      stage.style.setProperty('--n', n);
      if (stage.classList.contains('has-loupe')) restOnFront();
    },
    destroy() {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
    },
  };
}
