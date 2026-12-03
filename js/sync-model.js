// Whole-app sync, the pure part (docs/plans/sync.md): how notes, vaults and attachments become repo files and back, and the
// merge rule. No network, no IndexedDB, so it is easy to test with made-up data.
import { textToBytes, bytesToText } from './sync-gh.js';

export const VAULTS_PATH = 'vaults.json';
export const notePath = (id) => `notes/${id}.json`;
export const blobPath = (id) => `blobs/${id}.bin`;
export const blobMetaPath = (id) => `blobs/${id}.json`;

export const idOfNote = (path) => (/^notes\/([\w-]+)\.json$/.exec(path) || [])[1] || null;
export const idOfBlob = (path) => (/^blobs\/([\w-]+)\.json$/.exec(path) || [])[1] || null;

/** JSON with sorted keys, so the same record always gives the same bytes (and the same git sha). */
export function stable(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    return v;
  };
  return JSON.stringify(sort(value), null, 1) + '\n';
}

/** The git blob sha of some bytes: what GitHub's tree shows for the file, so "changed since last sync" is a sha compare. */
export async function gitSha(bytes) {
  const head = textToBytes(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- notes ---------- */

export const packNote = (n) => textToBytes(stable(n));
export const unpackNote = (bytes) => JSON.parse(bytesToText(bytes));

/**
 * Merge one note. `local` / `remote` are the records (or null when that side has no such note), `localChanged` / `remoteChanged`
 * say whether each side differs from what was synced last time (sha compare).
 * Returns { take: 'local' | 'remote' | 'none', copy?: record } — `take` is which version the note becomes on BOTH sides.
 * A copy is a brand-new note holding the version that lost, so nothing typed is ever lost.
 */
export function mergeNote({ local, remote, localChanged, remoteChanged }, newId = () => crypto.randomUUID(), now = Date.now()) {
  if (!local && !remote) return { take: 'none' };
  if (!remote) return { take: 'local' };
  if (!local) return { take: 'remote' };
  if (!localChanged && !remoteChanged) return { take: 'none' };
  if (!remoteChanged) return { take: 'local' };
  if (!localChanged) return { take: 'remote' };

  // both sides changed the note since the last sync
  const sameBody = stable(local) === stable(remote);
  if (sameBody) return { take: 'none' };
  // delete vs edit: the edit wins and nothing is copied (the delete was a click, the edit was typing)
  if (local.deleted && !remote.deleted) return { take: 'remote' };
  if (remote.deleted && !local.deleted) return { take: 'local' };
  const localWins = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const winner = localWins ? local : remote;
  const loser = localWins ? remote : local;
  if (loser.deleted) return { take: localWins ? 'local' : 'remote' };
  const copy = {
    ...loser, id: newId(), title: `${loser.title || 'Untitled'} (other version)`,
    createdAt: now, updatedAt: now, deleted: false,
  };
  delete copy.movedFrom; delete copy.movedAt;
  return { take: winner === local ? 'local' : 'remote', copy };
}

/* ---------- vaults ---------- */

export const packVaults = (vaults) => textToBytes(stable([...vaults].sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id))));
export const unpackVaults = (bytes) => JSON.parse(bytesToText(bytes));

/** Union by id. Vaults have no edit stamp and cannot be renamed or deleted in the app yet, so this device's copy wins a clash. */
export function mergeVaults(local, remote) {
  const byId = new Map(local.map((v) => [v.id, v]));
  const added = [];
  for (const v of remote) if (!byId.has(v.id)) { byId.set(v.id, v); added.push(v); }
  return { vaults: [...byId.values()], added };
}

/* ---------- attachments (immutable) ---------- */

/** { meta: Uint8Array, data: Uint8Array } for a stored attachment record; the blob is read by the caller (async). */
export function packBlobMeta(rec) {
  const { blob, ...meta } = rec;
  return textToBytes(stable({ ...meta, size: blob ? blob.size : undefined }));
}
export const unpackBlobMeta = (metaBytes) => JSON.parse(bytesToText(metaBytes));
export function unpackBlobRecord(metaBytes, dataBytes) {
  const { size, ...meta } = JSON.parse(bytesToText(metaBytes));
  return { ...meta, blob: new Blob([dataBytes], { type: meta.type || 'application/octet-stream' }) };
}

/**
 * Attachments never change, so there is nothing to merge: what is missing on one side is copied there.
 * `local` / `remote`: sets of ids; `deletedLocally`: ids the outbox says were removed here since the last sync;
 * `known`: ids that were in the repo at the last sync (so "gone from the repo" means someone deleted it there).
 */
export function planBlobs({ local, remote, deletedLocally = new Set(), known = new Set() }) {
  const upload = [], download = [], removeRemote = [], removeLocal = [];
  for (const id of local) {
    if (remote.has(id)) continue;
    if (known.has(id)) removeLocal.push(id); // it was in the repo, now it is not: deleted on the other device
    else upload.push(id);
  }
  for (const id of remote) {
    if (local.has(id)) {
      if (deletedLocally.has(id)) removeRemote.push(id);
      continue;
    }
    if (deletedLocally.has(id)) removeRemote.push(id);
    else download.push(id);
  }
  return { upload, download, removeRemote, removeLocal };
}
