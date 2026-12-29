// STORY ART: the laptop's picture folders on the phone. Everything travels through the PRIVATE data repo, on its own branch, so the
// app's sync and the Orders watcher (both on the main branch) never see it. Only the laptop tool writes (tools/art/art.mjs):
//   art/manifest.json     { v, at, progress: { text, at } | null, pics: [pic] }
//   art/t/<sha>.webp      small picture      art/f/<sha>.webp  phone-size full picture     (<sha> = the file's own git blob sha)
// pic: { id, path, using, kind, group, name, src, t, f, w, h, at, note, before: { path, name, t, f, w, h, auto? } | null }
//   at = when it last changed (null = it was already set aside at the first sync) · src = hash of the laptop's file
// No DOM in here: the phone screen (m/art.js) and the laptop tool both use it.
import { bytesToText } from './sync-gh.js';

export const BRANCH = 'story-art';
export const MANIFEST = 'art/manifest.json';
export const KINDS = ['Characters', 'Places', 'Items', 'Monsters', 'Relics'];
export const thumbPath = (sha) => `art/t/${sha}.webp`;
export const fullPath = (sha) => `art/f/${sha}.webp`;
const SHA = /^[0-9a-f]{40}$/;

const shaped = (p) => !!p && SHA.test(p.t) && SHA.test(p.f);
/** What the phone keeps of a manifest: broken entries are dropped, never shown half. Null when it is not a manifest. */
export function cleanManifest(j) {
  if (!j || j.v !== 1 || !Array.isArray(j.pics)) return null;
  const pics = j.pics.filter((p) => shaped(p) && p.id && typeof p.path === 'string').map((p) => ({ ...p, before: shaped(p.before) ? p.before : null }));
  return { v: 1, at: j.at || null, progress: j.progress?.text ? j.progress : null, pics };
}

/**
 * The manifest, read only when the branch moved. `cache` = { head, json } from last time (or null).
 * Returns the cache to keep; json is null when nothing was ever synced.
 */
export async function readManifest({ gh, cache = null }) {
  const head = await gh.head(BRANCH);
  if (cache && cache.head === head) return cache;
  const sha = (await gh.tree(head)).files[MANIFEST];
  if (!sha) return { head, json: null };
  const json = cleanManifest(JSON.parse(bytesToText(await gh.blob(sha))));
  if (!json) throw new Error('The picture list could not be read.');
  return { head, json };
}

/** Newest change first. A picture that only survives as another one's "before" is not a change of its own. */
export function latest(m) {
  const old = new Set(m.pics.map((p) => p.before?.f).filter(Boolean));
  return m.pics.filter((p) => p.at && (p.using || !old.has(p.f))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.path.localeCompare(b.path));
}

/** [{ kind, count, groups: [{ name, pics }] }] in the fixed order; a folder kind nobody planned for comes last. */
export function sections(m, using) {
  const kinds = new Map();
  for (const p of m.pics) {
    if (!!p.using !== using) continue;
    if (!kinds.has(p.kind)) kinds.set(p.kind, new Map());
    const g = kinds.get(p.kind);
    if (!g.has(p.group)) g.set(p.group, []);
    g.get(p.group).push(p);
  }
  const rank = (k) => (KINDS.indexOf(k) + 1) || 99;
  return [...kinds].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b)).map(([kind, g]) => {
    const groups = [...g].sort(([a], [b]) => a.localeCompare(b)).map(([name, pics]) => ({ name, pics: pics.sort((a, b) => a.name.localeCompare(b.name)) }));
    return { kind, groups, count: groups.reduce((n, x) => n + x.pics.length, 0) };
  });
}

/** `seen` = { id: at }: a picture is new again when it changes again. */
export const isNew = (p, seen) => !!p.at && seen[p.id] !== p.at;

/** "47 of 66 fine, 19 to fix" -> 0.71 for the bar; null when the line has no such numbers. */
export function portion(text) {
  const m = /(\d+)\s*(?:of|\/)\s*(\d+)/i.exec(text || '');
  return m && Number(m[2]) > 0 ? Math.min(1, Number(m[1]) / Number(m[2])) : null;
}
/** Every picture file a manifest still needs: { thumbs: Set, fulls: Set } of shas. */
export function needed(m) {
  const thumbs = new Set(), fulls = new Set();
  for (const p of m.pics) for (const x of [p, p.before]) if (x) { thumbs.add(x.t); fulls.add(x.f); }
  return { thumbs, fulls };
}
