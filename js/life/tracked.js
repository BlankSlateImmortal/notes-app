// Tracked sessions in Life (docs/plans/life-vault.md 3.4): what the laptop helper (tools/tracker) recorded, copied into Life as the
// collection `tracked` so the user's edits are ordinary entries that sync like any other. Pure functions over L; the caller saves.
//   session = { id, source: 'files'|'blender', skill, project, file?, date, start, end, minutes, events?, hidden?, mergedInto? }
// Deleting hides a session (hidden: true) instead of removing it, so the helper's file, which still lists it, can never bring it back.

export const SOURCES = { files: 'YOUTUBE FOLDER', blender: 'BLENDER' };

/** Sessions from the helper that this device does not have yet, as [session]. Hidden or edited ones are present, so never re-added. */
export function newSessions(L, incoming) {
  const have = new Set((L.tracked || []).map((s) => s.id));
  return (Array.isArray(incoming) ? incoming : []).filter((s) => s && typeof s.id === 'string' && Number.isFinite(s.start) && Number.isFinite(s.minutes) && !have.has(s.id)
    && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && (s.source === 'files' || s.source === 'blender'));
}

/** Not deleted, newest first. */
export const visible = (L) => (L.tracked || []).filter((s) => !s.hidden).sort((a, b) => b.start - a.start);
export const hiddenCount = (L) => (L.tracked || []).filter((s) => s.hidden && !s.mergedInto).length;

const find = (L, id) => (L.tracked || []).find((s) => s.id === id);

/** Change a session's skill or project label. Returns true when something changed. */
export function relabel(L, id, patch) {
  const s = find(L, id);
  if (!s) return false;
  let changed = false;
  if (patch.skill && patch.skill !== s.skill) { s.skill = patch.skill; changed = true; }
  if (typeof patch.project === 'string' && patch.project.trim() && patch.project.trim() !== s.project) { s.project = patch.project.trim().slice(0, 60); changed = true; }
  return changed;
}

export function hide(L, id) { const s = find(L, id); if (!s || s.hidden) return false; s.hidden = true; return true; }

/** Bring back everything deleted (merged-away sessions stay merged). Returns how many came back. */
export function restoreAll(L) {
  let n = 0;
  for (const s of L.tracked || []) if (s.hidden && !s.mergedInto) { delete s.hidden; n++; }
  return n;
}

/**
 * Fold a session into the one before it in time (the previous visible session of the same kind, on the same day: files with files,
 * Blender with Blender). The earlier session keeps its labels,
 * gains the minutes and the later end; the later one is hidden and remembers where it went. Returns the surviving session or null.
 */
export function mergeUp(L, id) {
  const me = (L.tracked || []).find((x) => x.id === id);
  if (!me || me.hidden) return null;
  const list = visible(L).filter((x) => x.source === me.source && x.date === me.date).sort((a, b) => a.start - b.start);
  const i = list.findIndex((x) => x.id === id);
  if (i < 1) return null;
  const into = list[i - 1], s = list[i];
  into.minutes += s.minutes;
  into.end = Math.max(into.end, s.end);
  if (into.events || s.events) into.events = (into.events || 0) + (s.events || 0);
  s.hidden = true; s.mergedInto = into.id;
  return into;
}

/** Hours per skill from the visible sessions, optionally only those on or after `since` (YYYY-MM-DD). */
export function hours(L, since = '0000') {
  const h = {};
  for (const s of visible(L)) if (s.date >= since) h[s.skill] = (h[s.skill] || 0) + s.minutes / 60;
  return h;
}

/** [[day, [sessions]]] newest day first. */
export function byDay(L) {
  const m = new Map();
  for (const s of visible(L)) { if (!m.has(s.date)) m.set(s.date, []); m.get(s.date).push(s); }
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}
