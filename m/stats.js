// STATS (board PH_STATS): the weekly YouTube numbers, one channel at a time. Last week's number sits under each box in grey.
// Videos under 30 days old are updated weekly, older ones monthly (plus any late bloomer, flagged). The time you worked (today and
// the last seven days, by kind of work) is kept underneath, folded.
import { esc, titleCard, toast } from './app.js';
import { bus, listNotes, getSetting } from '../js/store.js';
import { allEvents, addEvent } from '../js/event-store.js';
import { youtubeView } from '../js/stars/yt-view.js';
import { cabinetsOf, cabOf, channelOf, YT_CHANNELS } from '../js/stars/cabinets.js';
import { VIDEO_METRICS, CHANNEL_METRICS, TRACK, MONETISE, channelKey, placeholders, statPayload } from '../js/stars/stats.js';
import { fmtDay, dayName } from '../js/stars/planner.js';
import { GOALS, GOAL_NAMES, dayOf, dayTotals, hm } from '../js/events.js';

const SHORT = { Anovelty: 'ANOVELTY', LostInThoughtMindAdrift: 'LITMA', Scribbles: 'SCRIBBLES' };
const LABEL = { views: 'VIEWS', likes: 'LIKES', comments: 'COMMENTS', impressions: 'IMPR.', ctr: 'CTR %', avgSec: 'AVD (S)', avgPct: '% VIEWED', hours: 'WATCH H', subs: 'SUBSCRIBERS' };
const n0 = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 }));
const ageOf = (d, today) => (d ? Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${d}T12:00:00`)) / 864e5) : null);

export async function render(root) {
  let chan = Object.keys(TRACK).find((c) => TRACK[c] !== 'none') || 'Anovelty';
  let nums = null; // the targets and week the form on screen was built for
  async function paint() {
    const ev = await allEvents(), now = Date.now(), today = fmtDay(new Date());
    const notes = await listNotes('youtube'), stored = await getSetting('stars:cabinets', null);
    const view = youtubeView({ notes, events: ev, stored, customOrbits: [], today });
    const cabs = cabinetsOf('youtube', { stored, notes });
    const byId = new Map(notes.map((n) => [n.id, n]));
    const chOf = (id) => { const n = byId.get(id); return channelOf(n, cabs.find((c) => c.id === cabOf(n, 'youtube'))); };
    const has = (key) => Object.values(view.folded[key] || {}).some((m) => m[view.week] !== undefined);
    const month = today.slice(0, 7);
    const hasMonth = (key) => Object.values(view.folded[key] || {}).some((m) => Object.keys(m).some((w) => w.slice(0, 7) === month));

    // every target this week, across channels: channel numbers, recent videos weekly, older ones monthly (late bloomers weekly)
    const tracked = YT_CHANNELS.filter((c) => TRACK[c] !== 'none');
    const vids = view.posted.map((v) => ({ ...v, channel: chOf(v.id), age: ageOf(v.postedAt, today) }));
    const due = (v) => (v.age == null || v.age < 30 || v.bloom ? !has(v.id) : !hasMonth(v.id));
    const all = [...tracked.map((c) => ({ key: channelKey(c), done: has(channelKey(c)) })), ...vids.filter((v) => tracked.includes(v.channel)).map((v) => ({ key: v.id, done: !due(v) }))];
    const doneN = all.filter((x) => x.done).length;
    const left = (all.length - doneN) * 5;

    const targets = [];
    const box = (ti, m, ph, wide = false) => `<label class="ps-box${wide ? ' w' : ''}"><span>${LABEL[m.id] || m.name.toUpperCase()}</span><input type="number" inputmode="decimal" min="0" step="any" data-k="${ti}|${m.id}" aria-label="${esc(m.name)}"><small>${ph[m.id] != null ? `LAST ${n0(ph[m.id])}` : 'NO NUMBER YET'}</small></label>`;
    const card = (t, title, sub, metrics) => { const ti = targets.push(t) - 1; const ph = placeholders(view.folded, t.key, metrics, view.week); return `<section class="ps-card${has(t.key) ? ' done' : ''}"><div class="ps-h"><b>${esc(title)}</b><span class="p-k">${esc(sub)}</span></div><div class="ps-grid${metrics.length === 2 ? ' two' : ''}">${metrics.map((m) => box(ti, m, ph)).join('')}</div></section>`; };

    let body = '';
    if (TRACK[chan] === 'none') body = `<div class="p-empty">${esc(SHORT[chan])} IS A PORTFOLIO CHANNEL: NO NUMBERS ARE TRACKED.</div>`;
    else {
      const ck = channelKey(chan), ph = placeholders(view.folded, ck, CHANNEL_METRICS, view.week);
      const hrs = ph.hours;
      body += card({ key: ck }, `CHANNEL · ${SHORT[chan]}`, TRACK[chan] === 'monetise' && hrs != null ? `WATCH HOURS ${n0(hrs)} OF ${n0(MONETISE.hours)} · ${Math.floor((hrs / MONETISE.hours) * 100)}%` : 'SUBSCRIBERS + WATCH HOURS', CHANNEL_METRICS);
      const mine = vids.filter((v) => v.channel === chan);
      const recent = mine.filter((v) => v.age == null || v.age < 30 || v.bloom);
      const older = mine.filter((v) => !recent.includes(v));
      body += recent.map((v) => card({ key: v.id }, v.title.toUpperCase(), `LIVE ${v.age ?? '?'} DAY${v.age === 1 ? '' : 'S'}${v.bloom ? ' · TAKING OFF' : ''}`, VIDEO_METRICS)).join('') || '<div class="p-empty">NO VIDEOS UNDER 30 DAYS ON THIS CHANNEL.</div>';
      body += '<div class="p-k">UPDATED WEEKLY UNDER 30 DAYS, THEN MONTHLY</div>';
      const needMonth = older.filter((v) => !hasMonth(v.id));
      if (older.length) body += `<details class="ps-older"${needMonth.length ? ' open' : ''}><summary class="p-k">OLDER · ${needMonth.length ? `${needMonth.length} NEED A MONTHLY CHECK` : 'ALL CHECKED THIS MONTH'} · PLUS ANY THAT SUDDENLY TAKE OFF (FLAGGED)</summary>${older.map((v) => card({ key: v.id }, v.title.toUpperCase(), `LIVE ${v.age} DAYS · MONTHLY`, VIDEO_METRICS)).join('')}</details>`;
    }
    nums = { targets, week: view.week };

    // time, kept underneath
    const days = Array.from({ length: 7 }, (_, i) => dayOf(now - (6 - i) * 86400e3));
    const per = days.map((d) => ({ d, ...dayTotals(ev, d) }));
    const max = Math.max(60, ...per.map((x) => x.total));
    const week = { byGoal: {}, total: 0 };
    for (const x of per) { week.total += x.total; for (const [k, v] of Object.entries(x.byGoal)) week.byGoal[k] = (week.byGoal[k] || 0) + v; }
    const line = (l, m) => `<div class="p-line"><span>${esc(l)}</span><b>${esc(hm(m))}</b></div>`;
    const time = `<details class="p-sec ps-time"><summary class="p-k">TIME · TODAY ${esc(hm(per[6].total))} · THIS WEEK ${esc(hm(week.total))}</summary>
      <div class="p-k">TODAY</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), per[6].byGoal[g] || 0)).join('')}${Object.entries(per[6].byRoom).map(([r, m]) => line(`IN ${r.toUpperCase()}`, m)).join('')}
      <div class="p-k">THIS WEEK</div>${per.map((x) => `<div class="p-line" style="gap:10px;align-items:center"><span style="width:3ch">${esc(new Date(`${x.d}T12:00`).toLocaleDateString([], { weekday: 'short' }).toUpperCase().slice(0, 3))}</span><div class="p-bar" style="flex:1"><i style="width:${Math.round((x.total / max) * 100)}%"></i></div><b style="width:6ch;text-align:right">${esc(hm(x.total))}</b></div>`).join('')}
      <div class="p-k">BY KIND OF WORK</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), week.byGoal[g] || 0)).join('')}</details>`;

    root.innerHTML = `${titleCard('stats', 'STATS', `${dayName(today)} // ${doneN} OF ${all.length} DONE`)}
      <div class="p-k ps-lead">${all.length - doneN ? `ABOUT ${left} MIN LEFT` : 'ALL IN FOR THIS WEEK'} · LAST WEEK'S NUMBERS ARE THE GREY ONES${view.statsDay ? ' · TODAY IS STATS DAY' : ''}</div>
      <nav class="ps-tabs" aria-label="Channel">${[...YT_CHANNELS].sort((a, b) => (TRACK[a] === 'none') - (TRACK[b] === 'none')).map((c) => `<button type="button" data-chan="${esc(c)}" aria-pressed="${c === chan}"${TRACK[c] === 'none' ? ' class="none"' : ''}>${SHORT[c]}${TRACK[c] === 'none' ? ' · NONE' : ''}</button>`).join('')}</nav>
      ${body}
      ${targets.length ? '<button class="p-btn pri" type="button" data-save-nums>SAVE THIS WEEK</button>' : ''}
      ${time}`;
  }
  root.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-chan]');
    if (c) { chan = c.dataset.chan; paint(); return; }
    if (!e.target.closest('[data-save-nums]')) return;
    const { targets, week } = nums || {};
    let n = 0;
    for (const i of root.querySelectorAll('input[data-k]')) {
      if (String(i.value).trim() === '') continue;
      const [ti, metric] = i.dataset.k.split('|');
      await addEvent(statPayload(targets[+ti].key, metric, +i.value, week)); n++;
    }
    toast(n ? `Saved ${n} number${n === 1 ? '' : 's'}` : 'Nothing typed yet');
  });
  const again = () => { if (!root.querySelector('input[data-k]:focus')) paint(); };
  bus.addEventListener('events', again);
  await paint();
  return () => bus.removeEventListener('events', again);
}
