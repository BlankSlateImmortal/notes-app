// YouTube vault (mockup Y1): a production desk. A film-strip pipeline (idea → script → film → edit → posted, or scrapped),
// the video window with a stage stepper, title history, tag chips, beats from the script's bold words beside the script,
// thumbnail versions (one live), every recording with its waveform, script time; beside it the flip-digit upload countdown,
// tape-meter progress, a corkboard of loose ideas (notes with meta.loose: no stage until "make it a video"), all videos, and
// what arrived from other vaults. Each video keeps its history for Life's Action pages (js/life/pages.js): stage changes, every
// title, every thumbnail, script time, concept / channel / characters.
import {
  bus, listNotes, createNote, getNote, saveNote, deleteNote, listVaults, moveNote,
  listBlobs, addBlob, nextName, blobURL, getBlob, getSetting, setSetting, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtShort, fmtDuration, pickFile, openViewer, toast, setNoteHash, audioPeaks } from '../ui.js';
import { CONCEPTS, CHANNELS, CHARACTERS, dayStr } from '../life/defs.js';
import { mountCanvas } from './canvas.js';
import { framesProgress } from '../canvas-model.js';
import { sideData, sideHtml, wireSide } from './video-side.js';
import { fileItem } from '../stars/page-actions.js';
import { fmtDay } from '../stars/planner.js';

const STAGES = [
  { id: 'idea', label: 'IDEA' }, { id: 'script', label: 'SCRIPT' }, { id: 'film', label: 'FILM' },
  { id: 'edit', label: 'EDIT' }, { id: 'ready', label: 'READY' }, { id: 'scheduled', label: 'SCHEDULED' }, { id: 'posted', label: 'LIVE' }, { id: 'scrapped', label: 'SCRAPPED' },
];
const TAGS = [['concept', 'Concept', CONCEPTS], ['channel', 'Channel', CHANNELS], ['characters', 'Characters', CHARACTERS]];
const IDLE = 5 * 60000; // typing gaps longer than this end a stretch of script time
const stageOf = (n) => n.meta?.stage || 'idea';
const isLoose = (n) => !!n.meta?.loose;
const isCanvasNote = (n) => n.meta?.kind === 'canvas'; // a video's own canvas (its cabinet's Canvas part): not a video
const PROGRESS = [['script', 'Script'], ['film', 'Film'], ['edit', 'Edit']];
const WPM = 150; // read-aloud speed for beat times

const PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>';
const PAUSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"></path></svg>';
const fmtMs = (ms) => { const m = Math.round((ms || 0) / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} m`; };
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/** Beats: each paragraph that starts with a bold word becomes a beat; its time is where it starts when read aloud. */
export function beatsOf(html) {
  const t = document.createElement('template');
  t.innerHTML = html || '';
  const out = [];
  let words = 0;
  for (const p of t.content.querySelectorAll('p, div, li, h1, h2, h3')) {
    const first = p.firstElementChild;
    const text = p.textContent.trim();
    if (first && /^(B|STRONG)$/.test(first.tagName) && text.startsWith(first.textContent.trim()) && first.textContent.trim()) {
      out.push({ label: first.textContent.trim().replace(/[:\-–—]+$/, ''), at: (words / WPM) * 60 });
    }
    words += (text.match(/\S+/g) || []).length;
  }
  return { beats: out, words };
}

export async function render(root, { vault, noteId, part }) {
  if (!noteId) return (await import('./yt-room.js')).render(root, { vault }); // board Y4: the room is the posted videos
  if (noteId === 'cabinet' || noteId === 'tray') return (await import('./yt-cabinet.js')).render(root, { vault, noteId, part }); // board Y5
  if (noteId !== 'desk') return (await import('./yt-video.js')).render(root, { vault, noteId, part }); // board Y3: one video, its own page
  noteId = null; // the production desk (#/v/youtube/desk): stage strip, loose ideas, every video, an editor beside them
  root.innerHTML = `
  <div class="yt-page">
    <nav class="yt-nav">
      <a href="#/" class="yt-back">← STAR</a>
      <b class="yt-word">${esc(vault.name.toUpperCase())}</b><span class="yt-pill">vault ${esc(vault.num)}</span><span class="yt-pill yt-offline offline-pill">offline · saving on device</span>
      <span class="yt-nav-r"><button class="yt-btn yt-btn--light" data-act="jot">+ Jot an idea</button><button class="yt-btn" data-act="new">+ New video</button></span>
    </nav>
    <section class="yt-strip" id="yt-pipe" aria-label="Pipeline"></section>
    <main class="yt-main">
      <div id="yt-note" class="yt-notewrap"></div>
      <aside class="yt-aside">
        <div class="yt-card" id="yt-side"></div>
        <div class="yt-pair"><div class="yt-card" id="yt-count"></div><div class="yt-card" id="yt-progress"></div></div>
        <section class="yt-win yt-loose" aria-label="Loose ideas">
          <div class="yt-bar"><span class="yt-lbl" id="yt-loose-label">LOOSE IDEAS · NO STAGE NEEDED</span><span class="yt-lines" aria-hidden="true"></span></div>
          <form class="yt-jot" id="yt-jot"><input id="yt-jot-in" placeholder="Jot an idea, press Enter" aria-label="Jot an idea" maxlength="140"></form>
          <div class="yt-cork" id="yt-cork"></div>
        </section>
        <div class="yt-card"><span class="yt-card-label" id="yt-list-label">ALL VIDEOS</span><ul class="yt-list" id="yt-list"></ul></div>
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
  let playingId = null;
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
    renderWas();
  }

  async function renderPipe() {
    const all = (await listNotes(vault.id)).filter((n) => !isCanvasNote(n));
    if (!root.contains(pipeEl)) return; // left the vault meanwhile
    const notes = all.filter((n) => !isLoose(n));
    const loose = all.filter(isLoose);
    pipeEl.innerHTML = STAGES.map((s) => {
      const here = notes.filter((n) => stageOf(n) === s.id);
      const sub = s.id === 'posted' && here[0] ? [`Last: ${here[0].title || 'Untitled'} · ${fmtShort(here[0].updatedAt)}`] : here.slice(0, 2).map((n) => n.title || 'Untitled idea');
      return `<button class="yt-stg${filter === s.id ? ' is-on' : ''}${s.id === 'scrapped' ? ' is-scr' : ''}" data-filter="${s.id}" aria-pressed="${filter === s.id}">
        <span class="yt-stg-h"><span>${s.label}</span><b>${here.length}</b></span>${sub.map((t) => `<span class="yt-stg-t">${esc(t)}</span>`).join('') || `<span class="yt-stg-t">${s.id === 'scrapped' ? 'Bring one back any time' : 'Nothing here'}</span>`}</button>`;
    }).join('');
    const shown = filter ? notes.filter((n) => stageOf(n) === filter) : notes;
    $('#yt-list-label', root).textContent = filter ? `${STAGES.find((s) => s.id === filter).label} · ${shown.length}` : `ALL VIDEOS · ${shown.length}`;
    listEl.innerHTML = shown.length
      ? shown.map((n) => `<li><button class="yt-vid yt-vid--${stageOf(n)}${current?.id === n.id ? ' is-on' : ''}" data-id="${n.id}"><i aria-hidden="true"></i><span>${esc(n.title || 'Untitled idea')}</span><small>${STAGES.find((s) => s.id === stageOf(n)).label}${n.movedFrom && n.movedFrom !== vault.id ? ' · FROM ' + esc(n.movedFrom.toUpperCase()) : ''}</small></button></li>`).join('')
      : '<li class="yt-muted">Nothing here yet.</li>';
    $('#yt-loose-label', root).textContent = `LOOSE IDEAS · NO STAGE NEEDED · ${loose.length}`;
    $('#yt-cork', root).innerHTML = loose.length
      ? loose.map((n, i) => `<div class="yt-slip" style="--r:${[-2, 1.5, -1, 2, -1.5, 1][i % 6]}deg"><button class="yt-slip-t" data-id="${n.id}">${esc(n.title || 'Untitled')}</button>
          <span class="yt-slip-acts"><button data-promote="${n.id}">→ MAKE IT A VIDEO</button><button data-unslip="${n.id}" aria-label="Throw away ${esc(n.title || 'this idea')}">×</button></span></div>`).join('')
      : '<p class="yt-muted yt-cork-empty">Pin a loose idea here. It needs no stage until it becomes a video.</p>';
    const arrived = notes.filter((n) => n.movedFrom && n.movedFrom !== vault.id || n.meta?.fromCanvas).slice(0, 4);
    const vaults = await listVaults();
    if (!root.contains(pipeEl)) return;
    const nameOf = (id) => vaults.find((v) => v.id === id)?.name || id;
    $('#yt-arrived', root).innerHTML = `<span class="yt-card-label">ARRIVED FROM OTHER VAULTS</span>${arrived.length
      ? arrived.map((n) => `<button class="yt-arrived" data-id="${n.id}">“${esc(n.title || 'Untitled')}” <small>from ${n.meta?.fromCanvas ? 'a Writing canvas' : esc(nameOf(n.movedFrom))}</small> →</button>`).join('')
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
      <div class="yt-digits">${[...digits].map((d) => `<span class="yt-digit">${d}</span>`).join('')}<span class="yt-cond yt-days">DAY${days === 1 ? '' : 'S'}</span></div>
      <label class="yt-muted yt-datel">Upload date <input type="date" class="yt-date" id="yt-date" value="${esc(date)}"></label>`;
    $('#yt-date', root).addEventListener('change', async (e) => { await setSetting(`${vault.id}.nextUpload`, e.target.value); renderCountdown(); });
  }

  /* ---------- the side panel (plan S5.1, S6.1) ---------- */
  const sideEl = $('#yt-side', root);
  const counts = { frames: '–', recs: 0, thumbs: 0 };
  let sideSeq = 0, sideMsg = '';
  async function renderSide() {
    const seq = ++sideSeq;
    if (!current || isLoose(current)) { sideEl.innerHTML = '<span class="yt-card-label">THIS VIDEO · WHERE IT STANDS</span><p class="yt-muted">Open a video to see where it stands.</p>'; return; }
    const note = current;
    const d = await sideData(note, vault);
    if (seq !== sideSeq || current !== note || !root.contains(sideEl)) return;
    sideEl.innerHTML = sideHtml(note, d, counts) + (sideMsg ? `<p class="yt-planline">${esc(sideMsg)}</p>` : '');
    sideEl._d = d;
  }
  wireSide(sideEl, { get cab() { return sideEl._d?.cab; }, get links() { return sideEl._d?.links || []; }, get item() { return sideEl._d?.item; } }, {
    patch: (m) => { if (!current || !ed) return; const meta = { ...current.meta }; Object.entries(m).forEach(([k, v]) => { if (v === undefined) delete meta[k]; else meta[k] = v; }); ed.patch({ meta }); ed.flush().then(() => { renderSide(); renderPipe(); }); },
    file: async (cab) => { try { await fileItem('youtube', current.id, cab); const fresh = await getNote(current.id); if (fresh) current.meta = { ...fresh.meta }; sideMsg = ''; renderSide(); return ''; } catch (e) { return e.message; } },
    say: (msg) => { sideMsg = msg; renderSide(); },
  });

  root.addEventListener('dragover', (e) => { if (e.target.closest('#yt-thumbcard') && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.target.closest('#yt-thumbcard').classList.add('is-drop'); } });
  root.addEventListener('dragleave', (e) => e.target.closest?.('#yt-thumbcard')?.classList.remove('is-drop'));
  root.addEventListener('drop', (e) => { // a thumbnail made elsewhere (Pixlr) dropped on the card becomes a new version
    const card = e.target.closest('#yt-thumbcard'); if (!card) return;
    e.preventDefault(); card.classList.remove('is-drop');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) addImage(true, f);
  });

  function renderProgress() {
    if (!current) { progEl.innerHTML = '<span class="yt-card-label">PROGRESS · THIS VIDEO</span><p class="yt-muted">Open a video to track it.</p>'; return; }
    const p = current.meta?.progress || {};
    progEl.innerHTML = `<span class="yt-card-label">PROGRESS · THIS VIDEO</span>${PROGRESS.map(([k, label]) => `
      <label class="yt-meter"><span>${label}</span>
        <input type="range" min="0" max="100" step="5" value="${p[k] || 0}" data-prog="${k}" aria-label="${label} progress" style="--v:${p[k] || 0}%">
        <b data-pct="${k}">${p[k] || 0}%</b>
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
    renderSide();
    noteEl.innerHTML = `<div class="yt-win yt-note yt-blank"><h2>No video open</h2><p class="yt-muted">Pick one from the strip or the list, or start a new one.</p><button class="yt-btn" data-act="new">+ New video</button></div>`;
    renderProgress();
  }

  function stepper(n) {
    const at = STAGES.findIndex((s) => s.id === stageOf(n));
    return `<div class="yt-steps" role="group" aria-label="Stage">${STAGES.filter((s) => s.id !== 'scrapped').map((s, i) => `<button class="yt-step${s.id === stageOf(n) ? ' is-on' : i < at && stageOf(n) !== 'scrapped' ? ' is-done' : ''}" data-stage="${s.id}" aria-pressed="${s.id === stageOf(n)}">${s.label}</button>`).join('')}<button class="yt-step${stageOf(n) === 'scrapped' ? ' is-on' : ''}" data-stage="scrapped" aria-pressed="${stageOf(n) === 'scrapped'}">✕ SCRAP</button></div>`;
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
    <article class="yt-win yt-note" aria-label="Video">
      <div class="yt-bar yt-bar--note">
        <span class="yt-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="yt-lbl" id="yt-head-label">${isLoose(n) ? 'LOOSE IDEA' : `IN ${STAGES.find((s) => s.id === stageOf(n)).label}`} · EDITED ${fmtShort(n.updatedAt)}</span>
        <span class="yt-lines" aria-hidden="true"></span>
        ${isLoose(n) ? `<button class="yt-step is-on" data-promote="${n.id}">→ MAKE IT A VIDEO</button>` : stepper(n)}
        <label class="sr-only" for="yt-move">Move to vault</label>
        <select class="yt-sel" id="yt-move"><option value="">move to…</option>${vaults.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select>
        <button class="yt-sel" data-act="del">Delete</button>
      </div>
      <div class="yt-body">
        <input class="yt-title" value="${esc(n.title)}" placeholder="Video title" aria-label="Video title" maxlength="140">
        <p class="yt-was" id="yt-was"></p>
        <div class="yt-tags">${TAGS.map(([k, label, list]) => `<label class="yt-chip"><i>${label.toLowerCase()}</i><select data-tag="${k}" aria-label="${label}"><option value="">—</option>${list.map((x) => `<option${n.meta[k] === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`).join('')}</div>
        <div class="yt-desk">
          <nav class="yt-beats" id="yt-beats" aria-label="Beats"></nav>
          <div class="yt-script">
            <div class="yt-tools" role="toolbar" aria-label="Formatting">
              <button data-cmd="bold" aria-label="Bold (beat label)"><b>B</b></button>
              <button data-cmd="italic" aria-label="Italic"><i>I</i></button>
              <button data-cmd="insertUnorderedList">List</button>
              <button data-act="img">+ Image</button>
            </div>
            <div class="yt-editor" data-placeholder="HOOK — … then BEAT 1, BEAT 2 (bold the first word of a line to make it a beat)"></div>
          </div>
        </div>
        <div class="yt-media">
          <div class="yt-mcard" id="yt-thumbcard"><span class="yt-card-label" id="yt-thumbs-label">THUMBNAILS</span><div class="yt-thumbs" id="yt-thumbs"></div><p class="yt-muted yt-pix"><a href="https://pixlr.com/e/" target="_blank" rel="noopener">OPEN PIXLR ↗</a> · make it there, export, then drop the file here</p></div>
          <div class="yt-mcard"><span class="yt-card-label" id="yt-recs-label">RECORDINGS</span><div id="yt-recs"></div></div>
        </div>
        <section class="yt-mcard yt-cvcard" id="yt-cvcard" aria-label="Canvas">
          <div class="yt-cvhead"><span class="yt-card-label">CANVAS · STORYBOARD</span><span class="yt-cvprog" id="yt-cvprog" aria-live="polite"></span></div>
          <div class="yt-cvbar" aria-hidden="true"><i id="yt-cvbar"></i></div>
          <div class="yt-cvhost" id="yt-cv"></div>
        </section>
        <div class="yt-chips" id="yt-chips"></div>
      </div>
      <div class="yt-foot"><span id="yt-words">0 words</span><span>Script time <b id="yt-stime">${fmtMs(n.meta.scriptMs)}</b> (counted while you type)</span><span id="yt-started"></span><span id="yt-saved" class="yt-r">Saved</span></div>
    </article>`;
    ed = mountEditor($('.yt-editor', noteEl), n, {
      onStatus: (s) => { const el = $('#yt-saved', noteEl); if (el) el.textContent = s === 'SAVED' ? 'Saved' : 'Saving…'; if (s === 'SAVED') { const t = $('#yt-stime', noteEl); if (t) t.textContent = fmtMs(current?.meta.scriptMs); } },
      onWords: (w) => { const el = $('#yt-words', noteEl); if (el) el.textContent = `${w} word${w === 1 ? '' : 's'}`; },
      onBlobs: renderMedia,
      onChange: () => renderBeats(),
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
    if (!n.meta.log?.length && !isLoose(n)) remember({ log: [{ s: stageOf(n), at: n.updatedAt || Date.now() }] });
    $('#yt-move', noteEl).addEventListener('change', async (e) => {
      const to = e.target.value;
      if (!to) return;
      const nid = current.id, title = current.title;
      await closeNote();
      await moveNote(nid, to);
      location.hash = `#/v/${to}/${nid}`;
      import('../cutscene/cargo.js').then((m) => m.moved(title, to)).catch(() => {}); // 11.1: the cargo box (the move is already saved)
    });
    const started = n.meta.log?.[0]?.at || n.createdAt;
    $('#yt-started', noteEl).textContent = started ? `Started ${fmtShort(started)}` : '';
    if (!n.title) $('.yt-title', noteEl).focus();
    renderWas();
    renderBeats();
    renderMedia();
    renderProgress();
    renderSide();
    renderPipe();
    await renderCanvasPart();
    focusPart();
  }

  /* ---------- the Canvas part of this video's cabinet (plan 4.2, 4.3) ---------- */
  let cvh = null; // the mounted canvas
  const paintFrames = (p) => {
    const el = $('#yt-cvprog', noteEl), bar = $('#yt-cvbar', noteEl);
    counts.frames = p.total ? `${p.cut} / ${p.total}` : '–';
    const sf = $('[data-side="frames"]', root); if (sf) sf.textContent = counts.frames;
    if (el) el.textContent = p.total ? `${p.cut} OF ${p.total} FRAMES IN CUT · ${p.shot} SHOT · ${p.drawn} DRAWN · ${p.secs} S` : 'NO FRAMES YET: ADD A FRAME TO THE CANVAS';
    if (bar) bar.style.width = `${p.pct}%`;
  };
  async function renderCanvasPart() {
    cvh?.flush?.(); cvh?.destroy?.(); cvh = null;
    const host = $('#yt-cv', noteEl);
    if (!host || !current) return;
    const vid = current;
    const cn = (await listNotes(vault.id)).find((n) => isCanvasNote(n) && n.meta?.forVideo === vid.id);
    if (current !== vid) return;
    if (!cn) {
      host.className = 'yt-cvhost is-empty';
      host.innerHTML = '<button class="yt-btn" data-act="startcv">+ START A CANVAS FOR THIS VIDEO</button><p class="yt-muted">Frames, cards and arrows for this video. Mark each frame drawn, shot or in cut to see how far along it is.</p>';
      paintFrames({ total: 0, cut: 0, shot: 0, drawn: 0, secs: 0, pct: 0 });
      return;
    }
    host.className = 'yt-cvhost';
    host.innerHTML = '';
    cvh = mountCanvas(host, cn, {
      vaultId: vault.id,
      onStatus: () => {},
      onOpenNote: (id) => { location.hash = `#/v/${encodeURIComponent(vault.id)}/${encodeURIComponent(id)}`; },
      onFrames: (p) => paintFrames(p),
    });
    paintFrames(framesProgress(cn.meta.canvas));
  }
  async function startCanvas() {
    if (!current) return;
    await createNote(vault.id, { title: `${current.title || 'Video'} · canvas`, meta: { kind: 'canvas', forVideo: current.id } });
    await renderCanvasPart();
  }
  // the cabinet's folder you came in by (#/v/youtube/<id>/<part>) decides where the page rests
  function focusPart() {
    const to = { script: '.yt-editor', canvas: '#yt-cvcard', recordings: '#yt-recs-label', thumbnails: '#yt-thumbs-label' }[part];
    if (!to) return;
    part = null;
    requestAnimationFrame(() => { const el = $(to, noteEl); el?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  }

  function setStage(s) {
    if (!current || !ed) return;
    const log = Array.isArray(current.meta.log) ? current.meta.log : [];
    if (stageOf(current) === s && log.length) return;
    const extra = s === 'posted' ? { postedAt: fmtDay(new Date()) } : {};
    ed.patch({ meta: { ...current.meta, ...extra, stage: s, log: [...log, { s, at: Date.now() }] } });
    $('#yt-head-label', noteEl).textContent = `IN ${STAGES.find((x) => x.id === s).label} · EDITED ${fmtShort(Date.now())}`;
    const steps = $('.yt-steps', noteEl);
    if (steps) steps.outerHTML = stepper(current);
    ed.flush().then(renderPipe);
  }

  function renderWas() {
    const el = $('#yt-was', noteEl); if (!el || !current) return;
    const titles = (current.meta.titles || []).map((t) => t.t);
    const older = titles.slice(0, -1).reverse().slice(0, 2);
    el.innerHTML = titles.length > 1 ? `Title v${titles.length} · was ${older.map((t) => `<b>“${esc(t)}”</b>`).join(', ')} · Life keeps them all` : '';
  }

  function renderBeats() {
    const el = $('#yt-beats', noteEl); if (!el || !ed) return;
    const { beats, words } = beatsOf(ed.el.innerHTML);
    el.innerHTML = `<span class="yt-lbl yt-lbl--rust">BEATS · FROM BOLD WORDS</span>${beats.length
      ? beats.map((b, i) => `<button class="yt-beat" data-beat="${i}"><span>${esc(b.label)}</span><small>${clock(b.at)}</small></button>`).join('')
      : '<p class="yt-muted">Bold the first word of a line (HOOK, BEAT 1…) and it shows up here with its time.</p>'}
      <small class="yt-beats-foot">≈ ${Math.max(1, Math.round(words / WPM))} min read aloud</small>`;
  }

  async function closeNote() {
    clearTimeout(titleT);
    if (current && ed) { const t = $('.yt-title', noteEl)?.value; if (t) noteTitle(t); }
    lastType = 0;
    if (rec) await stopRec();
    if (player) { player.pause(); player = null; playingId = null; }
    if (ed) { await ed.flush(); ed.destroy(); }
    ed = null;
    if (cvh) { cvh.flush?.(); cvh.destroy?.(); cvh = null; }
    current = null;
  }

  async function renderMedia() {
    if (!current) return;
    const id = current.id;
    const blobs = await listBlobs(id);
    if (current?.id !== id) return;
    const images = blobs.filter((b) => b.kind === 'image');
    const audios = blobs.filter((b) => b.kind === 'audio');
    counts.recs = audios.length;

    // thumbnail versions: every image added as a thumbnail (meta.thumbs), oldest first; one is live (meta.thumb)
    const thumbIds = (current.meta.thumbs || []).map((t) => t.id).filter((tid) => images.some((b) => b.id === tid));
    if (current.meta.thumb && !thumbIds.includes(current.meta.thumb) && images.some((b) => b.id === current.meta.thumb)) thumbIds.push(current.meta.thumb);
    const live = current.meta.thumb && thumbIds.includes(current.meta.thumb) ? current.meta.thumb : thumbIds[thumbIds.length - 1];
    counts.thumbs = thumbIds.length; renderSide();
    $('#yt-thumbs-label', noteEl).textContent = `THUMBNAILS · ${thumbIds.length} VERSION${thumbIds.length === 1 ? '' : 'S'}`;
    const tEl = $('#yt-thumbs', noteEl);
    tEl.innerHTML = thumbIds.map((tid, i) => `<button class="yt-th${tid === live ? ' is-live' : ''}" data-thumb="${tid}" aria-label="Thumbnail version ${i + 1}${tid === live ? ' (live)' : ''}"><img alt=""><em>v${i + 1}${tid === live ? ' · NOW' : ''}</em></button>`).join('')
      + '<button class="yt-th yt-th--add" data-act="thumb" aria-label="Add a thumbnail version">+</button>';
    for (const b of tEl.querySelectorAll('[data-thumb] img')) b.src = await blobURL(b.parentElement.dataset.thumb);

    // every recording, each with its own waveform and play button
    $('#yt-recs-label', noteEl).textContent = `RECORDINGS · ALL ${audios.length}`;
    const rEl = $('#yt-recs', noteEl);
    rEl.innerHTML = audios.map((a) => `<div class="yt-memo"><button class="yt-round" data-playid="${a.id}" aria-label="Play ${esc(a.name)}">${playingId === a.id ? PAUSE : PLAY}</button><div class="yt-wave" data-wave="${a.id}" aria-hidden="true"></div><span>${fmtDuration(a.duration)}</span></div>`).join('')
      + `<div class="yt-memo yt-memo--rec"><button class="yt-round yt-round--rec${rec ? ' is-live' : ''}" data-act="rec" aria-label="${rec ? 'Stop recording' : 'Record a new take'}">${rec ? '■' : '●'}</button><div class="yt-wave" id="yt-wave" aria-hidden="true">${rec ? Array.from({ length: 40 }, () => '<i style="height:8%"></i>').join('') : ''}</div><span id="yt-rec-t">${rec ? '00:00' : 'Record a new take'}</span></div>`;
    for (const w of rEl.querySelectorAll('[data-wave]')) {
      const a = audios.find((x) => x.id === w.dataset.wave);
      const peaks = await audioPeaks(a.blob, 40);
      w.innerHTML = peaks.map((p) => `<i style="height:${Math.max(8, Math.round(p * 100))}%"></i>`).join('');
    }

    // all attachments as chips
    $('#yt-chips', noteEl).innerHTML = blobs.map((b) => `<button class="yt-chip yt-chip--file" data-blob="${b.id}">${esc(b.name)}${b.kind === 'audio' ? ` · ${fmtDuration(b.duration)}` : ''}</button>`).join('');
  }

  async function addImage(asThumb, dropped) {
    if (!current) return;
    const id = current.id;
    const f = dropped || await pickFile('image/*');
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
      if (player) { player.pause(); player = null; playingId = null; }
      rec = await startRecording({
        onTick: (s, level) => {
          const t = $('#yt-rec-t', noteEl); if (t) t.textContent = fmtDuration(s);
          const w = $('#yt-wave', noteEl);
          if (w && w.children.length) { const bars = w.children; for (let i = 0; i < bars.length - 1; i++) bars[i].style.height = bars[i + 1].style.height; bars[bars.length - 1].style.height = `${Math.max(8, Math.round(level * 100))}%`; }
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

  async function togglePlay(id) {
    if (player && playingId === id && !player.paused) { player.pause(); playingId = null; renderMedia(); return; }
    if (player) player.pause();
    player = new Audio(await blobURL(id));
    playingId = id;
    player.onended = () => { playingId = null; renderMedia(); };
    player.play().then(renderMedia).catch(() => { playingId = null; toast('The browser blocked playback. Press play again.'); });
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

  async function promote(id) {
    const n = await getNote(id);
    if (!n) return;
    n.meta = { ...n.meta, loose: false, stage: 'idea', log: [...(n.meta?.log || []), { s: 'idea', at: Date.now() }] };
    await saveNote(n);
    if (current?.id === id) { await closeNote(); }
    await openNote(id);
  }

  $('#yt-jot', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#yt-jot-in', root);
    const t = inp.value.trim();
    if (!t) return;
    await createNote(vault.id, { title: t, meta: { loose: true } });
    inp.value = '';
    renderPipe();
  });

  root.addEventListener('mousedown', (e) => { if (e.target.closest('.yt-tools button')) e.preventDefault(); });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.id) return openNote(t.dataset.id);
    if (t.dataset.filter) { filter = filter === t.dataset.filter ? null : t.dataset.filter; return renderPipe(); }
    if (t.dataset.stage) return setStage(t.dataset.stage);
    if (t.dataset.promote) return promote(t.dataset.promote);
    if (t.dataset.unslip) { const n = await getNote(t.dataset.unslip); if (n && confirm(`Throw away "${n.title || 'this idea'}"?`)) { if (current?.id === n.id) { await closeNote(); renderBlank(); } await deleteNote(n.id); renderPipe(); } return; }
    if (t.dataset.cmd) return ed?.exec(t.dataset.cmd);
    if (t.dataset.playid) return togglePlay(t.dataset.playid);
    if (t.dataset.beat !== undefined) {
      const { beats } = beatsOf(ed?.el.innerHTML);
      const label = beats[+t.dataset.beat]?.label;
      const el = label && [...ed.el.querySelectorAll('b, strong')].find((b) => b.textContent.trim().replace(/[:\-–—]+$/, '') === label);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (t.dataset.thumb) {
      if (current.meta.thumb !== t.dataset.thumb) { ed.patch({ meta: { ...current.meta, thumb: t.dataset.thumb } }); renderMedia(); return; }
      const b = await getBlob(t.dataset.thumb);
      if (b) openViewer(b, { onDelete: (g) => { const thumbs = (current.meta.thumbs || []).filter((x) => x.id !== g.id); ed.patch({ meta: { ...current.meta, thumbs, thumb: current.meta.thumb === g.id ? thumbs[thumbs.length - 1]?.id || null : current.meta.thumb } }); renderMedia(); } });
      return;
    }
    if (t.dataset.blob && !t.dataset.act) {
      const b = await getBlob(t.dataset.blob);
      if (b) openViewer(b, { onDelete: (g) => { ed?.removeImage(g.id); renderMedia(); } });
      return;
    }
    switch (t.dataset.act) {
      case 'new': {
        const n = await createNote(vault.id, { meta: { stage: filter && filter !== 'scrapped' ? filter : 'idea' } });
        return openNote(n.id);
      }
      case 'jot': $('#yt-jot-in', root).focus(); $('.yt-loose', root).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
      case 'img': return addImage(false);
      case 'thumb': return addImage(true);
      case 'rec': return toggleRec();
      case 'startcv': return startCanvas();
      case 'del': return removeNote();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderPipe(); };
  bus.addEventListener('notes', onNotes);

  renderCountdown();
  if (noteId) await openNote(noteId);
  else {
    const notes = (await listNotes(vault.id)).filter((n) => !isLoose(n) && !isCanvasNote(n));
    if (notes[0]) await openNote(notes[0].id); else { renderBlank(); renderPipe(); }
  }

  return async () => {
    bus.removeEventListener('notes', onNotes);
    await closeNote();
  };
}
