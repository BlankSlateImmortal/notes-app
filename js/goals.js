// Today's goals: a short list of plain lines, kept on this device. Nothing is sealed by it; it only stays in view while you work
// (js/goals-bar.js). The pure functions take and return plain objects so they can be tested; the store at the bottom keeps them.
import { getSetting, setSetting, bus } from './store.js';

const KEY = 'goals:today';
const HIST = 'goals:history';
const MAX_LINE = 100;
const MAX_GOALS = 8;

const pad = (n) => String(n).padStart(2, '0');
/** The calendar day of a time as YYYY-MM-DD (a smarter day boundary comes with the daily review). */
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** A goal line: trimmed, spaces collapsed, capped. Empty means "not a goal". */
export const cleanLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);

export const emptyDay = (now = Date.now(), day = dayKey(now)) => ({ day, items: [] });

/**
 * A new day archives yesterday's list and starts empty. Returns { state, archived } (archived is null on the same day).
 * `day` is the work day (js/review/day.js) when the review knows it, so goals set late at night survive midnight.
 */
export function rollOver(state, now = Date.now(), day = dayKey(now)) {
  if (!state || !state.day) return { state: emptyDay(now, day), archived: null };
  if (state.day === day || state.day > day) return { state, archived: null };
  return { state: emptyDay(now, day), archived: state.items.length ? state : null };
}

// The work day, once the review has worked it out (js/review/run.js calls useDay). Until then: the calendar day.
let dayFn = null;
export const useDay = (fn) => { dayFn = fn; changed(); };
const todayKey = (now) => (dayFn && dayFn(now)) || dayKey(now);

/** Add a line. Blank lines, a repeat of an open goal and a ninth goal are refused (the same state comes back). */
export function addGoal(state, text, now = Date.now()) {
  const line = cleanLine(text);
  if (!line || state.items.length >= MAX_GOALS) return state;
  if (state.items.some((g) => !g.done && g.text.toLowerCase() === line.toLowerCase())) return state;
  return { ...state, items: [...state.items, { id: `g${now.toString(36)}${state.items.length}`, text: line, done: false, doneAt: null }] };
}
export const toggleGoal = (state, id, now = Date.now()) => ({ ...state, items: state.items.map((g) => (g.id === id ? { ...g, done: !g.done, doneAt: g.done ? null : now } : g)) });
export const removeGoal = (state, id) => ({ ...state, items: state.items.filter((g) => g.id !== id) });
export const progress = (state) => ({ done: state.items.filter((g) => g.done).length, total: state.items.length });

/* ---------- the store (device settings; never synced yet) ---------- */
let cache;
const changed = () => bus.dispatchEvent(new CustomEvent('goals'));

/** Today's goals, rolling a past day into the history first. */
export async function today(now = Date.now()) {
  if (cache === undefined) cache = await getSetting(KEY, null);
  const { state, archived } = rollOver(cache, now, todayKey(now));
  if (archived) { const h = await getSetting(HIST, []); await setSetting(HIST, [...h, archived].slice(-120)); }
  if (state !== cache) { cache = state; await setSetting(KEY, cache); }
  return cache;
}
async function update(fn) { const s = fn(await today()); cache = s; await setSetting(KEY, s); changed(); return s; }
export const add = (text) => update((s) => addGoal(s, text));
/** Add a goal at the top of the list (the review's LOCK IN). */
export const addFirst = (text) => update((s) => { const n = addGoal(s, text); return n === s ? s : { ...n, items: [n.items[n.items.length - 1], ...n.items.slice(0, -1)] }; });
export const toggle = (id) => update((s) => toggleGoal(s, id));
export const remove = (id) => update((s) => removeGoal(s, id));
export const history = () => getSetting(HIST, []);
/** For tests. */
export function _reset() { cache = undefined; }
