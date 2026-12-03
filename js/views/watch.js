// TV shows + Movies (mockup W3, plans 1.1–1.4): a watch list in the Writing desk. Each title is a note in its vault with
// meta.kind 'watch': status, a score out of 10 with one decimal (the list sorts by it, ties by date finished), episodes,
// dates, rewatches, characters with Japanese and English voice actors (or the cast), and the user's thoughts (the note's text,
// so search finds them). LOOK UP A TITLE fills an entry from AniList / TVmaze / TMDB (js/lookup.js) with only what is ticked.
import { bus, listNotes, createNote, getNote, saveNote, deleteNote, addBlob, blobURL } from '../store.js';
import { esc, $, toast, setNoteHash, debounce } from '../ui.js';
import { chrome, wireChrome } from './writing-chrome.js';
import { search, details, tmdbKey, setTmdbKey, SOURCES } from '../lookup.js';
import { STATUS, statusOf, scoreOf, rankSort, fmtScore, toMeta } from '../watch-model.js';

const POSTER = (n, big) => `<span class="wl-post${big ? ' wl-post--big' : ''}" data-cover="${n.meta?.cover || ''}" style="--h:${hue(n.title)}">${n.meta?.cover ? '<img alt="">' : n.meta?.coverUrl ? `<img alt="" src="${esc(n.meta.coverUrl)}" referrerpolicy="no-referrer" onerror="this.remove()">` : `<b>${esc((n.title || '?').slice(0, 2).toUpperCase())}</b>`}</span>`;
function hue(t) { let h = 0; for (const ch of String(t || '')) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }

export async function render(root, { vault, noteId }) {
  const movies = vault.id === 'movies';
  const MENUS = [
    ['FILE', [['blank', 'New entry (blank)'], ['lookup', 'Look up a title'], ['-'], ['del', 'Delete entry']]],
    ['VIEW', [['sort-score', 'Sort by score'], ['sort-title', 'Sort by title'], ['sort-recent', 'Sort by recent']]],
    ['LOOKUP', [['key', 'TMDB key (movies)…']]],
  ];
  root.innerHTML = `
  <div class="wo">
    ${chrome(vault, MENUS, vault.id)}
    <main class="wl">
      <section class="w-window wl-list" aria-label="${esc(vault.name)} list">
        <div class="w-head w-head--dark"><span>${esc(vault.name.toUpperCase())} · LIST</span><span class="w-stripes" aria-hidden="true"></span><button class="w-mini" data-act="lookup">+ ADD</button></div>
        <div class="wl-stats" id="wl-stats"></div>
        <div class="wl-tabs" role="tablist" id="wl-tabs"></div>
        <div class="wl-filters"><span>SORT</span><select id="wl-sort" aria-label="Sort"><option value="score">SCORE</option><option value="title">TITLE</option><option value="recent">RECENT</option></select><input id="wl-find" placeholder="FIND" aria-label="Find a title"></div>
        <ol class="wl-rows" id="wl-rows"></ol>
      </section>
      <article class="w-window wl-detail" id="wl-detail" aria-label="Title"></article>
      <section class="w-window wl-look" id="wl-look" aria-label="Look up a title">
        <div class="w-head"><span>LOOK UP A TITLE</span><span class="w-stripes" aria-hidden="true"></span></div>
        <form class="wl-search" id="wl-search"><input id="wl-q" placeholder="TYPE A NAME" aria-label="Title to look up" autocomplete="off"><button class="w-btn w-btn--dark" type="submit">FIND</button></form>
        <div class="wl-srcs" role="radiogroup" aria-label="Where to look" id="wl-srcs"></div>
        <div id="wl-res" class="wl-res" aria-live="polite"></div>
        <div id="wl-pick"></div>
        <p class="wl-privacy">ONLY THE NAME YOU TYPE IS SENT. WHAT YOU TICK IS SAVED IN THE NOTE AND WORKS OFFLINE.</p>
      </section>
    </main>
  </div>`;
  const unwire = wireChrome(root);
  const rowsEl = $('#wl-rows', root);
  const detailEl = $('#wl-detail', root);
  const resEl = $('#wl-res', root);
  const pickEl = $('#wl-pick', root);
  let tab = 'all';
  let sort = 'score';
  let current = null;
  let source = movies ? 'movie' : 'anime';
  let hits = [];
  let chosen = null;  // { hit, d } details of the picked result
  const pick = { cover: true, synopsis: true, genres: true, episodes: true, year: true, studio: true, chars: true, va: 'both' };

  const save = debounce(async () => { if (current) { await saveNote(current); renderList(); } }, 500);
  const patch = (fields) => { if (!current) return; current.meta = { ...current.meta, ...fields }; save(); };

  /* ---------- list ---------- */
  async function renderList() {
    const all = (await listNotes(vault.id));
    if (!root.contains(rowsEl)) return;
    const scored = all.filter((n) => scoreOf(n) !== null);
    const eps = all.reduce((t, n) => t + (+n.meta?.eps || 0), 0);
    $('#wl-stats', root).innerHTML = `<div><b>${all.length}</b><span>TITLES</span></div><div><b>${scored.length ? (scored.reduce((t, n) => t + scoreOf(n), 0) / scored.length).toFixed(2) : '–'}</b><span>MEAN SCORE</span></div>
      <div><b>${all.filter((n) => statusOf(n) === 'completed').length}</b><span>COMPLETED</span></div><div><b>${movies ? all.filter((n) => statusOf(n) === 'plan').length : eps}</b><span>${movies ? 'TO WATCH' : 'EPISODES'}</span></div>`;
    $('#wl-tabs', root).innerHTML = [['all', 'ALL'], ...STATUS].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l} ${k === 'all' ? all.length : all.filter((n) => statusOf(n) === k).length}</button>`).join('');
    const q = $('#wl-find', root).value.trim().toLowerCase();
    let shown = all.filter((n) => (tab === 'all' || statusOf(n) === tab) && (!q || `${n.title} ${n.text}`.toLowerCase().includes(q)));
    const ranked = rankSort(all.filter((n) => scoreOf(n) !== null));
    shown = sort === 'title' ? shown.sort((a, b) => (a.title || '').localeCompare(b.title || '')) : sort === 'recent' ? shown : rankSort(shown);
    rowsEl.innerHTML = shown.length ? shown.map((n) => {
      const rank = ranked.indexOf(n) + 1;
      const tot = +n.meta?.epsTotal || 0; const w = +n.meta?.eps || 0;
      const one = movies || tot === 1;
      return `<li><button class="wl-row${current?.id === n.id ? ' is-on' : ''}" data-id="${n.id}">
        <span class="wl-rk">${rank || '–'}</span>${POSTER(n)}
        <span class="wl-t">${esc(n.title || 'UNTITLED')}<small>${esc([n.meta?.format, n.meta?.year, STATUS.find(([k]) => k === statusOf(n))?.[1]].filter(Boolean).join(' · '))}</small></span>
        <span class="wl-prog">${one ? (statusOf(n) === 'completed' ? 'WATCHED' : '') : `${w} / ${tot || '?'}<i><b style="width:${tot ? Math.min(100, Math.round((w / tot) * 100)) : 0}%"></b></i>`}</span>
        <span class="wl-score">${fmtScore(scoreOf(n))}<small>SCORE</small></span></button></li>`;
    }).join('') : `<li class="w-empty">${all.length ? 'NOTHING IN THIS TAB' : 'EMPTY. LOOK UP A TITLE ON THE RIGHT, OR + ADD.'}</li>`;
    covers(rowsEl);
  }
  async function covers(el) {
    for (const p of el.querySelectorAll('[data-cover]:not([data-cover=""])')) { const img = $('img', p); if (img && !img.src) img.src = await blobURL(p.dataset.cover); }
  }

  /* ---------- detail ---------- */
  function renderBlank() {
    detailEl.innerHTML = `<div class="w-titlebar"><span class="w-stripes" aria-hidden="true"></span><span class="w-title-static">NOTHING OPEN</span><span class="w-stripes" aria-hidden="true"></span></div>
      <div class="w-blank"><p style="margin:0">Pick a title from the list, or look one up.</p><button class="w-btn w-btn--dark" data-act="lookup">LOOK UP A TITLE</button></div>`;
  }

  async function open(id) {
    await save.flush();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id) { current = null; setNoteHash(vault.id, null); renderBlank(); renderList(); return; }
    current = n;
    n.meta = { kind: 'watch', ...n.meta };
    setNoteHash(vault.id, n.id);
    const m = n.meta;
    const tot = +m.epsTotal || 0;
    const showEps = !movies && tot !== 1;
    const va = (c) => [c.ja ? `<span><em>JP</em>${esc(c.ja)}</span>` : '', c.en ? `<span><em>EN</em>${esc(c.en)}</span>` : '', c.actor ? `<span><em>ACTOR</em>${esc(c.actor)}</span>` : ''].join('');
    detailEl.innerHTML = `
      <div class="w-titlebar"><span class="w-stripes" aria-hidden="true"></span><input class="w-title" value="${esc(n.title)}" placeholder="TITLE" aria-label="Title" maxlength="140"><span class="w-stripes" aria-hidden="true"></span><button class="w-x" data-act="closeentry" aria-label="Close">X</button></div>
      <div class="wl-hero">
        ${POSTER(n, true)}
        <div class="wl-hero-t">
          <span class="wl-src">${esc([m.format, m.year, m.studio, m.runtime ? `${m.runtime} MIN` : ''].filter(Boolean).join(' · '))}${m.source?.url ? ` · <a href="${esc(m.source.url)}" target="_blank" rel="noopener">${esc(SOURCES[m.source.site] || 'SOURCE')} ↗</a>` : ''}</span>
          ${m.synopsis ? `<p class="wl-syn">${esc(m.synopsis)}</p>` : ''}
          <div>${(m.genres || []).map((g) => `<span class="wl-chip">${esc(g.toUpperCase())}</span>`).join('')}</div>
        </div>
      </div>
      <div class="wl-log">
        <label class="wl-f wl-big"><span>YOUR SCORE</span><output class="wl-n" id="wl-scoreout">${fmtScore(m.score)}</output>
          <input type="range" min="0" max="10" step="0.1" value="${m.score ?? 0}" id="wl-score" aria-label="Score out of 10" style="--v:${((m.score ?? 0) * 10)}%">
          <button type="button" class="wl-clear" data-act="unscore">${m.score == null ? 'NOT SCORED' : 'CLEAR'}</button></label>
        <label class="wl-f"><span>STATUS</span><select id="wl-status">${STATUS.map(([k, l]) => `<option value="${k}"${statusOf(n) === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        ${showEps ? `<div class="wl-f"><span>EPISODES</span><div class="wl-step"><button type="button" data-ep="-1" aria-label="One episode less">−</button><b id="wl-eps">${+m.eps || 0} / ${tot || '?'}</b><button type="button" data-ep="1" aria-label="One more episode">+</button></div></div>` : '<div class="wl-f"></div>'}
        <label class="wl-f"><span>STARTED</span><input type="date" id="wl-start" value="${esc(m.started || '')}"></label>
        <label class="wl-f"><span>FINISHED</span><input type="date" id="wl-fin" value="${esc(m.finished || '')}"></label>
        <div class="wl-f"><span>REWATCHES</span><div class="wl-step"><button type="button" data-rw="-1" aria-label="One less">−</button><b id="wl-rw">${+m.rewatches || 0}</b><button type="button" data-rw="1" aria-label="One more">+</button></div></div>
      </div>
      ${(m.chars || []).length ? `<div class="wl-chead"><b>${m.chars.some((c) => c.ja || c.en) ? 'CHARACTERS + VOICE ACTORS' : 'CAST'}</b><span>★ = YOUR FAVOURITES</span></div>
      <div class="wl-chars">${m.chars.map((c, i) => `<div class="wl-ch"><span class="wl-face">${c.img ? `<img alt="" src="${esc(c.img)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span><div><b>${esc(c.name || '?')}${c.role === 'MAIN' ? ' <small>MAIN</small>' : ''}</b>${va(c)}</div><button type="button" class="wl-star" data-fav="${i}" aria-pressed="${!!c.fav}" aria-label="Favourite ${esc(c.name)}">${c.fav ? '★' : '☆'}</button></div>`).join('')}</div>` : ''}
      <label class="wl-thoughts"><span>YOUR THOUGHTS</span><textarea id="wl-text" rows="4" placeholder="what you thought…">${esc(n.text || '')}</textarea></label>
      <div class="w-status"><span>${esc(SOURCES[m.source?.site] ? `FROM ${SOURCES[m.source.site].toUpperCase()}` : 'TYPED IN')}</span><button class="w-status-btn" data-act="longnote">${m.longNote ? 'OPEN THE LONG NOTE ↗' : 'WRITE A LONGER NOTE ↗'}</button><button class="w-status-btn w-right" data-act="del">DELETE</button></div>`;
    covers(detailEl);
    $('.w-title', detailEl).addEventListener('input', (e) => { n.title = e.target.value; save(); });
    $('#wl-score', detailEl).addEventListener('input', (e) => {
      const v = Math.round(+e.target.value * 10) / 10;
      e.target.style.setProperty('--v', `${v * 10}%`);
      $('#wl-scoreout', detailEl).textContent = v.toFixed(1);
      $('[data-act=unscore]', detailEl).textContent = 'CLEAR';
      patch({ score: v });
    });
    $('#wl-status', detailEl).addEventListener('change', (e) => {
      const s = e.target.value;
      const today = new Date().toISOString().slice(0, 10);
      const extra = {};
      if (s === 'watching' && !m.started) extra.started = today;
      if (s === 'completed') { if (!m.finished) extra.finished = today; if (tot) extra.eps = tot; }
      patch({ status: s, ...extra });
      open(n.id);
    });
    $('#wl-start', detailEl).addEventListener('change', (e) => patch({ started: e.target.value }));
    $('#wl-fin', detailEl).addEventListener('change', (e) => patch({ finished: e.target.value }));
    $('#wl-text', detailEl).addEventListener('input', (e) => {
      n.text = e.target.value;
      n.html = e.target.value.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
      save();
    });
    renderList();
  }

  /* ---------- lookup ---------- */
  function renderSources() {
    $('#wl-srcs', root).innerHTML = [['anime', 'ANIME'], ['tv', 'TV'], ['movie', 'MOVIE']].map(([k, l]) => `<button type="button" role="radio" data-src="${k}" aria-checked="${source === k}">${l}<small>${SOURCES[k]}</small></button>`).join('');
  }
  async function find() {
    const q = $('#wl-q', root).value;
    if (!q.trim()) return;
    chosen = null; pickEl.innerHTML = '';
    if (!navigator.onLine) { resEl.innerHTML = '<p class="w-empty">OFFLINE. LOOKUP NEEDS THE INTERNET; + ADD MAKES A BLANK ENTRY.</p>'; return; }
    resEl.innerHTML = '<p class="w-empty">LOOKING…</p>';
    try {
      hits = await search(source, q);
      resEl.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="wl-hit" data-hit="${i}"><span class="wl-post wl-post--sm">${h.cover ? `<img alt="" src="${esc(h.cover)}" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span><span>${esc(h.title)}<small>${esc([h.year, h.sub].filter(Boolean).join(' · '))}</small></span></button>`).join('')
        : `<p class="w-empty">NOTHING ON ${SOURCES[source].toUpperCase()} FOR THAT.</p><button class="w-btn" data-act="blank">+ ADD "${esc(q.trim().toUpperCase().slice(0, 30))}" BY HAND</button>`;
    } catch (e) {
      if (e.message === 'NO_TMDB_KEY') return askKey();
      resEl.innerHTML = `<p class="w-empty">${esc(e.message)}</p>`;
    }
  }
  async function askKey() {
    const have = await tmdbKey();
    resEl.innerHTML = `<div class="wl-key"><b>MOVIES NEED A FREE TMDB KEY (ONCE)</b>
      <ol><li>Make a free account at <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org</a>.</li><li>Settings → API → request a key (personal use).</li><li>Paste the "API Key" or the "Read Access Token" here.</li></ol>
      <form id="wl-keyf"><input id="wl-key" type="password" value="${esc(have)}" placeholder="PASTE KEY" aria-label="TMDB key" autocomplete="off"><button class="w-btn w-btn--dark" type="submit">SAVE</button></form>
      <p>IT STAYS ON THIS DEVICE (IT IS NOT SYNCED). ANIME AND TV NEED NO KEY.</p></div>`;
    $('#wl-keyf', resEl).addEventListener('submit', async (e) => { e.preventDefault(); await setTmdbKey($('#wl-key', resEl).value); toast('TMDB key saved on this device.'); if ($('#wl-q', root).value.trim()) find(); else resEl.innerHTML = ''; });
    $('#wl-key', resEl).focus();
  }
  async function choose(i) {
    const h = hits[i];
    resEl.querySelectorAll('.wl-hit').forEach((b, k) => b.classList.toggle('is-on', k === i));
    pickEl.innerHTML = '<p class="w-empty">GETTING THE DETAILS…</p>';
    try {
      const d = await details(h.source, h.id);
      chosen = { hit: h, d };
      renderPick();
    } catch (e) { pickEl.innerHTML = `<p class="w-empty">${esc(e.message === 'NO_TMDB_KEY' ? 'ADD A TMDB KEY FIRST.' : e.message)}</p>`; }
  }
  function renderPick() {
    if (!chosen) return;
    const { d } = chosen;
    const anime = chosen.hit.source === 'anime';
    const row = (k, label, info) => `<button type="button" class="wl-chk" data-pk="${k}" aria-pressed="${!!pick[k]}"><i aria-hidden="true"></i>${label}<small>${esc(info)}</small></button>`;
    pickEl.innerHTML = `<div class="wl-pickbox"><h4>WHAT TO LOG · ${esc(d.title.toUpperCase())}</h4>
      ${row('cover', 'Cover', d.cover ? 'SAVED ON DEVICE' : 'NONE')}${row('synopsis', 'Synopsis', `${(d.synopsis || '').split(/\s+/).filter(Boolean).length} WORDS`)}
      ${row('genres', 'Genres', d.genres.slice(0, 3).join(', ').toUpperCase())}${movies ? '' : row('episodes', 'Episodes', d.episodes ? String(d.episodes) : '?')}
      ${row('year', 'Year', d.year || '?')}${row('studio', anime ? 'Studio' : movies ? 'Studio' : 'Network', d.studio || '?')}
      ${row('chars', anime ? 'Characters' : 'Cast', `${d.chars.length}`)}
      ${anime ? `<div class="wl-seg" role="radiogroup" aria-label="Voice actors">${[['ja', 'JP'], ['en', 'EN'], ['both', 'BOTH'], ['none', 'NONE']].map(([k, l]) => `<button type="button" role="radio" data-va="${k}" aria-checked="${pick.va === k}">${l}</button>`).join('')}</div><span class="wl-hint">VOICE ACTORS</span>` : ''}
      <label class="wl-f"><span>ADD AS</span><select id="wl-as">${STATUS.map(([k, l]) => `<option value="${k}"${k === 'plan' ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="w-btn w-btn--dark wl-addbtn" data-act="add">ADD TO ${esc(vault.name.toUpperCase())}</button></div>`;
  }
  async function addChosen() {
    if (!chosen) return;
    const { hit, d } = chosen;
    const exists = (await listNotes(vault.id)).find((n) => n.meta?.source?.site === hit.source && String(n.meta.source.id) === String(hit.id));
    if (exists) { toast('Already in your list.'); return open(exists.id); }
    const meta = { ...toMeta(hit.source, hit.id, d, pick), status: $('#wl-as', pickEl).value, score: null, eps: 0 };
    const n = await createNote(vault.id, { title: d.title, meta });
    if (pick.cover && d.cover) {
      try {
        const r = await fetch(d.cover, { referrerPolicy: 'no-referrer' });
        if (r.ok) { const b = await addBlob(n.id, await r.blob(), { kind: 'image', name: 'cover' }); n.meta.cover = b.id; await saveNote(n); }
      } catch { n.meta.coverUrl = d.cover; await saveNote(n); }
    }
    toast(`Added ${d.title}.`);
    chosen = null; pickEl.innerHTML = ''; resEl.innerHTML = ''; $('#wl-q', root).value = '';
    await open(n.id);
  }

  /* ---------- events ---------- */
  $('#wl-search', root).addEventListener('submit', (e) => { e.preventDefault(); find(); });
  $('#wl-sort', root).addEventListener('change', (e) => { sort = e.target.value; renderList(); });
  $('#wl-find', root).addEventListener('input', renderList);
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.id) return open(t.dataset.id);
    if (t.dataset.tab) { tab = t.dataset.tab; return renderList(); }
    if (t.dataset.src) { source = t.dataset.src; renderSources(); hits = []; resEl.innerHTML = ''; pickEl.innerHTML = ''; if ($('#wl-q', root).value.trim()) find(); return; }
    if (t.dataset.hit !== undefined) return choose(+t.dataset.hit);
    if (t.dataset.pk) { pick[t.dataset.pk] = !pick[t.dataset.pk]; return renderPick(); }
    if (t.dataset.va) { pick.va = t.dataset.va; return renderPick(); }
    if (t.dataset.ep && current) {
      const tot = +current.meta.epsTotal || Infinity;
      const v = Math.max(0, Math.min(tot, (+current.meta.eps || 0) + +t.dataset.ep));
      const extra = v === tot && statusOf(current) !== 'completed' ? { status: 'completed', finished: current.meta.finished || new Date().toISOString().slice(0, 10) } : {};
      const start = v > 0 && statusOf(current) === 'plan' ? { status: 'watching', started: current.meta.started || new Date().toISOString().slice(0, 10) } : {};
      patch({ eps: v, ...start, ...extra });
      if (extra.status || start.status) return open(current.id);
      $('#wl-eps', detailEl).textContent = `${v} / ${current.meta.epsTotal || '?'}`;
      return;
    }
    if (t.dataset.rw && current) { const v = Math.max(0, (+current.meta.rewatches || 0) + +t.dataset.rw); patch({ rewatches: v }); $('#wl-rw', detailEl).textContent = v; return; }
    if (t.dataset.fav !== undefined && current) {
      const chars = current.meta.chars.map((c, i) => (i === +t.dataset.fav ? { ...c, fav: !c.fav } : c));
      patch({ chars });
      t.textContent = chars[+t.dataset.fav].fav ? '★' : '☆'; t.setAttribute('aria-pressed', !!chars[+t.dataset.fav].fav);
      return;
    }
    switch (t.dataset.act) {
      case 'lookup': $('#wl-q', root).focus(); $('#wl-look', root).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
      case 'add': return addChosen();
      case 'blank': {
        const n = await createNote(vault.id, { title: $('#wl-q', root).value.trim(), meta: { kind: 'watch', status: 'plan', score: null, eps: 0, format: movies ? 'MOVIE' : 'TV' } });
        resEl.innerHTML = '';
        return open(n.id);
      }
      case 'unscore': if (current) { patch({ score: null }); return open(current.id); } return;
      case 'closeentry': await save.flush(); current = null; setNoteHash(vault.id, null); renderBlank(); return renderList();
      case 'del': {
        if (!current || !confirm(`Delete "${current.title || 'UNTITLED'}" from ${vault.name}?`)) return;
        const id = current.id; await save.flush(); current = null; await deleteNote(id); setNoteHash(vault.id, null); renderBlank(); return renderList();
      }
      case 'longnote': {
        if (!current) return;
        await save.flush();
        const ln = current.meta.longNote && await getNote(current.meta.longNote);
        if (ln && !ln.deleted) { location.hash = `#/v/${ln.vaultId}/${ln.id}`; return; }
        const w = await createNote('writing', { title: current.title, html: `<p>On <a href="#/v/${vault.id}/${current.id}">${esc(current.title)}</a>.</p>`, text: `On ${current.title}.` });
        patch({ longNote: w.id }); await save.flush();
        location.hash = `#/v/writing/${w.id}`;
        return;
      }
      case 'sort-score': case 'sort-title': case 'sort-recent': sort = t.dataset.act.slice(5); $('#wl-sort', root).value = sort; return renderList();
      case 'key': return askKey();
      default:
    }
  });

  const onNotes = (e) => { if (!e.detail || e.detail.vaultId === vault.id) renderList(); };
  bus.addEventListener('notes', onNotes);
  renderSources();
  if (noteId) await open(noteId);
  else {
    const first = rankSort(await listNotes(vault.id))[0];
    if (first) await open(first.id); else { renderBlank(); renderList(); }
  }
  return async () => { bus.removeEventListener('notes', onNotes); unwire(); await save.flush(); };
}
