// Intentions (plan docs/plans/stars-intentions.md, phase 2). Pure: no DOM, no storage, so the rules can be tested.
//
// A session is today's list of 3-5 intentions, each `{ id, text, star, orbit, windowMins, startedAt, status, link? }`.
// The orbits it names are open; everything else is sealed (dim on the sky, its rooms refuse to open, its notes left out of
// search and Recent). Life is always open. This is self-discipline in a static site, not security.
import { starById, orbitOfNote, starOfVault, isReadable } from '../stars/model.js';

export const MIN_N = 3;
export const MAX_N = 5;
export const MIN_WORDS = 6;
export const WINDOWS = [60, 120, 180, 360]; // minutes: within 1 / 2 / 3 / 6 h
export const WAIT_MS = 60000; // the break-the-seal wait
const MIN = 60000;

// A verb from this list, or a number / range, makes a line specific. Kept short on purpose.
const VERBS = ['write', 'draw', 'record', 'edit', 'film', 'finish', 'script', 'storyboard', 'animate', 'render', 'model', 'sculpt',
  'design', 'outline', 'draft', 'revise', 'rewrite', 'publish', 'upload', 'post', 'send', 'build', 'code', 'fix', 'ship', 'compose',
  'practice', 'run', 'lift', 'cook', 'clean', 'read', 'study', 'review', 'plan', 'invoice', 'pay', 'call', 'email', 'schedule', 'cut',
  'color', 'ink', 'sketch', 'shoot', 'mix', 'master', 'log', 'file', 'submit', 'learn', 'make', 'create', 'add', 'complete', 'organize'];
const VAGUE = ['work on', 'some', 'stuff', 'try to', 'things', 'maybe', 'a bit', 'a little', 'whatever', 'etc', 'misc', 'catch up',
  'look at', 'think about', 'deal with', 'get started', 'kind of', 'sort of'];

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const NUM = /\d+(?:[.,]\d+)?\s*(?:[-–—]\s*\d+(?:[.,]\d+)?)?/;

/**
 * Is this one line specific? Returns { ok, reasons: [...] }. `opts.orbits` = valid "star/orbit" keys (the picker's list).
 * Reasons are short, shown at the gate when a line is bounced.
 */
export function checkIntention(i, opts = {}) {
  const reasons = [];
  const text = String(i?.text || '').trim();
  const w = words(text);
  const low = ` ${text.toLowerCase().replace(/[^a-z0-9\s'–—.-]/g, ' ')} `;
  if (w.length < MIN_WORDS) reasons.push(`Use at least ${MIN_WORDS} words (this has ${w.length}).`);
  const verb = VERBS.some((v) => new RegExp(`\\b${v}(?:s|es|ed|ing)?\\b`).test(low));
  const num = NUM.test(text);
  if (!verb && !num) reasons.push('Name an action (write, edit, record...) or a number (5-6 s, 600 words, frames 7-12).');
  const hit = VAGUE.find((p) => low.includes(` ${p} `) || low.includes(` ${p}.`));
  if (hit) reasons.push(`"${hit}" is vague: say what will exist when you are done.`);
  if (!WINDOWS.includes(i?.windowMins) && !(Number.isFinite(i?.windowMins) && i.windowMins >= 15 && i.windowMins <= 720 && i.byClock)) reasons.push('Pick a window: within 1, 2, 3 or 6 hours (or a clock time).');
  const key = i?.star && i?.orbit ? `${i.star}/${i.orbit}` : '';
  if (!key) reasons.push('Pick the orbit this belongs to.');
  else if (opts.orbits && !opts.orbits.includes(key)) reasons.push('That orbit is not on the sky.');
  return { ok: reasons.length === 0, reasons };
}

/** The whole list: 3-5 lines, each specific. `{ ok, reasons, lines: [{ ok, reasons }] }`. */
export function checkList(list, opts = {}) {
  const lines = (list || []).map((i) => checkIntention(i, opts));
  const reasons = [];
  if ((list || []).length < MIN_N) reasons.push(`Add at least ${MIN_N} intentions.`);
  if ((list || []).length > MAX_N) reasons.push(`No more than ${MAX_N} intentions.`);
  return { ok: !reasons.length && lines.every((l) => l.ok), reasons, lines };
}

/** The window from a clock time ("17:30" today, or tomorrow if already past): minutes from `now`, 15..720. null if not valid. */
export function windowFromClock(hhmm, now = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0);
  let mins = Math.round((d.getTime() - now) / MIN);
  if (mins <= 0) mins += 1440;
  return mins >= 15 && mins <= 720 ? mins : null;
}

let seq = 0;
const mkId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Start a session from a valid list (call checkList first). Intentions all start the clock now. */
export function newSession(list, now = Date.now(), id = mkId()) {
  return {
    id, startedAt: now, endedAt: null,
    intentions: list.map((i) => ({ id: i.id || mkId(), text: String(i.text).trim(), star: i.star, orbit: i.orbit, windowMins: i.windowMins,
      startedAt: now, status: 'open', doneAt: null, link: i.link || null })),
    breaks: [], // { key, at, unsealAt }: the broken seals, logged for the review
  };
}

/** Free roam: no list, nothing sealed, no clock. It runs until you end it; only the time is kept, for the review. */
export function newRoam(now = Date.now(), id = mkId()) {
  return { id, roam: true, startedAt: now, endedAt: null, intentions: [], breaks: [] };
}
export const isRoam = (session) => !!session?.roam;

export const endOf = (i) => i.startedAt + i.windowMins * MIN;
/** done | missed (window ran out, not done) | open */
export const statusAt = (i, now = Date.now()) => (i.status === 'done' ? 'done' : now >= endOf(i) ? 'missed' : 'open');

export function markDone(session, id, now = Date.now()) {
  const i = session.intentions.find((x) => x.id === id);
  if (!i || i.status === 'done') return session;
  i.status = 'done'; i.doneAt = now;
  return session;
}

/** Linked canvas rule: an intention completes when every frame it is linked to is IN CUT (and there is at least one). */
export const framesDone = (frames) => !!frames?.length && frames.every((f) => f.status === 'cut');
export function applyFrameLink(session, link, frames, now = Date.now()) {
  if (!framesDone(frames)) return session;
  session.intentions.filter((i) => i.link && i.link === link && i.status !== 'done').forEach((i) => markDone(session, i.id, now));
  return session;
}

/** Session ends when every intention is done or its window has run out. */
export const sessionEnded = (session, now = Date.now()) => !!session && !session.roam && session.intentions.every((i) => statusAt(i, now) !== 'open'); // a roam only ends when you end it

/** The key an orbit has in sets: "star/orbit". */
export const keyOf = (starId, orbitId) => `${starId}/${orbitId}`;

/** Break the seal on an orbit: logs the skip and opens it after WAIT_MS. Returns the break record. */
export function breakSeal(session, starId, orbitId, now = Date.now()) {
  const key = keyOf(starId, orbitId);
  const had = session.breaks.find((b) => b.key === key);
  if (had) return had;
  const b = { key, at: now, unsealAt: now + WAIT_MS };
  session.breaks.push(b);
  return b;
}

/**
 * Is an orbit open? Life is always open, and every room that belongs to Life. With no session (the gate is up) nothing but
 * Life is open. Otherwise: named by an intention that has not run out, or a seal broken and the wait over.
 */
export function isOrbitOpen(session, starId, orbitId, now = Date.now()) {
  if (starId === 'life') return true;
  if (!session || session.endedAt) return false;
  if (session.roam) return true; // free roam: everything is open
  const key = keyOf(starId, orbitId);
  if (session.intentions.some((i) => keyOf(i.star, i.orbit) === key && statusAt(i, now) !== 'missed')) return true;
  return session.breaks.some((b) => b.key === key && now >= b.unsealAt);
}

/** A star is open if Life, or any of its orbits is. */
export function isStarOpen(session, starId, now = Date.now()) {
  if (starId === 'life') return true;
  const s = starById(starId);
  return !!s && s.orbits.some((o) => isOrbitOpen(session, starId, o.id, now));
}

/** Does a vault's room open? A vault is open if its star has any open orbit, or for Writing/Business-style note orbits, only when the star is. */
export function isVaultOpen(session, vault, now = Date.now()) {
  if (vault?.id === 'life') return true;
  return isStarOpen(session, starOfVault(vault), now);
}

/** Is a note visible (search, Recent)? Quick notes with no home land in the Inbox, which is always visible. */
export function isNoteVisible(session, note, vault, now = Date.now()) {
  if (!vault || note?.meta?.inbox) return true; // a quick note: it lands in the Inbox, which is always visible
  const star = starOfVault(vault);
  if (star === 'life') return true;
  if (isReadable(star, vault, note)) return true; // your own writing is never hidden
  const s = starById(star);
  const orbit = s && s.tag && vault.id === s.vault ? orbitOfNote(note, s) : null;
  if (orbit) return isOrbitOpen(session, star, orbit, now);
  return isStarOpen(session, star, now);
}

/** Review of a finished (or running) session: counts and hours, and each skip. */
export function reviewOf(session, now = Date.now()) {
  if (session.roam) {
    const mins = Math.max(0, Math.round(((session.endedAt || now) - session.startedAt) / MIN));
    return { roam: true, total: 0, done: 0, missed: 0, open: 0, hours: Math.round((mins / 60) * 10) / 10, mins, skips: [], list: [] };
  }
  const list = session.intentions.map((i) => ({ ...i, state: statusAt(i, now) }));
  const done = list.filter((i) => i.state === 'done');
  return {
    total: list.length, done: done.length, missed: list.filter((i) => i.state === 'missed').length, open: list.filter((i) => i.state === 'open').length,
    hours: Math.round((done.reduce((m, i) => m + Math.min(i.windowMins, Math.max(0, ((i.doneAt || now) - i.startedAt) / MIN)), 0) / 60) * 10) / 10,
    skips: session.breaks.map((b) => b.key), list,
  };
}

/** The soonest end among open intentions (for the HUD), or null. */
export function nextEnd(session, now = Date.now()) {
  const ends = session.intentions.filter((i) => statusAt(i, now) === 'open').map(endOf);
  return ends.length ? Math.min(...ends) : null;
}

/** "1:23" / "12 m" style time left. */
export function leftLabel(ms) {
  if (ms <= 0) return '0 m';
  const m = Math.ceil(ms / MIN);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m` : `${m} m`;
}

/** The orbit picker's keys, from the sky (stars with open sealed state not needed): every non-hidden, non-Life orbit. */
export function pickable(sky) {
  return sky.filter((s) => !s.hidden && s.id !== 'life').flatMap((s) => s.orbits.map((o) => ({ key: keyOf(s.id, o.id), star: s.id, orbit: o.id, name: o.name, label: `${s.name} · ${o.name}` })));
}
