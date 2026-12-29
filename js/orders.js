// ORDERS: write to Claude from the phone, read the answers under each order. Everything travels through the PRIVATE data repo, in
// orders/ . Each file has exactly ONE writer, so nothing ever needs merging:
//   phone  -> orders/<id>.json          { v, id, at, text, pics: [path] }   + orders/<id>-1.jpg …
//   laptop -> orders/<id>.reply.json    { v, id, state, at, text, pics }    + orders/<id>.reply-<n>.jpg …
//   laptop -> orders/status.json        { v, mode: 'watch' | 'timer', beat, next, working }
// This file has no DOM in it: the phone screen (m/orders.js) and the laptop tool (tools/orders/orders.mjs) both use it.
import { textToBytes, bytesToText } from './sync-gh.js';

export const STATUS_PATH = 'orders/status.json';
export const STATES = ['seen', 'working', 'done', 'hold'];
export const MAX_TEXT = 4000;
export const STALE_MS = 35 * 60000; // the watcher says hello every 15 minutes; two missed hellos = it is not there
const ID = /^o-[0-9a-z]{6,12}-[0-9a-z]{4}$/;
const PIC = /^orders\/o-[0-9a-z-]+(\.reply)?-\d+\.(jpg|png|webp)$/;

export const isId = (id) => ID.test(id || '');
export const newId = (now = Date.now(), rnd = Math.random) => `o-${now.toString(36)}-${Math.floor(rnd() * 36 ** 4).toString(36).padStart(4, '0')}`;
export const orderPath = (id) => `orders/${id}.json`;
export const replyPath = (id) => `orders/${id}.reply.json`;
export const orderPic = (id, n) => `orders/${id}-${n}.jpg`;
export const replyPic = (id, n, ext = 'jpg') => `orders/${id}.reply-${n}.${ext}`;
const bytesOf = (o) => textToBytes(`${JSON.stringify(o, null, 1)}\n`);
const picList = (l) => (Array.isArray(l) ? l.filter((p) => PIC.test(p)) : []);

export function makeOrder(text, { now = Date.now(), rnd, pics = 0 } = {}) {
  const t = String(text || '').trim().slice(0, MAX_TEXT);
  if (!t && !pics) throw new Error('Write something first.');
  const id = newId(now, rnd);
  return { v: 1, id, at: new Date(now).toISOString(), text: t, pics: Array.from({ length: pics }, (_, i) => orderPic(id, i + 1)) };
}
export function makeReply(id, state, { text = '', pics = [], now = Date.now() } = {}) {
  if (!isId(id)) throw new Error(`Not an order id: ${id}`);
  if (!STATES.includes(state)) throw new Error(`State must be one of ${STATES.join(', ')}.`);
  return { v: 1, id, state, at: new Date(now).toISOString(), text: String(text).trim(), pics };
}

/** Put files in the repo as one commit; when another device pushed in between, look again and retry. Same bytes twice is harmless. */
export async function putFiles({ gh, branch, changes, message, tries = 4 }) {
  for (let i = 0; i < tries; i++) {
    const head = await gh.head(branch);
    const { treeSha } = await gh.tree(head);
    const sha = await gh.commit(head, treeSha, changes, message);
    if (!(await gh.moveBranch(branch, sha, !!head)).conflict) return sha;
  }
  throw new Error('The data repo kept changing. It will be sent again shortly.');
}

/**
 * Everything in orders/. `cache` ({ path: { sha, json } }) is what this device read before: unchanged files are not fetched again.
 * Returns { orders (newest first, each with .reply), status, cache, shas }. An unreadable file is skipped.
 */
export async function readAll({ gh, branch, cache = {} }) {
  const { files } = await gh.tree(await gh.head(branch));
  const next = {}, shas = {};
  for (const [p, sha] of Object.entries(files)) {
    if (!p.startsWith('orders/')) continue;
    shas[p] = sha;
    if (!p.endsWith('.json')) continue;
    if (cache[p]?.sha === sha) { next[p] = cache[p]; continue; }
    try { next[p] = { sha, json: JSON.parse(bytesToText(await gh.blob(sha))) }; } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  }
  return { ...collect(next), cache: next, shas };
}

export function collect(cache) {
  const orders = [];
  for (const { json: o } of Object.values(cache)) {
    if (!o || !isId(o.id) || o.state || typeof o.text !== 'string') continue;
    const r = cache[replyPath(o.id)]?.json;
    orders.push({ ...o, pics: picList(o.pics), reply: r && STATES.includes(r.state) ? { ...r, text: String(r.text || ''), pics: picList(r.pics) } : null });
  }
  orders.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { orders, status: cache[STATUS_PATH]?.json || null };
}

const two = (n) => String(n).padStart(2, '0');
const span = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`; };
const ago = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

/** What the top of the screen says about the laptop: { kind: 'none' | 'working' | 'ready' | 'timer' | 'away', big, small }. */
export function laptopLine(status, now = Date.now()) {
  if (!status) return { kind: 'none', big: '--:--', small: 'The laptop has not said hello yet.' };
  const beat = Date.parse(status.beat) || 0, next = Date.parse(status.next) || 0;
  const seen = `Last seen ${ago(now - beat)}.`;
  const fresh = now - beat < STALE_MS;
  if (status.working && now - beat < 3 * STALE_MS) return { kind: 'working', big: 'WORKING', small: `${status.working} · ${seen}` };
  if (status.mode === 'watch' && fresh) return { kind: 'ready', big: 'READY', small: `Looks for new orders every minute. ${seen}` };
  if (status.mode === 'timer' && next > now) return { kind: 'timer', big: span(next - now), small: `Until the next check. ${seen}` };
  if (status.mode === 'timer' && now - next < 10 * 60000) return { kind: 'timer', big: '00:00', small: `Checking about now. ${seen}` };
  return { kind: 'away', big: 'AWAY', small: `Asleep, offline or closed. ${seen} Orders wait here and are picked up later.` };
}

/** Orders the laptop has not picked up yet, oldest first. */
export const waiting = (orders) => orders.filter((o) => !o.reply).reverse();
