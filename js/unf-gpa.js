// UNF's own GPA math (School plan 1.2). Pure functions, no storage, so they run the same in the browser and under node
// (tests/unf-gpa.test.mjs). Rules, from UNF's View Grades numbers:
//   grade points: A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F 0
//   GPA hours   = credits when the grade counts in GPA (letters A..F, F included); W, NG, NC, P, S, U never count
//   earned      = credits when passed (A..D-, P, S) else 0; attempted = credits
//   quality pts = grade points × GPA hours;   GPA = quality points ÷ GPA hours, rounded to two decimals
// A typed-over number on a course (course.attempted / earned / gpaHours / qualityPoints) wins over the calculation, so the
// screen can be made to match UNF exactly when UNF does something unusual.
import { termKey } from './unf-terms.js';

export const POINTS = { A: 4.0, 'A-': 3.7, 'B+': 3.3, B: 3.0, 'B-': 2.7, 'C+': 2.3, C: 2.0, 'C-': 1.7, 'D+': 1.3, D: 1.0, 'D-': 0.7, F: 0.0 };
const PASSING = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'P', 'S']);

export const normGrade = (g) => String(g ?? '').trim().toUpperCase().replace(/\s+/g, '').replace('–', '-');
export const gradePoints = (g) => { const k = normGrade(g); return k in POINTS ? POINTS[k] : null; };
export const countsInGpa = (g) => gradePoints(g) != null;
export const isPassing = (g) => PASSING.has(normGrade(g));

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const r3 = (x) => Math.round((x + Number.EPSILON) * 1000) / 1000;

/**
 * The numbers View Grades prints for a course with this `grade` ('' = no final grade yet: all null).
 * Typed-over values on the course win.
 */
export function courseNumbers(c, grade = c.final) {
  const g = normGrade(grade);
  if (!g) return { attempted: null, earned: null, gpaHours: null, qualityPoints: null, points: null };
  const credits = num(c.credits) ?? 0;
  const points = gradePoints(g);
  const gpaHours = num(c.gpaHours) ?? (points != null ? credits : 0);
  return {
    attempted: num(c.attempted) ?? credits,
    earned: num(c.earned) ?? (isPassing(g) ? credits : 0),
    gpaHours,
    qualityPoints: num(c.qualityPoints) ?? r2((points ?? 0) * gpaHours),
    points,
  };
}

/**
 * Which attempts count when a course was taken more than once (same subject + number):
 *   'all'     every attempt counts (the safe default until UNF's rule is confirmed)
 *   'replace' only the latest attempt counts (forgiveness); earlier attempts keep their row but add 0 hours and 0 points
 * `courses` is the whole list across terms, each with a `term` name. Returns a Set of course ids that are superseded.
 */
export function supersededIds(courses, policy = 'all') {
  const out = new Set();
  if (policy !== 'replace') return out;
  const by = new Map();
  for (const c of courses) {
    if (!normGrade(c.final)) continue;
    // a course with no number yet (code "to be confirmed") is never a repeat of anything
    const subj = (c.subject || '').trim().toUpperCase(); const nbr = (c.number || '').trim().toUpperCase();
    if (!nbr || subj === 'TBD') continue;
    const key = `${subj}${nbr}`;
    (by.get(key) || by.set(key, []).get(key)).push(c);
  }
  for (const list of by.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => termKey(a.term).localeCompare(termKey(b.term)));
    list.slice(0, -1).forEach((c) => out.add(c.id));
  }
  return out;
}

/**
 * The repeat rule saved with the data (data.repeatPolicy), 'all' when unset. With 'replace' the earlier attempt only stops counting
 * once the repeat has a final grade, and cumulative(…, { through }) only looks at terms up to then, so the history matches the
 * transcript (the F counts until the retake posts).
 */
export const policyOf = (data) => (data && data.repeatPolicy === 'replace' ? 'replace' : 'all');

/** Sum a list of [courseNumbers] into totals and a GPA (null when there are no GPA hours). */
export function totals(rows) {
  const t = { attempted: 0, earned: 0, gpaHours: 0, qualityPoints: 0 };
  for (const n of rows) {
    if (!n || n.attempted == null) continue;
    t.attempted += n.attempted; t.earned += n.earned; t.gpaHours += n.gpaHours; t.qualityPoints += n.qualityPoints;
  }
  t.attempted = r3(t.attempted); t.earned = r3(t.earned); t.gpaHours = r3(t.gpaHours); t.qualityPoints = r2(t.qualityPoints);
  t.gpa = t.gpaHours > 0 ? r2(t.qualityPoints / t.gpaHours) : null;
  return t;
}

const flat = (data) => data.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name, termStatus: t.status })));
const chrono = (data) => [...data.terms].sort((a, b) => termKey(a.name).localeCompare(termKey(b.name)));

/** Numbers for one course given the superseded set (a superseded attempt adds nothing to GPA hours or points). */
function numbersFor(c, superseded, grade) {
  const n = courseNumbers(c, grade);
  // a forgiven attempt keeps its row but adds no GPA hours, points or degree credit (no double count when both passed)
  if (n.attempted != null && superseded.has(c.id)) return { ...n, earned: 0, gpaHours: 0, qualityPoints: 0 };
  return n;
}

/** Official numbers for one term (only courses with a final grade). */
export function termSummary(data, term, policy = policyOf(data)) {
  const sup = supersededIds(flat(data), policy);
  return totals(term.courses.map((c) => numbersFor(c, sup)));
}

/** Cumulative totals over every course with a final grade (all terms, or up to and including `throughTermName`). */
export function cumulative(data, { policy = policyOf(data), through = null } = {}) {
  const terms = chrono(data);
  const stop = through ? termKey(through) : null;
  const keep = new Set(terms.filter((t) => stop == null || termKey(t.name) <= stop).map((t) => t.id));
  const all = flat({ terms: data.terms.filter((t) => keep.has(t.id)) });
  const sup = supersededIds(all, policy);
  return totals(all.map((c) => numbersFor(c, sup)));
}

/** [{ term, termGpa, cumulativeGpa, … }] oldest first, one row per term that has any final grade. */
export function cumulativeByTerm(data, policy = policyOf(data)) {
  return chrono(data).map((t) => {
    const ts = termSummary(data, t, policy);
    if (!ts.attempted && !ts.gpaHours) return null;
    const cum = cumulative(data, { policy, through: t.name });
    return { term: t.name, status: t.status, termGpa: ts.gpa, cumulativeGpa: cum.gpa, termTotals: ts, cumulativeTotals: cum };
  }).filter(Boolean);
}

/**
 * What the GPA would be if the in-progress term(s) ended in `month` ('YYYY-MM') with the letters typed for that month.
 * A course with no letter for that month uses its most recent earlier month; with none at all it is left out and listed in
 * `missing`. Always prospective: never written back as a grade.
 */
export function prospective(data, month, policy = policyOf(data)) {
  const missing = [];
  const letterFor = (c) => {
    const keys = Object.keys(c.prospective || {}).filter((k) => k <= month && normGrade(c.prospective[k])).sort();
    return keys.length ? normGrade(c.prospective[keys[keys.length - 1]]) : '';
  };
  const base = flat(data).filter((c) => !(normGrade(c.final)) || c.termStatus !== 'inprogress');
  const live = flat(data).filter((c) => c.termStatus === 'inprogress' && !normGrade(c.final));
  const withLetters = live.map((c) => ({ c, letter: letterFor(c) }));
  withLetters.filter((x) => !x.letter).forEach((x) => missing.push(x.c));
  const used = withLetters.filter((x) => x.letter);
  const everything = [...base.filter((c) => normGrade(c.final)), ...used.map((x) => ({ ...x.c, final: x.letter }))];
  const sup = supersededIds(everything, policy);
  const cum = totals(everything.map((c) => numbersFor(c, sup)));
  const term = totals(used.map((x) => numbersFor({ ...x.c, final: x.letter }, sup)));
  return { month, termGpa: term.gpa, cumulativeGpa: cum.gpa, termTotals: term, cumulativeTotals: cum, missing };
}

/** The months a term's prospective letters were typed for, oldest first. */
export const prospectiveMonths = (data) => [...new Set(flat(data).flatMap((c) => Object.keys(c.prospective || {})))].sort();

/** Credits ring: credits earned ÷ credits the degree needs (0–100, whole number), or null with no total. */
export function creditsPercent(data, policy = policyOf(data)) {
  const total = num(data.degreeCreditsTotal);
  if (!total) return null;
  return Math.min(100, Math.round((cumulative(data, { policy }).earned / total) * 100));
}

/** Requirements ring: lives in js/unf-dw.js (it needs each row's live state). Re-exported for older imports. */
export { requirementsPercent } from './unf-dw.js';
