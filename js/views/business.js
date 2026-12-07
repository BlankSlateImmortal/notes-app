// Business vault: each entry is an idea with notes, a three-pillar verdict
// (Money / Want / Time, 2 of 3 yes = go), a plan checklist and links to other
// notes. Grid of cards, a detail page per entry, and a map of the links.
import {
  bus, listNotes, allNotes, createNote, getNote, deleteNote, listVaults, moveNote,
  addBlob, nextName, holdsNotes
} from '../store.js';
import { mountEditor } from '../editor.js';
import { esc, $, fmtShort, pickFile, setNoteHash, toast } from '../ui.js';
import { setCard } from '../shell.js';

const PILLARS = [['money', 'MONEY'], ['want', 'WANT'], ['time', 'TIME']];

function verdict(n) {
  const v = n.meta?.votes || {};
  const vals = PILLARS.map(([k]) => v[k]);
  const yes = vals.filter((x) => x === 'yes').length;
  const set = vals.filter(Boolean).length;
  if (set < 3) return { key: 'pending', label: 'PENDING', text: `${set} / 3 VOTED. VOTE ON EACH PILLAR.`, yes };
  if (yes >= 2) return { key: 'go', label: 'GO', text: yes === 3 ? '3 / 3 YES → GO' : '2 / 3 YES → GO, START SMALL', yes };
  return { key: 'no', label: 'NO', text: `${yes} / 3 YES → NOT NOW`, yes };
}

const steps = (n) => n.meta?.steps || [];
const tagsOf = (n) => [...new Set((n.text || '').match(/#[\w-]+/g) || [])];
const refOf = (n) => `BUS-${String(n.meta?.ref || 0).padStart(2, '0')}`;

export async function render(root, { vault, noteId, part }) {
  root.innerHTML = `
  <div class="b-page">
    <div id="b-view" style="display:contents"></div>
  </div>`;
  const view = $('#b-view', root);
  let mode = 'grid';
  let ed = null;
  let current = null;
  let token = 0; // newest screen request wins

  // plan S12 step 12.2: the header card says where you are and holds the ways out (no Business board yet: the room keeps its sections)
  const bumpCrumb = (count, entry = null) => setCard({
    star: 'business', title: entry ? (entry.title || 'Untitled') : vault.name,
    meta: entry ? `Business / ${refOf(entry)}` : `Business // ${count} entr${count === 1 ? 'y' : 'ies'} · saved on device`,
    actions: entry ? '<a class="dash" href="#/s/business">◂ STAR</a><button type="button" data-act="home">◂ ALL ENTRIES</button>'
      : `<a class="dash" href="#/s/business">◂ STAR</a><button type="button" data-act="map" aria-pressed="${mode === 'map'}">${mode === 'map' ? 'CARDS VIEW' : 'MAP VIEW'}</button><button type="button" class="pri" data-act="new">+ NEW ENTRY</button>`,
  });

  /* ---------- grid + map ---------- */

  async function renderHome() {
    const my = ++token;
    await closeEntry();
    const notes = await listNotes(vault.id);
    if (my !== token || !root.contains(view)) return;
    setNoteHash(vault.id, null);
    bumpCrumb(notes.length);
    const pending = notes.filter((n) => verdict(n).key === 'pending').length;
    const open = notes.reduce((a, n) => a + steps(n).filter((s) => !s.done).length, 0);
    view.innerHTML = `
    <header class="b-header">
      <div class="b-header-main">
        <span class="ui-k">REF: BUS-${new Date().getFullYear()}</span>
        <div class="b-rule"></div>
        <p class="b-tagline">IDEAS · PLANS · NUMBERS</p>
        <p class="ui-k">EACH ENTRY: NOTES, A MONEY / WANT / TIME VERDICT (2 OF 3 YES = GO), A PLAN AND LINKS. + NEW ENTRY AND MAP VIEW ARE UP TOP.</p>
      </div>
      <div class="b-header-side">
        <div class="b-barcode" aria-hidden="true"></div>
        <div class="b-box">
          <div class="b-box-head">THIS WEEK</div>
          <div class="b-box-body"><span>${pending} idea${pending === 1 ? '' : 's'} waiting on a verdict</span><span>${open} plan step${open === 1 ? '' : 's'} open</span></div>
        </div>
      </div>
    </header>
    ${mode === 'map' ? '<section class="b-map" id="b-map" aria-label="Map of links"></section>' : '<main class="b-grid" id="b-grid"></main>'}`;
    if (mode === 'map') renderMap(notes); else renderGrid(notes);
  }

  function renderGrid(notes) {
    const grid = $('#b-grid', view);
    const log = `
      <article class="b-card">
        <div class="b-card-top"><span>LOG</span><span>${notes.length} ENTRIES</span></div>
        <div class="b-dots">
          <h2 class="b-title-box" style="margin:0">IDEA LOG</h2>
          ${notes.length ? `<ul class="b-log">${notes.map((n) => {
            const v = verdict(n);
            return `<li><button data-id="${n.id}"><span>${esc(n.title || 'Untitled')}</span><span class="b-status b-status--${v.key}">${v.label}</span></button></li>`;
          }).join('')}</ul>` : '<p class="b-empty" style="background:var(--paper);padding:8px">No entries yet. Press NEW ENTRY.</p>'}
        </div>
      </article>`;
    grid.innerHTML = log + notes.map((n) => {
      const v = verdict(n);
      const st = steps(n);
      const done = st.filter((s) => s.done).length;
      const votes = n.meta?.votes || {};
      const tags = tagsOf(n);
      return `
      <button class="b-card" data-id="${n.id}">
        <span class="b-card-top"><span>${refOf(n)}</span><span class="b-status b-status--${v.key}">${v.label}</span></span>
        <span class="b-dots">
          <span class="b-title-box">${esc((n.title || 'Untitled').toUpperCase())}</span>
          ${n.text ? `<span class="b-preview">${esc(n.text.slice(0, 220))}</span>` : ''}
          <span class="b-mini-votes">${PILLARS.map(([k, l]) => `<span class="${votes[k] === 'yes' ? 'yes' : ''}">${l[0]}${votes[k] === 'yes' ? '✓' : votes[k] === 'no' ? '✗' : '·'}</span>`).join('')}</span>
        </span>
        <span class="b-card-foot"><span>${st.length ? `${done} / ${st.length} done` : 'no plan yet'}</span><span>${esc(tags.join('  ')) || fmtShort(n.updatedAt)}</span></span>
      </button>`;
    }).join('');
  }

  async function renderMap(notes) {
    const mapEl = $('#b-map', view);
    const all = await allNotes();
    const byId = Object.fromEntries(all.map((n) => [n.id, n]));
    const vaults = Object.fromEntries((await listVaults()).map((v) => [v.id, v.name]));
    const nodes = notes.map((n) => ({ n, main: true }));
    const extra = new Map();
    notes.forEach((n) => (n.meta?.links || []).forEach((id) => {
      if (byId[id] && byId[id].vaultId !== vault.id && !extra.has(id)) extra.set(id, { n: byId[id], main: false });
    }));
    nodes.push(...extra.values());
    if (!nodes.length) { mapEl.innerHTML = '<div class="b-map-canvas"><p class="b-empty" style="padding:20px">No entries to map yet.</p></div>'; return; }
    const pos = new Map();
    const inner = nodes.filter((x) => x.main);
    const outer = nodes.filter((x) => !x.main);
    inner.forEach((x, i) => {
      const a = (i / inner.length) * Math.PI * 2 - Math.PI / 2;
      const r = inner.length === 1 ? 0 : 24;
      pos.set(x.n.id, [50 + Math.cos(a) * r, 50 + Math.sin(a) * r * 1.3]);
    });
    outer.forEach((x, i) => {
      const a = (i / outer.length) * Math.PI * 2 - Math.PI / 4;
      pos.set(x.n.id, [50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40]);
    });
    const edges = [];
    notes.forEach((n) => (n.meta?.links || []).forEach((id) => { if (pos.has(id)) edges.push([n.id, id]); }));
    mapEl.innerHTML = `
      <div class="b-card-top"><span>MAP</span><span>${edges.length} LINK${edges.length === 1 ? '' : 'S'}</span></div>
      <div class="b-map-canvas">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${edges.map(([a, b]) => {
          const [x1, y1] = pos.get(a); const [x2, y2] = pos.get(b);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="1.5" vector-effect="non-scaling-stroke"></line>`;
        }).join('')}</svg>
        ${nodes.map((x) => {
          const [l, t] = pos.get(x.n.id);
          const label = x.main ? (x.n.title || 'Untitled') : `${vaults[x.n.vaultId] || x.n.vaultId} / ${x.n.title || 'Untitled'}`;
          return `<a class="b-node${x.main ? ' b-node--main' : ''}" style="left:${l}%;top:${t}%" href="#/v/${encodeURIComponent(x.n.vaultId)}/${encodeURIComponent(x.n.id)}">¶ ${esc(label)}</a>`;
        }).join('')}
      </div>
      <div class="b-card-foot"><span>Links between notes, even across vaults. Add them inside an entry.</span></div>`;
  }

  /* ---------- one entry ---------- */

  async function openEntry(id) {
    const my = ++token;
    await closeEntry();
    const n = await getNote(id);
    if (!n || n.deleted || n.vaultId !== vault.id) return renderHome();
    const vaults = (await listVaults()).filter((v) => holdsNotes(v) && v.id !== vault.id);
    const count = (await listNotes(vault.id)).length;
    if (my !== token) return;
    bumpCrumb(count, n);
    n.meta = n.meta || {};
    current = n;
    setNoteHash(vault.id, n.id);
    view.innerHTML = `
    <section class="b-detail" aria-label="Entry">
      <div class="b-detail-head">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px">
          <button class="b-link" data-act="home">← ALL ENTRIES</button>
          <span style="display:flex;align-items:center" id="b-ref">${refOf(n)} · <span class="b-status b-status--${verdict(n).key}" style="margin-left:6px" id="b-status">${verdict(n).label}</span></span>
        </div>
        <input class="b-title" value="${esc(n.title)}" placeholder="IDEA NAME" aria-label="Idea name" maxlength="120">
      </div>
      <div class="b-detail-cols">
        <article class="b-card b-editor-card">
          <div class="b-card-top"><span>NOTES</span><span id="b-saved">SAVED</span></div>
          <div class="b-tools" role="toolbar" aria-label="Formatting">
            <button data-cmd="bold" aria-label="Bold">B</button>
            <button data-cmd="italic" aria-label="Italic"><i>I</i></button>
            <button data-cmd="insertUnorderedList">LIST</button>
            <button data-act="img">+IMG</button>
          </div>
          <div class="b-editor" data-placeholder="What is it, who pays, what does it cost? Use #tags."></div>
          <div class="b-card-foot"><span id="b-tags"></span><span>${fmtShort(n.createdAt)}</span></div>
        </article>
        <aside class="b-side">
          <article class="b-card"><div class="b-card-top"><span>VERDICT</span></div><div class="b-dots" id="b-verdict"></div><div class="b-card-foot"><span>Tap a pillar: yes → no → not voted.</span></div></article>
          <article class="b-card"><div class="b-card-top"><span>PLAN</span><span id="b-plan-count"></span></div><div class="b-dots" id="b-plan"></div></article>
          <article class="b-card"><div class="b-card-top"><span>LINKS</span></div><div class="b-dots" id="b-links"></div></article>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <label class="sr-only" for="b-move">Move to vault</label>
            <select class="b-select" id="b-move" style="min-height:44px"><option value="">MOVE TO…</option>${vaults.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select>
            <button class="b-btn" data-act="del">DELETE</button>
          </div>
        </aside>
      </div>
    </section>`;
    ed = mountEditor($('.b-editor', view), n, {
      onStatus: (s) => { const el = $('#b-saved', view); if (el) el.textContent = s; },
      onChange: () => { const el = $('#b-tags', view); if (el) el.textContent = tagsOf(current).join('  ') || 'NO TAGS'; },
    });
    $('#b-tags', view).textContent = tagsOf(n).join('  ') || 'NO TAGS';
    $('.b-title', view).addEventListener('input', (e) => ed.patch({ title: e.target.value }));
    import('../stars/project.js').then((m) => { if (current === n) return m.mountProjectBar(view.querySelector('.b-detail-head'), 'business', n, (f) => patchMeta(f)); }).catch(() => {}); // its orbit and its cabinet
    $('#b-move', view).addEventListener('change', async (e) => {
      const to = e.target.value; if (!to) return;
      const nid = current.id, title = current.title;
      await closeEntry();
      await moveNote(nid, to);
      location.hash = `#/v/${to}/${nid}`;
      import('../cutscene/cargo.js').then((m) => m.moved(title, to)).catch(() => {}); // 11.1: the cargo box (the move is already saved)
    });
    if (!n.title) $('.b-title', view).focus();
    renderVerdict();
    renderPlan();
    renderLinks();
  }

  async function closeEntry() {
    if (ed) { await ed.flush(); ed.destroy(); }
    ed = null;
    current = null;
  }

  const patchMeta = (m) => ed.patch({ meta: { ...current.meta, ...m } });

  function renderVerdict() {
    const votes = current.meta.votes || {};
    const v = verdict(current);
    $('#b-verdict', view).innerHTML = `
      <div class="b-votes">${PILLARS.map(([k, l]) => `<button class="b-vote" data-vote="${k}" aria-label="${l}: ${votes[k] || 'not voted'}"><span>${l}</span><b class="${votes[k] || 'unset'}">${votes[k] ? votes[k].toUpperCase() : '?'}</b></button>`).join('')}</div>
      <span class="b-result">${v.text}</span>`;
    const st = $('#b-status', view);
    st.className = `b-status b-status--${v.key}`;
    st.textContent = v.label;
  }

  function renderPlan() {
    const st = steps(current);
    $('#b-plan-count', view).textContent = st.length ? `${st.filter((s) => s.done).length} / ${st.length} DONE` : '';
    $('#b-plan', view).innerHTML = `
      ${st.map((s, i) => `<label class="b-step${s.done ? ' done' : ''}"><input type="checkbox" data-step="${i}" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span><button class="b-x" data-unstep="${i}" aria-label="Remove step">X</button></label>`).join('')}
      <form class="b-add" id="b-step-form"><label class="sr-only" for="b-step-in">New step</label><input id="b-step-in" placeholder="Add a step" maxlength="160"><button class="b-btn" type="submit">ADD</button></form>`;
    $('#b-step-form', view).addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#b-step-in', view);
      const text = input.value.trim();
      if (!text) return;
      patchMeta({ steps: [...steps(current), { text, done: false }] });
      renderPlan();
      $('#b-step-in', view).focus();
    });
  }

  async function renderLinks() {
    const ids = current.meta.links || [];
    const [all, vs] = await Promise.all([allNotes(), listVaults()]);
    const names = Object.fromEntries(vs.map((v) => [v.id, v.name]));
    const byId = Object.fromEntries(all.map((n) => [n.id, n]));
    const linked = ids.map((id) => byId[id]).filter(Boolean);
    const options = all.filter((n) => n.id !== current.id && !ids.includes(n.id));
    $('#b-links', view).innerHTML = `
      ${linked.length ? `<div class="b-chiplist">${linked.map((n) => `<span class="b-chip"><a href="#/v/${encodeURIComponent(n.vaultId)}/${encodeURIComponent(n.id)}">¶ ${esc(names[n.vaultId] || '')} / ${esc(n.title || 'Untitled')}</a><button class="b-x" data-unlink="${n.id}" aria-label="Remove link">X</button></span>`).join('')}</div>` : '<p class="b-empty" style="background:var(--paper);padding:6px 8px">No links yet.</p>'}
      <div class="b-add"><label class="sr-only" for="b-link-sel">Link a note</label><select class="b-select" id="b-link-sel"><option value="">LINK A NOTE…</option>${options.map((n) => `<option value="${n.id}">${esc(names[n.vaultId] || '')} / ${esc(n.title || 'Untitled')}</option>`).join('')}</select></div>`;
    $('#b-link-sel', view).addEventListener('change', (e) => {
      if (!e.target.value) return;
      patchMeta({ links: [...ids, e.target.value] });
      renderLinks();
    });
  }

  /* ---------- events ---------- */

  root.addEventListener('mousedown', (e) => { if (e.target.closest('.b-tools button')) e.preventDefault(); });
  root.addEventListener('change', (e) => {
    const i = e.target.dataset.step;
    if (i === undefined || !current) return;
    const st = steps(current).map((s, j) => (j === +i ? { ...s, done: e.target.checked } : s));
    patchMeta({ steps: st });
    renderPlan();
  });
  root.addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) handle(t, e); });
  async function handle(t, e) {
    if (t.dataset.id) return openEntry(t.dataset.id);
    if (t.dataset.cmd) return ed?.exec(t.dataset.cmd);
    if (t.dataset.vote) {
      const order = { undefined: 'yes', yes: 'no', no: undefined };
      const votes = { ...(current.meta.votes || {}) };
      votes[t.dataset.vote] = order[votes[t.dataset.vote]];
      patchMeta({ votes });
      return renderVerdict();
    }
    if (t.dataset.unstep !== undefined) {
      e.preventDefault();
      patchMeta({ steps: steps(current).filter((_, j) => j !== +t.dataset.unstep) });
      return renderPlan();
    }
    if (t.dataset.unlink) {
      patchMeta({ links: (current.meta.links || []).filter((x) => x !== t.dataset.unlink) });
      return renderLinks();
    }
    switch (t.dataset.act) {
      case 'new': {
        const notes = await listNotes(vault.id);
        const ref = Math.max(0, ...notes.map((n) => n.meta?.ref || 0)) + 1;
        const n = await createNote(vault.id, { meta: { ref, votes: {}, steps: [], links: [] } });
        return openEntry(n.id);
      }
      case 'map': mode = mode === 'map' ? 'grid' : 'map'; return renderHome();
      case 'home': return renderHome();
      case 'img': {
        if (!current) return;
        const id = current.id;
        const f = await pickFile('image/*');
        if (!f || current?.id !== id) return;
        const b = await addBlob(id, f, { kind: 'image', name: await nextName(id, 'image') });
        return ed.insertImage(b.id, b.name);
      }
      case 'del': {
        if (!current) return;
        if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = 'DELETE · SURE?'; return; }
        const id = current.id;
        await closeEntry();
        await deleteNote(id); toast('Deleted.');
        return renderHome();
      }
      default:
    }
  }

  // the header card sits outside the room; its buttons work like the room's own
  const shell = document.getElementById('ui-shell');
  const onShell = (e) => { const b = e.target.closest('button[data-act]'); if (b) handle(b, e); };
  shell?.addEventListener('click', onShell);
  const onNotes = (e) => { if (!current && mode === 'grid' && (!e.detail || e.detail.vaultId === vault.id)) renderHome(); };
  bus.addEventListener('notes', onNotes);

  if (noteId) {
    await openEntry(noteId);
    // the cabinet's folder you came in by (#/v/business/<id>/<part>)
    const to = { plan: '#b-plan', 'money-want-time': '#b-verdict', links: '#b-links' }[part];
    if (to) requestAnimationFrame(() => view.querySelector(to)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    else if (part === 'map') { mode = 'map'; await renderHome(); }
  } else await renderHome();

  return async () => {
    bus.removeEventListener('notes', onNotes);
    shell?.removeEventListener('click', onShell);
    await closeEntry();
  };
}
