// Skills + stats (board R3). Pure: five skills, each with its own XP and level (the same curve as the daily review's level),
// what raises each one, the last 30 days, and the Blasphemy cards (milestones). Worked out again from the data every time; the only
// thing kept is the day a card was first earned, so a card is never taken back. No penalties: nothing here subtracts.
import { dayOf, wordsWritten, totalsOf } from '../events.js';
import { levelOf } from './score.js';
import * as S from '../stars/stats.js';

export const SKILLS = [
  { id: 'scripting', name: 'Scripting', star: 'youtube' },
  { id: 'editing', name: 'Editing', star: 'youtube' },
  { id: 'posting', name: 'Posting', star: 'youtube' },
  { id: 'writing', name: 'Writing', star: 'writing' },
  { id: 'songwriting', name: 'Songwriting', star: 'music' },
];
/** Rank from the five levels added up: E, then D at 10, C 25, B 50, A 80, S 120. It never drops (levels never drop). */
export const RANKS = [['S', 120], ['A', 80], ['B', 50], ['C', 25], ['D', 10], ['E', 0]];
export const rankOf = (sum) => RANKS.find(([, n]) => sum >= n)[0];

const ORDER = ['idea', 'script', 'film', 'edit', 'ready', 'scheduled', 'posted'];
const SONG = ['idea', 'lyrics', 'demo', 'done'];
const LONG_EDIT = 300; // minutes: an editing day past 5 h earns 50 per extra 20 min
const logOf = (n) => (Array.isArray(n?.meta?.log) ? n.meta.log.slice().sort((a, b) => a.at - b.at) : []);
/** A video's stage at a moment, from its stage log (before the first entry: idea). */
export function stageAt(note, t) {
  let s = 'idea';
  for (const l of logOf(note)) { if (l.at <= t) s = l.s; else break; }
  return s;
}
const skillOfVideoStage = (s) => (s === 'idea' || s === 'script' ? 'scripting' : s === 'film' || s === 'edit' ? 'editing' : s === 'ready' || s === 'scheduled' ? 'posting' : null);
const GOAL_SKILL = { script: 'scripting', edit: 'editing', post: 'posting' };
const wordCount = (n) => String(n?.text || n?.html?.replace(/<[^>]+>/g, ' ') || '').split(/\s+/).filter(Boolean).length;
const addDays = (day, k) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + k); return dayOf(d.getTime()); };
const H = (m) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? `${h} H${r ? ` ${String(r).padStart(2, '0')}` : ''}` : `${r} M`; };

/**
 * Minutes per skill per day. Stopwatch runs count by their goal (or the vault of their ref); focus time counts by room, and on a video
 * by the video's stage at that moment. Focus that overlaps a stopwatch run is not counted twice. `extra` = [{ day, skill, minutes }]
 * (Life: hours logged by hand or by the laptop helper).
 */
export function minutesBySkill({ events = [], notes = {}, extra = [] }) {
  const out = {}; // skill -> day -> minutes
  const put = (k, d, m) => { if (!k || !(m > 0)) return; const s = (out[k] = out[k] || {}); s[d] = (s[d] || 0) + m; };
  const vid = new Map((notes.youtube || []).map((n) => [n.id, n]));
  const inVault = (id) => (vid.has(id) ? 'youtube' : (notes.writing || []).some((n) => n.id === id) ? 'writing' : (notes.music || []).some((n) => n.id === id) ? 'music' : null);
  const sw = events.filter((e) => e.kind === 'stopwatch' && e.end > e.start);
  for (const e of sw) {
    const v = e.ref ? inVault(e.ref) : null;
    const k = GOAL_SKILL[e.goal] || (v === 'writing' ? 'writing' : v === 'music' ? 'songwriting' : v === 'youtube' ? skillOfVideoStage(stageAt(vid.get(e.ref), e.start)) : null);
    put(k, dayOf(e.start), (e.end - e.start) / 60000);
  }
  for (const e of events.filter((x) => x.kind === 'focus' && x.end > x.start)) {
    let ms = e.end - e.start;
    for (const s of sw) ms -= Math.max(0, Math.min(e.end, s.end) - Math.max(e.start, s.start));
    if (ms <= 0) continue;
    const k = e.room === 'writing' ? 'writing' : e.room === 'music' ? 'songwriting' : e.room === 'youtube' && vid.has(e.ref) ? skillOfVideoStage(stageAt(vid.get(e.ref), e.start)) : null;
    put(k, dayOf(e.start), ms / 60000);
  }
  extra.forEach((x) => put(x.skill, x.day, +x.minutes || 0));
  return out;
}

/** Every gain, oldest first: [{ skill, day, xp, why, k, n? }]. k is the kind (time, long, script, ready, ontime, late, words, wdone, lyrics, demo, sdone). */
export function gainsOf({ events = [], notes = {}, extra = [], today = dayOf(Date.now()) }) {
  const g = [];
  const DETAIL = { time: 'Every minute on it earns 1.', long: 'Past 5 H of editing in one day earns 50 per extra 20 min.', script: 'A video moving past SCRIPT earns 80, once.', ready: 'A video reaching READY earns 100, once.',
    ontime: 'Out by its goes-live date earns 150 (scheduled counts).', late: 'Out after its date still earns 75.', words: 'Every 10 new words earn 1. Deleting never subtracts.', wdone: 'Finishing a project earns 300.',
    lyrics: 'A song reaching LYRICS earns 40.', demo: 'A song reaching DEMO earns 80.', sdone: 'Finishing a song earns 250.' };
  const add = (skill, day, xp, why, k, n) => { if (xp > 0 && day && day <= today) g.push({ skill, day, xp: Math.round(xp), why, detail: DETAIL[k], k, ...(n != null ? { n } : {}) }); };
  const mins = minutesBySkill({ events, notes, extra });
  for (const [skill, days] of Object.entries(mins)) {
    for (const [d, m] of Object.entries(days)) {
      if (m >= 1) add(skill, d, m, `${H(m)} of ${SKILLS.find((s) => s.id === skill).name.toLowerCase()}`, 'time', Math.round(m));
      if (skill === 'editing' && m > LONG_EDIT) add(skill, d, 50 * Math.floor((m - LONG_EDIT) / 20), `Long edit day: ${H(m)}`, 'long', Math.round(m));
    }
  }
  for (const n of notes.youtube || []) { // stages reached, the first time only, moving forward only
    const t = n.title || 'Untitled'; let top = 0, out = false, scripted = false;
    for (const l of logOf(n)) {
      const r = ORDER.indexOf(l.s); if (r <= top) continue; top = r;
      const d = dayOf(l.at);
      if (r >= 2 && !scripted) { scripted = true; add('scripting', d, 80, `Script done: ${t}`, 'script'); }
      if (l.s === 'ready') add('editing', d, 100, `${t} reached READY`, 'ready');
      if ((l.s === 'scheduled' || l.s === 'posted') && !out) {
        out = true; const due = n.meta?.postDate; const onTime = !due || d <= due;
        add('posting', d, onTime ? 150 : 75, onTime ? `${t}: out on time` : `${t}: out a little late (still counts)`, onTime ? 'ontime' : 'late');
      }
    }
  }
  const ww = wordsWritten(events, notes.writing || []);
  Object.entries(ww.days).forEach(([d, w]) => add('writing', d, w / 10, `${w.toLocaleString('en-US')} words written`, 'words', w));
  (notes.writing || []).filter((n) => n.meta?.done).forEach((n) => add('writing', dayOf(n.meta.doneAt || n.updatedAt || 0), 300, `Finished: ${n.title || 'Untitled'}`, 'wdone'));
  for (const n of notes.music || []) {
    const t = n.title || 'Untitled'; const log = logOf(n);
    const reached = (s) => log.find((l) => l.s === s)?.at ?? (SONG.indexOf(n.meta?.stage) >= SONG.indexOf(s) ? n.updatedAt || 0 : null);
    [['lyrics', 40, 'lyrics'], ['demo', 80, 'demo'], ['done', 250, 'sdone']].forEach(([s, xp, k]) => { const at = reached(s); if (at != null) add('songwriting', dayOf(at), xp, `${t}: ${s === 'done' ? 'finished' : `reached ${s.toUpperCase()}`}`, k); });
  }
  return g.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** What raises each skill, over the last 30 days: [{ label, value, target, dots (0-10) }]. */
function raisersOf(skill, gains, mins, since) {
  const recent = gains.filter((x) => x.skill === skill && x.day >= since);
  const c = (k) => recent.filter((x) => x.k === k).length;
  const days = Object.entries(mins[skill] || {}).filter(([d]) => d >= since);
  const hours = days.reduce((a, [, m]) => a + m, 0) / 60;
  const longDays = (m) => days.filter(([, x]) => x >= m).length;
  const R = {
    scripting: [['HOURS SCRIPTING', hours, 30], ['SCRIPTS FINISHED', c('script'), 8], ['DAYS WITH SCRIPT TIME', days.length, 20], ['LONG SESSIONS (2 H+)', longDays(120), 8]],
    editing: [['HOURS IN THE EDITOR', hours, 40], ['VIDEOS REACHING READY', c('ready'), 8], ['ON-TIME SENDS', gains.filter((x) => x.k === 'ontime' && x.day >= since).length, 8], ['LONG SESSIONS (5 H+)', longDays(300), 4]],
    posting: [['VIDEOS OUT', c('ontime') + c('late'), 12], ['ON TIME', c('ontime'), 12], ['HOURS POSTING', hours, 10], ['DAYS WITH A POST', new Set(recent.filter((x) => x.k === 'ontime' || x.k === 'late').map((x) => x.day)).size, 12]],
    writing: [['WORDS WRITTEN', recent.filter((x) => x.k === 'words').reduce((a, x) => a + x.n, 0), 10000], ['HOURS WRITING', hours, 30], ['DAYS WRITING', days.length, 20], ['PROJECTS FINISHED', c('wdone'), 2]],
    songwriting: [['HOURS IN THE STUDIO', hours, 20], ['SONGS PAST LYRICS', c('lyrics'), 4], ['DEMOS', c('demo'), 4], ['SONGS FINISHED', c('sdone'), 2]],
  }[skill];
  return R.map(([label, value, target]) => ({ label, value, target, dots: Math.max(0, Math.min(10, Math.round((value / target) * 10))) }));
}

/** What each skill is working on now: the item it is held by. */
function heldBy(skill, notes) {
  const newest = (list) => list.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]?.title || null;
  const yt = (stages) => newest((notes.youtube || []).filter((n) => !n.deleted && !n.meta?.loose && stages.includes(n.meta?.stage || 'idea')));
  if (skill === 'scripting') return yt(['idea', 'script']);
  if (skill === 'editing') return yt(['film', 'edit']);
  if (skill === 'posting') return yt(['ready', 'scheduled']);
  if (skill === 'writing') return newest((notes.writing || []).filter((n) => !n.deleted && n.meta?.cabinet && !n.meta?.done));
  return newest((notes.music || []).filter((n) => !n.deleted && n.meta?.kind === 'song' && n.meta?.stage !== 'done'));
}

/** The Blasphemy cards: one row per star. A card is earned when its value reaches its goal, and stays earned (kept[id] = the day). */
export const CARDS = [
  { id: 'yt-1k-views', star: 'youtube', face: '1K', name: '1K VIEWS', goalLine: 'GOAL · ONE VIDEO', goal: 1000, v: (c) => c.maxViews },
  { id: 'yt-10-ontime', star: 'youtube', face: '10', name: '10 ON TIME', goalLine: 'GOAL · SENT BY THE DATE', goal: 10, v: (c) => c.onTime },
  { id: 'yt-100h-edit', star: 'youtube', face: '100', name: '100 H EDIT', goalLine: 'GOAL · HOURS EDITING', goal: 100, v: (c) => Math.floor(c.editHours) },
  { id: 'yt-1000-subs', star: 'youtube', face: '1K', name: '1,000 SUBS', goalLine: 'GOAL · ANOVELTY', goal: 1000, v: (c) => c.subs },
  { id: 'wr-first-story', star: 'writing', face: 'F', name: 'FIRST STORY', goalLine: 'GOAL · FINISH ONE', goal: 1, v: (c) => c.storiesDone },
  { id: 'wr-10k-month', star: 'writing', face: '10K', name: '10,000 WORDS', goalLine: 'GOAL · IN 30 DAYS', goal: 10000, v: (c) => c.words30 },
  { id: 'wr-book', star: 'writing', face: 'B', name: 'FINISH A BOOK', goalLine: 'GOAL · 40,000 WORDS, DONE', goal: 40000, v: (c) => c.longestDone },
  { id: 'mu-first-song', star: 'music', face: 'S', name: 'FIRST SONG', goalLine: 'GOAL · FINISH ONE', goal: 1, v: (c) => c.songsDone },
  { id: 'mu-first-ep', star: 'music', face: 'EP', name: 'FIRST EP', goalLine: 'GOAL · 4 SONGS IN ONE CABINET', goal: 4, v: (c) => c.epBest },
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/**
 * Everything the page shows. input = { events, notes: { youtube, writing, music }, extra, kept (card id -> day earned), today, cabOfSong }
 * Returns { skills, overall, rank, sum, stats, cards, newlyEarned }.
 */
export function skillsView({ events = [], notes = {}, extra = [], kept = {}, today = dayOf(Date.now()), cabOfSong = (n) => n.meta?.cab || '' }) {
  const live = { youtube: (notes.youtube || []).filter((n) => !n.deleted), writing: (notes.writing || []).filter((n) => !n.deleted), music: (notes.music || []).filter((n) => !n.deleted) };
  const gains = gainsOf({ events, notes: live, extra, today });
  const mins = minutesBySkill({ events, notes: live, extra });
  const since = addDays(today, -29);
  const skills = SKILLS.map((s) => {
    const mine = gains.filter((x) => x.skill === s.id);
    const xp = mine.reduce((a, x) => a + x.xp, 0);
    return { ...s, xp, ...levelOf(xp), raisers: raisersOf(s.id, gains, mins, since), last: mine.slice(-3).reverse(), heldBy: heldBy(s.id, live) };
  });
  const sum = skills.reduce((a, s) => a + s.level, 0);
  const overall = { level: Math.round(sum / skills.length), pct: Math.round(skills.reduce((a, s) => a + s.pct, 0) / skills.length) };

  // the last 30 days
  const timed = events.filter((e) => (e.kind === 'focus' || e.kind === 'stopwatch') && dayOf(e.start) >= since && dayOf(e.start) <= today);
  const worked = totalsOf(timed).total + extra.filter((x) => x.day >= since && x.day <= today).reduce((a, x) => a + (+x.minutes || 0), 0);
  const out30 = gains.filter((x) => (x.k === 'ontime' || x.k === 'late') && x.day >= since);
  const ww = wordsWritten(events, live.writing);
  const words30 = Object.entries(ww.days).filter(([d]) => d >= since && d <= today).reduce((a, [, w]) => a + w, 0);
  const editDays = Object.entries(mins.editing || {}).filter(([d]) => d >= since);
  const stats = {
    hours: worked / 60, posted: out30.length, words: words30, songs: gains.filter((x) => x.k === 'sdone' && x.day >= since).length,
    onTime: out30.filter((x) => x.k === 'ontime').length, out: out30.length, longestEdit: editDays.reduce((a, [, m]) => Math.max(a, m), 0),
  };

  // the cards
  const folded = S.fold(events);
  const doneSongs = live.music.filter((n) => n.meta?.stage === 'done');
  const byCab = {}; doneSongs.forEach((n) => { const c = cabOfSong(n); if (c) byCab[c] = (byCab[c] || 0) + 1; });
  const ctx = {
    maxViews: Math.max(0, ...live.youtube.map((n) => S.totalViews(folded, n.id) || 0)),
    onTime: gains.filter((x) => x.k === 'ontime').length,
    editHours: Object.values(mins.editing || {}).reduce((a, m) => a + m, 0) / 60,
    subs: S.latestOf(folded, S.channelKey('Anovelty'), 'subs') || 0,
    storiesDone: live.writing.filter((n) => n.meta?.done).length,
    words30,
    longestDone: Math.max(0, ...live.writing.filter((n) => n.meta?.done).map(wordCount)),
    songsDone: doneSongs.length,
    epBest: Math.max(0, ...Object.values(byCab)),
  };
  const newlyEarned = {};
  const cards = CARDS.map((c, i) => {
    const value = c.v(ctx) || 0;
    const earned = !!kept[c.id] || value >= c.goal;
    if (earned && !kept[c.id]) newlyEarned[c.id] = today;
    const pct = Math.min(1, value / c.goal);
    return { id: c.id, star: c.star, num: ROMAN[i], face: c.face, name: c.name, earned, day: kept[c.id] || (earned ? today : null),
      line: earned ? `${c.star.toUpperCase()} · MARK` : c.goalLine, seals: earned ? 5 : Math.floor(pct * 5), value, goal: c.goal };
  });
  return { skills, overall, rank: rankOf(sum), sum, stats, cards, newlyEarned, gains };
}
