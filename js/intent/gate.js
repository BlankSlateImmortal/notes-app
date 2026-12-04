// The intentions gate (board S1), the review, and the sealed screen (plan phase 2.2, 2.3, 2.5).
// All three are full-screen layers in the black-and-white look. The rules are in model.js; this only draws and collects.
import { esc } from '../ui.js';
import { listVaults, listNotes, allNotes } from '../store.js';
import { buildSky } from '../stars/model.js';
import { checkList, checkIntention, pickable, WINDOWS, MIN_N, MAX_N, windowFromClock, breakSeal, isOrbitOpen, WAIT_MS, leftLabel } from './model.js';
import { startSession, startRoam, saveSession, currentSession, pendingReview, clearReview } from './store.js';

const up = (s) => String(s || '').toUpperCase();
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const stamp = () => { const d = new Date(); return `${DAYS[d.getDay()]} ${String(d.getDate()).padStart(2, '0')} ${MON[d.getMonth()]}`; };
const winLabel = (i) => (i.byClock ? `BY ${i.clock}` : `WITHIN ${i.windowMins / 60} H`);

async function sky() {
  const [vaults] = await Promise.all([listVaults()]);
  const notes = (await Promise.all(vaults.filter((v) => v.id === 'youtube' || v.id === 'writing' || v.id === 'business').map((v) => listNotes(v.id)))).flat();
  return buildSky({ vaults, notes });
}

function layer(cls, label) {
  const el = document.createElement('div');
  el.className = `ig ${cls}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label);
  document.body.appendChild(el);
  document.body.classList.add('ig-on');
  return el;
}
const drop = (el) => { el.remove(); if (!document.querySelector('.ig')) document.body.classList.remove('ig-on'); };

/** The gate. Resolves once a valid session has started. If a review is waiting it is shown on top. */
export async function mountGate() {
  const [skyData, review, everything] = await Promise.all([sky(), pendingReview(), allNotes()]);
  const canvases = everything.filter((n) => n.meta?.kind === 'canvas');
  const picks = pickable(skyData);
  const el = layer('ig-gate', 'New session');
  const list = [];
  let reasons = [];
  let busy = false;

  const reviewBlock = review
    ? review.roam
      ? `<div class="ig-review"><span class="ig-k">LAST SESSION · FREE ROAM</span><b>${review.hours} H ROAMED</b><span>NO LIST, NOTHING SEALED</span></div>`
      : `<div class="ig-review"><span class="ig-k">LAST SESSION</span><b>${review.done} OF ${review.total} DONE</b><span>${review.hours} H FOCUSED${review.missed ? ` · ${review.missed} MISSED` : ''}${review.skips?.length ? ` · ${review.skips.length} SEAL${review.skips.length === 1 ? '' : 'S'} BROKEN` : ''}</span></div>`
    : '';
  el.innerHTML = `
    <div class="ig-main">
      <div class="ig-k">VAULTS · NEW SESSION · ${stamp()}</div>
      <h1 class="ig-h">WHAT WILL YOU<br>FINISH TODAY?</h1>
      <p class="ig-p">Three to five intentions. Each one must be specific: a result you can point at, with a window of time. Whatever the list touches stays open; everything else is sealed until the session ends.</p>
      ${reviewBlock}
      <div class="ig-list" role="list"></div>
      <form class="ig-add" autocomplete="off">
        <label class="ig-sr" for="ig-text">What exactly, by when?</label>
        <input id="ig-text" class="ig-in" maxlength="140" placeholder="What exactly, by when? e.g. “Cut the title card (0:00–0:08) before 9 pm”">
        <label class="ig-sr" for="ig-orbit">Orbit</label>
        <select id="ig-orbit" class="ig-sel"><option value="">PICK ORBIT ▾</option>${picks.map((p) => `<option value="${esc(p.key)}">${esc(up(p.label))}</option>`).join('')}</select>
        <label class="ig-sr" for="ig-win">Window</label>
        <select id="ig-win" class="ig-sel"><option value="">WITHIN ▾</option>${WINDOWS.map((w) => `<option value="${w}">WITHIN ${w / 60} H</option>`).join('')}<option value="clock">BY A CLOCK TIME…</option></select>
        <input id="ig-clock" class="ig-in ig-clock" type="time" hidden aria-label="Clock time">
        ${canvases.length ? `<label class="ig-sr" for="ig-link">Link a canvas</label><select id="ig-link" class="ig-sel ig-link"><option value="">LINK A CANVAS (OPTIONAL): DONE WHEN EVERY FRAME IS IN CUT</option>${canvases.map((n) => `<option value="${esc(n.id)}">${esc(up(n.title || 'Untitled canvas'))}</option>`).join('')}</select>` : ''}
        <button class="ig-x" type="submit" aria-label="Add this intention">+</button>
      </form>
      <ul class="ig-why" aria-live="polite"></ul>
      <div class="ig-foot"><button class="ig-btn main" type="button" data-act="begin" disabled>✦ BEGIN SESSION</button><span class="ig-k ig-count"></span><a class="ig-btn ig-read" href="#/v/writing" title="Your writing is never sealed">READ YOUR WRITING →</a><button class="ig-btn ig-roam" type="button" data-act="roam" title="No list: everything stays open until you end it">◌ FREE ROAM</button></div>
    </div>
    <aside class="ig-side">
      <div class="ig-k">WHAT THIS OPENS</div>
      <div class="ig-k ig-sub">OPEN FOR THE SESSION</div><div class="ig-open"></div>
      <div class="ig-k ig-sub ig-sealed-k">SEALED</div><div class="ig-sealed"></div>
      <div class="ig-note"><b>Life stays open.</b> Food, workout and money are the core, not a distraction. Search and Quick note stay open too, but a quick note lands in an Inbox, not in a sealed orbit.</div>
    </aside>`;

  const $ = (s) => el.querySelector(s);
  const paint = () => {
    $('.ig-list').innerHTML = list.map((it, k) => `<div class="ig-row" role="listitem"><span class="ig-n">${String(k + 1).padStart(2, '0')}</span><span class="ig-t">${esc(it.text)}</span>`
      + `<span class="ig-tag">${esc(up(picks.find((p) => p.key === `${it.star}/${it.orbit}`)?.name || it.orbit))}${it.link ? ' ⛓' : ''}</span><span class="ig-due">${esc(winLabel(it))}</span><button class="ig-x" type="button" data-rm="${k}" aria-label="Remove intention ${k + 1}">✕</button></div>`).join('');
    const keys = new Set(list.map((i) => `${i.star}/${i.orbit}`));
    const open = picks.filter((p) => keys.has(p.key)), sealed = picks.filter((p) => !keys.has(p.key));
    $('.ig-open').innerHTML = open.map((p) => `<div class="ig-lock"><b>${esc(up(skyData.find((s) => s.id === p.star)?.name))}</b><span>orbit · ${esc(p.name)}</span></div>`).join('') || '<div class="ig-lock ig-dim"><span>NOTHING YET · ADD AN INTENTION</span></div>';
    $('.ig-sealed').innerHTML = sealed.map((p) => `<div class="ig-lock ig-dim"><b>${esc(up(skyData.find((s) => s.id === p.star)?.name))}</b><span>▣ ${esc(p.name)}</span></div>`).join('');
    const n = list.length;
    $('.ig-count').textContent = `${n} OF ${MIN_N}–${MAX_N} · ${n < MIN_N ? `ADD ${MIN_N - n} MORE` : n < MAX_N ? `READY, OR ADD ${MAX_N - n} MORE` : 'FULL'}`;
    $('[data-act="begin"]').disabled = n < MIN_N || busy;
    $('[data-act="roam"]').disabled = busy;
    $('.ig-add').hidden = n >= MAX_N;
    $('.ig-why').innerHTML = reasons.map((r) => `<li>${esc(r)}</li>`).join('');
  };
  paint();

  $('#ig-win').addEventListener('change', (e) => {
    const c = $('#ig-clock'); c.hidden = e.target.value !== 'clock';
    if (!c.hidden) c.focus();
  });
  const draft = () => {
    const [star, orbit] = ($('#ig-orbit').value || '/').split('/');
    const w = $('#ig-win').value;
    if (w === 'clock') {
      const mins = windowFromClock($('#ig-clock').value);
      return { text: $('#ig-text').value, star, orbit, windowMins: mins ?? 0, byClock: true, clock: $('#ig-clock').value, link: $('#ig-link')?.value || null };
    }
    return { text: $('#ig-text').value, star, orbit, windowMins: +w || undefined, link: $('#ig-link')?.value || null };
  };
  $('.ig-add').addEventListener('submit', (e) => {
    e.preventDefault();
    if (list.length >= MAX_N) return;
    const d = draft();
    const r = checkIntention(d, { orbits: picks.map((p) => p.key) });
    if (d.byClock && !d.windowMins) r.reasons.push('That clock time is not 15 minutes to 12 hours from now.');
    reasons = r.reasons;
    if (r.ok && !(d.byClock && !d.windowMins)) {
      list.push(d); reasons = [];
      $('#ig-text').value = ''; $('#ig-orbit').value = ''; $('#ig-win').value = ''; $('#ig-clock').hidden = true; if ($('#ig-link')) $('#ig-link').value = '';
      $('#ig-text').focus();
    }
    paint();
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.rm != null) { list.splice(+t.dataset.rm, 1); reasons = []; paint(); }
    if (t.dataset.act === 'roam') {
      busy = true; paint();
      await startRoam();
      await clearReview();
      drop(el);
      el.dispatchEvent(new CustomEvent('began', { bubbles: true }));
      window.dispatchEvent(new CustomEvent('intent:began'));
      return;
    }
    if (t.dataset.act === 'begin') {
      const all = checkList(list, { orbits: picks.map((p) => p.key) });
      if (!all.ok) { reasons = [...all.reasons, ...all.lines.flatMap((l) => l.reasons)]; paint(); return; }
      busy = true; paint();
      await startSession(list.map(({ text, star, orbit, windowMins, link }) => ({ text, star, orbit, windowMins, link })));
      await clearReview();
      drop(el);
      el.dispatchEvent(new CustomEvent('began', { bubbles: true }));
      window.dispatchEvent(new CustomEvent('intent:began'));
    }
  });
  requestAnimationFrame(() => $('#ig-text').focus());
  return () => drop(el);
}

/** The sealed screen: a room refuses to open. One button breaks the seal (logged on the review) after a 60 s wait. */
export async function mountSealed({ star, orbit }, { onOpen, onBack } = {}) {
  const session = await currentSession();
  const el = layer('ig-sealed-page', 'Sealed');
  const name = `${up(star)}${orbit ? ` · ${up(orbit)}` : ''}`;
  el.innerHTML = `<div class="ig-sealbox"><div class="ig-k">▣ SEALED FOR THIS SESSION</div><h1 class="ig-h ig-h2">${esc(name)}</h1>
    <p class="ig-p">Your list does not touch this. Finish what you wrote, or break the seal: it is logged on today's review and opens after a ${WAIT_MS / 1000} second wait.</p>
    <div class="ig-foot"><button class="ig-btn main" type="button" data-act="back">← BACK TO THE SKY</button><button class="ig-btn" type="button" data-act="break">BREAK THE SEAL</button></div>
    <div class="ig-k ig-wait" aria-live="polite"></div></div>`;
  let timer = null;
  const done = () => { clearInterval(timer); drop(el); };
  const wait = el.querySelector('.ig-wait');
  const tick = (b) => {
    const left = b.unsealAt - Date.now();
    if (left <= 0) { done(); onOpen?.(); return; }
    wait.textContent = `OPENS IN ${Math.ceil(left / 1000)} S`;
  };
  const pending = session?.breaks.find((b) => b.key === `${star}/${orbit}`);
  if (pending) { el.querySelector('[data-act="break"]').disabled = true; tick(pending); timer = setInterval(() => tick(pending), 500); }
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'back') { done(); onBack?.(); }
    if (t.dataset.act === 'break' && session) {
      const b = breakSeal(session, star, orbit);
      await saveSession(session);
      t.disabled = true; tick(b); timer = setInterval(() => tick(b), 500);
    }
  });
  return done;
}

export { isOrbitOpen, leftLabel };
