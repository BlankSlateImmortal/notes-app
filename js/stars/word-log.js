// Keeps a history of how long each writing note is (plan WR1: "closer to the star = more words written in the last 30 days", and the
// words-per-day chart). After you stop typing for a few seconds it logs the note's word count as a `words` event; while you keep
// writing it logs at most every 10 minutes, and the last count is always logged in the end. The log syncs like every other event.
import { bus, getNote } from '../store.js';
import { addEvent, allEvents } from '../event-store.js';
import { wordsOf } from './cabinets.js';

const VAULTS = new Set(['writing']);
const QUIET = 4000, GAP = 10 * 60 * 1000;
const last = new Map(); // note id -> { n, at }
const timers = new Map();
let seeded = null;

async function seed() { // the last logged count per note, so a reload does not log the same number again
  const evs = await allEvents().catch(() => []);
  evs.filter((e) => e.kind === 'words').sort((a, b) => a.at - b.at).forEach((e) => last.set(e.ref, { n: e.n, at: e.at }));
}
async function record(id) {
  timers.delete(id);
  await (seeded ||= seed());
  const n = await getNote(id);
  if (!n || n.deleted || !VAULTS.has(n.vaultId)) return;
  const w = wordsOf(n), L = last.get(id);
  if (L && L.n === w) return;
  const wait = L ? L.at + GAP - Date.now() : 0;
  if (wait > 0 && new Date(L.at).toDateString() === new Date().toDateString()) { timers.set(id, setTimeout(() => record(id), wait)); return; }
  last.set(id, { n: w, at: Date.now() });
  try { await addEvent({ kind: 'words', ref: id, n: w }); } catch (e) { console.error('word log', e); }
}
export function startWordLog() {
  bus.addEventListener('notes', (e) => {
    const { vaultId, id } = e.detail || {};
    if (!id || !VAULTS.has(vaultId)) return;
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => record(id), QUIET));
  });
}
