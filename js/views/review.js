// The daily review popup on the laptop (plan S7; board R1). Opens over whatever screen you are on, on the first open of a new work day,
// or from REVIEW in the goal bar. Three parts: what's at risk, what to do today, how the last work day went (with the level).
import { esc, toast } from '../ui.js';
import { hm } from '../events.js';
import { dayName } from '../stars/planner.js';
import { loadReview, choose, setWhy, acceptQuest, markSeen } from '../review/data.js';
import { birthdayLine } from '../review/build.js';
import { isOpen as lockOpen } from '../cabinet/lies.js';

const up = (s) => String(s || '').toUpperCase();
const LONG = (d) => { const x = new Date(`${d}T12:00:00`); return `${dayName(d)} ${x.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()} ${x.getDate()}`; };
const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toUpperCase();
const WHY = [['side', 'A SIDE QUEST'], ['tired', 'TIRED'], ['else', 'SOMETHING ELSE'], ['skip', 'SKIP']];
const STAR = '<svg class="rv-glyph" viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"/></svg>';

export function reviewHtml(r) {
  const head = `<header class="rv-tc"><div class="rv-ht"></div>${STAR}<i class="rv-br a"></i><i class="rv-br b"></i><i class="rv-br c"></i><i class="rv-br d"></i>
    <span class="rv-t">DAILY REVIEW</span><span class="rv-m"><b>●</b> REC · SYSTEM // ${esc(LONG(r.today))}${r.back ? ` · LOOKS BACK AT ${esc(LONG(r.back))}` : ''} · ${esc(r.learn.label)}</span>
    <button class="rv-x" type="button" data-close aria-label="Close the review">×</button></header>`;

  const risk = r.risk ? `<div class="rv-warn${r.choice ? ' is-chosen' : ''}" role="note">
      <div><div class="rv-wh"><span class="rv-k sys">1 · WHAT'S AT RISK</span><span class="rv-big amb">HEADS-UP</span></div>
        <p class="rv-head">${esc(up(r.risk.head))}</p>
        ${r.risk.lines.map(([k, v]) => `<div class="rv-wl"><span>${esc(k)}</span><div>${esc(up(v))}</div></div>`).join('')}
        <p class="rv-calm">LOCK IN: PICK ONE, SO TODAY'S PRIORITIES ARE CLEAR.</p></div>
      <div class="rv-opts">${r.risk.choices.map((c, i) => `<button class="rv-opt${r.choice === c.id || (!r.choice && i === 0) ? ' a' : ''}${c.id === 'handle' ? ' dash' : ''}" type="button" data-choice="${esc(c.id)}" aria-pressed="${r.choice === c.id}">${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`).join('')}
        ${r.choice ? `<span class="rv-k">CHOSEN · ${esc(up(r.risk.choices.find((c) => c.id === r.choice)?.label || ''))}</span>` : ''}</div>
    </div>` : '';

  const todo = `<section class="rv-sec"><div class="rv-sh"><em>${r.risk ? 2 : 1}</em>WHAT TO DO TODAY</div>
      <div class="rv-k">${r.planned ? `ABOUT ${esc(up(hm(r.planned)))} OF PLANNED WORK` : 'NOTHING PLANNED BY THE PLANNER'}${r.inboxN ? ` · ${r.inboxN} NOTE${r.inboxN === 1 ? '' : 'S'} IN THE INBOX` : ''}</div>
      <div class="rv-list">${r.todo.map((t, i) => t.kind === 'side'
        ? `<div class="rv-q side"><div>${esc(up(t.title))}<small>${esc(t.sub)}</small>${t.minis?.length ? `<small class="rv-minis">${t.minis.map((m) => `${m.done ? '■' : '□'} ${esc(up(m.text))}`).join(' &nbsp; ')}</small>` : ''}</div><span>SIDE QUEST</span></div>`
        : t.kind === 'quest'
          ? `<div class="rv-q quest"><b>${String(i + 1).padStart(2, '0')}</b><div>${esc(up(t.title))}<small>DAILY QUEST · ${esc(t.sub)}</small></div><button class="rv-mini" type="button" data-quest="${esc(t.ref)}">ACCEPT</button></div>`
          : `<div class="rv-q${i === 0 ? ' first' : ''}"><b>${String(i + 1).padStart(2, '0')}</b><div>${esc(up(t.title))}<small>${esc(t.sub)}</small></div><span>${i === 0 && t.kind === 'plan' ? 'FIRST' : esc(t.tag)}</span></div>`).join('')
        || '<p class="rv-empty">A clear day. Set today\'s goals in the bar below, or open a star and pick something up.</p>'}</div>
      ${!r.learn.done ? `<div class="rv-k">${esc(r.learn.label)} · DAILY QUESTS START AFTER DAY ${r.learn.of}. THE APP IS WATCHING HOW YOUR DAYS GO.</div>` : ''}
      ${r.week ? `<div class="rv-k rv-week">THIS WEEK · ${esc(r.week)}</div>` : ''}
      ${r.birthdays?.length ? `<div class="rv-k rv-priv">PRIVATE ▣ ${esc(birthdayLine(r.birthdays, lockOpen()))}</div>` : ''}
    </section>`;

  const L = r.last;
  const last = L ? `<section class="rv-sec tight"><div class="rv-sh"><em>${r.risk ? 3 : 2}</em>HOW ${r.back === prevDay(r.today) ? 'YESTERDAY' : esc(LONG(r.back))} WENT
        <span class="rv-sum">· ${L.goals.length ? `${L.goalsDone} OF ${L.goals.length} GOALS · ` : ''}${esc(up(hm(L.total)))} WORKED${r.close ? ` · ${r.close.auto ? `AUTO-CLOSED AT ${esc(clock(r.close.last))}` : `ENDED ${esc(clock(r.close.last))}`}` : ''}</span></div>
      ${L.segs.length ? `<div class="rv-k">YOUR DAY, IN ORDER</div>
        <div class="rv-strip">${L.segs.map((s) => `<i style="left:${s.l.toFixed(2)}%;width:${s.w.toFixed(2)}%;background:${s.color}"></i>`).join('')}</div>
        <div class="rv-ticks">${L.labels.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
        <div class="rv-lgd">${L.cats.map((c) => `<span><i style="background:${c.color}"></i>${esc(up(c.name))} ${esc(up(hm(c.min)))}</span>`).join('')}</div>` : '<div class="rv-k">NO TIMED WORK THAT DAY.</div>'}
      ${L.goals.length ? `<div class="rv-k">YOUR GOALS</div>${L.goals.map((g) => `<div class="rv-gl${g.done ? '' : ' no'}"><i>${g.done ? '■' : '□'}</i><div>${esc(up(g.text))}</div><small>${g.done && g.doneAt ? `DONE ${esc(clock(g.doneAt))}` : g.done ? 'DONE' : 'NOT FINISHED'}</small></div>`).join('')}
        ${L.goalsDone < L.goals.length ? `<div class="rv-why"><span class="rv-k">WHAT GOT IN THE WAY? (OPTIONAL)</span>${WHY.map(([k, t]) => `<button type="button" class="rv-chip${L.why === k ? ' on' : ''}" data-why="${k}">${t}</button>`).join('')}</div>` : ''}` : ''}
      ${L.moved.length ? `<div class="rv-k">WHAT MOVED FORWARD</div>${L.moved.slice(0, 6).map((m) => `<div class="rv-mv"><b>${esc(m.what)}</b><span>${esc(m.change)}</span></div>`).join('')}` : ''}
      ${levelHtml(r)}
    </section>` : `<section class="rv-sec tight"><div class="rv-sh"><em>${r.risk ? 3 : 2}</em>THE FIRST DAY</div><div class="rv-k">NOTHING TO LOOK BACK AT YET. TOMORROW THIS SHOWS HOW TODAY WENT.</div>${levelHtml(r)}</section>`;

  return `<section class="rv-win" role="dialog" aria-modal="true" aria-label="Daily review">${head}
    <div class="rv-body">${risk}<div class="rv-cols">${todo}${last}</div></div>
    <footer class="rv-foot"><button class="rv-btn pri" type="button" data-close>BEGIN THE DAY</button><span class="rv-k rv-lock">FULL LOG ▣ · COMES WITH THE LOCK</span><span style="flex:1"></span><span class="rv-k">SHOWS ONCE A DAY. THE GOAL BAR KEEPS ONE QUIET LINE.</span></footer>
  </section>`;
}

function levelHtml(r) {
  const g = r.last?.gains || { xp: 0, list: [] };
  const top = g.list.slice(0, 2).map((x) => `${up(x.why)} (+${x.xp})`).join(', ');
  return `<div class="rv-lv"><span class="rv-lvn">LV ${r.level.level}</span><button class="rv-lvw" type="button" data-gains aria-expanded="false">${g.xp ? `+${g.xp} · ${esc(top)}` : 'NOTHING EARNED THAT DAY'} · ${r.level.pct}% TO LV ${r.level.level + 1}</button></div>
    <div class="rv-gains" hidden>${g.list.map((x) => `<div class="rv-mv"><b>${esc(up(x.why))}${x.bonus ? ' <em>BONUS</em>' : ''}</b><span>+${x.xp}</span></div>`).join('') || '<div class="rv-k">EARN BY FINISHING THINGS: TIME, TASKS, SIDE QUESTS, GOALS, VIDEOS ON TIME.</div>'}</div>`;
}
const prevDay = (d) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() - 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

let open = null;
/** Open the popup. Returns a promise that resolves when it closes. */
export async function openReview() {
  if (open) return open.done;
  let r = await loadReview();
  const wrap = document.createElement('div');
  wrap.className = 'rv';
  document.body.appendChild(wrap);
  const before = document.activeElement;
  let resolve;
  const done = new Promise((res) => { resolve = res; });
  const paint = () => { wrap.innerHTML = reviewHtml(r); };
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); open = null; before?.focus?.(); resolve(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap) { close(); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close !== undefined) { close(); return; }
    if (b.dataset.gains !== undefined) { const g = wrap.querySelector('.rv-gains'); g.hidden = !g.hidden; b.setAttribute('aria-expanded', String(!g.hidden)); return; }
    try {
      if (b.dataset.choice) { await choose(r, b.dataset.choice); toast(b.dataset.choice === 'move' ? 'Live date moved. The plan works back from it.' : b.dataset.choice === 'lock' ? 'Locked in. It is today\'s first goal.' : 'Noted.'); }
      else if (b.dataset.why) await setWhy(r.back, b.dataset.why);
      else if (b.dataset.quest) { const q = r.quests.find((x) => x.id === b.dataset.quest); if (q) { await acceptQuest(q, r.today); toast('Accepted. It is on today\'s tasks.'); } }
      else return;
    } catch (err) { toast(err.message || 'Could not save that.'); }
    r = await loadReview(); paint();
  });
  document.addEventListener('keydown', onKey, true);
  paint();
  wrap.querySelector('[data-close]')?.focus();
  await markSeen(r.today);
  open = { done };
  return done;
}
export const isOpen = () => !!open;
