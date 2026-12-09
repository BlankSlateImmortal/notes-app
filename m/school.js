// School on the phone (user, 2026-12-07): the same lock as the laptop (the Lies code, js/cabinet/lies.js), then all six School
// papers: myWings, Canvas, Grades, Schedule, Degree Evaluation and Edit. The pages themselves are the laptop's own views, unchanged (the
// School rule: nothing inside School changes); the phone only answers their addresses (#/v/<vault>[/<page>]) and gives them a
// doorway. Tap any screen's title band 5 times for the code; leaving School for a phone tab locks it again.
import { getVault } from '../js/store.js';
import * as lies from '../js/cabinet/lies.js';
import { titleCard, esc } from './app.js';

export const PAPERS = [
  ['mywings', 'MYWINGS', 'THE MYWINGS HOME PAGE'],
  ['school', 'CANVAS', 'GRADES DASHBOARD'],
  ['unf-grades', 'GRADES', 'VIEW GRADES'],
  ['unf-schedule', 'SCHEDULE', 'THE WEEK + TERMS'],
  ['unf', 'DEGREE EVALUATION', 'DEGREE WORKS'],
  ['unf-edit', 'EDIT', 'TERMS · COURSES · SCHEDULE · SYNC'],
];

/** Is this hash one of School's addresses? #/v/<vault>… for a School vault, the doorway (#school), or #/ (the pages' own "back"). */
export const isSchoolHash = (h) => h === '#school' || h === '#/' || h === '#' || /^#\/v\/[^/]+/.test(h);

async function inSchool(id) {
  let v = await getVault(id);
  for (let i = 0; v && v.id !== 'school' && v.parent && i < 5; i++) v = await getVault(v.parent);
  return v?.id === 'school';
}

/** 5 quick taps on a title band (.ptc) open the code prompt; the right code goes to the School doorway. */
export function watchTaps(screen) {
  let count = 0, last = 0;
  screen.addEventListener('click', async (e) => {
    if (!e.target.closest('.ptc')) return;
    const t = performance.now();
    count = t - last < 600 ? count + 1 : 1;
    last = t;
    if (count < 5) return;
    count = 0;
    if (await lies.prompt()) location.hash = '#school';
  });
}

/**
 * Shows the School address in `root`. Returns { cleanup } when it drew something, or null when the lock is shut (or the address
 * is not School's): the caller then shows Today.
 */
export async function show(root, hash) {
  if (!lies.isOpen()) return null;
  inside = true;
  const m = hash.match(/^#\/v\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?/);
  if (!m) { leaveLook(); return { cleanup: doorway(root) }; }
  const id = decodeURIComponent(m[1]);
  if (!(await inSchool(id))) return null;
  const vault = await getVault(id);
  document.body.dataset.theme = vault.theme; // the pages' looks hang off body[data-theme] ('grades' | 'unf'), as on the laptop
  document.documentElement.dataset.theme = vault.theme;
  window.scrollTo(0, 0);
  const view = vault.theme === 'grades' ? await import('../js/views/grades.js') : vault.theme === 'mywings' ? await import('../js/views/mywings.js') : await import('../js/views/unf.js');
  const ctx = { vault, noteId: m[2] ? decodeURIComponent(m[2]) : null, part: m[3] ? decodeURIComponent(m[3]) : null };
  return { cleanup: (await view.render(root, ctx)) || null };
}

function doorway(root) {
  root.innerHTML = `${titleCard('school', 'SCHOOL', 'LOCKED · CLOSES WHEN YOU LEAVE')}
    <ul class="psc-list">${PAPERS.map(([id, name, sub], i) => `<li><a class="psc-row" href="#/v/${id}"><i>0${i + 1}</i><b>${esc(name)}</b><span>${esc(sub)}</span></a></li>`).join('')}</ul>
    <a class="p-btn psc-leave" href="#today">LEAVE QUIETLY ▸</a>`;
  return null;
}

/** Called on every route that is not School's: coming out of School shuts the lock; the School look comes off. */
let inside = false; // on a School screen right now (the doorway or a paper)
export function leave() {
  if (inside) lies.close(); // only walking out of School shuts it (The Log shares the lock and keeps its own rules)
  inside = false;
  leaveLook();
}
function leaveLook() {
  delete document.body.dataset.theme;
  delete document.documentElement.dataset.theme;
}
