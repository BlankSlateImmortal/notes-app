// UNF edit side, Degree Works (School plan 2.2). Pages: #/v/unf/edit:degree (header, rings, official GPAs, the list of sections)
// and #/v/unf/edit:req:<id> (one section and its rows). A row can point at a transcript course and then follows it (js/unf-dw.js).
import { HEADER_FIELDS, REQ_STATES, SECTION_STATES, GRADES, newRequirement, newRow, allCourses } from '../unf.js';
import { MIN_GRADES, courseFor, rowState, rowCredits, sectionState, sectionCredits, STANDARD_SECTIONS } from '../unf-dw.js';
import { creditsPercent, requirementsPercent, cumulative } from '../unf-gpa.js';
import { esc, $, $$ } from '../ui.js';

const val = (v) => (v == null ? '' : esc(v));
const numOrNull = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const BADGE = { met: 'MET', notmet: 'NOT MET' };
const STATE_LABEL = Object.fromEntries(REQ_STATES);

/** The degree page: header fields, rings, official GPAs, sections. */
export function renderDegree(el, { data, base, changed }) {
  el.__ac?.abort(); // a redraw replaces the listeners of the last draw
  const ac = new AbortController();
  el.__ac = ac;
  const sig = { signal: ac.signal };
  const calcCredits = creditsPercent(data);
  const calcReq = requirementsPercent(data);
  const cum = cumulative(data);
  el.innerHTML = `
  <div class="ue">
    <div class="ue-head"><h1>Degree Works</h1><p class="ue-sub">The top of the Degree Evaluation, then each requirement block. Leave a number empty to calculate it.</p></div>

    <fieldset class="ue-course"><legend>Header</legend>
      <div class="ue-grid ue-grid--wide">${HEADER_FIELDS.map(([k, l]) => `
        <label${k === 'combinedGpa' ? ' class="ue-wide"' : ''}>${esc(l)} <input data-h="${k}" value="${val(data.header[k])}" autocomplete="off"></label>`).join('')}
      </div>
    </fieldset>

    <fieldset class="ue-course"><legend>Degree progress and GPA</legend>
      <div class="ue-grid">
        <label>Requirements % <input data-ring="requirements" data-num value="${val(data.rings.requirements)}" inputmode="numeric" placeholder="${calcReq ?? ''}"></label>
        <label>Credits % <input data-ring="credits" data-num value="${val(data.rings.credits)}" inputmode="numeric" placeholder="${calcCredits ?? ''}"></label>
        <label>Credits the degree needs <input data-total data-num value="${val(data.degreeCreditsTotal)}" inputmode="numeric"></label>
        <label>Institutional GPA <input data-gpa="institutional" data-num value="${val(data.officialGpa.institutional)}" inputmode="decimal" placeholder="${cum.gpa ?? ''}"></label>
        <label>Transfer GPA <input data-gpa="transfer" data-num value="${val(data.officialGpa.transfer)}" inputmode="decimal" placeholder="0.00"></label>
        <label>Overall GPA <input data-gpa="overall" data-num value="${val(data.officialGpa.overall)}" inputmode="decimal" placeholder="${cum.gpa ?? ''}"></label>
        <label class="ue-wide">Audit date (as Degree Works prints it) <input data-audit value="${val(data.auditDate)}" placeholder="01/05/2026 6:55 PM"></label>
      </div>
      <p class="ue-hint">Greyed numbers are what the app calculates from your terms. Type UNF's own number to show that instead.</p>
    </fieldset>

    <h2 class="ue-h2">Requirement blocks</h2>
    <ul class="ue-terms">${data.requirements.map((s) => {
      const st = sectionState(s, data);
      return `<li><a class="ue-term" href="${base}/edit:req:${esc(s.id)}">
        <b>${esc(s.title || 'Untitled block')}</b>
        ${s.kind === 'classes' ? '<span class="ue-pill">class list</span>' : `<span class="ue-pill ue-pill--${st}">${BADGE[st]}</span>`}
        <small>${s.rows.length} row${s.rows.length === 1 ? '' : 's'}${s.kind === 'classes' ? '' : ` · ${sectionCredits(s, data)} credits applied`}</small>
      </a></li>`;
    }).join('') || '<li class="ue-empty">No blocks yet. Start from the standard ones.</li>'}</ul>
    <div class="ue-actions">
      <button class="ue-btn" id="ue-std" type="button">Add the standard blocks</button>
      <button class="ue-btn ue-btn--light" id="ue-newsec" type="button">+ Add a block</button>
    </div>
  </div>`;

  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.h) data.header[t.dataset.h] = t.value;
    else if (t.dataset.ring) data.rings[t.dataset.ring] = numOrNull(t.value);
    else if (t.dataset.gpa) data.officialGpa[t.dataset.gpa] = numOrNull(t.value);
    else if ('total' in t.dataset) data.degreeCreditsTotal = numOrNull(t.value);
    else if ('audit' in t.dataset) data.auditDate = t.value;
    else return;
    changed();
  }, sig);
  $('#ue-std', el).addEventListener('click', () => {
    const have = new Set(data.requirements.map((s) => s.title));
    let added = 0;
    for (const std of STANDARD_SECTIONS) {
      if (have.has(std.title)) continue;
      const sec = newRequirement(std.title);
      sec.kind = std.kind;
      sec.creditsRequired = std.creditsRequired ?? null;
      sec.rows = std.rows.map((label) => newRow(label));
      data.requirements.push(sec);
      added++;
    }
    if (!added) return;
    changed();
    renderDegree(el, { data, base, changed });
  });
  $('#ue-newsec', el).addEventListener('click', () => {
    const sec = newRequirement('');
    data.requirements.push(sec);
    changed();
    location.hash = `${base}/edit:req:${sec.id}`;
  });
}

/** One requirement block: its fields and its rows. */
export function renderRequirement(el, { data, base, secId, changed }) {
  const sec = data.requirements.find((s) => s.id === secId);
  if (!sec) { location.hash = `${base}/edit:degree`; return; }
  const courses = allCourses(data);
  const courseLabel = (c) => `${[c.subject, c.number].filter(Boolean).join(' ') || 'Course'} · ${c.final || (c.termStatus === 'inprogress' ? 'in progress' : 'no grade')} · ${c.term}`;
  const courseOptions = (sel) => `<option value="">(none: type the state)</option>${courses.map((c) => `<option value="${esc(c.id)}"${sel === c.id ? ' selected' : ''}>${esc(courseLabel(c))}</option>`).join('')}`;

  function rowHTML(r, i) {
    if (sec.kind === 'classes') {
      return `<fieldset class="ue-course" data-row="${esc(r.id)}"><legend>Class ${i + 1}</legend>
        <div class="ue-grid">
          <label class="ue-sm">Course <input data-r="code" value="${val(r.code)}" placeholder="ABC 1234" autocomplete="off"></label>
          <label class="ue-wide">Title <input data-r="title" value="${val(r.title)}" autocomplete="off"></label>
          <label class="ue-sm">Grade <select data-r="grade"><option value=""></option>${GRADES.map((g) => `<option${r.grade === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
          <label class="ue-sm">Credits <input data-r="credits" data-num value="${val(r.credits)}" inputmode="decimal"></label>
          <label class="ue-sm">Term <input data-r="term" value="${val(r.term)}" placeholder="Spring 2024" autocomplete="off"></label>
          <label class="ue-chk"><input type="checkbox" data-r="repeated"${r.repeated ? ' checked' : ''}> Repeated (R)</label>
          <label class="ue-wide">Satisfied by <input data-r="satisfiedBy" value="${val(r.satisfiedBy)}" placeholder="e.g. ABC1000 - Course name (3) - Advanced Placement" autocomplete="off"></label>
        </div>
        <button class="ue-btn ue-btn--danger ue-del" type="button" data-rdel>Delete this class</button></fieldset>`;
    }
    const st = rowState(r, data);
    const linked = !!courseFor(r, data);
    return `<fieldset class="ue-course" data-row="${esc(r.id)}"><legend>Row ${i + 1}</legend>
      <div class="ue-grid">
        <label class="ue-wide">Label <input data-r="label" value="${val(r.label)}" autocomplete="off"></label>
        <label class="ue-wide">Follows this course <select data-r="courseId">${courseOptions(r.courseId)}</select></label>
        <label class="ue-sm">or by code <input data-r="linkCode" value="${val(r.linkCode)}" placeholder="COP 3813 (or several: POS 2041, ECO 2013)" autocomplete="off" title="Follows the latest attempt with this code, even one added later. Several codes, comma-separated, make a group line: met when all are met"></label>
        ${r.note ? `<label class="ue-wide">Note <input data-r="note" value="${val(r.note)}" autocomplete="off"></label>` : ''}
        ${r.rule ? `<p class="ue-hint">Credit rule: ${r.rule.kind === 'upper' ? '3000/4000-level' : 'total'} earned credits, needs ${esc(r.rule.credits)}.</p>` : ''}
        ${linked ? `<label class="ue-sm">Needs <select data-r="minGrade">${MIN_GRADES.map(([k, l]) => `<option value="${k}"${(r.minGrade ?? 'C') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`
    : `<label class="ue-sm">State <select data-r="state">${REQ_STATES.map(([k, l]) => `<option value="${k}"${r.state === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
           <label class="ue-sm">Credits <input data-r="credits" data-num value="${val(r.credits)}" inputmode="decimal"></label>`}
      </div>
      <div class="ue-nums" data-rnums><span>Shows <b>${esc(STATE_LABEL[st] || st)}</b></span><span>credits <b>${rowCredits(r, data)}</b></span></div>
      <button class="ue-btn ue-btn--danger ue-del" type="button" data-rdel>Delete this row</button></fieldset>`;
  }

  function draw() {
    const st = sectionState(sec, data);
    el.innerHTML = `
    <div class="ue">
      <div class="ue-head"><a class="ue-back" href="${base}/edit:degree">← Degree Works</a></div>
      <fieldset class="ue-course"><legend>Block</legend>
        <div class="ue-grid">
          <label class="ue-wide">Title <input data-s="title" value="${val(sec.title)}" autocomplete="off"></label>
          <label>Kind <select data-s="kind"><option value="requirement"${sec.kind === 'requirement' ? ' selected' : ''}>Requirement</option><option value="classes"${sec.kind === 'classes' ? ' selected' : ''}>Class list</option></select></label>
          ${sec.kind === 'classes' ? '' : `
          <label class="ue-wide">Badge <select data-s="state">${SECTION_STATES.map(([k, l]) => `<option value="${k}"${sec.state === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="ue-sm">Credits required <input data-s="creditsRequired" data-num value="${val(sec.creditsRequired)}" inputmode="decimal"></label>
          <label class="ue-sm">Credits applied <input data-s="creditsApplied" data-num value="${val(sec.creditsApplied)}" inputmode="decimal" placeholder="${sectionCredits({ ...sec, creditsApplied: null }, data)}"></label>
          <label class="ue-sm">Catalog term <input data-s="catalogTerm" value="${val(sec.catalogTerm)}" placeholder="Fall 2024" autocomplete="off"></label>
          <label class="ue-sm">GPA <input data-s="gpa" data-num value="${val(sec.gpa)}" inputmode="decimal"></label>
          <label class="ue-wide">Policy text (the paragraph under the badge) <textarea data-s="note" rows="4">${esc(sec.note)}</textarea></label>`}
        </div>
        ${sec.kind === 'classes' ? '' : `<div class="ue-nums"><span>Badge shows <b>${BADGE[st]}</b></span><span>credits applied <b>${sectionCredits(sec, data)}</b></span></div>`}
        <button class="ue-btn ue-btn--danger ue-del" id="ue-secdel" type="button">Delete this block</button>
      </fieldset>
      <h2 class="ue-h2">${sec.kind === 'classes' ? 'Classes' : 'Rows'}</h2>
      <div id="ue-rows">${sec.rows.map(rowHTML).join('') || '<p class="ue-empty">No rows yet.</p>'}</div>
      <button class="ue-btn" id="ue-addrow" type="button">+ Add ${sec.kind === 'classes' ? 'a class' : 'a row'}</button>
    </div>`;
  }
  draw();

  el.addEventListener('click', (e) => {
    if (e.target.id === 'ue-addrow') {
      sec.rows.push(newRow(''));
      changed(); draw();
      const last = $$('[data-row]', el).pop();
      last?.scrollIntoView({ block: 'center' }); $('input', last)?.focus();
    } else if (e.target.id === 'ue-secdel') {
      if (!confirm(`Delete ${sec.title || 'this block'}?`)) return;
      data.requirements = data.requirements.filter((s) => s.id !== sec.id);
      changed(); location.hash = `${base}/edit:degree`;
    } else if (e.target.closest('[data-rdel]')) {
      const id = e.target.closest('[data-row]').dataset.row;
      sec.rows = sec.rows.filter((r) => r.id !== id);
      changed(); draw();
    }
  });
  const onField = (e) => {
    const t = e.target;
    if (e.type === 'input' && t.tagName === 'SELECT') return;
    if (t.dataset.s) {
      const k = t.dataset.s;
      sec[k] = 'num' in t.dataset ? numOrNull(t.value) : t.value;
      changed();
      if (e.type === 'change' && (k === 'kind' || k === 'state')) draw();
      else { const n = $('.ue-nums', el); if (n && sec.kind !== 'classes') n.innerHTML = `<span>Badge shows <b>${BADGE[sectionState(sec, data)]}</b></span><span>credits applied <b>${sectionCredits(sec, data)}</b></span>`; }
    } else if (t.dataset.r) {
      const row = sec.rows.find((r) => r.id === t.closest('[data-row]').dataset.row);
      if (!row) return;
      const k = t.dataset.r;
      row[k] = t.type === 'checkbox' ? t.checked : ('num' in t.dataset ? numOrNull(t.value) : (k === 'courseId' ? (t.value || null) : t.value));
      changed();
      if (e.type === 'change' && (k === 'courseId' || k === 'linkCode')) draw();
      else { const n = t.closest('[data-row]').querySelector('[data-rnums]'); if (n) n.innerHTML = `<span>Shows <b>${esc(STATE_LABEL[rowState(row, data)])}</b></span><span>credits <b>${rowCredits(row, data)}</b></span>`; }
    }
  };
  el.addEventListener('input', onField);
  el.addEventListener('change', onField);
}
