// The sound bank (plan S12 step 12.2, board MU4): sounds for videos, kept in the Music vault. A vault of cards (or a list) by
// category; the screen on the right follows the one you pick: its rights, where it is used, where it came from, the
// found ▸ checked ▸ cleared track, PLAY, LOOP and ATTACH to a video in production. At #/v/music/sounds.
import { esc, toast } from '../ui.js';
import { listNotes, getNote, saveNote, createNote, addBlob, listBlobs, blobURL } from '../store.js';
import { bankView, newSound, bars, badge, warns, prose, metaLine, dur, catOf, rightsOf, stepOf, CATS, RIGHTS, CHECK, FROM } from '../stars/sb-model.js';
import { setCard } from '../shell.js';

const up = (s) => String(s ?? '').toUpperCase();
const RINGS = '<svg class="sb-rings" viewBox="0 0 400 400" aria-hidden="true"><g class="r-outer"><circle cx="200" cy="200" r="190" class="ring-dash"/><path d="M200 6v14M394 200h-14M200 394v-14M6 200h14" class="ring-tick"/><path d="M62.8 62.8l8 8M337.2 62.8l-8 8M337.2 337.2l-8-8M62.8 337.2l8-8" class="ring-tick soft"/></g><g class="r-mid"><circle cx="200" cy="200" r="160" class="ring-thin"/><circle cx="200" cy="200" r="160" class="ring-arc"/><circle cx="200" cy="40" r="4" class="ring-dot"/></g><g class="r-inner"><circle cx="200" cy="200" r="132" class="ring-comb"/></g></svg>';

/** How long an audio blob or URL is, read from its metadata (0 when the browser cannot tell). */
function lengthOf(src) {
  return new Promise((res) => {
    const a = new Audio(); let done = false;
    const end = (v) => { if (!done) { done = true; res(v); } };
    a.preload = 'metadata'; a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(0);
    setTimeout(() => end(0), 4000); a.src = src;
  });
}

export async function render(root) {
  const ac = new AbortController();
  let view = 'vault', cat = 'ALL', sel = null, notes = [], songs = [], tracks = [], videos = [], V = null, adding = false, editing = false, msg = '';
  let player = null, looping = false;
  root.innerHTML = '<div class="sb" style="--sc:#18c8ff"><section class="sb-left" aria-label="Sound bank vault"></section><section class="sb-right" aria-label="Selected sound"></section></div>';
  const left = root.querySelector('.sb-left'), right = root.querySelector('.sb-right');
  setCard({ star: 'music', title: 'Sound bank', meta: 'Music // for videos', actions: '<a class="dash" href="#/s/music">◂ STAR</a><a href="#/v/music">STUDIO · LIBRARY ▸</a>' });

  async function load() {
    const [m, y] = await Promise.all([listNotes('music').catch(() => []), listNotes('youtube').catch(() => [])]);
    notes = m.filter((n) => !n.deleted);
    songs = notes.filter((n) => (n.meta?.kind || 'song') === 'song');
    tracks = notes.filter((n) => n.meta?.kind === 'track' && n.meta?.src === 'mp3');
    videos = y.filter((n) => !n.deleted && n.meta?.kind !== 'canvas' && n.meta?.stage !== 'posted' && n.meta?.stage !== 'live');
    V = bankView(notes, { cat, sel });
    sel = V.selected?.id || null;
  }

  const cardOf = (n) => `<button type="button" class="sb-card${n.id === sel ? ' on' : ''}" data-sel="${esc(n.id)}" aria-pressed="${n.id === sel}">
      <span class="ui-chip sb-cat">${esc(catOf(n))}</span>
      <span class="sb-mini" aria-hidden="true">${bars(n.id).map((h) => `<i style="height:${Math.round(h * 34)}px"></i>`).join('')}</span>
      <b>${esc(up(n.title))}</b><span class="sb-ft"><span>${dur(n.meta?.len)}</span><span class="sb-badge${warns(n) ? ' warn' : ''}">${esc(badge(n))}</span></span></button>`;

  function addForm() {
    return `<form class="ui-card wc-form dash sb-add" data-form="add"><div class="ui-k ink">ADD A SOUND</div>
      <div class="wc-flds">
        <label class="wc-fld"><span>NAME</span><input name="t" maxlength="80" placeholder="[ NAME ]" autocomplete="off"></label>
        <label class="wc-fld"><span>CATEGORY</span><select name="c">${CATS.map((c) => `<option>${c}</option>`).join('')}</select></label>
        <label class="wc-fld"><span>FROM</span><select name="f"><option value="file">A FILE (MP3, WAV)</option><option value="link">A LINK</option><option value="studio" ${songs.length ? '' : 'disabled'}>A STUDIO SONG (BEST TAKE)</option><option value="library" ${tracks.length ? '' : 'disabled'}>A LIBRARY MP3</option></select></label>
        <label class="wc-fld"><span>RIGHTS</span><select name="r"><option value="">PICK FOR ME</option>${RIGHTS.map((r) => `<option value="${r}">${up(r)}</option>`).join('')}</select></label>
        <label class="wc-fld sb-src" data-for="file"><span>FILE</span><input name="file" type="file" accept="audio/*"></label>
        <label class="wc-fld sb-src" data-for="link" hidden><span>LINK</span><input name="url" type="url" placeholder="https://"></label>
        <label class="wc-fld sb-src" data-for="studio" hidden><span>SONG</span><select name="song">${songs.map((s) => `<option value="${esc(s.id)}">${esc(up(s.title || 'Untitled'))}</option>`).join('')}</select></label>
        <label class="wc-fld sb-src" data-for="library" hidden><span>TRACK</span><select name="track">${tracks.map((s) => `<option value="${esc(s.id)}">${esc(up(s.title || 'Untitled'))}</option>`).join('')}</select></label>
      </div>
      <div class="sb-row"><button class="ui-btn pri mu-pri" type="submit">ADD TO THE BANK</button><button class="ui-btn" type="button" data-act="cancel">CANCEL</button></div>
      ${msg ? `<div class="ui-k wc-msg" role="status">${esc(msg)}</div>` : ''}<div class="ui-k">OR DROP AN AUDIO FILE ANYWHERE ON THE VAULT.</div></form>`;
  }

  function drawLeft() {
    const tabs = `<div class="sb-top"><div class="sb-tabs">${[['list', 'LIST'], ['vault', 'VAULT']].map(([k, t]) => `<button type="button" class="ui-tab${view === k ? ' on' : ''}" data-view="${k}" aria-pressed="${view === k}">${t}</button>`).join('')}</div>
      <span class="ui-k">${view === 'vault' ? `${V.shown.length} OF ${V.total}` : V.list.length} SOUND${V.total === 1 ? '' : 'S'}${V.pages > 1 && view === 'vault' ? ` · PAGE ${V.page + 1} / ${V.pages}` : ''}</span></div>
      <div class="sb-chips">${['ALL', ...CATS].map((c) => `<button type="button" class="ui-chip${cat === c ? ' on' : ''}" data-cat="${c}" aria-pressed="${cat === c}">${c} · ${V.counts[c]}</button>`).join('')}</div>`;
    const body = view === 'vault'
      ? `<div class="sb-grid">${V.shown.map(cardOf).join('')}<button type="button" class="ui-btn dash sb-new" data-act="add"><span>+</span>ADD A SOUND</button></div>`
      : `<div class="sb-list">${V.list.map((n) => `<button type="button" class="ui-row sb-li${n.id === sel ? ' on' : ''}" data-sel="${esc(n.id)}"><b>${esc(up(n.title))}</b><span>${esc(catOf(n))}</span><span>${dur(n.meta?.len)}</span><span class="sb-badge${warns(n) ? ' warn' : ''}">${esc(badge(n))}</span><span>${esc(CHECK[stepOf(n)].name.slice(3))}</span></button>`).join('') || '<div class="ui-k">NOTHING IN THIS CATEGORY YET.</div>'}
          <button type="button" class="ui-btn dash" data-act="add">+ ADD A SOUND</button></div>`;
    left.innerHTML = tabs + body + (adding ? addForm() : '');
  }

  function drawRight() {
    const n = V.selected;
    if (!n) {
      right.innerHTML = `<div class="sb-crt"><div class="sb-screen"><div class="sb-top2"><span>SOUND BANK · MUSIC</span><span>— / 0</span></div><div class="sb-empty">NO SOUNDS YET.<br>ADD ONE ON THE LEFT: A FILE, A LINK, A STUDIO SONG OR A LIBRARY MP3.</div></div><span class="sb-led"></span></div>${legend()}`;
      return;
    }
    const used = (n.meta?.usedIn || []).map((id) => videos.find((v) => v.id === id) || null).filter(Boolean);
    const at = stepOf(n), i = V.index, N = V.list.length;
    right.innerHTML = `<div class="sb-crt${warns(n) ? ' warn' : ''}"><div class="sb-screen">
        <div class="sb-top2"><span>SOUND ${String(i + 1).padStart(2, '0')} / SOUND BANK · MUSIC</span><span><button type="button" class="sb-nav on" data-step="-1" aria-label="Previous sound" ${i > 0 ? '' : 'disabled'}>◂ ${String(i + 1).padStart(2, '0')}</button> / ${N} <button type="button" class="sb-nav" data-step="1" aria-label="Next sound" ${i < N - 1 ? '' : 'disabled'}>▸</button></span></div>
        <div class="sb-body">
          <div class="sb-plate">${RINGS}<div class="sb-fig"><span class="sb-pic">${bars(n.id, 14).map((h) => `<i style="height:${Math.round(h * 100)}%"></i>`).join('')}</span><span class="sb-shadow"></span></div>
            <div class="sb-call tl"><span class="k2">STATE</span><span class="v${warns(n) ? ' w' : ''}">${esc(rightsOf(n))}</span></div>
            <div class="sb-call tr"><span class="k2">USED IN</span><span class="v g">${used.length ? esc(used[0].title || 'a video') + (used.length > 1 ? ` +${used.length - 1}` : '') : 'nothing yet'}</span></div>
            <div class="sb-call bl"><span class="k2">FROM</span><span class="v">${esc(FROM[n.meta?.from] || 'a file')}</span></div>
            <div class="sb-call br"><span class="k2">MARKS</span><span class="v">${esc(n.meta?.marks || 'none')}</span></div></div>
          <div class="sb-text"><span class="sb-meta">&gt;&gt;&gt;&gt;&gt;&gt;&gt; ${esc(metaLine(n))}</span>
            <h2 class="sb-name">${esc(n.title)}</h2>
            <ol class="sb-track" aria-label="Rights check">${CHECK.map((c, k) => `${k ? '<li class="arrow" aria-hidden="true">▸</li>' : ''}<li><button type="button" class="${k === at ? 'on' : ''}" data-check="${c.id}" aria-pressed="${k === at}">${c.name}</button></li>`).join('')}</ol>
            <p class="sb-prose"><em>${esc(up(rightsOf(n)))} ·</em> ${esc(prose(n))}</p>
            ${n.meta?.memo ? `<p class="sb-prose"><span class="dim">[ ${esc(n.meta.memo)} ]</span></p>` : ''}
            <div class="sb-row"><button type="button" class="ui-btn sb-b" data-act="play">${player && !looping ? 'STOP' : 'PLAY'}</button><button type="button" class="ui-btn sb-b dim" data-act="loop" aria-pressed="${looping}">${looping ? 'STOP LOOP' : 'LOOP'}</button>
              <label class="sr-only" for="sb-attach">Attach to a video</label><select id="sb-attach" class="ui-btn sb-b dim"><option value="">ATTACH ▾</option>${videos.map((v) => `<option value="${esc(v.id)}">${(n.meta?.usedIn || []).includes(v.id) ? '✓ ' : ''}${esc(up(v.title || 'Untitled'))}</option>`).join('') || '<option disabled>NO VIDEOS IN PRODUCTION</option>'}</select></div>
          </div></div></div><span class="sb-led"></span></div>
      <details class="ui-card sb-edit"${editing ? ' open' : ''}><summary class="ui-k ink">EDIT THIS SOUND</summary>
        <form class="wc-flds" data-form="edit">
          <label class="wc-fld"><span>NAME</span><input name="t" maxlength="80" value="${esc(n.title)}"></label>
          <label class="wc-fld"><span>CATEGORY</span><select name="c">${CATS.map((c) => `<option ${catOf(n) === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label class="wc-fld"><span>RIGHTS</span><select name="r">${RIGHTS.map((r) => `<option value="${r}" ${rightsOf(n) === r ? 'selected' : ''}>${up(r)}</option>`).join('')}</select></label>
          <label class="wc-fld"><span>MOOD</span><input name="mood" maxlength="20" value="${esc(n.meta?.mood || '')}" placeholder="CALM"></label>
          <label class="wc-fld"><span>BPM · KEY</span><input name="bk" maxlength="24" value="${esc([n.meta?.bpm, n.meta?.key].filter(Boolean).join(' · '))}" placeholder="72 · D MAJOR"></label>
          <label class="wc-fld"><span>BEST PART</span><input name="best" maxlength="20" value="${esc(n.meta?.best || '')}" placeholder="1:10 – 2:40"></label>
          <label class="wc-fld"><span>MARKS</span><input name="marks" maxlength="24" value="${esc(n.meta?.marks || '')}" placeholder="none"></label>
          <label class="wc-fld"><span>NOTE</span><input name="memo" maxlength="140" value="${esc(n.meta?.memo || '')}" placeholder="good under narration, no vocals"></label>
          <div class="sb-row"><button type="submit" class="ui-btn wc-sm">SAVE</button>${n.meta?.src?.url ? `<a class="ui-btn wc-sm" href="${esc(n.meta.src.url)}" target="_blank" rel="noopener">OPEN THE LINK ↗</a>` : ''}<button type="button" class="ui-btn wc-sm dash" data-act="del">REMOVE FROM THE BANK</button></div>
        </form></details>${legend()}`;
  }
  const legend = () => '<div class="ui-k wc-lh">◆ OWN / FREE / LICENSED = SAFE TO USE · ▲ CLAIMS = A COMMERCIAL TRACK; A MONETISED CHANNEL CAN GET A CLAIM, SO IT STAYS AMBER, LIKE EVERY WARNING, UNTIL YOU CLEAR IT. THE SCREEN FOLLOWS THE SLOT YOU PICK. DROP AN MP3, PASTE A LINK, OR PULL FROM THE STUDIO OR LIBRARY.</div>';

  async function refresh() { await load(); drawLeft(); drawRight(); }
  const patch = async (id, fn) => { const n = await getNote(id); if (!n) return; fn(n); await saveNote(n); };

  /** Where a sound's audio is: its own file, a studio song's best take, a library mp3; a link opens in a new tab. */
  async function urlOf(n) {
    const src = n.meta?.src || {};
    const take = async (id, best) => { const a = (await listBlobs(id)).filter((b) => b.kind === 'audio').sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0)); const b = a.find((x) => x.id === best) || a[a.length - 1]; return b ? blobURL(b.id) : null; };
    if (src.song) { const s = await getNote(src.song); return take(src.song, s?.meta?.best); }
    if (src.track) return take(src.track);
    if (src.url) return /\.(mp3|wav|ogg|m4a|aac|flac)(\?|$)/i.test(src.url) ? src.url : null;
    return take(n.id);
  }
  function stop() { if (player) { player.pause(); player = null; } looping = false; }
  async function play(loop) {
    const was = !!player && looping === loop; stop();
    if (was) { drawRight(); return; }
    const n = V.selected; if (!n) return;
    const url = await urlOf(n);
    if (!url) { if (n.meta?.src?.url) { window.open(n.meta.src.url, '_blank', 'noopener'); toast('That link opens in a new tab.'); } else toast('No audio for this sound.'); return; }
    player = new Audio(url); player.loop = loop; looping = loop;
    player.addEventListener('ended', () => { stop(); drawRight(); });
    await player.play().catch(() => { stop(); toast('Could not play that sound.'); });
    drawRight();
  }

  async function addSound(fd, file) {
    const from = file ? 'file' : fd.get('f');
    let src = {}, len = 0, blob = null, title = String(fd.get('t') || '').trim();
    if (from === 'file') { blob = file || fd.get('file'); if (!blob || !blob.size) throw new Error('Pick an audio file first.'); if (!/^audio\//.test(blob.type)) throw new Error('That is not an audio file.'); title = title || blob.name.replace(/\.[^.]+$/, ''); }
    if (from === 'link') { const u = String(fd.get('url') || '').trim(); if (!/^https?:\/\//.test(u)) throw new Error('Paste a link that starts with https://'); src = { url: u }; title = title || u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60); }
    if (from === 'studio') { const s = songs.find((x) => x.id === fd.get('song')); if (!s) throw new Error('Pick a song.'); src = { song: s.id }; title = title || `${s.title || 'Untitled'} demo`; const a = (await listBlobs(s.id)).filter((b) => b.kind === 'audio'); len = a[a.length - 1]?.duration || 0; }
    if (from === 'library') { const t = tracks.find((x) => x.id === fd.get('track')); if (!t) throw new Error('Pick a track.'); src = { track: t.id }; title = title || t.title; len = t.meta?.len || 0; }
    const base = newSound({ title, cat: file ? 'BACKGROUND' : fd.get('c'), rights: file ? '' : fd.get('r'), from, src, len });
    const n = await createNote('music', base);
    if (blob) { const u = URL.createObjectURL(blob); n.meta.len = await lengthOf(u); URL.revokeObjectURL(u); await addBlob(n.id, blob, { kind: 'audio', name: blob.name || 'sound', duration: n.meta.len }); await saveNote(n); }
    sel = n.id; cat = 'ALL'; adding = false; msg = '';
    toast(`Added ${n.title}.${base.meta.rights === 'claims' ? ' It stays amber until you clear it.' : ''}`);
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    try {
      if (b.dataset.view) { view = b.dataset.view; drawLeft(); return; }
      if (b.dataset.cat) { cat = b.dataset.cat; sel = null; stop(); await refresh(); return; }
      if (b.dataset.sel) { if (sel !== b.dataset.sel) stop(); sel = b.dataset.sel; editing = false; V = bankView(notes, { cat, sel }); drawLeft(); drawRight(); return; }
      if (b.dataset.step) { const k = V.index + Number(b.dataset.step); if (V.list[k]) { stop(); sel = V.list[k].id; V = bankView(notes, { cat, sel }); drawLeft(); drawRight(); root.querySelector(`[data-step="${b.dataset.step}"]`)?.focus(); } return; }
      if (b.dataset.check) { const id = sel; await patch(id, (n) => { n.meta = { ...n.meta, step: b.dataset.check }; }); await refresh(); root.querySelector(`[data-check="${b.dataset.check}"]`)?.focus(); return; }
      const act = b.dataset.act;
      if (act === 'add') { adding = true; drawLeft(); root.querySelector('.sb-add [name="t"]')?.focus(); return; }
      if (act === 'cancel') { adding = false; msg = ''; drawLeft(); return; }
      if (act === 'play') { await play(false); return; }
      if (act === 'loop') { await play(true); return; }
      if (act === 'del') {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'REMOVE · SURE?'; return; }
        const { deleteNote } = await import('../store.js'); stop(); await deleteNote(sel); sel = null; await refresh(); toast('Removed from the bank.');
      }
    } catch (err) { toast(err.message || 'Could not do that.'); }
  }, { signal: ac.signal });

  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'f' && t.closest('.sb-add')) { root.querySelectorAll('.sb-src').forEach((l) => { l.hidden = l.dataset.for !== t.value; }); return; }
    if (t.id === 'sb-attach' && t.value) {
      const vid = t.value, id = sel;
      const on = !(V.selected.meta?.usedIn || []).includes(vid);
      await patch(id, (n) => { const u = new Set(n.meta?.usedIn || []); on ? u.add(vid) : u.delete(vid); n.meta = { ...n.meta, usedIn: [...u] }; });
      await patch(vid, (v) => { const u = new Set(v.meta?.sounds || []); on ? u.add(id) : u.delete(id); v.meta = { ...v.meta, sounds: [...u] }; });
      toast(on ? `Attached to ${videos.find((v) => v.id === vid)?.title || 'the video'}.` : 'Taken off that video.');
      await refresh();
    }
  }, { signal: ac.signal });

  root.addEventListener('toggle', (e) => { if (e.target.classList?.contains('sb-edit')) editing = e.target.open; }, { signal: ac.signal, capture: true });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      if (e.target.dataset.form === 'add') { await addSound(fd); await refresh(); return; }
      if (e.target.dataset.form === 'edit') {
        const [bpm, ...key] = String(fd.get('bk') || '').split('·').map((x) => x.trim());
        await patch(sel, (n) => {
          n.title = String(fd.get('t') || '').trim().slice(0, 80) || n.title;
          n.meta = { ...n.meta, cat: fd.get('c'), rights: fd.get('r'), mood: String(fd.get('mood') || '').trim(), bpm: /^\d{2,3}$/.test(bpm) ? bpm : '', key: /^\d{2,3}$/.test(bpm) ? key.join(' ') : [bpm, ...key].filter(Boolean).join(' '),
            best: String(fd.get('best') || '').trim(), marks: String(fd.get('marks') || '').trim(), memo: String(fd.get('memo') || '').trim() };
        });
        toast('Saved.'); await refresh();
      }
    } catch (err) { msg = err.message || 'Could not add that.'; drawLeft(); }
  }, { signal: ac.signal });

  left.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) { e.preventDefault(); left.classList.add('drop'); } }, { signal: ac.signal });
  left.addEventListener('dragleave', () => left.classList.remove('drop'), { signal: ac.signal });
  left.addEventListener('drop', async (e) => {
    e.preventDefault(); left.classList.remove('drop');
    const f = [...(e.dataTransfer?.files || [])].find((x) => /^audio\//.test(x.type));
    if (!f) { toast('Drop an audio file (mp3, wav).'); return; }
    try { await addSound(new FormData(), f); await refresh(); } catch (err) { toast(err.message); }
  }, { signal: ac.signal });

  await refresh();
  return () => { stop(); ac.abort(); };
}
