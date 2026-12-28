#!/usr/bin/env node
// Orders, the laptop side: reads what the phone wrote in the private data repo and writes the answers (file rules: js/orders.js).
//   orders.mjs list [--all]                      orders not finished yet
//   orders.mjs pics <id> <folder>                save an order's pictures
//   orders.mjs working|done|hold <id> [text] [--pic file]…    answer (text "-" reads it from stdin)
//   orders.mjs status timer <ISO time of the next check>      for the phone's countdown
//   orders.mjs watch                             look every minute; one line per new order (it is marked SEEN)
// The repo and token come from the tracker helper's setup (tools/tracker/README.md). Nothing here is ever printed from it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { client } from '../../js/sync-gh.js';
import { runCommand, watch } from './core.mjs';

const CONFIG = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'vaults-tracker', 'config.json');
async function connect() {
  let c = null;
  try { c = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { /* handled below */ }
  if (!c?.repo || !c?.token) throw new Error('Not set up. Run: node tools/tracker/tracker.mjs setup');
  const gh = client(c), info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Orders only go through a private repo.');
  return { gh, branch: info.branch };
}

try {
  const args = process.argv.slice(2), conn = await connect();
  if (args[0] === 'watch') await watch({ ...conn, say: (s) => console.log(s) });
  else {
    const stdin = args.includes('-') ? fs.readFileSync(0, 'utf8') : '';
    console.log(await runCommand({ ...conn, args, stdin, readFile: (p) => new Uint8Array(fs.readFileSync(p)), writeFile: (p, b) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); } }));
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
