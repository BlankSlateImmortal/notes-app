// Degree Works logic (School plan 2.2). Pure, so it runs under node (tests/unf-dw.test.mjs).
// A requirement row can point at one of the transcript's courses (row.courseId); then its state and credits follow that course:
//   passed with at least `minGrade` (default C, the Gen Ed / major rule) -> met;  the course is in an in-progress term -> in progress;
//   a lower grade, W, F or NG -> not met.  A row with no course keeps the state typed on it.
// A section's badge is typed ('met' | 'notmet') or 'auto': MET only when every row is met (in progress is not enough).
import { termKey as termKeyOf } from './unf-terms.js';
import { gradePoints, normGrade, isPassing, courseNumbers, supersededIds, policyOf } from './unf-gpa.js';

export const MIN_GRADES = [['C', 'C or higher'], ['D', 'D or higher'], ['', 'any passing grade']];

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const normCode = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** The latest attempt of a course code ("COP 2220") on the transcript, with its term, or null. */
export function findByCode(data, code) {
  const want = normCode(code);
  if (!want) return null;
  let best = null;
  for (const t of data.terms) for (const c of t.courses) {
    if (normCode(`${c.subject || ''}${c.number || ''}`) !== want) continue;
    if (!best || termKeyOf(t.name) >= termKeyOf(best.term)) best = { ...c, term: t.name, termStatus: t.status };
  }
  return best;
}
/** The codes a row follows: linkCode may list several ("POS 2041, ECO 2013") for a group line like SOCIAL SCIENCES. */
export const rowCodes = (row) => String(row.linkCode || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
/** A row's course: the one picked in the editor (courseId), else the latest attempt of its (first) catalog code. */
export const courseFor = (row, data) => (row.courseId ? findCourse(data, row.courseId) : (rowCodes(row).length ? findByCode(data, rowCodes(row)[0]) : null));
/** Every course a row follows, with null for a listed code that is not on the transcript yet. */
export const coursesFor = (row, data) => (row.courseId ? [findCourse(data, row.courseId)] : rowCodes(row).map((k) => findByCode(data, k)));
export const findCourse = (data, id) => {
  for (const t of data.terms) { const c = t.courses.find((x) => x.id === id); if (c) return { ...c, term: t.name, termStatus: t.status }; }
  return null;
};

/**
 * Credit-hour rules (rows with `rule: { kind: 'total' | 'upper', credits }`): earned credits that count toward the degree, from the
 * transcript. 'upper' only counts 3000/4000-level courses. A forgiven attempt earns nothing, so a repeat is never counted twice.
 * Returns { earned, pending } where pending = credits of courses in an in-progress term with no final grade yet.
 */
export function ruleCredits(data, kind = 'total') {
  const all = data.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name, termStatus: t.status })));
  const sup = supersededIds(all, policyOf(data));
  const counts = (c) => kind !== 'upper' || /^[3-9]/.test(String(c.number || '').trim());
  let earned = 0; let pending = 0;
  for (const c of all) {
    if (!counts(c) || sup.has(c.id)) continue;
    if (normGrade(c.final)) earned += courseNumbers(c).earned || 0;
    else if (c.termStatus === 'inprogress') pending += num(c.credits) ?? 0;
  }
  return { earned, pending };
}

/** The state a row shows: 'met' | 'inprogress' | 'notmet' | 'nearly' | 'prereq' (typed), following its course when it has one. */
export function rowState(row, data) {
  if (row.rule && num(row.rule.credits)) {
    const { earned, pending } = ruleCredits(data, row.rule.kind);
    const need = num(row.rule.credits);
    return earned >= need ? 'met' : (earned + pending >= need ? 'inprogress' : 'notmet');
  }
  const list = coursesFor(row, data);
  if (!list.length || (list.length === 1 && !list[0] && !rowCodes(row).length)) return row.state;
  const one = (c) => {
    if (!c) return 'notmet'; // listed but not taken yet
    const g = normGrade(c.final);
    if (!g) return c.termStatus === 'inprogress' ? 'inprogress' : 'notmet';
    const need = row.minGrade === undefined ? 'C' : row.minGrade;
    const ok = g === 'P' || g === 'S' || (isPassing(g) && gradePoints(g) != null && (need === '' || gradePoints(g) >= gradePoints(need)));
    return ok ? 'met' : 'notmet';
  };
  const states = list.map(one);
  // a group line is met when every course is; in progress when the rest are met; otherwise not met
  if (states.every((x) => x === 'met')) return 'met';
  return states.every((x) => x === 'met' || x === 'inprogress') ? 'inprogress' : 'notmet';
}

/** Credits the row contributes: its linked course's credits when met or in progress, else what was typed (or 0). */
export function rowCredits(row, data) {
  if (row.rule && num(row.rule.credits)) return Math.min(ruleCredits(data, row.rule.kind).earned, num(row.rule.credits));
  const list = coursesFor(row, data).filter(Boolean);
  if (list.length) {
    if (list.length === 1) { const st = rowState(row, data); return st === 'met' || st === 'inprogress' ? num(list[0].credits) ?? 0 : 0; }
    // a group line counts each of its courses that is passed (C rule) or in progress, even while the line itself is not met
    return list.reduce((n, c) => { const st = rowState({ ...row, courseId: c.id, linkCode: '' }, data); return n + (st === 'met' || st === 'inprogress' ? num(c.credits) ?? 0 : 0); }, 0);
  }
  if (row.courseId || rowCodes(row).length) return 0;
  const st = rowState(row, data);
  return st === 'met' || st === 'inprogress' ? num(row.credits) ?? 0 : 0;
}

/** A section's GPA: typed, else over the graded courses its rows follow (each course once); null when there are none. */
export function sectionGpa(sec, data) {
  if (num(sec.gpa) != null) return num(sec.gpa);
  const seen = new Map();
  sec.rows.forEach((r) => coursesFor(r, data).forEach((c) => { if (c && gradePoints(normGrade(c.final)) != null) seen.set(c.id, c); }));
  let pts = 0; let hrs = 0;
  seen.forEach((c) => { const n = courseNumbers(c); if (n.gpaHours) { pts += n.qualityPoints; hrs += n.gpaHours; } });
  return hrs ? Math.round((pts / hrs) * 100) / 100 : null;
}

/** The section's badge. */
export function sectionState(sec, data) {
  if (sec.state === 'auto') {
    const rows = sec.rows.filter((r) => rowState(r, data) !== 'none');
    if (!rows.length) return 'notmet';
    return rows.every((r) => rowState(r, data) === 'met') ? 'met' : 'notmet';
  }
  return sec.state === 'met' ? 'met' : 'notmet';
}

/** "Credits applied" for a requirement section: typed value, else the sum of its rows' credits. "Classes applied" for class lists. */
export function sectionCredits(sec, data) {
  if (num(sec.creditsApplied) != null) return num(sec.creditsApplied);
  if (sec.kind === 'classes') return sec.rows.reduce((n, r) => n + (num(r.credits) ?? 0), 0);
  return sec.rows.reduce((n, r) => n + rowCredits(r, data), 0);
}
export const sectionClasses = (sec) => sec.rows.length;

/** The sections a Degree Works print starts from (catalog headings only: nothing personal). */
export const STANDARD_SECTIONS = [
  { title: 'Degree in', kind: 'requirement', rows: [] },
  { title: 'General Education Requirements - N', kind: 'requirement', creditsRequired: 36, rows: ['Communications', 'Humanities', 'Social Sciences', 'Mathematics', 'Natural Sciences', 'Additional General Education Credits'] },
  { title: 'Florida Gordon Rule', kind: 'requirement', rows: ['Communication (Writing) Gordon Rule Courses', 'Computation (Math) Gordon Rule Courses'] },
  { title: 'State of Florida Civic Literacy Requirement', kind: 'requirement', rows: ['Information:', 'Florida Civic Literacy (Test)-Still Needed', 'Florida Civic Literacy Requirement (Approved Course)', 'Additional Information'] },
  { title: 'State of Florida Foreign Language Requirement', kind: 'requirement', rows: ['State of Florida Foreign Language Requirement Satisfied', 'Additional Information'] },
  { title: 'Major Prerequisites, ', kind: 'requirement', creditsRequired: 24, rows: ['Programming I', 'Principles of Financial Accounting', 'Principles of Managerial Accounting', 'Computer Applications for Business', 'Principles of Macroeconomics', 'Principles of Microeconomics', 'Calculus for Business', 'Elementary Statistics for Business'] },
  { title: 'Major in ', kind: 'requirement', creditsRequired: 61, rows: ['REQUISITE REQUIREMENT', 'CORE REQUIREMENTS', 'MAJOR REQUIREMENTS', 'MAJOR ELECTIVES', 'Oral Exit Requirement', 'Additional Courses'] },
  { title: 'University Honors Requirements', kind: 'requirement', rows: ['Hicks Honors Foundation Curriculum - FTIC', 'Symposium', 'Honors Capstone Requirement'] },
  { title: 'Credits NOT Required for Total Hours', kind: 'classes', rows: [] },
  { title: 'Insufficient', kind: 'classes', rows: [] },
];

/**
 * Requirements ring: requirement rows met ÷ all requirement rows (class lists like "Insufficient" are not requirements), using each
 * row's live state, so a row that follows a course or a credit rule changes as the transcript changes. In progress counts as met,
 * as Degree Works does. 0–100, whole number; null with no rows.
 */
export function requirementsPercent(data) {
  const rows = data.requirements.filter((r) => r.kind !== 'classes').flatMap((r) => r.rows).filter((x) => rowState(x, data) !== 'none'); // heading lines have no icon
  if (!rows.length) return null;
  const met = rows.filter((x) => { const st = rowState(x, data); return st === 'met' || st === 'inprogress'; }).length;
  return Math.round((met / rows.length) * 100);
}
