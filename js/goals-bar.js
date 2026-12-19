// The bar along the bottom: today's goals as chips (tap to tick, × to drop) and a + GOAL field. Quiet, always there, never blocks.
import { esc } from './ui.js';
import { bus } from './store.js';
import { today, add, toggle, remove, progress } from './goals.js';
import { quietLine } from './review/run.js';

let el = null;
let adding = false;

async function paint() {
  if (!el) return;
  const s = await today();
  const p = progress(s);
  const chips = s.items.map((g, k) => `<span class="gb-chip${g.done ? ' done' : ''}"><button class="gb-tick" type="button" data-t="${esc(g.id)}" aria-pressed="${g.done}" title="${esc(g.text)}"><i>${g.done ? '■' : '□'}</i><b>${String(k + 1).padStart(2, '0')}</b><span>${esc(g.text)}</span></button><button class="gb-x" type="button" data-x="${esc(g.id)}" aria-label="Remove goal ${k + 1}">×</button></span>`).join('');
  const adder = adding
    ? '<form class="gb-add" data-add><input class="gb-in" name="g" maxlength="100" placeholder="One line: what you will do today" autocomplete="off" aria-label="New goal"><button class="gb-btn" type="submit">ADD</button></form>'
    : `<button class="gb-btn" type="button" data-open>${s.items.length ? '+ GOAL' : '+ SET TODAY’S GOALS'}</button>`;
  const q = quietLine(); // 7.4: one calm line when something is at risk; the review explains it
  el.innerHTML = `<span class="gb-k">TODAY</span><span class="gb-chips">${chips}</span>${adder}${p.total ? `<span class="gb-k">${p.done} OF ${p.total}</span>` : ''}`
    + `${q ? `<button class="gb-q" type="button" data-review title="Open the daily review">${esc(q)}</button>` : ''}`
    + `<button class="gb-btn gb-ghost" type="button" data-review>REVIEW</button><button class="gb-btn gb-ghost" type="button" data-end title="End the day: the next thing you do starts a new day">END DAY</button>`;
  if (adding) el.querySelector('.gb-in')?.focus();
}

// END DAY asks once (a second press within 4 s confirms), so a stray click does not split the day.
let armed = 0;
async function endTheDay(btn) {
  if (Date.now() - armed > 4000) { armed = Date.now(); btn.textContent = 'SURE? PRESS AGAIN'; setTimeout(() => { if (btn.isConnected) btn.textContent = 'END DAY'; }, 4000); return; }
  armed = 0;
  const { endDay } = await import('./review/data.js');
  await endDay();
  const { toast } = await import('./ui.js');
  toast('Day ended. Tomorrow opens with the review.');
  paint();
}

export function mountGoals() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'gb';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Today’s goals');
  document.body.appendChild(el);
  document.body.classList.add('has-gb');
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.open !== undefined) { adding = true; paint(); return; }
    if (t.dataset.review !== undefined) { import('./views/review.js').then((m) => m.openReview()); return; }
    if (t.dataset.end !== undefined) { await endTheDay(t); return; }
    if (t.dataset.t) { await toggle(t.dataset.t); return; }
    if (t.dataset.x) { await remove(t.dataset.x); }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = new FormData(e.target).get('g');
    if (String(v).trim()) await add(v); // stays open for the next line
    e.target.querySelector('.gb-in').value = '';
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && adding) { adding = false; paint(); } });
  bus.addEventListener('goals', paint);
  bus.addEventListener('review-line', paint);
  watchPeek();
  paint();
}
export function destroyGoals() {
  bus.removeEventListener('goals', paint);
  bus.removeEventListener('review-line', paint);
  document.removeEventListener('pointermove', onPointer);
  document.documentElement.removeEventListener('mouseleave', onLeave);
  el?.remove(); el = null; adding = false; document.body.classList.remove('has-gb', 'bars-peek');
}

// Auto-hide (laptop with a mouse; the CSS lives in css/goals.css): the bar and the stopwatch card stay tucked below the
// screen and slide up while the pointer is near the bottom edge or over either of them. Typing in one keeps it up.
const PEEK_PX = 56;
let peekTimer = 0;
function setPeek(on) {
  clearTimeout(peekTimer);
  if (on) document.body.classList.add('bars-peek');
  else peekTimer = setTimeout(() => document.body.classList.remove('bars-peek'), 350);
}
function onPointer(e) {
  setPeek(e.clientY >= window.innerHeight - PEEK_PX || !!(e.target.closest && e.target.closest('.gb, .sw')));
}
function onLeave() { setPeek(false); }
export function watchPeek() {
  document.addEventListener('pointermove', onPointer, { passive: true });
  document.documentElement.addEventListener('mouseleave', onLeave);
}
