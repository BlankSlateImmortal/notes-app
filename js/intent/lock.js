// The lock (plan phase 2.3): the route guard, the search and Recent filters, the Inbox for quick notes.
// Everything pure lives in model.js; this file only reads the session and the vaults and answers "may I open this?".
import { getVault, getNote, listVaults } from '../store.js';
import { currentSession } from './store.js';
import { isOrbitOpen, isStarOpen, isNoteVisible, keyOf } from './model.js';
import { starById, starOfVault, orbitOfNote, isHiddenStar, isReadable, MIGRATION } from '../stars/model.js';

/**
 * May this address open? parts = location.hash split on '/'. Returns { ok: true } or { ok: false, why, star, orbit }.
 * why: 'gate' (no session yet) | 'sealed'. Life is always open; so is the sky (it shows sealed stars dim); the hidden
 * School star is governed by its own code (js/cabinet/lies.js), not by intentions.
 */
export async function guard(parts, now = Date.now()) {
  const root = parts[0] || '';
  if (root === 'life') return { ok: true };
  const session = await currentSession(now);
  if (!session) { // the gate is up: only Life, and your own Writing, which is never sealed
    if (root === 'v' && parts[1]) {
      const vault = await getVault(decodeURIComponent(parts[1]));
      const note = parts[2] ? await getNote(decodeURIComponent(parts[2])).catch(() => null) : null;
      if (vault && (isReadable(starOfVault(vault), vault, note) || note?.meta?.inbox)) return { ok: true };
    }
    return { ok: false, why: 'gate' };
  }
  if (root === '' || root === 's') return { ok: true }; // the sky and a star's system: they draw sealed things dim and refuse on entry
  if (root === 'c') { // an old cabinet address: send it to its star
    const id = decodeURIComponent(parts[1] || '').replace(/-\d+$/, '');
    return { ok: true, redirect: `#/s/${MIGRATION[id] || 'hobbies'}` };
  }
  if (root === 'm') { // a moon's cabinet: #/m/<star>/<moon>
    const star = decodeURIComponent(parts[1] || '');
    const s = starById(star);
    if (!s || isHiddenStar(star)) return { ok: true };
    const note = await getNote(decodeURIComponent(parts[2] || '')).catch(() => null);
    const orbit = note && s.tag ? orbitOfNote(note, s) : null;
    if (orbit ? isOrbitOpen(session, star, orbit, now) : isStarOpen(session, star, now)) return { ok: true };
    return { ok: false, why: 'sealed', star, orbit };
  }
  if (root === 'v' && parts[1]) {
    const vault = await getVault(decodeURIComponent(parts[1]));
    if (!vault) return { ok: true };
    let v = vault;
    for (let i = 0; v.parent && i < 5; i++) v = (await getVault(v.parent)) || v;
    const star = starOfVault(vault);
    if (isHiddenStar(star)) return { ok: true };
    const note = parts[2] ? await getNote(decodeURIComponent(parts[2])).catch(() => null) : null;
    if (note?.meta?.inbox) return { ok: true }; // a quick note, always reachable
    if (isReadable(star, vault, note)) return { ok: true }; // Writing: the room and any note not on an orbit
    // a room orbit that names this vault (Music, TV, Movies) is opened by its own orbit
    const s = starById(star);
    const own = s?.orbits.find((o) => o.vault === vault.id);
    if (own) return isOrbitOpen(session, star, own.id, now) ? { ok: true } : { ok: false, why: 'sealed', star, orbit: own.id };
    const orbit = note && s?.tag && vault.id === s.vault ? orbitOfNote(note, s) : null;
    if (orbit ? isOrbitOpen(session, star, orbit, now) : isStarOpen(session, star, now)) return { ok: true };
    return { ok: false, why: 'sealed', star, orbit };
  }
  return { ok: true };
}

/** Keep the notes the session lets you see (search results, Recent). Cheap: one vault lookup table. */
export async function visibleNotes(notes, now = Date.now()) {
  const session = await currentSession(now);
  const vaults = new Map((await listVaults()).map((v) => [v.id, v]));
  if (!session) return notes.filter((n) => n.meta?.inbox || isReadable(starOfVault(vaults.get(n.vaultId)), vaults.get(n.vaultId), n));
  return notes.filter((n) => isNoteVisible(session, n, vaults.get(n.vaultId), now) || isHiddenStar(starOfVault(vaults.get(n.vaultId))));
}

/** The quick note's home: Writing, flagged as Inbox so it stays reachable whatever is sealed. */
export const inboxFields = () => ({ meta: { inbox: true } });

export { keyOf };
