// Gradebook vault: type in courses, categories and assignments by hand. It feeds
// the School dashboard (see js/gradebook.js). Pages: #/v/<vault> (all courses and
// GPA settings), #/v/<vault>/<courseId> (one course). Saves as you type.
import {
  loadBook, saveBook, newCourse, newAssignment, courseScore, letterFor, termStart,
} from '../gradebook.js';
import { uid } from '../store.js';
import { esc, debounce, toast } from '../ui.js';

const pct = (v) => (v == null ? '–' : `${Math.round(v * 10) / 10}%`);
const val = (v) => (v == null ? '' : esc(v));
// ISO -> value for <input type="datetime-local"> in local time
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export async function render(root, { vault, noteId }) {
  const base = `#/v/${encodeURIComponent(vault.id)}`;
  const book = await loadBook();
  const save = debounce(() => saveBook(book), 400);
  const course = noteId ? book.courses.find((c) => c.id === noteId) : null;
  if (noteId && !course) { location.hash = base; return null; }

  root.innerHTML = `
  <div class="gb">
    <nav class="gb-nav">
      <a href="${course ? base : '#/'}">← ${course ? 'All courses' : 'Drawer'}</a>
      <span class="gb-saved" id="gb-saved" aria-live="polite">Saved on this device</span>
      <a href="#/v/school">Open School dashboard →</a>
    </nav>
    <div id="gb-view"></div>
  </div>`;
  const view = root.querySelector('#gb-view');
  const savedEl = root.querySelector('#gb-saved');
  const changed = () => { savedEl.textContent = 'Saving…'; save(); setTimeout(() => { savedEl.textContent = 'Saved on this device'; }, 500); };

  /* ---------- all courses ---------- */
  function drawHome() {
    const terms = {};
    book.courses.forEach((c) => { (terms[c.term || 'No term'] ||= []).push(c); });
    const order = Object.keys(terms).sort((a, b) => termStart(b).localeCompare(termStart(a)));
    const termNames = [...new Set([...order, ...Object.keys(book.official_term_gpa || {})])].filter((t) => t !== 'No term');
    view.innerHTML = `
      <header class="gb-head">
        <h1>${esc(vault.name)}</h1>
        <p>Type your courses and assignments here. The School dashboard is built from them. Everything stays on this device; nothing is uploaded or synced.</p>
      </header>

      <section class="gb-card">
        <h2>Courses</h2>
        ${order.length ? order.map((t) => `
          <div class="gb-term">${esc(t)}</div>
          ${terms[t].map((c) => {
            const s = courseScore(c);
            return `<a class="gb-course" href="${base}/${encodeURIComponent(c.id)}">
              <span><b>${esc(c.name || 'Untitled course')}</b><small>${esc(c.code || 'no code')} · ${esc(c.credits ?? 0)} cr · ${c.assignments.length} assignment${c.assignments.length === 1 ? '' : 's'}${c.state === 'completed' ? ' · finished' : ''}</small></span>
              <span class="gb-grade"><b>${esc(letterFor(s) ?? '–')}</b><small>${pct(s)}</small></span></a>`;
          }).join('')}`).join('') : '<p class="gb-muted">No courses yet.</p>'}
        <button class="gb-btn gb-btn--main" type="button" data-act="add-course">+ Add course</button>
      </section>

      <section class="gb-card">
        <h2>You and your official GPA</h2>
        <label class="gb-field"><span>Your name (for the greeting)</span><input data-book="student" value="${val(book.student)}" placeholder="e.g. Blessing" maxlength="40"></label>
        <label class="gb-field"><span>Official cumulative GPA (from Banner)</span><input data-book="official_cumulative_gpa" type="number" inputmode="decimal" step="0.01" min="0" max="4" value="${val(book.official_cumulative_gpa)}" placeholder="e.g. 3.39"></label>
        <div class="gb-sub">Official GPA per term</div>
        <div id="gb-terms">${Object.entries(book.official_term_gpa || {}).map(([t, g]) => termRow(t, g)).join('')}</div>
        <datalist id="gb-termlist">${termNames.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
        <button class="gb-btn" type="button" data-act="add-term">+ Add a term's GPA</button>
        <p class="gb-muted">The dashboard estimates GPA from your % on the standard plus/minus 4.0 scale. Official GPA only comes from Banner.</p>
      </section>`;
  }
  const termRow = (t, g) => `<div class="gb-row gb-termrow">
      <input data-term-name value="${val(t)}" placeholder="Term, e.g. Fall 2025" list="gb-termlist" aria-label="Term">
      <input data-term-gpa type="number" inputmode="decimal" step="0.01" min="0" max="4" value="${val(g)}" placeholder="GPA" aria-label="GPA">
      <button class="gb-x" type="button" data-act="del-term" aria-label="Remove">✕</button></div>`;
  function readTerms() {
    const out = {};
    view.querySelectorAll('.gb-termrow').forEach((r) => {
      const t = r.querySelector('[data-term-name]').value.trim();
      const g = r.querySelector('[data-term-gpa]').value;
      if (t) out[t] = g === '' ? null : Number(g);
    });
    book.official_term_gpa = out;
  }

  /* ---------- one course ---------- */
  function summary() {
    const s = courseScore(course);
    return `<b>${esc(letterFor(s) ?? '–')}</b><span>${pct(s)}${course.override != null && course.override !== '' ? ' · typed in' : s == null ? ' · add scores below' : ' · from assignments'}</span>`;
  }
  function drawCourse() {
    const termNames = [...new Set(book.courses.map((c) => c.term).filter(Boolean))];
    const sorted = [...course.assignments].sort((a, b) => (a.due_at || '9').localeCompare(b.due_at || '9'));
    view.innerHTML = `
      <header class="gb-head gb-head--course">
        <div><h1>${esc(course.name || 'New course')}</h1><p>${esc(course.code || '')}${course.term ? ` · ${esc(course.term)}` : ''}</p></div>
        <div class="gb-sum" id="gb-sum">${summary()}</div>
      </header>

      <section class="gb-card">
        <h2>Course</h2>
        <div class="gb-grid">
          <label class="gb-field gb-wide"><span>Name</span><input data-c="name" value="${val(course.name)}" placeholder="e.g. Data Structures"></label>
          <label class="gb-field"><span>Code</span><input data-c="code" value="${val(course.code)}" placeholder="e.g. COP3530"></label>
          <label class="gb-field"><span>Credits</span><input data-c="credits" type="number" inputmode="decimal" min="0" step="0.5" value="${val(course.credits)}"></label>
          <label class="gb-field"><span>Term</span><input data-c="term" value="${val(course.term)}" placeholder="e.g. Fall 2026" list="gb-terms-c"></label>
          <label class="gb-field"><span>Status</span><select data-c="state"><option value="active"${course.state === 'active' ? ' selected' : ''}>Current</option><option value="completed"${course.state === 'completed' ? ' selected' : ''}>Finished</option></select></label>
          <label class="gb-field gb-wide"><span>Grade % (leave empty to work it out from the assignments)</span><input data-c="override" type="number" inputmode="decimal" step="0.01" min="0" max="120" value="${val(course.override)}" placeholder="auto"></label>
        </div>
        <datalist id="gb-terms-c">${termNames.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      </section>

      <section class="gb-card">
        <h2>Categories</h2>
        <label class="gb-check"><input type="checkbox" data-c="weighted"${course.weighted ? ' checked' : ''}> Weighted by category (use the % from your syllabus)</label>
        <div id="gb-groups">${course.groups.map((g) => `<div class="gb-row" data-gid="${esc(g.id)}">
            <input data-g="name" value="${val(g.name)}" placeholder="e.g. Exams" aria-label="Category name">
            <input data-g="weight" type="number" inputmode="decimal" min="0" max="100" value="${val(g.weight)}" placeholder="%" aria-label="Weight %" ${course.weighted ? '' : 'hidden'}>
            <button class="gb-x" type="button" data-act="del-group" aria-label="Remove category" ${course.groups.length < 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
        <button class="gb-btn" type="button" data-act="add-group">+ Add category</button>
      </section>

      <section class="gb-card">
        <h2>Assignments <small>${course.assignments.length}</small></h2>
        <div id="gb-as">${sorted.map((a) => `<div class="gb-a" data-aid="${esc(a.id)}">
            <div class="gb-a-top">
              <input data-a="name" value="${val(a.name)}" placeholder="Assignment name" aria-label="Assignment name">
              <button class="gb-x" type="button" data-act="del-a" aria-label="Remove assignment">✕</button>
            </div>
            <div class="gb-grid gb-grid--a">
              <label class="gb-field"><span>Category</span><select data-a="group">${course.groups.map((g) => `<option value="${esc(g.id)}"${a.group === g.id ? ' selected' : ''}>${esc(g.name || 'Category')}</option>`).join('')}</select></label>
              <label class="gb-field"><span>Due</span><input data-a="due_at" type="datetime-local" value="${toLocalInput(a.due_at)}"></label>
              <label class="gb-field"><span>Score</span><input data-a="score" type="number" inputmode="decimal" step="any" min="0" value="${val(a.score)}" placeholder="not graded"></label>
              <label class="gb-field"><span>Out of</span><input data-a="points" type="number" inputmode="decimal" step="any" min="0" value="${val(a.points)}" placeholder="points"></label>
            </div>
            <div class="gb-flags">${[['submitted', 'Submitted'], ['late', 'Late'], ['missing', 'Missing'], ['excused', 'Excused']].map(([k, l]) => `<label class="gb-check"><input type="checkbox" data-a="${k}"${a[k] ? ' checked' : ''}> ${l}</label>`).join('')}</div>
          </div>`).join('') || '<p class="gb-muted">No assignments yet.</p>'}</div>
        <button class="gb-btn gb-btn--main" type="button" data-act="add-a">+ Add assignment</button>
      </section>

      <button class="gb-btn gb-btn--danger" type="button" data-act="del-course">Delete this course</button>`;
  }
  const refreshSummary = () => { const el = view.querySelector('#gb-sum'); if (el) el.innerHTML = summary(); };

  /* ---------- editing ---------- */
  view.addEventListener('input', (e) => {
    const t = e.target;
    const v = t.type === 'checkbox' ? t.checked : t.value;
    if (t.dataset.book) {
      book[t.dataset.book] = t.type === 'number' ? (v === '' ? null : Number(v)) : v;
    } else if ('termName' in t.dataset || 'termGpa' in t.dataset) {
      readTerms();
    } else if (course && t.dataset.c) {
      const k = t.dataset.c;
      course[k] = k === 'credits' || k === 'override' ? (v === '' ? null : Number(v)) : v;
      if (k === 'weighted') { view.querySelectorAll('[data-g="weight"]').forEach((i) => { i.hidden = !v; }); }
      if (k === 'name' || k === 'code' || k === 'term') {
        view.querySelector('.gb-head h1').textContent = course.name || 'New course';
        view.querySelector('.gb-head p').textContent = `${course.code || ''}${course.term ? ` · ${course.term}` : ''}`;
      }
    } else if (course && t.dataset.g) {
      const g = course.groups.find((x) => x.id === t.closest('[data-gid]').dataset.gid);
      g[t.dataset.g] = t.dataset.g === 'weight' ? (v === '' ? null : Number(v)) : v;
      if (t.dataset.g === 'name') view.querySelectorAll(`option[value="${CSS.escape(g.id)}"]`).forEach((o) => { o.textContent = v || 'Category'; });
    } else if (course && t.dataset.a) {
      const a = course.assignments.find((x) => x.id === t.closest('[data-aid]').dataset.aid);
      const k = t.dataset.a;
      if (k === 'score' || k === 'points') {
        a[k] = v === '' ? null : Number(v);
        if (k === 'score') a.gradedAt = a.score == null ? null : (a.gradedAt || new Date().toISOString());
      } else if (k === 'due_at') a.due_at = v ? new Date(v).toISOString() : null;
      else a[k] = v;
    } else return;
    if (course) refreshSummary();
    changed();
  });

  view.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    const act = t.dataset.act;
    if (act === 'add-course') {
      const latest = [...book.courses].sort((a, b) => termStart(b.term).localeCompare(termStart(a.term)))[0];
      const c = newCourse(latest?.term || '');
      book.courses.push(c);
      await saveBook(book);
      location.hash = `${base}/${encodeURIComponent(c.id)}`;
      return;
    }
    if (act === 'add-term') {
      view.querySelector('#gb-terms').insertAdjacentHTML('beforeend', termRow('', null));
      view.querySelector('#gb-terms .gb-termrow:last-child input').focus();
      return;
    }
    if (act === 'del-term') { t.closest('.gb-termrow').remove(); readTerms(); changed(); return; }
    if (!course) return;
    if (act === 'add-group') { course.groups.push({ id: uid(), name: '', weight: null }); }
    else if (act === 'del-group') {
      const id = t.closest('[data-gid]').dataset.gid;
      course.groups = course.groups.filter((g) => g.id !== id);
      course.assignments.forEach((a) => { if (a.group === id) a.group = course.groups[0].id; });
    } else if (act === 'add-a') { course.assignments.push(newAssignment(course.groups[0].id)); }
    else if (act === 'del-a') {
      const id = t.closest('[data-aid]').dataset.aid;
      course.assignments = course.assignments.filter((a) => a.id !== id);
    } else if (act === 'del-course') {
      if (t.dataset.sure !== '1') { t.dataset.sure = '1'; t.textContent = 'Tap again to delete this course and its assignments'; return; }
      book.courses = book.courses.filter((c) => c !== course);
      await saveBook(book);
      toast('Course deleted.');
      location.hash = base;
      return;
    } else return;
    await save.flush();
    await saveBook(book);
    const y = window.scrollY;
    drawCourse();
    window.scrollTo(0, y);
    if (act === 'add-a') {
      const ids = new Set(course.assignments.slice(0, -1).map((a) => a.id));
      const fresh = [...view.querySelectorAll('[data-aid]')].find((el) => !ids.has(el.dataset.aid));
      fresh?.querySelector('input')?.focus();
      fresh?.scrollIntoView({ block: 'center' });
    }
    if (act === 'add-group') view.querySelector('#gb-groups .gb-row:last-child input')?.focus();
  });

  if (course) drawCourse(); else drawHome();
  return () => save.flush();
}
