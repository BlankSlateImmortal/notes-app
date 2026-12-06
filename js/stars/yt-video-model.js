// One video (board Y3) and a cabinet's folders (board Y5): the pure rules. No DOM, no storage.
import * as P from './planner.js';
import { circles } from './cabinets.js';

export const RAIL = [
  { id: 'idea', name: 'IDEA', has: ['idea'] }, { id: 'script', name: 'SCRIPT', has: ['script'] }, { id: 'edit', name: 'EDIT', has: ['film', 'edit'] },
  { id: 'ready', name: 'READY', has: ['ready'] }, { id: 'scheduled', name: 'SCHEDULED', has: ['scheduled'] }, { id: 'posted', name: 'LIVE', has: ['posted'] },
];
export const SPANS = { week: 'A WEEK', month: 'A MONTH', custom: 'CUSTOM' };
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "MON DEC 7" for a YYYY-MM-DD day. */
export const dayLabel = (d) => (P.isDay(d) ? `${P.dayName(d)} ${MONTH[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}` : '');
/** "2 H 10" / "40 M" for milliseconds. */
export const hm = (ms) => { const m = Math.round((ms || 0) / 60000); return m >= 60 ? `${Math.floor(m / 60)} H ${String(m % 60).padStart(2, '0')}` : `${m} M`; };
/** Where the stage sits on the rail (film counts as the edit). */
export const railIndex = (stage) => RAIL.findIndex((r) => r.has.includes(stage || 'idea'));
const logAt = (meta, s) => [...(meta?.log || [])].reverse().find((l) => l.s === s)?.at || null;
const dayOfMs = (ms) => (ms ? P.fmtDay(new Date(ms)) : null);

/** The six steps of the rail: { id, name, state: done|now|next, sub }. */
export function railOf(note, plan, today) {
  const m = note?.meta || {};
  const stage = m.stage || 'idea';
  const at = railIndex(stage);
  const w = P.windowToday(plan, today);
  const [ws, we] = plan ? plan.windows : [];
  const doneDay = (...ss) => dayLabel(dayOfMs(ss.map((s) => logAt(m, s)).find(Boolean)));
  return RAIL.map((r, i) => {
    const state = stage === 'scrapped' ? 'next' : i < at ? 'done' : i === at ? 'now' : 'next';
    let sub = '';
    if (r.id === 'idea') sub = dayLabel(dayOfMs(logAt(m, 'idea') || note?.createdAt)) || 'STARTED';
    else if (r.id === 'script') sub = state === 'done' ? `${doneDay('film', 'edit', 'ready') || 'DONE'} · ${hm(m.scriptMs)}` : state === 'now' ? `NOW · ${hm(m.scriptMs)}${ws ? ` · DUE ${dayLabel(ws.due)}` : ''}` : ws ? `DUE ${dayLabel(ws.due)}` : 'WORDS COUNT THE SCRIPT';
    else if (r.id === 'edit') sub = state === 'done' ? (doneDay('ready', 'scheduled', 'posted') || 'DONE') : state === 'now' ? `${stage === 'film' ? 'FILMING · ' : ''}${w && w.stage === 'edit' ? `DAY ${w.day} OF ${w.of} · ` : ''}${we ? `DUE ${dayLabel(we.due)}` : 'NO DATE YET'}` : we ? `${dayLabel(we.start)} – ${dayLabel(we.due)}` : 'NO DATE YET';
    else if (r.id === 'ready') sub = state === 'done' ? (doneDay('scheduled', 'posted') || 'DONE') : 'MADE, NOT SENT';
    else if (r.id === 'scheduled') sub = state === 'done' ? (doneDay('posted') || 'DONE') : `${plan ? `BY ${dayLabel(plan.send)} · ` : ''}COUNTS AS ON TIME`;
    else sub = state === 'now' ? `LIVE ${dayLabel(m.postedAt) || ''}`.trim() : m.postDate ? `${dayLabel(m.postDate)} · PASTE THE LINK` : 'SET A GOES-LIVE DATE';
    return { id: r.id, name: state === 'now' ? `${r.name} · NOW` : r.name, state, sub };
  });
}

/** The DEADLINES card: script, edit, schedule, live, each struck through once that part is done. */
export function deadlinesOf(note, plan) {
  if (!plan) return [];
  const at = railIndex(note?.meta?.stage);
  const [ws, we] = plan.windows;
  return [
    { k: 'SCRIPT', day: ws.due, done: at > 1 }, { k: 'EDIT', day: we.due, done: at > 2 },
    { k: 'SCHEDULE', day: plan.send, done: at > 4 }, { k: 'LIVE', day: plan.post, done: at > 4 },
  ];
}

/** The next mark button: MARK READY until it is ready, then MARK SCHEDULED, then MARK LIVE. */
export function nextMark(stage) {
  const s = stage || 'idea';
  if (['idea', 'script', 'film', 'edit'].includes(s)) return 'ready';
  if (s === 'ready') return 'scheduled';
  if (s === 'scheduled') return 'posted';
  return null;
}

/** Days since the start, and of how many until it goes live: { since, of }. */
export function daysOf(note, today) {
  const start = dayOfMs(note?.meta?.log?.[0]?.at || note?.createdAt) || today;
  const since = Math.max(0, P.between(start, today)) + 1;
  const of = P.isDay(note?.meta?.postDate) ? Math.max(1, P.between(start, note.meta.postDate) + 1) : null;
  return { since, of };
}

/** A post date for a span picked in PLAN A VIDEO: a week or a month from today, on a working day. */
export function spanDate(span, today) {
  if (span === 'week') return P.workDayOnOrAfter(P.addDays(today, 7));
  if (span === 'month') return P.workDayOnOrAfter(P.addDays(today, 30));
  return null;
}

/** What kind of idea a tray note is (board Y5): a phone voice note, a line from a show, or a typed idea. */
export function ideaKind(n) {
  if (n?.meta?.voice) return 'voice';
  if (n?.meta?.source && ['tv', 'movies'].includes(n.meta.source.v)) return 'show';
  return 'typed';
}
/** How full a video's folder is: its four stage circles, as 0..1 (the bar across the top of the folder). */
export const folderFill = (note, thumbs = 0) => { const c = circles(note, 'youtube', { thumbs }) || [0, 0, 0, 0]; return c.reduce((a, b) => a + b, 0) / 8; };
