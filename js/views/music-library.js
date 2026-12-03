// Music library (plans 2.1–2.3, mockup M4): the turntable. Flat black, white and signal red, slanted Anton type.
// The crate on screen is a record: one groove band per song (track 1 outside), the tonearm sits on what's playing and moves
// inward as it plays; the record spins while music plays (not with reduced motion). Beside it: the song on a red slab, synced
// lyrics (LRCLIB, saved into the note so they work offline; your own demos use the words you wrote in the Studio) or the music
// video, the transport and the track list; under the record the liner note with moments, moods and crates. MP3s play here;
// Spotify songs open in Spotify; links open the link. Import: MP3 files (tags and cover read from the file), links, and Spotify
// liked songs or playlists through the Studio's Spotify sign-in.
import { bus, listNotes, createNote, getNote, saveNote, deleteNote, addBlob, blobURL, getBlob, listBlobs, getSetting, setSetting } from '../store.js';
import { esc, $, toast } from '../ui.js';
import { mb } from '../media-store.js';
import * as spotify from '../spotify.js';
import { readID3 } from '../id3.js';
import { parseLRC, lineAt, bands, needleRadius, fmtTime, youtubeId, MAX_MP3 } from '../music-model.js';

const C = { x: 450, y: 450 };      // record centre in the SVG
const P = { x: 905, y: 92 };       // tonearm pivot
const ARM = 560;                   // tonearm length
const SHOWN = 12;                  // grooves drawn at once
const kindOf = (n) => n.meta?.kind || 'song';
const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export async function render(root, { vault, noteId }, { show }) {
  root.innerHTML = `
  <div class="md">
    <header class="md-hud">
      <a href="#/" class="md-back">← ORBITS</a><span class="md-word">MUSIC</span>
      <span class="md-tabs" role="tablist" aria-label="Section"><button class="md-tab" role="tab" aria-selected="true">LIBRARY</button><button class="md-tab" role="tab" aria-selected="false" data-act="studio">STUDIO · MY SONGS</button></span>
      <span class="md-top-r"><span class="offline-pill md-k">OFFLINE</span><input class="md-search" id="md-q" placeholder="SEARCH SONGS, ARTISTS, NOTES…" aria-label="Search the library"><button class="md-btn" data-act="import"><span>+ IMPORT</span></button></span>
    </header>
    <nav class="md-crates" id="md-crates" aria-label="Crates"></nav>
    <div class="md-stage">
      <div class="md-deck">
        <svg class="md-rec" id="md-rec" viewBox="0 0 1000 900" aria-label="The crate as a record. Tap a groove to play that song.">
          <circle cx="450" cy="450" r="430" fill="#050505"></circle>
          <g id="md-disc"></g>
          <circle cx="${P.x}" cy="${P.y}" r="36" fill="#1c1c1c" stroke="#f2f2f2" stroke-width="1.5"></circle>
          <circle cx="${P.x}" cy="${P.y}" r="12" fill="#f2f2f2"></circle>
          <g id="md-arm"></g>
        </svg>
        <aside class="md-liner" id="md-liner" aria-label="Your liner note"></aside>
      </div>
      <section class="md-panel" aria-label="Now playing">
        <div class="md-row"><span class="md-k" id="md-no">NOW PLAYING</span><span class="md-k md-red" id="md-side"></span></div>
        <div class="md-slab"><div><b id="md-title">PICK A SONG</b><span id="md-by"></span></div></div>
        <div class="md-row md-row--l"><span class="md-tabs" role="tablist" aria-label="Lyrics or video"><button class="md-tab" role="tab" aria-selected="true" data-view="lyrics">LYRICS</button><button class="md-tab" role="tab" aria-selected="false" data-view="video">VIDEO</button></span></div>
        <div class="md-lyr" id="md-lyr"><div class="md-lines" id="md-lines"></div><span class="md-src2" id="md-src2"></span></div>
        <div class="md-vid" id="md-vid" hidden></div>
        <div class="md-trans">
          <button class="md-btn md-btn--dark" data-act="prev" aria-label="Previous song"><span>◀◀</span></button>
          <button class="md-btn md-pp" data-act="play" id="md-pp"><span>▶ PLAY</span></button>
          <button class="md-btn md-btn--dark" data-act="next" aria-label="Next song"><span>▶▶</span></button>
          <div class="md-prog"><div class="md-bar" id="md-bar" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
            <div class="md-t"><span id="md-time">0:00</span><span id="md-open"></span><span id="md-len"></span></div></div>
        </div>
        <ol class="md-trks" id="md-trks"></ol>
      </section>
    </div>
    <div class="md-imp" id="md-imp" hidden role="dialog" aria-label="Import"></div>
  </div>`;

  const discEl = $('#md-disc', root);
  const armEl = $('#md-arm', root);
  const lines = $('#md-lines', root);
  const audio = new Audio();
  audio.preload = 'metadata';
  let tracks = [];       // library songs (track notes + studio demos as pseudo-tracks)
  let crates = [];
  let crate = (await getSetting('music.crate', 'all')) || 'all';
  let shown = [];        // tracks in the crate after search
  let cur = null;        // current track (note or pseudo)
  let view = 'lyrics';
  let rot = 0;
  let armA = 0;
  let lastLine = -2;
  let raf = 0;
  let impTab = 'mp3';
  let stopped = false;

  const playable = (t) => !!t?.audio;
  const pos = () => (cur && playable(cur) && audio.src ? audio.currentTime || 0 : 0);
  const lenOf = (t) => (playable(t) && t === cur && audio.duration && isFinite(audio.duration) ? audio.duration : t?.len || 0);

  /* ---------- data ---------- */
  async function load() {
    const notes = await listNotes(vault.id);
    crates = notes.filter((n) => kindOf(n) === 'crate').sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    const own = [];
    for (const s of notes.filter((n) => kindOf(n) === 'song')) {
      const demo = (await listBlobs(s.id)).filter((b) => b.kind === 'audio').pop();
      if (demo) own.push({ id: `studio:${s.id}`, songId: s.id, own: true, title: s.title || 'Untitled demo', artist: 'YOU · FROM THE STUDIO', src: 'mp3', audio: demo.id, len: demo.duration || 0, text: s.text || '', meta: { moods: [] } });
    }
    tracks = [...notes.filter((n) => kindOf(n) === 'track').sort((a, b) => a.createdAt - b.createdAt).map((n) => Object.assign(n, { artist: n.meta.artist || '', src: n.meta.src || 'link', audio: n.meta.audio || null, len: n.meta.len || 0 })), ...own];
    if (crate !== 'all' && crate !== 'studio' && !crates.some((c) => c.id === crate)) crate = 'all';
  }
  function filter() {
    const q = $('#md-q', root).value.trim().toLowerCase();
    shown = tracks.filter((t) => (crate === 'all' ? !t.own : crate === 'studio' ? t.own : (t.meta?.crates || []).includes(crate)))
      .filter((t) => !q || `${t.title} ${t.artist} ${t.text || ''} ${(t.meta?.moods || []).join(' ')} ${t.meta?.album || ''}`.toLowerCase().includes(q));
  }

  /* ---------- crates ---------- */
  function renderCrates() {
    const tab = (id, label, n) => `<button class="md-tab" role="tab" data-crate="${id}" aria-selected="${crate === id}">${esc(label.toUpperCase())}<small>${n}</small></button>`;
    $('#md-crates', root).innerHTML = `<span class="md-k">CRATE</span>${tab('all', 'All songs', tracks.filter((t) => !t.own).length)}${crates.map((c) => tab(c.id, c.title || 'Untitled', tracks.filter((t) => (t.meta?.crates || []).includes(c.id)).length)).join('')}${tracks.some((t) => t.own) ? tab('studio', 'Studio demos', tracks.filter((t) => t.own).length) : ''}
      <form class="md-newcrate" id="md-newcrate"><input placeholder="+ CRATE" aria-label="New crate name" maxlength="40"></form>`;
    $('#md-newcrate', root).addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.trim();
      if (!v) return;
      const c = await createNote(vault.id, { title: v, meta: { kind: 'crate' } });
      crate = c.id; await setSetting('music.crate', crate);
      await refresh();
    });
  }

  /* ---------- record ---------- */
  function windowed() {
    if (shown.length <= SHOWN) return { list: shown, start: 0 };
    const at = Math.max(0, shown.indexOf(cur));
    const start = Math.min(Math.max(0, at - Math.floor(SHOWN / 2)), shown.length - SHOWN);
    return { list: shown.slice(start, start + SHOWN), start };
  }
  function drawDisc() {
    const { list, start } = windowed();
    const b = bands(list.length || 1);
    const label = crate === 'all' ? 'ALL SONGS' : crate === 'studio' ? 'STUDIO DEMOS' : (crates.find((c) => c.id === crate)?.title || '').toUpperCase();
    let s = '<circle cx="450" cy="450" r="420" fill="#101010" stroke="#3a3a3a" stroke-width="2"></circle>';
    list.forEach((t, i) => {
      const [o, n] = b[i];
      const on = t === cur;
      if (on) s += `<circle cx="450" cy="450" r="${(o + n) / 2}" fill="none" stroke="#1d1d1d" stroke-width="${o - n}"></circle>`;
      for (let r = n + 3; r < o - 2; r += 4) s += `<circle cx="450" cy="450" r="${r}" fill="none" stroke="${on ? '#333' : '#262626'}" stroke-width="1"></circle>`;
      s += `<circle cx="450" cy="450" r="${o}" fill="none" stroke="#6b6b6b" stroke-width="1.4"></circle>`;
      s += `<text x="450" y="${450 - (o + n) / 2 + 3}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" letter-spacing="2" fill="${on ? '#e3102b' : '#8c8c8c'}">${String(start + i + 1).padStart(2, '0')} ${esc((t.title || '').toUpperCase().slice(0, 18))}</text>`;
    });
    if (!list.length) s += '<text x="450" y="250" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" letter-spacing="2" fill="#8c8c8c">AN EMPTY CRATE · + IMPORT</text>';
    const t = (cur?.title || label || 'MUSIC').toUpperCase();
    s += '<circle cx="450" cy="450" r="104" fill="#e3102b"></circle><circle cx="450" cy="450" r="80" fill="none" stroke="#fff" stroke-opacity=".5" stroke-dasharray="2 5"></circle>';
    s += `<text x="450" y="438" text-anchor="middle" font-family="Anton, sans-serif" font-size="${t.length > 12 ? 18 : 28}" fill="#fff" letter-spacing="1.5">${esc(t.slice(0, 22))}</text>`;
    s += `<text x="450" y="478" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" fill="#fff" letter-spacing="2">SIDE A · ${esc(label.slice(0, 18))}</text><circle cx="450" cy="450" r="7" fill="#0b0b0b"></circle>`;
    discEl.innerHTML = s;
  }
  function targetR() {
    const { list } = windowed();
    const i = list.indexOf(cur);
    if (i < 0) return null; // resting beside the record
    return needleRadius(bands(list.length)[i], pos(), lenOf(cur));
  }
  const REST = Math.PI / 2 - 0.08; // parked, pointing down beside the record
  function angleFor(r) {
    if (r === null) return REST;
    const dx = C.x - P.x; const dy = C.y - P.y; const d = Math.hypot(dx, dy); const base = Math.atan2(dy, dx);
    return base + Math.acos(Math.max(-1, Math.min(1, (ARM * ARM + d * d - r * r) / (2 * ARM * d))));
  }
  function drawArm(ang) {
    const tx = P.x + ARM * Math.cos(ang); const ty = P.y + ARM * Math.sin(ang);
    const ex = P.x + (ARM - 34) * Math.cos(ang); const ey = P.y + (ARM - 34) * Math.sin(ang);
    const cx = P.x - 54 * Math.cos(ang); const cy = P.y - 54 * Math.sin(ang);
    const deg = (ang * 180) / Math.PI;
    armEl.innerHTML = `<path d="M${P.x} ${P.y} L${ex} ${ey} L${tx} ${ty}" fill="none" stroke="#f2f2f2" stroke-width="5" stroke-linecap="round"></path>
      <path d="M${P.x} ${P.y} L${cx} ${cy}" stroke="#f2f2f2" stroke-width="5" stroke-linecap="round"></path>
      <rect x="${cx - 13}" y="${cy - 17}" width="26" height="34" rx="3" fill="#f2f2f2" transform="rotate(${deg + 90} ${cx} ${cy})"></rect>
      <rect x="${tx - 8}" y="${ty - 17}" width="16" height="34" rx="2" fill="#e3102b" transform="rotate(${deg + 20} ${tx} ${ty})"></rect>`;
  }

  /* ---------- panel ---------- */
  function renderList() {
    $('#md-trks', root).innerHTML = shown.length ? shown.map((t, i) => `<li><button class="md-trk${t === cur ? ' is-on' : ''}" data-i="${i}"><small>${String(i + 1).padStart(2, '0')}</small>
      <b>${esc((t.title || 'UNTITLED').toUpperCase())}<i>${esc(t.artist.toUpperCase())}${t.text ? ' · NOTE' : ''}</i></b><span class="md-s${t.src === 'mp3' ? ' md-red' : ''}">${t.src.toUpperCase()}</span><span class="md-l">${t.len ? fmtTime(t.len) : ''}</span></button></li>`).join('')
      : `<li class="md-empty">${tracks.length ? 'NOTHING HERE MATCHES.' : 'NO SONGS YET. + IMPORT AN MP3, A LINK, OR YOUR SPOTIFY LIKED SONGS.'}</li>`;
  }
  function renderNow() {
    const i = shown.indexOf(cur);
    $('#md-no', root).textContent = cur ? `NOW PLAYING · TRACK ${String(i + 1).padStart(2, '0')} / ${String(shown.length).padStart(2, '0')}` : 'NOTHING PLAYING';
    $('#md-side', root).textContent = `SIDE A · ${crate === 'all' ? 'ALL SONGS' : crate === 'studio' ? 'STUDIO DEMOS' : (crates.find((c) => c.id === crate)?.title || '').toUpperCase()}`;
    $('#md-title', root).textContent = cur ? (cur.title || 'UNTITLED').toUpperCase() : 'PICK A SONG';
    $('#md-by', root).textContent = cur ? [cur.artist.toUpperCase(), cur.meta?.album?.toUpperCase(), cur.len ? fmtTime(cur.len) : '', cur.src.toUpperCase()].filter(Boolean).join(' · ') : 'TAP A GROOVE OR A TITLE';
    const open = $('#md-open', root);
    open.innerHTML = !cur ? '' : playable(cur) ? 'PLAYS HERE · MP3' : cur.meta?.url ? `<a href="${esc(cur.meta.url)}" target="_blank" rel="noopener">${cur.src === 'spotify' ? 'OPEN IN SPOTIFY ↗' : 'OPEN THE LINK ↗'}</a>` : '';
    $('#md-len', root).textContent = cur?.len ? fmtTime(cur.len) : '';
    $('#md-pp', root).firstElementChild.textContent = playable(cur) ? (audio.paused ? '▶ PLAY' : '❚❚ PAUSE') : cur?.src === 'spotify' ? 'SPOTIFY ↗' : cur ? 'OPEN ↗' : '▶ PLAY';
    renderLyrics();
    renderVideo();
    renderLiner();
  }

  function renderLyrics() {
    lastLine = -2;
    const src2 = $('#md-src2', root);
    lines.style.transform = 'none';
    if (!cur) { lines.innerHTML = '<p class="md-none">PICK A SONG. LYRICS SHOW HERE LINE BY LINE AS IT PLAYS.</p>'; src2.textContent = ''; return; }
    if (cur.own) {
      const ls = (cur.text || '').split(/\n+/).map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l));
      lines.innerHTML = ls.length ? ls.map((l) => `<p class="is-plain">${esc(l)}</p>`).join('') : '<p class="md-none">NO WORDS YET. WRITE THEM IN THE STUDIO.</p>';
      src2.textContent = 'LYRICS · YOUR WORDS FROM THE STUDIO · NOT SYNCED';
      return;
    }
    const L = cur.meta?.lyrics;
    if (L?.synced?.length) {
      lines.innerHTML = L.synced.map(([, l]) => `<p>${esc(l || '♪')}</p>`).join('');
      src2.textContent = `LYRICS · ${L.from === 'lrclib' ? 'LRCLIB' : 'PASTED'} · ${playable(cur) ? 'SYNCED' : 'SYNCED WHEN IT PLAYS HERE (MP3)'}`;
      syncLyrics(true);
    } else if (L?.plain) {
      lines.innerHTML = L.plain.split(/\n/).map((l) => `<p class="is-plain">${esc(l) || '&nbsp;'}</p>`).join('');
      src2.textContent = `LYRICS · ${L.from === 'lrclib' ? 'LRCLIB' : 'PASTED'} · NOT SYNCED`;
    } else if (L?.from === 'none') {
      lines.innerHTML = '<p class="md-none">NO LYRICS FOUND FOR THIS ONE. PASTE THEM (PLAIN, OR [MM:SS] LINES TO SYNC).</p>';
      src2.textContent = '';
    } else if (cur.src === 'link' && !cur.artist) {
      lines.innerHTML = '<p class="md-none">ADD THE ARTIST TO LOOK UP LYRICS, OR SWITCH TO VIDEO.</p>';
      src2.textContent = '';
    } else {
      lines.innerHTML = `<p class="md-none">${navigator.onLine ? 'LOOKING FOR SYNCED LYRICS…' : 'OFFLINE. LYRICS LOAD THE FIRST TIME YOU ARE ONLINE.'}</p>`;
      src2.textContent = 'LYRICS · LRCLIB';
      if (navigator.onLine) fetchLyrics(cur);
    }
    src2.innerHTML += ` <button class="md-mini" data-act="pastelyrics">${L ? 'EDIT' : 'PASTE'}</button>`;
  }

  async function fetchLyrics(t) {
    const q = new URLSearchParams({ track_name: t.title || '', artist_name: (t.artist || '').split(',')[0] });
    if (t.meta?.album) q.set('album_name', t.meta.album);
    if (t.len) q.set('duration', String(Math.round(t.len)));
    let r = null;
    try {
      const res = await fetch(`https://lrclib.net/api/get?${q}`);
      if (res.ok) r = await res.json();
      if (!r) {
        const s = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: t.title || '', artist_name: (t.artist || '').split(',')[0] })}`);
        if (s.ok) r = (await s.json())[0] || null;
      }
    } catch { return; } // offline or blocked: try again next time
    const n = await getNote(t.id);
    if (!n) return;
    n.meta = { ...n.meta, lyrics: r ? { synced: parseLRC(r.syncedLyrics), plain: r.plainLyrics || '', from: 'lrclib' } : { from: 'none' } };
    await saveNote(n);
    t.meta = n.meta;
    if (cur === t) renderLyrics();
  }

  function syncLyrics(force) {
    const L = cur?.meta?.lyrics;
    if (!L?.synced?.length || cur.own) return;
    const k = playable(cur) ? lineAt(L.synced, pos()) : -1;
    if (k === lastLine && !force) return;
    lastLine = k;
    Array.from(lines.children).forEach((p, i) => { p.className = !playable(cur) ? 'is-plain' : i < k ? 'is-past' : i === k ? 'is-now' : ''; });
    const now = lines.children[Math.max(0, k)];
    if (now && playable(cur)) lines.style.transform = `translateY(${-Math.max(0, now.offsetTop - 60)}px)`;
  }

  function renderVideo() {
    const el = $('#md-vid', root);
    if (!cur) { el.innerHTML = ''; return; }
    const id = youtubeId(cur.meta?.video);
    const q = encodeURIComponent(`${cur.artist.split(',')[0]} ${cur.title} official video`);
    el.innerHTML = id
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Music video for ${esc(cur.title)}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
         <div class="md-vid-bar"><span class="md-k">PLAYS FROM YOUTUBE · NEEDS THE INTERNET</span>${cur.own ? '' : '<button class="md-mini" data-act="unvideo">CHANGE</button>'}</div>`
      : cur.own ? '<p class="md-none">YOUR DEMO HAS NO VIDEO.</p>'
        : `<form class="md-vidform" id="md-vidform"><span class="md-k">PASTE THE MUSIC VIDEO'S YOUTUBE LINK ONCE; IT PLAYS HERE AFTER THAT.</span>
           <input placeholder="https://youtu.be/…" aria-label="YouTube link"><div class="md-row md-row--l"><button class="md-btn"><span>SAVE</span></button><a class="md-k" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">FIND IT ON YOUTUBE ↗</a></div></form>`;
    $('#md-vidform', el)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.trim();
      if (!youtubeId(v)) { toast('That does not look like a YouTube link.'); return; }
      await patchTrack({ video: v });
      renderVideo();
    });
  }

  function renderLiner() {
    const el = $('#md-liner', root);
    if (!cur) { el.innerHTML = '<div><span class="md-k">LINER NOTE · YOURS</span><p class="md-lp">PICK A SONG TO SEE YOUR NOTE, MOMENTS AND MOODS.</p></div>'; return; }
    if (cur.own) { el.innerHTML = `<div><span class="md-k">FROM THE STUDIO</span><p class="md-lp">${esc(cur.title)} is one of your songs. Its words, structure and demos live in the Studio.</p><button class="md-mini md-mini--ink" data-act="studio" data-song="${cur.songId}">OPEN IN THE STUDIO →</button></div>`; return; }
    const m = cur.meta || {};
    el.innerHTML = `<div>
      <span class="md-k">LINER NOTE · YOURS</span>
      <textarea class="md-note" id="md-note" rows="3" placeholder="What you hear in it…" aria-label="Your note on this song">${esc(cur.text || '')}</textarea>
      <div class="md-mo">${(m.moments || []).map((x, i) => `<span class="md-mom"><button data-seek="${x.t}" aria-label="Go to ${fmtTime(x.t)}">${fmtTime(x.t)}</button>${esc(x.label)}<button class="md-x" data-unmoment="${i}" aria-label="Remove moment">×</button></span>`).join('')}</div>
      <form class="md-addmo" id="md-addmo"><input placeholder="+ MOMENT AT ${fmtTime(pos())}" aria-label="Add a moment at the current time" maxlength="80"></form>
      <div class="md-tags">${(m.moods || []).map((x, i) => `<button class="md-tag" data-unmood="${i}" aria-label="Remove mood ${esc(x)}">${esc(x.toUpperCase())} ×</button>`).join('')}<form id="md-addmood"><input placeholder="+ MOOD" aria-label="Add a mood" maxlength="20"></form></div>
      ${crates.length ? `<div class="md-in"><span class="md-k">IN</span>${crates.map((c) => `<button class="md-crate${(m.crates || []).includes(c.id) ? ' is-on' : ''}" data-incrate="${c.id}" aria-pressed="${(m.crates || []).includes(c.id)}">${esc((c.title || '').toUpperCase())}</button>`).join('')}</div>` : ''}
      <button class="md-mini md-mini--ink md-rm" data-act="remove">REMOVE FROM LIBRARY</button></div>`;
    let t = null;
    $('#md-note', el).addEventListener('input', (e) => {
      cur.text = e.target.value;
      clearTimeout(t);
      const target = cur;
      t = setTimeout(async () => { const n = await getNote(target.id); if (n) { n.text = target.text; n.html = target.text.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join(''); await saveNote(n); } }, 500);
    });
    $('#md-addmo', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.trim();
      if (!v) return;
      await patchTrack({ moments: [...(m.moments || []), { t: Math.round(pos()), label: v }].sort((a, b) => a.t - b.t) });
      renderLiner(); $('#md-addmo input', root)?.focus();
    });
    $('#md-addmood', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.trim().toLowerCase();
      if (!v || (m.moods || []).includes(v)) return;
      await patchTrack({ moods: [...(m.moods || []), v] });
      renderLiner(); $('#md-addmood input', root)?.focus();
    });
  }

  async function patchTrack(fields) {
    if (!cur || cur.own) return;
    const n = await getNote(cur.id);
    if (!n) return;
    n.meta = { ...n.meta, ...fields };
    await saveNote(n);
    cur.meta = n.meta;
  }

  /* ---------- playing ---------- */
  async function select(t, autoplay = false) {
    if (cur !== t) {
      audio.pause();
      audio.removeAttribute('src');
      cur = t;
      if (playable(t)) {
        try {
          const rec = await getBlob(t.audio);
          if (rec?.remote && !rec.blob) toast('Downloading this song from your repo…'); // first play on a phone (fetch on play)
          audio.src = await blobURL(t.audio); audio.load();
        } catch (e) { toast(e.message || 'Could not load this song.'); }
      }
    }
    drawDisc();
    renderList();
    renderNow();
    if (autoplay) play();
  }
  function play() {
    if (!cur) { if (shown[0]) select(shown[0], true); return; }
    if (!playable(cur)) { if (cur.meta?.url) window.open(cur.meta.url, '_blank', 'noopener'); return; }
    if (audio.paused) audio.play().catch(() => toast('The browser blocked playback. Press play again.'));
    else audio.pause();
  }
  const step = (d) => { if (!shown.length) return; const i = shown.indexOf(cur); select(shown[(i + d + shown.length) % shown.length], playable(cur) && !audio.paused); };
  audio.addEventListener('play', () => renderNow());
  audio.addEventListener('pause', () => { if (!stopped) $('#md-pp', root).firstElementChild.textContent = '▶ PLAY'; });
  audio.addEventListener('loadedmetadata', async () => {
    if (cur && !cur.own && isFinite(audio.duration) && Math.abs((cur.len || 0) - audio.duration) > 1) { cur.len = Math.round(audio.duration); await patchTrack({ len: cur.len }); }
  });
  audio.addEventListener('ended', () => { const i = shown.indexOf(cur); if (i >= 0 && i < shown.length - 1) select(shown[i + 1], true); });

  function frame(now) {
    if (stopped) return;
    const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
    frame.last = now;
    if (playable(cur) && !audio.paused && !reduce()) { rot = (rot + dt * 120) % 360; discEl.setAttribute('transform', `rotate(${rot} 450 450)`); }
    const ta = angleFor(targetR());
    armA += (ta - armA) * (reduce() ? 1 : Math.min(1, dt * 5));
    drawArm(armA);
    if (cur) {
      const p = pos(); const L = lenOf(cur);
      $('#md-time', root).textContent = fmtTime(p);
      const pct = L ? Math.min(100, (p / L) * 100) : 0;
      $('#md-bar i', root).style.width = `${pct}%`;
      $('#md-bar', root).setAttribute('aria-valuenow', String(Math.round(pct)));
      syncLyrics(false);
    }
    raf = requestAnimationFrame(frame);
  }

  /* ---------- import ---------- */
  async function renderImport() {
    const el = $('#md-imp', root);
    const into = crate !== 'all' && crate !== 'studio' ? crates.find((c) => c.id === crate) : null;
    el.innerHTML = `<div class="md-row"><b class="md-imp-h">IMPORT${into ? ` INTO ${esc((into.title || '').toUpperCase())}` : ''}</b><button class="md-btn md-btn--dark" data-act="closeimp"><span>DONE</span></button></div>
      <span class="md-tabs" role="tablist">${[['mp3', 'MP3 FILE'], ['link', 'LINK'], ['spotify', 'SPOTIFY']].map(([k, l]) => `<button class="md-tab" role="tab" data-imp="${k}" aria-selected="${impTab === k}">${l}</button>`).join('')}</span>
      <div id="md-impbody"></div>`;
    const body = $('#md-impbody', el);
    if (impTab === 'mp3') {
      body.innerHTML = `<label class="md-drop" id="md-drop"><input type="file" accept="audio/mpeg,.mp3,audio/*" multiple hidden id="md-file"><b>DROP MP3s HERE OR TAP TO CHOOSE</b><span>TITLE, ARTIST, ALBUM AND COVER ARE READ FROM THE FILE. UP TO 100 MB EACH. THEY PLAY HERE AND SYNC TO YOUR PRIVATE REPO (PHONES FETCH A SONG THE FIRST TIME IT PLAYS).</span></label><ol class="md-impres" id="md-impres"></ol>`;
      $('#md-file', body).addEventListener('change', (e) => importFiles([...e.target.files]));
      const drop = $('#md-drop', body);
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
      drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); importFiles([...e.dataTransfer.files]); });
    } else if (impTab === 'link') {
      body.innerHTML = `<form class="md-linkf" id="md-linkf"><input name="url" placeholder="LINK (SPOTIFY, YOUTUBE, BANDCAMP…)" aria-label="Link" required><input name="title" placeholder="TITLE" aria-label="Title"><input name="artist" placeholder="ARTIST" aria-label="Artist"><button class="md-btn"><span>ADD</span></button></form>
        <span class="md-k">A SPOTIFY TRACK LINK OPENS IN SPOTIFY. A YOUTUBE LINK ALSO BECOMES THE SONG'S VIDEO.</span>`;
      $('#md-linkf', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const url = String(f.get('url')).trim();
        const sp = url.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})/);
        const n = await createNote(vault.id, { title: String(f.get('title')).trim() || (sp ? 'Spotify song' : url.replace(/^https?:\/\//, '').slice(0, 60)), meta: { kind: 'track', src: sp ? 'spotify' : 'link', url, spotifyId: sp?.[1] || null, artist: String(f.get('artist')).trim(), crates: into ? [into.id] : [], video: youtubeId(url) ? url : '' } });
        toast('Added.');
        e.target.reset();
        await refresh(n.id);
      });
    } else {
      await renderSpotify(body, into);
    }
  }

  async function importFiles(files) {
    const into = crate !== 'all' && crate !== 'studio' ? crate : null;
    const res = $('#md-impres', root);
    let last = null;
    for (const f of files) {
      const li = document.createElement('li');
      res?.appendChild(li);
      if (!/audio|mpeg/.test(f.type) && !/\.mp3$/i.test(f.name)) { li.textContent = `${f.name}: NOT AN AUDIO FILE`; continue; }
      if (f.size > MAX_MP3) { li.textContent = `${f.name}: ${mb(f.size)}, OVER THE 100 MB LIMIT, NOT IMPORTED`; continue; }
      const tag = readID3(new Uint8Array(await f.slice(0, Math.min(f.size, 4 * 1024 * 1024)).arrayBuffer()));
      const len = await new Promise((r) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => { r(isFinite(a.duration) ? Math.round(a.duration) : 0); URL.revokeObjectURL(a.src); }; a.onerror = () => r(0); a.src = URL.createObjectURL(f); });
      const n = await createNote(vault.id, { title: tag.title || f.name.replace(/\.[^.]+$/, ''), meta: { kind: 'track', src: 'mp3', artist: tag.artist, album: tag.album, year: tag.year, len, crates: into ? [into] : [] } });
      const b = await addBlob(n.id, f, { kind: 'audio', name: tag.title || f.name, duration: len });
      import('../media-fetch.js').then((m) => m.requestPersistence()); // ask the browser not to evict imported songs
      n.meta.audio = b.id;
      if (tag.cover?.data?.length) { const c = await addBlob(n.id, new Blob([tag.cover.data], { type: tag.cover.mime }), { kind: 'image', name: 'cover' }); n.meta.cover = c.id; }
      await saveNote(n);
      li.textContent = `${n.title.toUpperCase()}${tag.artist ? ` · ${tag.artist.toUpperCase()}` : ''} · ${fmtTime(len)} ✓`;
      last = n.id;
    }
    if (last) await refresh(last);
  }

  async function renderSpotify(body, into) {
    const cid = await getSetting('spotify.clientId');
    if (!cid) {
      body.innerHTML = `<form class="md-linkf" id="md-cidf"><span class="md-k">1. MAKE A FREE APP AT <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">DEVELOPER.SPOTIFY.COM</a> (WEB API). 2. ADD THIS REDIRECT URI: ${esc(spotify.redirectUri())} 3. PASTE ITS CLIENT ID:</span><input placeholder="CLIENT ID" aria-label="Spotify Client ID" autocomplete="off"><button class="md-btn"><span>SAVE</span></button></form>`;
      $('#md-cidf', body).addEventListener('submit', async (e) => { e.preventDefault(); await setSetting('spotify.clientId', e.target.querySelector('input').value.trim() || null); renderImport(); });
      return;
    }
    const signIn = (why) => {
      body.innerHTML = `<p class="md-k">${why}</p><button class="md-btn" data-act="spsignin"><span>SIGN IN TO SPOTIFY</span></button>`;
    };
    if (!(await spotify.isConnected())) return signIn('SIGN IN ONCE SO THE LIBRARY CAN READ YOUR LIKED SONGS AND PLAYLISTS.');
    body.innerHTML = '<p class="md-k">READING YOUR SPOTIFY LIBRARY…</p>';
    try {
      const [liked, lists] = await Promise.all([spotify.likedCount(), spotify.myPlaylists()]);
      body.innerHTML = `<span class="md-k">PICK WHAT TO BRING IN · TITLE, ARTIST, COVER AND LINK COME IN; YOU ADD THE NOTES. EACH LIST BECOMES A CRATE (UP TO 500 SONGS).</span>
        <ul class="md-chks">${[{ id: 'liked', name: 'Liked songs', total: liked }, ...lists].map((p) => `<li><label class="md-chk"><input type="checkbox" value="${esc(p.id)}" data-name="${esc(p.name)}"><i aria-hidden="true"></i>${esc((p.name || '').toUpperCase())}<small>${p.total}</small></label></li>`).join('')}</ul>
        <button class="md-btn" data-act="spimport"><span>IMPORT SELECTED</span></button><p class="md-k" id="md-spres"></p>`;
    } catch (e) {
      if (e.message === 'NEED_RECONNECT' || e.message === 'NOT_CONNECTED') return signIn('SPOTIFY NEEDS YOU TO SIGN IN AGAIN SO IT CAN READ YOUR LIBRARY (THE STUDIO ONLY ASKED TO MAKE PLAYLISTS).');
      body.innerHTML = `<p class="md-k">${esc(e.message)}</p>`;
    }
    void into;
  }

  async function spotifyImport() {
    const picks = [...root.querySelectorAll('.md-chks input:checked')].map((i) => ({ id: i.value, name: i.dataset.name }));
    if (!picks.length) return;
    const out = $('#md-spres', root);
    const have = new Set(tracks.filter((t) => t.meta?.spotifyId).map((t) => t.meta.spotifyId));
    let added = 0;
    try {
      for (const p of picks) {
        out.textContent = `READING ${p.name.toUpperCase()}…`;
        const list = await spotify.tracksOf(p.id, 500);
        let c = crates.find((x) => x.title === (p.id === 'liked' ? 'Spotify liked' : p.name));
        if (!c) { c = await createNote(vault.id, { title: p.id === 'liked' ? 'Spotify liked' : p.name, meta: { kind: 'crate', spotifyId: p.id } }); crates.push(c); }
        for (const t of list) {
          if (have.has(t.spotifyId)) {
            const ex = tracks.find((x) => x.meta?.spotifyId === t.spotifyId);
            if (ex && !(ex.meta.crates || []).includes(c.id)) { const n = await getNote(ex.id); n.meta.crates = [...(n.meta.crates || []), c.id]; await saveNote(n); }
            continue;
          }
          await createNote(vault.id, { title: t.title, meta: { kind: 'track', src: 'spotify', url: t.url, spotifyId: t.spotifyId, artist: t.artist, album: t.album, year: t.year, len: t.len, coverUrl: t.cover, crates: [c.id] } });
          have.add(t.spotifyId);
          added++;
        }
      }
      out.textContent = `ADDED ${added} SONG${added === 1 ? '' : 'S'}.`;
      await refresh();
    } catch (e) {
      out.textContent = e.message === 'NEED_RECONNECT' ? 'SIGN IN TO SPOTIFY AGAIN, THEN TRY.' : e.message;
    }
  }

  /* ---------- lyrics paste ---------- */
  function pasteLyrics() {
    if (!cur || cur.own) return;
    const L = cur.meta?.lyrics || {};
    const lyr = $('#md-lyr', root);
    const was = L.synced?.length ? L.synced.map(([t, l]) => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}] ${l}`).join('\n') : L.plain || '';
    lines.hidden = true; $('#md-src2', root).hidden = true;
    lyr.querySelector('.md-pastef')?.remove();
    lyr.insertAdjacentHTML('beforeend', `<form class="md-pastef" id="md-pastef"><textarea aria-label="Lyrics" placeholder="Paste lyrics. Lines starting with [mm:ss] are synced.">${esc(was)}</textarea><div class="md-row md-row--l"><button class="md-btn"><span>SAVE</span></button><button type="button" class="md-btn md-btn--dark" data-act="cancelpaste"><span>CANCEL</span></button></div></form>`);
    $('#md-pastef textarea', lyr).focus();
    $('#md-pastef', lyr).addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.querySelector('textarea').value;
      const synced = parseLRC(v);
      await patchTrack({ lyrics: { synced, plain: synced.length ? '' : v.trim(), from: 'pasted' } });
      restoreLyr();
    });
  }
  function restoreLyr() {
    $('#md-pastef', root)?.remove();
    lines.hidden = false; $('#md-src2', root).hidden = false;
    renderLyrics();
  }

  /* ---------- events ---------- */
  async function refresh(selectId) {
    await load();
    filter();
    renderCrates();
    const keep = selectId ? tracks.find((t) => t.id === selectId) : cur && tracks.find((t) => t.id === cur.id);
    if (keep && keep !== cur) { cur = null; await select(keep); return; }
    if (keep) cur = keep;
    drawDisc(); renderList(); renderNow();
  }

  $('#md-q', root).addEventListener('input', () => { filter(); drawDisc(); renderList(); });
  $('#md-rec', root).addEventListener('click', (e) => {
    const svg = e.currentTarget;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const r = Math.hypot(p.x - C.x, p.y - C.y);
    const { list } = windowed();
    const b = bands(list.length);
    const i = b.findIndex(([o, n]) => r <= o && r > n);
    if (i >= 0) select(list[i], playable(list[i]) && !!cur && playable(cur) && !audio.paused);
  });
  $('#md-bar', root).addEventListener('click', (e) => { if (!playable(cur) || !audio.duration) return; const r = e.currentTarget.getBoundingClientRect(); audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration; });
  $('#md-bar', root).addEventListener('keydown', (e) => { if (!playable(cur) || !audio.duration) return; if (e.key === 'ArrowRight') audio.currentTime += 5; if (e.key === 'ArrowLeft') audio.currentTime -= 5; });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.i !== undefined) return select(shown[+t.dataset.i], playable(shown[+t.dataset.i]) && playable(cur) && !audio.paused);
    if (t.dataset.crate) { crate = t.dataset.crate; await setSetting('music.crate', crate); filter(); renderCrates(); if (!shown.includes(cur)) { /* keep playing, just not on this record */ } drawDisc(); renderList(); renderNow(); return; }
    if (t.dataset.view) {
      view = t.dataset.view;
      root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-selected', b === t));
      $('#md-lyr', root).hidden = view !== 'lyrics'; $('#md-vid', root).hidden = view !== 'video';
      return;
    }
    if (t.dataset.seek !== undefined) { if (playable(cur)) { audio.currentTime = +t.dataset.seek; if (audio.paused) play(); } return; }
    if (t.dataset.unmoment !== undefined) { const mo = [...(cur.meta.moments || [])]; mo.splice(+t.dataset.unmoment, 1); await patchTrack({ moments: mo }); return renderLiner(); }
    if (t.dataset.unmood !== undefined) { const mo = [...(cur.meta.moods || [])]; mo.splice(+t.dataset.unmood, 1); await patchTrack({ moods: mo }); return renderLiner(); }
    if (t.dataset.incrate) { const cs = new Set(cur.meta.crates || []); if (cs.has(t.dataset.incrate)) cs.delete(t.dataset.incrate); else cs.add(t.dataset.incrate); await patchTrack({ crates: [...cs] }); await refresh(); return; }
    if (t.dataset.imp) { impTab = t.dataset.imp; return renderImport(); }
    switch (t.dataset.act) {
      case 'studio': return show('studio', t.dataset.song || null);
      case 'play': return play();
      case 'prev': return step(-1);
      case 'next': return step(1);
      case 'import': $('#md-imp', root).hidden = false; await renderImport(); $('#md-imp .md-tab[aria-selected="true"]', root)?.focus(); return;
      case 'closeimp': $('#md-imp', root).hidden = true; return;
      case 'spsignin': return spotify.connect(location.hash, null);
      case 'spimport': return spotifyImport();
      case 'pastelyrics': return pasteLyrics();
      case 'cancelpaste': return restoreLyr();
      case 'unvideo': await patchTrack({ video: '' }); return renderVideo();
      case 'remove': {
        if (!cur || cur.own || !confirm(`Remove "${cur.title}" from the library? Its MP3 and notes go too.`)) return;
        const id = cur.id; audio.pause(); audio.removeAttribute('src'); cur = null;
        await deleteNote(id);
        return refresh();
      }
      default:
    }
  });
  const onKey = (e) => {
    if (e.key === 'Escape' && !$('#md-imp', root).hidden) { $('#md-imp', root).hidden = true; return; }
    if (e.key === ' ' && !e.target.closest('input, textarea, button, select, [contenteditable="true"]')) { e.preventDefault(); play(); }
  };
  document.addEventListener('keydown', onKey);
  const onNotes = (e) => { if (e.detail?.vaultId === vault.id && !e.detail.id) refresh(); };
  bus.addEventListener('notes', onNotes);

  await refresh(noteId && !noteId.startsWith('studio:') ? noteId : null);
  if (!cur && shown[0]) await select(shown[0]);
  armA = angleFor(targetR());
  raf = requestAnimationFrame(frame);

  return async () => {
    stopped = true;
    cancelAnimationFrame(raf);
    audio.pause();
    audio.removeAttribute('src');
    document.removeEventListener('keydown', onKey);
    bus.removeEventListener('notes', onNotes);
  };
}
