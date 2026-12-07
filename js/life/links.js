// Life's sections and its fixed header links (board LF2): the same links on every Life page, the one you are in lit.
// ▣ marks a section behind the private code. Each section's pages become the tabs under the header.
import { PAGES } from './pages.js';

export const SECTIONS = [
  { id: 'today', name: 'TODAY', pages: ['000', '990', '900'] },
  { id: 'food', name: 'FOOD', lock: true, pages: ['101', '102', '103', '104'] },
  { id: 'workout', name: 'WORKOUT', lock: true, pages: ['201', '202', '203', '204'] },
  { id: 'money', name: 'MONEY', lock: true, pages: ['301', '302', '303', '304', '305', '306'] },
  { id: 'skills', name: 'SKILLS', pages: ['401', '402', '403', '404', '405', '406', '407'] },
];

/** The section a page belongs to (index into SECTIONS); a page in none counts as Today. */
export const sectionOf = (pg) => Math.max(0, SECTIONS.findIndex((s) => s.pages.includes(pg)));

/** A page's short name for its tab: the part of its title before the first " · ". */
export const tabName = (pg) => String(PAGES[pg]?.title || pg).split(' · ')[0];

/** The header links. here = a section id, 'stats' or 'log'. */
export function lifeLinks(here) {
  const a = (href, label, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${label}</a>`;
  return '<a class="dash" href="#/">◂ SKY</a>'
    + SECTIONS.map((s) => a(`#/life/${s.pages[0]}`, `${s.name}${s.lock ? ' ▣' : ''}`, s.id === here)).join('')
    + a('#/life/stats', 'SKILLS + STATS', here === 'stats') + a('#/life/log', 'THE LOG', here === 'log');
}
