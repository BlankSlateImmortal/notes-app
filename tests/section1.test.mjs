// Section 1 (YouTube star): cabinets, the planner, weekly stats. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cabinetsOf, cabOf, ringOf, unfiledOf, shelfOf, circles, readyToPost, circlePatch, addCabinet, renameCabinet, deleteCabinet, fileInto, SLOTS, isStale, wordsOf } from '../js/stars/cabinets.js';
import * as P from '../js/stars/planner.js';
import * as S from '../js/stars/stats.js';
import { makeEvent } from '../js/events.js';

const NOW = Date.parse('2026-12-05T12:00:00');
const note = (id, meta = {}, extra = {}) => ({ id, vaultId: 'youtube', title: id, text: '', meta, updatedAt: NOW - 864e5, createdAt: 1, ...extra });
const words = (n) => Array.from({ length: n }, () => 'w').join(' ');

test('cabinets: the table seeds three, old channels land in them, nothing is lost', () => {
  assert.deepEqual(cabinetsOf('youtube').map((c) => c.id), ['Scribbles', 'Anovelty', 'LostInThoughtMindAdrift']);
  const notes = [note('a', { channel: 'Scribbles' }), note('b', { channel: 'Fresh channel' })];
  const list = cabinetsOf('youtube', { notes });
  assert.ok(list.some((c) => c.id === 'Fresh channel'), 'an old channel the table lacks still gets a cabinet');
  assert.equal(cabOf(notes[0], 'youtube'), 'Scribbles');
  assert.equal(cabinetsOf('life').length, 0, 'a room star has no cabinets');
});

test('cabinets: meta.cab beats the old tag; empty means Unfiled on purpose', () => {
  assert.equal(cabOf(note('a', { channel: 'Scribbles', cab: 'Anovelty' }), 'youtube'), 'Anovelty');
  assert.equal(cabOf(note('a', { channel: 'Scribbles', cab: '' }), 'youtube'), null);
  assert.equal(cabOf(note('a', {}), 'youtube'), 'Scribbles', 'no tag at all falls to the first cabinet orbit');
});

test('ring: four slots, words fill the arc, stale and shelved are told apart', () => {
  const notes = [
    note('s1', { channel: 'Scribbles' }, { text: words(500) }),
    note('s2', { channel: 'Scribbles' }, { text: words(1500) }),
    note('s3', { channel: 'Scribbles', stage: 'posted' }),
    note('s4', { channel: 'Scribbles' }, { updatedAt: NOW - 20 * 864e5 }),
    note('l1', { channel: 'Scribbles', loose: true }),
    note('x', { channel: 'Anovelty' }),
  ];
  const r = ringOf({ id: 'Scribbles', name: 'Scribbles' }, 'youtube', notes, { now: NOW });
  assert.equal(r.used, 3); assert.equal(r.shelved, 1); assert.equal(r.slots.length, SLOTS);
  assert.equal(r.slots.filter(Boolean).length, 3);
  const by = Object.fromEntries(r.slots.filter(Boolean).map((s) => [s.id, s]));
  assert.equal(by.s1.fill, 0.5); assert.equal(by.s2.fill, 1, 'over 1K stays full');
  assert.equal(by.s4.stale, true); assert.equal(r.stale, 1);
  assert.equal(isStale(notes[0], NOW), false);
});

test('ring: more than four in progress shows four and counts the rest', () => {
  const notes = Array.from({ length: 6 }, (_, i) => note(`v${i}`, { channel: 'Anovelty' }, { updatedAt: NOW - i * 1000 }));
  const r = ringOf({ id: 'Anovelty', name: 'Anovelty' }, 'youtube', notes, { now: NOW });
  assert.equal(r.used, 6); assert.equal(r.over, 2); assert.equal(r.extra.length, 2); assert.equal(r.full, true);
});

test('circles: derived, explicit wins, four done is ready to post', () => {
  const n = note('c', { channel: 'Scribbles' }, { text: words(10) });
  assert.deepEqual(circles(n, 'youtube'), [2, 1, 0, 0]);
  const p = circlePatch(n, 'youtube', 2);
  assert.deepEqual(p.st, { a: 2, b: 1, c: 1, d: 0 });
  n.meta = { ...n.meta, st: { a: 2, b: 2, c: 2, d: 2 } };
  assert.equal(readyToPost(circles(n, 'youtube')), true);
  assert.deepEqual(circles(note('p', { stage: 'scheduled' }), 'youtube'), [2, 2, 2, 2]);
  assert.equal(circles(n, 'life'), null);
  assert.equal(wordsOf(n), 10);
});

test('changes: add, rename keeps the videos, delete sends them to Unfiled, a full cabinet refuses', () => {
  let list = cabinetsOf('youtube');
  assert.ok(addCabinet(list, '  ').error); assert.ok(addCabinet(list, 'scribbles').error);
  const a = addCabinet(list, 'Reviews'); list = a.list; assert.equal(a.id, 'Reviews');
  const r = renameCabinet(list, 'Reviews', 'Reactions'); assert.equal(r.list.find((c) => c.id === 'Reviews').name, 'Reactions');
  assert.ok(renameCabinet(list, 'Reviews', 'Anovelty').error);
  const notes = [note('a', { channel: 'Anovelty' }), note('b', { cab: 'Reviews' })];
  const d = deleteCabinet(list, 'Anovelty', notes, 'youtube');
  assert.deepEqual(d.patches, [{ id: 'a', meta: { cab: '' } }]);
  assert.ok(!d.list.some((c) => c.id === 'Anovelty'));
  const after = [{ ...notes[0], meta: { ...notes[0].meta, cab: '' } }, notes[1]];
  assert.deepEqual(unfiledOf('youtube', after).map((n) => n.id), ['a']);
  const full = Array.from({ length: 4 }, (_, i) => note(`f${i}`, { cab: 'Reviews' }));
  assert.ok(fileInto(list, note('z', { cab: '' }), 'youtube', 'Reviews', full).error);
  assert.deepEqual(fileInto(list, full[0], 'youtube', 'Reviews', full).patch, { cab: 'Reviews' }, 'already inside is fine');
  assert.deepEqual(fileInto(list, note('z', {}), 'youtube', null, full).patch, { cab: '' });
  assert.deepEqual(shelfOf('youtube', [note('p', { stage: 'posted' }), note('q', { stage: 'scrapped' })]).map((n) => n.id), ['p', 'q']);
});

test('planner: working back from the post date, Sunday is skipped', () => {
  // Friday 2026-12-11 is the post date. Day before is Thursday. Anovelty edit 3.5 days = 4 working days ending Thursday.
  const v = note('v', { channel: 'Anovelty', postDate: '2026-12-11' });
  const p = P.planFor(v, 'Anovelty');
  assert.equal(p.send, '2026-12-10');
  assert.equal(p.windows[1].start, '2026-12-07'); assert.equal(p.windows[1].due, '2026-12-10');
  assert.equal(p.windows[0].due, '2026-12-05', 'the script is done the working day before the edit starts (Saturday)');
  // Monday post date: the day before is a Sunday, so the send moves to Saturday and Sunday does no work
  const m = P.planFor(note('m', { channel: 'Scribbles', postDate: '2026-12-14' }), 'Scribbles');
  assert.equal(P.isRest(m.send), false); assert.equal(m.send, '2026-12-12');
  for (const w of m.windows) { assert.equal(P.isRest(w.start), false); assert.equal(P.isRest(w.due), false); }
  assert.equal(P.planFor(note('n', {}), 'Scribbles'), null);
});

test('planner: standing today (ok, due, behind, catch-up, done)', () => {
  const v = note('v', { channel: 'Anovelty', postDate: '2026-12-11', stage: 'script' });
  assert.equal(P.standing(v, 'Anovelty', '2026-12-01').state, 'ok');
  assert.equal(P.standing({ ...v, meta: { ...v.meta, stage: 'edit' } }, 'Anovelty', '2026-12-10').state, 'due', 'the send day, edit under way');
  assert.equal(P.standing({ ...v, meta: { ...v.meta, stage: 'idea' } }, 'Anovelty', '2026-12-05').state, 'due', 'the script day');
  const b = P.standing(v, 'Anovelty', '2026-12-08');
  assert.equal(b.state, 'behind'); assert.equal(b.stage, 'script');
  const late = P.standing(note('w', { channel: 'Anovelty', postDate: '2026-12-01', stage: 'edit' }), 'Anovelty', '2026-12-04');
  assert.equal(late.state, 'catchup'); assert.equal(late.late, 3);
  assert.equal(P.standing(note('x', { postDate: '2026-12-01', stage: 'scheduled' }), 'Anovelty', '2026-12-09').state, 'done');
  assert.equal(P.standing(note('y', {}), 'Anovelty', '2026-12-09').state, 'unplanned');
});

test('planner: capacity warns when one lane is asked too much; a side quest lowers the room', () => {
  const a = P.planFor(note('a', { channel: 'Scribbles', postDate: '2026-12-11' }), 'Scribbles');
  const b = P.planFor(note('b', { channel: 'Scribbles', postDate: '2026-12-11' }), 'Scribbles');
  assert.equal(P.capacity([a], '2026-12-07', '2026-12-12').over.length, 0);
  const two = P.capacity([a, b], '2026-12-07', '2026-12-12');
  assert.ok(two.over.length > 0);
  const blocked = P.capacity([a], '2026-12-07', '2026-12-12', { '2026-12-08': 0.5 });
  assert.ok(blocked.over.includes('2026-12-08'));
  assert.ok(!two.over.some((d) => P.isRest(d)));
});

test('planner: week board lists post, send and script days; Sunday is rest', () => {
  const v = note('v', { channel: 'Anovelty', postDate: '2026-12-11', stage: 'script' });
  const items = [{ id: 'v', title: 'V', stage: 'script', plan: P.planFor(v, 'Anovelty') }];
  const week = P.weekBoard(items, '2026-12-09');
  assert.equal(week.length, 7); assert.equal(week[0].day, '2026-12-07'); assert.equal(week[6].rest, true);
  assert.deepEqual(week.find((d) => d.day === '2026-12-11').rows.map((r) => r.kind), ['post']);
  assert.deepEqual(week.find((d) => d.day === '2026-12-10').rows.map((r) => r.kind), ['send']);
  assert.equal(P.catchUpDay('2026-12-06'), '2026-12-07');
});

test('planner: durations adapt from tracked time, within limits', () => {
  assert.equal(P.adaptFactor([{ planned: 3, actual: 6 }]), 1, 'one sample is not enough');
  assert.equal(P.adaptFactor([{ planned: 3, actual: 4.5 }, { planned: 2, actual: 3 }]), 1.5);
  assert.equal(P.adaptFactor([{ planned: 1, actual: 9 }, { planned: 1, actual: 9 }]), 2);
  assert.equal(P.needOf(note('v', { channel: 'Scribbles' }), 'Scribbles', 1.5).edit, 4.5);
  assert.equal(P.needOf(note('v', { channel: 'Scribbles', need: { edit: 2, script: 1 } }), 'Scribbles', 1.5).edit, 2);
  assert.equal(P.daysOfMinutes(480), 2);
});

test('stats: stat events validate, fold keeps the newest, placeholders and stale list', () => {
  const mk = (video, metric, value, week, at) => makeEvent({ device: 'lap', at, ...S.statPayload(video, metric, value, week) });
  assert.throws(() => S.statPayload('v', 'views', -1, '2026-11-30'));
  assert.throws(() => S.statPayload('v', 'views', 5, 'soon'));
  const ev = [mk('v1', 'views', 100, '2026-11-23', 10), mk('v1', 'views', 120, '2026-11-23', 20), mk('v1', 'views', 300, '2026-11-30', 30), mk('v2', 'views', 9, '2026-11-30', 31)];
  const f = S.fold(ev);
  assert.equal(f.v1.views['2026-11-23'], 120, 'the later entry for the same week wins');
  assert.deepEqual(S.placeholders(f, 'v1', S.VIDEO_METRICS, '2026-12-07'), { views: 300 });
  assert.deepEqual(S.staleList(f, [{ id: 'v1' }, { id: 'v3' }], '2026-11-30').map((v) => v.id), ['v3']);
  assert.equal(S.weekOfDay('2026-12-05'), '2026-11-30');
  assert.equal(S.isStatsDay('2026-12-05'), true); assert.equal(S.isStatsDay('2026-12-06'), false);
});

test('stats: late bloomer, monetisation, ranking, short numbers', () => {
  const mk = (video, metric, value, week, at) => makeEvent({ device: 'lap', at, ...S.statPayload(video, metric, value, week) });
  const ev = [mk('v1', 'views', 10, '2026-10-26', 1), mk('v1', 'views', 12, '2026-11-02', 2), mk('v1', 'views', 40, '2026-11-09', 3), mk('v2', 'views', 10, '2026-10-26', 4), mk('v2', 'views', 9, '2026-11-02', 5), mk('v2', 'views', 8, '2026-11-09', 6)];
  const f = S.fold(ev);
  assert.equal(S.lateBloomer(f, 'v1', '2026-10-20', '2026-11-16'), true);
  assert.equal(S.lateBloomer(f, 'v2', '2026-10-20', '2026-11-16'), false);
  assert.equal(S.lateBloomer(f, 'v1', '2026-11-10', '2026-11-16'), false, 'too new');
  const m = S.fold([mk('channel:Anovelty', 'subs', 250, '2026-11-30', 1), mk('channel:Anovelty', 'hours', 1000, '2026-11-30', 2)]);
  assert.deepEqual(S.monetiseProgress(m, 'Anovelty'), { subs: 250, hours: 1000, subsPct: 25, hoursPct: 25, met: false });
  const posted = [
    { id: 'a1', cab: 'A', postedAt: '2026-11-01' }, { id: 'a2', cab: 'A', postedAt: '2026-11-02' }, { id: 'a3', cab: 'A', postedAt: '2026-11-03' },
    { id: 'b1', cab: 'B', postedAt: '2026-11-01' }, { id: 'b2', cab: 'B', postedAt: '2026-11-02' }, { id: 'b3', cab: 'B', postedAt: '2026-11-03' }, { id: 'c1', cab: 'C', postedAt: '2026-11-01' },
  ];
  const views = S.fold([...['a1', 'a2', 'a3'].map((v, i) => mk(v, 'views', 100, '2026-11-09', 10 + i)), ...['b1', 'b2', 'b3'].map((v, i) => mk(v, 'views', 500, '2026-11-09', 20 + i))]);
  const rank = S.rankCabinets(['A', 'B', 'C'], posted, views);
  assert.deepEqual(rank.map((r) => [r.cab, r.rank]), [['B', 1], ['A', 2], ['C', null]]);
  assert.equal(S.short(1234), '1.2K'); assert.equal(S.short(null), '–'); assert.equal(S.short(12000), '12K'); assert.equal(S.short(2500000), '2.5M');
});

import { youtubeView, simpleView, postedDay, minutesOn } from '../js/stars/yt-view.js';

test('yt view: rings, unfiled, shelf with stats, week board, catch-ups, adapted durations', () => {
  const today = '2026-12-09'; // a Wednesday
  const notes = [
    note('a', { channel: 'Anovelty', stage: 'script', postDate: '2026-12-11' }),
    note('b', { channel: 'Scribbles', stage: 'edit', postDate: '2026-12-01' }),
    note('c', { cab: '' }),
    note('d', { channel: 'Scribbles', stage: 'posted', postedAt: '2026-11-20' }),
    note('e', { channel: 'Scribbles', stage: 'posted', postedAt: '2026-11-21' }),
    note('x', { kind: 'canvas', forVideo: 'a' }),
  ];
  const mk = (video, metric, value, week, at) => makeEvent({ device: 'lap', at, ...S.statPayload(video, metric, value, week) });
  const events = [mk('d', 'views', 100, '2026-11-23', 1), mk('d', 'views', 110, '2026-11-30', 2), mk('channel:Anovelty', 'subs', 500, '2026-11-30', 3)];
  const v = youtubeView({ notes, events, today });
  assert.deepEqual(v.cabs.map((c) => c.id).slice(0, 3), ['Scribbles', 'Anovelty', 'LostInThoughtMindAdrift']);
  assert.equal(v.rings.find((r) => r.id === 'Scribbles').shelved, 2);
  assert.deepEqual(v.unfiled.map((n) => n.id), ['c']);
  assert.equal(v.shelf.length, 2); assert.equal(v.shelf.find((s) => s.id === 'd').views, 210);
  assert.deepEqual(v.catchups.map((c) => c.id), ['b']);
  assert.equal(v.week, '2026-12-07'); assert.equal(v.channels.Anovelty.subs, 500);
  assert.ok(v.stale.some((s) => s.id === 'e'), 'e has no numbers this week');
  assert.ok(v.board.some((d) => d.rows.some((r) => r.id === 'a' && r.kind === 'post')));
  assert.equal(v.factor, 1);
  assert.equal(postedDay(notes[3]), '2026-11-20');
  // tracked time: two posted videos took twice the plan, so the factor rises
  const ev2 = ['d', 'e'].map((id, i) => ({ id: `f${i}`, device: 'lap', at: 1 + i, kind: 'focus', room: 'youtube', ref: id, start: 1, end: 1 + 60000 * 60 * 4 * 7 }));
  assert.equal(minutesOn(ev2, 'd'), 1680);
  assert.equal(youtubeView({ notes, events: ev2, today }).factor, 2);
  const w = simpleView('writing', { notes: [{ id: 'w1', vaultId: 'writing', title: 'S', text: words(10), meta: { cabinet: true, orbit: 'Stories' }, updatedAt: NOW }], today });
  assert.equal(w.rings.find((r) => r.id === 'Stories').used, 1);
});
