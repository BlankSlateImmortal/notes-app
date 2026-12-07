// The event log (plan S2, step 2.1): an append-only list of small facts about your time and your day. Nothing is ever edited or
// deleted, so two devices merge by union and can never clash. Pure functions only; the store (js/event-store.js) keeps them and
// js/events-sync.js sends them to the private data repo.
//
//   event = { id, device, at, kind, ...payload }       at = when it was written (ms)
//   focus      { room, ref?, start, end }               auto timing: you were working in a room (idle gaps already cut out)
//   stopwatch  { goal, text?, start, end, manual? }     a stopwatch session: goal = script | edit | blender | post | other
//   task       { op: 'add' | 'done' | 'undo' | 'drop', ref?, mini?, title?, date?, side?, minis? }   tasks and side quests, as steps (mini = which mini-goal)
//   note       { op: 'add' | 'file', ref?, text?, voice?, via?, to? }                          quick notes and voice notes, as steps
//   stat       { video, metric, value, week? }          weekly numbers (S8); only the shape is fixed here
//   day        { op: 'end' }                            you ended the day by hand (S7, 7.1): the next activity starts a new day
//   words      { ref, n }                               a writing note's word count now (board WR1: words written per day)

export const KINDS = ['focus', 'stopwatch', 'task', 'note', 'stat', 'day', 'words'];
export const GOALS = ['script', 'edit', 'blender', 'post', 'other', 'side'];
export const GOAL_NAMES = { script: 'Script', edit: 'Edit', blender: 'Blender', post: 'Post', other: 'Other', side: 'Side quest' };
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isStr = (v, max = 400) => typeof v === 'string' && v.length <= max;
const isTime = (v) => Number.isFinite(v) && v > 0;

/** A fresh id: device + time + a little randomness, so two devices never pick the same one. */
export function newId(device, at, rnd = Math.random) {
  return `${device}-${Math.floor(at).toString(36)}-${Math.floor(rnd() * 36 ** 4).toString(36).padStart(4, '0')}`;
}

/** The checks per kind. Returns an error word, or null when the event is fine. */
const CHECK = {
  focus: (e) => (!isStr(e.room, 40) || !e.room ? 'room' : !isTime(e.start) || !isTime(e.end) || e.end <= e.start ? 'time' : e.ref !== undefined && !isStr(e.ref, 120) ? 'ref' : null),
  stopwatch: (e) => (!GOALS.includes(e.goal) ? 'goal' : !isTime(e.start) || !isTime(e.end) || e.end <= e.start ? 'time' : e.text !== undefined && !isStr(e.text, 120) ? 'text' : null),
  task: (e) => {
    if (e.op === 'add') return !isStr(e.title, 120) || !e.title.trim() ? 'title' : !DAY_RE.test(e.date || '') ? 'date' : null;
    if (['done', 'undo', 'drop'].includes(e.op)) return !isStr(e.ref, 80) || !e.ref ? 'ref' : e.mini !== undefined && !(Number.isInteger(e.mini) && e.mini >= 0 && e.mini < 20) ? 'mini' : null;
    return 'op';
  },
  words: (e) => (!isStr(e.ref, 120) || !e.ref ? 'ref' : !(Number.isInteger(e.n) && e.n >= 0 && e.n <= 1e7) ? 'n' : null), // a writing note's word count now
  note: (e) => {
    if (e.op === 'add') return !(isStr(e.text, 4000) && e.text.trim()) && !isStr(e.voice, 80) ? 'text' : null;
    if (e.op === 'file') return !isStr(e.ref, 80) || !e.ref || !isStr(e.to, 60) || !e.to ? 'ref' : null;
    return 'op';
  },
  day: (e) => (e.op === 'end' ? null : 'op'),
  stat: (e) => (!isStr(e.video, 120) || !e.video ? 'video' : !isStr(e.metric, 40) || !e.metric ? 'metric' : !Number.isFinite(e.value) ? 'value' : e.week !== undefined && !DAY_RE.test(e.week) ? 'week' : null),
};

/** Error word for a bad event, or null. */
export function problem(e) {
  if (!e || typeof e !== 'object') return 'shape';
  if (!isStr(e.id, 80) || !e.id) return 'id';
  if (!isStr(e.device, 40) || !e.device) return 'device';
  if (!isTime(e.at)) return 'at';
  if (!KINDS.includes(e.kind)) return 'kind';
  return CHECK[e.kind](e);
}
export const isValid = (e) => problem(e) === null;

/** Build an event. Throws a plain Error naming the problem, so a bad call is found at once and not at sync time. */
export function makeEvent({ device, at = Date.now(), kind, ...payload }, rnd = Math.random) {
  const e = { id: newId(device || 'dev', at, rnd), device, at, kind, ...payload };
  const p = problem(e);
  if (p) throw new Error(`Not a valid ${kind} event (${p}).`);
  return e;
}

const order = (a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/** Union of two lists by id, oldest first. An id seen twice keeps one copy (the same bytes on every device). Invalid events drop out. */
export function mergeEvents(a, b) {
  const by = new Map();
  for (const e of [...a, ...b]) {
    if (!isValid(e)) continue;
    const have = by.get(e.id);
    if (!have || stable(e) < stable(have)) by.set(e.id, e); // a stable tie-break, so both devices keep the same one
  }
  return [...by.values()].sort(order);
}

/* ---------- reading the log ---------- */

const pad = (n) => String(n).padStart(2, '0');
/** The calendar day of a time as YYYY-MM-DD, local. */
export const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** The month of a time as YYYY-MM, local: the sync file an event travels in. */
export const monthOf = (t) => dayOf(t).slice(0, 7);
export const minutesOf = (e) => (e.kind === 'focus' || e.kind === 'stopwatch' ? Math.round((e.end - e.start) / 60000) : 0);

/** Timed events (focus + stopwatch) that started on a day. */
export const timedOn = (events, day) => events.filter((e) => (e.kind === 'focus' || e.kind === 'stopwatch') && dayOf(e.start) === day);

/**
 * Minutes on a day, split: { total, byGoal: { script: n, ... }, byRoom: { writing: n, ... } }.
 * A stopwatch session already counts the same time the auto timer saw, so when both cover the same moments the stopwatch wins and
 * the overlapping part of the focus time is not added twice.
 */
export const dayTotals = (events, day) => totalsOf(timedOn(events, day));

/** The same split for any list of timed events (the review passes the events of one work day, js/review/day.js). */
export function totalsOf(timed) {
  timed = timed.filter((e) => e.kind === 'focus' || e.kind === 'stopwatch');
  const sw = timed.filter((e) => e.kind === 'stopwatch').sort((a, b) => a.start - b.start);
  const byGoal = {}, byRoom = {};
  let total = 0;
  for (const e of sw) { const m = minutesOf(e); byGoal[e.goal] = (byGoal[e.goal] || 0) + m; total += m; }
  for (const e of timed.filter((x) => x.kind === 'focus')) {
    let ms = e.end - e.start;
    for (const s of sw) ms -= Math.max(0, Math.min(e.end, s.end) - Math.max(e.start, s.start));
    const m = Math.round(Math.max(0, ms) / 60000);
    if (m) { byRoom[e.room] = (byRoom[e.room] || 0) + m; total += m; }
  }
  return { total, byGoal, byRoom };
}

/* ---------- tasks and side quests: steps folded into the current list ---------- */

/**
 * The task list for a day, from the steps. A task is added once; 'done' / 'undo' / 'drop' refer to its id. The last step wins by time.
 * Open tasks from earlier days carry over until done or dropped; a side quest belongs to its own day only. Returns [{ id, title, date, side, minis, done, doneAt }], side quests last.
 */
export function tasksFor(events, day) {
  const tasks = new Map();
  for (const e of events.filter((x) => x.kind === 'task').sort(order)) {
    if (e.op === 'add') tasks.set(e.id, { id: e.id, title: e.title.trim(), date: e.date, side: !!e.side, minis: (e.minis || []).slice(0, 20).map((m) => ({ text: String(m).slice(0, 120), done: false })), done: false, dropped: false, doneAt: null, ...(e.block === 1 ? { block: 1 } : {}), ...(Array.isArray(e.people) && e.people.length ? { people: e.people.slice(0, 8).map((p) => String(p).slice(0, 40)) } : {}), ...(e.hours ? { hours: e.hours } : {}) });
    else {
      const t = tasks.get(e.ref); if (!t) continue;
      if (e.op === 'drop') t.dropped = true;
      else if (e.mini !== undefined) { if (t.minis[e.mini]) t.minis[e.mini].done = e.op === 'done'; } // a mini-goal ticked or un-ticked
      else if (e.op === 'done') { t.done = true; t.doneAt = e.at; } else if (e.op === 'undo') { t.done = false; t.doneAt = null; }
    }
  }
  return [...tasks.values()]
    .filter((t) => !t.dropped && (t.date === day || (!t.side && t.date < day && !t.done) || (t.done && dayOf(t.doneAt) === day)))
    .sort((a, b) => Number(a.side) - Number(b.side) || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/* ---------- words written (Writing: board WR1) ---------- */

/**
 * Words written per day, from `words` snapshots ({ ref: note id, n: its word count then }). Each snapshot adds what grew since the
 * one before (deleting words never subtracts). A note's very first snapshot counts from 0 only when the note was made that day;
 * an older note starts counting from its first snapshot. Returns { days: { day: words }, notes: { id: { day: words } } }.
 */
export function wordsWritten(events, notes = []) {
  const made = new Map(notes.map((n) => [n.id, dayOf(n.createdAt || 0)]));
  const by = new Map();
  events.filter((e) => e.kind === 'words').sort(order).forEach((e) => { if (!by.has(e.ref)) by.set(e.ref, []); by.get(e.ref).push(e); });
  const days = {}, per = {};
  for (const [ref, list] of by) {
    let prev = null;
    for (const e of list) {
      const d = dayOf(e.at);
      const base = prev === null ? (made.get(ref) === d ? 0 : e.n) : prev;
      const grew = e.n - base;
      if (grew > 0) { days[d] = (days[d] || 0) + grew; (per[ref] = per[ref] || {})[d] = (per[ref][d] || 0) + grew; }
      prev = e.n;
    }
  }
  return { days, notes: per };
}

/* ---------- notes: the untagged inbox ---------- */

/** Notes not filed anywhere yet, newest first: [{ id, text, voice, via, at }]. */
export function inbox(events) {
  const filed = new Set(events.filter((e) => e.kind === 'note' && e.op === 'file').map((e) => e.ref));
  return events.filter((e) => e.kind === 'note' && e.op === 'add' && !filed.has(e.id))
    .map((e) => ({ id: e.id, text: (e.text || '').trim(), voice: e.voice || null, via: e.via || 'typed', at: e.at }))
    .sort((a, b) => b.at - a.at);
}

/** "1 h 05" / "42 min" / "—" for the screens. */
export function hm(minutes) {
  const m = Math.round(minutes || 0);
  if (m <= 0) return '—';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`;
}
