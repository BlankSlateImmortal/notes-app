// The checklist sheet: things you do away from the computer, ticked by hand. Always available (the intentions lock never seals it).
// Data and rules: js/life/tasks.js (a Life collection, so it syncs with the rest of Life).
import { esc } from '../ui.js';
import { loadLife, save } from '../life/data.js';
import { addTask, setDone, editTask, removeTask, clearDone, todo, finished, summary, whenLabel } from '../life/tasks.js';

let open = null;

export async function openTasks() {
  if (open) { open.focus(); return; }
  const L = await loadLife();
  let showDone = false;
  const el = document.createElement('div');
  el.className = 'tk';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Checklist');
  const prev = document.activeElement;
  document.body.appendChild(el);
  open = el;

  const paint = () => {
    const s = summary(L);
    const list = todo(L);
    const done = finished(L);
    el.innerHTML = `<div class="tk-box">
      <div class="tk-head"><div><div class="tk-k">CHECKLIST · AWAY FROM THE COMPUTER</div><h2 class="tk-h">THINGS TO DO</h2></div><button class="tk-x" type="button" data-act="close" aria-label="Close the checklist">✕</button></div>
      <form class="tk-add" autocomplete="off"><label class="tk-sr" for="tk-in">New task</label><input id="tk-in" class="tk-in" maxlength="120" placeholder="Add a task, press Enter (clean the car, rake leaves…)"><button class="tk-plus" type="submit" aria-label="Add the task">+</button></form>
      <ul class="tk-list" aria-live="polite">${list.map((t) => row(t)).join('') || '<li class="tk-empty">NOTHING TO DO. ADD A TASK ABOVE.</li>'}</ul>
      <div class="tk-foot"><span class="tk-k">${s.open} OPEN · ${s.doneToday} DONE TODAY</span>
        ${s.done ? `<button class="tk-link" type="button" data-act="toggle" aria-expanded="${showDone}">${showDone ? 'HIDE' : 'SHOW'} DONE (${s.done})</button>` : ''}</div>
      ${showDone && done.length ? `<ul class="tk-list tk-done">${done.map((t) => row(t)).join('')}</ul><div class="tk-foot"><button class="tk-link" type="button" data-act="clear">CLEAR ALL DONE</button></div>` : ''}
    </div>`;
  };
  const row = (t) => `<li class="tk-row${t.done ? ' is-done' : ''}" data-id="${esc(t.id)}">
    <button class="tk-box-btn" type="button" data-act="tick" role="checkbox" aria-checked="${t.done}" aria-label="${t.done ? 'Untick' : 'Tick off'}: ${esc(t.text)}"><i>${t.done ? '■' : ''}</i></button>
    <span class="tk-t">${esc(t.text)}</span>${t.done ? `<em class="tk-when">${whenLabel(t.doneAt)}</em>` : ''}
    <button class="tk-del" type="button" data-act="del" aria-label="Delete: ${esc(t.text)}">✕</button></li>`;

  const close = () => { document.removeEventListener('keydown', onKey); el.remove(); open = null; prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey);

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = el.querySelector('#tk-in');
    if (addTask(L, input.value)) { await save(L, 'tasks'); paint(); el.querySelector('#tk-in').focus(); } else input.focus();
  });
  el.addEventListener('click', async (e) => {
    if (e.target === el) { close(); return; } // the dim backdrop
    const b = e.target.closest('button');
    if (!b) return;
    const id = b.closest('.tk-row')?.dataset.id;
    const act = b.dataset.act;
    if (act === 'close') close();
    if (act === 'toggle') { showDone = !showDone; paint(); }
    if (act === 'tick' && id) {
      const t = L.tasks.find((x) => x.id === id);
      setDone(L, id, !t?.done);
      await save(L, 'tasks'); paint();
      el.querySelector(`.tk-row[data-id="${CSS.escape(id)}"] .tk-box-btn`)?.focus();
    }
    if (act === 'del' && id) { removeTask(L, id); await save(L, 'tasks'); paint(); el.querySelector('#tk-in')?.focus(); }
    if (act === 'clear') { clearDone(L); await save(L, 'tasks'); showDone = false; paint(); }
  });
  el.addEventListener('dblclick', (e) => { // double-click a task's words to reword it
    const t = e.target.closest('.tk-t'); if (!t) return;
    const id = t.closest('.tk-row').dataset.id;
    const inp = document.createElement('input');
    inp.className = 'tk-in tk-edit'; inp.value = L.tasks.find((x) => x.id === id)?.text || ''; inp.maxLength = 120; inp.setAttribute('aria-label', 'Reword the task');
    t.replaceWith(inp); inp.focus(); inp.select();
    let finished = false;
    const fin = async (keep) => { if (finished) return; finished = true; if (keep) { editTask(L, id, inp.value); await save(L, 'tasks'); } paint(); };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') { ev.stopPropagation(); fin(false); } });
    inp.addEventListener('blur', () => fin(true));
  });
  paint();
  el.querySelector('#tk-in').focus();
  return close;
}
