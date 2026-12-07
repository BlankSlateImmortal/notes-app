// One Writing cabinet (plan S12 step 12.2, board WR2): its four project folders with their stage, the finished shelf, the stages
// of a project, this cabinet's numbers and the new-project form. At #/v/writing/cabinet/<cabinet>; a folder opens its project page.
import { trailHtml, remember } from '../trail.js';
import { esc, toast } from '../ui.js';
import { listNotes, getSetting, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { customOrbits } from '../stars/data.js';
import { cabinetsOf } from '../stars/cabinets.js';
import { cabinetView, STEPS, hm } from '../stars/wr-model.js';
import * as A from '../stars/page-actions.js';
import { setCard } from '../shell.js';

const up = (s) => String(s ?? '').toUpperCase();
const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
export const cabinetHref = (id) => `#/v/writing/cabinet/${encodeURIComponent(id)}`;
export const projectHref = (id) => `#/v/writing/${encodeURIComponent(id)}/project`;

export async function render(root, { cabId }) {
  const ac = new AbortController();
  let V = null, msg = '';
  root.innerHTML = '<div class="wc" style="--sc:#6f7dff;--sci:#05061f"><section class="wc-main" aria-label="Cabinet"></section><aside class="wc-side" aria-label="Cabinet side"></aside></div>';
  const main = root.querySelector('.wc-main'), side = root.querySelector('.wc-side');

  async function load() {
    const [notes, events, stored, custom] = await Promise.all([listNotes('writing').catch(() => []), allEvents().catch(() => []), getSetting('stars:cabinets', null), customOrbits().catch(() => ({}))]);
    const cab = cabinetsOf('writing', { stored, notes: notes.filter((n) => !n.deleted), customOrbits: custom.writing || [] }).find((c) => c.id === cabId);
    if (!cab) return null;
    return cabinetView({ cab, notes, events, yearGoal: await A.getYearGoal(cab.id) });
  }

  function draw() {
    if (!V) { main.innerHTML = '<p class="wc-empty">There is no cabinet by that name. Go back to the star and pick one.</p>'; side.innerHTML = ''; return; }
    setCard({ star: 'writing', title: V.name, meta: 'Writing // cabinet', actions: (remember('writing', { cab: { id: cabId, name: V.name } }), trailHtml('writing', 'cabinet')) });
    const S = V.stats;
    main.innerHTML = `<div class="wc-h"><div class="wc-name">${esc(up(V.name))}</div><span class="ui-k">${V.used} OF 4 SLOTS USED</span></div>
      <div class="wc-drawer">
        ${V.folders.map((f) => `<a class="wc-fold" href="${projectHref(f.id)}"><i class="wc-fill" style="width:${Math.max(4, Math.round(f.fill * 100))}%"></i>
          <div class="wc-fh"><b>${esc(up(f.title))}</b><span class="ui-chip red">${esc(f.stage)}</span></div><div class="ui-k">${esc(f.line)}</div></a>`).join('')}
        ${V.free ? `<button type="button" class="ui-btn dash wc-new" data-act="new">+ NEW PROJECT IN THIS CABINET · SLOT ${V.used + 1}</button>` : ''}
        <div class="ui-k wc-handle" aria-hidden="true">▬▬▬▬ CABINET HANDLE ▬▬▬▬</div>
      </div>
      <div class="ui-card"><div class="wc-fh"><div class="ui-k ink">FINISHED · ${V.shelf.length} · THEY LEFT THE DRAWER, EVERYTHING STAYS OPENABLE</div><a class="ui-btn wc-sm" href="#/s/writing">SHELF ▸</a></div>
        ${V.shelf.slice(0, 5).map((s) => `<a class="ui-row wc-sh" href="${projectHref(s.id)}"><span class="ink">${esc(up(s.title))}</span><b class="dim">${n0(s.words)} W · ${esc(s.when)}</b></a>`).join('') || '<div class="ui-k">NOTHING FINISHED HERE YET. MARK DONE ON A PROJECT AND IT MOVES HERE.</div>'}</div>`;
    const leadAt = V.lead ? V.lead.index : -1;
    side.innerHTML = `<div class="ui-card"><div class="ui-k ink">THE STAGES OF A PROJECT</div>
        <div class="wc-steps" role="list">${STEPS.map((s, i) => `<div class="wc-step${i < leadAt ? ' done' : i === leadAt ? ' now' : ''}" role="listitem"><b>${s.name}</b><span>${i === leadAt ? 'NOW' : s.what}</span></div>`).join('')}</div>
        <div class="ui-k wc-lh">${V.lead ? `${esc(up(V.lead.title))} IS HERE. ` : ''}YOU MOVE A PROJECT FORWARD YOURSELF; NOTHING ADVANCES ON ITS OWN.</div></div>
      <div class="ui-card"><div class="ui-k ink">THIS CABINET</div>
        <div class="ui-row"><span>WORDS · LAST 30 DAYS</span><b>${n0(S.words30)}</b></div>
        <div class="ui-row"><span>WRITING TIME · LAST 30 DAYS</span><b>${hm(S.min30)}</b></div>
        <div class="ui-row"><span>WORDS PER HOUR</span><b>${S.wph == null ? '—' : n0(S.wph)}</b></div>
        <div class="ui-row"><span>FINISHED THIS YEAR</span><b>${S.finishedYear}</b></div>
        ${S.yearGoal ? `<div class="ui-bar"><i style="width:${Math.min(100, Math.round((S.finishedYear / S.yearGoal) * 100))}%;background:var(--sc)"></i></div>` : ''}
        <form class="wc-yg" data-form="year"><span class="ui-k">${S.yearGoal ? `YEAR GOAL · ${S.yearGoal} FINISHED · ${S.finishedYear} OF ${S.yearGoal} (OPTIONAL)` : 'YEAR GOAL · NONE (OPTIONAL)'}</span>
          <input name="g" type="number" min="0" max="1000" inputmode="numeric" value="${S.yearGoal || ''}" placeholder="0" aria-label="Finished pieces to aim for this year"><button class="ui-btn wc-sm" type="submit">SET</button></form></div>
      <form class="ui-card wc-form dash" data-form="new"><div class="ui-k ink">NEW PROJECT</div>
        <div class="wc-flds">
          <label class="wc-fld"><span>PROJECT NAME</span><input name="t" maxlength="120" required placeholder="[ TITLE ]" autocomplete="off"></label>
          <label class="wc-fld"><span>WORD GOAL</span><input name="g" type="number" min="50" max="500000" inputmode="numeric" placeholder="2,000 · OPTIONAL"></label>
          <label class="wc-fld"><span>STAGE TO START AT</span><select name="s">${STEPS.slice(0, 4).map((s, i) => `<option value="${i}">${s.name}</option>`).join('')}</select></label>
          <label class="wc-fld"><span>LINK A CANVAS</span><select name="c"><option value="">NONE</option><option value="1">NEW BOARD</option></select></label>
        </div>
        <button class="ui-btn pri" type="submit" ${V.free ? '' : 'disabled aria-disabled="true"'}>MAKE PROJECT</button>
        ${V.free ? '' : '<div class="ui-k">THIS CABINET IS FULL. FINISH ONE TO FREE A SLOT.</div>'}${msg ? `<div class="ui-k wc-msg" role="status">${esc(msg)}</div>` : ''}</form>
      <div class="ui-k wc-lh">LIMIT OF 4 OPEN PROJECTS PER CABINET, SAME AS YOUTUBE. A FINISHED ONE FREES THE SLOT. LOOSE IDEAS HAS NO LIMIT.</div>`;
  }

  async function refresh() { V = await load(); draw(); }

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="new"]')) { const t = root.querySelector('.wc-form [name="t"]'); t?.scrollIntoView({ block: 'center', behavior: 'smooth' }); t?.focus(); }
  }, { signal: ac.signal });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, d = new FormData(f);
    try {
      if (f.dataset.form === 'new') {
        const n = await A.makeProject(cabId, { title: d.get('t'), goal: d.get('g'), stage: d.get('s'), canvas: !!d.get('c') });
        location.hash = projectHref(n.id); return;
      }
      if (f.dataset.form === 'year') { await A.setYearGoal(cabId, d.get('g') || 0); msg = ''; toast('Year goal saved.'); }
    } catch (err) { msg = err.message || 'Could not save that.'; }
    await refresh();
  }, { signal: ac.signal });
  bus.addEventListener('notes', () => refresh().catch(() => {}), { signal: ac.signal });
  await refresh();
  return () => ac.abort();
}
