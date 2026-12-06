// The cargo box (plan S11, 11.1-11.2; board Y6 A): filing an idea into a cabinet, or moving it to another star, plays a short flight:
// the ship flies a curved route with its beam, a box swings behind it on a tether, and a line lands: FILED · HORROR SHORTS.
// The data has already moved before this starts; it is only the picture. Tap or any key skips it; reduced motion is a 150 ms fade.
const ROUTE = 'M70 330 C230 90 560 90 830 230';
const SHIP = '<svg viewBox="0 0 60 40" aria-hidden="true"><path d="M0 0 L60 20 L0 40 L12 20 Z"/></svg>';
const STAR = '<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"/></svg>';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let playing = null;
/** Play it. { title: the idea, line: 'FILED · HORROR SHORTS', color: the star's colour }. Resolves when it is gone. */
export function cargo({ title = 'Idea', line = 'FILED', color = '#e3102b' } = {}) {
  if (playing) playing();
  return new Promise((resolve) => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const el = document.createElement('div');
    el.className = `cargo${reduced ? ' is-reduced' : ''}`;
    el.setAttribute('role', 'status');
    el.style.setProperty('--c', color);
    el.innerHTML = reduced ? `<div class="cg-line">${esc(line)}</div>`
      : `<div class="cg-stage"><svg class="cg-route" viewBox="0 0 900 420" aria-hidden="true"><path d="${ROUTE}"/></svg>
        <i class="cg-star a">${STAR}</i><i class="cg-star b">${STAR}</i>
        <div class="cg-card">${esc(String(title).toUpperCase().slice(0, 40))}</div>
        <div class="cg-box"><span>IDEA</span></div><div class="cg-ship">${SHIP}</div></div>
        <div class="cg-line">${esc(line)}</div><span class="cg-skip">TAP TO SKIP</span>`;
    document.body.appendChild(el);
    // fit the 900 x 420 stage to small screens
    const fit = () => { const st = el.querySelector('.cg-stage'); if (st) st.style.transform = `translate(-50%, -50%) scale(${Math.min(1, (innerWidth - 24) / 900)})`; };
    fit();
    let done = false;
    const end = () => {
      if (done) return; done = true; playing = null;
      document.removeEventListener('keydown', end, true);
      el.classList.add('is-out');
      setTimeout(() => { el.remove(); resolve(); }, 220);
    };
    playing = end;
    el.addEventListener('click', end);
    document.addEventListener('keydown', end, true);
    setTimeout(end, reduced ? 900 : 2600);
  });
}

const STAR_COLOR = { youtube: '#e3102b', writing: '#6f7dff', music: '#18c8ff', business: '#ffbe0b', hobbies: '#18c8ff' };
const VAULT_NAME = { youtube: 'YouTube', writing: 'Writing', music: 'Music', business: 'Business', tv: 'TV shows', movies: 'Movies' };
/** 11.1: an item moved to another star's vault (the move is already saved). */
export const moved = (title, toVault) => cargo({ title: title || 'Untitled', line: `MOVED · TO ${String(VAULT_NAME[toVault] || toVault).toUpperCase()}`, color: STAR_COLOR[toVault] || '#f2f2f2' });
/** 11.2: an idea filed from the Unfiled tray into a cabinet (already saved). */
export const filed = (title, cabName, starId) => cargo({ title: title || 'Untitled', line: `FILED · ${String(cabName).toUpperCase()}`, color: STAR_COLOR[starId] || '#f2f2f2' });
