// A star's own page (plan S4, 4.1-4.2; boards Y2 / WR1): cabinets drawn as rings of four arcs on distance rings round the centre
// star, a plate for the picked cabinet, the shelf (press the centre star), the Unfiled tray, a star switcher, and on YouTube the
// "this week" board and the weekly numbers. It draws into the sky's inside (js/stars/sky.js) and keeps no data of its own: it
// reads what js/stars/yt-view.js worked out and writes through js/stars/page-actions.js.
import { esc } from '../ui.js';
import { cardHtml, jpHtml } from '../shell.js';
import { SLOTS, STAGE_SETS, readyToPost, hasRoom } from './cabinets.js';
import { short, VIDEO_METRICS, CHANNEL_METRICS, TRACK, MONETISE, channelKey, placeholders } from './stats.js';
import * as A from './page-actions.js';
import { askNewCab, chName } from '../views/yt-forms.js';

const up = (s) => String(s || '').toUpperCase();
const SHORT_NAME = { LostInThoughtMindAdrift: 'Mind Adrift' }; // long channel names, shortened so a label fits on one line
const nice = (s) => up(SHORT_NAME[s] || String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2'));
export const COLOR = { youtube: '#e3102b', writing: '#6f7dff', business: '#ffbe0b', music: '#18c8ff' };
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

/* ---------- board Y2 pieces (YouTube): a cabinet as a disc of four arcs, the stage pips ---------- */
const STAR_PATH = 'M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z';
/** The conic-gradient of a cabinet disc: four arcs with small gaps; filled part in the star's colour (grey when stale). */
function discBg(ring) {
  return `conic-gradient(${ring.slots.map((s, i) => {
    const o = i * 90, a = o + 4, b = o + 86, base = s ? '#2a2a2a' : '#1c1c1c';
    if (!s || !s.fill) return `transparent ${o}deg ${a}deg,${base} ${a}deg ${b}deg,transparent ${b}deg ${o + 90}deg`;
    const f = (a + 82 * s.fill).toFixed(1);
    return `transparent ${o}deg ${a}deg,${s.stale ? '#8a8a8a' : 'var(--sc)'} ${a}deg ${f}deg,${base} ${f}deg ${b}deg,transparent ${b}deg ${o + 90}deg`;
  }).join(',')})`;
}
const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="#050505" stroke-width="2.4"></path></svg>';
/** The four stage pips of one video (board Y2: "EDIT · STAGE 3 OF 4"), clickable. */
function ytPips(s, names, starId = 'youtube') {
  if (!s) return `<div class="pg-circles ys-pips"><span class="ys-k">EMPTY SLOT</span>${names.map(() => '<button type="button" class="pg-c c0" disabled><i></i></button>').join('')}</div>`;
  const c = s.circles || [0, 0, 0, 0];
  const k = Math.min(4, (c.findIndex((x) => x !== 2) + 1) || 4);
  return `<div class="pg-circles is-live ys-pips" data-for="${esc(s.id)}"><span class="ys-k">${esc(starId === 'youtube' ? STAGE_NAME[s.stage] || 'IDEA' : starId === 'music' ? String(s.stage || 'idea').toUpperCase() : names[k - 1])} · STAGE ${starId === 'music' ? Math.max(1, ['idea', 'lyrics', 'demo', 'done'].indexOf(s.stage) + 1) : k} OF 4</span>${names.map((n, i) => `<button type="button" class="pg-c c${c[i]}" data-circle="${i}" aria-label="${esc(n)}: ${['not started', 'in progress', 'done'][c[i]]}" title="${esc(n)}"><i>${c[i] === 2 ? CHECK : ''}</i></button>`).join('')}${readyToPost(c) ? '<em class="pg-ready">READY</em>' : ''}</div>`;
}

/* What each cabinet star says on its page (boards Y2, WR1; Business has no board and borrows their look). */
const kfmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(n));
const BOARD = {
  youtube: {
    legend: 'EACH CABINET IS A RING OF FOUR SLOTS · FILL = SCRIPT WORDS / 1K · A VIDEO WITH NO SCRIPT KEEPS AN EMPTY ARC<br>A FINISHED VIDEO LEAVES THE RING AT ONCE (SHELF) · GREY + STALE TAG = UNTOUCHED 14 DAYS',
    hint: (v) => `CLICK THE STAR · THE SHELF · ${v.shelf.filter((x) => !x.scrapped).length} POSTED`, done: 'POSTED', newLabel: 'NEW VIDEO', tray: 'IDEAS TRAY',
    foot: 'CLOSER TO THE STAR = BETTER RECENT VIEWS (3+ POSTED). OPENING A CABINET SHOWS ITS FOLDERS.', side: true,
  },
  writing: {
    legend: 'EACH CABINET IS A RING OF FOUR SLOTS · FILL = WORDS / THE PROJECT GOAL (DEFAULT 1K)<br>A FINISHED ITEM LEAVES THE RING AT ONCE (SHELF) · GREY + STALE TAG = UNTOUCHED 14 DAYS',
    hint: (v) => `CLICK THE STAR · THE SHELF · ${v.shelf.length} FINISHED`, done: 'FINISHED', newLabel: 'NEW PROJECT', tray: 'UNFILED',
    foot: 'CLOSER TO THE STAR = MORE WORDS WRITTEN IN THE LAST 30 DAYS. JOURNAL LIVES IN LIFE (LOCKED), NOT HERE.', side: true,
  },
  music: {
    legend: 'EACH CABINET IS A RING OF FOUR SLOTS · FILL = SONG STAGE: IDEA 25 · LYRICS 50 · DEMO 75 · DONE 100<br>A FINISHED SONG LEAVES THE RING AT ONCE (SHELF) · GREY + STALE TAG = UNTOUCHED 14 DAYS',
    hint: (v) => `CLICK THE STAR · THE SHELF · ${v.shelf.length} DONE`, done: 'DONE', newLabel: 'NEW SONG', tray: 'UNFILED', unit: 'SONGS ',
    foot: 'MUSIC HAS NO VIEW COUNT, SO CLOSER = MOST RECENTLY WORKED ON.', side: true,
  },
  business: {
    legend: 'EACH CABINET IS A RING OF FOUR SLOTS · FILL = WORDS / 1K<br>A FINISHED ITEM LEAVES THE RING AT ONCE (SHELF) · GREY + STALE TAG = UNTOUCHED 14 DAYS',
    hint: (v) => `CLICK THE STAR · THE SHELF · ${v.shelf.length} DONE`, done: 'DONE', newLabel: 'NEW ITEM', tray: 'UNFILED',
    foot: 'OPENING A CABINET SHOWS ITS FOLDERS.', side: false,
  },
};
/** A one-time mode asked for from elsewhere (the YouTube room's ENTER THIS WEEK'S STATS): read once, then forgotten. */
function takeMode(starId) { try { const k = `pg:mode:${starId}`, m = sessionStorage.getItem(k); sessionStorage.removeItem(k); return m; } catch { return null; } }
const lastLabel = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'TODAY' : d === 1 ? 'YESTERDAY' : `${d} DAYS AGO`; };
/** A project's stage from its circles (Writing: IDEA, DRAFT 1, DRAFT 2, EDIT), or YouTube's own stage. */
const stageOf = (s, starId, names) => {
  if (starId === 'youtube') return STAGE_NAME[s.stage] || 'IDEA';
  if (starId === 'music') return String(s.stage || 'idea').toUpperCase();
  if (!names || !s.circles) return 'OPEN';
  const k = s.circles.findIndex((x) => x !== 2);
  return k < 0 ? 'DONE' : names[k];
};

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
  const B = BOARD[star.id] || BOARD.business; // every cabinet star now has the board look
  const hasSide = !!B.side;
  const itemBase = star.openInRoom ? `#/v/${encodeURIComponent(star.vault)}/` : `#/m/${encodeURIComponent(star.id)}/`; // songs open in the studio
  // Writing (boards WR2, WR3): a project opens its own page, a cabinet its own page
  const itemHref = (id) => (star.id === 'youtube' ? `#/v/youtube/${encodeURIComponent(id)}/video` : star.id === 'writing' ? `#/v/writing/${encodeURIComponent(id)}/project` : star.id === 'music' ? `#/v/music/${encodeURIComponent(id)}/song` : `${itemBase}${encodeURIComponent(id)}`); // boards WR3, MU3
  const rankOf = Object.fromEntries(view.rank.map((r) => [r.cab, r]));
  // nearest the star first: ranked cabinets, then the rest by what you touched last
  const order = [...view.rings].sort((a, b) => ((rankOf[a.id]?.rank ?? 99) - (rankOf[b.id]?.rank ?? 99)) || b.last - a.last);
  let sel = (ctx.sel && (ctx.sel === UNFILED || order.some((r) => r.id === ctx.sel))) ? ctx.sel : (order[0]?.id || UNFILED);
  let mode = ctx.mode || takeMode(star.id) || 'cabinet'; // 'cabinet' | 'shelf' | 'stats'
  let hover = null; // note id whose circles the plate shows
  let msg = ctx.msg || '';
  const ac = new AbortController(), on = { signal: ac.signal }; // listeners live on the host, which is reused: drop them with the page

  host.innerHTML = `<div class="pg is-board${hasSide ? '' : ' no-side'}" style="--sc:${color}">
    ${cardHtml({ star: star.id, title: star.name, cls: 'pg-top', meta: `Vaults // star Nº${star.num} · ${view.rings.length} cabinet${view.rings.length === 1 ? '' : 's'}`,
      actions: `<button type="button" class="pg-s pg-sky" data-act="sky" aria-label="The sky">◂ SKY</button><nav class="pg-sw" aria-label="Stars">${ctx.starsList.map((s) => `<button type="button" class="pg-s${s.id === star.id ? ' on' : ''}${s.id === 'life' ? ' dash' : ''}" data-fly="${esc(s.id)}"${s.id === star.id ? ' aria-current="page"' : ''}>${s.id === 'life' ? '▣ ' : ''}${esc(up(s.name))}</button>`).join('')}</nav>` })}
    ${jpHtml(star.id)}
    <div class="pg-main"><section class="pg-scene" aria-label="Cabinets"></section><aside class="pg-plate" aria-live="polite"></aside>${hasSide ? `<section class="pg-week" aria-label="${isYT ? 'This week' : 'Words written this week'}"></section>` : ''}</div>
  </div>`;
  const $ = (s) => host.querySelector(s);
  const scene = $('.pg-scene'), plate = $('.pg-plate');

  /* ---------- the scene: distance rings, the star, a ring of four arcs per cabinet ---------- */
  /* ---------- the YouTube scene (board Y2): the red star, four tilted orbits, cabinets as discs with their labels beside ---------- */
  const ORBITS = [[330, 130, -18, 'hi'], [500, 200, 12, ''], [660, 270, -8, ''], [780, 330, 20, 'dash']];
  function drawSceneYT() {
    const w = scene.clientWidth || 800, h = scene.clientHeight || 700, foot = 58;
    const cx = w / 2, cy = (h - foot) / 2 + 6;
    const k = Math.max(0.6, Math.min(w / 860, (h - foot) / 560, 1)); // the board's orbits are drawn for an 800 x 700 scene
    const S = Math.round(Math.max(58, Math.min(76, 76 * k)));
    const rings = ORBITS.map(([rw, rh, rot, c]) => ({ a: (rw / 2) * k, b: (rh / 2) * k, rot: (rot * Math.PI) / 180, c, rw: rw * k, rh: rh * k, deg: rot }));
    // places nothing may cover: the floating plate, the title over the star, the star, the legend, the button row
    const pr = plate.getBoundingClientRect(), sr = scene.getBoundingClientRect();
    const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
    const keepOut = [box(0, 0, 360, 44), box(cx - 130, cy - 130, cx + 130, cy - 60), box(cx - 64, cy - 64, cx + 64, cy + 64), box(0, h - foot, w, h)];
    if (pr.width && getComputedStyle(plate).position === 'absolute') keepOut.push(box(pr.left - sr.left - 10, pr.top - sr.top - 10, pr.right - sr.left + 10, pr.bottom - sr.top + 10));
    const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    const placed = []; // { x, y, disc, lab }
    const ringFor = (i) => (i === 0 ? 0 : i <= 2 ? 1 : i <= 5 ? 2 : 3);
    const pos = order.map((r, i) => {
      const o = rings[ringFor(i)];
      let best = null;
      for (let t = 0; t < 360; t += 6) {
        const th = (t * Math.PI) / 180, ex = o.a * Math.cos(th), ey = o.b * Math.sin(th);
        const x = cx + ex * Math.cos(o.rot) - ey * Math.sin(o.rot), y = cy + ex * Math.sin(o.rot) + ey * Math.cos(o.rot);
        const disc = box(x - S / 2 - 8, y - S / 2 - 8, x + S / 2 + 8, y + S / 2 + 8);
        const sides = x > cx + 40 ? ['right', 'below', 'left'] : x < cx - 40 ? ['left', 'below', 'right'] : ['below', 'right', 'left'];
        for (const side of sides) {
          const lab = side === 'right' ? box(x + S / 2 + 10, y - S / 2, x + S / 2 + 230, y - S / 2 + 46) : side === 'left' ? box(x - S / 2 - 230, y - S / 2, x - S / 2 - 10, y - S / 2 + 46) : box(x - 110, y + S / 2 + 10, x + 110, y + S / 2 + 62);
          if (lab.x0 < 4 || lab.x1 > w - 4 || disc.x0 < 0 || disc.x1 > w || disc.y0 < 0) continue;
          let bad = 0;
          for (const q of [...keepOut, ...placed.flatMap((p) => [p.disc, p.lab])]) { if (hit(disc, q)) bad += 3; if (hit(lab, q)) bad += 1; }
          const near = placed.length ? Math.min(...placed.map((p) => Math.hypot(p.x - x, p.y - y))) : 999;
          const score = bad * 1000 - Math.min(near, 400);
          if (!best || score < best.score) best = { x, y, side, disc, lab, score };
          break; // the first side that fits on screen is the one for this angle
        }
      }
      if (!best) best = { x: cx + o.a, y: cy, side: 'below', disc: box(0, 0, 0, 0), lab: box(0, 0, 0, 0) };
      placed.push(best);
      return { r, ...best };
    });
    scene.innerHTML = `${rings.map((o) => `<i class="ys-orb${o.c ? ` ${o.c}` : ''}" style="left:${cx}px;top:${cy}px;width:${o.rw}px;height:${o.rh}px;transform:translate(-50%,-50%) rotate(${o.deg}deg)"></i>`).join('')}
      <p class="ys-legend">${B.legend}</p>
      <span class="ys-title" style="left:${cx}px;top:${cy - 122 * Math.min(1, k)}px" aria-hidden="true">${esc(up(star.name))}</span>
      <span class="ys-hint" style="left:${cx}px;top:${cy - 76 * Math.min(1, k)}px">${esc(B.hint(view))}</span>
      <button type="button" class="pg-star ys-star${mode === 'shelf' ? ' on' : ''}" data-act="shelf" style="left:${cx - 56}px;top:${cy - 56}px" aria-label="The shelf: ${view.shelf.length} finished"><svg viewBox="0 0 120 120" aria-hidden="true"><path d="${STAR_PATH}"></path></svg></button>
      ${pos.map(({ r, x, y, side }) => {
    const rk = rankOf[r.id], port = isYT && !r.ranked;
    const dot = r.used ? `<i class="ys-dot" style="${r.stale ? 'background:#9a9a9a;opacity:.6' : `opacity:${rk?.rank === 1 ? 0.95 : rk?.rank ? 0.75 : 0.6}`}"></i>` : '';
    const tag = r.stale ? '<span class="mq-tg stale">STALE</span>' : r.over ? `<span class="mq-tg">+${r.over}</span>` : rk?.rank === 1 && rk.avg !== null && rk.avg !== undefined ? `<span class="mq-tg live" title="Nº1 nearest the star: recent average views">${short(rk.avg)}</span>` : rk?.rank === 1 && rk.words30 ? `<span class="mq-tg live" title="Nº1 nearest the star: words written in 30 days">${kfmt(rk.words30)} W</span>` : '';
    return `<button type="button" class="pg-cab ys-cab${r.id === sel && mode === 'cabinet' ? ' on' : ''}${port ? ' is-port' : ''}" data-cab="${esc(r.id)}" style="left:${(x - S / 2).toFixed(1)}px;top:${(y - S / 2).toFixed(1)}px;width:${S}px;height:${S}px" aria-label="${esc(nice(r.name))}, ${r.used} of ${SLOTS} in progress, ${r.shelved} ${B.done.toLowerCase()}">
        <span class="ys-disc" style="background:${discBg(r)}"><i class="ys-hole"></i>${dot}</span>
        <span class="ys-lab ${side}"><span class="pg-nm">${esc(nice(r.name))}</span><span class="pg-cs">${Math.min(r.used, SLOTS)} OF ${SLOTS} ${B.unit || ''}IN PROGRESS · ${port ? 'NO METRICS' : `${r.shelved} ${B.done}`}</span>${tag}</span></button>`;
  }).join('')}
      <div class="pg-foot"><button type="button" class="pg-add" data-act="newcab">+ NEW CABINET</button>
        <button type="button" class="pg-unf${sel === UNFILED && mode === 'cabinet' ? ' on' : ''}" data-cab="${UNFILED}"><b>${B.tray}</b><i>· ${view.unfiled.length}${isYT ? ' UNFILED' : ''}</i></button>
        <button type="button" class="pg-add pg-room" data-act="room">ROOM · ${isYT ? `${view.posted.length} POSTED` : `ALL NOTES · ${view.rings.reduce((a, r) => a + r.used + r.shelved, 0) + view.unfiled.length}`}</button>
        ${star.id === 'music' ? '<button type="button" class="pg-add pg-room" data-act="room">LIBRARY ▸</button><button type="button" class="pg-add pg-room" data-act="sounds">SOUND BANK · FOR VIDEOS ▸</button>' : ''}
        ${star.id === 'writing' ? `<button type="button" class="pg-add pg-room" data-act="inbox">INBOX · ${(view.inbox || []).length} VOICE NOTE${(view.inbox || []).length === 1 ? '' : 'S'}</button>` : ''}<span class="pg-k pg-foot-k">${B.foot}</span></div>`;
  }

  function drawScene() {
    return drawSceneYT(); // every cabinet star uses the board's scene now (the older flat rings below are no longer drawn)
    const top = isYT ? 34 : 0, foot = 52; // room for the legend (YouTube) and the row of buttons along the bottom
    const w = scene.clientWidth || 700, h = scene.clientHeight || 520, cx = w / 2, cy = top + (h - top - foot) / 2 + 10;
    const mx = Math.max(150, w / 2 - 96), my = Math.max(110, (h - top - foot) / 2 - 40);
    const size = Math.max(70, Math.min(104, Math.min(mx, my) / 3.6));
    const perRing = Math.max(2, Math.ceil(order.length / RING_R.length)), nRings = Math.min(RING_R.length, Math.max(1, Math.ceil(order.length / perRing)));
    const rad = (i) => (isYT ? 0.6 : 0.42) + ((isYT ? 0.4 : 0.58) * i) / Math.max(1, nRings - 1); // YouTube keeps the middle clear for its name
    const pos = order.map((r, k) => {
      const ri = Math.min(nRings - 1, Math.floor(k / perRing)), on = k % perRing;
      const th = (-120 + ri * 47 + on * (360 / perRing)) * (Math.PI / 180);
      return { r, x: cx + Math.cos(th) * mx * rad(ri), y: cy + Math.sin(th) * my * rad(ri) };
    });
    const ringsSvg = Array.from({ length: nRings }, (_, i) => `<ellipse cx="${cx}" cy="${cy}" rx="${mx * rad(i)}" ry="${my * rad(i)}" class="pg-dist"></ellipse>`).join('');
    scene.innerHTML = `<svg class="pg-rings" width="${w}" height="${h}" aria-hidden="true">${ringsSvg}</svg>
      <button type="button" class="pg-star${mode === 'shelf' ? ' on' : ''}" data-act="shelf" style="left:${cx - 40}px;top:${cy - 40}px" aria-label="The shelf: ${view.shelf.length} finished"><svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 0 C63 47 73 57 120 60 C73 63 63 73 60 120 C57 73 47 63 0 60 C47 57 57 47 60 0 Z"></path></svg></button>
      ${isYT ? `<span class="pg-sname" style="left:${cx}px;top:${cy - 74}px" aria-hidden="true">${esc(up(star.name))}</span>` : ''}
      ${isYT ? '' : `<span class="pg-hint" style="left:${cx}px;top:${cy + 50}px">CLICK THE STAR · THE SHELF · ${view.shelf.length}</span>`}
      ${isYT ? '<p class="pg-legend">EACH CABINET IS A RING OF FOUR SLOTS · FILL = SCRIPT WORDS / 1K<br>A FINISHED VIDEO LEAVES THE RING AT ONCE (SHELF) · GREY + STALE = UNTOUCHED 14 DAYS</p>' : ''}
      ${pos.map(({ r, x, y }) => {
    const rk = rankOf[r.id];
    return `<button type="button" class="pg-cab${r.id === sel && mode === 'cabinet' ? ' on' : ''}" data-cab="${esc(r.id)}" style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px" aria-label="${esc(r.name)}, ${r.used} of ${SLOTS} slots in use">
        ${ringSvg(r, size)}<span class="pg-nm">${esc(nice(r.name))}</span><span class="pg-cs">${Math.min(r.used, SLOTS)} OF ${SLOTS} IN PROGRESS · ${r.shelved} ${isYT ? 'POSTED' : 'DONE'}</span>${r.stale ? '<span class="pg-tag">STALE</span>' : r.over ? `<span class="pg-tag">+${r.over}</span>` : rk?.rank ? `<span class="pg-tag pg-rank">Nº${rk.rank}${rk.avg !== null && rk.avg !== undefined ? ` · ${short(rk.avg)}` : ''}</span>` : ''}</button>`;
  }).join('')}
      <div class="pg-foot"><button type="button" class="pg-add" data-act="newcab">+ NEW CABINET</button>
        <button type="button" class="pg-unf${sel === UNFILED && mode === 'cabinet' ? ' on' : ''}" data-cab="${UNFILED}"><b>${isYT ? 'IDEAS TRAY' : 'UNFILED'}</b><i>${isYT ? `· ${view.unfiled.length} UNFILED` : view.unfiled.length}</i></button>
        ${isYT ? `<button type="button" class="pg-add pg-room" data-act="room">ROOM · ${view.posted.length} POSTED</button><span class="pg-k pg-foot-k">CLICK THE STAR = THE SHELF (${view.shelf.length}) · CLOSER TO THE STAR = BETTER RECENT VIEWS (3+ POSTED)</span>` : ''}</div>`;
  }

  /* ---------- the plate ---------- */
  const rowHtml = (s, filedIn) => `<li class="pg-row${s.id === hover ? ' on' : ''}${s.stale ? ' is-stale' : ''}" data-row="${esc(s.id)}">
      <button type="button" class="pg-open" data-open="${esc(s.id)}"><b>${esc(s.title)}</b><small>${esc(STAGE_NAME[s.stage] || '')}${view.progress?.[s.id] ? ` · ${esc(view.progress[s.id])}` : s.words ? ` · ${s.words} W` : ''}${s.stale ? ' · STALE' : view.progress?.[s.id] ? '' : ` · ${ago(s.last)}`}</small></button>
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
    if (B) {
      const port = isYT && !ring.ranked, room = hasRoom(ring);
      const free = Math.max(0, SLOTS - rows.length);
      plate.innerHTML = `<div class="pg-card ys-card">
        <div class="ys-k ys-selk">SELECTED · ${esc(up(star.name))}</div>
        <div class="ys-pipwrap">${names ? ytPips(shown, names, star.id) : ''}</div>
        <div class="ys-big"><span class="ys-disc big" style="background:${discBg(ring)}"><i class="ys-hole"></i><span class="ys-dn"><b>${Math.min(ring.used, SLOTS)}/${SLOTS}</b><small>SLOTS</small></span></span></div>
        <div class="ys-info"><div class="ys-head">${isYT ? `<a class="ys-name" href="#/v/youtube/cabinet/${encodeURIComponent(ring.id)}" title="The cabinet's page">${esc(nice(ring.name))}</a>` : `<b class="ys-name">${esc(nice(ring.name))}</b>`}
            ${isYT ? `<span class="ys-sub">DEFAULT CHANNEL · ${esc(chName(ring.channel))}</span>` : ''}
            <span class="ys-sub">${Math.min(ring.used, SLOTS)} OF ${SLOTS} ${B.unit || ''}IN PROGRESS · ${port ? 'PORTFOLIO · NO METRICS' : `${ring.shelved} ${B.done}`}${ring.over ? ` · ${ring.over} OVER` : ''}</span>
            ${star.id === 'music' && ring.last ? `<span class="ys-sub">LAST WORKED ON · ${esc(lastLabel(ring.last))}${rk?.rank ? ` · Nº${rk.rank} NEAREST THE STAR` : ''}</span>` : ''}
            ${rk?.words30 ? `<span class="ys-sub">${kfmt(rk.words30)} WORDS IN 30 D${rk.rank ? ` · Nº${rk.rank} NEAREST THE STAR` : ''}</span>` : ''}
            ${rk?.avg !== null && rk?.avg !== undefined ? `<span class="ys-sub">RECENT AVG ${short(rk.avg)} VIEWS${rk.rank ? ` · Nº${rk.rank} NEAREST THE STAR` : ''}</span>` : isYT && !port && rk && rk.count < 3 ? `<span class="ys-sub">RANKED AFTER 3 POSTED (${rk.count})</span>` : ''}</div>
          <div class="ys-k">WHAT IS INSIDE</div>
          <ul class="pg-list ys-list">${rows.map((x) => `<li class="pg-row ys-row${x.id === hover ? ' on' : ''}${x.stale ? ' is-stale' : ''}" data-row="${esc(x.id)}"><button type="button" class="pg-open" data-open="${esc(x.id)}"><b>${esc(x.title)}</b><em>${esc(stageOf(x, star.id, names))}</em><small>${esc(view.progress?.[x.id] || `${kfmt(x.words)} / ${kfmt(x.goal || 1000)}${isYT ? '' : ' WORDS'}`)}${x.stale ? ' · STALE' : ''}</small></button>
              <select class="pg-mv" data-mv="${esc(x.id)}" aria-label="Move ${esc(x.title)}"><option value="">MOVE…</option>${view.cabs.filter((c) => c.id !== sel).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="${UNFILED}">UNFILED</option></select></li>`).join('')}
            ${room ? `<li class="pg-slot ys-slot"><form class="pg-new" data-form="video"><input name="t" maxlength="120" placeholder="+ ${B.newLabel}" aria-label="New title, then Enter" autocomplete="off"><em>SLOT ${rows.length + 1}</em></form></li>` : ''}
            ${Array.from({ length: Math.max(0, free - 1) }, (_, i) => `<li class="pg-slot ys-slot"><button type="button" data-act="slotnew"><b>+ ${B.newLabel}</b><em>SLOT ${rows.length + i + 2}</em></button></li>`).join('')}</ul>
          ${room ? '' : `<p class="pg-full">FULL · ${SLOTS} IN PROGRESS. FINISH OR MOVE ONE TO ADD MORE.</p>`}
          ${msg ? `<p class="pg-msg">${esc(msg)}</p>` : ''}</div>
        <div class="ys-acts"><button type="button" class="ys-btn" data-act="openfirst" ${shown || star.id === 'writing' || star.id === 'music' ? '' : 'disabled'}>OPEN CABINET</button>${isYT ? '<button type="button" class="ys-mini" data-act="cabpage">CABINET PAGE ▸</button>' : ''}<button type="button" class="ys-mini" data-act="rename">RENAME</button><button type="button" class="ys-mini" data-act="delete">DELETE</button></div>
      </div>`;
      return;
    }
    plate.innerHTML = `<div class="pg-card">
      <div class="pg-head">${names ? circlesHtml(shown?.circles, names, shown?.id, !!shown) : ''}</div>
      <div class="pg-big">${ringSvg(ring, 120, false)}<div><div class="pg-name">${esc(nice(ring.name))}</div>
        <div class="pg-sub">${ring.used} OF ${SLOTS} SLOTS${ring.over ? ` · ${ring.over} OVER` : ''}</div>
        <div class="pg-sub">${ring.stale ? `${ring.stale} STALE · ` : ''}${ring.shelved} ${isYT ? 'POSTED' : 'ON THE SHELF'}${rk?.rank ? ` · Nº${rk.rank} NEAREST THE STAR` : rk && rk.count < 3 && isYT ? ` · RANKED AFTER 3 POSTED (${rk.count})` : ''}</div>
        ${isYT && rk?.avg !== null && rk?.avg !== undefined ? `<div class="pg-sub">RECENT AVG ${short(rk.avg)} VIEWS</div>` : ''}</div></div>
      <div class="pg-k">WHAT IS INSIDE</div>
      <ul class="pg-list">${rows.map((s) => rowHtml(s, false)).join('')}${Array.from({ length: Math.max(0, SLOTS - rows.length) }, (_, i) => `<li class="pg-slot"><button type="button" data-act="slotnew">+ ${isYT ? 'NEW VIDEO' : 'NEW ITEM'}</button><small>SLOT ${rows.length + i + 1}</small></li>`).join('')}</ul>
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

  /* ---------- this week (YouTube; board Y2: one lane, placed for you) ---------- */
  let dateMode = null; // 'move' | 'plan' while the post-date form is open
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const md = (d) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}`;
  const DN = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  /* ---------- Writing (board WR1): words written this week, the voice-note inbox ---------- */
  let wordGoal = 500;
  if (star.id === 'writing') A.getWordGoal().then((g) => { wordGoal = g; drawWeek(); }).catch(() => {});
  function drawWords(el) {
    const W = view.words || { week: [], lastWeek: 0, total: 0 };
    if (!W.week.length) { el.innerHTML = ''; return; }
    const days = W.week.map((d) => d.day);
    const range = days[0].slice(0, 7) === days[6].slice(0, 7) ? `${md(days[0])} – ${Number(days[6].slice(8))}` : `${md(days[0])} – ${md(days[6])}`;
    const max = Math.max(wordGoal / 0.77, ...W.week.map((d) => d.words), 1), H = 130;
    const worked = W.week.filter((d) => d.words > 0).length, hit = W.week.filter((d) => d.words >= wordGoal).length;
    const items = view.inbox || [];
    const title = (t) => { const w = String(t || '').trim().split(/\s+/).filter(Boolean); return w.length ? w.slice(0, 6).join(' ') + (w.length > 6 ? '…' : '') : 'Voice note'; };
    el.innerHTML = `<div class="pg-wk-h"><div><div class="pg-k">THIS WEEK · ${esc(range)}</div><b class="pg-wk-t">WORDS WRITTEN</b></div><button type="button" class="pg-wk-tag wr-goalbtn" data-act="goal">DAILY GOAL ${wordGoal.toLocaleString('en-US')} · YOURS TO CHANGE</button></div>
      <div class="wr-bars" role="img" aria-label="Words written each day this week; the dashed line is the daily goal"><i class="wr-goal" style="top:${(6 + H - (wordGoal / max) * H).toFixed(1)}px"></i>
        ${W.week.map((d, i) => `<div class="wr-day${d.today ? ' today' : ''}"><div class="wr-col"><i style="height:${((d.words / max) * H).toFixed(1)}px"></i></div><span class="pg-k">${DN[i]}</span><small>${d.words ? kfmt(d.words) : ''}</small></div>`).join('')}</div>
      <div class="wr-row"><span>THIS WEEK</span><b>${W.total.toLocaleString('en-US')} WORDS${worked ? ` · ${hit} OF ${worked} GOAL DAY${worked === 1 ? '' : 'S'} HIT` : ''}</b></div>
      <div class="wr-row"><span>LAST WEEK</span><b>${W.lastWeek.toLocaleString('en-US')} WORDS</b></div>
      <p class="pg-k wr-note">NO STREAK COUNTER. EMPTY DAYS ARE EMPTY, NOT RED. REST DAYS DON'T COUNT AGAINST YOU.</p>
      <div class="wr-inbox" tabindex="-1"><div class="wr-ih"><span class="pg-k">INBOX · VOICE NOTES FROM THE PHONE</span><span class="wr-chip">${items.length} UNFILED</span></div>
        ${items.slice(0, 6).map((it) => `<div class="wr-row wr-in"><span title="${esc(it.text)}">${esc(up(title(it.text)))}${it.via === 'voice' ? ' · VOICE' : ''}</span><select class="wr-file" data-inbox="${esc(it.id)}" aria-label="File this note"><option value="">FILE INTO ▾</option>${view.cabs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="__yt">YOUTUBE IDEAS TRAY</option></select></div>`).join('') || '<p class="pg-note">Nothing waiting. Voice notes and quick notes from the phone land here.</p>'}
        ${items.length > 6 ? `<p class="pg-note">${items.length - 6} more after these.</p>` : ''}
        <p class="pg-k wr-note">THE TEXT IS WRITTEN OUT FOR YOU. FILE INTO A CABINET (A NEW PROJECT THERE), OR SEND IT TO THE YOUTUBE IDEAS TRAY.</p></div>
      <div class="pg-btns pg-wk-acts"><button type="button" class="pg-b" data-act="watch">START STOPWATCH · WRITING</button><button type="button" class="pg-b dash" data-act="newnote">+ NEW NOTE</button></div>
      <div class="pg-prio"><span class="pg-k">PRIORITY</span>${view.priority ? `<button type="button" class="pg-it" data-open="${esc(view.priority.id)}">${esc(view.priority.text)}</button>` : '<span class="pg-note">Nothing open. Start a project in a cabinet.</span>'}</div>`;
  }

  /* ---------- Music (board MU1): studio time this week, songs moved a stage, hummed ideas ---------- */
  function drawStudio(el) {
    const S = view.studio || { week: [], total: 0 };
    if (!S.week.length) { el.innerHTML = ''; return; }
    const days = S.week.map((d) => d.day);
    const range = days[0].slice(0, 7) === days[6].slice(0, 7) ? `${md(days[0])} – ${Number(days[6].slice(8))}` : `${md(days[0])} – ${md(days[6])}`;
    const max = Math.max(60, ...S.week.map((d) => d.min)), H = 130;
    const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} H ${String(m % 60).padStart(2, '0')}` : `${m} MIN`);
    const moved = view.moved || [], items = view.inbox || [];
    el.innerHTML = `<div class="pg-wk-h"><div><div class="pg-k">THIS WEEK · ${esc(range)}</div><b class="pg-wk-t">STUDIO TIME</b></div><span class="pg-wk-tag">NO DAILY GOAL · OPTIONAL</span></div>
      <div class="wr-bars" role="img" aria-label="Minutes in the studio each day this week">
        ${S.week.map((d, i) => `<div class="wr-day${d.today ? ' today' : ''}"><div class="wr-col"><i style="height:${((d.min / max) * H).toFixed(1)}px"></i></div><span class="pg-k">${DN[i]}</span><small>${d.min ? esc(hm(d.min)) : ''}</small></div>`).join('')}</div>
      <div class="wr-row"><span>THIS WEEK</span><b>${S.total ? `${esc(hm(S.total))} IN THE STUDIO` : 'NO STUDIO TIME YET'}</b></div>
      <div class="wr-row"><span>SONGS MOVED A STAGE</span><b>${moved.length}${moved.length ? ` · ${moved.slice(-2).map((m) => `${esc(up(m.title))} → ${esc(m.to)}`).join(', ')}` : ''}</b></div>
      <div class="wr-inbox" tabindex="-1"><div class="wr-ih"><span class="pg-k">PHONE · HUMMED IDEAS</span><span class="wr-chip">${items.length} UNFILED</span></div>
        ${items.slice(0, 6).map((it) => `<div class="wr-row wr-in"><span>${esc(new Date(it.at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).toUpperCase())} · HUMMED CLIP</span><select class="wr-file" data-inbox="${esc(it.id)}" aria-label="File this clip"><option value="">FILE INTO ▾</option>${view.cabs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>`).join('') || '<p class="pg-note">Nothing waiting. Hum into the phone and the clip lands here.</p>'}
        <p class="pg-k wr-note">FILE A CLIP AS A NEW SONG (STAGE IDEA). IT KEEPS THE AUDIO; NO TRANSCRIPTION FOR HUMMING.</p></div>
      <div class="pg-btns pg-wk-acts"><button type="button" class="pg-b" data-act="watchstudio">START STOPWATCH · STUDIO</button><button type="button" class="pg-b dash" data-act="slotnew">+ NEW SONG</button></div>
      <div class="pg-prio"><span class="pg-k">PRIORITY</span>${view.priority ? `<button type="button" class="pg-it" data-open="${esc(view.priority.id)}">${esc(view.priority.text)}</button>` : '<span class="pg-note">No song in progress. Start one in a cabinet.</span>'}</div>`;
  }

  function drawWeek() {
    const el = $('.pg-week'); if (!el) return;
    if (star.id === 'music') return drawStudio(el);
    if (!isYT) return drawWords(el);
    const days = view.lanes?.days?.length ? view.lanes.days : view.board.map((d) => d.day);
    if (!days.length) { el.innerHTML = ''; return; }
    const over = new Set(view.over);
    const range = days[0].slice(0, 7) === days[6].slice(0, 7) ? `${md(days[0])} – ${Number(days[6].slice(8))}` : `${md(days[0])} – ${md(days[6])}`;
    const today = days.find((d) => view.board.find((b) => b.day === d)?.today);
    const head = `<span></span>${days.map((d, i) => `<span class="pg-ln-d${d === today ? ' today' : ''}${over.has(d) ? ' over' : ''}">${DN[i]} ${Number(d.slice(8))}</span>`).join('')}`;
    let r = 1;
    const cell = (b, row, extra = '') => `<div class="pg-blk k-${b.kind}" style="grid-row:${row};grid-column:${b.from + 2} / ${b.to + 3}"${extra}>${esc(b.label)}</div>`;
    const lanes = (view.lanes?.rows || []).map((ln) => { r += 1; return `<button type="button" class="pg-it pg-lane" data-open="${esc(ln.id)}" style="grid-row:${r}" title="${esc(ln.title)}"><b>${esc(up(ln.title))}</b><small>${esc(nice(ln.cab || ''))}</small></button>${ln.blocks.map((b) => cell(b, r)).join('')}`; }).join('');
    const waiting = (view.toPlan || []).filter((v) => view.items.find((i) => i.id === v.id)?.stage !== 'idea').slice(0, 3).map((v) => { r += 1; return `<button type="button" class="pg-it pg-lane" data-open="${esc(v.id)}" style="grid-row:${r}"><b>${esc(up(v.title))}</b><small>NO DATE</small></button><button type="button" class="pg-blk k-hatch" style="grid-row:${r};grid-column:2 / 8" data-plan="${esc(v.id)}">NO POST DATE · PLAN IT</button>`; }).join('');
    r += 1;
    const sideDays = new Set((view.sides || []).map((x) => x.day));
    const admin = `<span class="pg-lane pg-lane-k" style="grid-row:${r}">ADMIN</span>${days.slice(0, 6).map((d, i) => (sideDays.has(d) ? cell({ from: i, to: i, kind: 'side', label: 'SIDE QUEST' }, r) : i === 5 ? cell({ from: 5, to: 5, kind: 'stats', label: 'STATS' }, r) : '')).join('')}${cell({ from: 6, to: 6, kind: 'rest', label: 'REST' }, r)}`;
    const L = view.load || { booked: 0, side: 0, open: 6, of: 6 };
    const overTxt = view.over.length ? ` ${view.over.map((d) => DN[(new Date(`${d}T12:00:00`).getDay() + 6) % 7]).join(', ')} ASK${view.over.length === 1 ? 'S' : ''} MORE THAN ONE LANE HOLDS. MOVE A POST DATE TO MAKE ROOM.` : '';
    const debt = [
      ...view.catchups.map((c) => `<button type="button" class="pg-blk k-debt" data-open="${esc(c.id)}">CATCH-UP · ${esc(up(c.title))} (${c.late} DAY${c.late === 1 ? '' : 'S'} PAST) · NEXT FREE ${esc(md(c.on))}</button>`),
      ...view.behind.map((b) => `<button type="button" class="pg-blk k-debt" data-open="${esc(b.id)}">${esc(up(b.title))} · ${b.late} DAY${b.late === 1 ? '' : 'S'} BEHIND ON THE ${esc(up(b.stage))}</button>`),
      ...(view.sides || []).map((x) => `<span class="pg-blk k-side">${DN[(new Date(`${x.day}T12:00:00`).getDay() + 6) % 7]} · ${esc(up(x.title))} (SIDE QUEST)</span>`),
    ];
    const list = dateMode === 'move' ? view.dated : dateMode === 'plan' ? view.toPlan : [];
    const form = dateMode ? `<form class="pg-date" data-form="date"><label><span class="pg-k">${dateMode === 'move' ? 'MOVE WHICH VIDEO' : 'PLAN WHICH VIDEO'}</span><select name="id">${list.map((v) => `<option value="${esc(v.id)}"${v.id === plate._planId ? ' selected' : ''}>${esc(v.title)}${v.postDate ? ` · ${esc(md(v.postDate))}` : ''}</option>`).join('')}</select></label>
        <label><span class="pg-k">POST DATE</span><input type="date" name="d" required value="${esc(list.find((v) => v.id === plate._planId)?.postDate || list[0]?.postDate || '')}"></label>
        <div class="pg-btns"><button type="submit" class="pg-b main">SAVE</button><button type="button" class="pg-b" data-act="dateoff">CANCEL</button></div></form>` : '';
    el.innerHTML = `<div class="pg-wk-h"><div><div class="pg-k">THIS WEEK · ${esc(range)}</div><b class="pg-wk-t">ONE LANE, PLACED FOR YOU</b></div><span class="pg-wk-tag">YOU CANNOT MULTITASK</span></div>
      ${view.statsDay ? '<button type="button" class="pg-it pg-statsday" data-act="stats"><em>SATURDAY</em> ENTER THIS WEEK\'S NUMBERS</button>' : ''}
      <div class="pg-lanes">${head}${lanes}${waiting}${admin}</div>
      ${lanes || waiting ? '' : '<p class="pg-note">Nothing planned this week. + PLAN A VIDEO gives a video its post date; the plan works back from it.</p>'}
      <div class="pg-capc"><div class="pg-k">CAPACITY CHECK</div>
        <div class="pg-capbar" role="img" aria-label="${L.booked} of ${L.of} days booked"><i style="flex:${Math.min(L.booked, L.of)}"></i><i class="sq" style="flex:${Math.min(L.side, L.of)}"></i><i class="open" style="flex:${L.open}"></i></div>
        <p class="${view.over.length ? 'pg-warn-t' : ''}">${L.booked} DAY${L.booked === 1 ? '' : 'S'} OF WORK BOOKED · ${L.open} OPEN OF ${L.of}${L.side ? ` · ${L.side} TO SIDE QUESTS` : ''}.${overTxt}${view.unplanned ? ` ${view.unplanned} VIDEO${view.unplanned === 1 ? '' : 'S'} IN PROGRESS HAVE NO POST DATE.` : ''}</p></div>
      <div class="pg-debt"><div class="pg-k">DEBT AND SIDE QUESTS</div><div class="pg-debt-l">${debt.join('') || '<span class="pg-note">None this week.</span>'}</div></div>
      ${form}
      <div class="pg-btns pg-wk-acts"><button type="button" class="pg-b" data-act="movedate" ${view.dated?.length ? '' : 'disabled'}>MOVE A POST DATE</button><button type="button" class="pg-b dash" data-act="plandate" ${view.toPlan?.length ? '' : 'disabled'}>+ PLAN A VIDEO</button></div>
      <div class="pg-prio"><span class="pg-k">PRIORITY</span>${view.priority ? `<button type="button" class="pg-it" data-open="${esc(view.priority.id)}">${esc(view.priority.text)}</button>` : '<span class="pg-note">Nothing is due. Pick something up.</span>'}</div>`;
  }

  /* ---------- events ---------- */
  const redraw = () => { drawPlate(); drawWeek(); drawScene(); }; // the plate first: the YouTube scene keeps its cabinets clear of it
  const act = async (fn) => { try { msg = (await fn()) || ''; } catch (e) { msg = e.message || 'That did not work.'; } handlers.remember?.({ sel, mode, msg }); handlers.refresh?.(); redraw(); };
  host.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.fly) { handlers.fly(t.dataset.fly); return; }
    if (t.dataset.cab) { sel = t.dataset.cab; mode = 'cabinet'; hover = null; msg = ''; redraw(); return; }
    if (t.dataset.plan) { dateMode = 'plan'; plate._planId = t.dataset.plan; drawWeek(); $('.pg-date input')?.focus(); return; }
    if (t.dataset.open) { handlers.open(itemHref(t.dataset.open)); return; }
    if (t.dataset.circle !== undefined) {
      const id = t.closest('.pg-circles').dataset.for; if (!id) return;
      await act(() => A.cycleCircle(star.id, id, +t.dataset.circle)); return;
    }
    const a = t.dataset.act;
    if (a === 'sky') handlers.sky();
    else if (a === 'room') handlers.open(`#/v/${star.vault}`);
    else if (a === 'inbox') { const ib = $('.wr-inbox'); ib?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); ib?.focus({ preventScroll: true }); }
    else if (a === 'goal') { const v = await handlers.ask('Daily word goal', String(wordGoal)); if (v) await act(async () => { const m = await A.setWordGoal(v); wordGoal = await A.getWordGoal(); return m; }); }
    else if (a === 'watchstudio') { try { const w = await import('../watch-run.js'); await w.start('other', 'Studio'); msg = 'Stopwatch running · Studio.'; } catch (err) { msg = err.message || 'Could not start the stopwatch.'; } drawPlate(); }
    else if (a === 'watch') { try { const w = await import('../watch-run.js'); await w.start('script', 'Writing'); msg = 'Stopwatch running · Writing.'; } catch (err) { msg = err.message || 'Could not start the stopwatch.'; } drawPlate(); }
    else if (a === 'newnote') { await act(async () => { const n = await A.newItem(star.id, null, ''); handlers.open(`#/v/${star.vault}/${n.id}`); }); }
    else if (a === 'slotnew') $('.pg-new input')?.focus();
    else if (a === 'movedate' || a === 'plandate') { dateMode = a === 'movedate' ? 'move' : 'plan'; plate._planId = null; drawWeek(); $('.pg-date select')?.focus(); }
    else if (a === 'dateoff') { dateMode = null; drawWeek(); }
    else if (a === 'shelf') { mode = mode === 'shelf' ? 'cabinet' : 'shelf'; msg = ''; redraw(); }
    else if (a === 'back') { mode = 'cabinet'; redraw(); }
    else if (a === 'stats') { mode = 'stats'; redraw(); }
    else if (a === 'openfirst' && (star.id === 'writing' || star.id === 'music')) { if (sel) handlers.open(`#/v/${star.id}/cabinet/${encodeURIComponent(sel)}`); }
    else if (a === 'sounds') handlers.open('#/v/music/sounds');
    else if (a === 'openfirst') { const ring = view.rings.find((r) => r.id === sel); const s = ring && ([...ring.slots.filter(Boolean), ...ring.extra].find((x) => x.id === hover) || ring.slots.find(Boolean)); if (s) handlers.open(`${itemBase}${encodeURIComponent(s.id)}`); }
    else if (a === 'newcab' && isYT) { const v = await askNewCab(); if (v) await act(async () => { const r = await A.makeCabinet(star.id, v.name, { channel: v.channel, rank: v.rank }); sel = r.id; mode = 'cabinet'; }); }
    else if (a === 'newcab') { const name = await handlers.ask('New cabinet name'); if (name) await act(async () => { const r = await A.makeCabinet(star.id, name); sel = r.id; mode = 'cabinet'; }); }
    else if (a === 'cabpage') handlers.open(sel === UNFILED ? '#/v/youtube/tray' : `#/v/youtube/cabinet/${encodeURIComponent(sel)}`);
    else if (a === 'rename') { const ring = view.rings.find((r) => r.id === sel); const name = ring && await handlers.ask('Rename cabinet', ring.name); if (name) await act(() => A.renameCabinet(star.id, sel, name)); }
    else if (a === 'delete') {
      const ring = view.rings.find((r) => r.id === sel); if (!ring) return;
      if (t.dataset.sure !== '1') { t.dataset.sure = '1'; t.textContent = ring.used + ring.shelved ? `SURE? ${ring.used + ring.shelved} GO TO UNFILED` : 'SURE?'; return; }
      await act(async () => { await A.removeCabinet(star.id, sel); sel = UNFILED; });
    }
  }, on);
  host.addEventListener('change', async (e) => {
    const inb = e.target.closest('[data-inbox]');
    if (inb && inb.value) {
      const it = (view.inbox || []).find((x) => x.id === inb.dataset.inbox); if (!it) return;
      const to = inb.value, cabName = inb.selectedOptions[0]?.textContent || '';
      let ok = false;
      await act(async () => { const m = to === '__yt' ? await A.inboxToYouTube(it) : await A.fileInbox(star.id, it, to); ok = true; return m; });
      if (ok) import('../cutscene/cargo.js').then((m) => (to === '__yt' ? m.moved(it.text, 'youtube') : m.filed(it.text, cabName, star.id))).catch(() => {});
      return;
    }
    const pick = e.target.closest('.pg-date select');
    if (pick) { const v = [...(view.dated || []), ...(view.toPlan || [])].find((x) => x.id === pick.value); const inp = $('.pg-date input'); if (inp) inp.value = v?.postDate || ''; return; }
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
      await act(async () => { const n = await A.newItem(star.id, sel, t); handlers.open(itemHref(n.id)); });
    } else if (f.dataset.form === 'date') {
      const id = f.elements.id.value, d = f.elements.d.value;
      await act(async () => { const m = await A.setPostDate(id, d); dateMode = null; return m; });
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
    const head = plate.querySelector('.ys-pipwrap'); if (head && s) head.innerHTML = ytPips(s, names, star.id);
    plate.querySelectorAll('.pg-row').forEach((x) => x.classList.toggle('on', x === r));
  }, on);
  const ro = new ResizeObserver(() => drawScene()); ro.observe(scene);
  redraw();
  return { destroy() { ac.abort(); ro.disconnect(); host.innerHTML = ''; }, get sel() { return sel; }, get mode() { return mode; }, get msg() { return msg; } };
}
