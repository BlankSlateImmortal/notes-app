// The laptop stopwatch (plan 2.3): a small card above the goals bar. Pick what you are doing (Script / Edit / Blender / Post / Other),
// add a line if you like, press start. While it runs you see the time and a STOP button. "+ TIME" adds minutes you forgot to track.
import { esc } from './ui.js';
import { bus } from './store.js';
import { GOALS, GOAL_NAMES, dayOf, dayTotals, hm } from './events.js';
import { clock } from './timing.js';
import { allEvents } from './event-store.js';
import * as w from './watch-run.js';

let el = null, open = false, mode = 'start', goal = 'script', tick = 0;

async function paint() {
  if (!el) return;
  const run = await w.running();
  clearInterval(tick);
  if (run) {
    const draw = () => { const n = el.querySelector('[data-t]'); if (n) n.textContent = clock(Date.now() - run.start); };
    el.innerHTML = `<span class="sw-dot" aria-hidden="true"></span><b class="sw-goal">${esc(GOAL_NAMES[run.goal])}</b><span class="sw-line">${esc(run.text)}</span><span class="sw-time" data-t>0:00</span><button class="sw-btn" type="button" data-stop>STOP</button>`;
    draw(); tick = setInterval(draw, 1000);
    return;
  }
  if (!open) {
    const t = dayTotals(await allEvents(), dayOf(Date.now())).total;
    el.innerHTML = `<button class="sw-btn" type="button" data-open>⏱ STOPWATCH</button>${t ? `<span class="sw-k">TODAY ${esc(hm(t))}</span>` : ''}`;
    return;
  }
  const chips = GOALS.map((g) => `<button class="sw-chip" type="button" data-g="${g}" aria-pressed="${g === goal}">${esc(GOAL_NAMES[g])}</button>`).join('');
  el.innerHTML = mode === 'start'
    ? `<div class="sw-row">${chips}</div><form class="sw-row" data-start><input class="sw-in" name="t" maxlength="120" placeholder="What exactly? (optional)" autocomplete="off" aria-label="What you are doing"><button class="sw-btn main" type="submit">START</button><button class="sw-btn" type="button" data-mode="add">+ TIME</button><button class="sw-btn" type="button" data-close aria-label="Close">×</button></form>`
    : `<div class="sw-row">${chips}</div><form class="sw-row" data-add><input class="sw-in sw-min" name="m" type="number" min="1" max="960" step="1" placeholder="minutes" aria-label="Minutes to add" required><input class="sw-in" name="t" maxlength="120" placeholder="What? (optional)" autocomplete="off" aria-label="What it was"><button class="sw-btn main" type="submit">ADD</button><button class="sw-btn" type="button" data-mode="start">◂</button><button class="sw-btn" type="button" data-close aria-label="Close">×</button></form>`;
  el.querySelector('.sw-in')?.focus();
}

export function mountStopwatch() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'sw';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Stopwatch');
  document.body.appendChild(el);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open !== undefined) { open = true; mode = 'start'; paint(); }
    else if (b.dataset.close !== undefined) { open = false; paint(); }
    else if (b.dataset.g) { goal = b.dataset.g; paint(); }
    else if (b.dataset.mode) { mode = b.dataset.mode; paint(); }
    else if (b.dataset.stop !== undefined) { await w.stop('lap'); open = false; paint(); }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      if (e.target.matches('[data-start]')) await w.start(goal, f.get('t'));
      else await w.addTime({ goal, text: f.get('t'), minutes: f.get('m') });
    } catch (err) { import('./ui.js').then((u) => u.toast(err.message)); return; }
    open = false; paint();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { open = false; paint(); } });
  bus.addEventListener('stopwatch', paint);
  bus.addEventListener('events', () => { if (!open) paint(); });
  paint();
}
