// Everything the YouTube star page shows, worked out from notes, events and the saved cabinets in one pure call (plan S4 + S6 + S8).
// Pure: no DOM, no storage. js/stars/page.js draws it.
import { cabinetsOf, ringOf, unfiledOf, shelfOf, cabOf, wordsOf } from './cabinets.js';
import { starById, isMoon } from './model.js';
import * as P from './planner.js';
import * as S from './stats.js';
import { dayOf, tasksFor } from '../events.js';

/** The day a video went live: meta.postedAt, else the stage log, else the day it was last saved. */
export function postedDay(note) {
  if (P.isDay(note?.meta?.postedAt)) return note.meta.postedAt;
  const hit = [...(note?.meta?.log || [])].reverse().find((l) => l.s === 'posted');
  return dayOf(hit?.at || note?.updatedAt || Date.now());
}

/** Tracked minutes for one video from focus events that carry its note id. */
export function minutesOn(events, noteId) {
  return events.filter((e) => e.kind === 'focus' && e.ref === noteId).reduce((a, e) => a + Math.round((e.end - e.start) / 60000), 0);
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
  const rank = S.rankCabinets(cabs.map((c) => c.id), posted.map((v) => ({ id: v.id, cab: v.cab, postedAt: v.postedAt })), folded);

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
  const mon = P.mondayOf(today), sat = P.addDays(mon, 5);
  const blocked = {};
  for (let d = mon; d <= sat; d = P.addDays(d, 1)) if (tasksFor(events, d).some((t) => t.side && t.date === d)) blocked[d] = 0.5;
  const cap = P.capacity(open.map((i) => i.plan).filter(Boolean), mon, sat, blocked);
  const board = P.weekBoard(open.filter((i) => i.plan), today);
  const catchups = open.filter((i) => i.standing.state === 'catchup').map((i) => ({ id: i.id, title: i.title, late: i.standing.late, on: P.catchUpDay(today) }));
  const behind = open.filter((i) => i.standing.state === 'behind').map((i) => ({ id: i.id, title: i.title, stage: i.standing.stage, late: i.standing.late }));
  const unplanned = open.filter((i) => i.standing.state === 'unplanned' && i.stage !== 'idea').length;

  // weekly stats (8.1): this week's Monday, who is missing numbers
  const week = S.weekOfDay(today);
  const stale = S.staleList(folded, posted, week);
  const channels = {};
  Object.keys(S.TRACK).forEach((c) => { channels[c] = { mode: S.TRACK[c], ...S.monetiseProgress(folded, c) }; });

  return { cabs, rings, unfiled: unfiledOf('youtube', live), shelf, posted, rank, factor, items, board, over: cap.over, blocked, catchups, behind, unplanned, week, stale, folded, channels, statsDay: S.isStatsDay(today) };
}

/** The same shape for Writing and Business: cabinets, rings, the Unfiled tray and the shelf; no planner or stats. */
export function simpleView(starId, { notes, stored = null, customOrbits = [], today }) {
  const star = starById(starId);
  const live = notes.filter((n) => !n.deleted && n.vaultId === star.vault);
  const cabs = cabinetsOf(starId, { stored, notes: live, customOrbits: customOrbits || [] });
  const now = Date.parse(`${today}T12:00:00`);
  const rings = cabs.map((c) => ringOf(c, starId, live, { now }));
  const shelf = shelfOf(starId, live).map((n) => ({ id: n.id, title: n.title || 'Untitled', cab: cabOf(n, starId), scrapped: false, postedAt: dayOf(n.updatedAt || Date.now()), views: 0, last: null, bloom: false, updatedAt: n.updatedAt }));
  return { cabs, rings, unfiled: unfiledOf(starId, live), shelf, posted: [], rank: cabs.map((c) => ({ cab: c.id, rank: null, avg: null, count: 0 })), factor: 1, items: [], board: [], over: [], blocked: {}, catchups: [], behind: [], unplanned: 0, week: null, stale: [], folded: {}, channels: {}, statsDay: false };
}
