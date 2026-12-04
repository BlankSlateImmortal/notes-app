// The bar along the bottom (board S1/S2, plan 2.4): time left, one chip per intention (tap to tick it done), done count.
import { esc } from '../ui.js';
import { bus } from '../store.js';
import { currentSession, saveSession, peekSession, endSession } from './store.js';
import { statusAt, markDone, nextEnd, endOf } from './model.js';

let el = null, timer = null;
const pad = (n) => String(n).padStart(2, '0');
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };
const at = (t) => { const d = new Date(t); const h = d.getHours(); return `${h % 12 || 12}${d.getMinutes() ? `:${pad(d.getMinutes())}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };

async function paint() {
  const s = await currentSession();
  if (!s) { const was = !!el; unmount(); if (was) window.dispatchEvent(new CustomEvent('intent:ended')); return; } // the session ran out while a bar was up
  if (!el) {
    el = document.createElement('div');
    el.className = 'ih';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Session intentions');
    document.body.appendChild(el);
    document.body.classList.add('has-ih');
    el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-end]')) { await endSession(); return; } // END ROAM: the gate comes back
      const b = e.target.closest('[data-i]');
      const cur = peekSession();
      if (!b || !cur) return;
      markDone(cur, b.dataset.i);
      await saveSession(cur);
    });
  }
  const now = Date.now();
  if (s.roam) { // free roam: just the time so far, and a way out
    el.classList.add('ih-roam');
    el.innerHTML = `<span class="ih-k">ROAMING <b>${clock(now - s.startedAt)}</b></span><span class="ih-chips ih-free">FREE ROAM · EVERYTHING IS OPEN · NO LIST</span>`
      + '<button class="ih-end" type="button" data-end aria-label="End free roam and set a list">END ROAM</button>';
    return;
  }
  el.classList.remove('ih-roam');
  const left = nextEnd(s, now);
  const done = s.intentions.filter((i) => i.status === 'done').length;
  el.innerHTML = `<span class="ih-k">LEFT <b>${left ? clock(left - now) : '00:00:00'}</b></span>`
    + `<span class="ih-chips">${s.intentions.map((i, k) => {
      const st = statusAt(i, now);
      return `<button class="ih-chip ih-${st}" type="button" data-i="${esc(i.id)}" ${st === 'done' ? 'aria-pressed="true"' : 'aria-pressed="false"'} title="${esc(i.text)}">`
        + `<i>${st === 'done' ? '■' : '□'}</i><b>${pad(k + 1)}</b><span>${esc(i.text)}</span><em>${st === 'missed' ? 'MISSED' : `BY ${at(endOf(i))}`}</em></button>`;
    }).join('')}</span>`
    + `<span class="ih-k">${done} OF ${s.intentions.length} DONE</span>`;
}

export function mountHud() {
  if (timer) return;
  paint();
  timer = setInterval(paint, 1000);
  bus.addEventListener('intent', paint);
}
export function unmount() {
  el?.remove(); el = null; document.body.classList.remove('has-ih');
}
export function destroyHud() {
  clearInterval(timer); timer = null; unmount(); bus.removeEventListener('intent', paint);
}
