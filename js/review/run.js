// Starts the daily review on the laptop (plan S7, 7.1-7.4): on the first open of a new work day (and when the app comes back into view
// after the day turned) the popup opens once. With nothing logged before today it stays closed: there is nothing to look back at.
// Keeps the work day for today's goals, and the one quiet heads-up line the goal bar shows.
import { bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { dayNow, workDays } from './day.js';
import { loadReview, seenToday, markSeen } from './data.js';
import { barLine } from './build.js';
import { useDay } from '../goals.js';

let events = [];
let line = '';
export const quietLine = () => line;

async function refresh() {
  events = await allEvents().catch(() => []);
  try { const r = await loadReview(); const l = barLine(r); if (l !== line) { line = l; bus.dispatchEvent(new CustomEvent('review-line')); } } catch (e) { console.error('review line', e); }
}

let checking = false;
export async function check() {
  if (checking || document.querySelector('.rv')) return;
  checking = true;
  try {
    const day = dayNow(events);
    if (await seenToday(day)) return;
    const r = await loadReview();
    if (r.empty || !r.back) { await markSeen(day); return; } // nothing to look back at yet (a fresh device)
    const { openReview } = await import('../views/review.js');
    await openReview();
    refresh();
  } finally { checking = false; }
}

export async function startReview() {
  await refresh();
  useDay((now) => dayNow(events, now)); // goals set late at night stay until the work day ends
  let t = 0;
  bus.addEventListener('events', () => { clearTimeout(t); t = setTimeout(refresh, 800); });
  bus.addEventListener('notes', () => { clearTimeout(t); t = setTimeout(refresh, 1500); });
  bus.addEventListener('settings', (e) => { if (String(e.detail?.key || '').startsWith('review:')) refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh().then(check); });
  setTimeout(check, 1200); // after the first screen has drawn
}

/** For tests and the phone: the work-day split of the current log. */
export const _workDays = () => workDays(events);
