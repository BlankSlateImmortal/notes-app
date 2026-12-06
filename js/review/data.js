// Gathers what the daily review needs and saves what you choose in it. Used by the laptop popup (js/views/review.js) and the phone
// (m/review.js). Choices and "seen" are kept per device (settings); the work itself (tasks, a moved post date) syncs as usual.
import { listNotes, getNote, saveNote, getSetting, setSetting } from '../store.js';
import { allEvents, addEvent } from '../event-store.js';
import { customOrbits } from '../stars/data.js';
import { youtubeView } from '../stars/yt-view.js';
import { buildReview } from './build.js';
import { dayNow } from './day.js';
import { questTask } from './learn.js';
import * as goals from '../goals.js';
import { loadLife } from '../life/data.js';
import { upcoming } from '../private/people.js';

const SEEN = 'review:seen', CHOICE = 'review:choice', WHY = 'review:why';

/** The work day now, from the log. */
export async function workDayNow(now = Date.now()) { return dayNow(await allEvents().catch(() => []), now); }

/** Everything the review shows, for the work day it is now. */
export async function loadReview(now = Date.now()) {
  const events = await allEvents().catch(() => []);
  const today = dayNow(events, now);
  const [notes, stored, custom, hist, choice, why] = await Promise.all([
    listNotes('youtube').catch(() => []), getSetting('stars:cabinets', null), customOrbits().catch(() => ({})),
    goals.history().catch(() => []), getSetting(CHOICE, null), getSetting(WHY, {}),
  ]);
  let goalsToday = null;
  try { goalsToday = await goals.today(now); } catch { /* no goals on this device */ }
  let yt = null;
  try { yt = youtubeView({ notes, events, stored, customOrbits: custom.youtube || [], today, thumbsOf: (n) => (n.meta?.thumbs || []).length }); } catch (e) { console.error('review: planner', e); }
  let birthdays = [];
  try { birthdays = upcoming(await loadLife(), today, 7); } catch { /* no People log yet */ }
  return buildReview({ now, today, events, notes, yt, goalDays: hist, goalsToday, why, choice: choice?.day === today ? choice.choice : null, birthdays });
}

/** Has the review been shown on this device for this work day? */
export async function seenToday(day) { return (await getSetting(SEEN, null)) === day; }
export const markSeen = (day) => setSetting(SEEN, day);

/** The heads-up choice: 'lock' adds today's first goal, 'move' sets a new post date, 'handle' only remembers. */
export async function choose(review, choice) {
  const r = review.risk;
  if (!r) return;
  const c = r.choices.find((x) => x.id === choice);
  if (!c) return;
  if (choice === 'lock' && r.goal) await goals.addFirst(r.goal);
  if (choice === 'move' && c.to && r.id) {
    const n = await getNote(r.id);
    if (n) { n.meta = { ...(n.meta || {}), postDate: c.to }; await saveNote(n); }
  }
  await setSetting(CHOICE, { day: review.today, choice });
}

/** "What got in the way?" for the last day (optional; one chip). */
export async function setWhy(day, chip) {
  const w = await getSetting(WHY, {});
  if (w[day] === chip || chip === 'skip') delete w[day]; else w[day] = chip;
  await setSetting(WHY, w);
}

/** Accept a daily quest: it becomes a task for today, flagged daily (it counts toward the level when done). */
export const acceptQuest = (q, today) => addEvent(questTask(q, today));

/** End the day by hand (7.1): the next activity starts a new work day. */
export const endDay = () => addEvent({ kind: 'day', op: 'end' });
