// Home: the vault drawer, search across every vault, quick note, recent notes.
import {
  listVaults, createNote, createVault, search, bus, holdsNotes,
} from '../store.js';
import { loadCabinet, use3D } from '../cabinet/model.js';
import { esc, $, debounce } from '../ui.js';
import { APP_NAME } from '../app.js';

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
      <div class="d-brand"><b>${esc(APP_NAME)}</b><span class="d-sub" id="d-sub"></span><span class="d-sub offline-pill">· offline, saving on device</span></div>
      <div class="d-actions">
        <label class="d-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg>
          <span class="sr-only">Search all vaults</span>
          <input type="search" id="d-q" placeholder="Search all vaults" autocomplete="off">
        </label>
        ${space ? '<button class="d-btn d-btn--light d-mute" id="d-mute" type="button" aria-pressed="false" aria-label="Sound on"><span aria-hidden="true">♪</span> <span id="d-mute-l">Sound</span></button>' : ''}
        <button class="d-btn" data-act="quick">+ Quick note</button>
      </div>
      <div class="d-results" id="d-results" hidden></div>
    </header>

    <form class="d-form" id="d-form" hidden>
      <label>Vault name <input id="d-name" required maxlength="40" placeholder="e.g. Recipes"></label>
      <label>Put it inside <select id="d-parent"></select></label>
      <button class="d-btn" type="submit">Create vault</button>
      <button class="d-btn d-btn--light" type="button" data-act="cancel">Cancel</button>
    </form>

    ${space ? '<main class="d-cabinet" id="d-cab"></main><section class="d-inside" id="d-inside" aria-label="Vaults inside folders"></section>' : '<main class="d-drawer" id="d-drawer" aria-label="Vaults"></main>'}

    <section class="d-recent" id="d-recent" aria-label="Recent notes"></section>
  </div>`;

  const results = $('#d-results', root);
  const form = $('#d-form', root);
  const drawer = space ? $('#d-cab', root) : $('#d-drawer', root);
  let cabinet = null;
  if (space) {
    // 5.2: the mute button. The setting is remembered on this device (store 'sound'); sounds start after the first tap anyway.
    const { isMuted, setMuted, loaded: soundReady } = await import('../cabinet/sound.js');
    await soundReady;
    const mute = $('#d-mute', root);
    const paint = () => {
      const off = isMuted();
      mute.setAttribute('aria-pressed', String(off));
      mute.setAttribute('aria-label', off ? 'Sound off. Turn on' : 'Sound on. Turn off');
      $('#d-mute-l', root).textContent = off ? 'Muted' : 'Sound';
      mute.firstElementChild.textContent = off ? '✕' : '♪';
      mute.classList.toggle('is-off', off);
    };
    paint();
    mute.addEventListener('click', async () => { await setMuted(!isMuted()); paint(); });
    const cabOpts = {
      onNewVault: () => { form.hidden = false; $('#d-name', root).focus(); },
      onSettled: () => document.body.classList.add('cab-ready'),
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
    $('#d-sub', root).textContent = `${vaults.length} vaults · ${notes.length} note${notes.length === 1 ? '' : 's'} · saved on device${pending ? ` · ${pending} changes not yet synced` : ''}`;
    $('#d-parent', root).innerHTML = `<option value="">Nothing (its own vault)</option>${vaults.filter((v) => holdsNotes(v) && !v.parent).map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}`;
    if (cabinet) {
      cabinet.update({ folders: tree });
      // Until the pull-up snippet (plan 3.1) shows what's inside a folder, list sub-vaults here.
      const inside = tree.filter((f) => f.children.length);
      $('#d-inside', root).innerHTML = inside.map((f) => `<span class="d-mono" style="color:var(--muted)">INSIDE ${esc(f.name.toUpperCase())}</span>${f.children.map((c) => `<a class="d-chip" href="${esc(c.href)}">${esc(c.name)} <span class="d-mono" style="opacity:.6;margin-left:6px">${esc(c.num)}</span></a>`).join('')}`).join('<span style="width:12px"></span>');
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

  $('#d-q', root).addEventListener('input', (e) => runSearch(e.target.value));
  $('#d-q', root).addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; results.hidden = true; }
    if (e.key === 'Enter') { const first = $('.d-result', results); if (first) location.hash = first.getAttribute('href'); }
  });
  const onDocClick = (e) => { if (!e.target.closest('.d-search, .d-results')) results.hidden = true; };
  document.addEventListener('click', onDocClick);

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'quick') {
      const n = await createNote('writing');
      location.hash = noteHref(n);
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

  const refresh = () => renderDrawer();
  bus.addEventListener('vaults', refresh);
  await renderDrawer();

  return () => {
    cabinet?.destroy();
    delete document.body.dataset.home;
    document.body.classList.remove('cab-ready');
    bus.removeEventListener('vaults', refresh);
    document.removeEventListener('click', onDocClick);
  };
}
