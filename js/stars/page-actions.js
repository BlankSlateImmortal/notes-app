// What the star page changes (plan S4 + S8). Each action reads what it needs, uses the pure rules in cabinets.js, and writes
// through the store. A failed rule throws a plain Error whose message the page shows under the plate.
import { listNotes, getNote, saveNote, createNote, getSetting, setSetting, bus } from '../store.js';
import { addEvent } from '../event-store.js';
import { starById, tagsForNew } from './model.js';
import { customOrbits } from './data.js';
import { cabinetsOf, addCabinet, renameCabinet as renameIn, deleteCabinet, fileInto, circlePatch, circles, readyToPost, setCabinetInfo, pinCabs, cabChannel, YT_CHANNELS } from './cabinets.js';
import { statPayload } from './stats.js';

const KEY = 'stars:cabinets';
const poke = () => bus.dispatchEvent(new CustomEvent('notes', { detail: {} }));

async function current(starId) {
  const star = starById(starId);
  const [stored, notes, custom] = await Promise.all([getSetting(KEY, null), listNotes(star.vault), customOrbits()]);
  return { star, stored, notes, list: cabinetsOf(starId, { stored, notes, customOrbits: custom[starId] || [] }) };
}
const keep = async (starId, stored, list) => { await setSetting(KEY, { ...(stored || {}), [starId]: list }); poke(); };
const patchNote = async (id, meta) => { const n = await getNote(id); if (!n) return null; n.meta = { ...(n.meta || {}), ...meta }; return saveNote(n); };

export async function makeCabinet(starId, name, info = {}) {
  const { stored, list } = await current(starId);
  const r = addCabinet(list, name, info);
  if (r.error) throw new Error(r.error);
  await keep(starId, stored, r.list);
  return { id: r.id };
}
export async function renameCabinet(starId, id, name) {
  const { stored, list } = await current(starId);
  const r = renameIn(list, id, name);
  if (r.error) throw new Error(r.error);
  await keep(starId, stored, r.list);
}
/** Board Y5: a cabinet's default channel and whether it stays in the ranking. */
export async function setCabInfo(starId, id, info) {
  const { stored, list } = await current(starId);
  const r = setCabinetInfo(list, id, info);
  if (r.error) throw new Error(r.error);
  await keep(starId, stored, r.list);
}
/** The YouTube cabinets (with channel and ranking), for pages outside the star page. */
export async function ytCabinets() { return (await current('youtube')).list; }
/** YouTube, once: pin every video to the cabinet it shows in now, so its channel can change without moving it (boards Y3, Y5). */
export async function pinYouTube() {
  if (await getSetting('youtube:cabsPinned', false)) return 0;
  const { notes } = await current('youtube');
  const ps = pinCabs(notes);
  for (const p of ps) await patchNote(p.id, p.meta);
  await setSetting('youtube:cabsPinned', true);
  return ps.length;
}
/** A video's channel field. */
export async function setChannel(noteId, channel) {
  if (channel && !YT_CHANNELS.includes(channel)) throw new Error('No such channel.');
  const n = await getNote(noteId); if (!n) return;
  const { list } = await current('youtube');
  const { cabOf } = await import('./cabinets.js');
  n.meta = { ...(n.meta || {}), cab: n.meta?.cab === undefined ? (cabOf(n, 'youtube') || '') : n.meta.cab, channel: channel || null };
  void list; await saveNote(n);
}
export async function removeCabinet(starId, id) {
  const { stored, list, notes } = await current(starId);
  const r = deleteCabinet(list, id, notes, starId);
  for (const p of r.patches) await patchNote(p.id, p.meta);
  await keep(starId, stored, r.list);
}
export async function fileItem(starId, noteId, cabId) {
  const { list, notes } = await current(starId);
  const note = notes.find((n) => n.id === noteId);
  if (!note) throw new Error('That item is gone.');
  const r = fileInto(list, note, starId, cabId, notes);
  if (r.error) throw new Error(r.error);
  const extra = {};
  if (starId === 'youtube' && cabId) {
    const ch = cabChannel(list.find((c) => c.id === cabId));
    if (!YT_CHANNELS.includes(note.meta?.channel) && ch) extra.channel = ch;
    if (note.meta?.loose) Object.assign(extra, { loose: false, stage: note.meta?.stage || 'idea' });
  }
  await patchNote(noteId, { ...r.patch, ...extra });
}
/** A new item in a cabinet: a video in YouTube, a project elsewhere. The cabinet must have a free slot. */
export async function newItem(starId, cabId, title) {
  const { star, list, notes } = await current(starId);
  if (cabId && !list.some((c) => c.id === cabId)) throw new Error('Pick a cabinet first.');
  const t = String(title || '').trim();
  const meta = { ...(cabId && starId !== 'youtube' ? tagsForNew(starId, cabId) : {}), cab: cabId || '' };
  if (starId === 'youtube') { meta.stage = 'idea'; const ch = cabChannel(list.find((c) => c.id === cabId)); if (ch) meta.channel = ch; meta.log = [{ s: 'idea', at: Date.now() }]; }
  else if (starId === 'music') Object.assign(meta, { kind: 'song', stage: 'idea', sections: [], cabinet: true, log: [{ s: 'idea', at: Date.now() }] });
  else meta.cabinet = true;
  if (cabId) {
    const { ringOf } = await import('./cabinets.js');
    if (ringOf(list.find((c) => c.id === cabId), starId, notes).full) throw new Error('That cabinet is full. Finish or move one first.');
  }
  return createNote(star.vault, { title: t, meta });
}
/** Click on one of the four stage circles of an item. Four done moves a video to READY. */
export async function cycleCircle(starId, noteId, index) {
  const n = await getNote(noteId); if (!n) return;
  if (starId === 'music') { // a song's pips are its stage: press LYRICS and the song is at the lyrics stage
    const { SONG_STAGES } = await import('./cabinets.js');
    const to = SONG_STAGES[index] || 'idea';
    if ((n.meta?.stage || 'idea') === to) return;
    n.meta = { ...n.meta, stage: to, log: [...(n.meta?.log || []), { s: to, at: Date.now() }] }; await saveNote(n); return;
  }
  const thumbs = (n.meta?.thumbs || []).length;
  const patch = circlePatch(n, starId, index, { thumbs });
  const meta = { ...n.meta, ...patch };
  if (starId === 'youtube' && readyToPost(circles({ ...n, meta }, starId, { thumbs })) && ['idea', 'script', 'film', 'edit'].includes(meta.stage || 'idea')) {
    meta.stage = 'ready'; meta.log = [...(meta.log || []), { s: 'ready', at: Date.now() }];
  }
  n.meta = meta; await saveNote(n);
}
/** The week's numbers: one `stat` event each. */
export async function saveStats(entries, week) {
  for (const e of entries) await addEvent(statPayload(e.video, e.metric, e.value, week));
}
/** Set or move a video's post date (board Y2: MOVE A POST DATE / + PLAN A VIDEO). The plan works back from it. */
export async function setPostDate(noteId, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) throw new Error('Pick a day.');
  const n = await patchNote(noteId, { postDate: day });
  if (!n) throw new Error('That video is gone.');
  return `Post date set. The plan works back from ${day}.`;
}

/* ---------- board WR1: the voice-note inbox and the daily word goal ---------- */
const titleOf = (text) => { const w = String(text || '').trim().split(/\s+/).filter(Boolean); return w.length ? w.slice(0, 6).join(' ') + (w.length > 6 ? '…' : '') : 'Voice note'; };
/** File an inbox note into a cabinet: it becomes a new project there (title from its first words), and leaves the inbox. */
export async function fileInbox(starId, item, cabId) {
  const { star, list, notes } = await current(starId);
  if (!list.some((c) => c.id === cabId)) throw new Error('Pick a cabinet.');
  const { ringOf } = await import('./cabinets.js');
  if (ringOf(list.find((c) => c.id === cabId), starId, notes).full) throw new Error('That cabinet is full. Finish or move one first.');
  const song = starId === 'music' ? { kind: 'song', stage: 'idea', sections: [], log: [{ s: 'idea', at: Date.now() }] } : {}; // a hummed clip becomes a song at the idea stage, audio kept
  const n = await createNote(star.vault, { title: starId === 'music' ? (item.via === 'voice' ? 'Hummed idea' : titleOf(item.text)) : titleOf(item.text), text: starId === 'music' ? '' : item.text || '', meta: { ...(starId === 'youtube' ? (cabChannel(list.find((c) => c.id === cabId)) ? { channel: cabChannel(list.find((c) => c.id === cabId)) } : {}) : tagsForNew(starId, cabId)), cab: cabId, cabinet: true, ...song, ...(item.voice ? { voice: item.voice } : {}) } });
  await addEvent({ kind: 'note', op: 'file', ref: item.id, to: `${starId}/${cabId}`.slice(0, 60) });
  return `Filed into ${list.find((c) => c.id === cabId).name}.`;
}
/** Send an inbox note to the YouTube ideas tray (an unfiled idea there). */
export async function inboxToYouTube(item) {
  await createNote('youtube', { title: titleOf(item.text), text: item.text || '', meta: { cab: '', stage: 'idea', ...(item.voice ? { voice: item.voice } : {}) } });
  await addEvent({ kind: 'note', op: 'file', ref: item.id, to: 'youtube/tray' });
  return 'Sent to the YouTube ideas tray.';
}
export const getWordGoal = () => getSetting('writing:goal', 500);
export async function setWordGoal(n) {
  const v = Math.round(Number(n));
  if (!(v >= 50 && v <= 20000)) throw new Error('A daily goal between 50 and 20,000 words.');
  await setSetting('writing:goal', v); poke();
  return `Daily goal: ${v.toLocaleString('en-US')} words.`;
}

/* ---------- Writing cabinet and project pages (boards WR2, WR3) ---------- */
/** A new project in a cabinet: name, optional word goal, the stage to start at (0..3), optionally a new canvas of its own. */
export async function makeProject(cabId, { title, goal = 0, stage = 0, canvas = false }) {
  const { movePatch } = await import('./wr-model.js');
  const n = await newItem('writing', cabId, title);
  const g = Math.round(Number(goal));
  n.meta = { ...movePatch(n, Math.max(0, Math.min(3, Number(stage) || 0))), ...(g >= 50 && g <= 500000 ? { goal: g } : {}) };
  await saveNote(n);
  if (canvas) await createNote('writing', { title: `${n.title || 'Project'} · canvas`, meta: { kind: 'canvas', forNote: n.id } });
  return n;
}
/** Move a project to stage i (0..4) by hand. DONE (4) sends it to the shelf. */
export async function moveStage(noteId, i) {
  const { movePatch } = await import('./wr-model.js');
  const n = await getNote(noteId); if (!n) return null;
  n.meta = movePatch(n, i); await saveNote(n); return n;
}
export const getYearGoal = (cabId) => getSetting(`writing:yeargoal:${cabId}`, 0);
export async function setYearGoal(cabId, v) {
  const n = Math.round(Number(v));
  if (!(n >= 0 && n <= 1000)) throw new Error('A year goal between 0 and 1,000 (0 = none).');
  await setSetting(`writing:yeargoal:${cabId}`, n);
}
/** Board WR3 SEND TO: a copy goes to the YouTube ideas tray or the Music studio; the copy keeps a link back (meta.from). */
export async function sendProject(noteId, to) {
  const n = await getNote(noteId); if (!n) throw new Error('That project is gone.');
  const from = { star: 'writing', id: n.id };
  if (to === 'youtube') { await createNote('youtube', { title: n.title || 'Untitled', text: n.text || '', html: n.html || '', meta: { cab: '', stage: 'idea', from } }); return 'A copy is in the YouTube ideas tray.'; }
  if (to === 'music') { await createNote('music', { title: n.title || 'Untitled', text: n.text || '', html: n.html || '', meta: { kind: 'song', stage: 'idea', sections: [], cabinet: true, log: [{ s: 'idea', at: Date.now() }], from } }); return 'A copy is a new song in the Music studio.'; }
  throw new Error('Not there yet.');
}

/* ---------- Music cabinet, song and sound bank pages (boards MU2, MU3, MU4) ---------- */
/** A new song in a cabinet. `from`: '' (blank) or the id of a loose song (one not in a cabinet) to file in. */
export async function makeSong(cabId, { title, from = '' }) {
  if (from) {
    const n = await getNote(from); if (!n) throw new Error('That song is gone.');
    const { list, notes } = await current('music');
    const { ringOf } = await import('./cabinets.js');
    const c = list.find((x) => x.id === cabId); if (!c) throw new Error('Pick a cabinet first.');
    if (ringOf(c, 'music', notes).full) throw new Error('That cabinet is full. Finish or move one first.');
    n.meta = { ...n.meta, ...tagsForNew('music', cabId), kind: 'song', cab: cabId, cabinet: true, stage: n.meta?.stage || 'idea', log: n.meta?.log || [{ s: 'idea', at: Date.now() }] };
    if (title) n.title = String(title).trim().slice(0, 120);
    await saveNote(n); return n;
  }
  return newItem('music', cabId, title);
}
/** Move a song to stage i (0..3) by hand. DONE puts it on the cabinet's tracklist. */
export async function moveSong(noteId, i) {
  const { movePatch } = await import('./mu-model.js');
  const n = await getNote(noteId); if (!n) return null;
  n.meta = movePatch(n, i); await saveNote(n); return n;
}
export const getTracklist = (cabId) => getSetting(`music:tracklist:${cabId}`, []);
export const setTracklist = (cabId, ids) => setSetting(`music:tracklist:${cabId}`, ids.slice(0, 200));
/** Board MU3 SEND TO: a YouTube idea (e.g. a music video) or a Writing note, each keeping a link back. */
export async function sendSong(noteId, to) {
  const n = await getNote(noteId); if (!n) throw new Error('That song is gone.');
  const from = { star: 'music', id: n.id };
  if (to === 'youtube') { await createNote('youtube', { title: `${n.title || 'Untitled'} · music video`, text: n.text || '', meta: { cab: '', stage: 'idea', from } }); return 'A copy is in the YouTube ideas tray.'; }
  if (to === 'writing') { await createNote('writing', { title: n.title || 'Untitled', text: n.text || '', html: n.html || '', meta: { from } }); return 'A copy is a new note in Writing (loose ideas).'; }
  throw new Error('Not there yet.');
}
