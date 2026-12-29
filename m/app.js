// The phone app (plan S3): its own entry in the same repo, sharing the on-device database and the sync. Six screens behind tabs:
// TODAY (tasks + side quests), TIMER (stopwatch with a goal), VOICE (quick notes + voice notes into an untagged inbox), STATS (time),
// ORDERS (to Claude, answered through the private repo; js/orders.js), ART (the story's pictures as they change; js/art.js), REVIEW (the daily review, Section 3; opens by itself on the first open of a new work day).
// Everything it writes is an event (js/events.js); the laptop reads the same events after a sync.
import { ensureVaults, bus } from '../js/store.js';
import { setDeviceKind } from '../js/event-store.js';

setDeviceKind('ph');

export const COLOURS = { school: '#0a233f', today: '#f2f2f2', timer: '#e3102b', voice: '#18c8ff', stats: '#2437ff', review: '#5ab4ff', log: '#5ab4ff', orders: '#ffc247', art: '#b46cff' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The title-card band at the top of every screen. */
export function titleCard(tab, title, meta) {
  const c = COLOURS[tab];
  const ink = tab === 'timer' || tab === 'stats' || tab === 'school' ? '#ffffff' : '#050505';
  return `<header class="ptc" style="--c:${c};--i:${ink}"><svg class="ptc-star" viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"/></svg><span class="ptc-t">${esc(title)}</span><span class="ptc-m"><b>●</b> ${esc(meta)}</span></header>`;
}

let toastTimer = 0;
export function toast(msg) {
  document.querySelector('.p-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'p-toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.appendChild(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3200);
}

export function openSheet(html, onClose) {
  const s = document.getElementById('sheet');
  s.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`;
  s.hidden = false;
  const close = () => { s.hidden = true; s.innerHTML = ''; onClose?.(); };
  s.onclick = (e) => { if (e.target === s) close(); };
  s.querySelector('[data-close]')?.addEventListener('click', close);
  return { el: s.firstElementChild, close };
}

const SCREENS = { today: () => import('./today.js'), timer: () => import('./timer.js'), voice: () => import('./voice.js'), stats: () => import('./stats.js'), review: () => import('./review.js'), templates: () => import('./templates.js'), log: () => import('./log.js'), orders: () => import('./orders.js'), art: () => import('./art.js') };
const TAB_OF = { templates: 'today', review: 'today', log: 'today' }; // screens off the tab bar light the tab they open from
let cleanup = null, seq = 0;

async function show() {
  const mine = ++seq;
  if (cleanup) { try { await cleanup(); } catch { /* ignore */ } cleanup = null; }
  const root = document.getElementById('screen');
  // School (m/school.js): behind the Lies code; its pages keep their laptop addresses (#/v/<vault>…). Shut, they fall to Today.
  const school = await import('./school.js');
  if (school.isSchoolHash(location.hash)) {
    root.innerHTML = '';
    document.body.classList.add('p-full', 'p-school');
    const r = await school.show(root, location.hash);
    if (mine !== seq) return;
    if (r) { cleanup = r.cleanup; return; }
    history.replaceState(null, '', '#today');
  }
  school.leave();
  document.body.classList.remove('p-school');
  const tab = SCREENS[location.hash.slice(1)] ? location.hash.slice(1) : 'today';
  document.querySelectorAll('.p-tabs a').forEach((a) => { if (a.dataset.tab === (TAB_OF[tab] || tab)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.body.classList.toggle('p-full', tab === 'review'); // the review has its own BACK / NEXT, no tab bar
  root.style.animation = 'none'; void root.offsetWidth; root.style.animation = ''; // the screen slides in again
  root.innerHTML = '';
  const mod = await SCREENS[tab]();
  if (mine !== seq) return;
  cleanup = (await mod.render(root)) || null;
}

/** The first open of a new work day goes to the review (once per day on this phone), when there is a day to look back at. */
async function reviewFirst() {
  try {
    const d = await import('../js/review/data.js');
    if (await d.seenToday(await d.workDayNow())) return;
    const r = await d.loadReview();
    if (r.empty || !r.back) { await d.markSeen(r.today); return; }
    if (location.hash !== '#review') history.replaceState(null, '', '#review');
  } catch (e) { console.error('review', e); }
}

async function start() {
  await ensureVaults();
  await reviewFirst();
  window.addEventListener('hashchange', show);
  import('./school.js').then((m) => m.watchTaps(document.getElementById('screen'))); // 5 taps on a title band: the School code
  show();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
  import('../js/sync-run.js').then((m) => m.startAutoSync()).catch((e) => console.error('sync', e));
  navigator.storage?.persist?.().catch(() => {});
  // one quiet line above the tabs: is this phone talking to the laptop's repo?
  const line = document.getElementById('p-sync');
  const say = (d) => {
    const t = d.status === 'off' ? 'SYNC OFF · CONNECT A PRIVATE REPO IN THE MAIN APP'
      : d.status === 'offline' ? 'OFFLINE · EVERYTHING IS SAVED HERE AND SENDS LATER'
      : d.status === 'error' ? `SYNC PROBLEM · ${d.message || ''}`.slice(0, 80)
      : d.status === 'running' ? 'SYNCING…' : d.at ? `SYNCED ${new Date(d.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
    line.textContent = t; line.hidden = !t;
  };
  bus.addEventListener('sync', (e) => say(e.detail));
}
start();
