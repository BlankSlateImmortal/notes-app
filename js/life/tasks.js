// A plain checklist for things done away from the computer (clean the car, rake leaves): you tick them off by hand.
// Pure functions over the Life object `L` (js/life/data.js); `L.tasks` is a Life collection, so it syncs entry by entry with the rest
// of Life (js/life/entries.js). Never sealed by the intentions lock: it is not computer work.
export const MAX_TEXT = 120;
const DAY = 86400000;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
const mkId = (now) => `task-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Add a task. Blank text, or an open task with the same words, is refused (returns null). */
export function addTask(L, text, now = Date.now()) {
  const t = clean(text);
  if (!t) return null;
  L.tasks = L.tasks || [];
  if (L.tasks.some((x) => !x.done && x.text.toLowerCase() === t.toLowerCase())) return null;
  const task = { id: mkId(now), text: t, done: false, createdAt: now, doneAt: null };
  L.tasks.push(task);
  return task;
}
/** Tick or untick. Returns the task, or null if there is no such task. */
export function setDone(L, id, done, now = Date.now()) {
  const x = (L.tasks || []).find((t) => t.id === id);
  if (!x) return null;
  x.done = !!done; x.doneAt = done ? now : null;
  return x;
}
export function editTask(L, id, text) {
  const x = (L.tasks || []).find((t) => t.id === id); const t = clean(text);
  if (!x || !t) return null;
  x.text = t;
  return x;
}
export function removeTask(L, id) {
  const n = (L.tasks || []).length;
  L.tasks = (L.tasks || []).filter((t) => t.id !== id);
  return L.tasks.length < n;
}
/** Remove every ticked task. Returns how many went. */
export function clearDone(L) {
  const n = (L.tasks || []).filter((t) => t.done).length;
  L.tasks = (L.tasks || []).filter((t) => !t.done);
  return n;
}
/** To do: oldest first (what has waited longest). Done: newest first. */
export const todo = (L) => (L.tasks || []).filter((t) => !t.done).sort((a, b) => a.createdAt - b.createdAt);
export const finished = (L) => (L.tasks || []).filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
/** { open, done, doneToday } (today = since local midnight). */
export function summary(L, now = Date.now()) {
  const mid = new Date(now); mid.setHours(0, 0, 0, 0);
  const done = finished(L);
  return { open: todo(L).length, done: done.length, doneToday: done.filter((t) => (t.doneAt || 0) >= mid.getTime()).length };
}
/** "TODAY" / "YESTERDAY" / "3 DAYS AGO" for a tick time. */
export function whenLabel(ts, now = Date.now()) {
  if (!ts) return '';
  const a = new Date(ts); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  const d = Math.round((b - a) / DAY);
  return d <= 0 ? 'TODAY' : d === 1 ? 'YESTERDAY' : `${d} DAYS AGO`;
}
