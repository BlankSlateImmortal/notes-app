// Media sync (vault-scopes 2.4): own commits for big files, the 100 MB refusal, fetch on play, storage requests. Made-up data only.
//   node --test tests/media.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncAll } from '../js/sync.js';
import { gitSha, blobPath, notePath } from '../js/sync-model.js';
import { GhError, textToBytes } from '../js/sync-gh.js';
import { MEDIA_MAX, OWN_COMMIT_AT, mediaClass, wantsLazy, stubRecord, isStub, gitMediaStore } from '../js/media-store.js';
import { hydrate, requestPersistence, storageReport, fetchAllStubs } from '../js/media-fetch.js';

function fakeRepo() {
  const r = { commits: { c0: { files: {}, parent: null, msg: 'seed' } }, head: 'c0', blobs: new Map(), n: 0, failBlobPut: 0 };
  r.client = () => ({
    async repoInfo() { return { private: true, branch: 'main', empty: false }; },
    async head() { return r.head; },
    async seed() {},
    async tree(c) { return { treeSha: 't-' + c, files: { ...r.commits[c].files } }; },
    async blob(sha) { const b = r.blobs.get(sha); if (!b) throw new GhError('missing blob', 404); return b; },
    async commit(parent, _t, changes, msg) {
      if (r.failBlobPut && Object.keys(changes).some((p) => p.includes('blobs/') && p.endsWith('.bin'))) { r.failBlobPut--; throw new TypeError('network'); }
      const files = { ...r.commits[parent].files };
      for (const [p, bytes] of Object.entries(changes)) { if (bytes === null) delete files[p]; else { const s = await gitSha(bytes); r.blobs.set(s, bytes); files[p] = s; } }
      const id = `c${++r.n}`; r.commits[id] = { files, parent, msg, paths: Object.keys(changes) }; return id;
    },
    async moveBranch(_b, sha) { if (r.commits[sha].parent !== r.head) return { conflict: true }; r.head = sha; return { ok: true }; },
  });
  return r;
}

function device(repoName = 'me/data') {
  const d = { notes: new Map(), vaults: new Map(), blobs: new Map(), outbox: [], seq: 0, state: null, mode: 'auto', phone: false };
  d.api = {
    config: async () => ({ repo: repoName, token: 't' }),
    getState: async () => d.state, setState: async (v) => { d.state = v; },
    notes: async () => [...d.notes.values()], putNote: async (n) => { d.notes.set(n.id, n); },
    vaults: async () => [...d.vaults.values()], putVault: async (v) => { d.vaults.set(v.id, v); },
    blobIds: async () => [...d.blobs.keys()], getBlob: async (id) => d.blobs.get(id), putBlob: async (rec) => { d.blobs.set(rec.id, rec); }, delBlob: async (id) => { d.blobs.delete(id); },
    mediaMode: async () => d.mode, isPhone: () => d.phone,
    outbox: async () => [...d.outbox], clearOutbox: async (m) => { d.outbox = d.outbox.filter((r) => r.seq > m); },
  };
  d.song = (id, bytes, extra = {}) => {
    d.blobs.set(id, { id, noteId: 'n1', kind: 'audio', name: 'Song ' + id, type: 'audio/mpeg', blob: new Blob([bytes], { type: 'audio/mpeg' }), duration: 200, createdAt: 1, ...extra });
    d.outbox.push({ seq: ++d.seq, op: 'blob', id });
  };
  d.sync = (repo, o = {}) => syncAll({ local: d.api, gh: repo.client(), now: () => 'x', wait: 0, ...o });
  return d;
}
const MB = (n) => new Uint8Array(Math.round(n * 1024 * 1024)).fill(7);

test('classes: small rides with the notes, from 1 MB on gets its own commit, over 100 MB is refused', () => {
  assert.equal(mediaClass({ blob: { size: OWN_COMMIT_AT - 1 } }), 'inline');
  assert.equal(mediaClass({ blob: { size: OWN_COMMIT_AT } }), 'own');
  assert.equal(mediaClass({ blob: { size: MEDIA_MAX } }), 'own');
  assert.equal(mediaClass({ blob: { size: MEDIA_MAX + 1 } }), 'toobig');
});

test('a big MP3 is sent in its own commit, after the notes; a small memo stays in the notes commit', async () => {
  const repo = fakeRepo(), a = device();
  a.notes.set('n1', { id: 'n1', vaultId: 'music', title: 'T', html: '', text: '', meta: {}, createdAt: 1, updatedAt: 1 }); a.outbox.push({ seq: ++a.seq, op: 'note', id: 'n1' });
  a.song('big', MB(2)); a.song('memo', MB(0.1));
  const r = await a.sync(repo);
  assert.equal(r.blobsUp, 2);
  const msgs = Object.values(repo.commits).map((c) => c.msg).filter((m) => m !== 'seed');
  assert.equal(msgs.length, 2, 'one notes commit + one media commit');
  const media = Object.values(repo.commits).find((c) => /^Media big/.test(c.msg));
  assert.equal(media.paths.length, 2, 'the file and its details');
  assert.ok(media.paths.every((p) => p.includes('big')), 'the media commit holds only that file');
  const notes = Object.values(repo.commits).find((c) => /^Sync/.test(c.msg));
  assert.ok(notes.paths.includes(notePath('n1')) && notes.paths.some((p) => p.includes('memo')), 'notes and the small memo travel together');
  assert.ok(!notes.paths.some((p) => p.includes('big')));
  assert.equal((await a.sync(repo)).blobsUp, 0, 'nothing is sent twice');
});

test('a file over 100 MB is refused with a plain message, stays on the device and does not stop the rest', async () => {
  const repo = fakeRepo(), a = device();
  a.song('huge', MB(0.01)); a.blobs.get('huge').blob = { size: MEDIA_MAX + 5 * 1024 * 1024, arrayBuffer: async () => { throw new Error('must not be read'); } };
  a.song('ok', MB(1.2));
  const r = await a.sync(repo);
  assert.equal(r.tooBig.length, 1);
  assert.match(r.tooBig[0], /Song huge.*105 MB.*100 MB limit.*not synced/);
  assert.equal(r.blobsUp, 1);
  assert.ok(a.blobs.has('huge'));
  assert.equal(Object.values(repo.commits).filter((c) => /huge/.test(c.msg)).length, 0);
});

test('a failed big upload does not fail the run; the next run sends only that file', async () => {
  const repo = fakeRepo(), a = device();
  a.song('s1', MB(1.5));
  repo.failBlobPut = 1;
  const r1 = await a.sync(repo);
  assert.equal(r1.status, 'synced'); assert.equal(r1.blobsFailed, 1); assert.equal(r1.blobsUp, 0);
  const r2 = await a.sync(repo);
  assert.equal(r2.blobsUp, 1); assert.equal(r2.blobsFailed, 0);
  assert.ok(repo.commits[repo.head].files[blobPath('s1')]);
});

test('computer keeps every file; phone keeps a stub until played; small files always come whole', async () => {
  const repo = fakeRepo(), a = device();
  a.song('big', MB(2)); a.song('tiny', MB(0.05)); a.song('pic', MB(2), { kind: 'image', type: 'image/png' });
  await a.sync(repo);
  const laptop = device(), phone = device(); phone.phone = true;
  await laptop.sync(repo); await phone.sync(repo);
  assert.ok(laptop.blobs.get('big').blob.size > 2000000 && !laptop.blobs.get('big').remote);
  const stub = phone.blobs.get('big');
  assert.ok(isStub(stub) && stub.blob === null && stub.name === 'Song big' && stub.duration === 200 && stub.size > 2000000);
  assert.ok(!isStub(phone.blobs.get('tiny')) && !isStub(phone.blobs.get('pic')), 'small audio and pictures are never lazy');
  const r = await phone.sync(repo);
  assert.equal(r.blobsLazy, 0); assert.ok(isStub(phone.blobs.get('big')), 'a stub is not downloaded again, and not sent back');
  assert.equal(Object.values(repo.commits).filter((c) => /^Media big/.test(c.msg)).length, 1);
});

test('modes: "all" downloads on a phone, "lazy" stubs on a computer', async () => {
  const repo = fakeRepo(), a = device(); a.song('big', MB(1.5)); await a.sync(repo);
  const p = device(); p.phone = true; p.mode = 'all'; await p.sync(repo);
  const c = device(); c.mode = 'lazy'; await c.sync(repo);
  assert.ok(!isStub(p.blobs.get('big'))); assert.ok(isStub(c.blobs.get('big')));
});

test('fetch on play: the stub becomes the full file once, concurrent plays share one download', async () => {
  const repo = fakeRepo(), a = device(); a.song('big', MB(1.5)); await a.sync(repo);
  const phone = device(); phone.phone = true; await phone.sync(repo);
  let downloads = 0;
  const gh = repo.client();
  const store = gitMediaStore({ ...gh, blob: async (s) => { downloads++; return gh.blob(s); } }, 'main');
  const deps = { get: async (id) => phone.blobs.get(id), put: async (rec) => { phone.blobs.set(rec.id, rec); }, store: async () => store };
  const [x, y] = await Promise.all([hydrate('big', deps), hydrate('big', deps)]);
  assert.equal(x, y);
  assert.equal(downloads, 2, 'meta + data, once');
  const full = phone.blobs.get('big');
  assert.ok(!isStub(full) && !full.remote && full.blob.size === a.blobs.get('big').blob.size && full.name === 'Song big');
  assert.equal((await hydrate('big', deps)).blob.size, full.blob.size);
  assert.equal(downloads, 2, 'already full: no download');
  // the played file is now ordinary: it is not re-sent or removed by the next sync
  await phone.sync(repo);
  assert.ok(!isStub(phone.blobs.get('big')));
});

test('fetch on play: plain errors when offline, not connected, or the file is gone', async () => {
  const stub = stubRecord({ id: 'b', noteId: 'n', kind: 'audio', name: 'S', type: 'audio/mpeg', size: 2e6 });
  const mk = (store) => ({ get: async () => stub, put: async () => {}, store: async () => store });
  await assert.rejects(hydrate('b', mk(null)), /sync is not connected/);
  const repo = fakeRepo();
  await assert.rejects(hydrate('b', mk(gitMediaStore(repo.client(), 'main'))), /not in your repo/);
  const offline = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  try { await assert.rejects(hydrate('b', mk(null)), /offline/); }
  finally { offline ? Object.defineProperty(globalThis, 'navigator', offline) : delete globalThis.navigator; }
  const bad = { get: async () => stub, put: async () => {}, store: async () => ({ get: async () => { throw new TypeError('x'); } }) };
  await assert.rejects(hydrate('b', bad), /No connection to GitHub/);
});

test('switching to "keep every file" downloads all stubs', async () => {
  const repo = fakeRepo(), a = device(); a.song('s1', MB(1.1)); a.song('s2', MB(1.2)); await a.sync(repo);
  const phone = device(); phone.phone = true; await phone.sync(repo);
  const gh = repo.client(), store = gitMediaStore(gh, 'main'), progress = [];
  const deps = { all: async () => [...phone.blobs.values()], get: async (id) => phone.blobs.get(id), put: async (rec) => { phone.blobs.set(rec.id, rec); }, store: async () => store };
  const r = await fetchAllStubs((p) => progress.push(p.done), deps);
  assert.deepEqual(r, { done: 2, failed: 0, total: 2 });
  assert.deepEqual(progress, [1, 2]);
  assert.ok([...phone.blobs.values()].every((b) => !isStub(b)));
});

test('wantsLazy rules', () => {
  const big = { kind: 'audio', size: 2e6 };
  assert.equal(wantsLazy(big, 'auto', { phone: true }), true);
  assert.equal(wantsLazy(big, 'auto', { phone: false }), false);
  assert.equal(wantsLazy(big, 'all', { phone: true }), false);
  assert.equal(wantsLazy(big, 'lazy', { phone: false }), true);
  assert.equal(wantsLazy({ kind: 'audio', size: 5e5 }, 'lazy'), false);
  assert.equal(wantsLazy({ kind: 'image', size: 5e6 }, 'lazy'), false);
});

test('persistent storage: asked once, never throws, report tolerates missing support', async () => {
  let asked = 0;
  assert.equal(await requestPersistence({ storage: { persisted: async () => false, persist: async () => { asked++; return true; } } }), true);
  assert.equal(asked, 1);
  assert.equal(await requestPersistence({ storage: { persisted: async () => true, persist: async () => { asked++; return true; } } }), true);
  assert.equal(asked, 1, 'already persistent: not asked again');
  assert.equal(await requestPersistence({}), null);
  assert.equal(await requestPersistence({ storage: { persist: async () => { throw new Error('x'); } } }), null);
  assert.deepEqual(await storageReport({ storage: { estimate: async () => ({ usage: 5, quota: 50 }), persisted: async () => true } }), { used: 5, quota: 50, persisted: true });
  assert.deepEqual(await storageReport({}), { used: null, quota: null, persisted: null });
});
