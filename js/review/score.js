// The level (plan S10, step 10.3). Pure, and worked out again from the data every time, so it never needs saving and cannot drift.
// Shown only in the daily review. The rules below are the hidden formula; the screens show only the one-line reasons.
//
// What counts is what you control: focused time, finishing tasks and side quests, today's goals, moving videos along, posting on time,
// records and streaks. Outside events (views) can add a bonus and never subtract. Nothing here ever takes points away.
// Not linear: focus time gives less for each extra hour, measured against your own usual day (so the same day gives less as you
// improve), repeats of the same side quest or mini-goal give less each time, and each level asks for more than the last.
import { totalsOf, dayOf, hm } from '../events.js';
import { workDays, dayAt } from './day.js';
import * as S from '../stars/stats.js';

const median = (xs) => { const a = xs.slice().sort((x, y) => x - y); if (!a.length) return 0; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const BLOCK_JOIN_MS = 5 * 60 * 1000; // focus pieces this close together are one sitting
const STREAK = [[3, 30], [7, 60], [14, 100], [30, 150], [60, 200], [100, 300]];
const VIEWS = [[1000, 50], [10000, 100], [100000, 200], [1000000, 400]];
const STAGE_ORDER = ['idea', 'script', 'film', 'edit', 'ready', 'scheduled', 'posted'];

/** XP needed to go from level L to L + 1. */
export const needFor = (L) => Math.round(120 * L ** 1.35);

/** Total XP -> { level, into, need, pct }. */
export function levelOf(xp) {
  let L = 1, left = Math.max(0, Math.floor(xp));
  while (left >= needFor(L)) { left -= needFor(L); L++; }
  return { level: L, into: left, need: needFor(L), pct: Math.floor((left / needFor(L)) * 100) };
}

/** Repeats give less: the k-th repeat (k = 0 first time) of the same thing in the last 30 days. */
const repeatFactor = (k) => Math.max(0.25, 1 / (1 + 0.5 * k));
const keyOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Longest sitting on a day, in minutes: a stopwatch session, or focus pieces joined when under 5 min apart. */
function longestSitting(timed) {
  let best = 0;
  timed.filter((e) => e.kind === 'stopwatch').forEach((e) => { best = Math.max(best, (e.end - e.start) / 60000); });
  const f = timed.filter((e) => e.kind === 'focus').sort((a, b) => a.start - b.start);
  let s = null, end = 0;
  for (const e of f) {
    if (s === null || e.start - end > BLOCK_JOIN_MS) { if (s !== null) best = Math.max(best, (end - s) / 60000); s = e.start; end = e.end; } else end = Math.max(end, e.end);
  }
  if (s !== null) best = Math.max(best, (end - s) / 60000);
  return Math.round(best);
}

/** Fold task events into final states with the time each was finished. */
function taskStates(events) {
  const t = new Map();
  for (const e of events.filter((x) => x.kind === 'task').sort((a, b) => a.at - b.at)) {
    if (e.op === 'add') { t.set(e.id, { id: e.id, title: e.title, side: !!e.side, daily: !!e.daily, minis: (e.minis || []).map((m) => ({ text: m, doneAt: null })), doneAt: null, dropped: false }); continue; }
    const x = t.get(e.ref); if (!x) continue;
    if (e.op === 'drop') x.dropped = true;
    else if (e.mini !== undefined) { const m = x.minis[e.mini]; if (m) m.doneAt = e.op === 'done' ? e.at : null; }
    else x.doneAt = e.op === 'done' ? e.at : e.op === 'undo' ? null : x.doneAt;
  }
  return [...t.values()];
}

/**
 * Every gain, oldest first: [{ day, xp, why, bonus? }], and the level they add up to.
 * ctx = { events, notes (YouTube notes, for stages and posting), goalDays: [{ day, items: [{ text, done, doneAt }] }], today }
 */
export function scoreOf({ events = [], notes = [], goalDays = [], today = dayOf(Date.now()) } = {}) {
  const wd = workDays(events);
  const day = (t) => (typeof t === 'number' ? dayAt(t, wd) : wd.dayOf.get(t?.id) || dayAt(t?.at, wd));
  const gains = [];
  const add = (d, xp, why, bonus = false) => { if (xp > 0 && d && d <= today) gains.push({ day: d, xp: Math.round(xp), why, ...(bonus ? { bonus: true } : {}) }); };

  // 1. focused time per work day, against your usual day; records; streaks
  const byDay = new Map();
  events.forEach((e) => { if (e.kind === 'focus' || e.kind === 'stopwatch') { const d = wd.dayOf.get(e.id); if (d) (byDay.get(d) || byDay.set(d, []).get(d)).push(e); } });
  const days = [...byDay.keys()].sort();
  const totals = [];
  let best = 0, streak = 0, prev = null;
  for (const d of days) {
    const m = totalsOf(byDay.get(d)).total;
    const usual = Math.max(60, median(totals.slice(-28)));
    if (m >= 10) add(d, Math.min(150, 60 * Math.sqrt(m / usual)), `${hm(m)} of focused work${totals.length >= 3 ? ` (your usual day: ${hm(usual)})` : ''}`);
    const long = longestSitting(byDay.get(d));
    if (totals.length && long >= 45 && long > best) add(d, 40, `Longest sitting yet: ${hm(long)}`);
    best = Math.max(best, long);
    if (m > 0) totals.push(m);
    // streak: working days in a row with 30 min or more (Sunday neither breaks nor counts)
    if (m >= 30) {
      const gap = prev ? Math.round((Date.parse(`${d}T12:00:00`) - Date.parse(`${prev}T12:00:00`)) / 864e5) : 99;
      const sundayBetween = gap === 2 && new Date(`${d}T12:00:00`).getDay() === 1;
      streak = gap === 1 || sundayBetween ? streak + 1 : 1;
      prev = d;
      const hit = STREAK.find(([n]) => n === streak);
      if (hit) add(d, hit[1], `${streak} working days in a row`);
    }
  }

  // 2. tasks, side quests, mini-goals, daily quests (repeats of the same side quest / mini give less)
  const seen = new Map(); // key -> [times done]
  const repeats = (k, at) => { const list = (seen.get(k) || []).filter((t) => at - t < 30 * 864e5); seen.set(k, [...list, at]); return list.length; };
  const done = [];
  taskStates(events).filter((x) => !x.dropped).forEach((x) => {
    if (x.doneAt) done.push({ at: x.doneAt, x, mini: null });
    x.minis.forEach((m) => { if (m.doneAt) done.push({ at: m.doneAt, x, mini: m }); });
  });
  done.sort((a, b) => a.at - b.at).forEach(({ at, x, mini }) => {
    const d = day(at);
    if (mini) add(d, 8 * repeatFactor(repeats(`m:${keyOf(mini.text)}`, at)), `Mini-goal: ${mini.text}`);
    else if (x.daily) add(d, 30, `Daily quest: ${x.title}`);
    else if (x.side) add(d, 25 * repeatFactor(repeats(`q:${keyOf(x.title)}`, at)), `Side quest: ${x.title}`);
    else add(d, 12, `Task: ${x.title}`);
  });

  // 3. today's goals (kept on the laptop)
  goalDays.forEach((g) => {
    const items = g.items || [];
    const fin = items.filter((i) => i.done);
    fin.forEach((i) => add(g.day, 10, `Goal: ${i.text}`));
    if (items.length >= 2 && fin.length === items.length) add(g.day, 20, `Every goal of the day done (${items.length})`);
  });

  // 4. videos: each stage reached, finishing on time (scheduled counts as on time), firsts
  let firstLong = true;
  notes.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach((n) => {
    const log = Array.isArray(n.meta?.log) ? n.meta.log : [];
    const title = n.title || 'Untitled';
    let top = 0, finished = false;
    log.slice().sort((a, b) => a.at - b.at).forEach((l) => {
      const r = STAGE_ORDER.indexOf(l.s);
      if (r <= top) return; // only moving forward counts, and only the first time
      top = r;
      const d = day(l.at);
      if ((l.s === 'scheduled' || l.s === 'posted') && !finished) {
        finished = true;
        const due = n.meta?.postDate;
        const onTime = !due || dayOf(l.at) <= due;
        add(d, onTime ? 120 : 60, onTime ? `${title}: ${l.s === 'scheduled' ? 'scheduled' : 'live'} on time` : `${title}: out, a little late (still counts)`);
        if (firstLong && (n.meta?.format === 'long' || n.meta?.channel === 'Anovelty')) { firstLong = false; add(d, 80, `First long-form video out: ${title}`); }
      } else if (r > 0 && !finished) add(d, 15, `${title} moved to ${l.s.toUpperCase()}`);
    });
  });

  // 5. outside: views milestones are a bonus (never needed, never taken away)
  const folded = S.fold(events);
  notes.filter((n) => n.meta?.stage === 'posted').forEach((n) => {
    const v = S.totalViews(folded, n.id);
    const last = events.filter((e) => e.kind === 'stat' && e.video === n.id).sort((a, b) => b.at - a.at)[0];
    VIEWS.filter(([k]) => v >= k).forEach(([k, xp]) => add(last ? day(last) : today, xp, `Bonus: ${n.title || 'a video'} passed ${k.toLocaleString('en-US')} views`, true));
  });

  gains.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const xp = gains.reduce((a, g) => a + g.xp, 0);
  return { xp, ...levelOf(xp), gains };
}

/** One day's gains, biggest first: { xp, list }. */
export function gainsOn(score, day) {
  const list = score.gains.filter((g) => g.day === day).sort((a, b) => b.xp - a.xp);
  return { xp: list.reduce((a, g) => a + g.xp, 0), list };
}
