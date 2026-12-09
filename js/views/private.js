// The private space (plan S9; board S1): one lock (the Lies code) opens School and the private parts of Life, the People log and the
// full review log. It stays open only while you are in here (or in School / Life); leaving anywhere else closes it again (js/app.js).
//   #/private          the doorway: School + Life wings on the left, the People log on the right
//   #/private/log      the full review log, newest day first
import { esc, toast } from '../ui.js';
import { bus, listNotes, getSetting } from '../store.js';
import { allEvents } from '../event-store.js';
import { hm } from '../events.js';
import { loadLife, save } from '../life/data.js';
import * as Pp from '../private/people.js';
import { reviewLog } from '../review/build.js';
import { dayNow } from '../review/day.js';
import * as goals from '../goals.js';
import * as lies from '../cabinet/lies.js';

const up = (s) => String(s || '').toUpperCase();
const STAR = '<svg class="pv-gl" viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"/></svg>';
const LIFE = [
  ['MONEY', 'OVERVIEW · MOVE-OUT + PARENTS FUNDS', '#/life/301'], ['SPENDING', 'BUDGETS + TRANSACTIONS', '#/life/304'], ['HOUSING', 'PLACES YOU ARE LOOKING AT', '#/life/306'],
  ['FOOD', 'DORMANT · THERE WHEN YOU USE IT', '#/life/101'], ['WORKOUT', 'DORMANT · THERE WHEN YOU USE IT', '#/life/201'],
];
const SCHOOL = [
  ['CANVAS', 'COURSES + MONTHLY GRADES', '#/v/school'], ['GRADES', 'UNF VIEW GRADES', '#/v/unf-grades'], ['SCHEDULE', 'WEEK VIEW BY TERM', '#/v/unf-schedule'],
  ['DEGREE WORKS', 'DEGREE EVALUATION', '#/v/unf'], ['EDIT', 'ENTER + SYNC SCHOOL DATA', '#/v/unf-edit'],
];
const WHY = { side: 'A SIDE QUEST', tired: 'TIRED', else: 'SOMETHING ELSE' };
const fmtMD = (b) => { if (!b) return '—'; const [m, d] = b.slice(-5).split('-').map(Number); return `${Pp.MONTHS[m - 1].slice(0, 3).toUpperCase()} ${d}`; };
const dayLabel = (d) => { const x = new Date(`${d}T12:00:00`); return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase(); };
const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'TODAY' : d < 7 ? `${d} D AGO` : d < 60 ? `${Math.floor(d / 7)} W AGO` : `${Math.floor(d / 30)} MO AGO`; };
const lastSeen = (p) => Math.max(p.createdAt || 0, ...(p.notes || []).map((n) => n.at), ...(p.gifts || []).map((g) => Date.parse(`${g.date}T12:00:00`) || 0));

function head(sub) {
  return `<header class="pv-tc"><div class="pv-ht"></div>${STAR}<i class="pv-br a"></i><i class="pv-br b"></i><i class="pv-br c"></i><i class="pv-br d"></i>
    <span class="pv-t">PRIVATE SPACE</span><span class="pv-m"><b>●</b> REC · LOCKED // ${esc(sub)}</span>
    <div class="pv-act"><span class="pv-chip">▣ LOCKED · CLOSES WHEN YOU LEAVE</span><button class="pv-btn dash" type="button" data-leave>LEAVE QUIETLY ▸</button></div></header>`;
}

function hubHtml(L, open, month, today) {
  const people = Pp.everyone(L);
  const soon = Pp.upcoming(L, today, 30);
  const sorted = people.slice().sort((a, b) => (Pp.daysUntil(a.birthday, today) ?? 999) - (Pp.daysUntil(b.birthday, today) ?? 999) || a.name.localeCompare(b.name));
  const p = open && people.find((x) => x.id === open);
  const inMonth = Pp.inMonth(L, month);
  return `${head('SCHOOL + LIFE')}<div class="pv-crt" aria-hidden="true"></div>
  <div class="pv-grid">
    <div class="pv-col">
      <section class="pv-card"><div class="pv-k ink">ONE DOORWAY, TWO WINGS</div>
        <div class="pv-wings"><a href="#/v/mywings" class="pv-wing"><b>SCHOOL</b><span class="pv-k">REAL DATA · AS BUILT</span></a><a href="#/life/301" class="pv-wing"><b>LIFE</b><span class="pv-k">MONEY · PEOPLE · LOG</span></a></div>
        ${SCHOOL.map(([n, s, href]) => `<a class="pv-row link" href="${href}"><b>${n}</b><span>${s}</span></a>`).join('')}
        <div class="pv-k">NOTHING HERE SHOWS IN THE SKY OR ON ANY PUBLIC PAGE. THE REVIEW ONLY SAYS "A BIRTHDAY IN 3 DAYS", WITHOUT THE NAME.</div></section>
      <section class="pv-card grow"><div class="pv-row h"><span class="pv-h">LIFE · TRIMMED</span><span class="pv-k">${LIFE.length + 2} KEPT</span></div>
        ${LIFE.map(([n, s, href]) => `<a class="pv-row link" href="${href}"><b>${n}</b><span>${s}</span></a>`).join('')}
        <a class="pv-row link" href="#/private" data-focus-people><b>PEOPLE</b><span>LOG OF FRIENDS · ${people.length}</span></a>
        <a class="pv-row link" href="#/private/log"><b>DAILY LOG</b><span>THE FULL REVIEW LOG</span></a>
        <div class="pv-k pv-note">MOVED OUT OF THE MENUS: THE LEDGER (P303) AND THE TAX YEAR (P305). NOTHING WAS DELETED: TYPE 303 OR 305 AT LIFE'S PROMPT.</div></section>
    </div>
    <section class="pv-card pv-people" aria-label="People log">
      <div class="pv-row h"><span class="pv-h big">PEOPLE LOG</span>
        <form class="pv-add" data-add-person><input class="pv-in" name="name" maxlength="60" placeholder="Name" autocomplete="off" aria-label="Name"><input class="pv-in sm" name="bday" maxlength="20" placeholder="Birthday (Jul 14)" autocomplete="off" aria-label="Birthday"><button class="pv-btn" type="submit">+ ADD A PERSON</button></form></div>
      <div class="pv-k">PRIVATE · SYNCED PHONE + LAPTOP THROUGH YOUR PRIVATE DATA REPO · NEVER IN THE PUBLIC CODE</div>
      ${soon.length ? `<div class="pv-soon">${soon.slice(0, 4).map((s) => `<button type="button" data-open="${esc(s.id)}">${esc(up(s.name))} · ${Pp.whenLabel(s.in)}${s.turns ? ` · TURNS ${s.turns}` : ''}</button>`).join('')}</div>` : ''}
      <div class="pv-pp head"><span>NAME</span><span>LATEST NOTE</span><span>NEXT DATE</span><span>LAST SEEN</span></div>
      <div class="pv-list">${sorted.map((x) => { const n = Pp.daysUntil(x.birthday, today); return `<button type="button" class="pv-pp${x.id === open ? ' on' : ''}" data-open="${esc(x.id)}"><b>${esc(up(x.name))}</b><span>${esc((x.notes || []).slice(-1)[0]?.text || '')}</span><span>${x.birthday ? `${fmtMD(x.birthday)}${n !== null && n <= 30 ? ` · ${Pp.whenLabel(n)}` : ''}` : '—'}</span><span class="pv-k">${ago(lastSeen(x))}</span></button>`; }).join('') || '<p class="pv-empty">No one yet. Add a friend: a name is enough, a birthday if you know it.</p>'}</div>
      <div class="pv-two">
        ${p ? `<div class="pv-card ink"><div class="pv-row h"><span class="pv-k ink">OPEN PERSON</span><button class="pv-x" type="button" data-del-person="${esc(p.id)}">REMOVE</button></div>
          <form class="pv-fld" data-edit-person="${esc(p.id)}"><label><span>NAME</span><input class="pv-in" name="name" value="${esc(p.name)}" maxlength="60"></label><label><span>BIRTHDAY</span><input class="pv-in" name="bday" value="${esc(p.birthday)}" maxlength="20" placeholder="Jul 14 or 2001-07-14"></label><button class="pv-btn" type="submit">SAVE</button></form>
          <form class="pv-line" data-note="${esc(p.id)}"><input class="pv-in" name="t" maxlength="600" placeholder="A note: what they like, what you talked about" autocomplete="off" aria-label="Note"><button class="pv-btn pri" type="submit">+ LOG A MOMENT</button></form>
          <form class="pv-line" data-gift="${esc(p.id)}"><input class="pv-in" name="what" maxlength="120" placeholder="A gift they gave you" autocomplete="off" aria-label="Gift"><input class="pv-in sm" name="date" type="date" aria-label="Date"><button class="pv-btn" type="submit">+ GIFT</button></form>
          <div class="pv-items">${[...(p.notes || []).map((n) => ({ t: n.at, k: 'note', id: n.id, txt: n.text, when: new Date(n.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase() })), ...(p.gifts || []).map((g) => ({ t: Date.parse(`${g.date}T12:00:00`), k: 'gift', id: g.id, txt: `GIFT · ${g.what}`, when: fmtMD(g.date) }))].sort((a, b) => b.t - a.t).map((i) => `<div class="pv-it"><span class="pv-k">${esc(i.when)}</span><span>${esc(i.txt)}</span><button class="pv-x" type="button" data-del-item="${esc(p.id)}:${i.k}:${esc(i.id)}" aria-label="Remove">×</button></div>`).join('') || '<div class="pv-k">NOTHING LOGGED YET.</div>'}</div></div>`
        : '<div class="pv-card"><div class="pv-k ink">OPEN PERSON</div><div class="pv-k">PICK SOMEONE IN THE LIST TO SEE THEIR NOTES AND GIFTS.</div></div>'}
        <div class="pv-card"><div class="pv-row h"><span class="pv-k ink">BIRTHDAYS BY MONTH</span><span class="pv-mon"><button type="button" class="pv-x" data-month="-1" aria-label="Previous month">◀</button><b>${up(Pp.MONTHS[month - 1])}</b><button type="button" class="pv-x" data-month="1" aria-label="Next month">▶</button></span></div>
          ${inMonth.map((x) => `<button type="button" class="pv-row link" data-open="${esc(x.id)}"><b>${esc(up(x.name))}</b><span>${fmtMD(x.birthday)}</span></button>`).join('') || `<div class="pv-k">NO BIRTHDAYS IN ${up(Pp.MONTHS[month - 1])}.</div>`}</div>
      </div>
    </section>
  </div>`;
}

function logHtml(days) {
  return `${head('THE FULL REVIEW LOG')}<div class="pv-crt" aria-hidden="true"></div>
  <div class="pv-logwrap"><div class="pv-row h"><a class="pv-btn dash" href="#/private">◀ DOORWAY</a><span class="pv-k">${days.length} DAY${days.length === 1 ? '' : 'S'} · NEWEST FIRST · EVERYTHING THE DAILY REVIEW SAW</span></div>
    ${days.map((d) => `<section class="pv-card pv-day"><div class="pv-row h"><span class="pv-h">${esc(dayLabel(d.day))}</span><span class="pv-k">${esc(up(hm(d.total)))} WORKED${d.goals.length ? ` · ${d.goalsDone} OF ${d.goals.length} GOALS` : ''}${d.close ? ` · ${d.close.auto ? 'AUTO-CLOSED' : 'ENDED'} ${new Date(d.close.last).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}${d.gains.xp ? ` · +${d.gains.xp}` : ''}</span></div>
      ${d.segs.length ? `<div class="pv-strip">${d.segs.map((s) => `<i style="left:${s.l.toFixed(2)}%;width:${s.w.toFixed(2)}%;background:${s.color}"></i>`).join('')}</div>` : ''}
      <div class="pv-cols"><div>${d.cats.map((c) => `<div class="pv-row"><span><i class="pv-dot" style="background:${c.color}"></i>${esc(up(c.name))}</span><b>${esc(up(hm(c.min)))}</b></div>`).join('') || '<div class="pv-k">NO TIMED WORK.</div>'}</div>
        <div>${d.goals.map((g) => `<div class="pv-row"><span>${g.done ? '■' : '□'} ${esc(up(g.text))}</span></div>`).join('')}${d.why ? `<div class="pv-k">IN THE WAY: ${esc(WHY[d.why] || up(d.why))}</div>` : ''}</div>
        <div>${d.moved.slice(0, 5).map((m) => `<div class="pv-row"><span>${esc(m.what)}</span><b>${esc(m.change)}</b></div>`).join('')}${d.gains.list.slice(0, 3).map((x) => `<div class="pv-row"><span class="pv-k">${esc(up(x.why))}</span><b>+${x.xp}</b></div>`).join('')}</div></div>
    </section>`).join('') || '<p class="pv-empty">Nothing logged yet. Each day you work shows here.</p>'}</div>`;
}

export async function render(root, { sub = null } = {}) {
  const L = await loadLife();
  let open = null, month = new Date().getMonth() + 1;
  root.classList.add('pv');
  async function paint() {
    const events = await allEvents().catch(() => []);
    const today = dayNow(events);
    if (sub === 'log') {
      const [notes, hist, why] = await Promise.all([listNotes('youtube').catch(() => []), goals.history().catch(() => []), getSetting('review:why', {})]);
      root.innerHTML = logHtml(reviewLog({ events, notes, goalDays: hist, why, today }));
    } else root.innerHTML = hubHtml(L, open, month, today);
  }
  const persist = async () => { await save(L, 'people'); await paint(); };
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.leave !== undefined) { lies.close(); location.hash = '#/'; return; }
    if (b.dataset.open) { open = b.dataset.open; await paint(); return; }
    if (b.dataset.month) { month = ((month - 1 + Number(b.dataset.month) + 12) % 12) + 1; await paint(); return; }
    if (b.dataset.delPerson) {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'SURE? PRESS AGAIN'; return; }
      Pp.removePerson(L, b.dataset.delPerson); open = null; await persist(); toast('Removed.'); return;
    }
    if (b.dataset.delItem) { const [id, k, item] = b.dataset.delItem.split(':'); Pp.removeItem(L, id, k, item); await persist(); }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, v = (n) => String(new FormData(f).get(n) || '');
    if (f.matches('[data-add-person]')) {
      const p = Pp.addPerson(L, { name: v('name'), birthday: v('bday') });
      if (!p) { toast('A person needs a name.'); return; }
      if (v('bday') && !p.birthday) toast('Saved. The birthday was not a date I could read (try Jul 14).');
      open = p.id; await persist();
    } else if (f.dataset.editPerson) {
      Pp.editPerson(L, f.dataset.editPerson, { name: v('name'), birthday: v('bday') }); await persist(); toast('Saved.');
    } else if (f.dataset.note) { if (Pp.addNote(L, f.dataset.note, v('t'))) await persist(); }
    else if (f.dataset.gift) { if (Pp.addGift(L, f.dataset.gift, { what: v('what'), date: v('date') })) await persist(); }
  });
  // Life data arriving from a sync repaints the list
  const again = (e) => { if (e.detail?.key === 'life:people') { loadLife().then((x) => { L.people = x.people; paint(); }); } };
  bus.addEventListener('settings', again);
  await paint();
  return () => { bus.removeEventListener('settings', again); root.classList.remove('pv'); };
}
