// UNF data (School plan 1.1): everything the three exact views show (View Grades table, Degree Works evaluation, week schedule),
// typed in by hand. One object kept in IndexedDB 'meta' under 'unf', on this device only and NEVER written to the outbox, because
// this site is public. The calculations (GPA, progress rings) live in js/unf-gpa.js; this file is the shape and the storage.
import { getSetting, setSetting, uid } from './store.js';
import { termKey as pureTermKey, termStartOf, defaultMonths } from './unf-terms.js';

const KEY = 'unf';

/** Degree Works header fields, in the order the page prints them (see docs/plans/school-views-spec.md). */
export const HEADER_FIELDS = [
  ['studentId', 'Student ID'], ['name', 'Name'], ['program', 'Program'],
  ['level', 'Level'], ['classification', 'Classification'], ['major', 'Major'], ['degree', 'Degree'], ['college', 'College'],
  ['combinedGpa', 'Combined Transfer & Institutional Undergraduate GPA'], ['advisor', 'Assigned Primary Advisor'],
  ['standing', 'Academic Standing'], ['cohort', 'Cohort'],
  ['cohortTerm', 'Cohort Term'], ['gradDeadline', 'Graduation Deadline'], ['matriculationTerm', 'Matriculation Term'],
  ['athlete', 'Athlete'], ['honors', 'Honors'], ['international', 'International'],
];

/** The grades UNF gives (View Grades shows these in the circle). */
export const GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'W', 'NG', 'NC', 'P', 'S', 'U'];
export const TERM_STATES = [['completed', 'Completed'], ['inprogress', 'In progress'], ['planned', 'Planned']];
export const REQ_STATES = [['met', 'Met'], ['notmet', 'Not met'], ['inprogress', 'Met (with classes in-progress)'], ['nearly', 'Nearly met - see advisor'], ['prereq', 'Prerequisite'], ['none', 'No icon (a heading line)']];
export const SECTION_STATES = [['auto', 'Automatic (met when every row is met)'], ['met', 'Met'], ['notmet', 'Not met']];
export const DAYS = [['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'], ['R', 'Thursday'], ['F', 'Friday']];

export const emptyUnf = () => ({
  schemaVersion: 1,
  header: { ...Object.fromEntries(HEADER_FIELDS.map(([k]) => [k, ''])), gradesName: '' }, // gradesName: the name as View Grades prints it
  rings: { requirements: null, credits: null }, // Degree Works' own percentages, shown as typed when set (else calculated)
  officialGpa: { institutional: null, transfer: null, overall: null }, // UNF's numbers, shown as typed when set (else calculated)
  auditDate: '',
  degreeCreditsTotal: 120, // credits the degree needs, for the Credits ring
  repeatPolicy: 'all', // 'all' = every attempt counts; 'replace' = grade forgiveness (latest attempt counts once it has a grade)
  terms: [], requirements: [], schedule: [], updatedAt: null,
});

export function newCourse(term = '') {
  return {
    id: uid(), subject: '', number: '', section: '0', title: '', campus: '', credits: 3,
    midterm: '', final: '', crn: '', repeat: false,
    // typed-over values: null means "calculate it from the grade"
    attempted: null, earned: null, gpaHours: null, qualityPoints: null,
    prospective: {}, // 'YYYY-MM' -> letter: what the grade would be if the term ended that month (never official)
    term,
  };
}

export function newTerm(name = '', status = 'completed') {
  return { id: uid(), name, status, courses: [], months: [] }; // months: the grade board's columns ('YYYY-MM'); empty = by season
}

export function newRequirement(title = '') {
  return {
    id: uid(), title, kind: 'requirement', // 'requirement' | 'classes' ("Credits NOT Required…", "Insufficient")
    state: 'auto', creditsRequired: null, creditsApplied: null, catalogTerm: '', gpa: null, note: '', rows: [],
  };
}

export function newRow(label = '') {
  return {
    id: uid(), label, state: 'notmet', courseId: null, minGrade: 'C', credits: null, note: '',
    // class-list rows ("Credits NOT Required…", "Insufficient"): the label column of a Degree Works class block
    code: '', title: '', grade: '', term: '', repeated: false, satisfiedBy: '',
  };
}

export function newMeeting() {
  return { id: uid(), code: '', title: '', days: [], start: '', end: '', building: '', room: '', online: false, courseId: null, term: '' }; // term: 'Fall 2026'
}

const asArray = (v) => (Array.isArray(v) ? v : []);

/** Fill anything missing so the views never meet an undefined (older saves, hand-edited data). */
export function normalizeUnf(raw) {
  const base = emptyUnf();
  const d = { ...base, ...(raw && typeof raw === 'object' ? raw : {}) };
  d.header = { ...base.header, ...(d.header || {}) };
  d.rings = { ...base.rings, ...(d.rings || {}) };
  d.officialGpa = { ...base.officialGpa, ...(d.officialGpa || {}) };
  d.terms = asArray(d.terms).map((t) => ({
    ...newTerm(), ...t,
    courses: asArray(t.courses).map((c) => ({ ...newCourse(t.name), ...c, prospective: { ...(c.prospective || {}) } })),
  }));
  d.requirements = asArray(d.requirements).map((r) => ({ ...newRequirement(), ...r, rows: asArray(r.rows).map((x) => ({ ...newRow(), ...x })) }));
  // classes saved before the schedule had terms belong to the term in progress (so they stay put when the next term starts)
  const now = d.terms.find((t) => t.status === 'inprogress')?.name || '';
  d.schedule = asArray(d.schedule).map((m) => ({ ...newMeeting(), ...m, days: asArray(m.days), term: m.term || now }));
  promoteStartedTerms(d);
  return d;
}

export async function loadUnf() {
  return normalizeUnf(await getSetting(KEY, null));
}

/** Saved on this device (never the outbox: the site is public and this holds grades). Sync to a PRIVATE repo: js/unf-sync.js. */
export async function saveUnf(data, { keepTime = false } = {}) {
  if (!keepTime || !data.updatedAt) data.updatedAt = new Date().toISOString(); // keepTime: a copy pulled from the other device
  await setSetting(KEY, data);
}

/** "Fall 2026" -> a sortable start date. Unparsable names sort as the oldest. */
export const termKey = pureTermKey;
export { termStartOf };

/** Newest term first, as View Grades lists them. Stable for equal keys. */
export const termsNewestFirst = (terms) => terms.map((t, i) => [t, i]).sort((a, b) => termKey(b[0].name).localeCompare(termKey(a[0].name)) || a[1] - b[1]).map(([t]) => t);

/** Every course across all terms, newest term first, each term's courses in the order they were entered. */
export const allCourses = (data) => termsNewestFirst(data.terms).flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name, termStatus: t.status, termId: t.id })));

/** "ABC 1234, 0": the Subject cell of View Grades. */
export const subjectCell = (c) => `${[(c.subject || '').trim(), (c.number || '').trim()].filter(Boolean).join(' ')}, ${c.section || '0'}`.trim();

/** The code as the schedule prints it: no space (`ABC1234`). */
export const codeNoSpace = (c) => `${(c.subject || c.code || '').trim()}${(c.number || '').trim()}`.replace(/\s+/g, '');

/** "15:00" -> "3:00 PM" (the schedule's time format); '' when empty. */
export function fmtTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "3:00 PM – 4:15 PM" (en dash), or '' when either end is missing. */
export const timeRange = (m) => (fmtTime(m.start) && fmtTime(m.end) ? `${fmtTime(m.start)} – ${fmtTime(m.end)}` : '');

/** The months to show on a term's grade board: the ones saved on the term, else by season. */
export const termMonths = (t) => (t.months && t.months.length ? [...t.months].sort() : defaultMonths(t.name));

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Every term the schedule knows, oldest first: terms not yet completed, plus any term a class is in. (The editor's Term picker.) */
export function scheduleTerms(data) {
  const names = new Set(data.terms.filter((t) => t.status === 'inprogress' || t.status === 'planned').map((t) => t.name));
  data.schedule.forEach((m) => { if (m.term) names.add(m.term); });
  return [...names].filter(Boolean).sort((a, b) => termKey(a).localeCompare(termKey(b)));
}

/** The term the schedule opens on: the latest one that has begun (by date), else the term in progress, else the first. */
export function defaultScheduleTerm(data, today = todayIso()) {
  const all = scheduleTerms(data);
  const begun = all.filter((n) => termStartOf(n) && termStartOf(n) <= today);
  return begun[begun.length - 1] || data.terms.find((t) => t.status === 'inprogress')?.name || all[0] || '';
}

/** The two tabs UNF shows: the current term and the next one. They move on by themselves as each term begins. */
export function scheduleTabs(data, today = todayIso()) {
  const all = scheduleTerms(data);
  const i = Math.max(0, all.indexOf(defaultScheduleTerm(data, today)));
  return all.slice(i, i + 2);
}

/** A planned term becomes "in progress" on its start date (the grade board, View Grades and the GPA then pick it up). */
export function promoteStartedTerms(data, today = todayIso()) {
  let changed = false;
  data.terms.forEach((t) => { if (t.status === 'planned' && termStartOf(t.name) && termStartOf(t.name) <= today) { t.status = 'inprogress'; changed = true; } });
  return changed;
}
