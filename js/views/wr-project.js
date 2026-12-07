// One Writing project (plan S12 step 12.2, board WR3): the stage rail, the page (a real editor), the canvas / memos / files of the
// project, its word goal, outline, links, SEND TO, and moving it on by hand. At #/v/writing/<id>/project, inside the Writing room,
// so the room timing counts the writing time on it. Canvas, memos and files open in the desk, where their tools live.
import { esc, toast } from '../ui.js';
import { getNote, listNotes, listBlobs, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { mountEditor } from '../editor.js';
import { projectView, STEPS, hm } from '../stars/wr-model.js';
import { cabOf } from '../stars/cabinets.js';
import * as A from '../stars/page-actions.js';
import { setCard } from '../shell.js';
import { cabinetHref } from './wr-cabinet.js';

const up = (s) => String(s ?? '').toUpperCase();
const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
const stamp = (t) => { const d = new Date(t); return `${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()]} ${String(d.getDate()).padStart(2, '0')} ${d.toLocaleString('en-US', { month: 'short' }).toUpperCase()} ${d.getFullYear()} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export async function render(root, { noteId }) {
  const ac = new AbortController();
  let note = await getNote(noteId);
  if (!note || note.deleted) { root.innerHTML = '<div class="wp"><p class="wc-empty">That project is gone. <a href="#/s/writing">Back to the star</a>.</p></div>'; return null; }
  let ed = null, P = null, side = { canvas: null, memos: 0, files: 0, links: [], cabName: '' };
  const cab = cabOf(note, 'writing');

  root.innerHTML = `<div class="wp" style="--sc:#6f7dff;--sci:#05061f">
    <div class="wp-rail" role="list" aria-label="Stage"></div>
    <section class="wp-main" aria-label="This project">
      <div class="wp-tabs" role="tablist" aria-label="This project"></div>
      <div class="wp-page">
        <div class="wp-tools" role="toolbar" aria-label="Format">
          <button type="button" class="ui-btn wp-tb" data-cmd="bold" aria-label="Bold">B</button><button type="button" class="ui-btn wp-tb" data-cmd="italic" aria-label="Italic">I</button>
          <button type="button" class="ui-btn wp-tb" data-cmd="insertUnorderedList">LIST</button><button type="button" class="ui-btn wp-tb" data-cmd="formatBlock" data-val="h2" aria-label="Heading">H</button>
          <a class="ui-btn wp-tb" href="#/v/writing/${encodeURIComponent(noteId)}/notes">+ IMG</a><a class="ui-btn wp-tb" href="#/v/writing/${encodeURIComponent(noteId)}/notes">[[ LINK ]]</a>
          <a class="ui-btn wp-tb wp-rec" href="#/v/writing/${encodeURIComponent(noteId)}/voice">● REC</a></div>
        <div class="ui-k wp-date">${esc(stamp(note.updatedAt || Date.now()))}</div>
        <input class="wp-title" value="${esc(note.title || '')}" placeholder="Untitled" aria-label="Project title" maxlength="160">
        <div class="wp-ed"></div>
        <div class="wp-foot"><span class="ui-k wp-status"></span><button type="button" class="ui-btn" data-act="watch">START STOPWATCH · WRITING</button></div>
      </div>
    </section>
    <aside class="wp-side" aria-label="Project progress"></aside></div>`;
  const $ = (s) => root.querySelector(s);

  const card = () => setCard({ star: 'writing', title: note.title || 'Untitled', meta: `Writing / ${side.cabName || cab || 'unfiled'}`,
    actions: `<a class="dash" href="#/s/writing">◂ STAR</a>${cab ? `<a href="${cabinetHref(cab)}">◂ ${esc(String(side.cabName || cab).toUpperCase())}</a>` : ''}<a href="#/v/writing">ROOM ▸</a>` });

  function drawRail() {
    $('.wp-rail').innerHTML = P.rail.map((s) => `<div class="wc-step ${s.state === 'later' ? '' : s.state}" role="listitem"${s.state === 'now' ? ' aria-current="step"' : ''}><b>${s.name}${s.state === 'now' && s.id !== 'done' ? ' · NOW' : ''}</b><span>${esc(s.sub)}</span></div>`).join('');
  }
  function drawTabs() {
    const c = side.canvas;
    $('.wp-tabs').innerHTML = `<button type="button" class="ui-tab on" role="tab" aria-selected="true">PAGE</button>
      <a class="ui-tab" role="tab" aria-selected="false" href="#/v/writing/${encodeURIComponent(noteId)}/canvas">CANVAS${c ? ` · ${c.cards} CARD${c.cards === 1 ? '' : 'S'} · ${c.frames} FRAME${c.frames === 1 ? '' : 'S'}` : ' · NEW'}</a>
      <a class="ui-tab" role="tab" aria-selected="false" href="#/v/writing/${encodeURIComponent(noteId)}/voice">MEMOS · ${side.memos}</a>
      <a class="ui-tab" role="tab" aria-selected="false" href="#/v/writing/${encodeURIComponent(noteId)}/notes">FILES · ${side.files}</a>`;
  }
  function drawStatus(w) {
    $('.wp-status').textContent = `${n0(w)} WORDS · ${Math.max(1, Math.round(w / 230))} MIN READ · SAVED ON DEVICE · WRITING TIME COUNTS ITSELF`;
  }
  function drawSide() {
    const i = P.index, next = STEPS[i + 1];
    $('.wp-side').innerHTML = `<div class="ui-card"><div class="ui-k">WORD GOAL</div>
        <div class="wp-big"><span class="wp-n">${n0(P.words)}</span><span class="ui-k">${P.hasGoal ? `OF ${n0(P.goal)}` : `OF ${n0(P.goal)} · DEFAULT`}</span></div>
        <div class="ui-bar" role="img" aria-label="${n0(P.words)} of ${n0(P.goal)} words"><i style="width:${Math.min(100, Math.round((P.words / P.goal) * 100))}%;background:var(--sc)"></i></div>
        <div class="ui-row"><span>TODAY</span><b>${P.today ? `+${n0(P.today)}` : '0'}</b></div>
        <div class="ui-row"><span>WRITING TIME ON THIS PROJECT</span><b>${hm(P.minutes)}</b></div>
        <form class="wp-goal" data-form="goal"><input name="g" type="number" min="50" max="500000" inputmode="numeric" placeholder="${P.hasGoal ? n0(P.goal) : 'SET A GOAL'}" aria-label="Word goal"><button type="submit" class="ui-btn wc-sm">SET</button></form></div>
      <div class="ui-card"><div class="ui-k">OUTLINE</div>
        ${P.outline.map((o, k) => `<button type="button" class="ui-row wp-out" data-h="${k}"><b>${esc(up(o.title || '…'))}</b><span>${n0(o.words)} W</span></button>`).join('')}
        <button type="button" class="ui-row wp-out" data-act="addsec"><b class="dim">${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][P.outline.length] || '+'}. + ADD A SECTION</b><span></span></button></div>
      <div class="ui-card"><div class="ui-k">LINKS · THEY FOLLOW YOU BOTH WAYS</div>
        <div class="ui-row"><span>CANVAS</span><b>${side.canvas ? `<a href="#/v/writing/${encodeURIComponent(noteId)}/canvas">${esc(up(side.canvas.title))}</a>` : '—'}</b></div>
        ${side.links.map((l) => `<div class="ui-row"><span>LINKED FROM</span><b><a href="${l.href}">${esc(up(l.title))}</a></b></div>`).join('')}
        <div class="ui-row"><span>TAGS</span><b>${esc([...(note.meta?.tags || []), STEPS[i].name].map(up).join(' · '))}</b></div></div>
      <div class="ui-card ink"><div class="ui-k ink">SEND TO ▾</div>
        <div class="wp-send"><button type="button" class="ui-btn pri yt" data-send="youtube">YOUTUBE IDEA</button><button type="button" class="ui-btn" data-send="music">MUSIC</button>
          <button type="button" class="ui-btn off" aria-disabled="true" title="Not there yet">WATCH LIST</button><button type="button" class="ui-btn dash off" aria-disabled="true" title="Not there yet">HOBBIES</button></div>
        <div class="ui-k wc-lh">YOUTUBE IDEA FILES A COPY INTO THE IDEAS TRAY (CARGO-BOX CUTSCENE) AND KEEPS THE LINK BACK. MUSIC MAKES A NEW SONG FROM IT. WATCH LIST AND HOBBIES COME LATER.</div></div>
      <div class="wp-moves">${i < 4 ? `<button type="button" class="ui-btn pri" data-move="${i + 1}">${i === 3 ? 'MARK DONE' : `MOVE TO ${next.name} STAGE`}</button>` : `<button type="button" class="ui-btn" data-move="3">BACK TO EDIT</button>`}
        ${i < 3 ? '<button type="button" class="ui-btn off" aria-disabled="true">MARK DONE</button>' : ''}${i > 0 && i < 4 ? `<button type="button" class="ui-btn dash" data-move="${i - 1}">◂ BACK A STAGE</button>` : ''}</div>`;
  }

  async function loadSide() {
    const [all, blobs] = await Promise.all([listNotes('writing').catch(() => []), listBlobs(noteId).catch(() => [])]);
    const own = all.find((n) => !n.deleted && n.meta?.kind === 'canvas' && n.meta?.forNote === noteId);
    const cards = own?.meta?.canvas?.cards || [];
    side = {
      canvas: own ? { title: own.title || 'Canvas', cards: cards.filter((k) => k.type !== 'frame' && k.type !== 'group').length, frames: cards.filter((k) => k.type === 'frame').length } : null,
      memos: blobs.filter((b) => b.kind === 'audio').length, files: blobs.filter((b) => b.kind !== 'audio').length,
      links: all.filter((n) => !n.deleted && n.id !== noteId && (n.html || '').includes(`/${noteId}"`)).slice(0, 3).map((n) => ({ title: n.title || 'Untitled', href: `#/v/writing/${encodeURIComponent(n.id)}` })),
      cabName: '',
    };
    try { const { getSetting } = await import('../store.js'); const list = (await getSetting('stars:cabinets', null))?.writing || []; side.cabName = list.find((c) => c.id === cab)?.name || cab; } catch { side.cabName = cab; }
    const events = await allEvents().catch(() => []);
    P = projectView({ note, events, notes: all });
  }

  async function drawAll() { await loadSide(); card(); drawRail(); drawTabs(); drawSide(); drawStatus(P.words); }

  ed = mountEditor($('.wp-ed'), note, {
    onStatus: () => {},
    onWords: (w) => { drawStatus(w); if (P) { P.words = w; } },
    onChange: () => { if (P) { P.outline = projectView({ note: { ...note, html: ed.el.innerHTML } }).outline; drawSide(); } },
  });
  $('.wp-ed').setAttribute('aria-label', 'The page');

  root.addEventListener('input', (e) => { if (e.target.classList.contains('wp-title')) { ed.patch({ title: e.target.value }); } }, { signal: ac.signal });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.cmd) { ed.exec(b.dataset.cmd, b.dataset.val); return; }
    if (b.dataset.h !== undefined) { ed.el.querySelectorAll('h1, h2, h3')[+b.dataset.h]?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (b.dataset.act === 'addsec') { const h = document.createElement('h2'); h.textContent = `${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][P.outline.length] || ''}. NEW SECTION`; ed.el.appendChild(h); ed.el.dispatchEvent(new Event('input', { bubbles: true })); h.scrollIntoView({ block: 'center' }); return; }
    if (b.dataset.act === 'watch') { try { const w = await import('../watch-run.js'); await w.start('script', 'Writing'); toast('Stopwatch running · Writing.'); } catch (err) { toast(err.message || 'Could not start the stopwatch.'); } return; }
    try {
      if (b.dataset.move !== undefined) {
        await ed.flush();
        note = await A.moveStage(noteId, +b.dataset.move);
        toast(+b.dataset.move === 4 ? 'Done. It is on the shelf, and still opens.' : `Moved to ${STEPS[+b.dataset.move].name}.`);
        ed.note.meta = note.meta; await drawAll(); return;
      }
      if (b.dataset.send) {
        await ed.flush();
        toast(await A.sendProject(noteId, b.dataset.send));
        if (b.dataset.send === 'youtube') import('../cutscene/cargo.js').then((m) => m.moved(note.title, 'youtube')).catch(() => {});
        else import('../cutscene/cargo.js').then((m) => m.moved(note.title, 'music')).catch(() => {});
      }
    } catch (err) { toast(err.message || 'Could not do that.'); }
  }, { signal: ac.signal });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.dataset.form !== 'goal') return;
    const g = Math.round(Number(new FormData(e.target).get('g')));
    if (!(g >= 50 && g <= 500000)) { toast('A word goal between 50 and 500,000.'); return; }
    ed.patch({ meta: { ...note.meta, goal: g } }); await ed.flush(); note = await getNote(noteId); ed.note.meta = note.meta; await drawAll();
  }, { signal: ac.signal });
  bus.addEventListener('notes', async (e) => { if (e.detail?.id && e.detail.id !== noteId) return; }, { signal: ac.signal });

  await drawAll();
  return async () => { ac.abort(); try { await ed.flush(); } catch { /* saved already */ } ed.destroy(); };
}
