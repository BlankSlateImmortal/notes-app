// Made-up data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNote, mergeVaults, planBlobs, stable, packNote, unpackNote, gitSha, packBlobMeta, unpackBlobRecord, idOfNote, idOfBlob, notePath } from '../js/sync-model.js';

const note = (o = {}) => ({ id: 'n1', vaultId: 'writing', title: 'Idea', html: '<p>a</p>', text: 'a', meta: {}, createdAt: 1, updatedAt: 10, ...o });
const ids = (() => { let i = 0; return () => `copy-${++i}`; })();

test('stable() gives the same bytes whatever the key order', () => {
  assert.equal(stable({ b: 1, a: { d: 1, c: 2 } }), stable({ a: { c: 2, d: 1 }, b: 1 }));
  const n = note();
  assert.deepEqual(unpackNote(packNote(n)), n);
});

test('gitSha matches git for known input', async () => {
  // `printf 'hello\n' | git hash-object --stdin`
  assert.equal(await gitSha(new TextEncoder().encode('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
  assert.equal(await gitSha(new Uint8Array()), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
});

test('paths and ids round trip', () => {
  assert.equal(idOfNote(notePath('abc-123')), 'abc-123');
  assert.equal(idOfNote('notes/../x.json'), null);
  assert.equal(idOfBlob('blobs/xyz.json'), 'xyz');
  assert.equal(idOfBlob('blobs/xyz.bin'), null);
});

test('one-sided edits: the changed side wins, no copy', () => {
  const a = note({ updatedAt: 20, text: 'phone edit' }), b = note();
  assert.deepEqual(mergeNote({ local: a, remote: b, localChanged: true, remoteChanged: false }, ids), { take: 'local' });
  assert.deepEqual(mergeNote({ local: b, remote: a, localChanged: false, remoteChanged: true }, ids), { take: 'remote' });
  assert.deepEqual(mergeNote({ local: b, remote: b, localChanged: false, remoteChanged: false }, ids), { take: 'none' });
});

test('a note only one device has is carried across', () => {
  assert.deepEqual(mergeNote({ local: note(), remote: null, localChanged: true, remoteChanged: false }, ids), { take: 'local' });
  assert.deepEqual(mergeNote({ local: null, remote: note(), localChanged: false, remoteChanged: true }, ids), { take: 'remote' });
});

test('both sides edited: newer wins and the loser is kept as a new note', () => {
  const local = note({ updatedAt: 30, text: 'laptop', title: 'Idea' });
  const remote = note({ updatedAt: 20, text: 'phone', title: 'Idea', movedFrom: 'x', movedAt: 5 });
  const r = mergeNote({ local, remote, localChanged: true, remoteChanged: true }, ids, 99);
  assert.equal(r.take, 'local');
  assert.equal(r.copy.text, 'phone');
  assert.equal(r.copy.title, 'Idea (other version)');
  assert.equal(r.copy.vaultId, 'writing');
  assert.notEqual(r.copy.id, 'n1');
  assert.equal(r.copy.createdAt, 99);
  assert.equal('movedFrom' in r.copy, false);
  const r2 = mergeNote({ local: remote, remote: local, localChanged: true, remoteChanged: true }, ids, 99);
  assert.equal(r2.take, 'remote');
  assert.equal(r2.copy.text, 'phone');
});

test('both sides made the identical change: nothing to do', () => {
  const x = note({ updatedAt: 50 });
  assert.deepEqual(mergeNote({ local: x, remote: { ...x }, localChanged: true, remoteChanged: true }, ids), { take: 'none' });
});

test('delete vs edit: the edit survives, no copy', () => {
  const del = note({ deleted: true, updatedAt: 40 }), edit = note({ updatedAt: 35, text: 'kept' });
  assert.deepEqual(mergeNote({ local: del, remote: edit, localChanged: true, remoteChanged: true }, ids), { take: 'remote' });
  assert.deepEqual(mergeNote({ local: edit, remote: del, localChanged: true, remoteChanged: true }, ids), { take: 'local' });
});

test('a note moved on one device and edited on the other keeps the newer version and the other as a copy', () => {
  const moved = note({ vaultId: 'youtube', movedFrom: 'writing', movedAt: 60, updatedAt: 60 });
  const edited = note({ text: 'typed', updatedAt: 55 });
  const r = mergeNote({ local: moved, remote: edited, localChanged: true, remoteChanged: true }, ids, 1);
  assert.equal(r.take, 'local');
  assert.equal(r.copy.text, 'typed');
});

test('vaults: union by id, this device wins a clash, new remote vaults are reported', () => {
  const local = [{ id: 'writing', name: 'Writing', order: 4 }, { id: 'mine', name: 'Mine', order: 9 }];
  const remote = [{ id: 'writing', name: 'Other', order: 4 }, { id: 'theirs', name: 'Theirs', order: 10 }];
  const { vaults, added } = mergeVaults(local, remote);
  assert.deepEqual(vaults.map((v) => v.id).sort(), ['mine', 'theirs', 'writing']);
  assert.equal(vaults.find((v) => v.id === 'writing').name, 'Writing');
  assert.deepEqual(added.map((v) => v.id), ['theirs']);
});

test('attachments: copied where missing, deletes follow the other side', () => {
  const plan = planBlobs({
    local: new Set(['a', 'b', 'c']), remote: new Set(['b', 'd', 'e']),
    deletedLocally: new Set(['e']), known: new Set(['c', 'b']),
  });
  assert.deepEqual(plan.upload, ['a']);       // new here
  assert.deepEqual(plan.removeLocal, ['c']);  // was in the repo at the last sync, gone now: deleted elsewhere
  assert.deepEqual(plan.download, ['d']);     // new there
  assert.deepEqual(plan.removeRemote, ['e']); // deleted here
});

test('attachment record round trips (meta + bytes)', async () => {
  const rec = { id: 'b1', noteId: 'n1', kind: 'audio', name: 'memo_01', type: 'audio/webm', blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }), duration: 3, createdAt: 7 };
  const back = unpackBlobRecord(packBlobMeta(rec), new Uint8Array([1, 2, 3, 4]));
  assert.equal(back.id, 'b1');
  assert.equal(back.duration, 3);
  assert.equal(back.blob.size, 4);
  assert.equal(back.blob.type, 'audio/webm');
  assert.equal('size' in back, false);
});
