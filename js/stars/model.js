// Stars, orbits, moons, cabinets (plan docs/plans/stars-intentions.md, phase 1). Pure: no DOM, no storage, so it is easy to test.
//
//   star    = a domain (YouTube, Writing, Business, Hobbies; Life is the core; School is hidden)
//   orbit   = a channel or a kind of work on a star (Scribbles, Stories, Operations, Music ...)
//   moon    = one item on an orbit (a video, a story), or for a "room" orbit the shelf that opens its room
//   cabinet = the item's own drawer: four parts (Script / Canvas / Recordings / Thumbnails for a video)
//
// No data moves. Videos are notes with meta.channel (js/life/defs.js CHANNELS); Writing items are notes with meta.orbit
// (missing = Stories); a note promoted to a project carries meta.cabinet. An orbit is "a star plus a tag", derived here.

export const DAY = 864e5;

/** Orbits whose moons are items and open a cabinet, vs rooms that open directly (the shelf is the moon). */
export const KIND = { CABINET: 'cabinet', ROOM: 'room' };

const PARTS = {
  youtube: ['Script', 'Canvas', 'Recordings', 'Thumbnails'],
  writing: ['Draft', 'Canvas', 'Notes', 'Voice'],
  business: ['Plan', 'Money / Want / Time', 'Links', 'Map'],
  music: ['Lyrics', 'Structure', 'Demos', 'Notes'],
};

/**
 * The sky (user picks pending; defaults from the plan, 2026-12-04). `vault` = the vault whose notes carry the items;
 * `tag` = which meta field names the orbit; `href` = a room orbit's page. Orbit names are guesses the user can edit later.
 */
export const STARS = [
  { id: 'life', name: 'Life', num: '00', color: '#ffffff', core: true, kind: KIND.ROOM, orbits: [
    { id: 'food', name: 'Food', kind: KIND.ROOM, href: '#/life/101' },
    { id: 'workout', name: 'Workout', kind: KIND.ROOM, href: '#/life/201' },
    { id: 'money', name: 'Money', kind: KIND.ROOM, href: '#/life/301' },
    { id: 'action', name: 'Action', kind: KIND.ROOM, href: '#/life/401' },
  ] },
  { id: 'youtube', name: 'YouTube', num: '01', color: '#e3102b', vault: 'youtube', tag: 'channel', parts: PARTS.youtube, orbits: [
    { id: 'Scribbles', name: 'Scribbles', kind: KIND.CABINET },
    { id: 'Anovelty', name: 'Anovelty', kind: KIND.CABINET },
    { id: 'LostInThoughtMindAdrift', name: 'LostInThoughtMindAdrift', kind: KIND.CABINET },
  ] },
  { id: 'writing', name: 'Writing', num: '02', color: '#2437ff', vault: 'writing', tag: 'orbit', parts: PARTS.writing, orbits: [
    { id: 'Stories', name: 'Stories', kind: KIND.CABINET, fallback: true },
    { id: 'Scripting', name: 'Scripting', kind: KIND.CABINET },
    { id: 'epitaph', name: 'Epitaph', kind: KIND.ROOM, href: 'https://blankslateimmortal.github.io/Epitaph/', external: true },
  ] },
  { id: 'business', name: 'Business', num: '03', color: '#ffbe0b', vault: 'business', tag: 'orbit', parts: PARTS.business, orbits: [
    { id: 'Operations', name: 'Operations', kind: KIND.CABINET, fallback: true },
    { id: 'Clients', name: 'Clients', kind: KIND.CABINET },
    { id: 'Money', name: 'Money', kind: KIND.CABINET },
  ] },
  // Music is its own star (board MU1; user, 2026-12-06): song cabinets on its page, songs open in the studio (the music room)
  { id: 'music', name: 'Music', num: '04', color: '#18c8ff', vault: 'music', tag: 'orbit', parts: PARTS.music, openInRoom: true, orbits: [
    { id: 'Singles', name: 'Singles', kind: KIND.CABINET, fallback: true },
    { id: 'EP 01', name: 'EP 01', kind: KIND.CABINET },
    { id: 'Covers', name: 'Covers', kind: KIND.CABINET },
    { id: 'studio', name: 'Studio', kind: KIND.ROOM, href: '#/v/music', vault: 'music' },
  ] },
  { id: 'hobbies', name: 'Hobbies', num: '05', color: '#b46cff', orbits: [
    { id: 'fitness', name: 'Fitness', kind: KIND.ROOM, href: '#/life/201' },
    { id: 'tv', name: 'TV shows', kind: KIND.ROOM, href: '#/v/tv', vault: 'tv' },
    { id: 'movies', name: 'Movies', kind: KIND.ROOM, href: '#/v/movies', vault: 'movies' },
  ] },
  { id: 'school', name: 'School', num: '06', color: '#aaaaaa', hidden: true, kind: KIND.ROOM, vault: 'school', orbits: [
    { id: 'school', name: 'Canvas', kind: KIND.ROOM, href: '#/v/school', vault: 'school' },
    { id: 'mywings', name: 'myWings', kind: KIND.ROOM, href: '#/v/mywings', vault: 'mywings' },
    { id: 'unf-grades', name: 'Grades', kind: KIND.ROOM, href: '#/v/unf-grades', vault: 'unf-grades' },
    { id: 'unf-schedule', name: 'Schedule', kind: KIND.ROOM, href: '#/v/unf-schedule', vault: 'unf-schedule' },
    { id: 'unf', name: 'Degree Evaluation', kind: KIND.ROOM, href: '#/v/unf', vault: 'unf' },
    { id: 'unf-edit', name: 'Edit', kind: KIND.ROOM, href: '#/v/unf-edit', vault: 'unf-edit' },
  ] },
];

/** Old cabinet ids (js/cabinet/orbit.js) and the star each one's folders now belong to. */
export const MIGRATION = { hobbies: 'hobbies', work: 'business', lies: 'school', life: 'life' };
/** Top-level vault -> star, for vaults that have no stars tag of their own. */
const VAULT_STAR = { youtube: 'youtube', writing: 'writing', epitaph: 'writing', business: 'business', music: 'music', tv: 'hobbies', movies: 'hobbies', school: 'school' };

export const starById = (id) => STARS.find((s) => s.id === id) || null;
export const isHiddenStar = (id) => !!starById(id)?.hidden;
export const partsOf = (starId) => starById(starId)?.parts || [];

/** The star a vault lives in: its own `star` tag, a migrated old cabinet id, or the built-in table. Unknown vaults go to Hobbies. */
export function starOfVault(v) {
  if (!v) return 'hobbies';
  if (v.star && starById(v.star)) return v.star;
  if (v.cabinet && MIGRATION[v.cabinet]) return MIGRATION[v.cabinet];
  return VAULT_STAR[v.id] || VAULT_STAR[v.parent] || 'hobbies'; // its own entry first (Music sits inside Writing but is its own star)
}

/** The orbit id a note sits on, within its star: its tag, or the star's fallback orbit. null if the star has no note orbits. */
export function orbitOfNote(note, star) {
  const s = typeof star === 'string' ? starById(star) : star;
  if (!s || !s.tag) return null;
  const tagged = note?.meta?.[s.tag];
  const hit = s.orbits.find((o) => o.id === tagged);
  if (hit) return hit.id;
  if (tagged && s.orbits.some((o) => o.kind === KIND.CABINET)) return String(tagged); // the user's own orbit, made by typing a new name
  return (s.orbits.find((o) => o.fallback) || s.orbits.find((o) => o.kind === KIND.CABINET) || {}).id || null;
}

/** An item is a moon if it is a video (not a loose idea) in YouTube, or a promoted project (meta.cabinet) anywhere else. */
export function isMoon(note, star) {
  const s = typeof star === 'string' ? starById(star) : star;
  if (!s || note?.deleted) return false;
  if (note?.meta?.kind === 'canvas' && (note?.meta?.forVideo || note?.meta?.forNote)) return false; // a video's own canvas is a part of its cabinet, not a moon
  if (s.id === 'youtube') return !note?.meta?.loose;
  if (s.id === 'music') return note?.meta?.kind === 'song' || !!note?.meta?.cabinet; // every song is a moon (playlists are not)
  return !!note?.meta?.cabinet;
}

export const lastOf = (list, key = 'updatedAt') => Math.max(0, ...list.map((x) => x[key] || 0));

/**
 * Build the sky. notes = live notes; vaults = listVaults(); openedAt = { vaultId | 'star:<id>' | 'orbit:<star>:<id>': ms }.
 * Hidden stars are left out unless showHidden. Returns stars in sky order (Life first), each:
 *   { ...star, last, orbits: [{ ...orbit, last, moons: [{ id, name, last, noteId?, href? }] }] }
 * Custom orbits (a channel or orbit name typed on a note that the table does not list, or made empty with + ORBIT and kept in
 * `customOrbits` = { starId: [names] }) are appended to their star.
 */
export function buildSky({ vaults = [], notes = [], openedAt = {}, showHidden = false, lifeLast = {}, customOrbits = {} } = {}) {
  const vaultStar = new Map(vaults.map((v) => [v.id, starOfVault(v)]));
  return STARS.filter((s) => showHidden || !s.hidden).map((star) => {
    const mine = notes.filter((n) => !n.deleted && (vaultStar.get(n.vaultId) === star.id));
    const orbits = star.orbits.map((o) => ({ ...o }));
    if (star.tag) {
      mine.filter((n) => n.vaultId === star.vault).forEach((n) => {
        const id = orbitOfNote(n, star);
        if (id && !orbits.some((o) => o.id === id)) orbits.push({ id, name: id, kind: KIND.CABINET, custom: true });
      });
    }
    (customOrbits[star.id] || []).forEach((name) => { if (star.tag && !orbits.some((o) => o.id === name)) orbits.push({ id: name, name, kind: KIND.CABINET, custom: true }); });
    const built = orbits.map((o) => {
      let moons = [];
      if (o.kind === KIND.CABINET && star.tag) {
        moons = mine.filter((n) => n.vaultId === star.vault && isMoon(n, star) && orbitOfNote(n, star) === o.id)
          .map((n) => ({ id: n.id, name: n.title || 'Untitled', noteId: n.id, last: n.updatedAt || 0 }))
          .sort((a, b) => b.last - a.last);
      } else {
        const vid = o.vault;
        const list = vid ? mine.filter((n) => n.vaultId === vid) : [];
        moons = [{ id: o.id, name: o.name, href: o.href, external: !!o.external, last: star.core ? (lifeLast[o.id] || 0) : Math.max(openedAt[vid || o.id] || 0, lastOf(list)) }];
      }
      const last = Math.max(openedAt[`orbit:${star.id}:${o.id}`] || 0, lastOf(moons, 'last'));
      return { ...o, moons, last };
    });
    const last = Math.max(openedAt[`star:${star.id}`] || 0, openedAt[star.vault] || 0, lastOf(built, 'last'));
    return { ...star, orbits: built, last };
  });
}

/** One moon's cabinet: the star's four parts, in order, each with the note it opens (a part is a view onto the same note). */
export function cabinetOf(star, moon) {
  const s = typeof star === 'string' ? starById(star) : star;
  const parts = (s?.parts || []).map((name, i) => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, index: i }));
  return { star: s?.id || null, moon: moon?.id || null, name: moon?.name || '', parts };
}

/** An item's own page: a video (board Y3), a writing project (WR3), a song (MU3), anything else its note in its vault. */
export function itemPage(starId, id) {
  const e = encodeURIComponent(id);
  if (starId === 'youtube') return `#/v/youtube/${e}/video`;
  if (starId === 'writing') return `#/v/writing/${e}/project`;
  if (starId === 'music') return `#/v/music/${e}/song`;
  const s = starById(starId);
  return s?.vault ? `#/v/${encodeURIComponent(s.vault)}/${e}` : `#/s/${encodeURIComponent(starId)}`; // a star with no vault of its own: its page
}
/** A cabinet's line-art drawer: its folders are the items in its four slots. */
export const cabinetDrawer = (starId, cabId) => `#/m/${encodeURIComponent(starId)}/cab/${encodeURIComponent(cabId)}`;

/** Where a moon opens: a room orbit's own page, or the item's note in its vault (the cabinet's route). */
export function hrefOfMoon(star, moon) {
  if (moon.href) return moon.href;
  const s = typeof star === 'string' ? starById(star) : star;
  return itemPage(s.id, moon.id);
}

/** The star and orbit a NEW item should get when made from a given star (used by "+ item"). */
export function tagsForNew(starId, orbitId) {
  const s = starById(starId);
  if (!s || !s.tag) return {};
  return { [s.tag]: orbitId || (s.orbits.find((o) => o.fallback) || s.orbits[0]).id };
}

/** Days since, glow and labels reuse js/cabinet/orbit.js (daysSince, glowOf, agoLabel). */

/** The quick note's home: Writing, flagged as Inbox. */
export const inboxFields = () => ({ meta: { inbox: true } });

/** The orbits a note in this star can be put on: the table's cabinet orbits plus the user's own (+ ORBIT), names only. */
export function orbitChoices(star, custom = []) {
  const s = typeof star === 'string' ? starById(star) : star;
  if (!s?.tag) return [];
  const base = s.orbits.filter((o) => o.kind === KIND.CABINET).map((o) => o.id);
  return [...new Set([...base, ...custom])];
}

/** The meta a note gets when put on an orbit / made a project / taken back to a plain note. Returns the fields to merge. */
export const putOnOrbit = (star, orbitId) => tagsForNew(typeof star === 'string' ? star : star.id, orbitId);
export const projectFields = (on) => ({ cabinet: on ? true : false });

/**
 * Where a moon opens (plan 4.3): an item that has no cabinet (it sits in a room orbit such as TV shows, Movies or Music) opens straight
 * into its room, on that item; a moon with its own link follows it; anything else opens as its cabinet.
 */
export function moonHref(star, orbit, moon) {
  if (moon?.href) return moon.href;
  if (orbit?.kind === KIND.ROOM && orbit.vault) return `#/v/${encodeURIComponent(orbit.vault)}/${encodeURIComponent(moon.id)}`;
  return itemPage(star.id, moon.id); // an item opens its own page
}
