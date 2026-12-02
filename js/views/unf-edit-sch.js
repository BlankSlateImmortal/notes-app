// UNF edit side, schedule (School plan 2.3). Page: #/v/unf/edit:schedule. One card per class meeting pattern; the week grid shows a
// card in each day it meets, in the order the classes are listed here (UNF's own schedule does it that way), so this list has ↑ ↓.
import { newMeeting, DAYS, fmtTime, codeNoSpace, allCourses, scheduleTerms, defaultScheduleTerm } from '../unf.js';
import { esc, $ } from '../ui.js';

const val = (v) => (v == null ? '' : esc(v));

export function renderScheduleEdit(el, { data, changed }) {
  // courses you could be scheduled in: this term's and planned terms'
  const current = allCourses(data).filter((c) => c.termStatus === 'inprogress' || c.termStatus === 'planned');
  const termNames = () => scheduleTerms(data);
  function draw() {
    el.innerHTML = `
    <div class="ue">
      <div class="ue-head"><h1>Schedule</h1><p class="ue-sub">Your classes for the term in progress and the next one (each class picks its term; the schedule has a tab per term). Each one shows in every day it meets. The order here is the order on the schedule.</p></div>
      <div id="ue-meets">${data.schedule.map((m, i) => `
        <fieldset class="ue-course" data-id="${esc(m.id)}">
          <legend>Class ${i + 1}</legend>
          ${termNames().length ? `<label class="ue-sm">Term <select data-k="term">${termNames().map((t) => `<option${(m.term || defaultScheduleTerm(data)) === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
          ${current.length ? `<label class="ue-wide">Fill from a course you entered <select data-pick><option value="">(type it below)</option>${current.map((c) => `<option value="${esc(c.id)}"${m.courseId === c.id ? ' selected' : ''}>${esc([c.subject, c.number].filter(Boolean).join(' '))} ${esc(c.title)} (${esc(c.term)})</option>`).join('')}</select></label>` : ''}
          <div class="ue-grid">
            <label class="ue-sm">Code <input data-k="code" value="${val(m.code)}" placeholder="ABC1234" autocapitalize="characters" autocomplete="off"></label>
            <label class="ue-wide">Title <input data-k="title" value="${val(m.title)}" autocomplete="off"></label>
          </div>
          <div class="ue-days" role="group" aria-label="Days it meets">${DAYS.map(([k, l]) => `<label class="ue-day${m.days.includes(k) ? ' is-on' : ''}"><input type="checkbox" data-day="${k}"${m.days.includes(k) ? ' checked' : ''}> ${l.slice(0, 3)}</label>`).join('')}</div>
          <div class="ue-grid">
            <label class="ue-sm">Starts <input type="time" data-k="start" value="${val(m.start)}"></label>
            <label class="ue-sm">Ends <input type="time" data-k="end" value="${val(m.end)}"></label>
            <label class="ue-chk"><input type="checkbox" data-k="online"${m.online ? ' checked' : ''}> Online (Distance Learning)</label>
            ${m.online ? '' : `<label class="ue-sm">Building <input data-k="building" value="${val(m.building)}" inputmode="numeric" placeholder="15" autocomplete="off"></label>
            <label class="ue-sm">Room <input data-k="room" value="${val(m.room)}" placeholder="1203" autocomplete="off"></label>`}
          </div>
          <div class="ue-nums"><span>Shows <b>${esc(m.code || 'code')}</b></span><span><b>${esc(m.online ? 'Distance Learning' : (fmtTime(m.start) && fmtTime(m.end) ? `${fmtTime(m.start)} – ${fmtTime(m.end)}` : 'time'))}</b></span><span><b>${esc(m.online ? 'Online' : (m.building || m.room ? `${m.building || '?'} / ${m.room || '?'}` : 'room'))}</b></span></div>
          <div class="ue-actions">
            <button class="ue-btn ue-btn--light" type="button" data-move="-1"${i === 0 ? ' disabled' : ''}>↑ Up</button>
            <button class="ue-btn ue-btn--light" type="button" data-move="1"${i === data.schedule.length - 1 ? ' disabled' : ''}>↓ Down</button>
            <button class="ue-btn ue-btn--danger" type="button" data-del>Delete</button>
          </div>
        </fieldset>`).join('') || '<p class="ue-empty">No classes yet.</p>'}</div>
      <button class="ue-btn" id="ue-addmeet" type="button">+ Add a class</button>
    </div>`;
  }
  draw();
  const meet = (e) => data.schedule.find((m) => m.id === e.target.closest('[data-id]')?.dataset.id);
  el.addEventListener('click', (e) => {
    if (e.target.id === 'ue-addmeet') { const prev = data.schedule[data.schedule.length - 1]; data.schedule.push({ ...newMeeting(), term: prev?.term || defaultScheduleTerm(data) }); changed(); draw(); const last = [...el.querySelectorAll('[data-id]')].pop(); last?.scrollIntoView({ block: 'center' }); $('input', last)?.focus(); return; }
    const m = meet(e);
    if (!m) return;
    const i = data.schedule.indexOf(m);
    if (e.target.closest('[data-del]')) { if (!confirm(`Delete ${m.code || 'this class'}?`)) return; data.schedule.splice(i, 1); changed(); draw(); }
    const mv = e.target.closest('[data-move]');
    if (mv) { const j = i + Number(mv.dataset.move); if (j < 0 || j >= data.schedule.length) return; data.schedule.splice(j, 0, data.schedule.splice(i, 1)[0]); changed(); draw(); }
  });
  const field = (e) => {
    const t = e.target;
    const m = meet(e);
    if (!m) return;
    if (t.dataset.pick !== undefined) {
      if (e.type !== 'change') return;
      const c = current.find((x) => x.id === t.value);
      m.courseId = c?.id || null;
      if (c) { m.code = codeNoSpace(c); m.title = c.title || m.title; m.term = c.term || m.term; }
      changed(); draw(); return;
    }
    if (t.dataset.day) { const set = new Set(m.days); if (t.checked) set.add(t.dataset.day); else set.delete(t.dataset.day); m.days = DAYS.map(([k]) => k).filter((k) => set.has(k)); t.closest('.ue-day').classList.toggle('is-on', t.checked); changed(); return; }
    const k = t.dataset.k;
    if (!k) return;
    m[k] = t.type === 'checkbox' ? t.checked : t.value;
    changed();
    if ((k === 'online' || k === 'term') && e.type === 'change') { draw(); return; }
    const n = t.closest('[data-id]').querySelector('.ue-nums');
    n.innerHTML = `<span>Shows <b>${esc(m.code || 'code')}</b></span><span><b>${esc(m.online ? 'Distance Learning' : (fmtTime(m.start) && fmtTime(m.end) ? `${fmtTime(m.start)} – ${fmtTime(m.end)}` : 'time'))}</b></span><span><b>${esc(m.online ? 'Online' : (m.building || m.room ? `${m.building || '?'} / ${m.room || '?'}` : 'room'))}</b></span>`;
  };
  el.addEventListener('input', field);
  el.addEventListener('change', field);
}
