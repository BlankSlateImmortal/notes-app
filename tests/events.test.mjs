import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, problem, isValid, mergeEvents, dayTotals, tasksFor, inbox, dayOf, monthOf, hm, minutesOf } from '../js/events.js';
import { createFocus, startWatch, stopWatch, manualSession, clock, IDLE_MS } from '../js/timing.js';
import { cleanTemplate, questPayload, DEFAULT_TEMPLATES } from '../js/quests.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const rnd = (() => { let i = 0; return () => ((i++ * 0.137) % 1); })();

test('makeEvent builds valid events and refuses bad ones', () => {
  const e = makeEvent({ device: 'lap', at: at(5, 10), kind: 'stopwatch', goal: 'edit', start: at(5, 9), end: at(5, 10) }, rnd);
  assert.equal(isValid(e), true);
  assert.match(e.id, /^lap-/);
  assert.throws(() => makeEvent({ device: 'lap', kind: 'stopwatch', goal: 'sleep', start: 1, end: 2 }), /goal/);
  assert.throws(() => makeEvent({ device: 'lap', kind: 'focus', room: 'writing', start: 5, end: 5 }), /time/);
  assert.throws(() => makeEvent({ device: 'lap', kind: 'task', op: 'add', title: 'x', date: 'friday' }), /date/);
  assert.equal(problem({ kind: 'note' }), 'id');
});

test('ids differ across devices and across calls', () => {
  const a = makeEvent({ device: 'lap', at: 1e12, kind: 'note', op: 'add', text: 'a' });
  const b = makeEvent({ device: 'ph', at: 1e12, kind: 'note', op: 'add', text: 'a' });
  assert.notEqual(a.id, b.id);
});

test('merge is a union: order, duplicates and bad events do not matter', () => {
  const a = makeEvent({ device: 'lap', at: at(5, 9), kind: 'note', op: 'add', text: 'one' }, rnd);
  const b = makeEvent({ device: 'ph', at: at(5, 8), kind: 'note', op: 'add', text: 'two' }, rnd);
  const x = mergeEvents([a], [b, a, { junk: true }]);
  const y = mergeEvents([b], [a]);
  assert.deepEqual(x, y);
  assert.equal(x.length, 2);
  assert.equal(x[0].id, b.id); // oldest first
  assert.deepEqual(mergeEvents(x, x), x); // idempotent
});

test('merge keeps one stable copy when the same id differs', () => {
  const a = { ...makeEvent({ device: 'lap', at: 5e11, kind: 'note', op: 'add', text: 'one' }) };
  const b = { ...a, text: 'two' };
  assert.deepEqual(mergeEvents([a], [b]), mergeEvents([b], [a]));
});

test('day and month keys are local', () => {
  assert.equal(dayOf(at(5, 23, 59)), '2026-12-05');
  assert.equal(monthOf(at(5, 1)), '2026-12');
  assert.equal(hm(65), '1 h 05');
  assert.equal(hm(42), '42 min');
  assert.equal(hm(0), '—');
});

test('dayTotals: a stopwatch session replaces the focus time it overlaps', () => {
  const sw = makeEvent({ device: 'lap', at: at(5, 11), kind: 'stopwatch', goal: 'edit', start: at(5, 10), end: at(5, 11) }, rnd);
  const f1 = makeEvent({ device: 'lap', at: at(5, 11), kind: 'focus', room: 'youtube', start: at(5, 10, 30), end: at(5, 11, 30) }, rnd); // 30 of its 60 min overlap
  const f2 = makeEvent({ device: 'lap', at: at(5, 15), kind: 'focus', room: 'writing', start: at(5, 14), end: at(5, 14, 20) }, rnd);
  const other = makeEvent({ device: 'lap', at: at(6, 15), kind: 'focus', room: 'writing', start: at(6, 14), end: at(6, 15) }, rnd);
  const t = dayTotals([sw, f1, f2, other], '2026-12-05');
  assert.deepEqual(t.byGoal, { edit: 60 });
  assert.deepEqual(t.byRoom, { youtube: 30, writing: 20 });
  assert.equal(t.total, 110);
});

test('tasks: add, tick, un-tick, drop, carry over, mini-goals', () => {
  const add = makeEvent({ device: 'ph', at: at(4, 9), kind: 'task', op: 'add', title: 'Script the short', date: '2026-12-04' }, rnd);
  const quest = makeEvent({ device: 'ph', at: at(4, 9, 5), kind: 'task', op: 'add', title: 'Game night', date: '2026-12-05', side: true, minis: ['3 ideas', 'gift note'] }, rnd);
  let ev = [add, quest];
  assert.deepEqual(tasksFor(ev, '2026-12-05').map((t) => t.title), ['Script the short', 'Game night']); // open task carries over, quests last
  assert.equal(tasksFor(ev, '2026-12-03').length, 0);
  ev.push(makeEvent({ device: 'ph', at: at(5, 10), kind: 'task', op: 'done', ref: quest.id, mini: 0 }, rnd));
  let q = tasksFor(ev, '2026-12-05').find((t) => t.side);
  assert.deepEqual(q.minis.map((m) => m.done), [true, false]);
  assert.equal(q.done, false);
  ev.push(makeEvent({ device: 'ph', at: at(5, 11), kind: 'task', op: 'done', ref: add.id }, rnd));
  assert.equal(tasksFor(ev, '2026-12-05').find((t) => !t.side).done, true);
  assert.equal(tasksFor(ev, '2026-12-06').length, 0); // done yesterday: gone
  ev.push(makeEvent({ device: 'ph', at: at(5, 12), kind: 'task', op: 'undo', ref: add.id }, rnd));
  assert.equal(tasksFor(ev, '2026-12-06').length, 1); // open again, carries over
  ev.push(makeEvent({ device: 'ph', at: at(5, 13), kind: 'task', op: 'drop', ref: add.id }, rnd));
  assert.equal(tasksFor(ev, '2026-12-06').length, 0);
  assert.throws(() => makeEvent({ device: 'ph', kind: 'task', op: 'done', ref: 'x', mini: 99 }), /mini/);
});

test('inbox: notes not filed yet, newest first; a typed or voice note needs content', () => {
  const a = makeEvent({ device: 'ph', at: at(5, 9), kind: 'note', op: 'add', text: 'idea one', via: 'typed' }, rnd);
  const b = makeEvent({ device: 'ph', at: at(5, 10), kind: 'note', op: 'add', text: '', voice: 'blob-1', via: 'voice' }, rnd);
  const file = makeEvent({ device: 'lap', at: at(5, 11), kind: 'note', op: 'file', ref: a.id, to: 'youtube' }, rnd);
  assert.deepEqual(inbox([a, b]).map((n) => n.id), [b.id, a.id]);
  assert.deepEqual(inbox([a, b, file]).map((n) => n.id), [b.id]);
  assert.throws(() => makeEvent({ device: 'ph', kind: 'note', op: 'add', text: '  ' }), /text/);
});

test('auto timing: idle gaps are cut, rooms split, short visits dropped', () => {
  let t = at(5, 10); const out = [];
  const f = createFocus({ device: 'lap', now: () => t, sink: (e) => out.push(e) });
  f.touch('writing', 'n1'); t += 60e3; f.touch('writing', 'n1'); t += 60e3; f.touch('writing', 'n1'); // 2 min
  t += IDLE_MS + 1; f.touch('writing', 'n1'); // idle: the first visit closes at its last touch
  assert.equal(out.length, 1);
  assert.equal(minutesOf(out[0]), 2);
  assert.equal(out[0].ref, 'n1');
  t += 30e3; f.touch('writing', 'n1'); // the same item again: the second visit runs on (30 s)
  t += 1e3; f.touch('youtube', 'v1'); // another room: the second visit closes
  assert.equal(out.length, 2);
  assert.equal(out[1].end - out[1].start, 30e3);
  t += 5e3; f.touch('youtube', 'v1'); f.flush(); // 5 s: too short, dropped
  assert.equal(out.length, 2);
  assert.equal(f.current(), null);
});

test('auto timing: a very long visit is saved in pieces', () => {
  let t = at(5, 10); const out = [];
  const f = createFocus({ device: 'lap', now: () => t, sink: (e) => out.push(e) });
  for (let i = 0; i < 70; i++) { f.touch('writing'); t += 60e3; } // 70 min, touched every minute
  f.flush();
  assert.ok(out.length >= 2);
  assert.ok(out.every((e) => e.end - e.start <= 31 * 60e3));
  assert.equal(out[0].ref, undefined);
});

test('stopwatch: start, stop, too-short and manual time', () => {
  const run = startWatch('Edit', '  the door   gag ', at(5, 10));
  assert.deepEqual(run, { goal: 'other', text: 'the door gag', start: at(5, 10) }); // 'Edit' (capital) is not a goal id: other
  const run2 = startWatch('edit', 'the door gag', at(5, 10));
  const e = stopWatch(run2, 'lap', at(5, 11, 5));
  assert.equal(e.goal, 'edit'); assert.equal(minutesOf(e), 65);
  assert.equal(stopWatch(run2, 'lap', at(5, 10) + 500), null);
  const m = manualSession({ device: 'lap', goal: 'script', minutes: 45, endAt: at(5, 12) });
  assert.equal(m.manual, true); assert.equal(minutesOf(m), 45);
  assert.throws(() => manualSession({ device: 'lap', goal: 'script', minutes: 0 }), /between/);
  assert.equal(clock(65 * 60e3 + 9e3), '1:05:09'); assert.equal(clock(309e3), '5:09');
});

test('quest templates: cleaned, capped and turned into task payloads', () => {
  const t = cleanTemplate({ name: '  Game   night ', hours: 3.2, minis: 'a\n\n b \nc\nd\ne\nf\ng\nh\ni' });
  assert.equal(t.name, 'Game night'); assert.equal(t.hours, 3); assert.equal(t.minis.length, 8);
  assert.equal(cleanTemplate({ name: '  ' }), null);
  const p = questPayload({ template: DEFAULT_TEMPLATES[0], date: '2026-12-05' });
  assert.equal(p.side, true); assert.equal(p.title, 'Game night'); assert.equal(p.minis.length, 3);
  const e = makeEvent({ device: 'ph', kind: 'task', ...p });
  assert.equal(isValid(e), true);
  assert.throws(() => questPayload({ date: '2026-12-05' }), /name/);
});

/* ---------- sync through the repo ---------- */
import { syncEvents, monthsToSync, eventFile } from '../js/events-sync.js';
import { gitSha } from '../js/sync-model.js';

function repo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0, made: 0 };
  r.gh = {
    async head() { return r.head; },
    async tree(c) { return c ? { treeSha: 't' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }; },
    async blob(sha) { return r.blobs.get(sha); },
    async commit(parent, _t, changes) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, bytes] of Object.entries(changes)) { const s = await gitSha(bytes); r.blobs.set(s, bytes); files[p] = s; }
      const id = 'c' + (++r.n); r.commits[id] = { files, parent }; r.made++; return id;
    },
    async moveBranch(_b, sha) { if (r.commits[sha].parent !== r.head) return { conflict: true }; r.head = sha; return { ok: true }; },
  };
  return r;
}
function dev(name) {
  const d = { name, ev: [], meta: {} };
  d.deps = { all: async () => structuredClone(d.ev), putPulled: async (l) => { const have = new Set(d.ev.map((e) => e.id)); d.ev.push(...l.filter((e) => !have.has(e.id))); }, get: async (k) => structuredClone(d.meta[k] ?? null), set: async (k, v) => { d.meta[k] = structuredClone(v); }, now: () => '2026-12-05T00:00:00Z' };
  d.add = (p) => { const e = makeEvent({ device: name, ...p }, rnd); d.ev.push(e); return e; };
  d.sync = (r, now = at(5, 12)) => syncEvents({ gh: r.gh, branch: 'main', deps: d.deps, now });
  return d;
}

test('sync: two devices end up with the same events, nothing clashes', async () => {
  const r = repo(), lap = dev('lap'), ph = dev('ph');
  lap.add({ at: at(5, 9), kind: 'stopwatch', goal: 'edit', start: at(5, 8), end: at(5, 9) });
  ph.add({ at: at(5, 9, 30), kind: 'note', op: 'add', text: 'idea', via: 'voice' });
  ph.add({ at: at(5, 10), kind: 'task', op: 'add', title: 'Rake leaves', date: '2026-12-05', side: true });
  const a = await lap.sync(r); assert.equal(a.pushed, 1);
  const b = await ph.sync(r); assert.equal(b.pushed, 2); assert.equal(b.pulled, 1);
  await lap.sync(r);
  assert.deepEqual(mergeEvents(lap.ev, []).map((e) => e.id), mergeEvents(ph.ev, []).map((e) => e.id));
  assert.equal(lap.ev.length, 3);
  assert.ok(r.head && r.commits[r.head].files[eventFile('2026-12')]);
});

test('sync: a second run with nothing new makes no commit', async () => {
  const r = repo(), lap = dev('lap');
  lap.add({ at: at(5, 9), kind: 'note', op: 'add', text: 'one' });
  await lap.sync(r); const made = r.made;
  await lap.sync(r);
  assert.equal(r.made, made);
});

test('sync: events of an older month travel too, and a new device pulls the months it has not seen', async () => {
  const r = repo(), lap = dev('lap'), ph = dev('ph');
  lap.add({ at: new Date(2026, 9, 3, 9).getTime(), kind: 'note', op: 'add', text: 'old idea' }); // October
  await lap.sync(r, at(5, 12));
  assert.ok(r.commits[r.head].files[eventFile('2026-10')]);
  const b = await ph.sync(r, at(5, 12));
  assert.equal(b.pulled, 1); assert.equal(ph.ev.length, 1);
});

test('monthsToSync: this and last month always; others only when something is new', () => {
  const e = makeEvent({ device: 'lap', at: new Date(2026, 8, 3).getTime(), kind: 'note', op: 'add', text: 'x' }, rnd);
  const now = at(5, 12);
  assert.deepEqual(monthsToSync({ events: [], bases: {}, remoteFiles: [], now }), ['2026-11', '2026-12']);
  assert.deepEqual(monthsToSync({ events: [e], bases: { '2026-09': { [e.id]: '{}' } }, remoteFiles: [], now }), ['2026-11', '2026-12']);
  assert.deepEqual(monthsToSync({ events: [e], bases: {}, remoteFiles: ['events-2026-07.json'], now }), ['2026-07', '2026-09', '2026-11', '2026-12']);
});

import { placeOf } from '../js/timing.js';
test('placeOf: rooms you work in are timed, the sky is not', () => {
  assert.deepEqual(placeOf('#/v/writing/n1'), { room: 'writing', ref: 'n1' });
  assert.deepEqual(placeOf('#/v/youtube'), { room: 'youtube', ref: '' });
  assert.deepEqual(placeOf('#/life/food'), { room: 'life', ref: 'food' });
  assert.deepEqual(placeOf('#/m/youtube/vid%201'), { room: 'youtube', ref: 'vid 1' });
  assert.equal(placeOf('#/'), null);
  assert.equal(placeOf('#/s/youtube'), null);
  assert.equal(placeOf(''), null);
});
