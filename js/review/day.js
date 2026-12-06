// The work day (plan S7, step 7.1). Pure. A work day is not the calendar day: work that runs past midnight still counts for the day it
// started. Activity is read from the event log; a gap of 3 hours or more with nothing logged, or a 'day end' event (you ended the day
// by hand), starts a new work day. If you forgot to end it, the day closes at its last activity, and the review says it was auto-closed.
import { dayOf } from '../events.js';

export const GAP_MS = 3 * 3600 * 1000;   // this long with nothing logged = the day is over
export const LONGEST_MS = 20 * 3600 * 1000; // a day never runs longer than this from its first activity (an all-nighter splits)

const startOf = (e) => e.start ?? e.at;
const endOf = (e) => e.end ?? e.at;

/**
 * Walk the log once. Returns { dayOf: Map(event id -> work day), chains: [{ day, first, last, ended, endedAt }] } oldest first.
 * `ended` = a 'day end' event closed it; otherwise it closed by itself at `last` (auto-closed).
 */
export function workDays(events) {
  const list = events.filter((e) => e && e.id).slice().sort((a, b) => startOf(a) - startOf(b) || (a.id < b.id ? -1 : 1));
  const by = new Map(), chains = [];
  let cur = null;
  for (const e of list) {
    const t = startOf(e);
    if (e.kind === 'day') { // an end closes the open day; with no open day it is ignored
      if (cur && !cur.ended) { cur.ended = true; cur.endedAt = t; by.set(e.id, cur.day); }
      continue;
    }
    if (!cur || cur.ended || t - cur.last >= GAP_MS || t - cur.first > LONGEST_MS) {
      cur = { day: dayOf(t), first: t, last: endOf(e), ended: false, endedAt: null };
      // two chains can start on the same calendar date (e.g. ended at 10 am, back at 11): they are the same work day
      chains.push(cur);
    }
    cur.last = Math.max(cur.last, endOf(e));
    by.set(e.id, cur.day);
  }
  return { dayOf: by, chains };
}

/** The work day it is at `now`: the open day if you are still inside it, else the calendar date. */
export function dayNow(events, now = Date.now()) {
  const { chains } = workDays(events);
  const c = chains[chains.length - 1];
  if (c && !c.ended && now - c.last < GAP_MS && now - c.first <= LONGEST_MS) return c.day;
  return dayOf(now);
}

/** The events that belong to one work day. */
export function eventsOn(events, day, wd = workDays(events)) {
  return events.filter((e) => wd.dayOf.get(e.id) === day);
}

/** The last work day before `today` with anything logged, or null: what the review looks back at. */
export function lookbackDay(events, today, wd = workDays(events)) {
  const days = [...new Set(wd.chains.map((c) => c.day))].filter((d) => d < today).sort();
  return days.length ? days[days.length - 1] : null;
}

/** How a work day closed: { first, last, ended (by hand), auto (forgot: closed at the last activity) }, or null if nothing was logged. */
export function closeOf(day, wd) {
  const cs = wd.chains.filter((c) => c.day === day);
  if (!cs.length) return null;
  const last = cs[cs.length - 1];
  return { first: cs[0].first, last: last.ended ? last.endedAt : last.last, ended: last.ended, auto: !last.ended };
}

/** Distinct work days with activity, oldest first. */
export const activeDays = (wd) => [...new Set(wd.chains.map((c) => c.day))].sort();

/** The work day a moment belongs to: the day whose activity it falls inside (or within 3 h after), else its calendar date. */
export function dayAt(t, wd) {
  let hit = null;
  for (const c of wd.chains) { if (c.first <= t) hit = c; else break; }
  if (hit && (t <= hit.last || (!hit.ended && t - hit.last < GAP_MS) || (hit.ended && t <= hit.endedAt))) return hit.day;
  return dayOf(t);
}
