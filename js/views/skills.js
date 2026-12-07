// Skills + stats (board R3), inside Life (#/life/stats): I the stat rings (five skills feed the overall level), II the plate for the
// picked skill (what raises it, last gains with the reason), III the last 30 days, IV the Blasphemy cards (one row per star).
// All numbers come from js/review/skills.js; the only thing saved is the day each card was first earned.
import { esc } from '../ui.js';
import { listNotes, getSetting, setSetting } from '../store.js';
import { allEvents } from '../event-store.js';
import { loadLife } from '../life/data.js';
import { visible as trackedSessions } from '../life/tracked.js';
import { cabOf } from '../stars/cabinets.js';
import { skillsView } from '../review/skills.js';
import { setCard } from '../shell.js';

const U = (s) => esc(String(s ?? '').toUpperCase());
const n0 = (n) => Math.round(n || 0).toLocaleString('en-US');
const hmm = (m) => `${Math.floor((m || 0) / 60)}:${String(Math.round((m || 0) % 60)).padStart(2, '0')}`;
const C = 276.5; // the ring's length (r = 44)
const LIFE_SKILL = { editing: 'editing', recording: 'editing', script: 'scripting' };
const FEEDS = { youtube: 'FEEDS YOUTUBE', writing: 'FEEDS WRITING', music: 'FEEDS MUSIC' };
const SYM = { youtube: '▶', writing: '✎', music: '♪' };
const ROW = { youtube: ['YOUTUBE', 'k-yt'], writing: ['WRITING', 'k-wr'], music: ['MUSIC', 'k-mu'] };

function ring({ level, pct, label, big = false, white = false, small = false }) {
  return `<svg viewBox="0 0 120 120" aria-hidden="true"${big ? ' style="max-width:190px"' : ''}><circle cx="60" cy="60" r="44" fill="none" stroke="#8a5a14" stroke-width="6" stroke-dasharray="3 3"/>`
    + `<circle class="g-arc" cx="60" cy="60" r="44" fill="none" stroke="${white ? '#f2f2f2' : '#ffcf70'}" stroke-width="6" stroke-dasharray="${((pct / 100) * C).toFixed(1)} ${C}" transform="rotate(-90 60 60)"/>`
    + `<text x="60" y="${big ? 68 : 66}" text-anchor="middle" class="g-val"${big ? ' style="font-size:34px"' : ''}>${level}</text><text x="60" y="${big ? 86 : 84}" text-anchor="middle" class="g-lv"${small ? ' style="font-size:10px"' : ''}>${esc(label)}</text></svg>`;
}

const corner = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 12 V1 H12 M4 8 V4 H8" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
const runes = '<svg class="mk-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1"/><circle cx="50" cy="50" r="41" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="2 4"/><g fill="currentColor" fill-opacity=".6" font-size="7" text-anchor="middle"><text x="50" y="7">ᚠ</text><text x="96" y="52">ᚱ</text><text x="50" y="99">ᛟ</text><text x="4" y="52">ᛉ</text></g></svg>';
const dayLabel = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase() : '');

function cardHtml(c, i, n) {
  const mid = (n - 1) / 2, off = i - mid;
  const k = c.earned ? ROW[c.star][1] : 'k-lk';
  const foot = c.earned ? `EARNED ${dayLabel(c.day)}` : c.value > 0 ? `${n0(c.value)} OF ${n0(c.goal)}` : 'NOT STARTED';
  return `<div class="mk-slot ${k}" style="--rot:${(off * 3.2).toFixed(1)}deg;--drop:${(off * off * 0.8).toFixed(1)}px;--d:${((i * 0.73) % 4.2).toFixed(2)}s"><div class="mk-float">`
    + `<div class="mk-card ${k}${c.earned ? '' : ' lock'}" role="img" aria-label="${esc(c.name)}, ${c.earned ? `earned ${dayLabel(c.day)}` : `locked, ${foot.toLowerCase()}`}"><span class="mk-light"></span>`
    + ['tl', 'tr', 'bl', 'br'].map((p) => `<span class="mk-c ${p}">${corner}</span>`).join('')
    + `<span class="mk-top"><span class="mk-num">${c.num}</span><span class="mk-sym" aria-hidden="true">${SYM[c.star]}</span></span>`
    + `<span class="mk-art">${runes}<span class="mk-face"><span>${esc(c.face)}</span></span></span>`
    + `<span class="mk-plate"><b class="mk-name">${esc(c.name)}</b><span class="mk-line">${esc(c.line)}</span></span>`
    + `<span class="mk-foot"><span class="mk-seals" aria-hidden="true">${[0, 1, 2, 3, 4].map((s) => `<i${s < c.seals ? '' : ' class="off"'}></i>`).join('')}</span><span class="mk-n">${esc(foot)}</span></span>`
    + '</div></div><span class="mk-shadow" aria-hidden="true"></span></div>';
}

export async function render(root) {
  setCard({ star: 'life', title: 'Skills + stats', meta: 'Life // the stats hub', actions: '<a class="dash" href="#/life">◂ LIFE</a><a href="#/life/401">SKILL HOURS</a><a href="#/life/stats" aria-current="page">SKILLS + STATS</a><a href="#/life/log">THE LOG</a>' });
  root.innerHTML = '<div class="sk3"><p class="k">READING YOUR TIME…</p></div>';
  const [events, youtube, writing, music, L, kept] = await Promise.all([
    allEvents().catch(() => []), listNotes('youtube').catch(() => []), listNotes('writing').catch(() => []), listNotes('music').catch(() => []),
    loadLife().catch(() => null), getSetting('stats:cards', {}).catch(() => ({})),
  ]);
  const extra = [];
  (L?.skills || []).forEach((x) => { if (LIFE_SKILL[x.skill]) extra.push({ day: x.date, skill: LIFE_SKILL[x.skill], minutes: +x.minutes || 0 }); });
  (L ? trackedSessions(L) : []).forEach((x) => { if (LIFE_SKILL[x.skill]) extra.push({ day: x.date, skill: LIFE_SKILL[x.skill], minutes: +x.minutes || 0 }); });
  const V = skillsView({ events, notes: { youtube, writing, music }, extra, kept: kept || {}, cabOfSong: (n) => cabOf(n, 'music') });
  if (Object.keys(V.newlyEarned).length) setSetting('stats:cards', { ...(kept || {}), ...V.newlyEarned }).catch(() => {});
  let sel = 'editing';

  const plate = () => {
    const s = V.skills.find((x) => x.id === sel);
    const dots = (r) => '●'.repeat(r.dots) + '○'.repeat(10 - r.dots);
    return `<div class="k ink">II · THE PLATE</div>
      <div class="gauges one"><div class="gauge">${ring({ level: s.level, pct: s.pct, label: `${s.pct}% TO LV ${s.level + 1}`, big: true, small: true })}</div></div>
      <div class="sk3-name">${U(s.name)}</div>
      <div class="k c">FROM YOU · ${FEEDS[s.star]}${s.heldBy ? ` · HELD BY ${U(s.heldBy)}` : ' · NOTHING ON IT RIGHT NOW'}</div>
      <div class="card w"><div class="k ink">WHAT RAISES IT · LAST 30 DAYS</div>${s.raisers.map((r) => `<div class="row" title="${n0(r.value)} of ${n0(r.target)}"><span>${esc(r.label)}</span><b aria-label="${r.dots} of 10">${dots(r)}</b></div>`).join('')}</div>
      <div class="card w dash"><div class="k ink">LAST GAINS · TAP FOR THE REASON</div>${s.last.length ? s.last.map((g) => `<details class="gain"><summary class="row"><span>${U(g.why.length > 38 ? `${g.why.slice(0, 37)}…` : g.why)} · ${dayLabel(g.day)}</span><b>+${n0(g.xp)}</b></summary><p class="k">WHY +${n0(g.xp)}? ${U(g.detail || g.why)}</p></details>`).join('') : '<p class="k">NOTHING YET. TIME ON THIS SKILL SHOWS UP HERE.</p>'}</div>
      <div class="k foot">NO PENALTIES. A LEVEL NEVER GOES DOWN.</div>`;
  };

  function draw() {
    const S = V.stats;
    const bar = (v, t) => `<div class="bar"><i style="width:${Math.round(Math.min(1, t ? v / t : 0) * 100)}%"></i></div>`;
    const earned = V.cards.filter((c) => c.earned).length;
    root.innerHTML = `<div class="sk3 life"><div class="crt" aria-hidden="true"></div>
      <section class="sk3-a" aria-label="Stat gauges">
        <div class="k ink">I · STATS · FIVE SKILLS FEED YOUR LEVEL</div>
        <div class="gauges"><div class="gauge"><span class="g-btn" aria-hidden="true">${ring({ level: V.overall.level, pct: V.overall.pct, label: `${V.overall.pct}%`, white: true })}</span><span class="nm">OVERALL</span></div>
          ${V.skills.map((s) => `<button type="button" class="gauge${s.id === sel ? ' sel' : ''}" data-skill="${s.id}" aria-pressed="${s.id === sel}" aria-label="${esc(s.name)}: level ${s.level}, ${s.pct}% to the next">${ring({ level: s.level, pct: s.pct, label: `${s.pct}%` })}<span class="nm">${U(s.name)}</span></button>`).join('')}</div>
        <div class="k p">THE NUMBER IS THE LEVEL; THE RING IS THE % TO THE NEXT ONE. OVERALL = THE FIVE ADDED UP ÷ 5, ROUNDED. PICK ONE TO READ ITS PLATE.</div>
        <div class="card"><div class="row"><span>RANK</span><b>${V.rank}</b></div><div class="k p">E · D · C · B · A · S · THE FIVE LEVELS ADDED UP (${V.sum}) MOVE IT AT 10, 25, 50, 80, 120 · NEVER DROPS</div></div>
      </section>
      <section class="sk3-b card" aria-label="Skill plate" aria-live="polite">${plate()}</section>
      <section class="sk3-c" aria-label="Stats"><div class="card"><div class="k ink">III · LAST 30 DAYS</div>
        <div class="st"><div class="row"><span>HOURS WORKED</span><b>${hmm(S.hours * 60)}</b></div>${bar(S.hours, 180)}</div>
        <div class="st"><div class="row"><span>VIDEOS POSTED</span><b>${S.posted}</b></div>${bar(S.posted, 12)}</div>
        <div class="st"><div class="row"><span>WORDS WRITTEN</span><b>${n0(S.words)}</b></div>${bar(S.words, 10000)}</div>
        <div class="st"><div class="row"><span>SONGS FINISHED</span><b>${S.songs}</b></div>${bar(S.songs, 4)}</div>
        <div class="st"><div class="row"><span>ON-TIME SENDS</span><b>${S.onTime} OF ${S.out}</b></div>${bar(S.onTime, S.out)}</div>
        <div class="row"><span>LONGEST EDIT DAY</span><b>${hmm(S.longestEdit)}</b></div></div></section>
      <section class="sk3-d" aria-label="Blasphemy cards">
        <div class="sk3-dh"><div class="k ink">IV · BLASPHEMY CARDS · MILESTONES</div><span class="k">${earned} OF ${V.cards.length} EARNED · ONE ROW PER STAR</span></div>
        <div class="sk3-rows">${['youtube', 'writing', 'music'].map((star) => {
          const list = V.cards.filter((c) => c.star === star); const e = list.filter((c) => c.earned).length;
          return `<section class="mk-row ${ROW[star][1]}"><h4><span>${ROW[star][0]}</span><em>${e} EARNED${list.length - e ? ` · ${list.length - e} TO GO` : ''}</em></h4><div class="mk-cards">${list.map((c, i) => cardHtml(c, i, list.length)).join('')}</div></section>`;
        }).join('')}</div>
        <div class="k p">CARDS ARE MILESTONES, NOT TASKS. A LOCKED CARD IS DASHED AND SHOWS ITS GOAL; THE SEALS FILL AS YOU GET CLOSER. NOTHING TAKEN BACK.</div>
      </section></div>`;
  }
  draw();
  const onClick = (e) => {
    const b = e.target.closest('[data-skill]'); if (!b) return;
    sel = b.dataset.skill;
    root.querySelectorAll('[data-skill]').forEach((x) => { const on = x.dataset.skill === sel; x.classList.toggle('sel', on); x.setAttribute('aria-pressed', on); });
    root.querySelector('.sk3-b').innerHTML = plate();
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
