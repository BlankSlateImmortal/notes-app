// Boards Y3 (one video) and Y5 (a cabinet + the ideas tray): cabinets are genres with a default channel; the video page's rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCabinet, setCabinetInfo, cabChannel, cabRanked, channelOf, pinCabs, cabinetsOf, cabOf, ringOf } from '../js/stars/cabinets.js';
import { railOf, deadlinesOf, nextMark, daysOf, spanDate, dayLabel, hm, railIndex, ideaKind, folderFill } from '../js/stars/yt-video-model.js';
import { planFor } from '../js/stars/planner.js';
import { youtubeView } from '../js/stars/yt-view.js';

const vid = (id, meta = {}, extra = {}) => ({ id, vaultId: 'youtube', title: id, text: '', createdAt: 0, updatedAt: 0, meta: { stage: 'idea', ...meta }, ...extra });

test('a cabinet is a genre with a default channel and a ranking choice', () => {
  const r = addCabinet([], 'Horror shorts', { channel: 'Scribbles' });
  assert.deepEqual(r.list[0], { id: 'Horror shorts', name: 'Horror shorts', channel: 'Scribbles' });
  assert.equal(cabChannel(r.list[0]), 'Scribbles');
  assert.equal(cabRanked(r.list[0]), false, 'a Scribbles cabinet is portfolio by default');
  const r2 = addCabinet(r.list, 'Longform', { channel: 'Anovelty', rank: true });
  assert.equal(cabRanked(r2.list[1]), true);
  assert.equal(addCabinet([], 'X', { channel: 'Nope' }).list[0].channel, null, 'an unknown channel is none');
  const s = setCabinetInfo(r2.list, 'Horror shorts', { rank: true, channel: 'Anovelty' });
  assert.equal(cabRanked(s.list[0]), true); assert.equal(cabChannel(s.list[0]), 'Anovelty');
  assert.ok(setCabinetInfo([], 'x', {}).error);
});

test('the old channel cabinets keep their channel; a video keeps its own channel, else the cabinet\'s', () => {
  assert.equal(cabChannel({ id: 'Anovelty', name: 'Anovelty' }), 'Anovelty');
  assert.equal(cabChannel({ id: 'Anovelty', name: 'Anovelty', channel: null }), null, 'set to none on purpose');
  assert.equal(cabChannel({ id: 'Horror shorts', name: 'Horror shorts' }), null);
  const cab = { id: 'Horror shorts', name: 'Horror shorts', channel: 'Scribbles' };
  assert.equal(channelOf(vid('a'), cab), 'Scribbles');
  assert.equal(channelOf(vid('a', { channel: 'Anovelty' }), cab), 'Anovelty');
  assert.equal(channelOf(vid('a', { channel: 'Horror shorts' }), cab), 'Scribbles', 'a genre name in the channel field is not a channel');
});

test('cabinets keep their channel and ranking through cabinetsOf, and rings carry them', () => {
  const stored = { youtube: [{ id: 'Horror shorts', name: 'Horror shorts', channel: 'Scribbles' }, { id: 'Longform', name: 'Longform', channel: 'Anovelty' }] };
  const cabs = cabinetsOf('youtube', { stored });
  assert.equal(cabs[1].channel, 'Anovelty');
  const ring = ringOf(cabs[0], 'youtube', []);
  assert.equal(ring.channel, 'Scribbles'); assert.equal(ring.ranked, false);
});

test('pinning: an old video placed by its channel gets meta.cab, so changing its channel never moves it', () => {
  const old = vid('old', { channel: 'Anovelty' });
  const pinned = vid('p', { channel: 'Anovelty', cab: 'Longform' });
  const ps = pinCabs([old, pinned, vid('loose', { loose: true })]);
  assert.deepEqual(ps, [{ id: 'old', meta: { cab: 'Anovelty' } }]);
  const moved = { ...old, meta: { ...old.meta, cab: 'Anovelty', channel: 'Scribbles' } };
  assert.equal(cabOf(moved, 'youtube'), 'Anovelty');
});

test('the ranking leaves out cabinets that chose not to be ranked', () => {
  const stored = { youtube: [{ id: 'Horror shorts', name: 'Horror shorts', channel: 'Scribbles' }, { id: 'Longform', name: 'Longform', channel: 'Anovelty' }] };
  const v = youtubeView({ notes: [], stored, today: '2026-12-07' });
  assert.deepEqual(v.rank.map((r) => r.cab), ['Longform']);
});

test('the stage rail: six steps, film counts as the edit, dates from the log and the plan', () => {
  assert.equal(railIndex('film'), 2); assert.equal(railIndex('posted'), 5); assert.equal(railIndex(undefined), 0);
  const day = (s) => Date.parse(`${s}T12:00:00`);
  const n = vid('d', { stage: 'edit', postDate: '2026-12-11', scriptMs: 7800000, log: [{ s: 'idea', at: day('2026-12-07') }, { s: 'script', at: day('2026-12-07') }, { s: 'edit', at: day('2026-12-08') }] });
  const plan = planFor(n, 'Longform');
  const rail = railOf(n, plan, '2026-12-08');
  assert.deepEqual(rail.map((r) => r.state), ['done', 'done', 'now', 'next', 'next', 'next']);
  assert.equal(rail[0].sub, 'MON DEC 7');
  assert.equal(rail[1].sub, 'TUE DEC 8 · 2 H 10');
  assert.match(rail[2].name, /EDIT · NOW/); assert.match(rail[2].sub, /DAY \d OF \d · DUE THU DEC 10/);
  assert.equal(rail[3].sub, 'MADE, NOT SENT');
  assert.equal(rail[4].sub, 'BY THU DEC 10 · COUNTS AS ON TIME');
  assert.equal(rail[5].sub, 'FRI DEC 11 · PASTE THE LINK');
  assert.ok(railOf(vid('s', { stage: 'scrapped' }), null, '2026-12-08').every((r) => r.state === 'next'));
});

test('deadlines, the next mark, days since start, a span date', () => {
  const n = vid('d', { stage: 'edit', postDate: '2026-12-11' });
  const dl = deadlinesOf(n, planFor(n, 'Longform'));
  assert.deepEqual(dl.map((x) => [x.k, x.done]), [['SCRIPT', true], ['EDIT', false], ['SCHEDULE', false], ['LIVE', false]]);
  assert.deepEqual(deadlinesOf(n, null), []);
  assert.deepEqual(['idea', 'film', 'ready', 'scheduled', 'posted'].map(nextMark), ['ready', 'ready', 'scheduled', 'posted', null]);
  const d = daysOf(vid('x', { postDate: '2026-12-11', log: [{ s: 'idea', at: Date.parse('2026-12-07T12:00:00') }] }), '2026-12-10');
  assert.deepEqual(d, { since: 4, of: 5 });
  assert.equal(spanDate('week', '2026-12-07'), '2026-12-14');
  assert.equal(spanDate('month', '2026-12-07'), '2027-01-06');
  assert.equal(spanDate('custom', '2026-12-07'), null);
  assert.equal(dayLabel('2026-12-13'), 'SUN DEC 13'); assert.equal(dayLabel('nope'), '');
  assert.equal(hm(40 * 60000), '40 M'); assert.equal(hm(130 * 60000), '2 H 10');
});

test('the tray: what kind of idea, and how full a folder is', () => {
  assert.equal(ideaKind(vid('v', { voice: { id: 'b' } })), 'voice');
  assert.equal(ideaKind(vid('s', { source: { v: 'tv', id: '1', title: 'Overgeared' } })), 'show');
  assert.equal(ideaKind(vid('t', { source: { v: 'writing', id: '1' } })), 'typed');
  assert.equal(folderFill(vid('e', { stage: 'ready' }, { title: 'x' })), 1);
  assert.ok(folderFill(vid('i', {}, { title: '' })) < 0.2);
});
