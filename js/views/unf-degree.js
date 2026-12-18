// Degree Works "Degree Evaluation" look-alike, Student View (School plan 3.2). Format: docs/plans/school-views-spec.md section 2.
// Read-only: typed in under Edit. Rows that follow a transcript course show its state; click a row to see the course.
import { creditsPercent, requirementsPercent, cumulative } from './../unf-gpa.js';
import { rowState, rowCredits, rowCodes, sectionState, sectionCredits, sectionClasses, sectionGpa, coursesFor } from './../unf-dw.js';
import { esc, $, $$ } from '../ui.js';

const ICON = {
  met: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Met"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#00804d" stroke-width="1.6"/><path d="m6 10.3 2.7 2.7L14 7.5" fill="none" stroke="#00804d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  notmet: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Not met"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#d42828" stroke-width="1.6"/></svg>',
  inprogress: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Met (with classes in-progress)"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#0b6bcb" stroke-width="1.6"/><path d="M10 4.6a5.4 5.4 0 0 0 0 10.8z" fill="#0b6bcb"/></svg>',
  nearly: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Nearly met - see advisor"><circle cx="10" cy="10" r="8.2" fill="none" stroke="#8a6d00" stroke-width="1.6"/><path d="M10 5.6v5.6" stroke="#8a6d00" stroke-width="1.9" stroke-linecap="round"/><circle cx="10" cy="14" r="1.1" fill="#8a6d00"/></svg>',
  prereq: '<svg class="ud-ic" viewBox="0 0 20 20" aria-label="Prerequisite"><rect x="4" y="4.5" width="12" height="13" rx="2" fill="none" stroke="#0b6bcb" stroke-width="1.6"/><path d="M7.5 4.5V3.2h5v1.3M7.4 11l2 2 3.3-3.6" fill="none" stroke="#0b6bcb" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const BADGE = { met: 'MET', notmet: 'NOT MET', inprogress: 'IN-PROGRESS' };
const CHEV = '<svg class="ud-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="#555" stroke-width="1.8"/></svg>';
const LEGEND = [['met', 'Met'], ['notmet', 'Not met'], ['inprogress', 'Met (with classes in-progress)'], ['nearly', 'Nearly met - see advisor'], ['prereq', 'Prerequisite']];

function ring(pct, label) {
  const r = 31; const c = 2 * Math.PI * r;
  const v = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  return `<div class="ud-ringbox"><svg viewBox="0 0 72 72" class="ud-ring" role="img" aria-label="${esc(label)} ${pct == null ? 'unknown' : `${v} percent`}">
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="#ececec" stroke-width="3"/>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="#a7a8a9" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 36 36)"/>
      <text x="36" y="41" text-anchor="middle" fill="#5f6368" font-size="15">${pct == null ? '–' : `${v}%`}</text></svg><span>${esc(label)}</span></div>`;
}

const MENU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" stroke="#333" stroke-width="2"/></svg>';
const USER = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="#555" stroke-width="1.6"/><circle cx="12" cy="9.5" r="3.6" fill="#555"/><path d="M5.5 19c1.4-3 3.8-4.4 6.5-4.4s5.1 1.4 6.5 4.4" fill="#555"/></svg>';
/** "Sibanyoni, Thami (Blessing) Blessing" → "Sibanyoni, Thami" (Degree Works' top bar). */
const shortName = (n) => { const [last, rest = ''] = String(n || '').split(','); return rest ? `${last.trim()}, ${rest.trim().split(/\s+/)[0]}` : last.trim(); };
/** Degree Works' dashboard bar: UNF block, DEGREE EVALUATION / PLANS / LINKS, the user, the menu. */
export const dwNav = (h, on) => `<nav class="ud-nav"><span class="ud-logo">UNF</span>
  <a href="#/v/unf"${on === 'eval' ? ' class="on"' : ''}>DEGREE EVALUATION</a><a href="#/v/unf/plans"${on === 'plans' ? ' class="on"' : ''}>PLANS</a><span>LINKS</span>
  <span class="ud-who">${USER}${esc(shortName(h.name))}</span><span class="ud-menu">${MENU}</span></nav>`;
const DW_FOOT = '<footer class="ud-foot">Ellucian Degree Works · © Copyright 1995-2024 Ellucian Company L.P. and its affiliates</footer>';
const studentCard = (h, pairs) => `<div class="ud-card">
      <div class="ud-fields">${[['studentId', 'Student ID'], ['name', 'Name'], ['program', 'Program']].map(([k, l]) => `<div class="ud-field"><small>${esc(l)}</small><span>${esc(k === 'name' ? shortName(h[k]) : h[k])}</span></div>`).join('')}</div>
      <div class="ud-lines">
        <div>${pairs([['level', 'Level'], ['classification', 'Classification'], ['major', 'Major'], ['degree', 'Degree'], ['college', 'College']])}</div>
        <div>${pairs([['combinedGpa', 'Combined Transfer & Institutional Undergraduate GPA'], ['advisor', 'Assigned Primary Advisor'], ['standing', 'Academic Standing'], ['cohort', 'Cohort']])}</div>
        <div>${pairs([['cohortTerm', 'Cohort Term'], ['gradDeadline', 'Graduation Deadline'], ['matriculationTerm', 'Matriculation Term'], ['athlete', 'Athlete'], ['honors', 'Honors'], ['international', 'International']])}</div>
      </div>
    </div>`;

/** Degree Works → Plans (#/v/unf/plans): the student card and the Plan List (data.plans, typed under Edit later; empty = none yet). */
export function renderPlans(el, { data }) {
  const h = data.header;
  const cum = cumulative(data);
  const pairs = (list) => list.map(([k, l]) => `<span class="ud-pair"><b>${esc(l)}</b> ${esc(k === 'combinedGpa' ? (h.combinedGpa || (cum.gpa == null ? '' : cum.gpa.toFixed(2))) : h[k])}</span>`).join('');
  const plans = Array.isArray(data.plans) ? data.plans : [];
  el.innerHTML = `${dwNav(h, 'plans')}<div class="ud">
    <div class="ud-top"><h1>Plans</h1><div class="ud-tools"><button type="button" aria-label="Email"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 6h18v12H3zM3 7l9 7 9-7" fill="none" stroke="#333" stroke-width="1.8" stroke-linejoin="round"/></svg></button>
      <button type="button" aria-label="More"><svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8" fill="#333"/><circle cx="12" cy="12" r="1.8" fill="#333"/><circle cx="12" cy="19" r="1.8" fill="#333"/></svg></button></div></div>
    ${studentCard(h, pairs)}
    <section class="ud-plans"><div class="ud-ph"><h2>Plan List</h2><span class="ud-new">NEW PLAN</span></div>
      <table class="ud-pt"><thead><tr><th>Description</th><th>Active</th><th>Modified ↓</th><th>Who</th><th>Program</th><th>Level</th><th>Status</th></tr></thead><tbody>
      ${plans.map((p) => `<tr><td><u>${esc(p.description || '')}</u></td><td>${esc(p.active || '')}</td><td>${esc(p.modified || '')}</td><td>${esc(p.who || '')}</td><td>${esc(p.program || '')}</td><td>${esc(p.level || 'UG')}</td><td>${esc(p.status || '')}</td></tr>`).join('')
        || '<tr><td colspan="7" class="ud-none">No plans yet.</td></tr>'}</tbody></table>
      <div class="ud-pager"><span>Total results: ${plans.length}</span><span class="ud-pg">Page <b>1</b> of 1</span></div></section>
    </div>${DW_FOOT}`;
}

export function renderDegree(el, { data }) {
  const h = data.header;
  const cum = cumulative(data);
  const reqPct = data.rings.requirements ?? requirementsPercent(data);
  const credPct = data.rings.credits ?? creditsPercent(data);
  const instGpa = data.officialGpa.institutional ?? cum.gpa;
  const pairs = (list) => list.map(([k, l]) => `<span class="ud-pair"><b>${esc(l)}</b> ${esc(k === 'combinedGpa' ? (h.combinedGpa || (cum.gpa == null ? '' : cum.gpa.toFixed(2))) : h[k])}</span>`).join('');

  // Degree Works 2024 look (notes-ref/SChool/mywings/degree works *.png): each block is a card that opens; open, its rows are a table
  // Course | Title | Grade | Credits | Term, with "Still needed:" for a missing class and "Satisfied by:" under a substituted one.
  const code = (c) => [c.subject, c.number].filter(Boolean).join(' ');
  const gradeOf = (c) => c.final || (c.termStatus === 'inprogress' || c.termStatus === 'planned' ? 'IP' : '');
  const credOf = (c) => (c.final ? esc(c.credits ?? '') : `(${esc(c.credits ?? '')})`);
  const cells = (c) => `<td>${esc(code(c))}</td><td>${esc(c.title)}</td><td class="ud-g">${esc(gradeOf(c))}</td><td>${credOf(c)}</td><td>${esc(c.term)}</td>`;
  const rowHTML = (r, child) => {
    const st = rowState(r, data);
    const icon = st === 'none' ? '' : (ICON[st] || ICON.notmet);
    const lab = `<td class="ud-l${child ? ' ud-l--in' : ''}"><span>${icon}<span>${esc(r.label)}</span></span></td>`;
    const list = coursesFor(r, data);
    const found = list.filter(Boolean);
    const out = [];
    if (found.length) {
      found.forEach((c, i) => out.push(`<tr>${i ? '<td></td>' : lab}${cells(c)}</tr>`));
      const missing = rowCodes(r).filter((k, i) => !list[i]);
      if (missing.length && st !== 'met') out.push(`<tr><td></td><td class="ud-sn">Still needed:</td><td colspan="4" class="ud-snt">${missing.map((k) => `<b>1</b> Class in <u>${esc(k)}</u>`).join(' or ')}</td></tr>`);
    } else if (st === 'notmet' && rowCodes(r).length) {
      out.push(`<tr>${lab}<td class="ud-sn">Still needed:</td><td colspan="4" class="ud-snt">${rowCodes(r).map((k) => `<b>1</b> Class in <u>${esc(k)}</u>`).join(' or ')}</td></tr>`);
    } else {
      out.push(`<tr>${lab}<td colspan="5" class="ud-txt">${esc(r.note || '')}</td></tr>`);
      return out.join('');
    }
    if (r.note) out.push(`<tr><td></td><td colspan="5" class="ud-txt">${esc(r.note)}</td></tr>`);
    return out.join('');
  };
  const HEAD = '<thead><tr><th></th><th>Course</th><th>Title</th><th>Grade</th><th>Credits</th><th>Term</th></tr></thead>';
  const meta = (pairs) => `<div class="ud-meta">${pairs.filter(Boolean).map(([k, v]) => `<span>${k}: <b>${esc(v)}</b></span>`).join('')}</div>`;
  const sectionHTML = (s, i) => {
    if (s.kind === 'classes') {
      return `<section class="ud-sec" data-sec="${i}"><button type="button" class="ud-sh" aria-expanded="false"><h2>${esc(s.title)}</h2>${CHEV}</button>
        ${meta([['Credits applied', sectionCredits(s, data)], ['Classes applied', sectionClasses(s)]])}
        <div class="ud-body"><table class="ud-t ud-t--cls"><thead><tr><th>Course</th><th>Title</th><th>Grade</th><th>Credits</th><th>Term</th></tr></thead><tbody>
        ${s.rows.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.title)}</td><td class="ud-g">${esc(r.grade)}</td><td>${esc(r.credits ?? '')}</td><td>${esc(r.term)}</td></tr>
          ${r.satisfiedBy ? `<tr class="ud-sat"><td></td><td colspan="4"><b>Satisfied by:</b> ${esc(r.satisfiedBy)}</td></tr>` : ''}`).join('')}</tbody></table></div></section>`;
    }
    const st = sectionState(s, data);
    const gpa = sectionGpa(s, data);
    return `<section class="ud-sec" data-sec="${i}"><button type="button" class="ud-sh" aria-expanded="false"><h2>${esc(s.title)}<span class="ud-badge ud-badge--${st}">${BADGE[st]}</span></h2>${CHEV}</button>
      ${meta([s.creditsRequired != null && ['Credits required', s.creditsRequired], s.creditsRequired != null && ['Credits applied', sectionCredits(s, data)],
        ['Catalog term', s.catalogTerm || data.header.cohortTerm || ''], ['GPA', gpa != null ? Number(gpa).toFixed(2) : '0.00']])}
      <div class="ud-body">${s.note ? `<p class="ud-note">${esc(s.note)}</p>` : ''}
      ${s.rows.length ? `<table class="ud-t">${HEAD}<tbody>${s.rows.map((r) => rowHTML(r)).join('')}</tbody></table>` : ''}</div></section>`;
  };

  el.innerHTML = `${dwNav(h, 'eval')}
  <div class="ud">
    <div class="ud-top"><h1>Degree Evaluation</h1>
      <div class="ud-tools"><button type="button" data-print aria-label="Print"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="#333" stroke-width="1.8" stroke-linejoin="round"/></svg></button>
        <button type="button" aria-label="Email"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 6h18v12H3zM3 7l9 7 9-7" fill="none" stroke="#333" stroke-width="1.8" stroke-linejoin="round"/></svg></button>
        <button type="button" aria-label="More"><svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8" fill="#333"/><circle cx="12" cy="12" r="1.8" fill="#333"/><circle cx="12" cy="19" r="1.8" fill="#333"/></svg></button></div></div>
    ${studentCard(h, pairs)}
    <div class="ud-tabs" role="tablist"><button type="button" role="tab" class="is-on" data-tab="academic" aria-selected="true">Academic</button><button type="button" role="tab" data-tab="whatif" aria-selected="false">What-If</button></div>
    <div class="ud-panel">
      <label class="ud-format"><small>Format</small><select aria-label="Format"><option>Student View</option></select></label>
      <div class="ud-prog"><h3>Degree progress</h3><div class="ud-rings">${ring(reqPct, 'Requirements')}${ring(credPct, 'Credits')}
        <div class="ud-gpa"><small>Institutional GPA</small><b>${instGpa == null ? '–' : Number(instGpa).toFixed(2)}</b></div></div></div>
    </div>
    <div class="ud-whatif" hidden><p>What-If is not set up yet. For month-by-month GPA planning use Edit → Prospective grades.</p></div>
    <div class="ud-audit" id="ud-audit">
      <div class="ud-auditbar">${data.auditDate ? `<p class="ud-auditdate"><b>Audit date</b> ${esc(data.auditDate)}</p>` : '<span></span>'}<button type="button" class="ud-all" data-all>Expand all ${CHEV}</button></div>
      ${data.requirements.map(sectionHTML).join('') || '<p class="ud-empty">No requirement blocks yet. Add them under Edit → Degree Works.</p>'}
      <section class="ud-legend"><h3>Legend</h3><ul>${LEGEND.map(([k, l]) => `<li>${ICON[k]}<span>${esc(l)}</span></li>`).join('')}<li><b>@</b><span>Any course number</span></li><li><b>(R)</b><span>Repeated class</span></li></ul></section>
      <section class="ud-disclaimer"><h3>Disclaimer</h3><p>You are encouraged to use this degree evaluation as a guide when planning your progress toward completion of the above requirements. Contact your academic advisor for assistance in interpreting this evaluation or regarding your official degree/certificate completion status. This degree evaluation is not your academic transcript and it is not official notification of completion of degree or certificate requirements. Please contact the Registrar's Office to obtain a copy of your official academic transcript.</p></section>
    </div>
  </div>${DW_FOOT}`;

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
    const setOpen = (sec, open) => { sec.classList.toggle('is-open', open); sec.querySelector('.ud-sh')?.setAttribute('aria-expanded', String(open)); };
    const allBtn = $('[data-all]', el);
    const syncAll = () => { const any = $$('.ud-sec.is-open', el).length; allBtn.firstChild.textContent = any ? 'Collapse all ' : 'Expand all '; allBtn.classList.toggle('is-up', !!any); };
    if (e.target.closest('[data-all]')) { const open = !$$('.ud-sec.is-open', el).length; $$('.ud-sec', el).forEach((x) => setOpen(x, open)); syncAll(); return; }
    const head = e.target.closest('.ud-sh');
    if (head) { const sec = head.closest('.ud-sec'); setOpen(sec, !sec.classList.contains('is-open')); syncAll(); }
  });
}
