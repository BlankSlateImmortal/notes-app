// A YouTube cabinet and the ideas tray (board Y5). #/v/youtube/cabinet/<cab>, or #/v/youtube/tray (the first cabinet beside it).
//
// A cabinet is a GENRE (Horror shorts, Longform anime breakdown) with a default channel. Left: its four folders (each video with
// its format, stage and progress line; press one to open the video's own page, board Y3), new videos in the free slots, and the
// posted shelf ("they left the drawer, nothing is lost"). Middle: the ideas tray (phone voice notes, typed ideas with a hook and a
// trend, lines from a show), each with FILE INTO ▾ (full cabinets refused, + NEW CABINET…). Right: NEW CABINET (name, default
// channel, keep in the ranking) and PLAN A VIDEO (a week / a month / custom, goes live, does it fit the week).
import { trailHtml, remember } from '../trail.js';
import { listNotes, createNote, getNote, saveNote, getSetting, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { esc, $, toast } from '../ui.js';
import { setCard } from '../shell.js';
import { customOrbits } from '../stars/data.js';
import { youtubeView } from '../stars/yt-view.js';
import { SLOTS, cabChannel, cabRanked, channelOf } from '../stars/cabinets.js';
import * as P from '../stars/planner.js';
import * as A from '../stars/page-actions.js';
import { newCabHtml, readNewCab, chName, chOptions } from './yt-forms.js';
import { dayLabel, spanDate, folderFill } from '../stars/yt-video-model.js';
export { ideaKind } from '../stars/yt-video-model.js';
import { ideaKind } from '../stars/yt-video-model.js';

const up = (s) => String(s || '').toUpperCase();
const STAGE = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', ready: 'READY', scheduled: 'SCHEDULED', posted: 'LIVE', scrapped: 'SCRAPPED' };
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const md = (d) => (P.isDay(d) ? `${MONTH[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}` : '');
export const cabinetHref = (id) => `#/v/youtube/cabinet/${encodeURIComponent(id)}`;
export const videoHref = (id) => `#/v/youtube/${encodeURIComponent(id)}/video`;

export async function render(root, { vault, noteId, part }) {
  await A.pinYouTube().catch(() => {});
  let cabId = noteId === 'cabinet' ? decodeURIComponent(part || '') : null;
  let openFile = null; // the tray idea whose FILE INTO list is open
  let addAt = null; // the slot whose new-video box is open
  let plan = { id: null, span: 'week', day: '' };
  let data = null;

  async function load() {
    const [notes, events, stored, custom] = await Promise.all([listNotes(vault.id), allEvents().catch(() => []), getSetting('stars:cabinets', null), customOrbits()]);
    const today = P.fmtDay(new Date());
    const view = youtubeView({ notes, events, stored, customOrbits: custom.youtube || [], today, thumbsOf: (n) => (n.meta?.thumbs || []).length });
    return { notes, view, today };
  }

  async function draw() {
    data = await load();
    if (!root.isConnected) return;
    const { notes, view, today } = data;
    if (!cabId || !view.cabs.some((c) => c.id === cabId)) cabId = view.cabs[0]?.id || null;
    const cab = view.cabs.find((c) => c.id === cabId) || null;
    const ring = view.rings.find((r) => r.id === cabId) || null;
    const byId = Object.fromEntries(notes.map((n) => [n.id, n]));
    const rows = ring ? [...ring.slots.filter(Boolean), ...ring.extra] : [];
    const posted = view.shelf.filter((v) => !v.scrapped && v.cab === cabId);
    const tray = [...view.unfiled, ...notes.filter((n) => !n.deleted && n.meta?.loose && n.meta?.kind !== 'canvas')].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!plan.id || !rows.some((r) => r.id === plan.id)) { const first = rows.find((r) => !byId[r.id]?.meta?.postDate) || rows[0]; plan = { id: first?.id || null, span: 'week', day: spanDate('week', today) }; }

    setCard({
      star: 'youtube', title: 'CABINET + TRAY',
      meta: `YouTube // ${cab ? up(cab.name) : 'NO CABINETS YET'}${cab ? ` · DEFAULT CHANNEL ${chName(cabChannel(cab))}` : ''}`,
      actions: (cab && remember('youtube', { cab: { id: cab.id, name: cab.name } }), trailHtml('youtube', 'cabinet')),
    });

    const folder = (r, i) => {
      const n = byId[r.id]; const fill = folderFill(n, (n?.meta?.thumbs || []).length);
      const fmt = up(P.FORMATS[P.formatOf(n, cabId)].name);
      return `<a class="yc-folder${r.stale ? ' is-stale' : ''}" href="${videoHref(r.id)}" data-slot="${i + 1}"><span class="yc-top" style="width:${Math.round(fill * 100)}%"></span>
        <span class="yc-fh"><b>${esc(up(r.title))} · ${esc(fmt)}</b><span class="ui-chip on">${STAGE[r.stage] || 'IDEA'}</span></span>
        <span class="ui-k">${esc(view.progress?.[r.id] || (r.stage === 'idea' ? 'NO SCRIPT NEEDED · IDEA STAGE · NO DATE' : 'NO DATE'))}${r.stale ? ' · STALE' : ''} · ${esc(chName(channelOf(n, cab)))}</span></a>`;
    };
    const free = Math.max(0, SLOTS - rows.length);
    const slots = Array.from({ length: free }, (_, i) => { const s = rows.length + i + 1; return addAt === s
      ? `<form class="yc-add" data-form="new"><input name="t" maxlength="120" placeholder="NEW VIDEO TITLE, THEN ENTER" aria-label="New video title" autocomplete="off"><button class="ui-btn pri" type="submit">ADD</button></form>`
      : `<button type="button" class="yc-slot" data-slot-new="${s}">+ NEW VIDEO IN THIS CABINET · SLOT ${s}</button>`; }).join('');

    const fileList = (n) => `<div class="yc-into" role="menu"><div class="ui-k">FILE INTO ▾</div>${view.rings.map((r) => `<button type="button" role="menuitem" class="yc-into-r${r.full ? ' is-full' : ''}" data-file="${esc(r.id)}" data-note="${esc(n.id)}" ${r.full ? 'aria-disabled="true"' : ''}><b>${esc(up(r.name))}</b><span>${r.full ? `FULL · ${SLOTS} OF ${SLOTS}` : `${r.used} OF ${SLOTS}`}</span></button>`).join('')}<button type="button" class="yc-into-r" data-act="newcabfocus"><b>+ NEW CABINET…</b><span></span></button></div>`;
    const idea = (n) => {
      const k = ideaKind(n);
      const head = `<div class="yc-ih"><span class="ui-chip">${{ voice: 'VOICE NOTE', show: 'FROM A SHOW', typed: n.meta?.loose ? 'TYPED IDEA · LOOSE' : 'TYPED IDEA' }[k]}</span><button type="button" class="ui-btn" data-into="${esc(n.id)}" aria-expanded="${openFile === n.id}">FILE INTO ▾</button></div>`;
      const body = k === 'typed'
        ? `<div class="yc-flds"><label class="yc-fld"><span>HOOK / ANGLE</span><input data-idea="hook" data-note="${esc(n.id)}" maxlength="120" value="${esc(n.meta?.hook || '')}" placeholder="—"></label><label class="yc-fld"><span>TREND IT REPACKAGES</span><input data-idea="trend" data-note="${esc(n.id)}" maxlength="120" value="${esc(n.meta?.trend || '')}" placeholder="—"></label></div>`
        : k === 'show' ? `<div class="ui-k">LINKED TO THE WATCH LIST ENTRY · <a href="#/v/${encodeURIComponent(n.meta.source.v)}/${encodeURIComponent(n.meta.source.id)}">${esc(up(n.meta.source.title || 'OPEN'))} ↗</a></div>`
          : `<div class="ui-k">${n.meta.voice?.sec ? `▮▮▯▮▮▮▯▮ ${Math.floor(n.meta.voice.sec / 60)}:${String(Math.round(n.meta.voice.sec % 60)).padStart(2, '0')} · ` : ''}${esc(String(n.text || '').slice(0, 120)) || 'FROM THE PHONE'}</div>`;
      return `<div class="ui-card yc-idea">${head}<a class="yc-it" href="${videoHref(n.id)}">${esc(n.title || 'Untitled idea')}</a>${body}${openFile === n.id ? fileList(n) : ''}</div>`;
    };

    const pv = byId[plan.id];
    const pDay = plan.span === 'custom' ? plan.day : spanDate(plan.span, today);
    const fit = pv && P.isDay(pDay) ? fitOf(pv, pDay, view, cabId) : null;

    root.innerHTML = `<div class="yc">
      <section class="yc-cab" aria-label="Cabinet">
        <div class="yc-chips" role="tablist" aria-label="Cabinets">${view.rings.map((r) => `<a class="ui-tab${r.id === cabId ? ' on' : ''}" href="${cabinetHref(r.id)}" role="tab" aria-selected="${r.id === cabId}">${esc(up(r.name))} · ${Math.min(r.used, SLOTS)}/${SLOTS}</a>`).join('')}</div>
        ${cab ? `<div class="yc-head"><h2 class="yc-name">${esc(up(cab.name))}</h2><span class="ui-k">${Math.min(ring.used, SLOTS)} OF ${SLOTS} IN PROGRESS${ring.over ? ` · ${ring.over} OVER` : ''}</span></div>
        <div class="yc-set"><label class="ui-k">DEFAULT CHANNEL <select class="yc-sel" data-set="channel">${chOptions(cabChannel(cab))}</select></label><label class="ui-k">IN THE RANKING <select class="yc-sel" data-set="rank"><option value="yes"${cabRanked(cab) ? ' selected' : ''}>YES</option><option value="no"${cabRanked(cab) ? '' : ' selected'}>NO · PORTFOLIO</option></select></label><button type="button" class="ui-btn yc-mini" data-act="rename">RENAME</button></div>
        <div class="yc-drawer">${rows.map(folder).join('')}${slots}<div class="ui-k yc-handle">▬▬▬▬ CABINET HANDLE ▬▬▬▬</div></div>
        <div class="ui-card yc-posted"><div class="yc-ph"><span class="ui-k yc-ink">POSTED · ${posted.length} · THEY LEFT THE DRAWER, NOTHING IS LOST</span><a class="ui-btn" href="#/v/youtube">OPEN THE ROOM ▸</a></div>
          ${posted.slice(0, 6).map((v) => `<a class="ui-row yc-pr" href="${videoHref(v.id)}"><span>${esc(up(v.title))} · ${esc(md(v.postedAt))}</span><b>${v.views ? `${Math.round(v.views).toLocaleString('en-US')} VIEWS` : 'NO NUMBERS YET'}</b></a>`).join('') || '<p class="ui-k">NOTHING POSTED FROM THIS CABINET YET.</p>'}</div>`
        : '<p class="ui-k">NO CABINETS YET. MAKE ONE ON THE RIGHT: A GENRE, E.G. HORROR SHORTS.</p>'}
      </section>
      <section class="yc-tray" aria-label="Ideas tray">
        <div class="yc-head"><h2 class="yc-name sm">IDEAS TRAY</h2><span class="ui-k">${tray.length} UNFILED</span></div>
        <p class="ui-k yc-lh">VOICE NOTES FROM THE PHONE LAND HERE FIRST, UNTAGGED. FILING ONE FLIES IT TO A CABINET.</p>
        <form class="yc-add" data-form="jot"><input name="t" maxlength="140" placeholder="+ JOT AN IDEA, THEN ENTER" aria-label="Jot an idea" autocomplete="off"></form>
        <div class="yc-ideas">${tray.map(idea).join('') || '<p class="ui-k">THE TRAY IS EMPTY.</p>'}</div>
      </section>
      <aside class="yc-dlg" aria-label="Dialogs">
        <form class="ui-card yc-card" data-form="newcab">${newCabHtml()}<button class="ui-btn pri" type="submit">MAKE CABINET</button></form>
        <form class="ui-card yc-card" data-form="plan"><div class="ui-k yf-h">PLAN A VIDEO</div>
          ${rows.length ? `<label class="yf-fld"><span>VIDEO</span><select name="id" data-plan="id">${rows.map((r) => `<option value="${esc(r.id)}"${r.id === plan.id ? ' selected' : ''}>${esc(up(r.title))}${byId[r.id]?.meta?.postDate ? ` · ${md(byId[r.id].meta.postDate)}` : ''}</option>`).join('')}</select></label>
          <div class="yf-fld"><span>CABINET · CHANNEL</span><b>${esc(up(cab?.name))} · ${esc(chName(channelOf(pv, cab)))}</b></div>
          <div class="yc-spans" role="group" aria-label="Intended length">${[['week', 'A WEEK'], ['month', 'A MONTH'], ['custom', 'CUSTOM']].map(([k, v]) => `<button type="button" class="ui-chip${plan.span === k ? ' on' : ''}" data-span="${k}" aria-pressed="${plan.span === k}">${v}</button>`).join('')}</div>
          <label class="yf-fld"><span>GOES LIVE</span><input type="date" data-plan="day" value="${esc(pDay || '')}" ${plan.span === 'custom' ? '' : 'readonly'}></label>
          <p class="ui-k yc-fit${fit && !fit.ok ? ' ui-warn' : ''}">${fit ? esc(fit.line) : 'PICK A DATE.'}</p>
          <button class="ui-btn pri" type="submit" ${fit ? '' : 'disabled'}>PLACE IT IN THE WEEK</button>` : '<p class="ui-k yc-lh">ADD A VIDEO TO THIS CABINET FIRST.</p>'}
        </form>
      </aside>
    </div>`;
    if (addAt) $('[data-form="new"] input', root)?.focus();
  }

  /** Does a post date fit the one lane? "EDIT 3.5 D · SCRIPT 0.5 D · SEND THU. FITS: YES". */
  function fitOf(note, day, view, cab) {
    const p = P.planFor({ ...note, meta: { ...note.meta, postDate: day } }, cab, view.factor);
    if (!p) return null;
    const others = view.items.filter((i) => i.id !== note.id && i.plan && i.standing?.state !== 'done').map((i) => i.plan);
    const cap = P.capacity([...others, p], p.windows[0].start, p.post, view.blocked || {});
    const ok = !cap.over.length;
    const d1 = (x) => String(Math.round(x * 10) / 10);
    return { ok, plan: p, line: `EDIT ${d1(p.windows[1].days)} D · SCRIPT ${d1(p.windows[0].days)} D · SEND ${P.dayName(p.send)}. FITS: ${ok ? 'YES' : `NO · BUSY ${cap.over.map((x) => P.dayName(x)).join(', ')}`}` };
  }

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.slotNew) { addAt = +t.dataset.slotNew; return draw(); }
    if (t.dataset.into) { openFile = openFile === t.dataset.into ? null : t.dataset.into; return draw(); }
    if (t.dataset.file) {
      if (t.getAttribute('aria-disabled') === 'true') { toast('That cabinet is full: 4 in progress. Finish or move one first.'); return; }
      const n = data.notes.find((x) => x.id === t.dataset.note), name = data.view.cabs.find((c) => c.id === t.dataset.file)?.name;
      try { await A.fileItem('youtube', t.dataset.note, t.dataset.file); openFile = null; import('../cutscene/cargo.js').then((m) => m.filed(n?.title, name, 'youtube')).catch(() => {}); toast(`Filed into ${name}.`); } catch (err) { toast(err.message); }
      return draw();
    }
    if (t.dataset.span) { plan.span = t.dataset.span; if (plan.span !== 'custom') plan.day = spanDate(plan.span, data.today); return draw(); }
    if (t.dataset.act === 'newcabfocus') { openFile = null; await draw(); $('[data-form="newcab"] input', root)?.focus(); return; }
    if (t.dataset.act === 'rename') {
      const cab = data.view.cabs.find((c) => c.id === cabId); if (!cab) return;
      const h = $('.yc-name', root); h.outerHTML = `<form class="yc-add" data-form="rename"><input name="t" maxlength="40" value="${esc(cab.name)}" aria-label="Cabinet name"><button class="ui-btn pri" type="submit">RENAME</button></form>`;
      $('[data-form="rename"] input', root).select();
    }
  });
  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.set) {
      try { await A.setCabInfo('youtube', cabId, t.dataset.set === 'channel' ? { channel: t.value || null } : { rank: t.value === 'yes' }); toast('Saved.'); } catch (err) { toast(err.message); }
      return draw();
    }
    if (t.dataset.idea) { const n = await getNote(t.dataset.note); if (n) { n.meta = { ...(n.meta || {}), [t.dataset.idea]: t.value.trim() || undefined }; await saveNote(n); } return; }
    if (t.dataset.plan === 'id') { plan.id = t.value; return draw(); }
    if (t.dataset.plan === 'day') { plan.day = t.value; return draw(); }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, kind = f.dataset.form;
    try {
      if (kind === 'new') {
        const n = await A.newItem('youtube', cabId, f.t.value); addAt = null; location.hash = videoHref(n.id); return;
      }
      if (kind === 'jot') { const v = f.t.value.trim(); if (!v) return; await createNote(vault.id, { title: v, meta: { cab: '', stage: 'idea' } }); toast('In the tray.'); return draw(); }
      if (kind === 'rename') { await A.renameCabinet('youtube', cabId, f.t.value); toast('Renamed. The videos stay in it.'); return draw(); }
      if (kind === 'newcab') { const v = readNewCab(f); if (!v.name) return; const r = await A.makeCabinet('youtube', v.name, { channel: v.channel, rank: v.rank }); toast(`Made ${v.name}.`); location.hash = cabinetHref(r.id); return; }
      if (kind === 'plan') {
        const n = await getNote(plan.id); const day = plan.span === 'custom' ? plan.day : spanDate(plan.span, data.today);
        if (!n || !P.isDay(day)) return;
        n.meta = { ...(n.meta || {}), postDate: day, span: plan.span }; await saveNote(n);
        toast(`Placed: goes live ${dayLabel(day)}.`); return draw();
      }
    } catch (err) { toast(err.message); }
  });

  const onNotes = (e) => { if (!e.detail?.vaultId || e.detail.vaultId === vault.id) { if (!root.contains(document.activeElement) || document.activeElement === document.body) draw(); } };
  bus.addEventListener('notes', onNotes);
  await draw();
  return () => bus.removeEventListener('notes', onNotes);
}
