// Cabinets as categories (plan S4, steps 4.1-4.2). Pure: no DOM, no storage, so it is easy to test.
//
// A star page holds CABINETS. A cabinet is a category you make (YouTube: a genre such as Horror shorts; Writing: Stories ...). Each
// cabinet has four slots: at most four things in progress at once, drawn as a ring of four arcs. A finished thing is shelved at
// once and leaves the ring. Things with no cabinet wait in the Unfiled tray.
//
// No data moves. A video is still a note in the YouTube vault. Which cabinet it sits in is `meta.cab`:
//   a string  = that cabinet's id          '' or null = Unfiled on purpose        missing = the old way (its channel / orbit tag)
// so every old video lands in the cabinet named after its old channel without any rewrite.
//
// YouTube (boards Y3, Y5): a cabinet is a GENRE (Horror shorts, Longform anime breakdown), not a channel. The channel is a field
// on each video (meta.channel); a cabinet has a DEFAULT CHANNEL that new videos in it take, and a choice to stay in the ranking
// (no = portfolio). A video's cabinet is meta.cab once it has one, so changing its channel never moves it.

import { starById, orbitOfNote, isMoon, KIND, DAY } from './model.js';

export const SLOTS = 4;
export const WORDS_GOAL = 1000;   // a script / draft fills its arc at this many words (it can go over)
export const STALE_DAYS = 14;     // untouched this long and not done: grey, with a STALE tag
export const NAME_MAX = 40;
/** The YouTube channels (a video's channel field). Scribbles is the portfolio channel: it tracks no numbers. */
export const YT_CHANNELS = ['Scribbles', 'Anovelty', 'LostInThoughtMindAdrift'];
const PORTFOLIO = ['Scribbles'];
/** A cabinet's default channel: its own, else the channel it is named after (the old channel cabinets), else none. */
export const cabChannel = (cab) => (cab && YT_CHANNELS.includes(cab.channel) ? cab.channel : cab && cab.channel === undefined && YT_CHANNELS.includes(cab.id) ? cab.id : null);
/** Does the cabinet count in the ranking? Its own choice, else not for a portfolio channel. */
export const cabRanked = (cab) => (cab && typeof cab.rank === 'boolean' ? cab.rank : !PORTFOLIO.includes(cabChannel(cab)));
/** A video's channel: its own field, else its cabinet's default channel. */
export const channelOf = (note, cab) => (YT_CHANNELS.includes(note?.meta?.channel) ? note.meta.channel : cabChannel(cab));

/** The four stage circles per star that has them, in order. */
export const STAGE_SETS = {
  youtube: ['IDEA', 'SCRIPT', 'EDIT', 'THUMBNAIL'],
  writing: ['IDEA', 'DRAFT 1', 'DRAFT 2', 'EDIT'],
  music: ['IDEA', 'LYRICS', 'DEMO', 'DONE'],
};
/** Songs move through stages; the ring fills by stage (board MU1: IDEA 25 · LYRICS 50 · DEMO 75 · DONE 100). */
export const SONG_STAGES = ['idea', 'lyrics', 'demo', 'done'];
const songFill = (note) => (SONG_STAGES.indexOf(note?.meta?.stage || 'idea') + 1) / 4;
const KEYS = ['a', 'b', 'c', 'd']; // meta.st = { a, b, c, d } with 0 none, 1 half, 2 done (the circles, in order)

export const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
export const idOf = (name) => cleanName(name);
/** The words a script or draft aims for: its own goal (Writing sets one per project), else 1K. */
export const goalOf = (note) => (Number(note?.meta?.goal) > 0 ? Number(note.meta.goal) : WORDS_GOAL);
export const wordsOf = (note) => (String(note?.text || '').match(/\S+/g) || []).length;

/** Is this star made of cabinets (a star whose items are notes)? Life, Hobbies and School are rooms. */
export const hasCabinets = (starId) => !!starById(starId)?.tag;

/** The table's cabinets for a star (names only), before the user changes anything. */
export const seedCabinets = (starId) => (starById(starId)?.orbits || []).filter((o) => o.kind === KIND.CABINET && !o.external).map((o) => ({ id: o.id, name: o.name }));

/**
 * The cabinets to draw: the user's saved list (or the table's), then any older orbit a note still carries (so nothing vanishes),
 * then the user's own orbits made with + ORBIT. `stored` = { starId: [{id,name}] } or null.
 */
export function cabinetsOf(starId, { stored = null, notes = [], customOrbits = [] } = {}) {
  const star = starById(starId);
  if (!star?.tag) return [];
  const list = [...((stored && stored[starId]) || seedCabinets(starId))].map((c) => ({ ...c, id: c.id, name: c.name || c.id }));
  const have = new Set(list.map((c) => c.id));
  if (!stored || !stored[starId]) {
    customOrbits.forEach((n) => { if (n && !have.has(n)) { list.push({ id: n, name: n }); have.add(n); } });
    notes.filter((n) => isMoon(n, star)).forEach((n) => { if (n.meta?.cab === undefined) { const id = orbitOfNote(n, star); if (id && !have.has(id)) { list.push({ id, name: id }); have.add(id); } } });
  }
  return list;
}

/** Which cabinet id a note sits in, or null for the Unfiled tray. */
export function cabOf(note, starId) {
  const star = starById(starId);
  if (!star?.tag) return null;
  const c = note?.meta?.cab;
  if (c === '' || c === null) return null;
  if (typeof c === 'string') return c;
  return orbitOfNote(note, star); // the old way: its channel (YouTube) or orbit tag
}

/** Finished things leave the ring and go on the shelf. YouTube: posted (or scrapped, shown dim). Elsewhere: marked done. */
export function shelfState(note, starId) {
  if (starId === 'youtube') return note?.meta?.stage === 'posted' ? 'done' : note?.meta?.stage === 'scrapped' ? 'scrapped' : null;
  if (starId === 'music') return note?.meta?.stage === 'done' ? 'done' : null;
  return note?.meta?.done ? 'done' : null;
}
export const isShelved = (note, starId) => shelfState(note, starId) !== null;
export const isStale = (note, now = Date.now()) => now - (note?.updatedAt || 0) > STALE_DAYS * DAY;

/** The four circles of one item: 0 none, 1 half (in progress), 2 done. Explicit (meta.st) beats what can be told from the note. */
export function circles(note, starId, { thumbs = 0 } = {}) {
  const set = STAGE_SETS[starId];
  if (!set) return null;
  const st = note?.meta?.st || {};
  const stage = note?.meta?.stage || 'idea';
  if (starId === 'music') { const i = Math.max(0, SONG_STAGES.indexOf(stage)); return [0, 1, 2, 3].map((k) => (k < i ? 2 : k === i ? (stage === 'done' ? 2 : 1) : 0)); }
  if (starId === 'writing') return KEYS.map((k, i) => (st[k] === 0 || st[k] === 1 || st[k] === 2 ? st[k] : i === 0 ? 1 : 0)); // board WR2: nothing advances on its own; a new project is at IDEA
  const past = (k) => ['ready', 'scheduled', 'posted'].includes(stage) && k !== 'a' ? 2 : null;
  const derived = {
    a: String(note?.title || '').trim() ? 2 : 1,
    b: starId === 'youtube' ? (past('b') ?? (['film', 'edit'].includes(stage) ? 2 : wordsOf(note) > 0 ? 1 : 0)) : (wordsOf(note) > 0 ? 1 : 0),
    c: starId === 'youtube' ? (past('c') ?? (stage === 'edit' ? 1 : 0)) : 0,
    d: starId === 'youtube' ? (past('d') ?? (thumbs > 0 ? 1 : 0)) : 0,
  };
  return KEYS.map((k) => (st[k] === 0 || st[k] === 1 || st[k] === 2 ? st[k] : derived[k]));
}
export const readyToPost = (c) => !!c && c.length === 4 && c.every((x) => x === 2);
/** Click on a circle: none > half > done > none. */
export const nextCircle = (v) => (v === 2 ? 0 : v === 1 ? 2 : 1);
/** The meta patch for one circle changed to the next value. */
export function circlePatch(note, starId, index, opts) {
  const now = circles(note, starId, opts) || [0, 0, 0, 0];
  const st = Object.fromEntries(KEYS.map((k, i) => [k, now[i]]));
  st[KEYS[index]] = nextCircle(now[index]);
  return { st };
}

/** What one cabinet ring shows: four slots (each an in-progress item or null), the shelf, and how stale / over it is. */
export function ringOf(cab, starId, notes, { now = Date.now(), thumbsOf = () => 0 } = {}) {
  const star = starById(starId);
  const mine = notes.filter((n) => isMoon(n, star) && cabOf(n, starId) === cab.id);
  const live = mine.filter((n) => !isShelved(n, starId)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const shelved = mine.filter((n) => shelfState(n, starId) === 'done');
  const slot = (n) => ({
    id: n.id, title: n.title || 'Untitled', words: wordsOf(n), goal: goalOf(n), fill: starId === 'music' ? songFill(n) : Math.min(1, wordsOf(n) / goalOf(n)), stale: isStale(n, now), last: n.updatedAt || 0,
    stage: n.meta?.stage || 'idea', circles: circles(n, starId, { thumbs: thumbsOf(n) }),
  });
  const slots = Array.from({ length: SLOTS }, (_, i) => (live[i] ? slot(live[i]) : null));
  return {
    id: cab.id, name: cab.name, channel: cabChannel(cab), ranked: cabRanked(cab), slots, used: live.length, over: Math.max(0, live.length - SLOTS), full: live.length >= SLOTS,
    stale: live.filter((n) => isStale(n, now)).length, shelved: shelved.length, extra: live.slice(SLOTS).map(slot),
    last: Math.max(0, ...mine.map((n) => n.updatedAt || 0)),
  };
}

/** The Unfiled tray: items with no cabinet (in progress). */
export function unfiledOf(starId, notes) {
  const star = starById(starId);
  return notes.filter((n) => isMoon(n, star) && cabOf(n, starId) === null && !isShelved(n, starId)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
/** Everything shelved on the star, newest first. */
export function shelfOf(starId, notes) {
  const star = starById(starId);
  return notes.filter((n) => isMoon(n, star) && isShelved(n, starId)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/* ---------- changes (each returns what to save; the caller writes it) ---------- */

/** Make a cabinet. Returns { list } or { error }. */
export function addCabinet(list, name, { channel, rank } = {}) {
  const n = cleanName(name);
  if (!n) return { error: 'Give the cabinet a name.' };
  if (list.some((c) => c.id.toLowerCase() === n.toLowerCase() || c.name.toLowerCase() === n.toLowerCase())) return { error: `There is already a cabinet called ${n}.` };
  return { list: [...list, { id: n, name: n, ...infoOf({ channel, rank }) }], id: n };
}
const infoOf = ({ channel, rank } = {}) => ({ ...(channel !== undefined ? { channel: YT_CHANNELS.includes(channel) ? channel : null } : {}), ...(typeof rank === 'boolean' ? { rank } : {}) });
/** Change a cabinet's default channel or ranking choice (board Y5). Its videos keep their own channel. */
export function setCabinetInfo(list, id, info) {
  if (!list.some((c) => c.id === id)) return { error: 'No such cabinet.' };
  return { list: list.map((c) => (c.id === id ? { ...c, ...infoOf(info) } : c)) };
}
/** YouTube: the meta patches that pin every video to the cabinet it shows in now (meta.cab), once, so the channel field can
 *  change without moving it. Only videos still placed the old way (no meta.cab) get one. */
export function pinCabs(notes, starId = 'youtube') {
  const star = starById(starId);
  return notes.filter((n) => !n.deleted && n.vaultId === star?.vault && n.meta?.cab === undefined && isMoon(n, star))
    .map((n) => ({ id: n.id, meta: { cab: cabOf(n, starId) || '' } }));
}
/** Rename: only the name changes, so the videos in it stay in it. */
export function renameCabinet(list, id, name) {
  const n = cleanName(name);
  if (!n) return { error: 'Give the cabinet a name.' };
  if (list.some((c) => c.id !== id && c.name.toLowerCase() === n.toLowerCase())) return { error: `There is already a cabinet called ${n}.` };
  return { list: list.map((c) => (c.id === id ? { ...c, name: n } : c)) };
}
/** Delete: nothing is lost. Its items go to Unfiled on purpose (meta.cab = ''), so they do not come back by their old channel. */
export function deleteCabinet(list, id, notes, starId) {
  const star = starById(starId);
  const patches = notes.filter((n) => !n.deleted && n.vaultId === star?.vault && cabOf(n, starId) === id).map((n) => ({ id: n.id, meta: { cab: '' } }));
  return { list: list.filter((c) => c.id !== id), patches };
}
/** Put an item in a cabinet (or Unfiled with null). Refuses a full cabinet, unless the item is already in it. */
export function fileInto(list, note, starId, cabId, notes) {
  if (cabId !== null && !list.some((c) => c.id === cabId)) return { error: 'No such cabinet.' };
  if (cabId !== null && cabOf(note, starId) !== cabId && !isShelved(note, starId)) {
    const c = ringOf({ id: cabId, name: cabId }, starId, notes);
    if (c.full) return { error: `${cabId} is full: ${SLOTS} things in progress. Finish or shelve one first.` };
  }
  return { patch: { cab: cabId === null ? '' : cabId } };
}
/** Can a new item go in this cabinet? */
export const hasRoom = (ring) => ring.used < SLOTS;
