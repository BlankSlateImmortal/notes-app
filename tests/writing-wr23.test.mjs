// Boards WR2 / WR3: a Writing cabinet and one project. Stages move by hand and are logged; the outline comes from the headings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stageIndex, movePatch, rail, outlineOf, cabinetView, minutesOn, editedLabel } from '../js/stars/wr-model.js';

const at = (d, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const proj = (id, meta = {}, text = '', extra = {}) => ({ id, title: id, text, html: '', createdAt: at('2026-11-26'), updatedAt: at('2026-12-01'), meta: { cabinet: true, cab: 'Short', orbit: 'Short', ...meta }, ...extra });

test('a new project is at IDEA; moving is by hand and logs time and words; DONE goes to the shelf', () => {
  const n = proj('a', {}, 'word '.repeat(10));
  assert.equal(stageIndex(n), 0);
  n.meta = movePatch(n, 2, at('2026-12-02'));
  assert.equal(stageIndex(n), 2);
  assert.deepEqual(n.meta.wlog.at(-1), { s: 'draft2', at: at('2026-12-02'), w: 10 });
  n.meta = movePatch(n, 4, at('2026-12-05'));
  assert.equal(stageIndex(n), 4);
  assert.equal(n.meta.done, true);
  n.meta = movePatch(n, 3);
  assert.equal(n.meta.done, undefined);
});

test('the rail: done stages show when the next one was reached, NOW shows words of the goal', () => {
  const n = proj('a', { goal: 2000 }, 'word '.repeat(1240));
  n.meta = movePatch({ ...n, text: 'word '.repeat(1900) }, 2, at('2026-11-30'));
  const r = rail(n);
  assert.deepEqual(r.map((s) => s.state), ['done', 'done', 'now', 'later', 'later']);
  assert.equal(r[1].sub, '1,900 W · NOV 30');
  assert.equal(r[2].sub, '1,240 / 2,000 WORDS');
  assert.equal(r[4].sub, 'MOVES TO THE SHELF');
});

test('outline: headings with the words under each', () => {
  assert.deepEqual(outlineOf('<h2>I. The ship</h2><p>one two three</p><h2>II. The logbook</h2><p>four five</p>'), [{ title: 'I. The ship', words: 3 }, { title: 'II. The logbook', words: 2 }]);
});

test('cabinetView: open folders, the shelf, words and writing time in 30 days, finished this year', () => {
  const notes = [proj('a', { goal: 2000, st: { a: 2, b: 2, c: 1, d: 0 } }, 'word '.repeat(1240)), proj('b', { voice: 'x' }, 'word '.repeat(310), { createdAt: at('2026-11-27') }), proj('c', { done: true, doneAt: at('2026-11-14') }, 'word '.repeat(2400))];
  const events = [{ kind: 'words', ref: 'a', n: 100, at: at('2026-12-01', 9), id: '1' }, { kind: 'words', ref: 'a', n: 400, at: at('2026-12-01', 11), id: '2' },
    { kind: 'focus', room: 'writing', ref: 'a', start: at('2026-12-01', 9), end: at('2026-12-01', 10) }];
  const V = cabinetView({ cab: { id: 'Short', name: 'Short fiction' }, notes, events, now: at('2026-12-06'), yearGoal: 10 });
  assert.equal(V.used, 2);
  assert.deepEqual(V.folders.map((f) => f.stage), ['DRAFT 2', 'IDEA']);
  assert.match(V.folders[0].line, /^1,240 \/ 2,000 WORDS · EDITED /);
  assert.match(V.folders[1].line, /FROM A VOICE NOTE · NO GOAL SET/);
  assert.deepEqual(V.shelf.map((s) => [s.title, s.words, s.when]), [['c', 2400, 'NOV 14']]);
  assert.equal(V.stats.min30, 60);
  assert.equal(V.stats.wph, V.stats.words30);
  assert.equal(V.stats.finishedYear, 1);
});

test('minutesOn counts only this room and these notes; editedLabel reads like the board', () => {
  const ev = [{ kind: 'focus', room: 'writing', ref: 'a', start: 0, end: 30 * 60000 }, { kind: 'focus', room: 'youtube', ref: 'a', start: 0, end: 60000 }];
  assert.equal(minutesOn(ev, ['a'], 0), 30);
  assert.equal(editedLabel(at('2026-11-28'), at('2026-12-06')), 'EDITED 28 NOV');
  assert.equal(editedLabel(at('2026-12-06', 9), at('2026-12-06', 15)), 'EDITED TODAY');
});
