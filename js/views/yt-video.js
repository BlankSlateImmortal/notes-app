// One video, its own page (board Y3, plan 5.0). #/v/youtube/<id>/video (or /script, /canvas, /recordings, /thumbnails: the
// line-art cabinet's folders open the same page on that tab).
//
// The stage rail across the top (IDEA, SCRIPT, EDIT, READY, SCHEDULED, LIVE, each with its date or time; press one to move the
// video there), the editor with four tabs (Script with beats from bold words, Canvas, Recordings, Thumbnails), and the side:
// THIS VIDEO (channel, cabinet, length, format, goes live, where it comes from, concept, characters), PROGRESS (days, frames in
// cut, script time, edit time from the stopwatch, recordings and thumbnail versions, the by-hand meters), DEADLINES worked back
// from the post date, MARK READY / MARK SCHEDULED / MARK LIVE, FOOTAGE SOURCE, and AFTER IT IS LIVE (the link and the Saturday
// numbers). Everything the old one-page editor kept (title history, script time, beats, thumbnails with one live, every
// recording, the canvas, files, move, scrap, delete) is here.
import { trailHtml, remember, forget } from '../trail.js';
import { listNotes, createNote, getNote, listVaults, moveNote, listBlobs, addBlob, nextName, blobURL, getBlob, holdsNotes, deleteNote, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { mountEditor } from '../editor.js';
import { startRecording } from '../recorder.js';
import { esc, $, fmtDuration, pickFile, openViewer, toast, audioPeaks } from '../ui.js';
import { setCard } from '../shell.js';
import { CONCEPTS, CHARACTERS, dayStr } from '../life/defs.js';
import { mountCanvas } from './canvas.js';
import { framesProgress } from '../canvas-model.js';
import { sideData } from './video-side.js';
import { minutesOn } from '../stars/yt-view.js';
import * as P from '../stars/planner.js';
import * as S from '../stars/stats.js';
import * as A from '../stars/page-actions.js';
import { fileInto, cabOf, channelOf, cabChannel, YT_CHANNELS } from '../stars/cabinets.js';
import { chName } from './yt-forms.js';
import { beatsOf } from './youtube.js';
import * as M from '../stars/yt-video-model.js';

export const PARTS = ['video', 'script', 'canvas', 'recordings', 'thumbnails'];
const TABS = ['script', 'canvas', 'recordings', 'thumbnails'];
const SPANS = M.SPANS;
const IDLE = 5 * 60000; // typing gaps longer than this end a stretch of script time
const up = (s) => String(s || '').toUpperCase();
const PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>';
const PAUSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"></path></svg>';
const { dayLabel, hm, railOf, deadlinesOf, nextMark, daysOf, spanDate } = M;

/* ---------- the page ---------- */
export async function render(root, { vault, noteId, part }) {
  await A.pinYouTube().catch(() => {});
  let tab = TABS.includes(part) ? part : 'script';
  const n0 = await getNote(noteId);
  if (!n0 || n0.deleted || n0.vaultId !== vault.id) {
    root.innerHTML = '<div class="yv yv-gone"><p class="ui-k">THAT VIDEO IS GONE.</p><a class="ui-btn" href="#/s/youtube">◂ STAR</a></div>';
    setCard({ star: 'youtube', title: 'ONE VIDEO', meta: 'YouTube / gone', actions: (forget('youtube', noteId), trailHtml('youtube', 'item')) });
    return () => {};
  }
  const current = n0; current.meta = current.meta || {};
  let cabs = await A.ytCabinets();
  let d = null; // sideData: today, view (plan, factor), item, cab, links
  let events = [];
  let counts = { recs: 0, thumbs: 0, frames: { total: 0, cut: 0, pct: 0 } };
  let rec = null, player = null, playingId = null, cvh = null, cvMounted = false, footOpen = false;
  let lastType = 0, titleT = null;
  const otherVaults = (await listVaults()).filter((v) => holdsNotes(v) && v.id !== vault.id);

  root.innerHTML = `<div class="yv">
    <ol class="yv-rail" id="yv-rail" aria-label="Stage"></ol>
    <section class="yv-main" aria-label="This video">
      <div class="yv-tabs" role="tablist" aria-label="This video" id="yv-tabs"></div>
      <div class="yv-panel">
        <div class="yv-pane" data-pane="script">
          <input class="yv-title" id="yv-title" maxlength="140" placeholder="VIDEO TITLE" aria-label="Video title" value="${esc(current.title || '')}">
          <p class="ui-k yv-was" id="yv-was"></p>
          <div class="yv-tools" role="toolbar" aria-label="Formatting"><button type="button" data-cmd="bold" aria-label="Bold: a beat label"><b>B</b></button><button type="button" data-cmd="italic" aria-label="Italic"><i>I</i></button><button type="button" data-cmd="insertUnorderedList">LIST</button><button type="button" data-act="img">+ IMAGE</button><span class="ui-k">BOLD THE FIRST WORD OF A LINE TO MAKE IT A BEAT</span></div>
          <div class="yv-desk"><div class="yv-editor" data-placeholder="HOOK — … then BEAT 1, BEAT 2. The script stays editable, even after it is posted."></div><nav class="yv-beats" id="yv-beats" aria-label="Beats"></nav></div>
        </div>
        <div class="yv-pane" data-pane="canvas" hidden><div class="yv-cvhead"><span class="ui-k" id="yv-cvprog"></span></div><div class="yv-cvbar" aria-hidden="true"><i id="yv-cvbar"></i></div><div class="yv-cvhost" id="yv-cv"></div></div>
        <div class="yv-pane" data-pane="recordings" hidden><div id="yv-recs" class="yv-recs"></div></div>
        <div class="yv-pane" data-pane="thumbnails" hidden><div class="yv-thumbs" id="yv-thumbs"></div><p class="ui-k yv-pix"><a href="https://pixlr.com/e/" target="_blank" rel="noopener">OPEN PIXLR ↗</a> · MAKE IT THERE, EXPORT, THEN DROP THE FILE HERE · PRESS ONE TO MAKE IT THE LIVE ONE</p><div class="ui-k">ALL FILES</div><div class="yv-files" id="yv-files"></div></div>
        <div class="yv-foot"><span class="ui-k" id="yv-foot"></span><button type="button" class="ui-btn" data-act="watch" id="yv-watch">START STOPWATCH</button></div>
      </div>
    </section>
    <aside class="yv-side" id="yv-side" aria-label="This video's progress"></aside>
  </div>`;

  /* ---------- the editor (script) ---------- */
  let words = (String(current.text || '').match(/\S+/g) || []).length, saved = 'SAVED';
  const ed = mountEditor($('.yv-editor', root), current, {
    onStatus: (s) => { saved = s === 'SAVED' ? `SAVED ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase()}` : 'SAVING…'; drawFoot(); },
    onWords: (w) => { words = w; drawFoot(); },
    onBlobs: () => drawMedia(),
    onChange: () => drawBeats(),
  });
  const patchMeta = (fields) => { const meta = { ...current.meta }; Object.entries(fields).forEach(([k, v]) => { if (v === undefined) delete meta[k]; else meta[k] = v; }); ed.patch({ meta }); };
  const commit = async () => { await ed.flush(); await refresh(); };
  function typed() { // script time: typing in the script or title, gaps over 5 minutes left out
    const now = Date.now(), gap = now - lastType; lastType = now;
    if (gap > IDLE || gap <= 0) return;
    const day = dayStr(), days = { ...(current.meta.scriptDays || {}) }; days[day] = (days[day] || 0) + gap;
    current.meta = { ...current.meta, scriptMs: (current.meta.scriptMs || 0) + gap, scriptDays: days };
  }
  function noteTitle(t) { // every title is kept (Life shows them)
    const titles = Array.isArray(current.meta.titles) ? current.meta.titles : [], v = String(t || '').trim();
    if (!v || titles[titles.length - 1]?.t === v) return;
    patchMeta({ titles: [...titles, { t: v, at: Date.now() }] }); drawWas();
  }
  $('#yv-title', root).addEventListener('input', (e) => { typed(); ed.patch({ title: e.target.value }); drawCard(); clearTimeout(titleT); titleT = setTimeout(() => noteTitle(e.target.value), 2500); });
  $('.yv-editor', root).addEventListener('input', typed);
  if (current.title && !current.meta.titles?.length) patchMeta({ titles: [{ t: current.title.trim(), at: current.updatedAt || Date.now() }] });
  if (!current.meta.log?.length) patchMeta({ log: [{ s: current.meta.stage || 'idea', at: current.createdAt || Date.now() }] });

  function drawWas() {
    const titles = (current.meta.titles || []).map((t) => t.t), older = titles.slice(0, -1).reverse().slice(0, 2);
    $('#yv-was', root).innerHTML = titles.length > 1 ? `TITLE V${titles.length} · WAS ${older.map((t) => `“${esc(up(t))}”`).join(', ')} · LIFE KEEPS THEM ALL` : '';
  }
  function drawBeats() {
    const { beats, words: w } = beatsOf(ed.el.innerHTML);
    const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
    $('#yv-beats', root).innerHTML = `<span class="ui-k">BEATS</span>${beats.length ? beats.map((b, i) => `<button type="button" class="yv-beat" data-beat="${i}"><span>${esc(up(b.label))}</span><small>${clock(b.at)}</small></button>`).join('') : '<p class="ui-k yv-lh">NONE YET</p>'}<small class="ui-k">≈ ${Math.max(1, Math.round(w / 150))} MIN READ ALOUD</small>`;
  }
  function drawFoot() {
    const el = $('#yv-foot', root); if (!el) return;
    el.textContent = `${words.toLocaleString('en-US')} WORDS · ${saved} · SCRIPT TIME COUNTS ITSELF · ${hm(current.meta.scriptMs)}`;
  }

  /* ---------- tabs ---------- */
  function drawTabs() {
    const f = counts.frames;
    const label = { script: 'SCRIPT', canvas: `CANVAS${f.total ? ` · ${f.cut}/${f.total} IN CUT` : ''}`, recordings: `RECORDINGS · ${counts.recs}`, thumbnails: `THUMBNAILS · ${counts.thumbs}` };
    $('#yv-tabs', root).innerHTML = TABS.map((t) => `<button type="button" class="yv-tab${t === tab ? ' on' : ''}" role="tab" aria-selected="${t === tab}" data-tab="${t}">${label[t]}</button>`).join('');
    root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    if (tab === 'canvas' && !cvMounted) mountCv();
  }
  function setTab(t) { tab = t; history.replaceState(history.state, '', `#/v/youtube/${encodeURIComponent(current.id)}/${t === 'script' ? 'video' : t}`); drawTabs(); }

  /* ---------- canvas ---------- */
  const paintFrames = (p) => {
    counts.frames = { total: p.total || 0, cut: p.cut || 0, pct: p.pct || 0 };
    const el = $('#yv-cvprog', root), bar = $('#yv-cvbar', root);
    if (el) el.textContent = p.total ? `${p.cut} OF ${p.total} FRAMES IN CUT · ${p.shot} SHOT · ${p.drawn} DRAWN · ${p.secs} S` : 'NO FRAMES YET: ADD A FRAME TO THE CANVAS';
    if (bar) bar.style.width = `${p.pct || 0}%`;
  };
  async function canvasNote() { return (await listNotes(vault.id)).find((n) => n.meta?.kind === 'canvas' && n.meta?.forVideo === current.id) || null; }
  async function mountCv() {
    cvMounted = true;
    const host = $('#yv-cv', root); const cn = await canvasNote();
    if (!host.isConnected) return;
    if (!cn) {
      host.className = 'yv-cvhost is-empty';
      host.innerHTML = '<button type="button" class="ui-btn pri" data-act="startcv">+ START A CANVAS FOR THIS VIDEO</button><p class="ui-k yv-lh">FRAMES, CARDS AND ARROWS FOR THIS VIDEO. MARK EACH FRAME DRAWN, SHOT OR IN CUT TO SEE HOW FAR ALONG IT IS.</p>';
      return;
    }
    host.className = 'yv-cvhost'; host.innerHTML = '';
    cvh = mountCanvas(host, cn, { vaultId: vault.id, onStatus: () => {}, onOpenNote: (id) => { location.hash = `#/v/${encodeURIComponent(vault.id)}/${encodeURIComponent(id)}`; }, onFrames: (p) => { paintFrames(p); drawTabs(); drawSide(); } });
    paintFrames(framesProgress(cn.meta.canvas));
  }

  /* ---------- recordings, thumbnails, files ---------- */
  async function drawMedia() {
    const blobs = await listBlobs(current.id);
    if (!root.isConnected) return;
    const images = blobs.filter((b) => b.kind === 'image'), audios = blobs.filter((b) => b.kind === 'audio');
    const thumbIds = (current.meta.thumbs || []).map((t) => t.id).filter((tid) => images.some((b) => b.id === tid));
    if (current.meta.thumb && !thumbIds.includes(current.meta.thumb) && images.some((b) => b.id === current.meta.thumb)) thumbIds.push(current.meta.thumb);
    const live = current.meta.thumb && thumbIds.includes(current.meta.thumb) ? current.meta.thumb : thumbIds[thumbIds.length - 1];
    counts.recs = audios.length; counts.thumbs = thumbIds.length;
    const tEl = $('#yv-thumbs', root);
    tEl.innerHTML = thumbIds.map((tid, i) => `<button type="button" class="yv-th${tid === live ? ' is-live' : ''}" data-thumb="${tid}" aria-label="Thumbnail version ${i + 1}${tid === live ? ' (live)' : ''}"><img alt=""><em>V${i + 1}${tid === live ? ' · LIVE' : ''}</em></button>`).join('')
      + '<button type="button" class="yv-th yv-th-add" data-act="thumb" aria-label="Add a thumbnail version"><b>+</b><em>ADD A VERSION · OR DROP A FILE</em></button>';
    for (const im of tEl.querySelectorAll('[data-thumb] img')) im.src = await blobURL(im.parentElement.dataset.thumb);
    const rEl = $('#yv-recs', root);
    rEl.innerHTML = audios.map((a) => `<div class="yv-memo"><button type="button" class="yv-round" data-playid="${a.id}" aria-label="Play ${esc(a.name)}">${playingId === a.id ? PAUSE : PLAY}</button><div class="yv-wave" data-wave="${a.id}" aria-hidden="true"></div><span class="ui-k">${esc(up(a.name))}</span><b>${fmtDuration(a.duration)}</b></div>`).join('')
      + `<div class="yv-memo yv-memo-rec"><button type="button" class="yv-round rec${rec ? ' is-live' : ''}" data-act="rec" aria-label="${rec ? 'Stop recording' : 'Record a new take'}">${rec ? '■' : '●'}</button><div class="yv-wave" id="yv-wave" aria-hidden="true">${rec ? Array.from({ length: 40 }, () => '<i style="height:8%"></i>').join('') : ''}</div><span class="ui-k" id="yv-rec-t">${rec ? '00:00' : 'RECORD A NEW TAKE'}</span></div>`;
    for (const w of rEl.querySelectorAll('[data-wave]')) { const a = audios.find((x) => x.id === w.dataset.wave); const peaks = await audioPeaks(a.blob, 40); w.innerHTML = peaks.map((p) => `<i style="height:${Math.max(8, Math.round(p * 100))}%"></i>`).join(''); }
    $('#yv-files', root).innerHTML = blobs.map((b) => `<button type="button" class="ui-chip" data-blob="${b.id}">${esc(b.name)}${b.kind === 'audio' ? ` · ${fmtDuration(b.duration)}` : ''}</button>`).join('') || '<span class="ui-k">NO FILES YET</span>';
    drawTabs(); drawSide();
  }
  async function addImage(asThumb, dropped) {
    const f = dropped || await pickFile('image/*'); if (!f) return;
    const b = await addBlob(current.id, f, { kind: 'image', name: await nextName(current.id, 'image') });
    if (asThumb) patchMeta({ thumb: b.id, thumbs: [...(current.meta.thumbs || []), { id: b.id, at: Date.now() }] }); else ed.insertImage(b.id, b.name);
    drawMedia();
  }
  async function toggleRec() {
    if (rec) { const r = rec; rec = null; const { blob, seconds } = await r.stop(); if (blob.size) await addBlob(current.id, blob, { kind: 'audio', name: await nextName(current.id, 'audio'), duration: seconds }); drawMedia(); return; }
    try {
      if (player) { player.pause(); player = null; playingId = null; }
      rec = await startRecording({ onTick: (s, level) => {
        const t = $('#yv-rec-t', root); if (t) t.textContent = fmtDuration(s);
        const w = $('#yv-wave', root); if (w && w.children.length) { const bars = w.children; for (let i = 0; i < bars.length - 1; i++) bars[i].style.height = bars[i + 1].style.height; bars[bars.length - 1].style.height = `${Math.max(8, Math.round(level * 100))}%`; }
      } });
      drawMedia();
    } catch { rec = null; toast('Could not use the microphone. Check the browser permission.'); }
  }
  async function togglePlay(id) {
    if (player && playingId === id && !player.paused) { player.pause(); playingId = null; drawMedia(); return; }
    if (player) player.pause();
    player = new Audio(await blobURL(id)); playingId = id;
    player.onended = () => { playingId = null; drawMedia(); };
    player.play().then(drawMedia).catch(() => { playingId = null; toast('The browser blocked playback. Press play again.'); });
  }
  root.addEventListener('dragover', (e) => { const c = e.target.closest?.('#yv-thumbs'); if (c && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); c.classList.add('is-drop'); } });
  root.addEventListener('dragleave', (e) => e.target.closest?.('#yv-thumbs')?.classList.remove('is-drop'));
  root.addEventListener('drop', (e) => { const c = e.target.closest?.('#yv-thumbs'); if (!c) return; e.preventDefault(); c.classList.remove('is-drop'); const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); if (f) addImage(true, f); });

  /* ---------- rail, card, side ---------- */
  const cabRec = () => cabs.find((c) => c.id === cabOf(current, 'youtube')) || null;
  function backHref() { const c = cabOf(current, 'youtube'); return c ? `#/v/youtube/cabinet/${encodeURIComponent(c)}` : '#/v/youtube/tray'; }
  function drawCard() {
    const cab = cabRec();
    setCard({
      star: 'youtube', title: 'ONE VIDEO',
      meta: `YouTube / ${chName(channelOf(current, cab))} · ${cab ? up(cab.name) : 'IDEAS TRAY'} / ${up(current.title || 'Untitled')}`,
      actions: (remember('youtube', { cab: cab ? { id: cab.id, name: cab.name } : null, item: { id: current.id, name: current.title } }), trailHtml('youtube', 'item')),
    });
  }
  function drawRail() {
    const plan = d?.item?.plan || null;
    $('#yv-rail', root).innerHTML = railOf(current, plan, d?.today || P.fmtDay(new Date())).map((s) => `<li class="yv-step ${s.state}"${s.state === 'now' ? ' aria-current="step"' : ''}><button type="button" data-stage="${s.id}" title="Move the video to ${esc(s.name)}"><b>${esc(s.name)}</b><span>${esc(s.sub)}</span></button></li>`).join('')
      + (current.meta.stage === 'scrapped' ? '<li class="yv-step yv-scr"><b>SCRAPPED</b><span>PRESS A STEP TO BRING IT BACK</span></li>' : '');
  }
  function drawSide() {
    if (!d) return;
    const m = current.meta, cab = cabRec(), today = d.today, plan = d.item?.plan || null, st = d.item?.standing;
    const ch = channelOf(current, cab), dd = daysOf(current, today), f = counts.frames;
    const editMin = minutesOn(events, current.id), mark = nextMark(m.stage);
    const src = m.source, prog = m.progress || {};
    const statsOn = m.stage === 'posted', week = S.weekOfDay(today), folded = d.view.folded;
    const tone = { behind: `BEHIND · THE ${up(st?.stage)} IS LATE`, catchup: `CATCH-UP · ${st?.late} DAY${st?.late === 1 ? '' : 'S'} PAST THE POST DATE`, due: `DUE TODAY · THE ${up(st?.stage)}` }[st?.state];
    const row = (k, v) => `<div class="ui-row yv-r"><span>${k}</span>${v}</div>`;
    const sel = (attr, opts) => `<select class="yv-sel" ${attr}>${opts}</select>`;
    $('#yv-side', root).innerHTML = `
      <div class="ui-card yv-card"><div class="ui-k">THIS VIDEO</div>
        ${row('CHANNEL', sel('data-f="channel" aria-label="Channel"', `<option value="">${esc(cabChannel(cab) ? `CABINET'S · ${chName(cabChannel(cab))}` : 'NO CHANNEL')}</option>${YT_CHANNELS.map((c) => `<option value="${c}"${m.channel === c ? ' selected' : ''}>${chName(c)}</option>`).join('')}`))}
        ${row('CABINET', sel('data-f="cab" aria-label="Cabinet"', `<option value="">IDEAS TRAY · UNFILED</option>${cabs.map((c) => `<option value="${esc(c.id)}"${cab?.id === c.id ? ' selected' : ''}>${esc(up(c.name))}</option>`).join('')}`))}
        ${row('INTENDED LENGTH', sel('data-f="span" aria-label="Intended length"', `<option value="">—</option>${Object.entries(SPANS).map(([k, v]) => `<option value="${k}"${m.span === k ? ' selected' : ''}>${v}</option>`).join('')}`))}
        ${row('FORMAT', sel('data-f="format" aria-label="Format"', `<option value="">AUTO · ${esc(up(P.FORMATS[P.formatOf(current, cab?.id)].name))}</option>${Object.entries(P.FORMATS).map(([k, x]) => `<option value="${k}"${m.format === k ? ' selected' : ''}>${esc(up(x.name))}</option>`).join('')}`))}
        ${row('GOES LIVE', `<input type="date" class="yv-sel" data-f="postDate" aria-label="Goes live" value="${esc(m.postDate || '')}">`)}
        ${row('FROM', `${sel('data-f="source" aria-label="Where it comes from"', `<option value="">NOTHING</option>${d.links.map((l) => `<option value="${esc(`${l.v}|${l.id}`)}"${src && src.v === l.v && src.id === l.id ? ' selected' : ''}>${esc(up(l.title))} (${l.v === 'writing' ? 'WRITING' : 'WATCH LIST'})</option>`).join('')}`)}${src ? `<a class="yv-go" href="#/v/${encodeURIComponent(src.v)}/${encodeURIComponent(src.id)}" aria-label="Open ${esc(src.title || 'the source')}">↗</a>` : ''}`)}
        ${row('CONCEPT', sel('data-f="concept" aria-label="Concept"', `<option value="">—</option>${CONCEPTS.map((x) => `<option${m.concept === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}`))}
        ${row('CHARACTERS', sel('data-f="characters" aria-label="Characters"', `<option value="">—</option>${CHARACTERS.map((x) => `<option${m.characters === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}`))}
      </div>
      <div class="ui-card yv-card"><div class="ui-k">PROGRESS</div>
        ${row('DAYS SINCE START', `<b>${dd.since}${dd.of ? ` OF ${dd.of}` : ''}</b>`)}
        ${row('FRAMES IN CUT', `<b>${f.total ? `${f.cut} OF ${f.total}` : '—'}</b>`)}
        <div class="yv-bar" role="img" aria-label="${f.cut} of ${f.total} frames in cut"><i style="width:${f.pct || 0}%"></i></div>
        ${row('SCRIPT TIME', `<b>${hm(m.scriptMs)}</b>`)}
        ${row('EDIT TIME (STOPWATCH)', `<b>${hm(editMin * 60000)}</b>`)}
        ${row('RECORDINGS · THUMBNAIL VERSIONS', `<b>${counts.recs} · ${counts.thumbs}</b>`)}
        <details class="yv-hand"><summary class="ui-k">BY HAND · SCRIPT ${prog.script || 0}% · FILM ${prog.film || 0}% · EDIT ${prog.edit || 0}%</summary>
          ${['script', 'film', 'edit'].map((k) => `<label class="yv-meter"><span class="ui-k">${up(k)}</span><input type="range" min="0" max="100" step="5" value="${prog[k] || 0}" data-prog="${k}" aria-label="${k} progress"><b>${prog[k] || 0}%</b></label>`).join('')}</details>
      </div>
      <div class="ui-card yv-card"><div class="ui-k">DEADLINES</div>
        ${plan ? deadlinesOf(current, plan).map((x) => row(x.k, `<b class="${x.done ? 'yv-done' : ''}">${x.done ? `DONE ${esc(P.dayName(x.day))}` : esc(dayLabel(x.day))}</b>`)).join('') : '<p class="ui-k yv-lh">SET A GOES-LIVE DATE AND THE DEADLINES WORK BACK FROM IT (SUNDAY IS REST).</p>'}
        ${plan && !plan.known ? '<p class="ui-k">LENGTHS ARE A GUESS FOR THIS FORMAT</p>' : ''}${tone ? `<p class="ui-warn yv-tone">${esc(tone)}</p>` : ''}
      </div>
      <div class="yv-marks">
        <button type="button" class="ui-btn${mark === 'ready' ? ' pri' : ' off'}" data-mark="ready" ${mark === 'ready' ? '' : 'aria-disabled="true"'}>MARK READY</button>
        <button type="button" class="ui-btn${mark === 'scheduled' ? ' pri' : ' off'}" data-mark="scheduled" ${mark === 'scheduled' ? '' : 'aria-disabled="true"'}>MARK SCHEDULED</button>
        ${mark === 'posted' ? '<button type="button" class="ui-btn pri" data-mark="posted">MARK LIVE</button>' : ''}
        <button type="button" class="ui-btn${m.footage ? ' on' : ''}" data-act="footage" aria-expanded="${footOpen}">FOOTAGE SOURCE${m.footage ? ' ✓' : ''}</button>
      </div>
      ${footOpen ? `<label class="ui-card yv-card yv-foot-src"><span class="ui-k">FOOTAGE SOURCE · WHERE THE CLIPS COME FROM (SHOW, EPISODE, SITE). A MONETISED CHANNEL CAN GET CLAIMS ON ANIME FOOTAGE.</span><textarea data-f="footage" rows="3" maxlength="400">${esc(m.footage || '')}</textarea></label>` : ''}
      <div class="ui-card yv-card yv-after${statsOn ? '' : ' is-off'}"><div class="ui-k">AFTER IT IS LIVE · TYPED ON SATURDAY${statsOn ? ` · WEEK OF ${esc(dayLabel(week))}` : ''}</div>
        <label class="yv-fld"><span>VIDEO LINK</span><span class="yv-link"><input type="url" data-f="link" placeholder="https://…" value="${esc(m.link || '')}" ${statsOn ? '' : 'disabled'}>${m.link ? `<a class="yv-go" href="${esc(m.link)}" target="_blank" rel="noopener" aria-label="Open the video">↗</a>` : ''}</span></label>
        <div class="yv-stats">${S.VIDEO_METRICS.map((x) => { const cur = folded[current.id]?.[x.id]?.[week]; const last = S.latestOf(folded, current.id, x.id); return `<label class="yv-fld"><span>${esc({ views: 'VIEWS', likes: 'LIKES', comments: 'COMMENTS', impressions: 'IMPR.', ctr: 'CTR', avgSec: 'AVD', avgPct: '% VIEWED', hours: 'WATCH H' }[x.id])}</span><input type="number" inputmode="decimal" min="0" step="any" data-stat="${x.id}" value="${cur ?? ''}" placeholder="${last ?? '—'}" ${statsOn ? '' : 'disabled'}></label>`; }).join('')}</div>
        <p class="ui-k yv-lh">WHEN LIVE THIS FOLDER LEAVES THE 4-FOLDER LIMIT AND FILES INTO THE ROOM. EVERYTHING STAYS OPENABLE.</p>
      </div>
      <div class="yv-more">
        <button type="button" class="ui-btn" data-act="scrap">${m.stage === 'scrapped' ? 'BRING IT BACK' : 'SCRAP'}</button>
        <select class="yv-sel ui-btn" data-f="move" aria-label="Move to another vault"><option value="">MOVE TO…</option>${otherVaults.map((v) => `<option value="${esc(v.id)}">${esc(up(v.name))}</option>`).join('')}</select>
        <button type="button" class="ui-btn" data-act="del">DELETE</button>
      </div>`;
  }
  async function drawWatch() {
    const w = await import('../watch-run.js'), run = await w.running(), b = $('#yv-watch', root); if (!b) return;
    const goal = { idea: 'script', script: 'script', film: 'edit', edit: 'edit', ready: 'post', scheduled: 'post' }[current.meta.stage || 'idea'] || 'other';
    const mine = run && run.ref === current.id;
    b.textContent = mine ? `STOP STOPWATCH · ${up(run.goal)}` : `START STOPWATCH · ${up(goal)}`;
    b.dataset.goal = goal; b.classList.toggle('pri', !!mine); b.dataset.mine = mine ? '1' : '';
  }
  async function refresh() {
    [d, events, cabs] = await Promise.all([sideData(current, vault), allEvents().catch(() => []), A.ytCabinets()]);
    if (!root.isConnected) return;
    drawCard(); drawRail(); drawSide(); drawTabs(); drawFoot(); drawWatch();
  }

  /* ---------- changes ---------- */
  function setStage(s) {
    const log = Array.isArray(current.meta.log) ? current.meta.log : [];
    if ((current.meta.stage || 'idea') === s) return;
    patchMeta({ stage: s, log: [...log, { s, at: Date.now() }], ...(s === 'posted' ? { postedAt: P.fmtDay(new Date()) } : {}) });
    commit();
  }
  async function fileTo(cabId) {
    const notes = await listNotes(vault.id);
    const r = fileInto(cabs, current, 'youtube', cabId || null, notes);
    if (r.error) { toast(r.error); drawSide(); return; }
    const extra = {};
    const ch = cabChannel(cabs.find((c) => c.id === cabId));
    if (cabId && !YT_CHANNELS.includes(current.meta.channel) && ch) extra.channel = ch;
    patchMeta({ ...r.patch, ...extra }); await commit();
    if (cabId) import('../cutscene/cargo.js').then((x) => x.filed(current.title, cabs.find((c) => c.id === cabId)?.name, 'youtube')).catch(() => {});
  }
  root.addEventListener('change', async (e) => {
    const t = e.target, f = t.dataset.f;
    if (t.dataset.stat) {
      if (t.value === '') return;
      try { await A.saveStats([{ video: current.id, metric: t.dataset.stat, value: t.value }], S.weekOfDay(d.today)); toast('Saved this week\'s number.'); } catch (err) { toast(err.message); }
      return refresh();
    }
    if (!f) return;
    if (f === 'channel') { patchMeta({ cab: current.meta.cab === undefined ? (cabOf(current, 'youtube') || '') : current.meta.cab, channel: t.value || undefined }); return commit(); }
    if (f === 'cab') return fileTo(t.value);
    if (f === 'source') { const [v, id] = String(t.value).split('|'); const l = d.links.find((x) => x.v === v && x.id === id); patchMeta({ source: l ? { v, id, title: l.title } : undefined }); return commit(); }
    if (f === 'move') {
      const to = t.value; if (!to) return;
      const nid = current.id, title = current.title;
      await ed.flush(); await moveNote(nid, to); location.hash = `#/v/${to}/${nid}`;
      import('../cutscene/cargo.js').then((x) => x.moved(title, to)).catch(() => {});
      return;
    }
    if (f === 'span') { const day = spanDate(t.value, d.today); patchMeta({ span: t.value || undefined, ...(day && !current.meta.postDate ? { postDate: day } : {}) }); return commit(); }
    if (['postDate', 'format', 'concept', 'characters'].includes(f)) { patchMeta({ [f]: t.value || undefined }); return commit(); }
    if (f === 'link' || f === 'footage') { patchMeta({ [f]: t.value.trim() || undefined }); return commit(); }
  });
  root.addEventListener('input', (e) => {
    const k = e.target.dataset.prog; if (!k) return;
    const v = +e.target.value; patchMeta({ progress: { ...(current.meta.progress || {}), [k]: v } });
    e.target.nextElementSibling.textContent = `${v}%`;
  });
  root.addEventListener('mousedown', (e) => { if (e.target.closest('.yv-tools button')) e.preventDefault(); });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tab) return setTab(t.dataset.tab);
    if (t.dataset.stage) return setStage(t.dataset.stage);
    if (t.dataset.mark) { if (t.getAttribute('aria-disabled') === 'true') return; return setStage(t.dataset.mark); }
    if (t.dataset.cmd) return ed.exec(t.dataset.cmd);
    if (t.dataset.playid) return togglePlay(t.dataset.playid);
    if (t.dataset.beat !== undefined) {
      const label = beatsOf(ed.el.innerHTML).beats[+t.dataset.beat]?.label;
      [...ed.el.querySelectorAll('b, strong')].find((b) => b.textContent.trim().replace(/[:\-–—]+$/, '') === label)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (t.dataset.thumb) {
      if (current.meta.thumb !== t.dataset.thumb) { patchMeta({ thumb: t.dataset.thumb }); return drawMedia(); }
      const b = await getBlob(t.dataset.thumb);
      if (b) openViewer(b, { onDelete: (g) => { const thumbs = (current.meta.thumbs || []).filter((x) => x.id !== g.id); patchMeta({ thumbs, thumb: current.meta.thumb === g.id ? thumbs[thumbs.length - 1]?.id || null : current.meta.thumb }); drawMedia(); } });
      return;
    }
    if (t.dataset.blob) { const b = await getBlob(t.dataset.blob); if (b) openViewer(b, { onDelete: (g) => { ed.removeImage(g.id); drawMedia(); } }); return; }
    switch (t.dataset.act) {
      case 'img': return addImage(false);
      case 'thumb': return addImage(true);
      case 'rec': return toggleRec();
      case 'startcv': await createNote(vault.id, { title: `${current.title || 'Video'} · canvas`, meta: { kind: 'canvas', forVideo: current.id } }); cvMounted = false; return mountCv();
      case 'footage': footOpen = !footOpen; drawSide(); if (footOpen) $('[data-f="footage"]', root)?.focus(); return;
      case 'watch': {
        const w = await import('../watch-run.js');
        if (t.dataset.mine) { await w.stop(); toast('Stopwatch saved on this video.'); } else { await w.start(t.dataset.goal, current.title || 'Video', current.id); toast(`Stopwatch running · ${up(t.dataset.goal)}.`); }
        return refresh();
      }
      case 'scrap': return setStage(current.meta.stage === 'scrapped' ? (current.meta.log || []).filter((l) => l.s !== 'scrapped').slice(-1)[0]?.s || 'idea' : 'scrapped');
      case 'del':
        if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = 'DELETE · SURE?'; return; }
        { const back = backHref(); await ed.flush(); await deleteNote(current.id); forget('youtube', current.id); toast('Deleted.'); location.hash = back; }
        return;
      default:
    }
  });
  const onWatch = () => drawWatch();
  bus.addEventListener('stopwatch', onWatch);

  drawWas(); drawBeats(); drawFoot(); drawTabs();
  await refresh();
  drawMedia();
  if (!current.title) $('#yv-title', root).focus();

  return async () => {
    bus.removeEventListener('stopwatch', onWatch);
    clearTimeout(titleT);
    const t = $('#yv-title', root)?.value; if (t) noteTitle(t);
    if (rec) { try { const r = rec; rec = null; const { blob, seconds } = await r.stop(); if (blob.size) await addBlob(current.id, blob, { kind: 'audio', name: await nextName(current.id, 'audio'), duration: seconds }); } catch { /* gone */ } }
    if (player) player.pause();
    await ed.flush(); ed.destroy();
    if (cvh) { cvh.flush?.(); cvh.destroy?.(); }
  };
}
