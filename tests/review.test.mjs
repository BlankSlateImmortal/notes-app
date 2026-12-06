// Section 3 (review + score): the work day, the level, the learning week, daily quests, the review. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, isValid } from '../js/events.js';
import { workDays, dayNow, lookbackDay, closeOf, eventsOn, dayAt, GAP_MS } from '../js/review/day.js';
import { scoreOf, levelOf, needFor, gainsOn } from '../js/review/score.js';
import { learning, dailyQuests, usualMinutes, questTask } from '../js/review/learn.js';
import { buildReview, barLine } from '../js/review/build.js';
import { youtubeView } from '../js/stars/yt-view.js';

const T = (s) => Date.parse(s); // local time
const H = 3600000, M = 60000;
let n = 0;
const rnd = () => ((n++ * 7919) % 1000) / 1000;
const focus = (start, mins, room = 'writing', ref) => makeEvent({ device: 'lap-t', at: start + mins * M, kind: 'focus', room, start, end: start + mins * M, ...(ref ? { ref } : {}) }, rnd);
const watch = (start, mins, goal = 'edit') => makeEvent({ device: 'ph-t', at: start + mins * M, kind: 'stopwatch', goal, start, end: start + mins * M }, rnd);
const endDay = (at) => makeEvent({ device: 'lap-t', at, kind: 'day', op: 'end' }, rnd);
const task = (at, title, date, extra = {}) => makeEvent({ device: 'ph-t', at, kind: 'task', op: 'add', title, date, ...extra }, rnd);
const done = (at, ref, mini) => makeEvent({ device: 'ph-t', at, kind: 'task', op: 'done', ref, ...(mini !== undefined ? { mini } : {}) }, rnd);

test('day event: only "end" is valid', () => {
  assert.ok(isValid(endDay(T('2026-12-08T23:00'))));
  assert.throws(() => makeEvent({ device: 'x', at: 1, kind: 'day', op: 'start' }));
});

test('work day: past midnight still counts for the day it started; a 3 h gap starts a new one', () => {
  const evs = [focus(T('2026-12-08T22:00'), 60), focus(T('2026-12-08T23:30'), 90), focus(T('2026-12-09T09:00'), 30)];
  const wd = workDays(evs);
  assert.equal(wd.dayOf.get(evs[1].id), '2026-12-08', '23:30 to 01:00 belongs to the 8th');
  assert.equal(wd.dayOf.get(evs[2].id), '2026-12-09', 'the morning after an 8 h gap is a new day');
  assert.equal(dayNow(evs, T('2026-12-09T01:30')), '2026-12-09', 'once you stop, the calendar date takes over... unless you are still inside the day');
  assert.equal(dayNow([focus(T('2026-12-08T23:00'), 100)], T('2026-12-09T01:30')), '2026-12-08', 'still working at 01:30: still the 8th');
  assert.equal(dayNow([focus(T('2026-12-08T23:00'), 100)], T('2026-12-09T00:40') + GAP_MS), '2026-12-09');
});

test('work day: ending by hand closes it; forgetting auto-closes at the last activity', () => {
  const evs = [focus(T('2026-12-08T23:00'), 60), endDay(T('2026-12-09T00:05')), focus(T('2026-12-09T00:30'), 30)];
  const wd = workDays(evs);
  assert.equal(wd.dayOf.get(evs[2].id), '2026-12-09', 'after an end, the next activity is a new day even 25 min later');
  assert.deepEqual(closeOf('2026-12-08', wd), { first: T('2026-12-08T23:00'), last: T('2026-12-09T00:05'), ended: true, auto: false });
  assert.equal(closeOf('2026-12-09', wd).auto, true);
  assert.equal(lookbackDay(evs, '2026-12-10', wd), '2026-12-09');
  assert.equal(lookbackDay(evs, '2026-12-08', wd), null);
  assert.equal(eventsOn(evs, '2026-12-08', wd).length, 2);
  assert.equal(dayAt(T('2026-12-08T23:40'), wd), '2026-12-08');
  assert.equal(dayAt(T('2026-12-12T10:00'), wd), '2026-12-12');
});

test('level: each level asks for more; never negative', () => {
  assert.ok(needFor(2) > needFor(1) && needFor(10) > needFor(9) * 1.02);
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: needFor(1), pct: 0 });
  assert.equal(levelOf(needFor(1)).level, 2);
  assert.equal(levelOf(-50).level, 1);
});

test('score: focus gives less per extra hour; the same day gives less once your usual day is longer', () => {
  const one = scoreOf({ events: [focus(T('2026-12-01T10:00'), 60)], today: '2026-12-09' }).xp;
  const four = scoreOf({ events: [focus(T('2026-12-01T10:00'), 240)], today: '2026-12-09' }).xp;
  assert.ok(four > one && four < one * 4, `${one} vs ${four}`);
  // after a run of 4 h days, a 1 h day earns less than it did at the start
  const evs = ['01', '02', '03', '04'].map((d) => watch(T(`2026-12-${d}T10:00`), 240)).concat([watch(T('2026-12-05T10:00'), 60)]);
  const s = scoreOf({ events: evs, today: '2026-12-09' });
  const lastDay = gainsOn(s, '2026-12-05').list.find((g) => g.why.includes('focused'));
  assert.ok(lastDay.xp < one, `${lastDay.xp} < ${one}`);
  assert.ok(lastDay.why.includes('your usual day'));
});

test('score: tasks, side quests with diminishing repeats, minis, daily quests, goals; nothing subtracts', () => {
  const a = task(T('2026-12-01T09:00'), 'Game night', '2026-12-01', { side: true, minis: ['3 ideas'] });
  const b = task(T('2026-12-02T09:00'), 'Game night', '2026-12-02', { side: true });
  const c = task(T('2026-12-02T09:00'), 'Put in 2 h', '2026-12-02', { daily: true });
  const evs = [a, done(T('2026-12-01T22:00'), a.id), done(T('2026-12-01T21:00'), a.id, 0), b, done(T('2026-12-02T22:00'), b.id), c, done(T('2026-12-02T20:00'), c.id)];
  const s = scoreOf({ events: evs, today: '2026-12-09', goalDays: [{ day: '2026-12-02', items: [{ text: 'x', done: true }, { text: 'y', done: true }] }] });
  const sq = s.gains.filter((g) => g.why.startsWith('Side quest'));
  assert.equal(sq.length, 2); assert.ok(sq[1].xp < sq[0].xp, 'the second game night counts less');
  assert.ok(s.gains.some((g) => g.why === 'Mini-goal: 3 ideas'));
  assert.ok(s.gains.some((g) => g.why.startsWith('Daily quest')));
  assert.ok(s.gains.some((g) => g.why.startsWith('Every goal of the day')));
  assert.ok(s.gains.every((g) => g.xp > 0));
});

test('score: videos: stage steps, on time vs late (late still counts), first long-form, views bonus', () => {
  const v = { id: 'v1', vaultId: 'youtube', title: 'Pilot', createdAt: 1, meta: { channel: 'Anovelty', postDate: '2026-12-05', stage: 'posted', log: [{ s: 'idea', at: T('2026-12-01T10:00') }, { s: 'script', at: T('2026-12-01T12:00') }, { s: 'edit', at: T('2026-12-02T10:00') }, { s: 'scheduled', at: T('2026-12-04T10:00') }, { s: 'posted', at: T('2026-12-05T10:00') }] } };
  const late = { id: 'v2', vaultId: 'youtube', title: 'Late one', createdAt: 2, meta: { channel: 'Scribbles', postDate: '2026-12-03', stage: 'posted', log: [{ s: 'posted', at: T('2026-12-06T10:00') }] } };
  const stat = makeEvent({ device: 'ph-t', at: T('2026-12-07T10:00'), kind: 'stat', video: 'v1', metric: 'views', value: 1500, week: '2026-12-07' }, rnd);
  const s = scoreOf({ events: [stat], notes: [v, late], today: '2026-12-09' });
  const w = s.gains.map((g) => g.why);
  assert.ok(w.includes('Pilot: scheduled on time'));
  assert.ok(!w.some((x) => x.startsWith('Pilot: live')), 'scheduled already finished it; going live does not count twice');
  assert.ok(w.includes('First long-form video out: Pilot'));
  assert.ok(w.some((x) => x.startsWith('Late one: out, a little late')));
  assert.ok(s.gains.find((g) => g.why.includes('passed 1,000 views')).bonus);
  assert.equal(w.filter((x) => x.includes('moved to')).length, 2, 'script and edit steps');
});

test('score: a streak of working days (Sunday does not break it) and a longest-sitting record', () => {
  const days = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07']; // Thu Fri Sat (Sun off) Mon
  const evs = days.map((d, i) => watch(T(`${d}T10:00`), 40 + i * 30));
  const s = scoreOf({ events: evs, today: '2026-12-09' });
  assert.ok(s.gains.some((g) => g.why === '3 working days in a row' && g.day === '2026-12-05'));
  assert.ok(s.gains.some((g) => g.why.startsWith('Longest sitting yet') && g.day === '2026-12-07'));
});

test('learning: day n of 7, then done', () => {
  const evs = ['01', '02', '03'].map((d) => focus(T(`2026-12-${d}T10:00`), 30));
  assert.equal(learning(workDays(evs), '2026-12-09').label, 'LEARNING · DAY 3 OF 7');
  const more = ['01', '02', '03', '04', '05', '07', '08'].map((d) => focus(T(`2026-12-${d}T10:00`), 30));
  assert.equal(learning(workDays(more), '2026-12-09').done, true);
});

test('daily quests: none while learning or on Sunday; then focus, stats, inbox; accepted ones drop out', () => {
  const few = [focus(T('2026-12-01T10:00'), 90)];
  assert.deepEqual(dailyQuests({ events: few, wd: workDays(few), today: '2026-12-09' }), []);
  const evs = ['01', '02', '03', '04', '05', '07', '08'].map((d) => focus(T(`2026-12-${d}T10:00`), 100));
  for (let i = 0; i < 4; i++) evs.push(makeEvent({ device: 'ph-t', at: T('2026-12-11T08:00') + i, kind: 'note', op: 'add', text: `idea ${i}` }, rnd));
  const wd = workDays(evs);
  assert.equal(usualMinutes(evs, wd, '2026-12-12'), 100);
  const q = dailyQuests({ events: evs, wd, today: '2026-12-12' }); // a Saturday
  assert.deepEqual(q.map((x) => x.id.split(':')[1]), ['focus', 'stats', 'inbox']);
  assert.equal(q[0].title, 'Put in 2 h 00 of focused work');
  assert.deepEqual(dailyQuests({ events: evs, wd, today: '2026-12-13' }), [], 'Sunday rest');
  const taken = [...evs, makeEvent({ device: 'ph-t', at: T('2026-12-12T09:00'), ...questTask(q[0], '2026-12-12') }, rnd)];
  assert.ok(!dailyQuests({ events: taken, wd: workDays(taken), today: '2026-12-12' }).some((x) => x.id.endsWith(':focus')));
});

test('review: heads-up for a video behind, its choices and the goal-bar line; the last day strip', () => {
  const today = '2026-12-10'; // Thursday
  const v = { id: 'v1', vaultId: 'youtube', title: 'Pilot', createdAt: 1, updatedAt: T('2026-12-09T10:00'), text: 'a b c', meta: { channel: 'Anovelty', cab: 'Anovelty', postDate: '2026-12-11', stage: 'script', log: [{ s: 'script', at: T('2026-12-01T10:00') }] } };
  const evs = [focus(T('2026-12-09T10:00'), 125, 'youtube', 'v1'), watch(T('2026-12-09T14:00'), 30, 'script'), endDay(T('2026-12-09T23:00'))];
  const yt = youtubeView({ notes: [v], events: evs, today });
  const r = buildReview({ now: T(`${today}T09:00`), today, events: evs, notes: [v], yt });
  assert.equal(r.back, '2026-12-09');
  assert.equal(r.risk.kind, 'behind');
  assert.match(r.risk.head, /script for Pilot is about \d+ days? behind/);
  assert.ok(r.risk.lines[0][1].includes('2 h 05'));
  assert.deepEqual(r.risk.choices.map((c) => c.id), ['lock', 'move', 'handle']);
  assert.equal(r.risk.choices[1].to, '2026-12-12', 'the next working day after Friday');
  assert.equal(barLine(r), `HEADS-UP · ${r.risk.bar}`);
  assert.ok(barLine({ ...r, choice: 'lock' }).startsWith('LOCKED IN'));
  assert.equal(barLine({ ...r, choice: 'move' }), '');
  assert.equal(r.todo[0].ref, 'v1');
  assert.equal(r.last.total, 155);
  assert.equal(r.last.cats[0].name, 'YouTube');
  assert.equal(r.last.segs.length, 2);
  assert.equal(r.last.labels.length, 5);
  assert.equal(r.close.ended, true);
  assert.ok(r.level.level >= 1);
});

test('review: a fresh app has nothing to review; side quests and carried tasks are listed', () => {
  assert.equal(buildReview({ today: '2026-12-10' }).empty, true);
  const t1 = task(T('2026-12-08T09:00'), 'Call the bank', '2026-12-08');
  const sq = task(T('2026-12-10T08:00'), 'Game night', '2026-12-10', { side: true, minis: ['3 ideas'] });
  const r = buildReview({ today: '2026-12-10', events: [t1, sq] });
  assert.deepEqual(r.todo.map((x) => x.kind), ['task', 'side']);
  assert.match(r.todo[0].sub, /CARRIED OVER FROM 12-08/);
  assert.equal(r.todo[1].minis.length, 1);
});
