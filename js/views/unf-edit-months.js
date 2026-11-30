// UNF edit side, prospective grades (School plan 2.4). Page: #/v/unf/edit:months. For each in-progress term, a board like the whiteboard:
// a row per course, a column per month, a letter in each cell, and under the columns the GPA each month would give if the term ended
// then. These are PROSPECTIVE: they never touch an official grade. When UNF posts a final grade you press "Make official" on the course,
// which sets its final grade and takes it off the board (View Grades and Degree Works then use it).
import { termMonths, termsNewestFirst, GRADES } from '../unf.js';
import { prospective, normGrade } from '../unf-gpa.js';
import { nextMonth, monthLabel } from '../unf-terms.js';
import { esc } from '../ui.js';

const LETTERS = GRADES.filter((g) => !['W', 'NG', 'NC', 'P', 'S', 'U'].includes(g));
const gpa = (n) => (n == null ? '–' : Number(n).toFixed(2));

export function renderMonths(el, { data, changed }) {
  const live = termsNewestFirst(data.terms).filter((t) => t.status === 'inprogress');
  const code = (c) => [c.subject, c.number].filter(Boolean).join(' ') || c.title || 'Course';

  function boardHTML(t) {
    const months = termMonths(t);
    return `
    <section class="ue-board" data-term="${esc(t.id)}">
      <h2 class="ue-h2">${esc(t.name)} <span class="ue-pill ue-pill--inprogress">in progress</span></h2>
      <p class="ue-hint">Prospective: what each grade would be if the term ended that month. Nothing here is official until you press Make official.</p>
      <div class="ue-tablewrap"><table class="ue-table">
        <thead><tr><th>Course</th>${months.map((m) => `<th>${esc(monthLabel(m))}</th>`).join('')}<th></th></tr></thead>
        <tbody>${t.courses.map((c) => {
    const done = !!normGrade(c.final);
    return `<tr data-course="${esc(c.id)}"${done ? ' class="is-done"' : ''}>
            <th scope="row">${esc(code(c))}<small>${esc(c.title)}${c.credits ? ` · ${c.credits} cr` : ''}</small></th>
            ${months.map((m) => `<td>${done ? `<span class="ue-final">${esc(c.final)}</span>` : `<select data-m="${esc(m)}" aria-label="${esc(code(c))}, ${esc(monthLabel(m))}"><option value=""></option>${LETTERS.map((g) => `<option${c.prospective?.[m] === g ? ' selected' : ''}>${g}</option>`).join('')}</select>`}</td>`).join('')}
            <td>${done ? '<small>official</small>' : `<button class="ue-btn ue-btn--light ue-small" type="button" data-official>Make official</button>`}</td>
          </tr>`;
  }).join('') || `<tr><td colspan="${months.length + 2}" class="ue-empty">No courses in this term yet. Add them under Terms &amp; courses.</td></tr>`}</tbody>
        <tfoot>
          <tr><th>Term GPA <small>if it ended then</small></th>${months.map((m) => `<td data-g="term:${esc(m)}">${gpa(prospective(data, m).termGpa)}</td>`).join('')}<td></td></tr>
          <tr><th>Overall GPA <small>if it ended then</small></th>${months.map((m) => `<td data-g="cum:${esc(m)}">${gpa(prospective(data, m).cumulativeGpa)}</td>`).join('')}<td></td></tr>
        </tfoot>
      </table></div>
      <div class="ue-actions">
        <button class="ue-btn ue-btn--light" type="button" data-addmonth>+ Add the next month</button>
        ${months.length > 1 ? '<button class="ue-btn ue-btn--light" type="button" data-dropmonth>Remove the last month</button>' : ''}
      </div>
    </section>`;
  }

  function draw() {
    el.innerHTML = `<div class="ue"><div class="ue-head"><h1>Prospective grades</h1>
      <p class="ue-sub">Month by month, what your GPA would be. For classes you are taking now.</p></div>
      ${live.map(boardHTML).join('') || '<div class="unf-soon">No term is marked <b>In progress</b>. Set one under Terms &amp; courses.</div>'}</div>`;
  }
  draw();

  const termOf = (e) => data.terms.find((t) => t.id === e.target.closest('[data-term]')?.dataset.term);
  function refreshGpas(sec, t) {
    termMonths(t).forEach((m) => {
      const p = prospective(data, m);
      sec.querySelector(`[data-g="term:${m}"]`).textContent = gpa(p.termGpa);
      sec.querySelector(`[data-g="cum:${m}"]`).textContent = gpa(p.cumulativeGpa);
    });
  }
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-m]');
    const t = termOf(e);
    if (!sel || !t) return;
    const c = t.courses.find((x) => x.id === sel.closest('[data-course]').dataset.course);
    c.prospective = { ...(c.prospective || {}) };
    if (sel.value) c.prospective[sel.dataset.m] = sel.value; else delete c.prospective[sel.dataset.m];
    changed();
    refreshGpas(sel.closest('[data-term]'), t);
  });
  el.addEventListener('click', (e) => {
    const t = termOf(e);
    if (!t) return;
    if (e.target.closest('[data-addmonth]')) {
      const ms = termMonths(t);
      t.months = [...ms, nextMonth(ms[ms.length - 1] || `${new Date().getFullYear()}-01`)];
      changed(); draw();
    } else if (e.target.closest('[data-dropmonth]')) {
      const ms = termMonths(t);
      t.months = ms.slice(0, -1);
      changed(); draw();
    } else if (e.target.closest('[data-official]')) {
      const c = t.courses.find((x) => x.id === e.target.closest('[data-course]').dataset.course);
      const months = Object.keys(c.prospective || {}).sort();
      const guess = months.length ? c.prospective[months[months.length - 1]] : '';
      const g = (prompt(`The final grade UNF posted for ${code(c)}:`, guess) || '').trim().toUpperCase();
      if (!g) return;
      if (!GRADES.includes(g)) { alert(`"${g}" isn't a grade UNF gives. Use one of: ${GRADES.join(' ')}`); return; }
      c.final = g; // official now; its prospective letters stay as history
      if (t.courses.every((x) => normGrade(x.final)) && confirm(`Every course in ${t.name} has a final grade. Mark the term completed?`)) t.status = 'completed';
      changed();
      draw();
    }
  });
}
