// A Writing cabinet (board WR2) and one Writing project (board WR3). Pure: no DOM, so it is easy to test.
//
// A project's stage is its four circles (js/stars/cabinets.js: IDEA, DRAFT 1, DRAFT 2, EDIT) plus DONE (meta.done: it leaves the
// ring for the shelf). Moving a stage is always by hand ("nothing advances on its own"): every move is kept in meta.wlog with the
// time and the word count then, so the stage rail can show when each stage was reached.
import { circles, cabOf, shelfState, wordsOf, goalOf, SLOTS } from './cabinets.js';
import { wordsWritten } from '../events.js';

export const STEPS = [
  { id: 'idea', name: 'IDEA', what: 'CARD' }, { id: 'draft1', name: 'DRAFT 1', what: 'GET IT DOWN' }, { id: 'draft2', name: 'DRAFT 2', what: 'MAKE IT WORK' },
  { id: 'edit', name: 'EDIT', what: 'CUT + POLISH' }, { id: 'done', name: 'DONE', what: 'SHELF' },
];
const DAY = 864e5;
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const short = (t) => { const d = new Date(t); return `${MON[d.getMonth()]} ${d.getDate()}`; };
/** "EDITED TODAY" / "EDITED TUE" (this week) / "EDITED 28 NOV". */
export function editedLabel(t, now) {
  if (!t) return '';
  const days = Math.floor((new Date(dayOf(now)) - new Date(dayOf(t))) / DAY);
  if (days <= 0) return 'EDITED TODAY';
  if (days === 1) return 'EDITED YESTERDAY';
  if (days < 7) return `EDITED ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(t).getDay()]}`;
  const d = new Date(t); return `EDITED ${d.getDate()} ${MON[d.getMonth()]}`;
}

/** 0..4: the first circle not done, or 4 when the project is done. All four circles done but not marked = EDIT (3). */
export function stageIndex(note) {
  if (note?.meta?.done) return 4;
  const c = circles(note, 'writing') || [0, 0, 0, 0];
  const i = c.findIndex((v) => v !== 2);
  return i < 0 ? 3 : i;
}

/** The meta patch that puts a project at stage `i` (0..4), logged with the time and its words. */
export function movePatch(note, i, now = Date.now()) {
  const to = Math.max(0, Math.min(4, i));
  const st = { a: to > 0 ? 2 : 1, b: to > 1 ? 2 : to === 1 ? 1 : 0, c: to > 2 ? 2 : to === 2 ? 1 : 0, d: to > 3 ? 2 : to === 3 ? 1 : 0 };
  const meta = { ...(note.meta || {}), st, wlog: [...(note.meta?.wlog || []), { s: STEPS[to].id, at: now, w: wordsOf(note) }] };
  if (to === 4) { meta.done = true; meta.doneAt = now; } else { delete meta.done; delete meta.doneAt; }
  return meta;
}

/** When each stage was last reached: { idea: { at, w }, ... } (the note's creation counts as IDEA). */
export function reached(note) {
  const out = { idea: { at: note.createdAt || 0, w: 0 } };
  (note.meta?.wlog || []).forEach((l) => { out[l.s] = { at: l.at, w: l.w }; });
  return out;
}

/** The stage rail of one project: done / now / later, with a date or the words where the board shows them. */
export function rail(note) {
  const at = stageIndex(note), r = reached(note), words = wordsOf(note), goal = goalOf(note);
  return STEPS.map((s, i) => {
    const state = i < at ? 'done' : i === at ? 'now' : 'later';
    let sub;
    if (state === 'done') sub = r[STEPS[i + 1]?.id] ? `${r[STEPS[i + 1].id].w ? `${r[STEPS[i + 1].id].w.toLocaleString('en-US')} W · ` : ''}${short(r[STEPS[i + 1].id].at)}` : (i === 0 && r.idea.at ? short(r.idea.at) : 'DONE');
    else if (state === 'now') sub = i === 4 ? `ON THE SHELF · ${short(note.meta?.doneAt || Date.now())}` : `${words.toLocaleString('en-US')} / ${goal.toLocaleString('en-US')} WORDS`;
    else sub = i === 4 ? 'MOVES TO THE SHELF' : 'NOT STARTED';
    return { ...s, state, sub };
  });
}

/** The outline: each heading (h1-h3) with the words under it, from the note's HTML. Works on a string, no DOM. */
export function outlineOf(html) {
  const parts = String(html || '').split(/(<h[1-3][^>]*>[\s\S]*?<\/h[1-3]>)/i);
  const out = [];
  const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ');
  const count = (s) => (text(s).match(/\S+/g) || []).length;
  parts.forEach((p) => {
    if (/^<h[1-3]/i.test(p)) out.push({ title: text(p).trim().replace(/\s+/g, ' '), words: 0 });
    else if (out.length) out[out.length - 1].words += count(p);
  });
  return out;
}

/** Minutes of writing time on these notes in a time window, from the room timing (focus events in the Writing room). */
export function minutesOn(events, ids, from, to = Infinity) {
  const set = new Set(ids);
  return Math.round(events.filter((e) => e.kind === 'focus' && e.room === 'writing' && set.has(e.ref) && e.end > from && e.start < to)
    .reduce((a, e) => a + (Math.min(e.end, to) - Math.max(e.start, from)), 0) / 60000);
}
export const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} H ${String(m % 60).padStart(2, '0')}` : `${m} MIN`);

/** Board WR2: one cabinet. `notes` = the writing notes; `yearGoal` = the cabinet's optional number of finished pieces this year. */
export function cabinetView({ cab, notes, events = [], now = Date.now(), yearGoal = 0 }) {
  const live = notes.filter((n) => !n.deleted && n.meta?.cabinet && cabOf(n, 'writing') === cab.id);
  const open = live.filter((n) => !shelfState(n, 'writing')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const shelf = live.filter((n) => shelfState(n, 'writing')).sort((a, b) => (b.meta?.doneAt || b.updatedAt || 0) - (a.meta?.doneAt || a.updatedAt || 0));
  const from = now - 30 * DAY;
  const W = wordsWritten(events, notes);
  const words30 = live.reduce((a, n) => a + Object.entries(W.notes[n.id] || {}).filter(([d]) => Date.parse(`${d}T12:00:00`) >= from).reduce((s, [, w]) => s + w, 0), 0);
  const min30 = minutesOn(events, live.map((n) => n.id), from, now);
  const year = new Date(now).getFullYear();
  const finishedYear = shelf.filter((n) => new Date(n.meta?.doneAt || n.updatedAt || 0).getFullYear() === year).length;
  const folders = open.map((n) => {
    const i = stageIndex(n), w = wordsOf(n), g = Number(n.meta?.goal) > 0 ? Number(n.meta.goal) : 0;
    const bits = [g ? `${w.toLocaleString('en-US')} / ${g.toLocaleString('en-US')} WORDS` : `${w.toLocaleString('en-US')} WORDS`, editedLabel(n.updatedAt, now)];
    if (n.meta?.fromVoice || n.meta?.voice) bits.push('FROM A VOICE NOTE');
    if (!g) bits.push('NO GOAL SET');
    if (n.meta?.canvasId || n.meta?.linkedCanvas) bits.push('LINKED CANVAS');
    return { id: n.id, title: n.title || 'Untitled', stage: STEPS[i].name, index: i, fill: Math.min(1, w / goalOf(n)), line: bits.filter(Boolean).join(' · ') };
  });
  const lead = [...open].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  return {
    id: cab.id, name: cab.name, used: open.length, free: Math.max(0, SLOTS - open.length), folders,
    shelf: shelf.map((n) => ({ id: n.id, title: n.title || 'Untitled', words: wordsOf(n), when: short(n.meta?.doneAt || n.updatedAt || now) })),
    lead: lead ? { id: lead.id, title: lead.title || 'Untitled', index: stageIndex(lead) } : null,
    stats: { words30, min30, wph: min30 >= 30 ? Math.round(words30 / (min30 / 60)) : null, finishedYear, yearGoal: yearGoal > 0 ? yearGoal : 0 },
  };
}

/** Board WR3: one project's side panel numbers. */
export function projectView({ note, events = [], notes = [], now = Date.now() }) {
  const W = wordsWritten(events, notes.length ? notes : [note]);
  const today = dayOf(now);
  const words = wordsOf(note), goal = goalOf(note);
  return {
    index: stageIndex(note), rail: rail(note), words, goal, hasGoal: Number(note.meta?.goal) > 0,
    today: W.notes[note.id]?.[today] || 0, minutes: minutesOn(events, [note.id], 0, now), outline: outlineOf(note.html),
  };
}
