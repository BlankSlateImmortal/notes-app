// ORDERS: tell Claude what to do from anywhere. An order is kept on the phone first and sent when there is a connection, so nothing
// typed is lost. The laptop answers under the order (js/orders.js has the file rules).
import { esc, titleCard, toast } from './app.js';
import { getSetting, setSetting } from '../js/store.js';
import { makeOrder, orderPath, putFiles, readAll, collect, laptopLine } from '../js/orders.js';
import { client, textToBytes } from '../js/sync-gh.js';

const QUEUE = 'orders:queue', CACHE = 'orders:cache'; // [{ order, pics: [Uint8Array] }] · { path: { sha, json } }
const LOOK_MS = 20000, MAX_PICS = 4, MAX_SIDE = 1600;
const TAG = { waiting: 'WAITING FOR SIGNAL', sent: 'SENT', seen: 'SEEN', working: 'WORKING ON IT', done: 'DONE', hold: 'NEEDS YOU' };
const whenOf = (iso) => { const d = new Date(iso); return `${d.toDateString() === new Date().toDateString() ? 'TODAY' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }).toUpperCase()} ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase()}`; };

async function connect() {
  const cfg = (await getSetting('unf-sync', {})) || {};
  if (!cfg.repo || !cfg.token) return null;
  const gh = client(cfg), info = await gh.repoInfo();
  if (!info.private) throw new Error('That repo is public. Orders only go to a private repo.');
  return { gh, branch: info.branch };
}

/** A photo straight from the phone is far too big: shrink it to a JPEG first. */
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That picture could not be read.');
  return new Uint8Array(await blob.arrayBuffer());
}

export async function render(root) {
  let conn = null, busy = false, again = false, gone = false, problem = '';
  let queue = await getSetting(QUEUE, []), cache = await getSetting(CACHE, {});
  let { orders, status } = collect(cache), shas = {};
  let picked = []; // [{ bytes, url }] for the order being written
  const urls = new Map(); // blob sha -> object URL

  root.innerHTML = `${titleCard('orders', 'ORDERS', 'TO CLAUDE')}
    <section class="po-top" data-top aria-live="off"><div class="po-big" data-big></div><div class="po-small" data-small></div></section>
    <form class="p-sec" data-form>
      <textarea class="p-in" name="t" maxlength="4000" placeholder="What should I do?" aria-label="New order"></textarea>
      <div class="po-pics" data-picked></div>
      <div class="p-form"><label class="p-btn po-add">ADD PICTURE<input type="file" accept="image/*" multiple data-file></label><button class="p-btn pri po-send" type="submit">SEND</button></div>
    </form>
    <div class="po-err" data-err role="status" hidden></div>
    <div class="p-sec" data-list></div>`;
  const $ = (s) => root.querySelector(s);

  function tick() {
    const l = laptopLine(status);
    $('[data-top]').dataset.kind = l.kind;
    $('[data-big]').textContent = l.big; $('[data-small]').textContent = l.small;
  }
  const picsHTML = (paths) => (paths.length ? `<div class="po-pics">${paths.map((p) => (urls.get(shas[p]) ? `<a href="${urls.get(shas[p])}" target="_blank" rel="noopener"><img src="${urls.get(shas[p])}" alt="Picture"></a>` : '<i class="po-wait"></i>')).join('')}</div>` : '');
  function list() {
    const sent = new Set(orders.map((o) => o.id));
    const mine = queue.filter((q) => !sent.has(q.order.id)).map((q) => ({ ...q.order, local: true })).reverse();
    $('[data-list]').innerHTML = [...mine, ...orders].map((o) => {
      const st = o.local ? 'waiting' : o.reply?.state || 'sent';
      return `<article class="p-q po-o" data-st="${st}"><small><span>${whenOf(o.at)}</span><b>${TAG[st]}</b></small><p>${esc(o.text)}</p>${o.local ? '' : picsHTML(o.pics)}${o.reply && (o.reply.text || o.reply.pics.length) ? `<div class="po-r"><p>${esc(o.reply.text)}</p>${picsHTML(o.reply.pics)}</div>` : ''}</article>`;
    }).join('') || '<div class="p-empty">No orders yet. The first one you send shows up here, with my answer under it.</div>';
  }
  function chosen() { $('[data-picked]').innerHTML = picked.map((p, i) => `<button type="button" data-drop="${i}" aria-label="Remove picture ${i + 1}"><img src="${p.url}" alt=""></button>`).join(''); }
  function err() { const e = $('[data-err]'); e.textContent = problem; e.hidden = !problem; }

  async function loadPics() { // pictures of the newest orders only; the rest load when they are near the top
    for (const p of orders.slice(0, 12).flatMap((o) => [...o.pics, ...(o.reply?.pics || [])])) {
      const sha = shas[p];
      if (gone || !sha || urls.has(sha)) continue;
      const type = p.endsWith('.png') ? 'image/png' : p.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      const url = URL.createObjectURL(new Blob([await conn.gh.blob(sha)], { type }));
      if (gone) { URL.revokeObjectURL(url); return; }
      urls.set(sha, url); list();
    }
  }
  /** Send what is waiting, then read what is new. One run at a time. */
  async function look() {
    if (busy) { again = true; return; }
    if (navigator.onLine === false) { problem = 'No connection. Orders are kept here and sent later.'; err(); return; }
    busy = true; again = false;
    try {
      conn ||= await connect();
      if (!conn) { problem = 'Connect the private repo first: School, then Edit, then Sync.'; return; }
      for (const q of [...queue]) {
        const changes = { [orderPath(q.order.id)]: textToBytes(`${JSON.stringify(q.order, null, 1)}\n`) };
        q.pics.forEach((b, i) => { changes[q.order.pics[i]] = b; });
        await putFiles({ ...conn, changes, message: `Order ${q.order.id}` });
        queue = queue.filter((x) => x.order.id !== q.order.id);
        cache[orderPath(q.order.id)] ||= { sha: '', json: q.order }; // shown as sent even if the next read lags
        ({ orders, status } = collect(cache));
        await setSetting(CACHE, cache); await setSetting(QUEUE, queue);
      }
      const r = await readAll({ ...conn, cache });
      for (const o of orders) { const p = orderPath(o.id); if (!r.cache[p] && cache[p]?.sha === '') r.cache[p] = cache[p]; }
      cache = r.cache; shas = r.shas; ({ orders, status } = collect(cache));
      await setSetting(CACHE, cache);
      problem = '';
      if (!gone) { list(); tick(); err(); }
      await loadPics();
    } catch (e) { problem = e instanceof TypeError ? 'Could not reach GitHub. Trying again shortly.' : e.message; }
    finally { busy = false; if (!gone) err(); }
    if (again && !gone) look();
  }

  const onChange = async (e) => {
    if (!e.target.matches('[data-file]')) return;
    const files = [...e.target.files]; e.target.value = '';
    if (picked.length + files.length > MAX_PICS) toast(`Up to ${MAX_PICS} pictures per order.`);
    for (const f of files.slice(0, MAX_PICS - picked.length)) {
      try { const bytes = await shrink(f); picked.push({ bytes, url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) }); }
      catch { toast('That picture could not be read.'); }
    }
    if (!gone) chosen();
  };
  const onClick = (e) => { const b = e.target.closest('[data-drop]'); if (!b) return; URL.revokeObjectURL(picked.splice(Number(b.dataset.drop), 1)[0].url); chosen(); };
  const onSubmit = async (e) => {
    if (!e.target.matches('[data-form]')) return;
    e.preventDefault();
    const box = e.target.elements.t;
    try {
      const order = makeOrder(box.value, { pics: picked.length });
      queue = [...queue, { order, pics: picked.map((p) => p.bytes) }];
      await setSetting(QUEUE, queue); // on the phone before anything else
      box.value = ''; picked.forEach((p) => URL.revokeObjectURL(p.url)); picked = [];
      chosen(); list(); look();
    } catch (x) { toast(x.message); }
  };
  const onBack = () => { if (document.visibilityState === 'visible') look(); };
  root.addEventListener('change', onChange); root.addEventListener('click', onClick); root.addEventListener('submit', onSubmit);
  document.addEventListener('visibilitychange', onBack); window.addEventListener('online', look);
  const t1 = setInterval(tick, 1000), t2 = setInterval(onBack, LOOK_MS);
  tick(); list(); look();
  return () => {
    gone = true; clearInterval(t1); clearInterval(t2);
    root.removeEventListener('change', onChange); root.removeEventListener('click', onClick); root.removeEventListener('submit', onSubmit);
    document.removeEventListener('visibilitychange', onBack); window.removeEventListener('online', look);
    for (const u of urls.values()) URL.revokeObjectURL(u);
    picked.forEach((p) => URL.revokeObjectURL(p.url));
  };
}
