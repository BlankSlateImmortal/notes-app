// A Music cabinet (board MU2) and one song (board MU3). Pure: no DOM, so it is easy to test.
//
// A song's stage is meta.stage (IDEA, LYRICS, DEMO, DONE), the same four the studio uses. The song's structure is
// meta.sections (the studio's parts: VERSE, CHORUS, ...). Lyrics live in the note's HTML in the studio's own format: a
// paragraph "[VERSE 1]" in bold starts a part, the lines under it are its lyrics. So the studio and the song page edit
// the same words. meta.written[i] marks part i as WRITTEN; meta.lyrSync is the HTML the song page last wrote, so an edit in
// the studio since then is read back in.
import { cabOf, shelfState, SLOTS, SONG_STAGES } from './cabinets.js';

export const STEPS = [
  { id: 'idea', name: 'IDEA', what: 'HUM / NOTE' }, { id: 'lyrics', name: 'LYRICS', what: 'WRITE IT OUT' },
  { id: 'demo', name: 'DEMO', what: 'RECORD TAKES' }, { id: 'done', name: 'DONE', what: 'TRACKLIST' },
];
export const PARTS = ['INTRO', 'VERSE', 'PRE', 'CHORUS', 'BRIDGE', 'OUTRO'];
const DAY = 864e5;
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const short = (t) => { const d = new Date(t); return `${MON[d.getMonth()]} ${d.getDate()}`; };
export const dur = (s) => { const v = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
export const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} H ${String(m % 60).padStart(2, '0')}` : `${m} MIN`);

export const stageIndex = (note) => Math.max(0, SONG_STAGES.indexOf(note?.meta?.stage || 'idea'));

/** The meta patch that puts a song at stage i (0..3), logged with the time. */
export function movePatch(note, i, now = Date.now()) {
  const to = Math.max(0, Math.min(3, i));
  const meta = { ...(note.meta || {}), stage: SONG_STAGES[to], log: [...(note.meta?.log || []), { s: SONG_STAGES[to], at: now }] };
  if (to === 3) meta.doneAt = now; else delete meta.doneAt;
  return meta;
}

/** The type of a part from its label: "VERSE 2" → VERSE. Unknown labels keep their own name. */
export const typeOf = (label) => String(label || '').toUpperCase().replace(/\s+\d+$/, '').trim() || 'VERSE';
/** Part names as the board writes them: a type used more than once is numbered (VERSE 1, VERSE 2); a single one is not. */
export function names(sections = []) {
  const count = {}, seen = {};
  sections.forEach((t) => { count[t] = (count[t] || 0) + 1; });
  return sections.map((t) => { seen[t] = (seen[t] || 0) + 1; return count[t] > 1 ? `${t} ${seen[t]}` : t; });
}

const unent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const ent = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MARK = /<p[^>]*>\s*(?:<(?:b|strong)[^>]*>)?\s*\[([^\]<]{1,30})\]\s*(?:<\/(?:b|strong)>)?\s*(?:<br\s*\/?>)?\s*<\/p>/gi;
const linesOf = (html) => unent(String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, ''))
  .split('\n').map((l) => l.trim()).filter(Boolean);

/** The studio's lyrics HTML split into parts: { lead: [lines before any label], blocks: [{ label, lines }] }. */
export function parseLyrics(html) {
  const s = String(html || '');
  const blocks = [];
  let last = 0, cur = null, lead = [];
  for (const m of s.matchAll(MARK)) {
    const chunk = s.slice(last, m.index);
    if (cur) cur.lines = linesOf(chunk); else lead = linesOf(chunk);
    cur = { label: m[1].trim().toUpperCase(), lines: [] }; blocks.push(cur);
    last = m.index + m[0].length;
  }
  const rest = s.slice(last);
  if (cur) cur.lines = linesOf(rest); else lead = linesOf(rest);
  return { lead, blocks };
}

/** Write parts back in the studio's format. */
export function lyricsHtml(sections, texts) {
  const N = names(sections);
  return sections.map((_, i) => `<p><b>[${ent(N[i])}]</b></p>${String(texts[i] || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `<p>${ent(l)}</p>`).join('') || '<p><br></p>'}`).join('');
}

/** A song's parts with their lyrics and state: [{ type, name, text, written, state }]. Reads the HTML (studio format). */
export function partsOf(note) {
  const m = note?.meta || {};
  let sections = Array.isArray(m.sections) ? [...m.sections] : [];
  const { lead, blocks } = parseLyrics(note?.html || '');
  let texts;
  if (blocks.length) {
    // the labels in the lyrics are the structure; parts with no label yet (added in the studio) stay, empty, after them
    const typed = blocks.map((b) => typeOf(b.label));
    sections = [...typed, ...sections.slice(typed.length)];
    texts = sections.map((_, i) => (blocks[i] ? blocks[i].lines.join('\n') : ''));
    if (lead.length) texts[0] = [lead.join('\n'), texts[0]].filter(Boolean).join('\n');
  } else {
    texts = sections.map((_, i) => (i === 0 ? lead.join('\n') : ''));
    if (!sections.length && lead.length) { sections = ['VERSE']; texts = [lead.join('\n')]; }
  }
  const written = Array.isArray(m.written) ? m.written : [];
  const N = names(sections);
  return sections.map((type, i) => {
    const text = texts[i] || '';
    const w = !!written[i] && !!text.trim();
    return { type, name: N[i], text, written: w, state: w ? 'written' : text.trim() ? 'writing' : 'empty' };
  });
}

/** The note patch after editing parts: sections, written flags, and the lyrics HTML in the studio's format. */
export function partsPatch(note, parts) {
  const sections = parts.map((p) => p.type);
  const html = lyricsHtml(sections, parts.map((p) => p.text));
  const text = parts.map((p) => p.text).join('\n');
  return { html, text, meta: { ...(note.meta || {}), sections, written: parts.map((p) => !!p.written && !!String(p.text).trim()), lyrSync: html } };
}

export const progressOf = (parts) => ({ written: parts.filter((p) => p.state === 'written').length, total: parts.length });

/** How far along a song is, for the bar over its folder: stage, then parts written (LYRICS) or takes (DEMO). */
export function fillOf(note, takes = 0) {
  const i = stageIndex(note);
  if (i === 3) return 1;
  if (i === 0) return 0.1;
  if (i === 1) { const p = progressOf(partsOf(note)); return 0.25 + 0.25 * (p.total ? p.written / p.total : 0); }
  return 0.5 + 0.25 * Math.min(1, takes / 4) + (note.meta?.best ? 0.1 : 0);
}

/** Which take is best: meta.best (a blob id) if it is still there, else the latest. Takes are oldest first. */
export function bestOf(note, takes) {
  if (!takes.length) return null;
  const i = takes.findIndex((t) => t.id === note?.meta?.best);
  return i >= 0 ? i : takes.length - 1;
}
/** A hummed clip: recorded while the song was still an IDEA (meta.hums), or the voice note a song was made from. */
export const isHum = (note, t, i = -1) => !!t && ((note?.meta?.hums || []).includes(t.id) || (i === 0 && !!note?.meta?.voice));
const hummed = (note, t) => (isHum(note, t, 0) ? 'HUMMED' : '');

/** The line under a folder in the cabinet (board MU2). */
export function lineOf(note, takes = []) {
  const m = note.meta || {}, i = stageIndex(note), parts = partsOf(note), p = progressOf(parts);
  const bits = [m.bpm ? `${m.bpm} BPM` : 'NO BPM YET'];
  if (m.key) bits.push(String(m.key).toUpperCase());
  if (i >= 2 && takes.length) {
    bits.push(`${takes.length} TAKE${takes.length === 1 ? '' : 'S'}`);
    bits.push(`BEST: TAKE ${bestOf(note, takes) + 1}`);
  } else {
    bits.push(p.total ? `${p.written} OF ${p.total} SECTIONS WRITTEN` : parts.some((x) => x.text) ? 'LYRICS STARTED' : 'NO LYRICS');
    if (takes.length) bits.push(`${takes.length} ${hummed(note, takes[0]) ? 'HUMMED ' : ''}${i === 0 ? `CLIP${takes.length === 1 ? '' : 'S'}` : `DEMO${takes.length === 1 ? '' : 'S'}`}`);
  }
  return bits.join(' · ');
}

/** The stage rail of one song (board MU3). */
export function rail(note, takes = []) {
  const at = stageIndex(note), parts = partsOf(note), p = progressOf(parts);
  const when = {}; (note.meta?.log || []).forEach((l) => { when[l.s] = l.at; });
  const first = takes[0];
  return STEPS.map((s, i) => {
    const state = i < at ? 'done' : i === at ? 'now' : 'later';
    let sub;
    if (i === 0) sub = state === 'now' ? (takes.length ? `${takes.length} CLIP${takes.length === 1 ? '' : 'S'}` : 'HUM OR WRITE A LINE') : `${first && hummed(note, first) ? 'HUMMED' : 'STARTED'} ${short(first?.createdAt || when.idea || note.createdAt || 0)}`;
    else if (i === 1) sub = state === 'later' ? 'NOT STARTED' : `${p.written} OF ${p.total} SECTIONS`;
    else if (i === 2) sub = state === 'later' ? 'NOT STARTED' : `${takes.length} TAKE${takes.length === 1 ? '' : 'S'}`;
    else sub = state === 'now' ? `ON THE TRACKLIST · ${short(note.meta?.doneAt || when.done || Date.now())}` : 'JOINS THE TRACKLIST';
    return { ...s, state, sub };
  });
}

/** Minutes of studio time on these songs, from the room timing (focus events in the Music room). */
export function minutesOn(events, ids, from = 0, to = Infinity) {
  const set = new Set(ids);
  return Math.round(events.filter((e) => e.kind === 'focus' && e.room === 'music' && set.has(e.ref) && e.end > from && e.start < to)
    .reduce((a, e) => a + (Math.min(e.end, to) - Math.max(e.start, from)), 0) / 60000);
}

/** The tracklist: done songs in the order you set (`order` = ids), new ones after, oldest done first. */
export function tracklist(done, order = []) {
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...done].sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9 + (a.meta?.doneAt || 0)) - (pos.has(b.id) ? pos.get(b.id) : 1e9 + (b.meta?.doneAt || 0)));
}

/** Board MU2: one cabinet. `takesOf(id)` = that song's audio takes, oldest first. */
export function cabinetView({ cab, notes, events = [], takesOf = () => [], order = [], now = Date.now() }) {
  const live = notes.filter((n) => !n.deleted && (n.meta?.kind || 'song') === 'song' && n.meta?.cabinet && cabOf(n, 'music') === cab.id);
  const open = live.filter((n) => !shelfState(n, 'music')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const done = tracklist(live.filter((n) => shelfState(n, 'music')), order);
  const folders = open.map((n) => { const t = takesOf(n.id); return { id: n.id, title: n.title || 'Untitled', stage: STEPS[stageIndex(n)].name, index: stageIndex(n), fill: fillOf(n, t.length), line: lineOf(n, t) }; });
  const allParts = live.map((n) => progressOf(partsOf(n)));
  const written = allParts.reduce((a, p) => a + p.written, 0), total = allParts.reduce((a, p) => a + p.total, 0);
  const far = [...open].sort((a, b) => stageIndex(b) - stageIndex(a) || (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  return {
    id: cab.id, name: cab.name, used: open.length, free: Math.max(0, SLOTS - open.length), folders,
    done: done.map((n, k) => { const t = takesOf(n.id), b = bestOf(n, t); return { id: n.id, no: String(k + 1).padStart(2, '0'), title: n.title || 'Untitled', bpm: n.meta?.bpm || '', key: n.meta?.key || '', len: b == null ? '' : dur(t[b].duration) }; }),
    far: far ? { id: far.id, title: far.title || 'Untitled', index: stageIndex(far) } : null,
    stats: { min30: minutesOn(events, live.map((n) => n.id), now - 30 * DAY, now), takes: live.reduce((a, n) => a + takesOf(n.id).length, 0), written, total },
  };
}

/** Board MU3: one song's side numbers. */
export function songView({ note, takes = [], events = [], now = Date.now() }) {
  const parts = partsOf(note);
  return { index: stageIndex(note), rail: rail(note, takes), parts, progress: progressOf(parts), minutes: minutesOn(events, [note.id], 0, now), best: bestOf(note, takes),
    words: parts.reduce((a, p) => a + (p.text.match(/\S+/g) || []).length, 0) };
}
