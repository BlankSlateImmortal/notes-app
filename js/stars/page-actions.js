// What the star page changes (plan S4 + S8). Each action reads what it needs, uses the pure rules in cabinets.js, and writes
// through the store. A failed rule throws a plain Error whose message the page shows under the plate.
import { listNotes, getNote, saveNote, createNote, getSetting, setSetting, bus } from '../store.js';
import { addEvent } from '../event-store.js';
import { starById, tagsForNew } from './model.js';
import { customOrbits } from './data.js';
import { cabinetsOf, addCabinet, renameCabinet as renameIn, deleteCabinet, fileInto, circlePatch, circles, readyToPost } from './cabinets.js';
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

export async function makeCabinet(starId, name) {
  const { stored, list } = await current(starId);
  const r = addCabinet(list, name);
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
  await patchNote(noteId, r.patch);
}
/** A new item in a cabinet: a video in YouTube, a project elsewhere. The cabinet must have a free slot. */
export async function newItem(starId, cabId, title) {
  const { star, list, notes } = await current(starId);
  if (cabId && !list.some((c) => c.id === cabId)) throw new Error('Pick a cabinet first.');
  const t = String(title || '').trim();
  const meta = { ...(cabId ? tagsForNew(starId, cabId) : {}), cab: cabId || '' };
  if (starId === 'youtube') meta.stage = 'idea'; else meta.cabinet = true;
  if (cabId) {
    const { ringOf } = await import('./cabinets.js');
    if (ringOf(list.find((c) => c.id === cabId), starId, notes).full) throw new Error('That cabinet is full. Finish or move one first.');
  }
  return createNote(star.vault, { title: t, meta });
}
/** Click on one of the four stage circles of an item. Four done moves a video to READY. */
export async function cycleCircle(starId, noteId, index) {
  const n = await getNote(noteId); if (!n) return;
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
