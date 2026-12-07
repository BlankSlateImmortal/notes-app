// Canvas: the first paper of the School folder, a grades dashboard (ported from ~/grades/template.html).
// Courses, terms and GPAs come from the UNF record (js/unf.js), so every number in the School folder agrees; scores and
// assignments come from a grades.json made by canvas_grades.py when one is imported. Kept on this device (IndexedDB 'meta');
// never the outbox, because this site is public. (The Gradebook vault it used to read was removed on 2026-12-01.)
// Pages: #/v/<vault> (home), …/courses, …/assignments, …/months, …/terms, …/course-<id>.
import { getSetting, setSetting } from '../store.js';
import { loadUnf } from '../unf.js';
import { unfToDashboard, isDemoCanvas } from '../unf-dashboard.js';
import { pickFile, toast } from '../ui.js';

const DATA_KEY = 'grades-data';
const LAYOUT_KEY = 'grades-layout';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#64748b');
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

const I = {
  menu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>',
  edit: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  done: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
  book: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/></svg>',
  task: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
  chart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="m5 15 4-4 3 3 6-7"/></svg>',
  cap: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/></svg>',
  vaults: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="12" width="18" height="8" rx="1.5"/><path d="M5 12V8h14v4M7 8V5h10v3"/></svg>',
  upload: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m-4 4 4-4 4 4"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
  trash: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
};

/** Checks an imported file looks like canvas_grades.py output (schema 1). */
function validGrades(d) {
  return d && typeof d === 'object' && d.schema === 1 && Array.isArray(d.courses)
    && Array.isArray(d.snapshots || []) && Array.isArray(d.terms || []);
}

export async function importGrades() {
  const file = await pickFile('.json,application/json');
  if (!file) return false;
  let d;
  try { d = JSON.parse(await file.text()); } catch (e) { toast('That file is not valid JSON.'); return false; }
  if (!validGrades(d)) { toast('That is not a grades.json from canvas_grades.py.'); return false; }
  await setSetting(DATA_KEY, d);
  toast(`Imported ${d.courses.length} course${d.courses.length === 1 ? '' : 's'}. Saved on this device only.`);
  return true;
}

export async function render(root, { vault, noteId }) {
  const base = `#/v/${encodeURIComponent(vault.id)}`;
  const stored = await getSetting(DATA_KEY, null);
  const imported = isDemoCanvas(stored) ? null : stored; // sample data from the old demo button is ignored
  const D = unfToDashboard(await loadUnf(), imported);
  const BOOK = '#/v/unf/edit';
  const TITLE = vault.paperName || vault.name;
  const layout = (await getSetting(LAYOUT_KEY, null)) || { order: null, hidden: [] };
  const [page, arg] = noteId
    ? (noteId.startsWith('course-') ? ['course', noteId.slice(7)] : [noteId, null])
    : ['home', null];

  root.innerHTML = `
  <div class="gr">
    <div class="scrim" data-act="close"></div>
    <aside class="drawer" id="g-drawer"></aside>
    <div class="app">
      <header class="top">
        <div class="bar">
          <button class="iconbtn" id="g-left" aria-label="Menu"></button>
          <div class="title" id="g-title">${esc(TITLE)}</div>
          <button class="iconbtn" id="g-edit" aria-label="Customize tiles" title="Customize tiles"></button>
        </div>
        <label class="search" ${D ? '' : 'hidden'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".75"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <span class="sr-only">Search courses and assignments</span>
          <input id="g-q" type="search" placeholder="Search courses & assignments" autocomplete="off">
        </label>
      </header>
      <div id="g-view"></div>
    </div>
    <nav class="bottom" ${D ? '' : 'hidden'}><div class="in" id="g-tabs"></div></nav>
  </div>`;
  const gr = root.querySelector('.gr');
  const $ = (s) => gr.querySelector(s);
  const menu = (open) => gr.classList.toggle('menu', open);

  async function doImport() {
    menu(false);
    if (!(await importGrades())) return;
    if (location.hash !== base) location.hash = base; // the app re-renders on hashchange
    else render(root, { vault, noteId: null });
  }
  async function loadDemo() {
    try {
      const res = await fetch('data/grades-demo.json');
      const d = await res.json();
      if (!validGrades(d)) throw new Error('bad demo');
      await setSetting(DATA_KEY, { ...d, demo: true });
      toast('Loaded demo grades (fake data). Import your own grades.json to replace them.');
      render(root, { vault, noteId: null });
    } catch (e) { toast('Could not load the demo. It needs a connection the first time.'); }
  }
  async function removeData() {
    menu(false);
    await setSetting(DATA_KEY, null);
    toast('Canvas grades removed from this device. Showing your UNF record.');
    if (location.hash !== base) location.hash = base; else render(root, { vault, noteId: null });
  }

  const drawerLinks = () => `
    <a href="#/"><span>${I.vaults}</span>All vaults</a>
    ${imported ? '' : `<a href="${BOOK}"><span>${I.task}</span>Edit grades (UNF)</a>`}
    <button type="button" data-act="import">${I.upload}${imported ? 'Import new Canvas grades.json' : 'Import Canvas grades.json'}</button>
    ${imported ? `<button type="button" data-act="remove">${I.trash}Remove Canvas grades</button>` : ''}`;

  /* ---------- no data yet ---------- */
  if (!D) {
    $('#g-title').textContent = TITLE;
    $('#g-left').innerHTML = I.menu;
    $('#g-left').onclick = () => menu(true);
    $('#g-edit').style.visibility = 'hidden';
    $('#g-drawer').innerHTML = `<div class="who"><b>${esc(TITLE)}</b><small>No grades imported yet</small></div>${drawerLinks()}`;
    $('#g-view').innerHTML = `
      <div class="hero"><h1>Your grades live here</h1><p>Offline, on this device only</p></div>
      <main class="lift"><section class="tile wide">
        <h3><span>Get started</span></h3>
        <div class="kv"><span>Type your terms and courses in under Edit (Grades, Schedule and Degree Evaluation share them). This dashboard builds itself from them.</span></div>
        <a class="btn" href="${BOOK}" style="background:var(--navy);color:#fff;border-color:var(--navy)">Edit terms and courses</a>
        <div class="kv" style="margin-top:14px"><span>Later, with a Canvas token: run <code>canvas_grades.py</code> on your computer and import <code>out/grades.json</code> here instead.</span></div>
        <button class="btn" type="button" data-act="import">Import Canvas grades.json</button>
        <button class="btn" type="button" data-act="demo">Try it with demo data</button>
        <div class="sub" style="margin-top:12px">Your grades are never uploaded or synced. Vaults is a public site, so they stay in this browser.</div>
      </section></main>`;
    gr.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act;
      if (act === 'import') doImport();
      else if (act === 'demo') loadDemo();
      else if (act === 'close') menu(false);
    });
    return null;
  }

  /* ---------- data ---------- */
  const courses = (D.courses || []).map((c) => ({ ...c, color: safeColor(c.color), url: safeUrl(c.url) }));
  const byId = Object.fromEntries(courses.map((c) => [String(c.id), c]));
  const snaps = D.snapshots || [];
  const terms = D.terms || [];
  const now = new Date();

  const gradeOf = (c) => (c.state === 'completed' ? { s: c.final_score ?? c.score, l: c.final_letter ?? c.letter } : { s: c.score, l: c.letter });
  const pct = (v) => (v == null ? '–' : `${Math.round(v * 10) / 10}%`);
  const fmtGpa = (g) => (g == null ? '–' : Number(g).toFixed(2));
  const monthLbl = (m, long) => { const [y, mo] = m.split('-'); return new Date(+y, +mo - 1, 1).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' }); };
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'No due date');
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const scoreColor = (s) => (s == null ? 'var(--muted)' : s >= 90 ? 'var(--good)' : s >= 80 ? 'var(--accent)' : s >= 70 ? 'var(--warn)' : 'var(--bad)');
  const relDay = (iso) => {
    const d = new Date(iso); const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - a) / 864e5);
    return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff < 7 && diff > 0 ? d.toLocaleDateString(undefined, { weekday: 'long' }) : fmtDate(iso);
  };
  const courseHref = (id) => `${base}/course-${encodeURIComponent(id)}`;

  let current = courses.filter((c) => c.state === 'active');
  const showingPast = !current.length && terms.length;
  if (!current.length && terms.length) { const t = terms.find((x) => x.courses.length); current = t ? t.courses.map((id) => byId[String(id)]).filter(Boolean) : []; }
  const allAssign = courses.flatMap((c) => (c.assignments || []).map((a) => ({ ...a, course: c })));
  const upcoming = current.flatMap((c) => (c.assignments || []).map((a) => ({ ...a, course: c })))
    .filter((a) => a.due_at && new Date(a.due_at) >= now && !a.submitted_at && !a.excused)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const recent = allAssign.filter((a) => a.graded && (a.graded_at || a.submitted_at))
    .sort((a, b) => new Date(b.graded_at || b.submitted_at) - new Date(a.graded_at || a.submitted_at));

  /* ---------- pieces ---------- */
  function courseRow(c) {
    const g = gradeOf(c);
    return `<a class="course" href="${courseHref(c.id)}">
      <span class="swatch" style="background:${c.color}"></span>
      <span class="cinfo"><b>${esc(c.name)}</b><small>${esc(c.code)} · ${esc(c.credits)} cr</small>
        <div class="prog"><i style="width:${Math.max(0, Math.min(100, g.s ?? 0))}%;background:${c.color}"></i></div></span>
      <span class="grade"><b style="color:${scoreColor(g.s)}">${esc(g.l ?? '–')}</b><small>${pct(g.s)}</small></span></a>`;
  }
  function assignRow(a, opts = {}) {
    const badges = (a.missing ? '<span class="badge b-miss">MISSING</span>' : '') + (a.late ? '<span class="badge b-late">LATE</span>' : '') + (a.excused ? '<span class="badge b-ex">EXCUSED</span>' : '');
    const sc = a.excused ? 'EX' : a.graded ? `${+Number(a.score).toFixed(2)}<small>/${esc(a.points ?? '–')}</small>` : `<small>–/${esc(a.points ?? '–')}</small>`;
    const p = a.graded && a.points ? (a.score / a.points) * 100 : null;
    const when = opts.due ? `<span class="badge b-now">${esc(relDay(a.due_at))}</span> ${fmtTime(a.due_at)}` : fmtDate(a.due_at);
    return `<a class="row" href="${courseHref(a.course.id)}">
      <span class="dot" style="background:${a.course.color}"></span>
      <span class="cinfo"><b>${esc(a.name)}${badges}</b><small>${opts.course !== false ? `${esc(a.course.code)} · ` : ''}${when}</small></span>
      <span class="grade"><b style="font-size:16px;color:${scoreColor(p)}">${sc}</b>${p != null ? `<small>${pct(p)}</small>` : ''}</span></a>`;
  }
  function lineChart(points, h = 160) {
    const pts = points.filter((p) => p.v != null);
    if (!pts.length) return '<div class="empty">No monthly snapshots yet. Run the script once a month to fill this in.</div>';
    const W = 330; const H = h; const pl = 30; const pr = 12; const pt = 14; const pb = 24;
    const vs = pts.map((p) => p.v);
    let lo = Math.max(0, Math.floor((Math.min(...vs) - 0.15) * 4) / 4); const hi = Math.min(4, Math.ceil((Math.max(...vs) + 0.15) * 4) / 4);
    if (hi - lo < 0.5) lo = Math.max(0, hi - 0.5);
    const x = (i) => (pts.length === 1 ? (pl + W - pr) / 2 : pl + (i * (W - pl - pr)) / (pts.length - 1));
    const y = (v) => pt + ((hi - v) * (H - pt - pb)) / (hi - lo);
    let g = '';
    const step = (hi - lo) > 1 ? 0.5 : 0.25;
    for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(2)}</text>`;
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    const area = `${line}L${x(pts.length - 1)},${H - pb}L${x(0)},${H - pb}Z`;
    const every = Math.ceil(pts.length / 7);
    const labels = pts.map((p, i) => ((i % every === 0 || i === pts.length - 1) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(p.label)}</text>` : '')).join('');
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === pts.length - 1 ? 4.5 : 3}" fill="${i === pts.length - 1 ? 'var(--accent)' : 'var(--card)'}" stroke="var(--accent)" stroke-width="2"/>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="GPA by month">
      <defs><linearGradient id="g-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b82f6" stop-opacity=".28"/><stop offset="1" stop-color="#3b82f6" stop-opacity="0"/></linearGradient></defs>
      ${g}<path d="${area}" fill="url(#g-area)"/><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}${labels}</svg>`;
  }

  /* ---------- dashboard tiles ---------- */
  const TILES = {
    gpa: { title: 'Est. GPA', half: true, render() {
      const last = snaps[snaps.length - 1]; const prev = snaps[snaps.length - 2];
      if (!last) return '<div class="big">–</div><div class="sub">No snapshots yet</div>';
      const d = prev && last.gpa != null && prev.gpa != null ? last.gpa - prev.gpa : null;
      return `<div class="big">${fmtGpa(last.gpa)}</div><div class="sub">${monthLbl(last.month, true)}${d != null ? (Math.abs(d) < 0.005 ? ' · no change' : ` · <span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}</span>`) : ''}</div>`;
    } },
    official: { title: 'Official GPA', half: true, render() {
      const t = terms.find((x) => x.gpa_official != null);
      const cum = D.official_cumulative_gpa;
      if (cum == null && !t) return `<div class="big">–</div><div class="sub">${imported ? 'Add it in config.json' : `<a href="${BOOK}">Add grades under Edit</a>`}</div>`;
      return cum != null ? `<div class="big">${fmtGpa(cum)}</div><div class="sub">Cumulative${t ? ` · ${esc(t.name)} ${fmtGpa(t.gpa_official)}` : ''}</div>`
        : `<div class="big">${fmtGpa(t.gpa_official)}</div><div class="sub">${esc(t.name)}</div>`;
    } },
    trend: { title: 'GPA by month', link: ['months', 'See all'], render: () => lineChart(snaps.slice(-12).map((s) => ({ label: monthLbl(s.month), v: s.gpa }))) },
    courses: { title: showingPast ? "Last term's courses" : 'My courses', link: ['courses', 'All'], render: () => (current.length ? `<div class="list">${current.map(courseRow).join('')}</div>` : '<div class="empty">No courses found.</div>') },
    upcoming: { title: 'Upcoming', link: ['assignments', 'All'], render: () => (upcoming.length ? `<div class="list">${upcoming.slice(0, 4).map((a) => assignRow(a, { due: true })).join('')}</div>` : '<div class="empty">Nothing due. Nice.</div>') },
    recent: { title: 'Recently graded', render: () => (recent.length ? `<div class="list">${recent.slice(0, 4).map((a) => assignRow(a)).join('')}</div>` : '<div class="empty">No graded work yet.</div>') },
    terms: { title: 'Term history', link: ['terms', 'All'], render: () => (terms.length ? terms.slice(0, 4).map((t) => `<div class="kv"><span>${esc(t.name)}${t.current ? ' <span class="badge b-now">NOW</span>' : ''}</span><b>${fmtGpa(t.gpa_official ?? t.gpa_est)}</b></div>`).join('') : '<div class="empty">No terms yet.</div>') },
  };
  const DEFAULT_ORDER = ['gpa', 'official', 'trend', 'courses', 'upcoming', 'recent', 'terms'];
  let editing = false;
  let courseTab = 'grades';
  const tileOrder = () => {
    const saved = (layout.order || DEFAULT_ORDER).filter((k) => TILES[k]);
    return saved.concat(DEFAULT_ORDER.filter((k) => !saved.includes(k)));
  };
  const saveLayout = () => setSetting(LAYOUT_KEY, layout);

  /* ---------- pages ---------- */
  function pageHome() {
    const hidden = layout.hidden || [];
    const h = now.getHours(); const hi = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    const tiles = tileOrder().filter((k) => editing || !hidden.includes(k)).map((k) => {
      const t = TILES[k]; const isHidden = hidden.includes(k);
      const ctl = editing ? `<div class="edit"><button data-act="move" data-k="${k}" data-dir="-1" aria-label="Move up">↑</button><button data-act="move" data-k="${k}" data-dir="1" aria-label="Move down">↓</button><button data-act="toggle" data-k="${k}" aria-label="Show or hide">${isHidden ? '＋' : '−'}</button></div>` : '';
      const link = !editing && t.link ? `<a href="${base}/${t.link[0]}">${t.link[1]}</a>` : '';
      return `<section class="tile ${t.half ? '' : 'wide'} ${isHidden ? 'hidden' : ''}">${ctl}<h3><span>${t.title}</span>${link}</h3>${t.render()}</section>`;
    }).join('');
    return `<div class="hero"><h1>${hi}, ${esc(D.student)}</h1><p>${editing ? 'Arrange your tiles, then tap ✓' : `Updated ${new Date(D.generated_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}</p></div>
      <main class="lift"><div class="grid">${tiles}</div></main>`;
  }
  function pageCourses() {
    const groups = terms.filter((t) => t.courses.length).map((t) => `<div class="sectitle">${esc(t.name)} · ${fmtGpa(t.gpa_official ?? t.gpa_est)} GPA</div>
       <section class="tile wide"><div class="list">${t.courses.map((id) => byId[String(id)]).filter(Boolean).map(courseRow).join('')}</div></section>`).join('');
    return `<main>${groups || '<div class="empty" style="padding:20px 4px">No courses yet.</div>'}</main>`;
  }
  function pageCourse(id) {
    const c = byId[id];
    if (!c) return '<main><div class="empty" style="padding:20px 4px">Course not found.</div></main>';
    const g = gradeOf(c);
    const A = (c.assignments || []).map((a) => ({ ...a, course: c }));
    const groups = (c.groups || []).map((gr2) => {
      const items = A.filter((a) => a.group === gr2.id);
      const counted = items.filter((a) => a.graded && !a.excused && !a.omit && a.points);
      const earned = counted.reduce((s, a) => s + a.score, 0); const possible = counted.reduce((s, a) => s + a.points, 0);
      return { ...gr2, items, p: possible ? (earned / possible) * 100 : null, earned, possible };
    });
    const breakdown = groups.length ? groups.map((gr2) => `<div class="kv"><span>${esc(gr2.name)}${c.weighted && gr2.weight ? ` <small style="color:var(--muted)">${esc(gr2.weight)}%</small>` : ''}</span>
        <b style="color:${scoreColor(gr2.p)}">${pct(gr2.p)}</b></div>`).join('') : '<div class="empty">No assignment details saved for this course.</div>';
    let body;
    if (courseTab === 'grades') {
      body = groups.map((gr2) => (gr2.items.length ? `<div class="sectitle">${esc(gr2.name)}${gr2.possible ? ` · ${+gr2.earned.toFixed(1)}/${gr2.possible}` : ''}</div>
        <section class="tile wide"><div class="list">${gr2.items.sort((a, b) => new Date(a.due_at || 0) - new Date(b.due_at || 0)).map((a) => assignRow(a, { course: false })).join('')}</div></section>` : '')).join('');
    } else {
      const hist = snaps.map((s) => ({ s, x: s.courses.find((x) => String(x.id) === String(c.id)) })).filter((o) => o.x);
      body = `<section class="tile wide" style="margin-top:12px"><h3>Score by month</h3>${hist.length ? hist.map((o) => `<div class="kv"><span>${monthLbl(o.s.month, true)}</span><b style="color:${scoreColor(o.x.score)}">${esc(o.x.letter ?? '')} · ${pct(o.x.score)}</b></div>`).join('') : '<div class="empty">No snapshots for this course.</div>'}</section>`;
    }
    return `<main>
      <div class="chead" style="background:linear-gradient(135deg, ${c.color}, ${c.color}cc)">
        <div><small>${esc(c.code)} · ${esc(c.term)}${c.state === 'completed' ? ' · Final' : ''}</small><h2>${esc(c.name)}</h2></div>
        <div class="g"><b>${esc(g.l ?? '–')}</b><small>${pct(g.s)}</small></div></div>
      <section class="tile wide" style="margin-top:12px"><h3>Grade breakdown${c.weighted ? '<span>Weighted</span>' : ''}</h3>${breakdown}</section>
      <div class="seg"><button class="${courseTab === 'grades' ? 'on' : ''}" data-act="tab" data-tab="grades">Assignments</button><button class="${courseTab === 'history' ? 'on' : ''}" data-act="tab" data-tab="history">By month</button></div>
      ${body}
      ${c.url ? `<a class="btn" href="${esc(c.url)}" target="_blank" rel="noopener">Open in Canvas (needs internet)</a>` : ''}
    </main>`;
  }
  function pageAssignments() {
    const past = current.flatMap((c) => (c.assignments || []).map((a) => ({ ...a, course: c })))
      .filter((a) => !(a.due_at && new Date(a.due_at) >= now && !a.submitted_at)).sort((a, b) => new Date(b.due_at || 0) - new Date(a.due_at || 0));
    const missing = past.filter((a) => a.missing);
    return `<main>
      ${missing.length ? `<div class="sectitle">Missing</div><section class="tile wide"><div class="list">${missing.map((a) => assignRow(a)).join('')}</div></section>` : ''}
      <div class="sectitle">Upcoming</div><section class="tile wide">${upcoming.length ? `<div class="list">${upcoming.map((a) => assignRow(a, { due: true })).join('')}</div>` : '<div class="empty">Nothing due.</div>'}</section>
      <div class="sectitle">Past</div><section class="tile wide">${past.length ? `<div class="list">${past.slice(0, 60).map((a) => assignRow(a)).join('')}</div>` : '<div class="empty">Nothing yet.</div>'}</section></main>`;
  }
  function pageMonths() {
    const list = [...snaps].reverse().map((s, i, arr) => {
      const prev = arr[i + 1]; const d = prev && s.gpa != null && prev.gpa != null ? s.gpa - prev.gpa : null;
      return `<section class="tile wide"><h3><span>${monthLbl(s.month, true)}</span></h3>
        <div style="display:flex;align-items:baseline;gap:10px"><div class="big" style="font-size:30px">${fmtGpa(s.gpa)}</div>
        ${d != null ? `<span class="${d >= 0 ? 'up' : 'down'}" style="font-weight:700">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}</span>` : ''}</div>
        <div class="sub">This term's GPA${s.cumulative != null ? ` · overall would be ${fmtGpa(s.cumulative)}` : ''}</div>
        <div class="chips">${s.courses.map((x) => `<span class="chip">${esc(x.code)}<b style="color:${scoreColor(x.score)}">${esc(x.letter ?? '–')}</b> <span style="color:var(--muted)">${pct(x.score)}</span></span>`).join('')}</div></section>`;
    }).join('');
    return `<main><section class="tile wide" style="margin-top:12px"><h3>Estimated GPA trend</h3>${lineChart(snaps.map((s) => ({ label: monthLbl(s.month), v: s.gpa })), 180)}
      <div class="sub">${imported ? 'Estimated from your Canvas grades on the day each snapshot was saved.' : 'This term\'s GPA if it ended that month, from the letters typed under Edit → Prospective grades.'} UNF only posts official GPA at the end of each term.</div></section>
      <div class="stack">${list}</div></main>`;
  }
  function pageTerms() {
    const cum = D.official_cumulative_gpa;
    return `<main>
      ${cum != null ? `<section class="tile wide" style="margin-top:12px"><h3>Cumulative GPA (official)</h3><div class="big">${fmtGpa(cum)}</div></section>` : ''}
      <section class="tile wide" style="margin-top:12px"><h3>GPA by term</h3>${lineChart([...terms].reverse().map((t) => ({ label: t.name.replace(/(\w)\w*\s+(\d{2})(\d{2})/, '$1$3'), v: t.gpa_official ?? t.gpa_est })))}</section>
      <div class="stack">${terms.map((t) => `<section class="tile wide"><h3><span>${esc(t.name)}${t.current ? ' <span class="badge b-now">NOW</span>' : ''}</span></h3>
        <div class="kv"><span>Official GPA</span><b>${fmtGpa(t.gpa_official)}</b></div>
        <div class="kv"><span>Prospective (if the term ended now)</span><b>${fmtGpa(t.gpa_est)}</b></div>
        ${t.credits != null ? `<div class="kv"><span>Credits</span><b>${esc(t.credits)}</b></div>` : ''}
        ${t.courses.length ? `<div class="list" style="margin-top:6px">${t.courses.map((id) => byId[String(id)]).filter(Boolean).map(courseRow).join('')}</div>` : ''}</section>`).join('')}</div></main>`;
  }
  function pageSearch(q) {
    const s = q.toLowerCase();
    const cs = courses.filter((c) => `${c.name} ${c.code} ${c.term}`.toLowerCase().includes(s));
    const as = allAssign.filter((a) => `${a.name} ${a.course.code}`.toLowerCase().includes(s)).slice(0, 40);
    return `<main>
      <div class="sectitle">Courses</div><section class="tile wide">${cs.length ? `<div class="list">${cs.map(courseRow).join('')}</div>` : '<div class="empty">No matching courses.</div>'}</section>
      <div class="sectitle">Assignments</div><section class="tile wide">${as.length ? `<div class="list">${as.map((a) => assignRow(a)).join('')}</div>` : '<div class="empty">No matching assignments.</div>'}</section></main>`;
  }

  /* ---------- shell ---------- */
  const NAV = [['home', '', 'Home', I.home], ['courses', '/courses', 'Courses', I.book], ['assignments', '/assignments', 'To-do', I.task], ['months', '/months', 'Monthly', I.chart], ['terms', '/terms', 'Terms', I.cap]];
  const PAGES = { home: pageHome, courses: pageCourses, assignments: pageAssignments, months: pageMonths, terms: pageTerms };
  const key = page === 'course' || PAGES[page] ? page : 'home';

  function draw() {
    const q = $('#g-q').value.trim();
    const titles = { home: TITLE, courses: 'Courses', assignments: 'To-do', months: 'Monthly GPA', terms: 'Terms', course: (byId[arg] || {}).code || 'Course' };
    $('#g-view').innerHTML = q ? pageSearch(q) : key === 'course' ? pageCourse(arg) : PAGES[key]();
    $('#g-title').textContent = q ? 'Search' : titles[key] || TITLE;
    const sub = key === 'course' && !q;
    $('#g-left').innerHTML = sub ? I.back : I.menu;
    $('#g-left').setAttribute('aria-label', sub ? 'Back' : 'Menu');
    $('#g-left').onclick = sub ? () => (history.length > 1 ? history.back() : (location.hash = base)) : () => menu(true);
    $('#g-edit').style.visibility = key === 'home' && !q ? 'visible' : 'hidden';
    $('#g-edit').innerHTML = editing ? I.done : I.edit;
    const navKey = key === 'course' ? 'courses' : key;
    $('#g-tabs').innerHTML = NAV.map(([k, h, l, ic]) => `<a href="${base}${h}" class="${navKey === k ? 'on' : ''}">${ic}${l}</a>`).join('');
    $('#g-drawer').innerHTML = `<div class="who"><b>${esc(D.student)}</b><small>${current.length} course${current.length === 1 ? '' : 's'} · ${snaps.length} snapshots</small></div>
      ${NAV.map(([k, h, l, ic]) => `<a href="${base}${h}" class="${navKey === k ? 'on' : ''}">${ic}${l}</a>`).join('')}
      ${drawerLinks()}
      <div class="foot">Works offline. Saved on this device; your UNF record also syncs to your private repo. ${imported ? `Data from Canvas, saved ${new Date(D.generated_at).toLocaleString()}.<br>Re-run canvas_grades.py and import again to refresh.` : `From your UNF record, updated ${new Date(D.generated_at).toLocaleString()}.`}</div>`;
  }

  gr.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) { if (e.target.closest('.drawer a')) menu(false); return; }
    const act = t.dataset.act;
    if (act === 'close') menu(false);
    else if (act === 'import') doImport();
    else if (act === 'remove') removeData();
    else if (act === 'tab') { courseTab = t.dataset.tab; draw(); }
    else if (act === 'move') {
      const o = tileOrder(); const i = o.indexOf(t.dataset.k); const j = i + Number(t.dataset.dir);
      if (j < 0 || j >= o.length) return;
      [o[i], o[j]] = [o[j], o[i]]; layout.order = o; saveLayout(); draw();
    } else if (act === 'toggle') {
      const h = layout.hidden || []; const k = t.dataset.k;
      layout.hidden = h.includes(k) ? h.filter((x) => x !== k) : [...h, k]; saveLayout(); draw();
    }
  });
  $('#g-edit').onclick = () => { editing = !editing; draw(); };
  $('#g-q').addEventListener('input', draw);
  draw();
  return null;
}
