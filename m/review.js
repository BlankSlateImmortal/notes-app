// REVIEW on the phone (plan S7: both devices get the daily review). The same review as the laptop popup (js/review/build.js), stacked
// for a narrow screen: the heads-up with its choices, what to do today, how the last day went, the level. It opens by itself on the
// first open of a new work day, and from the REVIEW button on TODAY.
import { esc, titleCard, toast } from './app.js';
import { hm, dayOf } from '../js/events.js';
import { addEvent } from '../js/event-store.js';
import { setSetting } from '../js/store.js';
import { dayName } from '../js/stars/planner.js';
import { loadReview, choose, setWhy, acceptQuest, markSeen, endDay } from '../js/review/data.js';
import { birthdayLine } from '../js/review/build.js';

const up = (s) => String(s || '').toUpperCase();
const WHY = [['side', 'SIDE QUEST'], ['tired', 'TIRED'], ['else', 'OTHER'], ['skip', 'SKIP']];

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase();
const nav = (step, steps) => `<div class="pr-nav">${step > 0 ? '<button class="p-btn" type="button" data-step="-1">◂ BACK</button>' : '<span></span>'}${step < steps - 1 ? '<button class="p-btn pri" type="button" data-step="1">NEXT ▸</button>' : '<a class="p-btn pri pr-go" href="#today">BEGIN THE DAY</a>'}</div>`;
const head = (n, title, sub = '') => `<div class="pr-sh"><em>${n}</em><b>${esc(title)}</b></div>${sub ? `<div class="p-k pr-sub">${esc(sub)}</div>` : ''}`;

/** Screen 1: what's at risk, and pick one (board PH_RV1). */
function riskHtml(r) {
  if (!r.risk) {
    const first = r.todo.find((t) => t.kind !== 'quest');
    return `<section class="p-sec">${head(1, "WHAT'S AT RISK")}<div class="p-q"><b>NOTHING IS BEHIND</b><small>${first ? `FIRST THING: ${esc(up(first.title))}` : 'A CLEAR DAY. PICK SOMETHING UP ON TODAY.'}</small></div></section>`;
  }
  const k = r.risk;
  return `<section class="p-sec">${head(1, "WHAT'S AT RISK")}
    <div class="pr-warn"><div class="pr-wh"><span class="pr-chip">WARNING</span><b>${esc(up(k.head))}</b></div>
      ${k.lines.map(([a, b]) => `<div class="pr-wl"><span>${esc(up(a))}</span><p>${esc(up(b))}</p></div>`).join('')}</div>
    <div class="p-k">PICK ONE · YOU CAN CHANGE IT LATER</div>
    ${k.choices.map((c, i) => `<button class="p-btn pr-opt${r.choice === c.id || (!r.choice && i === 0) ? ' a' : ''}" type="button" data-choice="${esc(c.id)}" aria-pressed="${r.choice === c.id}"><b>${esc(c.label)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`).join('')}</section>`;
}

/** Screen 2: what to do today (board PH_RV2). */
function todayHtml(r, n) {
  const free = r.free ? ` · ABOUT ${up(hm(r.free))} FREE` : '';
  return `<section class="p-sec">${head(n, 'WHAT TO DO TODAY', `${r.planned ? `${up(hm(r.planned))} OF WORK` : 'NOTHING BOOKED'}${free}`)}
    ${r.todo.map((t, i) => t.kind === 'quest'
      ? `<div class="p-q pr-quest"><b>${esc(up(t.title))}</b><small>DAILY QUEST · ${esc(t.sub)}</small><button class="p-btn" type="button" data-quest="${esc(t.ref)}">ACCEPT</button></div>`
      : t.kind === 'side'
        ? `<div class="p-q pr-side"><b>${esc(up(t.title))}</b><small>SIDE QUEST · ${esc(t.sub)}</small>${(t.minis || []).map((m) => `<small>${m.done ? '■' : '□'} ${esc(up(m.text))}</small>`).join('')}</div>`
        : `<div class="pr-goal"><span class="pr-n">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(up(t.title))}</b><small>${esc(t.sub)}</small></div>${i === 0 && r.risk ? '<span class="pr-chip">THE WARNING</span>' : ''}</div>`).join('')
      || '<div class="p-empty">A clear day. Add a goal below, or start the timer.</div>'}
    <form class="p-form" data-goal><input class="p-in" name="t" maxlength="120" placeholder="ADD YOUR OWN FOR TODAY" autocomplete="off" aria-label="Add a goal for today"><button class="p-btn" type="submit">+ ADD</button></form>
    ${!r.learn.done ? `<div class="p-k">${esc(r.learn.label)} · DAILY QUESTS START AFTER DAY ${r.learn.of}</div>` : ''}
    ${r.week ? `<div class="p-k">THIS WEEK · ${esc(r.week)}</div>` : ''}
    ${r.birthdays?.length ? `<div class="p-k pr-priv">PRIVATE ▣ · ${esc(birthdayLine(r.birthdays, false))}</div>` : ''}</section>`;
}

/** Screen 3: how the last day went (board PH_RV3). */
function backHtml(r, n) {
  const L = r.last, g = L.gains || { xp: 0, list: [] };
  return `<section class="p-sec">${head(n, `HOW ${r.backLabel} WENT`, `${L.goals.length ? `${L.goalsDone} OF ${L.goals.length} GOALS · ` : ''}${up(hm(L.total))} WORKED${r.close?.auto ? ' · AUTO-CLOSED' : ''}`)}
    ${L.segs.length ? `<div class="p-k">YOUR DAY, IN ORDER</div><div class="pr-strip">${L.segs.map((s) => `<i style="left:${s.l.toFixed(2)}%;width:${s.w.toFixed(2)}%;background:${s.color}"></i>`).join('')}</div>
      <div class="pr-ticks">${(L.labels || []).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
      <div class="pr-lgd">${L.cats.map((c) => `<span><i class="pr-dot" style="background:${c.color}"></i>${esc(up(c.name))} ${esc(up(hm(c.min)))}</span>`).join('')}</div>` : '<div class="p-k">NO TIMED WORK THAT DAY.</div>'}
    ${L.goals.length ? `<div class="p-k">YOUR GOALS</div>${L.goals.map((x) => `<div class="p-line pr-gl${x.done ? '' : ' no'}"><span>${x.done ? '■' : '□'} ${esc(up(x.text))}</span><b>${x.done && x.doneAt ? clock(x.doneAt) : x.done ? 'DONE' : 'NOT FINISHED'}</b></div>`).join('')}` : ''}
    ${L.goals.length && L.goalsDone < L.goals.length ? `<div class="p-k">WHAT GOT IN THE WAY? (OPTIONAL)</div><div class="p-pick pr-why">${WHY.map(([k, t]) => `<button type="button" data-why="${k}" aria-pressed="${L.why === k}">${t}</button>`).join('')}</div>` : ''}
    ${L.moved.length ? `<div class="p-k">WHAT MOVED FORWARD</div>${L.moved.slice(0, 5).map((m) => `<div class="p-line"><span>${esc(m.what)}</span><b>${esc(m.change)}</b></div>`).join('')}` : ''}
    <div class="pr-lv"><div class="p-line"><b class="pr-lvn">LV ${r.level.level}</b><span class="p-k">${g.xp ? `+${g.xp} · ` : ''}${r.level.pct}% TO LV ${r.level.level + 1}</span></div>
      <div class="p-bar"><i style="width:${r.level.pct}%;background:#5ab4ff"></i></div>
      ${g.list.slice(0, 3).map((x) => `<div class="p-line"><span class="p-k">${esc(up(x.why))}</span><b>+${x.xp}</b></div>`).join('')}</div>
    <button class="p-btn dash" type="button" data-end>END THE DAY</button></section>`;
}

function html(r, step) {
  const steps = [riskHtml(r), todayHtml(r, 2), ...(r.last ? [backHtml(r, 3)] : [])];
  const at = Math.min(step, steps.length - 1);
  return `${titleCard('review', 'DAILY REVIEW', `SYSTEM // ${at + 1} OF ${steps.length} · ${at === 2 ? `LOOKS BACK AT ${dayName(r.back)}` : dayName(r.today)}`)}
    <div class="pr-dots" aria-hidden="true">${steps.map((_, i) => `<i${i === at ? ' class="on"' : ''}></i>`).join('')}</div>
    ${steps[at]}${nav(at, steps.length)}`;
}

export async function render(root) {
  let r = await loadReview();
  let step = 0;
  const prep = () => { r.backLabel = r.back && r.back === dayOf(Date.now() - 864e5) ? 'YESTERDAY' : up(dayName(r.back || '')); };
  const paint = () => { prep(); root.innerHTML = html(r, step); root.scrollTop = 0; window.scrollTo(0, 0); };
  let armed = 0;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { step = Math.max(0, step + Number(b.dataset.step)); paint(); return; }
    try {
      if (b.dataset.choice) { await choose(r, b.dataset.choice); toast(b.dataset.choice === 'move' ? 'Live date moved.' : b.dataset.choice === 'lock' ? 'Locked in.' : 'Noted.'); }
      else if (b.dataset.why) await setWhy(r.back, b.dataset.why);
      else if (b.dataset.quest) { const q = r.quests.find((x) => x.id === b.dataset.quest); if (q) { await acceptQuest(q, r.today); toast('On today\'s tasks.'); } }
      else if (b.dataset.end !== undefined) {
        if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = 'SURE? TAP AGAIN'; return; }
        await endDay(); toast('Day ended. Tomorrow opens with the review.');
      } else return;
    } catch (err) { toast(err.message || 'Could not save that.'); }
    r = await loadReview(); paint();
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!e.target.matches('[data-goal]')) return;
    const title = String(new FormData(e.target).get('t') || '').trim();
    if (!title) return;
    try { await addEvent({ kind: 'task', op: 'add', title, date: dayOf(Date.now()) }); toast('On today\'s goals.'); } catch (err) { toast(err.message); return; }
    r = await loadReview(); paint();
  });
  paint();
  await markSeen(r.today);
  setSetting('review:seenAt', Date.now()).catch(() => {});
}
