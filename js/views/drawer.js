// Home: the vault drawer, search across every vault, quick note, recent notes.
import {
  listVaults, createNote, createVault, search, bus, holdsNotes, pendingCount,
} from '../store.js';
import { loadCabinet, use3D } from '../cabinet/model.js';
import { esc, $, debounce } from '../ui.js';
import { APP_NAME } from '../app.js';
import { getSync } from '../unf-sync.js';

const POSITIONS = [6, 32, 58, 10, 36, 56, 76, 4, 44, 66, 20, 50];

const noteHref = (n) => `#/v/${encodeURIComponent(n.vaultId)}/${encodeURIComponent(n.id)}`;

export async function render(root) {
  // 3D cabinet home unless reduced motion, no CSS 3D, or animations turned off (plan 1.4).
  const space = await use3D();
  if (space) {
    document.body.dataset.home = 'space';
    document.querySelector('meta[name="theme-color"]').content = '#070912';
  }
  root.innerHTML = `
  <div class="d-page">
    <header class="d-head">
      <div class="d-brand"><b>${esc(APP_NAME)}</b><span class="d-sub" id="d-sub"></span><button class="d-sync" id="d-sync" type="button" data-act="sync"><i></i><span></span></button><span class="d-sub offline-pill">· offline, saving on device</span></div>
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

    ${space ? '<main class="d-cabinet" id="d-cab"></main>' : '<main class="d-drawer" id="d-drawer" aria-label="Vaults"></main>'}

    <section class="d-recent" id="d-recent" aria-label="Recent notes"></section>
  </div>`;

  const results = $('#d-results', root);
  const form = $('#d-form', root);
  const drawer = space ? $('#d-cab', root) : $('#d-drawer', root);
  let cabinet = null;
  if (space) {
    const cabOpts = {
      onNewVault: () => { form.hidden = false; $('#d-name', root).focus(); },
      onSettled: () => document.body.classList.add('cab-ready'),
      // The controls live on the cabinet now: the drawer label opens search, the notepad on the lid makes a quick note,
      // the plate on the side switches sound (handled inside the cabinet).
      onSearch: () => openSearch(),
      onQuickNote: () => quickNote(),
      onSync: () => openSync(),
    };
    // The Blender-rendered cabinet; if its images can't load, the CSS 3D one (plan 1B.5).
    const { mountRenderedCabinet } = await import('../cabinet/rendered.js');
    cabinet = await mountRenderedCabinet(drawer, cabOpts);
    if (!cabinet) {
      const { mountCabinet } = await import('../cabinet/scene.js');
      cabinet = mountCabinet(drawer, cabOpts);
    }
  }

  async function renderDrawer() {
    // Same data the 3D cabinet uses (js/cabinet/model.js); this plain drawer is the fallback home.
    const { vaults, notes, pending, folders: tree } = await loadCabinet();
    if (!root.contains(drawer)) return; // left the drawer meanwhile
    const flat = tree.flatMap((f) => [f, ...f.children]);
    $('#d-sub', root).textContent = `${vaults.length} vaults · ${notes.length} note${notes.length === 1 ? '' : 's'} · saved on device`;
    paintSync(pending);
    $('#d-parent', root).innerHTML = `<option value="">Nothing (its own vault)</option>${vaults.filter((v) => holdsNotes(v) && !v.parent).map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}`;
    if (cabinet) {
      cabinet.update({ folders: tree }); // inner vaults live inside their folder's papers now
    } else {
      const layers = flat.length + 1;
      const marginAt = (i) => (layers > 1 ? (7.5 * (layers - 1 - i)) / (layers - 1) : 0);

      drawer.innerHTML = flat.map((v, i) => {
        const pos = POSITIONS[i % POSITIONS.length];
        const style = `left: min(${pos}%, calc(100% - 210px))`;
        const label = `<span>${esc(v.name)}</span><span class="d-mono">${esc(v.num)}</span>`;
        const tab = v.external
          ? `<a class="d-tab" href="${esc(v.href)}" target="_blank" rel="noopener" style="${style}">${label}</a>`
          : `<a class="d-tab${tree.every((f) => f.id !== v.id) ? ' d-tab--sub' : ''}" href="${esc(v.href)}" style="${style}">${label}</a>`;
        const meta = v.meta;
        const side = pos > 45 ? 'left: 24px' : 'right: 24px';
        return `<div class="d-folder" style="margin-inline:${marginAt(i)}%">${tab}<span class="d-folder-meta" style="${side}">${meta}</span></div>`;
      }).join('') + `
        <div class="d-folder" style="margin-inline:0">
          <button class="d-tab d-tab--new" data-act="newvault" style="left: 4%">+ New vault</button>
        </div>
        <div class="d-front">
          <div class="d-handle" aria-hidden="true"><span style="width:140px"></span><span style="width:132px"></span></div>
          <span class="d-label">pull a tab to open a vault</span>
        </div>`;
    }

    const names = Object.fromEntries(vaults.map((v) => [v.id, v.name]));
    const recent = notes.slice(0, 6);
    $('#d-recent', root).innerHTML = recent.length
      ? `<span class="d-mono" style="color:var(--muted);margin-right:6px">RECENT</span>${recent.map((n) => `<a class="d-chip" href="${noteHref(n)}">${esc(names[n.vaultId] || n.vaultId)} / ${esc(n.title || 'untitled')}</a>`).join('')}`
      : `<span class="d-mono" style="color:var(--muted)">${space ? 'No notes yet. Open a vault, or tap the notepad on the cabinet.' : 'No notes yet. Open a vault, or press Quick note.'}</span>`;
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

  // On the cabinet home, search is a sheet the drawer label opens (and Escape, ✕ or a tap elsewhere closes).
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
  async function quickNote() {
    const n = await createNote('writing');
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
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#d-name', root).value.trim();
    if (!name) return;
    const v = await createVault(name, $('#d-parent', root).value || null);
    location.hash = `#/v/${encodeURIComponent(v.id)}`;
  });

  // Sync: the line next to the title and the tag on the cabinet show the same state; either opens the sheet.
  async function openSync() { (await import('../sync-panel.js')).openSyncPanel(); }
  async function paintSync(pending) {
    const [{ describe }, { syncStatus }, cfg] = await Promise.all([import('../sync-panel.js'), import('../sync-run.js'), getSync()]);
    const el = $('#d-sync', root);
    if (!el) return;
    const d = describe(syncStatus(), pending ?? (await pendingCount()), cfg);
    el.className = `d-sync sy-${d.tone}`;
    $('span', el).textContent = d.text;
    el.setAttribute('aria-label', `${d.text}. Open sync`);
    cabinet?.setSync?.(d);
  }
  const onSyncChange = () => paintSync();
  bus.addEventListener('sync', onSyncChange);
  bus.addEventListener('outbox', onSyncChange);
  window.addEventListener('online', onSyncChange);
  window.addEventListener('offline', onSyncChange);

  const refresh = () => renderDrawer();
  bus.addEventListener('vaults', refresh);
  await renderDrawer();

  return () => {
    cabinet?.destroy();
    delete document.body.dataset.home;
    document.body.classList.remove('cab-ready');
    bus.removeEventListener('vaults', refresh);
    bus.removeEventListener('sync', onSyncChange);
    bus.removeEventListener('outbox', onSyncChange);
    window.removeEventListener('online', onSyncChange);
    window.removeEventListener('offline', onSyncChange);
    document.removeEventListener('click', onDocClick);
  };
}
