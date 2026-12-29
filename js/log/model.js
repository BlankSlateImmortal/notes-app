// The Log (board DL1): the design notes Claude writes after each round (the private vaults-devlog folder), read on the phone and the
// laptop. Pure. The files are split into entries (one per Q&A round, one per story chapter, one per document) so they sync through
// Life's private repo one at a time. Nothing here is ever in the public code: the text only arrives by an import you trigger.

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
export const DOCS = {
  story: { name: 'STORY', letter: 'S' }, decisions: { name: 'DECISIONS', letter: 'D' }, qa: { name: 'Q&A LOG', letter: 'Q' },
  plan: { name: 'PLAN', letter: 'P' }, changelog: { name: 'CHANGELOG', letter: 'C' }, mockups: { name: 'MOCKUPS', letter: 'M' },
};
const FILE_DOC = { 'story.md': 'story', 'decisions.md': 'decisions', 'qa-log.md': 'qa', 'plan.md': 'plan' };

/** Split text at "## " headings: [{ title, text }] (text before the first heading is the intro, title ''). */
function sections(md) {
  const out = []; let cur = { title: '', lines: [] };
  for (const line of String(md).replace(/\r/g, '').split('\n')) {
    if (/^## /.test(line)) { out.push(cur); cur = { title: line.slice(3).trim(), lines: [] }; } else cur.lines.push(line);
  }
  out.push(cur);
  return out.map((s) => ({ title: s.title, text: s.lines.join('\n').trim() })).filter((s) => s.title || s.text);
}

/**
 * Files -> entries. files = [{ name: 'qa-log.md', text }]. Q&A: one entry per "## Round" heading; story: one per chapter heading;
 * decisions and plan: one entry each. Returns [{ id, doc, n, title, text, at }].
 */
export function entriesFrom(files, at = Date.now()) {
  const out = [];
  for (const f of files) {
    const doc = FILE_DOC[String(f.name).split('/').pop()];
    if (!doc) continue;
    if (doc === 'qa' || doc === 'story') {
      const secs = sections(f.text).filter((s) => s.title); // every section: rounds are "Round 25 · date · name" or "2026-12-04, round 1 (name)"
      secs.forEach((s, i) => { const rn = s.title.match(/round\s+(\d+)/i)?.[1]; const src = doc === 'story' && /^sources\b/i.test(s.title); out.push({ id: src ? 'story:sources' : `${doc}:${doc === 'qa' && rn ? rn : `${i + 1}-${slug(s.title)}`}`, doc, n: src ? 999 : i + 1, title: s.title, text: s.text, at, ...(src ? { part: 'sources' } : {}) }); }); // a story's "Sources" section is not a chapter
      const intro = sections(f.text).find((s) => !s.title);
      if (doc === 'story' && intro?.text) out.push({ id: 'story:0-intro', doc, n: 0, title: 'Intro', text: intro.text, at });
    } else {
      out.push({ id: doc, doc, n: 1, title: DOCS[doc].name, text: String(f.text).trim(), at });
    }
  }
  return out;
}

/** A story's chapters: its parts that are neither the intro nor the sources. */
export const chaptersOf = (entries) => entries.filter((e) => e.doc === 'story' && e.n > 0 && e.part !== 'sources').sort((a, b) => a.n - b.n);

/** What changed between the copy on this device and a new import: { add: [entries], drop: [ids] } (same text = nothing to send). */
export function diff(oldList, newList) {
  const old = new Map(oldList.map((e) => [e.id, e]));
  const add = newList.filter((e) => { const o = old.get(e.id); return !o || o.text !== e.text || o.title !== e.title || o.n !== e.n; });
  const ids = new Set(newList.map((e) => e.id));
  return { add, drop: oldList.filter((e) => !ids.has(e.id)).map((e) => e.id) };
}

/** A Q&A round: its number, date and name from "Round 25 · 2026-12-05 · One look", and the labelled lines. */
export function roundOf(e) {
  const t = e.title;
  const old = t.match(/^(\d{4}-\d\d-\d\d),\s*round\s+(\d+)\s*(?:\((.*)\))?/i); // "2026-12-04, round 1 (phone, Epitaph)"
  if (old) return { num: Number(old[2]), date: old[1], name: old[3] || t, blocks: blocksOf(e.text) };
  const [, num = '', rest = ''] = t.match(/Round\s+(\d+)\s*[·:-]?\s*(.*)$/i) || [];
  const parts = rest.split('·').map((x) => x.trim()).filter(Boolean);
  const date = parts.find((p) => /^\d{4}-\d\d-\d\d$/.test(p)) || t.match(/\d{4}-\d\d-\d\d/)?.[0] || '';
  return { num: Number(num) || 0, date, name: parts.filter((p) => p !== date).join(' · ') || t.replace(/^\d{4}-\d\d-\d\d,\s*/, ''), blocks: blocksOf(e.text) };
}
const LABEL = [[/^(user|q|you asked)$/i, 'YOU ASKED'], [/^(a|answer)$/i, 'ANSWER'], [/^(you chose|decided|decision)$/i, 'YOU CHOSE'],
  [/^(built|done|shipped)/i, 'DONE'], [/^(open|still open|next|defaults to review|to review)/i, 'STILL OPEN'], [/^(checked|read|audit)/i, 'CHECKED'], [/^(cause|why)$/i, 'WHY']];
/** Lines like "User: …" or "Built (abc, tag x): …" become labelled blocks; anything else joins the block before it. */
export function blocksOf(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^([A-Za-z][A-Za-z &]{0,24}?)(\s*\([^)]*\))?:\s*(.*)$/);
    const hit = m && LABEL.find(([re]) => re.test(m[1].trim()));
    if (hit) out.push({ label: hit[1], note: (m[2] || '').trim().replace(/^\(|\)$/g, ''), text: m[3] });
    else if (line.trim()) { if (!out.length) out.push({ label: '', note: '', text: '' }); out[out.length - 1].text += `${out[out.length - 1].text ? '\n' : ''}${line}`; }
  }
  return out;
}

/** The changelog: every DONE block of the rounds, newest first: [{ round, date, note, text }]. */
export function changelog(entries) {
  return entries.filter((e) => e.doc === 'qa').map((e) => ({ ...roundOf(e), n: e.n })).sort((a, b) => b.n - a.n)
    .flatMap((r) => r.blocks.filter((b) => b.label === 'DONE').map((b) => ({ round: r.num, date: r.date, note: b.note, text: b.text })));
}

/** WAITING FOR YOU: the STILL OPEN blocks of the newest round. */
export function waiting(entries) {
  const last = entries.filter((e) => e.doc === 'qa').sort((a, b) => b.n - a.n).map(roundOf)[0];
  return last ? last.blocks.filter((b) => b.label === 'STILL OPEN').flatMap((b) => b.text.split('\n').map((l) => l.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean)) : [];
}

/** Search every entry: [{ id, doc, title, line }] with the first matching line. */
export function search(entries, q) {
  const k = String(q || '').trim().toLowerCase();
  if (k.length < 2) return [];
  return entries.flatMap((e) => {
    const line = e.text.split('\n').find((l) => !l.startsWith('[[') && l.toLowerCase().includes(k)) || (e.title.toLowerCase().includes(k) ? e.title : null);
    return line ? [{ id: e.id, doc: e.doc, title: e.title, line: line.trim().slice(0, 160) }] : [];
  }).slice(0, 40);
}

/** Minutes to read, at about 220 words a minute. */
export const readMinutes = (text) => Math.max(1, Math.round(String(text).split(/\s+/).filter(Boolean).length / 220));

/** A link to the design canvas, if the notes carry one (kept out of the public code). */
export const canvasLink = (entries) => entries.map((e) => e.text.match(/https:\/\/claude\.ai\/(?:artifact|public\/artifacts)\/[\w-]+/)?.[0]).find(Boolean) || null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
/** A small Markdown subset to HTML: headings, bullets, quotes, scene breaks (* * *), bold, italics, code, paragraphs. Everything is escaped first. */
export function mdHtml(md) {
  const out = []; let list = null, para = [], quote = null;
  // A quote is an epigraph (its last plain line is the attribution) or a system panel (every line italic, with [values]): blank
  // lines inside a quote become small gaps, so a panel's groups (one lie, one Review section) stay apart.
  const endQuote = () => {
    if (!quote) return;
    const lines = quote, full = lines.filter(Boolean), sys = full.length > 1 && full.every((q) => q.startsWith('*')) && full.some((q) => q.includes('['));
    const lastAt = lines.map(Boolean).lastIndexOf(true), att = !sys && full.length > 1 && !lines[lastAt].startsWith('*') ? lastAt : -1;
    const html = lines.map((q, i) => {
      if (q) return `<p${i === att ? ' class="att"' : ''}>${inline(q)}</p>`;
      const prev = lines.slice(0, i).some(Boolean), next = lines.slice(i + 1).findIndex(Boolean) + i + 1;
      return prev && next > i && next !== att && lines[i - 1] ? '<p class="gap"></p>' : '';
    }).join('');
    out.push(`<blockquote${sys ? ' class="sys"' : ''}>${html}</blockquote>`); quote = null;
  };
  const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join(' ')}</p>`); para = []; } if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; } endQuote(); };
  for (const line of String(md).split('\n')) {
    const q = line.match(/^>\s?(.*)$/);
    if (q) { if (para.length || list) { const keep = quote; quote = null; flush(); quote = keep; } (quote = quote || []).push(q[1].trim()); continue; }
    if (quote) endQuote();
    const cue = line.match(/^\[\[music:\s*([\w-]+)\s*\]\]$/); if (cue) { flush(); out.push(`<span data-cue="${cue[1]}"></span>`); continue; } // music.js
    if (/^[☐☑]/.test(line)) { flush(); out.push(`<p class="tick">${inline(line.trim())}</p>`); continue; }
    if (/^\s*(\*\s*){3,}$/.test(line)) { flush(); out.push('<hr>'); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (h) { flush(); out.push(`<h${Math.min(4, h[1].length + 1)}>${inline(h[2])}</h${Math.min(4, h[1].length + 1)}>`); }
    else if (li) { if (para.length) { out.push(`<p>${para.map(inline).join(' ')}</p>`); para = []; } (list = list || []).push(`<li>${inline(li[1])}</li>`); }
    else if (!line.trim()) flush();
    else { if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; } para.push(line.trim()); }
  }
  flush();
  return out.join('');
}
