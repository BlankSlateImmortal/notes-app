// UNF folder (inside School): the exact look-alikes of UNF's View Grades, the Degree Works evaluation and the week schedule,
// typed in by hand (plan: docs/plans/school-views.md). Pages: #/v/unf (Degree Evaluation), #/v/unf/grades, #/v/unf/schedule,
// and the edit side under #/v/unf/edit. This file is the shell and router; each page is built in its own plan step.
import { loadUnf } from '../unf.js';
import { esc } from '../ui.js';

const TABS = [['', 'Degree Evaluation'], ['grades', 'View Grades'], ['schedule', 'Schedule'], ['edit', 'Edit']];
const SOON = {
  '': ['Degree Evaluation', '3.2'], grades: ['View Grades', '3.1'], schedule: ['Schedule', '3.3'], edit: ['Edit', '2.1 to 2.4'],
};

export async function render(root, { vault, noteId }) {
  const base = `#/v/${encodeURIComponent(vault.id)}`;
  const page = TABS.some(([k]) => k === (noteId || '')) ? (noteId || '') : '';
  const data = await loadUnf();
  const courses = data.terms.reduce((n, t) => n + t.courses.length, 0);
  const [title, step] = SOON[page];
  root.innerHTML = `
  <div class="unf">
    <div class="unf-bar">
      <a href="#/">← Drawer</a>
      <b>UNF</b>
      <span class="unf-saved">on this device only</span>
    </div>
    <nav class="unf-tabs" aria-label="UNF pages">${TABS.map(([k, l]) => `<a href="${base}${k ? `/${k}` : ''}"${k === page ? ' class="is-on" aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</nav>
    <main class="unf-body">
      <div class="unf-soon"><b>${esc(title)}</b> is built in plan step ${esc(step)}. The folder, its data (${data.terms.length} term${data.terms.length === 1 ? '' : 's'}, ${courses} course${courses === 1 ? '' : 's'}) and the GPA math are in place.</div>
    </main>
  </div>`;
  return null;
}
