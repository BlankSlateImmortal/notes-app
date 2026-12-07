// The YouTube room (plan S12 step 12.2, board Y4): every posted video with its numbers, channel milestones, cabinets ranked.
// Built from the shared parts (css/ui.css). A row opens the video's own page (board Y3); NEXT UP opens the video to work on next.
import { esc } from '../ui.js';
import { listNotes, getSetting, bus } from '../store.js';
import { allEvents } from '../event-store.js';
import { customOrbits } from '../stars/data.js';
import { youtubeView } from '../stars/yt-view.js';
import { roomView, groupBy, chName } from '../stars/yt-room.js';
import { short, MONETISE } from '../stars/stats.js';
import { dayNow } from '../review/day.js';
import { CHANNELS } from '../life/defs.js';
import { setCard } from '../shell.js';

const up = (s) => String(s ?? '').toUpperCase();
const n0 = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const n1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-US'));
const pct = (v) => (v == null ? '—' : `${n1(v)}%`);
const big = (v) => (v == null ? '—' : v >= 10000 ? short(v) : n0(v));
const signed = (d) => (d == null ? '' : ` · ${d >= 0 ? '+' : ''}${n1(d)}`);
const COLS = ['TITLE', 'CABINET', 'LIVE', 'VIEWS', 'LIKES', 'COMM.', 'IMPR.', 'CTR', 'AVD', '% VIEWED', 'WATCH H'];

export async function load(now = Date.now()) {
  const events = await allEvents().catch(() => []);
  const today = dayNow(events, now);
  const [notes, stored, custom] = await Promise.all([listNotes('youtube').catch(() => []), getSetting('stars:cabinets', null), customOrbits().catch(() => ({}))]);
  const view = youtubeView({ notes, events, stored, customOrbits: custom.youtube || [], today, thumbsOf: (n) => (n.meta?.thumbs || []).length });
  const open = view.items.filter((i) => !['posted', 'scrapped'].includes(i.stage));
  const nx = view.priority?.id ? open.find((i) => i.id === view.priority.id) : open.sort((a, b) => (b.postDate ? 1 : 0) - (a.postDate ? 1 : 0))[0];
  return { today, room: roomView(view, notes.filter((n) => !n.deleted), CHANNELS, today), next: nx ? { id: nx.id, title: nx.title } : null };
}

function rowHtml(r) {
  if (r.bloom) {
    return `<button type="button" class="yr-row yr-bloom" data-open="${esc(r.id)}"><b>${esc(up(r.title))}</b><span class="ui-k yr-cab">${esc(up(r.cab))}</span><span class="ui-k">${esc(r.live)}</span><span class="yr-bl">${esc(r.bloom)}</span></button>`;
  }
  const m = r.metrics;
  const cells = m ? [big(r.views), n0(r.likes), n0(r.comments), big(r.impressions), pct(r.ctr), r.avd || '—', pct(r.pct), n0(r.hours)] : Array(8).fill('—');
  return `<button type="button" class="yr-row${m ? '' : ' no-m'}" data-open="${esc(r.id)}"><b>${esc(up(r.title))}</b><span class="ui-k yr-cab">${esc(up(r.cab))}</span><span class="ui-k">${esc(r.live)}</span>`
    + `<b>${esc(cells[0])}</b>${cells.slice(1).map((c) => `<span>${esc(c)}</span>`).join('')}</button>`;
}

function cardHtml(c) {
  if (c.mode === 'none') return `<div class="ui-card yr-ch dash"><div class="ui-k ink">${esc(up(c.name))} · PORTFOLIO</div><div class="ui-k">${c.count} POSTED · NO METRICS TRACKED</div></div>`;
  const s = c.subs, h = c.hours;
  if (c.mode === 'monetise') {
    return `<div class="ui-card yr-ch"><div class="yr-chh"><div class="ui-k ink">${esc(up(c.name))}</div><span class="ui-chip red">MONETISE FIRST</span></div>
      <div class="ui-row"><span>SUBSCRIBERS</span><b>${n0(s.now)}${s.delta != null ? ` · ${s.delta >= 0 ? '+' : ''}${n0(s.delta)} THIS WEEK` : ''}</b></div>
      <div class="ui-bar" role="img" aria-label="${c.subsPct}% of ${MONETISE.subs} subscribers"><i style="width:${c.subsPct}%"></i></div>
      <div class="ui-k">OF ${n0(MONETISE.subs)}${s.weeks ? ` · AT THIS PACE ABOUT ${s.weeks} WEEK${s.weeks === 1 ? '' : 'S'}` : s.now >= MONETISE.subs ? ' · REACHED' : ' · PACE SHOWS AFTER TWO WEEKS OF NUMBERS'}</div>
      <div class="ui-row"><span>WATCH HOURS · 12 MONTHS</span><b>${n0(h.now)}${signed(h.delta)}</b></div>
      <div class="ui-bar" role="img" aria-label="${c.hoursPct}% of ${MONETISE.hours} watch hours"><i style="width:${c.hoursPct}%"></i></div>
      <div class="ui-k">OF ${n0(MONETISE.hours)}${h.weeks ? ` · AT THIS PACE ABOUT ${h.weeks} WEEK${h.weeks === 1 ? '' : 'S'}` : h.now >= MONETISE.hours ? ' · REACHED' : ''}</div></div>`;
  }
  return `<div class="ui-card yr-ch"><div class="ui-k ink">${esc(up(c.name))}</div>
    <div class="ui-row"><span>SUBSCRIBERS</span><b>${n0(s.now)}${signed(s.delta)}</b></div>
    <div class="ui-row"><span>WATCH HOURS</span><b>${n0(h.now)}${signed(h.delta)}</b></div>
    <div class="ui-k">SLOW GROWTH IS FINE. IT FOLLOWS ANOVELTY.</div></div>`;
}

export async function render(root, { vault }) {
  let tab = 'all', chan = null, data = null;
  const ac = new AbortController();
  root.innerHTML = `<div class="yr" style="--sc:#e3102b;--sci:#fff"><section class="yr-main" aria-label="Posted videos"></section><aside class="yr-side" aria-label="Channels"></aside></div>`;
  const main = root.querySelector('.yr-main'), side = root.querySelector('.yr-side');

  const card = () => setCard({ star: 'youtube', title: 'The room', meta: `${vault.name} // posted videos`,
    actions: `<a class="dash" href="#/s/youtube">◂ STAR</a>${data.next ? `<a href="#/v/youtube/${encodeURIComponent(data.next.id)}/video" title="${data.room.production} in production: the one to work on next">NEXT UP · ${esc(up(data.next.title))} ▸</a>` : ''}<button type="button" class="pri" data-act="stats">ENTER THIS WEEK'S STATS ▸ SAT</button>` });

  function draw() {
    const R = data.room;
    const rows = chan ? R.rows.filter((r) => r.channel === chan) : R.rows;
    const tabs = [['all', `ALL POSTED · ${R.rows.length}`], ['cab', 'BY CABINET'], ['chan', 'BY CHANNEL']];
    const body = !rows.length
      ? `<p class="yr-empty">${R.rows.length ? 'Nothing posted on this channel yet.' : 'Nothing posted yet. A video moves here when you mark it LIVE.'}</p>`
      : tab === 'all' ? rows.map(rowHtml).join('')
        : groupBy(rows, tab === 'cab' ? 'cab' : 'channel').map((g) => `<div class="ui-k ink yr-gh">${esc(up(tab === 'chan' ? chName(g.key) || 'NO CHANNEL' : g.key))} · ${g.rows.length}</div>${g.rows.map(rowHtml).join('')}`).join('');
    main.innerHTML = `<div class="yr-bar"><div class="yr-tabs" role="tablist">${tabs.map(([k, t]) => `<button type="button" class="ui-tab${tab === k ? ' on' : ''}" role="tab" aria-selected="${tab === k}" data-tab="${k}">${t}</button>`).join('')}</div>
        <div class="yr-chips">${data.room.cards.map((c) => `<button type="button" class="ui-chip${chan === c.channel ? ' on' : ''}${c.mode === 'none' ? ' dim' : ''}" data-chan="${esc(c.channel)}" aria-pressed="${chan === c.channel}">${esc(up(c.name))}${c.mode === 'none' ? ' · NO METRICS' : ''}</button>`).join('')}</div></div>
      <div class="yr-hd" aria-hidden="true">${COLS.map((c) => `<span>${c}</span>`).join('')}</div>
      <div class="yr-rows">${body}</div>
      <div class="ui-k yr-note">CLICK A ROW TO OPEN ITS FILE: SCRIPT, CANVAS, RECORDINGS AND THUMBNAILS ARE ALL STILL THERE. SHORTS HAVE NO IMPRESSIONS OR CTR TO TYPE.</div>`;
    side.innerHTML = `${R.cards.map(cardHtml).join('')}
      <div class="ui-card yr-ch"><div class="ui-k ink">CABINETS, BY RECENT AVERAGE VIEWS</div>
        ${R.ranked.map((r) => `<div class="ui-row"><span>${r.rank} ${esc(up(r.name))}</span><b>${esc(short(r.avg))}</b></div>`).join('') || '<div class="ui-k">NONE RANKED YET · A CABINET NEEDS 3 POSTED VIDEOS</div>'}
        ${R.ranked.length && R.unranked.length ? `<div class="ui-k">NOT RANKED YET: ${R.unranked.map((u) => `${esc(up(u.name))} (${u.count})`).join(', ')}</div>` : ''}
        <div class="ui-k yr-lh">THIS ORDER SETS HOW CLOSE EACH CABINET SITS TO THE STAR.</div></div>`;
  }

  async function refresh() { data = await load(); card(); draw(); }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; draw(); return; }
    if (b.dataset.chan) { chan = chan === b.dataset.chan ? null : b.dataset.chan; draw(); return; }
    if (b.dataset.open) { location.hash = `#/v/youtube/${encodeURIComponent(b.dataset.open)}/video`; }
  }, { signal: ac.signal });
  document.getElementById('ui-shell')?.addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="stats"]')) return;
    try { sessionStorage.setItem('pg:mode:youtube', 'stats'); } catch { /* the page opens on its cabinets instead */ }
    location.hash = '#/s/youtube';
  }, { signal: ac.signal });
  bus.addEventListener('notes', () => refresh().catch(() => {}), { signal: ac.signal });
  await refresh();
  return () => ac.abort();
}
