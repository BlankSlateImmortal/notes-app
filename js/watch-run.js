// The stopwatch as the screens use it (laptop bar and phone). The running state is kept in a setting, so a reload or closed tab
// keeps counting; stopping turns it into a 'stopwatch' event. Logic lives in js/timing.js; this file only stores and announces.
import { getSetting, setSetting, bus } from './store.js';
import { addEvent } from './event-store.js';
import { startWatch, stopWatch, manualSession } from './timing.js';
import { deviceId } from './event-store.js';

const KEY = 'stopwatch:run';
const emit = () => bus.dispatchEvent(new CustomEvent('stopwatch'));

export const running = () => getSetting(KEY, null);

export async function start(goal, text, ref = null) {
  const cur = await running();
  if (cur) await stop(); // one at a time: starting a new one saves the old
  await setSetting(KEY, startWatch(goal, text, Date.now(), ref));
  emit();
}

/** Stop and save. Returns the event, or null if it ran under a second. */
export async function stop(kind = 'lap') {
  const run = await running();
  if (!run) return null;
  await setSetting(KEY, null);
  const e = stopWatch(run, await deviceId(kind));
  emit();
  if (!e) return null;
  const { kind: k, device, id, at, ...rest } = e; void device; void id; void at;
  return addEvent({ kind: k, ...rest });
}

/** Throw the running one away without saving. */
export async function discard() { await setSetting(KEY, null); emit(); }

/** Time added by hand. */
export async function addTime({ goal, text, minutes }) {
  const m = manualSession({ device: 'x', goal, text, minutes });
  const { kind, device, id, at, ...rest } = m; void device; void id; void at;
  const e = await addEvent({ kind, ...rest, at: m.at });
  emit();
  return e;
}
