// Degree Works "Degree Evaluation" look-alike, Student View (School plan 3.2). Format: docs/plans/school-views-spec.md section 2.
// Read-only: typed in under Edit. Rows that follow a transcript course show its state; click a row to see the course.
import { creditsPercent, requirementsPercent, cumulative } from './../unf-gpa.js';
import { rowState, rowCredits, sectionState, sectionCredits, sectionClasses, sectionGpa, coursesFor } from './../unf-dw.js';
import { esc, $, $$ } from '../ui.js';

const ICON = {
  met: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Met"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#00804d" stroke-width="1.6"/><path d="m6 10.3 2.7 2.7L14 7.5" fill="none" stroke="#00804d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  notmet: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Not met"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#d42828" stroke-width="1.6"/></svg>',
  inprogress: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Met (with classes in-progress)"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#0b6bcb" stroke-width="1.6"/><path d="M10 4.6a5.4 5.4 0 0 0 0 10.8z" fill="#0b6bcb"/></svg>',
  nearly: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Nearly met - see advisor"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#8a6d00" stroke-width="1.6"/><path d="M10 5.6v5.6" stroke="#8a6d00" stroke-width="1.9" stroke-linecap="round"/><circle cx="10" cy="14" r="1.1" fill="#8a6d00"/></svg>',
  prereq: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Prerequisite"><rect x="4" y="4.5" width="12" height="13" rx="2" fill="none" stroke="#0b6bcb" stroke-width="1.6"/><path d="M7.5 4.5V3.2h5v1.3M7.4 11l2 2 3.3-3.6" fill="none" stroke="#0b6bcb" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const BADGE = { met: 'MET', notmet: 'NOT MET' };
const LEGEND = [['met', 'Met'], ['notmet', 'Not met'], ['inprogress', 'Met (with classes in-progress)'], ['nearly', 'Nearly met - see advisor'], ['prereq', 'Prerequisite']];

function ring(pct, label) {
  const r = 31; const c = 2 * Math.PI * r;
  const v = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  return `<div class="ud-ringbox"><svg viewBox="0 0 72 72" class="ud-ring" role="img" aria-label="${esc(label)} ${pct == null ? 'unknown' : `${v} percent`}">
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="#ececec" stroke-width="3"/>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="#a7a8a9" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 36 36)"/>
      <text x="36" y="41" text-anchor="middle" fill="#5f6368" font-size="15">${pct == null ? '–' : `${v}%`}</text></svg><span>${esc(label)}</span></div>`;
}

export function renderDegree(el, { data }) {
  const h = data.header;
  const cum = cumulative(data);
  const reqPct = data.rings.requirements ?? requirementsPercent(data);
  const credPct = data.rings.credits ?? creditsPercent(data);
  const instGpa = data.officialGpa.institutional ?? cum.gpa;
  const pairs = (list) => list.map(([k, l]) => `<span class="ud-pair"><b>${esc(l)}</b> ${esc(k === 'combinedGpa' ? (h.combinedGpa || (cum.gpa == null ? '' : cum.gpa.toFixed(2))) : h[k])}</span>`).join('');

  const courseLine = (r) => {
    const list = coursesFor(r, data).filter(Boolean);
    const lines = list.map((c) => `${esc([c.subject, c.number].filter(Boolean).join(' '))} · ${esc(c.title)} · ${esc(c.final || (c.termStatus === 'inprogress' ? 'in progress' : 'planned'))} · ${esc(c.term)} · ${esc(c.credits)} credits`);
    if (r.note) lines.push(esc(r.note));
    return lines.length ? `<div class="ud-course">${lines.join('<br>')}</div>` : '';
  };
  const rowHTML = (r) => {
    const st = rowState(r, data);
    if (st === 'none') { // a heading line: no icon (its note, if any, opens like a course line)
      return r.note ? `<li class="ud-row ud-row--head has-course" tabindex="0" role="button" aria-expanded="false"><span class="ud-label">${esc(r.label)}</span><div class="ud-course">${esc(r.note)}</div></li>` : `<li class="ud-row ud-row--head"><span class="ud-label">${esc(r.label)}</span></li>`;
    }
    const open = coursesFor(r, data).some(Boolean) || r.note;
    return `<li class="ud-row${open ? ' has-course' : ''}" ${open ? 'tabindex="0" role="button" aria-expanded="false"' : ''}>${ICON[st] || ICON.notmet}<span class="ud-label">${esc(r.label)}</span>${courseLine(r)}</li>`;
  };
  const classBlock = (r) => `<div class="ud-class"><dl>
      <dt>Course</dt><dd>${esc(r.code)}</dd><dt>Title</dt><dd>${esc(r.title)}</dd><dt>Grade</dt><dd>${esc(r.grade)}</dd>
      <dt>Credits</dt><dd>${esc(r.credits ?? '')}</dd><dt>Term</dt><dd>${esc(r.term)}</dd><dt>Repeated</dt><dd>${r.repeated ? '(R)' : ''}</dd></dl>
      ${r.satisfiedBy ? `<p class="ud-sat"><b>Satisfied by:</b> ${esc(r.satisfiedBy)}</p>` : ''}</div>`;
  const sectionHTML = (s) => {
    if (s.kind === 'classes') {
      return `<section class="ud-sec"><h2>${esc(s.title)}</h2>
        <div class="ud-meta"><span>Credits applied: ${sectionCredits(s, data)}</span><span>Classes applied: ${sectionClasses(s)}</span></div>
        ${s.rows.map(classBlock).join('')}</section>`;
    }
    const st = sectionState(s, data);
    const first = [s.creditsRequired != null && `<span>Credits required: ${esc(s.creditsRequired)}</span>`, `<span>Catalog term: ${esc(s.catalogTerm)}</span>`].filter(Boolean);
    const gpa = sectionGpa(s, data);
    const second = [s.creditsRequired != null && `<span>Credits applied: ${sectionCredits(s, data)}</span>`, gpa != null && `<span>GPA: ${Number(gpa).toFixed(2)}</span>`].filter(Boolean);
    return `<section class="ud-sec"><h2>${esc(s.title)}</h2><span class="ud-badge ud-badge--${st}">${BADGE[st]}</span>
      ${s.catalogTerm || s.creditsRequired != null || gpa != null ? `<div class="ud-meta">${first.join('')}${second.join('')}</div>` : ''}
      ${s.note ? `<p class="ud-note">${esc(s.note)}</p>` : ''}
      ${s.rows.length ? `<ul class="ud-rows">${s.rows.map(rowHTML).join('')}</ul>` : ''}</section>`;
  };

  el.innerHTML = `
  <div class="ud">
    <div class="ud-top"><h1>Degree Evaluation</h1>
      <div class="ud-tools"><button type="button" data-print aria-label="Print"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="#333" stroke-width="1.8" stroke-linejoin="round"/></svg></button>
        <button type="button" aria-label="Email"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 6h18v12H3zM3 7l9 7 9-7" fill="none" stroke="#333" stroke-width="1.8" stroke-linejoin="round"/></svg></button>
        <button type="button" aria-label="More"><svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8" fill="#333"/><circle cx="12" cy="12" r="1.8" fill="#333"/><circle cx="12" cy="19" r="1.8" fill="#333"/></svg></button></div></div>
    <div class="ud-card">
      <div class="ud-fields">${[['studentId', 'Student ID'], ['name', 'Name'], ['program', 'Program']].map(([k, l]) => `<div class="ud-field"><small>${esc(l)}</small><span>${esc(h[k])}</span></div>`).join('')}</div>
      <div class="ud-lines">
        <div>${pairs([['level', 'Level'], ['classification', 'Classification'], ['major', 'Major'], ['degree', 'Degree'], ['college', 'College']])}</div>
        <div>${pairs([['combinedGpa', 'Combined Transfer & Institutional Undergraduate GPA'], ['advisor', 'Assigned Primary Advisor'], ['standing', 'Academic Standing'], ['cohort', 'Cohort']])}</div>
        <div>${pairs([['cohortTerm', 'Cohort Term'], ['gradDeadline', 'Graduation Deadline'], ['matriculationTerm', 'Matriculation Term'], ['athlete', 'Athlete'], ['honors', 'Honors'], ['international', 'International']])}</div>
      </div>
    </div>
    <div class="ud-tabs" role="tablist"><button type="button" role="tab" class="is-on" data-tab="academic" aria-selected="true">Academic</button><button type="button" role="tab" data-tab="whatif" aria-selected="false">What-If</button></div>
    <div class="ud-panel">
      <label class="ud-format"><small>Format</small><select aria-label="Format"><option>Student View</option></select></label>
      <div class="ud-prog"><h3>Degree progress</h3><div class="ud-rings">${ring(reqPct, 'Requirements')}${ring(credPct, 'Credits')}
        <div class="ud-gpa"><small>Institutional GPA</small><b>${instGpa == null ? '–' : Number(instGpa).toFixed(2)}</b></div></div></div>
    </div>
    <div class="ud-whatif" hidden><p>What-If is not set up yet. For month-by-month GPA planning use Edit → Prospective grades.</p></div>
    <div class="ud-audit" id="ud-audit">
      ${data.auditDate ? `<p class="ud-auditdate"><b>Audit date</b> ${esc(data.auditDate)}</p>` : ''}
      ${data.requirements.map(sectionHTML).join('') || '<p class="ud-empty">No requirement blocks yet. Add them under Edit → Degree Works.</p>'}
      <section class="ud-legend"><h3>Legend</h3><ul>${LEGEND.map(([k, l]) => `<li>${ICON[k]}<span>${esc(l)}</span></li>`).join('')}<li><b>@</b><span>Any course number</span></li><li><b>(R)</b><span>Repeated class</span></li></ul></section>
      <section class="ud-disclaimer"><h3>Disclaimer</h3><p>You are encouraged to use this degree evaluation as a guide when planning your progress toward completion of the above requirements. Contact your academic advisor for assistance in interpreting this evaluation or regarding your official degree/certificate completion status. This degree evaluation is not your academic transcript and it is not official notification of completion of degree or certificate requirements. Please contact the Registrar's Office to obtain a copy of your official academic transcript.</p></section>
    </div>
  </div>`;

  el.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      $$('.ud-tabs button', el).forEach((b) => { const on = b === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
      const what = tab.dataset.tab === 'whatif';
      $('.ud-whatif', el).hidden = !what;
      $('.ud-panel', el).hidden = what;
      $('#ud-audit', el).hidden = what;
      return;
    }
    if (e.target.closest('[data-print]')) { window.print(); return; }
    const row = e.target.closest('.ud-row.has-course');
    if (row) { const open = row.classList.toggle('is-open'); row.setAttribute('aria-expanded', String(open)); }
  });
  el.addEventListener('keydown', (e) => { const row = e.target.closest?.('.ud-row.has-course'); if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); } });
}
