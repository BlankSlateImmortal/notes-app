// Home: the sky of stars (js/stars/sky.js), one moon's line-art cabinet at #/m/<star>/<id>, search across every vault (what
// today's intentions leave open), quick note (it lands in the Inbox), recent notes. The plain drawer below is the fallback home
// when motion is off or CSS 3D is missing.
import {
  listVaults, createNote, createVault, search, bus, holdsNotes, pendingCount, markOpened, getNote,
} from '../store.js';
import { loadCabinet, use3D } from '../cabinet/model.js';
import { loadSky, addCustomOrbit } from '../stars/data.js';
import { starById, tagsForNew, inboxFields, KIND, moonHref, itemPage } from '../stars/model.js';
import { esc, $, debounce } from '../ui.js';
import { APP_NAME } from '../app.js';
import { getSync } from '../unf-sync.js';

const POSITIONS = [6, 32, 58, 10, 36, 56, 76, 4, 44, 66, 20, 50];

/** The star #/ opens: the last one you were inside (a star with a page of its own), else YouTube. */
function lastStar() {
  try { const id = localStorage.getItem('sky:last'); if (id && starById(id) && !starById(id).hidden && id !== 'life') return id; } catch { /* private mode */ }
  return 'youtube';
}
const noteHref = (n) => `#/v/${encodeURIComponent(n.vaultId)}/${encodeURIComponent(n.id)}`;

export async function render(root, ctx = {}) {
  // The sky unless reduced motion, no CSS 3D, or animations turned off (plan 1.4): stars at #/ and #/s/<star>, one moon's
  // cabinet at #/m/<star>/<id>. The plain drawer below is the fallback for all of them.
  const space = await use3D();
  if (space) {
    document.body.dataset.home = 'sky';
    document.querySelector('meta[name="theme-color"]').content = '#050505';
  } else if (ctx.star || ctx.moon || ctx.cabinet) {
    history.replaceState(history.state, '', '#/');
  }
  root.innerHTML = `
  <div class="d-page">
    <header class="d-head">
      <div class="d-brand"><b>${esc(APP_NAME)}</b>${space ? '' : '<a class="d-life" href="#/life">LIFE</a>'}<span class="d-sub" id="d-sub"></span><button class="d-sync" id="d-sync" type="button" data-act="sync"><i></i><span></span></button><span class="d-sub offline-pill">· offline, saving on device</span></div>
      <div class="d-actions">
        <label class="d-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg>
          <span class="sr-only">Search all vaults</span>
          <input type="search" id="d-q" placeholder="Search all vaults" autocomplete="off">
        </label>
        ${space ? '<button class="d-btn d-btn--light d-sheet-x" type="button" data-act="closesearch" aria-label="Close search">✕</button>' : '<button class="d-btn" data-act="quick">+ Quick note</button>'}
      </div>
      <div class="d-results" id="d-results" hidden></div>
    </header>

    <form class="d-form" id="d-form" hidden>
      <label>Vault name <input id="d-name" required maxlength="40" placeholder="e.g. Recipes"></label>
      <label>Put it inside <select id="d-parent"></select></label>
      <button class="d-btn" type="submit">Create vault</button>
      <button class="d-btn d-btn--light" type="button" data-act="cancel">Cancel</button>
    </form>

    <form class="d-form d-sheet" id="d-item" hidden>
      <label>Star <select id="di-star"></select></label>
      <label>Orbit <select id="di-orbit"></select></label>
      <label>Title <input id="di-title" maxlength="80" placeholder="e.g. The door gag"></label>
      <button class="d-btn" type="submit">Make it</button>
      <button class="d-btn d-btn--light" type="button" data-act="cancel-item">Cancel</button>
    </form>
    <form class="d-form d-sheet" id="d-orbit" hidden>
      <label>Star <select id="do-star"></select></label>
      <label>Orbit name <input id="do-name" required maxlength="40" placeholder="e.g. Poems"></label>
      <button class="d-btn" type="submit">Add orbit</button>
      <button class="d-btn d-btn--light" type="button" data-act="cancel-orbit">Cancel</button>
    </form>

    ${space ? '<main class="d-cabinet" id="d-cab"></main>' : '<main class="d-drawer" id="d-drawer" aria-label="Vaults"></main>'}

    <section class="d-recent" id="d-recent" aria-label="Recent notes"></section>
  </div>`;

  const results = $('#d-results', root);
  const form = $('#d-form', root);
  const drawer = space ? $('#d-cab', root) : $('#d-drawer', root);
  let sky = null; // the sky or a star's inside
  let lineart = null; // one moon's cabinet at #/m/<star>/<id>
  let mounting = false;
  let latest = null;

  const closeSheets = () => ['#d-item', '#d-orbit', '#d-form'].forEach((s) => { $(s, root).hidden = true; });

  // + ITEM: a new video, story or project on an orbit, made as a note and opened as its cabinet
  async function openItemSheet(starId, orbitId) {
    const data = latest || await loadSky();
    const stars = data.sky.filter((s) => s.tag && s.id !== 'school');
    closeSheets();
    $('#di-star', root).innerHTML = stars.map((s) => `<option value="${s.id}"${s.id === starId ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
    const fill = () => {
      const s = stars.find((x) => x.id === $('#di-star', root).value) || stars[0];
      $('#di-orbit', root).innerHTML = s.orbits.filter((o) => o.kind === KIND.CABINET).map((o) => `<option value="${esc(o.id)}"${o.id === orbitId ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
    };
    $('#di-star', root).onchange = fill; fill();
    $('#d-item', root).hidden = false; $('#di-title', root).focus();
  }
  async function openOrbitSheet(starId) {
    const data = latest || await loadSky();
    const stars = data.sky.filter((s) => s.tag && s.id !== 'school');
    closeSheets();
    $('#do-star', root).innerHTML = stars.map((s) => `<option value="${s.id}"${s.id === starId ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
    $('#d-orbit', root).hidden = false; $('#do-name', root).focus();
  }
  $('#d-item', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = starById($('#di-star', root).value);
    const vaultId = s.vault;
    const meta = { ...tagsForNew(s.id, $('#di-orbit', root).value) };
    if (s.id === 'youtube') meta.stage = 'idea'; else meta.cabinet = true; // a promoted project: it gets a moon and a cabinet
    const n = await createNote(vaultId, { title: $('#di-title', root).value.trim(), meta });
    closeSheets();
    location.hash = itemPage(s.id, n.id);
  });
  $('#d-orbit', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = $('#do-star', root).value, name = await addCustomOrbit(s, $('#do-name', root).value);
    $('#do-name', root).value = '';
    closeSheets();
    if (name) location.hash = `#/s/${s}`;
  });

  const hubOpts = {
    start: ctx.star || (ctx.moon ? ctx.moon.star : null) || lastStar(),
    mode: ctx.moon ? 'sky' : 'system', // #/ opens the last star's own page; the sky is the cutscene between stars
    onSettled: () => document.body.classList.add('cab-ready'),
    onSearch: () => openSearch(),
    onQuickNote: () => quickNote(),
    onTasks: () => import('../stars/tasks.js').then((m) => m.openTasks()),
    onSync: () => openSync(),
    onNewItem: (s, o) => openItemSheet(s, o),
    onNewOrbit: (s) => openOrbitSheet(s),
    onMode: (mode, id) => { // moving inside the sky: keep the address true without remounting
      try { sessionStorage.setItem('sky:cur', id); if (mode === 'system') localStorage.setItem('sky:last', id); } catch { /* private mode */ }
      markOpened(`star:${id}`).catch(() => {});
      history.replaceState(history.state, '', mode === 'system' ? `#/s/${encodeURIComponent(id)}` : '#/');
    },
    // The code was typed (plan 9.1): fly dark into the private space (School + Life's private parts); it closes once you leave
    onUnlock: async () => { const { stealthTo } = await import('../private/stealth.js'); stealthTo('#/private'); },
    // a moon: a room orbit opens its room; an item opens as its cabinet
    onOpenMoon: (star, orbit, moon) => {
      markOpened(`orbit:${star.id}:${orbit.id}`).catch(() => {});
      if (moon.href && moon.external) { window.open(moon.href, '_blank', 'noopener'); return; }
      location.hash = moonHref(star, orbit, moon); // 4.3: a room's item opens in its room; a cabinet's item as its cabinet
    },
  };
  if (space && !ctx.moon) {
    const { mountSky } = await import('../stars/sky.js');
    sky = await mountSky(drawer, hubOpts);
  }

  async function renderDrawer() {
    if (space && !ctx.moon && sky) { // the sky and a star's inside
      const data = latest = await loadSky();
      if (!root.contains(drawer)) return;
      paintSync(data.pending);
      $('#d-parent', root).innerHTML = `<option value="">Nothing (its own vault)</option>${data.vaults.filter((v) => holdsNotes(v) && !v.parent).map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}`;
      const names = Object.fromEntries(data.vaults.map((v) => [v.id, v.name]));
      const shown = data.notes;
      sky.update({ sky: data.sky, page: data.page, recent: shown.slice(0, 4).map((n) => ({ href: noteHref(n), vault: names[n.vaultId] || n.vaultId, title: n.title })) });
      return;
    }
    if (space && ctx.moon) { // a cabinet's line-art drawer: its folders are the items in its four slots (#/m/<star>/cab/<cabinet>)
      if (lineart || mounting) return;
      if (!ctx.moon.cab) { location.replace(itemPage(ctx.moon.star, ctx.moon.id)); return; } // an old one-item address: that item's own page
      mounting = true;
      const data = latest = await loadSky();
      const star = data.sky.find((s) => s.id === ctx.moon.star);
      const { youtubeView, simpleView } = await import('../stars/yt-view.js');
      const today = new Date(); const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const input = { notes: data.page.notes, events: data.page.events, stored: data.page.stored, customOrbits: data.page.custom[ctx.moon.star] || [], today: day, thumbsOf: (n) => (n.meta?.thumbs || []).length };
      const view = star ? (star.id === 'youtube' ? youtubeView(input) : simpleView(star.id, input)) : null;
      const ring = view?.rings.find((r) => r.id === ctx.moon.cab);
      if (!star || !ring) { location.hash = star ? `#/s/${star.id}` : '#/'; return; }
      const STAGE = { idea: 'IDEA', script: 'SCRIPT', film: 'FILM', edit: 'EDIT', ready: 'READY', scheduled: 'SCHEDULED', lyrics: 'LYRICS', demo: 'DEMO' };
      const newOne = star.id === 'youtube' ? `#/v/youtube/cabinet/${encodeURIComponent(ring.id)}` : ['writing', 'music'].includes(star.id) ? `#/v/${star.id}/cabinet/${encodeURIComponent(ring.id)}` : `#/s/${star.id}`;
      const folders = ring.slots.map((x, i) => (x
        ? { id: `${star.id}-${x.id}`, name: x.title, num: `${star.num}.${i + 1}`, href: itemPage(star.id, x.id), meta: `${STAGE[x.stage] || 'IN PROGRESS'}${view.progress?.[x.id] ? ` · ${view.progress[x.id]}` : ''}`, last: x.last, children: [], holdsNotes: true }
        : { id: `${star.id}-slot${i + 1}`, name: `+ NEW ${star.id === 'youtube' ? 'VIDEO' : star.id === 'music' ? 'SONG' : 'ITEM'}`, num: `${star.num}.${i + 1}`, href: newOne, meta: `SLOT ${i + 1} · EMPTY · OPENS THE CABINET PAGE`, status: 'EMPTY', last: 0, children: [], holdsNotes: true }));
      markOpened(`orbit:${star.id}:${ring.id}`).catch(() => {});
      const { mountLineart } = await import('../cabinet/lineart.js');
      lineart = await mountLineart(drawer, {
        cabinet: { id: `m/${star.id}/cab/${ring.id}`, name: ring.name, num: star.num, folders, last: ring.last }, rank: 0,
        onBack: () => { location.hash = `#/s/${star.id}`; },
      });
      if (lineart) document.body.classList.add('cab-ready'); else { history.replaceState(history.state, '', '#/'); location.reload(); }
      return;
    }
    // Same data the old cabinet used (js/cabinet/model.js); this plain drawer is the fallback home.
    const { vaults, notes, pending, folders: tree } = await loadCabinet();
    if (!root.contains(drawer)) return; // left the drawer meanwhile
    const flat = tree.flatMap((f) => [f, ...f.children]);
    $('#d-sub', root).textContent = `${vaults.length} vaults · ${notes.length} note${notes.length === 1 ? '' : 's'} · saved on device`;
    paintSync(pending);
    $('#d-parent', root).innerHTML = `<option value="">Nothing (its own vault)</option>${vaults.filter((v) => holdsNotes(v) && !v.parent).map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}`;
    const layers = flat.length + 1;
    const marginAt = (i) => (layers > 1 ? (7.5 * (layers - 1 - i)) / (layers - 1) : 0);
    drawer.innerHTML = flat.map((v, i) => {
      const pos = POSITIONS[i % POSITIONS.length];
      const style = `left: min(${pos}%, calc(100% - 210px))`;
      const label = `<span>${esc(v.name)}</span><span class="d-mono">${esc(v.num)}</span>`;
      const tab = v.external
        ? `<a class="d-tab" href="${esc(v.href)}" target="_blank" rel="noopener" style="${style}">${label}</a>`
        : `<a class="d-tab${tree.every((f) => f.id !== v.id) ? ' d-tab--sub' : ''}" href="${esc(v.href)}" style="${style}">${label}</a>`;
      const side = pos > 45 ? 'left: 24px' : 'right: 24px';
      return `<div class="d-folder" style="margin-inline:${marginAt(i)}%">${tab}<span class="d-folder-meta" style="${side}">${v.meta}</span></div>`;
    }).join('') + `
      <div class="d-folder" style="margin-inline:0">
        <button class="d-tab d-tab--new" data-act="newvault" style="left: 4%">+ New vault</button>
      </div>
      <div class="d-front">
        <div class="d-handle" aria-hidden="true"><span style="width:140px"></span><span style="width:132px"></span></div>
        <span class="d-label">pull a tab to open a vault</span>
      </div>`;
    const names = Object.fromEntries(vaults.map((v) => [v.id, v.name]));
    const recent = notes.slice(0, 6);
    $('#d-recent', root).innerHTML = recent.length
      ? `<span class="d-mono" style="color:var(--muted);margin-right:6px">RECENT</span>${recent.map((n) => `<a class="d-chip" href="${noteHref(n)}">${esc(names[n.vaultId] || n.vaultId)} / ${esc(n.title || 'untitled')}</a>`).join('')}`
      : '<span class="d-mono" style="color:var(--muted)">No notes yet. Open a vault, or press Quick note.</span>';
  }

  const runSearch = debounce(async (q) => {
    if (!q.trim()) { results.hidden = true; return; }
    const [hits, vaults] = await Promise.all([search(q), listVaults()]);
    const names = Object.fromEntries(vaults.map((v) => [v.id, v.name]));
    const ql = q.trim().toLowerCase();
    results.innerHTML = hits.length
      ? hits.slice(0, 20).map((n) => {
        const i = n.text.toLowerCase().indexOf(ql);
        const snip = i >= 0 ? n.text.slice(Math.max(0, i - 30), i + 60) : n.text.slice(0, 80);
        return `<a class="d-result" href="${noteHref(n)}"><small>${esc(names[n.vaultId] || n.vaultId)}</small><b>${esc(n.title || 'Untitled')}</b><span>${esc(snip)}</span></a>`;
      }).join('')
      : '<p class="d-sub" style="margin:10px 12px">Nothing found.</p>';
    results.hidden = false;
  }, 150);

  // On the sky, search is a sheet the tools bar opens (and Escape, ✕ or a tap elsewhere closes it).
  const page = $('.d-page', root);
  function openSearch() {
    page.classList.add('is-searching');
    requestAnimationFrame(() => $('#d-q', root).focus());
  }
  function closeSearch() {
    if (!page.classList.contains('is-searching')) return;
    page.classList.remove('is-searching');
    $('#d-q', root).value = '';
    results.hidden = true;
  }
  async function quickNote() { // lands in the Inbox
    const n = await createNote('writing', inboxFields());
    location.hash = noteHref(n);
  }
  $('#d-q', root).addEventListener('input', (e) => runSearch(e.target.value));
  $('#d-q', root).addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; results.hidden = true; if (space) { e.stopPropagation(); closeSearch(); } }
    if (e.key === 'Enter') { const first = $('.d-result', results); if (first) location.hash = first.getAttribute('href'); }
  });
  const onDocClick = (e) => {
    if (!e.target.closest('.d-search, .d-results')) results.hidden = true;
    if (space && !e.target.closest('.d-actions, .d-results')) closeSearch();
  };
  document.addEventListener('click', onDocClick);

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'quick') {
      quickNote();
    } else if (t.dataset.act === 'sync') {
      openSync();
    } else if (t.dataset.act === 'closesearch') {
      closeSearch();
    } else if (t.dataset.act === 'newvault') {
      form.hidden = false;
      $('#d-name', root).focus();
    } else if (t.dataset.act === 'cancel') {
      form.hidden = true;
      form.reset();
    } else if (t.dataset.act === 'cancel-item' || t.dataset.act === 'cancel-orbit') {
      closeSheets();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#d-name', root).value.trim();
    if (!name) return;
    const v = await createVault(name, $('#d-parent', root).value || null);
    location.hash = `#/v/${encodeURIComponent(v.id)}`;
  });

  // Sync: the line next to the title and the tag on the sky show the same state; either opens the sheet.
  async function openSync() { (await import('../sync-panel.js')).openSyncPanel(); }
  async function paintSync(pending) {
    const [{ describe }, { syncStatus }, cfg] = await Promise.all([import('../sync-panel.js'), import('../sync-run.js'), getSync()]);
    const el = $('#d-sync', root);
    if (!el) return;
    const d = describe(syncStatus(), pending ?? (await pendingCount()), cfg);
    el.className = `d-sync sy-${d.tone}`;
    $('span', el).textContent = d.text;
    el.setAttribute('aria-label', `${d.text}. Open sync`);
    sky?.setSync?.(d);
    lineart?.setSync?.(d);
  }
  const onSyncChange = () => paintSync();
  bus.addEventListener('sync', onSyncChange);
  bus.addEventListener('outbox', onSyncChange);
  window.addEventListener('online', onSyncChange);
  window.addEventListener('offline', onSyncChange);

  // The plain drawer (no sky): tapping the title 5 times opens the same Lies prompt.
  if (!space) {
    const { prompt, onTaps } = await import('../cabinet/lies.js');
    onTaps($('.d-brand b', root), 5, async () => { if (await prompt()) location.hash = '#/private'; });
  }
  const refresh = () => renderDrawer();
  bus.addEventListener('vaults', refresh);
  bus.addEventListener('notes', refresh);
  bus.addEventListener('events', refresh);
  await renderDrawer();

  return () => {
    sky?.destroy();
    lineart?.destroy();
    delete document.body.dataset.home;
    document.body.classList.remove('cab-ready');
    bus.removeEventListener('vaults', refresh);
    bus.removeEventListener('notes', refresh);
    bus.removeEventListener('events', refresh);
    bus.removeEventListener('sync', onSyncChange);
    bus.removeEventListener('outbox', onSyncChange);
    window.removeEventListener('online', onSyncChange);
    window.removeEventListener('offline', onSyncChange);
    document.removeEventListener('click', onDocClick);
  };
}
