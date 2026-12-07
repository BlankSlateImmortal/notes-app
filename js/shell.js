// The one look (plan S12, board UI1): every screen has a header card in its star's colour. Flat colour, halftone, five slit
// lines, the star glyph, corner brackets, a blinking REC line and a title with a colour fringe; back + switch sit in it, on the
// right. Each star also gets its Japanese name as a vertical label on the right edge. School is exempt (its pages are unchanged);
// the private space already has its own card (board V1); the sky is the map, so it has none.
import { esc } from './ui.js';
import { trailHtml } from './trail.js';
import { starOfVault } from './stars/model.js';

/** Per star: card colour, ink on the card, the vertical label, and the text colour on black where the card colour is too dark. */
export const LOOK = {
  youtube: { c: '#e3102b', i: '#ffffff', jp: '動画' },
  writing: { c: '#2437ff', i: '#ffffff', jp: '執筆', text: '#6f7dff' },
  music: { c: '#18c8ff', i: '#050505', jp: '音楽' },
  business: { c: '#ffbe0b', i: '#050505', jp: '事業' },
  hobbies: { c: '#b46cff', i: '#050505', jp: '趣味' },
  life: { c: '#f2f2f2', i: '#050505', jp: '生活' },
  system: { c: '#5ab4ff', i: '#050505', jp: '日課' },
};
export const lookOf = (id) => LOOK[id] || LOOK.system;

export const GLYPH = '<svg class="ui-tc-gl" viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"/></svg>';

/** The card. `actions` is ready HTML (buttons or links), shown on the right. */
export function cardHtml({ star = 'system', title, meta, actions = '', tag = 'header', cls = '' }) {
  const L = lookOf(star);
  return `<${tag} class="ui-tc${cls ? ` ${cls}` : ''}" style="--c:${L.c};--i:${L.i}" data-star="${esc(star)}"><div class="ui-tc-ht"></div><div class="ui-tc-sl"></div><div class="ui-tc-vg"></div>${GLYPH}`
    + '<i class="ui-br a"></i><i class="ui-br b"></i><i class="ui-br c"></i><i class="ui-br d"></i>'
    + `<h1 class="ui-tc-t">${esc(String(title || '').toUpperCase())}</h1><span class="ui-tc-m"><b aria-hidden="true">●</b> REC · ${esc(String(meta || '').toUpperCase())}</span>`
    + `<div class="ui-tc-act">${actions}</div><div class="ui-tc-bar t"></div><div class="ui-tc-bar bt"></div></${tag}>`;
}

/** The vertical Japanese label for a star, fixed to the right edge. */
export const jpHtml = (star) => { const L = lookOf(star); return `<div class="ui-jp" aria-hidden="true" style="color:${L.text || L.c}">${L.jp}</div>`; };

/** Which screens get the shell card from here (rooms and Life). Star pages draw theirs in js/stars/page.js. */
const ROOM_THEMES = new Set(['writing', 'watch', 'youtube', 'business', 'music', 'life']);

/** What one room's card says: its star, title, the REC line and the way back. */
export function roomHeader(theme, ctx = {}) {
  if (!ROOM_THEMES.has(theme)) return null;
  if (theme === 'life') return { star: 'life', title: 'Life', meta: `Life // ${ctx.page ? `page ${ctx.page}` : 'the core'}`, back: { href: '#/', label: '◂ SKY' } };
  const v = ctx.vault;
  if (!v) return null;
  const star = starOfVault(v);
  if (star === 'school') return null;
  const starName = { youtube: 'YouTube', writing: 'Writing', music: 'Music', business: 'Business', hobbies: 'Hobbies' }[star] || star;
  if (v.id === 'youtube' && ctx.noteId) { // board Y4: the room is the posted videos; the desk and one video's editor go back to it
    return { star, title: ctx.noteId === 'desk' ? 'The desk' : v.name, meta: `${starName} // ${ctx.noteId === 'desk' ? 'in production' : 'one video'}`, back: { href: '#/v/youtube', label: '◂ ROOM' } };
  }
  return { star, title: v.name, meta: `${starName} // the room${ctx.noteId ? ' · open item' : ''}`, back: { href: `#/s/${encodeURIComponent(star)}`, label: '◂ STAR' } };
}

/** Put the card (and the vertical label) above #app for this route, or take it away. */
export function setShell(theme, ctx) {
  const h = roomHeader(theme, ctx);
  let el = document.getElementById('ui-shell');
  document.querySelectorAll('.ui-jp.is-shell').forEach((x) => x.remove());
  if (!h) { el?.remove(); document.body.classList.remove('has-shell'); return null; }
  if (!el) { el = document.createElement('div'); el.id = 'ui-shell'; document.getElementById('app').before(el); }
  const room = ['writing', 'music', 'youtube'].includes(h.star) && theme !== 'life' && !ctx?.noteId;
  el.innerHTML = cardHtml({ star: h.star, title: h.title, meta: h.meta, actions: room ? trailHtml(h.star, 'room') : `<a class="ui-btn dash" href="${esc(h.back.href)}">${esc(h.back.label)}</a>` });
  const jp = document.createElement('div');
  jp.innerHTML = jpHtml(h.star); jp.firstChild.classList.add('is-shell');
  document.body.appendChild(jp.firstChild);
  document.body.classList.add('has-shell');
  return h;
}

/** A room that wants its own card (title, REC line, actions) replaces the default one. */
export function setCard(opts) {
  const el = document.getElementById('ui-shell');
  if (el) el.innerHTML = cardHtml(opts);
}
