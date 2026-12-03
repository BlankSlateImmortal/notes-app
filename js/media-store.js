// Where big media files (MP3s) live between devices (docs/plans/vault-scopes.md 2.4). One small interface so a storage bucket
// (Cloudflare R2, Backblaze B2) can replace the private git repo later without touching the sync engine:
//
//   store.put(id, metaBytes, dataBytes) -> { head, changes }   upload one file; `changes` = { path: bytes } now in the repo
//   store.get(id, files?)               -> { meta, data }      download one file (meta and bytes), or throws a plain Error
//
// The git store gives every big file its OWN commit, so a failed or slow upload never holds the notes back and a retry sends only
// that file. Small attachments (pictures, voice memos) still travel inside the normal single sync commit.
import { blobPath, blobMetaPath } from './sync-model.js';

export const MEDIA_MAX = 100 * 1024 * 1024; // GitHub refuses single files over 100 MB
export const OWN_COMMIT_AT = 1024 * 1024; // from 1 MB up a file gets its own commit; below, it rides with the notes

export const mb = (bytes) => `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB`;

/** What to do with a stored attachment record: 'inline' (normal commit), 'own' (own commit) or 'toobig' (refused, with a reason). */
export function mediaClass(rec) {
  const size = rec?.blob?.size || 0;
  if (size > MEDIA_MAX) return 'toobig';
  return size >= OWN_COMMIT_AT ? 'own' : 'inline';
}
export const tooBigMessage = (rec) => `"${rec.name || 'A file'}" is ${mb(rec.blob.size)}, over the 100 MB limit, so it stays on this device and is not synced.`;

/**
 * Should this device keep a big file only in the repo until it is played? `mode`: 'all' | 'lazy' | 'auto' (auto = phones).
 * Only audio goes lazy: pictures are small and shown everywhere at once.
 */
export function wantsLazy(meta, mode, { phone = false } = {}) {
  if (!meta || meta.kind !== 'audio' || !(meta.size >= OWN_COMMIT_AT)) return false;
  return mode === 'lazy' || (mode !== 'all' && phone);
}

/** A record that stands for a file still in the repo: everything but the bytes. `remote: true` marks it. */
export const stubRecord = (meta) => ({ ...meta, blob: null, remote: true });
export const isStub = (rec) => !!(rec && rec.remote && !rec.blob);

/** The git-backed media store over a js/sync-gh.js client. */
export function gitMediaStore(gh, branch, { tries = 3 } = {}) {
  return {
    async put(id, metaBytes, dataBytes) {
      const changes = { [blobPath(id)]: dataBytes, [blobMetaPath(id)]: metaBytes };
      for (let i = 0; i < tries; i++) {
        const head = await gh.head(branch);
        const { treeSha, files } = await gh.tree(head);
        if (files[blobPath(id)] && files[blobMetaPath(id)]) return { head, changes: {} }; // another device already sent it
        const commit = await gh.commit(head, treeSha, changes, `Media ${id}`);
        const moved = await gh.moveBranch(branch, commit, true);
        if (!moved.conflict) return { head: commit, changes };
      }
      throw new Error('The data repo kept changing while sending a file; it will try again.');
    },
    async get(id, files = null) {
      let f = files;
      if (!f) { const head = await gh.head(branch); f = (await gh.tree(head)).files; }
      const dataSha = f[blobPath(id)], metaSha = f[blobMetaPath(id)];
      if (!dataSha || !metaSha) throw new Error('That file is not in your repo (it may have been deleted on another device).');
      return { meta: await gh.blob(metaSha), data: await gh.blob(dataSha) };
    },
  };
}
