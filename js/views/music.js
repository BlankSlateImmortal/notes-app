// Music vault: songs (lyrics, structure, hummed demos) and playlists that
// bounce to Spotify. Dark session-file look.
import {
  bus, listNotes, createNote, getNote, saveNote, deleteNote, listVaults, moveNote,
  listBlobs, addBlob, nextName, blobURL, getBlob, getSetting, setSetting, pendingCount, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtShort, fmtDuration, pickFile, openViewer, toast, setNoteHash, audioPeaks } from '../ui.js';
import * as spotify from '../spotify.js';
import { getSync, isSetUp } from '../unf-sync.js';

const SECTIONS = { INTRO: 4, VERSE: 8, PRE: 4, CHORUS: 8, BRIDGE: 4, OUTRO: 4 };
const STAGES = [['idea', 'IDEA'], ['lyrics', 'LYRICS'], ['demo', 'DEMO'], ['done', 'DONE']];
const kindOf = (n) => n.meta?.kind || 'song';
const BARS = 48;

const REC_DOT = (on) => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="${on ? '#ff5a4f' : '#b84a43'}"></circle></svg>`;
const PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z"></path></svg>';
const PAUSE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"></path></svg>';
const TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"></path></svg>';

export async function render(root, { vault, noteId }) {
  root.innerHTML = `
  <div class="m-page">
    <header class="m-head m-panel">
      <a href="#/">← DRAWER</a>
      <div class="m-brand"><b>${esc(vault.name.toUpperCase())}</b><span class="m-label" id="m-session"></span></div>
      <div class="m-transport">
        <button class="m-tbtn" data-act="rec" id="m-rec" aria-label="Record a demo into this song">${REC_DOT(false)}</button>
        <button class="m-tbtn" data-act="play" id="m-play" aria-label="Play the latest demo">${PLAY}</button>
        <span class="m-clock" id="m-clock" aria-live="off">00:00.00</span>
      </div>
      <span class="m-pill offline-pill">offline</span>
      <span class="m-pill">vault ${esc(vault.num)}</span>
    </header>
    <main class="m-main">
      <nav class="m-browser m-panel" aria-label="Vault files" id="m-browser"></nav>
      <div id="m-songwrap" style="display:contents"></div>
      <aside class="m-aside">
        <section class="m-panel m-bus" aria-label="Playlist" id="m-bus"></section>
        <section class="m-panel m-mixer" aria-label="Songs by stage" id="m-mixer"></section>
        <div class="m-foot"><span>REV A · SAVED ON DEVICE</span><span id="m-sync"></span></div>
      </aside>
    </main>
  </div>`;

  const browserEl = $('#m-browser', root);
  const songWrap = $('#m-songwrap', root);
  const busEl = $('#m-bus', root);
  const clock = $('#m-clock', root);
  const open = { songs: true, playlists: true, demos: true };
  let current = null;      // open song note
  let ed = null;
  let playlistId = null;   // selected playlist note id
  let rec = null;
  let recNoteId = null;
  let player = null;
  let peaks = [];
  let demo = null;         // latest demo blob of the open song
  let setupOpen = false;

  /* ---------- browser + mixer ---------- */

  async function renderSide() {
    const notes = await listNotes(vault.id);
    if (!root.contains(browserEl)) return;
    const songs = notes.filter((n) => kindOf(n) === 'song');
    const lists = notes.filter((n) => kindOf(n) === 'playlist');
    if (!playlistId && lists[0]) playlistId = lists[0].id;
    const demos = [];
    for (const s of songs) (await listBlobs(s.id)).filter((b) => b.kind === 'audio').forEach((b) => demos.push({ b, song: s }));
    if (!root.contains(browserEl)) return;
    $('#m-session', root).textContent = `SESSION: ${vault.name.toUpperCase().replace(/\W+/g, '_')}_VAULT / TAKE ${String(songs.length).padStart(2, '0')}`;

    const folder = (key, label, add) => `<div class="m-folder"><button data-fold="${key}" aria-expanded="${open[key]}">${open[key] ? '▾' : '▸'} ${label}</button>${add ? `<button class="m-add" data-act="${add}" aria-label="New ${label.toLowerCase().replace(/s$/, '')}">+</button>` : ''}</div>`;
    browserEl.innerHTML = `
      <span class="m-label">BROWSER</span>
      ${folder('songs', 'Songs', 'newsong')}
      ${open.songs ? (songs.length ? songs.map((s) => `<button class="m-row${current?.id === s.id ? ' is-on' : ''}" data-song="${s.id}">${esc(fileName(s.title, 'txt'))}</button>`).join('') : '<span class="m-none">no songs yet</span>') : ''}
      ${folder('playlists', 'Playlists', 'newlist')}
      ${open.playlists ? (lists.length ? lists.map((p) => `<button class="m-row${playlistId === p.id ? ' is-on' : ''}" data-list="${p.id}">${esc(fileName(p.title, 'm3u'))}</button>`).join('') : '<span class="m-none">no playlists yet</span>') : ''}
      ${folder('demos', 'Demos')}
      ${open.demos ? (demos.length ? demos.map(({ b, song }) => `<button class="m-row" data-blob="${b.id}" title="${esc(song.title || 'untitled')}">${esc(fileName(`${song.title || 'untitled'} ${b.name}`, 'wav'))}</button>`).join('') : '<span class="m-none">record with the red button</span>') : ''}`;

    const counts = Object.fromEntries(STAGES.map(([k]) => [k, songs.filter((s) => (s.meta?.stage || 'idea') === k).length]));
    const max = Math.max(1, ...Object.values(counts));
    $('#m-mixer', root).innerHTML = `
      <span class="m-label">MIXER · WHERE SONGS ARE</span>
      <div class="m-faders">${STAGES.map(([k, l], i) => `<div class="m-fader"><span>${counts[k]}</span><div style="height:${Math.round((counts[k] / max) * 75)}%;background:${i < 2 ? 'var(--cyan)' : 'var(--amber)'}"></div><small>${l}</small></div>`).join('')}</div>`;
    const pending = await pendingCount();
    const syncEl = $('#m-sync', root);
    if (syncEl) syncEl.textContent = pending ? `${pending} CHANGE${pending === 1 ? '' : 'S'} NOT YET SYNCED` : 'ALL CHANGES SAVED';
    // once the whole-app sync is connected, say so (the real state lives on the home: SYNC tag on the cabinet)
    if (syncEl && !pending) {
      const [cfg, ss] = await Promise.all([getSync(), getSetting('sync-state', null)]);
      if (isSetUp(cfg) && ss?.lastSyncedAt) syncEl.textContent = `SYNCED ${new Date(ss.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    renderBus();
  }

  const fileName = (title, ext) => `${(title || 'untitled').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'untitled'}.${ext}`;

  /* ---------- song ---------- */

  function renderBlank() {
    songWrap.innerHTML = `<article class="m-panel m-blank"><b style="font:700 24px 'Inter Tight',sans-serif">No song open</b><span class="m-label">Pick one in the browser, or start a new song.</span><button class="m-bounce" style="padding:0 18px" data-act="newsong">+ NEW SONG</button></article>`;
    updateTransport();
  }

  async function openSong(id) {
    await closeSong();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id || kindOf(n) !== 'song') { setNoteHash(vault.id, null); renderBlank(); renderSide(); return; }
    n.meta = { stage: 'idea', sections: [], ...n.meta, kind: 'song' };
    current = n;
    setNoteHash(vault.id, n.id);
    const vaults = (await listVaults()).filter((v) => holdsNotes(v) && v.id !== vault.id);
    songWrap.innerHTML = `
    <article class="m-panel m-song" aria-label="Song">
      <div class="m-song-head">
        <input class="m-title" value="${esc(n.title)}" placeholder="Song title" aria-label="Song title" maxlength="120">
        <div class="m-facts">
          <label><input class="m-in" id="m-bpm" inputmode="numeric" value="${esc(n.meta.bpm || '')}" placeholder="--" aria-label="Tempo in BPM">BPM</label>
          <label>KEY <input class="m-in m-in--key" id="m-key" value="${esc(n.meta.key || '')}" placeholder="A minor" aria-label="Key"></label>
          <label>STAGE <select class="m-sel" id="m-stage">${STAGES.map(([k, l]) => `<option value="${k}"${n.meta.stage === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="sr-only" for="m-move">Move to vault</label>
          <select class="m-sel" id="m-move"><option value="">MOVE TO…</option>${vaults.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select>
          <button class="m-icon" data-act="delsong" aria-label="Delete song">${TRASH}</button>
          <span id="m-saved" style="margin-left:auto">SAVED</span>
        </div>
      </div>
      <div class="m-struct" aria-label="Song structure">
        <div class="m-ruler" id="m-ruler"></div>
        <div class="m-clips" id="m-clips"></div>
        <div class="m-adds">${Object.keys(SECTIONS).map((t) => `<button data-addsec="${t}">+ ${t}</button>`).join('')}</div>
        <div class="m-lane"><span id="m-lane-label">NO DEMO</span><div class="m-wave" id="m-wave" aria-hidden="true"></div></div>
      </div>
      <div class="m-tools" role="toolbar" aria-label="Lyrics">
        <button data-label="VERSE">[VERSE]</button><button data-label="CHORUS">[CHORUS]</button><button data-label="BRIDGE">[BRIDGE]</button>
        <button data-cmd="bold" aria-label="Bold">B</button><button data-cmd="italic" aria-label="Italic"><i>I</i></button><button data-act="img">+IMG</button>
      </div>
      <div class="m-lyrics"><div class="m-editor" data-placeholder="Lyrics. Press [VERSE] or [CHORUS] to label a part. Paste Spotify links for reference."></div></div>
    </article>`;
    ed = mountEditor($('.m-editor', songWrap), n, {
      onStatus: (s) => { const el = $('#m-saved', songWrap); if (el) el.textContent = s; },
    });
    $('.m-title', songWrap).addEventListener('input', (e) => ed.patch({ title: e.target.value }));
    $('#m-bpm', songWrap).addEventListener('input', (e) => ed.patch({ meta: { ...current.meta, bpm: e.target.value.replace(/\D/g, '').slice(0, 3) } }));
    $('#m-key', songWrap).addEventListener('input', (e) => ed.patch({ meta: { ...current.meta, key: e.target.value } }));
    $('#m-stage', songWrap).addEventListener('change', (e) => { ed.patch({ meta: { ...current.meta, stage: e.target.value, log: [...(current.meta.log || []), { s: e.target.value, at: Date.now() }] } }); ed.flush().then(renderSide); }); // the log feeds "songs moved a stage" (board MU1)
    $('#m-move', songWrap).addEventListener('change', async (e) => {
      const to = e.target.value; if (!to) return;
      const nid = current.id, title = current.title;
      await closeSong();
      await moveNote(nid, to);
      location.hash = `#/v/${to}/${nid}`;
      import('../cutscene/cargo.js').then((m) => m.moved(title, to)).catch(() => {}); // 11.1: the cargo box (the move is already saved)
    });
    if (!n.title) $('.m-title', songWrap).focus();
    renderStruct();
    await loadDemo();
    renderSide();
  }

  async function closeSong() {
    if (rec) await stopRec();
    stopPlayer();
    if (ed) { await ed.flush(); ed.destroy(); }
    ed = null;
    current = null;
    demo = null;
  }

  function renderStruct() {
    const secs = current.meta.sections || [];
    const total = secs.reduce((a, t) => a + (SECTIONS[t] || 4), 0);
    let bar = 1;
    $('#m-clips', songWrap).innerHTML = secs.length
      ? secs.map((t, i) => { const len = SECTIONS[t] || 4; const html = `<button class="m-clip" data-type="${t}" data-rmsec="${i}" style="flex:${len}" title="Bars ${bar}–${bar + len - 1}. Click to remove." aria-label="${t}, bars ${bar} to ${bar + len - 1}. Remove">${t}</button>`; bar += len; return html; }).join('')
      : '<span class="m-clips-empty">Add parts below to sketch the structure.</span>';
    const marks = total ? Array.from({ length: 6 }, (_, i) => Math.round(1 + (i * total) / 6)) : [];
    $('#m-ruler', songWrap).innerHTML = marks.map((m) => `<span>${m}</span>`).join('') + (total ? `<span style="flex:none">${total} bars</span>` : '');
  }

  async function loadDemo() {
    if (!current) return;
    const audios = (await listBlobs(current.id)).filter((b) => b.kind === 'audio');
    demo = audios[audios.length - 1] || null;
    peaks = demo ? await audioPeaks(demo.blob, BARS) : Array(BARS).fill(0.06);
    const label = $('#m-lane-label', songWrap);
    if (label) label.textContent = demo ? demo.name.replace('memo_', 'HUM ').toUpperCase() : 'NO DEMO';
    drawWave(0);
    updateTransport();
  }

  function drawWave(progress) {
    const w = $('#m-wave', songWrap);
    if (!w) return;
    const cut = Math.round(progress * BARS);
    w.innerHTML = peaks.map((p, i) => `<span class="${i < cut ? 'on' : ''}" style="height:${Math.max(6, Math.round(p * 100))}%"></span>`).join('');
  }

  /* ---------- transport ---------- */

  function updateTransport() {
    const recBtn = $('#m-rec', root);
    const playBtn = $('#m-play', root);
    recBtn.innerHTML = REC_DOT(!!rec);
    recBtn.classList.toggle('is-live', !!rec);
    recBtn.disabled = !current;
    recBtn.setAttribute('aria-label', rec ? 'Stop recording' : 'Record a demo into this song');
    playBtn.disabled = !demo || !!rec;
    playBtn.innerHTML = player && !player.paused ? PAUSE : PLAY;
    if (!rec && !(player && !player.paused)) clock.textContent = demo ? `${fmtDuration(demo.duration)}.00` : '00:00.00';
  }

  const fmtClock = (s) => `${fmtDuration(Math.floor(s))}.${String(Math.floor((s % 1) * 100)).padStart(2, '0')}`;

  async function toggleRec() {
    if (rec) { await stopRec(); return; }
    if (!current) return;
    stopPlayer();
    try {
      recNoteId = current.id;
      rec = await startRecording({
        onTick: (s, level) => {
          clock.textContent = `REC ${fmtClock(s)}`;
          peaks.push(level); peaks.shift();
          drawWave(0);
        },
      });
      peaks = Array(BARS).fill(0.04);
      updateTransport();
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
    if (current?.id === recNoteId) {
      if (current.meta.stage === 'idea' || current.meta.stage === 'lyrics') { ed.patch({ meta: { ...current.meta, stage: 'demo' } }); const sel = $('#m-stage', songWrap); if (sel) sel.value = 'demo'; }
      await loadDemo();
    }
    updateTransport();
    renderSide();
  }

  function stopPlayer() {
    if (player) { player.pause(); player = null; }
    drawWave(0);
  }

  async function togglePlay() {
    if (!demo) return;
    if (player && !player.paused) { player.pause(); updateTransport(); return; }
    if (!player) {
      player = new Audio(await blobURL(demo.id));
      player.ontimeupdate = () => {
        clock.textContent = fmtClock(player.currentTime);
        const d = Number.isFinite(player.duration) ? player.duration : demo.duration || 1;
        drawWave(Math.min(1, player.currentTime / d));
      };
      player.onended = () => { player = null; drawWave(0); updateTransport(); };
    }
    try { await player.play(); } catch { toast('The browser blocked playback. Press play again.'); }
    updateTransport();
  }

  /* ---------- playlist bus ---------- */

  async function renderBus() {
    const lists = (await listNotes(vault.id)).filter((n) => kindOf(n) === 'playlist');
    if (!root.contains(busEl)) return;
    // keep typing focus when the panel redraws
    const a = document.activeElement;
    const keep = a && busEl.contains(a) && a.id ? { id: a.id, value: a.value, start: a.selectionStart } : null;
    if (!lists.length) {
      busEl.innerHTML = `<span class="m-label">PLAYLIST BUS</span><span class="m-status">Write down songs, then send them to Spotify as a playlist.</span><button class="m-small" data-act="newlist">+ NEW PLAYLIST</button>`;
      return;
    }
    const pl = lists.find((p) => p.id === playlistId) || lists[0];
    playlistId = pl.id;
    const tracks = pl.meta?.tracks || [];
    const clientId = await getSetting('spotify.clientId');
    const connected = await spotify.isConnected();
    let status = `${tracks.length} track${tracks.length === 1 ? '' : 's'} ready to send.`;
    let warn = false;
    if (pl.meta?.bounceQueued) { status = 'Queued: you are offline. Sends when you reconnect.'; warn = true; } else if (pl.meta?.bouncedAt) {
      status = `Sent to Spotify ${fmtShort(pl.meta.bouncedAt)}.${pl.meta.missing?.length ? ` Not found: ${pl.meta.missing.join(', ')}.` : ''}`;
    }
    busEl.innerHTML = `
      <div class="m-bus-top">
        <span class="m-label">PLAYLIST BUS</span>
        <label class="sr-only" for="m-plname">Playlist name</label>
        <input class="m-in" id="m-plname" style="width:auto;flex:1;max-width:60%;text-align:right" value="${esc(pl.title)}" placeholder="playlist name">
      </div>
      <ol class="m-tracks">${tracks.length ? tracks.map((t, i) => `<li class="m-track"><span class="t">${esc(t.title || t.url || 'track')}</span><span class="lead" aria-hidden="true"></span><span class="a">${esc(t.artist || '')}</span><button data-rmtrack="${i}" aria-label="Remove ${esc(t.title || 'track')}">×</button></li>`).join('') : '<li class="m-status">No tracks yet.</li>'}</ol>
      <form class="m-addtrack" id="m-addtrack">
        <label class="sr-only" for="m-t-title">Song or Spotify link</label><input id="m-t-title" placeholder="song or Spotify link" maxlength="200">
        <label class="sr-only" for="m-t-artist">Artist</label><input id="m-t-artist" placeholder="artist" maxlength="120">
        <button type="submit">ADD</button>
      </form>
      <button class="m-bounce" data-act="bounce" ${tracks.length ? '' : 'disabled'}>BOUNCE TO SPOTIFY</button>
      <span class="m-status${warn ? ' warn' : ''}" role="status">${esc(status)}</span>
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <button class="m-small" data-act="setup">${clientId ? (connected ? 'SPOTIFY: CONNECTED' : 'SPOTIFY: NOT SIGNED IN') : 'SET UP SPOTIFY'}</button>
        <button class="m-small" data-act="dellist">DELETE PLAYLIST</button>
      </div>
      ${setupOpen ? `
      <form class="m-setup" id="m-setup">
        <span>1. Make a free app at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com</a> (Web API).</span>
        <span>2. Add this Redirect URI to it: <code>${esc(spotify.redirectUri())}</code></span>
        <span>3. Paste its Client ID here:</span>
        <label class="sr-only" for="m-cid">Spotify Client ID</label>
        <input id="m-cid" value="${esc(clientId || '')}" placeholder="Client ID" autocomplete="off" spellcheck="false">
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="m-small" type="submit">SAVE</button>${connected ? '<button class="m-small" type="button" data-act="signout">SIGN OUT</button>' : ''}</div>
      </form>` : ''}`;

    if (keep) {
      const el = $(`#${keep.id}`, busEl);
      if (el) { if (typeof keep.value === 'string') el.value = keep.value; el.focus(); try { el.setSelectionRange(keep.start, keep.start); } catch { /* not a text field */ } }
    }
    $('#m-plname', busEl).addEventListener('change', async (e) => { const p = await getNote(playlistId); p.title = e.target.value; await saveNote(p); renderSide(); });
    $('#m-addtrack', busEl).addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = $('#m-t-title', busEl).value.trim();
      const artist = $('#m-t-artist', busEl).value.trim();
      if (!title) return;
      const p = await getNote(playlistId);
      const isLink = /^https?:\/\//i.test(title);
      p.meta = { ...p.meta, tracks: [...(p.meta?.tracks || []), isLink ? { url: title, title: '', artist } : { title, artist }] };
      $('#m-t-title', busEl).value = '';
      $('#m-t-artist', busEl).value = '';
      $('#m-t-title', busEl).focus();
      await saveNote(p);
      await renderBus();
    });
    $('#m-setup', busEl)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await setSetting('spotify.clientId', $('#m-cid', busEl).value.trim() || null);
      setupOpen = false;
      renderBus();
    });
  }

  async function doBounce() {
    const p = await getNote(playlistId);
    if (!p) return;
    if (!navigator.onLine) {
      p.meta = { ...p.meta, bounceQueued: true };
      await saveNote(p);
      return renderBus();
    }
    if (!(await getSetting('spotify.clientId'))) { setupOpen = true; return renderBus(); }
    if (!(await spotify.isConnected())) return spotify.connect(location.hash, p.id);
    const btn = $('[data-act="bounce"]', busEl);
    if (btn) { btn.disabled = true; btn.textContent = 'BOUNCING…'; }
    try {
      const r = await spotify.bounce(p.id);
      toast(`Sent ${r.sent} track${r.sent === 1 ? '' : 's'} to Spotify.`);
    } catch (err) {
      if (err.message === 'NOT_CONNECTED') return spotify.connect(location.hash, p.id);
      toast(`Could not send to Spotify. ${err.message}`);
    }
    renderBus();
  }

  /* ---------- events ---------- */

  root.addEventListener('mousedown', (e) => { if (e.target.closest('.m-tools button')) e.preventDefault(); });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.fold) { open[d.fold] = !open[d.fold]; return renderSide(); }
    if (d.song) return openSong(d.song);
    if (d.list) { playlistId = d.list; return renderSide(); }
    if (d.blob) { const b = await getBlob(d.blob); if (b) openViewer(b, { onDelete: () => { loadDemo(); renderSide(); } }); return; }
    if (d.cmd) return ed?.exec(d.cmd);
    if (d.label) return ed?.exec('insertHTML', `<p><b>[${d.label}]</b></p><p><br></p>`);
    if (d.addsec) { ed.patch({ meta: { ...current.meta, sections: [...(current.meta.sections || []), d.addsec] } }); return renderStruct(); }
    if (d.rmsec !== undefined) { ed.patch({ meta: { ...current.meta, sections: current.meta.sections.filter((_, i) => i !== +d.rmsec) } }); return renderStruct(); }
    if (d.rmtrack !== undefined) {
      const p = await getNote(playlistId);
      p.meta = { ...p.meta, tracks: (p.meta?.tracks || []).filter((_, i) => i !== +d.rmtrack) };
      await saveNote(p);
      return renderBus();
    }
    switch (d.act) {
      case 'newsong': { const n = await createNote(vault.id, { meta: { kind: 'song', stage: 'idea', sections: [] } }); return openSong(n.id); }
      case 'newlist': { const n = await createNote(vault.id, { title: 'new playlist', meta: { kind: 'playlist', tracks: [] } }); playlistId = n.id; await renderSide(); $('#m-plname', busEl)?.select(); return; }
      case 'rec': return toggleRec();
      case 'play': return togglePlay();
      case 'img': {
        if (!current) return;
        const id = current.id;
        const f = await pickFile('image/*');
        if (!f || current?.id !== id) return;
        const b = await addBlob(id, f, { kind: 'image', name: await nextName(id, 'image') });
        return ed.insertImage(b.id, b.name);
      }
      case 'delsong': {
        if (!current || !confirm(`Delete "${current.title || 'untitled'}"?`)) return;
        const id = current.id;
        await closeSong();
        await deleteNote(id);
        setNoteHash(vault.id, null);
        renderBlank();
        return renderSide();
      }
      case 'dellist': {
        const p = await getNote(playlistId);
        if (!p || !confirm(`Delete playlist "${p.title || 'untitled'}"? (Spotify keeps its copy.)`)) return;
        await deleteNote(p.id);
        playlistId = null;
        return renderSide();
      }
      case 'bounce': return doBounce();
      case 'setup': setupOpen = !setupOpen; return renderBus();
      case 'signout': await setSetting('spotify.tokens', null); return renderBus();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderSide(); };
  bus.addEventListener('notes', onNotes);
  const onOnline = async () => { await spotify.flushQueue(); renderBus(); };
  window.addEventListener('online', onOnline);

  let opened = false;
  if (noteId) {
    const n = await getNote(noteId);
    if (n && kindOf(n) === 'playlist' && n.vaultId === vault.id) playlistId = n.id;
    else if (n) { await openSong(noteId); opened = true; }
  }
  if (!opened) {
    const first = (await listNotes(vault.id)).find((n) => kindOf(n) === 'song');
    if (first) await openSong(first.id); else { renderBlank(); renderSide(); }
  }

  return async () => {
    bus.removeEventListener('notes', onNotes);
    window.removeEventListener('online', onOnline);
    await closeSong();
  };
}
