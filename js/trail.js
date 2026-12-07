// One set of header links per star, the same on every page of that star: STAR · CABINET · ITEM · ROOM (Music adds SOUND BANK).
// The page you are on is lit (aria-current). The cabinet and the item you opened last are remembered, so the way back to them
// never disappears when you go to another page.
import { esc } from './ui.js';
import { itemPage } from './stars/model.js';

const KEY = 'nav:trail';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const short = (s, n = 18) => { const t = String(s || 'Untitled').toUpperCase(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Remember the cabinet ({id, name}, or null for the YouTube ideas tray) and/or the item ({id, name}) last opened in a star. */
export function remember(star, { cab, item } = {}) {
  const all = read(); const s = all[star] || {};
  if (cab !== undefined) s.cab = cab; if (item !== undefined) s.item = item;
  all[star] = s; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: links fall back */ }
}
/** Forget an item that was deleted. */
export function forget(star, id) { const all = read(); if (all[star]?.item?.id === id) { delete all[star].item; localStorage.setItem(KEY, JSON.stringify(all)); } }

const ITEM = { youtube: 'VIDEO', writing: 'PROJECT', music: 'SONG' };
const ROOM = { youtube: 'ROOM', writing: 'ROOM', music: 'LIBRARY' };
const cabHref = (star, cab) => (cab ? `#/v/${star}/cabinet/${encodeURIComponent(cab.id)}` : star === 'youtube' ? '#/v/youtube/tray' : `#/s/${star}`);

/**
 * The links. `here` is 'cabinet' | 'item' | 'room' | 'sounds'. `fallback` gives a cabinet or item to link to when none was opened yet
 * (e.g. the room's next video). `extra` is page-only buttons, put after the links.
 */
export function trailHtml(star, here, { fallback = {}, extra = '' } = {}) {
  const m = read()[star] || {};
  const cab = m.cab !== undefined ? m.cab : fallback.cab;
  const item = m.item || fallback.item;
  const cur = (k) => (k === here ? ' aria-current="page"' : '');
  const cabLabel = cab ? `CABINET · ${short(cab.name, 16)}` : star === 'youtube' && m.cab === null ? 'IDEAS TRAY' : 'CABINET';
  const links = [
    `<a class="dash" href="#/s/${star}">◂ STAR</a>`,
    cab || m.cab === null ? `<a href="${cabHref(star, cab)}"${cur('cabinet')}>${esc(cabLabel)}</a>` : `<a href="#/s/${star}" title="Pick a cabinet on the star"${cur('cabinet')}>CABINET</a>`,
    item ? `<a href="${itemPage(star, item.id)}"${cur('item')}>${esc(`${ITEM[star]} · ${short(item.name)}`)}</a>` : `<span class="ui-btn off" title="Open a ${ITEM[star].toLowerCase()} and it stays here">${ITEM[star]} · NONE YET</span>`,
    `<a href="#/v/${star}"${cur('room')}>${ROOM[star]}</a>`,
  ];
  if (star === 'music') links.push(`<a href="#/v/music/sounds"${cur('sounds')}>SOUND BANK</a>`);
  return links.join('') + extra;
}
