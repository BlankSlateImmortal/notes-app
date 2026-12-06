// Board WR1: words written per day from `words` snapshots, and the Writing star page's numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wordsWritten, isValid, makeEvent } from '../js/events.js';
import { writingExtras } from '../js/stars/yt-view.js';

const at = (d, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const ev = (ref, n, d, h) => ({ id: `${ref}-${n}`, kind: 'words', ref, n, at: at(d, h) });

test('a words event is valid; a bad count is not', () => {
  assert.ok(isValid(makeEvent({ device: 'lap-test', kind: 'words', ref: 'n1', n: 120 })));
  assert.throws(() => makeEvent({ device: 'lap-test', kind: 'words', ref: 'n1', n: -3 }));
});

test('wordsWritten: growth counts, deleting never subtracts, an old note starts from its first snapshot', () => {
  const notes = [{ id: 'new', createdAt: at('2026-12-07', 9) }, { id: 'old', createdAt: at('2026-11-01') }];
  const evs = [ev('new', 300, '2026-12-07', 10), ev('new', 640, '2026-12-07', 15), ev('new', 600, '2026-12-08', 9), ev('new', 900, '2026-12-08', 11),
    ev('old', 5000, '2026-12-07', 10), ev('old', 5200, '2026-12-08', 10)];
  const w = wordsWritten(evs, notes);
  assert.equal(w.days['2026-12-07'], 640);
  assert.equal(w.days['2026-12-08'], 300 + 200);
  assert.deepEqual(w.notes.old, { '2026-12-08': 200 });
});

test('writingExtras: cabinets rank by words in 30 days; this week and last week add up', () => {
  const live = [{ id: 'a', createdAt: at('2026-12-01'), meta: { cab: 'Stories' } }, { id: 'b', createdAt: at('2026-12-02', 9), meta: { cab: 'Scripting' } }];
  const cabs = [{ id: 'Stories', name: 'Stories' }, { id: 'Scripting', name: 'Scripting' }];
  const evs = [ev('a', 100, '2026-12-01'), ev('b', 400, '2026-12-02'), ev('b', 900, '2026-12-08')];
  const x = writingExtras({ live, cabs, rings: [], events: evs, today: '2026-12-09' });
  assert.equal(x.rank.find((r) => r.cab === 'Scripting').rank, 1);
  assert.equal(x.rank.find((r) => r.cab === 'Stories').rank, 2);
  assert.equal(x.words.total, 500);
  assert.equal(x.words.lastWeek, 500);
});
