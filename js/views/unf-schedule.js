// UNF schedule look-alike (School plan 3.3): Monday to Friday, a blue card per class in each day it meets. Format: docs/plans/school-views-spec.md
// section 3. Cards inside a day keep the order the classes were entered in (as UNF's own schedule does); "Sort by time" is an extra.
import { DAYS, timeRange, scheduleTabs, defaultScheduleTerm } from '../unf.js';
import { esc, $ } from '../ui.js';

// a small pushpin like the reference's (round rose head, thin grey needle)
const PIN = '<svg class="us-pin" width="9" height="15" viewBox="0 0 9 15" aria-hidden="true"><path d="M4.5 8.5v6" stroke="#9aa0a6" stroke-width="1.4" stroke-linecap="round"/><circle cx="4.5" cy="4.5" r="4.2" fill="#d03d73"/><circle cx="3.2" cy="3.2" r="1.2" fill="#fff" opacity=".55"/></svg>';
const minutes = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : 24 * 60; };

export function renderSchedule(el, { data }) {
  let byTime = false;
  // UNF's term selector: one tab per term (the one in progress and the next), the schedule below shows that term's classes
  const terms = scheduleTabs(data); // this term and the next, by date
  let term = defaultScheduleTerm(data);
  const inTerm = (m) => !terms.length || (m.term || defaultScheduleTerm(data)) === term;
  const classes = () => { const l = data.schedule.filter(inTerm); return byTime ? l.sort((a, b) => minutes(a.start) - minutes(b.start)) : l; };
  const card = (m) => `
    <article class="us-card">
      <div class="us-code">${esc(m.code)}</div>
      <div class="us-title">${esc(m.title)}</div>
      <div class="us-time">${esc(m.online ? 'Distance Learning' : timeRange(m))}</div>
      <div class="us-place">${PIN}<span>${esc(m.online ? 'Online' : [m.building, m.room].filter((x) => x !== '' && x != null).join(' / '))}</span></div>
    </article>`;
  function draw() {
    const list = classes();
    const online = list.filter((m) => m.online); // Distance Learning classes sit in their own row under the week, not in the days
    el.innerHTML = `
    <div class="us">
      ${terms.length ? `<div class="us-terms" role="tablist" aria-label="Term">${terms.map((t) => `<button class="us-term${t === term ? ' is-on' : ''}" type="button" role="tab" aria-selected="${t === term}" data-term="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <div class="us-tools"><label class="us-sort"><input type="checkbox" id="us-bytime"${byTime ? ' checked' : ''}> Sort by time</label></div>
      <div class="us-grid" role="table" aria-label="Weekly schedule">
        ${DAYS.map(([k, name]) => `
        <div class="us-col" role="rowgroup">
          <div class="us-day" role="columnheader">${esc(name)}</div>
          ${list.filter((m) => !m.online && m.days.includes(k)).map(card).join('')}
        </div>`).join('')}
        ${online.length ? `<div class="us-band" role="columnheader">Online</div>${online.map(card).join('')}` : ''}
      </div>
      ${list.length ? '' : `<p class="us-empty">No classes${terms.length ? ` for ${esc(term)}` : ''} yet. Add them under Edit → Schedule.</p>`}
    </div>`;
    $('#us-bytime', el).addEventListener('change', (e) => { byTime = e.target.checked; draw(); });
    el.querySelectorAll('.us-term').forEach((b) => b.addEventListener('click', () => { term = b.dataset.term; draw(); el.querySelector(`.us-term[data-term="${CSS.escape(term)}"]`)?.focus(); }));
  }
  draw();
}
