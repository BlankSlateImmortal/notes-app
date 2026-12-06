import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, cleanLine, emptyDay, rollOver, addGoal, toggleGoal, removeGoal, progress } from '../js/goals.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('dayKey is the local calendar day', () => {
  assert.equal(dayKey(at(2026, 12, 4, 23)), '2026-12-04');
  assert.equal(dayKey(at(2026, 1, 9, 0)), '2026-01-09');
});

test('cleanLine trims, collapses spaces and caps', () => {
  assert.equal(cleanLine('  edit   the  door gag '), 'edit the door gag');
  assert.equal(cleanLine('   '), '');
  assert.equal(cleanLine('x'.repeat(300)).length, 100);
});

test('addGoal refuses blanks, repeats of an open goal, and a ninth goal', () => {
  let s = emptyDay(at(2026, 12, 4));
  assert.equal(addGoal(s, '  ', 1), s);
  s = addGoal(s, 'Script the Anovelty video', 1);
  assert.equal(s.items.length, 1);
  assert.equal(addGoal(s, 'script the anovelty VIDEO', 2), s); // same line while open
  for (let i = 0; i < 7; i++) s = addGoal(s, `goal ${i}`, 10 + i);
  assert.equal(s.items.length, 8);
  assert.equal(addGoal(s, 'one too many', 99), s);
});

test('a finished goal can be added again', () => {
  let s = addGoal(emptyDay(at(2026, 12, 4)), 'Post the short', 1);
  s = toggleGoal(s, s.items[0].id, 5);
  s = addGoal(s, 'Post the short', 6);
  assert.equal(s.items.length, 2);
});

test('toggle sets and clears the time; remove drops one; progress counts', () => {
  let s = addGoal(addGoal(emptyDay(at(2026, 12, 4)), 'a', 1), 'b', 2);
  const [a, b] = s.items;
  s = toggleGoal(s, a.id, 777);
  assert.equal(s.items[0].doneAt, 777);
  assert.deepEqual(progress(s), { done: 1, total: 2 });
  s = toggleGoal(s, a.id, 888);
  assert.equal(s.items[0].doneAt, null);
  s = removeGoal(s, b.id);
  assert.deepEqual(progress(s), { done: 0, total: 1 });
});

test('rollOver keeps today, archives a past day that had goals, drops an empty one', () => {
  const mon = addGoal(emptyDay(at(2026, 12, 7)), 'edit', 1);
  assert.deepEqual(rollOver(mon, at(2026, 12, 7, 23)), { state: mon, archived: null });
  const next = rollOver(mon, at(2026, 12, 8, 9));
  assert.equal(next.archived, mon);
  assert.deepEqual(next.state, emptyDay(at(2026, 12, 8, 9)));
  assert.equal(rollOver(emptyDay(at(2026, 12, 7)), at(2026, 12, 8)).archived, null);
  assert.deepEqual(rollOver(null, at(2026, 12, 8)).state, emptyDay(at(2026, 12, 8)));
});

test('rollOver follows the work day when it is given: goals set at 23:00 survive midnight', () => {
  const late = { day: '2026-12-08', items: [{ id: 'g', text: 'x', done: false, doneAt: null }] };
  assert.equal(rollOver(late, at(2026, 12, 9, 1), '2026-12-08').state, late, 'still the 8th by the work day');
  assert.equal(rollOver(late, at(2026, 12, 9, 9), '2026-12-09').archived, late, 'the next work day archives it');
});
