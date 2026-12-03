// Life's fixed parts (js/life/defs.js): quick add, Cindy, the money maths, the one-year countdown, the core orbit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick, cindyTrue, cindySets, monthsToGoal, cashFlow, countdown, PLAN_DEFAULTS, PROGRAMS, addDays } from '../js/life/defs.js';
import { withLife } from '../js/cabinet/orbit.js';

const T = '2026-12-03';

test('quick add reads spending, with a category and a stream', () => {
  const p = parseQuick('spent 42 on software', T);
  assert.equal(p.kind, 'tx');
  assert.equal(p.doc.type, 'expense');
  assert.equal(p.doc.amount, 42);
  assert.equal(p.doc.cat, 'Software & tools');
  assert.equal(p.doc.description, 'Software');
  assert.equal(p.doc.date, T);
});
test('quick add reads income and its stream', () => {
  const p = parseQuick('got paid 300 for editing', T);
  assert.equal(p.doc.type, 'income');
  assert.equal(p.doc.stream, 'Editing');
  assert.equal(parseQuick('adsense 45', T).doc.stream, 'YouTube');
});
test('quick add: yesterday, funds, tax, and nonsense', () => {
  assert.equal(parseQuick('spent 35 on uber yesterday', T).doc.date, addDays(T, -1));
  assert.equal(parseQuick('spent 35 on uber yesterday', T).doc.cat, 'Transport');
  const f = parseQuick('put 200 in moving fund', T);
  assert.deepEqual([f.kind, f.key, f.amount, f.out], ['fund', 'moveBalance', 200, false]);
  assert.equal(parseQuick('paid 400 income tax', T).doc.type, 'tax');
  assert.ok(parseQuick('hello', T).error);
  assert.ok(parseQuick('bought stuff', T).error);
});
test('Cindy: true sets follow the weakest exercise, total sets = reps ÷ 30', () => {
  assert.equal(cindyTrue(62, 140, 210), 12);
  assert.equal(cindySets(62, 140, 210), 13.73);
});
test('money: cash flow and the $1M estimate', () => {
  const d = { ...PLAN_DEFAULTS, editing: 1000, youtube: 500, business: 500, taxReserve: 25, livingCosts: 800, monthlyInvest: 200, actualEditing: 300 };
  const f = cashFlow(d);
  assert.deepEqual([f.total, f.actual, f.gap, f.after, f.surplus, f.left], [2000, 300, 1700, 1500, 700, 500]);
  assert.equal(monthsToGoal(0, 0), null);
  assert.equal(monthsToGoal(2e6, 0), 0);
  assert.ok(monthsToGoal(10000, 1000) > 200);
});
test('no personal money figures ship in the code', () => {
  const nums = ['editing', 'youtube', 'business', 'livingCosts', 'moveTarget', 'parentsTarget', 'investmentBalance', 'monthlyInvest'].map((k) => PLAN_DEFAULTS[k]);
  assert.ok(nums.every((n) => n === 0));
});
test('countdown: days left and the share of the year gone', () => {
  const c = countdown(new Date(2026, 11, 3, 12, 0, 0));
  assert.equal(c.days, 327);
  assert.equal(c.clock, '12:00:00');
  assert.ok(c.pct > 9 && c.pct < 11);
  assert.equal(countdown(new Date(2028, 0, 1)).days, 0);
});
test('both programs are complete: every weekday has a day', () => {
  Object.values(PROGRAMS).forEach((p) => p.byWeekday.forEach((d) => assert.ok(p.days[d], d)));
});
test('Life is always the inner orbit; its moons are the channels', () => {
  const out = withLife([{ id: 'hobbies', rank: 0, folders: [] }, { id: 'work', rank: 1, folders: [] }], { last: { food: 5 } });
  assert.deepEqual(out.map((c) => [c.id, c.rank]), [['life', 0], ['hobbies', 1], ['work', 2]]);
  assert.deepEqual(out[0].folders.map((f) => f.href), ['#/life/101', '#/life/201', '#/life/301', '#/life/401']);
  assert.equal(out[0].folders[0].last, 5);
});
