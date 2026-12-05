// When whole-app sync runs (docs/plans/sync.md): on open, when the connection returns, when the app comes back to the screen, and
// a few seconds after the last edit (never while typing). One run at a time. Status goes out on the store bus as a 'sync' event:
// detail = { status: 'idle' | 'running' | 'error' | 'offline' | 'off', message?, summary?, at? }.
import { bus, pendingCount } from './store.js';
import { syncAll } from './sync.js';

export const DEBOUNCE_MS = 5000;
export const RETRY_MS = 60000;

/** The scheduler, with everything outside injectable so it can be tested without a browser. */
export function createRunner({ run, emit, pending, setTimer = setTimeout, clearTimer = clearTimeout, debounce = DEBOUNCE_MS, retry = RETRY_MS }) {
  let running = false, again = false, timer = null, retryTimer = null;
  const r = { status: 'idle', summary: null, message: '', at: null, progress: null };
  const set = (patch) => { Object.assign(r, patch); emit({ ...r }); };

  async function go() {
    if (running) { again = true; return r; }
    running = true; again = false;
    clearTimer(timer); timer = null;
    set({ status: 'running', message: '' });
    try {
      const s = await run((progress) => set({ progress }));
      const status = s.status === 'synced' ? 'idle' : s.status; // 'off' | 'offline' stay as they are
      set({ status, summary: s, message: '', progress: null, at: s.status === 'synced' ? new Date().toISOString() : r.at });
      clearTimer(retryTimer); retryTimer = null;
    } catch (e) {
      set({ status: 'error', message: e.message, progress: null });
      if (!retryTimer) retryTimer = setTimer(() => { retryTimer = null; go(); }, retry); // a bad token does not hammer GitHub: once a minute
    } finally {
      running = false;
    }
    // something was typed while the run was going: look again soon (only after a good run, so errors don't loop)
    if (r.status === 'idle' && (again || (await pending()) > 0)) soon();
    return r;
  }

  /** A change happened: sync a few seconds after the last one. */
  function soon() {
    if (running) { again = true; return; }
    clearTimer(timer);
    timer = setTimer(() => { timer = null; go(); }, debounce);
  }

  return { now: go, soon, state: () => ({ ...r }) };
}

let runner = null;

export function autoSync() {
  if (runner) return runner;
  runner = createRunner({
    run: async (onProgress) => {
      const s = await syncAll({ onProgress });
      if (s.status === 'synced') { // Life travels in its own file (js/life/sync.js); a problem there never fails the notes
        try { const m = await import('./life/sync.js'); s.life = await m.syncLifeNow(); } catch (e) { s.lifeError = e.message; }
        try { const m = await import('./events-sync.js'); s.events = await m.syncEventsNow(); } catch (e) { s.eventsError = e.message; } // time + phone events, own files
      }
      return s;
    },
    emit: (detail) => bus.dispatchEvent(new CustomEvent('sync', { detail })),
    pending: pendingCount,
  });
  return runner;
}

/** Called once at app start. */
export function startAutoSync() {
  const r = autoSync();
  bus.addEventListener('outbox', () => r.soon());
  window.addEventListener('online', () => r.now());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.now(); });
  import('./media-fetch.js').then((m) => m.requestPersistence()).catch(() => {}); // keep stored songs when space runs low
  r.now();
  return r;
}

export const syncNow = () => autoSync().now();
export const syncStatus = () => autoSync().state();
