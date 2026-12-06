// REVIEW on the phone (plan S7: both devices get the daily review). The same review as the laptop popup (js/review/build.js), stacked
// for a narrow screen: the heads-up with its choices, what to do today, how the last day went, the level. It opens by itself on the
// first open of a new work day, and from the REVIEW button on TODAY.
import { esc, titleCard, toast } from './app.js';
import { hm } from '../js/events.js';
import { dayName } from '../js/stars/planner.js';
import { loadReview, choose, setWhy, acceptQuest, markSeen, endDay } from '../js/review/data.js';
import { birthdayLine } from '../js/review/build.js';

const up = (s) => String(s || '').toUpperCase();
const WHY = [['side', 'SIDE QUEST'], ['tired', 'TIRED'], ['else', 'OTHER'], ['skip', 'SKIP']];

function html(r) {
  const L = r.last;
  const risk = r.risk ? `<section class="p-sec pr-warn"><div class="p-k pr-amb">HEADS-UP</div><b class="pr-head">${esc(up(r.risk.head))}</b>
      ${r.risk.lines.map(([k, v]) => `<div class="p-k"><span class="pr-amb">${esc(k)}</span> · ${esc(up(v))}</div>`).join('')}
      ${r.risk.choices.map((c, i) => `<button class="p-btn pr-opt${r.choice === c.id || (!r.choice && i === 0) ? ' a' : ''}" type="button" data-choice="${esc(c.id)}" aria-pressed="${r.choice === c.id}">${esc(c.label)}</button>`).join('')}</section>` : '';
  const todo = `<section class="p-sec"><div class="p-k">WHAT TO DO TODAY${r.planned ? ` · ABOUT ${esc(up(hm(r.planned)))}` : ''}</div>
      ${r.todo.map((t, i) => t.kind === 'quest'
        ? `<div class="p-q pr-quest"><b>${esc(up(t.title))}</b><small>DAILY QUEST · ${esc(t.sub)}</small><button class="p-btn" type="button" data-quest="${esc(t.ref)}">ACCEPT</button></div>`
        : `<div class="p-q${t.kind === 'side' ? ' pr-side' : ''}"><b>${String(i + 1).padStart(2, '0')} · ${esc(up(t.title))}</b><small>${esc(t.sub)}</small>${t.minis?.length ? `<small>${t.minis.map((m) => `${m.done ? '■' : '□'} ${esc(up(m.text))}`).join(' · ')}</small>` : ''}</div>`).join('')
        || '<div class="p-empty">A clear day. Add a task on TODAY, or start the timer.</div>'}
      ${!r.learn.done ? `<div class="p-k">${esc(r.learn.label)} · DAILY QUESTS START AFTER DAY ${r.learn.of}</div>` : ''}
      ${r.week ? `<div class="p-k">THIS WEEK · ${esc(r.week)}</div>` : ''}
      ${r.birthdays?.length ? `<div class="p-k">PRIVATE ▣ ${esc(birthdayLine(r.birthdays, false))}</div>` : ''}</section>`;
  const last = L ? `<section class="p-sec"><div class="p-k">${esc(dayName(r.back))} · ${esc(up(hm(L.total)))} WORKED${L.goals.length ? ` · ${L.goalsDone} OF ${L.goals.length} GOALS` : ''}${r.close?.auto ? ' · AUTO-CLOSED' : ''}</div>
      ${L.segs.length ? `<div class="pr-strip">${L.segs.map((s) => `<i style="left:${s.l.toFixed(2)}%;width:${s.w.toFixed(2)}%;background:${s.color}"></i>`).join('')}</div>` : ''}
      ${L.cats.map((c) => `<div class="p-line"><span><i class="pr-dot" style="background:${c.color}"></i>${esc(up(c.name))}</span><b>${esc(up(hm(c.min)))}</b></div>`).join('')}
      ${L.goals.length && L.goalsDone < L.goals.length ? `<div class="p-k">WHAT GOT IN THE WAY? (OPTIONAL)</div><div class="p-pick pr-why">${WHY.map(([k, t]) => `<button type="button" data-why="${k}" aria-pressed="${L.why === k}">${t}</button>`).join('')}</div>` : ''}
      ${L.moved.slice(0, 4).map((m) => `<div class="p-line"><span>${esc(m.what)}</span><b>${esc(m.change)}</b></div>`).join('')}</section>` : '';
  const g = L?.gains || { xp: 0, list: [] };
  const level = `<section class="p-sec pr-lv"><div class="p-line"><b class="pr-lvn">LV ${r.level.level}</b><span class="p-k">${g.xp ? `+${g.xp} · ` : ''}${r.level.pct}% TO LV ${r.level.level + 1}</span></div>
      <div class="p-bar"><i style="width:${r.level.pct}%;background:#5ab4ff"></i></div>
      ${g.list.slice(0, 4).map((x) => `<div class="p-line"><span class="p-k">${esc(up(x.why))}</span><b>+${x.xp}</b></div>`).join('')}</section>`;
  return `${titleCard('review', 'DAILY REVIEW', `${dayName(r.today)} · ${r.back ? `LOOKS BACK AT ${dayName(r.back)}` : 'FIRST DAY'}`)}
    ${risk}${todo}${last}${level}
    <a class="p-btn pr-go" href="#today">BEGIN THE DAY</a>
    <button class="p-btn dash" type="button" data-end>END THE DAY</button>`;
}

export async function render(root) {
  let r = await loadReview();
  const paint = () => { root.innerHTML = html(r); };
  let armed = 0;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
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
  paint();
  await markSeen(r.today);
}
