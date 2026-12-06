// Board Y2 pieces of the YouTube star page: the week as lanes, the capacity count, each video's progress line, today's priority.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/stars/planner.js';
import { progressOf, priorityOf, whenLabel } from '../js/stars/yt-view.js';

const note = (postDate, stage = 'edit', cab = 'Scribbles') => ({ meta: { postDate, stage, channel: cab } });

test('weekLanes: a short posting Friday edits Mon-Wed, sends Thu, goes live Fri', () => {
  const plan = P.planFor(note('2026-12-11'), 'Scribbles'); // Fri
  const { days, rows } = P.weekLanes([{ id: 'a', title: 'Door gag', cab: 'Scribbles', stage: 'edit', plan }], '2026-12-08');
  assert.equal(days[0], '2026-12-07');
  const b = rows[0].blocks.map((x) => `${x.kind}:${x.from}-${x.to}:${x.label}`);
  assert.deepEqual(b, ['edit:1-2:EDIT · DAY 1–2', 'send:3-3:EDIT + SEND', 'post:4-4:LIVE']);
});

test('weekLanes: the script shows only while the video is before the edit, and spans split at Sunday', () => {
  const plan = P.planFor(note('2026-12-09', 'script', 'Anovelty'), 'Anovelty'); // Wed; edit 3.5 -> 4 days back over Sunday
  const { rows } = P.weekLanes([{ id: 'b', title: 'Long one', cab: 'Anovelty', stage: 'script', plan }], '2026-12-07');
  const kinds = rows[0].blocks.map((x) => x.kind);
  assert.ok(kinds.includes('edit') && kinds.includes('send') && kinds.includes('post'));
  assert.ok(rows[0].blocks.every((x) => x.to < 6), 'nothing lands on Sunday');
  const edited = P.weekLanes([{ id: 'b', title: 'Long one', cab: 'Anovelty', stage: 'edit', plan }], '2026-12-07').rows[0].blocks;
  assert.ok(!edited.some((x) => x.kind === 'script'));
});

test('weekLoad: booked, side quests and what is open of 6', () => {
  const load = { '2026-12-07': 1, '2026-12-08': 1, '2026-12-09': 0.5 };
  assert.deepEqual(P.weekLoad(load, '2026-12-08', { '2026-12-10': 0.5 }), { booked: 2.5, side: 0.5, open: 3, of: 6 });
});

test('windowToday: which day of the edit today is', () => {
  const plan = P.planFor(note('2026-12-11'), 'Scribbles');
  assert.deepEqual(P.windowToday(plan, '2026-12-09'), { stage: 'edit', day: 2, of: 3, due: '2026-12-10' });
  assert.equal(P.windowToday(plan, '2026-12-13'), null);
});

test('progressOf: words, the window day, the post date', () => {
  const today = '2026-12-09';
  const plan = P.planFor(note('2026-12-11'), 'Scribbles');
  const line = progressOf({ stage: 'edit', words: 310, postDate: '2026-12-11', plan, standing: P.standing(note('2026-12-11'), 'Scribbles', today) }, today);
  assert.equal(line, 'EDIT DAY 2 OF 3 · LIVE FRI');
  assert.equal(progressOf({ stage: 'idea', words: 0, postDate: null, plan: null, standing: { state: 'unplanned' } }, today), '0 / 1K · NO SCRIPT YET');
  assert.equal(progressOf({ stage: 'script', words: 310, postDate: null, plan: null, standing: { state: 'unplanned' } }, today), '310 / 1K · NO POST DATE');
  assert.equal(whenLabel('2026-12-24', today), 'DEC 24');
});

test('priorityOf: a catch-up beats the edit you are in', () => {
  const today = '2026-12-09';
  const mk = (id, title, post, stage) => { const n = note(post, stage); return { id, title, postDate: post, plan: P.planFor(n, 'Scribbles'), standing: P.standing(n, 'Scribbles', today) }; };
  const a = mk('a', 'Door gag', '2026-12-11', 'edit');
  assert.equal(priorityOf([a], today).text, 'DOOR GAG · EDIT, DAY 2 OF 3 · DUE THU');
  const late = mk('b', 'Missed one', '2026-12-07', 'edit');
  assert.match(priorityOf([a, late], today).text, /^CATCH UP · MISSED ONE/);
  assert.equal(priorityOf([], today), null);
});
