#!/usr/bin/env node
// The laptop helper (docs/plans/life-vault.md 3.2). Watches ~/YouTube for work and the Hyprland focus for Blender, turns them into
// sessions (core.mjs) and sends them to the private data repo (push.mjs). See tools/tracker/README.md.
//   node tools/tracker/tracker.mjs setup      ask for the repo and token once (kept outside the repo, mode 600)
//   wl-paste | node tools/tracker/tracker.mjs setup owner/name     the same, token taken from the clipboard
//   node tools/tracker/tracker.mjs run        the service (what the systemd unit starts)
//   node tools/tracker/tracker.mjs status     what is configured and how many sessions are known
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { client } from '../../js/sync-gh.js';
import { DEFAULTS, FileSessions, BlenderTime, relevant, mergeSessions } from './core.mjs';
import { pushSessions, loadRemote } from './push.mjs';

const CONFIG_DIR = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'vaults-tracker');
const STATE_DIR = path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'vaults-tracker');
const CONFIG = path.join(CONFIG_DIR, 'config.json');
const STATE = path.join(STATE_DIR, 'state.json');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const readJson = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const writeJson = (p, v, mode) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 1), { mode }); if (mode) fs.chmodSync(p, mode); };
const expand = (p) => (p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);

function loadConfig() {
  const c = readJson(CONFIG, null);
  if (!c || !/^[\w.-]+\/[\w.-]+$/.test(c.repo || '') || !c.token) throw new Error(`Not set up. Run: node ${process.argv[1]} setup`);
  return { ...DEFAULTS, folder: '~/YouTube', host: os.hostname().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'laptop', ...c };
}

/* ---------- setup ---------- */
async function ask(q, hidden = false) {
  if (!hidden || !process.stdin.isTTY) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); return new Promise((r) => rl.question(q, (a) => { rl.close(); r(a.trim()); })); }
  process.stdout.write(q);
  return new Promise((resolve) => {
    let s = '';
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const on = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on); process.stdout.write('\n'); return resolve(s.trim()); }
        if (c === '\u0003') process.exit(1);
        if (c === '\u007f') s = s.slice(0, -1); else s += c;
      }
    };
    process.stdin.on('data', on);
  });
}
const readAll = () => new Promise((res) => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => res(s.trim())); });
async function setup() {
  const old = readJson(CONFIG, {});
  // Without a keyboard: `wl-paste | node tracker.mjs setup owner/name` reads the token from the pipe, so it is never typed or shown.
  const piped = !process.stdin.isTTY && /^[\w.-]+\/[\w.-]+$/.test(process.argv[3] || '');
  const repo = piped ? process.argv[3] : (await ask(`Private data repo (owner/name)${old.repo ? ` [${old.repo}]` : ''}: `)) || old.repo;
  const token = piped ? (await readAll()) || old.token : (await ask('Token (the same one the app uses; typing is hidden)' + (old.token ? ' [keep current: press Enter]' : '') + ': ', true)) || old.token;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !token) throw new Error('Need the repo as owner/name and a token.');
  const gh = client({ repo, token });
  const info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. The tracker only sends to a private repo.');
  writeJson(CONFIG, { ...old, repo, token }, 0o600);
  console.log(`Saved to ${CONFIG} (only you can read it). The repo is private and reachable.`);
}

/* ---------- Hyprland ---------- */
function hyprSockets() {
  const run = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`;
  const base = path.join(run, 'hypr');
  let dirs = [];
  try { dirs = fs.readdirSync(base).map((d) => ({ d, p: path.join(base, d), t: fs.statSync(path.join(base, d)).mtimeMs })).filter((x) => fs.existsSync(path.join(x.p, '.socket2.sock'))).sort((a, b) => b.t - a.t); } catch { /* not running */ }
  return dirs[0] ? { sig: dirs[0].d, events: path.join(dirs[0].p, '.socket2.sock') } : null;
}
const hyprctl = (sig, args) => new Promise((res) => execFile('hyprctl', args, { env: { ...process.env, HYPRLAND_INSTANCE_SIGNATURE: sig }, timeout: 3000 }, (e, out) => res(e ? '' : String(out))));

/* ---------- run ---------- */
async function run() {
  const cfg = loadConfig();
  const folder = expand(cfg.folder);
  fs.mkdirSync(folder, { recursive: true });
  const gh = client({ repo: cfg.repo, token: cfg.token });
  let branch = 'main';
  const state = readJson(STATE, { sessions: [], dirty: false });
  const files = new FileSessions(cfg), blender = new BlenderTime(cfg, folder);
  const add = (list) => { if (!list.length) return; state.sessions = mergeSessions(state.sessions, list); state.dirty = true; writeJson(STATE, state); for (const s of list) log(`session: ${s.source} · ${s.project}${s.file ? ` · ${s.file}` : ''} · ${s.minutes} min`); };

  // push: whenever something is waiting, every 2 minutes; offline just means "later"
  let pushing = false;
  async function push(force = false) {
    if ((!state.dirty && !force) || pushing) return;
    pushing = true;
    try {
      const info = await gh.repoInfo();
      if (!info.private) throw new Error('the repo is public: refusing to send');
      branch = info.branch;
      const r = await pushSessions({ gh, branch, host: cfg.host, sessions: state.sessions });
      state.sessions = r.sessions; state.dirty = false; writeJson(STATE, state);
      if (r.pushed) log(`sent ${state.sessions.length} sessions to ${cfg.repo}`);
    } catch (e) { log(`could not send yet (${e instanceof TypeError ? 'offline' : e.message}); will retry`); }
    pushing = false;
  }
  // a fresh install picks up what the repo already holds for this host
  if (!state.sessions.length) { try { state.sessions = mergeSessions(await loadRemote(gh, (await gh.repoInfo()).branch, cfg.host), []); writeJson(STATE, state); } catch { /* offline: fine */ } }

  // files
  try {
    fs.watch(folder, { recursive: true }, (_ev, name) => {
      if (!name) return;
      const r = relevant(String(name).split(path.sep).join('/'));
      if (r) add(files.event(r.project, Date.now()));
    });
    log(`watching ${folder}`);
  } catch (e) { log(`cannot watch ${folder}: ${e.message}`); }

  // Blender, from Hyprland's focus events; the cursor is polled while Blender has focus, as the sign that someone is there
  let sig = null, activeAddr = '', lastPos = '', poll = null;
  const isBlender = (cls) => String(cls || '').toLowerCase() === String(cfg.blenderClass).toLowerCase();
  const setPoll = (on) => {
    if (on && !poll) poll = setInterval(async () => { const p = (await hyprctl(sig, ['cursorpos'])).trim(); if (p && p !== lastPos) { lastPos = p; add(blender.activity(Date.now())); } }, 5000);
    if (!on && poll) { clearInterval(poll); poll = null; }
  };
  const onFocus = (cls, title) => { add(blender.focus(isBlender(cls), title, Date.now())); setPoll(blender.focused); };
  function connect() {
    const s = hyprSockets();
    if (!s) { log('Hyprland not found; will look again in 30 s (files are still tracked)'); return setTimeout(connect, 30000); }
    sig = s.sig;
    const sock = net.createConnection(s.events);
    let buf = '';
    sock.on('connect', async () => {
      log('Hyprland connected');
      try { const w = JSON.parse((await hyprctl(sig, ['-j', 'activewindow'])) || '{}'); onFocus(w.class, w.title); } catch { /* nothing focused */ }
    });
    sock.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const k = line.indexOf('>>'); if (k < 0) continue;
        const ev = line.slice(0, k), data = line.slice(k + 2);
        if (ev === 'activewindow') { const c = data.indexOf(','); onFocus(c < 0 ? data : data.slice(0, c), c < 0 ? '' : data.slice(c + 1)); }
        else if (ev === 'activewindowv2') activeAddr = data;
        else if (ev === 'windowtitlev2') { // only the focused window's title counts as activity
          const c = data.indexOf(',');
          const strip = (x) => String(x).replace(/^0x/, '');
          if (c > 0 && strip(data.slice(0, c)) === strip(activeAddr)) add(blender.title(data.slice(c + 1), Date.now()));
        }
      }
    });
    const again = () => { setPoll(false); add(blender.focus(false, '', Date.now())); log('Hyprland connection closed; reconnecting in 30 s'); setTimeout(connect, 30000); };
    sock.on('close', again); sock.on('error', () => {});
  }
  connect();

  const timer = setInterval(() => { const t = Date.now(); add(files.tick(t)); add(blender.tick(t)); }, 30000);
  const pushTimer = setInterval(() => push(), 120000);
  setTimeout(() => push(true), 5000);

  const stop = async () => {
    clearInterval(timer); clearInterval(pushTimer); setPoll(false);
    add(files.closeAll()); add(blender.closeAll());
    await Promise.race([push(true), new Promise((r) => setTimeout(r, 6000))]);
    process.exit(0);
  };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}

/* ---------- status ---------- */
function status() {
  const c = readJson(CONFIG, null), s = readJson(STATE, { sessions: [] });
  console.log(c ? `configured: ${c.repo} (token ${c.token ? 'set' : 'missing'}) · folder ${c.folder || '~/YouTube'}` : `not configured (run: node ${process.argv[1]} setup)`);
  console.log(`known sessions: ${s.sessions.length}${s.dirty ? ' (some not sent yet)' : ''}`);
  const h = hyprSockets();
  console.log(h ? `Hyprland: found (${h.sig.slice(0, 8)}…)` : 'Hyprland: not running');
  const last = s.sessions.slice(-3);
  for (const x of last) console.log(`  ${x.date} ${x.source} ${x.project} ${x.minutes} min`);
}

const cmd = process.argv[2];
const go = { setup, run, status }[cmd];
if (!go) { console.log('usage: tracker.mjs setup | run | status'); process.exit(cmd ? 1 : 0); }
Promise.resolve(go()).catch((e) => { console.error(e.message); process.exit(1); });
