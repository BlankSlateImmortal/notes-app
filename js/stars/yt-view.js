// Everything the YouTube star page shows, worked out from notes, events and the saved cabinets in one pure call (plan S4 + S6 + S8).
// Pure: no DOM, no storage. js/stars/page.js draws it.
import { cabinetsOf, ringOf, unfiledOf, shelfOf, cabOf, wordsOf, cabRanked } from './cabinets.js';
import { starById, isMoon } from './model.js';
import * as P from './planner.js';
import * as S from './stats.js';
import { dayOf, tasksFor, wordsWritten, inbox } from '../events.js';

/** The day a video went live: meta.postedAt, else the stage log, else the day it was last saved. */
export function postedDay(note) {
  if (P.isDay(note?.meta?.postedAt)) return note.meta.postedAt;
  const hit = [...(note?.meta?.log || [])].reverse().find((l) => l.s === 'posted');
  return dayOf(hit?.at || note?.updatedAt || Date.now());
}

/** Tracked minutes for one video from focus events that carry its note id. */
export function minutesOn(events, noteId) {
  return events.filter((e) => (e.kind === 'focus' || e.kind === 'stopwatch') && e.ref === noteId).reduce((a, e) => a + Math.round((e.end - e.start) / 60000), 0);
}

export function youtubeView({ notes, events = [], stored = null, customOrbits = [], today, thumbsOf = () => 0 }) {
  const star = starById('youtube');
  const live = notes.filter((n) => !n.deleted && n.vaultId === star.vault);
  const cabs = cabinetsOf('youtube', { stored, notes: live, customOrbits });
  const now = Date.parse(`${today}T12:00:00`);
  const rings = cabs.map((c) => ringOf(c, 'youtube', live, { now, thumbsOf }));
  const folded = S.fold(events);

  // posted videos, for the shelf, the late-bloomer flag and the ranking
  const shelf = shelfOf('youtube', live).map((n) => {
    const posted = n.meta?.stage === 'posted';
    return { id: n.id, title: n.title || 'Untitled', cab: cabOf(n, 'youtube'), scrapped: !posted, postedAt: postedDay(n), views: S.totalViews(folded, n.id), last: S.latestOf(folded, n.id, 'views'), bloom: posted && S.lateBloomer(folded, n.id, postedDay(n), today), updatedAt: n.updatedAt };
  });
  const posted = shelf.filter((v) => !v.scrapped);
  const rank = S.rankCabinets(cabs.filter(cabRanked).map((c) => c.id), posted.map((v) => ({ id: v.id, cab: v.cab, postedAt: v.postedAt })), folded);

  // tracked time vs the plan teaches the plan (6.4)
  const samples = live.filter((n) => n.meta?.stage === 'posted').map((n) => {
    const need = P.needOf(n, cabOf(n, 'youtube'));
    return { planned: need.script + need.edit, actual: P.daysOfMinutes(minutesOn(events, n.id)) };
  }).filter((s) => s.actual > 0);
  const factor = P.adaptFactor(samples);

  // the plan for everything unfinished that has a post date
  const items = live.filter((n) => isMoon(n, star) && !n.meta?.loose).map((n) => {
    const cab = cabOf(n, 'youtube');
    const st = P.standing(n, cab, today, factor);
    return { id: n.id, title: n.title || 'Untitled', cab, stage: n.meta?.stage || 'idea', plan: st.plan || P.planFor(n, cab, factor), standing: st, words: wordsOf(n), postDate: n.meta?.postDate || null };
  });
  const open = items.filter((i) => i.standing.state !== 'done');
  const wk = P.isRest(today) ? P.addDays(today, 1) : today; // on Sunday (the rest day) the board already shows the coming week
  const mon = P.mondayOf(wk), sat = P.addDays(mon, 5);
  const blocked = {};
  for (let d = mon; d <= sat; d = P.addDays(d, 1)) { const q = tasksFor(events, d).filter((t) => t.side && t.date === d); if (q.length) blocked[d] = q.some((t) => t.block === 1) ? 1 : 0.5; } // a side quest takes half the day, or all of it when it blocks the day
  // only the work still to do counts: a video already in the edit has no script left, a ready one no edit
  const left = (i) => i.plan && { ...i.plan, windows: i.plan.windows.filter((w) => !(w.stage === 'script' && ['edit', 'ready', 'scheduled'].includes(i.stage)) && !(w.stage === 'edit' && ['ready', 'scheduled'].includes(i.stage))) };
  const cap = P.capacity(open.map(left).filter(Boolean), mon, sat, blocked);
  const board = P.weekBoard(open.filter((i) => i.plan), wk).map((d) => ({ ...d, today: d.day === today }));
  const catchups = open.filter((i) => i.standing.state === 'catchup').map((i) => ({ id: i.id, title: i.title, late: i.standing.late, on: P.catchUpDay(today) }));
  const behind = open.filter((i) => i.standing.state === 'behind').map((i) => ({ id: i.id, title: i.title, stage: i.standing.stage, late: i.standing.late }));
  const unplanned = open.filter((i) => i.standing.state === 'unplanned' && i.stage !== 'idea').length;

  // board Y2: the week as lanes, how full it is, side quests, each video's progress line, today's priority
  const lanes = P.weekLanes(open.filter((i) => i.plan), wk);
  const load = P.weekLoad(cap.load, wk, blocked);
  const sides = [];
  for (let d = mon; d <= P.addDays(mon, 6); d = P.addDays(d, 1)) tasksFor(events, d).filter((t) => t.side && t.date === d && !t.done).forEach((t) => sides.push({ day: d, title: t.title }));
  const progress = Object.fromEntries(open.map((i) => [i.id, progressOf(i, today)]));
  const priority = priorityOf(open, today);
  const toPlan = open.filter((i) => !i.postDate).map((i) => ({ id: i.id, title: i.title }));
  const dated = open.filter((i) => i.postDate).map((i) => ({ id: i.id, title: i.title, postDate: i.postDate }));

  // weekly stats (8.1): this week's Monday, who is missing numbers
  const week = S.weekOfDay(today);
  const stale = S.staleList(folded, posted, week);
  const channels = {};
  Object.keys(S.TRACK).forEach((c) => { channels[c] = { mode: S.TRACK[c], ...S.monetiseProgress(folded, c) }; });

  return { cabs, rings, unfiled: unfiledOf('youtube', live), shelf, posted, rank, factor, items, board, over: cap.over, blocked, catchups, behind, unplanned, week, stale, folded, channels, statsDay: S.isStatsDay(today), lanes, load, sides, progress, priority, toPlan, dated };
}

const UP = (s) => String(s || '').toUpperCase();
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** A post date as the board says it: FRI within the coming week, else DEC 14. */
export function whenLabel(day, today) {
  const n = P.between(today, day);
  if (n === 0) return 'TODAY';
  if (n > 0 && n < 7) return P.dayName(day);
  return `${MONTH[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'S'}`;
/** One video's line on the plate (board Y2): "310 / 1K · DAY 2 OF 3 · LIVE FRI". */
export function progressOf(item, today) {
  const out = [];
  if (['idea', 'script'].includes(item.stage)) out.push(item.words ? `${item.words >= 1000 ? `${(item.words / 1000).toFixed(1).replace(/\.0$/, '')}K` : item.words} / 1K` : `0 / 1K${item.stage === 'idea' ? ' · NO SCRIPT YET' : ''}`);
  const st = item.standing || {};
  if (st.state === 'catchup') out.push(`CATCH-UP · ${plural(st.late, 'DAY')} PAST`);
  else if (st.state === 'behind') out.push(`${plural(st.late, 'DAY')} BEHIND ON THE ${UP(st.stage)}`);
  const w = P.windowToday(item.plan, today);
  if (w && st.state !== 'catchup') out.push(`${UP(w.stage)} DAY ${w.day} OF ${w.of}`);
  if (item.postDate) out.push(`LIVE ${whenLabel(item.postDate, today)}`);
  else if (item.stage !== 'idea') out.push('NO POST DATE');
  return out.join(' · ');
}
/** The one thing to do first today: a catch-up, then anything behind, then a deadline today, then the work window you are in. */
export function priorityOf(open, today) {
  const by = (state) => open.filter((i) => i.standing.state === state);
  const late = [...by('catchup'), ...by('behind')].sort((a, b) => b.standing.late - a.standing.late)[0];
  if (late) return { id: late.id, text: late.standing.state === 'catchup' ? `CATCH UP · ${UP(late.title)} · ${plural(late.standing.late, 'DAY')} PAST ITS DATE` : `${UP(late.title)} · ${UP(late.standing.stage)} · ${plural(late.standing.late, 'DAY')} BEHIND` };
  const inWin = open.map((i) => ({ i, w: P.windowToday(i.plan, today) })).filter((x) => x.w).sort((a, b) => (a.w.due < b.w.due ? -1 : a.w.due > b.w.due ? 1 : 0))[0];
  if (inWin) return { id: inWin.i.id, text: `${UP(inWin.i.title)} · ${UP(inWin.w.stage)}, DAY ${inWin.w.day} OF ${inWin.w.of} · DUE ${inWin.w.due === today ? 'TODAY' : P.dayName(inWin.w.due)}` };
  const next = open.filter((i) => i.postDate && i.postDate >= today).sort((a, b) => (a.postDate < b.postDate ? -1 : 1))[0];
  if (next) return { id: next.id, text: `${UP(next.title)} · LIVE ${whenLabel(next.postDate, today)}` };
  return null;
}

/** The same shape for Writing and Business: cabinets, rings, the Unfiled tray and the shelf; no planner or stats. */
export function simpleView(starId, { notes, events = [], stored = null, customOrbits = [], today }) {
  const star = starById(starId);
  const live = notes.filter((n) => !n.deleted && n.vaultId === star.vault);
  const cabs = cabinetsOf(starId, { stored, notes: live, customOrbits: customOrbits || [] });
  const now = Date.parse(`${today}T12:00:00`);
  const rings = cabs.map((c) => ringOf(c, starId, live, { now }));
  const shelf = shelfOf(starId, live).map((n) => ({ id: n.id, title: n.title || 'Untitled', cab: cabOf(n, starId), scrapped: false, postedAt: dayOf(n.updatedAt || Date.now()), views: 0, last: null, bloom: false, updatedAt: n.updatedAt }));
  const base = { cabs, rings, unfiled: unfiledOf(starId, live), shelf, posted: [], rank: cabs.map((c) => ({ cab: c.id, rank: null, avg: null, count: 0 })), factor: 1, items: [], board: [], over: [], blocked: {}, catchups: [], behind: [], unplanned: 0, week: null, stale: [], folded: {}, channels: {}, statsDay: false, lanes: { days: [], rows: [] }, load: null, sides: [], progress: {}, priority: null, toPlan: [], dated: [] };
  if (starId === 'music') return { ...base, ...musicExtras({ live, rings, events, today }) };
  if (starId !== 'writing') return base;
  return { ...base, ...writingExtras({ live, cabs, rings, events, today, starId }) };
}

/** Board MU1: closer = most recently worked on; studio time this week; songs moved a stage; hummed ideas; each song's line. */
export function musicExtras({ live, rings, events, today }) {
  const ranked = rings.filter((r) => r.used || r.shelved).sort((a, b) => b.last - a.last);
  const rank = rings.map((r) => { const i = ranked.findIndex((x) => x.id === r.id); return { cab: r.id, rank: i < 0 ? null : i + 1, avg: null, count: 0, last: r.last }; });
  const mon = P.mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => P.addDays(mon, i));
  const studio = (e) => (e.kind === 'focus' && e.room === 'music') || (e.kind === 'stopwatch' && /studio|music/i.test(e.text || ''));
  const mins = {};
  events.filter(studio).forEach((e) => { const d = dayOf(e.start); mins[d] = (mins[d] || 0) + Math.round((e.end - e.start) / 60000); });
  const week = days.map((d) => ({ day: d, min: mins[d] || 0, today: d === today }));
  const from = Date.parse(`${mon}T00:00:00`), to = Date.parse(`${P.addDays(mon, 7)}T00:00:00`);
  const moved = [];
  live.filter((n) => n.meta?.kind === 'song').forEach((n) => (n.meta.log || []).forEach((l, i) => { if (i > 0 && l.at >= from && l.at < to) moved.push({ id: n.id, title: n.title || 'Untitled', to: String(l.s).toUpperCase(), at: l.at }); }));
  moved.sort((a, b) => a.at - b.at);
  const progress = {};
  const DAY = 864e5;
  live.forEach((n) => {
    const d = Math.floor((Date.parse(`${today}T23:59:59`) - (n.updatedAt || 0)) / DAY);
    const ago = d < 1 ? 'TODAY' : d === 1 ? 'YESTERDAY' : d < 7 ? `LAST ${P.dayName(dayOf(n.updatedAt))}` : `${d} DAYS AGO`;
    const secs = (n.meta?.sections || []).length, w = wordsOf(n);
    progress[n.id] = `${secs ? `${secs} SECTION${secs === 1 ? '' : 'S'} · ` : ''}${w ? `${w} WORDS OF LYRICS · ` : ''}LAST WORKED ${ago}`;
  });
  const open = rings.flatMap((r) => r.slots.filter(Boolean).map((x) => ({ ...x, cab: r.name })));
  const stepOf = (x) => ['idea', 'lyrics', 'demo', 'done'].indexOf(x.stage);
  const top = open.sort((a, b) => stepOf(b) - stepOf(a) || b.last - a.last)[0];
  const priority = top ? { id: top.id, text: `${String(top.title).toUpperCase()}, ${String(top.stage).toUpperCase()} STAGE · ${progress[top.id] || ''}` } : null;
  const lastWorked = Object.fromEntries(rings.map((r) => [r.id, r.last]));
  return { rank, studio: { week, total: week.reduce((a, d) => a + d.min, 0) }, moved, inbox: inbox(events).filter((x) => x.via === 'voice'), progress, priority, lastWorked };
}

/** Board WR1: words per cabinet in 30 days (the ranking), this week's words, the voice-note inbox, each project's line, the priority. */
export function writingExtras({ live, cabs, rings, events, today, starId = 'writing' }) {
  const ww = wordsWritten(events, live);
  const since = P.addDays(today, -29);
  const of = (id, from, to) => Object.entries(ww.notes[id] || {}).reduce((a, [d, n]) => (d >= from && d <= to ? a + n : a), 0);
  const words30 = {};
  live.forEach((n) => { const c = cabOf(n, starId); if (c) words30[c] = (words30[c] || 0) + of(n.id, since, today); });
  const ranked = cabs.map((c) => ({ cab: c.id, words: words30[c.id] || 0 })).filter((r) => r.words > 0).sort((a, b) => b.words - a.words);
  const rank = cabs.map((c) => { const i = ranked.findIndex((r) => r.cab === c.id); return { cab: c.id, rank: i < 0 ? null : i + 1, avg: null, count: 0, words30: words30[c.id] || 0 }; });
  const mon = P.mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => P.addDays(mon, i));
  const week = days.map((d) => ({ day: d, words: ww.days[d] || 0, today: d === today }));
  const lastWeek = Array.from({ length: 7 }, (_, i) => ww.days[P.addDays(mon, i - 7)] || 0).reduce((a, b) => a + b, 0);
  const progress = {};
  const DAY = 864e5;
  rings.forEach((r) => [...r.slots.filter(Boolean), ...r.extra].forEach((s) => {
    const d = Math.floor((Date.parse(`${today}T23:59:59`) - s.last) / DAY);
    const ago = d < 1 ? 'TODAY' : d === 1 ? 'YESTERDAY' : d < 7 ? P.dayName(dayOf(s.last)) : `${d} DAYS AGO`;
    progress[s.id] = `${s.words >= 1000 ? `${(s.words / 1000).toFixed(1).replace(/\.0$/, '')}K` : s.words} / ${s.goal >= 1000 ? `${(s.goal / 1000).toFixed(1).replace(/\.0$/, '')}K` : s.goal} WORDS · EDITED ${ago}`;
  }));
  // the priority: the project furthest along that is still open, else the one touched last
  const open = rings.flatMap((r) => r.slots.filter(Boolean).map((s) => ({ ...s, cab: r.name })));
  const step = (s) => (s.circles || []).filter((x) => x === 2).length;
  const top = open.sort((a, b) => step(b) - step(a) || b.last - a.last)[0];
  const SET = ['IDEA', 'DRAFT 1', 'DRAFT 2', 'EDIT'];
  const priority = top ? { id: top.id, text: `${String(top.title).toUpperCase()}, ${SET[Math.min(3, step(top))]} · ${top.words.toLocaleString('en-US')} OF ${top.goal.toLocaleString('en-US')}` } : null;
  return { rank, words: { week, lastWeek, total: week.reduce((a, d) => a + d.words, 0) }, inbox: inbox(events), progress, priority };
}
