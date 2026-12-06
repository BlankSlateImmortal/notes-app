// A star's own page (plan S4, 4.1-4.2; boards Y2 / WR1): cabinets drawn as rings of four arcs on distance rings round the centre
// star, a plate for the picked cabinet, the shelf (press the centre star), the Unfiled tray, a star switcher, and on YouTube the
// "this week" board and the weekly numbers. It draws into the sky's inside (js/stars/sky.js) and keeps no data of its own: it
// reads what js/stars/yt-view.js worked out and writes through js/stars/page-actions.js.
import { esc } from '../ui.js';
import { SLOTS, STAGE_SETS, readyToPost, hasRoom } from './cabinets.js';
import { short, VIDEO_METRICS, CHANNEL_METRICS, TRACK, MONETISE, channelKey, placeholders } from './stats.js';
import * as A from './page-actions.js';

const up = (s) => String(s || '').toUpperCase();
const nice = (s) => up(String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2')); // LostInThoughtMindAdrift reads as words
export const COLOR = { youtube: '#e3102b', writing: '#6f7dff', business: '#ffbe0b' };
const UNFILED = '__unfiled';
const RING_R = [128, 212, 296, 380];
const STAGE_NAME = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', ready: 'READY', scheduled: 'SCHEDULED', posted: 'LIVE', scrapped: 'SCRAPPED' };
const days = (ms) => Math.max(0, Math.floor((Date.now() - ms) / 864e5));
const ago = (ms) => { const d = days(ms); return d < 1 ? 'TODAY' : d === 1 ? '1 DAY' : `${d} DAYS`; };

/** An arc path round (0,0), angles in degrees from the top, clockwise. */
function arc(r, a0, a1) {
  const p = (a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
/** Four arcs, one per slot. fill 0..1 of the slot's arc; stale = grey; null slot = dashed and empty. */
export function ringSvg(ring, size = 84, label = true) {
  const r = size * 0.38, w = size * 0.085, c = size / 2, span = 72;
  const arcs = ring.slots.map((s, i) => {
    const a0 = i * 90 + 9, a1 = a0 + span;
    const track = `<path d="${arc(r, a0, a1)}" class="pg-track${s ? '' : ' is-empty'}" stroke-width="${w}" fill="none"></path>`;
    if (!s || !s.fill) return track;
    return `${track}<path d="${arc(r, a0, a0 + span * s.fill)}" class="pg-fill${s.stale ? ' is-stale' : ''}" stroke-width="${w}" fill="none" stroke-linecap="butt"></path>`;
  }).join('');
  return `<svg class="pg-ring" viewBox="${-c} ${-c} ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">${arcs}${label ? `<text class="pg-n" text-anchor="middle" dy=".35em" font-size="${size * 0.19}">${ring.used}/${SLOTS}</text>` : ''}</svg>`;
}
/** The four stage circles: 0 none, 1 half, 2 done. */
function circlesHtml(c, names, id, live) {
  return `<div class="pg-circles${live ? ' is-live' : ''}" data-for="${esc(id || '')}">${names.map((n, i) => `<button type="button" class="pg-c c${c ? c[i] : 0}" data-circle="${i}" ${live ? '' : 'disabled'} aria-label="${esc(n)}: ${['not started', 'in progress', 'done'][c ? c[i] : 0]}"><i></i><b>${esc(n)}</b></button>`).join('')}${c && readyToPost(c) ? '<em class="pg-ready">READY TO POST</em>' : ''}</div>`;
}

/**
 * Draw a star page into `host`.
 * ctx = { star: {id,name,num,vault,...}, view (yt-view / simpleView), starsList: [{id,name}], today, handlers: { fly(id), sky(), open(href), refresh() } }.
 * Returns { destroy(), layout() }.
 */
export function mountPage(host, ctx) {
  const { star, view, handlers } = ctx;
  const color = COLOR[star.id] || '#ffffff';
  const names = STAGE_SETS[star.id] || null;
  const isYT = star.id === 'youtube';
  const rankOf = Object.fromEntries(view.rank.map((r) => [r.cab, r]));
  // nearest the star first: ranked cabinets, then the rest by what you touched last
  const order = [...view.rings].sort((a, b) => ((rankOf[a.id]?.rank ?? 99) - (rankOf[b.id]?.rank ?? 99)) || b.last - a.last);
  let sel = (ctx.sel && (ctx.sel === UNFILED || order.some((r) => r.id === ctx.sel))) ? ctx.sel : (order[0]?.id || UNFILED);
  let mode = ctx.mode || 'cabinet'; // 'cabinet' | 'shelf' | 'stats'
  let hover = null; // note id whose circles the plate shows
  let msg = ctx.msg || '';
  const ac = new AbortController(), on = { signal: ac.signal }; // listeners live on the host, which is reused: drop them with the page

  host.innerHTML = `<div class="pg" style="--sc:${color}">
    <header class="pg-top">
      <nav class="pg-sw" aria-label="Stars">${ctx.starsList.map((s) => `<button type="button" class="pg-s${s.id === star.id ? ' on' : ''}" data-fly="${esc(s.id)}">${esc(up(s.name))}</button>`).join('')}<button type="button" class="pg-s pg-sky" data-act="sky" aria-label="The sky">SKY</button></nav>
      <div class="pg-title"><b>${esc(up(star.name))}</b><span>STAR Nº${esc(star.num)} · ${view.rings.length} CABINET${view.rings.length === 1 ? '' : 'S'}</span></div>
    </header>
    <div class="pg-main"><section class="pg-scene" aria-label="Cabinets"></section><aside class="pg-plate" aria-live="polite"></aside></div>
    ${isYT ? '<section class="pg-week" aria-label="This week"></section>' : ''}
  </div>`;
  const $ = (s) => host.querySelector(s);
  const scene = $('.pg-scene'), plate = $('.pg-plate');

  /* ---------- the scene: distance rings, the star, a ring of four arcs per cabinet ---------- */
  function drawScene() {
    const w = scene.clientWidth || 700, h = scene.clientHeight || 520, cx = w / 2, cy = h / 2;
    const mx = Math.max(150, w / 2 - 86), my = Math.max(130, h / 2 - 76);
    const size = Math.max(70, Math.min(104, Math.min(mx, my) / 3.6));
    const perRing = Math.max(2, Math.ceil(order.length / RING_R.length)), nRings = Math.min(RING_R.length, Math.max(1, Math.ceil(order.length / perRing)));
    const rad = (i) => 0.42 + (0.58 * i) / Math.max(1, nRings - 1);
    const pos = order.map((r, k) => {
      const ri = Math.min(nRings - 1, Math.floor(k / perRing)), on = k % perRing;
      const th = (-120 + ri * 47 + on * (360 / perRing)) * (Math.PI / 180);
      return { r, x: cx + Math.cos(th) * mx * rad(ri), y: cy + Math.sin(th) * my * rad(ri) };
    });
    const ringsSvg = Array.from({ length: nRings }, (_, i) => `<ellipse cx="${cx}" cy="${cy}" rx="${mx * rad(i)}" ry="${my * rad(i)}" class="pg-dist"></ellipse>`).join('');
    scene.innerHTML = `<svg class="pg-rings" width="${w}" height="${h}" aria-hidden="true">${ringsSvg}</svg>
      <button type="button" class="pg-star${mode === 'shelf' ? ' on' : ''}" data-act="shelf" style="left:${cx - 40}px;top:${cy - 40}px" aria-label="The shelf: ${view.shelf.length} finished"><svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"></path></svg></button>
      <span class="pg-hint" style="left:${cx}px;bottom:18px">CLICK THE STAR · THE SHELF · ${view.shelf.length}</span>
      ${pos.map(({ r, x, y }) => {
    const rk = rankOf[r.id];
    return `<button type="button" class="pg-cab${r.id === sel && mode === 'cabinet' ? ' on' : ''}" data-cab="${esc(r.id)}" style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px" aria-label="${esc(r.name)}, ${r.used} of ${SLOTS} slots in use">
        ${ringSvg(r, size)}<span class="pg-nm">${esc(nice(r.name))}</span>${r.stale ? '<span class="pg-tag">STALE</span>' : r.over ? `<span class="pg-tag">+${r.over}</span>` : rk?.rank ? `<span class="pg-tag pg-rank">Nº${rk.rank}</span>` : ''}</button>`;
  }).join('')}
      <button type="button" class="pg-unf${sel === UNFILED && mode === 'cabinet' ? ' on' : ''}" data-cab="${UNFILED}" style="left:18px;bottom:14px"><b>UNFILED</b><i>${view.unfiled.length}</i></button>
      <button type="button" class="pg-add" data-act="newcab" style="right:18px;bottom:14px">+ CABINET</button>`;
  }

  /* ---------- the plate ---------- */
  const rowHtml = (s, filedIn) => `<li class="pg-row${s.id === hover ? ' on' : ''}${s.stale ? ' is-stale' : ''}" data-row="${esc(s.id)}">
      <button type="button" class="pg-open" data-open="${esc(s.id)}"><b>${esc(s.title)}</b><small>${esc(STAGE_NAME[s.stage] || '')}${s.words ? ` · ${s.words} W` : ''}${s.stale ? ' · STALE' : ` · ${ago(s.last)}`}</small></button>
      ${filedIn ? `<select class="pg-mv" data-mv="${esc(s.id)}" aria-label="File ${esc(s.title)} into"><option value="">FILE INTO…</option>${view.cabs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>` : `<select class="pg-mv" data-mv="${esc(s.id)}" aria-label="Move ${esc(s.title)}"><option value="">MOVE…</option>${view.cabs.filter((c) => c.id !== sel).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="${UNFILED}">UNFILED</option></select>`}
    </li>`;

  function drawPlate() {
    if (mode === 'shelf') return drawShelf();
    if (mode === 'stats') return drawStats();
    const ring = view.rings.find((r) => r.id === sel);
    if (sel === UNFILED || !ring) {
      plate.innerHTML = `<div class="pg-card"><div class="pg-k">UNFILED · NOT IN A CABINET YET</div>
        <ul class="pg-list">${view.unfiled.map((n) => rowHtml({ id: n.id, title: n.title || 'Untitled', stage: n.meta?.stage || 'idea', words: 0, stale: false, last: n.updatedAt }, true)).join('') || '<li class="pg-none">Nothing is waiting. Everything has a cabinet.</li>'}</ul>${msg ? `<p class="pg-msg">${esc(msg)}</p>` : ''}</div>`;
      return;
    }
    const rows = [...ring.slots.filter(Boolean), ...ring.extra];
    const shown = rows.find((s) => s.id === hover) || rows[0];
    const rk = rankOf[ring.id];
    plate.innerHTML = `<div class="pg-card">
      <div class="pg-head">${names ? circlesHtml(shown?.circles, names, shown?.id, !!shown) : ''}</div>
      <div class="pg-big">${ringSvg(ring, 120, false)}<div><div class="pg-name">${esc(nice(ring.name))}</div>
        <div class="pg-sub">${ring.used} OF ${SLOTS} SLOTS${ring.over ? ` · ${ring.over} OVER` : ''}</div>
        <div class="pg-sub">${ring.stale ? `${ring.stale} STALE · ` : ''}${ring.shelved} ON THE SHELF${rk?.rank ? ` · Nº${rk.rank} NEAREST THE STAR` : rk && rk.count < 3 && isYT ? ` · RANKED AFTER 3 POSTED (${rk.count})` : ''}</div></div></div>
      <div class="pg-k">WHAT IS INSIDE</div>
      <ul class="pg-list">${rows.map((s) => rowHtml(s, false)).join('') || '<li class="pg-none">Empty. Add the first one.</li>'}</ul>
      ${msg ? `<p class="pg-msg">${esc(msg)}</p>` : ''}
      <div class="pg-acts">
        <form class="pg-new" data-form="video" ${hasRoom(ring) ? '' : 'hidden'}><input name="t" maxlength="120" placeholder="${isYT ? 'New video title' : 'New item title'}, Enter" aria-label="New title" autocomplete="off"></form>
        ${hasRoom(ring) ? '' : `<p class="pg-full">FULL · ${SLOTS} IN PROGRESS. FINISH OR MOVE ONE TO ADD MORE.</p>`}
        <div class="pg-btns"><button type="button" class="pg-b main" data-act="openfirst" ${shown ? '' : 'disabled'}>✦ OPEN${shown ? '' : ''}</button><button type="button" class="pg-b" data-act="rename">RENAME</button><button type="button" class="pg-b" data-act="delete">DELETE</button></div>
      </div></div>`;
  }

  function drawShelf() {
    const rows = view.shelf;
    plate.innerHTML = `<div class="pg-card"><div class="pg-head"><div class="pg-k">THE SHELF · FINISHED WORK · ${rows.length}</div></div>
      <ul class="pg-list pg-shelf">${rows.map((s) => `<li class="pg-row${s.scrapped ? ' is-scr' : ''}"><button type="button" class="pg-open" data-open="${esc(s.id)}"><b>${esc(s.title)}</b><small>${s.scrapped ? 'SCRAPPED' : `LIVE ${esc(s.postedAt)}`}${s.cab ? ` · ${esc(up(s.cab))}` : ''}${isYT && !s.scrapped ? ` · ${s.views ? `${short(s.views)} VIEWS` : 'NO NUMBERS YET'}` : ''}${s.bloom ? ' · LATE BLOOMER' : ''}</small></button></li>`).join('') || '<li class="pg-none">Nothing finished yet. A finished item is shelved at once.</li>'}</ul>
      ${isYT ? `${monetHtml()}<div class="pg-btns"><button type="button" class="pg-b main" data-act="stats">${view.statsDay ? 'ENTER THIS WEEK\'S NUMBERS · SATURDAY' : 'ENTER WEEKLY NUMBERS'}</button></div>` : ''}
      <div class="pg-btns"><button type="button" class="pg-b" data-act="back">← CABINETS</button></div></div>`;
  }
  function monetHtml() {
    const rows = Object.entries(view.channels).filter(([, c]) => c.mode !== 'none');
    return rows.map(([name, c]) => `<div class="pg-mon"><div class="pg-k">${esc(up(name))} · ${c.mode === 'monetise' ? 'MONETISATION' : 'METRICS'}</div>
      <div class="pg-bar"><i style="width:${c.subsPct}%"></i></div><small>${short(c.subs)} / ${short(MONETISE.subs)} SUBSCRIBERS${c.mode === 'monetise' ? '' : ''}</small>
      <div class="pg-bar"><i style="width:${c.hoursPct}%"></i></div><small>${short(c.hours)} / ${short(MONETISE.hours)} WATCH HOURS</small>${c.met ? '<em class="pg-ready">REQUIREMENT MET</em>' : ''}</div>`).join('') + '<p class="pg-note">Scribbles tracks no numbers.</p>';
  }

  function drawStats() {
    const week = view.week;
    const targets = [...view.posted.map((v) => ({ key: v.id, name: v.title, metrics: VIDEO_METRICS })), ...Object.keys(TRACK).filter((c) => TRACK[c] !== 'none').map((c) => ({ key: channelKey(c), name: `${c} (channel)`, metrics: CHANNEL_METRICS }))];
    const stale = new Set(view.stale.map((v) => v.id));
    plate.innerHTML = `<div class="pg-card"><div class="pg-head"><div class="pg-k">WEEKLY NUMBERS · WEEK OF ${esc(week)}</div></div>
      <p class="pg-note">Last week's number shows as the grey placeholder. Leave a box empty to keep nothing. ${stale.size ? `${stale.size} POSTED VIDEO${stale.size === 1 ? '' : 'S'} STILL MISSING THIS WEEK.` : ''}</p>
      <form class="pg-stats" data-form="stats">${targets.map((t, ti) => {
    const ph = placeholders(view.folded, t.key, t.metrics, week);
    return `<fieldset class="${stale.has(t.key) ? 'is-stale' : ''}"><legend>${esc(t.name)}${stale.has(t.key) ? ' · MISSING' : ''}</legend>${t.metrics.map((m) => `<label><span>${esc(m.name)}</span><input type="number" inputmode="decimal" min="0" step="any" name="${ti}|${m.id}" placeholder="${ph[m.id] !== undefined ? esc(String(ph[m.id])) : ''}" value="${view.folded[t.key]?.[m.id]?.[week] ?? ''}"></label>`).join('')}</fieldset>`;
  }).join('') || '<p class="pg-none">Nothing posted yet, so nothing to enter.</p>'}
        <div class="pg-btns"><button type="submit" class="pg-b main">SAVE THIS WEEK</button><button type="button" class="pg-b" data-act="shelf">CANCEL</button></div></form></div>`;
    plate._targets = targets;
  }

  /* ---------- this week (YouTube) ---------- */
  function drawWeek() {
    const el = $('.pg-week'); if (!el) return;
    const label = { post: 'POST', send: 'SEND', script: 'SCRIPT' };
    const over = new Set(view.over);
    el.innerHTML = `<div class="pg-wk-h"><span class="pg-k">THIS WEEK</span>${view.statsDay ? '<button type="button" class="pg-it" data-act="stats"><em>SATURDAY</em> ENTER THIS WEEK\'S NUMBERS</button>' : ''}${view.over.length ? `<span class="pg-warn">${view.over.length} DAY${view.over.length === 1 ? '' : 'S'} ASK MORE THAN ONE LANE HOLDS</span>` : '<span class="pg-k">ONE LANE · FITS</span>'}${view.behind.length ? `<span class="pg-quiet">${view.behind.map((b) => `${esc(b.title)} is ${b.late} day${b.late === 1 ? '' : 's'} behind on its ${esc(b.stage)}`).join(' · ')}</span>` : ''}${view.unplanned ? `<span class="pg-quiet">${view.unplanned} video${view.unplanned === 1 ? '' : 's'} with no post date</span>` : ''}</div>
      <div class="pg-days">${view.board.map((d) => `<div class="pg-day${d.today ? ' today' : ''}${d.rest ? ' rest' : ''}${over.has(d.day) ? ' over' : ''}"><b>${d.name} ${d.day.slice(8)}</b>${d.rest ? '<i>REST</i>' : d.rows.map((r) => `<button type="button" class="pg-it k-${r.kind}" data-open="${esc(r.id)}"><em>${label[r.kind]}</em> ${esc(r.title)}</button>`).join('') || '<i>—</i>'}${view.blocked[d.day] ? '<i class="pg-sq">SIDE QUEST</i>' : ''}</div>`).join('')}</div>
      ${view.catchups.length ? `<div class="pg-catch"><span class="pg-k">CATCH-UP</span>${view.catchups.map((c) => `<button type="button" class="pg-it" data-open="${esc(c.id)}">${esc(c.title)} · ${c.late} DAY${c.late === 1 ? '' : 'S'} PAST · NEXT FREE DAY ${esc(c.on.slice(5))}</button>`).join('')}</div>` : ''}`;
  }

  /* ---------- events ---------- */
  const redraw = () => { drawScene(); drawPlate(); drawWeek(); };
  const act = async (fn) => { try { msg = (await fn()) || ''; } catch (e) { msg = e.message || 'That did not work.'; } handlers.remember?.({ sel, mode, msg }); handlers.refresh?.(); redraw(); };
  host.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.fly) { handlers.fly(t.dataset.fly); return; }
    if (t.dataset.cab) { sel = t.dataset.cab; mode = 'cabinet'; hover = null; msg = ''; redraw(); return; }
    if (t.dataset.open) { handlers.open(`#/m/${encodeURIComponent(star.id)}/${encodeURIComponent(t.dataset.open)}`); return; }
    if (t.dataset.circle !== undefined) {
      const id = t.closest('.pg-circles').dataset.for; if (!id) return;
      await act(() => A.cycleCircle(star.id, id, +t.dataset.circle)); return;
    }
    const a = t.dataset.act;
    if (a === 'sky') handlers.sky();
    else if (a === 'shelf') { mode = mode === 'shelf' ? 'cabinet' : 'shelf'; msg = ''; redraw(); }
    else if (a === 'back') { mode = 'cabinet'; redraw(); }
    else if (a === 'stats') { mode = 'stats'; redraw(); }
    else if (a === 'openfirst') { const ring = view.rings.find((r) => r.id === sel); const s = ring && ([...ring.slots.filter(Boolean), ...ring.extra].find((x) => x.id === hover) || ring.slots.find(Boolean)); if (s) handlers.open(`#/m/${encodeURIComponent(star.id)}/${encodeURIComponent(s.id)}`); }
    else if (a === 'newcab') { const name = await handlers.ask('New cabinet name'); if (name) await act(async () => { const r = await A.makeCabinet(star.id, name); sel = r.id; mode = 'cabinet'; }); }
    else if (a === 'rename') { const ring = view.rings.find((r) => r.id === sel); const name = ring && await handlers.ask('Rename cabinet', ring.name); if (name) await act(() => A.renameCabinet(star.id, sel, name)); }
    else if (a === 'delete') {
      const ring = view.rings.find((r) => r.id === sel); if (!ring) return;
      if (t.dataset.sure !== '1') { t.dataset.sure = '1'; t.textContent = ring.used + ring.shelved ? `SURE? ${ring.used + ring.shelved} GO TO UNFILED` : 'SURE?'; return; }
      await act(async () => { await A.removeCabinet(star.id, sel); sel = UNFILED; });
    }
  }, on);
  host.addEventListener('change', async (e) => {
    const s = e.target.closest('[data-mv]'); if (!s || !s.value) return;
    const fromTray = s.querySelector('option')?.textContent === 'FILE INTO…' && s.value !== UNFILED; // 11.2: Ideas tray -> cabinet
    const title = (s.getAttribute('aria-label') || '').replace(/^File | into$/g, ''), cabName = s.selectedOptions[0]?.textContent || '';
    let ok = false;
    await act(async () => { await A.fileItem(star.id, s.dataset.mv, s.value === UNFILED ? null : s.value); ok = true; });
    if (ok && fromTray) import('../cutscene/cargo.js').then((m) => m.filed(title, cabName, star.id)).catch(() => {});
  }, on);
  host.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-form]'); if (!f) return;
    e.preventDefault();
    if (f.dataset.form === 'video') {
      const t = f.elements.t.value.trim(); f.elements.t.value = '';
      await act(async () => { const n = await A.newItem(star.id, sel, t); handlers.open(`#/m/${encodeURIComponent(star.id)}/${encodeURIComponent(n.id)}`); });
    } else if (f.dataset.form === 'stats') {
      const targets = plate._targets || [];
      const entries = [...new FormData(f).entries()].filter(([, v]) => String(v).trim() !== '');
      await act(async () => { await A.saveStats(entries.map(([k, v]) => { const [ti, metric] = k.split('|'); return { video: targets[+ti].key, metric, value: +v }; }), view.week); mode = 'shelf'; return `Saved ${entries.length} number${entries.length === 1 ? '' : 's'} for the week of ${view.week}.`; });
    }
  }, on);
  host.addEventListener('pointerover', (e) => {
    const r = e.target.closest('.pg-row[data-row]'); if (!r || r.dataset.row === hover || mode !== 'cabinet' || !names) return;
    hover = r.dataset.row;
    const ring = view.rings.find((x) => x.id === sel); const s = ring && [...ring.slots.filter(Boolean), ...ring.extra].find((x) => x.id === hover);
    const head = plate.querySelector('.pg-head'); if (head && s) head.innerHTML = circlesHtml(s.circles, names, s.id, true);
    plate.querySelectorAll('.pg-row').forEach((x) => x.classList.toggle('on', x === r));
  }, on);
  const ro = new ResizeObserver(() => drawScene()); ro.observe(scene);
  redraw();
  return { destroy() { ac.abort(); ro.disconnect(); host.innerHTML = ''; }, get sel() { return sel; }, get mode() { return mode; }, get msg() { return msg; } };
}
