// Tests for the off-computer checklist (js/life/tasks.js). Made-up data only.
//   node --test tests/tasks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { addTask, setDone, editTask, removeTask, clearDone, todo, finished, summary, whenLabel, MAX_TEXT } from '../js/life/tasks.js';
import { SPECS, flatten, applyEntries } from '../js/life/entries.js';

const T0 = new Date(2026, 11, 4, 15, 0, 0).getTime();
const H = 3600000;
const fresh = () => ({ tasks: [], meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], tracked: [], tax: { transactions: [] }, targets: {}, plan: {} });

test('add: trimmed and capped; blank and an open duplicate are refused', () => {
  const L = fresh();
  assert.equal(addTask(L, '   ', T0), null);
  const a = addTask(L, '  Clean   the car ', T0);
  assert.equal(a.text, 'Clean the car');
  assert.equal(addTask(L, 'clean the CAR', T0), null);
  assert.equal(addTask(L, 'x'.repeat(500), T0).text.length, MAX_TEXT);
  assert.equal(L.tasks.length, 2);
});

test('tick, untick, edit, remove', () => {
  const L = fresh();
  const a = addTask(L, 'Rake the leaves', T0);
  assert.equal(setDone(L, a.id, true, T0 + H).doneAt, T0 + H);
  assert.equal(setDone(L, a.id, false).doneAt, null);
  assert.equal(setDone(L, 'nope', true), null);
  assert.equal(editTask(L, a.id, ' Rake the front yard ').text, 'Rake the front yard');
  assert.equal(editTask(L, a.id, '  '), null);
  assert.equal(removeTask(L, a.id), true);
  assert.equal(removeTask(L, a.id), false);
});

test('a done task can be added again; to do is oldest first, done is newest first', () => {
  const L = fresh();
  const a = addTask(L, 'Wash the car', T0), b = addTask(L, 'Take out the trash', T0 + H), c = addTask(L, 'Mow the lawn', T0 + 2 * H);
  setDone(L, a.id, true, T0 + 3 * H); setDone(L, c.id, true, T0 + 4 * H);
  assert.deepEqual(todo(L).map((t) => t.text), ['Take out the trash']);
  assert.deepEqual(finished(L).map((t) => t.text), ['Mow the lawn', 'Wash the car']);
  assert.ok(addTask(L, 'wash the car', T0 + 5 * H)); // the old one is done, so this is a new task
  assert.equal(todo(L)[0].text, 'Take out the trash');
});

test('clear done removes only the ticked ones; summary counts today', () => {
  const L = fresh();
  const a = addTask(L, 'A task', T0), b = addTask(L, 'B task', T0), c = addTask(L, 'C task', T0);
  setDone(L, a.id, true, T0); setDone(L, b.id, true, T0 - 2 * 86400000);
  assert.deepEqual(summary(L, T0 + H), { open: 1, done: 2, doneToday: 1 });
  assert.equal(clearDone(L), 2);
  assert.deepEqual(L.tasks.map((t) => t.id), [c.id]);
});

test('when labels', () => {
  assert.equal(whenLabel(T0, T0 + H), 'TODAY');
  assert.equal(whenLabel(T0 - 86400000, T0), 'YESTERDAY');
  assert.equal(whenLabel(T0 - 3 * 86400000, T0), '3 DAYS AGO');
  assert.equal(whenLabel(null), '');
});

test('tasks sync with the rest of Life: one entry each, a delete is a tombstone-able removal', () => {
  assert.ok(SPECS.tasks, 'tasks is a Life collection');
  const L = fresh();
  const a = addTask(L, 'Clean the car', T0);
  const flat = flatten(L);
  assert.deepEqual(flat[`tasks/${a.id}`].text, 'Clean the car');
  const M = fresh();
  const touched = applyEntries(M, { [`tasks/${a.id}`]: flat[`tasks/${a.id}`] });
  assert.deepEqual(M.tasks.map((t) => t.text), ['Clean the car']);
  assert.ok(touched.includes('tasks'));
  applyEntries(M, { [`tasks/${a.id}`]: { deleted: true } });
  assert.equal(M.tasks.length, 0);
});
