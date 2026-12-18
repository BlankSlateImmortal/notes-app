// myWings pages behind the Student page's buttons, copied from the reference screenshots in notes-ref/SChool/mywings/
// (2026-12-18; the click-through map is notes-ref/SChool/mywings-mockup/index.html). The layouts are UNF's; every name, number
// and course is the user's own, from the School data (js/unf.js) and the private file (js/mywings.js). Nothing here is sent anywhere.
//   Student page (drawn inside js/views/mywings.js):
//     #/v/mywings/student/records       Records in the Student menu: four buttons, Student Records + Student Accounts/Cashiering
//     #/v/mywings/student/registration  the Registration tab: Registration Links, then a time ticket, status and program per term
//     #/v/mywings/student/bill          the My Bill tab: a card per charge, Total Bill, View Bill (→ the billing pages)
//   Pages of their own, at 1920 px wide, fit to the window's width and scrolling (renderPage):
//     #/v/mywings/banner                Banner Self Service: Student Services dashboard (Student Records, Accounts, Financial Aid)
//     #/v/mywings/transcript            Academic Transcript: pick Transcript Level + Type, Submit → /transcript/view
//     #/v/mywings/transcript/view       the transcript: Student Information, Transfer/Institution Credit, Totals, In Progress
//     #/v/mywings/transcript/print      the printed sheet on screen (the transcript's Print link prints it in place)
//     #/v/mywings/finaid                Financial Aid → Home: Student Requirements + General Links
//     #/v/mywings/parking(/vehicles|/permits)  UNF Parking and Transportation Services (AIMS): Account, Vehicles, Permits
import { esc } from '../ui.js';
import { FA } from '../mywings-fa.js';
import { termKey } from '../unf-terms.js';
import { courseNumbers, supersededIds, totals, cumulative, policyOf, normGrade } from '../unf-gpa.js';

const END = 60; // room under the content for the app's bottom bar
const NOT_SET = (what) => `<span class="mwx-tbd">${esc(what)} (not set yet)</span>`;
const val = (v, what) => (v ? esc(v) : NOT_SET(what));
const f3 = (n) => (n == null ? '' : Number(n).toFixed(3));
const f2 = (n) => (n == null ? '' : Number(n).toFixed(2));

/** The name UNF prints ("First Last"): the billing name, else View Grades' name, else Degree Works' "Last, First". */
export function shownName(d, unf) {
  if (d?.account?.name) return d.account.name;
  if (unf?.header?.gradesName) return unf.header.gradesName.replace(/\s+Jr\.?$/, '');
  const n = unf?.header?.name || '';
  return n.includes(',') ? n.split(',').reverse().map((x) => x.trim()).join(' ') : n;
}

// "Fall 2026" → "Spring 2027" (UNF registers the next term while one is running)
export function nextTerm(name) {
  const m = /^(Spring|Summer|Fall)\s+(\d{4})$/.exec(name || '');
  if (!m) return '';
  const y = +m[2];
  return m[1] === 'Fall' ? `Spring ${y + 1}` : m[1] === 'Spring' ? `Summer ${y}` : `Fall ${y}`;
}

const chrono = (terms) => [...terms].sort((a, b) => termKey(a.name).localeCompare(termKey(b.name)));
// the term running now: the one in progress, else the latest term on record
export const termNow = (unf) => { const t = chrono(unf?.terms || []); return (t.filter((x) => x.status === 'inprogress').pop() || t.filter((x) => x.status === 'completed').pop() || t[0])?.name || ''; };

// ───────────────────────── Student page parts (inside js/views/mywings.js) ─────────────────────────

const REC_BTNS = [['register', 'Register for Classes'], ['pay', 'Pay My Bill', '#/v/mywings/bill'], ['grades', 'View Grades', '#/v/unf-grades'], ['warn', 'View Holds']];
const REC_LEFT = [['Academic Activity'], ['Academic Transcripts', '#/v/mywings/transcript'], ['Class Schedule', '#/v/mywings/student/schedule'], ['Excess Hours Surcharge Status'],
  ['GPA Calculator'], ['Midterm Grades', '#/v/unf-grades'], ['Order Official Transcript'], ['Third-Party Proxy Management'], ['UNF Communications Sent'], ['Withdraw Courses']];
const REC_RIGHT = [['Account Detail for Term'], ['Account Information'], ['Account Summary'], ['My Tax Documents - 2024 &amp; Onward 1098-T Forms'],
  ['My Tax Documents - 2023 &amp; Prior 1098-T Forms'], ['Statement and Payment History', '#/v/mywings/bill'], ['View Bill by Term', '#/v/mywings/bill']];
const lk = ([t, href]) => (href ? `<a href="${href}">${t}</a>` : `<span>${t}</span>`);

/** Records (the Student menu's second item): replaces the Student Resources column. */
export function recordsHtml() {
  return `<div class="st-head">Records</div>
    <div class="mwr-btns">${REC_BTNS.map(([k, t, href]) => `<${href ? `a href="${href}"` : 'span'} class="mwr-btn">${FA[k]}${t}</${href ? 'a' : 'span'}>`).join('')}</div>
    <div class="mwr-cards">
      <section class="mwr-card"><h2>Student Records</h2><div class="mwr-list">${REC_LEFT.map(lk).join('')}</div></section>
      <section class="mwr-card"><h2>Student Accounts/Cashiering</h2><div class="mwr-list">${REC_RIGHT.map(lk).join('')}</div></section>
    </div>`;
}

const REG_LINKS = [['Course Registration', true], ['Academic Calendar'], ['Course Withdrawal'], ['Course Materials'], ['View Holds']];

/** The Registration tab: two terms side by side (the one running and the next), each with its time ticket, status and program. */
export function registrationHtml(d, unf) {
  const h = unf?.header || {};
  const now = termNow(unf);
  const fromFile = (d?.registration || []).filter(([t]) => t);
  const terms = fromFile.length ? fromFile.slice(0, 2) : [now, nextTerm(now)].filter(Boolean).map((t) => [t, '', '']);
  const holds = d?.holds || 0;
  const level = (h.cohort || '').split(/\s+/)[0] || '';
  const col = ([term, begin, end]) => `<div class="mwg-col">
      <h3>${esc(term)}</h3>
      <div class="mwg-box"><div class="mwg-bh">Time Ticket</div><div class="mwg-tt">${FA.ticket}<div><b>Begin</b><span>${val(begin, 'Begin')}</span><b>End</b><span>${val(end, 'End')}</span></div></div></div>
      <div class="mwg-box"><div class="mwg-bh">Status</div><ul class="mwg-ok">
        <li class="${holds ? 'no' : ''}">${holds ? FA.x : FA.check}${holds ? `You have ${holds} Hold${holds > 1 ? 's' : ''} which may prevent registration` : 'You have no Holds which prevent registration'}</li>
        <li>${FA.check}Your Academic Standing permits registration</li><li>${FA.check}Your Student Status permits registration</li></ul></div>
      <div class="mwg-box mwg-prog">${[['Program', h.program], ['Level', level], ['Admit Term', h.matriculationTerm], ['College', h.college], ['Degree', h.degree], ['Major', h.major], ['Concentration', '']]
        .map(([k, v], i) => `<div${i ? '' : ' class="first"'}><span>${k}</span><b>${esc(v || '')}</b></div>`).join('')}</div>
    </div>`;
  return `<section class="st-body mwg">
    <div class="mwg-h">Registration Links</div>
    <div class="mwg-links">${REG_LINKS.map(([t, on]) => `<span class="${on ? 'on' : ''}">${t}</span>`).join('')}</div>
    <div class="mwg-cols">${terms.map(col).join('')}</div>
  </section>`;
}

const CARD_NAME = (label) => {
  const l = label.replace(/:$/, '').trim().toLowerCase();
  return l.startsWith('tuition') ? 'Registration Tuition' : l.startsWith('fee') ? 'Student Fees' : l.startsWith('hous') ? 'Housing' : label.replace(/:$/, '');
};

/** The My Bill tab: a card per charge (the file's billTab, else made from the home tile's rows), Total Bill, View Bill. */
export function billTabHtml(d, unf) {
  const now = termNow(unf);
  let cards = (d?.billTab || []).filter((c) => c[0]);
  if (!cards.length) {
    // the tile can list "Fees:" twice: one Student Fees card adds them up
    const by = new Map();
    for (const [l, v] of d?.bill?.rows || []) {
      const n = CARD_NAME(l); const amt = Number(String(v).replace(/[^0-9.-]/g, '')) || 0;
      by.set(n, (by.get(n) || 0) + amt);
    }
    cards = [...by].map(([n, amt]) => [n, nextTerm(now) || now, `$${amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, '']);
  }
  return `<section class="st-body mwb">
    <div class="mwb-cards">${cards.map(([t, term, amt, due]) => `<div class="mwb-card"><h3>${esc(t)}</h3><div class="mwb-box">
      <div><span>Term</span><b>${val(term, 'Term')}</b></div><div><span>Amount</span><b>${val(amt, 'Amount')}</b></div><div><span>Due Date</span><b>${val(due, 'Due date')}</b></div></div></div>`).join('')
      || '<div class="mwb-none">No charges on the bill.</div>'}</div>
    <h3 class="mwb-th">Total Bill</h3>
    <div class="mwb-total"><div class="mwb-amt">${esc(d?.bill?.total || '$0.00')}</div><a class="mwb-view" href="#/v/mywings/bill">View Bill</a>
      <div class="mwb-warn">${FA.warn}<span>This total does not include pending aid. View your full bill for a detailed total including pending aid and other authorizations.</span></div></div>
  </section>`;
}

// ───────────────────────── Pages of their own ─────────────────────────

const BANNER_BAR = (name) => `<header class="mwn-bar"><a class="mwn-logo" href="#/v/mywings/banner"><b>UNF</b><i></i><span>Student</span></a>
  <span class="mwn-r"><span class="mwn-gear">${FA.gear}</span><span class="mwn-av">${FA.avatar}</span><span class="mwn-name">${esc(name)}</span></span></header>`;

function bannerHtml(name) {
  const tile = (k, t, href) => `<${href ? `a href="${href}"` : 'span'} class="mwn-tile">${FA[k]}<b>${t}</b></${href ? 'a' : 'span'}>`;
  const ul = (list, cls = '') => `<ul class="${cls}">${list.map(lk).map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return `${BANNER_BAR(name)}
  <main class="mwn-wrap">
    <h1>Student Services</h1>
    <div class="mwn-hello">Hello ${esc(name)},</div>
    <nav class="mwn-tiles">${tile('register', 'Register for Classes')}${tile('pay', 'Pay My Bill', '#/v/mywings/bill')}${tile('grades', 'View Grades', '#/v/unf-grades')}${tile('warn', 'View Holds')}</nav>
    <div class="mwn-cards">
      <section class="mwn-card rec"><h2>Student Records</h2><p>If you have any questions, please visit <u>One-Stop Student Services</u>.</p>
        <div class="mwn-cols">${ul([['Academic Activity'], ['Academic Transcripts', '#/v/mywings/transcript'], ['Campus Alert System'], ['Department Schedule'], ['GPA Calculator'],
          ['Graduation Application'], ['Graduation App - AA Only'], ['Instructional Satisfaction Questionnaire (ISQ)'], ['Modify Personal Information'], ['My Physical Location']])}
        ${ul([['Third-Party Proxy Management'], ['Reverse Transfer - Student Opt-in/Opt-out'], ['Social Security Number Validation'], ['Student Online Forms'], ['UNF Communications Sent'],
          ['View Application to Graduate'], ['View Grades', '#/v/unf-grades'], ['View Holds'], ['Withdraw Courses']], 'short')}</div></section>
      <section class="mwn-card acc"><h2>Student Accounts</h2><p>If you have any questions, please email <u>Controller's Office</u>.</p>
        <div class="mwn-cols">${ul([['Account Detail for Term'], ['Account Information'], ['Account Summary'], ['Financial Aid Authorization of Non-Allowable Charges'],
          ['My Tax Documents - 2023 &amp; Prior 1098-T Forms'], ['My Tax Documents - 2024 &amp; Onward 1098-T Forms'], ['Statement and Payment History', '#/v/mywings/bill'],
          ['View Bill By Term', '#/v/mywings/bill'], ['View Florida Pre-Paid Contract Status']], 'short')}</div></section>
    </div>
    <section class="mwn-card rec mwn-fa"><h2>Financial Aid</h2><p>If you have any questions, please visit <u>One-Stop Student Services</u>.</p>
      <div class="mwn-cols">${ul([['Bookstore Authorizations'], ['Financial Aid', '#/v/mywings/finaid'], ['Financial Aid Document Upload'], ['Financial Aid Exception Appeals']], 'one')}</div></section>
  </main>
  <footer class="mwn-ft">© 2013-2026 Ellucian Company L.P. and its affiliates. All rights reserved.</footer>`;
}

// ── Academic Transcript ──
const CAMPUS = { MC: 'Main Campus-UNF', DL: 'Distance Learning', HY: 'Hybrid - On Campus/Online', HB: 'Hybrid - On Campus/Online' };
const campus = (c) => CAMPUS[(c || '').trim().toUpperCase()] || c || '';
const TABS = [['info', 'Student Information'], ['transfer', 'Transfer Credit'], ['inst', 'Institution Credit'], ['totals', 'Transcript Totals'], ['progress', 'Course(s) in Progress']];

/** Everything the transcript prints, worked out once (both the page and the printed sheet use it). */
export function transcriptModel(d, unf) {
  const h = unf.header || {};
  const policy = policyOf(unf);
  const flat = unf.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name })));
  const sup = supersededIds(flat, policy);
  const graded = chrono(unf.terms).filter((t) => t.courses.some((c) => normGrade(c.final)));
  const periods = graded.map((t) => {
    const rows = t.courses.filter((c) => normGrade(c.final)).map((c) => {
      const n = courseNumbers(c);
      const out = sup.has(c.id) ? { ...n, earned: 0, gpaHours: 0, qualityPoints: 0 } : n;
      return { c, n: out, r: sup.has(c.id) ? 'E' : flat.some((x) => x.id !== c.id && sup.has(x.id) && `${x.subject}${x.number}` === `${c.subject}${c.number}`) ? 'I' : '' };
    });
    return { term: t.name, rows, cur: totals(rows.map((x) => x.n)), cum: cumulative(unf, { through: t.name }) };
  });
  const inst = cumulative(unf);
  const progress = chrono(unf.terms).filter((t) => t.status !== 'completed' && t.courses.some((c) => !normGrade(c.final)))
    .map((t) => ({ term: t.name, rows: t.courses.filter((c) => !normGrade(c.final)) }));
  return {
    name: shownName(d, unf), birth: d?.student?.birthDate || '', type: d?.student?.type || '', minor: d?.student?.minor || '',
    comments: d?.student?.levelComments || '', degree: h.degree, college: h.college, major: h.major, standing: h.standing,
    periods, inst, progress,
  };
}

const totRow = (label, t) => `<tr><td>${label}</td><td>${f3(t.attempted)}</td><td>${f3(t.earned)}</td><td>${f3(t.attempted)}</td><td>${f3(t.gpaHours)}</td><td>${f2(t.qualityPoints)}</td><td>${f2(t.gpa ?? 0)}</td></tr>`;
const ctx4 = (m, standing = true) => `<div class="mwt-ctx"><div><span>College</span>${esc(m.college || '')}</div><div><span>Major</span>${esc(m.major || '')}</div>
  <div><span>Student Type</span>${esc(m.type || '')}</div>${standing ? `<div><span>Academic Standing</span>${esc(m.standing || '')}</div>` : '<div></div>'}</div>`;

function transcriptBody(m) {
  const inst = m.periods.map((p) => `<div class="mwt-per">Period : ${esc(p.term)}</div>${ctx4(m)}
    <table class="mwt-t mwt-c"><thead><tr><th>Subject</th><th>Course</th><th>Campus</th><th>Level</th><th>Title</th><th>Grade</th><th>Credit Hours</th><th>Quality Points</th><th>Start and End Dates</th><th>R</th><th>CEU Contact Hours</th></tr></thead>
    <tbody>${p.rows.map(({ c, n, r }) => `<tr><td>${esc(c.subject)}</td><td>${esc(c.number)}</td><td>${esc(campus(c.campus))}</td><td>UG</td><td>${esc(c.title)}</td><td>${esc(normGrade(c.final))}</td><td>${f3(c.credits)}</td><td>${f2(n.qualityPoints)}</td><td></td><td>${r}</td><td></td></tr>`).join('')}</tbody></table>
    <table class="mwt-t mwt-s"><thead><tr><th>Period Totals (Undergraduate)</th><th>Attempt Hours</th><th>Passed Hours</th><th>CEU Hours</th><th>GPA Hours</th><th>Quality Points</th><th>GPA</th></tr></thead>
    <tbody>${totRow('Current Period', p.cur)}${totRow('Cumulative', p.cum)}</tbody></table>`).join('<hr class="mwt-hr">');
  const zero = { attempted: 0, earned: 0, gpaHours: 0, qualityPoints: 0, gpa: 0 };
  const prog = m.progress.map((p) => `<div class="mwt-per">Term : ${esc(p.term)}</div>${ctx4(m, false)}
    <table class="mwt-t mwt-p"><thead><tr><th>Subject</th><th>Course</th><th>Campus</th><th>Level</th><th>Title</th><th>Credit Hours</th><th>Start and End Dates</th></tr></thead>
    <tbody>${p.rows.map((c) => `<tr><td>${esc(c.subject)}</td><td>${esc(c.number)}</td><td>${esc(campus(c.campus))}</td><td>UG</td><td>${esc(c.title)}</td><td>${f3(c.credits)}</td><td></td></tr>`).join('')}</tbody></table>`).join('');
  return `
    <section class="mwt-sec" id="mwt-info"><h2>Student Information</h2><div class="mwt-in">
      <div class="mwt-3"><div><span>Name</span>${esc(m.name)}</div><div><span>Birth Date</span>${val(m.birth, 'Birth date')}</div><div><span>Student Type</span>${val(m.type, 'Student type')}</div></div>
      <div class="mwt-cur">Curriculum Information</div>
      <div class="mwt-prog">Current Program : ${esc(m.degree || '')}</div>
      <div class="mwt-3"><div><span>College</span>${esc(m.college || '')}</div><div><span>Major and Department</span>${esc(m.major || '')}</div><div><span>Minor</span>${esc(m.minor || '')}</div></div>
    </div></section>
    <section class="mwt-sec" id="mwt-transfer"><h2>Transfer Credit Accepted by Institution</h2><div class="mwt-in"><div class="mwt-none">No transfer credit on this transcript.</div></div></section>
    <section class="mwt-sec" id="mwt-inst"><h2>Institution Credit</h2><div class="mwt-in">${inst || '<div class="mwt-none">No graded courses yet.</div>'}</div></section>
    <section class="mwt-sec" id="mwt-totals"><h2>Transcript Totals</h2><div class="mwt-in">
      ${m.comments ? `<div class="mwt-lc"><span>Level Comments</span>${esc(m.comments)}</div>` : ''}
      <table class="mwt-t mwt-s"><thead><tr><th>Transcript Totals - (Undergraduate)</th><th>Attempt Hours</th><th>Passed Hours</th><th>CEU Hours</th><th>GPA Hours</th><th>Quality Points</th><th>GPA</th></tr></thead>
      <tbody>${totRow('Total Institution', m.inst)}${totRow('Total Transfer', zero)}${totRow('Overall', m.inst)}</tbody></table>
    </div></section>
    <section class="mwt-sec" id="mwt-progress"><h2>Course(s) in Progress</h2><div class="mwt-in">${prog || '<div class="mwt-none">No courses in progress.</div>'}</div></section>`;
}

function transcriptHtml(name, m, view) {
  const sel = (label, v, opts, key) => `<label class="mwt-f"><b>${label}</b><span class="mwt-sel">
    <select data-k="${key}"><option value="">Select</option>${opts.map((o) => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select>${FA.down}</span></label>`;
  return `${BANNER_BAR(name)}
  <div class="mwt-crumb"><a href="#/v/mywings/banner">Student</a><i></i><a href="#/v/mywings/transcript">Academic Transcript</a></div>
  <div class="mwt-head">Academic Transcript</div>
  <form class="mwt-form" id="mwt-form">${sel('Transcript Level', view ? 'Undergraduate' : '', ['Undergraduate'], 'level')}${sel('Transcript Type', view ? 'Internal' : '', ['Internal'], 'type')}
    <button type="submit" id="mwt-go"${view ? '' : ' disabled'}>Submit</button></form>
  ${view ? `<nav class="mwt-tabs" id="mwt-tabs">${TABS.map(([k, t], i) => `<a href="#mwt-${k}" data-tab="${k}"${i ? '' : ' class="on"'}>${t}</a>`).join('')}</nav>
  <div class="mwt-out"><div class="mwt-print"><a href="#" id="mwt-printnow">${FA.print}Print</a></div>
    <div class="mwt-note">${FA.info}This is not an official transcript. Courses which are in progress may also be included on this transcript.</div>
    ${transcriptBody(m)}</div>` : ''}`;
}

// The printed sheet, laid out like UNF's printed PDF (notes-ref/SChool/mywings/unofficial transcript 1-3.png): column widths
// measured off those pages. Print on the transcript page builds it at the end of <body> just for printing (beforeprint), so the
// page itself stays put; #/v/mywings/transcript/print shows the same sheet on screen.
const PI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="10.6" y="10" width="2.8" height="8" rx=".6" fill="currentColor"/><circle cx="12" cy="6.6" r="1.6" fill="currentColor"/></svg>';
const pcols = (w) => `<colgroup>${w.map((x) => `<col style="width:${x}%">`).join('')}</colgroup>`;
const pkv = (k, v) => `<div><span>${esc(k)}</span>${esc(v || '')}</div>`;
const pTot = (label, t) => `<tr><td class="k">${label}</td><td>${f3(t.attempted)}</td><td>${f3(t.earned)}</td><td>${f3(t.attempted)}</td><td>${f3(t.gpaHours)}</td><td>${f2(t.qualityPoints)}</td><td>${f2(t.gpa ?? 0)}</td></tr>`;
const P_TOT = [14.6, 14.8, 14.8, 14.6, 14.8, 14.8, 11.6];
const pTotals = (head, rows) => `<table class="mwp-tt">${pcols(P_TOT)}<thead><tr><th>${head}</th><th>Attempt Hours</th><th>Passed Hours</th><th>CEU Hours</th><th>GPA Hours</th><th>Quality Points</th><th>GPA</th></tr></thead><tbody>${rows}</tbody></table>`;

export function printSheetHtml(m) {
  const zero = { attempted: 0, earned: 0, gpaHours: 0, qualityPoints: 0, gpa: 0 };
  const inst = m.periods.map((p) => `<div class="mwp-blk"><div class="mwp-per">Period: ${esc(p.term)}</div>
    <div class="mwp-g4">${pkv('College', m.college)}${pkv('Major', m.major)}${pkv('Student Type', m.type)}${pkv('Academic Standing', m.standing)}</div></div>
    <table class="mwp-ct">${pcols([7.2, 11.2, 11.5, 6.1, 20.6, 8.1, 7.3, 8.3, 9.1, 5.3, 5.3])}<thead><tr><th>Subject</th><th>Course</th><th>Campus</th><th>Level</th><th>Title</th><th>Grade</th><th>Credit Hours</th><th>Quality Points</th><th>Start and End Dates</th><th>R</th><th>CEU Contact Hours</th></tr></thead>
    <tbody>${p.rows.map(({ c, n, r }) => `<tr><td>${esc(c.subject)}</td><td>${esc(c.number)}</td><td>${esc(campus(c.campus))}</td><td>UG</td><td>${esc(c.title)}</td><td>${esc(normGrade(c.final))}</td><td>${f3(c.credits)}</td><td>${f2(n.qualityPoints)}</td><td></td><td>${r}</td><td></td></tr>`).join('')}</tbody></table>
    ${pTotals('Period Totals (Undergraduate)', pTot('Current Period', p.cur) + pTot('Cumulative', p.cum))}`).join('');
  const prog = m.progress.map((p) => `<div class="mwp-blk"><div class="mwp-term"><mark>Term: ${esc(p.term)}</mark></div>
    <div class="mwp-g3">${pkv('College', m.college)}${pkv('Major', m.major)}${pkv('Student Type', m.type)}</div></div>
    <table class="mwp-pt">${pcols([10.5, 15.8, 15.8, 5.3, 26.4, 10.5, 15.7])}<thead><tr><th>Subject</th><th>Course</th><th>Campus</th><th>Level</th><th>Title</th><th>Credit Hours</th><th>Start and End Dates</th></tr></thead>
    <tbody>${p.rows.map((c) => `<tr><td>${esc(c.subject)}</td><td>${esc(c.number)}</td><td>${esc(campus(c.campus))}</td><td>UG</td><td>${esc(c.title)}</td><td>${f3(c.credits)}</td><td></td></tr>`).join('')}</tbody></table>`).join('');
  return `<div class="mwp-sheet">
    <div class="mwp-u">University Of North Florida</div><div class="mwp-t">Unofficial Academic Transcript</div>
    <div class="mwp-note">${PI}This is not an official transcript. Courses which are in progress may also be included on this transcript.</div>
    <div class="mwp-h">Transcript Data</div>
    <h3 class="mwp-sh"><mark>STUDENT INFORMATION</mark></h3>
    <div class="mwp-si">${pkv('Name', m.name)}${pkv('Birth Date', m.birth)}${pkv('Student Type', m.type)}</div>
    <div class="mwp-cp"><mark>Current Program</mark></div><div class="mwp-deg">${esc(m.degree || '')}</div>
    <div class="mwp-g1">${pkv('College', m.college)}</div>
    <div class="mwp-mm">${pkv('Major and Department', m.major)}${pkv('Minor', m.minor)}</div>
    <h3 class="mwp-sh"><mark>TRANSFER CREDIT ACCEPTED BY INSTITUTION</mark></h3>
    <div class="mwp-none">No transfer credit on this transcript.</div>
    <h3 class="mwp-sh"><mark>INSTITUTION CREDIT</mark></h3>
    ${inst || '<div class="mwp-none">No graded courses yet.</div>'}
    <h3 class="mwp-sh"><mark>TRANSCRIPT TOTALS</mark></h3>
    ${m.comments ? `<div class="mwp-lc"><span>Level Comments</span>${esc(m.comments)}</div>` : ''}
    ${pTotals('Transcript Totals (Undergraduate)', pTot('Total Institution', m.inst) + pTot('Total Transfer', zero) + pTot('Overall', m.inst))}
    <h3 class="mwp-sh"><mark>COURSE(S) IN PROGRESS</mark></h3>
    ${prog || '<div class="mwp-none">No courses in progress.</div>'}
  </div>`;
}

function printHtml(m) {
  return `${printSheetHtml(m)}
  <div class="mwp-bar"><a href="#/v/mywings/transcript/view">‹ Back to transcript</a><button type="button" id="mwp-print">${FA.print} Print</button></div>`;
}

// Printing from the transcript (its Print link, the preview's button, or Ctrl+P): the sheet goes at the end of <body> and the
// print styles hide everything else, so nothing on screen is scaled or cut off and every page prints.
let sheetNow = '';
let printHooked = false;
function hookPrint() {
  if (printHooked || typeof window === 'undefined') return;
  printHooked = true;
  window.addEventListener('beforeprint', () => {
    if (!sheetNow || !/^#\/v\/mywings\/transcript\/(view|print)/.test(location.hash)) return;
    document.getElementById('mwp-out')?.remove();
    const out = document.createElement('div');
    out.id = 'mwp-out';
    out.innerHTML = sheetNow;
    document.body.appendChild(out);
    document.documentElement.classList.add('mwp-printing');
  });
  window.addEventListener('afterprint', () => {
    document.getElementById('mwp-out')?.remove();
    document.documentElement.classList.remove('mwp-printing');
  });
}

// ── Financial Aid ──
const FA_TABS = ['Home', 'Offer', 'Financial Aid ...', 'Resources', 'Notifications', 'Satisfactory ...', 'College Financi...'];
const FA_LINKS = ['Financial Aid Document Upload', 'Federal Aid Application or Renewal Application', 'General Financial Aid Information', 'National Student Loan Data System', 'Federal Direct Loan Information'];

function finaidHtml(name, d) {
  const f = d?.finaid || { year: '', reqs: [] };
  const done = f.reqs.filter(([, , s]) => !s || /satisf/i.test(s));
  const todo = f.reqs.filter(([, , s]) => s && !/satisf/i.test(s));
  const req = ([t, at, s], ok) => `<div class="mwf-req${ok ? '' : ' todo'}">${ok ? FA.okcircle : FA.warn}<div><b>${esc(t)}</b>${at ? `<small>Last update: ${esc(at)}</small>` : ''}</div><span>${esc((s || 'Received and satisfied').toUpperCase())}</span></div>`;
  return `${BANNER_BAR(name)}
  <main class="mwf-wrap">
    <div class="mwf-top"><h1>Financial Aid</h1><label>Aid Year: <span class="mwf-year">${esc(f.year || 'Aid Year 2026-2027')}${FA.down}</span></label></div>
    <nav class="mwf-tabs">${FA_TABS.map((t, i) => `<span${i ? '' : ' class="on"'}>${t}</span>`).join('')}</nav>
    <h2>Student Requirements <i class="mwf-q">${FA.question}</i></h2>
    ${todo.length ? `<h3>Unsatisfied Requirements</h3>${todo.map((r) => req(r, false)).join('')}` : ''}
    <h3>Satisfied Requirements</h3>
    ${done.length ? done.map((r) => req(r, true)).join('') : `<div class="mwf-none">${NOT_SET('Requirements')}</div>`}
    <section class="mwf-links"><h4>General Links</h4>${FA_LINKS.map((l) => `<span>${l}</span>`).join('')}</section>
  </main>
  <footer class="mwn-ft mwf-ft">© 2013-2026 Ellucian Company L.P. and its affiliates. All rights reserved.</footer>`;
}

// ── Parking (AIMS) ──
const PK_MENU = [['user', 'Account', ''], ['carside', 'Vehicles', 'vehicles'], ['receipt', 'Tickets'], ['badge', 'Permits', 'permits'], ['badge', 'Bulk Permits'], ['fees', 'Fees'], ['tow', 'Boots / Tows']];
const PK_TILES = [['laptop', 'Pay Ticket', 'View and pay ticket(s) online'], ['gavel', 'Appeal Ticket', 'Submit a ticket appeal online'], ['badge', 'Order a Parking Permit', 'Order a student or employee parking permit'],
  ['car', 'Modify Account Vehicles', 'Add or change vehicle information', 'vehicles'], ['card', 'Edit Contact Information', 'Update or edit contact information'], ['badge', 'Order Permits', 'Order a new permit', 'permits'],
  ['mobile', 'View/Manage AIMS Text Messaging Numbers', 'View and manage any numbers on your account enrolled in AIMS Text Messaging'], ['link', 'Parking &amp; Transportation Services Website', '']];

function parkingHtml(name, d, unf, page) {
  const p = d?.parking || { balance: '', vehicles: [], permits: [] };
  const go = (k) => `#/v/mywings/parking${k ? `/${k}` : ''}`;
  const main = page === 'vehicles'
    ? (p.vehicles.length ? `<h2 class="mwk-h">Vehicles</h2><table class="mwk-t">${p.vehicles.map(([v, plate]) => `<tr><td>${esc(v)}</td><td>${esc(plate)}</td></tr>`).join('')}</table>`
      : '<div class="mwk-row"><h2 class="mwk-h">Your account has no vehicles</h2><span class="mwk-red">Add a new vehicle to a permit</span></div>')
    : page === 'permits'
      ? (p.permits.length ? `<h2 class="mwk-h">Permits</h2><table class="mwk-t">${p.permits.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`
        : '<div class="mwk-row"><h2 class="mwk-h">Your account currently has no active permits</h2><span class="mwk-out">View All Permits</span><span class="mwk-red">Order Permit</span></div>')
      : `<div class="mwk-acct"><h2>Account # ${esc(unf?.header?.studentId || '')}</h2><div class="mwk-btns"><span class="mwk-out">Contact Information</span><span class="mwk-navy">Text Alerts</span></div>
          <div class="mwk-nm">${esc(name)}</div><div class="mwk-nm">Current Balance: ${esc(p.balance || '$0.00')}</div>
          <h3 class="mwk-aims">${FA.mobile}AIMS Text Messaging</h3>
          <div class="mwk-aimsr">Your account does not currently have any phones enrolled in AIMS Text Messaging<span class="mwk-out">Details</span></div></div>`;
  return `<header class="mwk-hd"><a class="mwk-logo" href="${go('')}"><b>UNF</b><span>Parking and<br><i>Transportation Services</i></span></a>
      <span class="mwk-cart">${FA.cart}</span><a class="mwk-lo" href="#/v/mywings/student">Logout</a></header>
    <div class="mwk-band"><span>Logged in as ${esc(name)}</span></div>
    <main class="mwk-wrap">
      <div class="mwk-top"><nav class="mwk-menu">${PK_MENU.map(([k, t, to]) => {
        const on = (to ?? null) === (page || '');
        return to != null ? `<a href="${go(to)}"${on ? ' class="on"' : ''}>${FA[k]}<i></i>${t}</a>` : `<span>${FA[k]}<i></i>${t}</span>`;
      }).join('')}</nav><div class="mwk-main">${main}</div></div>
      <hr class="mwk-hr">
      <div class="mwk-tiles">${PK_TILES.map(([k, t, s, to]) => `<${to ? `a href="${go(to)}"` : 'span'} class="mwk-tile">${FA[k]}<b>${t}</b>${s ? `<small>${s}</small>` : ''}</${to ? 'a' : 'span'}>`).join('')}</div>
      <section class="mwk-news"><h3>News</h3><div>
        <p>Spring permits will be available to order beginning December 1 (commuters) and December 8 (Housing residents). <u>Click here for more details.</u></p>
        <p><b>Students</b>: When you select a permit online, the fee is transferred to your student bill located in MyWings. This allows students and parents to view/pay all tuition and fees together. Permit fees appear on the student bill one day after the order is completed.</p>
        <p><b>New Employees:</b> Log in with your UNF single sign-on to order an employee parking permit. Payroll deduction is the most popular and convenient payment option. If you prefer to purchase annually with a card or check, please visit Building 52 during business hours.</p>
        <p><b>Current Employees:</b> Active employee permits auto-renew each year. For permit changes or to stop payroll deductions, please call our office at 904-620-2815.</p></div></section>
    </main>
    <footer class="mwk-ft"><span>Accessibility Statement</span><span>AIMS Web 9.4.1.1 ©2017 EDC Corporation</span></footer>`;
}

/**
 * Draw one of the pages of their own into root (page: banner | transcript | transcript-view | transcript-print | finaid | parking…).
 * Returns fit(), to call on resize.
 */
/** Banner's term code, as Canvas course names carry it: Fall 2026 → 202680, Spring 2027 → 202710, Summer 2025 → 202550. */
export const termCode = (n) => { const m = /(Spring|Summer|Fall)\s+(\d{4})/.exec(n || ''); return m ? `${m[2]}${{ Spring: '10', Summer: '50', Fall: '80' }[m[1]]}` : ''; };
/** Canvas's name for a course section: 202680.COP3530.80903:Data Structures (no CRN typed: no middle part). */
export const canvasName = (t, c) => `${termCode(t.name)}.${(c.subject || '').replace(/\s/g, '')}${c.number || ''}${c.crn ? `.${c.crn}` : ''}:${c.title || ''}`;

// Canvas → All Courses (notes-ref/SChool/mywings/canvas courses*.png): the School data's terms as Canvas lists them. Terms in progress
// are published, planned ones not yet; completed terms go under Past Enrollments. Each course keeps one colour (from its code).
const CV_COLORS = ['#1f3a6e', '#6b7780', '#8e3ea8', '#d6245c', '#d4351c', '#2d7fd3', '#a8862f', '#2f6b3a', '#0b7f8c'];
const cvColor = (k) => CV_COLORS[[...k].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % CV_COLORS.length];
const CV_NAV = [['account', 'Account'], ['cv_dash', 'Dashboard'], ['cv_course', 'Courses'], ['cv_groups', 'Groups'], ['cv_cal', 'Calendar'], ['cv_inbox', 'Inbox'],
  ['cv_hist', 'History'], ['cv_back', 'Backpack'], ['cv_studio', 'Studio'], ['cv_help', 'Help']];
function canvasHtml(d, unf) {
  const terms = chrono((unf?.terms || []).filter((t) => termCode(t.name) && t.courses.length));
  const row = (t, c, pub, star) => {
    const nm = canvasName(t, c);
    return `<tr${pub ? '' : ' class="np"'}><td>${star ? FA.star : ''}</td><td>${pub ? `<a><i style="background:${cvColor(`${c.subject}${c.number}`)}"></i>${esc(nm)}</a>` : `<span>${esc(nm)}</span>`}</td><td></td><td>${esc(t.name)}</td><td>Student</td><td class="${pub ? '' : star ? 'no' : ''}">${pub ? 'Yes' : 'No'}</td></tr>`;
  };
  const head = (fav = true) => `<thead><tr>${['Favorite', 'Course', 'Nickname', 'Term', 'Enrolled as', 'Published'].map((h, i) => `<th>${h}<span>${i === 5 ? FA.sortup : FA.sortud}</span></th>`).join('')}</tr></thead>`;
  const now = terms.filter((t) => t.status === 'inprogress');
  const next = terms.filter((t) => t.status === 'planned');
  const past = terms.filter((t) => t.status === 'completed');
  const cur = [...now.flatMap((t) => t.courses.map((c) => row(t, c, true, true))), ...next.flatMap((t) => t.courses.map((c) => row(t, c, false, true)))];
  return `<nav class="mwc-nav">${d?.img?.cv_logo ? `<img class="mwc-logo" src="${d.img.cv_logo}" alt="UNF">` : '<b class="mwc-logo">UNF</b>'}
    ${CV_NAV.map(([k, l]) => `<span class="mwc-ni${k === 'cv_course' ? ' on' : ''}">${k === 'account' ? '<i class="mwc-av"></i>' : FA[k]}<b>${l}</b></span>`).join('')}
    <span class="mwc-col">${FA.cv_collapse}</span></nav>
  <main class="mwc-main"><h1>All Courses</h1>
    <table class="mwc-t">${head()}<tbody>${cur.join('') || '<tr><td></td><td colspan="5">No current courses.</td></tr>'}</tbody></table>
    ${past.length ? `<h2>Past Enrollments</h2><table class="mwc-t">${head()}<tbody>${past.slice().reverse().flatMap((t) => t.courses.map((c) => row(t, c, true, false))).join('')}</tbody></table>` : ''}
  </main>`;
}

export function renderPage(root, { d, unf, page, part }) {
  const name = shownName(d, unf);
  const m = page === 'transcript' && part ? transcriptModel(d, unf) : null;
  const kind = page === 'parking' ? 'pk' : page === 'canvas' ? 'cv' : page === 'transcript' && part === 'print' ? 'tp' : 'bn';
  const inner = page === 'banner' ? bannerHtml(name)
    : page === 'transcript' ? (part === 'print' ? printHtml(m) : transcriptHtml(name, m, part === 'view'))
      : page === 'finaid' ? finaidHtml(name, d)
        : page === 'canvas' ? canvasHtml(d, unf)
        : parkingHtml(name, d, unf, part || '');
  root.innerHTML = `<div class="mw mp mwx-${kind} is-scroll" id="mw"><div class="mwx-stage" id="mwx-stage">${inner}</div><div class="mw-sizer" id="mw-sizer"></div></div>`;
  const stage = root.querySelector('#mwx-stage');
  const sizer = root.querySelector('#mw-sizer');
  const scroller = root.querySelector('#mw');
  const fit = () => {
    const s = (scroller?.clientWidth || window.innerWidth || 1920) / 1920;
    stage.style.transform = `scale(${s})`;
    stage.style.minHeight = `${Math.ceil((window.innerHeight || 941) / s)}px`;
    const h = Math.max(stage.scrollHeight, 941) + END;
    sizer.style.height = `${Math.ceil(h * s)}px`;
  };
  // Transcript: both picks enable Submit; Submit shows the transcript; the tabs scroll to their section
  const form = root.querySelector('#mwt-form');
  if (form) {
    const go = root.querySelector('#mwt-go');
    const ready = () => { go.disabled = ![...form.querySelectorAll('select')].every((x) => x.value); };
    form.addEventListener('change', ready);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!go.disabled) location.hash = '#/v/mywings/transcript/view'; });
  }
  root.querySelectorAll('#mwt-tabs a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    root.querySelectorAll('#mwt-tabs a').forEach((x) => x.classList.toggle('on', x === a));
    const sec = root.querySelector(`#mwt-${a.dataset.tab}`);
    const s = (scroller?.clientWidth || 1920) / 1920;
    if (sec) scroller.scrollTo({ top: Math.max(0, (sec.offsetTop - 120) * s), behavior: 'smooth' });
  }));
  sheetNow = m ? printSheetHtml(m) : '';
  if (m) hookPrint();
  root.querySelector('#mwp-print')?.addEventListener('click', () => window.print());
  root.querySelector('#mwt-printnow')?.addEventListener('click', (e) => { e.preventDefault(); window.print(); });
  fit();
  return fit;
}
