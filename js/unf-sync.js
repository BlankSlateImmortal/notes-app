// UNF data across devices (phone + laptop). The app repo is PUBLIC, so the grades never go there: they go to a separate PRIVATE
// GitHub repo (e.g. BlankSlateImmortal/notes-data) as one file, unf.json, through the GitHub contents API. Each device is set up
// once with the repo name and a fine-grained token that can only read/write that one repo (Contents: Read and write). The token
// and settings stay in this browser's IndexedDB ('unf-sync'), never in the outbox.
// Rule: whole-file, newest wins (by data.updatedAt). Before a pull replaces this device's copy, the old copy is kept in
// 'unf-backup', so nothing typed on one device is lost for good.
import { getSetting, setSetting } from './store.js';

const KEY = 'unf-sync';
const API = 'https://api.github.com';

export async function getSync() {
  return { repo: '', token: '', path: 'unf.json', sha: null, lastSyncedAt: null, lastError: '', ...(await getSetting(KEY, {})) };
}
export async function setSync(patch) {
  const cur = await getSync();
  const next = { ...cur, ...patch };
  await setSetting(KEY, next);
  return next;
}
export const isSetUp = (cfg) => !!(cfg && /^[\w.-]+\/[\w.-]+$/.test(cfg.repo || '') && cfg.token);

const toB64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

async function gh(cfg, method, body) {
  const url = `${API}/repos/${cfg.repo}/contents/${encodeURIComponent(cfg.path || 'unf.json')}`;
  const res = await fetch(url, {
    method, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}

function explain(res) {
  if (res.status === 401) return 'The token was refused (expired or mistyped).';
  if (res.status === 403) return 'The token cannot write to that repo (give it Contents: Read and write).';
  if (res.status === 404) return 'Repo not found, or the token cannot see it.';
  return `GitHub said ${res.status}.`;
}

/** The copy in the private repo: { data, sha } or { data: null, sha: null } when the file does not exist yet. */
export async function pull(cfg) {
  const res = await gh(cfg, 'GET');
  if (res.status === 404) {
    // 404 is also what a wrong repo name gives; check the repo itself so a typo is not mistaken for "no file yet"
    const repo = await fetch(`${API}/repos/${cfg.repo}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}` } });
    if (!repo.ok) throw new Error(explain(repo));
    return { data: null, sha: null };
  }
  if (!res.ok) throw new Error(explain(res));
  const j = await res.json();
  return { data: JSON.parse(fromB64(j.content)), sha: j.sha };
}

export async function push(cfg, data, sha) {
  const res = await gh(cfg, 'PUT', {
    message: `UNF data ${new Date().toISOString()}`,
    content: toB64(JSON.stringify(data, null, 1)),
    ...(sha ? { sha } : {}),
  });
  if (res.status === 409 || res.status === 422) return { conflict: true };
  if (!res.ok) throw new Error(explain(res));
  const j = await res.json();
  return { sha: j.content.sha };
}

const stamp = (d) => (d && d.updatedAt ? Date.parse(d.updatedAt) || 0 : 0);

/**
 * Bring this device and the private repo level. `local` is the live data object; `replaceLocal(remote)` swaps it (and saves
 * without bumping updatedAt). Returns 'pulled' | 'pushed' | 'same' | 'off' | 'offline'. Throws with a plain message on failure.
 */
export async function syncUnf(local, replaceLocal, { tries = 2 } = {}) {
  const cfg = await getSync();
  if (!isSetUp(cfg)) return 'off';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  try {
    for (let i = 0; i < tries; i++) {
      const remote = await pull(cfg);
      const hasLocal = local.terms.length || local.requirements.length || local.schedule.length;
      if (remote.data && (stamp(remote.data) > stamp(local) || !hasLocal)) {
        await setSetting('unf-backup', { at: new Date().toISOString(), data: JSON.parse(JSON.stringify(local)) });
        await replaceLocal(remote.data);
        await setSync({ sha: remote.sha, lastSyncedAt: new Date().toISOString(), lastError: '' });
        return 'pulled';
      }
      if (remote.data && stamp(remote.data) === stamp(local)) {
        await setSync({ sha: remote.sha, lastSyncedAt: new Date().toISOString(), lastError: '' });
        return 'same';
      }
      if (!hasLocal) return 'same';
      const out = await push(cfg, local, remote.sha);
      if (out.conflict) continue; // someone wrote in between: look again
      await setSync({ sha: out.sha, lastSyncedAt: new Date().toISOString(), lastError: '' });
      return 'pushed';
    }
    throw new Error('The file kept changing on GitHub; try again.');
  } catch (e) {
    const msg = e instanceof TypeError ? 'No connection to GitHub.' : e.message;
    await setSync({ lastError: msg });
    throw new Error(msg);
  }
}
