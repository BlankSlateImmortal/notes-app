// Event log sync (plan S2): the events travel in one private file per month in the data repo, events-YYYY-MM.json, through the same
// key/value engine as Life (js/sync-kv.js): one key per event. Events never change, so the merge is a union and nothing ever clashes.
// A month file is only touched when this device has something new for it, the repo has a month this device has not seen, or it is
// this month or last month.
import { syncKv } from './sync-kv.js';
import { monthOf, isValid } from './events.js';

export const eventFile = (month) => `events-${month}.json`;
export const MONTH_FILE = /^events-(\d{4}-\d{2})\.json$/;
export const baseKey = (month) => `events:sync-base:${month}`;

const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };

/** Which month files to sync now. `bases`: { month: { eventId: json } } as saved after each month's last run. */
export function monthsToSync({ events, bases, remoteFiles, now }) {
  const out = new Set([monthOf(now), prevMonth(monthOf(now))]);
  for (const e of events) { const m = monthOf(e.at); if (!(bases[m] && e.id in bases[m])) out.add(m); }
  for (const f of remoteFiles) { const m = MONTH_FILE.exec(f)?.[1]; if (m && !(m in bases)) out.add(m); }
  return [...out].sort();
}

/** The adapter syncKv talks to for ONE month. `deps`: { all(), putPulled(list), get(k), set(k, v), now() }. */
export function eventsSource(month, deps) {
  const now = deps.now || (() => new Date().toISOString());
  const pulled = [];
  return {
    file: eventFile(month),
    async read() {
      const out = {};
      for (const e of await deps.all()) if (monthOf(e.at) === month) out[e.id] = { value: e, at: new Date(e.at).toISOString() };
      return out;
    },
    write: async (k, value) => { if (isValid(value) && value.id === k && monthOf(value.at) === month) pulled.push(value); },
    base: async () => (await deps.get(baseKey(month))) || {},
    saveBase: async (b) => {
      if (pulled.length) await deps.putPulled(pulled.splice(0));
      await deps.set(baseKey(month), { ...b, __at: now() });
    },
  };
}

/** One full run. Returns { pushed, pulled, months }. */
export async function syncEvents({ gh, branch, deps, now = Date.now() }) {
  const head = await gh.head(branch);
  const files = head ? Object.keys((await gh.tree(head)).files) : [];
  const events = await deps.all();
  const bases = {};
  for (const m of new Set([...events.map((e) => monthOf(e.at)), ...files.map((f) => MONTH_FILE.exec(f)?.[1]).filter(Boolean)])) bases[m] = await deps.get(baseKey(m)) || undefined;
  for (const m of Object.keys(bases)) if (bases[m] === undefined) delete bases[m];
  const months = monthsToSync({ events, bases, remoteFiles: files, now });
  let pushed = 0, pulled = 0;
  for (const m of months) {
    const r = await syncKv({ gh, branch, source: eventsSource(m, deps), wait: 0 });
    pushed += r.pushed; pulled += r.pulled;
  }
  return { pushed, pulled, months };
}

/** The real run, from the saved connection. Returns null when sync is not set up. Throws a plain Error on failure. */
export async function syncEventsNow() {
  const store = await import('./store.js');
  const es = await import('./event-store.js');
  const { client } = await import('./sync-gh.js');
  const cfg = (await store.getSetting('unf-sync', {})) || {};
  if (!cfg.repo || !cfg.token) return null;
  const gh = client(cfg);
  const info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Time data only syncs to a private repo.');
  return syncEvents({
    gh, branch: info.branch,
    deps: { all: es.allEvents, putPulled: es.putPulled, get: (k) => store.getSetting(k, null), set: (k, v) => store.setSetting(k, v) },
  });
}
