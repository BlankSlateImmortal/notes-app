// The Writing desk's frame (mockup W1), shared by Writing, its canvases, and the TV shows / Movies watch lists: a pixel menu bar
// across the top and an icon shelf down the left. Menus are <details> dropdowns; each item is a button with data-act, handled by
// the room that drew it (the click bubbles to the room's own listener).
import { esc } from '../ui.js';

const ICONS = {
  writing: '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="1" width="10" height="14" fill="#f4f5fa" stroke="#111"/><rect x="5" y="4" width="6" height="1" fill="#111"/><rect x="5" y="7" width="6" height="1" fill="#111"/><rect x="5" y="10" width="4" height="1" fill="#111"/></svg>',
  tv: '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="1" y="3" width="14" height="10" fill="#f4f5fa" stroke="#111"/><rect x="3" y="5" width="10" height="6" fill="#3d4270"/><rect x="5" y="14" width="6" height="1" fill="#111"/><rect x="6" y="1" width="1" height="2" fill="#111"/><rect x="9" y="1" width="1" height="2" fill="#111"/></svg>',
  movies: '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="1" y="5" width="14" height="10" fill="#f4f5fa" stroke="#111"/><path d="M1 2h14v3H1z" fill="#111"/><rect x="3" y="2" width="2" height="3" fill="#f4f5fa"/><rect x="7" y="2" width="2" height="3" fill="#f4f5fa"/><rect x="11" y="2" width="2" height="3" fill="#f4f5fa"/></svg>',
  canvas: '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="1" y="1" width="14" height="14" fill="#e8eaf2" stroke="#111"/><rect x="3" y="3" width="4" height="3" fill="#f4f5fa" stroke="#111"/><rect x="9" y="9" width="4" height="3" fill="#f4f5fa" stroke="#111"/><rect x="7" y="5" width="2" height="1" fill="#111"/><rect x="8" y="6" width="1" height="3" fill="#111"/></svg>',
};

export const FOLDER_ICON = (fill) => `<svg viewBox="0 0 20 16" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 3h7l2 2h9v10H1z" fill="${fill}" stroke="#111"/></svg>`;

const clock = () => {
  const d = new Date();
  return `${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * @param vault the room's vault
 * @param menus [[label, [[act, text], ...]], ...]
 * @param shelfOn which shelf icon is lit ('writing' | 'tv' | 'movies' | 'canvas' | null)
 */
export function chrome(vault, menus, shelfOn) {
  const menu = menus.map(([label, items]) => `<details class="wo-menu"><summary>${esc(label)}</summary><div class="wo-drop" role="menu">${items
    .map(([act, text]) => (act === '-' ? '<hr>' : `<button type="button" role="menuitem" data-act="${act}">${esc(text)}</button>`)).join('')}</div></details>`).join('');
  const shelf = [['writing', 'WRITING', '#/v/writing'], ['tv', 'TV SHOWS', '#/v/tv'], ['movies', 'MOVIES', '#/v/movies'], ['canvas', 'CANVAS', null]]
    .map(([id, label, href]) => (href
      ? `<a class="wo-ico${shelfOn === id ? ' is-on' : ''}" href="${href}"${shelfOn === id ? ' aria-current="page"' : ''}>${ICONS[id]}<span>${label}</span></a>`
      : `<button type="button" class="wo-ico${shelfOn === id ? ' is-on' : ''}" data-act="newcanvas">${ICONS[id]}<span>${label}<br>+ NEW</span></button>`)).join('');
  return `
    <header class="wo-bar">
      <a href="#/" class="wo-back">&lt; ORBITS</a>
      <nav class="wo-menus" aria-label="Menus">${menu}</nav>
      <span class="wo-r">
        <span class="offline-pill wo-pill">OFFLINE · SAVING ON DEVICE</span>
        <b class="wo-tag">VAULT_${esc(vault.num)} / ${esc(vault.name.toUpperCase())}</b>
        <span class="wo-clock" aria-hidden="true">${clock()}</span>
      </span>
    </header>
    <nav class="wo-shelf" aria-label="Writing shelf">${shelf}</nav>`;
}

/** Close any open menu when a click lands outside it or on one of its items; tick the clock. Returns a cleanup. */
export function wireChrome(root) {
  const onClick = (e) => {
    root.querySelectorAll('.wo-menu[open]').forEach((d) => { if (!d.contains(e.target) || e.target.closest('.wo-drop button')) d.open = false; });
  };
  const onKey = (e) => { if (e.key === 'Escape') root.querySelectorAll('.wo-menu[open]').forEach((d) => { d.open = false; d.querySelector('summary').focus(); }); };
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey);
  const t = setInterval(() => { const c = root.querySelector('.wo-clock'); if (c) c.textContent = clock(); }, 30000);
  return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('keydown', onKey); clearInterval(t); };
}
