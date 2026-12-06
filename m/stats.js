// STATS: where the time went. Today and the last seven days, by kind of work (stopwatch) and by room (auto timing).
// And the weekly YouTube numbers (plan S8.1): per posted video and per channel, last week's number as the placeholder.
import { esc, titleCard, toast } from './app.js';
import { bus, listNotes, getSetting } from '../js/store.js';
import { allEvents, addEvent } from '../js/event-store.js';
import { youtubeView } from '../js/stars/yt-view.js';
import { VIDEO_METRICS, CHANNEL_METRICS, TRACK, channelKey, placeholders, statPayload } from '../js/stars/stats.js';
import { fmtDay } from '../js/stars/planner.js';
import { GOALS, GOAL_NAMES, dayOf, dayTotals, hm } from '../js/events.js';

export async function render(root) {
  let nums = null; // the targets and week the form on screen was built for
  async function paint() {
    const ev = await allEvents(), now = Date.now();
    const days = Array.from({ length: 7 }, (_, i) => dayOf(now - (6 - i) * 86400e3));
    const per = days.map((d) => ({ d, ...dayTotals(ev, d) }));
    const max = Math.max(60, ...per.map((x) => x.total));
    const week = { byGoal: {}, byRoom: {}, total: 0 };
    for (const x of per) { week.total += x.total; for (const [k, v] of Object.entries(x.byGoal)) week.byGoal[k] = (week.byGoal[k] || 0) + v; for (const [k, v] of Object.entries(x.byRoom)) week.byRoom[k] = (week.byRoom[k] || 0) + v; }
    const today = per[6];
    const view = youtubeView({ notes: await listNotes('youtube'), events: ev, stored: await getSetting('stars:cabinets', null), customOrbits: [], today: fmtDay(new Date()) });
    const targets = [...view.posted.map((v) => ({ key: v.id, name: v.title, metrics: VIDEO_METRICS })), ...Object.keys(TRACK).filter((c) => TRACK[c] !== 'none').map((c) => ({ key: channelKey(c), name: `${c} · channel`, metrics: CHANNEL_METRICS }))];
    const stale = new Set(view.stale.map((v) => v.id));
    const numbersHtml = `<div class="p-sec" data-week="${esc(view.week)}"><div class="p-k">WEEKLY NUMBERS · WEEK OF ${esc(view.week)}${view.statsDay ? ' · TODAY IS STATS DAY' : ''}</div>
      ${targets.map((t, i) => { const ph = placeholders(view.folded, t.key, t.metrics, view.week); return `<details class="p-num"${stale.has(t.key) ? ' open' : ''}><summary>${esc(t.name)}${stale.has(t.key) ? ' · MISSING' : ''}</summary>${t.metrics.map((m) => `<label class="p-line"><span>${esc(m.name)}</span><input type="number" inputmode="decimal" min="0" step="any" data-k="${i}|${m.id}" placeholder="${ph[m.id] !== undefined ? esc(String(ph[m.id])) : ''}" value="${view.folded[t.key]?.[m.id]?.[view.week] ?? ''}"></label>`).join('')}</details>`; }).join('') || '<div class="p-empty">Nothing posted yet.</div>'}
      ${targets.length ? '<button class="p-btn" type="button" data-save-nums>SAVE THIS WEEK</button>' : ''}</div>`;
    nums = { targets, week: view.week };
    const line = (l, m) => `<div class="p-line"><span>${esc(l)}</span><b>${esc(hm(m))}</b></div>`;
    root.innerHTML = `${titleCard('stats', 'STATS', 'TIME · LAST 7 DAYS')}
      <div class="p-sec"><div class="p-k">TODAY · ${esc(hm(today.total))}</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), today.byGoal[g] || 0)).join('')}${Object.entries(today.byRoom).map(([r, m]) => line(`IN ${r.toUpperCase()}`, m)).join('')}</div>
      <div class="p-sec"><div class="p-k">THIS WEEK · ${esc(hm(week.total))}</div>
        ${per.map((x) => `<div class="p-line" style="gap:10px;align-items:center"><span style="width:3ch">${esc(new Date(`${x.d}T12:00`).toLocaleDateString([], { weekday: 'short' }).toUpperCase().slice(0, 3))}</span><div class="p-bar" style="flex:1"><i style="width:${Math.round((x.total / max) * 100)}%"></i></div><b style="width:7ch;text-align:right">${esc(hm(x.total))}</b></div>`).join('')}</div>
      <div class="p-sec"><div class="p-k">BY KIND OF WORK</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), week.byGoal[g] || 0)).join('')}</div>
      ${numbersHtml}`;
  }
  root.addEventListener('click', async (e) => {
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
  const again = () => paint();
  bus.addEventListener('events', again);
  await paint();
  return () => bus.removeEventListener('events', again);
}
