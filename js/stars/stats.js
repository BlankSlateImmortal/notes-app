// Weekly stats and the cabinet ranking (plan S8, steps 8.1-8.4). Pure. The numbers are kept as `stat` events in the event log
// (js/events.js): one event per number, so two devices merge by union and a newer entry for the same week simply wins.
//
//   stat = { video, metric, value, week }   video = a video's note id, or 'channel:<name>' for a channel's own numbers
//   week = the Monday of the week the numbers are for (YYYY-MM-DD), entered on Saturday

import { mondayOf, addDays, between, isDay } from './planner.js';

export const VIDEO_METRICS = [
  { id: 'views', name: 'Views' }, { id: 'likes', name: 'Likes' }, { id: 'comments', name: 'Comments' }, { id: 'impressions', name: 'Impressions' },
  { id: 'ctr', name: 'Click-through rate %', decimals: 1 }, { id: 'avgSec', name: 'Average view duration (seconds)' },
  { id: 'avgPct', name: 'Average % viewed', decimals: 1 }, { id: 'hours', name: 'Watch time (hours)', decimals: 1 },
];
export const CHANNEL_METRICS = [{ id: 'subs', name: 'Subscribers' }, { id: 'hours', name: 'Watch hours', decimals: 1 }];
export const channelKey = (name) => `channel:${name}`;
export const isChannelKey = (k) => String(k).startsWith('channel:');

/** The standard monetisation bar: 1,000 subscribers and 4,000 watch hours in the last 12 months. */
export const MONETISE = { subs: 1000, hours: 4000 };
/** Channels with a monetisation goal, and channels that track nothing. */
export const TRACK = { Anovelty: 'monetise', LostInThoughtMindAdrift: 'metrics', Scribbles: 'none' };

export const weekOfDay = (day) => mondayOf(day);
/** Saturday is stats day. */
export const isStatsDay = (day) => { const d = new Date(`${day}T12:00:00`); return d.getDay() === 6; };

/** The event payload for one number (kind 'stat'); the caller adds device and time through makeEvent. */
export function statPayload(video, metric, value, week) {
  const v = Number(value);
  if (!Number.isFinite(v) || v < 0) throw new Error('A stat is a number, zero or more.');
  if (!isDay(week)) throw new Error('A stat needs the week it is for.');
  return { kind: 'stat', video: String(video), metric: String(metric), value: v, week };
}

/** All stat events folded to the newest value per (video, metric, week): { video: { metric: { week: value } } }. */
export function fold(events) {
  const best = new Map();
  for (const e of events) {
    if (e.kind !== 'stat' || !e.week) continue;
    const k = `${e.video}\u0000${e.metric}\u0000${e.week}`;
    const have = best.get(k);
    if (!have || e.at > have.at || (e.at === have.at && e.id > have.id)) best.set(k, e);
  }
  const out = {};
  for (const e of best.values()) ((out[e.video] ||= {})[e.metric] ||= {})[e.week] = e.value;
  return out;
}
/** A metric's weeks, oldest first: [[week, value]]. */
export const seriesOf = (folded, video, metric) => Object.entries(folded[video]?.[metric] || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1));
export const latestOf = (folded, video, metric) => { const s = seriesOf(folded, video, metric); return s.length ? s[s.length - 1][1] : null; };

/** Last week's numbers, to show as placeholders in the entry form (8.1). */
export function placeholders(folded, video, metrics, week) {
  const out = {};
  metrics.forEach((m) => {
    const before = seriesOf(folded, video, m.id).filter(([w]) => w < week);
    if (before.length) out[m.id] = before[before.length - 1][1];
  });
  return out;
}

/** Posted videos with no numbers for this week (the stale list, 8.1). `posted` = [{ id, title, postedAt: 'YYYY-MM-DD' }]. */
export function staleList(folded, posted, week) {
  return posted.filter((v) => (!v.postedAt || v.postedAt < addDays(week, 7)) && !Object.values(folded[v.id] || {}).some((m) => m[week] !== undefined));
}

/**
 * Late bloomer (8.2): at least 14 days since posting, three or more weeks of views, and the latest week at least 1.5 times the
 * average of the weeks before it (and not zero).
 */
export function lateBloomer(folded, video, postedAt, today) {
  if (!postedAt || between(postedAt, today) < 14) return false;
  const s = seriesOf(folded, video, 'views').map((x) => x[1]);
  if (s.length < 3) return false;
  const last = s[s.length - 1], before = s.slice(0, -1);
  const avg = before.reduce((a, b) => a + b, 0) / before.length;
  return last > 0 && avg > 0 && last >= 1.5 * avg;
}

/** Total views so far (the newest weekly value is a running total only if the user types totals; we sum the weeks). */
export const totalViews = (folded, video) => seriesOf(folded, video, 'views').reduce((a, [, v]) => a + v, 0);

/** Monetisation progress for a channel (8.3): { subs, hours, subsPct, hoursPct } from its newest numbers. */
export function monetiseProgress(folded, channel) {
  const key = channelKey(channel);
  const subs = latestOf(folded, key, 'subs') ?? 0, hours = latestOf(folded, key, 'hours') ?? 0;
  const pct = (v, t) => Math.min(100, Math.round((v / t) * 100));
  return { subs, hours, subsPct: pct(subs, MONETISE.subs), hoursPct: pct(hours, MONETISE.hours), met: subs >= MONETISE.subs && hours >= MONETISE.hours };
}

/**
 * Cabinet ranking toward the star's centre (8.4). A cabinet with 3 or more posted videos is ranked by the average views of its
 * 3 most recent posted ones; the rest are not ranked and sit outside. `posted` = [{ id, cab, postedAt }]. Returns
 * [{ cab, rank (1 = nearest the star) | null, avg | null, count }] ordered nearest first.
 */
export function rankCabinets(cabIds, posted, folded) {
  const rows = cabIds.map((cab) => {
    const mine = posted.filter((p) => p.cab === cab).sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1));
    const recent = mine.slice(0, 3);
    const avg = mine.length >= 3 ? recent.reduce((a, p) => a + totalViews(folded, p.id), 0) / recent.length : null;
    return { cab, avg, count: mine.length };
  });
  const ranked = rows.filter((r) => r.avg !== null).sort((a, b) => b.avg - a.avg || (a.cab < b.cab ? -1 : 1));
  const rest = rows.filter((r) => r.avg === null);
  return [...ranked.map((r, i) => ({ ...r, rank: i + 1 })), ...rest.map((r) => ({ ...r, rank: null }))];
}

/** Numbers as a short label: 1.2K, 3.4M. */
export function short(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (a >= 1e4) return `${Math.round(n / 1e3)}K`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(n * 10) / 10);
}
