// TIMER: the stopwatch with a goal. Same state as the laptop's (js/watch-run.js), so a stopped session lands in the shared log.
import { esc, titleCard, toast } from './app.js';
import { bus, listNotes } from '../js/store.js';
import { allEvents } from '../js/event-store.js';
import { GOALS, GOAL_NAMES, dayOf, dayTotals, hm } from '../js/events.js';
import { clock } from '../js/timing.js';
import * as w from '../js/watch-run.js';

const STAGE = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', ready: 'READY', scheduled: 'SCHEDULED', lyrics: 'LYRICS', demo: 'DEMO' };
/** What the time can be linked to: open videos, writing projects and songs. The time then shows in that item's progress. */
async function openItems() {
  const [yt, wr, mu] = await Promise.all(['youtube', 'writing', 'music'].map((v) => listNotes(v).catch(() => [])));
  const live = (n) => !n.deleted;
  return [
    ['YOUTUBE', yt.filter((n) => live(n) && !n.meta?.loose && !['posted', 'scrapped'].includes(n.meta?.stage)).map((n) => ({ id: n.id, name: n.title || 'Untitled', sub: STAGE[n.meta?.stage || 'idea'] }))],
    ['WRITING', wr.filter((n) => live(n) && n.meta?.cabinet && !n.meta?.done).map((n) => ({ id: n.id, name: n.title || 'Untitled', sub: 'PROJECT' }))],
    ['MUSIC', mu.filter((n) => live(n) && n.meta?.kind === 'song' && n.meta?.stage !== 'done').map((n) => ({ id: n.id, name: n.title || 'Untitled', sub: STAGE[n.meta?.stage || 'idea'] || 'SONG' }))],
  ].filter(([, l]) => l.length);
}

export async function render(root) {
  let goal = 'script', adding = false, tick = 0, items = [];
  async function paint() {
    clearInterval(tick);
    const run = await w.running();
    items = await openItems();
    const nameOf = (id) => items.flatMap(([, l]) => l).find((x) => x.id === id);
    const t = dayTotals(await allEvents(), dayOf(Date.now()));
    const rows = GOALS.map((g) => `<div class="p-line"><span>${esc(GOAL_NAMES[g].toUpperCase())}</span><b>${esc(hm(t.byGoal[g] || 0))}</b></div>`).join('');
    const pick = (cur) => GOALS.map((g) => `<button type="button" data-g="${g}" aria-pressed="${g === cur}"${run ? ' disabled' : ''}>${esc(GOAL_NAMES[g].toUpperCase())}</button>`).join('');
    root.innerHTML = `${titleCard('timer', 'TIMER', run ? 'RUNNING' : 'READY')}
      <div style="text-align:center;padding:18px 0 4px"><div class="p-big" data-clock>${run ? clock(Date.now() - run.start) : '0:00'}</div><div class="p-k" style="margin-top:10px;color:var(--ink)">${run ? `${esc(GOAL_NAMES[run.goal].toUpperCase())} · SINCE ${new Date(run.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'PICK WHAT KIND OF WORK, THEN START'}</div></div>
      <div class="p-sec"><div class="p-k">WHAT KIND OF WORK</div><div class="p-pick">${pick(run ? run.goal : goal)}</div></div>
      ${run ? `<div class="p-sec"><div class="p-k">WORKING ON</div><div class="p-q"><b>${esc((run.ref && nameOf(run.ref) ? `${nameOf(run.ref).name} · ${nameOf(run.ref).sub}` : run.text) || '—').toUpperCase()}</b>${run.ref ? '<small>LINKED TO THE FOLDER, SHOWS IN ITS PROGRESS</small>' : ''}</div></div><button class="p-btn pri" type="button" style="min-height:64px;font-size:14px" data-stop>STOP + SAVE</button><button class="p-btn dash" type="button" data-discard>DISCARD THIS SESSION</button>`
        : `<form class="p-sec" data-start><div class="p-k">WORKING ON (OPTIONAL)</div>${items.length ? `<select class="p-in" name="ref" aria-label="Link to a video, project or song"><option value="">NOT LINKED TO A FOLDER</option>${items.map(([g, l]) => `<optgroup label="${g}">${l.map((x) => `<option value="${esc(x.id)}">${esc(x.name.toUpperCase())} · ${x.sub}</option>`).join('')}</optgroup>`).join('')}</select>` : ''}<input class="p-in" name="t" maxlength="120" placeholder="${items.length ? 'Or a note: e.g. edit day 2' : 'e.g. the door gag, edit day 2'}" autocomplete="off" aria-label="What you are working on"><button class="p-btn pri" type="submit" style="min-height:64px;font-size:14px">START</button></form>
          ${adding ? `<form class="p-sec" data-add><div class="p-k">TIME I FORGOT TO LOG (ENDS NOW)</div><div class="p-form"><input class="p-in" name="m" type="number" min="1" max="960" placeholder="minutes" required aria-label="Minutes"><button class="p-btn" type="submit">ADD</button></div></form>` : '<button class="p-btn dash" type="button" data-more>+ ADD TIME I FORGOT TO LOG</button>'}`}
      <div class="p-sum"><div class="p-k">TODAY SO FAR · ${esc(hm(t.total))}</div>${rows}</div>`;
    if (run) { const c = root.querySelector('[data-clock]'); tick = setInterval(() => { c.textContent = clock(Date.now() - run.start); }, 1000); }
  }
  const act = async (fn) => { try { await fn(); } catch (e) { toast(e.message); } paint(); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.g) { goal = b.dataset.g; paint(); }
    else if (b.dataset.stop !== undefined) act(async () => { const ev = await w.stop('ph'); toast(ev ? 'Saved.' : 'Too short to keep.'); });
    else if (b.dataset.discard !== undefined) act(() => w.discard());
    else if (b.dataset.more !== undefined) { adding = true; paint(); }
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (e.target.matches('[data-start]')) { const ref = String(f.get('ref') || ''); const it = items.flatMap(([, l]) => l).find((x) => x.id === ref); act(() => w.start(goal, String(f.get('t') || '').trim() || (it ? it.name : ''), ref || null)); }
    else if (e.target.matches('[data-add]')) act(async () => { await w.addTime({ goal, minutes: f.get('m') }); adding = false; toast('Time added.'); });
  });
  const again = () => paint();
  bus.addEventListener('events', again); bus.addEventListener('stopwatch', again);
  await paint();
  return () => { clearInterval(tick); bus.removeEventListener('events', again); bus.removeEventListener('stopwatch', again); };
}
