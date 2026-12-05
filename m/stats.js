// STATS: where the time went. Today and the last seven days, by kind of work (stopwatch) and by room (auto timing).
// The weekly YouTube numbers (views, CTR, ...) arrive with plan step 8.1; this screen is their place.
import { esc, titleCard } from './app.js';
import { bus } from '../js/store.js';
import { allEvents } from '../js/event-store.js';
import { GOALS, GOAL_NAMES, dayOf, dayTotals, hm } from '../js/events.js';

export async function render(root) {
  async function paint() {
    const ev = await allEvents(), now = Date.now();
    const days = Array.from({ length: 7 }, (_, i) => dayOf(now - (6 - i) * 86400e3));
    const per = days.map((d) => ({ d, ...dayTotals(ev, d) }));
    const max = Math.max(60, ...per.map((x) => x.total));
    const week = { byGoal: {}, byRoom: {}, total: 0 };
    for (const x of per) { week.total += x.total; for (const [k, v] of Object.entries(x.byGoal)) week.byGoal[k] = (week.byGoal[k] || 0) + v; for (const [k, v] of Object.entries(x.byRoom)) week.byRoom[k] = (week.byRoom[k] || 0) + v; }
    const today = per[6];
    const line = (l, m) => `<div class="p-line"><span>${esc(l)}</span><b>${esc(hm(m))}</b></div>`;
    root.innerHTML = `${titleCard('stats', 'STATS', 'TIME · LAST 7 DAYS')}
      <div class="p-sec"><div class="p-k">TODAY · ${esc(hm(today.total))}</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), today.byGoal[g] || 0)).join('')}${Object.entries(today.byRoom).map(([r, m]) => line(`IN ${r.toUpperCase()}`, m)).join('')}</div>
      <div class="p-sec"><div class="p-k">THIS WEEK · ${esc(hm(week.total))}</div>
        ${per.map((x) => `<div class="p-line" style="gap:10px;align-items:center"><span style="width:3ch">${esc(new Date(`${x.d}T12:00`).toLocaleDateString([], { weekday: 'short' }).toUpperCase().slice(0, 3))}</span><div class="p-bar" style="flex:1"><i style="width:${Math.round((x.total / max) * 100)}%"></i></div><b style="width:7ch;text-align:right">${esc(hm(x.total))}</b></div>`).join('')}</div>
      <div class="p-sec"><div class="p-k">BY KIND OF WORK</div>${GOALS.map((g) => line(GOAL_NAMES[g].toUpperCase(), week.byGoal[g] || 0)).join('')}</div>
      <div class="p-empty">Views, CTR and the other weekly YouTube numbers go here when that part is built.</div>`;
  }
  const again = () => paint();
  bus.addEventListener('events', again);
  await paint();
  return () => bus.removeEventListener('events', again);
}
