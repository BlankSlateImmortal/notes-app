// One song (plan S12 step 12.2, board MU3): the stage rail, LYRICS + STRUCTURE (each part with its lyrics and WRITTEN state),
// DEMOS (takes; you pick the best), NOTES, the demo recorder, progress, details, SEND TO and moving it on by hand.
// At #/v/music/<id>/song, inside the Music room, so the room timing counts studio time on it. The lyrics are the studio's own
// (labelled parts in the note's HTML), so the studio shows the same words.
import { trailHtml, remember } from '../trail.js';
import { esc, toast, audioPeaks } from '../ui.js';
import { getNote, saveNote, listBlobs, addBlob, nextName, blobURL, getSetting } from '../store.js';
import { allEvents } from '../event-store.js';
import { startRecording } from '../recorder.js';
import { songView, partsPatch, STEPS, PARTS, hm, dur, short, isHum } from '../stars/mu-model.js';
import { cabOf } from '../stars/cabinets.js';
import * as A from '../stars/page-actions.js';
import { setCard } from '../shell.js';
import { cabinetHref, takesOfBlobs } from './mu-cabinet.js';

const up = (s) => String(s ?? '').toUpperCase();
const BARS = 44;

export async function render(root, { noteId }) {
  const ac = new AbortController();
  let note = await getNote(noteId);
  if (!note || note.deleted || (note.meta?.kind || 'song') !== 'song') { root.innerHTML = '<div class="wp mu"><p class="wc-empty">That song is gone. <a href="#/s/music">Back to the star</a>.</p></div>'; return null; }
  const cab = note.meta?.cabinet ? cabOf(note, 'music') : '';
  let tab = 'lyrics', sel = 0, takes = [], V = null, peaks = [], cabName = cab;
  let rec = null, player = null, playing = null, saveT = 0, tick = 0;

  root.innerHTML = `<div class="wp mu" style="--sc:#18c8ff;--sci:#00131c">
    <div class="wp-rail" role="list" aria-label="Stage"></div>
    <section class="wp-main" aria-label="This song"><div class="wp-tabs" role="tablist" aria-label="This song"></div><div class="wp-page mu-page"></div></section>
    <aside class="wp-side" aria-label="Song side panel"></aside></div>`;
  const $ = (s) => root.querySelector(s);

  async function load() {
    note = await getNote(noteId);
    takes = takesOfBlobs(await listBlobs(noteId).catch(() => []));
    V = songView({ note, takes, events: await allEvents().catch(() => []) });
    sel = Math.min(sel, Math.max(0, V.parts.length - 1));
    const b = V.best == null ? null : takes[V.best];
    peaks = b ? await audioPeaks(b.blob, BARS).catch(() => Array(BARS).fill(0.1)) : Array(BARS).fill(0.06);
    try { const list = (await getSetting('stars:cabinets', null))?.music || []; cabName = list.find((c) => c.id === cab)?.name || cab; } catch { cabName = cab; }
  }

  const card = () => setCard({ star: 'music', title: note.title || 'Untitled', meta: `Music / ${cabName || 'loose'}`,
    actions: (remember('music', { ...(cab ? { cab: { id: cab, name: cabName || cab } } : {}), item: { id: note.id, name: note.title } }), trailHtml('music', 'item')) });

  function drawRail() {
    $('.wp-rail').innerHTML = V.rail.map((s) => `<div class="wc-step ${s.state === 'later' ? '' : s.state}" role="listitem"${s.state === 'now' ? ' aria-current="step"' : ''}><b>${s.name}${s.state === 'now' && s.id !== 'done' ? ' · NOW' : ''}</b><span>${esc(s.sub)}</span></div>`).join('');
  }
  function drawTabs() {
    const t = (k, label) => `<button type="button" class="ui-tab${tab === k ? ' on' : ''}" role="tab" aria-selected="${tab === k}" data-tab="${k}">${label}</button>`;
    const hum = takes.length && takes.every((x, k) => isHum(note, x, k)) ? ' HUMMED' : '';
    $('.wp-tabs').innerHTML = t('lyrics', 'LYRICS + STRUCTURE') + t('demos', `DEMOS · ${takes.length}${hum}`) + t('notes', 'NOTES');
  }
  const chips = () => { const m = note.meta || {}; return [m.bpm ? `${esc(m.bpm)} BPM` : 'NO BPM', m.key ? esc(up(m.key)) : 'NO KEY', m.target ? `${esc(m.target)} TARGET` : ''].filter(Boolean).map((c) => `<span class="ui-chip">${c}</span>`).join(''); };
  const foot = () => `<div class="wp-foot"><span class="ui-k mu-status">${V.words} WORDS · SAVED ON DEVICE · STUDIO TIME COUNTS ITSELF</span><button type="button" class="ui-btn" data-act="watch">START STOPWATCH · STUDIO</button></div>`;

  function drawPage() {
    const page = $('.mu-page');
    const head = `<div class="mu-h"><input class="wp-title" value="${esc(note.title || '')}" placeholder="Untitled" aria-label="Song title" maxlength="120"><div class="mu-chips">${chips()}</div></div>`;
    if (tab === 'lyrics') {
      const p = V.parts[sel];
      page.innerHTML = `${head}<div class="mu-grid">
        <div class="mu-struct"><div class="ui-k">STRUCTURE</div>
          ${V.parts.map((x, i) => `<button type="button" class="ui-card mu-sec${i === sel ? ' on' : ''}" data-sel="${i}" aria-pressed="${i === sel}"><b>${esc(x.name)}</b><span class="ui-chip ${x.state === 'writing' ? 'mu-chip' : 'dim'}">${x.state === 'written' ? 'WRITTEN' : x.state === 'writing' ? 'WRITING' : 'EMPTY'}</span></button>`).join('')}
          <label class="sr-only" for="mu-add">Add a section</label><select id="mu-add" class="ui-btn dash mu-add"><option value="">+ SECTION</option>${PARTS.map((t) => `<option value="${t}">${t}</option>`).join('')}</select></div>
        <div class="mu-lyr">${p ? `<div class="mu-lh"><div class="ui-k">${esc(p.name)}</div><span class="mu-tools">
            <button type="button" class="ui-btn wc-sm${p.written ? ' on' : ''}" data-act="written" aria-pressed="${p.written}" ${p.text.trim() ? '' : 'disabled'}>${p.written ? '✓ WRITTEN' : 'MARK WRITTEN'}</button>
            <button type="button" class="ui-btn wc-sm" data-act="secup" ${sel ? '' : 'disabled'} aria-label="Move ${esc(p.name)} earlier">▲</button><button type="button" class="ui-btn wc-sm" data-act="secdown" ${sel < V.parts.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(p.name)} later">▼</button>
            <button type="button" class="ui-btn wc-sm dash" data-act="secrm" aria-label="Remove ${esc(p.name)}">REMOVE</button></span></div>
          <textarea class="mu-ta" aria-label="Lyrics of ${esc(p.name)}" placeholder="[ lyric line one ]&#10;[ lyric line two ]">${esc(p.text)}</textarea>`
          : '<div class="ui-k mu-none">NO SECTIONS YET. ADD ONE ON THE LEFT: A VERSE, A CHORUS. EACH GETS ITS OWN LYRICS.</div>'}
          <div class="ui-k wc-lh mu-note">A SECTION MARKED WRITTEN COUNTS TOWARD THE STAGE BAR. ${V.progress.written} OF ${V.progress.total} DONE${V.index === 1 && V.progress.written < V.progress.total ? ' MEANS THE SONG STAYS AT LYRICS' : ''}. THE STUDIO SHOWS THE SAME LYRICS.</div></div>
      </div>${foot()}`;
    } else if (tab === 'demos') {
      page.innerHTML = `${head}<div class="mu-takes">${takes.map((t, i) => `<div class="ui-row mu-take${i === V.best ? ' best' : ''}"><span>TAKE ${i + 1}${isHum(note, t, i) ? ' · HUMMED' : ''}${(note.meta?.layers || []).includes(t.id) ? ' · LAYERED' : ''} · ${dur(t.duration)} · ${short(t.createdAt || 0)}</span>
          <span class="mu-tools"><button type="button" class="ui-btn wc-sm" data-play="${i}">${playing === i ? 'STOP' : 'PLAY'}</button><button type="button" class="ui-btn wc-sm${i === V.best ? ' on' : ''}" data-best="${i}" aria-pressed="${i === V.best}">${i === V.best ? '★ BEST' : 'MAKE BEST'}</button></span></div>`).join('')
        || '<div class="ui-k mu-none">NO TAKES YET. ● RECORD TAKE ON THE RIGHT; HUM IT, PLAY IT, ANYTHING.</div>'}</div>
        <div class="ui-k wc-lh">TAKES STACK UP; YOU PICK THE BEST ONE. THE BEST TAKE PLAYS ON THE TURNTABLE AND SETS THE SONG'S LENGTH ON THE TRACKLIST.</div>${foot()}`;
    } else {
      page.innerHTML = `${head}<textarea class="mu-ta mu-memo" aria-label="Notes on this song" placeholder="Chords, references, what the song is about…">${esc(note.meta?.memo || '')}</textarea>${foot()}`;
    }
  }

  function drawSide() {
    const i = V.index, next = STEPS[i + 1], b = V.best == null ? null : takes[V.best];
    const cut = playing === V.best && player ? Math.round((player.currentTime / (player.duration || b?.duration || 1)) * BARS) : -1;
    $('.wp-side').innerHTML = `<div class="ui-card ink"><div class="ui-k ink">DEMO RECORDER</div>
        <div class="mu-wave" aria-hidden="true">${peaks.map((p, k) => `<i style="height:${Math.max(3, Math.round(p * 34))}px;background:${cut < 0 || k <= cut ? 'var(--sc)' : '#6a6a6a'}"></i>`).join('')}</div>
        <div class="ui-row"><span>${rec ? `RECORDING${rec.layer ? ' OVER THE BEST TAKE' : ''}` : b ? `TAKE ${V.best + 1}${isHum(note, b, V.best) ? ' · HUMMED' : ''} · ${dur(b.duration)}` : 'NO TAKES YET'}</span><b class="mu-clock">${rec ? dur(tick) : playing != null && player ? `PLAYING ${dur(player.currentTime)}` : ''}</b></div>
        <div class="mu-tools"><button type="button" class="ui-btn mu-rec" data-act="rec">${rec ? '■ STOP' : '● RECORD TAKE'}</button><button type="button" class="ui-btn" data-act="play" ${b && !rec ? '' : 'disabled'}>${playing === V.best ? 'STOP' : 'PLAY'}</button><button type="button" class="ui-btn dash" data-act="layer" ${b && !rec ? '' : 'disabled'}>LAYER ON TOP</button></div>
        <div class="ui-k wc-lh">TAKES STACK UP; YOU PICK THE BEST ONE. LAYER PLAYS THE BEST TAKE WHILE YOU RECORD. HEADPHONES HELP.</div></div>
      <div class="ui-card"><div class="ui-k">PROGRESS</div><div class="ui-row"><span>SECTIONS WRITTEN</span><b>${V.progress.written} OF ${V.progress.total}</b></div>
        <div class="ui-bar" role="img" aria-label="${V.progress.written} of ${V.progress.total} sections"><i style="width:${V.progress.total ? Math.round((V.progress.written / V.progress.total) * 100) : 0}%;background:var(--sc)"></i></div>
        <div class="ui-row"><span>STUDIO TIME ON THIS SONG</span><b>${hm(V.minutes)}</b></div><div class="ui-row"><span>DEMO TAKES</span><b>${takes.length}</b></div></div>
      <form class="ui-card" data-form="details"><div class="ui-k">DETAILS</div>
        <div class="mu-det"><label class="wc-fld"><span>BPM</span><input name="bpm" inputmode="numeric" maxlength="3" value="${esc(note.meta?.bpm || '')}" placeholder="--"></label>
          <label class="wc-fld"><span>KEY</span><input name="key" maxlength="20" value="${esc(note.meta?.key || '')}" placeholder="A minor"></label>
          <label class="wc-fld"><span>TARGET</span><input name="target" maxlength="5" value="${esc(note.meta?.target || '')}" placeholder="3:20"></label></div>
        <div class="ui-row"><span>LINKED</span><b>${note.meta?.from ? `<a href="${note.meta.from.star === 'writing' ? `#/v/writing/${encodeURIComponent(note.meta.from.id)}/project` : `#/v/${esc(note.meta.from.star)}/${encodeURIComponent(note.meta.from.id)}`}">FROM ${esc(up(note.meta.from.star))}</a>` : '—'}</b></div>
        <div class="ui-row"><span>TAGS</span><b>${esc([cabName, STEPS[i].name, ...(note.meta?.tags || [])].filter(Boolean).map(up).join(' · '))}</b></div>
        <button type="submit" class="ui-btn wc-sm">SAVE DETAILS</button></form>
      <div class="ui-card"><div class="ui-k">SEND TO ▾</div><div class="wp-send"><button type="button" class="ui-btn pri yt" data-send="youtube">YOUTUBE IDEA</button><button type="button" class="ui-btn" data-send="writing">WRITING NOTE</button></div>
        <div class="ui-k wc-lh">E.G. A MUSIC-VIDEO OR "MAKING OF" IDEA FOR THE YOUTUBE TRAY. EACH COPY KEEPS A LINK BACK.</div></div>
      <div class="wp-moves">${i < 3 ? `<button type="button" class="ui-btn pri mu-pri" data-move="${i + 1}" ${i === 2 ? (takes.length ? '' : 'disabled aria-disabled="true" title="Record a take first"') : ''}>${i === 2 ? 'MARK DONE' : `MOVE TO ${next.name} STAGE`}</button>` : '<button type="button" class="ui-btn" data-move="2">BACK TO DEMO</button>'}
        ${i < 2 ? '<button type="button" class="ui-btn off" aria-disabled="true" title="A song is done after its demo">MARK DONE</button>' : ''}${i > 0 && i < 3 ? `<button type="button" class="ui-btn dash" data-move="${i - 1}">◂ BACK A STAGE</button>` : ''}</div>`;
  }

  async function drawAll() { await load(); card(); drawRail(); drawTabs(); drawPage(); drawSide(); }

  /** Save the parts (lyrics + structure) in the studio's format. */
  async function saveParts(parts, redraw = true) {
    const fresh = await getNote(noteId);
    Object.assign(fresh, partsPatch(fresh, parts)); await saveNote(fresh); note = fresh;
    if (redraw) await drawAll();
  }
  const partsNow = () => V.parts.map((p) => ({ type: p.type, text: p.text, written: p.written }));

  function stopPlay() { if (player) { player.pause(); player = null; } playing = null; }
  async function play(i) {
    if (playing === i) { stopPlay(); drawSide(); if (tab === 'demos') drawPage(); return; }
    stopPlay();
    const url = await blobURL(takes[i].id); if (!url) return;
    player = new Audio(url); playing = i;
    player.addEventListener('timeupdate', () => drawSide());
    player.addEventListener('ended', () => { stopPlay(); drawSide(); if (tab === 'demos') drawPage(); });
    await player.play().catch(() => { stopPlay(); toast('Could not play that take.'); });
    drawSide(); if (tab === 'demos') drawPage();
  }
  async function startRec(layer) {
    try {
      const r = await startRecording({ onTick: (s) => { tick = s; const c = root.querySelector('.mu-clock'); if (c) c.textContent = dur(s); } });
      rec = { r, layer }; tick = 0;
      if (layer && V.best != null) { await play(V.best); }
      drawSide();
    } catch { rec = null; toast('Could not use the microphone. Check the browser permission.'); }
  }
  async function stopRec() {
    const { r, layer } = rec; rec = null; stopPlay();
    const { blob, seconds } = await r.stop();
    if (blob.size) {
      const r2 = await addBlob(noteId, blob, { kind: 'audio', name: await nextName(noteId, 'audio'), duration: seconds });
      if (r2?.id && (layer || V.index === 0)) { const f = await getNote(noteId); f.meta = { ...f.meta, ...(layer ? { layers: [...(f.meta?.layers || []), r2.id] } : {}), ...(V.index === 0 ? { hums: [...(f.meta?.hums || []), r2.id] } : {}) }; await saveNote(f); }
    }
    toast('Take saved.'); await drawAll();
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.tab) { tab = b.dataset.tab; drawTabs(); drawPage(); return; }
    if (b.dataset.sel !== undefined) { sel = +b.dataset.sel; drawPage(); root.querySelector('.mu-ta')?.focus(); return; }
    if (b.dataset.play !== undefined) { await play(+b.dataset.play); return; }
    if (b.dataset.best !== undefined) { const fresh = await getNote(noteId); fresh.meta = { ...fresh.meta, best: takes[+b.dataset.best].id }; await saveNote(fresh); await drawAll(); return; }
    const act = b.dataset.act;
    if (act === 'rec') { if (rec) await stopRec(); else await startRec(false); return; }
    if (act === 'layer') { await startRec(true); return; }
    if (act === 'play') { if (V.best != null) await play(V.best); return; }
    if (act === 'watch') { try { const w = await import('../watch-run.js'); await w.start('other', 'Studio'); toast('Stopwatch running · Studio.'); } catch (err) { toast(err.message || 'Could not start the stopwatch.'); } return; }
    if (act === 'written' || act === 'secup' || act === 'secdown' || act === 'secrm') {
      const parts = partsNow();
      if (act === 'written') parts[sel].written = !parts[sel].written;
      if (act === 'secup') { [parts[sel - 1], parts[sel]] = [parts[sel], parts[sel - 1]]; sel -= 1; }
      if (act === 'secdown') { [parts[sel + 1], parts[sel]] = [parts[sel], parts[sel + 1]]; sel += 1; }
      if (act === 'secrm') { if (parts[sel].text.trim() && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'REMOVE · SURE?'; return; } parts.splice(sel, 1); sel = Math.max(0, sel - 1); }
      await saveParts(parts); return;
    }
    try {
      if (b.dataset.move !== undefined) {
        const to = +b.dataset.move;
        await A.moveSong(noteId, to);
        toast(to === 3 ? 'Done. It joins the cabinet\'s tracklist.' : `Moved to ${STEPS[to].name}.`);
        await drawAll(); return;
      }
      if (b.dataset.send) {
        toast(await A.sendSong(noteId, b.dataset.send));
        import('../cutscene/cargo.js').then((m) => m.moved(note.title, b.dataset.send)).catch(() => {});
      }
    } catch (err) { toast(err.message || 'Could not do that.'); }
  }, { signal: ac.signal });

  root.addEventListener('change', async (e) => {
    if (e.target.id !== 'mu-add' || !e.target.value) return;
    const parts = partsNow(); parts.push({ type: e.target.value, text: '', written: false }); sel = parts.length - 1;
    await saveParts(parts); root.querySelector('.mu-ta')?.focus();
  }, { signal: ac.signal });

  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.classList.contains('wp-title')) {
      clearTimeout(saveT); saveT = setTimeout(async () => { const f = await getNote(noteId); f.title = t.value; await saveNote(f); note = f; card(); }, 400); return;
    }
    if (t.classList.contains('mu-memo')) {
      clearTimeout(saveT); saveT = setTimeout(async () => { const f = await getNote(noteId); f.meta = { ...f.meta, memo: t.value }; await saveNote(f); note = f; }, 400); return;
    }
    if (t.classList.contains('mu-ta')) {
      V.parts[sel].text = t.value;
      clearTimeout(saveT); saveT = setTimeout(async () => {
        await saveParts(partsNow(), false);
        V = { ...songView({ note, takes }), minutes: V.minutes };
        // refresh the states on the left and the counts, keep the caret in the box
        root.querySelectorAll('.mu-sec').forEach((el, i) => { const x = V.parts[i]; if (!x) return; const c = el.querySelector('.ui-chip'); c.textContent = x.state === 'written' ? 'WRITTEN' : x.state === 'writing' ? 'WRITING' : 'EMPTY'; c.className = `ui-chip ${x.state === 'writing' ? 'mu-chip' : 'dim'}`; });
        const w = root.querySelector('[data-act="written"]'); if (w) w.disabled = !t.value.trim();
        const s = root.querySelector('.mu-status'); if (s) s.textContent = `${V.words} WORDS · SAVED ON DEVICE · STUDIO TIME COUNTS ITSELF`;
        drawRail();
      }, 500);
    }
  }, { signal: ac.signal });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.dataset.form !== 'details') return;
    const d = new FormData(e.target);
    const bpm = String(d.get('bpm') || '').replace(/\D/g, '').slice(0, 3), target = String(d.get('target') || '').trim();
    if (target && !/^\d{1,2}:\d{2}$/.test(target)) { toast('Target length like 3:20.'); return; }
    const f = await getNote(noteId); f.meta = { ...f.meta, bpm, key: String(d.get('key') || '').trim().slice(0, 20), target }; await saveNote(f);
    toast('Details saved.'); await drawAll();
  }, { signal: ac.signal });

  await drawAll();
  return async () => {
    ac.abort(); clearTimeout(saveT); stopPlay();
    if (rec) { try { const { r } = rec; rec = null; const { blob, seconds } = await r.stop(); if (blob.size) await addBlob(noteId, blob, { kind: 'audio', name: await nextName(noteId, 'audio'), duration: seconds }); } catch { /* nothing recorded */ } }
  };
}
