// One Music cabinet (plan S12 step 12.2, board MU2): its four song folders with their stage, the tracklist of done songs in the
// order you set, the stages of a song, this cabinet's studio numbers, BOUNCE THE EP and the new-song form.
// At #/v/music/cabinet/<cabinet>; a folder opens the song's page. Built from the Writing cabinet's parts (css/writing.css .wc-*).
import { trailHtml, remember } from '../trail.js';
import { esc, toast } from '../ui.js';
import { listNotes, listBlobs, getSetting, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { customOrbits } from '../stars/data.js';
import { cabinetsOf } from '../stars/cabinets.js';
import { cabinetView, STEPS, hm } from '../stars/mu-model.js';
import * as A from '../stars/page-actions.js';
import { setCard } from '../shell.js';

const up = (s) => String(s ?? '').toUpperCase();
export const cabinetHref = (id) => `#/v/music/cabinet/${encodeURIComponent(id)}`;
export const songHref = (id) => `#/v/music/${encodeURIComponent(id)}/song`;
export const takesOfBlobs = (blobs) => blobs.filter((b) => b.kind === 'audio').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

export async function render(root, { cabId }) {
  const ac = new AbortController();
  let V = null, msg = '', loose = [], reorder = false, spotifyOn = false, playlist = null;
  root.innerHTML = '<div class="wc mu" style="--sc:#18c8ff;--sci:#00131c"><section class="wc-main" aria-label="Cabinet"></section><aside class="wc-side" aria-label="Cabinet side"></aside></div>';
  const main = root.querySelector('.wc-main'), side = root.querySelector('.wc-side');

  async function load() {
    const [notes, events, stored, custom] = await Promise.all([listNotes('music').catch(() => []), allEvents().catch(() => []), getSetting('stars:cabinets', null), customOrbits().catch(() => ({}))]);
    const live = notes.filter((n) => !n.deleted);
    const cab = cabinetsOf('music', { stored, notes: live, customOrbits: custom.music || [] }).find((c) => c.id === cabId);
    if (!cab) return null;
    const songs = live.filter((n) => (n.meta?.kind || 'song') === 'song');
    const takes = new Map(await Promise.all(songs.map(async (n) => [n.id, takesOfBlobs(await listBlobs(n.id).catch(() => []))])));
    loose = songs.filter((n) => !n.meta?.cabinet).slice(0, 30);
    playlist = live.find((n) => n.meta?.kind === 'playlist' && n.meta?.forCab === cabId) || null;
    try { spotifyOn = await (await import('../spotify.js')).isConnected(); } catch { spotifyOn = false; }
    return cabinetView({ cab, notes: live, events, takesOf: (id) => takes.get(id) || [], order: await A.getTracklist(cab.id) });
  }

  function draw() {
    if (!V) { main.innerHTML = '<p class="wc-empty">There is no cabinet by that name. Go back to the star and pick one.</p>'; side.innerHTML = ''; return; }
    setCard({ star: 'music', title: V.name, meta: 'Music // cabinet', actions: (remember('music', { cab: { id: cabId, name: V.name } }), trailHtml('music', 'cabinet')) });
    const S = V.stats;
    main.innerHTML = `<div class="wc-h"><div class="wc-name">${esc(up(V.name))}</div><span class="ui-k">${V.used} OF 4 SLOTS USED</span></div>
      <div class="wc-drawer">
        ${V.folders.map((f) => `<a class="wc-fold" href="${songHref(f.id)}"><i class="wc-fill" style="width:${Math.max(4, Math.round(f.fill * 100))}%"></i>
          <div class="wc-fh"><b>${esc(up(f.title))}</b><span class="ui-chip mu-chip">${esc(f.stage)}</span></div><div class="ui-k">${esc(f.line)}</div></a>`).join('')}
        ${V.free ? `<button type="button" class="ui-btn dash wc-new" data-act="new">+ NEW SONG IN THIS CABINET · SLOT ${V.used + 1}</button>` : ''}
        <div class="ui-k wc-handle" aria-hidden="true">▬▬▬▬ CABINET HANDLE ▬▬▬▬</div>
      </div>
      <div class="ui-card"><div class="wc-fh"><div class="ui-k ink">DONE · ${V.done.length} · TRACKLIST ORDER YOU SET</div>${V.done.length > 1 ? `<button type="button" class="ui-btn wc-sm" data-act="reorder" aria-pressed="${reorder}">${reorder ? 'DONE ORDERING' : 'REORDER'}</button>` : ''}</div>
        ${V.done.map((s, k) => `<div class="ui-row wc-sh"><a class="ink" href="${songHref(s.id)}">${s.no} · ${esc(up(s.title))}</a><b class="dim">${[s.bpm ? `${esc(s.bpm)} BPM` : '', esc(up(s.key)), s.len].filter(Boolean).join(' · ') || '—'}</b>
          ${reorder ? `<span class="mu-ord"><button type="button" class="ui-btn wc-sm" data-up="${k}" ${k ? '' : 'disabled'} aria-label="Move ${esc(s.title)} up">▲</button><button type="button" class="ui-btn wc-sm" data-down="${k}" ${k < V.done.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(s.title)} down">▼</button></span>` : ''}</div>`).join('') || '<div class="ui-k">NO DONE SONGS YET. MARK ONE DONE ON ITS PAGE AND IT JOINS THE TRACKLIST.</div>'}</div>`;
    const at = V.far ? V.far.index : -1;
    side.innerHTML = `<div class="ui-card"><div class="ui-k ink">THE STAGES OF A SONG</div>
        <div class="wc-steps" role="list">${STEPS.map((s, i) => `<div class="wc-step${i < at ? ' done' : i === at ? ' now' : ''}" role="listitem"><b>${s.name}</b><span>${s.what}</span></div>`).join('')}</div>
        <div class="ui-k wc-lh">THE SAME FOUR STAGES THE STUDIO ALREADY USES.${V.far ? ` ${esc(up(V.far.title))} IS AT ${STEPS[V.far.index].name}; THE BAR ABOVE SHOWS THE FARTHEST SONG.` : ''}</div></div>
      <div class="ui-card"><div class="ui-k ink">THIS CABINET</div>
        <div class="ui-row"><span>STUDIO TIME · LAST 30 DAYS</span><b>${hm(S.min30)}</b></div>
        <div class="ui-row"><span>DEMO TAKES RECORDED</span><b>${S.takes}</b></div>
        <div class="ui-row"><span>SECTIONS WRITTEN</span><b>${S.written} OF ${S.total}</b></div>
        <div class="ui-bar" role="img" aria-label="${S.written} of ${S.total} sections written"><i style="width:${S.total ? Math.round((S.written / S.total) * 100) : 0}%;background:var(--sc)"></i></div>
        <div class="ui-k">LYRICS DONE · ${S.written} OF ${S.total} SECTIONS ACROSS THE CABINET</div></div>
      <div class="ui-card ink"><div class="ui-k ink">BOUNCE THE CABINET</div>
        <div class="ui-row"><span>PLAYLIST</span><b>${esc(up(playlist ? playlist.title : `${V.name} · done`))}${playlist ? '' : ' · NEW'}</b></div>
        <div class="ui-row"><span>SPOTIFY</span><b>${spotifyOn ? 'LOGGED IN' : 'NOT CONNECTED'} · ${V.done.length} TRACK${V.done.length === 1 ? '' : 'S'} READY</b></div>
        <button type="button" class="ui-btn pri mu-pri" data-act="bounce" ${V.done.length ? '' : 'disabled aria-disabled="true"'}>BOUNCE TO SPOTIFY</button>
        <div class="ui-k wc-lh">ONLY DONE SONGS BOUNCE, IN TRACKLIST ORDER. THE PLAYLIST OPENS IN THE STUDIO, WHERE SPOTIFY SIGN-IN AND SENDING LIVE. DEMOS PLAY ON THE TURNTABLE IN THE LIBRARY.</div></div>
      <form class="ui-card wc-form dash" data-form="new"><div class="ui-k ink">NEW SONG</div>
        <div class="wc-flds">
          <label class="wc-fld"><span>TITLE</span><input name="t" maxlength="120" placeholder="[ TITLE ]" autocomplete="off"></label>
          <label class="wc-fld"><span>START FROM</span><select name="f"><option value="">BLANK</option>${loose.map((n) => `<option value="${esc(n.id)}">LOOSE · ${esc(up(n.title || 'Untitled'))}</option>`).join('')}</select></label>
        </div>
        <button class="ui-btn pri mu-pri" type="submit" ${V.free ? '' : 'disabled aria-disabled="true"'}>MAKE SONG</button>
        ${V.free ? '' : '<div class="ui-k">THIS CABINET IS FULL. FINISH ONE TO FREE A SLOT.</div>'}${msg ? `<div class="ui-k wc-msg" role="status">${esc(msg)}</div>` : ''}</form>
      <div class="ui-k wc-lh">4 OPEN SONGS PER CABINET, SAME AS THE OTHERS. A DONE SONG GOES TO THE TRACKLIST AND FREES THE SLOT. HUMMED IDEAS HAS NO LIMIT. A LOOSE SONG IS ONE IN THE STUDIO THAT IS IN NO CABINET YET.</div>`;
  }

  async function refresh() { V = await load(); draw(); }

  async function bounce() {
    const { createNote, saveNote, getNote } = await import('../store.js');
    const ids = V.done.map((d) => d.id);
    let pl = playlist ? await getNote(playlist.id) : null;
    const body = `<p>${V.done.map((d) => `${d.no} · ${esc(d.title)}`).join('</p><p>')}</p>`;
    const tracks = V.done.map((d) => d.title);
    if (pl) { pl.meta = { ...pl.meta, songs: ids, tracks }; pl.html = body; await saveNote(pl); }
    else pl = await createNote('music', { title: `${V.name} · done`, html: body, meta: { kind: 'playlist', forCab: cabId, songs: ids, tracks } });
    location.hash = `#/v/music/${encodeURIComponent(pl.id)}`;
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.act === 'new') { const t = root.querySelector('.wc-form [name="t"]'); t?.scrollIntoView({ block: 'center', behavior: 'smooth' }); t?.focus(); return; }
    if (b.dataset.act === 'reorder') { reorder = !reorder; draw(); return; }
    if (b.dataset.act === 'bounce') { try { await bounce(); } catch (err) { toast(err.message || 'Could not make the playlist.'); } return; }
    if (b.dataset.up !== undefined || b.dataset.down !== undefined) {
      const k = Number(b.dataset.up ?? b.dataset.down), j = b.dataset.up !== undefined ? k - 1 : k + 1;
      const ids = V.done.map((d) => d.id); [ids[k], ids[j]] = [ids[j], ids[k]];
      await A.setTracklist(cabId, ids); await refresh();
      root.querySelector(`[data-${b.dataset.up !== undefined ? 'up' : 'down'}="${j}"]`)?.focus();
    }
  }, { signal: ac.signal });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = new FormData(e.target);
    if (e.target.dataset.form !== 'new') return;
    try {
      const n = await A.makeSong(cabId, { title: String(d.get('t') || '').trim(), from: d.get('f') || '' });
      location.hash = songHref(n.id); return;
    } catch (err) { msg = err.message || 'Could not make that song.'; }
    await refresh();
  }, { signal: ac.signal });
  bus.addEventListener('notes', () => refresh().catch(() => {}), { signal: ac.signal });
  await refresh();
  return () => ac.abort();
}
