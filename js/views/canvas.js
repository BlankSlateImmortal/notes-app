// Writing canvas (mockup W2, plan 1.5): one canvas = one note in Writing (meta.kind 'canvas'). Cards, frames, groups and arrows
// live in note.meta.canvas as plain JSON, so sync, search and moving notes need nothing new.
//   cards: { id, type, x, y, w, h, ... }  type = text | sticky | check | note | image | frame | group
//     text/sticky: text (+ color) · check: title, items [{ t, done }] · note: noteId · image: blob (+ pixel)
//     frame (storyboard): blob, shot, secs, line (+ pixel) · group: title (cards inside move with it)
//   edges: { id, from, to }
//   view: { x, y, z } where the canvas was left
// Pictures are the note's own attachments (the blobs store), so they sync like note images. PLAY runs the frames as an animatic;
// SEND TO YOUTUBE makes a video idea whose script lists the frames as beats.
import { saveNote, addBlob, nextName, blobURL, allNotes, getNote, listVaults, holdsNotes, createNote, uid } from '../store.js';
import { esc, $, pickFile, toast, debounce } from '../ui.js';

const SIZE = { text: [220, 120], sticky: [180, 160], check: [220, 170], note: [240, 130], image: [240, 170], frame: [260, 236], group: [640, 380] };
const STICKY = { butter: '#efe3a8', peach: '#f6c9b8', mint: '#cfe3d3', paper: '#f4f5fa' };
const SHOTS = ['WIDE', 'MEDIUM', 'CLOSE', 'EXTREME CLOSE', 'OVER SHOULDER', 'POV', 'INSERT'];
const TOOLS = [
  ['select', 'SELECT', 'Select and move'], ['text', 'TEXT', 'Add a text card'], ['sticky', 'STICKY', 'Add a sticky note'],
  ['check', 'LIST', 'Add a checklist'], ['note', 'NOTE', 'Add a card for one of your notes'], ['image', 'IMAGE', 'Add a picture'],
  ['frame', 'FRAME', 'Add a storyboard frame'], ['group', 'GROUP', 'Add a group (cards inside move with it)'], ['link', 'ARROW', 'Draw an arrow: tap one card, then another'],
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function canvasText(c) {
  return (c?.cards || []).map((k) => [k.text, k.title, k.line, k.shot, ...(k.items || []).map((i) => i.t)].filter(Boolean).join(' ')).join('\n');
}

/** Frames in play order: by group (left to right), then left to right, then top to bottom. */
export function frameOrder(c) {
  const cards = c?.cards || [];
  const groups = cards.filter((k) => k.type === 'group');
  const groupOf = (f) => groups.find((g) => f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h);
  return cards.filter((k) => k.type === 'frame').map((f) => ({ f, g: groupOf(f) }))
    .sort((a, b) => ((a.g?.x ?? a.f.x) - (b.g?.x ?? b.f.x)) || (a.f.x - b.f.x) || (a.f.y - b.f.y)).map((o) => o.f);
}

/** The side of each card an arrow leaves and enters, from where the cards sit relative to each other. */
export function route(a, b) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  if (Math.abs(dx) * (a.h + b.h) >= Math.abs(dy) * (a.w + b.w)) {
    const s = Math.sign(dx) || 1;
    return { x1: ac.x + s * a.w / 2, y1: ac.y, x2: bc.x - s * b.w / 2, y2: bc.y, h: true, s };
  }
  const s = Math.sign(dy) || 1;
  return { x1: ac.x, y1: ac.y + s * a.h / 2, x2: bc.x, y2: bc.y - s * b.h / 2, h: false, s };
}

export function mountCanvas(host, note, { onStatus = () => {}, onOpenNote = () => {}, vaultId } = {}) {
  note.meta = note.meta || {};
  const c = note.meta.canvas = { cards: [], edges: [], view: { x: 40, y: 40, z: 1 }, ...(note.meta.canvas || {}) };
  c.view = { x: 40, y: 40, z: 1, ...c.view };
  let tool = 'select';
  let sel = null;          // selected card id or 'e:<edge id>'
  let linkFrom = null;     // first card of an arrow being drawn
  let player = null;
  const urls = new Map();  // blob id -> url (or pixelated data url)

  host.innerHTML = `
    <div class="cv">
      <div class="cv-tools" role="toolbar" aria-label="Canvas tools">${TOOLS.map(([id, label, title]) => `<button type="button" data-tool="${id}" title="${title}" aria-pressed="${id === tool}">${label}</button>`).join('')}
        <span class="cv-sep"></span>
        <button type="button" data-cv="zout" aria-label="Zoom out">−</button><span class="cv-z" aria-live="polite"></span><button type="button" data-cv="zin" aria-label="Zoom in">+</button>
        <button type="button" data-cv="fit">FIT</button>
        <button type="button" data-cv="del" disabled>DEL</button>
        <span class="cv-sep"></span>
        <button type="button" data-cv="play" class="is-dark">▶ PLAY</button>
        <button type="button" data-cv="yt">→ YOUTUBE</button>
      </div>
      <div class="cv-port" tabindex="0" aria-label="Canvas. Drag empty space to pan, scroll or pinch to zoom, double-click to add a text card.">
        <div class="cv-world"><svg class="cv-edges" aria-hidden="true"><defs><marker id="cv-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="#111"></path></marker></defs><g></g></svg></div>
        <div class="cv-hint" hidden></div>
        <canvas class="cv-mini" width="150" height="96" aria-label="Minimap: tap to jump there"></canvas>
      </div>
    </div>`;
  const port = $('.cv-port', host);
  const world = $('.cv-world', host);
  const edgesG = $('.cv-edges g', host);
  const hint = $('.cv-hint', host);
  const mini = $('.cv-mini', host);

  const save = debounce(async () => { note.text = canvasText(c); await saveNote(note); onStatus('SAVED'); }, 600);
  const changed = () => { onStatus('SAVING…'); save(); drawEdges(); drawMini(); };
  const card = (id) => c.cards.find((k) => k.id === id);

  /* ---------- view ---------- */
  function applyView() {
    world.style.transform = `translate(${c.view.x}px, ${c.view.y}px) scale(${c.view.z})`;
    $('.cv-z', host).textContent = `${Math.round(c.view.z * 100)}%`;
    drawMini();
  }
  const toWorld = (cx, cy) => { const r = port.getBoundingClientRect(); return { x: (cx - r.left - c.view.x) / c.view.z, y: (cy - r.top - c.view.y) / c.view.z }; };
  function zoomAt(z, cx, cy) {
    const r = port.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    const w = toWorld(px, py);
    c.view.z = clamp(z, 0.2, 2.5);
    c.view.x = px - r.left - w.x * c.view.z;
    c.view.y = py - r.top - w.y * c.view.z;
    applyView();
    save();
  }
  function fit() {
    if (!c.cards.length) { c.view = { x: 40, y: 40, z: 1 }; applyView(); return; }
    const r = port.getBoundingClientRect();
    const x0 = Math.min(...c.cards.map((k) => k.x)); const y0 = Math.min(...c.cards.map((k) => k.y));
    const x1 = Math.max(...c.cards.map((k) => k.x + k.w)); const y1 = Math.max(...c.cards.map((k) => k.y + k.h));
    const z = clamp(Math.min((r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0)), 0.2, 1.2);
    c.view = { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z };
    applyView();
  }

  /* ---------- cards ---------- */
  async function picture(k) {
    if (!k.blob) return '';
    const key = `${k.blob}:${k.pixel ? 1 : 0}`;
    if (urls.has(key)) return urls.get(key);
    let u = await blobURL(k.blob);
    if (u && k.pixel) {
      u = await new Promise((res) => {
        const img = new Image();
        img.onload = () => {
          const w = 96; const h = Math.max(1, Math.round((img.height / img.width) * w));
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          res(cv.toDataURL());
        };
        img.onerror = () => res(u);
        img.src = u;
      });
    }
    urls.set(key, u);
    return u;
  }

  function body(k) {
    switch (k.type) {
      case 'text': return `<textarea class="cv-text" data-f="text" aria-label="Text" placeholder="type…">${esc(k.text || '')}</textarea>`;
      case 'sticky': return `<textarea class="cv-text" data-f="text" aria-label="Sticky note" placeholder="idea…">${esc(k.text || '')}</textarea>
        <div class="cv-swatch">${Object.entries(STICKY).map(([n, v]) => `<button type="button" data-color="${n}" style="background:${v}" aria-label="${n}"></button>`).join('')}</div>`;
      case 'check': return `<input class="cv-in cv-head" data-f="title" value="${esc(k.title || '')}" placeholder="CHECKLIST" aria-label="Checklist title">
        <ul class="cv-checks">${(k.items || []).map((it, i) => `<li><button type="button" class="cv-box${it.done ? ' is-done' : ''}" data-check="${i}" aria-pressed="${!!it.done}" aria-label="Done"></button><input class="cv-in" data-item="${i}" value="${esc(it.t)}" aria-label="Item"></li>`).join('')}</ul>
        <button type="button" class="cv-add" data-additem>+ ITEM</button>`;
      case 'note': return `<div class="cv-note"><b class="cv-note-t">…</b><p class="cv-note-x"></p><button type="button" class="cv-add" data-open>OPEN NOTE ↗</button></div>`;
      case 'image': return `<div class="cv-pic">${k.blob ? '<img alt="">' : '<button type="button" class="cv-add" data-pick>+ PICTURE</button>'}</div>
        <label class="cv-px"><input type="checkbox" data-pixel ${k.pixel ? 'checked' : ''}> PIXEL</label>`;
      case 'frame': return `<div class="cv-pic cv-169">${k.blob ? '<img alt="">' : `<button type="button" class="cv-add" data-pick>+ PICTURE</button>`}<span class="cv-shot">${esc(k.shot || 'WIDE')} · ${esc(k.secs || 3)}S</span></div>
        <div class="cv-frow"><select data-f="shot" aria-label="Shot">${SHOTS.map((s) => `<option${(k.shot || 'WIDE') === s ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <input class="cv-in cv-secs" data-f="secs" type="number" min="1" max="60" value="${esc(k.secs || 3)}" aria-label="Seconds"><span>S</span>
        <label class="cv-px"><input type="checkbox" data-pixel ${k.pixel ? 'checked' : ''}> PX</label></div>
        <input class="cv-in" data-f="line" value="${esc(k.line || '')}" placeholder="line / what happens" aria-label="Line">`;
      case 'group': return `<input class="cv-in cv-head" data-f="title" value="${esc(k.title || '')}" placeholder="GROUP" aria-label="Group title">`;
      default: return '';
    }
  }

  async function fillCard(el, k) {
    if (k.type === 'note') {
      const n = k.noteId && await getNote(k.noteId);
      $('.cv-note-t', el).textContent = n && !n.deleted ? (n.title || 'UNTITLED') : 'NOTE GONE';
      $('.cv-note-x', el).textContent = n && !n.deleted ? (n.text || '').slice(0, 140) : 'The note was deleted.';
    }
    const img = $('.cv-pic img', el);
    if (img) img.src = await picture(k);
    if (img) img.classList.toggle('is-px', !!k.pixel);
  }

  function place(el, k) {
    el.style.cssText = `left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px${k.type === 'sticky' ? `;background:${STICKY[k.color] || STICKY.butter}` : ''}`;
  }

  function drawCards() {
    world.querySelectorAll('.cv-card').forEach((e) => e.remove());
    // groups first, so they sit behind the cards inside them
    const order = [...c.cards.filter((k) => k.type === 'group'), ...c.cards.filter((k) => k.type !== 'group')];
    for (const k of order) {
      const el = document.createElement('div');
      el.className = `cv-card cv-${k.type}${sel === k.id ? ' is-sel' : ''}${linkFrom === k.id ? ' is-from' : ''}`;
      el.dataset.id = k.id;
      el.tabIndex = 0;
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', `${k.type} card`);
      place(el, k);
      el.innerHTML = `<div class="cv-grip" aria-hidden="true"></div>${body(k)}<span class="cv-size" data-size aria-hidden="true"></span>`;
      world.appendChild(el);
      fillCard(el, k);
    }
    drawEdges();
    drawMini();
    $('[data-cv="del"]', host).disabled = !sel;
  }

  function drawEdges() {
    edgesG.innerHTML = c.edges.map((e) => {
      const a = card(e.from); const b = card(e.to);
      if (!a || !b) return '';
      const r = route(a, b);
      const k = Math.max(40, Math.hypot(r.x2 - r.x1, r.y2 - r.y1) / 3);
      const d = r.h
        ? `M${r.x1} ${r.y1} C${r.x1 + r.s * k} ${r.y1} ${r.x2 - r.s * k} ${r.y2} ${r.x2} ${r.y2}`
        : `M${r.x1} ${r.y1} C${r.x1} ${r.y1 + r.s * k} ${r.x2} ${r.y2 - r.s * k} ${r.x2} ${r.y2}`;
      return `<path class="cv-hit" d="${d}" data-edge="${e.id}"></path><path class="cv-line${sel === `e:${e.id}` ? ' is-sel' : ''}" d="${d}" marker-end="url(#cv-arrow)"></path>`;
    }).join('');
  }

  function drawMini() {
    const g = mini.getContext('2d');
    g.clearRect(0, 0, mini.width, mini.height);
    if (!c.cards.length) return;
    const r = port.getBoundingClientRect();
    const vx0 = -c.view.x / c.view.z; const vy0 = -c.view.y / c.view.z;
    const vx1 = vx0 + r.width / c.view.z; const vy1 = vy0 + r.height / c.view.z;
    const x0 = Math.min(vx0, ...c.cards.map((k) => k.x)); const y0 = Math.min(vy0, ...c.cards.map((k) => k.y));
    const x1 = Math.max(vx1, ...c.cards.map((k) => k.x + k.w)); const y1 = Math.max(vy1, ...c.cards.map((k) => k.y + k.h));
    const s = Math.min((mini.width - 8) / (x1 - x0), (mini.height - 8) / (y1 - y0));
    mini._map = { x0, y0, s };
    for (const k of c.cards) {
      g.fillStyle = k.type === 'group' ? '#b8bdd6' : k.type === 'frame' ? '#3d4270' : '#111';
      g.fillRect(4 + (k.x - x0) * s, 4 + (k.y - y0) * s, Math.max(2, k.w * s), Math.max(2, k.h * s));
    }
    g.strokeStyle = '#3d4270'; g.lineWidth = 2;
    g.strokeRect(4 + (vx0 - x0) * s, 4 + (vy0 - y0) * s, (vx1 - vx0) * s, (vy1 - vy0) * s);
  }

  function select(id) {
    sel = id;
    world.querySelectorAll('.cv-card').forEach((e) => e.classList.toggle('is-sel', e.dataset.id === id));
    $('[data-cv="del"]', host).disabled = !sel;
    drawEdges();
  }

  async function add(type, at, extra = {}) {
    const [w, h] = SIZE[type];
    const r = port.getBoundingClientRect();
    const p = at || toWorld(r.left + r.width / 2, r.top + r.height / 2);
    const k = { id: uid(), type, x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h, ...extra };
    if (type === 'check' && !k.items) k.items = [{ t: '', done: false }];
    if (type === 'frame') { k.shot = k.shot || 'WIDE'; k.secs = k.secs || 3; }
    if (type === 'sticky') k.color = k.color || 'butter';
    if (type === 'group') c.cards.unshift(k); else c.cards.push(k);
    sel = k.id;
    tool = 'select';
    syncTools();
    hideHint();
    drawCards();
    changed();
    const f = world.querySelector(`[data-id="${k.id}"] textarea, [data-id="${k.id}"] .cv-head`);
    f?.focus();
    return k;
  }

  async function addPicture(type, at, file) {
    const f = file || await pickFile('image/*');
    if (!f) return;
    const b = await addBlob(note.id, f, { kind: 'image', name: await nextName(note.id, 'image') });
    return add(type, at, { blob: b.id });
  }

  function remove(id) {
    if (!id) return;
    if (id.startsWith('e:')) c.edges = c.edges.filter((e) => e.id !== id.slice(2));
    else {
      c.cards = c.cards.filter((k) => k.id !== id);
      c.edges = c.edges.filter((e) => e.from !== id && e.to !== id);
    }
    sel = null;
    drawCards();
    changed();
  }

  /* ---------- note picker ---------- */
  async function pickNote(at) {
    const vaults = (await listVaults()).filter(holdsNotes).map((v) => v.id);
    const notes = (await allNotes()).filter((n) => n.id !== note.id && vaults.includes(n.vaultId));
    hint.hidden = false;
    hint.innerHTML = `<div class="cv-pick" role="dialog" aria-label="Pick a note"><div class="cv-pick-h"><b>PICK A NOTE</b><button type="button" data-pickclose aria-label="Close">X</button></div>
      <input class="cv-in" placeholder="find…" aria-label="Find a note"><ul>${notes.slice(0, 60).map((n) => `<li><button type="button" data-pickid="${n.id}">${esc(n.title || 'UNTITLED')}<small>${esc(n.vaultId)}</small></button></li>`).join('') || '<li class="w-empty">NO OTHER NOTES</li>'}</ul></div>`;
    const input = $('input', hint);
    input.focus();
    input.addEventListener('input', () => { const q = input.value.toLowerCase(); hint.querySelectorAll('[data-pickid]').forEach((b) => { b.parentElement.hidden = !b.textContent.toLowerCase().includes(q); }); });
    hint.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pickid) add('note', at, { noteId: b.dataset.pickid });
      hint.hidden = true; hint.innerHTML = ''; hint.onclick = null;
    };
  }

  /* ---------- pointer: pan, drag, resize, pinch ---------- */
  const pts = new Map();
  let drag = null;
  port.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.cv-mini, .cv-hint')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; drag = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), z: c.view.z }; return; }
    const el = e.target.closest('.cv-card');
    const edge = e.target.closest('[data-edge]');
    if (edge) { select(`e:${edge.dataset.edge}`); return; }
    if (!el) {
      if (tool !== 'select' && tool !== 'link') { placeTool(toWorld(e.clientX, e.clientY)); return; }
      select(null);
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: c.view.x, vy: c.view.y };
      port.setPointerCapture(e.pointerId);
      return;
    }
    const k = card(el.dataset.id);
    if (tool === 'link') {
      if (!linkFrom) { linkFrom = k.id; el.classList.add('is-from'); showHint('NOW TAP THE CARD THE ARROW POINTS TO'); }
      else if (linkFrom !== k.id) {
        if (!c.edges.some((x) => x.from === linkFrom && x.to === k.id)) c.edges.push({ id: uid(), from: linkFrom, to: k.id });
        linkFrom = null; hideHint(); tool = 'select'; syncTools(); drawCards(); changed();
      }
      return;
    }
    if (sel !== k.id) select(k.id);
    if (e.target.closest('textarea, input, select, button, label')) return;
    const resize = !!e.target.closest('[data-size]');
    const inside = k.type === 'group' ? c.cards.filter((o) => o !== k && o.x >= k.x && o.y >= k.y && o.x + o.w <= k.x + k.w && o.y + o.h <= k.y + k.h) : [];
    drag = { kind: resize ? 'size' : 'move', k, el, sx: e.clientX, sy: e.clientY, x: k.x, y: k.y, w: k.w, h: k.h, inside: inside.map((o) => ({ o, x: o.x, y: o.y })), moved: false };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  port.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    if (drag.kind === 'pinch' && pts.size === 2) {
      const [a, b] = [...pts.values()];
      zoomAt(drag.z * (Math.hypot(a.x - b.x, a.y - b.y) / drag.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const dx = e.clientX - drag.sx; const dy = e.clientY - drag.sy;
    if (drag.kind === 'pan') { c.view.x = drag.vx + dx; c.view.y = drag.vy + dy; applyView(); return; }
    const z = c.view.z;
    drag.moved = drag.moved || Math.abs(dx) + Math.abs(dy) > 3;
    if (drag.kind === 'move') {
      drag.k.x = Math.round(drag.x + dx / z); drag.k.y = Math.round(drag.y + dy / z);
      place(drag.el, drag.k);
      for (const i of drag.inside) { i.o.x = Math.round(i.x + dx / z); i.o.y = Math.round(i.y + dy / z); const oe = world.querySelector(`[data-id="${i.o.id}"]`); if (oe) place(oe, i.o); }
    } else {
      drag.k.w = Math.round(Math.max(120, drag.w + dx / z)); drag.k.h = Math.round(Math.max(80, drag.h + dy / z));
      place(drag.el, drag.k);
    }
    drawEdges();
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (!drag) return;
    const was = drag;
    drag = null;
    if (was.kind === 'pan') save();
    else if (was.kind !== 'pinch' && was.moved) changed();
  };
  port.addEventListener('pointerup', end);
  port.addEventListener('pointercancel', end);
  port.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 2 && !e.shiftKey) zoomAt(c.view.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
    else { c.view.x -= e.deltaX; c.view.y -= e.deltaY; applyView(); save(); }
  }, { passive: false });
  port.addEventListener('dblclick', (e) => { if (!e.target.closest('.cv-card, .cv-mini, .cv-hint')) add('text', toWorld(e.clientX, e.clientY)); });
  mini.addEventListener('click', (e) => {
    const m = mini._map; if (!m) return;
    const b = mini.getBoundingClientRect(); const r = port.getBoundingClientRect();
    const wx = m.x0 + ((e.clientX - b.left) * (mini.width / b.width) - 4) / m.s;
    const wy = m.y0 + ((e.clientY - b.top) * (mini.height / b.height) - 4) / m.s;
    c.view.x = r.width / 2 - wx * c.view.z; c.view.y = r.height / 2 - wy * c.view.z;
    applyView(); save();
  });

  /* ---------- drop and paste pictures ---------- */
  port.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
  port.addEventListener('drop', async (e) => {
    const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    let p = toWorld(e.clientX, e.clientY);
    for (const f of files) { await addPicture('image', p, f); p = { x: p.x + 30, y: p.y + 30 }; }
  });
  const onPaste = async (e) => {
    if (!host.isConnected || e.target.closest?.('textarea, input')) return;
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); await addPicture('image', null, f); }
  };
  document.addEventListener('paste', onPaste);

  /* ---------- fields inside cards ---------- */
  world.addEventListener('input', (e) => {
    const el = e.target.closest('.cv-card'); if (!el) return;
    const k = card(el.dataset.id); const t = e.target;
    if (t.dataset.f) {
      k[t.dataset.f] = t.dataset.f === 'secs' ? clamp(+t.value || 3, 1, 60) : t.value;
      if (k.type === 'frame' && (t.dataset.f === 'shot' || t.dataset.f === 'secs')) { const s = $('.cv-shot', el); if (s) s.textContent = `${k.shot} · ${k.secs}S`; }
    }
    if (t.dataset.item !== undefined) k.items[+t.dataset.item].t = t.value;
    changed();
  });
  world.addEventListener('change', (e) => {
    const el = e.target.closest('.cv-card'); if (!el) return;
    const k = card(el.dataset.id);
    if (e.target.dataset.f === 'shot') { k.shot = e.target.value; const s = $('.cv-shot', el); if (s) s.textContent = `${k.shot} · ${k.secs}S`; changed(); }
    if (e.target.dataset.pixel !== undefined) { k.pixel = e.target.checked; fillCard(el, k); changed(); }
  });
  world.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); const el = e.target.closest('.cv-card');
    if (!b || !el) return;
    const k = card(el.dataset.id);
    if (b.dataset.color) { k.color = b.dataset.color; place(el, k); changed(); }
    if (b.dataset.check !== undefined) { const it = k.items[+b.dataset.check]; it.done = !it.done; b.classList.toggle('is-done', it.done); b.setAttribute('aria-pressed', it.done); changed(); }
    if (b.dataset.additem !== undefined) { k.items.push({ t: '', done: false }); drawCards(); changed(); world.querySelector(`[data-id="${k.id}"] [data-item="${k.items.length - 1}"]`)?.focus(); }
    if (b.dataset.open !== undefined && k.noteId) onOpenNote(k.noteId);
    if (b.dataset.pick !== undefined) {
      const f = await pickFile('image/*'); if (!f) return;
      const r = await addBlob(note.id, f, { kind: 'image', name: await nextName(note.id, 'image') });
      k.blob = r.id; drawCards(); changed();
    }
  });
  world.addEventListener('dblclick', (e) => { const el = e.target.closest('.cv-note'); if (el) { const k = card(el.closest('.cv-card').dataset.id); if (k.noteId) onOpenNote(k.noteId); } });

  /* ---------- keyboard ---------- */
  host.addEventListener('keydown', (e) => {
    if (e.target.closest('textarea, input, select')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === 'Escape') { linkFrom = null; hideHint(); tool = 'select'; syncTools(); drawCards(); return; }
    const id = e.target.closest('.cv-card')?.dataset.id || sel;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); port.focus(); return; }
    const k = id && !id.startsWith('e:') && card(id);
    const step = e.shiftKey ? 50 : 10;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv && k) { e.preventDefault(); k.x += mv[0]; k.y += mv[1]; place(world.querySelector(`[data-id="${k.id}"]`), k); changed(); return; }
    if (mv) { e.preventDefault(); c.view.x -= mv[0] * 2; c.view.y -= mv[1] * 2; applyView(); return; }
    if (e.key === 'Enter' && k?.type === 'note') onOpenNote(k.noteId);
    if (e.key === '+' || e.key === '=') zoomAt(c.view.z * 1.2);
    if (e.key === '-') zoomAt(c.view.z / 1.2);
  });
  host.addEventListener('focusin', (e) => { const el = e.target.closest('.cv-card'); if (el && sel !== el.dataset.id) select(el.dataset.id); });

  /* ---------- tools ---------- */
  function syncTools() { host.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool)); port.classList.toggle('is-placing', tool !== 'select'); }
  function showHint(t) { hint.hidden = false; hint.innerHTML = `<span class="cv-tip">${esc(t)} · ESC TO STOP</span>`; }
  function hideHint() { hint.hidden = true; hint.innerHTML = ''; }
  function placeTool(p) {
    const t = tool;
    hideHint();
    if (t === 'note') return pickNote(p);
    if (t === 'image') { tool = 'select'; syncTools(); return addPicture('image', p); }
    return add(t, p);
  }
  $('.cv-tools', host).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) {
      tool = b.dataset.tool; linkFrom = null; syncTools();
      if (tool === 'link') showHint('TAP THE CARD THE ARROW STARTS FROM');
      else if (tool !== 'select') showHint(`TAP THE CANVAS TO PLACE THE ${b.textContent}`);
      else hideHint();
      return;
    }
    switch (b.dataset.cv) {
      case 'zin': return zoomAt(c.view.z * 1.2);
      case 'zout': return zoomAt(c.view.z / 1.2);
      case 'fit': fit(); return save();
      case 'del': return remove(sel);
      case 'play': return play();
      case 'yt': return sendToYouTube();
      default:
    }
  });

  /* ---------- animatic ---------- */
  async function play() {
    const frames = frameOrder(c);
    if (!frames.length) { toast('Add a FRAME first: frames play in order, left to right.'); return; }
    const prev = document.activeElement;
    const ov = document.createElement('div');
    ov.className = 'cv-play';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Animatic');
    ov.innerHTML = `<div class="cv-play-box"><div class="cv-play-pic"><img alt=""><span class="cv-play-shot"></span></div><p class="cv-play-line" aria-live="polite"></p>
      <div class="cv-play-bar"><i></i></div>
      <div class="cv-play-ctl"><button type="button" data-p="prev" aria-label="Previous frame">◀◀</button><button type="button" data-p="pause">❚❚</button><button type="button" data-p="next" aria-label="Next frame">▶▶</button><span class="cv-play-n"></span><button type="button" data-p="close">CLOSE</button></div></div>`;
    document.body.appendChild(ov);
    let i = 0; let t = null; let paused = false; let start = 0;
    const bar = $('.cv-play-bar i', ov);
    const show = async () => {
      const f = frames[i];
      const img = $('img', ov);
      const u = await picture(f);
      img.src = u || ''; img.hidden = !u; img.classList.toggle('is-px', !!f.pixel);
      $('.cv-play-shot', ov).textContent = `${f.shot || 'WIDE'} · ${f.secs || 3}S`;
      $('.cv-play-line', ov).textContent = f.line || '';
      $('.cv-play-n', ov).textContent = `FRAME ${i + 1} / ${frames.length}`;
      clearTimeout(t);
      start = performance.now();
      bar.style.transition = 'none'; bar.style.width = '0%';
      if (!paused) {
        requestAnimationFrame(() => { if (!reduce()) { bar.style.transition = `width ${(f.secs || 3)}s linear`; } bar.style.width = '100%'; });
        t = setTimeout(() => { if (i < frames.length - 1) { i++; show(); } else { paused = true; $('[data-p=pause]', ov).textContent = '▶'; } }, (f.secs || 3) * 1000);
      }
    };
    const close = () => { clearTimeout(t); ov.remove(); document.removeEventListener('keydown', key); prev?.focus?.(); player = null; };
    const key = (e) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') { i = Math.min(frames.length - 1, i + 1); show(); }
      if (e.key === 'ArrowLeft') { i = Math.max(0, i - 1); show(); }
      if (e.key === ' ') { e.preventDefault(); toggle(); }
    };
    const toggle = () => { paused = !paused; $('[data-p=pause]', ov).textContent = paused ? '▶' : '❚❚'; if (!paused && i >= frames.length - 1 && performance.now() - start > (frames[i].secs || 3) * 1000) i = 0; show(); };
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      if (b.dataset.p === 'close') close();
      if (b.dataset.p === 'next') { i = Math.min(frames.length - 1, i + 1); show(); }
      if (b.dataset.p === 'prev') { i = Math.max(0, i - 1); show(); }
      if (b.dataset.p === 'pause') toggle();
    });
    document.addEventListener('keydown', key);
    player = { close };
    $('[data-p=close]', ov).focus();
    show();
  }

  async function sendToYouTube() {
    const frames = frameOrder(c);
    if (!frames.length) { toast('Add a FRAME first: each frame becomes a beat in the script.'); return; }
    const html = frames.map((f, n) => `<p><b>BEAT ${n + 1} · ${esc(f.shot || 'WIDE')} · ${esc(f.secs || 3)}S</b> ${esc(f.line || '')}</p>`).join('');
    const yt = await createNote('youtube', { title: note.title || 'From a storyboard', html, text: frames.map((f) => f.line || '').join('\n'), meta: { stage: 'idea', fromCanvas: note.id } });
    toast(`Sent ${frames.length} frame${frames.length === 1 ? '' : 's'} to YouTube as beats.`);
    return yt;
  }

  syncTools();
  applyView();
  drawCards();
  if (!c.cards.length) showHint('EMPTY CANVAS: PICK A TOOL ABOVE, OR DOUBLE-CLICK TO WRITE');
  void vaultId;

  return {
    flush: () => save.flush(),
    touch() { onStatus('SAVING…'); save(); },
    destroy() { player?.close(); document.removeEventListener('paste', onPaste); },
    play,
    sendToYouTube,
  };
}
