// Key/value sync (docs/plans/sync.md, expansion): a small set of named values kept in ONE private file per source
// (e.g. epitaph.json in the data repo). Each value is merged on its own, so one source's keys never change another's.
// Rule per key, with `base` = the JSON each side had at the last sync:
//   only one side changed -> that side's value goes to both
//   both changed, same value -> nothing to do
//   both changed, different -> the newer `at` wins; the other value is kept in `backups` (nothing is lost)
// File format: { "version": 1, "keys": { "<key>": { "value": <json>, "at": "<ISO time>" } } }
import { client, textToBytes, bytesToText } from './sync-gh.js';

export const KV_VERSION = 1;

export function packKv(keys) {
  const sorted = Object.fromEntries(Object.keys(keys).sort().map((k) => [k, keys[k]]));
  return textToBytes(JSON.stringify({ version: KV_VERSION, keys: sorted }, null, 1) + '\n');
}
export function unpackKv(bytes) {
  const j = JSON.parse(bytesToText(bytes));
  if (!j || typeof j !== 'object' || !j.keys || typeof j.keys !== 'object') throw new Error('That sync file is not in the right format.');
  return j.keys;
}

/**
 * Merge one source. `local` / `remote`: { key: { value, at } }. `base`: { key: JSON string } from the last sync.
 * Returns { keys: merged map, pushLocal: [keys], takeRemote: [keys], backups: [{ key, value, at }] }.
 */
export function mergeKv({ local, remote, base }) {
  const keys = {}, pushLocal = [], takeRemote = [], backups = [];
  const all = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const k of all) {
    const l = local[k], r = remote[k], b = base[k];
    const lj = l ? JSON.stringify(l.value) : undefined;
    const rj = r ? JSON.stringify(r.value) : undefined;
    const lc = lj !== b, rc = rj !== b;
    if (!l) { keys[k] = r; if (r) takeRemote.push(k); continue; }
    if (!r) { keys[k] = l; pushLocal.push(k); continue; }
    if (lj === rj) { keys[k] = l; continue; }
    if (!lc && !rc) { keys[k] = l; continue; }
    if (!rc) { keys[k] = l; pushLocal.push(k); continue; }
    if (!lc) { keys[k] = r; takeRemote.push(k); continue; }
    // both changed, different: newer wins, the other is kept
    const localWins = (Date.parse(l.at) || 0) >= (Date.parse(r.at) || 0);
    keys[k] = localWins ? l : r;
    if (localWins) { pushLocal.push(k); backups.push({ key: k, value: r.value, at: r.at }); }
    else { takeRemote.push(k); backups.push({ key: k, value: l.value, at: l.at }); }
  }
  return { keys, pushLocal, takeRemote, backups };
}

/**
 * One run against the private repo. `source`: { file, read() -> {key: {value, at}}, write(key, value, at), base() / saveBase(obj) }.
 * `gh` is a js/sync-gh.js client. Returns { pushed, pulled, backups } and throws a plain Error on failure.
 */
export async function syncKv({ gh, branch, source, now = () => new Date().toISOString() }) {
  const head = await gh.head(branch);
  const { treeSha, files } = await gh.tree(head);
  const remote = files[source.file] ? unpackKv(await gh.blob(files[source.file])) : {};
  const local = await source.read();
  const base = (await source.base()) || {};
  const m = mergeKv({ local, remote, base });
  for (const k of m.takeRemote) await source.write(k, m.keys[k].value, m.keys[k].at);
  const lines = m.keys;
  if (m.pushLocal.length) {
    const bytes = packKv(lines);
    const sha = await gh.commit(head, treeSha, { [source.file]: bytes }, `Sync ${source.file} ${now()}`);
    const moved = await gh.moveBranch(branch, sha, true);
    if (moved.conflict) throw new Error('The data repo changed while syncing; try again.');
  }
  await source.saveBase(Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, JSON.stringify(v.value)])));
  return { pushed: m.pushLocal.length, pulled: m.takeRemote.length, backups: m.backups };
}
