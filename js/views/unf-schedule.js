// UNF schedule look-alike (School plan 3.3): Monday to Friday, a blue card per class in each day it meets. Format: docs/plans/school-views-spec.md
// section 3. Cards inside a day keep the order the classes were entered in (as UNF's own schedule does); "Sort by time" is an extra.
import { DAYS, timeRange } from '../unf.js';
import { esc, $ } from '../ui.js';

const PIN = '<svg class="us-pin" width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><path d="M7 0a6 6 0 0 0-6 6c0 4.4 6 12 6 12s6-7.6 6-12a6 6 0 0 0-6-6z" fill="#d03d73"/><circle cx="7" cy="6" r="2.2" fill="#fff" opacity=".85"/></svg>';
const minutes = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : 24 * 60; };

export function renderSchedule(el, { data }) {
  let byTime = false;
  const classes = () => (byTime ? [...data.schedule].sort((a, b) => minutes(a.start) - minutes(b.start)) : data.schedule);
  const card = (m) => `
    <article class="us-card">
      <div class="us-code">${esc(m.code)}</div>
      <div class="us-title">${esc(m.title)}</div>
      <div class="us-time">${esc(m.online ? 'Distance Learning' : timeRange(m))}</div>
      <div class="us-place">${PIN}<span>${esc(m.online ? 'Online' : [m.building, m.room].filter((x) => x !== '' && x != null).join(' / '))}</span></div>
    </article>`;
  function draw() {
    const list = classes();
    el.innerHTML = `
    <div class="us">
      <div class="us-tools"><label class="us-sort"><input type="checkbox" id="us-bytime"${byTime ? ' checked' : ''}> Sort by time</label></div>
      <div class="us-grid" role="table" aria-label="Weekly schedule">
        ${DAYS.map(([k, name]) => `
        <div class="us-col" role="rowgroup">
          <div class="us-day" role="columnheader">${esc(name)}</div>
          ${list.filter((m) => m.days.includes(k)).map(card).join('')}
        </div>`).join('')}
      </div>
      ${data.schedule.length ? '' : '<p class="us-empty">No classes yet. Add them under Edit → Schedule.</p>'}
    </div>`;
    $('#us-bytime', el).addEventListener('change', (e) => { byTime = e.target.checked; draw(); });
  }
  draw();
}
