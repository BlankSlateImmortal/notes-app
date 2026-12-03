// Tracked sessions in Life (plan 3.4): reviewing what the laptop helper recorded, and bringing it in through sync. Made-up data only.
//   node --test tests/life-tracked.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSessions, visible, hiddenCount, relabel, hide, restoreAll, mergeUp, hours, byDay } from '../js/life/tracked.js';
import { pullTracker, lifeSummary } from '../js/life/sync.js';
import { applyEntries, flatten } from '../js/life/entries.js';
import { gitSha } from '../js/sync-model.js';
import { textToBytes } from '../js/sync-gh.js';

const MIN = 60000;
const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`;
const S = (id, d, h, m, minutes = 30, extra = {}) => ({ id, source: 'files', skill: 'editing', project: 'vid', date: day(d), start: at(d, h, m), end: at(d, h, m) + minutes * MIN, minutes, events: 4, ...extra });
const L0 = () => ({ meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], tracked: [], targets: {}, plan: {}, tax: { transactions: [], defaultRate: 27.5, budgets: {}, taxStart: 1 }, prefs: {} });

test('newSessions: only valid sessions this device does not have (hidden and edited ones count as having)', () => {
  const L = L0(); L.tracked = [S('a', 1, 9, 0), S('b', 1, 10, 0, 30, { hidden: true })];
  const incoming = [S('a', 1, 9, 0), S('b', 1, 10, 0), S('c', 1, 11, 0), { id: 'bad' }, null, S('d', 1, 12, 0, 5, { source: 'other' }), { ...S('e', 1, 13, 0), date: 'x' }];
  assert.deepEqual(newSessions(L, incoming).map((s) => s.id), ['c']);
  assert.deepEqual(newSessions(L, 'nope'), []);
});

test('relabel, delete (hide), undelete', () => {
  const L = L0(); L.tracked = [S('a', 1, 9, 0), S('b', 1, 10, 0)];
  assert.equal(relabel(L, 'a', { skill: 'recording', project: '  my vid ' }), true);
  assert.equal(L.tracked[0].skill, 'recording'); assert.equal(L.tracked[0].project, 'my vid');
  assert.equal(relabel(L, 'a', { skill: 'recording' }), false); assert.equal(relabel(L, 'nope', { skill: 'x' }), false);
  assert.equal(relabel(L, 'a', { project: '   ' }), false, 'an empty name is not a rename');
  assert.equal(hide(L, 'b'), true); assert.equal(hide(L, 'b'), false);
  assert.deepEqual(visible(L).map((s) => s.id), ['a']); assert.equal(hiddenCount(L), 1);
  assert.equal(restoreAll(L), 1); assert.deepEqual(visible(L).map((s) => s.id), ['b', 'a']);
});

test('merge: folds into the previous session of the same kind and day; minutes add, end extends, the other stays hidden and is not undeletable', () => {
  const L = L0(); L.tracked = [S('a', 1, 9, 0, 30), S('x', 1, 9, 40, 5, { source: 'blender', skill: 'modeling' }), S('b', 1, 10, 0, 20), S('c', 2, 9, 0, 10)];
  assert.equal(mergeUp(L, 'x'), null, 'a Blender session has no earlier Blender session today');
  assert.equal(mergeUp(L, 'a'), null, 'nothing before the first');
  assert.equal(mergeUp(L, 'c'), null, 'not across days');
  const r = mergeUp(L, 'b');
  assert.equal(r.id, 'a'); assert.equal(r.minutes, 50); assert.equal(r.end, at(1, 10, 20)); assert.equal(r.events, 8);
  const b = L.tracked.find((s) => s.id === 'b'); assert.equal(b.hidden, true); assert.equal(b.mergedInto, 'a');
  assert.equal(hiddenCount(L), 0); assert.equal(restoreAll(L), 0);
  assert.equal(visible(L).length, 3);
});

test('hours and days', () => {
  const L = L0(); L.tracked = [S('a', 1, 9, 0, 90), S('b', 2, 9, 0, 30, { skill: 'modeling', source: 'blender' }), S('c', 2, 12, 0, 60, { hidden: true })];
  assert.deepEqual(hours(L), { editing: 1.5, modeling: 0.5 });
  assert.deepEqual(hours(L, day(2)), { modeling: 0.5 });
  assert.deepEqual(byDay(L).map(([d, l]) => [d, l.length]), [[day(2), 1], [day(1), 1]]);
});

/* ---- bringing the helper's file in ---- */
function repoWith(files) {
  const r = { head: 'c1', commits: { c1: { files: {} } }, blobs: new Map() };
  const put = async (p, v) => { const b = textToBytes(JSON.stringify(v)); const sha = await gitSha(b); r.blobs.set(sha, b); r.commits.c1.files[p] = sha; };
  r.ready = (async () => { for (const [p, v] of Object.entries(files)) await put(p, v); })();
  r.gh = { async head() { return r.head; }, async tree(c) { return { treeSha: 't', files: { ...r.commits[c].files } }; }, async blob(sha) { return r.blobs.get(sha); } };
  return r;
}
const dev = () => { const d = { L: L0(), notified: [] }; d.deps = { load: async () => structuredClone(d.L), store: async (n, L) => { d.L[n] = structuredClone(L[n]); }, notify: (k) => d.notified.push(...k) }; return d; };

test('pullTracker: adds the helper\'s sessions once; deleted ones are not brought back; bad files are skipped', async () => {
  const repo = repoWith({
    'tracker/laptop.json': { version: 1, host: 'laptop', sessions: [S('a', 1, 9, 0), S('b', 1, 10, 0)] },
    'tracker/other.json': { version: 1, sessions: [S('c', 2, 9, 0, 15, { source: 'blender', skill: 'modeling' })] },
    'tracker/broken.json': 'not an object with sessions',
    'notes/x.json': { sessions: [S('zzz', 1, 1, 1)] },
  });
  await repo.ready;
  const d = dev();
  assert.equal(await pullTracker({ gh: repo.gh, branch: 'main', deps: d.deps }), 3);
  assert.deepEqual(d.L.tracked.map((s) => s.id).sort(), ['a', 'b', 'c']);
  assert.ok(d.notified.includes('tracked/a'));
  assert.equal(await pullTracker({ gh: repo.gh, branch: 'main', deps: d.deps }), 0, 'second time: nothing new');
  d.L.tracked.find((s) => s.id === 'a').hidden = true; // the user deleted it
  d.L.tracked.find((s) => s.id === 'b').skill = 'recording'; // and relabelled another
  assert.equal(await pullTracker({ gh: repo.gh, branch: 'main', deps: d.deps }), 0);
  assert.equal(d.L.tracked.find((s) => s.id === 'a').hidden, true); assert.equal(d.L.tracked.find((s) => s.id === 'b').skill, 'recording');
  assert.match(lifeSummary({ tracked: 3 }), /3 tracked sessions from the laptop helper/);
});

test('tracked sessions are Life entries: they flatten, sync as their own keys, and edits travel', () => {
  const L = L0(); L.tracked = [S('a', 1, 9, 0)];
  const f = flatten(L);
  assert.ok('tracked/a' in f);
  const M = L0();
  assert.deepEqual(applyEntries(M, f).includes('tracked'), true);
  assert.deepEqual(M.tracked, L.tracked);
  L.tracked[0].hidden = true;
  applyEntries(M, flatten(L));
  assert.equal(M.tracked[0].hidden, true);
});

test('no pull when the repo has no commit yet', async () => {
  const gh = { async head() { return null; } };
  assert.equal(await pullTracker({ gh, branch: 'main', deps: dev().deps }), 0);
});
