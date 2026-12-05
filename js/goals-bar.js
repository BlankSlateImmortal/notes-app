// The bar along the bottom: today's goals as chips (tap to tick, × to drop) and a + GOAL field. Quiet, always there, never blocks.
import { esc } from './ui.js';
import { bus } from './store.js';
import { today, add, toggle, remove, progress } from './goals.js';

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
  el.innerHTML = `<span class="gb-k">TODAY</span><span class="gb-chips">${chips}</span>${adder}${p.total ? `<span class="gb-k">${p.done} OF ${p.total}</span>` : ''}`;
  if (adding) el.querySelector('.gb-in')?.focus();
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
  paint();
}
export function destroyGoals() {
  bus.removeEventListener('goals', paint);
  el?.remove(); el = null; adding = false; document.body.classList.remove('has-gb');
}
