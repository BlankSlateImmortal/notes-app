// TODAY: tasks for the day and side quests (dated things outside your control, with mini-goals, from editable templates).
import { esc, titleCard, openSheet, toast } from './app.js';
import { bus, getSetting, setSetting } from '../js/store.js';
import { addEvent, allEvents } from '../js/event-store.js';
import { tasksFor, dayOf } from '../js/events.js';
import { DEFAULT_TEMPLATES, cleanTemplate, questPayload } from '../js/quests.js';

const TPL = 'quest:templates';
const templates = async () => (await getSetting(TPL, null)) || DEFAULT_TEMPLATES;

const up = (s) => String(s ?? '').toUpperCase();
const dayLabel = (d, today) => { const k = Math.round((Date.parse(`${d}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 864e5); return k === 0 ? 'TODAY' : k === 1 ? 'TOMORROW' : new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short' }).toUpperCase(); };
const questSub = (t, today) => [dayLabel(t.date, today), t.hours ? `${t.hours} H` : '', t.block ? 'BLOCKS THE DAY IN THE PLANNER' : '', t.people?.length ? `WITH ${up(t.people.join(', '))}` : ''].filter(Boolean).join(' · ');

export async function render(root) {
  const day = dayOf(Date.now());
  let level = null, seenAt = null;
  try { const R = await import('../js/review/data.js'); const r = await R.loadReview(); level = r.level?.level ?? null; seenAt = await getSetting('review:seenAt', null); if (seenAt && dayOf(seenAt) !== day) seenAt = null; } catch { /* no review yet */ }
  async function paint() {
    const evs = await allEvents();
    const list = tasksFor(evs, day);
    const coming = [1, 2, 3, 4, 5, 6].map((k) => dayOf(Date.now() + k * 864e5)).flatMap((d) => tasksFor(evs, d).filter((t) => t.side && t.date === d && !t.done));
    const tasks = list.filter((t) => !t.side), quests = list.filter((t) => t.side);
    const open = list.filter((t) => !t.done).length;
    const when = seenAt ? new Date(seenAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase() : '';
    root.innerHTML = `${titleCard('today', 'TODAY', `${new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()} // ${level ? `LV ${level}` : `${open} OPEN`}`)}
      <a class="p-review${seenAt ? '' : ' todo'}" href="#review">${seenAt ? `REVIEW DONE · ${when} · TAP TO REREAD` : 'TODAY\'S REVIEW · NOT READ YET · OPEN IT ▸'}</a>
      <a class="p-review p-log" href="#log">THE LOG · NOTES + STORY ▸</a>
      <section class="p-sec"><div class="p-k">TODAY'S GOALS</div>
        ${tasks.map((t) => `<div class="p-row"><button class="p-chip${t.done ? ' done' : ''}" type="button" data-tick="${esc(t.id)}" aria-pressed="${t.done}"><i>${t.done ? '■' : '□'}</i><span>${esc(t.title)}${t.date < day ? ` <small class="p-k">· FROM ${esc(t.date.slice(5))}</small>` : ''}</span></button><button class="p-x" type="button" data-drop="${esc(t.id)}" aria-label="Remove ${esc(t.title)}">×</button></div>`).join('') || '<div class="p-empty">Nothing yet. Add the one thing that has to happen today.</div>'}
        <form class="p-form" data-add><input class="p-in" name="t" maxlength="120" placeholder="Add a task" autocomplete="off" aria-label="New task"><button class="p-btn" type="submit">ADD</button></form>
      </section>
      <section class="p-sec"><div class="p-k">SIDE QUESTS</div>
        ${quests.map((t) => `<div class="p-q"><div class="p-row"><button class="p-sub${t.done ? ' done' : ''}" type="button" style="border:0;padding:0;min-height:36px" data-tick="${esc(t.id)}"><i>${t.done ? '■' : '□'}</i><b>${esc(up(t.title))}</b></button><button class="p-x" type="button" style="border:0" data-drop="${esc(t.id)}" aria-label="Remove ${esc(t.title)}">×</button></div><small class="p-k">${esc(questSub(t, day))}</small>${t.minis.map((m, k) => `<button class="p-sub${m.done ? ' done' : ''}" type="button" data-mini="${esc(t.id)}:${k}" aria-pressed="${m.done}"><i>${m.done ? '■' : '□'}</i>${esc(m.text)}</button>`).join('')}</div>`).join('') || '<div class="p-empty">No side quest today. A road trip, the yard, a game night: add one so the planner leaves room for it.</div>'}
        ${coming.map((t) => `<div class="p-q pr-later"><div class="p-row"><b>${esc(up(t.title))}</b><button class="p-x" type="button" style="border:0" data-drop="${esc(t.id)}" aria-label="Remove ${esc(t.title)}">×</button></div><small class="p-k">${esc(questSub(t, day))}</small></div>`).join('')}
        <button class="p-btn dash" type="button" data-quest>+ NEW SIDE QUEST ▾ TEMPLATES</button>
      </section>`;
  }
  const onClick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const evs = await allEvents();
    const find = (id) => tasksFor(evs, day).find((t) => t.id === id);
    if (b.dataset.tick) { const t = find(b.dataset.tick); if (t) await addEvent({ kind: 'task', op: t.done ? 'undo' : 'done', ref: t.id }); }
    else if (b.dataset.drop) { await addEvent({ kind: 'task', op: 'drop', ref: b.dataset.drop }); }
    else if (b.dataset.mini) { const [id, k] = b.dataset.mini.split(':'); const t = find(id); if (t) await addEvent({ kind: 'task', op: t.minis[Number(k)]?.done ? 'undo' : 'done', ref: id, mini: Number(k) }); }
    else if (b.dataset.quest !== undefined) questSheet(day);
  };
  const onSubmit = async (e) => {
    e.preventDefault();
    if (!e.target.matches('[data-add]')) return;
    const title = String(new FormData(e.target).get('t') || '').trim();
    if (!title) return;
    try { await addEvent({ kind: 'task', op: 'add', title, date: day }); } catch (err) { toast(err.message); }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  const again = () => paint();
  bus.addEventListener('events', again);
  await paint();
  return () => { bus.removeEventListener('events', again); };
}

/** The side-quest sheet: pick a template, or write one free-form, or edit the templates. */
async function questSheet(today) {
  let editing = null, day = today;
  const paint = async (sheet) => {
    const tpls = await templates();
    if (editing) {
      const t = editing === 'new' ? { name: '', hours: 1, minis: [] } : tpls.find((x) => x.id === editing);
      sheet.el.innerHTML = `<div class="p-k">${editing === 'new' ? 'NEW TEMPLATE' : 'EDIT TEMPLATE'}</div>
        <form data-save class="p-sec"><input class="p-in" name="name" maxlength="40" placeholder="Name" value="${esc(t.name)}" aria-label="Template name" required>
          <input class="p-in" name="hours" type="number" min="0.5" max="16" step="0.5" value="${esc(t.hours)}" aria-label="Hours it blocks">
          <textarea class="p-in" name="minis" placeholder="Mini-goals, one per line (up to 8)" aria-label="Mini-goals">${esc((t.minis || []).join('\n'))}</textarea>
          <button class="p-btn pri" type="submit">SAVE TEMPLATE</button>
          ${editing === 'new' ? '' : '<button class="p-btn" type="button" data-del>DELETE</button>'}
          <button class="p-btn dash" type="button" data-back>CANCEL</button></form>`;
      return;
    }
    sheet.el.innerHTML = `<div class="p-k">NEW SIDE QUEST</div>
      <label class="p-line"><span class="p-k">WHICH DAY</span><input class="p-in" type="date" data-day value="${esc(day)}" min="${esc(today)}" aria-label="Which day" style="max-width:180px"></label>
      ${tpls.map((t) => `<div class="p-row"><button class="p-chip" type="button" data-use="${esc(t.id)}"><span><b>${esc(t.name)}</b><br><small class="p-k">${esc(t.hours)} H · ${t.minis.length} MINI-GOAL${t.minis.length === 1 ? '' : 'S'}</small></span></button></div>`).join('')}
      <form class="p-form" data-free><input class="p-in" name="n" maxlength="120" placeholder="Or type your own" autocomplete="off" aria-label="Side quest name"><button class="p-btn" type="submit">ADD</button></form>
      <a class="p-btn dash" href="#templates" data-close-link>EDIT TEMPLATES ▸</a>
      <button class="p-btn" type="button" data-close>CLOSE</button>`;
  };
  const sheet = openSheet('');
  sheet.el.addEventListener('change', (e) => { if (e.target.matches('[data-day]') && /^\d{4}-\d\d-\d\d$/.test(e.target.value)) day = e.target.value < today ? today : e.target.value; });
  sheet.el.addEventListener('click', (e) => { if (e.target.closest('[data-close-link]')) sheet.close(); });
  sheet.el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const tpls = await templates();
    try {
      if (b.dataset.use) { await addEvent({ kind: 'task', ...questPayload({ template: tpls.find((t) => t.id === b.dataset.use), date: day }) }); sheet.close(); toast('Side quest added.'); return; }
      if (b.dataset.edit) editing = b.dataset.edit; else if (b.dataset.new !== undefined) editing = 'new'; else if (b.dataset.back !== undefined) editing = null;
      else if (b.dataset.del !== undefined) { await setSetting(TPL, tpls.filter((t) => t.id !== editing)); editing = null; }
      else return;
    } catch (err) { toast(err.message); return; }
    paint(sheet);
  });
  sheet.el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      if (e.target.matches('[data-free]')) { await addEvent({ kind: 'task', ...questPayload({ title: f.get('n'), date: day }) }); sheet.close(); toast('Side quest added.'); return; }
      if (e.target.matches('[data-save]')) {
        const tpls = await templates();
        const t = cleanTemplate({ id: editing === 'new' ? undefined : editing, name: f.get('name'), hours: f.get('hours'), minis: f.get('minis') });
        if (!t) throw new Error('A template needs a name.');
        const i = tpls.findIndex((x) => x.id === t.id);
        if (editing === 'new' && i >= 0) t.id += `-${Date.now().toString(36)}`;
        await setSetting(TPL, editing === 'new' || i < 0 ? [...tpls, t] : tpls.map((x) => (x.id === t.id ? t : x)));
        editing = null;
      }
    } catch (err) { toast(err.message); return; }
    paint(sheet);
  });
  paint(sheet);
}
