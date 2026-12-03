// Whole-app sync (docs/plans/sync.md): bring this device and the private data repo level, note by note.
//   pull the repo's tree -> merge each note / vault / attachment -> write local changes -> ONE commit with what is new here -> move the branch
// If the branch moved meanwhile (another device pushed), the run starts over. Nothing is ever dropped: when both sides changed a
// note, the older version is kept as a new "(other version)" note.
// The engine takes a `gh` client (js/sync-gh.js) and a `local` adapter, so tests run it against an in-memory fake of both.
import { client, textToBytes } from './sync-gh.js';
import {
  VAULTS_PATH, notePath, blobPath, blobMetaPath, idOfNote, idOfBlob, gitSha,
  packNote, unpackNote, mergeNote, packVaults, unpackVaults, mergeVaults, packBlobMeta, unpackBlobMeta, unpackBlobRecord, planBlobs,
} from './sync-model.js';
import { gitMediaStore, mediaClass, tooBigMessage, wantsLazy, stubRecord, isStub } from './media-store.js';

const STATE_KEY = 'sync-state';
const BACKUP_KEY = 'sync-backup';
export const BACKUPS_KEPT = 5;
export const MEDIA_MODE_KEY = 'media-mode'; // 'auto' (phones fetch big audio when played) | 'all' | 'lazy'
const SHARED_CONFIG_KEY = 'unf-sync'; // same repo + token as the School page, so a device is set up once

export const isSetUp = (cfg) => !!(cfg && /^[\w.-]+\/[\w.-]+$/.test(cfg.repo || '') && cfg.token);

/** The real local adapter: IndexedDB through db.js (writes go straight in, NOT through the store, so they don't re-queue). */
export async function dbLocal() {
  const db = await import('./db.js');
  const { bus } = await import('./store.js');
  return {
    config: async () => ((await db.get('meta', SHARED_CONFIG_KEY)) || {}).value || {},
    getState: async () => ((await db.get('meta', STATE_KEY)) || {}).value || null,
    setState: (value) => db.put('meta', { key: STATE_KEY, value }),
    notes: () => db.all('notes'),
    putNote: (n) => db.put('notes', n),
    vaults: () => db.all('vaults'),
    putVault: (v) => db.put('vaults', v),
    blobIds: async () => (await db.all('blobs')).map((b) => b.id),
    getBlob: (id) => db.get('blobs', id),
    putBlob: (rec) => db.put('blobs', rec),
    delBlob: (id) => db.del('blobs', id),
    backups: async () => ((await db.get('meta', BACKUP_KEY)) || {}).value || [],
    setBackups: (value) => db.put('meta', { key: BACKUP_KEY, value }),
    mediaMode: async () => ((await db.get('meta', MEDIA_MODE_KEY)) || {}).value || 'auto',
    isPhone: () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && matchMedia('(max-width: 900px)').matches,
    outbox: () => db.all('outbox'),
    clearOutbox: async (maxSeq) => { for (const r of await db.all('outbox')) if (r.seq <= maxSeq) await db.del('outbox', r.seq); },
    changed: () => { for (const t of ['notes', 'vaults', 'blobs', 'outbox']) bus.dispatchEvent(new CustomEvent(t, { detail: {} })); },
  };
}

const blobBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
const sameNote = async (a, b) => (await gitSha(packNote(a))) === (await gitSha(packNote(b)));

/**
 * One sync run. Returns { status: 'synced' | 'off' | 'offline', pulled, pushed, conflicts, blobsUp, blobsDown, blobsFailed }.
 * Notes first (and one commit); attachments to download come last, one at a time, with `onProgress({ done, total })`, and a file that
 * fails to download does not fail the run: it is simply fetched again next time.
 * Throws an Error with a plain message when it cannot sync (repo public, bad token, ...).
 */
export async function syncAll({ local, gh, onProgress = () => {}, online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false), now = () => new Date().toISOString(), tries = 3, wait = 1500, media = null } = {}) {
  local = local || await dbLocal();
  const cfg = await local.config();
  if (!isSetUp(cfg)) return { status: 'off' };
  if (!online()) return { status: 'offline' };
  gh = gh || client(cfg);
  const runId = now();
  // Before a pull replaces a note on this device, its old version goes into a short rolling backup (the last few runs that changed
  // anything), so a bad merge can be undone from the Sync sheet. Written before the replacement, and once per note per run.
  const keepOld = async (note) => {
    if (!local.backups) return;
    const all = await local.backups();
    let e = all.find((x) => x.runId === runId);
    if (!e) { e = { runId, at: runId, notes: [] }; all.unshift(e); }
    if (!e.notes.some((n) => n.id === note.id)) e.notes.push(note);
    await local.setBackups(all.slice(0, BACKUPS_KEPT));
  };
  
  // Notes this run has already written here (path -> the repo version taken). The saved state only moves when a run finishes, so
  // without this a retry would see a pulled note as an edit made on this device and push it back: the ping-pong bug (2026-12-02).
  const pulledThisRun = {};
  const mode = local.mediaMode ? await local.mediaMode() : 'all';
  const phone = local.isPhone ? !!local.isPhone() : false;
  const pause = (ms) => (ms > 0 ? new Promise((res) => setTimeout(res, ms)) : null);

  try {
    const info = await gh.repoInfo();
    if (!info.private) throw new Error('That repo is public. Notes only sync to a private repo; make it private on GitHub first.');
    const branch = info.branch;

    for (let attempt = 0; attempt < tries; attempt++) {
      if (attempt) await pause(wait * attempt);
      const run = { status: 'synced', pulled: 0, pushed: 0, conflicts: 0, blobsUp: 0, blobsDown: 0, blobsFailed: 0, blobsLazy: 0, tooBig: [] };
      let head = await gh.head(branch);
      if (!head) { await gh.seed(branch); head = await gh.head(branch); }
      const state = (await local.getState()) || { files: {}, blobKnown: [] };
      // GitHub can answer a ref read from a replica that hasn't seen the latest push yet. A branch older than the one this device
      // last saw is that lag: merging against it would undo newer notes, so look again instead.
      if (state.head && head !== state.head && gh.compare) {
        let rel = null;
        try { rel = await gh.compare(state.head, head); } catch { /* history rewritten or compare unavailable: trust the read */ }
        if (rel === 'behind') continue;
      }
      const { treeSha, files } = await gh.tree(head);
      const base = { ...(state.files || {}), ...pulledThisRun };
      const outbox = await local.outbox();
      const maxSeq = outbox.reduce((m, r) => Math.max(m, r.seq), 0);
      const deletedLocally = new Set(outbox.filter((r) => r.op === 'blob-delete').map((r) => r.id));
      const changes = {}; // path -> bytes | null (what this device adds to the repo)

      /* ---- notes ---- */
      const localNotes = new Map((await local.notes()).map((n) => [n.id, n]));
      const ids = new Set([...localNotes.keys(), ...Object.keys(files).map(idOfNote).filter(Boolean)]);
      for (const id of ids) {
        const path = notePath(id);
        const l = localNotes.get(id) || null;
        const remoteSha = files[path] || null;
        const lBytes = l ? packNote(l) : null;
        const lSha = l ? await gitSha(lBytes) : null;
        if (lSha && lSha === remoteSha) continue;
        const b = base[path] || null;
        const remote = remoteSha ? unpackNote(await gh.blob(remoteSha)) : null;
        const r = mergeNote({ local: l, remote, localChanged: !!l && lSha !== b, remoteChanged: !!remote && remoteSha !== b });
        if (r.copy) {
          // deterministic id, so a retried run makes the same copy instead of another one
          const loser = r.take === 'local' ? remote : l;
          r.copy.id = `${id}-c-${(await gitSha(packNote(loser))).slice(0, 8)}`;
          run.conflicts++;
          const cb = packNote(r.copy);
          if (!(await sameNote(localNotes.get(r.copy.id) || {}, r.copy))) await local.putNote(r.copy);
          changes[notePath(r.copy.id)] = cb;
        }
        if (r.take === 'remote') {
          // an edit made while this run was going wins the race: leave it for the next run
          const now2 = (await local.notes()).find((n) => n.id === id) || null;
          if ((l ? lSha : null) === (now2 ? await gitSha(packNote(now2)) : null)) { if (l) await keepOld(l); await local.putNote(remote); pulledThisRun[path] = remoteSha; run.pulled++; }
        } else if (r.take === 'local') {
          changes[path] = lBytes; run.pushed++;
        }
      }

      /* ---- vaults ---- */
      const localVaults = await local.vaults();
      const remoteVaultsSha = files[VAULTS_PATH] || null;
      const remoteVaults = remoteVaultsSha ? unpackVaults(await gh.blob(remoteVaultsSha)) : [];
      const mv = mergeVaults(localVaults, remoteVaults);
      for (const v of mv.added) await local.putVault(v);
      const vBytes = packVaults(mv.vaults);
      if ((await gitSha(vBytes)) !== remoteVaultsSha) changes[VAULTS_PATH] = vBytes;

      /* ---- attachments ---- */
      const remoteBlobIds = new Set(Object.keys(files).map(idOfBlob).filter((id) => id && files[blobPath(id)]));
      const plan = planBlobs({ local: new Set(await local.blobIds()), remote: remoteBlobIds, deletedLocally, known: new Set(state.blobKnown || []) });
      const bigUp = []; // big files each get their own commit, after the notes are safe (js/media-store.js)
      for (const id of plan.upload) {
        const rec = await local.getBlob(id);
        if (!rec || isStub(rec)) continue; // a stub only stands for a file that is already in the repo
        const cls = mediaClass(rec);
        if (cls === 'toobig') { run.tooBig.push(tooBigMessage(rec)); continue; }
        if (cls === 'own') { bigUp.push(id); continue; }
        changes[blobPath(id)] = await blobBytes(rec.blob);
        changes[blobMetaPath(id)] = packBlobMeta(rec);
        run.blobsUp++;
      }
      for (const id of plan.removeRemote) { changes[blobPath(id)] = null; changes[blobMetaPath(id)] = null; }
      for (const id of plan.removeLocal) await local.delBlob(id);

      /* ---- one commit ---- */
      let nextFiles = { ...files };
      let newHead = head;
      if (Object.keys(changes).length) {
        newHead = await gh.commit(head, treeSha, changes, `Sync ${now()}`);
        const moved = await gh.moveBranch(branch, newHead, true);
        if (moved.conflict) continue; // another device pushed in between: look again
        for (const [p, bytes] of Object.entries(changes)) {
          if (bytes === null) delete nextFiles[p]; else nextFiles[p] = await gitSha(bytes);
        }
      }
      const save = () => local.setState({
        head: newHead, files: nextFiles, blobKnown: Object.keys(nextFiles).map(idOfBlob).filter(Boolean),
        lastSyncedAt: now(), lastError: '',
      });
      await save();
      await local.clearOutbox(maxSeq);
      if (run.pulled || run.conflicts || mv.added.length || plan.removeLocal.length || maxSeq) local.changed?.();

      /* ---- big files up: one commit each; a failure leaves that file for the next run and never fails the notes ---- */
      const store = media || gitMediaStore(gh, branch, { tries });
      for (const id of bigUp) {
        try {
          const rec = await local.getBlob(id);
          if (!rec || isStub(rec)) continue;
          const out = await store.put(id, packBlobMeta(rec), await blobBytes(rec.blob));
          for (const [p, bytes] of Object.entries(out.changes)) nextFiles[p] = await gitSha(bytes);
          if (Object.keys(out.changes).length) newHead = out.head;
          await save();
          run.blobsUp++;
        } catch { run.blobsFailed++; }
      }

      /* ---- attachments to receive: after the notes are safe, one at a time ---- */
      let n = 0;
      for (const id of plan.download) {
        onProgress({ done: n, total: plan.download.length });
        try {
          const meta = await gh.blob(files[blobMetaPath(id)]);
          const m = unpackBlobMeta(meta);
          if (wantsLazy(m, mode, { phone })) { await local.putBlob(stubRecord(m)); run.blobsLazy++; } // fetched when played
          else {
            const data = await gh.blob(files[blobPath(id)]);
            await local.putBlob(unpackBlobRecord(meta, data));
            run.blobsDown++;
          }
        } catch { run.blobsFailed++; } // fetched again next run
        n++;
      }
      if (plan.download.length) { onProgress({ done: n, total: plan.download.length }); if (run.blobsDown || run.blobsLazy) local.changed?.(); }
      return run;
    }
    throw new Error('The data repo kept changing; try again in a moment.');
  } catch (e) {
    const msg = e instanceof TypeError ? 'No connection to GitHub.' : e.message;
    try { await local.setState({ ...((await local.getState()) || { files: {}, blobKnown: [] }), lastError: msg }); } catch { /* keep the real error */ }
    throw new Error(msg);
  }
}

/**
 * What a first sync would do, without writing anything (no seed, no commit, no local change): for the sheet to show before a device
 * that already holds notes joins a repo that already holds notes. Counts: localNotes / remoteNotes, send, receive, both (edited on
 * both sides: the older version would be kept as a copy), blobsUp, blobsDown.
 */
export async function previewSync({ local, gh } = {}) {
  local = local || await dbLocal();
  const cfg = await local.config();
  if (!isSetUp(cfg)) return null;
  gh = gh || client(cfg);
  const info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Notes only sync to a private repo; make it private on GitHub first.');
  const head = await gh.head(info.branch);
  const { files } = await gh.tree(head);
  const localNotes = new Map((await local.notes()).filter((n) => !n.deleted).map((n) => [n.id, n]));
  const remoteIds = Object.keys(files).map(idOfNote).filter(Boolean);
  const out = { localNotes: localNotes.size, remoteNotes: remoteIds.length, send: 0, receive: 0, both: 0, blobsUp: 0, blobsDown: 0 };
  for (const id of new Set([...localNotes.keys(), ...remoteIds])) {
    const l = localNotes.get(id) || null;
    const remoteSha = files[notePath(id)] || null;
    if (l && !remoteSha) { out.send++; continue; }
    if (!l && remoteSha) { out.receive++; continue; }
    if (l && (await gitSha(packNote(l))) === remoteSha) continue;
    const remote = unpackNote(await gh.blob(remoteSha));
    const r = mergeNote({ local: l, remote, localChanged: true, remoteChanged: true });
    if (r.copy) out.both++; else if (r.take === 'local') out.send++; else if (r.take === 'remote') out.receive++;
  }
  const remoteBlobs = new Set(Object.keys(files).map(idOfBlob).filter((id) => id && files[blobPath(id)]));
  const plan = planBlobs({ local: new Set(await local.blobIds()), remote: remoteBlobs });
  out.blobsUp = plan.upload.length; out.blobsDown = plan.download.length;
  return out;
}

/** The newest backup entry (or null): { runId, at, notes: [previous versions of notes a sync replaced] }. */
export const latestBackup = (backups) => (backups && backups.length ? backups[0] : null);

export { textToBytes };
