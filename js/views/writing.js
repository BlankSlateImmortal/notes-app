// Writing vault (also any new vault until it gets its own room): the pixel desk from mockup W1. A menu bar and icon shelf
// (writing-chrome.js), the note window with PAGE / CANVAS tabs, a line gutter and a side panel (outline, links here, tags,
// word goal), a notes browser with a find box, files, the recorder and SEND_TO folders. Canvases are notes too
// (meta.kind 'canvas', js/views/canvas.js): opening one switches the window to CANVAS.
import {
  bus, listNotes, createNote, getNote, deleteNote, listVaults, moveNote, allNotes,
  listBlobs, addBlob, nextName, blobURL, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtShort, fmtDuration, pickFile, openViewer, toast, setNoteHash, countWords, THEME_COLOR } from '../ui.js';
import { chrome, wireChrome, FOLDER_ICON } from './writing-chrome.js';
import { mountCanvas } from './canvas.js';

const MEMO_ICON = `<svg class="w-file-thumb" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="2" y="2" width="12" height="12" fill="#f4f5fa" stroke="#111" stroke-width="1"></rect><rect x="4" y="7" width="1" height="2" fill="#111"></rect><rect x="6" y="5" width="1" height="6" fill="#111"></rect><rect x="8" y="4" width="1" height="8" fill="#111"></rect><rect x="10" y="6" width="1" height="4" fill="#111"></rect><rect x="12" y="7" width="1" height="2" fill="#111"></rect></svg>`;
const PAGE_ICON = '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="1" width="10" height="14" fill="#f4f5fa" stroke="#111"/><rect x="5" y="5" width="6" height="1" fill="#111"/><rect x="5" y="8" width="6" height="1" fill="#111"/></svg>';
const CANVAS_ICON = '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="1" y="2" width="14" height="12" fill="#e8eaf2" stroke="#111"/><rect x="3" y="4" width="4" height="3" fill="#f4f5fa" stroke="#111"/><rect x="9" y="9" width="4" height="3" fill="#f4f5fa" stroke="#111"/></svg>';
const kindOf = (n) => (n.meta?.kind === 'canvas' ? 'canvas' : 'page');
const SHELF = { writing: 'writing', tv: 'tv', movies: 'movies' };

export async function render(root, { vault, noteId, part }) {
  if (vault.id === 'writing' && noteId === 'cabinet' && part) return (await import('./wr-cabinet.js')).render(root, { cabId: part }); // board WR2
  if (vault.id === 'writing' && noteId && part === 'project') return (await import('./wr-project.js')).render(root, { noteId }); // board WR3
  const MENUS = [
    ['FILE', [['new', 'New page'], ['newcanvas', 'New canvas'], ['-'], ['close', 'Close note'], ['del', 'Delete note']]],
    ['EDIT', [['bold', 'Bold'], ['italic', 'Italic'], ['list', 'List'], ['heading', 'Heading']]],
    ['INSERT', [['img', 'Picture'], ['link', 'Link to a note'], ['rec', 'Voice memo']]],
    ['VIEW', [['viewpage', 'Page'], ['viewcanvas', 'Canvas'], ['-'], ['sort', 'Sort notes A–Z / recent']]],
  ];
  root.innerHTML = `
  <div class="wo">
    ${chrome(vault, MENUS, SHELF[vault.id] || null)}
    <main class="w-main">
      <article class="w-window w-note" id="w-note" aria-label="Note"></article>
      <aside class="w-aside">
        <section class="w-window" aria-label="Notes">
          <div class="w-head w-head--dark"><span id="w-count">NOTES</span><button class="w-mini" data-act="new">+ NEW</button></div>
          <div class="w-find"><input id="w-find" placeholder="FIND IN ${esc(vault.name.toUpperCase())}" aria-label="Find a note"><button class="w-mini w-mini--light" data-act="sort" id="w-sort" aria-label="Sort order">RECENT</button></div>
          <ul class="w-list" id="w-list"></ul>
        </section>
        <section class="w-window" aria-label="Attachments">
          <div class="w-head w-head--dark"><span>FILES</span><span class="w-head-r">THIS NOTE</span></div>
          <div class="w-files" id="w-files"></div>
        </section>
        <section class="w-window" aria-label="Voice recorder">
          <div class="w-head"><span>RECORDER</span><span class="w-stripes" aria-hidden="true"></span></div>
          <div class="w-rec" id="w-rec"></div>
        </section>
        <section class="w-window" aria-label="Move note">
          <div class="w-head"><span>SEND_TO</span><span class="w-head-r">TAP A FOLDER</span></div>
          <div class="w-send" id="w-send"></div>
        </section>
      </aside>
    </main>
  </div>`;
  const unwire = wireChrome(root);

  const noteEl = $('#w-note', root);
  const listEl = $('#w-list', root);
  const filesEl = $('#w-files', root);
  const recEl = $('#w-rec', root);
  const sendEl = $('#w-send', root);
  const findEl = $('#w-find', root);
  let ed = null;      // page editor
  let cv = null;      // canvas
  let current = null;
  let rec = null;
  let recNoteId = null;
  let sortAZ = false;
  let blobCount = { image: 0, audio: 0 };
  let words = 0;

  async function renderList() {
    const all = await listNotes(vault.id);
    if (!root.contains(listEl)) return;
    const q = findEl.value.trim().toLowerCase();
    let notes = q ? all.filter((n) => `${n.title} ${n.text} ${(n.meta?.tags || []).join(' ')}`.toLowerCase().includes(q)) : all;
    if (sortAZ) notes = [...notes].sort((a, b) => (a.title || '~').localeCompare(b.title || '~'));
    $('#w-count', root).textContent = `NOTES · ${all.length}`;
    listEl.innerHTML = notes.length
      ? notes.map((n) => {
        const tags = (n.meta?.tags || []).slice(0, 2).join(' · ');
        const sub = [kindOf(n) === 'canvas' ? 'CANVAS' : '', tags].filter(Boolean).join(' · ');
        return `<li><button class="w-item${current?.id === n.id ? ' is-on' : ''}" data-id="${n.id}">
          <span class="w-item-ico">${kindOf(n) === 'canvas' ? CANVAS_ICON : PAGE_ICON}</span>
          <span class="w-item-t"><span>${esc(n.title || 'UNTITLED')}</span>${sub ? `<small>${esc(sub.toUpperCase())}</small>` : ''}</span>
          <span class="w-item-date">${kindOf(n) === 'page' ? `${countWords(n.text || '')} W<br>` : ''}${fmtShort(n.updatedAt)}</span></button></li>`;
      }).join('')
      : `<li class="w-empty">${q ? 'NOTHING MATCHES' : 'NO NOTES YET'}</li>`;
  }

  function titlebar(n, kind) {
    return `<div class="w-titlebar">
        <span class="w-stripes" aria-hidden="true"></span>
        ${n ? `<input class="w-title" value="${esc(n.title)}" placeholder="UNTITLED" aria-label="${kind === 'canvas' ? 'Canvas' : 'Note'} title" maxlength="120">` : '<span class="w-title-static">NO_NOTE_OPEN</span>'}
        <span class="w-stripes" aria-hidden="true"></span>
        <span class="w-tabs" role="tablist" aria-label="Page or canvas"><button role="tab" data-act="viewpage" aria-selected="${kind === 'page'}">PAGE</button><button role="tab" data-act="viewcanvas" aria-selected="${kind === 'canvas'}">CANVAS</button></span>
        ${n ? '<button class="w-x" data-act="close" aria-label="Close note">X</button>' : ''}
      </div>`;
  }

  function renderEmpty(kind = 'page') {
    noteEl.classList.toggle('is-canvas', false);
    noteEl.innerHTML = `${titlebar(null, kind)}
      <div class="w-blank"><p style="margin:0">${kind === 'canvas' ? 'A canvas is one board for one idea: storyboards, short ideas, cards and arrows.' : 'Pick a note from the list, or start a new one.'}</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center"><button class="w-btn w-btn--dark" data-act="new">+ NEW PAGE</button><button class="w-btn" data-act="newcanvas">+ NEW CANVAS</button></div></div>`;
    renderFiles();
    renderSend();
    renderRec();
  }

  async function openNote(id) {
    await closeNote();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id) { setNoteHash(vault.id, null); renderEmpty(); renderList(); return; }
    current = n;
    n.meta = n.meta || {};
    setNoteHash(vault.id, n.id);
    if (kindOf(n) === 'canvas') openCanvas(n); else openPage(n);
    if (kindOf(n) === 'page' && !n.meta.inbox) { // its orbit and its cabinet (js/stars/project.js)
      import('../stars/project.js').then((m) => { if (current === n) return m.mountProjectBar(noteEl, 'writing', n, (f) => ed?.patch({ meta: { ...current.meta, ...f } }), { after: $('.w-titlebar', noteEl) }); }).catch(() => {});
    }
    $('.w-title', noteEl).addEventListener('input', (e) => {
      n.title = e.target.value;
      if (ed) ed.patch({ title: e.target.value });
      else if (cv) cv.touch();
    });
    if (!n.title && !n.text && kindOf(n) === 'page') $('.w-title', noteEl).focus();
    renderList();
    renderFiles();
    renderSend();
    renderRec();
  }

  function openPage(n) {
    noteEl.classList.toggle('is-canvas', false);
    noteEl.innerHTML = `${titlebar(n, 'page')}
      <div class="w-toolbar" role="toolbar" aria-label="Formatting">
        <button data-cmd="bold" aria-label="Bold"><b>B</b></button>
        <button data-cmd="italic" aria-label="Italic"><i>I</i></button>
        <button data-act="list">LIST</button>
        <button data-act="heading" aria-label="Heading">H</button>
        <button data-act="img">+IMG</button>
        <button data-act="link" aria-label="Link to another note">[[LINK]]</button>
        <button data-act="rec" class="is-dark">● REC</button>
        <button data-act="del" class="w-right">DEL</button>
      </div>
      <div class="w-paper">
        <div class="w-gutter" aria-hidden="true"></div>
        <div class="w-text"><div class="w-editor" data-placeholder="start typing..."></div></div>
        <aside class="w-side" aria-label="About this note">
          <h4>OUTLINE</h4><div class="w-outline" id="w-outline"></div>
          <h4>LINKS HERE</h4><div class="w-links" id="w-links"></div>
          <h4>TAGS</h4><div class="w-tags" id="w-tags"></div>
          <h4>WORD GOAL</h4><div id="w-goal"></div>
        </aside>
      </div>
      <div class="w-status"><span id="w-words">0 WORDS</span><span id="w-read"></span><span id="w-media"></span><span id="w-saved" class="w-right">SAVED</span></div>`;
    ed = mountEditor($('.w-editor', noteEl), n, {
      onStatus: (s) => { const el = $('#w-saved', noteEl); if (el) el.textContent = s; },
      onWords: (w) => {
        words = w;
        const el = $('#w-words', noteEl); if (el) el.textContent = `${w.toLocaleString()} WORD${w === 1 ? '' : 'S'}`;
        const r = $('#w-read', noteEl); if (r) r.textContent = `${Math.max(1, Math.round(w / 230))} MIN READ`;
        renderGoal(w);
      },
      onBlobs: renderFiles,
      onChange: () => { renderOutline(); gutter(); },
    });
    renderOutline();
    renderTags();
    renderLinks();
    renderGoal(words);
    gutter();
  }

  function openCanvas(n) {
    noteEl.classList.toggle('is-canvas', true);
    noteEl.innerHTML = `${titlebar(n, 'canvas')}<div class="w-cv" id="w-cv"></div>
      <div class="w-status"><span id="w-cards"></span><span>DRAG EMPTY SPACE TO PAN · SCROLL TO ZOOM</span><button data-act="del" class="w-status-btn w-right">DELETE CANVAS</button><span id="w-saved">SAVED</span></div>`;
    const count = () => { const el = $('#w-cards', noteEl); const k = n.meta.canvas?.cards || []; if (el) el.textContent = `${k.length} CARD${k.length === 1 ? '' : 'S'} · ${k.filter((x) => x.type === 'frame').length} FRAMES`; };
    cv = mountCanvas($('#w-cv', noteEl), n, {
      vaultId: vault.id,
      onStatus: (s) => { const el = $('#w-saved', noteEl); if (el) el.textContent = s; count(); if (s === 'SAVED') renderList(); },
      onOpenNote: (id) => openLinked(id),
    });
    count();
  }

  async function openLinked(id) {
    const n = await getNote(id);
    if (!n || n.deleted) { toast('That note is gone.'); return; }
    if (n.vaultId === vault.id) openNote(id);
    else location.hash = `#/v/${n.vaultId}/${id}`;
  }

  /* ---------- side panel ---------- */
  function renderOutline() {
    const el = $('#w-outline', noteEl); if (!el || !ed) return;
    const hs = [...ed.el.querySelectorAll('h1, h2, h3')];
    el.innerHTML = hs.length ? hs.map((h, i) => `<button class="w-out" data-h="${i}">${esc(h.textContent.trim().slice(0, 28) || '…')}</button>`).join('') : '<span class="w-dim">PRESS H TO ADD A HEADING</span>';
  }
  async function renderLinks() {
    const el = $('#w-links', noteEl); if (!el || !current) return;
    const id = current.id;
    const notes = (await allNotes()).filter((n) => n.id !== id && ((n.html || '').includes(`/${id}"`) || (n.meta?.canvas?.cards || []).some((k) => k.noteId === id)));
    if (current?.id !== id) return;
    el.innerHTML = notes.length ? notes.slice(0, 6).map((n) => `<a href="#/v/${n.vaultId}/${n.id}">${esc((n.title || 'UNTITLED').toUpperCase())}${kindOf(n) === 'canvas' ? ' (CANVAS)' : ''}</a>`).join('') : '<span class="w-dim">NOTHING LINKS HERE YET</span>';
  }
  function renderTags() {
    const el = $('#w-tags', noteEl); if (!el || !current) return;
    const tags = current.meta.tags || [];
    el.innerHTML = `${tags.map((t, i) => `<button class="w-chip" data-untag="${i}" aria-label="Remove tag ${esc(t)}">${esc(t.toUpperCase())} ×</button>`).join('')}<input class="w-tagin" placeholder="+ TAG" aria-label="Add a tag" maxlength="24">`;
    $('.w-tagin', el).addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.value.trim()) return;
      const t = e.target.value.trim().toLowerCase();
      if (!tags.includes(t)) ed?.patch({ meta: { ...current.meta, tags: [...tags, t] } });
      renderTags(); $('.w-tagin', noteEl)?.focus(); renderList();
    });
  }
  function renderGoal(w) {
    const el = $('#w-goal', noteEl); if (!el || !current) return;
    const goal = current.meta.goal || 0;
    el.innerHTML = goal
      ? `<div class="w-goalbar" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(w, goal)}" aria-label="Word goal"><i style="width:${Math.min(100, Math.round((w / goal) * 100))}%"></i></div>
         <span class="w-goaltx">${w.toLocaleString()} / <input class="w-goalin" type="number" min="0" step="100" value="${goal}" aria-label="Word goal"></span>`
      : '<span class="w-goaltx">NO GOAL · <input class="w-goalin" type="number" min="0" step="100" placeholder="2000" aria-label="Set a word goal"></span>';
    $('.w-goalin', el).addEventListener('change', (e) => { ed?.patch({ meta: { ...current.meta, goal: Math.max(0, +e.target.value || 0) } }); renderGoal(words); });
  }
  function gutter() {
    const g = $('.w-gutter', noteEl); const t = $('.w-editor', noteEl);
    if (!g || !t) return;
    const lines = Math.max(18, Math.ceil(t.scrollHeight / 28));
    if (g.childElementCount !== lines) g.innerHTML = Array.from({ length: lines }, (_, i) => `<span>${i + 1}</span>`).join('');
  }

  async function closeNote() {
    if (rec) await stopRec();
    if (ed) { await ed.flush(); ed.destroy(); }
    if (cv) { await cv.flush(); cv.destroy(); }
    ed = null;
    cv = null;
    current = null;
  }

  async function newNote(kind = 'page') {
    const n = await createNote(vault.id, kind === 'canvas' ? { title: 'New canvas', meta: { kind: 'canvas', canvas: { cards: [], edges: [], view: { x: 40, y: 40, z: 1 } } } } : {});
    await openNote(n.id);
  }

  async function renderFiles() {
    if (!current) { filesEl.innerHTML = '<p class="w-empty">OPEN A NOTE TO SEE ITS FILES</p>'; return; }
    const id = current.id;
    const blobs = await listBlobs(id);
    if (current?.id !== id) return;
    blobCount = { image: blobs.filter((b) => b.kind === 'image').length, audio: blobs.filter((b) => b.kind === 'audio').length };
    const m = $('#w-media', noteEl);
    if (m) m.textContent = `${blobCount.image} IMAGE${blobCount.image === 1 ? '' : 'S'} · ${blobCount.audio} MEMO${blobCount.audio === 1 ? '' : 'S'}`;
    filesEl.innerHTML = blobs.map((b) => `<button class="w-file" data-blob="${b.id}" aria-label="Open ${esc(b.name)}">
          ${b.kind === 'image' ? `<img class="w-file-thumb" alt="" data-src="${b.id}">` : MEMO_ICON}
          <span>${esc(b.name)}${b.kind === 'audio' ? ` · ${fmtDuration(b.duration)}` : ''}</span></button>`).join('')
      + `<button class="w-file w-file--add" data-act="img" aria-label="Add a picture"><span class="w-file-thumb w-file-plus" aria-hidden="true">+</span><span>+ FILE</span></button>`;
    filesEl.querySelectorAll('img[data-src]').forEach(async (img) => { img.src = await blobURL(img.dataset.src); });
    filesEl.onclick = (e) => {
      const btn = e.target.closest('[data-blob]');
      const b = btn && blobs.find((x) => x.id === btn.dataset.blob);
      if (b) openViewer(b, { onDelete: (gone) => { ed?.removeImage(gone.id); renderFiles(); } });
    };
  }

  function renderRec(active = false) {
    recEl.innerHTML = `
      <div class="w-meter" aria-hidden="true">${Array.from({ length: 12 }, () => '<i></i>').join('')}</div>
      <div class="w-rec-row"><span id="w-rec-time">00:00</span><span class="${active ? 'w-blink' : ''}">${active ? 'REC...' : 'READY'}</span></div>
      <button class="w-btn w-btn--dark" data-act="rec" ${current ? '' : 'disabled'}>${active ? '■ STOP' : '● REC'}</button>`;
    const tb = $('.w-toolbar [data-act="rec"]', noteEl);
    if (tb) { tb.textContent = active ? '■ STOP' : '● REC'; tb.classList.toggle('is-live', active); }
  }

  async function toggleRec() {
    if (rec) { await stopRec(); return; }
    if (!current) return;
    try {
      recNoteId = current.id;
      rec = await startRecording({
        onTick: (s, level) => {
          const on = Math.round(level * 12);
          recEl.querySelectorAll('.w-meter i').forEach((b, i) => b.classList.toggle('is-on', i < on));
          const t = $('#w-rec-time', recEl); if (t) t.textContent = fmtDuration(s);
        },
      });
      renderRec(true);
    } catch {
      rec = null;
      toast('Could not use the microphone. Check the browser permission.');
    }
  }

  async function stopRec() {
    const r = rec;
    rec = null;
    const { blob, seconds } = await r.stop();
    if (blob.size && recNoteId) {
      await addBlob(recNoteId, blob, { kind: 'audio', name: await nextName(recNoteId, 'audio'), duration: seconds });
    }
    renderRec(false);
    renderFiles();
  }

  async function renderSend() {
    const vaults = (await listVaults()).filter((v) => holdsNotes(v) && v.id !== vault.id);
    sendEl.innerHTML = vaults.map((v) => `<button class="w-drop" data-move="${v.id}" ${current ? '' : 'disabled'} aria-label="Send this note to ${esc(v.name)}">${FOLDER_ICON(THEME_COLOR[v.theme] || '#f4f5fa')}<span>${esc(v.name.toUpperCase())}</span></button>`).join('');
  }

  async function addImage() {
    if (!current) return;
    if (cv) { $('[data-tool="image"]', noteEl)?.click(); return; }
    const id = current.id;
    const f = await pickFile('image/*');
    if (!f || current?.id !== id) return;
    const b = await addBlob(id, f, { kind: 'image', name: await nextName(id, 'image') });
    ed.insertImage(b.id, b.name);
    renderFiles();
  }

  // [[LINK]]: pick another note; it goes in as a link (#/v/<vault>/<id>) and shows under LINKS HERE on that note.
  async function pickLink() {
    if (!ed) return;
    const vaults = (await listVaults()).filter(holdsNotes).map((v) => v.id);
    const notes = (await allNotes()).filter((n) => n.id !== current.id && vaults.includes(n.vaultId));
    const box = document.createElement('div');
    box.className = 'w-picker';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Link to a note');
    box.innerHTML = `<div class="w-head w-head--dark"><span>LINK TO…</span><button class="w-mini" data-x aria-label="Close">X</button></div>
      <input placeholder="FIND A NOTE" aria-label="Find a note"><ul>${notes.slice(0, 80).map((n) => `<li><button data-pick="${n.id}" data-v="${n.vaultId}">${esc(n.title || 'UNTITLED')}<small>${esc(n.vaultId.toUpperCase())}</small></button></li>`).join('')}</ul>`;
    noteEl.appendChild(box);
    const input = $('input', box);
    input.focus();
    input.addEventListener('input', () => { const q = input.value.toLowerCase(); box.querySelectorAll('[data-pick]').forEach((b) => { b.parentElement.hidden = !b.textContent.toLowerCase().includes(q); }); });
    const close = () => box.remove();
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.pick) {
        const title = b.firstChild.textContent;
        ed.exec('insertHTML', `<a href="#/v/${esc(b.dataset.v)}/${esc(b.dataset.pick)}">${esc(title)}</a>&nbsp;`);
      }
      close();
    });
  }

  async function removeNote() {
    if (!current || !confirm(`Delete "${current.title || 'UNTITLED'}"?`)) return;
    const id = current.id;
    await closeNote();
    await deleteNote(id);
    setNoteHash(vault.id, null);
    renderEmpty();
    renderList();
  }

  async function view(kind) {
    if (current && kindOf(current) === kind) return;
    const notes = (await listNotes(vault.id)).filter((n) => kindOf(n) === kind);
    if (notes[0]) return openNote(notes[0].id);
    await closeNote();
    setNoteHash(vault.id, null);
    renderEmpty(kind);
    renderList();
  }

  // Toolbar buttons must not steal the text selection.
  noteEl.addEventListener('mousedown', (e) => { if (e.target.closest('.w-toolbar button')) e.preventDefault(); });
  // Links to other notes inside the page open them.
  noteEl.addEventListener('click', (e) => {
    const a = e.target.closest('.w-editor a[href^="#/v/"]');
    if (!a) return;
    e.preventDefault();
    location.hash = a.getAttribute('href');
  });
  findEl.addEventListener('input', renderList);

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-id]');
    if (!t || t.closest('.w-picker, .cv')) return;
    if (t.dataset.id) return openNote(t.dataset.id);
    if (t.dataset.cmd) return ed?.exec(t.dataset.cmd);
    if (t.dataset.h !== undefined) { ed?.el.querySelectorAll('h1, h2, h3')[+t.dataset.h]?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (t.dataset.untag !== undefined && current) {
      const tags = [...(current.meta.tags || [])]; tags.splice(+t.dataset.untag, 1);
      ed?.patch({ meta: { ...current.meta, tags } }); renderTags(); renderList(); return;
    }
    if (t.dataset.move && current) {
      const nid = current.id, title = current.title, to = t.dataset.move;
      await closeNote();
      await moveNote(nid, to);
      location.hash = `#/v/${to}/${nid}`;
      import('../cutscene/cargo.js').then((m) => m.moved(title, to)).catch(() => {}); // 11.1: the cargo box (the move is already saved)
      return;
    }
    switch (t.dataset.act) {
      case 'new': return newNote('page');
      case 'newcanvas': return newNote('canvas');
      case 'close': await closeNote(); setNoteHash(vault.id, null); renderEmpty(); return renderList();
      case 'img': return addImage();
      case 'rec': return toggleRec();
      case 'del': return removeNote();
      case 'bold': case 'italic': return ed?.exec(t.dataset.act);
      case 'list': return ed?.exec('insertUnorderedList');
      case 'heading': {
        if (!ed) return;
        const inH = getSelection().anchorNode?.parentElement?.closest('h3');
        return ed.exec('formatBlock', inH ? 'P' : 'H3');
      }
      case 'link': return pickLink();
      case 'viewpage': return view('page');
      case 'viewcanvas': return view('canvas');
      case 'sort': sortAZ = !sortAZ; $('#w-sort', root).textContent = sortAZ ? 'A–Z' : 'RECENT'; return renderList();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderList(); };
  bus.addEventListener('notes', onNotes);
  const onResize = () => gutter();
  window.addEventListener('resize', onResize);

  if (noteId) {
    await openNote(noteId);
    // the cabinet's folder you came in by (#/v/writing/<id>/<part>): Draft is the page, Canvas is this project's own canvas
    if (part === 'canvas' && current && kindOf(current) === 'page') {
      const own = (await listNotes(vault.id)).find((n) => n.meta?.kind === 'canvas' && n.meta?.forNote === current.id)
        || await createNote(vault.id, { title: `${current.title || 'Project'} · canvas`, meta: { kind: 'canvas', forNote: current.id } });
      await openNote(own.id);
    } else if (part === 'notes') requestAnimationFrame(() => $('#w-links', noteEl)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    else if (part === 'voice') requestAnimationFrame(() => recEl?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  } else {
    const notes = await listNotes(vault.id);
    if (notes[0]) await openNote(notes[0].id); else { renderEmpty(); renderList(); }
  }

  return async () => {
    bus.removeEventListener('notes', onNotes);
    window.removeEventListener('resize', onResize);
    unwire();
    await closeNote();
  };
}
