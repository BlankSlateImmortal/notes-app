// Fetch on play (vault-scopes 2.4, Q4): a phone keeps a big MP3 only as a stub (its details, no bytes) until the first play, then
// downloads it from the private repo once and keeps it. Laptops (and 'all' mode) never hold stubs. Also: ask the browser not to
// evict stored files, and report how much space the app uses.
import { isStub, gitMediaStore } from './media-store.js';
import { unpackBlobRecord } from './sync-model.js';

const inflight = new Map(); // id -> promise, so a double tap downloads once

/**
 * Turn a stub record into a full one and store it. `deps`: { get(id), put(rec), store() } (all injectable for tests).
 * Returns the full record; throws a plain Error (offline, not in the repo yet, no connection set up).
 */
export function hydrate(id, deps) {
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    const rec = await deps.get(id);
    if (!rec || !isStub(rec)) return rec;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('This song is stored in your repo and you are offline. Play it once while connected.');
    const store = await deps.store();
    if (!store) throw new Error('This song is stored in your repo, and sync is not connected on this device.');
    let got;
    try { got = await store.get(id); } catch (e) { throw new Error(e instanceof TypeError ? 'No connection to GitHub, so the song could not be downloaded.' : e.message); }
    const full = unpackBlobRecord(got.meta, got.data);
    delete full.remote;
    await deps.put(full);
    return full;
  })().finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/** The real dependencies: IndexedDB plus the git store behind this device's saved repo and token. */
export async function realDeps() {
  const db = await import('./db.js');
  return {
    get: (id) => db.get('blobs', id),
    all: () => db.all('blobs'),
    put: (rec) => db.put('blobs', rec),
    store: async () => {
      const { client } = await import('./sync-gh.js');
      const cfg = ((await db.get('meta', 'unf-sync')) || {}).value || {};
      if (!cfg.repo || !cfg.token) return null;
      const gh = client(cfg);
      const info = await gh.repoInfo();
      return gitMediaStore(gh, info.branch);
    },
  };
}

/** Ask the browser to keep this app's files when space runs low. Returns true | false | null (unsupported). Safe to call often. */
export async function requestPersistence(nav = typeof navigator === 'undefined' ? null : navigator) {
  try {
    if (!nav?.storage?.persist) return null;
    if (await nav.storage.persisted?.()) return true;
    return await nav.storage.persist();
  } catch { return null; }
}

/** { used, quota, persisted } in bytes / boolean, each null when the browser will not say. */
export async function storageReport(nav = typeof navigator === 'undefined' ? null : navigator) {
  const out = { used: null, quota: null, persisted: null };
  try {
    const e = await nav?.storage?.estimate?.();
    if (e) { out.used = e.usage ?? null; out.quota = e.quota ?? null; }
    out.persisted = (await nav?.storage?.persisted?.()) ?? null;
  } catch { /* leave nulls */ }
  return out;
}

/** Download every song still held as a stub (when a device switches to 'keep every file'). Returns { done, failed, total }. */
export async function fetchAllStubs(onProgress = () => {}, deps = null) {
  const d = deps || await realDeps();
  const ids = (await d.all()).filter(isStub).map((r) => r.id);
  let done = 0, failed = 0;
  for (const id of ids) {
    try { await hydrate(id, d); done++; } catch { failed++; }
    onProgress({ done: done + failed, total: ids.length });
  }
  return { done, failed, total: ids.length };
}
