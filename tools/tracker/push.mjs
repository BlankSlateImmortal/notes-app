// Sending sessions to the private data repo (docs/plans/life-vault.md 3.2). The helper owns exactly one file, tracker/<host>.json,
// so it can never overwrite anything the app writes; the app reads it on its next sync (plan 3.4). Uses the same GitHub client as
// the app (js/sync-gh.js), so a public repo is refused and a moved branch is retried the same way.
import { textToBytes, bytesToText } from '../../js/sync-gh.js';
import { gitSha } from '../../js/sync-model.js';
import { mergeSessions } from './core.mjs';

export const trackerPath = (host) => `tracker/${host}.json`;
const body = (host, sessions, at) => textToBytes(`${JSON.stringify({ version: 1, host, updatedAt: at, sessions }, null, 1)}\n`);

/** The sessions already in the repo for this host (empty when the file does not exist yet). */
export async function loadRemote(gh, branch, host) {
  const head = await gh.head(branch);
  if (!head) return [];
  const { files } = await gh.tree(head);
  const sha = files[trackerPath(host)];
  if (!sha) return [];
  const j = JSON.parse(bytesToText(await gh.blob(sha)));
  return Array.isArray(j.sessions) ? j.sessions : [];
}

/**
 * Write the full list. Skips the commit when the repo already holds exactly these sessions. Returns { pushed }.
 * Throws a plain Error (offline, bad token, ...) and the caller tries again later.
 */
export async function pushSessions({ gh, branch, host, sessions, now = () => new Date().toISOString(), tries = 3 }) {
  for (let i = 0; i < tries; i++) {
    const head = await gh.head(branch);
    const { treeSha, files } = head ? await gh.tree(head) : { treeSha: null, files: {} };
    const remote = files[trackerPath(host)] ? JSON.parse(bytesToText(await gh.blob(files[trackerPath(host)]))).sessions || [] : [];
    const merged = mergeSessions(remote, sessions); // never drop a session the repo already has
    const same = JSON.stringify(merged) === JSON.stringify(remote);
    if (same) return { pushed: false, sessions: merged };
    const bytes = body(host, merged, now());
    if (files[trackerPath(host)] && (await gitSha(bytes)) === files[trackerPath(host)]) return { pushed: false, sessions: merged };
    const commit = await gh.commit(head, treeSha, { [trackerPath(host)]: bytes }, `Tracker ${host} ${now()}`);
    const moved = await gh.moveBranch(branch, commit, !!head);
    if (!moved.conflict) return { pushed: true, sessions: merged };
  }
  throw new Error('The data repo kept changing; the sessions will be sent again shortly.');
}
