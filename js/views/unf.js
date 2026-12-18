// UNF folder (inside School): the exact look-alikes of UNF's View Grades, the Degree Works evaluation and the week schedule,
// typed in by hand (plan: docs/plans/school-views.md). Pages: #/v/unf (Degree Evaluation), #/v/unf/grades, #/v/unf/schedule,
// #/v/unf/edit and #/v/unf/edit:<termId> (the edit side). This file is the shell and router; each page has its own step.
import { loadUnf, saveUnf, normalizeUnf } from '../unf.js';
import { syncUnf, getSync, isSetUp } from '../unf-sync.js';
import { renderSyncPage } from './unf-edit-sync.js';
import { esc, debounce } from '../ui.js';
import { renderEdit, editNav } from './unf-edit.js';
import { renderDegree, renderRequirement } from './unf-edit-dw.js';
import { renderScheduleEdit } from './unf-edit-sch.js';
import { renderMonths } from './unf-edit-months.js';
import { renderGrades } from './unf-grades.js';
import { renderDegree as renderEvaluation, renderPlans } from './unf-degree.js';
import { renderSchedule } from './unf-schedule.js';

// Each UNF page is its own paper in the School folder (vault.page: 'grades' | 'schedule' | '' Degree Evaluation | 'edit'), so a page
// shows only itself: no tabs to the others. The edit pages' own links use #/v/unf/edit… (the unf vault still answers them).
const TABS = [['grades', 'View Grades'], ['schedule', 'Schedule'], ['', 'Degree Evaluation']];
const SOON = { schedule: ['Schedule', '3.3'] };

let lastOpenSync = 0; // syncing on open runs at most once a minute (moving between School tabs re-opens the view)

export async function render(root, { vault, noteId }) {
  const base = '#/v/unf'; // the edit pages and their links always live under the Degree Evaluation paper
  const key = noteId || (vault.page === 'edit' ? 'edit' : '');
  const page = key.startsWith('edit') ? 'edit' : (vault.page != null && vault.page !== '' ? vault.page : (TABS.some(([k]) => k === key) ? key : ''));
  const data = await loadUnf();
  let dirty = false;
  const save = debounce(async () => { await saveUnf(data); dirty = false; pushSoon(); }, 400);
  const syncOn = isSetUp(await getSync());
  let pageCleanup = null;

  root.innerHTML = `
  <div class="unf">
    <div class="unf-bar">
      <a href="#/">← Drawer</a>
      <b>School</b>
      <span class="unf-saved" id="unf-saved" aria-live="polite">${syncOn ? 'syncing…' : 'on this device only'}</span>
    </div>
    <main class="unf-body" id="unf-main"></main>
  </div>`;
  const main = root.querySelector('#unf-main');
  const savedEl = root.querySelector('#unf-saved');
  const changed = () => {
    dirty = true;
    savedEl.textContent = 'Saving…';
    save();
    setTimeout(() => { if (savedEl.textContent === 'Saving…') savedEl.textContent = syncOn ? 'Saved · syncing soon' : 'Saved on this device'; }, 500);
  };

  // Phone + laptop: pull on open, push a few seconds after an edit, and again when the connection comes back (js/unf-sync.js).
  let syncing = false;
  async function runSync() {
    if (dirty || syncing) return;
    syncing = true;
    try {
      const r = await syncUnf(data, (remote) => saveUnf(normalizeUnf(remote), { keepTime: true }));
      if (r === 'pulled' && !dirty) { savedEl.textContent = 'Updated from your other device'; window.dispatchEvent(new HashChangeEvent('hashchange')); }
      else if (r === 'pushed' || r === 'same') savedEl.textContent = 'Synced';
      else if (r === 'offline') savedEl.textContent = 'Offline · syncs when back online';
    } catch (e) {
      savedEl.textContent = `Not synced: ${e.message}`;
    } finally { syncing = false; }
  }
  const pushSoon = debounce(runSync, 3000);
  window.addEventListener('online', runSync);
  if (syncOn && Date.now() - lastOpenSync > 60000) { lastOpenSync = Date.now(); runSync(); }

  if (page === 'edit') {
    // #/v/unf/edit (terms) · edit:degree · edit:req:<id> · edit:schedule (2.3) · edit:months (2.4) · edit:<termId>
    const [, sub, subId] = key.split(':');
    const cur = !sub ? 'edit' : (sub === 'degree' || sub === 'req' ? 'edit:degree' : (['schedule', 'months', 'sync'].includes(sub) ? `edit:${sub}` : 'edit'));
    main.innerHTML = `<div class="ue">${editNav(base, cur)}</div><div id="unf-edit"></div>`;
    const box = main.querySelector('#unf-edit');
    const args = { data, base, changed };
    if (sub === 'degree') renderDegree(box, args);
    else if (sub === 'req') renderRequirement(box, { ...args, secId: subId });
    else if (sub === 'schedule') renderScheduleEdit(box, args);
    else if (sub === 'months') renderMonths(box, args);
    else if (sub === 'sync') renderSyncPage(box, { ...args, syncNow: runSync });
    else renderEdit(box, { ...args, termId: sub || null });
  } else if (page === 'grades') {
    main.classList.add('unf-body--wide');
    pageCleanup = renderGrades(main, { data }) || null;
  } else if (page === '') {
    main.classList.add('unf-body--paper');
    if (noteId === 'plans') renderPlans(main, { data }); else renderEvaluation(main, { data });
  } else if (page === 'schedule') {
    main.classList.add('unf-body--plain');
    renderSchedule(main, { data });
  } else {
    const courses = data.terms.reduce((n, t) => n + t.courses.length, 0);
    const [title, step] = SOON[page];
    main.innerHTML = `<div class="unf-soon"><b>${esc(title)}</b> is built in plan step ${esc(step)}. You can already type your terms and courses in under <a href="${base}/edit">Edit</a> (${data.terms.length} term${data.terms.length === 1 ? '' : 's'}, ${courses} course${courses === 1 ? '' : 's'} so far).</div>`;
  }
  return async () => {
    pageCleanup?.();
    window.removeEventListener('online', runSync);
    await save.flush();
    pushSoon.flush(); // send the last edit on the way out (not awaited: leaving should not wait on the network)
  };
}
