// Degree Works logic (School plan 2.2). Pure, so it runs under node (tests/unf-dw.test.mjs).
// A requirement row can point at one of the transcript's courses (row.courseId); then its state and credits follow that course:
//   passed with at least `minGrade` (default C, the Gen Ed / major rule) -> met;  the course is in an in-progress term -> in progress;
//   a lower grade, W, F or NG -> not met.  A row with no course keeps the state typed on it.
// A section's badge is typed ('met' | 'notmet') or 'auto': MET only when every row is met (in progress is not enough).
import { gradePoints, normGrade, isPassing } from './unf-gpa.js';

export const MIN_GRADES = [['C', 'C or higher'], ['D', 'D or higher'], ['', 'any passing grade']];

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
export const findCourse = (data, id) => {
  for (const t of data.terms) { const c = t.courses.find((x) => x.id === id); if (c) return { ...c, term: t.name, termStatus: t.status }; }
  return null;
};

/** The state a row shows: 'met' | 'inprogress' | 'notmet' | 'nearly' | 'prereq' (typed), following its course when it has one. */
export function rowState(row, data) {
  const c = row.courseId ? findCourse(data, row.courseId) : null;
  if (!c) return row.state;
  const g = normGrade(c.final);
  if (!g) return c.termStatus === 'inprogress' ? 'inprogress' : 'notmet';
  const need = row.minGrade === undefined ? 'C' : row.minGrade;
  const ok = g === 'P' || g === 'S' || (isPassing(g) && gradePoints(g) != null && (need === '' || gradePoints(g) >= gradePoints(need)));
  return ok ? 'met' : 'notmet';
}

/** Credits the row contributes: its linked course's credits when met or in progress, else what was typed (or 0). */
export function rowCredits(row, data) {
  const c = row.courseId ? findCourse(data, row.courseId) : null;
  const st = rowState(row, data);
  if (c) return st === 'met' || st === 'inprogress' ? num(c.credits) ?? 0 : 0;
  return st === 'met' || st === 'inprogress' ? num(row.credits) ?? 0 : 0;
}

/** The section's badge. */
export function sectionState(sec, data) {
  if (sec.state === 'auto') {
    if (!sec.rows.length) return 'notmet';
    return sec.rows.every((r) => rowState(r, data) === 'met') ? 'met' : 'notmet';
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
