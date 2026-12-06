// The side panel of the one-video editor (plan S5.1, S5.3, S6.1): where this video stands (stage, days since start, words, frames
// in the cut, recordings, thumbnails), which cabinet and channel it is in, its post date and format, the plan worked back from the
// post date, and a plain link to a watch-list title or a Writing note. It writes through `patch(meta)` and `file(cabId)`.
import { esc } from '../ui.js';
import { listNotes, getSetting } from '../store.js';
import { allEvents } from '../event-store.js';
import { customOrbits } from '../stars/data.js';
import { youtubeView } from '../stars/yt-view.js';
import { FORMATS } from '../stars/planner.js';
import { cabOf, wordsOf } from '../stars/cabinets.js';
import { fmtDay } from '../stars/planner.js';

const STAGE_LABEL = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', ready: 'READY', scheduled: 'SCHEDULED', posted: 'LIVE', scrapped: 'SCRAPPED' };
const dd = (s) => { const [, m, d] = String(s).split('-'); return `${d}/${m}`; };
const daysSince = (ms) => Math.max(0, Math.floor((Date.now() - ms) / 864e5));

/** Everything the panel shows, worked out once (async: it reads notes, events and the saved cabinets). */
export async function sideData(note, vault) {
  const today = fmtDay(new Date());
  const [notes, events, stored, custom] = await Promise.all([listNotes(vault.id), allEvents().catch(() => []), getSetting('stars:cabinets', null), customOrbits()]);
  const view = youtubeView({ notes, events, stored, customOrbits: custom.youtube || [], today, thumbsOf: (n) => (n.meta?.thumbs || []).length });
  const item = view.items.find((i) => i.id === note.id) || null;
  const links = [];
  for (const v of ['tv', 'movies', 'writing']) {
    try { (await listNotes(v)).slice(0, 150).forEach((n) => links.push({ v, id: n.id, title: n.title || 'Untitled' })); } catch { /* no such vault */ }
  }
  return { today, view, item, cab: cabOf(note, 'youtube'), links };
}

export function sideHtml(note, d, counts) {
  const m = note.meta || {};
  const started = m.log?.[0]?.at || note.createdAt;
  const it = d.item, p = it?.plan, st = it?.standing;
  const tone = { behind: `BEHIND · ${st?.stage?.toUpperCase()} WAS DUE ${p ? dd(p.windows[st.stage === 'script' ? 0 : 1].due) : ''}`, catchup: `CATCH-UP · ${st?.late} DAY${st?.late === 1 ? '' : 'S'} PAST THE POST DATE`, due: `DUE TODAY · ${String(st?.stage || '').toUpperCase()}`, ok: 'ON TRACK', done: m.stage === 'posted' ? 'LIVE' : 'DONE', unplanned: 'SET A POST DATE TO PLAN IT' }[st?.state] || '';
  const fmt = m.format || '';
  const src = m.source;
  return `<span class="yt-card-label">THIS VIDEO · WHERE IT STANDS</span>
    <dl class="yt-side">
      <div><dt>STAGE</dt><dd>${STAGE_LABEL[m.stage || 'idea']}</dd></div>
      <div><dt>DAYS SINCE START</dt><dd>${started ? daysSince(started) : '–'}</dd></div>
      <div><dt>WORDS</dt><dd>${wordsOf(note)}</dd></div>
      <div><dt>FRAMES IN CUT</dt><dd data-side="frames">${counts.frames}</dd></div>
      <div><dt>RECORDINGS</dt><dd>${counts.recs}</dd></div>
      <div><dt>THUMBNAILS</dt><dd>${counts.thumbs}</dd></div>
    </dl>
    <div class="yt-plan">
      <label>CABINET<select data-side-cab><option value="">UNFILED</option>${d.view.cabs.map((c) => `<option value="${esc(c.id)}"${c.id === d.cab ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>FORMAT<select data-side-fmt><option value="">AUTO · FROM THE CABINET</option>${Object.entries(FORMATS).map(([k, f]) => `<option value="${k}"${fmt === k ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
      <label>POST DATE<input type="date" data-side-post value="${esc(m.postDate || '')}"></label>
    </div>
    ${p ? `<p class="yt-planline">SEND ${dd(p.send)} · EDIT ${dd(p.windows[1].start)}–${dd(p.windows[1].due)} · SCRIPT DONE ${dd(p.windows[0].due)}${p.known ? '' : ' · LENGTHS ARE A GUESS'}${d.view.factor !== 1 ? ` · TIMES ×${d.view.factor} FROM TRACKED WORK` : ''}</p>` : ''}
    <p class="yt-planline yt-tone is-${st?.state || 'none'}">${esc(tone)}${d.view.over.length && p ? ' · A BUSY WEEK, SEE THE STAR PAGE' : ''}</p>
    <label class="yt-plan yt-src">SOURCE · A SHOW OR NOTE THIS COMES FROM
      <select data-side-src><option value="">NONE</option>${d.links.map((l) => `<option value="${esc(`${l.v}|${l.id}`)}"${src && src.v === l.v && src.id === l.id ? ' selected' : ''}>${esc(l.v.toUpperCase())} · ${esc(l.title)}</option>`).join('')}</select></label>
    ${src ? `<a class="yt-planline" href="#/v/${encodeURIComponent(src.v)}/${encodeURIComponent(src.id)}">→ OPEN ${esc((src.title || 'SOURCE').toUpperCase())}</a>` : ''}`;
}

/** Listen for changes on the panel. api = { patch(meta), file(cabId|null) -> message|undefined, links }. */
export function wireSide(el, d, api) {
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-side-post]')) api.patch({ postDate: t.value || undefined });
    else if (t.matches('[data-side-fmt]')) api.patch({ format: t.value || undefined });
    else if (t.matches('[data-side-cab]')) { const msg = await api.file(t.value || null); if (msg) { t.value = d.cab || ''; api.say(msg); } }
    else if (t.matches('[data-side-src]')) {
      const [v, id] = String(t.value).split('|');
      const l = d.links.find((x) => x.v === v && x.id === id);
      api.patch({ source: l ? { v, id, title: l.title } : undefined });
    }
  });
}
