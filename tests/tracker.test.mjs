// The laptop helper's rules (plan 3.2): file sessions, Blender focus + activity, noise filtering, and sending to the repo. Made-up data only.
//   node --test tests/tracker.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { FileSessions, BlenderTime, relevant, parseBlenderTitle, mergeSessions, dayOf, UNSORTED } from '../tools/tracker/core.mjs';
import { pushSessions, loadRemote, trackerPath } from '../tools/tracker/push.mjs';
import { gitSha } from '../js/sync-model.js';

const MIN = 60000;
const T0 = new Date(2026, 11, 3, 10, 0, 0).getTime(); // 10:00 local

test('relevant: project is the first folder; hidden, temp and cache files are noise', () => {
  assert.deepEqual(relevant('my-video/edit/final.mp4'), { project: 'my-video', file: 'final.mp4' });
  assert.deepEqual(relevant('notes.txt'), { project: UNSORTED, file: 'notes.txt' });
  for (const n of ['v/.hidden', 'v/file.swp', 'v/file.tmp', 'v/x.part', 'v/.git/index', 'v/cache/a.bin', 'v/render_cache/a', 'v/file~', 'v/#lock#', '', '.config/x']) assert.equal(relevant(n), null, n);
  assert.ok(relevant('v/scene.blend1'), 'a Blender backup file means a save happened');
});

test('files: a run of events is one session, credited to the last event plus the tail', () => {
  const f = new FileSessions();
  assert.deepEqual(f.event('vid', T0), []);
  f.event('vid', T0 + 6 * MIN); f.event('vid', T0 + 14 * MIN);
  assert.deepEqual(f.tick(T0 + 20 * MIN), [], 'still inside the quiet gap');
  const [s] = f.tick(T0 + 30 * MIN);
  assert.equal(s.minutes, 16); // 14 min of events + 2 min tail
  assert.equal(s.source, 'files'); assert.equal(s.project, 'vid'); assert.equal(s.skill, 'editing'); assert.equal(s.date, dayOf(T0));
  assert.equal(s.events, 3); assert.equal(s.end, T0 + 16 * MIN);
  assert.deepEqual(f.tick(T0 + 99 * MIN), [], 'closed once');
});

test('files: a gap longer than the limit starts a new session; projects are separate', () => {
  const f = new FileSessions();
  f.event('a', T0); f.event('b', T0 + MIN); f.event('a', T0 + 3 * MIN); f.event('b', T0 + 4 * MIN);
  const closed = f.event('a', T0 + 40 * MIN); // a's earlier run ended 37 minutes ago
  assert.equal(closed.length, 1); assert.equal(closed[0].project, 'a'); assert.equal(closed[0].minutes, 5);
  const rest = f.closeAll();
  assert.deepEqual(rest.map((s) => s.project).sort(), ['b']); // a's new run has one event only
});

test('files: a lone touch, or a session under a minute, is not work', () => {
  const f = new FileSessions();
  f.event('a', T0);
  assert.deepEqual(f.closeAll(), []);
  const g = new FileSessions({ tailMin: 0 });
  g.event('a', T0); g.event('a', T0 + 20000);
  assert.deepEqual(g.closeAll(), []);
});

test('ids come from the start time, so the same session is the same entry', () => {
  const run = () => { const f = new FileSessions(); f.event('My Video!', T0); f.event('My Video!', T0 + 5 * MIN); return f.closeAll()[0]; };
  assert.equal(run().id, run().id);
  assert.match(run().id, /^trk-f-[a-z0-9]+-my-video$/);
});

test('blender title parsing', () => {
  assert.deepEqual(parseBlenderTitle('Blender* [/home/me/YouTube/vid/scene.blend]'), { file: 'scene', path: '/home/me/YouTube/vid/scene.blend' });
  assert.deepEqual(parseBlenderTitle('Blender'), { file: '', path: '' });
  assert.equal(parseBlenderTitle('Blender [/x/y/old.blend1]').file, 'old');
});

test('blender: only focused, active time is credited, and away time is not', () => {
  const b = new BlenderTime({}, '/home/me/YouTube');
  const title = 'Blender* [/home/me/YouTube/vid/scene.blend]';
  b.focus(true, title, T0);
  for (let m = 1; m <= 10; m++) b.activity(T0 + m * MIN); // ten minutes of cursor movement
  b.focus(false, 'Firefox', T0 + 10 * MIN); // leaves
  b.focus(true, title, T0 + 14 * MIN); // returns after 4 min away (shorter than the gap: same session)
  for (let m = 15; m <= 17; m++) b.activity(T0 + m * MIN);
  assert.deepEqual(b.tick(T0 + 20 * MIN), [], 'a short absence does not split it');
  const [s] = b.tick(T0 + 30 * MIN);
  assert.equal(s.minutes, 13); // 10 + 3, not the 4 minutes away
  assert.equal(s.source, 'blender'); assert.equal(s.skill, 'modeling'); assert.equal(s.project, 'vid'); assert.equal(s.file, 'scene');
});

test('blender: idle stretches (no cursor, no title change) are not credited', () => {
  const b = new BlenderTime({ idleMin: 3 });
  b.focus(true, 'Blender [/tmp/a.blend]', T0);
  b.activity(T0 + MIN); b.activity(T0 + 2 * MIN); // 2 min active
  b.activity(T0 + 20 * MIN); // back after 18 idle minutes: nothing for the gap
  b.activity(T0 + 21 * MIN); // and 1 more
  const [s] = b.closeAll();
  assert.equal(s.minutes, 3);
  assert.equal(s.project, '(outside YouTube)');
});

test('blender: unfocused events are ignored; another scene starts a new session; unsaved scenes are labelled', () => {
  const b = new BlenderTime({}, '/h/YouTube');
  b.activity(T0); b.title('Blender [/h/YouTube/a/x.blend]', T0 + MIN);
  assert.deepEqual(b.closeAll(), [], 'nothing happened while unfocused');
  b.focus(true, 'Blender [/h/YouTube/a/x.blend]', T0);
  for (let m = 1; m <= 5; m++) b.activity(T0 + m * MIN);
  const out = b.title('Blender [/h/YouTube/b/y.blend]', T0 + 6 * MIN);
  assert.equal(out.length, 1); assert.equal(out[0].project, 'a'); assert.equal(out[0].minutes, 5);
  for (let m = 7; m <= 10; m++) b.activity(T0 + m * MIN);
  const [s] = b.closeAll();
  assert.equal(s.project, 'b'); assert.equal(s.file, 'y');
  const u = new BlenderTime();
  u.focus(true, 'Blender', T0); u.activity(T0 + 2 * MIN);
  assert.equal(u.closeAll()[0].project, '(unsaved)');
});

test('mergeSessions: union by id, later copy wins, old ones pruned, sorted', () => {
  const s = (id, start, minutes = 5) => ({ id, source: 'files', start, end: start + minutes * MIN, minutes });
  const now = T0;
  const m = mergeSessions([s('a', T0 - 1000), s('old', T0 - 500 * 864e5)], [s('b', T0 - 5000), s('a', T0 - 1000, 9)], { now });
  assert.deepEqual(m.map((x) => x.id), ['b', 'a']);
  assert.equal(m[1].minutes, 9);
});

/* ---- sending ---- */
function fakeRepo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0, beforeMove: null };
  r.gh = {
    async head() { return r.head; },
    async tree(c) { return c ? { treeSha: 't' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }; },
    async blob(sha) { return r.blobs.get(sha); },
    async commit(parent, _t, changes, msg) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, bytes] of Object.entries(changes)) { const sha = await gitSha(bytes); r.blobs.set(sha, bytes); files[p] = sha; }
      const id = 'c' + (++r.n); r.commits[id] = { files, parent, msg }; return id;
    },
    async moveBranch(_b, sha) {
      if (r.beforeMove) { const f = r.beforeMove; r.beforeMove = null; await f(); }
      if (r.commits[sha].parent !== r.head) return { conflict: true };
      r.head = sha; return { ok: true };
    },
  };
  return r;
}
const sess = (id, start) => ({ id, source: 'files', skill: 'editing', project: 'v', date: dayOf(start), start, end: start + 5 * MIN, minutes: 5 });

test('push: writes only tracker/<host>.json; nothing new means no commit; sessions already in the repo are never dropped', async () => {
  const repo = fakeRepo();
  const now = () => '2026-12-03T10:00:00Z';
  const a = await pushSessions({ gh: repo.gh, branch: 'main', host: 'laptop', sessions: [sess('s1', T0 - 5000)], now });
  assert.equal(a.pushed, true);
  assert.deepEqual(Object.keys(repo.commits[repo.head].files), [trackerPath('laptop')]);
  const made = repo.n;
  assert.equal((await pushSessions({ gh: repo.gh, branch: 'main', host: 'laptop', sessions: [sess('s1', T0 - 5000)], now })).pushed, false);
  assert.equal(repo.n, made);
  const b = await pushSessions({ gh: repo.gh, branch: 'main', host: 'laptop', sessions: [sess('s2', T0 - 1000)], now }); // a reinstall that forgot s1
  assert.deepEqual(b.sessions.map((s) => s.id), ['s1', 's2']);
  assert.deepEqual((await loadRemote(repo.gh, 'main', 'laptop')).map((s) => s.id), ['s1', 's2']);
  assert.deepEqual(await loadRemote(repo.gh, 'main', 'other'), []);
});

test('push: a moved branch is retried', async () => {
  const repo = fakeRepo();
  await pushSessions({ gh: repo.gh, branch: 'main', host: 'laptop', sessions: [sess('s1', T0 - 5000)] });
  repo.beforeMove = async () => { await repo.gh.commit(repo.head, null, { 'notes/x.json': new TextEncoder().encode('{}') }, 'other device'); repo.head = 'c' + repo.n; };
  const r = await pushSessions({ gh: repo.gh, branch: 'main', host: 'laptop', sessions: [sess('s2', T0 - 1000)] });
  assert.equal(r.pushed, true);
  assert.ok(repo.commits[repo.head].files['notes/x.json'] && repo.commits[repo.head].files[trackerPath('laptop')]);
});
