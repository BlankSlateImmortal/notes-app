// Key/value sync (epitaph.json). Made-up data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeKv, packKv, unpackKv } from '../js/sync-kv.js';

const e = (value, at) => ({ value, at });

test('only one side changed: that side goes to the other', () => {
  const base = { a: JSON.stringify(1) };
  const m = mergeKv({ local: { a: e(2, '2026-12-02T00:00:00Z') }, remote: { a: e(1, '2026-12-01T00:00:00Z') }, base });
  assert.deepEqual(m.pushLocal, ['a']); assert.deepEqual(m.takeRemote, []);
  assert.equal(m.keys.a.value, 2);
  const m2 = mergeKv({ local: { a: e(1, '2026-12-01T00:00:00Z') }, remote: { a: e(3, '2026-12-03T00:00:00Z') }, base });
  assert.deepEqual(m2.takeRemote, ['a']); assert.equal(m2.keys.a.value, 3);
});

test('both changed, different: newer wins and the other is kept as a backup', () => {
  const base = { a: JSON.stringify('old') };
  const m = mergeKv({ local: { a: e('laptop', '2026-12-02T00:00:00Z') }, remote: { a: e('phone', '2026-12-01T00:00:00Z') }, base });
  assert.equal(m.keys.a.value, 'laptop');
  assert.deepEqual(m.backups, [{ key: 'a', value: 'phone', at: '2026-12-01T00:00:00Z' }]);
  const m2 = mergeKv({ local: { a: e('laptop', '2026-12-01T00:00:00Z') }, remote: { a: e('phone', '2026-12-02T00:00:00Z') }, base });
  assert.equal(m2.keys.a.value, 'phone');
  assert.equal(m2.backups[0].value, 'laptop');
});

test('both changed to the same value: nothing to do', () => {
  const m = mergeKv({ local: { a: e({ x: 1 }, '2026-12-02T00:00:00Z') }, remote: { a: e({ x: 1 }, '2026-12-01T00:00:00Z') }, base: { a: '{"x":0}' } });
  assert.deepEqual(m.pushLocal, []); assert.deepEqual(m.takeRemote, []); assert.deepEqual(m.backups, []);
});

test('keys that exist on one side only are carried across; keys are independent', () => {
  const m = mergeKv({ local: { a: e(1, 't') }, remote: { b: e(2, 't') }, base: {} });
  assert.deepEqual(m.pushLocal, ['a']); assert.deepEqual(m.takeRemote, ['b']);
  assert.deepEqual(Object.keys(m.keys).sort(), ['a', 'b']);
});

test('pack and unpack round trip, keys sorted, bad files refused', () => {
  const keys = { z: e([1], 't'), a: e({ n: 'x' }, 't') };
  const bytes = packKv(keys);
  assert.deepEqual(unpackKv(bytes), keys);
  assert.ok(new TextDecoder().decode(bytes).indexOf('"a"') < new TextDecoder().decode(bytes).indexOf('"z"'));
  assert.throws(() => unpackKv(new TextEncoder().encode('[]')), /right format/);
});

// ---- the run, against a tiny in-memory repo (made-up data) ----
import { syncKv } from '../js/sync-kv.js';
import { gitSha } from '../js/sync-model.js';
import { textToBytes } from '../js/sync-gh.js';

function fakeKvRepo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0 };
  r.gh = {
    async head() { if (r.staleHeads?.length) return r.staleHeads.shift(); return r.head; },
    async compare(base, head) {
      const up = (c) => { const s = []; for (let x = c; x; x = r.commits[x]?.parent) s.push(x); return s; };
      if (base === head) return 'identical';
      return up(head).includes(base) ? 'ahead' : up(base).includes(head) ? 'behind' : 'diverged';
    },
    async tree(c) { return c ? { treeSha: 't' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }; },
    async blob(sha) { return r.blobs.get(sha); },
    async commit(parent, _t, changes) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, bytes] of Object.entries(changes)) { const s = await gitSha(bytes); r.blobs.set(s, bytes); files[p] = s; }
      const id = 'c' + (++r.n); r.commits[id] = { files, parent }; return id;
    },
    async moveBranch(_b, sha) {
      if (r.beforeMove) { const f = r.beforeMove; r.beforeMove = null; await f(); }
      if (r.commits[sha].parent !== r.head) return { conflict: true };
      r.head = sha; return { ok: true };
    },
  };
  return r;
}
function device(name) {
  const d = { keys: {}, base: {} };
  d.src = {
    file: 'epitaph.json',
    read: async () => structuredClone(d.keys),
    write: async (k, v, at) => { d.keys[k] = { value: v, at }; },
    base: async () => structuredClone(d.base),
    saveBase: async (b) => { d.base = b; },
  };
  d.set = (k, v, at) => { d.keys[k] = { value: v, at }; };
  d.name = name;
  return d;
}

test('kv run: two devices converge on one file; a clash keeps the other value as a backup', async () => {
  const repo = fakeKvRepo();
  const a = device('a'), b = device('b');
  a.set('epitaph-character-profiles', { characters: [{ id: 1, name: 'Moinera' }] }, '2026-12-01T10:00:00Z');
  await syncKv({ gh: repo.gh, branch: 'main', source: a.src, now: () => 'x' });
  await syncKv({ gh: repo.gh, branch: 'main', source: b.src, now: () => 'x' });
  assert.equal(b.keys['epitaph-character-profiles'].value.characters[0].name, 'Moinera');

  // both change the same key while apart
  a.set('epitaph-character-profiles', { characters: [{ id: 1, name: 'Moinera A' }] }, '2026-12-02T10:00:00Z');
  b.set('epitaph-character-profiles', { characters: [{ id: 1, name: 'Moinera B' }] }, '2026-12-01T12:00:00Z');
  await syncKv({ gh: repo.gh, branch: 'main', source: a.src, now: () => 'x' });
  const rb = await syncKv({ gh: repo.gh, branch: 'main', source: b.src, now: () => 'x' });
  assert.equal(rb.backups.length, 1);
  assert.equal(rb.backups[0].value.characters[0].name, 'Moinera B');
  assert.equal(b.keys['epitaph-character-profiles'].value.characters[0].name, 'Moinera A');
  await syncKv({ gh: repo.gh, branch: 'main', source: a.src, now: () => 'x' });
  assert.equal(a.keys['epitaph-character-profiles'].value.characters[0].name, 'Moinera A');
});

test('kv run: a second run with no change makes no commit', async () => {
  const repo = fakeKvRepo();
  const a = device('a');
  a.set('k', 1, '2026-12-01T00:00:00Z');
  await syncKv({ gh: repo.gh, branch: 'main', source: a.src, now: () => 'x' });
  const head = repo.head;
  const r = await syncKv({ gh: repo.gh, branch: 'main', source: a.src, now: () => 'x' });
  assert.equal(repo.head, head);
  assert.equal(r.pushed, 0);
});

const run = (repo, d) => syncKv({ gh: repo.gh, branch: 'main', source: d.src, now: () => 'x', wait: 0 });

test('kv run: a stale read of the branch never rolls a value back or pushes it back', async () => {
  const repo = fakeKvRepo();
  const a = device('a'), b = device('b');
  a.set('k', 'v1', '2026-12-01T00:00:00Z'); await run(repo, a); await run(repo, b);
  const old = repo.head;
  a.set('k', 'v2', '2026-12-02T00:00:00Z'); await run(repo, a);
  a.set('other', 'x', '2026-12-02T01:00:00Z');
  repo.staleHeads = [old];
  await run(repo, a);
  await run(repo, b); await run(repo, a);
  assert.equal(a.keys.k.value, 'v2'); assert.equal(b.keys.k.value, 'v2');
});

test('kv run: a retry after a pull does not push the pulled value back', async () => {
  const repo = fakeKvRepo();
  const a = device('a'), b = device('b');
  a.set('k', 'v0', '2026-12-01T00:00:00Z'); await run(repo, a); await run(repo, b);
  b.set('k', 'v1', '2026-12-01T01:00:00Z'); await run(repo, b);
  a.set('mine', 'm', '2026-12-01T02:00:00Z');
  repo.beforeMove = async () => { b.set('k', 'v2', '2026-12-01T03:00:00Z'); await run(repo, b); };
  const r = await run(repo, a);
  assert.equal(a.keys.k.value, 'v2');
  assert.equal(r.backups.length, 0, 'a never edited k, so nothing clashed');
  await run(repo, b);
  assert.equal(b.keys.mine.value, 'm');
});
