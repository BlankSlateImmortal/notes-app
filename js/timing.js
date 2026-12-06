// Time tracking, the pure parts (plan S2, steps 2.2 and 2.3). Two ways time becomes events:
//  - auto timing: while you work in a room, every key press / tap / scroll "touches" the timer. A gap of more than 5 minutes is
//    idle and is not counted; the session ends at the last touch. The room or item changing also ends it.
//  - the stopwatch: you press start with a goal (Script / Edit / Blender / Post / Other + a line), press stop, or add time by hand.
// Both produce events (js/events.js). A clock and a sink are passed in, so tests run without a browser.
import { makeEvent, GOALS } from './events.js';

export const IDLE_MS = 5 * 60 * 1000; // no activity for this long = idle: not counted
export const MIN_MS = 20 * 1000;      // a visit shorter than this is not worth an event
export const MAX_MS = 30 * 60 * 1000; // a long visit is saved in pieces, so a crash loses at most this much

export function createFocus({ device, now = Date.now, sink, idleMs = IDLE_MS, minMs = MIN_MS, maxMs = MAX_MS }) {
  let cur = null; // { room, ref, start, last }
  function close() {
    if (!cur) return null;
    const s = cur; cur = null;
    if (s.last - s.start < minMs) return null;
    const e = makeEvent({ device, at: s.last, kind: 'focus', room: s.room, ...(s.ref ? { ref: s.ref } : {}), start: s.start, end: s.last });
    sink(e);
    return e;
  }
  return {
    /** Something happened in this room (and on this item, if any). */
    touch(room, ref = '') {
      const t = now();
      if (cur && (cur.room !== room || cur.ref !== ref || t - cur.last > idleMs || t - cur.start > maxMs)) close();
      if (!cur) cur = { room, ref, start: t, last: t }; else cur.last = t;
    },
    /** The page is hidden or closing, or the room changed: save what is open. */
    flush: close,
    current: () => (cur ? { ...cur } : null),
  };
}

/* ---------- the stopwatch ---------- */

export const goalOf = (g) => (GOALS.includes(g) ? g : 'other');
const cleanText = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

/** A running stopwatch (kept in a setting so a reload does not lose it). */
export const startWatch = (goal, text, now = Date.now(), ref = null) => ({ goal: goalOf(goal), text: cleanText(text), start: now, ...(ref ? { ref: String(ref) } : {}) });

/** Stop it: the stopwatch event, or null if it ran for under a second (nothing worth keeping). */
export function stopWatch(run, device, now = Date.now()) {
  if (!run || now - run.start < 1000) return null;
  return makeEvent({ device, at: now, kind: 'stopwatch', goal: run.goal, ...(run.text ? { text: run.text } : {}), ...(run.ref ? { ref: run.ref } : {}), start: run.start, end: now });
}

/** Time added by hand: "I edited for 45 minutes, ended just now". */
export function manualSession({ device, goal, text, minutes, endAt = Date.now() }) {
  const m = Math.round(Number(minutes));
  if (!Number.isFinite(m) || m < 1 || m > 16 * 60) throw new Error('Add between 1 minute and 16 hours.');
  return makeEvent({ device, at: endAt, kind: 'stopwatch', goal: goalOf(goal), ...(cleanText(text) ? { text: cleanText(text) } : {}), start: endAt - m * 60000, end: endAt, manual: true });
}

/** 1:05:09 or 5:09. */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

/** The room and item an address means, or null when it is not a place you work in. */
export function placeOf(hash) {
  const p = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p[0] === 'v' && p[1]) return { room: p[1], ref: p[2] || '' };
  if (p[0] === 'life') return { room: 'life', ref: p[1] || '' };
  if (p[0] === 'm' && p[1] && p[2]) return { room: p[1], ref: p[2] };
  return null;
}
