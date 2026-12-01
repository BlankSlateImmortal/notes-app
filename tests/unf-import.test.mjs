// Tests for the UNF import, grade forgiveness history and credit-rule rows. Made-up data only (this repo is public).
//   node --test tests/unf-import.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { importUnf, exportUnf } from '../js/unf-import.js';
import { emptyUnf } from '../js/unf.js';
import { cumulative, cumulativeByTerm, creditsPercent } from '../js/unf-gpa.js';
import { rowState, requirementsPercent } from '../js/unf-dw.js';

const file = () => ({
  kind: 'vaults-unf', repeatPolicy: 'replace', degreeCreditsTotal: 20, clearOverrides: true,
  terms: [
    { name: 'Fall 2020', status: 'completed', courses: [{ subject: 'AAA', number: '3000', title: 'A', credits: 3, final: 'F' }, { subject: 'BBB', number: '1000', title: 'B', credits: 3, final: 'A' }] },
    { name: 'Spring 2021', status: 'inprogress', courses: [
      { subject: 'AAA', number: '3000', title: 'A', credits: 3, final: '' },
      { subject: 'TBD', number: '', title: 'Mystery one', credits: 3, final: '' },
      { subject: 'TBD', number: '', title: 'Mystery two', credits: 3, final: '' }] },
  ],
  requirements: [{ title: 'Core', kind: 'requirement', state: 'auto', rows: [
    { label: 'A course', linkCode: 'AAA 3000', minGrade: 'C', state: 'notmet' },
    { label: 'Not taken', linkCode: 'ZZZ 4000', state: 'notmet' },
    { label: 'Upper 6', rule: { kind: 'upper', credits: 6 }, state: 'notmet' }] }],
});

test('import merges without deleting typed things, and twice is the same as once', () => {
  const d = emptyUnf();
  d.header.name = 'Typed name'; d.rings.credits = 45;
  importUnf(d, file());
  importUnf(d, file());
  assert.equal(d.header.name, 'Typed name');
  assert.equal(d.rings.credits, null); // clearOverrides: calculated now
  assert.equal(d.terms.length, 2);
  assert.equal(d.terms[1].courses.length, 3); // TBD courses matched by title, not merged into one
  assert.equal(d.requirements[0].rows.length, 3);
});

test('forgiveness: the F counts until the repeat posts, then drops out; history stays as it was', () => {
  const d = emptyUnf(); importUnf(d, file());
  assert.equal(cumulative(d).gpa, 2.0); // F + A = 12 / 6, repeat not posted yet
  const s21 = d.terms[1];
  s21.courses[0].final = 'B'; s21.courses[1].final = 'A'; s21.courses[2].final = 'A';
  const rows = cumulativeByTerm(d);
  assert.equal(rows[0].cumulativeGpa, 2.0); // Fall 2020 as the transcript showed it then
  assert.equal(rows[1].cumulativeGpa, 3.75); // (A 12 + B 9 + A 12 + A 12) / 12, the F is gone
  assert.equal(cumulative(d).gpaHours, 12);
  assert.equal(creditsPercent(d), 60); // 12 earned of 20; the forgiven F earns nothing
});

test('requirement rows follow their code and credit rules live', () => {
  const d = emptyUnf(); importUnf(d, file());
  const [a, z, up] = d.requirements[0].rows;
  assert.equal(rowState(a, d), 'inprogress'); // latest attempt is in progress
  assert.equal(rowState(z, d), 'notmet');
  assert.equal(rowState(up, d), 'notmet'); // 0 upper earned + 3 pending < 6
  d.terms.push({ id: 'x', name: 'Fall 2021', status: 'completed', months: [], courses: [{ id: 'z1', subject: 'ZZZ', number: '4000', credits: 3, final: 'B', prospective: {} }] });
  d.terms[1].courses[0].final = 'C';
  assert.equal(rowState(a, d), 'met');
  assert.equal(rowState(z, d), 'met'); // a course added later links itself
  assert.equal(rowState(up, d), 'met'); // 3 (AAA retake) + 3 (ZZZ) upper-level
  assert.equal(requirementsPercent(d), 100);
});

test('a full export replaces everything', () => {
  const d = emptyUnf(); importUnf(d, file());
  const e = emptyUnf(); e.header.name = 'old';
  importUnf(e, JSON.parse(JSON.stringify(exportUnf(d))));
  assert.equal(e.header.name, '');
  assert.equal(e.terms.length, 2);
});

test('a course entered as TBD gets its real code by matchTitle, header and schedule come in', () => {
  const d = emptyUnf(); importUnf(d, file());
  importUnf(d, { kind: 'vaults-unf',
    header: { studentId: 'X1', gradesName: 'Made Up' },
    terms: [{ name: 'Spring 2021', courses: [{ subject: 'QQQ', number: '4000', title: 'Real title', matchTitle: 'Mystery one', needsConfirm: '' }] }],
    schedule: [{ code: 'QQQ4000', title: 'Real title', days: ['M'], start: '09:00', end: '10:15' }] });
  const t = d.terms[1];
  assert.equal(t.courses.length, 3); // renamed, not added
  assert.equal(t.courses[1].subject, 'QQQ');
  assert.equal(t.courses[1].matchTitle, undefined);
  assert.equal(d.header.studentId, 'X1');
  assert.equal(d.schedule.length, 1);
});
