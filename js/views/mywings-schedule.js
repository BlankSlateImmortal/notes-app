// myWings → Student → Schedule tab (#/v/mywings/student/schedule): a copy of the real tab's week view, filled from the School
// data (js/unf.js, the same classes the School Schedule page shows). The School Schedule page itself is not touched.
// Look (from the user's screenshot of the real tab): a two-button term switch, five navy day headers, light-blue class cards
// "CODE: Title / time / pin building / room", "No Classes" on an empty day, and an "Other" band for online classes.
import { esc } from '../ui.js';
import { DAYS, scheduleTabs, defaultScheduleTerm } from '../unf.js';

const PIN = '<svg class="mws-pin" viewBox="0 0 10 18" aria-hidden="true"><circle cx="5" cy="5" r="4.6" fill="#555"/><circle cx="3.6" cy="3.4" r="1.3" fill="#9a9a9a"/><rect x="4" y="9" width="2" height="8.5" fill="#555"/></svg>';

const mins = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : Infinity; };
const clock = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  if (!m) return '';
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
const when = (m) => (clock(m.start) && clock(m.end) ? `${clock(m.start)} - ${clock(m.end)}` : '');
const where = (m) => [m.building, m.room].filter((x) => x !== '' && x != null).join(' / ');
const name = (m) => [m.code, m.title].filter(Boolean).join(': ');

export function renderMyWingsSchedule(el, { data }) {
  const terms = scheduleTabs(data);
  let term = defaultScheduleTerm(data);
  const inTerm = (m) => !terms.length || (m.term || defaultScheduleTerm(data)) === term;

  const card = (m) => `<div class="mws-card"><b>${esc(name(m))}</b>${when(m) ? `<span>${esc(when(m))}</span>` : ''}${where(m) ? `<span>${PIN}${esc(where(m))}</span>` : ''}</div>`;
  const other = (m) => `<div class="mws-card mws-o"><b>${esc(name(m))}</b><span>Online (DL)</span></div>`;

  function draw(focusTerm) {
    const list = (data.schedule || []).filter(inTerm);
    const inPerson = list.filter((m) => !m.online).sort((a, b) => mins(a.start) - mins(b.start));
    const online = list.filter((m) => m.online);
    el.innerHTML = `<div class="mws">
      ${terms.length ? `<div class="mws-terms" role="tablist" aria-label="Term">${terms.map((t) => `<button type="button" role="tab" class="mws-term${t === term ? ' on' : ''}" aria-selected="${t === term}" data-term="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <div class="mws-week">${DAYS.map(([k, day]) => {
        const today = inPerson.filter((m) => (m.days || []).includes(k));
        return `<div class="mws-day"><div class="mws-h">${esc(day)}</div>${today.length ? today.map(card).join('') : '<i class="mws-none">No Classes</i>'}</div>`;
      }).join('')}</div>
      ${online.length ? `<div class="mws-band">Other</div><div class="mws-other">${online.map(other).join('')}</div>` : ''}
    </div>`;
    el.querySelectorAll('.mws-term').forEach((b) => b.addEventListener('click', () => { term = b.dataset.term; draw(term); }));
    if (focusTerm) el.querySelector(`.mws-term[data-term="${CSS.escape(focusTerm)}"]`)?.focus();
  }
  draw();
}
