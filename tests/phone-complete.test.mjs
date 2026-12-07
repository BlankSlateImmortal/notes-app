// The phone app against its boards: side-quest templates with people and BLOCKS THE DAY, the suggestion after two repeats,
// and a whole-day quest blocking the planner day; the stopwatch's SIDE QUEST kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTemplate, questPayload, suggestTemplates } from '../js/quests.js';
import { tasksFor, GOALS, isValid, makeEvent } from '../js/events.js';

test('a template keeps its people and whether it blocks the day; a quest made from it carries both', () => {
  const t = cleanTemplate({ name: 'Road trip', hours: 8, minis: 'Photos\nPlan', people: ['A', ' B ', ''], block: true });
  assert.deepEqual(t.people, ['A', 'B']); assert.equal(t.block, true);
  assert.equal(cleanTemplate({ name: 'Yard' }).block, undefined);
  const q = questPayload({ template: t, date: '2026-12-08' });
  assert.equal(q.block, 1); assert.deepEqual(q.people, ['A', 'B']); assert.equal(q.hours, 8);
});

test('a whole-day quest shows as blocking; people come through on the task', () => {
  const add = makeEvent({ device: 'ph-x', at: 1, kind: 'task', ...questPayload({ template: cleanTemplate({ name: 'Road trip', block: true, people: ['A'] }), date: '2026-12-08' }) });
  assert.ok(isValid(add));
  const [t] = tasksFor([add], '2026-12-08');
  assert.equal(t.block, 1); assert.deepEqual(t.people, ['A']);
});

test('the app suggests a template after the same free-form quest twice', () => {
  const tasks = [{ side: true, title: 'Game night', minis: [] }, { side: true, title: 'Bowling', minis: [{ text: 'Shoes' }] }, { side: true, title: 'bowling ', minis: [] }];
  assert.deepEqual(suggestTemplates(tasks, [{ name: 'Game night' }]).map((s) => [s.name, s.count, s.minis]), [['Bowling', 2, ['Shoes']]]);
});

test('the stopwatch has a SIDE QUEST kind', () => {
  assert.ok(GOALS.includes('side'));
  assert.ok(isValid(makeEvent({ device: 'ph-x', at: 2, kind: 'stopwatch', goal: 'side', start: 1, end: 60001 })));
});
