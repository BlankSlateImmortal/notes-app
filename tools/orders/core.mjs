// The laptop side of ORDERS with nothing from the outside world in it, so tests can run it against a made-up repo.
import path from 'node:path';
import { textToBytes } from '../../js/sync-gh.js';
import { readAll, putFiles, makeReply, replyPath, replyPic, waiting, isId, STATUS_PATH } from '../../js/orders.js';

const file = (o) => textToBytes(`${JSON.stringify(o, null, 1)}\n`);
const line = (s) => s.replace(/\s+/g, ' ').trim();
export const BEAT_MS = 15 * 60000;

export async function setStatus({ gh, branch, status, patch, now = Date.now() }) {
  const next = { v: 1, mode: 'timer', next: null, working: '', ...(status || {}), ...patch, beat: new Date(now).toISOString() };
  await putFiles({ gh, branch, changes: { [STATUS_PATH]: file(next) }, message: 'Orders status' });
  return next;
}

export async function runCommand({ gh, branch, args, stdin = '', readFile, writeFile, now = Date.now() }) {
  const [cmd, id, ...rest] = args;
  const { orders, status, shas } = await readAll({ gh, branch });
  if (cmd === 'list') {
    const l = orders.filter((o) => args.includes('--all') || !['done', 'hold'].includes(o.reply?.state)).reverse();
    return l.map((o) => `${o.id} [${o.reply?.state || 'new'}] ${o.at}${o.pics.length ? ` (${o.pics.length} pictures)` : ''}\n${o.text}`).join('\n\n') || 'Nothing waiting.';
  }
  if (cmd === 'status') {
    if (id !== 'timer' || Number.isNaN(Date.parse(rest[0]))) throw new Error('Use: status timer <ISO time>');
    await setStatus({ gh, branch, status, patch: { mode: 'timer', next: new Date(rest[0]).toISOString(), working: '' }, now });
    return 'Countdown set.';
  }
  const order = orders.find((o) => o.id === id);
  if (!isId(id) || !order) throw new Error(`No order ${id || ''}. Use: list, pics, working, done, hold, status or watch.`);
  if (cmd === 'pics') {
    for (const p of order.pics) if (shas[p]) writeFile(path.join(rest[0] || '.', path.basename(p)), await gh.blob(shas[p]));
    return `${order.pics.length} pictures saved.`;
  }
  if (!['working', 'done', 'hold'].includes(cmd)) throw new Error(`Unknown command: ${cmd}`);
  const files = [], words = [];
  for (let i = 0; i < rest.length; i++) { if (rest[i] === '--pic') { if (!rest[i + 1]) throw new Error('--pic needs a file.'); files.push(rest[++i]); } else words.push(rest[i] === '-' ? stdin : rest[i]); }
  const changes = {}, pics = files.map((f, i) => {
    const ext = path.extname(f).slice(1).toLowerCase().replace('jpeg', 'jpg');
    if (!['jpg', 'png', 'webp'].includes(ext)) throw new Error(`Pictures must be jpg, png or webp: ${f}`);
    const p = replyPic(id, i + 1, ext); changes[p] = readFile(f); return p;
  });
  changes[replyPath(id)] = file(makeReply(id, cmd, { text: words.join(' ') || order.reply?.text || '', pics: pics.length ? pics : order.reply?.pics || [], now }));
  changes[STATUS_PATH] = file({ v: 1, mode: 'timer', next: null, ...(status || {}), working: cmd === 'working' ? line(order.text).slice(0, 60) || 'your pictures' : '', beat: new Date(now).toISOString() });
  await putFiles({ gh, branch, changes, message: `Order ${id}: ${cmd}` });
  return `${id}: ${cmd}`;
}

/** One look: marks new orders SEEN and says them; says hello every 15 minutes. `mem` carries { head, cache, beat } between looks. */
export async function lookOnce({ gh, branch, mem, say, now = Date.now() }) {
  const head = await gh.head(branch);
  if (head !== mem.head) {
    const r = await readAll({ gh, branch, cache: mem.cache });
    mem.cache = r.cache; mem.status = r.status;
    const fresh = waiting(r.orders);
    if (fresh.length) {
      const changes = {};
      for (const o of fresh) changes[replyPath(o.id)] = file(makeReply(o.id, 'seen', { now }));
      await putFiles({ gh, branch, changes, message: 'Orders seen' });
      for (const o of fresh) say(`NEW ORDER ${o.id}${o.pics.length ? ` (${o.pics.length} pictures)` : ''}: ${line(o.text)}`);
    } else mem.head = head; // looked at everything up to here
  }
  if (now - (mem.beat || 0) >= BEAT_MS) { await setStatus({ gh, branch, status: mem.status, patch: { mode: 'watch', next: null }, now }); mem.beat = now; }
}

export async function watch({ gh, branch, say, every = 60000, pause = (ms) => new Promise((r) => setTimeout(r, ms)), rounds = Infinity }) {
  const mem = { cache: {} };
  let bad = 0;
  for (let i = 0; i < rounds; i++) {
    try { await lookOnce({ gh, branch, mem, say }); bad = 0; } catch (e) { if (++bad === 10) say(`Orders: no luck for 10 looks (${e.message})`); }
    await pause(every);
  }
}
