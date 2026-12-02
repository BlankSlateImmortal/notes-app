// Tests for the Degree Works logic (School plan 2.2). Made-up data only.
//   node --test tests/unf-dw.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { rowState, rowCredits, sectionState, sectionCredits, findCourse, STANDARD_SECTIONS } from '../js/unf-dw.js';

const C = (id, credits, final) => ({ id, subject: 'AAA', number: '1', credits, final, prospective: {} });
const data = {
  terms: [
    { id: 't1', name: 'Fall 2020', status: 'completed', courses: [C('a', 3, 'B'), C('b', 3, 'D'), C('c', 3, 'W'), C('p', 3, 'P'), C('f', 3, 'F')] },
    { id: 't2', name: 'Spring 2021', status: 'inprogress', courses: [C('x', 4, '')] },
  ],
};
const row = (extra) => ({ id: 'r', label: 'L', state: 'notmet', courseId: null, minGrade: 'C', credits: null, ...extra });

test('a row follows its course', () => {
  assert.equal(rowState(row({ courseId: 'a' }), data), 'met'); // B passes the C rule
  assert.equal(rowState(row({ courseId: 'b' }), data), 'notmet'); // D is below C
  assert.equal(rowState(row({ courseId: 'b', minGrade: 'D' }), data), 'met');
  assert.equal(rowState(row({ courseId: 'b', minGrade: '' }), data), 'met');
  assert.equal(rowState(row({ courseId: 'c' }), data), 'notmet'); // W
  assert.equal(rowState(row({ courseId: 'f' }), data), 'notmet');
  assert.equal(rowState(row({ courseId: 'p' }), data), 'met'); // pass
  assert.equal(rowState(row({ courseId: 'x' }), data), 'inprogress'); // in-progress term, no grade yet
});

test('a row with no course keeps its typed state', () => {
  assert.equal(rowState(row({ state: 'nearly' }), data), 'nearly');
  assert.equal(rowState(row({ courseId: 'gone', state: 'met' }), data), 'met'); // a deleted course: typed state stays
});

test('credits come from met or in-progress courses only', () => {
  assert.equal(rowCredits(row({ courseId: 'a' }), data), 3);
  assert.equal(rowCredits(row({ courseId: 'b' }), data), 0);
  assert.equal(rowCredits(row({ courseId: 'x' }), data), 4);
  assert.equal(rowCredits(row({ state: 'met', credits: 2 }), data), 2); // credit typed by hand
});

test('section badge: automatic needs every row met; typed wins otherwise', () => {
  const all = { state: 'auto', rows: [row({ courseId: 'a' }), row({ courseId: 'p' })] };
  assert.equal(sectionState(all, data), 'met');
  const some = { state: 'auto', rows: [row({ courseId: 'a' }), row({ courseId: 'x' })] };
  assert.equal(sectionState(some, data), 'notmet'); // in progress is not met yet
  assert.equal(sectionState({ state: 'auto', rows: [] }, data), 'notmet');
  assert.equal(sectionState({ state: 'met', rows: [] }, data), 'met');
});

test('credits applied: typed wins, else the rows, class lists sum their credits', () => {
  const sec = { kind: 'requirement', creditsApplied: null, rows: [row({ courseId: 'a' }), row({ courseId: 'b' }), row({ courseId: 'x' })] };
  assert.equal(sectionCredits(sec, data), 7); // 3 + 0 + 4
  assert.equal(sectionCredits({ ...sec, creditsApplied: 5 }, data), 5);
  assert.equal(sectionCredits({ kind: 'classes', creditsApplied: null, rows: [{ credits: 3 }, { credits: 3 }] }, data), 6);
  assert.equal(findCourse(data, 'x').termStatus, 'inprogress');
});

test('the standard sections are the catalog headings in the print order', () => {
  assert.equal(STANDARD_SECTIONS.length, 10);
  assert.equal(STANDARD_SECTIONS[1].rows.length, 6);
  assert.equal(STANDARD_SECTIONS[5].rows.length, 8);
  assert.deepEqual(STANDARD_SECTIONS.slice(-2).map((s) => s.kind), ['classes', 'classes']);
});

test('a group line follows several codes; heading lines and section GPA', async () => {
  const { rowState: rs, rowCredits: rc, sectionGpa, sectionState: ss } = await import('../js/unf-dw.js');
  const mk = (s, n, cr, f) => ({ id: s + n, subject: s, number: n, credits: cr, final: f });
  const data = { repeatPolicy: 'all', terms: [
    { name: 'Fall 2024', status: 'completed', courses: [mk('POS', '2041', 3, 'B'), mk('MAC', '1147', 4, 'C')] },
    { name: 'Fall 2026', status: 'inprogress', courses: [mk('ECO', '2013', 3, '')] }] };
  const row = (linkCode, extra = {}) => ({ label: 'x', state: 'notmet', minGrade: 'C', linkCode, ...extra });
  assert.equal(rs(row('POS 2041, MAC 1147'), data), 'met');
  assert.equal(rs(row('POS 2041, ECO 2013'), data), 'inprogress');
  assert.equal(rs(row('POS 2041, AAA 1000'), data), 'notmet'); // not taken yet
  assert.equal(rc(row('POS 2041, ECO 2013, AAA 1000'), data), 6); // passed + in progress count, the missing one does not
  assert.equal(rs(row('', { state: 'none' }), data), 'none');
  const sec = { state: 'auto', gpa: null, rows: [row('', { state: 'none' }), row('POS 2041, MAC 1147')] };
  assert.equal(ss(sec, data), 'met'); // the heading line does not hold the badge back
  assert.equal(sectionGpa(sec, data), Math.round(((3 * 3 + 2 * 4) / 7) * 100) / 100);
  assert.equal(sectionGpa({ ...sec, gpa: 2.5 }, data), 2.5); // typed wins
});
