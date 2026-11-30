// Vaults, notes, attachments and settings. Every change is also written to an
// outbox so a later sync (GitHub) can send exactly what changed while offline.
import * as db from './db.js';

export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const DEFAULT_VAULTS = [
  { id: 'epitaph', name: 'Epitaph', num: '01', order: 1, theme: null, external: 'https://blankslateimmortal.github.io/Epitaph/' },
  { id: 'business', name: 'Business', num: '02', order: 2, theme: 'business' },
  { id: 'youtube', name: 'YouTube', num: '03', order: 3, theme: 'youtube' },
  { id: 'writing', name: 'Writing', num: '04', order: 4, theme: 'writing' },
  { id: 'music', name: 'Music', num: '04.1', order: 5, theme: 'music', parent: 'writing' },
  { id: 'tv', name: 'TV shows', num: '04.2', order: 6, theme: 'writing', parent: 'writing' },
  { id: 'movies', name: 'Movies', num: '04.3', order: 7, theme: 'writing', parent: 'writing' },
  { id: 'school', name: 'School', num: '05', order: 8, theme: 'grades', noNotes: true },
  { id: 'gradebook', name: 'Gradebook', num: '05.1', order: 9, theme: 'gradebook', parent: 'school', noNotes: true },
  { id: 'unf', name: 'UNF', num: '05.2', order: 10, theme: 'unf', parent: 'school', noNotes: true },
];

// Vaults added after a device was first set up, so existing installs get them too.
const ADDED_LATER = ['school', 'gradebook', 'unf'];

/** True for vaults that can't hold notes (an external site, or a dashboard like School). */
export const holdsNotes = (v) => !v.external && !v.noNotes;

async function queue(op, id) {
  await db.put('outbox', { op, id, at: Date.now() });
  emit('outbox');
}

export async function pendingCount() {
  const items = await db.all('outbox');
  return new Set(items.map((i) => i.op + ':' + i.id)).size;
}

/* ---------- vaults ---------- */

export async function ensureVaults() {
  const have = await db.all('vaults');
  if (!have.length) {
    for (const v of DEFAULT_VAULTS) await db.put('vaults', v);
    return;
  }
  const ids = new Set(have.map((v) => v.id));
  const order = Math.max(0, ...have.map((v) => v.order));
  let added = 0;
  for (const id of ADDED_LATER) {
    if (ids.has(id)) continue;
    const v = DEFAULT_VAULTS.find((x) => x.id === id);
    await db.put('vaults', { ...v, order: order + (++added) });
  }
}

export async function listVaults() {
  return (await db.all('vaults')).sort((a, b) => a.order - b.order);
}

export const getVault = (id) => db.get('vaults', id);

const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function createVault(name, parentId = null) {
  const vaults = await listVaults();
  let id = slug(name) || uid();
  while (vaults.some((v) => v.id === id)) id += '-2';
  const parent = parentId ? vaults.find((v) => v.id === parentId) : null;
  let num;
  if (parent) {
    const kids = vaults.filter((v) => v.parent === parent.id).length;
    num = `${parent.num}.${kids + 1}`;
  } else {
    const top = vaults.filter((v) => !v.parent).map((v) => parseInt(v.num, 10) || 0);
    num = String(Math.max(0, ...top) + 1).padStart(2, '0');
  }
  const v = {
    id, name: name.trim(), num, parent: parent?.id || null,
    order: Math.max(0, ...vaults.map((x) => x.order)) + 1,
    theme: parent?.theme || 'writing',
  };
  await db.put('vaults', v);
  await queue('vault', v.id);
  emit('vaults');
  return v;
}

/* ---------- notes ---------- */

export async function createNote(vaultId, fields = {}) {
  const now = Date.now();
  const n = { id: uid(), vaultId, title: '', html: '', text: '', meta: {}, createdAt: now, updatedAt: now, ...fields };
  await db.put('notes', n);
  await queue('note', n.id);
  emit('notes', { vaultId });
  return n;
}

export const getNote = (id) => db.get('notes', id);

export async function saveNote(n) {
  n.updatedAt = Date.now();
  await db.put('notes', n);
  await queue('note', n.id);
  emit('notes', { vaultId: n.vaultId, id: n.id });
  return n;
}

const live = (notes) => notes.filter((n) => !n.deleted).sort((a, b) => b.updatedAt - a.updatedAt);

export async function listNotes(vaultId) { return live(await db.all('notes', 'vaultId', vaultId)); }
export async function allNotes() { return live(await db.all('notes')); }

export async function moveNote(id, vaultId) {
  const n = await getNote(id);
  if (!n || n.vaultId === vaultId) return n;
  n.movedFrom = n.vaultId;
  n.movedAt = Date.now();
  n.vaultId = vaultId;
  return saveNote(n);
}

export async function deleteNote(id) {
  const n = await getNote(id);
  if (!n) return;
  n.deleted = true;
  await saveNote(n);
}

export async function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  return (await allNotes()).filter((n) => `${n.title} ${n.text}`.toLowerCase().includes(q));
}

/* ---------- attachments (images, audio) ---------- */

const urls = new Map();

export async function addBlob(noteId, blob, { name, kind, duration } = {}) {
  const rec = {
    id: uid(), noteId,
    kind: kind || (blob.type.startsWith('image') ? 'image' : 'audio'),
    name: name || 'file', type: blob.type, blob, duration: duration || null, createdAt: Date.now(),
  };
  await db.put('blobs', rec);
  await queue('blob', rec.id);
  emit('blobs', { noteId });
  return rec;
}

export async function listBlobs(noteId) {
  return (await db.all('blobs', 'noteId', noteId)).sort((a, b) => a.createdAt - b.createdAt);
}

export async function allBlobs(kind) {
  const b = await db.all('blobs');
  return (kind ? b.filter((x) => x.kind === kind) : b).sort((a, b2) => b2.createdAt - a.createdAt);
}

export const getBlob = (id) => db.get('blobs', id);

export async function deleteBlob(id) {
  const b = await db.get('blobs', id);
  await db.del('blobs', id);
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
  await queue('blob-delete', id);
  emit('blobs', { noteId: b?.noteId });
}

export async function blobURL(id) {
  if (urls.has(id)) return urls.get(id);
  const b = await db.get('blobs', id);
  if (!b) return '';
  const u = URL.createObjectURL(b.blob);
  urls.set(id, u);
  return u;
}

export async function nextName(noteId, kind) {
  const n = (await listBlobs(noteId)).filter((b) => b.kind === kind).length + 1;
  return (kind === 'image' ? 'pic_' : 'memo_') + String(n).padStart(2, '0');
}

/* ---------- settings ---------- */

export async function getSetting(key, fallback = null) {
  const r = await db.get('meta', key);
  return r ? r.value : fallback;
}

export async function setSetting(key, value) {
  await db.put('meta', { key, value });
  emit('settings', { key });
}
