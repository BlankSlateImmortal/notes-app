// UNF "View Grades" look-alike (School plan 3.1). Opens with nothing picked: term + level first (like the Academic Transcript). Format: docs/plans/school-views-spec.md section 1. Read-only: the data is typed in under Edit.
import { allCourses, subjectCell, termsNewestFirst, termStartOf } from '../unf.js';
import { courseNumbers, cumulative, termSummary, normGrade, supersededIds, policyOf } from '../unf-gpa.js';
import { esc, $, $$ } from '../ui.js';

const COLS = [
  ['subject', 'Subject'], ['title', 'Course Title'], ['campus', 'Campus'], ['midterm', 'Midterm Grade'], ['final', 'Final Grade'],
  ['attempted', 'Attempted Hours'], ['earned', 'Earned Hours'], ['gpaHours', 'GPA Hours'], ['qualityPoints', 'Quality Points'], ['crn', 'CRN'], ['term', 'Term'],
];
const f3 = (n) => (n == null ? '' : Number(n).toFixed(3));
const f2 = (n) => (n == null ? '' : Number(n).toFixed(2));
const gp = (n) => (n == null ? '-' : Number(n).toFixed(2));
const SORT = '<svg class="ug-sort" viewBox="0 0 6 9" aria-hidden="true"><path d="M3 0l2.6 3.3H.4zM3 9L.4 5.7h5.2z"/></svg>';

export function renderGrades(el, { data }) {
  const header = data.header;
  // View Grades prints the name as "First Middle Last Suffix"; Degree Works prints "Last, First (Preferred) Middle"
  const shownName = header.gradesName || header.name;
  const cum = cumulative(data);
  const shown = (v, calc) => (v != null && v !== '' ? Number(v) : calc);
  const institutional = shown(data.officialGpa.institutional, cum.gpa);
  const transfer = shown(data.officialGpa.transfer, 0);
  const overall = shown(data.officialGpa.overall, cum.gpa);

  // newest term first, courses in the order they were entered (as View Grades lists them)
  // a forgiven attempt stays on the list (transcript style) but prints 0 GPA hours and points, as UNF does after the repeat posts
  const sup = supersededIds(allCourses(data), policyOf(data));
  const numbers = (c) => { const n = courseNumbers(c); return sup.has(c.id) && n.attempted != null ? { ...n, earned: 0, gpaHours: 0, qualityPoints: 0 } : n; };
  // a planned term stays off this page until it begins (UNF only lists terms you are in); the schedule still shows it
  const today = new Date().toISOString().slice(0, 10);
  const shownTerm = (t) => t.status !== 'planned' || (termStartOf(t.name) && termStartOf(t.name) <= today);
  const listedTerms = new Set(data.terms.filter(shownTerm).map((t) => t.id));
  const rows = allCourses(data).filter((c) => listedTerms.has(c.termId)).map((c) => ({ c, n: numbers(c), term: c.term }));
  const terms = termsNewestFirst(data.terms.filter(shownTerm)).map((t) => t.name);
  // Like the Academic Transcript, the page opens with nothing picked: choose a term (or All Terms) and the level, then the GPA
  // Summary, Primary Curriculum and Course Work show. '' = All Terms once picked.
  let termFilter = '';
  let termPicked = false;
  let levelPicked = false;
  let query = '';
  let sortKey = null;
  let sortDir = 1;

  const cell = (r, k) => {
    const { c, n } = r;
    switch (k) {
      case 'subject': return subjectCell(c);
      case 'title': return `<a class="ug-link">${esc(c.title)}</a>`;
      case 'campus': return esc(c.campus);
      case 'midterm': return esc(c.midterm);
      case 'final': { const g = normGrade(c.final); return g ? `<span class="ug-grade${g.length > 1 ? ` ug-grade--wide ug-grade--${g === 'NG' ? 'NG' : 'x'}` : ''}">${esc(g)}</span>` : ''; }
      case 'attempted': return f3(n.attempted ?? (c.termStatus !== 'completed' ? Number(c.credits) || null : null));
      case 'earned': return f3(n.earned);
      case 'gpaHours': return f3(n.gpaHours);
      case 'qualityPoints': return f2(n.qualityPoints);
      case 'crn': return c.crn ? `<a class="ug-link">${esc(c.crn)}</a>` : '';
      case 'term': return esc(r.term);
      default: return '';
    }
  };
  const sortVal = (r, k) => {
    const { c, n } = r;
    const v = { subject: subjectCell(c), title: c.title, campus: c.campus, midterm: c.midterm, final: c.final, attempted: n.attempted, earned: n.earned, gpaHours: n.gpaHours, qualityPoints: n.qualityPoints, crn: c.crn, term: c.term }[k];
    return v == null ? '' : v;
  };

  // GPA Summary: all terms, or the picked term's GPA with the overall GPA through that term (as UNF shows a term's summary)
  function gpaRow() {
    if (!termFilter) {
      return `<div><span class="ug-gv">-</span><small>Selected Term</small></div>
          <div><span class="ug-gv">${gp(institutional)}</span><small>Institutional</small></div>
          <div><span class="ug-gv">${gp(transfer)}</span><small>Transfer</small></div>
          <div><span class="ug-gv">${gp(overall)}</span><small>Overall</small></div>`;
    }
    const t = data.terms.find((x) => x.name === termFilter);
    const ts = t ? termSummary(data, t) : null;
    const through = cumulative(data, { through: termFilter });
    // the term's own GPA in the first box, then the GPAs as they stood at the end of that term
    return `<div><span class="ug-gv">${gp(ts?.gpa)}</span><small>Selected Term</small></div>
          <div><span class="ug-gv">${gp(through.gpa)}</span><small>Institutional</small></div>
          <div><span class="ug-gv">${gp(transfer)}</span><small>Transfer</small></div>
          <div><span class="ug-gv">${gp(through.gpa)}</span><small>Overall</small></div>`;
  }

  function visible() {
    let list = rows.filter((r) => (!termFilter || r.term === termFilter));
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((r) => `${r.c.title} ${r.c.subject} ${r.c.number} ${subjectCell(r.c)}`.toLowerCase().includes(q));
    if (sortKey) list = [...list].sort((a, b) => { const x = sortVal(a, sortKey); const y = sortVal(b, sortKey); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sortDir; });
    return list;
  }
  // one term picked: no Term column (as UNF shows it)
  const cols = () => COLS.filter(([k]) => k !== 'term' || !termFilter);
  const headHTML = () => `<tr>${cols().map(([k, l]) => `<th class="ugc-${k}" data-sort="${k}" tabindex="0" role="columnheader" aria-sort="${k === sortKey ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'}">${esc(l)}${SORT}</th>`).join('')}</tr>`;
  const bodyHTML = () => visible().map((r) => `<tr>${cols().map(([k]) => `<td class="ugc-${k}">${cell(r, k)}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${cols().length}" class="ug-none">No courses${rows.length ? ' match' : ' yet. Add them under Edit'}.</td></tr>`;

  el.innerHTML = `
  <div class="ug">
    <div class="ug-topbar"><span class="ug-logo"><b>UNF</b><i></i><span>Student</span></span><span class="ug-user"><svg class="ug-gear" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.7 7.7 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.7a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="#fff"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" fill="#fff"/></svg>${esc(shownName)}</span></div>
    <div class="ug-crumb"><a>View Grades</a></div>
    <div class="ug-page">
      <h1 class="ug-title">Student Grades - ${esc(shownName)}${header.studentId ? ` (${esc(header.studentId)})` : ''}</h1>
      <div class="ug-filters">
        <label class="ug-dd"><select id="ug-term" aria-label="Term"><option value="" disabled selected>Select a Term</option><option value="*">All Terms</option>${terms.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
        <select class="ug-level" id="ug-level" aria-label="Level"><option value="" disabled selected>Select</option><option>Undergraduate</option></select>
      </div>
      <div id="ug-out" hidden>
      <div class="ug-cards"><section class="ug-gpa" aria-label="GPA Summary">
        <div class="ug-gpa-h"><b>GPA Summary</b><a>View Details</a></div>
        <div class="ug-gpa-row" id="ug-gpa-row">${gpaRow()}</div>
      </section>
      <section class="ug-gpa ug-cur" aria-label="Primary Curriculum">
        <div class="ug-gpa-h"><b>Primary Curriculum</b><a>View Details</a></div>
        <dl>${[['Level', header.level], ['College', header.college], ['Degree', header.degree], ['Program', header.program]].map(([k, v]) => `<dt>${k} :</dt><dd>${esc(v || '')}</dd>`).join('')}</dl>
      </section></div>
      <div class="ug-dots"><i class="on"></i><i></i></div>
      <div class="ug-work">
        <h2>Course Work</h2>
        <label class="ug-search"><input id="ug-q" type="search" placeholder="Search by Course Title or Subject Code (ALT+Y)" aria-label="Search by Course Title or Subject Code"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="#333" stroke-width="2"/><path d="m20 20-4-4" stroke="#333" stroke-width="2"/></svg></label>
      </div>
      <div class="ug-scroll"><table class="ug-table">
        <thead id="ug-head">${headHTML()}</thead>
        <tbody id="ug-body">${bodyHTML()}</tbody>
      </table></div>
      </div>
    </div>
  </div>`;

  const body = $('#ug-body', el);
  const redraw = () => { $('#ug-head', el).innerHTML = headHTML(); body.innerHTML = bodyHTML(); };
  const show = () => { $('#ug-out', el).hidden = !(termPicked && levelPicked); $('#ug-gpa-row', el).innerHTML = gpaRow(); redraw(); };
  $('#ug-term', el).addEventListener('change', (e) => { termPicked = true; termFilter = e.target.value === '*' ? '' : e.target.value; show(); });
  $('#ug-level', el).addEventListener('change', (e) => { levelPicked = !!e.target.value; show(); });
  $('#ug-q', el).addEventListener('input', (e) => { query = e.target.value; redraw(); });
  const sort = (th) => {
    const k = th.dataset.sort;
    sortDir = sortKey === k ? -sortDir : 1;
    sortKey = k;
    redraw();
  };
  el.addEventListener('click', (e) => { const th = e.target.closest('th[data-sort]'); if (th) sort(th); });
  el.addEventListener('keydown', (e) => { const th = e.target.closest?.('th[data-sort]'); if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sort(th); } });
  document.addEventListener('keydown', onAltY);
  function onAltY(e) { if (e.altKey && e.key.toLowerCase() === 'y') { e.preventDefault(); $('#ug-q', el)?.focus(); } }
  return () => document.removeEventListener('keydown', onAltY);
}
