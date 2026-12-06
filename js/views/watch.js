// TV shows + Movies (board W3, plans 1.1–1.4; on the shared parts in plan S12 step 12.2). One watch list over the TV and Movies
// vaults: each title is a note with meta.kind 'watch' (status, a score out of 10 with one decimal, episodes, dates, rewatches,
// characters with Japanese and English voice actors or the cast, staff, and your thoughts as the note's text so search finds them).
// Three columns: the list (numbers, status tabs, ANIME / TV / MOVIE, sort), the open title, and LOOK UP (AniList / TVmaze / TMDB via
// js/lookup.js; only what is ticked is saved). Tap a voice actor to see every other role of theirs in your list.
import { bus, listNotes, createNote, getNote, saveNote, deleteNote, addBlob, blobURL } from '../store.js';
import { esc, $, toast, setNoteHash, debounce } from '../ui.js';
import { search, details, tmdbKey, setTmdbKey, SOURCES } from '../lookup.js';
import { STATUS, statusOf, scoreOf, rankSort, fmtScore, toMeta, TYPES, typeOf, daysWatched, lineOf, progressOf, initials, rolesOf, datesOf } from '../watch-model.js';
import { setCard } from '../shell.js';

const VAULTS = ['tv', 'movies'];
const up = (s) => String(s ?? '').toUpperCase();
function hue(t) { let h = 0; for (const ch of String(t || '')) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
const POSTER = (n, big) => `<span class="wd-post${big ? ' big' : ''}" data-cover="${n.meta?.cover || ''}" style="--h:${hue(n.title)}">${n.meta?.cover ? '<img alt="">' : n.meta?.coverUrl ? `<img alt="" src="${esc(n.meta.coverUrl)}" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<b>${esc(initials(n.title))}</b></span>`;

export async function render(root, { vault, noteId }) {
  let tab = 'all', type = 'ALL', sort = 'score', current = null, all = [];
  let source = vault.id === 'movies' ? 'movie' : 'anime', hits = [], chosen = null, person = null;
  const pick = { cover: true, synopsis: true, genres: true, studio: true, episodes: true, dates: true, chars: 'main', va: 'both', staff: true, year: true };

  root.innerHTML = `<div class="wd">
    <section class="wd-list" aria-label="Watch list">
      <div class="wd-stats" id="wd-stats"></div>
      <div class="wd-tabs" role="tablist" aria-label="Status" id="wd-tabs"></div>
      <div class="wd-bar"><div class="wd-types" id="wd-types"></div><label class="sr-only" for="wd-sort">Sort</label><select id="wd-sort" class="ui-btn wd-sort"><option value="score">SORT: SCORE ▼</option><option value="title">SORT: TITLE</option><option value="recent">SORT: RECENT</option></select></div>
      <label class="sr-only" for="wd-find">Find a title</label><input id="wd-find" class="wd-find" placeholder="FIND A TITLE" autocomplete="off">
      <ol class="wd-rows" id="wd-rows"></ol>
    </section>
    <article class="wd-detail" id="wd-detail" aria-label="Title"></article>
    <aside class="wd-look" aria-label="Look up a title">
      <div class="ui-k ink">LOOK UP</div>
      <form class="wd-search" id="wd-search"><label class="sr-only" for="wd-q">Title to look up</label><input id="wd-q" class="wd-q" placeholder="TYPE A NAME" autocomplete="off"><button class="ui-btn pri wd-pri" type="submit">FIND</button></form>
      <div class="wd-srcs" role="radiogroup" aria-label="Where to look" id="wd-srcs"></div>
      <div id="wd-res" class="wd-res" aria-live="polite"></div>
      <div id="wd-pick"></div>
      <button type="button" class="ui-btn wc-sm dash wd-keybtn" data-act="key">TMDB KEY (MOVIES)…</button>
      <p class="ui-k wd-lh">ONLY THE WORDS YOU TYPE GO TO THE SOURCE. ANILIST + TVMAZE NEED NO ACCOUNT; TMDB (MOVIES) NEEDS A FREE KEY, SET UP ONCE. WHAT YOU PICK IS SAVED IN THE NOTE, SO IT WORKS OFFLINE.</p>
    </aside></div>`;
  const rowsEl = $('#wd-rows', root), detailEl = $('#wd-detail', root), resEl = $('#wd-res', root), pickEl = $('#wd-pick', root);
  setCard({ star: 'hobbies', title: 'Watch list', meta: 'Hobbies // TV shows + movies', actions: '<a class="dash" href="#/s/hobbies">◂ STAR</a><button type="button" class="pri" data-act="lookup">+ ADD A TITLE</button>' });

  const save = debounce(async () => { if (current) { await saveNote(current); renderList(); } }, 500);
  const patch = (fields) => { if (!current) return; current.meta = { ...current.meta, ...fields }; save(); };
  const loadAll = async () => { all = (await Promise.all(VAULTS.map((v) => listNotes(v).catch(() => [])))).flat().filter((n) => !n.deleted && n.meta?.kind !== 'canvas'); };

  /* ---------- the list ---------- */
  async function renderList() {
    await loadAll();
    if (!root.contains(rowsEl)) return;
    const inType = type === 'ALL' ? all : all.filter((n) => typeOf(n) === type);
    const scored = inType.filter((n) => scoreOf(n) !== null);
    const eps = inType.reduce((t, n) => t + (typeOf(n) === 'MOVIE' ? 0 : +n.meta?.eps || 0), 0);
    $('#wd-stats', root).innerHTML = [[inType.length, 'TITLES'], [scored.length ? (scored.reduce((t, n) => t + scoreOf(n), 0) / scored.length).toFixed(1) : '–', 'MEAN SCORE'], [eps, 'EPISODES'], [daysWatched(inType), 'DAYS WATCHED']]
      .map(([v, k]) => `<div class="ui-card wd-stat"><b>${v}</b><span class="ui-k">${k}</span></div>`).join('');
    $('#wd-tabs', root).innerHTML = [['all', 'ALL'], ...STATUS.map(([k, l]) => [k, k === 'plan' ? 'PLAN' : l])].map(([k, l]) => `<button type="button" class="ui-tab${tab === k ? ' on' : ''}" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l} · ${k === 'all' ? inType.length : inType.filter((n) => statusOf(n) === k).length}</button>`).join('');
    $('#wd-types', root).innerHTML = ['ALL', ...TYPES].map((t) => `<button type="button" class="ui-chip${type === t ? ' on' : ''}" data-type="${t}" aria-pressed="${type === t}">${t}</button>`).join('');
    const q = $('#wd-find', root).value.trim().toLowerCase();
    let shown = inType.filter((n) => (tab === 'all' || statusOf(n) === tab) && (!q || `${n.title} ${n.text}`.toLowerCase().includes(q)));
    const ranked = rankSort(all.filter((n) => scoreOf(n) !== null));
    shown = sort === 'title' ? shown.sort((a, b) => (a.title || '').localeCompare(b.title || '')) : sort === 'recent' ? shown.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : rankSort(shown);
    rowsEl.innerHTML = shown.length ? shown.map((n) => {
      const rank = ranked.indexOf(n) + 1, tot = +n.meta?.epsTotal || 0, w = +n.meta?.eps || 0;
      return `<li><button type="button" class="wd-row${current?.id === n.id ? ' on' : ''}" data-id="${esc(n.id)}" aria-pressed="${current?.id === n.id}">
        <span class="wd-rk">${rank || '—'}</span>${POSTER(n)}
        <span class="wd-t"><b>${esc(n.title || 'Untitled')}</b><span class="ui-k">${esc(lineOf(n))}</span>
          <span class="wd-prog"><span class="ui-k">${esc(progressOf(n))}</span>${tot > 1 ? `<i><b style="width:${Math.min(100, Math.round((w / tot) * 100))}%"></b></i>` : ''}</span></span>
        <span class="wd-score">${scoreOf(n) === null ? '<span class="ui-k">—<br>NO SCORE</span>' : `<b>${fmtScore(scoreOf(n))}</b><span class="ui-k">/ 10</span>`}</span></button></li>`;
    }).join('') : `<li class="ui-k wd-empty">${all.length ? 'NOTHING HERE WITH THESE FILTERS.' : 'EMPTY. LOOK UP A TITLE ON THE RIGHT, OR + ADD A TITLE.'}</li>`;
    covers(rowsEl);
  }
  async function covers(el) {
    for (const p of el.querySelectorAll('[data-cover]:not([data-cover=""])')) { const img = $('img', p); if (img && !img.src) { img.src = await blobURL(p.dataset.cover); } }
  }

  /* ---------- the open title ---------- */
  function renderBlank() {
    detailEl.innerHTML = `<div class="wd-blank"><div class="ui-k ink">NOTHING OPEN</div><p class="ui-k">PICK A TITLE FROM THE LIST, OR LOOK ONE UP.</p><button type="button" class="ui-btn" data-act="lookup">LOOK UP A TITLE</button></div>`;
  }
  const vaBtn = (name, lang) => (name ? `<button type="button" class="wd-va${person === name ? ' on' : ''}" data-va-person="${esc(name)}" aria-pressed="${person === name}"><em>${lang}</em>${esc(name)}</button>` : '');

  async function open(id) {
    await save.flush();
    const n = await getNote(id);
    if (!n || n.deleted || !VAULTS.includes(n.vaultId)) { current = null; setNoteHash(vault.id, null); renderBlank(); renderList(); return; }
    current = n; n.meta = { kind: 'watch', ...n.meta };
    setNoteHash(vault.id, n.id);
    drawDetail(); renderList();
  }
  function drawDetail() {
    const n = current, m = n.meta, tot = +m.epsTotal || 0;
    const showEps = typeOf(n) !== 'MOVIE' && tot !== 1;
    const hasVA = (m.chars || []).some((c) => c.ja || c.en);
    const roles = person ? rolesOf(all, person) : [];
    const src = [lineOf({ ...n, meta: { ...m, status: null, rewatches: 0 } }).replace(/ · PLAN TO WATCH$/, ''), tot > 1 ? `${tot} EPISODES` : '', m.studio, m.source?.site ? `FROM ${SOURCES[m.source.site]}` : 'TYPED IN'].filter(Boolean).join(' · ');
    detailEl.innerHTML = `<div class="wd-hero">${POSTER(n, true)}
        <div class="wd-hero-t"><div class="wd-hh"><input class="wd-title" value="${esc(n.title)}" placeholder="TITLE" aria-label="Title" maxlength="140"><button type="button" class="ui-btn wc-sm" data-act="closeentry" aria-label="Close this title">X</button></div>
          <span class="ui-k">${esc(up(src))}${m.source?.url ? ` · <a href="${esc(m.source.url)}" target="_blank" rel="noopener">SOURCE ↗</a>` : ''}</span>
          ${m.synopsis ? `<p class="wd-syn">${esc(m.synopsis)}</p>` : ''}
          <div class="wd-genres">${(m.genres || []).map((g) => `<span class="ui-chip">${esc(up(g))}</span>`).join('')}</div></div></div>
      <div class="wd-log">
        <div class="ui-card wd-big"><span class="ui-k">YOUR SCORE</span><output class="wd-n" id="wd-scoreout">${fmtScore(m.score)}</output>
          <input type="range" min="0" max="10" step="0.1" value="${m.score ?? 0}" id="wd-score" aria-label="Score out of 10" style="--v:${(m.score ?? 0) * 10}%">
          <button type="button" class="wd-clear ui-k" data-act="unscore">${m.score == null ? 'NOT SCORED' : 'CLEAR'}</button></div>
        <div class="wd-facts">
          <label class="ui-row"><span>STATUS</span><select id="wd-status" class="wd-sel">${STATUS.map(([k, l]) => `<option value="${k}"${statusOf(n) === k ? ' selected' : ''}>${l} ▾</option>`).join('')}</select></label>
          ${showEps ? `<div class="ui-row"><span>EPISODES</span><b class="wd-step"><span id="wd-eps">${+m.eps || 0} / ${tot || '?'}</span><button type="button" class="ui-btn wc-sm" data-ep="-1" aria-label="One episode less">−</button><button type="button" class="ui-btn wc-sm" data-ep="1" aria-label="One more episode">+1</button></b></div>` : ''}
          <div class="ui-row"><span>DATES</span><b class="wd-dates"><input type="date" id="wd-start" value="${esc(m.started || '')}" aria-label="Started"><span aria-hidden="true">→</span><input type="date" id="wd-fin" value="${esc(m.finished || '')}" aria-label="Finished"></b></div>
          <div class="ui-row"><span>REWATCHES</span><b class="wd-step"><span id="wd-rw">${+m.rewatches || 0}</span><button type="button" class="ui-btn wc-sm" data-rw="-1" aria-label="One less">−</button><button type="button" class="ui-btn wc-sm" data-rw="1" aria-label="One more">+</button></b></div>
        </div></div>
      ${(m.chars || []).length ? `<div class="wd-ch-h"><span class="ui-k ink">${hasVA ? 'CHARACTERS · VOICED BY' : 'CAST'}</span>${hasVA ? '<span class="ui-k">JP · EN</span>' : ''}</div>
      <div class="wd-chars">${m.chars.map((c, i) => `<div class="wd-ch"><span class="wd-face">${c.img ? `<img alt="" src="${esc(c.img)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
          <div class="wd-ch-t"><b>${esc(up(c.name || '?'))}${c.role === 'MAIN' ? ' <small>MAIN</small>' : ''}</b>${vaBtn(c.ja, 'JP')}${vaBtn(c.en, 'EN')}${vaBtn(c.actor, 'ACTOR')}</div>
          <button type="button" class="wd-star" data-fav="${i}" aria-pressed="${!!c.fav}" aria-label="Favourite ${esc(c.name)}">${c.fav ? '★' : '☆'}</button></div>`).join('')}</div>
      ${person ? `<div class="ui-card wd-roles"><div class="ui-k ink">${esc(up(person))} · ${roles.length} ROLE${roles.length === 1 ? '' : 'S'} IN YOUR LIST</div>${roles.map((r) => `<button type="button" class="ui-row wd-role" data-id="${esc(r.id)}"><span>${esc(up(r.char))}</span><b>${esc(up(r.title))} · ${r.lang}</b></button>`).join('')}</div>` : ''}
      <div class="ui-k">TAP A VOICE ACTOR: EVERY OTHER ROLE OF THEIRS IN YOUR LIST · ★ = FAVOURITE CHARACTER</div>` : ''}
      ${(m.staff || []).length ? `<div class="ui-row wd-staff"><span>STAFF</span><b>${m.staff.map((s) => `${esc(up(s.role))} · ${esc(s.name)}`).join(' / ')}</b></div>` : ''}
      <label class="wd-thoughts"><span class="sr-only">Your thoughts</span><textarea id="wd-text" rows="4" placeholder="What you thought…">${esc(n.text || '')}</textarea></label>
      <div class="wd-foot"><span class="ui-k">YOUR THOUGHTS · <button type="button" class="wd-link" data-act="longnote">${m.longNote ? 'OPEN THE LONGER WRITE-UP IN WRITING →' : 'LONGER WRITE-UP → A NOTE IN WRITING'}</button></span><button type="button" class="ui-btn wc-sm dash" data-act="del">DELETE</button></div>`;
    covers(detailEl);
  }

  /* ---------- look up ---------- */
  function renderSources() {
    $('#wd-srcs', root).innerHTML = [['anime', 'ANIME'], ['tv', 'TV'], ['movie', 'MOVIES']].map(([k, l]) => `<button type="button" class="ui-chip${source === k ? ' on' : ''}" role="radio" data-src="${k}" aria-checked="${source === k}">${l} · ${up(SOURCES[k])}</button>`).join('');
  }
  async function find() {
    const q = $('#wd-q', root).value;
    if (!q.trim()) return;
    chosen = null; pickEl.innerHTML = '';
    if (!navigator.onLine) { resEl.innerHTML = '<p class="ui-k">OFFLINE. LOOKUP NEEDS THE INTERNET; + ADD BY HAND MAKES A BLANK ENTRY.</p><button type="button" class="ui-btn" data-act="blank">+ ADD BY HAND</button>'; return; }
    resEl.innerHTML = '<p class="ui-k">LOOKING…</p>';
    try {
      hits = await search(source, q);
      resEl.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="wd-hit" data-hit="${i}"><span class="wd-post sm">${h.cover ? `<img alt="" src="${esc(h.cover)}" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<b>${esc(initials(h.title))}</b></span><span><b>${esc(h.title)}</b><span class="ui-k">${esc(up([h.year, h.sub, SOURCES[source]].filter(Boolean).join(' · ')))}</span></span></button>`).join('')
        : `<p class="ui-k">NOTHING ON ${up(SOURCES[source])} FOR THAT.</p><button type="button" class="ui-btn" data-act="blank">+ ADD "${esc(up(q.trim()).slice(0, 30))}" BY HAND</button>`;
    } catch (e) {
      if (e.message === 'NO_TMDB_KEY') return askKey();
      resEl.innerHTML = `<p class="ui-k wd-warn">${esc(e.message)}</p>`;
    }
  }
  async function askKey() {
    const have = await tmdbKey();
    resEl.innerHTML = `<div class="ui-card wd-key"><b class="ui-k ink">MOVIES NEED A FREE TMDB KEY (ONCE)</b>
      <ol class="ui-k"><li>Make a free account at <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org</a>.</li><li>Settings → API → request a key (personal use).</li><li>Paste the "API Key" or the "Read Access Token" here.</li></ol>
      <form id="wd-keyf" class="wd-search"><label class="sr-only" for="wd-key">TMDB key</label><input id="wd-key" class="wd-q" type="password" value="${esc(have)}" placeholder="PASTE KEY" autocomplete="off"><button class="ui-btn pri wd-pri" type="submit">SAVE</button></form>
      <p class="ui-k">IT STAYS ON THIS DEVICE (IT IS NOT SYNCED). ANIME AND TV NEED NO KEY.</p></div>`;
    $('#wd-keyf', resEl).addEventListener('submit', async (e) => { e.preventDefault(); await setTmdbKey($('#wd-key', resEl).value); toast('TMDB key saved on this device.'); if ($('#wd-q', root).value.trim()) find(); else resEl.innerHTML = ''; });
    $('#wd-key', resEl).focus();
  }
  async function choose(i) {
    const h = hits[i];
    resEl.querySelectorAll('.wd-hit').forEach((b, k) => b.classList.toggle('on', k === i));
    pickEl.innerHTML = '<p class="ui-k">GETTING THE DETAILS…</p>';
    try { chosen = { hit: h, d: await details(h.source, h.id) }; renderPick(); } catch (e) { pickEl.innerHTML = `<p class="ui-k wd-warn">${esc(e.message === 'NO_TMDB_KEY' ? 'ADD A TMDB KEY FIRST.' : e.message)}</p>`; }
  }
  function renderPick() {
    if (!chosen) return;
    const { d } = chosen, anime = chosen.hit.source === 'anime', movie = chosen.hit.source === 'movie';
    const main = d.chars.filter((c) => c.role === 'MAIN');
    const row = (k, label, on = !!pick[k]) => `<button type="button" class="wd-chk" data-pk="${k}" aria-pressed="${on}"><i aria-hidden="true">${on ? '■' : '□'}</i>${label}</button>`;
    const seg = (key, opts) => `<div class="wd-seg" role="radiogroup">${opts.map(([k, l]) => `<button type="button" class="ui-chip${pick[key] === k ? ' on' : ''}" role="radio" data-seg="${key}" data-val="${k}" aria-checked="${pick[key] === k}">${l}</button>`).join('')}</div>`;
    pickEl.innerHTML = `<div class="ui-card wd-pickbox"><div class="ui-k ink">WHAT TO LOG · ${esc(up(d.title))}</div>
      ${row('cover', 'Cover image')}${row('synopsis', 'Synopsis')}${row('genres', 'Genres')}${row('studio', anime || movie ? 'Studio' : 'Network')}
      ${movie ? row('episodes', 'Length') : row('episodes', 'Episodes + length')}${row('dates', 'Air dates')}
      <div class="wd-pk-h">${row('chars', `${anime ? 'Characters' : 'Cast'} · ${pick.chars === 'main' && main.length ? `${main.length} OF ${d.chars.length}` : `${d.chars.length}`}`, !!pick.chars)}</div>
      ${pick.chars ? `${seg('chars', [['main', `MAIN · ${main.length || d.chars.length}`], ['all', `ALL · ${d.chars.length}`]])}
        <div class="wd-pk-list">${(pick.chars === 'main' && main.length ? main : d.chars).slice(0, 6).map((c) => `<span class="ui-k">${esc(c.name)}${c.role === 'MAIN' ? ' · MAIN' : ''}</span>`).join('')}${(pick.chars === 'main' && main.length ? main : d.chars).length > 6 ? `<span class="ui-k">+ ${(pick.chars === 'main' && main.length ? main : d.chars).length - 6} MORE</span>` : ''}</div>` : ''}
      ${anime ? `<div class="ui-k">VOICE ACTORS</div>${seg('va', [['ja', 'JP'], ['en', 'EN'], ['both', 'BOTH'], ['none', 'NONE']])}` : ''}
      ${row('staff', `Staff (director, music)${d.staff?.length ? '' : ' · NONE FOUND'}`)}
      <div class="wd-add"><label class="sr-only" for="wd-as">Add as</label><select id="wd-as" class="ui-btn wd-sel">${STATUS.map(([k, l]) => `<option value="${k}"${k === 'plan' ? ' selected' : ''}>ADD AS ${l} ▾</option>`).join('')}</select><button type="button" class="ui-btn pri wd-pri" data-act="add">ADD</button></div></div>`;
  }
  async function addChosen() {
    if (!chosen) return;
    const { hit, d } = chosen;
    const exists = all.find((n) => n.meta?.source?.site === hit.source && String(n.meta.source.id) === String(hit.id));
    if (exists) { toast('Already in your list.'); return open(exists.id); }
    const as = $('#wd-as', pickEl).value;
    const meta = { ...toMeta(hit.source, hit.id, d, pick), status: as, score: null, eps: as === 'completed' && d.episodes ? d.episodes : 0, ...(as === 'completed' ? { finished: new Date().toISOString().slice(0, 10) } : {}) };
    const n = await createNote(hit.source === 'movie' ? 'movies' : 'tv', { title: d.title, meta });
    if (pick.cover && d.cover) {
      try {
        const r = await fetch(d.cover, { referrerPolicy: 'no-referrer' });
        if (r.ok) { const b = await addBlob(n.id, await r.blob(), { kind: 'image', name: 'cover' }); n.meta.cover = b.id; await saveNote(n); }
      } catch { n.meta.coverUrl = d.cover; await saveNote(n); }
    }
    toast(`Added ${d.title}.`);
    chosen = null; pickEl.innerHTML = ''; resEl.innerHTML = ''; $('#wd-q', root).value = '';
    await open(n.id);
  }

  /* ---------- events ---------- */
  $('#wd-search', root).addEventListener('submit', (e) => { e.preventDefault(); find(); });
  $('#wd-sort', root).addEventListener('change', (e) => { sort = e.target.value; renderList(); });
  $('#wd-find', root).addEventListener('input', renderList);
  detailEl.addEventListener('input', (e) => {
    const t = e.target; if (!current) return;
    if (t.classList.contains('wd-title')) { current.title = t.value; save(); return; }
    if (t.id === 'wd-score') {
      const v = Math.round(+t.value * 10) / 10;
      t.style.setProperty('--v', `${v * 10}%`); $('#wd-scoreout', detailEl).textContent = v.toFixed(1); $('[data-act=unscore]', detailEl).textContent = 'CLEAR';
      patch({ score: v }); return;
    }
    if (t.id === 'wd-text') { current.text = t.value; current.html = t.value.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join(''); save(); }
  });
  detailEl.addEventListener('change', (e) => {
    const t = e.target; if (!current) return;
    if (t.id === 'wd-status') {
      const s = t.value, today = new Date().toISOString().slice(0, 10), m = current.meta, tot = +m.epsTotal || 0, extra = {};
      if (s === 'watching' && !m.started) extra.started = today;
      if (s === 'completed') { if (!m.finished) extra.finished = today; if (tot) extra.eps = tot; }
      patch({ status: s, ...extra }); drawDetail(); return;
    }
    if (t.id === 'wd-start') patch({ started: t.value });
    if (t.id === 'wd-fin') patch({ finished: t.value });
  });
  const onClick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.id) { person = t.classList.contains('wd-role') ? person : null; return open(t.dataset.id); }
    if (t.dataset.tab) { tab = t.dataset.tab; return renderList(); }
    if (t.dataset.type) { type = t.dataset.type; return renderList(); }
    if (t.dataset.src) { source = t.dataset.src; renderSources(); hits = []; resEl.innerHTML = ''; pickEl.innerHTML = ''; if ($('#wd-q', root).value.trim()) find(); return; }
    if (t.dataset.hit !== undefined) return choose(+t.dataset.hit);
    if (t.dataset.pk) { pick[t.dataset.pk] = t.dataset.pk === 'chars' ? (pick.chars ? false : 'main') : !pick[t.dataset.pk]; return renderPick(); }
    if (t.dataset.seg) { pick[t.dataset.seg] = t.dataset.val; return renderPick(); }
    if (t.dataset.vaPerson !== undefined) { person = person === t.dataset.vaPerson ? null : t.dataset.vaPerson; drawDetail(); detailEl.querySelector('.wd-roles')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    if (t.dataset.ep && current) {
      const tot = +current.meta.epsTotal || Infinity, today = new Date().toISOString().slice(0, 10);
      const v = Math.max(0, Math.min(tot, (+current.meta.eps || 0) + +t.dataset.ep));
      const extra = v === tot && statusOf(current) !== 'completed' ? { status: 'completed', finished: current.meta.finished || today } : {};
      const start = v > 0 && statusOf(current) === 'plan' ? { status: 'watching', started: current.meta.started || today } : {};
      patch({ eps: v, ...start, ...extra });
      if (extra.status || start.status) { drawDetail(); return; }
      $('#wd-eps', detailEl).textContent = `${v} / ${current.meta.epsTotal || '?'}`; return;
    }
    if (t.dataset.rw && current) { const v = Math.max(0, (+current.meta.rewatches || 0) + +t.dataset.rw); patch({ rewatches: v }); $('#wd-rw', detailEl).textContent = v; return; }
    if (t.dataset.fav !== undefined && current) {
      const chars = current.meta.chars.map((c, i) => (i === +t.dataset.fav ? { ...c, fav: !c.fav } : c));
      patch({ chars }); t.textContent = chars[+t.dataset.fav].fav ? '★' : '☆'; t.setAttribute('aria-pressed', !!chars[+t.dataset.fav].fav); return;
    }
    switch (t.dataset.act) {
      case 'lookup': $('#wd-q', root).focus(); $('.wd-look', root).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
      case 'add': return addChosen();
      case 'key': return askKey();
      case 'blank': {
        const n = await createNote(vault.id, { title: $('#wd-q', root).value.trim(), meta: { kind: 'watch', status: 'plan', score: null, eps: 0, format: vault.id === 'movies' ? 'MOVIE' : 'TV' } });
        resEl.innerHTML = ''; return open(n.id);
      }
      case 'unscore': if (current) { patch({ score: null }); drawDetail(); } return;
      case 'closeentry': await save.flush(); current = null; person = null; setNoteHash(vault.id, null); renderBlank(); return renderList();
      case 'del': {
        if (!current) return;
        if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = 'DELETE · SURE?'; return; }
        const id = current.id; await save.flush(); current = null; await deleteNote(id); setNoteHash(vault.id, null); renderBlank(); toast('Deleted.'); return renderList();
      }
      case 'longnote': {
        if (!current) return;
        await save.flush();
        const ln = current.meta.longNote && await getNote(current.meta.longNote);
        if (ln && !ln.deleted) { location.hash = `#/v/${ln.vaultId}/${ln.id}`; return; }
        const w = await createNote('writing', { title: current.title, html: `<p>On <a href="#/v/${current.vaultId}/${current.id}">${esc(current.title)}</a>.</p>`, text: `On ${current.title}.` });
        patch({ longNote: w.id }); await save.flush();
        location.hash = `#/v/writing/${w.id}`; return;
      }
      default:
    }
  };
  root.addEventListener('click', onClick);
  const shell = document.getElementById('ui-shell');
  const onShell = (e) => { if (e.target.closest('[data-act="lookup"]')) onClick(e); };
  shell?.addEventListener('click', onShell);

  const onNotes = (e) => { if (!e.detail || VAULTS.includes(e.detail.vaultId)) renderList(); };
  bus.addEventListener('notes', onNotes);
  renderSources();
  if (noteId) await open(noteId);
  else {
    await loadAll();
    const first = rankSort(all.filter((n) => n.vaultId === vault.id))[0] || rankSort(all)[0];
    if (first) await open(first.id); else { renderBlank(); renderList(); }
  }
  return async () => { bus.removeEventListener('notes', onNotes); shell?.removeEventListener('click', onShell); root.removeEventListener('click', onClick); await save.flush(); };
}
