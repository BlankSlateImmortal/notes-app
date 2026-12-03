// Cabinets and activity for the space home (plan 8.1). Pure: no DOM, no storage, so it is easy to test.
// Each orbit in the space home is a cabinet; each cabinet holds up to 4 top-level folders (vaults). The cabinet you opened last
// sits on the inner orbit. Activity = when a vault was last opened, or a note in it last changed, whichever is later.

export const MAX_FOLDERS = 4;
export const DAY = 864e5;

/** The cabinets every install starts with (user, 2026-12-03). Lies is hidden: it shows only after its code, and only while you
 *  are in it (js/cabinet/lies.js). Custom ones are made on demand (see placeVault). */
export const CABINETS = [
  { id: 'hobbies', name: 'Hobbies', num: '01' },
  { id: 'work', name: 'Work', num: '02' },
  { id: 'lies', name: 'Lies', num: '03', hidden: true },
];
const HOME = { epitaph: 'hobbies', youtube: 'hobbies', writing: 'hobbies', business: 'work', school: 'lies' };
const RENAMED = { life: 'hobbies' }; // earlier cabinet ids

/** Which cabinet a top-level vault lives in. */
export const cabinetIdOf = (v) => {
  const c = v.cabinet && v.cabinet !== 'epitaph' ? (RENAMED[v.cabinet] || v.cabinet) : null; // Epitaph's own cabinet is gone
  return c || HOME[v.id] || 'hobbies';
};
export const isHidden = (id) => !!CABINETS.find((c) => c.id === id)?.hidden;

const known = (id) => CABINETS.find((c) => c.id === id);
/** A cabinet record for an id: the default ones by name, made ones as "Cabinet 03" and so on. */
export function cabinetInfo(id, index = 0) {
  const k = known(id);
  if (k) return { ...k };
  const n = /^cab-(\d+)$/.exec(id);
  const num = String(n ? +n[1] : CABINETS.length + index + 1).padStart(2, '0');
  return { id, name: `Cabinet ${num}`, num };
}

/** Latest activity (ms) of a folder: its own and its sub-vaults' opening, and their notes' edits. */
export function lastActive(folder, openedAt = {}, noteTimes = {}) {
  const ids = [folder.id, ...(folder.children || []).map((c) => c.id)];
  return Math.max(0, ...ids.map((id) => Math.max(openedAt[id] || 0, noteTimes[id] || 0)));
}

/**
 * Group top-level folders (js/cabinet/model.js buildFolders) into cabinets.
 * Hidden cabinets (Lies) and their folders are left out unless showHidden.
 * Returns cabinets, inner orbit first: [{ id, name, num, last, rank, folders: [{ ...folder, last }] }].
 * A cabinet holding more than 4 folders (old data, or a hand edit) spills the extras into "<id>-2", "<id>-3"… so none is ever lost.
 */
export function groupCabinets(folders, { openedAt = {}, noteTimes = {}, showHidden = false } = {}) {
  const by = new Map();
  CABINETS.filter((c) => showHidden || !c.hidden).forEach((c) => by.set(c.id, []));
  folders.forEach((f) => {
    const id = cabinetIdOf(f);
    if (isHidden(id) && !showHidden) return;
    if (!by.has(id)) by.set(id, []);
    by.get(id).push({ ...f, last: lastActive(f, openedAt, noteTimes) });
  });
  const out = [];
  let made = 0;
  by.forEach((list, id) => {
    if (!list.length && !known(id)) return;
    for (let i = 0, part = 1; i < Math.max(1, list.length); i += MAX_FOLDERS, part++) {
      const info = part === 1 ? cabinetInfo(id, made++) : { ...cabinetInfo(id), id: `${id}-${part}`, name: `${cabinetInfo(id).name} ${part}` };
      const fs = list.slice(i, i + MAX_FOLDERS);
      out.push({ ...info, folders: fs, last: Math.max(openedAt[`cab:${info.id}`] || 0, ...fs.map((f) => f.last)) });
    }
  });
  // inner orbit = opened last; ties (nothing opened yet) keep the default order
  const order = new Map(out.map((c, i) => [c.id, i]));
  out.sort((a, b) => (b.last - a.last) || (order.get(a.id) - order.get(b.id)));
  out.forEach((c, i) => { c.rank = i; });
  return out;
}

/** The cabinet a NEW top-level vault goes in: the first one (by default order) with room, else a new "cab-N". */
export function placeVault(vaults) {
  const top = vaults.filter((v) => !v.parent);
  const count = (id) => top.filter((v) => cabinetIdOf(v) === id).length;
  const ids = [...new Set([...CABINETS.map((c) => c.id), ...top.map(cabinetIdOf)])];
  const roomy = ids.find((id) => !isHidden(id) && count(id) < MAX_FOLDERS);
  if (roomy) return roomy;
  let n = CABINETS.length + 1;
  while (ids.includes(`cab-${n}`)) n++;
  return `cab-${n}`;
}

/** How long ago, in days (fractional). */
export const daysSince = (t, now = Date.now()) => (t ? Math.max(0, (now - t) / DAY) : Infinity);
/** Short label: TODAY, 1D, 12D, DORMANT (90 days or more, or never opened). */
export const agoLabel = (t, now = Date.now()) => {
  const d = daysSince(t, now);
  return d >= 90 ? 'DORMANT' : d < 1 ? 'TODAY' : `${Math.floor(d)}D`;
};
/** 0..1 brightness for a folder moon: bright when recent, faint when dormant. */
export const glowOf = (t, now = Date.now()) => {
  const d = daysSince(t, now);
  return d >= 90 ? 0.4 : Math.max(0.45, 1 - Math.log2(1 + d) / Math.log2(91));
};

/**
 * Life, the core orbit (docs/plans/life-vault.md): pinned innermost, never ranked by activity. Its moons are the tracker's
 * channels and open its pages. `last` holds the newest entry time per channel ({ food, workout, money, action }).
 */
export const LIFE_CHANNELS = [['food', 'Food', '101'], ['workout', 'Workout', '201'], ['money', 'Money', '301'], ['action', 'Action', '401']];
export function withLife(cabinets, { opened = 0, last = {} } = {}) {
  const folders = LIFE_CHANNELS.map(([id, name, pg]) => ({ id: `life-${id}`, name, href: `#/life/${pg}`, last: last[id] || 0, children: [] }));
  const core = { id: 'life', name: 'Life', num: '00', core: true, folders, last: Math.max(opened, ...folders.map((f) => f.last)), rank: 0 };
  return [core, ...cabinets.map((c) => ({ ...c, rank: c.rank + 1 }))];
}
