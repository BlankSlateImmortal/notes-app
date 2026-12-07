// TEMPLATES (board PH_QUEST): side quests with their mini-goals already attached. Edit the mini-goals one by one, tag people from the
// People log, say whether it blocks the whole day (the planner then books nothing that day), save or delete. The app suggests a
// template after you type the same side quest twice.
import { esc, titleCard, toast } from './app.js';
import { getSetting, setSetting } from '../js/store.js';
import { allEvents } from '../js/event-store.js';
import { loadLife } from '../js/life/data.js';
import { DEFAULT_TEMPLATES, cleanTemplate, suggestTemplates } from '../js/quests.js';

const TPL = 'quest:templates';
const up = (s) => String(s ?? '').toUpperCase();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'S'}`;
const summary = (t) => `${plural(t.minis.length, 'MINI-GOAL')} · ${t.hours} H · ${t.people?.length ? `WITH ${up(t.people.join(', '))}` : 'NO PEOPLE'}${t.block ? ' · BLOCKS THE DAY' : ''}`;

export async function render(root) {
  let tpls = (await getSetting(TPL, null)) || DEFAULT_TEMPLATES;
  let people = [];
  try { people = ((await loadLife()).people || []).map((p) => p.name).filter(Boolean); } catch { /* People log is on the laptop side */ }
  const sideTasks = (await allEvents()).filter((e) => e.kind === 'task' && e.op === 'add' && e.side).map((e) => ({ side: true, title: e.title, minis: (e.minis || []).map((m) => ({ text: m })) }));
  let open = null, draft = null; // the template being edited, and its unsaved copy

  const editor = (t) => `<div class="p-q pt-edit">
      <input class="p-in" name="name" maxlength="40" value="${esc(t.name)}" placeholder="Name" aria-label="Template name" data-f="name">
      <div class="p-k">MINI-GOALS</div>
      ${t.minis.map((m, i) => `<div class="p-row"><span class="pt-mini">□ ${esc(up(m))}</span><button class="p-x" type="button" data-rm="${i}" aria-label="Remove ${esc(m)}">×</button></div>`).join('') || '<div class="p-empty">None yet.</div>'}
      <form class="p-form" data-mini><input class="p-in" name="m" maxlength="120" placeholder="+ ADD A MINI-GOAL" autocomplete="off" aria-label="New mini-goal"><button class="p-btn" type="submit">ADD</button></form>
      <div class="p-k">TAG PEOPLE</div>
      <div class="pt-chips">${people.length ? people.map((p) => `<button type="button" class="pt-chip" data-person="${esc(p)}" aria-pressed="${t.people?.includes(p) ? 'true' : 'false'}">${esc(up(p))}</button>`).join('') : '<span class="p-empty">ADD PEOPLE IN THE PEOPLE LOG (PRIVATE SPACE) TO TAG THEM.</span>'}</div>
      <div class="p-line"><span class="p-k">HOURS IT TAKES</span><input class="p-in pt-h" type="number" min="0.5" max="16" step="0.5" value="${esc(t.hours)}" data-f="hours" aria-label="Hours"></div>
      <div class="p-line"><span class="p-k">BLOCKS THE DAY</span><button type="button" class="pt-chip" data-block aria-pressed="${t.block ? 'true' : 'false'}">${t.block ? 'YES' : 'NO'}</button></div>
      <button class="p-btn pri" type="button" data-save>SAVE TEMPLATE</button>
      ${tpls.some((x) => x.id === t.id) ? `<button class="p-btn" type="button" data-del>${draft?.armed ? 'SURE? TAP AGAIN' : 'DELETE'}</button>` : ''}
      <button class="p-btn dash" type="button" data-cancel>CANCEL</button></div>`;

  function paint() {
    const sugg = suggestTemplates(sideTasks, tpls);
    root.innerHTML = `${titleCard('today', 'TEMPLATES', `SIDE QUESTS // ${tpls.length} SAVED`)}
      <section class="p-sec"><div class="p-k" style="line-height:1.6">A TEMPLATE IS A SIDE QUEST WITH ITS MINI-GOALS ALREADY ATTACHED. THE APP SUGGESTS ONE AFTER YOU REPEAT A QUEST TWICE.</div>
        ${sugg.map((s) => `<div class="p-q pt-sugg"><b>${esc(up(s.name))}</b><small>YOU ADDED THIS ${s.count} TIMES · SAVE IT AS A TEMPLATE?</small><button class="p-btn" type="button" data-sugg="${esc(s.name)}">SAVE AS TEMPLATE</button></div>`).join('')}
        ${tpls.map((t) => (open === t.id ? `<div class="pt-head"><b>${esc(up(t.name))}</b><span class="pt-tag">EDITING</span></div>${editor(draft)}`
          : `<button class="p-q pt-row" type="button" data-open="${esc(t.id)}"><b>${esc(up(t.name))}</b><small>${esc(summary(t))}</small></button>`)).join('')}
        ${open === 'new' ? `<div class="pt-head"><b>NEW TEMPLATE</b><span class="pt-tag">EDITING</span></div>${editor(draft)}` : '<button class="p-btn dash" type="button" data-new>+ NEW TEMPLATE</button>'}
        <a class="p-btn" href="#today">◂ BACK TO TODAY</a></section>`;
  }
  const keep = () => { root.querySelectorAll('[data-f]').forEach((i) => { draft[i.dataset.f] = i.value; }); };
  async function save() {
    keep();
    const t = cleanTemplate({ ...draft, id: open === 'new' ? undefined : open });
    if (!t) { toast('A template needs a name.'); return; }
    if (open === 'new' && tpls.some((x) => x.id === t.id)) t.id += `-${Date.now().toString(36)}`;
    tpls = open === 'new' ? [...tpls, t] : tpls.map((x) => (x.id === open ? t : x));
    await setSetting(TPL, tpls); open = null; draft = null; toast('Template saved.');
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.open) { open = b.dataset.open; draft = { ...tpls.find((t) => t.id === open) }; draft.minis = [...draft.minis]; draft.people = [...(draft.people || [])]; }
      else if (b.dataset.new !== undefined) { open = 'new'; draft = { name: '', hours: 1, minis: [], people: [], block: false }; }
      else if (b.dataset.sugg) { const s = suggestTemplates(sideTasks, tpls).find((x) => x.name === b.dataset.sugg); open = 'new'; draft = { name: s.name, hours: 1, minis: s.minis.slice(0, 8), people: [], block: false }; }
      else if (b.dataset.rm !== undefined) { keep(); draft.minis.splice(+b.dataset.rm, 1); }
      else if (b.dataset.person) { keep(); const p = b.dataset.person; draft.people = draft.people.includes(p) ? draft.people.filter((x) => x !== p) : [...draft.people, p]; }
      else if (b.dataset.block !== undefined) { keep(); draft.block = !draft.block; }
      else if (b.dataset.save !== undefined) await save();
      else if (b.dataset.del !== undefined) { if (!draft.armed) { keep(); draft.armed = true; } else { tpls = tpls.filter((t) => t.id !== open); await setSetting(TPL, tpls); open = null; draft = null; toast('Template deleted.'); } }
      else if (b.dataset.cancel !== undefined) { open = null; draft = null; }
      else return;
    } catch (err) { toast(err.message); }
    paint();
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.matches('[data-mini]')) return;
    const m = String(new FormData(e.target).get('m') || '').trim();
    if (!m) return;
    keep();
    if (draft.minis.length >= 8) { toast('Up to 8 mini-goals.'); return; }
    draft.minis.push(m); paint(); root.querySelector('[data-mini] input')?.focus();
  });
  paint();
}
