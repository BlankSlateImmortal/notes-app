// Tests for the UNF GPA math (School plan 1.2). Made-up data only (this repo is public).
//   node --test tests/unf-gpa.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { courseNumbers, termSummary, cumulative, cumulativeByTerm, prospective, creditsPercent, requirementsPercent, gradePoints, supersededIds } from '../js/unf-gpa.js';
import { termKey, defaultMonths, monthLabel, nextMonth } from '../js/unf-terms.js';
const termsNewestFirst = (ts) => [...ts].sort((a, b) => termKey(b.name).localeCompare(termKey(a.name)));

const C = (id, subject, number, credits, final, extra = {}) => ({ id, subject, number, credits, final, prospective: {}, attempted: null, earned: null, gpaHours: null, qualityPoints: null, ...extra });
const T = (id, name, status, courses) => ({ id, name, status, courses });
const data = () => ({
  degreeCreditsTotal: 120,
  requirements: [
    { kind: 'requirement', rows: [{ state: 'met' }, { state: 'notmet' }, { state: 'inprogress' }, { state: 'notmet' }] },
    { kind: 'classes', rows: [{ state: 'met' }] }, // class lists are not requirements
  ],
  terms: [
    T('t1', 'Fall 2020', 'completed', [C('a', 'AAA', '1000', 4, 'A-'), C('b', 'BBB', '1000', 3, 'B'), C('c', 'CCC', '1000', 3, 'W'), C('d', 'DDD', '1000', 3, 'P')]),
    T('t2', 'Spring 2021', 'completed', [C('e', 'EEE', '2000', 3, 'F'), C('f', 'FFF', '2000', 3, 'C+'), C('g', 'GGG', '2000', 3, 'NG')]),
    T('t3', 'Fall 2021', 'completed', [C('h', 'EEE', '2000', 3, 'B')]), // retake of e
    T('t4', 'Spring 2022', 'inprogress', [
      C('p1', 'HHH', '3000', 3, '', { prospective: { '2022-01': 'B', '2022-03': 'A' } }),
      C('p2', 'III', '3000', 4, '', { prospective: { '2022-01': 'C', '2022-02': 'B+' } }),
    ]),
  ],
});

test('grade points follow UNF, not 3.67/3.33', () => {
  assert.equal(gradePoints('A-'), 3.7); assert.equal(gradePoints('B+'), 3.3); assert.equal(gradePoints('B-'), 2.7);
  assert.equal(gradePoints('F'), 0); assert.equal(gradePoints('W'), null); assert.equal(gradePoints('P'), null);
});

test('per-course numbers: letters, F, W, NG, P and a 4-credit course', () => {
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 3, 'B+')), { attempted: 3, earned: 3, gpaHours: 3, qualityPoints: 9.9, points: 3.3 });
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 4, 'A-')), { attempted: 4, earned: 4, gpaHours: 4, qualityPoints: 14.8, points: 3.7 });
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 3, 'F')), { attempted: 3, earned: 0, gpaHours: 3, qualityPoints: 0, points: 0 });
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 3, 'W')), { attempted: 3, earned: 0, gpaHours: 0, qualityPoints: 0, points: null });
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 3, 'NG')), { attempted: 3, earned: 0, gpaHours: 0, qualityPoints: 0, points: null });
  assert.deepEqual(courseNumbers(C('x', 'A', '1', 3, 'P')), { attempted: 3, earned: 3, gpaHours: 0, qualityPoints: 0, points: null });
  assert.equal(courseNumbers(C('x', 'A', '1', 3, '')).attempted, null); // no final grade yet: nothing official
});

test('typed-over numbers win over the calculation', () => {
  const n = courseNumbers(C('x', 'A', '1', 3, 'B', { qualityPoints: 9.5, gpaHours: 3 }));
  assert.equal(n.qualityPoints, 9.5);
});

test('term and cumulative GPA', () => {
  const d = data();
  const t1 = termSummary(d, d.terms[0]);
  assert.deepEqual([t1.attempted, t1.earned, t1.gpaHours, t1.qualityPoints, t1.gpa], [13, 10, 7, 23.8, 3.4]);
  const t2 = termSummary(d, d.terms[1]);
  assert.deepEqual([t2.gpaHours, t2.qualityPoints, t2.gpa], [6, 6.9, 1.15]);
  assert.equal(cumulative(d, { through: 'Spring 2021' }).gpa, 2.36); // 30.7 / 13
  assert.equal(cumulative(d).gpa, 2.48); // every attempt counts: 39.7 / 16 (the in-progress term has no final grades)
});

test('a retake: all attempts count, or only the latest ("replace")', () => {
  const d = data();
  assert.equal(cumulative(d, { policy: 'all' }).gpa, 2.48);
  assert.equal(cumulative(d, { policy: 'replace' }).gpa, 3.05); // the first F no longer counts: 39.7 / 13
  const all = d.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name })));
  assert.deepEqual([...supersededIds(all, 'replace')], ['e']);
  assert.deepEqual([...supersededIds(all, 'all')], []);
});

test('the running cumulative GPA after each term', () => {
  const rows = cumulativeByTerm(data());
  assert.deepEqual(rows.map((r) => [r.term, r.cumulativeGpa]), [['Fall 2020', 3.4], ['Spring 2021', 2.36], ['Fall 2021', 2.48]]);
});

test('prospective GPA by month: carries the latest letter forward, never official', () => {
  const d = data();
  const jan = prospective(d, '2022-01');
  assert.deepEqual([jan.termGpa, jan.cumulativeGpa, jan.missing.length], [2.43, 2.47, 0]); // B+C
  const feb = prospective(d, '2022-02');
  assert.deepEqual([feb.termGpa, feb.cumulativeGpa], [3.17, 2.69]); // B (kept from Jan) + B+
  const mar = prospective(d, '2022-03');
  assert.deepEqual([mar.termGpa, mar.cumulativeGpa], [3.6, 2.82]); // A + B+
  const early = prospective(d, '2021-12');
  assert.equal(early.missing.length, 2); // no letters yet
  assert.equal(early.termGpa, null);
  assert.equal(early.cumulativeGpa, 2.48); // just the official record
  assert.equal(d.terms[3].courses[0].final, ''); // nothing was written back
});

test('rings', () => {
  const d = data();
  assert.equal(creditsPercent(d), 13); // 16 earned / 120
  assert.equal(requirementsPercent(d), 50); // met + in progress = 2 of 4; class lists ignored
  assert.equal(creditsPercent({ ...d, degreeCreditsTotal: 0 }), null);
});

test('terms sort newest first, courses stay in entry order', () => {
  assert.deepEqual(termsNewestFirst(data().terms).map((t) => t.name), ['Spring 2022', 'Fall 2021', 'Spring 2021', 'Fall 2020']);
});

test('grade-board months by season', () => {
  assert.deepEqual(defaultMonths('Spring 2026'), ['2026-01', '2026-02', '2026-03', '2026-04']);
  assert.deepEqual(defaultMonths('Fall 2026'), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(defaultMonths('nonsense'), []);
  assert.equal(monthLabel('2026-03'), 'Mar'); assert.equal(monthLabel('2026-03', true), 'Mar 2026');
  assert.equal(nextMonth('2026-12'), '2027-01'); assert.equal(nextMonth('2026-04'), '2026-05');
});
