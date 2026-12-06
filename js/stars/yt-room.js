// The YouTube room (board Y4): every posted video with its numbers, channel milestones, cabinets ranked. Pure: no DOM, so it can be
// tested. Built from youtubeView (js/stars/yt-view.js), which already folds the weekly `stat` events.
//
// Counts (views, likes, comments, impressions, watch hours) add up across the weeks typed in; rates (CTR, average view duration,
// % viewed) show the newest week. A number never typed shows as —. A late bloomer (js/stars/stats.js lateBloomer) gets its own row.
import { channelOf as chOf, cabOf } from './cabinets.js';
import * as S from './stats.js';
import * as P from './planner.js';

export const SHORT_NAME = { LostInThoughtMindAdrift: 'Mind Adrift' };
export const chName = (c) => SHORT_NAME[c] || c || '';

const sum = (folded, id, m) => { const s = S.seriesOf(folded, id, m); return s.length ? s.reduce((a, [, v]) => a + v, 0) : null; };
const mmss = (sec) => (sec == null ? null : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** "DEC 4" this year and last 6 months, "OCT 2025" older. */
export function liveLabel(day, today) {
  if (!P.isDay(day)) return '—';
  const [y, m, d] = day.split('-').map(Number);
  const old = P.between(day, today) > 183;
  return old ? `${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${d}`;
}
const monthsAgo = (day, today) => Math.max(1, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / (864e5 * 30.44)));

/** One row of the table, or a bloom row. */
export function rowOf(v, { folded, channelOf, cabName, today }) {
  const ch = channelOf(v.id);
  const row = {
    id: v.id, title: v.title, cab: cabName(v.cab) || 'UNFILED', channel: ch, live: liveLabel(v.postedAt, today), postedAt: v.postedAt || '',
    metrics: S.TRACK[ch] !== 'none',
    views: sum(folded, v.id, 'views'), likes: sum(folded, v.id, 'likes'), comments: sum(folded, v.id, 'comments'), impressions: sum(folded, v.id, 'impressions'),
    ctr: S.latestOf(folded, v.id, 'ctr'), avd: mmss(S.latestOf(folded, v.id, 'avgSec')), pct: S.latestOf(folded, v.id, 'avgPct'), hours: sum(folded, v.id, 'hours'),
  };
  if (v.bloom) {
    const s = S.seriesOf(folded, v.id, 'views').map((x) => x[1]);
    const last = s[s.length - 1], before = s.slice(0, -1), avg = Math.round(before.reduce((a, b) => a + b, 0) / before.length);
    row.bloom = `▲ TAKING OFF · ${last.toLocaleString('en-US')} THIS WEEK VS ABOUT ${avg.toLocaleString('en-US')} A WEEK BEFORE · POSTED ${monthsAgo(v.postedAt, today)} MONTH${monthsAgo(v.postedAt, today) === 1 ? '' : 'S'} AGO`;
  }
  return row;
}

/** The week-on-week change of a channel number, and how many weeks to the goal at that pace (null when it is not growing). */
export function pace(folded, channel, metric, goal) {
  const s = S.seriesOf(folded, S.channelKey(channel), metric);
  if (!s.length) return { now: 0, delta: null, weeks: null };
  const now = s[s.length - 1][1], prev = s.length > 1 ? s[s.length - 2][1] : null;
  const delta = prev == null ? null : Math.round((now - prev) * 10) / 10;
  const weeks = delta && delta > 0 && now < goal ? Math.ceil((goal - now) / delta) : null;
  return { now, delta, weeks };
}

/**
 * Everything the room shows. `view` = youtubeView(...); `notes` = the youtube notes (for each video's channel); `channels` = the
 * channel list (js/life/defs.js CHANNELS). Returns { rows, production, tabs counts, channels: [...cards], ranked }.
 */
export function roomView(view, notes, channels, today) {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const channelOf = (id) => { const n = byId.get(id); return chOf(n, view.cabs.find((c) => c.id === cabOf(n, 'youtube'))) || ''; }; // its own channel, else its cabinet's default (boards Y3, Y5)
  const cabName = (id) => chName(view.cabs.find((c) => c.id === id)?.name || id);
  const posted = view.posted.filter((v) => !v.scrapped).sort((a, b) => (a.postedAt < b.postedAt ? 1 : a.postedAt > b.postedAt ? -1 : 0));
  const rows = posted.map((v) => rowOf(v, { folded: view.folded, channelOf, cabName, today }));
  const ORDER = { monetise: 0, metrics: 1, none: 2 }; // the board: the channel to monetise first, then the tracked one, then the portfolio
  const cards = [...channels].sort((a, b) => (ORDER[S.TRACK[a] || 'metrics'] - ORDER[S.TRACK[b] || 'metrics'])).map((c) => {
    const mode = S.TRACK[c] || 'metrics';
    const count = rows.filter((r) => r.channel === c).length;
    if (mode === 'none') return { channel: c, name: chName(c), mode, count };
    const subs = pace(view.folded, c, 'subs', S.MONETISE.subs), hours = pace(view.folded, c, 'hours', S.MONETISE.hours);
    return { channel: c, name: chName(c), mode, count, subs, hours, subsPct: Math.min(100, Math.round((subs.now / S.MONETISE.subs) * 100)), hoursPct: Math.min(100, Math.round((hours.now / S.MONETISE.hours) * 100)) };
  });
  const ranked = view.rank.filter((r) => r.rank).map((r) => ({ name: cabName(r.cab), avg: r.avg, rank: r.rank }));
  const unranked = view.rank.filter((r) => !r.rank && r.count > 0).map((r) => ({ name: cabName(r.cab), count: r.count }));
  return { rows, cards, ranked, unranked, production: view.items.filter((i) => !['posted', 'scrapped'].includes(i.stage)).length };
}

/** Group rows by a key, keeping the newest-first order inside each group; groups ordered by their newest video. */
export function groupBy(rows, key) {
  const out = [];
  rows.forEach((r) => { const k = r[key] || '—'; let g = out.find((x) => x.key === k); if (!g) out.push(g = { key: k, rows: [] }); g.rows.push(r); });
  return out;
}
