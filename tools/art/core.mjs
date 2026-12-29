// The laptop side of STORY ART with nothing from the outside world in it, so tests can run it against made-up folders and a made-up repo.
// `io` = { list() -> [path], read(path) -> bytes, mtime(path) -> ms, render(bytes) -> { t, f, w, h } } ; paths are relative to the story folder, with "/".
import { createHash } from 'node:crypto';
import { BRANCH, MANIFEST, cleanManifest, needed, thumbPath, fullPath } from '../../js/art.js';
import { textToBytes, bytesToText } from '../../js/sync-gh.js';
import { gitSha } from '../../js/sync-model.js';

const PIC = /\.(jpe?g|png|webp|gif)$/i;
const BATCH = 60; // pictures per commit
const sha1 = (x) => createHash('sha1').update(x).digest('hex');
const stem = (path) => path.split('/').pop().replace(/\.[^.]+$/, '');
export const isPic = (path) => PIC.test(path) && !path.split('/').some((x) => x.startsWith('.')) && /^(Using|Not using)\/[^/]+\/./.test(path);

/** "Using/Characters/Someone (baker)/some-one-new.jpeg" -> using, kind, group and a readable name. */
export function describe(path) {
  const parts = path.split('/'), name = stem(path).replace(/[-_ ]new$/i, '').replace(/[-_]+/g, ' ').trim() || stem(path);
  return { path, using: parts[0] === 'Using', kind: parts[1], group: parts.length > 3 ? parts.slice(2, -1).join(' / ') : '', name: name[0].toUpperCase() + name.slice(1) };
}

/** The folders' own naming: x-new took over from x, x-v2 from x. Only a set-aside picture of the same group counts. */
export function takesOverFrom(pic, byPath) {
  const dir = pic.path.split('/').slice(1, -1).join('/');
  const old = (s) => byPath.get(`Not using/${dir}/${s.toLowerCase()}`);
  let s = stem(pic.path);
  if (/-new$/i.test(s)) { s = s.replace(/-new$/i, ''); if (old(s)) return old(s); }
  const v = /^(.*)-v(\d+)$/i.exec(s);
  return v ? old(`${v[1]}-v${v[2] - 1}`) || old(v[1]) || null : null;
}
const asBefore = (p, auto) => ({ path: p.path, name: p.name, t: p.t, f: p.f, w: p.w, h: p.h, ...(auto ? { auto: true } : {}) });

/**
 * Compare the folders with the last manifest. Returns { manifest, files: { path: bytes } (every picture file made now), done: [pending
 * note paths used], warnings, counts, changed }. Nothing is sent and nothing is written.
 * remote = the paths already in the data repo: a picture whose files went missing there is made again.
 * pending = { notes: { path: { text, replaces, at } }, progress }.
 */
export async function plan({ io, prev = null, remote = null, pending = {}, now = Date.now(), force = false }) {
  const has = (x) => !remote || (!!remote[thumbPath(x.t)] && !!remote[fullPath(x.f)]);
  const first = !prev, was = prev?.pics || [], warnings = [], files = {}, counts = { added: 0, changed: 0, moved: 0, removed: 0, same: 0 };
  const found = [];
  for (const path of io.list().filter(isPic).sort()) {
    try { const bytes = io.read(path); found.push({ path, src: sha1(bytes), mtime: io.mtime(path) }); } catch { /* moved away while we looked: the next sync sees it */ }
  }
  if (!force && was.length && found.length < was.length / 2) throw new Error(`Only ${found.length} pictures found, ${was.length} last time. Nothing was changed. If that is right, add --force.`);

  const oldAt = new Map(was.map((p) => [p.path, p])), nowAt = new Map(found.map((f) => [f.path, f]));
  const taken = new Set(), match = new Map(); // found path -> the entry it was last time
  for (const f of found) { const p = oldAt.get(f.path); if (p?.src === f.src) { match.set(f.path, p); taken.add(p); } }
  for (const f of found) { // same picture, other folder or name
    if (match.has(f.path)) continue;
    const p = was.find((x) => x.src === f.src && !taken.has(x) && nowAt.get(x.path)?.src !== x.src);
    if (p) { match.set(f.path, p); taken.add(p); }
  }
  const prevAt = Date.parse(prev?.at) || 0;
  const when = (f) => new Date(first || (f.mtime > prevAt && f.mtime < now) ? f.mtime : now).toISOString();
  const pics = [], ids = new Set(found.map((f) => match.get(f.path)?.id).filter(Boolean));
  for (const f of found) {
    const d = describe(f.path), p = match.get(f.path);
    if (p) {
      const e = { ...p, ...d };
      if (p.using !== d.using) { e.note = d.using ? 'Back in use.' : 'Set aside.'; e.at = new Date(now).toISOString(); }
      else if (p.kind !== d.kind || p.group !== d.group) { e.note = `Moved to ${d.group || d.kind}.`; e.at = new Date(now).toISOString(); }
      if (e.before && !has(e.before)) e.before = null;
      counts[p.path === f.path ? 'same' : 'moved']++;
      pics.push(e);
      if (has(p)) continue;
    }
    let made;
    try {
      const bytes = io.read(f.path);
      if (sha1(bytes) !== f.src) throw new Error('it changed while it was being read');
      made = await io.render(bytes);
    } catch (e) { // half-written or not a picture: keep what the phone has, try again next time
      warnings.push(`Skipped ${f.path}: ${e.message}`);
      const o = oldAt.get(f.path); if (!p && o && !taken.has(o)) { taken.add(o); pics.push(o); } continue;
    }
    const t = await gitSha(made.t), full = await gitSha(made.f);
    files[thumbPath(t)] = made.t; files[fullPath(full)] = made.f;
    if (p) { Object.assign(pics.at(-1), { t, f: full, w: made.w, h: made.h }); continue; }
    const base = { ...d, src: f.src, t, f: full, w: made.w, h: made.h, at: when(f) };
    const o = oldAt.get(f.path);
    if (o && !taken.has(o)) { taken.add(o); counts.changed++; pics.push({ id: o.id, ...base, note: 'Redone.', before: asBefore(o) }); continue; }
    let id = sha1(`${f.path}\0${f.src}`).slice(0, 10); while (ids.has(id)) id = sha1(id).slice(0, 10); ids.add(id);
    counts.added++;
    pics.push({ id, ...base, at: first && !d.using ? null : base.at, note: 'New picture.', before: o ? asBefore(o) : null });
    if (o) pics.at(-1).note = 'Redone.';
  }
  counts.removed = was.filter((p) => !taken.has(p)).length;

  const byStem = new Map(pics.map((p) => [`${p.path.split('/').slice(0, -1).join('/')}/${stem(p.path).toLowerCase()}`, p]));
  for (const p of pics) {
    if (p.before && !p.before.auto) continue;
    const o = p.using ? takesOverFrom(p, byStem) : null;
    if (o && !p.before && p.note === 'New picture.') p.note = 'Redone.';
    p.before = o ? asBefore(o, true) : p.before || null;
  }
  const done = [], at = new Map(pics.map((p) => [p.path, p]));
  for (const [path, n] of Object.entries(pending.notes || {})) {
    const p = at.get(path);
    if (!p) { warnings.push(`A note is waiting for a picture that is not there: ${path}`); continue; }
    if (n.text) p.note = n.text;
    p.at = n.at;
    if (n.replaces) {
      const o = at.get(n.replaces) || oldAt.get(n.replaces);
      if (o && o !== p) p.before = asBefore(o); else warnings.push(`Could not find the picture it replaces: ${n.replaces}`);
    }
    done.push(path);
  }
  const manifest = { v: 1, at: new Date(now).toISOString(), progress: pending.progress || prev?.progress || null, pics };
  const { at: _a, ...x } = manifest, { at: _b, ...y } = prev || {};
  return { manifest, files, done, warnings, counts, changed: JSON.stringify(x) !== JSON.stringify(y) };
}

export async function readPrev(gh) {
  const head = await gh.head(BRANCH), { treeSha, files } = await gh.tree(head);
  if (!files[MANIFEST]) return { head, treeSha, files, prev: null };
  const prev = cleanManifest(JSON.parse(bytesToText(await gh.blob(files[MANIFEST]))));
  if (!prev) throw new Error('The picture list in the data repo could not be read. Nothing was changed.');
  return { head, treeSha, files, prev };
}

/** What still has to go up, and what nobody needs any more. */
export function upload(p, remote) {
  const n = needed(p.manifest), want = new Set([...[...n.thumbs].map(thumbPath), ...[...n.fulls].map(fullPath)]);
  const send = Object.entries(p.files).filter(([path]) => want.has(path) && !remote[path]);
  const lost = [...want].filter((path) => !remote[path] && !p.files[path]);
  const drop = Object.keys(remote).filter((path) => /^art\/[tf]\//.test(path) && !want.has(path));
  return { send, drop, lost, bytes: send.reduce((s, [, b]) => s + b.length, 0) };
}

/** Send in a few commits (pictures first, the list last), so a sync that breaks off never leaves a list with missing pictures. */
export async function send({ gh, start, p, up, say = () => {} }) {
  if (up.lost.length) throw new Error(`${up.lost.length} picture files are missing. Nothing was changed; run it again.`);
  let { head, treeSha } = start;
  const push = async (changes, message) => {
    const sha = await gh.commit(head, treeSha, changes, message);
    if ((await gh.moveBranch(BRANCH, sha, !!head)).conflict) throw new Error('Another sync ran at the same time. Run it again.');
    head = sha; ({ treeSha } = await gh.tree(head));
  };
  let commits = 0;
  const todo = [...up.send], files = BATCH * 2;
  while (todo.length > files) { const part = todo.splice(0, files); await push(Object.fromEntries(part), 'Story art pictures'); commits++; say(`${up.send.length - todo.length} of ${up.send.length} files sent`); }
  await push({ ...Object.fromEntries(todo), ...Object.fromEntries(up.drop.map((path) => [path, null])), [MANIFEST]: textToBytes(`${JSON.stringify(p.manifest)}\n`) }, 'Story art');
  return commits + 1;
}

/** GitHub allows about 80 writes a minute: keep a steady pace, and wait out a "slow down" (429, or 403 once writing has worked). */
export function paced(gh, { gap = 800, rest = 65000, pause = (ms) => new Promise((r) => setTimeout(r, ms)), clock = Date.now } = {}) {
  let last = 0, worked = false;
  return { ...gh, async createBlob(bytes) {
    for (let i = 0; ; i++) {
      const wait = last + gap - clock(); if (wait > 0) await pause(wait);
      last = clock();
      try { const sha = await gh.createBlob(bytes); worked = true; return sha; }
      catch (e) { if (i >= 4 || !(e.status === 429 || (e.status === 403 && worked) || e.status >= 500)) throw e; await pause(rest); }
    }
  } };
}
