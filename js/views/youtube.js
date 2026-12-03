// YouTube vault: a pipeline of video ideas (idea → script → film → edit →
// posted, or scrapped), a script editor with thumbnail + voice memo, and an upload countdown. Each video keeps its own history
// for Life's Action pages (js/life/pages.js): stage changes, every title, every thumbnail, script time, concept / channel / characters.
import {
  bus, listNotes, createNote, getNote, deleteNote, listVaults, moveNote,
  listBlobs, addBlob, nextName, blobURL, getBlob, getSetting, setSetting, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtShort, fmtDuration, pickFile, openViewer, toast, setNoteHash, audioPeaks } from '../ui.js';
import { CONCEPTS, CHANNELS, CHARACTERS, dayStr } from '../life/defs.js';

const STAGES = [
  { id: 'idea', label: 'IDEA' }, { id: 'script', label: 'SCRIPT' }, { id: 'film', label: 'FILM' },
  { id: 'edit', label: 'EDIT' }, { id: 'posted', label: 'POSTED' }, { id: 'scrapped', label: 'SCRAPPED' },
];
const TAGS = [['concept', 'Concept', CONCEPTS], ['channel', 'Channel', CHANNELS], ['characters', 'Characters', CHARACTERS]];
const IDLE = 5 * 60000; // typing gaps longer than this end a stretch of script time
const stageOf = (n) => n.meta?.stage || 'idea';
const PROGRESS = [['script', 'Script'], ['film', 'Film'], ['edit', 'Edit']];

const PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>';
const PAUSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"></path></svg>';
const MIC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3"></path></svg>';
const TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"></path></svg>';

export async function render(root, { vault, noteId }) {
  root.innerHTML = `
  <div class="yt-page">
    <nav class="yt-nav">
      <a href="#/" class="yt-back">← DRAWER</a>
      <div class="yt-brand"><b>${esc(vault.name.toUpperCase())}</b><span class="yt-pill">vault ${esc(vault.num)}</span><span class="yt-pill yt-offline offline-pill">offline · saving on device</span></div>
      <button class="yt-btn" data-act="new">+ New video idea</button>
    </nav>
    <section class="yt-pipe" id="yt-pipe" aria-label="Pipeline"></section>
    <main class="yt-main">
      <div id="yt-note" style="display:contents"></div>
      <aside class="yt-aside">
        <div class="yt-card" id="yt-count"></div>
        <div class="yt-card" id="yt-progress"></div>
        <div class="yt-card">
          <span class="yt-card-label" id="yt-list-label">ALL VIDEOS</span>
          <ul class="yt-list" id="yt-list"></ul>
        </div>
        <div class="yt-card" id="yt-arrived"></div>
      </aside>
    </main>
  </div>`;

  const pipeEl = $('#yt-pipe', root);
  const noteEl = $('#yt-note', root);
  const listEl = $('#yt-list', root);
  const progEl = $('#yt-progress', root);
  let filter = null;
  let current = null;
  let ed = null;
  let rec = null;
  let recNoteId = null;
  let player = null;
  // History for Life (meta.log / titles / thumbs / scriptMs / scriptDays). Script time: typing in the script or title, with
  // gaps over 5 minutes left out; it is added up while you type and written with the note.
  let lastType = 0;
  let titleT = null;
  const remember = (fields) => { if (ed && current) ed.patch({ meta: { ...current.meta, ...fields } }); };
  function typed() {
    const now = Date.now();
    const gap = now - lastType;
    lastType = now;
    if (!current || gap > IDLE || gap <= 0) return;
    const d = dayStr();
    const days = { ...(current.meta.scriptDays || {}) };
    days[d] = (days[d] || 0) + gap;
    current.meta = { ...current.meta, scriptMs: (current.meta.scriptMs || 0) + gap, scriptDays: days }; // saved with the next edit
  }
  function noteTitle(t) {
    const titles = Array.isArray(current?.meta.titles) ? current.meta.titles : [];
    const v = String(t || '').trim();
    if (!v || titles[titles.length - 1]?.t === v) return;
    remember({ titles: [...titles, { t: v, at: Date.now() }] });
  }

  async function renderPipe() {
    const notes = await listNotes(vault.id);
    if (!root.contains(pipeEl)) return; // left the vault meanwhile
    pipeEl.innerHTML = STAGES.map((s, i) => {
      const count = notes.filter((n) => stageOf(n) === s.id).length;
      return `<button class="yt-stage${filter === s.id ? ' is-on' : ''}" data-filter="${s.id}" aria-pressed="${filter === s.id}">
        <span class="yt-stage-label">${String(i + 1).padStart(2, '0')} · ${s.label}</span><span class="yt-stage-count">${count}</span></button>`;
    }).join('');
    const shown = filter ? notes.filter((n) => stageOf(n) === filter) : notes;
    $('#yt-list-label', root).textContent = filter ? `${STAGES.find((s) => s.id === filter).label} · ${shown.length}` : `ALL VIDEOS · ${shown.length}`;
    listEl.innerHTML = shown.length
      ? shown.map((n) => `<li><button class="yt-idea${current?.id === n.id ? ' is-on' : ''}" data-id="${n.id}"><span>${esc(n.title || 'Untitled idea')}</span><small>${STAGES.find((s) => s.id === stageOf(n)).label}</small></button></li>`).join('')
      : '<li class="yt-muted">Nothing here yet.</li>';
    const arrived = notes.filter((n) => n.movedFrom && n.movedFrom !== vault.id).slice(0, 4);
    const vaults = await listVaults();
    if (!root.contains(pipeEl)) return;
    const nameOf = (id) => vaults.find((v) => v.id === id)?.name || id;
    $('#yt-arrived', root).innerHTML = `<span class="yt-card-label">ARRIVED FROM OTHER VAULTS</span>${arrived.length
      ? arrived.map((n) => `<button class="yt-arrived" data-id="${n.id}">“${esc(n.title || 'Untitled')}” <small>from ${esc(nameOf(n.movedFrom))}</small> →</button>`).join('')
      : '<p class="yt-muted">Notes you send here from Writing show up here.</p>'}`;
  }

  async function renderCountdown() {
    const date = await getSetting(`${vault.id}.nextUpload`, '');
    let days = null;
    if (date) {
      const ms = new Date(`${date}T00:00`) - new Date(new Date().toDateString());
      days = Math.round(ms / 86400000);
    }
    const digits = days === null ? '--' : String(Math.max(0, days)).padStart(2, '0');
    $('#yt-count', root).innerHTML = `
      <span class="yt-card-label">${days !== null && days < 0 ? 'UPLOAD DATE PASSED' : 'NEXT UPLOAD IN'}</span>
      <div class="yt-digits">${[...digits].map((d) => `<span class="yt-digit">${d}</span>`).join('')}<span class="yt-cond" style="font-size:18px">DAY${days === 1 ? '' : 'S'}</span></div>
      <label class="yt-muted" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">Upload date <input type="date" class="yt-date" id="yt-date" value="${esc(date)}"></label>`;
    $('#yt-date', root).addEventListener('change', async (e) => { await setSetting(`${vault.id}.nextUpload`, e.target.value); renderCountdown(); });
  }

  function renderProgress() {
    if (!current) { progEl.innerHTML = '<span class="yt-card-label">PROGRESS</span><p class="yt-muted">Open a video to track it.</p>'; return; }
    const p = current.meta?.progress || {};
    progEl.innerHTML = `<span class="yt-card-label">PROGRESS</span>${PROGRESS.map(([k, label]) => `
      <label class="yt-prog">
        <input type="range" min="0" max="100" step="5" value="${p[k] || 0}" data-prog="${k}" aria-label="${label} progress" style="--v:${p[k] || 0}%">
        <span>${label} — <b data-pct="${k}">${p[k] || 0}%</b></span>
      </label>`).join('')}`;
  }

  progEl.addEventListener('input', (e) => {
    const k = e.target.dataset.prog;
    if (!k || !ed) return;
    const v = +e.target.value;
    const meta = { ...current.meta, progress: { ...(current.meta?.progress || {}), [k]: v } };
    ed.patch({ meta });
    e.target.style.setProperty('--v', `${v}%`);
    $(`[data-pct="${k}"]`, progEl).textContent = `${v}%`;
  });

  function renderBlank() {
    noteEl.innerHTML = `<div class="yt-note yt-blank"><h2>No video open</h2><p class="yt-muted">Pick one from the list, or start a new idea.</p><button class="yt-btn" data-act="new">+ New video idea</button></div>`;
    renderProgress();
  }

  async function openNote(id) {
    await closeNote();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id) { setNoteHash(vault.id, null); renderBlank(); renderPipe(); return; }
    current = n;
    n.meta = n.meta || {};
    setNoteHash(vault.id, n.id);
    const vaults = (await listVaults()).filter((v) => holdsNotes(v) && v.id !== vault.id);
    noteEl.innerHTML = `
    <article class="yt-note" aria-label="Video">
      <div class="yt-note-head">
        <span class="yt-cond" id="yt-head-label">${STAGES.find((s) => s.id === stageOf(n)).label} · ${fmtShort(n.updatedAt)}</span>
        <label class="sr-only" for="yt-stage">Stage</label>
        <select class="yt-stage-select" id="yt-stage">${STAGES.map((s) => `<option value="${s.id}"${stageOf(n) === s.id ? ' selected' : ''}>in ${s.label.toLowerCase()}</option>`).join('')}</select>
        <label class="sr-only" for="yt-move">Move to vault</label>
        <select class="yt-stage-select" id="yt-move" style="margin-left:0;background:var(--cream)"><option value="">move to…</option>${vaults.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select>
        <button class="yt-icon-btn" data-act="del" aria-label="Delete video">${TRASH}</button>
      </div>
      <div class="yt-body">
        <input class="yt-title" value="${esc(n.title)}" placeholder="Video title" aria-label="Video title" maxlength="140">
        <div class="yt-tags">${TAGS.map(([k, label, list]) => `<label><span class="sr-only">${label}</span><select class="yt-stage-select" data-tag="${k}"><option value="">${label.toLowerCase()}…</option>${list.map((x) => `<option${n.meta[k] === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`).join('')}</div>
        <div class="yt-tools" role="toolbar" aria-label="Formatting">
          <button data-cmd="bold" aria-label="Bold (beat label)"><b>B</b></button>
          <button data-cmd="italic" aria-label="Italic"><i>I</i></button>
          <button data-cmd="insertUnorderedList">List</button>
          <button data-act="img">+ Image</button>
        </div>
        <div class="yt-editor" data-placeholder="HOOK — … then BEAT 1, BEAT 2 (bold a word to make it a beat label)"></div>
        <div class="yt-media">
          <button class="yt-thumb" id="yt-thumb" aria-label="Thumbnail"></button>
          <div class="yt-memo" id="yt-memo"></div>
        </div>
        <div class="yt-chips" id="yt-chips"></div>
      </div>
      <div class="yt-foot"><span id="yt-words">0 words</span><span id="yt-saved">Saved</span></div>
    </article>`;
    ed = mountEditor($('.yt-editor', noteEl), n, {
      onStatus: (s) => { const el = $('#yt-saved', noteEl); if (el) el.textContent = s === 'SAVED' ? 'Saved' : 'Saving…'; },
      onWords: (w) => { const el = $('#yt-words', noteEl); if (el) el.textContent = `${w} word${w === 1 ? '' : 's'}`; },
      onBlobs: renderMedia,
    });
    $('.yt-title', noteEl).addEventListener('input', (e) => {
      typed();
      ed.patch({ title: e.target.value });
      clearTimeout(titleT);
      titleT = setTimeout(() => noteTitle(e.target.value), 2500); // a title counts once you stop typing it
    });
    $('.yt-editor', noteEl).addEventListener('input', typed);
    noteEl.querySelectorAll('[data-tag]').forEach((s) => s.addEventListener('change', () => remember({ [s.dataset.tag]: s.value })));
    if (n.title && !n.meta.titles?.length) remember({ titles: [{ t: n.title.trim(), at: n.updatedAt || Date.now() }] });
    if (!n.meta.log?.length) remember({ log: [{ s: stageOf(n), at: n.updatedAt || Date.now() }] });
    $('#yt-stage', noteEl).addEventListener('change', (e) => {
      const log = Array.isArray(current.meta.log) ? current.meta.log : [];
      ed.patch({ meta: { ...current.meta, stage: e.target.value, log: [...log, { s: e.target.value, at: Date.now() }] } });
      $('#yt-head-label', noteEl).textContent = `${STAGES.find((s) => s.id === e.target.value).label} · ${fmtShort(Date.now())}`;
      ed.flush().then(renderPipe);
    });
    $('#yt-move', noteEl).addEventListener('change', async (e) => {
      const to = e.target.value;
      if (!to) return;
      const nid = current.id;
      await closeNote();
      await moveNote(nid, to);
      location.hash = `#/v/${to}/${nid}`;
    });
    if (!n.title) $('.yt-title', noteEl).focus();
    renderMedia();
    renderProgress();
    renderPipe();
  }

  async function closeNote() {
    clearTimeout(titleT);
    if (current && ed) { const t = $('.yt-title', noteEl)?.value; if (t) noteTitle(t); }
    lastType = 0;
    if (rec) await stopRec();
    if (player) { player.pause(); player = null; }
    if (ed) { await ed.flush(); ed.destroy(); }
    ed = null;
    current = null;
  }

  async function renderMedia() {
    if (!current) return;
    const id = current.id;
    const blobs = await listBlobs(id);
    if (current?.id !== id) return;
    const images = blobs.filter((b) => b.kind === 'image');
    const audios = blobs.filter((b) => b.kind === 'audio');

    // thumbnail
    const thumbEl = $('#yt-thumb', noteEl);
    let thumb = current.meta.thumb && images.find((b) => b.id === current.meta.thumb);
    if (!thumb) thumb = images[0];
    if (thumb) {
      thumbEl.innerHTML = `<img alt="Thumbnail sketch">`;
      thumbEl.firstChild.src = await blobURL(thumb.id);
      thumbEl.dataset.blob = thumb.id;
    } else {
      thumbEl.textContent = '+ THUMBNAIL SKETCH';
      delete thumbEl.dataset.blob;
    }

    // voice memo
    const memo = audios[audios.length - 1];
    const memoEl = $('#yt-memo', noteEl);
    memoEl.innerHTML = `
      <span class="yt-cond" style="font-size:13px" id="yt-memo-label">${rec ? 'RECORDING · <span id="yt-rec-t">00:00</span>' : memo ? `VOICE MEMO · ${fmtDuration(memo.duration)}` : 'NO VOICE MEMO YET'}</span>
      <div class="yt-wave" id="yt-wave" aria-hidden="true">${Array.from({ length: 40 }, () => '<span style="height:6%"></span>').join('')}</div>
      <div class="yt-memo-row">
        <button class="yt-round" data-act="play" aria-label="Play voice memo" ${memo && !rec ? '' : 'disabled'}>${PLAY}</button>
        <button class="yt-round${rec ? ' is-live' : ''}" data-act="rec" aria-label="${rec ? 'Stop recording' : 'Record voice memo'}">${rec ? '■' : MIC}</button>
      </div>`;
    if (memo && !rec) {
      memoEl.dataset.blob = memo.id;
      const peaks = await audioPeaks(memo.blob, 40);
      $('#yt-wave', memoEl).innerHTML = peaks.map((p) => `<span style="height:${Math.max(6, Math.round(p * 100))}%"></span>`).join('');
    }

    // all attachments as chips
    $('#yt-chips', noteEl).innerHTML = blobs.map((b) => `<button class="yt-chip" data-blob="${b.id}">${esc(b.name)}${b.kind === 'audio' ? ` · ${fmtDuration(b.duration)}` : ''}</button>`).join('');
  }

  async function addImage(asThumb) {
    if (!current) return;
    const id = current.id;
    const f = await pickFile('image/*');
    if (!f || current?.id !== id) return;
    const b = await addBlob(id, f, { kind: 'image', name: await nextName(id, 'image') });
    if (asThumb) ed.patch({ meta: { ...current.meta, thumb: b.id, thumbs: [...(current.meta.thumbs || []), { id: b.id, at: Date.now() }] } });
    else ed.insertImage(b.id, b.name);
    renderMedia();
  }

  async function toggleRec() {
    if (rec) { await stopRec(); return; }
    if (!current) return;
    try {
      recNoteId = current.id;
      if (player) { player.pause(); player = null; }
      rec = await startRecording({
        onTick: (s, level) => {
          const t = $('#yt-rec-t', noteEl); if (t) t.textContent = fmtDuration(s);
          const w = $('#yt-wave', noteEl);
          if (w) { const bars = w.children; for (let i = 0; i < bars.length - 1; i++) bars[i].style.height = bars[i + 1].style.height; bars[bars.length - 1].style.height = `${Math.max(6, Math.round(level * 100))}%`; }
        },
      });
      renderMedia();
    } catch {
      rec = null;
      toast('Could not use the microphone. Check the browser permission.');
    }
  }

  async function stopRec() {
    const r = rec;
    rec = null;
    const { blob, seconds } = await r.stop();
    if (blob.size && recNoteId) await addBlob(recNoteId, blob, { kind: 'audio', name: await nextName(recNoteId, 'audio'), duration: seconds });
    renderMedia();
  }

  async function togglePlay(btn) {
    const memoId = $('#yt-memo', noteEl)?.dataset.blob;
    if (!memoId) return;
    if (player && !player.paused) { player.pause(); btn.innerHTML = PLAY; return; }
    player = new Audio(await blobURL(memoId));
    player.onended = () => { btn.innerHTML = PLAY; };
    player.play().then(() => { btn.innerHTML = PAUSE; }).catch(() => toast('The browser blocked playback. Press play again.'));
  }

  async function removeNote() {
    if (!current || !confirm(`Delete "${current.title || 'Untitled idea'}"?`)) return;
    const id = current.id;
    await closeNote();
    await deleteNote(id);
    setNoteHash(vault.id, null);
    renderBlank();
    renderPipe();
  }

  root.addEventListener('mousedown', (e) => { if (e.target.closest('.yt-tools button')) e.preventDefault(); });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.id) return openNote(t.dataset.id);
    if (t.dataset.filter) { filter = filter === t.dataset.filter ? null : t.dataset.filter; return renderPipe(); }
    if (t.dataset.cmd) return ed?.exec(t.dataset.cmd);
    if (t.dataset.blob && !t.dataset.act && t.id !== 'yt-thumb') {
      const b = await getBlob(t.dataset.blob);
      if (b) openViewer(b, { onDelete: (g) => { ed?.removeImage(g.id); renderMedia(); } });
      return;
    }
    if (t.id === 'yt-thumb') {
      if (t.dataset.blob) {
        const b = await getBlob(t.dataset.blob);
        if (b) openViewer(b, { onDelete: (g) => { ed?.removeImage(g.id); if (current?.meta.thumb === g.id) ed.patch({ meta: { ...current.meta, thumb: null } }); renderMedia(); } });
      } else addImage(true);
      return;
    }
    switch (t.dataset.act) {
      case 'new': {
        const n = await createNote(vault.id, { meta: { stage: filter || 'idea' } });
        return openNote(n.id);
      }
      case 'img': return addImage(false);
      case 'rec': return toggleRec();
      case 'play': return togglePlay(t);
      case 'del': return removeNote();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderPipe(); };
  bus.addEventListener('notes', onNotes);

  renderCountdown();
  if (noteId) await openNote(noteId);
  else {
    const notes = await listNotes(vault.id);
    if (notes[0]) await openNote(notes[0].id); else { renderBlank(); renderPipe(); }
  }

  return async () => {
    bus.removeEventListener('notes', onNotes);
    await closeNote();
  };
}
