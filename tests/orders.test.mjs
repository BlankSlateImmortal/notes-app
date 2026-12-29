// ORDERS, phone to laptop and back, against a made-up repo. Made-up data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOrder, orderPath, putFiles, readAll, laptopLine, collect, isId, STALE_MS } from '../js/orders.js';
import { textToBytes } from '../js/sync-gh.js';
import { gitSha } from '../js/sync-model.js';
import { runCommand, lookOnce, BEAT_MS } from '../tools/orders/core.mjs';

function repo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0, reads: 0 };
  r.gh = {
    head: async () => r.head,
    tree: async (c) => (c ? { treeSha: 't' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }),
    blob: async (s) => { r.reads++; return r.blobs.get(s); },
    async commit(parent, _t, changes) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, b] of Object.entries(changes)) { const s = await gitSha(b); r.blobs.set(s, b); files[p] = s; }
      const id = 'c' + (++r.n); r.commits[id] = { files, parent }; return id;
    },
    async moveBranch(_b, sha) {
      if (r.before) { const f = r.before; r.before = null; await f(); }
      if (r.commits[sha].parent !== r.head) return { conflict: true };
      r.head = sha; return { ok: true };
    },
  };
  r.c = { gh: r.gh, branch: 'main' };
  r.send = (o, more = {}) => putFiles({ ...r.c, changes: { [orderPath(o.id)]: textToBytes(JSON.stringify(o)), ...more }, message: 'x' });
  return r;
}
const T = Date.parse('2026-12-28T18:00:00Z');

test('an order needs words or a picture, and gets a safe id', () => {
  assert.throws(() => makeOrder('   '), /Write something/);
  const o = makeOrder(' Do the thing ', { now: T, pics: 2 });
  assert.ok(isId(o.id)); assert.equal(o.text, 'Do the thing'); assert.equal(o.pics.length, 2);
  assert.equal(isId('../../x'), false);
});

test('order out, seen, working, done with a picture; the phone sees each step', async () => {
  const r = repo(), o = makeOrder('Paint the\nfence', { now: T });
  await r.send(o);
  const said = [], mem = { cache: {} };
  await lookOnce({ ...r.c, mem, say: (s) => said.push(s), now: T + 1000 });
  assert.deepEqual(said, [`NEW ORDER ${o.id}: Paint the fence`]);
  await lookOnce({ ...r.c, mem, say: (s) => said.push(s), now: T + 61000 });
  assert.equal(said.length, 1, 'said once');
  assert.equal((await readAll(r.c)).orders[0].reply.state, 'seen');
  await runCommand({ ...r.c, args: ['working', o.id], now: T + 70000 });
  let s = await readAll(r.c);
  assert.equal(s.status.working, 'Paint the fence'); assert.equal(s.status.mode, 'watch');
  await runCommand({ ...r.c, args: ['done', o.id, 'All', 'painted.', '--pic', 'a/fence.jpeg'], readFile: () => new Uint8Array([1, 2]), now: T + 80000 });
  s = await readAll(r.c);
  assert.equal(s.orders[0].reply.text, 'All painted.'); assert.deepEqual(s.orders[0].reply.pics, [`orders/${o.id}.reply-1.jpg`]);
  assert.ok(s.shas[s.orders[0].reply.pics[0]]); assert.equal(s.status.working, '');
  assert.equal(await runCommand({ ...r.c, args: ['list'] }), 'Nothing waiting.');
});

test('a push in between is retried and neither side is lost', async () => {
  const r = repo(), a = makeOrder('one', { now: T }), b = makeOrder('two', { now: T + 5 });
  await r.send(makeOrder('zero', { now: T - 5 }));
  r.before = () => r.send(b);
  await r.send(a);
  assert.deepEqual((await readAll(r.c)).orders.map((o) => o.text), ['two', 'one', 'zero']);
});

test('an order that lands between the look and the SEEN is still said', async () => {
  const r = repo(), said = [], mem = { cache: {} }, say = (s) => said.push(s);
  await r.send(makeOrder('first', { now: T }));
  r.before = () => r.send(makeOrder('second', { now: T + 1 }));
  await lookOnce({ ...r.c, mem, say, now: T }); await lookOnce({ ...r.c, mem, say, now: T + 60000 });
  assert.equal(said.length, 2); assert.match(said[1], /second/);
});

test('unchanged files are not read again; a broken file is skipped', async () => {
  const r = repo(); await r.send(makeOrder('x', { now: T }), { 'orders/bad.json': textToBytes('{oops'), 'notes/a.json': textToBytes('{}') });
  const first = await readAll(r.c), n = r.reads;
  assert.equal(first.orders.length, 1);
  await readAll({ ...r.c, cache: first.cache });
  assert.equal(r.reads, n + 1, 'only the broken file is tried again');
});

test('picture paths from a file are checked before use', () => {
  const o = { ...makeOrder('x', { now: T }), pics: ['../secret.jpg', 'notes/a.json'] };
  assert.deepEqual(collect({ [orderPath(o.id)]: { json: o } }).orders[0].pics, []);
});

test('the hello goes out every 15 minutes, not every look', async () => {
  const r = repo(), mem = { cache: {} }, say = () => {};
  await lookOnce({ ...r.c, mem, say, now: T }); const n = r.n;
  await lookOnce({ ...r.c, mem, say, now: T + 60000 }); assert.equal(r.n, n);
  await lookOnce({ ...r.c, mem, say, now: T + BEAT_MS }); assert.equal(r.n, n + 1);
});

test('what the phone says about the laptop', () => {
  const at = (ms) => new Date(T + ms).toISOString();
  assert.equal(laptopLine(null, T).kind, 'none');
  assert.equal(laptopLine({ mode: 'watch', beat: at(-60000) }, T).kind, 'ready');
  assert.equal(laptopLine({ mode: 'watch', beat: at(-STALE_MS - 1) }, T).kind, 'away');
  const t = laptopLine({ mode: 'timer', beat: at(-60000), next: at(12 * 60000 + 5000) }, T);
  assert.equal(t.kind, 'timer'); assert.equal(t.big, '12:05');
  assert.equal(laptopLine({ mode: 'timer', beat: at(-1e7), next: at(-11 * 60000) }, T).kind, 'away');
  assert.equal(laptopLine({ mode: 'watch', beat: at(-60000), working: 'Fence' }, T).kind, 'working');
});
