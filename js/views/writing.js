// Writing vault (also used by TV shows, Movies and any new vault until it
// gets its own room): pixel dialog windows.
import {
  bus, listNotes, createNote, getNote, deleteNote, listVaults, moveNote,
  listBlobs, addBlob, nextName, blobURL, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtStamp, fmtShort, fmtDuration, pickFile, openViewer, toast, setNoteHash } from '../ui.js';

const MEMO_ICON = `<svg class="w-file-thumb" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="2" width="10" height="12" fill="#f4f5fa" stroke="#111" stroke-width="1.5"></rect><rect x="5" y="5" width="6" height="1" fill="#111"></rect><rect x="5" y="8" width="6" height="1" fill="#111"></rect><rect x="5" y="11" width="4" height="1" fill="#111"></rect></svg>`;

export async function render(root, { vault, noteId }) {
  root.innerHTML = `
  <div class="w-page">
    <nav class="w-nav">
      <a href="#/" class="w-btn">&lt; DRAWER</a>
      <span class="offline-pill w-offline">OFFLINE · SAVING ON DEVICE</span>
      <span class="w-tag">VAULT_${esc(vault.num)} / ${esc(vault.name.toUpperCase())}</span>
    </nav>
    <main class="w-main">
      <article class="w-window w-note" id="w-note" aria-label="Note"></article>
      <aside class="w-aside">
        <section class="w-window" aria-label="Notes">
          <div class="w-head w-head--dark"><span>NOTES</span><button class="w-mini" data-act="new">+ NEW</button></div>
          <ul class="w-list" id="w-list"></ul>
        </section>
        <section class="w-window" aria-label="Attachments">
          <div class="w-head w-head--dark"><span>FILES</span></div>
          <div class="w-files" id="w-files"></div>
        </section>
        <section class="w-window" aria-label="Voice recorder">
          <div class="w-head"><span>RECORDER</span></div>
          <div class="w-rec" id="w-rec"></div>
        </section>
        <section class="w-window" aria-label="Move note">
          <div class="w-head"><span>SEND_TO</span></div>
          <div class="w-send" id="w-send"></div>
        </section>
      </aside>
    </main>
  </div>`;

  const noteEl = $('#w-note', root);
  const listEl = $('#w-list', root);
  const filesEl = $('#w-files', root);
  const recEl = $('#w-rec', root);
  const sendEl = $('#w-send', root);
  let ed = null;
  let current = null;
  let rec = null;
  let recNoteId = null;

  async function renderList() {
    const notes = await listNotes(vault.id);
    listEl.innerHTML = notes.length
      ? notes.map((n) => `<li><button class="w-item${current?.id === n.id ? ' is-on' : ''}" data-id="${n.id}">
          <span>${esc(n.title || 'UNTITLED')}</span><span class="w-item-date">${fmtShort(n.updatedAt)}</span></button></li>`).join('')
      : '<li class="w-empty">NO NOTES YET</li>';
  }

  function renderEmpty() {
    noteEl.innerHTML = `
      <div class="w-titlebar"><span class="w-stripes" aria-hidden="true"></span><span class="w-title-static">NO_NOTE_OPEN</span><span class="w-stripes" aria-hidden="true"></span></div>
      <div class="w-blank"><p style="margin:0">Pick a note from the list, or start a new one.</p><button class="w-btn w-btn--dark" data-act="new">+ NEW NOTE</button></div>`;
    renderFiles();
    renderSend();
    renderRec();
  }

  async function openNote(id) {
    await closeNote();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id) { setNoteHash(vault.id, null); renderEmpty(); renderList(); return; }
    current = n;
    setNoteHash(vault.id, n.id);
    noteEl.innerHTML = `
      <div class="w-titlebar">
        <span class="w-stripes" aria-hidden="true"></span>
        <input class="w-title" value="${esc(n.title)}" placeholder="UNTITLED" aria-label="Note title" maxlength="120">
        <span class="w-stripes" aria-hidden="true"></span>
        <button class="w-x" data-act="close" aria-label="Close note">X</button>
      </div>
      <div class="w-toolbar" role="toolbar" aria-label="Formatting">
        <button data-cmd="bold" aria-label="Bold"><b>B</b></button>
        <button data-cmd="italic" aria-label="Italic"><i>I</i></button>
        <button data-cmd="insertUnorderedList">LIST</button>
        <button data-act="img">+IMG</button>
        <button data-act="rec" class="is-dark">● REC</button>
        <button data-act="del" class="w-right">DEL</button>
      </div>
      <div class="w-paper">
        <span class="w-stamp">${fmtStamp(n.createdAt)}</span>
        <div class="w-editor" data-placeholder="start typing..."></div>
      </div>
      <div class="w-status"><span id="w-words">0 WORDS</span><span id="w-saved">SAVED</span></div>`;
    ed = mountEditor($('.w-editor', noteEl), n, {
      onStatus: (s) => { const el = $('#w-saved', noteEl); if (el) el.textContent = s; },
      onWords: (w) => { const el = $('#w-words', noteEl); if (el) el.textContent = `${w} WORD${w === 1 ? '' : 'S'}`; },
      onBlobs: renderFiles,
    });
    $('.w-title', noteEl).addEventListener('input', (e) => ed.patch({ title: e.target.value }));
    if (!n.title && !n.text) $('.w-title', noteEl).focus();
    renderList();
    renderFiles();
    renderSend();
    renderRec();
  }

  async function closeNote() {
    if (rec) await stopRec();
    if (ed) { await ed.flush(); ed.destroy(); }
    ed = null;
    current = null;
  }

  async function newNote() {
    const n = await createNote(vault.id);
    await openNote(n.id);
  }

  async function renderFiles() {
    if (!current) { filesEl.innerHTML = '<p class="w-empty">OPEN A NOTE TO SEE ITS FILES</p>'; return; }
    const id = current.id;
    const blobs = await listBlobs(id);
    if (current?.id !== id) return;
    filesEl.innerHTML = blobs.length
      ? blobs.map((b) => `<button class="w-file" data-blob="${b.id}" aria-label="Open ${esc(b.name)}">
          ${b.kind === 'image' ? `<img class="w-file-thumb" alt="" data-src="${b.id}">` : MEMO_ICON}
          <span>${esc(b.name)}</span>${b.kind === 'audio' ? `<span>${fmtDuration(b.duration)}</span>` : ''}</button>`).join('')
      : '<p class="w-empty">NO FILES. USE +IMG OR REC.</p>';
    filesEl.querySelectorAll('img[data-src]').forEach(async (img) => { img.src = await blobURL(img.dataset.src); });
    filesEl.onclick = (e) => {
      const btn = e.target.closest('[data-blob]');
      const b = btn && blobs.find((x) => x.id === btn.dataset.blob);
      if (b) openViewer(b, { onDelete: (gone) => { ed?.removeImage(gone.id); renderFiles(); } });
    };
  }

  function renderRec(active = false) {
    recEl.innerHTML = `
      <div class="w-meter" aria-hidden="true"><div class="w-meter-fill" id="w-meter"></div></div>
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
          const m = $('#w-meter', recEl); if (m) m.style.width = `${Math.round(level * 100)}%`;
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
    sendEl.innerHTML = vaults.map((v) => `<button data-move="${v.id}" ${current ? '' : 'disabled'}><span>${esc(v.name.toUpperCase())}</span><span>&gt;</span></button>`).join('');
  }

  async function addImage() {
    if (!current) return;
    const id = current.id;
    const f = await pickFile('image/*');
    if (!f || current?.id !== id) return;
    const b = await addBlob(id, f, { kind: 'image', name: await nextName(id, 'image') });
    ed.insertImage(b.id, b.name);
    renderFiles();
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

  // Toolbar buttons must not steal the text selection.
  noteEl.addEventListener('mousedown', (e) => { if (e.target.closest('.w-toolbar button')) e.preventDefault(); });

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-id]');
    if (!t) return;
    if (t.dataset.id) return openNote(t.dataset.id);
    if (t.dataset.cmd) return ed?.exec(t.dataset.cmd);
    if (t.dataset.move && current) {
      const nid = current.id;
      await closeNote();
      await moveNote(nid, t.dataset.move);
      location.hash = `#/v/${t.dataset.move}/${nid}`;
      return;
    }
    switch (t.dataset.act) {
      case 'new': return newNote();
      case 'close': await closeNote(); setNoteHash(vault.id, null); renderEmpty(); return renderList();
      case 'img': return addImage();
      case 'rec': return toggleRec();
      case 'del': return removeNote();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderList(); };
  bus.addEventListener('notes', onNotes);

  if (noteId) await openNote(noteId);
  else {
    const notes = await listNotes(vault.id);
    if (notes[0]) await openNote(notes[0].id); else { renderEmpty(); renderList(); }
  }

  return async () => {
    bus.removeEventListener('notes', onNotes);
    await closeNote();
  };
}
