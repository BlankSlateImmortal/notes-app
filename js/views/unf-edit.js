// UNF edit side, terms and courses (School plan 2.1). Pages: #/v/unf/edit (all terms), #/v/unf/edit:<termId> (one term's courses).
// Saves as you type to this device only (js/unf.js). Next to each course it shows the numbers View Grades will print, calculated by
// js/unf-gpa.js, so you can check them against UNF while you type; "Match UNF exactly" lets you type over any of them.
import { newTerm, newCourse, saveUnf, termsNewestFirst, GRADES, TERM_STATES } from '../unf.js';
import { courseNumbers, termSummary, cumulative } from '../unf-gpa.js';
import { esc, debounce, $, $$ } from '../ui.js';

const val = (v) => (v == null ? '' : esc(v));
const f3 = (n) => (n == null ? '–' : Number(n).toFixed(3));
const f2 = (n) => (n == null ? '–' : Number(n).toFixed(2));
const gpa = (n) => (n == null ? '–' : Number(n).toFixed(2));
const numOrNull = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

/** The little menu at the top of every edit page. */
export function editNav(base, cur) {
  const items = [['edit', 'Terms & courses'], ['edit:degree', 'Degree Works'], ['edit:schedule', 'Schedule'], ['edit:months', 'Prospective grades'], ['edit:sync', 'Sync & files']];
  return `<nav class="ue-nav" aria-label="Edit pages">${items.map(([k, l]) => `<a href="${base}/${k}"${k === cur ? ' class="is-on" aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</nav>`;
}

/** Draw the edit side into `el`. `data` is the live object from loadUnf(); `changed()` marks it saved-soon; `go(hash)` navigates. */
export function renderEdit(el, { data, base, termId, changed }) {
  const term = termId ? data.terms.find((t) => t.id === termId) : null;
  if (termId && !term) { location.hash = `${base}/edit`; return; }
  if (term) drawTerm(); else drawTerms();

  function termStatusLabel(s) { return (TERM_STATES.find(([k]) => k === s) || [, s])[1]; }

  /* ---------- all terms ---------- */
  function drawTerms() {
    const rows = termsNewestFirst(data.terms);
    const cum = cumulative(data);
    el.innerHTML = `
    <div class="ue">
      <div class="ue-head">
        <h1>Edit</h1>
        <p class="ue-sub">Type your terms and courses in. Everything saves on this device only.</p>
      </div>
      <div class="ue-sum"><span><b>${gpa(cum.gpa)}</b> overall GPA (calculated)</span><span>${f3(cum.gpaHours)} GPA hours · ${f2(cum.qualityPoints)} quality points</span></div>
      <ul class="ue-terms">${rows.map((t) => {
        const s = termSummary(data, t);
        return `<li><a class="ue-term" href="${base}/edit:${esc(t.id)}">
          <b>${esc(t.name || 'Untitled term')}</b>
          <span class="ue-pill ue-pill--${esc(t.status)}">${esc(termStatusLabel(t.status))}</span>
          <small>${t.courses.length} course${t.courses.length === 1 ? '' : 's'} · term GPA ${gpa(s.gpa)}</small>
        </a></li>`;
      }).join('') || '<li class="ue-empty">No terms yet. Add the first one.</li>'}</ul>
      <form class="ue-add" id="ue-add">
        <label>New term <input id="ue-newterm" list="ue-termnames" required maxlength="30" placeholder="e.g. Fall 2026" autocomplete="off"></label>
        <label>Status <select id="ue-newstatus">${TERM_STATES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
        <button class="ue-btn" type="submit">Add term</button>
        <datalist id="ue-termnames">${suggestTerms().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      </form>
    </div>`;
    $('#ue-add', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#ue-newterm', el).value.trim();
      if (!name) return;
      const t = newTerm(name, $('#ue-newstatus', el).value);
      data.terms.push(t);
      changed();
      location.hash = `${base}/edit:${t.id}`;
    });
  }
  function suggestTerms() {
    const y = new Date().getFullYear();
    const have = new Set(data.terms.map((t) => t.name));
    const out = [];
    for (let yr = y - 3; yr <= y + 2; yr++) for (const s of ['Spring', 'Summer', 'Fall']) if (!have.has(`${s} ${yr}`)) out.push(`${s} ${yr}`);
    return out;
  }

  /* ---------- one term ---------- */
  function drawTerm() {
    el.innerHTML = `
    <div class="ue">
      <div class="ue-head"><a class="ue-back" href="${base}/edit">← All terms</a></div>
      <div class="ue-termhead">
        <label>Term <input id="ue-tname" value="${val(term.name)}" maxlength="30" placeholder="Fall 2026"></label>
        <label>Status <select id="ue-tstatus">${TERM_STATES.map(([k, l]) => `<option value="${k}"${term.status === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <button class="ue-btn ue-btn--danger" id="ue-tdel" type="button">Delete term</button>
      </div>
      <div class="ue-sum" id="ue-tsum"></div>
      <div id="ue-courses"></div>
      <button class="ue-btn" id="ue-addcourse" type="button">+ Add a course</button>
    </div>`;
    $('#ue-tname', el).addEventListener('input', (e) => { term.name = e.target.value; term.courses.forEach((c) => { c.term = term.name; }); changed(); refreshSum(); });
    $('#ue-tstatus', el).addEventListener('change', (e) => { term.status = e.target.value; changed(); });
    $('#ue-tdel', el).addEventListener('click', () => {
      if (!confirm(`Delete ${term.name || 'this term'} and its ${term.courses.length} course(s)?`)) return;
      data.terms = data.terms.filter((t) => t.id !== term.id);
      changed();
      location.hash = `${base}/edit`;
    });
    $('#ue-addcourse', el).addEventListener('click', () => {
      const c = newCourse(term.name);
      term.courses.push(c);
      changed();
      drawCourses();
      const last = $$('.ue-course', el).pop();
      last?.scrollIntoView({ block: 'center' });
      $('input', last)?.focus();
    });
    drawCourses();
  }

  function refreshSum() {
    const s = termSummary(data, term);
    const cum = cumulative(data, { through: term.name });
    $('#ue-tsum', el).innerHTML = `<span><b>${gpa(s.gpa)}</b> term GPA</span><span>${f3(s.gpaHours)} GPA hours · ${f2(s.qualityPoints)} quality points</span><span><b>${gpa(cum.gpa)}</b> overall through this term</span>`;
  }

  function numbersHTML(c) {
    const n = courseNumbers(c);
    if (n.attempted == null) return '<span class="ue-nums-none">No final grade yet: nothing official to show.</span>';
    return `<span>Attempted <b>${f3(n.attempted)}</b></span><span>Earned <b>${f3(n.earned)}</b></span><span>GPA hours <b>${f3(n.gpaHours)}</b></span><span>Quality points <b>${f2(n.qualityPoints)}</b></span>`;
  }

  function drawCourses() {
    const box = $('#ue-courses', el);
    box.innerHTML = term.courses.map((c, i) => `
      <fieldset class="ue-course" data-id="${esc(c.id)}">
        <legend>Course ${i + 1}${c.needsConfirm ? ` <span class="ue-pill ue-pill--planned">to confirm: ${esc(c.needsConfirm)}</span>` : ''}</legend>
        <div class="ue-grid">
          <label class="ue-sm">Subject <input data-k="subject" value="${val(c.subject)}" maxlength="5" placeholder="ABC" autocapitalize="characters" autocomplete="off"></label>
          <label class="ue-sm">Number <input data-k="number" value="${val(c.number)}" maxlength="6" placeholder="1234" autocomplete="off"></label>
          <label class="ue-sm">Section <input data-k="section" value="${val(c.section)}" maxlength="4" placeholder="0" autocomplete="off"></label>
          <label class="ue-wide">Course title <input data-k="title" value="${val(c.title)}" maxlength="60" autocomplete="off"></label>
          <label class="ue-sm">Campus <input data-k="campus" value="${val(c.campus)}" maxlength="3" placeholder="MC" autocapitalize="characters" autocomplete="off"></label>
          <label class="ue-sm">Credits <input data-k="credits" data-num value="${val(c.credits)}" inputmode="decimal" placeholder="3"></label>
          <label class="ue-sm">Midterm <select data-k="midterm"><option value=""></option>${['S', 'U'].map((g) => `<option${c.midterm === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
          <label class="ue-sm">Final grade <select data-k="final"><option value="">(none yet)</option>${GRADES.map((g) => `<option${c.final === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
          <label class="ue-sm">CRN <input data-k="crn" value="${val(c.crn)}" inputmode="numeric" maxlength="6" autocomplete="off"></label>
          <label class="ue-chk"><input type="checkbox" data-k="repeat"${c.repeat ? ' checked' : ''}> Repeated course</label>
        </div>
        ${c.needsConfirm ? `<label class="ue-chk"><input type="checkbox" data-k="needsConfirm" data-clear> Confirmed (clears the "to confirm" flag)</label>` : ''}
        <div class="ue-nums" data-nums>${numbersHTML(c)}</div>
        <details class="ue-over"${[c.attempted, c.earned, c.gpaHours, c.qualityPoints].some((v) => v != null) ? ' open' : ''}>
          <summary>Match UNF exactly (type over the numbers)</summary>
          <p class="ue-hint">Leave empty to use the calculation. Type a number only when UNF shows something different.</p>
          <div class="ue-grid">
            <label class="ue-sm">Attempted <input data-k="attempted" data-num value="${val(c.attempted)}" inputmode="decimal"></label>
            <label class="ue-sm">Earned <input data-k="earned" data-num value="${val(c.earned)}" inputmode="decimal"></label>
            <label class="ue-sm">GPA hours <input data-k="gpaHours" data-num value="${val(c.gpaHours)}" inputmode="decimal"></label>
            <label class="ue-sm">Quality points <input data-k="qualityPoints" data-num value="${val(c.qualityPoints)}" inputmode="decimal"></label>
          </div>
        </details>
        <button class="ue-btn ue-btn--danger ue-del" type="button" data-del>Delete this course</button>
      </fieldset>`).join('') || '<p class="ue-empty">No courses in this term yet.</p>';
    refreshSum();
  }

  // One listener for every field of every course.
  el.addEventListener('input', onField);
  el.addEventListener('change', onField);
  el.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (!del || !term) return;
    const id = del.closest('.ue-course').dataset.id;
    const c = term.courses.find((x) => x.id === id);
    if (!c || !confirm(`Delete ${[c.subject, c.number].filter(Boolean).join(' ') || 'this course'}?`)) return;
    term.courses = term.courses.filter((x) => x.id !== id);
    changed();
    drawCourses();
  });
  function onField(e) {
    const inp = e.target;
    const k = inp.dataset?.k;
    const box = inp.closest?.('.ue-course');
    if (!k || !box || !term) return;
    if (e.type === 'input' && inp.tagName === 'SELECT') return; // selects save on 'change'
    const c = term.courses.find((x) => x.id === box.dataset.id);
    if (!c) return;
    if ('clear' in inp.dataset) { if (inp.checked) c[k] = ''; }
    else if (inp.type === 'checkbox') c[k] = inp.checked;
    else if ('num' in inp.dataset) c[k] = numOrNull(inp.value);
    else c[k] = inp.value;
    c.term = term.name;
    $('[data-nums]', box).innerHTML = numbersHTML(c);
    refreshSum();
    changed();
  }
}
