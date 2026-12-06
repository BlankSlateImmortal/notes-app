// Board Y4: the YouTube room's numbers. Counts add up across weeks, rates show the newest week, channels pace toward monetising.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rowOf, pace, roomView, liveLabel, groupBy } from '../js/stars/yt-room.js';
import { fold, channelKey } from '../js/stars/stats.js';

const st = (video, metric, value, week, at = 1) => ({ kind: 'stat', video, metric, value, week, at, id: `${video}${metric}${week}` });
const ctx = (folded) => ({ folded, channelOf: () => 'Anovelty', cabName: (c) => c, today: '2026-12-09' });

test('counts add up across weeks; rates show the newest week; never typed is null', () => {
  const folded = fold([st('v', 'views', 1500, '2026-11-30'), st('v', 'views', 810, '2026-12-07'), st('v', 'ctr', 5.8, '2026-11-30'), st('v', 'ctr', 5.6, '2026-12-07'), st('v', 'avgSec', 252, '2026-12-07')]);
  const r = rowOf({ id: 'v', title: 'T', cab: 'Anovelty', postedAt: '2026-11-27' }, ctx(folded));
  assert.equal(r.views, 2310);
  assert.equal(r.ctr, 5.6);
  assert.equal(r.avd, '4:12');
  assert.equal(r.impressions, null);
  assert.equal(r.live, 'NOV 27');
});

test('a late bloomer gets the TAKING OFF line; an old video shows month and year', () => {
  const folded = fold([st('o', 'views', 6, '2026-11-16'), st('o', 'views', 6, '2026-11-23'), st('o', 'views', 6, '2026-11-30'), st('o', 'views', 340, '2026-12-07')]);
  const r = rowOf({ id: 'o', title: 'Old', cab: 'Funny', postedAt: '2025-10-02', bloom: true }, ctx(folded));
  assert.match(r.bloom, /TAKING OFF · 340 THIS WEEK VS ABOUT 6 A WEEK BEFORE · POSTED 14 MONTHS AGO/);
  assert.equal(liveLabel('2025-10-02', '2026-12-09'), 'OCT 2025');
});

test('pace: weekly change and weeks to the goal at that pace', () => {
  const k = channelKey('Anovelty');
  const folded = fold([st(k, 'subs', 398, '2026-11-30'), st(k, 'subs', 412, '2026-12-07')]);
  assert.deepEqual(pace(folded, 'Anovelty', 'subs', 1000), { now: 412, delta: 14, weeks: 42 });
  assert.equal(pace(folded, 'Anovelty', 'hours', 4000).delta, null);
});

test('roomView: newest first, scrapped left out, channels in board order, empty cabinets not listed as unranked', () => {
  const view = {
    cabs: [{ id: 'A', name: 'Anovelty' }, { id: 'M', name: 'LostInThoughtMindAdrift' }, { id: 'E', name: 'Empty' }],
    posted: [{ id: '1', title: 'One', cab: 'A', postedAt: '2026-11-01' }, { id: '2', title: 'Two', cab: 'M', postedAt: '2026-12-01' }, { id: '3', title: 'Gone', cab: 'A', scrapped: true }],
    folded: {}, rank: [{ cab: 'A', rank: null, count: 1 }, { cab: 'M', rank: null, count: 1 }, { cab: 'E', rank: null, count: 0 }],
    items: [{ stage: 'script' }, { stage: 'posted' }],
  };
  const R = roomView(view, [{ id: '1', meta: { channel: 'Anovelty' } }, { id: '2', meta: { channel: 'LostInThoughtMindAdrift' } }], ['Scribbles', 'Anovelty', 'LostInThoughtMindAdrift'], '2026-12-09');
  assert.deepEqual(R.rows.map((r) => r.title), ['Two', 'One']);
  assert.deepEqual(R.cards.map((c) => c.channel), ['Anovelty', 'LostInThoughtMindAdrift', 'Scribbles']);
  assert.equal(R.rows[0].cab, 'Mind Adrift');
  assert.deepEqual(R.unranked.map((u) => u.name), ['Anovelty', 'Mind Adrift']);
  assert.equal(R.production, 1);
  assert.deepEqual(groupBy(R.rows, 'channel').map((g) => g.key), ['LostInThoughtMindAdrift', 'Anovelty']);
});
