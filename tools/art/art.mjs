#!/usr/bin/env node
// Story art, the laptop side: puts the story folder's pictures on the phone through the private data repo (file rules: js/art.js).
//   art.mjs folder "<path>"                                 once: the folder that holds Using and Not using
//   art.mjs sync [--dry-run] [--force]     send what is new or changed (--force: even when most pictures are gone from the folders)
//   art.mjs note "<path>" "<what changed>" [--replaces "<old path>"]     goes out with the next sync
//   art.mjs progress "<text>"                                the line on top, e.g. "3 of 5 fine, 2 to fix"; next sync too
//   art.mjs status                                           what the phone has, what is waiting
// The folders are only ever read. The repo and token come from the tracker helper's setup (tools/tracker/README.md); they are never printed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { client } from '../../js/sync-gh.js';
import { plan, readPrev, upload, send, paced, isPic } from './core.mjs';

const home = os.homedir();
const CONFIG = path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'vaults-tracker', 'config.json');
const STATE = path.join(process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'vaults-art');
const FOLDER = path.join(STATE, 'folder.json');
const PENDING = path.join(STATE, 'pending.json'), LOCK = path.join(STATE, 'sync.lock');
let ROOT = process.env.STORY_ART_DIR || ''; // else what `folder` saved: the name of the story stays out of this public repo
if (!ROOT) try { ROOT = JSON.parse(fs.readFileSync(FOLDER, 'utf8')).dir; } catch { /* asked for below */ }
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

async function connect() {
  let c = null;
  try { c = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { /* handled below */ }
  if (!c?.repo || !c?.token) throw new Error('Not set up. Run: node tools/tracker/tracker.mjs setup');
  const gh = client(c), info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Story pictures only go to a private repo.');
  return gh;
}
function readPending() {
  try { return JSON.parse(fs.readFileSync(PENDING, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw new Error(`Could not read ${PENDING}`); }
}
function savePending(p) {
  fs.mkdirSync(STATE, { recursive: true, mode: 0o700 });
  fs.writeFileSync(`${PENDING}.new`, `${JSON.stringify(p, null, 1)}\n`, { mode: 0o600 }); fs.renameSync(`${PENDING}.new`, PENDING);
}
function lock() { // one sync at a time; a lock left by a sync that died does not count
  fs.mkdirSync(STATE, { recursive: true, mode: 0o700 });
  try { const pid = Number(fs.readFileSync(LOCK, 'utf8')); process.kill(pid, 0); throw new Error('A sync is already running.'); } catch (e) { if (e.message === 'A sync is already running.') throw e; }
  fs.writeFileSync(LOCK, String(process.pid));
  process.on('exit', () => { try { fs.unlinkSync(LOCK); } catch { /* gone */ } });
}

/** ImageMagick, bytes in and out, so odd file names never reach a command line. */
const magick = (input, args) => new Promise((ok, no) => {
  const c = spawn('magick', args, { stdio: ['pipe', 'pipe', 'pipe'] }), out = [], err = [];
  c.stdout.on('data', (d) => out.push(d)); c.stderr.on('data', (d) => err.push(d));
  c.on('error', () => no(new Error('ImageMagick (magick) is not installed'))); c.stdin.on('error', () => {});
  c.on('close', (code) => (code || err.length || !out.length ? no(new Error(`ImageMagick could not read it (${Buffer.concat(err).toString().split('\n')[0].slice(0, 90)})`)) : ok(new Uint8Array(Buffer.concat(out)))));
  c.stdin.end(input);
});
const small = (bytes, side, q) => magick(bytes, ['-[0]', '-auto-orient', '-background', '#050505', '-alpha', 'remove', '-alpha', 'off', '-resize', `${side}x${side}>`, '-strip', '-quality', String(q), 'webp:-']);
async function render(bytes) {
  const f = await small(bytes, 1400, 80), t = await small(f, 360, 74);
  const [w, h] = Buffer.from(await magick(f, ['-', '-format', '%w %h', 'info:-'])).toString().split(' ').map(Number);
  return { t, f, w, h };
}
const io = {
  list() {
    const out = [], walk = (dir) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p); else if (e.isFile()) out.push(p); } };
    for (const top of ['Using', 'Not using']) { if (!fs.existsSync(path.join(ROOT, top))) throw new Error(`Folder not found: ${path.join(ROOT, top)}`); walk(top); }
    return out;
  },
  read: (p) => new Uint8Array(fs.readFileSync(path.join(ROOT, p))),
  mtime: (p) => fs.statSync(path.join(ROOT, p)).mtimeMs,
  render,
};
/** A path as typed (absolute, from here, or from the story folder) -> its place in the story folder. */
function inStory(p, { must = true } = {}) {
  for (const full of [path.resolve(p), path.resolve(ROOT, p)]) {
    const r = path.relative(ROOT, full).split(path.sep).join('/');
    if (isPic(r) && (!must || fs.existsSync(full))) return r;
  }
  throw new Error(`${must ? 'No such picture' : 'Not a picture path'} in Using or Not using: ${p}`);
}
const words = (c) => [c.added && `${c.added} new`, c.changed && `${c.changed} redone`, c.moved && `${c.moved} moved`, c.removed && `${c.removed} gone`].filter(Boolean).join(', ') || 'no picture changes';

async function sync(flags) {
  const dry = flags.includes('--dry-run');
  if (!dry) lock();
  const gh = await connect(), start = await readPrev(gh), pending = readPending();
  const p = await plan({ io, prev: start.prev, remote: start.files, pending, force: flags.includes('--force') });
  const up = upload(p, start.files);
  for (const w of p.warnings) console.log(w);
  console.log(`${p.manifest.pics.length} pictures (${p.manifest.pics.filter((x) => x.using).length} using): ${words(p.counts)}. ${dry ? 'Would send' : 'Sending'} ${up.send.length} files, ${mb(up.bytes)}.`);
  if (dry) return;
  if (!p.changed && !up.send.length && !up.drop.length) { console.log('The phone is up to date.'); }
  else console.log(`Done in ${await send({ gh: paced(gh), start, p, up, say: (s) => console.log(s) })} commit(s).`);
  const later = readPending(); // a note written while we were sending stays for next time
  for (const k of p.done) if (JSON.stringify(later.notes?.[k]) === JSON.stringify(pending.notes[k])) delete later.notes[k];
  if (JSON.stringify(later.progress) === JSON.stringify(pending.progress)) delete later.progress;
  savePending(later);
}

try {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'folder') {
    const dir = path.resolve(rest[0] || '.');
    for (const top of ['Using', 'Not using']) if (!fs.existsSync(path.join(dir, top))) throw new Error(`There is no "${top}" folder in ${dir}`);
    fs.mkdirSync(STATE, { recursive: true, mode: 0o700 }); fs.writeFileSync(FOLDER, `${JSON.stringify({ dir })}\n`, { mode: 0o600 });
    console.log('Folder saved.');
  } else if (cmd && !ROOT) throw new Error('Which folder? Run once: art.mjs folder "<the folder with Using and Not using in it>"');
  else if (cmd === 'sync') {
    const bad = rest.find((a) => !['--dry-run', '--force'].includes(a)); if (bad) throw new Error(`Unknown option: ${bad}`);
    await sync(rest);
  } else if (cmd === 'note') {
    const i = rest.indexOf('--replaces'), old = i < 0 ? null : rest.splice(i, 2)[1];
    if (rest.length !== 2 || !rest[1].trim() || (i >= 0 && !old)) throw new Error('Use: note "<path>" "<what changed>" [--replaces "<old path>"]');
    const p = readPending(), key = inStory(rest[0]);
    p.notes = { ...p.notes, [key]: { text: rest[1].replace(/\s+/g, ' ').trim(), replaces: old ? inStory(old, { must: false }) : null, at: new Date().toISOString() } };
    savePending(p); console.log('Noted. It goes to the phone with the next sync.');
  } else if (cmd === 'progress') {
    if (rest.length !== 1 || !rest[0].trim()) throw new Error('Use: progress "<text>"');
    savePending({ ...readPending(), progress: { text: rest[0].trim(), at: new Date().toISOString() } }); console.log('Saved. It goes to the phone with the next sync.');
  } else if (cmd === 'status') {
    const { prev } = await readPrev(await connect()), pend = readPending(), n = Object.keys(pend.notes || {}).length;
    const { counts } = await plan({ io: { ...io, render: async () => ({ t: new Uint8Array(1), f: new Uint8Array(1), w: 1, h: 1 }) }, prev, force: true });
    console.log(prev ? `On the phone: ${prev.pics.length} pictures, sent ${prev.at}.${prev.progress ? ` ${prev.progress.text}` : ''}` : 'Nothing sent yet.');
    console.log(`Since then: ${words(counts)}. Waiting for the next sync: ${n} note(s)${pend.progress ? ', a progress line' : ''}.`);
  } else throw new Error('Use: folder, sync [--dry-run], note, progress or status.');
} catch (e) { console.error(e.message); process.exitCode = 1; }
