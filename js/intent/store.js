// The session on this device (plan docs/plans/stars-intentions.md, phase 2). Kept in device settings, so it is never synced:
// the lock is per device, and clearing the browser's storage clears it (this is self-discipline, not security).
import { getSetting, setSetting, bus } from '../store.js';
import { newSession, newRoam, sessionEnded, reviewOf } from './model.js';

const KEY = 'intent:session';
const HISTORY = 'intent:history';
const REVIEW = 'intent:review'; // the last finished session, until the review has been seen
let cache; // undefined = not loaded yet

const changed = () => bus.dispatchEvent(new CustomEvent('intent'));

/** The running session, or null. A session whose intentions are all done or out of time is closed here: it moves to the
 *  history and waits as the pending review. */
export async function currentSession(now = Date.now()) {
  if (cache === undefined) cache = await getSetting(KEY, null);
  if (cache && !cache.endedAt && sessionEnded(cache, now)) await endSession(now);
  return cache && !cache.endedAt ? cache : null;
}
/** Synchronous peek for filters (null before the first load). */
export const peekSession = () => (cache && !cache.endedAt ? cache : null);

export async function startSession(list, now = Date.now()) {
  cache = newSession(list, now);
  await setSetting(KEY, cache);
  await setSetting(REVIEW, null);
  changed();
  return cache;
}
/** Free roam: a session with no list, nothing sealed. */
export async function startRoam(now = Date.now()) {
  cache = newRoam(now);
  await setSetting(KEY, cache);
  await setSetting(REVIEW, null);
  changed();
  return cache;
}
export async function saveSession(session = cache) {
  cache = session;
  await setSetting(KEY, session);
  changed();
}
export async function endSession(now = Date.now()) {
  if (!cache || cache.endedAt) return null;
  cache.endedAt = now;
  const review = { ...reviewOf(cache, now), endedAt: now, startedAt: cache.startedAt };
  const hist = await getSetting(HISTORY, []);
  hist.push({ id: cache.id, startedAt: cache.startedAt, endedAt: now, ...review, list: undefined });
  await setSetting(HISTORY, hist.slice(-60));
  await setSetting(REVIEW, review);
  await setSetting(KEY, cache);
  changed();
  return review;
}
export const pendingReview = () => getSetting(REVIEW, null);
export const clearReview = async () => { await setSetting(REVIEW, null); changed(); };
export const history = () => getSetting(HISTORY, []);
/** For tests and a "start over" escape in the console. */
export function _reset() { cache = undefined; }
