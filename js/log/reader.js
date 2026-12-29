// The Log reader (board DL1), shared by the phone (m/log.js, #log) and the laptop (#/life/log). Read-only; locked with Life (the same
// code as the private space). The text lives in Life's data as the 'log' collection, so it reaches the phone through the private sync
// repo and stays on the device for offline reading. Only the laptop can import: pick the vaults-devlog .md files, re-import to update.
import { getSetting, setSetting, addBlob, listBlobs, deleteBlob, blobURL } from '../store.js';
import { loadLife, save } from '../life/data.js';
import * as lies from '../cabinet/lies.js';
import { DOCS, chaptersOf, entriesFrom, diff, roundOf, changelog, waiting, search, readMinutes, canvasLink, mdHtml } from './model.js';
import { MUSIC_NOTE, score } from './music.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const up = (s) => String(s ?? '').toUpperCase();
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const shortDay = (d) => (d ? `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : '');
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'JUST NOW' : m < 60 ? `${m} MIN AGO` : m < 1440 ? `${Math.round(m / 60)} H AGO` : `${Math.round(m / 1440)} DAYS AGO`; };
const MARKS = 'log:marks'; // { [entryId]: 0..1 read position, last: id }
const SIZE = 'log:size';
const MUSIC = 'log:music'; // false = off

/**
 * Mount the reader in root. opts: { phone, head(title, meta) -> html (the phone's title card) or '' after setting the laptop's card }.
 * Returns a cleanup function.
 */
export async function mount(root, { phone = false, head }) {
  let L = await loadLife();
  let marks = (await getSetting(MARKS, null)) || {};
  let size = (await getSetting(SIZE, null)) || 15;
  let view = { at: 'home' }, q = '';
  let musicOn = (await getSetting(MUSIC, null)) !== false;
  const music = score({ cues: () => [...root.querySelectorAll('.lg-book [data-cue]')], urlFor: async (name) => { const b = (await listBlobs(MUSIC_NOTE)).find((x) => x.name === name); return b ? blobURL(b.id) : ''; } });
  music.set(musicOn);
  const list = () => L.log || [];
  const byDoc = (d) => list().filter((e) => e.doc === d).sort((a, b) => a.n - b.n);
  const qa = () => byDoc('qa').slice().reverse(); // newest round first

  function home() {
    const E = list(), rounds = byDoc('qa'), last = rounds[rounds.length - 1], wait = waiting(E), story = chaptersOf(E);
    const updated = E.length ? Math.max(...E.map((e) => e.at || 0)) : 0;
    const link = canvasLink(E);
    const row = (d, sub, chip = '', href = '') => {
      const inner = `<span class="lg-l">${DOCS[d].letter}</span><span class="lg-rt"><b>${DOCS[d].name}</b><small>${esc(sub)}</small></span>${chip}`;
      return href ? `<a class="lg-doc" href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>` : `<button class="lg-doc" type="button" data-doc="${d}"${E.length ? '' : ' disabled'}>${inner}</button>`;
    };
    const lastR = last ? roundOf(last) : null;
    return `${head('THE LOG', `SYSTEM // PRIVATE · ${updated ? `UPDATED ${ago(updated)}` : 'NOTHING IMPORTED YET'}`)}
      <form class="lg-find" data-find><span aria-hidden="true">⌕</span><input name="q" value="${esc(q)}" placeholder="SEARCH EVERY NOTE, ROUND AND CHAPTER" aria-label="Search the log" autocomplete="off"></form>
      ${wait.length ? `<button class="lg-wait" type="button" data-open="${esc(last.id)}"><b>WAITING FOR YOU</b><small>${wait.length} OPEN QUESTION${wait.length === 1 ? '' : 'S'} · ${esc(up(wait.join(' · ')).slice(0, 140))}</small></button>` : ''}
      ${E.length ? '' : `<div class="lg-empty">${phone ? 'NOTHING HERE YET. IMPORT THE LOG ON THE LAPTOP (LIFE › THE LOG); IT ARRIVES WITH THE NEXT LIFE SYNC.' : 'NOTHING HERE YET. IMPORT THE .MD FILES FROM THE VAULTS-DEVLOG FOLDER BELOW.'}</div>`}
      <div class="lg-docs">
        ${row('story', `${story.length} CHAPTER${story.length === 1 ? '' : 'S'}${marks.last?.startsWith('story:') ? ' · RESUMES WHERE YOU STOPPED' : ''}`)}
        ${row('decisions', `CURRENT TRUTH${byDoc('decisions')[0] ? ` · UPDATED ${ago(byDoc('decisions')[0].at)}` : ''}`)}
        ${row('qa', `${rounds.length} ROUNDS${lastR?.date ? ` · LATEST ${shortDay(lastR.date)}` : ''}`, wait.length ? `<span class="lg-chip red">${wait.length} OPEN</span>` : '')}
        ${row('plan', 'BUILD ORDER')}
        ${row('changelog', `${changelog(E).length} THING${changelog(E).length === 1 ? '' : 'S'} BUILT, NEWEST FIRST`)}
        ${link ? row('mockups', 'OPENS THE CANVAS', '<span class="lg-chip">↗</span>', link) : `<div class="lg-doc off"><span class="lg-l">M</span><span class="lg-rt"><b>MOCKUPS</b><small>NO CANVAS LINK IN THE NOTES YET</small></span></div>`}
      </div>
      ${phone ? '' : `<label class="lg-imp"><input type="file" accept=".md,text/markdown,audio/*" multiple data-import hidden><span class="lg-btn pri">IMPORT THE LOG · PICK THE .MD FILES AND SONGS</span></label>
        <div class="lg-k">STORY.MD · DECISIONS.MD · QA-LOG.MD · PLAN.MD · RE-IMPORT TO UPDATE; ONLY WHAT CHANGED IS SENT</div>`}
      <div class="lg-k lg-foot">▣ PRIVATE · LOCKED WITH LIFE · NEVER IN THE PUBLIC CODE · ${phone ? 'READ-ONLY ON THE PHONE' : 'THE PHONE ONLY READS'}</div>`;
  }

  const back = (to, label) => `<button class="lg-btn dash" type="button" data-back="${to}">◂ ${label}</button>`;
  function docList(d) {
    if (d === 'decisions' || d === 'plan') { const e = byDoc(d)[0]; return e ? entry(e.id) : home(); }
    let body = '';
    if (d === 'qa') body = qa().map((e) => { const r = roundOf(e), open = r.blocks.some((b) => b.label === 'STILL OPEN'); return `<button class="lg-item" type="button" data-open="${esc(e.id)}"><b>ROUND ${r.num || e.n} — ${esc(up(r.name))}</b><small>${esc(shortDay(r.date))}${open && e === qa()[0] ? ' · <span class="lg-chip red">OPEN</span>' : ''}</small></button>`; }).join('');
    else if (d === 'story') {
      const item = (e, sub) => `<button class="lg-item" type="button" data-open="${esc(e.id)}"><b>${esc(up(e.title))}</b><small>${sub}${marks[e.id] ? ` · ${Math.round(marks[e.id] * 100)}% READ` : ''}</small></button>`;
      const all = byDoc('story'), intro = all.find((e) => e.n === 0), src = all.find((e) => e.part === 'sources'), ch = chaptersOf(list());
      body = (intro ? item(intro, `INTRO · ${readMinutes(intro.text)} MIN READ`) : '')
        + `<div class="lg-k">CHAPTERS · ${ch.length}</div>` + (ch.map((e, i) => item(e, `CHAPTER ${i + 1} · ${readMinutes(e.text)} MIN READ`)).join('') || '<div class="lg-empty">NO CHAPTERS YET.</div>')
        + (src ? `<div class="lg-k">SOURCES</div>${item(src, 'WHERE EACH IDEA CAME FROM')}` : '');
    }
    else if (d === 'changelog') body = changelog(list()).map((c) => `<div class="lg-item static"><small>ROUND ${c.round}${c.date ? ` · ${shortDay(c.date)}` : ''}${c.note ? ` · ${esc(up(c.note))}` : ''}</small><div class="lg-text">${mdHtml(c.text)}</div></div>`).join('') || '<div class="lg-empty">NOTHING BUILT YET.</div>';
    return `${head(DOCS[d].name, `SYSTEM // ${d === 'qa' ? `${byDoc('qa').length} ROUNDS` : d === 'story' ? `${chaptersOf(list()).length} CHAPTER${chaptersOf(list()).length === 1 ? '' : 'S'}` : 'EACH SECTION'}`)}
      <div class="lg-nav">${back('home', 'THE LOG')}</div><div class="lg-list" style="--lg-size:${size}px">${body}</div>`;
  }

  const tune = (id) => (/\[\[music:/.test(list().find((x) => x.id === id)?.text || '') ? `<button class="lg-btn" type="button" data-music aria-pressed="${musicOn}" aria-label="Music">♪ ${musicOn ? 'ON' : 'OFF'}</button>` : '');
  function entry(id) {
    const e = list().find((x) => x.id === id);
    if (!e) return home();
    const tools = `<div class="lg-tools"><button class="lg-btn" type="button" data-size="-1" aria-label="Smaller text">A−</button><button class="lg-btn" type="button" data-size="1" aria-label="Larger text">A+</button>${tune(id)}<button class="lg-btn" type="button" data-back="search" aria-label="Search">⌕</button><button class="lg-btn" type="button" data-mark>MARK ▸</button></div>`;
    if (e.doc === 'qa') {
      const all = byDoc('qa'), i = all.indexOf(e), r = roundOf(e), prev = all[i - 1], next = all[i + 1];
      const label = (b) => `<div class="lg-blk${b.label === 'STILL OPEN' ? ' open' : ''}">${b.label ? `<div class="lg-k">${b.label}${b.note ? ` · ${esc(up(b.note))}` : ''}</div>` : ''}<div class="lg-text">${mdHtml(b.text)}</div></div>`;
      return `${head('Q&A LOG', `ROUND ${r.num || e.n} OF ${all.length}${r.date ? ` · ${shortDay(r.date)}` : ''}`)}
        <div class="lg-nav">${back('qa', 'ROUNDS')}${prev ? `<button class="lg-btn" type="button" data-open="${esc(prev.id)}">◂ ${roundOf(prev).num || prev.n}</button>` : ''}${next ? `<button class="lg-btn" type="button" data-open="${esc(next.id)}">${roundOf(next).num || next.n} ▸</button>` : ''}</div>
        <article class="lg-read" style="--lg-size:${size}px"><h2 class="lg-h">ROUND ${r.num || e.n} — ${esc(up(r.name))}</h2>${r.blocks.map(label).join('')}</article>${tools}`;
    }
    const pct = marks[e.id] ? Math.round(marks[e.id] * 100) : 0;
    const chN = chaptersOf(list()).indexOf(e) + 1;
    // story order: intro, chapters, sources; ◂ / ▸ move one step, at the top and again at the end of the page
    const all = byDoc('story'), seq = e.doc === 'story' ? [all.find((x) => x.n === 0), ...chaptersOf(list()), all.find((x) => x.part === 'sources')].filter(Boolean) : [];
    const at = seq.indexOf(e), prev = seq[at - 1], next = seq[at + 1];
    const name = (x) => (x.part === 'sources' ? 'SOURCES' : chaptersOf(list()).indexOf(x) >= 0 ? `CHAPTER ${chaptersOf(list()).indexOf(x) + 1}` : 'INTRO');
    const step = (x, dir) => (x ? `<button class="lg-btn" type="button" data-open="${esc(x.id)}">${dir < 0 ? `◂ ${name(x)}` : `${name(x)} ▸`}</button>` : '');
    const end = at >= 0 ? `<div class="lg-nav lg-end">${step(prev, -1)}${next ? step(next, 1) : back('story', 'CHAPTERS')}</div>` : '';
    const sub = e.doc === 'story' ? `${e.part === 'sources' ? 'SOURCES' : chN ? `CHAPTER ${chN}` : 'INTRO'} · ${readMinutes(e.text)} MIN READ${pct ? ` · ${pct}% · RESUMES WHERE YOU STOPPED` : ''}` : `${readMinutes(e.text)} MIN READ`;
    return `${head(DOCS[e.doc].name, `SYSTEM // ${e.doc === 'story' ? esc(up(e.title)) : 'THE CURRENT TRUTH'}`)}
      <div class="lg-nav">${back(e.doc === 'story' ? 'story' : 'home', e.doc === 'story' ? 'CHAPTERS' : 'THE LOG')}${step(prev, -1)}${step(next, 1)}</div>
      <div class="lg-k">${sub}</div><article class="lg-read${e.doc === 'story' ? ' lg-book' : ''}" style="--lg-size:${size}px">${e.doc === 'story' ? `${chN ? `<p class="lg-n">Chapter ${chN}</p>` : ''}<h2 class="lg-h">${esc(e.title.replace(/^Chapter \d+:\s*/i, ''))}</h2>` : ''}<div class="lg-text">${mdHtml(e.text)}</div></article>${end}${tools}`;
  }

  function results() {
    const hits = search(list(), q);
    return `${head('SEARCH', `SYSTEM // ${hits.length} FOUND`)}
      <form class="lg-find" data-find><span aria-hidden="true">⌕</span><input name="q" value="${esc(q)}" placeholder="SEARCH EVERY NOTE, ROUND AND CHAPTER" aria-label="Search the log" autocomplete="off"></form>
      <div class="lg-nav">${back('home', 'THE LOG')}</div>
      <div class="lg-list">${hits.map((h) => `<button class="lg-item" type="button" data-open="${esc(h.id)}"><small>${DOCS[h.doc].name} · ${esc(up(h.title).slice(0, 60))}</small><span class="lg-hit">${esc(h.line)}</span></button>`).join('') || `<div class="lg-empty">${q.trim().length < 2 ? 'TYPE TWO LETTERS OR MORE.' : 'NOTHING MATCHES.'}</div>`}</div>`;
  }

  const locked = () => `${head('THE LOG', 'SYSTEM // PRIVATE · LOCKED')}<div class="lg-empty">▣ THE LOG IS PRIVATE. IT OPENS WITH THE SAME CODE AS LIFE'S PRIVATE SPACE.</div><button class="lg-btn pri" type="button" data-unlock>UNLOCK</button>`;

  // the reading position: the share of paragraphs above the top of the screen, saved as you scroll and with MARK
  const paras = () => [...root.querySelectorAll('.lg-read p, .lg-read li, .lg-read h3, .lg-read h4, .lg-read .lg-blk')];
  const position = () => { const ps = paras(); if (ps.length < 2) return 0; const i = ps.findIndex((p) => p.getBoundingClientRect().bottom > 80); return Math.max(0, i) / ps.length; };
  async function keepPlace(force = false) {
    if (view.at !== 'entry') return;
    const p = position();
    if (!force && Math.abs((marks[view.id] || 0) - p) < 0.02) return;
    marks = { ...marks, [view.id]: p, last: view.id }; await setSetting(MARKS, marks);
  }
  let t = 0;
  const onScroll = () => { clearTimeout(t); t = setTimeout(() => keepPlace(), 700); };

  function paint(resume = false) {
    if (!lies.isOpen()) { root.innerHTML = `<div class="lg">${locked()}</div>`; return; }
    root.innerHTML = `<div class="lg${phone ? ' ph' : ''}">${view.at === 'home' ? home() : view.at === 'doc' ? docList(view.doc) : view.at === 'search' ? results() : entry(view.id)}</div>`;
    if (resume && view.at === 'entry' && marks[view.id]) { const ps = paras(); ps[Math.floor(marks[view.id] * ps.length)]?.scrollIntoView({ block: 'start' }); }
    else document.querySelector('.ui-tc, .ptc')?.scrollIntoView?.({ block: 'start' }); // back to the top, header card included
    music.update();
  }

  async function importFiles(files) {
    const songs = [...files].filter((f) => /\.(mp3|m4a|ogg|opus)$/i.test(f.name)); let songsNew = 0;
    for (const f of songs) {
      const name = f.name.replace(/\.\w+$/, ''), old = (await listBlobs(MUSIC_NOTE)).filter((b) => b.name === name);
      if (old.some((b) => (b.blob?.size ?? b.size) === f.size)) continue; // already here
      await addBlob(MUSIC_NOTE, f, { name, kind: 'audio' }); songsNew++;
      for (const b of old) await deleteBlob(b.id);
    }
    files = [...files].filter((f) => !songs.includes(f));
    if (songs.length && !files.length) { flash(`MUSIC · ${songsNew} NEW OF ${songs.length}`); return; }
    const read = await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() })));
    const next = entriesFrom(read);
    if (!next.length) { flash('NONE OF THOSE FILES ARE PART OF THE LOG (STORY, DECISIONS, QA-LOG, PLAN).'); return; }
    const docs = new Set(next.map((e) => e.doc));
    const kept = list().filter((e) => !docs.has(e.doc)); // a doc not in this import stays as it was
    const old = list().filter((e) => docs.has(e.doc));
    const d = diff(old, next);
    const at = Date.now(), prev = new Map(old.map((e) => [e.id, e]));
    L.log = [...kept, ...next.map((e) => (d.add.includes(e) ? { ...e, at } : { ...e, at: prev.get(e.id)?.at || at }))];
    await save(L, 'log');
    paint();
    flash(`IMPORTED · ${d.add.length} NEW OR CHANGED · ${d.drop.length} REMOVED${songs.length ? ` · ${songsNew} NEW SONGS` : ''} · THE PHONE GETS IT ON THE NEXT SYNC`);
  }
  function flash(msg) { const el = document.createElement('div'); el.className = 'lg-flash'; el.setAttribute('role', 'status'); el.textContent = msg; root.querySelector('.lg')?.prepend(el); setTimeout(() => el.remove(), 5000); }

  const onClick = async (e) => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.unlock !== undefined) { if (await lies.prompt()) paint(); return; }
    if (b.dataset.doc) { view = { at: 'doc', doc: b.dataset.doc }; paint(); }
    else if (b.dataset.open) { await keepPlace(); view = { at: 'entry', id: b.dataset.open }; paint(true); }
    else if (b.dataset.back) { await keepPlace(); view = b.dataset.back === 'home' ? { at: 'home' } : b.dataset.back === 'search' ? { at: 'search' } : { at: 'doc', doc: b.dataset.back }; paint(); if (view.at === 'search') root.querySelector('.lg-find input')?.focus(); }
    else if (b.dataset.music !== undefined) { musicOn = !musicOn; b.textContent = `♪ ${musicOn ? 'ON' : 'OFF'}`; b.setAttribute('aria-pressed', musicOn); music.set(musicOn); await setSetting(MUSIC, musicOn); }
    else if (b.dataset.size) { await keepPlace(); size = Math.max(12, Math.min(24, size + 2 * +b.dataset.size)); await setSetting(SIZE, size); paint(true); }
    else if (b.dataset.mark !== undefined) { await keepPlace(true); flash(`MARKED · ${Math.round((marks[view.id] || 0) * 100)}% · OPENS HERE NEXT TIME`); }
  };
  const onSubmit = (e) => { if (!e.target.matches('[data-find]')) return; e.preventDefault(); q = String(new FormData(e.target).get('q') || ''); view = { at: 'search' }; paint(); };
  const onChange = (e) => { if (e.target.matches('[data-import]') && e.target.files?.length) importFiles(e.target.files).catch((err) => flash(up(err.message))); };
  const onLife = async () => { if (view.at === 'home') { L = await loadLife(); paint(); } }; // a sync brought new text
  root.addEventListener('click', onClick); root.addEventListener('submit', onSubmit); root.addEventListener('change', onChange);
  document.addEventListener('scroll', onScroll, true);
  const { bus } = await import('../store.js'); bus.addEventListener('life', onLife);
  paint();
  return () => { keepPlace(); music.stop(); root.removeEventListener('click', onClick); root.removeEventListener('submit', onSubmit); root.removeEventListener('change', onChange); document.removeEventListener('scroll', onScroll, true); bus.removeEventListener('life', onLife); };
}
