// STORY ART, laptop folders to phone, against made-up folders and a made-up repo. Made-up names only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plan, upload, send, readPrev, paced, describe, isPic } from '../tools/art/core.mjs';
import { readManifest, cleanManifest, latest, sections, isNew, portion, MANIFEST, BRANCH, fullPath, thumbPath } from '../js/art.js';
import { textToBytes } from '../js/sync-gh.js';
import { gitSha } from '../js/sync-model.js';

const T = Date.parse('2026-12-20T12:00:00Z'), HOUR = 3600000, iso = (ms) => new Date(ms).toISOString();
function folders(start) {
  const f = new Map(Object.entries(start).map(([p, body]) => [p, { body, m: T - HOUR }])), io = {
    renders: 0, put(p, body, m = T) { f.set(p, { body, m }); }, move(a, b) { f.set(b, f.get(a)); f.delete(a); }, del: (p) => f.delete(p),
    list: () => [...f.keys()], read: (p) => textToBytes(f.get(p).body), mtime: (p) => f.get(p).m,
    async render(b) { io.renders++; const s = new TextDecoder().decode(b); if (s === 'broken') throw new Error('not a picture'); return { t: textToBytes(`t:${s}`), f: textToBytes(`f:${s}`), w: 30, h: 20 }; },
  };
  return io;
}
function repo() {
  const r = { commits: {}, head: null, blobs: new Map(), n: 0, reads: 0, log: [] };
  r.gh = {
    head: async (b) => { assert.equal(b, BRANCH, 'never the main branch'); return r.head; },
    tree: async (c) => (c ? { treeSha: `t${c}`, files: { ...r.commits[c].files } } : { treeSha: null, files: {} }),
    blob: async (s) => { r.reads++; return r.blobs.get(s); },
    createBlob: async (b) => { const s = await gitSha(b); r.blobs.set(s, b); return s; },
    async commit(parent, _t, changes, message) {
      const files = { ...(parent ? r.commits[parent].files : {}) };
      for (const [p, b] of Object.entries(changes)) if (b === null) { assert.ok(files[p], `${p} was there to remove`); delete files[p]; } else files[p] = await this.createBlob(b);
      const sha = `c${++r.n}`; r.commits[sha] = { files, parent }; r.log.push(message); return sha;
    },
    async moveBranch(b, sha, existed) {
      assert.equal(b, BRANCH); assert.equal(existed, !!r.head);
      if (r.other) { r.head = r.other; r.other = null; }
      if (r.commits[sha].parent !== r.head) return { conflict: true };
      r.head = sha; return { ok: true };
    },
  };
  r.sync = async (io, { now = T, pending } = {}) => {
    const start = await readPrev(r.gh), p = await plan({ io, prev: start.prev, remote: start.files, pending, now }), up = upload(p, start.files);
    const commits = p.changed || up.send.length || up.drop.length ? await send({ gh: r.gh, start, p, up }) : 0;
    return { ...p, up, commits, pic: (path) => p.manifest.pics.find((x) => x.path === path) };
  };
  return r;
}
const U = 'Using/Characters', N = 'Not using/Characters';

test('folder names with spaces, apostrophes and brackets are read as they are', () => {
  assert.deepEqual(describe("Using/Characters/Bo's aunt (baker) [old]/aunt-at_home-new.jpeg"), { path: "Using/Characters/Bo's aunt (baker) [old]/aunt-at_home-new.jpeg", using: true, kind: 'Characters', group: "Bo's aunt (baker) [old]", name: 'Aunt at home' });
  assert.equal(describe('Not using/Places/mill.png').group, '');
  for (const no of ['Using/x.txt', 'Using/a.png', 'References/a/b.png', 'Using/Places/.hidden/a.png', 'Using/Places/.a.png']) assert.equal(isPic(no), false, no);
});

test('first sync: everything goes up once, old set-aside pictures are not news, the list comes last', async () => {
  const r = repo(), io = folders({ [`${U}/Bo (baker)/bo-new.png`]: 'b2', [`${N}/Bo (baker)/bo.png`]: 'b1', 'Using/Places/mill.jpeg': 'm' });
  const s = await r.sync(io);
  assert.equal(s.commits, 1); assert.equal(s.up.send.length, 6);
  const { json, head } = await readManifest({ gh: r.gh });
  assert.equal(head, r.head);
  assert.deepEqual(latest(json).map((p) => p.name).sort(), ['Bo', 'Mill']);
  const bo = json.pics.find((p) => p.name === 'Bo' && p.using);
  assert.equal(bo.before.path, `${N}/Bo (baker)/bo.png`); assert.equal(bo.at, iso(T - HOUR), 'the time the file was made');
  for (const p of json.pics) { assert.ok(r.commits[r.head].files[thumbPath(p.t)]); assert.equal(r.commits[r.head].files[fullPath(p.f)], p.f, 'the name is the blob sha'); }
  const again = await r.sync(io, { now: T + HOUR });
  assert.equal(again.commits, 0, 'nothing changed, nothing sent'); assert.equal(io.renders, 3);
});

test('a picture made again in place keeps its old one as before, and is new again on the phone', async () => {
  const r = repo(), io = folders({ [`${U}/Bo/bo.png`]: 'one' }), path = `${U}/Bo/bo.png`;
  const a = (await r.sync(io)).pic(path), seen = { [a.id]: a.at };
  assert.equal(isNew(a, seen), false);
  io.put(path, 'two', T + HOUR);
  const s = await r.sync(io, { now: T + 2 * HOUR }), b = s.pic(path);
  assert.equal(b.id, a.id); assert.equal(b.before.f, a.f); assert.equal(b.at, iso(T + HOUR)); assert.equal(isNew(b, seen), true);
  assert.equal(s.up.send.length, 2); assert.equal(s.up.drop.length, 0);
  io.put(path, 'three', T + 3 * HOUR);
  const c = await r.sync(io, { now: T + 4 * HOUR });
  assert.equal(c.up.drop.length, 2, 'the first one is not needed any more');
});

test('old one set aside, new one under the same name: a move and a new picture, no second upload', async () => {
  const r = repo(), io = folders({ [`${U}/Bo/bo.png`]: 'one', 'Using/Items/cup.png': 'cup' });
  const a = (await r.sync(io)).pic(`${U}/Bo/bo.png`);
  io.move(`${U}/Bo/bo.png`, `${N}/Bo/bo.png`); io.put(`${U}/Bo/bo.png`, 'two', T + HOUR);
  const s = await r.sync(io, { now: T + 2 * HOUR }), old = s.pic(`${N}/Bo/bo.png`), neu = s.pic(`${U}/Bo/bo.png`);
  assert.equal(old.id, a.id); assert.equal(old.note, 'Set aside.'); assert.notEqual(neu.id, a.id); assert.equal(neu.before.f, a.f);
  assert.equal(s.up.send.length, 2);
  assert.deepEqual(latest(s.manifest).map((p) => p.path), [`${U}/Bo/bo.png`, 'Using/Items/cup.png'], 'the old one is only a before');
});

test('notes: the words, the time and --replaces are used; a note for a missing picture waits', async () => {
  const r = repo(), io = folders({ [`${U}/Bo/hat.png`]: 'hat', [`${N}/Bo/cap.png`]: 'cap' }), key = `${U}/Bo/hat.png`;
  const pending = { notes: { [key]: { text: 'A taller hat', replaces: `${N}/Bo/cap.png`, at: iso(T + 5) }, [`${U}/Bo/gone.png`]: { text: 'x', at: iso(T) } }, progress: { text: '3 of 5 fine, 2 to fix', at: iso(T) } };
  const s = await r.sync(io, { pending }), p = s.pic(key);
  assert.equal(p.note, 'A taller hat'); assert.equal(p.at, iso(T + 5)); assert.equal(p.before.name, 'Cap');
  assert.deepEqual(s.done, [key]); assert.equal(s.warnings.length, 1);
  const later = await r.sync(io, { now: T + HOUR });
  assert.equal(later.commits, 0); assert.equal(later.pic(key).before.name, 'Cap', 'kept'); assert.equal(later.manifest.progress.text, '3 of 5 fine, 2 to fix');
});

test('a broken file is skipped and the phone keeps the last good one; an emptied folder is refused', async () => {
  const r = repo(), io = folders({ [`${U}/Bo/a.png`]: 'a', [`${U}/Bo/b.png`]: 'b', [`${U}/Bo/c.png`]: 'c' });
  const f = (await r.sync(io)).pic(`${U}/Bo/a.png`).f;
  io.put(`${U}/Bo/a.png`, 'broken');
  const s = await r.sync(io, { now: T + HOUR });
  assert.equal(s.pic(`${U}/Bo/a.png`).f, f); assert.match(s.warnings[0], /^Skipped/);
  io.del(`${U}/Bo/a.png`); io.del(`${U}/Bo/b.png`);
  await assert.rejects(r.sync(io), /Only 1 pictures found, 3 last time/);
});

test('picture files that went missing in the repo are made again', async () => {
  const r = repo(), io = folders({ [`${U}/Bo/a.png`]: 'a' }), p = (await r.sync(io)).pic(`${U}/Bo/a.png`);
  delete r.commits[r.head].files[fullPath(p.f)];
  const s = await r.sync(io, { now: T + HOUR });
  assert.equal(s.up.send.length, 1); assert.deepEqual(s.pic(p.path), p); assert.ok(r.commits[r.head].files[fullPath(p.f)]);
});

test('many pictures go in a few commits, and a second sync at the same time is refused', async () => {
  const r = repo(), io = folders(Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`Using/Items/i${i}.png`, `i${i}`])));
  assert.equal((await r.sync(io)).commits, 3); assert.deepEqual(r.log, ['Story art pictures', 'Story art pictures', 'Story art']);
  io.put('Using/Items/i0.png', 'x', T + 1); r.other = 'c1';
  await assert.rejects(r.sync(io, { now: T + HOUR }), /Another sync/);
});

test('uploads keep a steady pace and wait out a "slow down", but not a refused token', async () => {
  let now = 1e6, n = 0; const waits = [], opt = { gap: 800, rest: 65000, clock: () => now, pause: async (ms) => { waits.push(ms); now += ms; } };
  const err = (status) => Object.assign(new Error('no'), { status });
  const gh = paced({ createBlob: async () => { if (++n === 2) throw err(403); return 's'; } }, opt);
  await gh.createBlob(); await gh.createBlob();
  assert.deepEqual(waits, [800, 65000]);
  await assert.rejects(paced({ createBlob: async () => { throw err(403); } }, opt).createBlob(), /no/);
});

test('the phone reads the list only when it moved, and never half of a broken one', async () => {
  const r = repo(); assert.equal((await readManifest({ gh: r.gh })).json, null);
  await r.sync(folders({ [`${U}/Bo/a.png`]: 'a' }));
  const first = await readManifest({ gh: r.gh }), n = r.reads;
  assert.equal(await readManifest({ gh: r.gh, cache: first }), first); assert.equal(r.reads, n);
  assert.equal(cleanManifest({ v: 2, pics: [] }), null);
  assert.equal(cleanManifest({ v: 1, pics: [{ id: 'x', path: 'p', t: '../x', f: 'y' }] }).pics.length, 0);
});

test('sections keep the fixed order; the progress line gives its bar', () => {
  const pic = (kind, group, name, using = true) => ({ kind, group, name, using });
  const m = { pics: [pic('Relics', '', 'R'), pic('Extras', '', 'E'), pic('Characters', 'Zed', 'Z'), pic('Characters', 'Bo', 'B'), pic('Places', '', 'P', false)] };
  assert.deepEqual(sections(m, true).map((s) => s.kind), ['Characters', 'Relics', 'Extras']);
  assert.deepEqual(sections(m, true)[0].groups.map((g) => g.name), ['Bo', 'Zed']); assert.equal(sections(m, false)[0].count, 1);
  assert.equal(portion('3 of 5 fine, 2 to fix'), 0.6); assert.equal(portion('all done'), null);
});

test('the phone app knows the screen and works offline with it', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const sw = read('sw.js'); for (const f of ['./m/art.js', './js/art.js']) assert.ok(sw.includes(`'${f}'`), f);
  assert.match(sw, /k !== ART_CACHE/); assert.ok(read('m/art.js').includes("'story-art'") && sw.includes("ART_CACHE = 'story-art'"));
  assert.match(read('m/index.html'), /href="#art" data-tab="art"/);
});
