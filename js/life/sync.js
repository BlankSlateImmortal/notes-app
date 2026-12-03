// Life sync (docs/plans/life-vault.md 1.1): Life's data travels as ONE private file, life.json, in the same data repo as the notes.
// It reuses the key/value engine behind epitaph.json (js/sync-kv.js), but every meal, weigh-in, workout, ledger line and so on is its
// own key, so a meal logged on the phone and a session from the laptop never overwrite each other. Only the same entry edited on both
// devices is a clash: the newer edit wins and the other value is returned for the sheet to mention.
// Deleting an entry travels as a tombstone ({ deleted: true }); the three settings documents (targets, plan, tax settings) merge whole.
// Device preferences (the phosphor colour, the chosen program) stay on the device.
import { syncKv } from '../sync-kv.js';
import { flatten, applyEntries, isDefaultSingle, TOMB, isTomb } from './entries.js';
import { newSessions } from './tracked.js';
import { bytesToText } from '../sync-gh.js';

export const LIFE_FILE = 'life.json';
export const BASE_KEY = 'life:sync-base'; // key -> JSON of each value at the last sync (+ __at, __head)
export const CHANGED_KEY = 'life:sync-changed'; // key -> ISO time this device first saw the value differ from the base

/**
 * The adapter syncKv talks to. `deps`: { load() -> L, store(name, value), get(key), set(key, value), notify(keys), now() } (injected,
 * so tests run without a browser). Values pulled from the repo are collected and applied together when the run ends.
 */
export function lifeSource(deps) {
  const now = deps.now || (() => new Date().toISOString());
  const pending = {};
  const tomb = JSON.stringify(TOMB);
  async function flush() {
    const keys = Object.keys(pending);
    if (!keys.length) return;
    const L = await deps.load(); // fresh: anything typed while the run was going is kept
    const batch = { ...pending };
    for (const k of keys) delete pending[k];
    const touched = applyEntries(L, batch);
    for (const name of touched) await deps.store(name, L);
    deps.notify?.(keys);
  }
  return {
    file: LIFE_FILE,
    async read() {
      const L = await deps.load();
      const base = (await deps.get(BASE_KEY)) || {};
      const changed = (await deps.get(CHANGED_KEY)) || {};
      const flat = flatten(L), t = now(), out = {};
      for (const [k, value] of Object.entries(flat)) {
        // a settings document nobody has touched is not an edit: a new device must take the repo's, not push its defaults over it
        if (!(k in base) && isDefaultSingle(k, value)) continue;
        if (base[k] === JSON.stringify(value)) delete changed[k]; else changed[k] ||= t;
        out[k] = { value, at: changed[k] || base.__at || t };
      }
      for (const k of Object.keys(base)) { // known at the last sync, gone now: deleted here
        if (k.startsWith('__') || k in flat) continue;
        if (base[k] === tomb) { out[k] = { value: TOMB, at: base.__at || t }; delete changed[k]; continue; }
        changed[k] ||= t;
        out[k] = { value: TOMB, at: changed[k] };
      }
      for (const k of Object.keys(changed)) if (!(k in out)) delete changed[k];
      await deps.set(CHANGED_KEY, changed);
      return out;
    },
    write: async (k, value) => { pending[k] = value; },
    base: async () => (await deps.get(BASE_KEY)) || {},
    saveBase: async (b) => {
      await flush(); // the pulled values are in before the run is recorded as done
      await deps.set(BASE_KEY, { ...b, __at: now() });
      await deps.set(CHANGED_KEY, {});
    },
  };
}

/**
 * Copy sessions the laptop helper wrote (tracker/<host>.json) into Life as `tracked` entries this device does not have yet.
 * Runs after the Life sync, so edits already made elsewhere are in before anything is added. Returns how many were added.
 */
export async function pullTracker({ gh, branch, deps }) {
  const head = await gh.head(branch);
  if (!head) return 0;
  const { files } = await gh.tree(head);
  const sessions = [];
  for (const [p, sha] of Object.entries(files)) {
    if (!/^tracker\/[^/]+\.json$/.test(p)) continue;
    try { const j = JSON.parse(bytesToText(await gh.blob(sha))); if (Array.isArray(j.sessions)) sessions.push(...j.sessions); } catch { /* an unreadable file is skipped, not fatal */ }
  }
  const L = await deps.load();
  const fresh = newSessions(L, sessions);
  if (!fresh.length) return 0;
  const touched = applyEntries(L, Object.fromEntries(fresh.map((s) => [`tracked/${s.id}`, s])));
  for (const name of touched) await deps.store(name, L);
  deps.notify?.(fresh.map((s) => `tracked/${s.id}`));
  return fresh.length;
}

/** What a run did, in words for the Sync sheet: "3 entries sent, 1 received". */
export function lifeSummary(r) {
  if (!r) return '';
  const p = [];
  if (r.pushed) p.push(`${r.pushed} Life ${r.pushed === 1 ? 'entry' : 'entries'} sent`);
  if (r.pulled) p.push(`${r.pulled} received`);
  if (r.backups?.length) p.push(`${r.backups.length} edited on both devices (the newer one was kept)`);
  if (r.tracked) p.push(`${r.tracked} tracked ${r.tracked === 1 ? 'session' : 'sessions'} from the laptop helper`);
  return p.join(', ');
}

/** The real run: this device's Life settings against the private repo from the saved connection. Throws a plain Error on failure. */
export async function syncLifeNow({ gh = null, branch = null } = {}) {
  const store = await import('../store.js');
  const data = await import('./data.js');
  if (!gh) {
    const { client } = await import('../sync-gh.js');
    const cfg = (await store.getSetting('unf-sync', {})) || {};
    if (!cfg.repo || !cfg.token) return null;
    gh = client(cfg);
    const info = await gh.repoInfo();
    if (!info.private) throw new Error('That repo is public. Life data only syncs to a private repo.');
    branch = info.branch;
  }
  const deps = {
    load: data.loadLife,
    store: (name, L) => store.setSetting(`life:${name}`, L[name]), // straight to settings: a pull must not trigger another sync
    get: (k) => store.getSetting(k, null),
    set: (k, v) => store.setSetting(k, v),
    notify: (keys) => store.bus.dispatchEvent(new CustomEvent('life', { detail: { keys } })),
  };
  const r = await syncKv({ gh, branch, source: lifeSource(deps) });
  const tracked = await pullTracker({ gh, branch, deps }); // the laptop helper's sessions; they sync to the other devices with life.json
  if (tracked) store.bus.dispatchEvent(new CustomEvent('outbox', { detail: { life: 'tracked' } })); // new entries to send on the next run
  return { ...r, tracked };
}

export { isTomb };
