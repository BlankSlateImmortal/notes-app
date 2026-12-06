// The planner (plan S6, steps 6.1-6.4). Pure: days are 'YYYY-MM-DD' strings, so nothing here depends on the clock or a time zone.
//
// Each video has a post date. The plan works BACK from it: the scheduled send is the day before, the edit finishes then, the
// script finishes when the edit starts. Sunday is a rest day: no deadlines fall on it and the count skips it. There is one lane
// (one person), so two videos asking for the same days is a capacity warning. A missed video becomes a catch-up, not a red mark.

export const REST_DAY = 0; // Sunday (Date.getDay)
export const DAY_HOURS = 4; // hours of real work one working day holds (used to turn tracked time into days)

const pad = (n) => String(n).padStart(2, '0');
export const parseDay = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d, 12); }; // noon: safe across DST
export const fmtDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return fmtDay(d); };
export const isRest = (s) => parseDay(s).getDay() === REST_DAY;
export const dayName = (s) => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][parseDay(s).getDay()];
export const between = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5); // b - a, whole days
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && fmtDay(parseDay(s)) === s;
/** The last working day on or before s (Sunday steps back to Saturday). */
export const workDayOnOrBefore = (s) => (isRest(s) ? addDays(s, -1) : s);
/** The next working day on or after s. */
export const workDayOnOrAfter = (s) => (isRest(s) ? addDays(s, 1) : s);
/** s minus n working days (Sundays do not count). */
export function workBack(s, n) { let d = s; for (let i = 0; i < n; i++) { d = addDays(d, -1); if (isRest(d)) d = addDays(d, -1); } return d; }
/** Working days from a up to and including b (a <= b). */
export function workDaysIn(a, b) { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (!isRest(d)) n++; return n; }

/** Work per format, in days. Short and AMV edit 3 days; Anovelty script half a day, edit 3.5. The last is a guess until it is tracked. */
export const FORMATS = {
  short: { name: 'Short', script: 0.5, edit: 3, known: true },
  amv: { name: 'AMV', script: 0.5, edit: 3, known: true },
  long: { name: 'Long video', script: 0.5, edit: 3.5, known: true },
  bts: { name: 'Behind the scenes', script: 1, edit: 2, known: false },
};
const FORMAT_OF = { Scribbles: 'short', Anovelty: 'long', LostInThoughtMindAdrift: 'bts' };
export const formatOf = (note, cabId) => (FORMATS[note?.meta?.format] ? note.meta.format : FORMAT_OF[cabId] || FORMAT_OF[note?.meta?.channel] || 'long');

/** Days of work this video needs: its format, scaled by what the tracked time says (factor from adaptFactor), or its own numbers. */
export function needOf(note, cabId, factor = 1) {
  const f = FORMATS[formatOf(note, cabId)];
  const own = note?.meta?.need || {};
  const k = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const n = (x, d) => (Number.isFinite(x) && x > 0 ? x : d * k);
  return { script: n(own.script, f.script), edit: n(own.edit, f.edit), known: f.known || !!own.script };
}

/**
 * The plan for one video: windows to work in, worked back from the post date.
 * Returns null without a post date. Each window is { stage, start, due, days } (days of work); `send` is the scheduled-send day.
 */
export function planFor(note, cabId, factor = 1) {
  const post = note?.meta?.postDate;
  if (!isDay(post)) return null;
  const need = needOf(note, cabId, factor);
  const send = workDayOnOrBefore(addDays(post, -1));
  const editDays = Math.max(1, Math.ceil(need.edit));
  const editStart = workBack(send, editDays - 1);
  const scriptDue = workBack(editStart, 1); // the script is done before the edit starts
  const scriptDays = Math.max(1, Math.ceil(need.script));
  const scriptStart = workBack(scriptDue, scriptDays - 1);
  return {
    post, send, known: need.known,
    windows: [
      { stage: 'script', start: scriptStart, due: scriptDue, days: need.script },
      { stage: 'edit', start: editStart, due: send, days: need.edit },
    ],
  };
}

/** Stage order, so "behind" can be told by what is done. */
const ORDER = ['idea', 'script', 'film', 'edit', 'ready', 'scheduled', 'posted'];
const rank = (s) => { const i = ORDER.indexOf(s); return i < 0 ? 0 : i; };
export const isFinished = (note) => ['scheduled', 'posted', 'scrapped'].includes(note?.meta?.stage); // scheduled counts as complete, on time

/**
 * Where a video stands today: 'ok' | 'due' (a deadline is today) | 'behind' (a stage deadline passed, stage not reached) |
 * 'catchup' (post date passed, still not scheduled) | 'done' | 'unplanned' (no post date).
 */
export function standing(note, cabId, today, factor = 1) {
  if (note?.meta?.stage === 'scrapped') return { state: 'done' };
  if (isFinished(note)) return { state: 'done' };
  const p = planFor(note, cabId, factor);
  if (!p) return { state: 'unplanned' };
  const stage = note?.meta?.stage || 'idea';
  if (today > p.post) return { state: 'catchup', late: between(p.post, today), plan: p };
  const [sw, ew] = p.windows;
  if (today > sw.due && rank(stage) < rank('edit')) return { state: 'behind', stage: 'script', late: between(sw.due, today), plan: p };
  if (today > p.send) return { state: 'behind', stage: 'edit', late: between(p.send, today), plan: p };
  if (today === sw.due && rank(stage) < rank('edit')) return { state: 'due', stage: 'script', plan: p };
  if (today === p.send) return { state: 'due', stage: 'edit', plan: p };
  return { state: 'ok', plan: p };
}

/**
 * Capacity (6.2): one lane. Each plan spreads its work over the working days of its windows; a day asking for more than the day can
 * hold is over capacity. `blocked` = { day: share of the day taken, e.g. 0.5 for a side quest }. Returns { load, over: [days] }.
 */
export function capacity(plans, from, to, blocked = {}) {
  const load = {};
  plans.filter(Boolean).forEach((p) => p.windows.forEach((w) => {
    const n = workDaysIn(w.start, w.due) || 1;
    for (let d = w.start; d <= w.due; d = addDays(d, 1)) if (!isRest(d)) load[d] = (load[d] || 0) + w.days / n;
  }));
  const over = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (isRest(d)) continue;
    const room = Math.max(0, 1 - (blocked[d] || 0));
    if ((load[d] || 0) > room + 1e-9) over.push(d);
  }
  return { load, over };
}

/** The week board (6.3): Monday to Saturday from the Monday of `today`'s week, with what is due on each day. */
export const mondayOf = (s) => { const d = parseDay(s); const k = (d.getDay() + 6) % 7; return addDays(s, -k); };
export function weekBoard(items, today) {
  const mon = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  return days.map((day) => {
    const rows = [];
    if (!isRest(day)) items.forEach((it) => {
      const p = it.plan;
      if (!p) return;
      if (day === p.post) rows.push({ kind: 'post', id: it.id, title: it.title });
      else if (day === p.send) rows.push({ kind: 'send', id: it.id, title: it.title });
      else if (day === p.windows[0].due && !isFinished({ meta: { stage: it.stage } }) && rank(it.stage) < rank('edit')) rows.push({ kind: 'script', id: it.id, title: it.title });
    });
    return { day, name: dayName(day), rest: isRest(day), today: day === today, rows };
  });
}

/** What the day's shape suggests for a missed post date: catch up on the next free working day, not a red mark. */
export function catchUpDay(today, taken = []) {
  let d = workDayOnOrAfter(today);
  while (taken.includes(d)) d = workDayOnOrAfter(addDays(d, 1));
  return d;
}

/**
 * Durations adapt (6.4). samples = finished videos [{ planned: days, actual: days }]. With at least 2 samples the factor is the
 * median of actual / planned, kept between 0.5 and 2 so one odd video cannot wreck the plan. Otherwise 1.
 */
export function adaptFactor(samples) {
  const r = samples.filter((s) => s.planned > 0 && s.actual > 0).map((s) => s.actual / s.planned).sort((a, b) => a - b);
  if (r.length < 2) return 1;
  const mid = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2;
  return Math.min(2, Math.max(0.5, Math.round(mid * 100) / 100));
}
/** Days of real work from tracked minutes. */
export const daysOfMinutes = (min) => min / 60 / DAY_HOURS;

/* ---------- the week as lanes (board Y2: "one lane, placed for you") ---------- */
const STAGE_RANK = (s) => rank(s);
/**
 * One row per planned video, its work laid on the 7 days of `today`'s week (Mon-Sun): SCRIPT and EDIT spans (split at Sunday,
 * edit spans say which of its days they are), SEND and LIVE days. items = [{ id, title, cab, stage, plan }].
 * Returns { days: ['YYYY-MM-DD' x7], rows: [{ id, title, cab, blocks: [{ from, to (0-6, inclusive), kind, label }] }] }.
 */
export function weekLanes(items, today) {
  const mon = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const idx = (d) => days.indexOf(d);
  const rows = [];
  items.forEach((it) => {
    const p = it.plan; if (!p) return;
    const blocks = [];
    const push = (from, to, kind, label) => { if (from >= 0 && to >= from) blocks.push({ from, to, kind, label }); };
    const span = (w, kind, labelOf) => { // working days of window w inside the week, as runs broken by Sunday
      const all = []; for (let d = w.start; d <= w.due; d = addDays(d, 1)) if (!isRest(d)) all.push(d);
      let run = [];
      const flush = () => { if (run.length) { push(idx(run[0]), idx(run[run.length - 1]), kind, labelOf(all.indexOf(run[0]) + 1, all.indexOf(run[run.length - 1]) + 1, all.length)); run = []; } };
      all.forEach((d) => { if (idx(d) < 0) { flush(); return; } if (run.length && idx(d) !== idx(run[run.length - 1]) + 1) flush(); run.push(d); });
      flush();
    };
    const [sw, ew] = p.windows;
    if (STAGE_RANK(it.stage) < STAGE_RANK('edit')) span(sw, 'script', (a, b, n) => (n > 1 ? `SCRIPT · DAY ${a === b ? a : `${a}–${b}`}` : 'SCRIPT'));
    const editW = { ...ew, due: addDays(ew.due, -1) }; // the send day gets its own block
    if (STAGE_RANK(it.stage) < STAGE_RANK('ready') && editW.start <= editW.due) span(editW, 'edit', (a, b) => `EDIT · DAY ${a === b ? a : `${a}–${b}`}`);
    if (idx(p.send) >= 0) push(idx(p.send), idx(p.send), 'send', STAGE_RANK(it.stage) < STAGE_RANK('ready') ? 'EDIT + SEND' : 'SEND');
    if (idx(p.post) >= 0) push(idx(p.post), idx(p.post), 'post', 'LIVE');
    if (blocks.length) rows.push({ id: it.id, title: it.title, cab: it.cab, blocks: blocks.sort((a, b) => a.from - b.from) });
  });
  return { days, rows };
}

/** How full the week is (board Y2 "capacity check"): days of work booked Mon-Sat, side quests, and what is open of the 6 working days. */
export function weekLoad(load, today, blocked = {}) {
  const mon = mondayOf(today);
  let booked = 0, side = 0;
  for (let i = 0; i < 6; i++) { const d = addDays(mon, i); booked += load[d] || 0; side += blocked[d] || 0; }
  const half = (x) => Math.round(x * 2) / 2;
  return { booked: half(booked), side: half(side), open: Math.max(0, half(6 - booked - side)), of: 6 };
}

/** Which day of a window today is: { stage, day, of, due } or null when today is in no window. */
export function windowToday(plan, today) {
  if (!plan) return null;
  for (const w of plan.windows) {
    if (today >= w.start && today <= w.due && !isRest(today)) return { stage: w.stage, day: workDaysIn(w.start, today), of: workDaysIn(w.start, w.due), due: w.due };
  }
  return null;
}
