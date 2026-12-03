// Whole-app sync against an in-memory fake of GitHub's Git Data API. Made-up data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncAll, latestBackup, BACKUPS_KEPT, previewSync } from '../js/sync.js';
import { gitSha, notePath, VAULTS_PATH } from '../js/sync-model.js';
import { GhError, textToBytes } from '../js/sync-gh.js';

/* ---- fake GitHub ---- */
function fakeRepo({ priv = true, empty = true } = {}) {
  const r = { priv, commits: {}, head: null, blobs: new Map(), n: 0, commitsMade: 0, beforeMove: null, seeded: false };
  if (!empty) { r.commits.c0 = { files: {} }; r.head = 'c0'; }
  r.client = () => ({
    async repoInfo() { return { private: r.priv, branch: 'main', empty: !r.head }; },
    async head() { if (r.staleHeads?.length) return r.staleHeads.shift(); return r.head; }, // GitHub's ref read can lag a push
    async compare(base, head) { // like GET /compare/base...head
      const up = (c) => { const s = []; for (let x = c; x; x = r.commits[x]?.parent) s.push(x); return s; };
      if (base === head) return 'identical';
      if (up(head).includes(base)) return 'ahead';
      if (up(base).includes(head)) return 'behind';
      return 'diverged';
    },
    async seed() { r.commits.c0 = { files: { 'README.md': await gitSha(textToBytes('x')) } }; r.head = 'c0'; r.seeded = true; },
    async tree(c) { return c ? { treeSha: 't-' + c, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }; },
    async blob(sha) { const b = r.blobs.get(sha); if (!b) throw new GhError('missing blob ' + sha, 404); return b; },
    async commit(parent, treeSha, changes) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, bytes] of Object.entries(changes)) {
        if (bytes === null) delete files[p];
        else { const sha = await gitSha(bytes); r.blobs.set(sha, bytes); files[p] = sha; }
      }
      const id = `c${++r.n}`; r.commits[id] = { files, parent }; r.commitsMade++;
      return id;
    },
    async moveBranch(branch, sha) {
      if (r.beforeMove) { const f = r.beforeMove; r.beforeMove = null; await f(); }
      if (r.commits[sha].parent !== r.head) return { conflict: true };
      r.head = sha; return { ok: true };
    },
  });
  return r;
}

/* ---- fake device (the local adapter) ---- */
function device(name, repo = 'me/data') {
  const d = { name, notes: new Map(), vaults: new Map(), blobs: new Map(), outbox: [], seq: 0, state: null, cfg: { repo, token: 't' }, changedCalls: 0, bk: [] };
  d.api = {
    config: async () => d.cfg,
    getState: async () => d.state, setState: async (v) => { d.state = v; },
    notes: async () => [...d.notes.values()].map((n) => structuredClone(n)),
    putNote: async (n) => { d.notes.set(n.id, structuredClone(n)); },
    vaults: async () => [...d.vaults.values()], putVault: async (v) => { d.vaults.set(v.id, v); },
    blobIds: async () => [...d.blobs.keys()],
    getBlob: async (id) => d.blobs.get(id), putBlob: async (rec) => { d.blobs.set(rec.id, rec); }, delBlob: async (id) => { d.blobs.delete(id); },
    backups: async () => structuredClone(d.bk), setBackups: async (v) => { d.bk = structuredClone(v); },
    outbox: async () => [...d.outbox],
    clearOutbox: async (max) => { d.outbox = d.outbox.filter((r) => r.seq > max); },
    changed: () => { d.changedCalls++; },
  };
  d.note = (id, o = {}, t = Date.now()) => {
    const n = { id, vaultId: 'writing', title: id, html: '', text: '', meta: {}, createdAt: t, updatedAt: t, ...o };
    d.notes.set(id, n); d.outbox.push({ seq: ++d.seq, op: 'note', id }); return n;
  };
  d.edit = (id, patch, t) => { const n = d.notes.get(id); Object.assign(n, patch, { updatedAt: t }); d.outbox.push({ seq: ++d.seq, op: 'note', id }); };
  d.addBlob = (id, bytes, noteId = 'n1') => { d.blobs.set(id, { id, noteId, kind: 'audio', name: 'memo_01', type: 'audio/webm', blob: new Blob([bytes], { type: 'audio/webm' }), duration: 2, createdAt: 1 }); d.outbox.push({ seq: ++d.seq, op: 'blob', id }); };
  d.delBlobNow = (id) => { d.blobs.delete(id); d.outbox.push({ seq: ++d.seq, op: 'blob-delete', id }); };
  d.sync = (repo, opts = {}) => syncAll({ local: d.api, gh: repo.client(), now: () => '2026-12-01T00:00:00Z', wait: 0, ...opts });
  return d;
}

const V = (id, order) => ({ id, name: id, num: String(order), order, theme: 'writing' });

test('not set up -> off; offline -> offline; public repo -> refused (nothing sent)', async () => {
  const repo = fakeRepo({ priv: false });
  const a = device('a');
  a.cfg = {};
  assert.equal((await a.sync(repo)).status, 'off');
  a.cfg = { repo: 'me/data', token: 't' };
  assert.equal((await a.sync(repo, { online: () => false })).status, 'offline');
  a.note('n1');
  await assert.rejects(a.sync(repo), /public/);
  assert.equal(repo.commitsMade, 0);
  assert.equal(repo.seeded, false);
  assert.match(a.state.lastError, /public/);
});

test('first device fills an empty repo; second device receives notes, vault and attachment', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.vaults.set('writing', V('writing', 4)); a.vaults.set('mine', V('mine', 9));
  a.note('n1', { text: 'hello', vaultId: 'mine' }, 10);
  a.note('n2', { text: 'second' }, 11);
  a.addBlob('b1', new Uint8Array([9, 8, 7]));
  const ra = await a.sync(repo);
  assert.equal(ra.status, 'synced');
  assert.equal(ra.pushed, 2); assert.equal(ra.blobsUp, 1);
  assert.equal(repo.seeded, true);
  assert.deepEqual(a.outbox, []);

  b.vaults.set('writing', V('writing', 4));
  const rb = await b.sync(repo);
  assert.equal(rb.pulled, 2); assert.equal(rb.blobsDown, 1);
  assert.equal(b.notes.get('n1').text, 'hello');
  assert.ok(b.vaults.has('mine'));
  assert.deepEqual([...new Uint8Array(await b.blobs.get('b1').blob.arrayBuffer())], [9, 8, 7]);
  assert.equal(b.blobs.get('b1').type, 'audio/webm');
});

test('a run with nothing new makes no commit', async () => {
  const repo = fakeRepo();
  const a = device('a');
  a.vaults.set('writing', V('writing', 4));
  a.note('n1');
  await a.sync(repo);
  const made = repo.commitsMade;
  const r = await a.sync(repo);
  assert.equal(repo.commitsMade, made);
  assert.deepEqual([r.pulled, r.pushed, r.conflicts], [0, 0, 0]);
});

test('edits on different notes while apart both survive', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'one' }, 1); a.note('n2', { text: 'two' }, 1);
  await a.sync(repo); await b.sync(repo);
  a.edit('n1', { text: 'one (laptop)' }, 100);
  b.edit('n2', { text: 'two (phone)' }, 101);
  await a.sync(repo); await b.sync(repo); await a.sync(repo);
  for (const d of [a, b]) {
    assert.equal(d.notes.get('n1').text, 'one (laptop)');
    assert.equal(d.notes.get('n2').text, 'two (phone)');
    assert.equal(d.notes.size, 2);
  }
});

test('same note edited on both: newer wins, older kept as a copy, both devices converge, no extra copies on re-sync', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'start', title: 'Song' }, 1);
  await a.sync(repo); await b.sync(repo);
  a.edit('n1', { text: 'laptop version' }, 200);
  b.edit('n1', { text: 'phone version' }, 300);
  await a.sync(repo);
  const rb = await b.sync(repo);
  assert.equal(rb.conflicts, 1);
  await a.sync(repo); await b.sync(repo); await a.sync(repo);
  for (const d of [a, b]) {
    assert.equal(d.notes.get('n1').text, 'phone version');
    const copies = [...d.notes.values()].filter((n) => n.id !== 'n1');
    assert.equal(copies.length, 1);
    assert.equal(copies[0].text, 'laptop version');
    assert.equal(copies[0].title, 'Song (other version)');
  }
});

test('a delete syncs as a tombstone', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', {}, 1);
  await a.sync(repo); await b.sync(repo);
  b.edit('n1', { deleted: true }, 50);
  await b.sync(repo); await a.sync(repo);
  assert.equal(a.notes.get('n1').deleted, true);
});

test('deleting an attachment on one device removes it on the other', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.addBlob('b1', new Uint8Array([1])); a.addBlob('b2', new Uint8Array([2]));
  await a.sync(repo); await b.sync(repo);
  assert.equal(b.blobs.size, 2);
  b.delBlobNow('b1');
  await b.sync(repo);
  assert.ok(!Object.keys(repo.commits[repo.head].files).some((p) => p.startsWith('blobs/b1')));
  await a.sync(repo);
  assert.deepEqual([...a.blobs.keys()], ['b2']);
});

test('the branch moving mid-run (another device pushed) is retried, not lost', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'a' }, 1);
  await a.sync(repo); await b.sync(repo);
  a.edit('n1', { text: 'a2' }, 10);
  b.note('n9', { text: 'new on b' }, 11);
  repo.beforeMove = async () => { await b.sync(repo); }; // b pushes while a is between commit and move
  const r = await a.sync(repo);
  assert.equal(r.status, 'synced');
  await b.sync(repo);
  for (const d of [a, b]) {
    assert.equal(d.notes.get('n1').text, 'a2');
    assert.equal(d.notes.get('n9').text, 'new on b');
  }
});

test('ping-pong: a stale read of the branch never pushes an older version back (laptop version wins on both)', async () => {
  const repo = fakeRepo();
  const laptop = device('laptop'), phone = device('phone');
  laptop.note('n1', { title: 'Maiden', text: 'start' }, 1);
  await laptop.sync(repo); await phone.sync(repo);
  phone.edit('n1', { text: '22:08-' }, 100); await phone.sync(repo);            // phone's (older) version
  const old = repo.head;
  await laptop.sync(repo);
  laptop.edit('n1', { text: '22:08-22: -> At the end of the day' }, 119); await laptop.sync(repo); // laptop's (newer) version
  // the next laptop run reads the old branch once (and has something of its own to send), then the real one
  laptop.note('n2', { text: 'other' }, 120);
  repo.staleHeads = [old];
  await laptop.sync(repo, { wait: 0 });
  await phone.sync(repo); await laptop.sync(repo); await phone.sync(repo);
  for (const d of [laptop, phone]) assert.equal(d.notes.get('n1').text, '22:08-22: -> At the end of the day', d.name);
  assert.equal(laptop.notes.size, 2, 'no "(other version)" copies');
  assert.equal(phone.notes.size, 2);
  const before = repo.commitsMade;
  await laptop.sync(repo); await phone.sync(repo);
  assert.equal(repo.commitsMade, before, 'settled: no more Sync commits');
});

test('a stale read with nothing to send does not roll the note back on this device', async () => {
  const repo = fakeRepo();
  const a = device('a');
  a.note('n1', { text: 'v1' }, 1); await a.sync(repo);
  const old = repo.head;
  a.edit('n1', { text: 'v2' }, 2); await a.sync(repo);
  repo.staleHeads = [old];
  await a.sync(repo, { wait: 0 });
  assert.equal(a.notes.get('n1').text, 'v2');
});

test('a retried run does not treat a note it pulled on the first try as an edit made here', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'v0' }, 1); await a.sync(repo); await b.sync(repo);
  b.edit('n1', { text: 'v1' }, 10); await b.sync(repo);
  a.note('n2', { text: 'mine' }, 11);
  repo.beforeMove = async () => { b.edit('n1', { text: 'v2' }, 20); await b.sync(repo); }; // b edits again while a commits
  await a.sync(repo);
  assert.equal(a.notes.get('n1').text, 'v2');
  assert.ok(![...a.notes.values()].some((n) => /other version/.test(n.title)), 'no conflict copy: a never edited n1');
});

test('outbox rows added during a run stay queued; acknowledged ones are cleared', async () => {
  const repo = fakeRepo();
  const a = device('a');
  a.note('n1');
  const gh = repo.client();
  const orig = gh.moveBranch;
  gh.moveBranch = async (...x) => { a.note('late'); return orig(...x); }; // typed while the run was pushing
  await syncAll({ local: a.api, gh, now: () => 'x' });
  assert.deepEqual(a.outbox.map((r) => r.id), ['late']);
  await a.sync(repo);
  assert.deepEqual(a.outbox, []);
  assert.ok(repo.commits[repo.head].files[notePath('late')]);
});

test('vault list travels too', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.vaults.set('w', V('w', 1));
  await a.sync(repo);
  assert.ok(repo.commits[repo.head].files[VAULTS_PATH]);
  await b.sync(repo);
  assert.ok(b.vaults.has('w'));
});

test('attachments download after the notes, with progress; one failing file does not fail the run and is fetched next time', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.vaults.set('writing', V('writing', 4));
  a.note('n1', { text: 'kept' }, 1);
  a.addBlob('b1', new Uint8Array([1, 1])); a.addBlob('b2', new Uint8Array([2, 2])); a.addBlob('b3', new Uint8Array([3, 3]));
  await a.sync(repo);

  const gh = repo.client();
  const origBlob = gh.blob;
  let failOnce = true;
  gh.blob = async (sha) => {
    const bytes = await origBlob(sha);
    // fail the first attempt of one attachment's data file (the one holding bytes [2, 2])
    if (failOnce && bytes.length === 2 && bytes[0] === 2) { failOnce = false; throw new GhError('boom', 500); }
    return bytes;
  };
  const progress = [];
  const r = await syncAll({ local: b.api, gh, onProgress: (p) => progress.push(`${p.done}/${p.total}`), now: () => 'x' });
  assert.equal(r.status, 'synced');
  assert.equal(b.notes.get('n1').text, 'kept');     // notes arrived and were committed to state regardless
  assert.equal(r.blobsDown, 2); assert.equal(r.blobsFailed, 1);
  assert.equal(b.blobs.size, 2);
  assert.deepEqual(progress, ['0/3', '1/3', '2/3', '3/3']);
  const r2 = await syncAll({ local: b.api, gh, now: () => 'x' });
  assert.equal(r2.blobsDown, 1); assert.equal(r2.blobsFailed, 0);
  assert.equal(b.blobs.size, 3);
});

test('a pull keeps the earlier version of every note it replaces (newest first, a few runs kept)', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'v1' }, 1); a.note('n2', { text: 'other' }, 1);
  await a.sync(repo); await b.sync(repo);
  assert.deepEqual(b.bk, []); // nothing was replaced on the first pull (the notes were new here)

  a.edit('n1', { text: 'v2' }, 10); a.edit('n2', { text: 'other2' }, 10);
  await a.sync(repo);
  await b.sync(repo, { now: () => 'run-1' });
  assert.equal(b.notes.get('n1').text, 'v2');
  const e = latestBackup(b.bk);
  assert.equal(e.runId, 'run-1');
  assert.deepEqual(e.notes.map((n) => [n.id, n.text]).sort(), [['n1', 'v1'], ['n2', 'other']]);

  // a no-change run adds nothing; later runs stack, capped
  await b.sync(repo, { now: () => 'run-2' });
  assert.equal(b.bk.length, 1);
  for (let i = 0; i < BACKUPS_KEPT + 2; i++) {
    a.edit('n1', { text: `a${i}` }, 20 + i); await a.sync(repo);
    await b.sync(repo, { now: () => `r-${i}` });
  }
  assert.equal(b.bk.length, BACKUPS_KEPT);
  assert.equal(b.bk[0].runId, `r-${BACKUPS_KEPT + 1}`);
  assert.equal(b.bk[0].notes[0].text, `a${BACKUPS_KEPT}`); // the version that run replaced
});

test('a note that is only new on this device is not "replaced", so nothing is backed up', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('n1', { text: 'x' }, 1);
  await a.sync(repo);
  await b.sync(repo);
  assert.deepEqual(b.bk, []);
});

test('preview: says what a first sync would do and writes nothing', async () => {
  const repo = fakeRepo();
  const a = device('a'), b = device('b');
  a.note('shared', { text: 'same everywhere' }, 1);
  a.note('both', { text: 'laptop', title: 'Song' }, 5);
  a.note('only-a', { text: 'x' }, 1);
  a.addBlob('ba', new Uint8Array([1]));
  await a.sync(repo);

  b.note('shared', { text: 'same everywhere' }, 1);   // identical (same id and body)
  b.note('both', { text: 'phone', title: 'Song' }, 6); // edited on both sides
  b.note('only-b', { text: 'y' }, 1);
  b.addBlob('bb', new Uint8Array([2]));
  const made = repo.commitsMade;
  const p = await previewSync({ local: b.api, gh: repo.client() });
  assert.equal(p.localNotes, 3); assert.equal(p.remoteNotes, 3);
  assert.equal(p.send, 1);     // only-b
  assert.equal(p.receive, 1);  // only-a
  assert.equal(p.both, 1);     // 'both'
  assert.equal(p.blobsUp, 1); assert.equal(p.blobsDown, 1);
  assert.equal(repo.commitsMade, made);
  assert.equal(b.notes.size, 3);
  assert.equal(b.state, null);

  // and the real run does exactly that
  const r = await b.sync(repo);
  assert.equal(r.conflicts, 1);
  assert.equal(b.notes.size, 5); // shared, both, only-b, only-a, + the copy
});

test('preview: an empty repo (or one with no notes) has nothing to say, a public repo is refused, not set up is null', async () => {
  const b = device('b');
  b.note('n', {}, 1);
  const p = await previewSync({ local: b.api, gh: fakeRepo().client() });
  assert.equal(p.remoteNotes, 0); assert.equal(p.send, 1);
  await assert.rejects(previewSync({ local: b.api, gh: fakeRepo({ priv: false }).client() }), /public/);
  b.cfg = {};
  assert.equal(await previewSync({ local: b.api }), null);
});
