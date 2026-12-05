// Auto timing on the laptop (plan 2.2): every key press, tap or scroll inside a room counts as "working here". The timer in
// js/timing.js turns that into 'focus' events with idle gaps (5 min) cut out. The sky and the cabinets are not work, so they are not timed.
import { createFocus, placeOf } from './timing.js';
import { addEvent, deviceId } from './event-store.js';

let started = false;
export function startAutoTiming() {
  if (started) return; started = true;
  const focus = createFocus({
    device: 'pending',
    sink: (e) => {
      const { kind, device, id, at, ...rest } = e; void device; void id;
      addEvent({ kind, ...rest, at }).catch((err) => console.error('timing', err));
    },
  });
  let last = 0;
  const touch = () => {
    const now = performance.now();
    if (now - last < 1000) return; // a burst of keys is one touch per second
    last = now;
    const pl = placeOf(location.hash);
    if (document.visibilityState === 'visible' && pl) focus.touch(pl.room, pl.ref); else focus.flush();
  };
  for (const t of ['keydown', 'pointerdown', 'wheel', 'touchstart']) document.addEventListener(t, touch, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') focus.flush(); });
  window.addEventListener('pagehide', () => focus.flush());
  window.addEventListener('hashchange', () => focus.flush());
  deviceId('lap').catch(() => {}); // make the device name once, early
}
